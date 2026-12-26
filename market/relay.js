/* Altis · «فرستادن داده»: the session this device read from TSETMC goes to the cloud engine, which builds the signals, the forecasts
 * and what the Telegram bot shows. Route #/relay holds the token form, the reminder switch and the status. With a token saved:
 *   - every opening after 13:00 Tehran sends the quick read the page has just made (market/live.js, phonecore.js), once per session;
 *   - when the cloud lacks an earlier session, the full read (relaycore.js, every name's daily list, a few minutes) follows by itself;
 *   - the shareholder lists for the fund watch follow, at most every three hours;
 *   - with the reminder on, the service worker does the quick part after each session with the page closed (market/sw.js).
 *
 * The token is kept in this browser's storage on this device (localStorage), in plain form: a page has no store the operating
 * system encrypts, as the Windows app has. It is sent only to api.github.com. «پاک کردن توکن» removes it.
 * Inside the Windows app (window.mktApp) the page does nothing: the app's own relay (menu «فرستادن دادهٔ بازار به Altis») does it. */
(function () {
  'use strict';
  var M = window.MK, C = window.AltisRelayCore, P = window.AltisPhone, V = window.AltisLive; if (!M || !C || !P || !V) return;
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
  function runOnce(manual, missing) {
    if (busy) return busy;
    if (inApp) return Promise.resolve('در برنامهٔ ویندوز این کار از منوی «فرستادن دادهٔ بازار به Altis» انجام می‌شود.');
    var tk = token(); if (!tk) return Promise.resolve('توکن ثبت نشده است.');
    var S = state(), lock = null, R = null;
    live = { step: 'start' }; pill();
    busy = (function () {
      try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { lock = l; }, function () {}); } catch (e) { /* not offered */ }
      return allCodes().then(function (codes) {
        R = C.create({ fetch: function (u, o) { return fetch(u, o); }, token: tk, last: manual ? null : S.last, missing: !!missing, allCodes: codes, onProgress: function (p) { live = p; pill(); if (el && el.isConnected && location.hash.indexOf('#/relay') === 0) draw(); } });
        return R.read();
      }).then(function (r) {
        if (r.skipped) { S.note = { at: new Date().toISOString(), text: r.skipped }; store(ST, S); return r.skipped; }
        live = { step: 'send' }; pill();
        return gzip(JSON.stringify(r.bundle)).then(function (gz) { return R.send(r.name, gz); }).then(function (s) {
          S.last = { session: r.bundle.session, complete: r.complete, at: r.bundle.at, asked: r.bundle.asked, ok: r.bundle.ok, failed: r.bundle.failed, atSession: r.bundle.atSession, live: !!r.bundle.live, openDay: !!r.openDay, file: s.name, engineStarted: s.engineStarted };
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

  /* by itself, after each read of the page (live.js): the quick file, then whatever the cloud still lacks */
  var stepping = false;
  function step(X) {
    if (inApp || stepping || busy || !X || !X.R) return; var tk = token(); if (!tk) { V.note(''); return; }
    stepping = true;
    P.box.get('last').then(function (last) {
      return P.session({ fetch: function (u, o) { return fetch(u, o); }, token: tk, app: 'altis-web', last: last && last.session, read: X.R });
    }).then(function (r) {
      var S = state(); S.quick = { at: new Date().toISOString(), code: r.code, text: r.text, session: r.session || null }; store(ST, S);
      if (r.code === 'sent') { P.box.set('last', { session: r.session, at: Date.now(), by: 'page', name: r.name }); V.note('برای سیگنال‌ها هم فرستاده شد؛ چند دقیقه دیگر تازه می‌شوند'); }
      else if (r.code === 'github') V.note('<span class="crit">به موتور سیگنال نرسید: <a href="#/relay">جزئیات</a></span>');
      return missingBefore(r.session, r.engineLast).then(function (gap) {
        // a full read is not repeated for the same session, nor within two hours of one made while the session was still open
        var L = state().last, done = L && L.session === r.session && L.complete && (!L.openDay || Date.now() - Date.parse(L.at) < 2 * 36e5);
        if (gap && !done) { V.note('جلسه‌ای در سامانه جا افتاده است؛ در حال خواندن آن (Altis را چند دقیقه باز نگه دارید)'); return runOnce(false, true).then(function () { V.note(state().err ? '<span class="crit">جلسهٔ جاافتاده خوانده نشد: <a href="#/relay">جزئیات</a></span>' : 'جلسهٔ جاافتاده هم فرستاده شد'); }); }
      }).then(function () { return funds(tk, r.session); });
    }).catch(function () { /* the status page keeps the last outcome */ }).then(function () { stepping = false; redraw(); });
  }
  function missingBefore(session, last) {
    if (!session) return Promise.resolve(false); if (last) return Promise.resolve(P.gapBefore(last, session, V.quiet()));
    return C.create({ fetch: function (u, o) { return fetch(u, o); }, token: token() }).codes().then(function (c) { return c.last ? P.gapBefore(c.last, session, V.quiet()) : false; }, function () { return false; });
  }
  function funds(tk, session) {
    var t = C.tehran(Date.now()); if (!session || t.min < 510 || t.min > 1410) return null;
    return P.box.get('fundsAt').then(function (at) {
      if (Date.now() - (at || 0) < 3 * 36e5) return null;
      return Promise.all([fetch('../hub/data/fundwatch.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.json(); }), M.get('all.json')]).then(function (x) {
        return P.funds({ fetch: function (u, o) { return fetch(u, o); }, token: tk, names: P.fundNames(x[0], x[1]), session: session });
      }).then(function (r) { if (r.code === 'sent') P.box.set('fundsAt', Date.now()); var S = state(); S.funds = { at: new Date().toISOString(), code: r.code, ok: r.ok, asked: r.asked }; store(ST, S); }, function () {});
    });
  }
  function redraw() { if (el && el.isConnected && location.hash.indexOf('#/relay') === 0) draw(); }

  /* ---------- the reminder after each session (Web Push) ---------- */
  var push = { on: null, why: '' };
  function unb64u(t) { t = String(t).replace(/-/g, '+').replace(/_/g, '/'); while (t.length % 4) t += '='; var x = atob(t), a = new Uint8Array(x.length); for (var i = 0; i < x.length; i++) a[i] = x.charCodeAt(i); return a; }
  function canPush() { return !!(navigator.serviceWorker && window.PushManager && window.Notification); }
  function device() { var u = navigator.userAgent || ''; return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : 'computer'; }
  function pushKey() { return M.get('phone.json').then(function (j) { if (!j || !j.key) throw new Error('کلید یادآوری هنوز ساخته نشده است؛ چند دقیقه دیگر دوباره بزنید.'); return j.key; }, function () { throw new Error('کلید یادآوری هنوز ساخته نشده است؛ چند دقیقه دیگر دوباره بزنید.'); }); }
  // subscribe this device (or renew it when iOS dropped it or the key changed) and put its push address on the branch the job reads
  function subscribe() {
    return Promise.all([navigator.serviceWorker.ready, pushKey(), P.box.get('sub')]).then(function (x) {
      var reg = x[0], key = x[1], was = x[2];
      return reg.pushManager.getSubscription().then(function (sub) {
        if (sub && was && was.key === key && was.endpoint === sub.endpoint) return null;
        return (sub ? sub.unsubscribe() : Promise.resolve()).then(function () { return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(key) }); }).then(function (n) {
          return C.create({ fetch: function (u, o) { return fetch(u, o); }, token: token() }).subscribe({ endpoint: n.endpoint, label: device(), old: was && was.endpoint }).then(function () { return P.box.set('sub', { endpoint: n.endpoint, key: key, at: Date.now() }); });
        });
      });
    }).then(function () { push.on = true; push.why = ''; });
  }
  function pushOn() {
    if (!canPush()) { msg = /iPhone|iPad/.test(navigator.userAgent) ? 'یادآوری فقط در Altis نصب‌شده کار می‌کند: در Safari دکمهٔ Share و بعد «Add to Home Screen» را بزنید، سپس از همان آیکون باز کنید و همین دکمه را بزنید.' : 'این مرورگر یادآوری ندارد.'; draw(); return; }
    msg = 'در حال روشن کردن…'; draw();
    Notification.requestPermission().then(function (p) { if (p !== 'granted') throw new Error('اجازهٔ اعلان داده نشد. در Settings ← Notifications ← Altis آن را روشن کنید.'); return subscribe(); })
      .then(function () { msg = 'یادآوری روشن شد. برای اطمینان «آزمون» را بزنید و گوشی را قفل کنید.'; }, function (e) { msg = 'روشن نشد: ' + String(e && e.message || e); }).then(draw);
  }
  function pushTest() {
    msg = 'در حال درخواست آزمون…'; draw();
    fetch('https://api.github.com/repos/' + C.REPO + '/actions/workflows/phone-nudge.yml/dispatches', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: 'claude/iran-stock-signals-excel-guqwon', inputs: { test: 'true' } }) })
      .then(function (r) { msg = r.status === 204 ? 'آزمون شروع شد. گوشی را قفل کنید؛ تا حدود دو دقیقه اعلان می‌آید و می‌گوید TSETMC جواب داد یا نه.' : 'آزمون شروع نشد: HTTP ' + r.status + (r.status === 403 ? ' (توکن باید «Actions: Read and write» هم داشته باشد)' : ''); }, function () { msg = 'آزمون شروع نشد: GitHub جواب نداد.'; }).then(draw);
  }
  // each opening: the reminder is still on? iOS can drop a subscription without telling the page
  function pushCheck() {
    if (inApp || !canPush()) return; P.box.get('sub').then(function (was) {
      if (!was) { push.on = false; redraw(); return; }
      if (Notification.permission !== 'granted') { push.on = false; push.why = 'اجازهٔ اعلان بسته شده است.'; redraw(); return; }
      if (!token()) return;
      return subscribe().catch(function (e) { push.on = false; push.why = String(e && e.message || e).slice(0, 120); }).then(redraw);
    });
  }

  function draw() {
    var S = state(), L = S.last, tk = !!token();
    var head = '<section class="card span12"><div class="hd"><h2>به‌روز شدن داده بدون رایانه</h2><span class="sub">از همین دستگاه</span></div>' +
      '<p>هر بار که Altis را با اینترنت ایران باز کنید، قیمت‌ها همان لحظه مستقیم از TSETMC خوانده می‌شوند؛ برای این کار به چیزی نیاز نیست جز خاموش بودن VPN.</p>' +
      '<p>سیگنال‌ها، پیش‌بینی‌ها و ربات تلگرام روی GitHub ساخته می‌شوند و GitHub به TSETMC دسترسی ندارد. با ثبت توکن، همین دستگاه داده را بعد از پایان هر جلسه برای آن‌ها می‌فرستد.</p></section>';
    if (inApp) { el.innerHTML = head + '<section class="card span12"><p>در برنامهٔ ویندوز این کار از منوی برنامه انجام می‌شود: کلید Alt را بزنید تا منو دیده شود، بعد Altis › «فرستادن دادهٔ بازار به Altis». این صفحه در برنامهٔ ویندوز کاری نمی‌کند.</p></section>'; return; }
    var form = tk
      ? '<p>توکن روی این دستگاه ثبت شده است.</p><div class="tools"><button class="btn" data-rl="run"' + (busy ? ' disabled' : '') + '>خواندن کامل و فرستادن همین حالا</button><button class="btn ghost" data-rl="clear">پاک کردن توکن</button></div>'
      : '<p>توکن GitHub را اینجا بچسبان. توکن فقط روی همین دستگاه می‌ماند و فقط به api.github.com فرستاده می‌شود. مرورگر آن را رمزگذاری نمی‌کند، پس آن را فقط با دسترسی به مخزن Signal بساز.</p>' +
        '<div class="tools"><input id="rltk" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…" style="flex:1;min-width:0"><button class="btn" data-rl="save">ثبت توکن</button></div>';
    var now = live ? '<p>' + (live.step === 'names' ? 'خواندن نمادها: ' + b(fa(live.done)) + ' از ' + b(fa(live.of)) : live.step === 'index' ? 'خواندن شاخص کل…' : live.step === 'tgju' ? 'خواندن طلا و ارز…' : live.step === 'send' ? 'فرستادن فایل به GitHub…' : 'شروع…') + '</p>' : '';
    var pq = S.quick, PB = window.AltisLive.state, pl = push.last;
    var rem = tk ? '<section class="card span12"><div class="hd"><h2>یادآوری خودکار پس از هر جلسه</h2><span class="sub">' + (push.on ? 'روشن' : 'خاموش') + '</span></div>' +
      '<p>بعد از پایان هر جلسه یک اعلان به این دستگاه می‌رسد و همان لحظه، بدون باز کردن Altis، داده خوانده و فرستاده می‌شود. اگر نشد، اعلان همین را می‌گوید و با زدن روی آن Altis باز می‌شود و دوباره می‌خواند.</p>' +
      '<div class="tools"><button class="btn" data-rl="push">' + (push.on ? 'ثبت دوبارهٔ یادآوری' : 'روشن کردن یادآوری') + '</button>' + (push.on ? '<button class="btn ghost" data-rl="ptest">آزمون</button>' : '') + '</div>' + (push.why ? '<p class="crit">' + esc(push.why) + '</p>' : '') +
      (pl ? '<p class="muted">آخرین بیدار شدن: ' + when(new Date(pl.at).toISOString()) + ' · ' + esc(pl.text || '') + ' (' + fa(Math.round(pl.ms / 1000)) + ' ثانیه)</p>' : '') + '</section>' : '';
    var q = '<table class="rows"><tbody><tr><td>خواندن مستقیم از TSETMC</td><td class="l">' + (PB.busy ? 'در حال خواندن…' : PB.code === 'ok' ? 'انجام شد، ' + when(new Date(PB.at).toISOString()) : PB.code === 'fail' ? '<span class="crit">انجام نشد: ' + esc(PB.why) + '</span>' : '—') + '</td></tr>' +
      (pq ? '<tr><td>فرستادن برای سیگنال‌ها</td><td class="l">' + esc(pq.text) + ' <span class="muted">' + when(pq.at) + '</span></td></tr>' : '') +
      (S.funds ? '<tr><td>فهرست سهامداران برای پیگیری اهرم و موج</td><td class="l">' + (S.funds.code === 'sent' ? fa(S.funds.ok) + ' شرکت فرستاده شد' : 'فرستاده نشد') + ' <span class="muted">' + when(S.funds.at) + '</span></td></tr>' : '') + '</tbody></table>';
    var last = L ? '<h3 class="grp">آخرین خواندن کامل (تاریخچهٔ همهٔ نمادها)</h3><table class="rows"><tbody>' +
      '<tr><td>آخرین جلسهٔ فرستاده‌شده</td><td class="l">' + b(jses(L.session)) + '</td></tr>' +
      '<tr><td>زمان خواندن</td><td class="l">' + when(L.at) + '</td></tr>' +
      '<tr><td>نمادهای خوانده‌شده</td><td class="l">' + b(fa(L.ok)) + ' از ' + b(fa(L.asked)) + (L.failed ? ' (' + fa(L.failed) + ' جواب نداد)' : '') + '</td></tr>' +
      '<tr><td>کامل بود</td><td class="l">' + (L.complete ? 'بله' : 'نه؛ دفعهٔ بعد دوباره خوانده می‌شود') + '</td></tr></tbody></table>' : '';
    var err = S.err ? '<p class="crit">آخرین خطا (' + when(S.err.at) + '): ' + esc(S.err.why) + '</p>' : '';
    el.innerHTML = head + '<section class="card span12"><div class="hd"><h2>توکن و وضعیت</h2></div>' + form + now + (msg ? '<p>' + esc(msg) + '</p>' : '') + q + err + last + '</section>' + rem;
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-rl]'); if (!t || !el || !el.contains(t)) return;
    var a = t.getAttribute('data-rl');
    if (a === 'save') {
      var inp = document.getElementById('rltk'), v = String(inp && inp.value || '').trim();
      msg = 'در حال بررسی توکن…'; draw();
      C.create({ fetch: function (u, o) { return fetch(u, o); }, token: v }).check().then(function () {
        store(TK, v); P.box.set('token', v); msg = 'توکن ثبت شد.'; draw(); V.run(true);
      }, function (x) { msg = String(x && x.message || x); draw(); });
    } else if (a === 'push') pushOn(); else if (a === 'ptest') pushTest();
    else if (a === 'clear') { store(TK, null); P.box.set('token', null); msg = 'توکن پاک شد؛ از این دستگاه چیزی فرستاده نمی‌شود.'; draw(); }
    else if (a === 'run') { msg = ''; runOnce(true); draw(); }
  });

  window.MarketRelay = { render: function (R, target) { el = target; draw(); P.box.get('push').then(function (x) { push.last = x; if (x) redraw(); }); }, run: runOnce, step: step };
  V.wantOptions = function () { return !inApp && !!token(); };
  // the service worker cannot read localStorage: it gets the token from the box; a phone where only the box has it gets it back
  P.box.get('token').then(function (b2) { var t = token(); if (t && t !== b2) P.box.set('token', t); else if (!t && b2) store(TK, b2); pushCheck(); });
  V.after(step); if (V.state.code === 'ok') step(V.state);
})();
