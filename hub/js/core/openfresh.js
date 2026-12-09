/* =====================================================================
 * FRESH PRICES ON OPEN — the app fetches current prices itself every time it is opened (2026-12-08).
 *   The published snapshot (hub/data, written by the cloud job a few times a day) can be hours old when the app is opened. This module asks
 *   the sources the device can reach for the current price of every series it already holds, right after the snapshot pull:
 *     TGJU    call.tgju.org/ajax.json (one request: gold, coins, FX, USDT)       every device
 *     crypto  Binance ticker (CoinGecko as the fallback)                         every device
 *     TSETMC  market watch (one request set: every listed share and fund)        computer / desktop app only: it answers only from inside
 *             Iran and its answer is several MB; on a phone the snapshot (and the in-session light checks of smartrefresh.js) stay the source
 *   Rules
 *     · add-only: a quote becomes a provisional row («live: 1», as the update centre already writes them) only when its market date is newer
 *       than the stored last row; a provisional row of the same date is replaced by a newer provisional one; an official stored row is never
 *       changed. The next official row (snapshot or full update) replaces the provisional row through the history guard (histmerge.js).
 *     · meta.asOfTs of a store is NOT changed: it stays the time of the last full fetch, so the snapshot pull still takes a newer published
 *       snapshot and the engine's data signature stays what it was.
 *     · the quotes also go to the light layer (Hub.alerts.evaluatePrices → hub.livepx.v1), which every decision page reads as the current price.
 *     · non-blocking: the page is drawn without waiting; the stores are written after the snapshot pull has finished (never under it);
 *       a redraw waits for the person to leave a field they are typing in (Hub.util.whenIdle through Hub.rerenderAll).
 *     · every source has a time budget; a failure is recorded per source, logged in the error log, shown in a toast and on the System page.
 *   Status: hub.openfresh.v1 = { at, ms, by: { '<store>|<series>': { src, px, date, mkt, at, res } }, src: { <name>: { ok, at, n, err } } }
 *   API: Hub.openFresh.run({ force }) → Promise of the run summary · status() · rows() · panel() · _apply(store, data, quotes) (tests)
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  var KEY = 'hub.openfresh.v1', GAP = 3 * 60e3, AGAIN = 10 * 60e3, BUDGET = 12000;
  var GOLD = 'hub.sig-gold.v1', FX = 'hub.sig-fx.v1', GLB = 'hub.sigglobal.v1', STK = 'hub.sigstocks.v1';
  var NAME = { 'hub.sig-gold.v1': 'طلا و سکه', 'hub.sig-fx.v1': 'ارز و تتر', 'hub.sigglobal.v1': 'رمزارز', 'hub.sigstocks.v1': 'سهام و صندوق' };
  function U() { return Hub.util; }
  function log(where, e) { try { U().errors.log(where, e); } catch (x) { if (root.console) root.console.warn(where, e, x); } }
  function S() { return U().store; }
  function lite() { return !!(U().lite && U().lite()); }
  function fa(n) { return String(n).replace(/[0-9]/g, function (c) { return '۰۱۲۳۴۵۶۷۸۹'[c]; }); }
  function load() { var s = S().get(KEY, null) || {}; s.by = s.by || {}; s.src = s.src || {}; return s; }
  function isLive(St) { return !!(St && St.version === 1 && St.data && St.meta && St.meta.source && !/synthetic|illustrative/i.test(St.meta.source)); }
  function within(p, ms, what) { var t; return Promise.race([p, new Promise(function (_, rej) { t = setTimeout(function () { rej(new Error(what + ': بی‌پاسخ پس از ' + fa(Math.round(ms / 1000)) + ' ثانیه')); }, ms); })]).then(function (v) { clearTimeout(t); return v; }, function (e) { clearTimeout(t); throw e; }); }
  // Tehran wall-clock time → epoch ms (Iran: UTC+3:30, no daylight saving since 1401)
  function tehMs(ymd, hh, mm) { return Date.UTC(Math.floor(ymd / 1e4), Math.floor(ymd / 100) % 100 - 1, ymd % 100, hh || 0, mm || 0) - 3.5 * 36e5; }
  function tehToday() { var t = new Date(Date.now() + 3.5 * 36e5); return t.getUTCFullYear() * 1e4 + (t.getUTCMonth() + 1) * 100 + t.getUTCDate(); }
  function utcToday() { var t = new Date(); return t.getUTCFullYear() * 1e4 + (t.getUTCMonth() + 1) * 100 + t.getUTCDate(); }

  /* ---------- sources: each returns { name, q: { series: quote } } where quote = { date, close, high?, low?, at (ms of the quote), ts? } ---------- */
  function tgju(force) {
    var D = Hub.data; if (!D || !D.tgjuNow) return Promise.reject(new Error('TGJU: ماژول داده بارگذاری نشده'));
    return D.tgjuNow(force).then(function (cur) { var q = {};
      Object.keys(cur || {}).forEach(function (k) { var c = cur[k]; if (!c || !(c.close > 0) || !c.date) return; var hm = /(\d\d):(\d\d)/.exec(c.time || c.ts || '');
        q[k] = { date: c.date, close: c.close, high: c.high, low: c.low, ts: c.ts, at: hm ? tehMs(c.date, +hm[1], +hm[2]) : tehMs(c.date, 12, 0) }; });
      if (!Object.keys(q).length) throw new Error('TGJU: پاسخ بدون قیمت'); return { name: 'TGJU', q: q }; });
  }
  function crypto() {
    var D = Hub.data, G = Hub.globalMkt, ser = G && G.SER ? G.SER.filter(function (x) { return x.mk === 'crypto' && (x.bn || x.cg); }) : [];
    if (!D || !D.web) return Promise.reject(new Error('رمزارز: ماژول داده بارگذاری نشده')); if (!ser.length) return Promise.resolve({ name: 'Binance', q: {} });
    var q = {}, now = Date.now(), d = utcToday(), put = function (x, px, at) { if (px > 0) q[x.id] = { date: d, close: px, at: at || now }; }, bn = ser.filter(function (x) { return x.bn; }), name = 'Binance';
    var a = bn.length ? D.web('https://api.binance.com/api/v3/ticker/price?symbols=' + encodeURIComponent(JSON.stringify(bn.map(function (x) { return x.bn; }))), 'Binance').then(function (j) {
      var by = {}; (Array.isArray(j) ? j : []).forEach(function (r) { by[r.symbol] = +r.price; }); bn.forEach(function (x) { put(x, by[x.bn]); }); }) : Promise.resolve();
    var errB = null;
    return a.catch(function (e) { errB = e; }).then(function () { var rest = ser.filter(function (x) { return !q[x.id] && x.cg; }); if (!rest.length) return;
      return D.web('https://api.coingecko.com/api/v3/simple/price?vs_currencies=usd&include_last_updated_at=true&ids=' + rest.map(function (x) { return x.cg; }).join(','), 'CoinGecko').then(function (j) {
        var any = false; rest.forEach(function (x) { var r = j && j[x.cg]; if (r && +r.usd > 0) { put(x, +r.usd, r.last_updated_at ? r.last_updated_at * 1000 : now); any = true; } }); if (any) name = errB || !bn.length ? 'CoinGecko' : 'Binance + CoinGecko'; }); })
      .then(function () { if (!Object.keys(q).length) throw new Error('رمزارز: Binance و CoinGecko قیمتی ندادند' + (errB ? ' (' + String(errB.message || errB).slice(0, 80) + ')' : '')); return { name: name, q: q }; });
  }
  function tsetmc(force) {
    var D = Hub.data; if (!D || !D.tse || !D.tse.session) return Promise.reject(new Error('TSETMC: ماژول داده بارگذاری نشده'));
    return D.tse.session(force).then(function (ses) { var q = {}, by = ses && ses.by || {};
      Object.keys(by).forEach(function (ic) { var m = by[ic]; if (!m || !(m.trades > 0) || !(m.close > 0) || !(m.high > 0)) return;
        if (m.yclose > 0 && Math.abs(m.close / m.yclose - 1) > 0.12) return;   // outside the widest daily limit: not a usable quote
        var hh = m.hEven ? Math.floor(m.hEven / 1e4) : 12, mi = m.hEven ? Math.floor(m.hEven / 100) % 100 : 30;
        q[ic] = { date: m.date, close: m.close, last: m.last, open: m.open, high: m.high, low: m.low, yclose: m.yclose, vol: m.vol, val: m.val, trades: m.trades, hEven: m.hEven, sym: m.sym, at: tehMs(m.date, hh, mi) }; });
      if (!Object.keys(q).length) throw new Error('TSETMC: پاسخ بدون معامله'); return { name: 'TSETMC', q: q, date: ses.date }; });
  }

  /* ---------- the add-only rule for one series ---------- */
  // rows: stored rows (oldest first), changed in place; returns 'added' | 'updated' | 'same' | 'older' | 'official' | 'unit' | 'empty'
  function addRow(rows, q, make) {
    if (!Array.isArray(rows) || !rows.length) return 'empty';   // a series is never created from a single quote
    var l = rows[rows.length - 1];
    if (!(q.date >= l.date)) return 'older';
    if (q.date === l.date && !l.live) return 'official';      // the stored official row of that day stays as it is
    var ref = l.close > 0 ? l.close : NaN; if (ref > 0 && Math.abs(q.close / ref - 1) > 0.5) return 'unit';   // another unit or a broken quote: never mixed in
    var row = make(q, l);
    if (q.date === l.date) { if (l.close === row.close && (l.ts || l.hEven || 0) === (row.ts || row.hEven || 0)) return 'same'; rows[rows.length - 1] = row; return 'updated'; }
    rows.push(row); return 'added';
  }
  function tgRow(q, l) { var same = l && l.date === q.date; return { date: q.date, open: same && l.open ? l.open : q.close, high: q.high > 0 ? q.high : q.close, low: q.low > 0 ? q.low : q.close, close: q.close, live: 1, ts: q.ts || '' }; }
  function cxRow(q) { return { date: q.date, close: q.close, live: 1, ts: new Date(q.at).toISOString().slice(0, 16).replace('T', ' ') }; }
  function stRow(q) { return { date: q.date, close: q.close, last: q.last, open: q.open, high: q.high, low: q.low, yclose: q.yclose, vol: q.vol, val: q.val, trades: q.trades, live: 1, hEven: q.hEven }; }

  /* apply one source's quotes to one store; returns the per-series results (written to the status by the caller) */
  function apply(key, St, quotes, srcName) {
    var out = [], D = St.data || {};
    if (key === STK) { var code = {}; (St.watch || []).forEach(function (w) { if (w && w.insCode && w.symbol) code[String(w.insCode)] = w.symbol; });
      Object.keys(quotes).forEach(function (ic) { var sym = code[ic], rec = sym && D[sym]; if (!rec || !Array.isArray(rec.px)) return; var q = quotes[ic];
        out.push({ k: sym, res: addRow(rec.px, q, stRow), q: q }); }); }
    else Object.keys(D).forEach(function (k) { if (k.charAt(0) === '_') return; var q = quotes[k]; if (!q) return;
      out.push({ k: k, res: addRow(D[k], q, key === GLB ? cxRow : tgRow), q: q }); });
    var ch = out.filter(function (r) { return r.res === 'added' || r.res === 'updated'; }).length;
    if (ch) { St.meta.openFresh = { at: Date.now(), src: srcName, n: ch }; }   // asOfTs deliberately unchanged (see the header)
    return { rows: out, changed: ch };
  }

  /* ---------- one run ---------- */
  var RUN = null;
  function run(opt) {
    opt = opt || {}; if (RUN) return RUN;
    var st0 = load(); if (!opt.force && st0.at && Date.now() - st0.at < GAP) return Promise.resolve({ skipped: true, at: st0.at });
    if (opt.force && Hub.data && Hub.data.resetRoutes) Hub.data.resetRoutes();   // a fetch asked for again really tries again
    var t0 = Date.now(), pc = !lite(), jobs = [['TGJU', tgju, [GOLD, FX], 'g:'], ['crypto', crypto, [GLB], 'x:']];
    if (pc) jobs.push(['TSETMC', tsetmc, [STK], 's:']);
    // start every request now, in parallel with the snapshot pull; write only after the pull has finished (it rewrites the same stores)
    var got = jobs.map(function (j) { return within(Promise.resolve().then(function () { return j[1](!!opt.force); }), opt.budget || BUDGET, j[0]).then(function (r) { return { job: j, r: r }; }, function (e) { return { job: j, e: e }; }); });
    var boot = Hub.dataSync && Hub.dataSync.bootFirst ? Promise.resolve().then(function () { return Hub.dataSync.bootFirst(); }).catch(function () { return null; }) : Promise.resolve(null);
    RUN = Promise.all([boot, Promise.all(got)]).then(function (x) { return write(x[1], t0, opt); }).then(function (r) { RUN = null; return r; }, function (e) { RUN = null; log('fresh prices on open', e); throw e; });
    return RUN;
  }
  function write(results, t0, opt) {
    var st = load(), now = Date.now(), sum = { at: now, ms: now - t0, added: 0, updated: 0, failed: [], ok: [], writeErr: [], skippedStocks: lite() }, livepx = {}, busy = Hub.updateBusy && Hub.updateBusy();
    var C = S().getRO ? S().getRO('hub.central.v1', null) : S().get('hub.central.v1', null), cen = C && C.by || {}, tT = tehToday();
    results.forEach(function (o) { var name = o.job[0];
      if (o.e) { var msg = String(o.e && o.e.message || o.e).slice(0, 200); st.src[name] = { ok: false, at: now, err: msg }; sum.failed.push(name + ': ' + msg); log('fresh prices on open · ' + name, o.e); return; }
      var r = o.r, n = Object.keys(r.q).length; st.src[name] = { ok: true, at: now, n: n, as: r.name }; sum.ok.push(r.name);
      o.job[2].forEach(function (key) {
        if (busy) return;   // a full update is writing these stores right now: its own fetch carries today's price; nothing is written under it
        var St = S().get(key, null); if (!isLive(St)) return;
        var A = apply(key, St, r.q, r.name);
        A.rows.forEach(function (x) { var id = key + '|' + x.k, q = x.q;
          st.by[id] = { src: r.name, px: q.close, date: q.date, mkt: q.at, at: now, res: x.res };
          if (x.res === 'added') sum.added++; else if (x.res === 'updated') sum.updated++; });
        if (A.changed && S().set(key, St) === false) sum.writeErr.push(NAME[key] || key);
      });
      // the light layer: today's quotes of the assets the central engine analyses (the same path as the in-session checks)
      Object.keys(r.q).forEach(function (k) { var q = r.q[k], id = o.job[3] + (o.job[3] === 's:' ? q.sym : k); if (!cen[id] || !(q.close > 0)) return;
        if (o.job[3] !== 'x:' && q.date !== tT) return; livepx[id] = { px: q.close, at: q.at || now, src: r.name + ' (هنگام باز شدن برنامه)' }; });
    });
    st.at = now; st.ms = sum.ms; st.last = sum; S().set(KEY, st);
    var ks = Object.keys(livepx), AL = Hub.alerts;
    if (ks.length && AL && AL.evaluatePrices) {
      try { var ev = AL.evaluatePrices(livepx, { m: 'open' }); if (ev && ev.events && ev.events.length && AL.deliver) AL.deliver(ev.events); } catch (e) { log('fresh prices on open · light layer', e); } }
    sum.livepx = ks.length;
    say(sum, opt);
    if ((sum.added || sum.updated) && Hub.__appStarted && Hub.rerenderAll) Hub.rerenderAll();   // waits while a field is being typed in (util.whenIdle)
    try { root.dispatchEvent(new CustomEvent('hub:openfresh', { detail: sum })); } catch (e) { log('fresh prices on open · event', e); }
    return sum;
  }
  function say(sum, opt) {
    if (opt.quiet || !U().toast) return; var ch = sum.added + sum.updated;
    if (sum.writeErr.length) U().toast('قیمت‌های تازه ذخیره نشد (' + sum.writeErr.join('، ') + '): فضای ذخیره‌سازی مرورگر؟ جزئیات در «سامانه ← مدیریت داده».', 'warn');
    var who = sum.failed.map(function (x) { return x.split(':')[0]; }).join('، '), what = ch ? ' — ' + fa(ch) + ' سری از ' + sum.ok.join('، ') + ' به‌روز شد' : ' — دادهٔ منتشرشده نمایش داده می‌شود';
    if (sum.failed.length) U().toast('دریافت قیمت تازه هنگام باز شدن ' + (sum.ok.length ? 'بخشی ناموفق بود' : 'ناموفق بود') + ': ' + who + what + '. علت در «سامانه ← مدیریت داده».', 'warn');
    else if (ch) U().toast('قیمت تازه دریافت شد: ' + fa(ch) + ' سری (' + sum.ok.join('، ') + ').', 'good');
  }

  /* ---------- what the page shows ---------- */
  function rows() { var st = load(); return Object.keys(st.by).map(function (id) { var p = id.split('|'); return Object.assign({ store: p[0], series: p[1], group: NAME[p[0]] || p[0] }, st.by[id]); }).sort(function (a, b) { return a.group < b.group ? -1 : a.group > b.group ? 1 : a.series < b.series ? -1 : 1; }); }
  var RES = { added: 'ردیف موقت افزوده شد', updated: 'ردیف موقت به‌روز شد', same: 'بدون تغییر', older: 'قدیمی‌تر از دادهٔ ذخیره‌شده',
    official: 'ردیف ذخیره‌شدهٔ همان روز رسمی است و تغییر نکرد (قیمت تازه به لایهٔ قیمت لحظه‌ای رفت)', unit: 'رد شد: اختلاف بیش از ۵۰٪ با آخرین قیمت', empty: 'سری ذخیره‌شده ندارد' };
  function when(ms) { return ms ? new Date(ms).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', month: 'short', day: 'numeric' }) : '—'; }
  function panel() {
    var h = U().h, st = load(), L = st.last, srcs = Object.keys(st.src), body = [];
    var line = !L ? 'هنوز اجرا نشده است.' : 'آخرین اجرا: ' + when(L.at) + ' (' + fa(Math.round((L.ms || 0) / 100) / 10) + ' ثانیه) · ' + fa(L.added) + ' ردیف تازه، ' + fa(L.updated) + ' ردیف موقت به‌روز شد'
      + (L.livepx ? ' · ' + fa(L.livepx) + ' قیمت به لایهٔ قیمت لحظه‌ای رسید' : '') + (L.skippedStocks ? ' · سهام روی گوشی از دادهٔ منتشرشده (TSETMC فقط روی کامپیوتر دریافت می‌شود)' : '');
    body.push(h('p', { class: 'small', 'data-notr': '1', text: line }));
    if (srcs.length) body.push(h('ul', { class: 'small' }, srcs.map(function (n) { var s = st.src[n]; return h('li', { class: s.ok ? 'good-t' : 'crit-t', 'data-notr': '1', text: n + (s.as && s.as !== n ? ' (' + s.as + ')' : '') + ': ' + (s.ok ? '✓ ' + fa(s.n) + ' قیمت' : '✗ ' + s.err) + ' — ' + when(s.at) }); })));
    var R = rows(); if (R.length) { var tb = h('table', { class: 'grid aud se small' }), hd = h('tr'); ['گروه', 'سری', 'قیمت', 'تاریخ بازار', 'زمان قیمت در منبع', 'منبع', 'دریافت', 'نتیجه'].forEach(function (t) { hd.appendChild(h('th', { text: t })); }); tb.appendChild(h('thead', null, [hd]));
      var bd = h('tbody'); R.forEach(function (r) { var tr = h('tr'); [r.group, r.series, U().fmtNum ? U().fmtNum(r.px) : String(r.px), String(r.date), when(r.mkt), r.src, when(r.at), RES[r.res] || r.res].forEach(function (t) { tr.appendChild(h('td', { 'data-notr': '1', text: t })); }); bd.appendChild(tr); }); tb.appendChild(bd);
      body.push(h('details', { class: 'fold' }, [h('summary', { text: 'قیمت هر سری: منبع و زمان (' + fa(R.length) + ' سری)' }), h('div', { class: 'grid-wrap' }, [tb])])); }
    body.push(h('p', { class: 'small muted', text: 'هر بار که برنامه باز می‌شود (و پس از ۱۰ دقیقه دوری از آن) قیمت فعلی از منبع گرفته می‌شود. قاعده: فقط افزودن. '
      + 'ردیف رسمی ذخیره‌شده هرگز تغییر نمی‌کند؛ قیمت تازه به صورت ردیف موقت افزوده می‌شود و ردیف رسمی بعدی (انتشار ابری یا به‌روزرسانی کامل) جای آن را می‌گیرد. '
      + 'سهام از TSETMC فقط روی کامپیوتر یا برنامهٔ دسکتاپ گرفته می‌شود (فقط از اینترنت داخل ایران جواب می‌دهد).' }));
    var again = function () { var b = this; b.disabled = true; b.textContent = 'در حال دریافت…';
      run({ force: true }).then(function () { b.textContent = 'انجام شد'; if (Hub.rerenderAll) Hub.rerenderAll(); }, function (e) { b.textContent = 'ناموفق: ' + (e && e.message || e); }); };
    body.push(h('div', { class: 'row-ctl' }, [h('button', { class: 'btn', type: 'button', text: 'دریافت دوبارهٔ قیمت‌ها', onclick: again })]));
    var P = h('div', { class: 'panel', id: 'open-fresh' }, [h('h3', { text: 'قیمت‌های تازه هنگام باز شدن برنامه' })].concat(body)); return P;
  }
  // the System area: a section on its landing page and an item for «What matters now» when the last run failed
  function provideArea() { var A = Hub.area; if (!A || !A.provide) return;
    var p = { id: 'open-fresh', title: { en: 'Fresh prices on open', fa: 'قیمت‌های تازه هنگام باز شدن' }, order: 5, render: function (el) { el.appendChild(panel()); },
      attention: function () { var st = load(), L = st.last; if (!L || !L.failed || !L.failed.length) return [];
        return [{ type: 'data-fresh', severity: L.ok.length ? 3 : 2, asOf: L.at, staleAfter: 6 * 36e5, link: '#data-center',
          text: { en: 'Fresh prices could not be fetched on open: ' + L.failed.join('; '), fa: 'قیمت تازه هنگام باز شدن دریافت نشد: ' + L.failed.join('؛ ') } }]; } };
    if (!A.provide('system', p)) A.provide('overview', p); }

  Hub.openFresh = { run: run, status: load, rows: rows, panel: panel, KEY: KEY, _apply: apply, _addRow: addRow };
  if (!root.document || root.HUB_HEADLESS) return;
  provideArea();
  // start: once the page has loaded and the store is readable; again when the app comes back after 10 minutes away
  function go(force) { if (Hub.desktop && Hub.desktop.engine) return; if (!Hub.util || !Hub.util.store) return;
    var rd = Hub.util.store.ready ? Hub.util.store.ready() : Promise.resolve(); rd.then(function () { return run({ force: !!force }); }).catch(function () { /* recorded in the run */ }); }
  var hidAt = 0;
  root.document.addEventListener('visibilitychange', function () { if (root.document.visibilityState === 'hidden') hidAt = Date.now(); else if (hidAt && Date.now() - hidAt >= AGAIN) go(true); });
  if (root.document.readyState === 'complete') setTimeout(go, 600); else root.addEventListener('load', function () { setTimeout(go, 600); });
})(typeof window !== 'undefined' ? window : globalThis);
