/* Altis · «فرستادن داده»: the page reads the latest closed session from TSETMC on this device and sends it to the cloud engine
 * (market/relaycore.js). Route #/relay holds the token form and the status; with a token saved, every opening of the page after
 * 13:00 Tehran reads and sends the day once, by itself.
 *
 * The token is kept in this browser's storage on this device (localStorage), in plain form: a page has no store the operating
 * system encrypts, as the Windows app has. It is sent only to api.github.com. «پاک کردن توکن» removes it.
 * Inside the Windows app (window.mktApp) the page does nothing: the app's own relay (menu «فرستادن دادهٔ بازار به Altis») does it. */
(function () {
  'use strict';
  var M = window.MK, C = window.AltisRelayCore; if (!M || !C) return;
  var fa = M.fa, esc = M.esc, b = M.b;
  var TK = 'altis.relay.token', ST = 'altis.relay.state';
  var busy = null, live = null, el = null, msg = '';
  var inApp = !!window.mktApp;

  function store(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); } catch (e) { /* private mode */ } }
  function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function state() { try { return JSON.parse(load(ST) || '{}') || {}; } catch (e) { return {}; } }
  function token() { return load(TK) || ''; }
  function when(iso) { var t = Date.parse(iso); return isFinite(t) ? fa(new Date(t).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })) : '—'; }
  function jses(s) { s = String(s || ''); return s.length === 8 ? fa(s.slice(0, 4) + '/' + s.slice(4, 6) + '/' + s.slice(6)) : '—'; }

  function gzip(text) {
    if (typeof CompressionStream === 'undefined') return Promise.reject(new Error('این مرورگر فشرده‌سازی ندارد؛ نسخهٔ iOS باید ۱۶٫۴ یا بالاتر باشد.'));
    var s = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Response(s).arrayBuffer().then(function (a) { return new Uint8Array(a); });
  }
  function allCodes() {
    return M.get('all.json').then(function (j) { var ki = (j.k || []).indexOf('ins'); return ki < 0 ? [] : (j.r || []).map(function (r) { return r[ki]; }); }, function () { return []; });
  }
  function pill() {
    var p = document.getElementById('relaypill');
    if (!p) { var meta = document.querySelector('.nav-meta'); if (!meta) return; p = document.createElement('a'); p.id = 'relaypill'; p.href = '#/relay'; p.className = 'pill'; meta.insertBefore(p, meta.firstChild); }
    if (live) { p.style.display = ''; p.textContent = live.step === 'names' ? 'فرستادن داده ' + fa(Math.round(100 * live.done / Math.max(1, live.of))) + '٪' : 'فرستادن داده…'; }
    else p.style.display = 'none';
  }

  // one read and send; resolves with a short line for the page
  function runOnce(manual) {
    if (busy) return busy;
    if (inApp) return Promise.resolve('در برنامهٔ ویندوز این کار از منوی «فرستادن دادهٔ بازار به Altis» انجام می‌شود.');
    var tk = token(); if (!tk) return Promise.resolve('توکن ثبت نشده است.');
    var S = state(), lock = null, R = null;
    live = { step: 'start' }; pill();
    busy = (function () {
      try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { lock = l; }, function () {}); } catch (e) { /* not offered */ }
      return allCodes().then(function (codes) {
        R = C.create({ fetch: function (u, o) { return fetch(u, o); }, token: tk, last: manual ? null : S.last, allCodes: codes, onProgress: function (p) { live = p; pill(); if (el && el.isConnected && location.hash.indexOf('#/relay') === 0) draw(); } });
        return R.read();
      }).then(function (r) {
        if (r.skipped) { S.note = { at: new Date().toISOString(), text: r.skipped }; store(ST, S); return r.skipped; }
        live = { step: 'send' }; pill();
        return gzip(JSON.stringify(r.bundle)).then(function (gz) { return R.send(r.name, gz); }).then(function (s) {
          S.last = { session: r.bundle.session, complete: r.complete, at: r.bundle.at, asked: r.bundle.asked, ok: r.bundle.ok, failed: r.bundle.failed, atSession: r.bundle.atSession, live: !!r.bundle.live, file: s.name, engineStarted: s.engineStarted };
          S.err = null; S.note = null; store(ST, S);
          return 'جلسهٔ ' + jses(r.bundle.session) + ' فرستاده شد' + (s.engineStarted ? ' و موتور ابری شروع به کار کرد.' : '؛ موتور ابری در اجرای زمان‌بندی‌شدهٔ بعدی آن را می‌خواند.');
        });
      }).catch(function (e) {
        S.err = { at: new Date().toISOString(), why: String(e && e.message || e).slice(0, 200) }; store(ST, S);
        return 'انجام نشد: ' + S.err.why;
      }).then(function (line) {
        if (lock) { try { lock.release(); } catch (e) { /* */ } }
        busy = null; live = null; pill(); msg = line;
        if (el && el.isConnected && location.hash.indexOf('#/relay') === 0) draw();
        return line;
      });
    })();
    return busy;
  }

  // by itself, once per opening of the page, after 13:00 Tehran, when a token is saved and the day is not yet sent in full
  function auto() {
    if (inApp || !token() || !navigator.onLine) return;
    var tn = C.tehran(Date.now()); if (tn.min < 13 * 60 + 5) return;
    var L = state().last; if (L && L.complete && Date.now() - Date.parse(L.at) < 12 * 36e5) return;
    runOnce(false);
  }

  function draw() {
    var S = state(), L = S.last, tk = !!token();
    var head = '<section class="card span12"><div class="hd"><h2>فرستادن دادهٔ بازار به موتور Altis</h2><span class="sub">از همین دستگاه</span></div>' +
      '<p>سیگنال‌ها و پیش‌بینی‌ها روی سرورهای GitHub ساخته می‌شوند و آن سرورها به TSETMC دسترسی ندارند. وقتی توکن ثبت شده باشد، هر بار که Altis را بعد از ساعت ۱۳ باز کنی، همین صفحه جلسهٔ بسته‌شدهٔ روز را از TSETMC می‌خواند و برای موتور می‌فرستد. خواندن چند دقیقه طول می‌کشد؛ در این مدت Altis را باز نگه دار و VPN را خاموش کن.</p></section>';
    if (inApp) { el.innerHTML = head + '<section class="card span12"><p>در برنامهٔ ویندوز این کار از منوی برنامه انجام می‌شود: کلید Alt را بزنید تا منو دیده شود، بعد Altis › «فرستادن دادهٔ بازار به Altis». این صفحه در برنامهٔ ویندوز کاری نمی‌کند.</p></section>'; return; }
    var form = tk
      ? '<p>توکن روی این دستگاه ثبت شده است.</p><div class="tools"><button class="btn" data-rl="run"' + (busy ? ' disabled' : '') + '>خواندن و فرستادن همین حالا</button><button class="btn ghost" data-rl="clear">پاک کردن توکن</button></div>'
      : '<p>توکن GitHub را اینجا بچسبان. توکن فقط روی همین دستگاه می‌ماند و فقط به api.github.com فرستاده می‌شود. مرورگر آن را رمزگذاری نمی‌کند، پس آن را فقط با دسترسی به مخزن Signal بساز.</p>' +
        '<div class="tools"><input id="rltk" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…" style="flex:1;min-width:0"><button class="btn" data-rl="save">ثبت توکن</button></div>';
    var now = live ? '<p>' + (live.step === 'names' ? 'خواندن نمادها: ' + b(fa(live.done)) + ' از ' + b(fa(live.of)) : live.step === 'index' ? 'خواندن شاخص کل…' : live.step === 'tgju' ? 'خواندن طلا و ارز…' : live.step === 'send' ? 'فرستادن فایل به GitHub…' : 'شروع…') + '</p>' : '';
    var last = L ? '<table class="rows"><tbody>' +
      '<tr><td>آخرین جلسهٔ فرستاده‌شده</td><td class="l">' + b(jses(L.session)) + '</td></tr>' +
      '<tr><td>زمان خواندن</td><td class="l">' + when(L.at) + '</td></tr>' +
      '<tr><td>نمادهای خوانده‌شده</td><td class="l">' + b(fa(L.ok)) + ' از ' + b(fa(L.asked)) + (L.failed ? ' (' + fa(L.failed) + ' جواب نداد)' : '') + '</td></tr>' +
      '<tr><td>کامل بود</td><td class="l">' + (L.complete ? 'بله' : 'نه؛ دفعهٔ بعد دوباره خوانده می‌شود') + '</td></tr></tbody></table>' : '<p class="muted">هنوز چیزی از این دستگاه فرستاده نشده است.</p>';
    var err = S.err ? '<p class="crit">آخرین خطا (' + when(S.err.at) + '): ' + esc(S.err.why) + '</p>' : '';
    el.innerHTML = head + '<section class="card span12"><div class="hd"><h2>توکن و وضعیت</h2></div>' + form + now + (msg ? '<p>' + esc(msg) + '</p>' : '') + err + last + '</section>';
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-rl]'); if (!t || !el || !el.contains(t)) return;
    var a = t.getAttribute('data-rl');
    if (a === 'save') {
      var inp = document.getElementById('rltk'), v = String(inp && inp.value || '').trim();
      msg = 'در حال بررسی توکن…'; draw();
      C.create({ fetch: function (u, o) { return fetch(u, o); }, token: v }).check().then(function () {
        store(TK, v); msg = 'توکن ثبت شد.'; draw(); runOnce(false);
      }, function (x) { msg = String(x && x.message || x); draw(); });
    } else if (a === 'clear') { store(TK, null); msg = 'توکن پاک شد؛ از این دستگاه چیزی فرستاده نمی‌شود.'; draw(); }
    else if (a === 'run') { msg = ''; runOnce(true); draw(); }
  });

  window.MarketRelay = { render: function (R, target) { el = target; draw(); }, run: runOnce, auto: auto };
  setTimeout(auto, 8000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(auto, 3000); });
})();
