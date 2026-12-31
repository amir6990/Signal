/* Altis · fundamental analysis and simulated financial statements (phase 5, second half).
 * Routes: #/fa            valuation table of every listed share
 *         #/fa/<insCode>  one share: TSETMC's EPS block, Codal letters and a projection model the user fills in
 * Sources, read live by the browser:
 *   ClosingPrice/GetMarketWatch            price and EPS per instrument (the EPS is the company's own forecast, the
 *                                          same figure TSETMC shows as estimatedEPS; its P/E equals price ÷ that EPS)
 *   Instrument/GetInstrumentInfo/{ins}     estimatedEPS, sectorPE, psr (sales per share), shares, sector
 *   Codal/GetPreparedDataByInsCode/{n}/{ins}  titles and dates of the company's Codal letters
 * Industry and market value come from the dashboard's own daily build (dash.json).
 * Nothing here is our forecast. The projection model starts from sourced numbers only and every assumption is the
 * user's; it is labelled as a projection. Codal statement figures need the desktop app in Iran, so the page says so.
 *   ../hub/data/codal.json, codal-status.json  what the desktop app in Iran read from Codal (letters with links, trailing EPS
 *   from the statements) and when it last reported; hub/js/core/codalwatch.js publishes both. Absent → said so, nothing guessed.
 *   window.mktApp (only inside the Windows app «Altis», market-desktop/preload.js): the app's own Codal reader on this
 *   computer, no token; its records are merged in (newer per symbol wins), its status replaces the published one, and a symbol
 *   page the reader does not have yet is read on the spot. */
