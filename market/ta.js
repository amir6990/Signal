/* Altis · advanced technical analysis (phase 3)
 * Route #/ta/<ins>. Daily prices come straight from TSETMC (ClosingPrice/GetClosingPriceDailyList), read by the browser.
 * Prices are adjusted for capital increases and cash dividends the same way the rest of the platform does it: where a
 * session's reference price differs from the previous session's closing price, every earlier price is scaled by that ratio.
 * Every indicator is computed here, in this file, from those prices; the formulas are the textbook ones and are named
 * on the page. Charts are drawn with TradingView Lightweight Charts 4.2.3 (Apache-2.0), kept in vendor/ so the page does
 * not depend on a foreign CDN. Nothing on this page is a buy or sell call. */
(function () {
  'use strict';
  var M = window.MK; if (!M) return;
  var fa = M.fa, num = M.num, pct = M.pct, esc = M.esc, tone = M.tone, b = M.b, toman = M.toman, cnt = M.cnt;
  var LIB = 'vendor/lightweight-charts-4.2.3.js';
  var C = { bg: '#050a14', grid: '#0c1628', text: '#8a9ab6', line: '#13203a', up: '#2fd08a', down: '#ff5a5f', acc: '#8cb8ff' };
  var COLORS = ['#8cb8ff', '#c39bff', '#5fd4e6', '#f2f2f2', '#7aa2d6', '#e58fd0'];
  var S = { tf: 'D', range: '1Y', close: 'pc', ov: { sma20: 1, sma50: 1, sma200: 0, ema20: 0, bb: 0, ichi: 0 }, pane: { vol: 1, rsi: 1, macd: 1, stoch: 0, adx: 0, obv: 0 } };
  try { var saved = JSON.parse(localStorage.getItem('mk.ta') || 'null'); if (saved) { S.tf = saved.tf || S.tf; S.range = saved.range || S.range; S.close = saved.close || S.close; Object.assign(S.ov, saved.ov || {}); Object.assign(S.pane, saved.pane || {}); } } catch (e) {}
  function save() { try { localStorage.setItem('mk.ta', JSON.stringify(S)); } catch (e) {} }
  var X = { ins: null, raw: null, err: null }, charts = [], el = null, api = null, ro = null;

  /* ---------- library ---------- */
  var libP = null;
  function lib() {
    if (window.LightweightCharts) return Promise.resolve(window.LightweightCharts);
    if (!libP) libP = new Promise(function (res, rej) { var s = document.createElement('script'); s.src = LIB; s.onload = function () { res(window.LightweightCharts); }; s.onerror = function () { libP = null; rej(new Error('lib')); }; document.head.appendChild(s); });
    return libP;
  }

  /* ---------- dates ---------- */
  var fmtDay = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' });
  var fmtMon = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { month: 'short', timeZone: 'UTC' });
  var fmtYr = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', timeZone: 'UTC' });
  var fmtD = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', timeZone: 'UTC' });
  var fmtYM = new Intl.DateTimeFormat('en-US-u-ca-persian', { year: 'numeric', month: 'numeric', timeZone: 'UTC' });
  function ymd(n) { var s = String(n); return s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8); }
  function toDate(t) { if (typeof t === 'string') return new Date(t + 'T00:00:00Z'); if (typeof t === 'number') return new Date(t * 1000); return new Date(Date.UTC(t.year, t.month - 1, t.day)); }
  function dayIdx(t) { return Math.floor(toDate(t).getTime() / 864e5); }
  function iso(d) { return d.toISOString().slice(0, 10); }

  /* ---------- data ---------- */
  function load(ins) {
    X = { ins: ins, raw: null, err: null };
    var get = function () { return api.tse('ClosingPrice/GetClosingPriceDailyList/' + ins + '/0', 60000); };
    return get().catch(function () { return new Promise(function (r) { setTimeout(r, 2500); }).then(get); }).then(function (j) {
      if (X.ins !== ins) return;
      var D = (j.closingPriceDaily || []).filter(function (x) { return x.pClosing > 0 && x.priceMax > 0 && x.priceMin > 0; }).sort(function (a, c) { return a.dEven - c.dEven; });
      // drop repeated dates (TSETMC sometimes lists a session twice)
      var U = []; D.forEach(function (x) { if (!U.length || U[U.length - 1].dEven !== x.dEven) U.push(x); });
      // back-adjustment factor
      var f = 1, F = new Array(U.length); F[U.length - 1] = 1;
      for (var i = U.length - 1; i > 0; i--) { var py = U[i].priceYesterday, pc = U[i - 1].pClosing; if (py > 0 && pc > 0 && py !== pc) f *= py / pc; F[i - 1] = f; }
      X.raw = U.map(function (x, k) { return { t: ymd(x.dEven), d: x.dEven, f: F[k], o: x.priceFirst > 0 ? x.priceFirst : x.priceYesterday, h: x.priceMax, l: x.priceMin, pc: x.pClosing, lt: x.pDrCotVal > 0 ? x.pDrCotVal : x.pClosing, v: x.qTotTran5J || 0, val: x.qTotCap || 0, n: x.zTotTran || 0 }; });
    }).catch(function (e) { if (X.ins === ins) X.err = (e && e.message) || 'خطا'; if (window.console) console.error('ta load: ' + X.err); });
  }
  function bars() {
    var R = X.raw || [], key = S.close, adj = S.adj !== 0;
    var D = R.map(function (x) {
      var k = adj ? x.f : 1, c = x[key], hi = Math.max(x.h, c, x.o), lo = Math.min(x.l, c, x.o);
      return { time: x.t, open: x.o * k, high: hi * k, low: lo * k, close: c * k, v: x.v / (adj ? 1 : 1), val: x.val };
    });
    if (S.tf === 'D') return D;
    var out = [], cur = null, keyOf = S.tf === 'W'
      ? function (t) { return Math.floor((dayIdx(t) + 5) / 7); }                       // weeks start on Saturday
      : function (t) { return fmtYM.format(toDate(t)); };                                // Persian calendar month
    D.forEach(function (x) {
      var k = keyOf(x.time);
      if (!cur || cur.k !== k) { cur = { k: k, time: x.time, open: x.open, high: x.high, low: x.low, close: x.close, v: x.v, val: x.val }; out.push(cur); }
      else { cur.high = Math.max(cur.high, x.high); cur.low = Math.min(cur.low, x.low); cur.close = x.close; cur.v += x.v; cur.val += x.val; }
    });
    return out;
  }

  /* ---------- indicators (textbook formulas) ---------- */
  function sma(v, n) { var o = new Array(v.length).fill(null), s = 0, c = 0; for (var i = 0; i < v.length; i++) { s += v[i]; c++; if (i >= n) { s -= v[i - n]; c--; } if (c === n) o[i] = s / n; } return o; }
  function ema(v, n) { var o = new Array(v.length).fill(null), k = 2 / (n + 1), p = null, s = 0, c = 0; for (var i = 0; i < v.length; i++) { if (v[i] == null) continue; if (p == null) { s += v[i]; c++; if (c === n) { p = s / n; o[i] = p; } } else { p = v[i] * k + p * (1 - k); o[i] = p; } } return o; }
  function wilder(v, n) { var o = new Array(v.length).fill(null), p = null, s = 0, c = 0; for (var i = 0; i < v.length; i++) { if (v[i] == null) continue; if (p == null) { s += v[i]; c++; if (c === n) { p = s / n; o[i] = p; } } else { p = (p * (n - 1) + v[i]) / n; o[i] = p; } } return o; }
  function hh(v, n, i) { var m = -Infinity; for (var k = i - n + 1; k <= i; k++) m = Math.max(m, v[k]); return m; }
  function ll(v, n, i) { var m = Infinity; for (var k = i - n + 1; k <= i; k++) m = Math.min(m, v[k]); return m; }
  function stdev(v, n, mean) { return v.map(function (x, i) { if (mean[i] == null) return null; var s = 0; for (var k = i - n + 1; k <= i; k++) s += Math.pow(v[k] - mean[i], 2); return Math.sqrt(s / n); }); }
  function calc(B) {
    var c = B.map(function (x) { return x.close; }), h = B.map(function (x) { return x.high; }), l = B.map(function (x) { return x.low; }), vol = B.map(function (x) { return x.v; }), n = B.length, I = {};
    I.sma20 = sma(c, 20); I.sma50 = sma(c, 50); I.sma200 = sma(c, 200); I.ema20 = ema(c, 20);
    var sd = stdev(c, 20, I.sma20); I.bbU = I.sma20.map(function (m, i) { return m == null ? null : m + 2 * sd[i]; }); I.bbL = I.sma20.map(function (m, i) { return m == null ? null : m - 2 * sd[i]; });
    // RSI 14 (Wilder)
    var up = [null], dn = [null]; for (var i = 1; i < n; i++) { var d = c[i] - c[i - 1]; up.push(Math.max(d, 0)); dn.push(Math.max(-d, 0)); }
    var au = wilder(up, 14), ad = wilder(dn, 14); I.rsi = au.map(function (u, i) { return u == null || ad[i] == null ? null : ad[i] === 0 ? 100 : 100 - 100 / (1 + u / ad[i]); });
    // MACD 12 26 9
    var e12 = ema(c, 12), e26 = ema(c, 26); I.macd = e12.map(function (x, i) { return x == null || e26[i] == null ? null : x - e26[i]; }); I.sig = ema(I.macd, 9); I.hist = I.macd.map(function (x, i) { return x == null || I.sig[i] == null ? null : x - I.sig[i]; });
    // Stochastic 14 3 3 (slow)
    var fk = c.map(function (x, i) { if (i < 13) return null; var H = hh(h, 14, i), L = ll(l, 14, i); return H === L ? 50 : 100 * (x - L) / (H - L); });
    I.k = smaN(fk, 3); I.d = smaN(I.k, 3);
    // ADX 14 (Wilder)
    var tr = [null], pdm = [null], ndm = [null];
    for (i = 1; i < n; i++) { var um = h[i] - h[i - 1], dm = l[i - 1] - l[i]; pdm.push(um > dm && um > 0 ? um : 0); ndm.push(dm > um && dm > 0 ? dm : 0); tr.push(Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1]))); }
    var atr = wilder(tr, 14), sp = wilder(pdm, 14), sn = wilder(ndm, 14);
    I.pdi = sp.map(function (x, i) { return x == null || !atr[i] ? null : 100 * x / atr[i]; }); I.ndi = sn.map(function (x, i) { return x == null || !atr[i] ? null : 100 * x / atr[i]; });
    var dx = I.pdi.map(function (p, i) { var q = I.ndi[i]; return p == null || q == null || p + q === 0 ? null : 100 * Math.abs(p - q) / (p + q); });
    I.adx = wilder(dx, 14); I.atr = atr;
    // OBV
    var ob = 0; I.obv = c.map(function (x, i) { if (i > 0) ob += x > c[i - 1] ? vol[i] : x < c[i - 1] ? -vol[i] : 0; return ob; });
    // Ichimoku 9 26 52; the two spans are drawn 26 bars ahead, the lagging line 26 bars back
    I.ten = c.map(function (x, i) { return i < 8 ? null : (hh(h, 9, i) + ll(l, 9, i)) / 2; });
    I.kij = c.map(function (x, i) { return i < 25 ? null : (hh(h, 26, i) + ll(l, 26, i)) / 2; });
    I.spA = I.ten.map(function (t, i) { return t == null || I.kij[i] == null ? null : (t + I.kij[i]) / 2; });
    I.spB = c.map(function (x, i) { return i < 51 ? null : (hh(h, 52, i) + ll(l, 52, i)) / 2; });
    return I;
  }
  function smaN(v, n) { var o = new Array(v.length).fill(null); for (var i = 0; i < v.length; i++) { if (i < n - 1) continue; var s = 0, ok = true; for (var k = i - n + 1; k <= i; k++) { if (v[k] == null) { ok = false; break; } s += v[k]; } if (ok) o[i] = s / n; } return o; }
  function future(B, m) {
    // trading-day times after the last bar: Saturday to Wednesday for daily bars, a week or a month apart otherwise
    var out = [], d = toDate(B[B.length - 1].time);
    while (out.length < m) {
      if (S.tf === 'D') { d = new Date(d.getTime() + 864e5); var w = d.getUTCDay(); if (w === 4 || w === 5) continue; }
      else if (S.tf === 'W') d = new Date(d.getTime() + 7 * 864e5);
      else d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, Math.min(d.getUTCDate(), 28)));
      out.push(iso(d));
    }
    return out;
  }

  /* ---------- page ---------- */
  var OV = [['sma20', 'میانگین ساده ۲۰'], ['sma50', 'میانگین ساده ۵۰'], ['sma200', 'میانگین ساده ۲۰۰'], ['ema20', 'میانگین نمایی ۲۰'], ['bb', 'باند بولینگر ۲۰،۲'], ['ichi', 'ابر ایچیموکو ۹،۲۶،۵۲']];
  var PN = [['vol', 'حجم'], ['rsi', 'RSI ۱۴'], ['macd', 'MACD ۱۲،۲۶،۹'], ['stoch', 'استوکاستیک ۱۴،۳،۳'], ['adx', 'ADX ۱۴'], ['obv', 'OBV']];
  var RG = [['3M', 'سه ماه', 63], ['6M', 'شش ماه', 126], ['1Y', 'یک سال', 250], ['3Y', 'سه سال', 750], ['ALL', 'همه', 0]];
  function tabs(name, list, cur) { return '<div class="tabs" data-ta="' + name + '">' + list.map(function (x) { return '<button class="' + (x[0] === cur ? 'on' : '') + '" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>'; }
  function chips(name, list, on) { return '<div class="chips" data-ta="' + name + '">' + list.map(function (x) { return '<button class="chip' + (on[x[0]] ? ' on' : '') + '" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>'; }

  function render(R, target, A) {
    if (el !== target) kill();
    el = target; api = A;
    var ins = R[1];
    if (!ins) return search();
    if (X.ins === ins && X.raw && charts.length && el.querySelector('#taw')) return;
    var spin = '<div class="boot"><div class="spin"></div><p>در حال خواندن سابقهٔ قیمت از TSETMC…</p></div>';
    // one read per symbol: a redraw of the app while the history is still on its way waits for the same read
    if (X.ins === ins && X.p) { if (!el.querySelector('.boot')) el.innerHTML = spin; return; }
    if (X.ins !== ins || (!X.raw && !X.err)) { el.innerHTML = spin; var p = Promise.all([load(ins), lib().catch(function () { return null; })]); X.p = p; p.then(function () { if (X.ins === ins) { X.p = null; if (location.hash.indexOf('#/ta/' + ins) === 0) draw(); } }); return; }
    draw();
  }
  function search() {
    var top = api.rows().filter(function (r) { return r.td; }).sort(function (a, c) { return c.v - a.v; }).slice(0, 24);
    el.innerHTML = '<section class="card span12"><div class="hd"><h2>تحلیل تکنیکال پیشرفته</h2><span class="sub">نمودار شمعی، میانگین‌ها، بولینگر، ایچیموکو، RSI، MACD، استوکاستیک، ADX، OBV و جدول وضعیت شاخص‌ها</span></div>' +
      '<div class="tools"><input id="tq" list="symlist" type="search" placeholder="نماد را بنویسید" autocomplete="off"><button class="btn" data-ta-go>نمایش نمودار</button></div><h3 class="grp">پرمعامله‌ترین‌های امروز</h3><div class="chips">' +
      top.map(function (r) { return '<a class="chip" href="#/ta/' + esc(r.ins) + '">' + esc(r.s) + '</a>'; }).join('') + '</div></section>' + api.datalist();
  }
  function kill() { charts.forEach(function (c) { try { c.remove(); } catch (e) {} }); charts = []; if (ro) { ro.disconnect(); ro = null; } }

  function draw() {
    kill();
    var r = api.by(X.ins) || {}, name = r.s || '', full = r.n || '';
    if (X.err || !X.raw) { el.innerHTML = '<section class="card span12"><div class="empty">سابقهٔ قیمت این نماد از TSETMC نرسید (' + esc(String(X.err || '')) + '). <a class="accent" href="#/ta/' + esc(X.ins) + '" data-ta-retry>دوباره تلاش کنید</a>.</div></section>'; return; }
    if (!window.LightweightCharts) { el.innerHTML = '<section class="card span12"><div class="empty">کتابخانهٔ نمودار باز نشد. صفحه را دوباره باز کنید.</div></section>'; return; }
    var B = bars(); if (B.length < 2) { el.innerHTML = '<section class="card span12"><div class="empty">سابقهٔ کافی برای نمودار نیست.</div></section>'; return; }
    var I = calc(B), last = B[B.length - 1];
    var head = '<section class="card span12"><div class="symhd"><div><h1>' + esc(name) + ' <span class="muted" style="font-size:14px;font-weight:400">تحلیل تکنیکال</span></h1><div class="muted">' + esc(full) + (r.ind ? ' · ' + esc(r.ind) : '') + ' · <a class="accent" href="#/sym/' + esc(X.ins) + '">صفحهٔ نماد</a></div></div>' +
      '<div class="symp"><div class="v">' + b(num(last.close)) + '</div><div class="muted">آخرین ' + (S.tf === 'D' ? 'جلسه' : S.tf === 'W' ? 'هفته' : 'ماه') + ': ' + fa(fmtDay.format(toDate(last.time))) + '</div></div></div>' +
      '<div class="tools">' + tabs('tf', [['D', 'روزانه'], ['W', 'هفتگی'], ['M', 'ماهانه']], S.tf) + tabs('range', RG, S.range) + tabs('close', [['pc', 'قیمت پایانی'], ['lt', 'آخرین معامله']], S.close) + '</div>' +
      '<div class="tools"><span class="lbl">روی نمودار</span>' + chips('ov', OV, S.ov) + '</div><div class="tools"><span class="lbl">زیر نمودار</span>' + chips('pane', PN, S.pane) + '</div>' +
      '<div class="ta-legend" id="tal"></div><div class="ta-wrap" id="taw"></div>' +
      '<p class="note">' + num(B.length) + ' شمع از ' + fa(fmtDay.format(toDate(B[0].time))) + '. قیمت‌ها با افزایش سرمایه و سود نقدی تعدیل شده‌اند: هر جا قیمت مرجع یک جلسه با پایانی جلسهٔ قبل فرق دارد، قیمت‌های پیش از آن به همان نسبت تعدیل شده‌اند. حجم تعدیل نشده است. شمع روزانه: اولین قیمت، بیشترین، کمترین و ' + (S.close === 'pc' ? 'قیمت پایانی' : 'آخرین معامله') + ' همان جلسه از TSETMC.</p></section>';
    el.innerHTML = head + summary(B, I) + '<p class="note span12">نمودار با کتابخانهٔ Lightweight Charts ساخت TradingView (مجوز Apache-2.0) کشیده می‌شود؛ همهٔ شاخص‌ها را همین صفحه از قیمت‌های TSETMC حساب می‌کند. این صفحه وضعیت شاخص‌ها را توصیف می‌کند و توصیهٔ خرید یا فروش نیست.</p>' + api.datalist();
    plot(B, I);
  }

  function opts(h) {
    return {
      height: h, autoSize: false, layout: { background: { type: 'solid', color: C.bg }, textColor: C.text, fontFamily: getComputedStyle(document.body).fontFamily, fontSize: 11 },
      grid: { vertLines: { color: C.grid }, horzLines: { color: C.grid } }, rightPriceScale: { borderColor: C.line }, timeScale: { borderColor: C.line, rightOffset: 4 },
      crosshair: { mode: 0 }, localization: { locale: 'fa-IR', priceFormatter: function (p) { return fa(Math.abs(p) >= 1000 ? Math.round(p).toLocaleString('en-US') : (+p.toFixed(2)).toString()); }, timeFormatter: function (t) { return fa(fmtDay.format(toDate(t))); } }
    };
  }
  function tick(t, type) { var d = toDate(t); return type === 0 ? fmtYr.format(d) : type === 1 ? fmtMon.format(d) : fmtD.format(d); }
  function ser(B, v, shift) { var o = []; for (var i = 0; i < B.length; i++) { var j = i - (shift || 0); o.push(j >= 0 && j < v.length && v[j] != null && isFinite(v[j]) ? { time: B[i].time, value: v[j] } : { time: B[i].time }); } return o; }

  function plot(B, I) {
    var L = window.LightweightCharts, wrap = document.getElementById('taw'), W = wrap.clientWidth || 900;
    var ichi = S.ov.ichi, F = ichi ? future(B, 26) : [], T = B.concat(F.map(function (t) { return { time: t }; }));
    function chart(h, withTime) {
      var div = document.createElement('div'); div.className = 'ta-pane'; wrap.appendChild(div);
      var o = opts(h); o.width = W; o.timeScale.visible = !!withTime; o.timeScale.tickMarkFormatter = tick;
      var c = L.createChart(div, o); charts.push(c); return c;
    }
    var panes = PN.filter(function (p) { return S.pane[p[0]] && p[0] !== 'vol'; });
    var main = chart(W < 600 ? 320 : 430, !panes.length);
    var cs = main.addCandlestickSeries({ upColor: C.up, downColor: C.down, borderUpColor: C.up, borderDownColor: C.down, wickUpColor: C.up, wickDownColor: C.down, priceLineColor: C.acc });
    cs.setData(T.map(function (x) { return x.open != null ? { time: x.time, open: x.open, high: x.high, low: x.low, close: x.close } : { time: x.time }; }));
    var lines = [];
    function line(c, data, col, w, title, style) { var s = c.addLineSeries({ color: col, lineWidth: w || 1.5, lineStyle: style || 0, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, title: '' }); s.setData(data); lines.push(s); return s; }
    var TB = T; // time base including the future bars for the cloud
    if (S.ov.sma20) line(main, ser(TB, I.sma20), COLORS[0], 1.4);
    if (S.ov.sma50) line(main, ser(TB, I.sma50), COLORS[1], 1.4);
    if (S.ov.sma200) line(main, ser(TB, I.sma200), COLORS[3], 1.4);
    if (S.ov.ema20) line(main, ser(TB, I.ema20), COLORS[2], 1.4);
    if (S.ov.bb) { line(main, ser(TB, I.bbU), '#5d6d8a', 1, 'BB', 2); line(main, ser(TB, I.bbL), '#5d6d8a', 1, 'BB', 2); }
    if (ichi) {
      line(main, ser(TB, I.ten), '#5fd4e6', 1); line(main, ser(TB, I.kij), '#e58fd0', 1);
      line(main, ser(TB, I.spA, 26), 'rgba(47,208,138,.75)', 1); line(main, ser(TB, I.spB, 26), 'rgba(255,90,95,.75)', 1);
      line(main, ser(TB, B.map(function (x) { return x.close; }), -26), 'rgba(234,240,250,.35)', 1);
    }
    if (S.pane.vol) {
      var vs = main.addHistogramSeries({ priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
      main.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      vs.setData(TB.map(function (x, i) { return x.open != null ? { time: x.time, value: x.v, color: x.close >= x.open ? 'rgba(47,208,138,.35)' : 'rgba(255,90,95,.35)' } : { time: x.time }; }));
    }
    main.priceScale('right').applyOptions({ scaleMargins: { top: 0.06, bottom: S.pane.vol ? 0.2 : 0.06 } });
    panes.forEach(function (p, k) {
      var c = chart(W < 600 ? 120 : 140, k === panes.length - 1), id = p[0];
      var lab = document.createElement('div'); lab.className = 'ta-lab'; lab.textContent = p[1]; c.chartElement().parentNode.appendChild(lab);
      if (id === 'rsi') { var r = line(c, ser(TB, I.rsi), COLORS[0], 1.4); r.createPriceLine({ price: 70, color: '#5d6d8a', lineWidth: 1, lineStyle: 2, axisLabelVisible: false }); r.createPriceLine({ price: 30, color: '#5d6d8a', lineWidth: 1, lineStyle: 2, axisLabelVisible: false }); }
      if (id === 'macd') { var hs = c.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false }); hs.setData(TB.map(function (x, i) { var v = I.hist[i]; return v != null && i < B.length ? { time: x.time, value: v, color: v >= 0 ? 'rgba(47,208,138,.55)' : 'rgba(255,90,95,.55)' } : { time: x.time }; })); line(c, ser(TB, I.macd), COLORS[0], 1.4); line(c, ser(TB, I.sig), COLORS[5], 1.2); }
      if (id === 'stoch') { var k1 = line(c, ser(TB, I.k), COLORS[0], 1.4); line(c, ser(TB, I.d), COLORS[5], 1.2); k1.createPriceLine({ price: 80, color: '#5d6d8a', lineWidth: 1, lineStyle: 2, axisLabelVisible: false }); k1.createPriceLine({ price: 20, color: '#5d6d8a', lineWidth: 1, lineStyle: 2, axisLabelVisible: false }); }
      if (id === 'adx') { line(c, ser(TB, I.adx), '#f2f2f2', 1.4); line(c, ser(TB, I.pdi), C.up, 1.1); line(c, ser(TB, I.ndi), C.down, 1.1); }
      if (id === 'obv') line(c, ser(TB, I.obv), COLORS[2], 1.4);
    });
    // visible range and sync between the stacked charts
    var rg = RG.filter(function (x) { return x[0] === S.range; })[0], per = S.tf === 'D' ? 1 : S.tf === 'W' ? 5 : 21, nb = rg && rg[2] ? Math.ceil(rg[2] / per) : B.length;
    var from = Math.max(0, B.length - nb), to = B.length - 1 + (ichi ? 26 : 4);
    var busy = false;
    charts.forEach(function (c) {
      c.timeScale().subscribeVisibleLogicalRangeChange(function (r) { if (busy || !r) return; busy = true; charts.forEach(function (o) { if (o !== c) o.timeScale().setVisibleLogicalRange(r); }); busy = false; });
    });
    main.timeScale().setVisibleLogicalRange({ from: from, to: to });
    // legend for the bar under the cursor
    var lg = document.getElementById('tal');
    function legend(i) {
      var x = B[Math.max(0, Math.min(B.length - 1, i))]; if (!x) return;
      var ch = i > 0 && B[i - 1] ? x.close / B[i - 1].close - 1 : null;
      lg.innerHTML = '<span>' + fa(fmtDay.format(toDate(x.time))) + '</span><span>باز ' + b(num(x.open)) + '</span><span>بیشترین ' + b(num(x.high)) + '</span><span>کمترین ' + b(num(x.low)) + '</span><span>بسته ' + b(num(x.close)) + '</span>' +
        (ch != null ? '<span>' + b(pct(ch), tone(ch)) + '</span>' : '') + '<span>حجم ' + b(cnt(x.v)) + '</span>' +
        (S.ov.sma20 && I.sma20[i] != null ? '<span style="color:' + COLORS[0] + '">SMA20 ' + b(num(I.sma20[i])) + '</span>' : '') + (S.ov.sma50 && I.sma50[i] != null ? '<span style="color:' + COLORS[1] + '">SMA50 ' + b(num(I.sma50[i])) + '</span>' : '') +
        (S.pane.rsi && I.rsi[i] != null ? '<span>RSI ' + b(fa(I.rsi[i].toFixed(1)).replace('.', '٫')) + '</span>' : '');
    }
    legend(B.length - 1);
    main.subscribeCrosshairMove(function (p) { if (!p || p.logical == null) return legend(B.length - 1); legend(Math.round(p.logical)); });
    ro = new ResizeObserver(function () { var w = wrap.clientWidth; if (w && Math.abs(w - W) > 2) { W = w; charts.forEach(function (c) { c.applyOptions({ width: w }); }); } });
    ro.observe(wrap);
  }

  /* ---------- indicator status table ---------- */
  function summary(B, I) {
    var n = B.length - 1, c = B[n].close, rows = [];
    function row(t, v, s, cls) { rows.push('<tr><td>' + t + '</td><td class="l">' + v + '</td><td class="l ' + (cls || '') + '">' + s + '</td></tr>'); }
    function f2(x) { return fa(x.toFixed(1)).replace('.', '٫'); }
    [['میانگین ساده ۲۰', I.sma20], ['میانگین ساده ۵۰', I.sma50], ['میانگین ساده ۲۰۰', I.sma200], ['میانگین نمایی ۲۰', I.ema20]].forEach(function (m) {
      var v = m[1][n]; if (v == null) return row(m[0], '—', 'سابقهٔ کافی نیست');
      row(m[0], b(num(v)), (c >= v ? 'قیمت بالای میانگین، ' : 'قیمت زیر میانگین، ') + b(pct(c / v - 1, 1), tone(c / v - 1)), c >= v ? 'good' : 'crit');
    });
    if (I.rsi[n] != null) { var r = I.rsi[n]; row('RSI ۱۴', b(f2(r)), r >= 70 ? 'بالای ۷۰ (ناحیهٔ اشباع خرید)' : r <= 30 ? 'زیر ۳۰ (ناحیهٔ اشباع فروش)' : 'میان ۳۰ و ۷۰', r >= 70 ? 'crit' : r <= 30 ? 'good' : 'muted'); }
    if (I.macd[n] != null && I.sig[n] != null) { var up = I.macd[n] >= I.sig[n], cross = n > 0 && I.macd[n - 1] != null && I.sig[n - 1] != null && ((I.macd[n - 1] < I.sig[n - 1]) === up); row('MACD ۱۲،۲۶،۹', b(num(I.macd[n], 1)) + ' / ' + b(num(I.sig[n], 1)), (up ? 'بالای خط سیگنال' : 'زیر خط سیگنال') + (cross ? '؛ تقاطع در همین شمع' : '') + (I.macd[n] >= 0 ? '، بالای صفر' : '، زیر صفر'), up ? 'good' : 'crit'); }
    if (I.k[n] != null && I.d[n] != null) row('استوکاستیک ۱۴،۳،۳', b(f2(I.k[n])) + ' / ' + b(f2(I.d[n])), (I.k[n] >= 80 ? 'بالای ۸۰' : I.k[n] <= 20 ? 'زیر ۲۰' : 'میان ۲۰ و ۸۰') + (I.k[n] >= I.d[n] ? '، ‎%K بالای ‎%D' : '، ‎%K زیر ‎%D'), I.k[n] >= I.d[n] ? 'good' : 'crit');
    if (I.adx[n] != null) row('ADX ۱۴', b(f2(I.adx[n])), (I.adx[n] >= 25 ? 'روند قوی (بالای ۲۵)' : 'روند ضعیف (زیر ۲۵)') + '، ' + (I.pdi[n] >= I.ndi[n] ? '‎+DI بالای ‎−DI' : '‎−DI بالای ‎+DI'), I.pdi[n] >= I.ndi[n] ? 'good' : 'crit');
    if (I.bbU[n] != null) { var pb = (c - I.bbL[n]) / (I.bbU[n] - I.bbL[n]), bw = (I.bbU[n] - I.bbL[n]) / I.sma20[n]; row('بولینگر ۲۰،۲', b(num(I.bbL[n])) + ' تا ' + b(num(I.bbU[n])), '‎%B ' + b(f2(pb * 100)) + '٪، پهنای باند ' + b(pct(bw, 1, false)), pb > 1 ? 'crit' : pb < 0 ? 'good' : 'muted'); }
    if (I.atr[n] != null) row('ATR ۱۴', b(num(I.atr[n])), 'دامنهٔ میانگین هر شمع: ' + b(pct(I.atr[n] / c, 1, false)) + ' قیمت');
    if (I.spA[n - 26] != null && I.spB[n - 26] != null) { var top = Math.max(I.spA[n - 26], I.spB[n - 26]), bot = Math.min(I.spA[n - 26], I.spB[n - 26]); row('ابر ایچیموکو', b(num(bot)) + ' تا ' + b(num(top)), c > top ? 'قیمت بالای ابر' : c < bot ? 'قیمت زیر ابر' : 'قیمت داخل ابر', c > top ? 'good' : c < bot ? 'crit' : 'muted'); }
    var per = S.tf === 'D' ? 250 : S.tf === 'W' ? 52 : 12, w = B.slice(-per), H = Math.max.apply(null, w.map(function (x) { return x.high; })), Lo = Math.min.apply(null, w.map(function (x) { return x.low; }));
    row('سقف و کف یک‌ساله', b(num(Lo)) + ' تا ' + b(num(H)), 'فاصله از سقف ' + b(pct(c / H - 1, 1), tone(c / H - 1)) + '، از کف ' + b(pct(c / Lo - 1, 1), tone(c / Lo - 1)));
    var p = B[n - 1] || B[n], P = (p.high + p.low + p.close) / 3, piv = [['R2', P + (p.high - p.low)], ['R1', 2 * P - p.low], ['P', P], ['S1', 2 * P - p.high], ['S2', P - (p.high - p.low)]];
    var pv = '<div class="scroll"><table class="rows"><thead><tr>' + piv.map(function (x) { return '<th class="l">' + x[0] + '</th>'; }).join('') + '</tr></thead><tbody><tr>' + piv.map(function (x) { return '<td class="l">' + b(num(x[1])) + '</td>'; }).join('') + '</tr></tbody></table></div>';
    return '<section class="card span8"><div class="hd"><h2>وضعیت شاخص‌ها</h2><span class="sub">آخرین ' + (S.tf === 'D' ? 'جلسه' : S.tf === 'W' ? 'هفته' : 'ماه') + '</span></div><div class="scroll"><table class="rows"><thead><tr><th>شاخص</th><th class="l">مقدار</th><th class="l">وضعیت</th></tr></thead><tbody>' + rows.join('') + '</tbody></table></div>' +
      '<p class="note">این جدول فقط می‌گوید هر شاخص الان کجاست؛ سیگنال خرید یا فروش نیست.</p></section>' +
      '<section class="card span4"><div class="hd"><h2>نقاط پیوت کلاسیک</h2><span class="sub">از ' + (S.tf === 'D' ? 'جلسهٔ' : S.tf === 'W' ? 'هفتهٔ' : 'ماه') + ' قبل</span></div>' + pv +
      '<p class="note">P = (بیشترین + کمترین + بسته) ÷ ۳؛ R1 = ۲P − کمترین؛ S1 = ۲P − بیشترین؛ R2 = P + دامنه؛ S2 = P − دامنه.</p></section>';
  }

  /* ---------- events ---------- */
  document.addEventListener('click', function (e) {
    if (!el || !el.contains(e.target) || !/^#\/ta/.test(location.hash)) return;
    if (e.target.closest('[data-ta-retry]')) { e.preventDefault(); X = { ins: null, raw: null, err: null }; render(['ta', location.hash.split('/')[2]], el, api); return; }
    var g = e.target.closest('[data-ta-go]');
    if (g) { var v = (document.getElementById('tq').value || '').trim(), r = api.bySym(v) || api.rows().filter(function (x) { return x.s.indexOf(v) === 0 || x.n.indexOf(v) >= 0; })[0]; if (r) location.hash = '#/ta/' + r.ins; return; }
    var t = e.target.closest('[data-ta] [data-v]'); if (!t) return;
    var grp = t.parentNode.getAttribute('data-ta'), v2 = t.getAttribute('data-v');
    if (grp === 'tf') S.tf = v2; else if (grp === 'range') S.range = v2; else if (grp === 'close') S.close = v2;
    else if (grp === 'ov') S.ov[v2] = S.ov[v2] ? 0 : 1; else if (grp === 'pane') S.pane[v2] = S.pane[v2] ? 0 : 1;
    save(); draw();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.id === 'tq') { var g = el && el.querySelector('[data-ta-go]'); if (g) g.click(); } });
  window.addEventListener('hashchange', function () { if (!/^#\/ta\//.test(location.hash)) kill(); });

  /* ---------- Excel: every bar with its indicators, in the chosen time frame and price (button: market/export.js) ---------- */
  function xl(R) {
    var K = window.MKX; if (!K || !api) return null;
    if (!R[1]) {
      var A = api.rows().slice().sort(function (a, c) { return c.v - a.v; });
      return { name: 'technical', sheets: [K.sheet('نمادها', [['نماد', function (r) { return r.s; }], ['نام', function (r) { return r.n; }], ['صنعت', function (r) { return r.ind; }], ['آخرین قیمت', function (r) { return r.p; }], ['تغییر امروز', function (r) { return r.td ? r.c : null; }, 'p'], ['تغییر ماه', function (r) { return r.m1; }, 'p'],
        ['بالای میانگین ۲۰ جلسه', function (r) { return r.a20 == null ? null : r.a20 ? 'بله' : 'نه'; }], ['بالای میانگین ۵۰ جلسه', function (r) { return r.a50 == null ? null : r.a50 ? 'بله' : 'نه'; }], ['بیشترین پایانی ۲۰ جلسه', function (r) { return r.hi20; }], ['کمترین پایانی ۲۰ جلسه', function (r) { return r.lo20; }], ['ارزش معاملات (ریال)', function (r) { return r.td ? r.v : null; }]], A)],
        info: [['جلسه', (api.asOf() || {}).jdate || ''], ['منبع', 'TSETMC'], ['شاخص‌های یک نماد', 'برای خروجی RSI، MACD و بقیه، نمودار همان نماد را باز کنید و دوباره خروجی بگیرید']] };
    }
    if (X.ins !== R[1] || !X.raw || X.raw.length < 2) return null;
    var B = bars(), I = calc(B), r = api.by(X.ins) || {}, tf = S.tf === 'D' ? 'روزانه' : S.tf === 'W' ? 'هفتگی' : 'ماهانه', idx = B.map(function (x, i) { return i; }).reverse();
    var c = [['تاریخ', function (i) { return K.j(B[i].time); }], ['باز', function (i) { return B[i].open; }], ['بیشترین', function (i) { return B[i].high; }], ['کمترین', function (i) { return B[i].low; }], ['بسته', function (i) { return B[i].close; }], ['تغییر', function (i) { return i ? B[i].close / B[i - 1].close - 1 : null; }, 'p'], ['حجم', function (i) { return B[i].v; }], ['ارزش (ریال)', function (i) { return B[i].val; }]]
      .concat([['میانگین ساده ۲۰', 'sma20'], ['میانگین ساده ۵۰', 'sma50'], ['میانگین ساده ۲۰۰', 'sma200'], ['میانگین نمایی ۲۰', 'ema20'], ['بولینگر بالا', 'bbU'], ['بولینگر پایین', 'bbL'], ['RSI ۱۴', 'rsi'], ['MACD', 'macd'], ['خط سیگنال MACD', 'sig'], ['هیستوگرام MACD', 'hist'], ['استوکاستیک K%', 'k'], ['استوکاستیک D%', 'd'], ['ADX ۱۴', 'adx'], ['DI+', 'pdi'], ['DI−', 'ndi'], ['ATR ۱۴', 'atr'], ['OBV', 'obv'], ['تنکان‌سن', 'ten'], ['کیجون‌سن', 'kij']]
        .map(function (m) { return [m[0], function (i) { return I[m[1]][i]; }]; }))
      // the cloud over a bar was computed 26 bars before it, as the chart draws it
      .concat([['ابر ایچیموکو، خط اول', function (i) { return i > 25 ? I.spA[i - 26] : null; }], ['ابر ایچیموکو، خط دوم', function (i) { return i > 25 ? I.spB[i - 26] : null; }]]);
    return { name: 'technical', sheets: [K.sheet('قیمت و شاخص‌ها', c, idx)], info: [['نماد', r.s || ''], ['نام', r.n || ''], ['دوره', tf], ['قیمت بسته', S.close === 'pc' ? 'قیمت پایانی' : 'آخرین معامله'], ['تعدیل', 'افزایش سرمایه و سود نقدی'], ['منبع', 'TSETMC؛ شاخص‌ها در همین برنامه حساب شده‌اند']] };
  }

  window.MarketTA = { render: render, lib: lib, xl: xl };
})();
