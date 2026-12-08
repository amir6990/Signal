/* Finance Hub — full backup and restore of this device's data (directive 36).
   A backup is one text file: a header line, then per stored item a line ["key", length] and a line with the stored text. Every item the hub keeps (IndexedDB and
   localStorage, all «hub.*» keys) goes in, so a restore on another device, browser or the desktop application gives back exactly the same
   state. The file is written in pieces (a Blob), never as one giant string, because the stock history alone is ≈ 170 MB of text.
   API keys and the GitHub token live in localStorage under hub.* keys: the backup therefore contains them — the screen says so. */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  var MAGIC = 'finance-hub-backup', VER = 1;
  function U() { return Hub.util; }
  function stamp() { var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()); }
  /* format: a header line, then two lines per item — ["key", length] and the stored text itself. The stored text is JSON written by the
     hub, so it never holds a raw line break and goes into the file as it is: wrapping a 170 MB text in JSON.stringify ran the page out of
     memory. The file is built item by item into a Blob (kept outside the page's memory). */
  function build() { var st = U().store, ks = st.keys(), blob = new Blob([]), n = 0, bytes = 0, skipped = [];
    ks.forEach(function (k) { var v = st.raw(k); if (v == null) return; if (v.indexOf('\n') >= 0) { skipped.push(k); return; } var meta = JSON.stringify([k, v.length]) + '\n'; blob = new Blob([blob, meta, v, '\n']); n++; bytes += meta.length + v.length + 1; v = null; });
    var head = JSON.stringify({ t: MAGIC, v: VER, at: new Date().toISOString(), n: n, app: Hub.desktop && Hub.desktop.version ? 'desktop ' + Hub.desktop.version : (root.location && root.location.origin) || '' }) + '\n';
    return { blob: new Blob([head, blob], { type: 'application/octet-stream' }), n: n, bytes: bytes + head.length, skipped: skipped }; }
  // returns {n, bytes, name}; the browser (or the desktop application) asks where to save
  function exportFile() { var st = U().store; return (st.flush ? st.flush() : Promise.resolve()).then(function () { var c = build(), name = 'finance-hub-backup-' + stamp() + '.hubbak';
    var url = URL.createObjectURL(c.blob), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 60000); return { n: c.n, bytes: c.bytes, name: name, skipped: c.skipped }; }); }
  /* reads the file line by line (streamed; a long line is gathered in pieces, never rescanned) and hands each item to onItem */
  function scan(file, onItem) { var dec = new TextDecoder('utf-8'), parts = [], head = null, bad = null, n = 0, meta = null;
    var take = function (line) { if (bad) return; if (!head) { try { head = JSON.parse(line); } catch (e) { head = null; } if (!head || head.t !== MAGIC) bad = 'این فایل پشتیبان Finance Hub نیست'; return; }
      if (!meta) { if (!line) return; var o; try { o = JSON.parse(line); } catch (e) { bad = 'خط خراب در فایل پشتیبان'; return; } if (!Array.isArray(o) || typeof o[0] !== 'string' || typeof o[1] !== 'number') { bad = 'ساختار یک قلم نامعتبر است'; return; } meta = o; return; }
      if (line.length !== meta[1]) { bad = 'قلم «' + meta[0] + '» ناقص است'; return; } n++; if (onItem) onItem(meta[0], line); meta = null; };
    var rd = file.stream().getReader(), fin = function () { if (!bad && meta) bad = 'فایل ناقص است (قلم آخر بریده شده)'; return { head: head, n: n, bad: bad }; };
    return (function pump() { return rd.read().then(function (r) { var t = r.done ? dec.decode() : dec.decode(r.value, { stream: true }), i, from = 0;
      while ((i = t.indexOf('\n', from)) >= 0) { parts.push(t.slice(from, i)); var line = parts.length === 1 ? parts[0] : parts.join(''); parts = []; take(line); line = null; from = i + 1; if (bad) break; }
      if (!bad && from < t.length) parts.push(t.slice(from));
      if (r.done || bad) { if (!bad && parts.length) { var last = parts.join(''); parts = []; if (last) take(last); } if (bad) try { rd.cancel(); } catch (e) { /* ignore */ } return fin(); } return pump(); }); })(); }
  // two passes: the whole file is checked first (structure, every item's length, item count); only a file that checks out is written
  function importFile(file, opt) { return scan(file, null).then(function (R) { if (R.bad) throw new Error(R.bad); if (!R.head) throw new Error('فایل خالی است'); if (R.head.n != null && R.head.n !== R.n) throw new Error('فایل ناقص است: ' + R.n + ' از ' + R.head.n + ' قلم');
    /* restore gives back exactly the backed-up state (2026-12-08): by default ('replace') a hub key that is not in the file is removed after
       every item of the file was written; {mode:'merge'} keeps such keys. A write the store refuses is counted and makes the restore fail loudly. */
    var st = U().store, seen = {}, bad = [], before = st.keys(); return scan(file, function (k, v) { seen[k] = 1; if (st.setRaw(k, v) === false) bad.push(k); }).then(function (R2) {
      var removed = []; if (!(opt && opt.mode === 'merge')) before.forEach(function (k) { if (!seen[k] && /^hub\./.test(k) && k !== 'hub.errors.v1') { st.del(k); removed.push(k); } });
      return (st.flush ? st.flush() : Promise.resolve()).then(function () { if (bad.length) throw new Error('ذخیرهٔ ' + bad.length + ' قلم ناموفق بود: ' + bad.slice(0, 5).join('، '));
        return { n: R2.n, at: R.head.at, app: R.head.app, removed: removed }; }); }); }); }
  // the panel shown in the data centre
  function panel(ctx) { var h = U().h, fa = function (x) { return (+x).toLocaleString('fa-IR'); }, msg = h('p', { class: 'small', 'data-notr': '1' }), st = U().store, ks = st.keys(), tot = 0; ks.forEach(function (k) { tot += st.size(k) || 0; });
    var inp = h('input', { type: 'file', accept: '.hubbak,.txt', style: 'display:none' });
    inp.addEventListener('change', function () { var f = inp.files && inp.files[0]; if (!f) return; if (!root.confirm('همهٔ داده‌های این دستگاه با محتوای «' + f.name + '» جایگزین شود؟ (پیشنهاد: اول از وضعیت فعلی پشتیبان بگیرید.)')) { inp.value = ''; return; }
      msg.textContent = 'در حال خواندن و بررسی فایل…'; importFile(f).then(function (r) { msg.textContent = 'بازیابی شد: ' + fa(r.n) + ' قلم (پشتیبان ' + (r.at || '') + ')' + (r.removed && r.removed.length ? '؛ ' + fa(r.removed.length) + ' قلمِ ساخته‌شده پس از پشتیبان حذف شد' : '') + '. برنامه دوباره باز می‌شود…'; setTimeout(function () { root.location.reload(); }, 1500); }, function (e) { msg.textContent = 'بازیابی انجام نشد و چیزی تغییر نکرد: ' + e.message; }); inp.value = ''; });
    return ctx.panel('پشتیبان‌گیری و بازیابی', [h('p', { class: 'small', 'data-notr': '1', text: 'روی این دستگاه ' + fa(ks.length) + ' مجموعهٔ داده (حدود ' + fa(Math.round(tot / 1048576)) + ' مگابایت) ذخیره است. پشتیبان یک فایل کامل از همهٔ آن‌هاست؛ با بازیابی روی همین یا دستگاهی دیگر (مرورگر، گوشی یا برنامهٔ دسکتاپ) دقیقاً همین وضعیت برمی‌گردد. توجه: کلیدهای API و توکن ثبت‌شده هم در فایل هست؛ فایل را جای امن نگه دارید.' }),
      h('div', { class: 'row-ctl', style: 'gap:.5rem;flex-wrap:wrap' }, [h('button', { class: 'btn', type: 'button', text: 'گرفتن پشتیبان کامل', onclick: function () { msg.textContent = 'در حال ساخت فایل…'; setTimeout(function () { exportFile().then(function (r) { msg.textContent = 'فایل ' + r.name + ' ساخته شد: ' + fa(r.n) + ' قلم، ' + fa(Math.round(r.bytes / 1048576)) + ' مگابایت.'; }, function (e) { msg.textContent = 'ناموفق: ' + e.message; }); }, 30); } }),
        h('button', { class: 'btn ghost', type: 'button', text: 'بازیابی از فایل پشتیبان…', onclick: function () { inp.click(); } }), inp]), msg, errBox()]); }
  /* the persistent error log (Hub.util.errors): failed saves and uncaught errors, newest first, so a failure is never silent */
  function errBox() { var h = U().h, E = U().errors; if (!E) return null; var box = h('div', { class: 'stack', 'data-notr': '1' });
    function draw() { var L = E.list().slice(-15).reverse(); U().clear(box); box.appendChild(h('h3', { text: 'خطاهای اخیر (' + E.list().length + ')' }));
      if (!L.length) { box.appendChild(h('p', { class: 'small muted', text: 'خطایی ثبت نشده است.' })); return; }
      L.forEach(function (e) { box.appendChild(h('p', { class: 'small', text: new Date(e.at).toLocaleString('fa-IR') + ' · ' + e.src + ' · ' + e.msg + (e.x ? ' (' + e.x + ')' : '') + (e.page ? ' — ' + e.page : '') })); });
      box.appendChild(h('button', { class: 'btn ghost', type: 'button', text: 'پاک کردن فهرست خطاها', onclick: function () { E.clear(); draw(); } })); }
    draw(); return box; }
  Hub.backup = { exportFile: exportFile, importFile: importFile, scan: scan, build: build, panel: panel };
})(typeof window !== 'undefined' ? window : globalThis);