(function () {
  'use strict';
  var M = window.MK; if (!M) return;
  var fa = M.fa, num = M.num, pct = M.pct, esc = M.esc, tone = M.tone, b = M.b, toman = M.toman;
  var api = null, el = null, W = null, Wload = null, Wt = 0, D = {};
  var S = { ind: '', q: '', pos: false, sort: 'gap', dir: 1, lim: 80 };
  var MW = 'ClosingPrice/GetMarketWatch?market=0&industrialGroup=&showTraded=false&withBestLimits=false&hEven=0&RefID=0';
  var NA = '<span class="muted">—</span>';
  function z(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
  function n0(v) { var x = typeof v === 'string' ? parseFloat(v) : v; return typeof x === 'number' && isFinite(x) ? x : null; }
  function med(a) { if (!a.length) return null; a = a.slice().sort(function (x, y) { return x - y; }); var m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }
  function card(span, title, sub, body, id) { return '<section class="card ' + span + '"' + (id ? ' id="' + id + '"' : '') + '><div class="hd"><h2>' + title + '</h2>' + (sub ? '<span class="sub">' + sub + '</span>' : '') + '</div>' + body + '</section>'; }
  function boot(t) { return '<div class="boot"><div class="spin"></div><p>' + t + '</p></div>'; }
  function hm(d) { return fa(d.toLocaleTimeString('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' })); }
  // a device without the Tehran zone or the Persian calendar falls back to UTC + 3:30, so the page still opens
  function mkFmt(loc, o) { try { return new Intl.DateTimeFormat(loc, o); } catch (e) { var p = {}; for (var k in o) if (k !== 'timeZone') p[k] = o[k]; p.timeZone = 'UTC'; var f; try { f = new Intl.DateTimeFormat(loc, p); } catch (e2) { f = new Intl.DateTimeFormat('en', p); } return { format: function (d) { return f.format(new Date(+d + 3.5 * 36e5)); } }; } }
  var fD = mkFmt('fa-IR-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Tehran' });
  function jd(s) { var t = Date.parse(String(s || '') + '+03:30'); return t ? fa(fD.format(new Date(t))) : '—'; }

  /* ---------- data ---------- */
  function loadW(force) {
    if (W && !force && Date.now() - Wt < 120000) return Promise.resolve(W);
    if (Wload) return Wload;
    Wload = api.tse(MW, 90000).catch(function () { return api.tse(MW, 90000); }).then(function (j) {
      var L = [], by = {};
      (j.marketwatch || []).forEach(function (x) {
        var r0 = api.by(String(x.insCode)); if (!r0) return;           // keep the shares the dashboard lists
        var p = x.pcl > 1 ? x.pcl : x.py > 1 ? x.py : null, eps = z(x.eps) || null;
        var r = { ins: r0.ins, s: r0.s, n: r0.n, ind: r0.ind, mk: r0.mk, mcap: r0.mcap || null, v: r0.v || 0, p: p, eps: eps,
          pe: p && eps > 0 ? p / eps : null, ey: p && eps ? eps / p : null };
        L.push(r); by[r.ins] = r;
      });
      var g = {}; L.forEach(function (r) { if (r.pe) (g[r.ind] = g[r.ind] || []).push(r.pe); });
      var im = {}; Object.keys(g).forEach(function (k) { if (g[k].length >= 3) im[k] = { m: med(g[k]), n: g[k].length }; });
      L.forEach(function (r) { var o = im[r.ind]; r.im = o ? o.m : null; r.imn = o ? o.n : 0; r.gap = r.pe && r.im ? r.pe / r.im - 1 : null; });
      W = { L: L, by: by, im: im, at: new Date() }; Wt = Date.now(); Wload = null; return W;
    }).catch(function (e) { Wload = null; throw e; });
    return Wload;
  }
  function loadOne(ins) {
    var d = D[ins] = D[ins] || { ins: ins };
    if (d.p && Date.now() - d.t < 300000) return d.p;
    d.t = Date.now();
    d.p = Promise.all([
      api.tse('Instrument/GetInstrumentInfo/' + ins, 40000).then(function (j) { d.ii = j.instrumentInfo || {}; delete d.iiErr; }, function (e) { d.iiErr = e.message || 'خطا'; }),
      api.tse('Codal/GetPreparedDataByInsCode/60/' + ins, 40000).then(function (j) { d.cd = j.preparedData || []; delete d.cdErr; }, function (e) { d.cdErr = e.message || 'خطا'; })
    ]).then(function () { d.p = null; if (d.iiErr && d.cdErr) d.t = 0; return d; });
    return d.p;
  }

  /* ---------- Codal as read by the user's desktop app in Iran ---------- */
  // In the Windows app «Altis» (market-desktop) the app reads Codal itself and hands it over as window.mktApp;
  // its records are merged with Finance Hub's published codal.json, the newer record of each symbol wins.
  var APP = window.mktApp && typeof window.mktApp.codal === 'function' ? window.mktApp : null, ASK = {};
  var C = null, Cload = null, Ct = 0, STALE = 26 * 36e5;
  function nk(s) { return String(s == null ? '' : s).replace(/[۰-۹]/g, function (c) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(c); }).replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\u200d\u200e\u200f\u0640\s\-–—_]/g, ''); }
  function getJ(f) { return fetch('../hub/data/' + f + '?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { if (r.status === 404) return null; if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); }
  function loadC() {
    if (C && Date.now() - Ct < 300000) return Promise.resolve(C);
    if (Cload) return Cload;
    var bad = function (e) { return { err: (e && e.message) || 'خطا' }; };
    Cload = Promise.all([getJ('codal.json').catch(bad), getJ('codal-status.json').catch(bad), APP ? Promise.resolve().then(function () { return APP.codal(); }).catch(function () { return null; }) : null]).then(function (a) {
      var j = a[0], s = a[1], A = a[2], S = j && !j.err && j.stores && j.stores['hub.codal.v1'], AS = A && A.store, by = {};
      if (S && S.data) Object.keys(S.data).forEach(function (k) { by[nk(k)] = S.data[k]; });
      if (AS && AS.data) Object.keys(AS.data).forEach(function (k) { var E = AS.data[k], kk = nk(k); if (E && (!by[kk] || (E.at || 0) >= (by[kk].at || 0))) by[kk] = E; });
      var st = s && !s.err ? s : null, ast = (A && A.status) || null;
      C = { pub: (j && j.publishedAt) || null, at: (S && S.at) || null, by: by, n: Object.keys(by).length, st: ast || st, app: !!ast, err: ast ? null : (j && j.err) || (s && s.err) || null, none: !S && !st && !ast };
      Ct = Date.now(); Cload = null; return C;
    });
    return Cload;
  }
  function tms(t) { var x = typeof t === 'number' ? t : Date.parse(t || ''); return isFinite(x) && x > 0 ? x : 0; }
  function ago(t) { var m = (Date.now() - tms(t)) / 6e4; if (!tms(t) || m < 0) return '—'; return m < 60 ? fa(Math.max(1, Math.round(m))) + ' دقیقه پیش' : m < 2880 ? fa(Math.round(m / 60)) + ' ساعت پیش' : fa(Math.round(m / 1440)) + ' روز پیش'; }
  var fDT = mkFmt('fa-IR', { timeZone: 'Asia/Tehran', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  function when(t) { return tms(t) ? fDT.format(new Date(tms(t))) : '—'; }
  function jl(t) { return t ? fa(String(t).slice(0, 16)) : '—'; }
  function codalUrl(u) { u = String(u || ''); return /^https:\/\/(www\.)?codal\.ir\//i.test(u) ? u : ''; }
  // state of the feed: none (never received), stale (no sign of life for 26 h), down (the PC says Codal does not answer), ok
  function cstate() {
    if (!C) return { k: 'wait' };
    if (C.none) return { k: 'none' };
    var st = C.st, last = Math.max(tms(st && st.at), tms(C.pub));
    if (Date.now() - last > STALE) return { k: 'stale', last: last };
    if (st && st.reach === 'no') return { k: 'down', last: last };
    return { k: 'ok', last: last };
  }
  var NONE = 'کدال فقط از داخل ایران جواب می‌دهد. برنامهٔ ویندوزی «Altis» آن را خودش روی رایانهٔ شما می‌خواند و همان‌جا نشان می‌دهد؛ برای این نسخهٔ وب و گوشی، Altis آن را با همان توکن GitHub که برای «فرستادن دادهٔ بازار به Altis» ثبت شده منتشر می‌کند. تا وقتی چیزی منتشر نشده، این بخش خالی می‌ماند و هیچ عددی جایش حدس زده نمی‌شود.';
  var APPNOTE = 'این بخش را خود «Altis» روی همین رایانه از کدال می‌خواند: تا وقتی صورت مالی خوانده‌نشده هست، پشت سر هم و آهسته، به‌علاوهٔ هر نمادی که صفحه‌اش را باز کنید. کدال به رایانه‌ای که زیاد درخواست بفرستد تا یک یا دو ساعت جواب نمی‌دهد؛ برای همین برنامه آهسته و با فاصلهٔ یکنواخت می‌خواند و هر صورت مالی را فقط یک بار باز می‌کند. با توکن GitHub، فهرست اطلاعیه‌ها ساعتی یک بار از BrsApi می‌آید و سهمیهٔ کدال فقط خرج صورت‌های مالی می‌شود؛ بی توکن، فهرست هم از خود کدال خوانده می‌شود. کدال فقط از IP ایران جواب می‌دهد، پس فیلترشکن باید خاموش باشد.';
  // Codal limits this address: the wait, in place of «did not answer»
  function heldNow(st) { return st && st.holdUntil && tms(st.holdUntil) > Date.now(); }
  // how complete the reading is (readers since 2026-12-25 report it; older ones do not)
  function cover(st) {
    var c = st && st.coverage; if (!c || !c.universe) return '';
    var left = c.waiting, pace = st.pace && st.pace.perHour, hrs = left && c.pages && pace ? Math.max(1, Math.round(c.pages / pace)) : 0;
    return '<div class="stat"><div class="t">پوشش کدال</div><div class="v">' + b(num(c.read)) + ' از ' + b(num(c.universe)) + '</div><div class="s">' + b(num(c.withEps)) + ' با EPS از صورت مالی' + (c.noEps ? '، ' + b(num(c.noEps)) + ' بدون صورت مالی خواندنی' : '') + '</div></div>' +
      '<div class="stat"><div class="t">در نوبت خواندن</div><div class="v">' + (left ? b(num(left)) : 'کامل') + '</div><div class="s">' + (left ? 'حداکثر ' + b(num(pace || 30)) + ' درخواست در ساعت' + (hrs ? '؛ با همین سرعت حدود ' + b(num(hrs)) + ' ساعت روشن بودن برنامه' : '') : 'فقط صورت‌های مالی تازه خوانده می‌شود') + '</div></div>' +
      (c.list ? '<div class="stat"><div class="t">فهرست اطلاعیه‌ها</div><div class="v sm">' + b(ago(c.list.at)) + '</div><div class="s">' + (c.list.on ? 'از BrsApi؛ برای فهرست چیزی از کدال خواسته نمی‌شود' : 'از BrsApi نرسید؛ فهرست از خود کدال خوانده می‌شود') + '</div></div>' : '');
  }
  // what Codal answered, request by request (status.journal, newest first): the exact last result, never a guess
  var JK = { feed: 'فهرست کل بازار', search: 'اطلاعیه‌های', page: 'صورت مالی', history: 'بازخوانی گذشته' };
  function jcode(c) { c = String(c || ''); if (c === 'HTTP 200') return ['جواب داد', 'good']; if (c === 'HTTP 429') return ['محدود کرد', 'crit']; if (c === 'captcha') return ['کد امنیتی خواست', 'crit'];
    if (/TIMED_OUT|ETIMEDOUT|CONNECT_TIMEOUT|^timeout/.test(c)) return ['وصل نشد، مهلت تمام شد', 'crit']; if (/NAME_NOT|ENOTFOUND|EAI_AGAIN|INTERNET_DISC/.test(c)) return ['اینترنت یا نشانی در دسترس نبود', 'crit']; return [/^HTTP/.test(c) ? 'خطا داد' : 'وصل نشد', 'crit']; }
  function jwhat(x) { return (JK[x.k] || 'درخواست') + (x.s ? ' ' + esc(x.s) : ''); }
  function jgot(x) { return x.code !== 'HTTP 200' || x.n == null ? '' : x.k === 'page' ? (x.n ? 'جدول صورت مالی خوانده شد' : 'صفحه جدول نداشت') : b(num(x.n)) + ' اطلاعیه'; }
  function journal(st) {
    var J = (st && st.journal) || []; if (!J.length) return '';
    var x = J[0], c = jcode(x.code), code = '<span dir="ltr">' + esc(x.code) + '</span>';
    return '<p class="note"><b>آخرین پاسخ کدال:</b> ' + b(when(x.t)) + ' · ' + jwhat(x) + ' · <span class="' + c[1] + '">' + c[0] + '</span> (' + code + ')' + (jgot(x) ? ' · ' + jgot(x) : '') + (st.next ? ' · نوبت بعد ' + b(when(st.next)) : '') + (st.app ? ' · Altis ' + esc(st.app) : '') + '</p>' +
      '<details><summary class="note">' + num(J.length) + ' درخواست آخر به کدال</summary><table class="rows"><tbody>' + J.map(function (y) { var d = jcode(y.code);
        return '<tr><td class="l">' + jwhat(y) + '</td><td><span class="' + d[1] + '">' + d[0] + '</span> <span class="sm" dir="ltr">' + esc(y.code) + '</span></td><td>' + jgot(y) + '</td><td>' + b(when(y.t)) + '</td></tr>'; }).join('') + '</tbody></table></details>';
  }
  // the app's own reader: when it last read Codal, whether Codal answered, how much it holds
  function cstripApp() {
    var st = C.st, tag = !st.lastTry ? '<span class="dim">هنوز نخوانده</span>' : heldNow(st) ? '<span class="accent">کدال موقتاً محدود کرده · ادامه از ' + b(when(st.holdUntil)) + '</span>' : st.reach === 'ok' ? '<span class="good">کدال جواب می‌دهد</span>' : '<span class="crit">کدال جواب نداد</span>';
    return card('span12', 'کدال · خوانده‌شده در همین برنامه', tag, '<div class="stats">' +
      '<div class="stat"><div class="t">آخرین خواندن موفق کدال</div><div class="v sm">' + (st.lastOk ? b(ago(st.lastOk)) : '—') + '</div><div class="s">' + (st.lastOk ? b(when(st.lastOk)) : 'هنوز موفق نشده') + '</div></div>' +
      '<div class="stat"><div class="t">آخرین تلاش</div><div class="v sm">' + (st.lastTry ? b(ago(st.lastTry)) : '—') + '</div><div class="s">' + (st.next ? 'نوبت بعد ' + b(when(st.next)) : 'اولین خواندن چند ثانیه پس از باز شدن برنامه') + '</div></div>' +
      (cover(st) || '<div class="stat"><div class="t">نمادهای دارای دادهٔ کدال</div><div class="v">' + b(num(C.n)) + '</div><div class="s">' + b(num(st.withEps || 0)) + ' با EPS از صورت مالی در همین برنامه</div></div>') +
      '<div class="stat"><div class="t">تازه‌ترین اطلاعیه</div><div class="v sm">' + (st.newestLetter ? b(jl(st.newestLetter)) : '—') + '</div><div class="s">' + b(num(st.letters || 0)) + ' اطلاعیه در حافظهٔ برنامه</div></div>' +
      '</div>' + (st.reach === 'no' && st.why ? '<p class="note">پیام برنامه: ' + esc(st.why) + '</p>' : '') + journal(st) +
      '<div class="tools"><button class="btn sm" data-fa="codalnow">خواندن کدال همین حالا</button></div><p class="note">' + APPNOTE + '</p>');
  }
  function cstrip(compact) {
    var x = cstate(), st = C && C.st;
    if (x.k === 'wait') return '';
    if (C.app) return cstripApp();
    if (x.k === 'none') return card('span12', 'دادهٔ کدال از رایانهٔ شما', '<span class="crit">هنوز نرسیده</span>', '<div class="empty">هنوز هیچ دادهٔ کدالی از رایانهٔ شما نرسیده است' + (C.err ? ' (' + esc(C.err) + ')' : '') + '. ' + NONE + '</div>');
    var tag = x.k === 'ok' ? '<span class="good">به‌روز</span>' : x.k === 'down' && heldNow(st) ? '<span class="accent">کدال موقتاً محدود کرده · ادامه از ' + b(when(st.holdUntil)) + '</span>' : x.k === 'down' ? '<span class="crit">کدال از رایانه جواب نمی‌دهد</span>' : '<span class="crit">کهنه: بیش از ۲۶ ساعت خبری نیست</span>';
    var body = '<div class="stats">' +
      '<div class="stat"><div class="t">آخرین گزارش رایانه</div><div class="v sm">' + b(ago(x.last)) + '</div><div class="s">' + b(when(x.last)) + '</div></div>' +
      '<div class="stat"><div class="t">آخرین خواندن موفق کدال</div><div class="v sm">' + (st && st.lastOk ? b(ago(st.lastOk)) : '—') + '</div><div class="s">' + (st ? (st.reach === 'ok' ? 'کدال جواب می‌دهد' : st.reach === 'no' ? 'کدال جواب نداد' : 'هنوز بررسی نشده') : 'گزارش وضعیت هنوز نرسیده (نسخهٔ قدیمی برنامه)') + '</div></div>' +
      (cover(st) || '<div class="stat"><div class="t">نمادهای خوانده‌شده</div><div class="v">' + b(num(C.n)) + '</div><div class="s">' + (st ? b(num(st.withEps || 0)) + ' با EPS از صورت مالی' : '') + '</div></div>') +
      '<div class="stat"><div class="t">تازه‌ترین اطلاعیه</div><div class="v sm">' + (st && st.newestLetter ? b(jl(st.newestLetter)) : '—') + '</div><div class="s">دادهٔ کدال منتشرشده ' + (C.pub ? b(ago(C.pub)) : '—') + '</div></div>' +
      '</div>' + (x.k !== 'ok' && st && st.why ? '<p class="note">پیام رایانه: ' + esc(st.why) + '</p>' : '') + journal(st) +
      (x.k === 'stale' ? '<p class="note">یعنی رایانه خاموش است، برنامه بسته است، فیلترشکن روشن است یا توکن GitHub کار نمی‌کند. ربات تلگرام هم همین را خبر می‌دهد.</p>' : '');
    return card('span12', 'دادهٔ کدال از رایانهٔ شما', tag, compact ? body : body);
  }
  function codalPc(sym, p) {
    var x = cstate();
    if (x.k === 'wait') return card('span12', 'کدال از رایانهٔ شما', '', boot('در حال خواندن…'));
    if (x.k === 'none') return cstrip();
    var E = C.by[nk(sym)], TT = C.app ? 'کدال · خوانده‌شده در همین برنامه' : 'کدال از رایانهٔ شما';
    if (!E && C.app && sym) {
      // the app reads this symbol now; the page is drawn again when it is done
      var q = ASK[nk(sym)];
      if (!q) { q = ASK[nk(sym)] = { on: true }; APP.codalSym(sym).then(function (r) { q.on = false; if (!r || !r.ok) q.why = (r && r.why) || 'کدال جواب نداد'; Ct = 0; return loadC(); }, function (e) { q.on = false; q.why = (e && e.message) || 'خطا'; }).then(function () { if (!document.activeElement || !document.activeElement.closest('input,select')) go(); }); }
      if (q.on) return card('span12', TT, '', boot('در حال خواندن این نماد از کدال…'));
      return card('span12', TT, '', '<div class="empty">این نماد از کدال خوانده نشد: ' + esc(q.why || '') + '. عددی حدس زده نشد. <button class="btn sm" data-fa="codalsym" data-sym="' + esc(sym) + '">دوباره بخوان</button></div><p class="note">' + APPNOTE + '</p>');
    }
    if (!E) return card('span12', 'کدال از رایانهٔ شما', 'آخرین گزارش رایانه ' + b(ago(x.last)), '<div class="empty">این نماد هنوز در نوبت خواندن از کدال است. رایانه اول نمادهای میز اقدام و بعد همهٔ سهم‌ها را به ترتیب ارزش بازار می‌خواند.</div>');
    var e = E.eps, eu = e && codalUrl(e.url), html;
    if (e && typeof e.ttm === 'number') {
      html = '<div class="stats">' +
        '<div class="stat"><div class="t">EPS دوازده‌ماهه از صورت مالی</div><div class="v">' + b(num(e.ttm), e.ttm < 0 ? 'crit' : 'accent') + '</div><div class="s">ریال · ' + esc(e.how || '') + '</div></div>' +
        '<div class="stat"><div class="t">P/E با همین EPS</div><div class="v">' + (p && e.ttm > 0 ? b(num(p / e.ttm, 1)) : e.ttm < 0 ? 'زیان' : '—') + '</div><div class="s">قیمت پایانی ÷ EPS دوازده‌ماهه</div></div>' +
        '<div class="stat"><div class="t">آخرین صورت مالی</div><div class="v sm">' + b(fa(e.end || '')) + '</div><div class="s">' + fa(e.months || '') + ' ماهه · ' + (e.audited ? 'حسابرسی‌شده' : 'حسابرسی‌نشده') + (e.cons ? ' · تلفیقی' : '') + '</div></div>' +
        '</div>' + (eu ? '<p class="note"><a href="' + esc(eu) + '" target="_blank" rel="noopener">همین صورت مالی در کدال</a>' + (e.title ? ' · ' + esc(e.title) : '') + '</p>' : '') +
        (E.skip ? '<p class="note"><span class="accent">صورت مالی تازه‌تری هم منتشر شده که خوانده نشد:</span> ' + (codalUrl(E.skip.url) ? '<a href="' + esc(codalUrl(E.skip.url)) + '" target="_blank" rel="noopener">' + esc(E.skip.title || '') + '</a>' : esc(E.skip.title || '')) + ' · ' + esc(E.skip.why || '') + '. EPS بالا از صورت مالی دورهٔ قبلی است.</p>' : '');
    } else html = '<div class="empty">EPS دوازده‌ماهه از صورت مالی خوانده نشد: ' + esc(E.why || 'صورت مالی در اطلاعیه‌های خوانده‌شده نبود') + '. عددی حدس زده نشد.</div>';
    var L = (E.letters || []).slice(0, 12), rows = L.map(function (l) { var u = codalUrl(l.url);
      return '<tr><td class="l">' + (u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(l.title || '') + '</a>' : esc(l.title || '')) + '</td><td>' + b(jl(l.t)) + '</td></tr>'; }).join('');
    return card('span12', TT, 'این نماد ' + b(ago(E.seen || E.at)) + ' بررسی شد' + (C.app ? ' · ' + b(when(E.seen || E.at)) : ' · گزارش رایانه ' + b(ago(x.last))), html +
      (rows ? '<h3 class="sub">اطلاعیه‌های اخیر · ' + num(L.length) + '</h3><table class="rows"><tbody>' + rows + '</tbody></table>' : '<div class="empty">اطلاعیه‌ای برای این نماد خوانده نشد.</div>') +
      '<p class="note">' + (C.app ? 'این بخش روی همین رایانه در ایران از کدال خوانده شده است (Altis، یا Finance Hub اگر رکوردش تازه‌تر بود)' : 'این بخش را برنامهٔ ویندوزی Altis (یا Finance Hub) روی رایانهٔ شما در ایران از کدال خوانده و منتشر کرده است') + '؛ عنوان، تاریخ و پیوند همان کدال است.' + (C.app ? ' فهرست اطلاعیه‌ها ممکن است از BrsApi آمده باشد.' : ' اینجا فقط اطلاعیه‌هایی می‌آید که رایانه از خود کدال خوانده است؛ فهرست تازه‌تر در «نامه‌های کدال» همین صفحه از TSETMC است.') + ' اگر صورت مالی ۱۲ ماهه نباشد، EPS دوازده‌ماهه = دورهٔ جاری + سال مالی قبل − همان دورهٔ سال قبل، همه از همان صورت مالی.</p>');
  }

  /* ---------- list ---------- */
  function th(c) { return '<th class="' + (c[2] ? 'l ' : '') + 'srt' + (S.sort === c[0] ? ' on' : '') + '" data-fasort="' + c[0] + '">' + c[1] + (S.sort === c[0] ? (S.dir < 0 ? ' ▾' : ' ▴') : '') + '</th>'; }
  var XL = null;        // the filtered list as last drawn, for the Excel file
  function list() {
    W.L.forEach(function (r) { var E = C && C.by[nk(r.s)], t = E && E.eps && typeof E.eps.ttm === 'number' ? E.eps.ttm : null; r.ttm = t; r.pet = t > 0 && r.p ? r.p / t : null; });
    var q = S.q, L = W.L.filter(function (r) {
      if (S.ind && r.ind !== S.ind) return false;
      if (S.pos && !(r.eps > 0)) return false;
      return !q || r.s.indexOf(q) >= 0 || r.n.indexOf(q) >= 0;
    });
    var k = S.sort, d = S.dir;
    L.sort(function (a, c) {
      var x = a[k], y = c[k];
      if (k === 's' || k === 'n' || k === 'ind') return d * String(x).localeCompare(String(y), 'fa');
      if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return d * (x - y);
    });
    XL = L;
    var withEps = W.L.filter(function (r) { return r.eps; }).length, pos = W.L.filter(function (r) { return r.eps > 0; }).length;
    var allPe = med(W.L.filter(function (r) { return r.pe; }).map(function (r) { return r.pe; }));
    var inds = Array.from(new Set(W.L.map(function (r) { return r.ind; }))).sort(function (a, c) { return a.localeCompare(c, 'fa'); });
    var head = card('span12', 'تحلیل بنیادی', num(W.L.length) + ' سهم · TSETMC ساعت ' + b(hm(W.at)),
      '<div class="stats">' +
      '<div class="stat"><div class="t">سهم‌هایی که EPS پیش‌بینی دارند</div><div class="v">' + b(num(withEps)) + '</div><div class="s">' + b(num(pos)) + ' با سود، ' + b(num(withEps - pos)) + ' با زیان</div></div>' +
      '<div class="stat"><div class="t">میانهٔ P/E بازار</div><div class="v">' + b(num(allPe, 1)) + '</div><div class="s">فقط سهم‌های سودده</div></div>' +
      '<div class="stat"><div class="t">صنعت‌هایی که میانه دارند</div><div class="v">' + b(num(Object.keys(W.im).length)) + '</div><div class="s">صنعت با دست‌کم ۳ سهم سودده</div></div>' +
      '</div>');
    var tools = '<div class="tools"><input id="faq" placeholder="نماد یا نام" value="' + esc(S.q) + '">' +
      '<select id="faind"><option value="">همهٔ صنعت‌ها</option>' + inds.map(function (x) { return '<option' + (x === S.ind ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select>' +
      '<label class="chk"><input type="checkbox" id="fapos"' + (S.pos ? ' checked' : '') + '> فقط سودده</label></div>';
    var cols = [['s', 'نماد', 1], ['ind', 'صنعت', 1], ['p', 'قیمت پایانی'], ['eps', 'EPS پیش‌بینی شرکت'], ['pe', 'P/E'], ['im', 'میانهٔ P/E صنعت'], ['gap', 'فاصله با میانه'], ['ey', 'بازده سود'], ['ttm', 'EPS ۱۲ ماهه (کدال)'], ['pet', 'P/E کدال'], ['mcap', 'ارزش بازار'], ['v', 'ارزش معاملات']];
    var rows = L.slice(0, S.lim).map(function (r) {
      return '<tr><td class="l"><a class="symlink" href="#/fa/' + esc(r.ins) + '"><span class="sym">' + esc(r.s) + '</span><span class="sn">' + esc(r.n) + '</span></a></td>' +
        '<td class="l"><span class="sm">' + esc(r.ind) + '</span></td>' +
        '<td>' + (r.p ? b(num(r.p)) : NA) + '</td>' +
        '<td>' + (r.eps ? b(num(r.eps), r.eps < 0 ? 'crit' : '') : NA) + '</td>' +
        '<td>' + (r.pe ? b(num(r.pe, 1)) : r.eps < 0 ? '<span class="crit sm">زیان</span>' : NA) + '</td>' +
        '<td>' + (r.im ? b(num(r.im, 1)) : NA) + '</td>' +
        '<td>' + (r.gap != null ? b(pct(r.gap, 0), tone(-r.gap)) : NA) + '</td>' +
        '<td>' + (r.ey != null ? b(pct(r.ey, 1, false), r.ey < 0 ? 'crit' : '') : NA) + '</td>' +
        '<td>' + (r.ttm != null ? b(num(r.ttm), r.ttm < 0 ? 'crit' : '') : NA) + '</td>' +
        '<td>' + (r.pet ? b(num(r.pet, 1)) : r.ttm < 0 ? '<span class="crit sm">زیان</span>' : NA) + '</td>' +
        '<td>' + (r.mcap ? b(toman(r.mcap)) : NA) + '</td>' +
        '<td>' + (r.v > 0 ? b(toman(r.v)) : NA) + '</td></tr>';
    }).join('');
    var body = tools + (L.length ? '<div class="scroll"><table class="rows"><thead><tr>' + cols.map(th).join('') + '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      (L.length > S.lim ? '<button class="btn more" data-fa="more">' + num(L.length - S.lim) + ' سهم دیگر</button>' : '') : '<div class="empty">سهمی با این شرط نیست.</div>') +
      '<p class="note">EPS همان «EPS پیش‌بینی» است که TSETMC از پیش‌بینی خود شرکت نشان می‌دهد؛ ما آن را تخمین نمی‌زنیم. P/E = قیمت پایانی ÷ همین EPS. ' +
      'میانهٔ صنعت از سهم‌های سوددهِ همین جدول حساب شده و صنعتی که کمتر از ۳ سهم سودده دارد میانه ندارد. «فاصله با میانه» منفی یعنی P/E سهم کمتر از میانهٔ صنعت است؛ ' +
      'این فقط یک مقایسه است و نه نشانهٔ ارزندگی یا توصیهٔ معامله. صنعت و ارزش بازار از دادهٔ روزانهٔ خود داشبورد است. برای صورت مالی شبیه‌سازی‌شده روی نماد بزنید. ' +
      '«EPS ۱۲ ماهه (کدال)» را رایانهٔ شما از آخرین صورت مالی خود شرکت در کدال خوانده است؛ برای نمادی که هنوز خوانده نشده خالی است.</p>';
    el.innerHTML = head + cstrip() + card('span12', 'جدول ارزش‌گذاری', num(L.length) + ' سهم', body);
  }

  /* ---------- one share ---------- */
  var FIELDS = [
    ['sales', 'فروش سال پایه', 'میلیارد تومان'], ['g', 'رشد فروش', '٪'], ['gm', 'حاشیهٔ سود ناخالص', '٪ فروش'], ['opex', 'هزینه‌های عمومی، اداری و فروش', '٪ فروش'],
    ['oth', 'سایر درآمدها و هزینه‌ها (خالص)', 'میلیارد تومان'], ['fin', 'هزینهٔ مالی', 'میلیارد تومان'], ['tax', 'نرخ مالیات', '٪'], ['sh', 'تعداد سهام', 'سهم']
  ];
  function key(ins) { return 'fa-model-' + ins; }
  function defaults(d) {
    var ii = d.ii || {}, e = ii.eps || {}, sh = z(ii.zTitad), sps = n0(e.psr);
    var base = { sales: sh && sps > 0 ? Math.round(sh * sps / 1e10) : null, g: 0, gm: null, opex: null, oth: 0, fin: 0, tax: 25, sh: sh };
    return [Object.assign({}, base), Object.assign({}, base)];
  }
  function model(d) {
    if (d.m) return d.m;
    var saved = null; try { saved = JSON.parse(localStorage.getItem(key(d.ins)) || 'null'); } catch (x) {}
    d.m = saved && saved.length === 2 ? saved : defaults(d); return d.m;
  }
  function run(a) {
    if (!(a.sales > 0) || a.gm == null || a.opex == null || !(a.sh > 0)) return null;
    var s = a.sales * (1 + (a.g || 0) / 100), gp = s * a.gm / 100, op = gp - s * a.opex / 100, pbt = op + (a.oth || 0) - (a.fin || 0);
    var tx = pbt > 0 ? pbt * (a.tax || 0) / 100 : 0, ni = pbt - tx;
    return { s: s, gp: gp, ox: s * a.opex / 100, op: op, oth: a.oth || 0, fin: a.fin || 0, pbt: pbt, tx: tx, ni: ni, eps: ni * 1e10 / a.sh };
  }
  function bt(v) { return v == null ? NA : b(num(v), v < 0 ? 'crit' : ''); }
  function one(ins) {
    var d = D[ins] || { ins: ins }, r = W && W.by[ins], r0 = api.by(ins) || {}, ii = d.ii || {}, e = ii.eps || {};
    var est = n0(e.estimatedEPS), spe = z(e.sectorPE), sps = n0(e.psr), sh = z(ii.zTitad), p = r && r.p;
    var title = esc(r0.s || ii.lVal18AFC || ins) + ' · ' + esc(r0.n || ii.lVal30 || '');
    var top = card('span12', title, '<a href="#/fa">جدول ارزش‌گذاری</a> · <a href="#/sym/' + esc(ins) + '">صفحهٔ نماد</a> · <a href="#/ta/' + esc(ins) + '">تکنیکال</a> · <a href="https://www.tsetmc.com/instInfo/' + esc(ins) + '" target="_blank" rel="noopener">TSETMC</a>',
      d.iiErr && !d.ii ? '<div class="empty">اطلاعات این نماد از TSETMC نرسید (' + esc(d.iiErr) + '). <button class="btn sm" data-fa="reload">دوباره بخوان</button></div>' :
      '<div class="stats">' +
      '<div class="stat"><div class="t">قیمت پایانی</div><div class="v">' + (p ? b(num(p)) : '—') + '</div><div class="s">ریال</div></div>' +
      '<div class="stat"><div class="t">EPS پیش‌بینی شرکت</div><div class="v">' + (est != null ? b(num(est), est < 0 ? 'crit' : '') : '—') + '</div><div class="s">ریال، از TSETMC</div></div>' +
      '<div class="stat"><div class="t">P/E</div><div class="v">' + (p && est > 0 ? b(num(p / est, 1)) : est < 0 ? 'زیان' : '—') + '</div><div class="s">قیمت ÷ EPS پیش‌بینی</div></div>' +
      '<div class="stat"><div class="t">P/E گروه در TSETMC</div><div class="v">' + (spe != null ? b(num(spe, 2)) : '—') + '</div><div class="s">' + esc((ii.sector && ii.sector.lSecVal || '').trim()) + '</div></div>' +
      '<div class="stat"><div class="t">فروش هر سهم</div><div class="v">' + (sps > 0 ? b(num(sps)) : '—') + '</div><div class="s">ستون psr در TSETMC؛ P/S ' + (p && sps > 0 ? b(num(p / sps, 2)) : '—') + '</div></div>' +
      '<div class="stat"><div class="t">تعداد سهام</div><div class="v sm">' + (sh ? b(M.cnt(sh)) : '—') + '</div><div class="s">ارزش بازار ' + (r0.mcap ? b(toman(r0.mcap)) : '—') + '</div></div>' +
      '</div>');
    el.innerHTML = top + codalPc(r0.s || ii.lVal18AFC || '', p) + modelCard(d, p, est, spe) + codal(d);
  }
  function modelCard(d, p, est, spe) {
    if (!d.ii) return d.iiErr ? '' : card('span12', 'صورت سود و زیان شبیه‌سازی‌شده', '', boot('در حال خواندن…'));
    var m = model(d), R = m.map(run);
    var inp = FIELDS.map(function (f) {
      return '<tr><td class="l">' + f[1] + ' <span class="dim sm">' + f[2] + '</span></td>' + m.map(function (a, i) {
        return '<td><input class="fain" inputmode="decimal" data-fam="' + i + '" data-fak="' + f[0] + '" value="' + (a[f[0]] == null ? '' : esc(String(a[f[0]]))) + '" placeholder="وارد کنید"></td>';
      }).join('') + '</tr>';
    }).join('');
    function line(t, k, cls) { return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td class="l">' + t + '</td>' + R.map(function (x) { return '<td>' + (x ? bt(x[k]) : NA) + '</td>'; }).join('') + '</tr>'; }
    var out = line('فروش', 's') + line('سود ناخالص', 'gp') + line('هزینه‌های عمومی، اداری و فروش', 'ox') + line('سود عملیاتی', 'op') +
      line('سایر درآمدها و هزینه‌ها', 'oth') + line('هزینهٔ مالی', 'fin') + line('سود پیش از مالیات', 'pbt') + line('مالیات', 'tx') + line('سود خالص', 'ni') +
      '<tr><td class="l"><b>EPS شبیه‌سازی‌شده (ریال)</b></td>' + R.map(function (x) { return '<td>' + (x ? b(num(x.eps), x.eps < 0 ? 'crit' : 'accent') : NA) + '</td>'; }).join('') + '</tr>' +
      '<tr><td class="l">P/E با قیمت امروز</td>' + R.map(function (x) { return '<td>' + (x && p && x.eps > 0 ? b(num(p / x.eps, 1)) : NA) + '</td>'; }).join('') + '</tr>' +
      '<tr><td class="l">در برابر EPS پیش‌بینی شرکت</td>' + R.map(function (x) { return '<td>' + (x && est > 0 ? b(pct(x.eps / est - 1, 0), tone(x.eps / est - 1)) : NA) + '</td>'; }).join('') + '</tr>' +
      '<tr><td class="l">EPS × P/E گروه</td>' + R.map(function (x) { return '<td>' + (x && x.eps > 0 && spe > 0 ? b(num(x.eps * spe)) : NA) + '</td>'; }).join('') + '</tr>';
    var need = R.every(function (x) { return !x; }) ? '<p class="note">برای دیدن نتیجه، حاشیهٔ سود ناخالص و هزینه‌های عمومی را از آخرین صورت مالی شرکت در کدال وارد کنید. ' +
      (m[0].sales > 0 && est != null && m[0].sh ? 'حاشیهٔ سود خالصی که پیش‌بینی خود شرکت نشان می‌دهد: ' + b(pct(est * m[0].sh / (m[0].sales * 1e10), 1, false)) + ' (EPS پیش‌بینی × تعداد سهام ÷ فروش).' : '') + '</p>' : '';
    var sens = sensitivity(m[0], p);
    return card('span12', 'صورت سود و زیان شبیه‌سازی‌شده', 'پیش‌بینی بر پایهٔ فرض‌های شما، نه دادهٔ رسمی',
      '<div class="scroll"><table class="rows fam"><thead><tr><th class="l">فرض</th><th>سناریو ۱</th><th>سناریو ۲</th></tr></thead><tbody>' + inp + '</tbody></table></div>' +
      '<div class="tools"><button class="btn sm" data-fa="save">ذخیره در این مرورگر</button><button class="btn sm" data-fa="copy">سناریو ۱ را در ۲ بریز</button><button class="btn sm" data-fa="reset">بازگشت به عددهای TSETMC</button></div>' +
      '<div class="scroll"><table class="rows"><thead><tr><th class="l">نتیجه (میلیارد تومان)</th><th>سناریو ۱</th><th>سناریو ۲</th></tr></thead><tbody>' + out + '</tbody></table></div>' + need + sens +
      '<p class="note">عددهای از پیش پرشده فقط از TSETMC است: تعداد سهام، و فروش سال پایه = ستون psr × تعداد سهام (TSETMC دورهٔ این فروش را نمی‌گوید). نرخ مالیات ۲۵٪ نرخ عمومی مادهٔ ۱۰۵ قانون مالیات‌های مستقیم است؛ ' +
      'شرکت‌های بورسی و فرابورسی ممکن است تخفیف داشته باشند، پس آن را تغییر دهید. بقیهٔ فرض‌ها با شماست. «EPS × P/E گروه» فقط حاصل‌ضرب دو عدد است و قیمت هدف یا پیش‌بینی ما نیست. ' +
      'صورت‌های مالی تاریخی از کدال می‌آید و کدال از بیرون ایران پاسخ نمی‌دهد؛ EPS دوازده‌ماههٔ واقعی و اطلاعیه‌هایی که برنامهٔ رایانهٔ شما از کدال خوانده، در بخش «کدال از رایانهٔ شما» بالای همین مدل است. جدول چندسالهٔ صورت‌های مالی هنوز ساخته نشده است.</p>');
  }
  function sensitivity(a, p) {
    if (!run(a)) return '';
    var gs = [-10, -5, 0, 5, 10], ms = [-2, -1, 0, 1, 2];
    var h = '<tr><th class="l">رشد فروش ← / حاشیهٔ ناخالص ↓</th>' + gs.map(function (g) { return '<th>' + b(fa((a.g || 0) + g) + '٪') + '</th>'; }).join('') + '</tr>';
    var rows = ms.map(function (dm) {
      return '<tr><td class="l">' + b(fa(+(a.gm + dm).toFixed(1)) + '٪') + '</td>' + gs.map(function (g) {
        var x = run(Object.assign({}, a, { g: (a.g || 0) + g, gm: a.gm + dm })); return '<td>' + (x ? b(num(x.eps), x.eps < 0 ? 'crit' : dm === 0 && g === 0 ? 'accent' : '') : NA) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    return '<h3 class="sub">حساسیت EPS سناریو ۱ (ریال)</h3><div class="scroll"><table class="rows"><thead>' + h + '</thead><tbody>' + rows + '</tbody></table></div>';
  }
  function kind(t) { return /صورت.{0,6}مالی/.test(t) ? 'صورت‌های مالی' : /فعالیت ماهانه/.test(t) ? 'گزارش فعالیت ماهانه' : /مجمع|افزایش سرمایه|سود نقدی|تقسیم سود/.test(t) ? 'مجمع و سرمایه' : 'سایر'; }
  function codal(d) {
    if (!d.cd) return card('span12', 'نامه‌های کدال', '', d.cdErr ? '<div class="empty">فهرست نامه‌ها از TSETMC نرسید (' + esc(d.cdErr) + ').</div>' : boot('در حال خواندن…'));
    var g = {}; d.cd.forEach(function (x) { var k = kind(x.title || ''); (g[k] = g[k] || []).push(x); });
    var order = ['صورت‌های مالی', 'گزارش فعالیت ماهانه', 'مجمع و سرمایه', 'سایر'];
    var body = order.filter(function (k) { return g[k]; }).map(function (k) {
      return '<h3 class="sub">' + k + ' · ' + num(g[k].length) + '</h3><table class="rows"><tbody>' + g[k].map(function (x) {
        var f = [x.hasHtmlReport ? 'متن' : '', x.hasExcelReport ? 'اکسل' : '', x.hasPDFReport ? 'PDF' : ''].filter(Boolean).join('، ');
        return '<tr><td class="l">' + esc(x.title || '') + '</td><td>' + b(jd(x.publishDateTime_Gregorian)) + '</td><td class="dim sm">' + esc(f) + '</td></tr>';
      }).join('') + '</tbody></table>';
    }).join('') || '<div class="empty">TSETMC برای این نماد نامه‌ای نداد.</div>';
    return card('span12', 'نامه‌های کدال', num(d.cd.length) + ' نامهٔ اخیر از TSETMC', body +
      '<p class="note">عنوان و تاریخ انتشار از TSETMC است و گروه‌بندی را ما از روی عنوان کرده‌ایم. TSETMC در این پاسخ نشانی نامه در کدال را نمی‌دهد، پس متن نامه را از صفحهٔ همین نماد در TSETMC یا در کدال باز کنید.</p>');
  }

  /* ---------- routing and events ---------- */
  function route() { return (location.hash || '').replace(/^#\/?/, '').split('/').map(decodeURIComponent); }
  function go() { if (location.hash.indexOf('#/fa') !== 0) return; var R = route(); if (R[1]) one(R[1]); else list(); }
  function render(R, target, A) {
    api = A; el = target;
    if (R[1]) {
      var ins = R[1]; if (!D[ins] || !D[ins].ii) el.innerHTML = boot('در حال خواندن اطلاعات نماد از TSETMC…'); else go();
      Promise.all([loadOne(ins), loadW(false).catch(function () {}), loadC().catch(function () {})]).then(function () { if (!document.activeElement || !document.activeElement.closest('input,select')) go(); });
      return;
    }
    if (!W) el.innerHTML = boot('در حال خواندن دیده‌بان بازار از TSETMC…'); else go();
    loadC().then(function () { if (W && location.hash.indexOf('#/fa') === 0 && !route()[1] && (!document.activeElement || !document.activeElement.closest('input,select'))) list(); }, function () {});
    loadW(!!W).then(function () { if (!document.activeElement || !document.activeElement.closest('input,select')) go(); })
      .catch(function (e) { if (!W) el.innerHTML = '<section class="card span12"><div class="empty">دیده‌بان بازار از TSETMC نرسید (' + esc(e && e.message || '') + '). <button class="btn sm" data-fa="reload">دوباره بخوان</button></div></section>'; });
  }
  function cur() { var R = route(); return R[1] && D[R[1]]; }
  document.addEventListener('click', function (e) {
    if (!el || !el.contains(e.target) || location.hash.indexOf('#/fa') !== 0) return;
    var t, d = cur();
    if ((t = e.target.closest('[data-fa="codalnow"]')) && APP) { t.disabled = true; t.textContent = 'در حال خواندن کدال…'; APP.codalNow().then(function () { Ct = 0; return loadC(); }, function () {}).then(go); return; }
    if ((t = e.target.closest('[data-fa="codalsym"]')) && APP) { delete ASK[nk(t.getAttribute('data-sym'))]; go(); return; }
    if ((t = e.target.closest('[data-fa="reload"]'))) { var R = route(); if (R[1]) { D[R[1]] = null; delete D[R[1]]; } else W = null; render(R, el, api); return; }
    if ((t = e.target.closest('[data-fasort]'))) { var k = t.getAttribute('data-fasort'); if (S.sort === k) S.dir = -S.dir; else { S.sort = k; S.dir = k === 's' || k === 'ind' || k === 'pe' || k === 'gap' ? 1 : -1; } list(); return; }
    if ((t = e.target.closest('[data-fa="more"]'))) { S.lim += 150; list(); return; }
    if (!d) return;
    if ((t = e.target.closest('[data-fa="save"]'))) { try { localStorage.setItem(key(d.ins), JSON.stringify(model(d))); t.textContent = 'ذخیره شد'; } catch (x) { t.textContent = 'ذخیره نشد'; } return; }
    if ((t = e.target.closest('[data-fa="copy"]'))) { d.m[1] = Object.assign({}, model(d)[0]); one(d.ins); return; }
    if ((t = e.target.closest('[data-fa="reset"]'))) { d.m = defaults(d); try { localStorage.removeItem(key(d.ins)); } catch (x) {} one(d.ins); }
  });
  document.addEventListener('change', function (e) {
    if (!el || !el.contains(e.target) || location.hash.indexOf('#/fa') !== 0) return;
    if (e.target.id === 'faind') { S.ind = e.target.value; S.lim = 80; list(); return; }
    if (e.target.id === 'fapos') { S.pos = e.target.checked; S.lim = 80; list(); return; }
    var d = cur(); if (!d || !e.target.matches('.fain')) return;
    var i = +e.target.getAttribute('data-fam'), k = e.target.getAttribute('data-fak'), raw = e.target.value.replace(/[۰-۹]/g, function (c) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(c); }).replace(/[٬,]/g, '').replace('٫', '.').trim();
    var v = raw === '' ? null : parseFloat(raw); model(d)[i][k] = isFinite(v) ? v : null; one(d.ins);
  });
  document.addEventListener('input', function (e) {
    if (!el || !el.contains(e.target) || !W || e.target.id !== 'faq') return;
    S.q = e.target.value.trim(); var pos = e.target.selectionStart; list(); var i = document.getElementById('faq'); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch (x) {} }
  });
  // the app tells the page when its Codal reader has new data
  if (APP && typeof APP.onCodal === 'function') APP.onCodal(function () { Ct = 0; loadC().then(function () { if (location.hash.indexOf('#/fa') === 0 && (!document.activeElement || !document.activeElement.closest('input,select'))) go(); }, function () {}); });
  /* ---------- Excel (button: market/export.js): the valuation table as filtered, or one share ---------- */
  function xl(R) {
    var K = window.MKX, S1, info; if (!K || !W) return null;
    info = [['زمان خواندن از TSETMC', W.at.toLocaleTimeString('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' })], ['EPS پیش‌بینی', 'پیش‌بینی خود شرکت در TSETMC'], ['EPS ۱۲ ماهه', 'از صورت‌های مالی کدال']];
    if (!R[1]) {
      if (!XL) return null; var g = function (k) { return function (r) { return r[k]; }; };
      S1 = [K.sheet('ارزش‌گذاری', [['نماد', g('s')], ['نام', g('n')], ['صنعت', g('ind')], ['قیمت پایانی', g('p')], ['EPS پیش‌بینی شرکت', g('eps')], ['P/E', g('pe')], ['میانهٔ P/E صنعت', g('im')], ['فاصله با میانه', g('gap'), 'p'], ['بازده سود', g('ey'), 'p'], ['EPS ۱۲ ماهه (کدال)', g('ttm')], ['P/E کدال', g('pet')], ['ارزش بازار (ریال)', g('mcap')], ['ارزش معاملات (ریال)', g('v')]], XL),
        K.sheet('میانهٔ صنعت‌ها', [['صنعت', function (k) { return k; }], ['میانهٔ P/E', function (k) { return W.im[k].m; }], ['تعداد سهم سودده', function (k) { return W.im[k].n; }]], Object.keys(W.im).sort(function (a, c) { return a.localeCompare(c, 'fa'); }))];
      if (S.ind) info.push(['صنعت', S.ind]); if (S.q) info.push(['جست‌وجو', S.q]); if (S.pos) info.push(['فیلتر', 'فقط سودده']);
      return { name: 'fundamental', sheets: S1, info: info };
    }
    var ins = R[1], d = D[ins]; if (!d || !d.ii) return null;
    var r0 = api.by(ins) || {}, r = W.by[ins] || {}, ii = d.ii, e = ii.eps || {}, est = n0(e.estimatedEPS), sps = n0(e.psr), sym = r0.s || ii.lVal18AFC || '', p = r.p, E = C && C.by && C.by[nk(sym)], T = E && E.eps, ttm = T && typeof T.ttm === 'number' ? T.ttm : null;
    S1 = [K.kv('خلاصه', [['نماد', sym], ['نام', r0.n || ii.lVal30 || ''], ['صنعت', r0.ind || ''], ['قیمت پایانی', p, 'ریال'], ['EPS پیش‌بینی شرکت', est, 'ریال'], ['P/E', p && est > 0 ? p / est : null], ['P/E گروه در TSETMC', z(e.sectorPE) == null ? n0(e.sectorPE) : e.sectorPE], ['فروش هر سهم', sps, 'ریال'], ['P/S', p && sps > 0 ? p / sps : null], ['تعداد سهام', z(ii.zTitad), 'سهم'], ['ارزش بازار', r0.mcap, 'ریال'],
      ['EPS ۱۲ ماهه از صورت مالی کدال', ttm, 'ریال'], ['P/E با EPS کدال', p && ttm > 0 ? p / ttm : null], T && T.end ? ['آخرین صورت مالی', T.end, (T.months || '') + ' ماهه' + (T.audited ? '، حسابرسی‌شده' : '')] : null])];
    var m = model(d), Rn = m.map(run);
    S1.push(['مدل سود و زیان', ['شرح', 'سناریو ۱', 'سناریو ۲', 'واحد'], FIELDS.map(function (f) { return ['فرض: ' + f[1], m[0][f[0]], m[1][f[0]], f[2]]; }).concat(
      [['فروش', 's'], ['سود ناخالص', 'gp'], ['هزینه‌های عمومی، اداری و فروش', 'ox'], ['سود عملیاتی', 'op'], ['سایر درآمدها و هزینه‌ها', 'oth'], ['هزینهٔ مالی', 'fin'], ['سود پیش از مالیات', 'pbt'], ['مالیات', 'tx'], ['سود خالص', 'ni'], ['EPS شبیه‌سازی‌شده', 'eps', 'ریال']].map(function (x) { return ['نتیجه: ' + x[0], Rn[0] ? Rn[0][x[1]] : null, Rn[1] ? Rn[1][x[1]] : null, x[2] || 'میلیارد تومان']; })), []]);
    if (E && E.letters && E.letters.length) S1.push(K.sheet('اطلاعیه‌های کدال', [['تاریخ', function (l) { return String(l.t || '').slice(0, 16); }], ['عنوان', function (l) { return K.link(l.title || '', codalUrl(l.url)); }]], E.letters));
    if (d.cd) S1.push(K.sheet('نامه‌های کدال در TSETMC', [['تاریخ', function (x) { return K.j(x.publishDateTime_Gregorian); }], ['گروه', function (x) { return kind(x.title || ''); }], ['عنوان', function (x) { return x.title || ''; }]], d.cd));
    info.push(['مدل سود و زیان', 'پیش‌بینی بر پایهٔ فرض‌های شما، نه دادهٔ رسمی']);
    return { name: 'fundamental', sheets: S1, info: info };
  }
  window.MarketFundamental = { render: render, xl: xl };
})();
