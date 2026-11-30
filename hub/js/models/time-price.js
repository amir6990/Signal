/* =====================================================================
 * TIME & PRICE SCENARIOS — directive 32. A standalone section for the conditional time-and-price style (Fibonacci fan of the last
 * swing, the deciding level, the deciding time window, «close beyond the level by the end of the window, or a correction in price / in
 * time»). Reads Hub.timeprice; every scenario is registered before its window and graded after it; the method is back-tested against
 * controls. It issues no trade: the central decision is shown beside it.
 * Tabs: the scenario now (chart + card) · all assets · register and results · back-test and validity · method and critique.
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub; if (!root.document || !Hub || !Hub.toolkit || !Hub.timeprice || !Hub.cycles) return;
  var U = Hub.util, h = U.h, TK = Hub.toolkit, TP = Hub.timeprice, CY = Hub.cycles, TE = Hub.tradeEngine, KEY = 'hub.timepriceUI.v1', INT = 'hub.tpintra.v1';
  function isF(x) { return typeof x === 'number' && isFinite(x); }
  var fa = TE ? TE.fa : function (x, d) { return isF(x) ? (+x).toLocaleString('fa-IR', { maximumFractionDigits: d == null ? 2 : d }) : '—'; }, pct = TE ? TE.pct : function (x, d) { return fa(x * 100, d) + '٪'; };
  var CLS = { stock: 'سهام', fund: 'صندوق', index: 'شاخص بورس', gold: 'طلا و سکه', fx: 'ارز', crypto: 'رمزارز', commodity: 'کالا و انرژی', intl: 'بازار جهانی' };
  // the fixed watch list: these are registered automatically at every run, so the register is not a hand-picked set of successes
  var WATCH = ['g:mesghal', 'g:sekee', 'g:geram18', 'g:price_dollar_rl', 'g:price_eur', 'g:ons', 'x:btc', 'x:eth', 'ix:total'];
  // intraday bars from documented public market APIs (Binance klines): crypto, PAXG (1 troy ounce of gold — proxy of the ounce), EUR/USDT (proxy of EUR/USD)
  var BN = { 'x:btc': 'BTCUSDT', 'x:eth': 'ETHUSDT', 'g:ons': 'PAXGUSDT', 'eurusd': 'EURUSDT' };
  var BNFA = { 'g:ons': 'PAXG/USDT (توکن یک اونس طلا؛ جانشین انس)', eurusd: 'EUR/USDT (جانشین یورو به دلار)' };
  function P(t, cls) { return h('p', { class: cls || 'small', 'data-notr': '1', text: t }); }
  function chip(t, cls) { return h('span', { class: 'sev ' + (cls || 'sev-info'), 'data-notr': '1', text: t }); }
  function table(head, rows) { return h('div', { class: 'grid-wrap' }, [h('table', { class: 'grid aud se' }, [h('thead', null, [h('tr', null, head.map(function (t) { return h('th', { class: 'lbl', text: t }); }))]),
    h('tbody', null, rows.map(function (r) { return h('tr', null, r.map(function (c) { return h('td', { 'data-notr': '1' }, [c instanceof Node ? c : document.createTextNode(c == null ? '—' : String(c))]); })); }))])]); }
  function sel(S, k, lab, opts, ctx) { var s = h('select', { class: 'f-sel', 'aria-label': lab }, opts.map(function (o) { return h('option', { value: o[0], text: o[1] }); })); s.value = S[k] != null ? String(S[k]) : opts[0][0];
    s.addEventListener('change', function () { S[k] = s.value; ctx.rerender(); }); return h('label', { class: 'small', 'data-notr': '1' }, [document.createTextNode(lab + ' '), s]); }
  function sh(d) { return TE && TE.shamsi ? TE.shamsi(d) : String(d); }
  function when(S, i) { if (S.ts && S.ts[Math.min(i, S.n - 1)] && i < S.n) return new Date(S.ts[i]).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    if (i < S.n) return sh(S.d[i]); var step = spacing(S); if (S.ts && S.ts[S.n - 1]) return new Date(S.ts[S.n - 1] + (i - S.n + 1) * step).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) + ' (تقریبی)';
    var s = String(S.d[S.n - 1]), t = Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)) + (i - S.n + 1) * step, d = new Date(t); return sh(d.getUTCFullYear() * 1e4 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate()) + ' (تقریبی)'; }
  // bar spacing in ms: intraday from timestamps; daily / weekly from the median calendar gap of the last 60 bars (so the projected dates follow the market's own week)
  function spacing(S) { if (S.ts && S.ts[S.n - 1] && S.ts[S.n - 2]) return S.ts[S.n - 1] - S.ts[S.n - 2]; var g = [], day = function (d) { var s = String(d); return Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)); };
    for (var i = Math.max(1, S.n - 60); i < S.n; i++) g.push(day(S.d[i]) - day(S.d[i - 1])); g.sort(function (a, b) { return a - b; }); return g[g.length >> 1] || 864e5; }
  function unitOf(k) { return /^(g:ons|x:|ix:)/.test(k) ? (/^ix:/.test(k) ? 'واحد شاخص' : 'دلار') : /^(g:|s:)/.test(k) ? 'ریال' : ''; }
  function n(v) { return isF(v) ? fa(v, Math.abs(v) < 10 ? 4 : Math.abs(v) < 1000 ? 2 : 0) : '—'; }

  /* ---------- the assets and their series ---------- */
  function assetList() { var L = []; try { CY.seriesList().forEach(function (x) { L.push({ key: x.key, sym: x.sym, cls: x.cls, rows: x.rows }); }); } catch (e) { /* no market data */ }
    var ST = U.store.get('hub.sigstocks.v1', null); if (ST && ST.watch) ST.watch.forEach(function (w) { var d = ST.data[w.symbol], px = d && d.px; if (w.active === false || !px || px.length < 300 || w.ftype === 'fixed') return; L.push({ key: 's:' + w.symbol, sym: w.symbol, cls: w.ftype ? 'fund' : 'stock', px: px }); });
    return L; }
  function rowsOf(a) { if (a.rows) return a.rows; var TE2 = Hub.tradeEngine, R = a.px.filter(function (r) { return !r.live && r.close > 0; }); if (!TE2 || !TE2.prep) return R; var X = TE2.prep(R), o = []; for (var i = 0; i < X.n; i++) o.push({ date: X.d[i], close: X.c[i], high: X.h[i], low: X.l[i] }); return o; }
  // intraday rows: Binance bars fetched into this section's store, the crypto bars of the global-markets update, or this hub's own recorded live quotes
  function intraRows(key, tf) { var I = U.store.get(INT, null), b = I && I.by && I.by[key] && I.by[key][tf]; if (b && b.length) return { rows: b, src: 'Binance ' + (BN[key] || ''), at: I.by[key].at };
    var G = U.store.get('hub.sigglobal.v1', null), id = key.replace(/^x:/, ''), g = G && G.tf && G.tf[id]; if (g && g[tf === '4h' ? 'h4' : 'h1'] && g[tf === '4h' ? 'h4' : 'h1'].length) return { rows: g[tf === '4h' ? 'h4' : 'h1'], src: 'Binance / Gate (به‌روزرسانی بازارهای جهانی)', at: g.at };
    var T = TP.ticks(key); if (T.length) { var B = TP.fromTicks(T, tf === '4h' ? 4 : 1); return { rows: B, src: 'قیمت‌های لحظه‌ای ثبت‌شده در همین برنامه (' + fa(T.length, 0) + ' نقطه از ' + new Date(T[0][0]).toLocaleDateString('fa-IR') + ')', at: T[T.length - 1][0], ticks: true }; }
    return null; }
  function fetchIntra(key) { var D = Hub.data, s = BN[key]; if (!D || !D.web || !s) return Promise.reject(new Error('برای این دارایی منبع کندل درون‌روزی عمومی تعریف نشده است'));
    var one = function (iv) { return D.web('https://api.binance.com/api/v3/klines?symbol=' + s + '&interval=' + iv + '&limit=1000', 'Binance').then(function (j) { if (!Array.isArray(j)) throw new Error('پاسخ Binance قالب مورد انتظار را ندارد');
      return j.map(function (r) { var c = +r[4], t = Number(r[0]); return c > 0 ? { ts: t, date: Number(new Date(t + 3.5 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '')), open: +r[1], high: +r[2], low: +r[3], close: c } : null; }).filter(Boolean); }); };
    return Promise.all([one('4h'), one('1h')]).then(function (r) { var I = U.store.get(INT, null) || { v: 1, by: {} }; I.by[key] = { '4h': r[0], '1h': r[1], at: Date.now() }; U.store.set(INT, I); return r; }); }
  function seriesOf(a, tf) { if (tf === '1d' || tf === '1w') { var R = rowsOf(a); return R && R.length > 60 ? { S: TP.series(R, tf), src: tf === '1w' ? 'کندل هفتگی ساخته‌شده از دادهٔ روزانه' : 'دادهٔ روزانهٔ مرکز داده' } : null; }
    var I = intraRows(a.key, tf); if (!I || I.rows.length < 60) return { S: null, src: I ? I.src : null, need: I ? I.rows.length : 0 };
    var S = TP.series(I.rows, '1d'); S.tf = tf; S.ts = I.rows.filter(function (r) { return r.close > 0; }).map(function (r) { return r.ts; }); return { S: S, src: I.src, at: I.at }; }

  /* ---------- state and run ---------- */
  function sample() { return { version: 1, tool: 'time-price', asset: 'g:mesghal', tf: '1d', k: '3', wick: '0', cls: 'all', lim: 80 }; }
  function run(S) { var A = assetList(), byK = {}; A.forEach(function (a) { byK[a.key] = a; }); var a = byK[S.asset] || A[0], ch = [];
    if (!A.length) ch.push({ level: 'warning', msg: 'دادهٔ بازار بارگذاری نشده است؛ ابتدا مرکز داده را به‌روز کنید.' });
    var cur = a ? seriesOf(a, S.tf) : null, sc = cur && cur.S ? TP.scenario(cur.S, { k: +S.k, wick: S.wick === '1' }) : null;
    // the watch list is registered at every run (daily; and 4-hour where intraday bars exist), then every open entry is graded
    var reg = 0, gr = 0; WATCH.forEach(function (k) { var w = byK[k]; if (!w) return; ['1d', '4h'].forEach(function (tf) { var q = seriesOf(w, tf); if (!q || !q.S) return; var s2 = TP.scenario(q.S, { k: 3 }); if (s2.ok && TP.register(k, w.sym, q.S, s2, 'خودکار — فهرست پایش ثابت')) reg++; gr += TP.gradeLog(k, q.S); }); });
    if (a && cur && cur.S) gr += TP.gradeLog(a.key, cur.S);
    var X = Hub.tradeUI && Hub.tradeUI.engineMemo ? Hub.tradeUI.engineMemo() : null; X = X && X.X ? X.X : X;
    return { A: A, a: a, cur: cur, sc: sc, reg: reg, gr: gr, C: (X && X.central) || (Hub.central && Hub.central.get()) || null, checks: ch }; }
  function cenFa(R, key) { var C = R.C, r = C && C.by ? C.by[key] : null; return r ? r.actFa + ' — ' + r.stFa + (r.stage ? '' : '') : 'این دارایی رکورد مرکزی ندارد'; }

  /* ---------- the chart: price, the fan of the last swing, retracements, the deciding level and windows ---------- */
  function chart(S, sc) { var NS = 'http://www.w3.org/2000/svg', W = 760, Hh = 320, pad = 46, n0 = Math.max(0, Math.min(sc.sw.A.i - 10, S.n - 60)), n1 = S.n - 1 + 25, sw = sc.sw;
    var ys = []; for (var i = n0; i < S.n; i++) { ys.push(S.h[i], S.l[i]); } ys.push(sc.level); var lo = Math.min.apply(null, ys), hi = Math.max.apply(null, ys), sp = hi - lo || 1; lo -= sp * 0.08; hi += sp * 0.12;
    var X = function (i) { return pad + (i - n0) / (n1 - n0) * (W - pad - 10); }, Y = function (v) { return 10 + (hi - v) / (hi - lo) * (Hh - 30); };
    var svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + Hh); svg.setAttribute('class', 'tp-chart'); svg.setAttribute('direction', 'ltr'); svg.style.direction = 'ltr'; svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'نمودار بادبزن فیبوناچی و پنجره‌های زمانی');
    var el = function (t, a) { var e = document.createElementNS(NS, t); Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); svg.appendChild(e); return e; };
    var txt = function (x, y, s, c, anc) { var e = el('text', { x: x, y: y, fill: c || 'currentColor', 'font-size': 10, 'text-anchor': anc || 'start' }); e.textContent = s; return e; };
    (sc.W || []).forEach(function (w) { if (w.b < n0) return; el('rect', { x: X(Math.max(w.a, n0)), y: 10, width: Math.max(2, X(w.b) - X(Math.max(w.a, n0))), height: Hh - 30, fill: 'rgba(217,164,65,0.10)' }); txt(X(w.c), Hh - 8, w.k + '×', '#d9a441', 'middle'); });
    el('rect', { x: X(sc.win.a) - 1, y: 10, width: Math.max(3, X(sc.win.b) - X(sc.win.a) + 2), height: Hh - 30, fill: 'rgba(224,122,95,0.18)' });
    TP.RR.filter(function (r) { return r <= 1.13; }).forEach(function (r) { var v = sw.B.p + r * (sw.A.p - sw.B.p); if (v < lo || v > hi) return; el('line', { x1: X(sw.B.i), x2: X(n1), y1: Y(v), y2: Y(v), stroke: 'rgba(150,150,150,0.35)', 'stroke-dasharray': '3 3' }); txt(W - 12, Y(v) + 11, 'ret ' + r, '#999', 'end'); });
    TP.FR.forEach(function (r) { var y1 = Y(sw.A.p), v2 = TP.fanAt(sw.A, sw.B, r, n1); el('line', { x1: X(sw.A.i), y1: y1, x2: X(n1), y2: Y(v2), stroke: r === 0 || r === 1 ? 'rgba(200,200,200,0.55)' : 'rgba(91,139,217,0.75)', 'stroke-width': 1 }); if (v2 > lo && v2 < hi) txt(X(n1) - 2, Y(v2) - 2, String(r), '#5b8bd9', 'end'); });
    var d = ''; for (var j = n0; j < S.n; j++) d += (j === n0 ? 'M' : 'L') + X(j).toFixed(1) + ' ' + Y(S.c[j]).toFixed(1); el('path', { d: d, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4 });
    for (var k2 = n0; k2 < S.n; k2++) el('line', { x1: X(k2), x2: X(k2), y1: Y(S.h[k2]), y2: Y(S.l[k2]), stroke: 'rgba(150,150,150,0.35)' });
    el('line', { x1: X(n0), x2: X(n1), y1: Y(sc.level), y2: Y(sc.level), stroke: '#e07a5f', 'stroke-width': 1.6 }); txt(pad + 2, Y(sc.level) - 3, 'سطح کلیدی ' + n(sc.level), '#e07a5f');
    el('circle', { cx: X(sw.A.i), cy: Y(sw.A.p), r: 3.5, fill: '#d9a441' }); el('circle', { cx: X(sw.B.i), cy: Y(sw.B.p), r: 3.5, fill: '#d9a441' }); el('line', { x1: X(S.n - 1), x2: X(S.n - 1), y1: 10, y2: Hh - 20, stroke: 'rgba(150,150,150,0.5)' });
    return h('div', { class: 'tp-wrap' }, [svg, P('آبی: خطوط بادبزن فیبوناچی از نقطهٔ عطف A به B · خط‌چین: سطوح بازگشت موج AB · زرد: پنجره‌های زمانی فیبوناچی موج · نارنجی: پنجرهٔ تصمیم و سطح کلیدی. خط عمودی: آخرین کندل.', 'small muted')]); }

  /* ---------- 1 · the scenario now ---------- */
  function rateRow(lab, r) { return [lab, fa(r.n, 0), pct(r.hold, 0), pct(r.pc, 0), pct(r.tc, 0), pct(r.late, 0), pct(r.brk, 0)]; }
  function nowTab(ctx) { var S0 = ctx.S, R = ctx.R, a = R.a, cur = R.cur, sc = R.sc;
    var opts = R.A.slice().sort(function (x, y) { return (WATCH.indexOf(y.key) >= 0) - (WATCH.indexOf(x.key) >= 0) || String(x.sym).localeCompare(String(y.sym), 'fa'); }).map(function (x) { return [x.key, x.sym + ' · ' + (CLS[x.cls] || x.cls)]; });
    var bar = h('div', { class: 'row-ctl', style: 'flex-wrap:wrap;gap:.5rem' }, [sel(S0, 'asset', 'دارایی', opts.length ? opts : [['', '—']], ctx), sel(S0, 'tf', 'تایم‌فریم', [['1d', 'روزانه'], ['1w', 'هفتگی'], ['4h', '۴ ساعته'], ['1h', '۱ ساعته']], ctx),
      sel(S0, 'k', 'مقیاس موج (ZigZag)', [['2', '۲ × ATR (موج کوچک)'], ['3', '۳ × ATR'], ['4', '۴ × ATR'], ['6', '۶ × ATR (موج بزرگ)']], ctx), sel(S0, 'wick', 'نقاط لنگر', [['0', 'قیمت بسته‌شدن'], ['1', 'سقف و کف کندل']], ctx)]);
    var top = [bar]; if (!a) return ctx.panel('سناریوی زمان و قیمت', top.concat([P('دارایی‌ای با دادهٔ کافی پیدا نشد.')]));
    if (!cur || !cur.S) { var can = !!BN[a.key];
      top.push(h('div', { class: 'callout warn' }, [P((cur && cur.need ? 'فقط ' + fa(cur.need, 0) + ' کندل ' + TP.TFFA[S0.tf] + ' موجود است (دست‌کم ۶۰ لازم است). ' : 'کندل ' + TP.TFFA[S0.tf] + ' برای ' + a.sym + ' موجود نیست. ') +
        (can ? 'می‌توانید آن را از Binance بگیرید' + (BNFA[a.key] ? ' (' + BNFA[a.key] + ')' : '') + '.' : 'تاریخچهٔ درون‌روزی عمومی برای این دارایی نیست؛ این برنامه از امروز قیمت‌های لحظه‌ای را ثبت می‌کند و کندل‌های ۱ و ۴ ساعته از همان ساخته می‌شوند.')),
        can ? h('button', { class: 'btn', type: 'button', text: 'دریافت کندل‌های ۴ و ۱ ساعته از Binance', onclick: function (ev) { ev.target.disabled = true; ev.target.textContent = 'در حال دریافت…'; fetchIntra(a.key).then(function () { ctx.rerender(); }, function (e) { ev.target.disabled = false; ev.target.textContent = 'خطا: ' + e.message; }); } }) : null]));
      return ctx.panel('سناریوی زمان و قیمت — ' + a.sym, top); }
    var S = cur.S;
    if (!sc || !sc.ok) return ctx.panel('سناریوی زمان و قیمت — ' + a.sym + ' · ' + TP.TFFA[S0.tf], top.concat([P('منبع: ' + cur.src), h('div', { class: 'callout info' }, [P((sc && sc.why) || 'سناریو ساخته نشد.')]), sc && sc.sw ? chart(S, Object.assign({ level: sc.px, win: { a: S.n, b: S.n }, W: [] }, sc)) : null]));
    var bt = TP.backtest(S, { k: +S0.k, wick: S0.wick === '1' }), RF = TP.rates(bt.F), RD = TP.rates(bt.D), side = sc.up ? 'بالای' : 'زیر', tf = TP.TFFA[S.tf] || S.tf;
    var card = [
      ['دارایی · تایم‌فریم', a.sym + ' · ' + tf + ' · منبع: ' + cur.src],
      ['تاریخ تحلیل · قیمت', when(S, S.n - 1) + ' · ' + n(sc.px) + (unitOf(a.key) ? ' ' + unitOf(a.key) : '')],
      ['موج مرجع (لنگرها)', (sc.sw.A.type === 'H' ? 'سقف ' : 'کف ') + n(sc.sw.A.p) + ' (' + when(S, sc.sw.A.i) + ') ← ' + (sc.sw.B.type === 'H' ? 'سقف ' : 'کف ') + n(sc.sw.B.p) + ' (' + when(S, sc.sw.B.i) + ')'],
      ['محدودهٔ کلیدی', n(sc.level) + ' — هم‌پوشانی: ' + sc.tools.join('، ') + (sc.nTools > 1 ? ' (' + fa(sc.nTools, 0) + ' ابزار مستقل)' : ' (یک ابزار)')],
      ['پنجرهٔ زمانی تصمیم', when(S, sc.win.a) + ' تا ' + when(S, sc.win.b) + ' — ' + sc.win.src],
      ['معیار', 'بسته‌شدن کندل ' + tf + ' ' + side + ' ' + n(sc.level)],
      ['سناریوی ۱ — اصلاح قیمتی', 'اگر تا پایان پنجره هیچ کندل ' + tf + ' ' + side + ' ' + n(sc.level) + ' بسته نشود: حرکت ' + (sc.up ? 'نزولی' : 'صعودی') + ' دست‌کم ۱٫۵ ATR (' + n(sc.pcDist) + ') از سطح کلیدی تا ' + fa(sc.H, 0) + ' کندل بعد' + (sc.target ? '؛ سطح بعدی: ' + n(sc.target.v) + ' (' + sc.target.fa + ')' : '')],
      ['سناریوی ۲ — اصلاح زمانی', 'بدون حرکت قیمتی به آن اندازه، و بدون بسته‌شدن ' + side + ' سطح کلیدی در ' + fa(sc.H, 0) + ' کندل بعد (نوسان محدود)'],
      ['شرط ابطال', 'بسته‌شدن یک کندل ' + tf + ' ' + side + ' ' + n(sc.level) + ' در پنجره'],
      ['سابقهٔ همین قاعده روی همین دارایی', 'رخدادهای مشابه: ' + fa(RF.n, 0) + ' · ماندن زیر سطح تا پایان پنجره ' + pct(RF.hold, 0) + ' · اصلاح قیمتی پس از آن ' + pct(RF.pc, 0) + ' · اصلاح زمانی ' + pct(RF.tc, 0) + ' · شکست دیرهنگام ' + pct(RF.late, 0)],
      ['همان قاعده روی سطح دلخواه (کنترل)', 'سطح‌هایی به همان فاصله اما بدون خط بادبزن: ماندن ' + pct(RD.hold, 0) + ' · اصلاح قیمتی ' + pct(RD.pc, 0) + ' (n=' + fa(RD.n, 0) + ')' + (RF.n >= 30 && RD.n >= 30 ? (Math.abs(RF.hold - RD.hold) < 0.05 ? ' — خط بادبزن روی این دارایی برتری معناداری بر سطح دلخواه نشان نداده است' : RF.hold > RD.hold ? ' — خط بادبزن در این دارایی بیشتر مانع شده (آزمون معناداری در زبانهٔ آزمون تاریخی)' : ' — خط بادبزن در این دارایی کمتر از سطح دلخواه مانع شده') : '')],
      ['حکم مرکزی سیستم', cenFa(R, a.key)]];
    var regBtn = h('button', { class: 'btn ghost', type: 'button', text: 'ثبت این سناریو پیش از وقوع', onclick: function (ev) { var e = TP.register(a.key, a.sym, S, sc, 'ثبت دستی'); ev.target.disabled = true; ev.target.textContent = e ? 'ثبت شد (' + new Date(e.at).toLocaleTimeString('fa-IR') + ')' : 'این سناریو پیش‌تر ثبت شده است'; } });
    return ctx.group([ctx.panel('سناریوی زمان و قیمت — ' + a.sym + ' · ' + tf, top.concat([chart(S, sc)])),
      ctx.panel('کارت سناریو (شرطی، پیش از وقوع)', [table(['مورد', 'مقدار'], card), h('div', { class: 'row-ctl' }, [regBtn]),
        P('این کارت یک فرضیهٔ شرطی است، نه سیگنال. اقدام معاملاتی فقط حکم مرکزی سیستم است (ردیف آخر). نرخ‌های بالا از همین سری و با همین قواعد، بدون نگاه به آینده محاسبه شده‌اند.', 'small muted')]),
      ctx.panel('سطوح و پنجره‌های موج مرجع', [table(['ابزار', 'سطح در کندل جاری', 'فاصله از قیمت'], TP.levels(S, { A: sc.sw.A, B: sc.sw.B, P: CY.known(CY.zigzag(S, +S0.k), S.n - 1) }, S.n - 1).filter(function (l) { return Math.abs(l.v - sc.px) <= 4 * sc.atr; }).sort(function (x, y) { return y.v - x.v; }).map(function (l) { return [l.fa, n(l.v), pct(l.v / sc.px - 1, 1)]; })),
        (sc.W || []).length ? table(['پنجرهٔ زمانی (نسبت فیبوناچی × طول موج AB)', 'از', 'تا'], sc.W.map(function (w) { return [fa(w.k, 3) + ' ×', when(S, w.a), when(S, w.b)]; })) : P('همهٔ پنجره‌های زمانی فیبوناچی این موج گذشته‌اند؛ پنجرهٔ تصمیم سه کندل بعد است.')]),
      ctx.panel('نرخ‌های این دارایی (همین تایم‌فریم و مقیاس)', [table(['قاعده', 'رخداد', 'ماندن تا پایان پنجره', 'اصلاح قیمتی', 'اصلاح زمانی', 'شکست دیرهنگام', 'ابطال در پنجره'], [rateRow('خط بادبزن فیبوناچی، پنجرهٔ ۳ کندلی', RF), rateRow('کنترل: سطح دلخواه با همان فاصله', RD), rateRow('کنترل: بادبزن با نسبت‌های غیرفیبوناچی', TP.rates(bt.X))])])]); }

  /* ---------- 2 · every asset (daily) ---------- */
  function scanTab(ctx) { var S0 = ctx.S, R = ctx.R, rows = [];
    R.A.filter(function (a) { return S0.cls === 'all' || a.cls === S0.cls; }).forEach(function (a) { var q = seriesOf(a, '1d'); if (!q || !q.S) return; var sc = TP.scenario(q.S, { k: 3 }); if (!sc.ok) return; var S = q.S;
      rows.push({ a: a, sc: sc, d: Math.abs(sc.level / sc.px - 1), row: [a.sym, CLS[a.cls] || a.cls, n(sc.px), (sc.up ? 'مقاومت ' : 'حمایت ') + n(sc.level), pct(sc.level / sc.px - 1, 1), sc.tools.slice(0, 3).join('، '), when(S, sc.win.a) + ' تا ' + when(S, sc.win.b), cenFa(R, a.key)] }); });
    rows.sort(function (x, y) { return x.d - y.d; });
    return ctx.panel('همهٔ دارایی‌ها — سناریوی روزانه (مقیاس ۳ × ATR)', [h('div', { class: 'row-ctl' }, [sel(S0, 'cls', 'طبقه', [['all', 'همه']].concat(Object.keys(CLS).map(function (k) { return [k, CLS[k]]; })), ctx)]),
      P(fa(rows.length, 0) + ' دارایی سناریوی فعال دارند (قیمت در فاصلهٔ ۱٫۵ ATR از یک سطح). مرتب: نزدیک‌ترین به سطح کلیدی.'),
      table(['دارایی', 'طبقه', 'قیمت', 'سطح کلیدی', 'فاصله', 'ابزارها', 'پنجرهٔ تصمیم', 'حکم مرکزی'], rows.slice(0, +S0.lim || 80).map(function (x) { return x.row; }))]); }

  /* ---------- 3 · the register ---------- */
  var RS = { 'break': 'ابطال (بسته‌شدن فراتر از سطح در پنجره)', pc: 'اصلاح قیمتی', tc: 'اصلاح زمانی', late: 'شکست دیرهنگام (سناریو رد شد)', open: 'در انتظار کندل‌های پس از پنجره' };
  function logTab(ctx) { var L = TP.logLoad(), st = TP.logStats(L), F = L.f.slice().reverse();
    return ctx.group([ctx.panel('سناریوهای ثبت‌شده پیش از وقوع و نتیجه', [P('ثبت‌شده: ' + fa(st.registered, 0) + ' · نمره‌خورده: ' + fa(st.n, 0) + (st.n ? ' · ماندن تا پایان پنجره ' + pct(st.hold, 0) + ' · اصلاح قیمتی ' + pct(st.pc, 0) + ' · اصلاح زمانی ' + pct(st.tc, 0) + ' · شکست دیرهنگام ' + pct(st.late, 0) + ' · ابطال ' + pct(st.brk, 0) : '')),
      P('فهرست پایش ثابت (' + WATCH.length + ' دارایی) در هر اجرا خودکار ثبت می‌شود تا این جدول مجموعه‌ای از موفقیت‌های گزینش‌شده نباشد. هر ردیف هنگام صدور ثبت و پس از پنجره با همان قواعد نمره داده می‌شود و ویرایش نمی‌شود.', 'small muted'),
      table(['دارایی', 'تایم‌فریم', 'ثبت', 'قیمت', 'سطح کلیدی', 'پنجره', 'نتیجه', 'منشأ'], F.slice(0, 300).map(function (e) { return [e.sym, TP.TFFA[e.tf] || e.tf, new Date(e.at).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' }), n(e.px), (e.up ? 'مقاومت ' : 'حمایت ') + n(e.level), (e.winD[0] ? String(e.winD[0]) : '—') + ' … ' + (e.winD[1] ? String(e.winD[1]) : 'آینده'), e.res ? RS[e.res.r] || e.res.r : 'باز', e.note || '']; }))])]); }

  /* ---------- 4 · back-test and validity ---------- */
  // the pooled result of the acceptance run on the published history (directive 32 report; 23 markets + 40 most liquid shares, 2026-11-30)
  var POOLED = [['روزانه · موج ۲×ATR · بسته‌شدن', '۹٬۰۶۸', '۴۴٫۹٪', '۴۴٫۵٪ (p=۰٫۶۳)', '۴۲٫۶٪', '۵۹٫۶٪ در برابر ۶۱٫۹٪ (p=۰٫۰۱۶، به زیان فیبوناچی)'], ['روزانه · موج ۳×ATR · بسته‌شدن', '۷٬۱۷۲', '۴۵٫۵٪', '۴۵٫۸٪ (p=۰٫۶۷)', '۴۳٫۵٪', '۵۷٫۰٪ در برابر ۵۷٫۷٪ (p=۰٫۵۴)'],
    ['روزانه · موج ۲×ATR · سقف/کف', '۸٬۸۶۳', '۴۳٫۷٪', '۴۵٫۰٪ (p=۰٫۰۸)', '۴۱٫۲٪', '—'], ['روزانه · موج ۳×ATR · سقف/کف', '۷٬۰۳۶', '۴۴٫۷٪', '۴۴٫۹٪ (p=۰٫۷۱)', '۳۸٫۹٪ (p=۰٫۰۴۶)', '—'], ['هفتگی · موج ۲×ATR · بسته‌شدن', '۱٬۵۹۴', '۴۴٫۹٪', '۴۰٫۷٪ (p=۰٫۰۱۳)', '۴۲٫۶٪', '۶۲٫۴٪ در برابر ۶۴٫۷٪ (p=۰٫۳۱)'], ['هفتگی · موج ۲×ATR · سقف/کف', '۱٬۶۰۰', '۴۳٫۳٪', '۴۱٫۴٪ (p=۰٫۲۶)', '۴۲٫۶٪', '—']];
  function btTab(ctx) { var S0 = ctx.S, R = ctx.R, cur = R.cur, out = [];
    out.push(ctx.panel('نتیجهٔ آزمون تاریخی همهٔ بازارها (اجرای پذیرش، دادهٔ منتشرشده)', [table(['پیکربندی', 'رخداد', 'ماندن تا پایان پنجره (۳ کندل) — خط بادبزن فیبوناچی', 'کنترل: سطح دلخواه', 'کنترل: بادبزن غیرفیبوناچی', 'نقطهٔ عطف بعدی در پنجره‌های زمانی: فیبوناچی در برابر نسبت‌های غیرفیبوناچی'], POOLED),
      P('سالگرد نقاط عطف بزرگ (۱، ۲ و ۳ سال؛ ۲٬۶۰۵ پنجره): نقطهٔ عطف در ±۵ جلسه ۵۶٫۸٪ در برابر ۵۷٫۱٪ در تاریخ‌های کنترل — بدون اثر.'),
      h('div', { class: 'callout warn' }, [P('نتیجه: در دادهٔ روزانه و هفتگی، خطوط بادبزن فیبوناچی بیش از یک سطح دلخواه با همان فاصله مانع ادامهٔ حرکت نشده‌اند، و پنجره‌های زمانی فیبوناچی نقطهٔ عطف بعدی را بهتر از پنجره‌های هم‌عرض با نسبت‌های دیگر نگرفته‌اند. دو مورد با p زیر ۰٫۰۵ (هفتگی در برابر سطح دلخواه، p=۰٫۰۱۳؛ روزانه ۳×ATR در برابر بادبزن غیرفیبوناچی، p=۰٫۰۴۶) پس از اصلاح برای ۱۲ مقایسه معنادار نمی‌مانند. وضعیت روش: آزموده‌شده، فاقد برتری اثبات‌شده؛ در حکم مرکزی وزنی ندارد. تایم‌فریم ۴ ساعته روی همین سرور آزموده نشد (دادهٔ درون‌روزی در دسترس آزمون نبود) و در همین زبانه روی دادهٔ موجود شما اجرا می‌شود.')])]));
    if (cur && cur.S) { var S = cur.S, cfg = [['2', '0'], ['3', '0'], ['2', '1'], ['3', '1']].map(function (c) { var o = TP.backtest(S, { k: +c[0], wick: c[1] === '1' }); return ['موج ' + c[0] + '×ATR · ' + (c[1] === '1' ? 'سقف/کف' : 'بسته‌شدن'), o]; }), T = TP.timing(S, { k: +S0.k });
      out.push(ctx.panel('همین دارایی و تایم‌فریم: ' + R.a.sym + ' · ' + (TP.TFFA[S.tf] || S.tf) + ' (' + fa(S.n, 0) + ' کندل)', [table(['پیکربندی', 'رخداد', 'ماندن — فیبوناچی', 'ماندن — سطح دلخواه', 'ماندن — بادبزن غیرفیبوناچی', 'اصلاح قیمتی — فیبوناچی / دلخواه'],
        cfg.map(function (c) { var F = TP.rates(c[1].F), D = TP.rates(c[1].D), X = TP.rates(c[1].X); return [c[0], fa(F.n, 0), pct(F.hold, 0), pct(D.hold, 0) + ' (n=' + fa(D.n, 0) + ')', X.n ? pct(X.hold, 0) + ' (n=' + fa(X.n, 0) + ')' : '—', pct(F.pc, 0) + ' / ' + pct(D.pc, 0)]; })),
        P('پنجره‌های زمانی: نقطهٔ عطف بعدی در پنجره‌های فیبوناچی ' + pct(T.hit, 0) + ' در برابر نسبت‌های غیرفیبوناچی ' + pct(T.ctl, 0) + ' (' + fa(T.n, 0) + ' موج). پوشش بالای هر دو یعنی «تحقق در پنجره» به‌خودی‌خود دستاورد نیست.'),
        P('نمونهٔ کمتر از ۱۰۰ رخداد برای داوری کافی نیست؛ تک‌دارایی‌ها را با نتیجهٔ کلی بالا بسنجید.', 'small muted')])); }
    return ctx.group(out); }

  /* ---------- 5 · method, sources, critique ---------- */
  function methTab(ctx) { return ctx.group([ctx.panel('روش (همه از داده‌های معلوم در زمان صدور)', [table(['جزء', 'تعریف'], [
      ['موج مرجع', 'دو نقطهٔ عطف آخر ZigZag تأییدشده (آستانهٔ k × ATR). نقطه فقط پس از تأیید (بازگشت k × ATR) شناخته می‌شود.'],
      ['بادبزن فیبوناچی', 'خطوط از A که در زمانِ B از سطح B + r × (A − B) می‌گذرند؛ r ∈ {۰، ۰٫۳۸۲، ۰٫۵، ۰٫۶۱۸، ۰٫۷۵، ۰٫۸۸۶، ۱، ۱٫۱۳}. همان ساختار تصویر نمونه.'],
      ['سطح کلیدی', 'سطوح بادبزن، بازگشت/گسترش موج و نقاط عطف قبلی در فاصلهٔ ۱٫۵ ATR از قیمت؛ سطح‌هایی که کمتر از ۰٫۲۵ ATR از هم فاصله دارند یکی می‌شوند و سطح با بیشترین ابزار مستقل (سپس نزدیک‌ترین) انتخاب می‌شود.'],
      ['پنجرهٔ زمانی', 'B + k × (طول AB) با k ∈ {۰٫۳۸۲، ۰٫۵، ۰٫۶۱۸، ۱، ۱٫۲۷۲، ۱٫۶۱۸، ۲، ۲٫۶۱۸}، پهنای ±۱۰٪ زمانِ هر پیش‌بینی. اگر هیچ پنجره‌ای تا ۱۰ کندل نباشد: سه کندل بعد.'],
      ['نتیجه‌ها', 'ابطال = بسته‌شدن فراتر از سطح در پنجره · اصلاح قیمتی = حرکت ۱٫۵ ATR در خلاف جهت تا ۱۰ کندل پس از پنجره · اصلاح زمانی = نه این، نه بسته‌شدن فراتر از سطح در آن ۱۰ کندل · شکست دیرهنگام = بسته‌شدن فراتر از سطح پس از پنجره (سناریو رد شده).'],
      ['کنترل‌ها', '(۱) همان قاعده روی سطح دلخواه با فاصله‌های همان رخدادها، در کندل‌هایی که خط بادبزنی نزدیک نیست؛ (۲) بادبزن با نسبت‌های غیرفیبوناچی؛ (۳) پنجره‌های زمانی با نسبت‌های غیرفیبوناچی.'],
      ['دادهٔ درون‌روزی', 'رمزارز: Binance/Gate · انس: PAXG/USDT · یورو به دلار: EUR/USDT (هر دو جانشین، با برچسب). بازار ایران (مثقال، سکه، دلار): تاریخچهٔ درون‌روزی عمومی وجود ندارد؛ برنامه از این نسخه قیمت‌های لحظه‌ای را ثبت می‌کند و کندل ۱ و ۴ ساعته از آن می‌سازد.']])]),
    ctx.panel('بررسی نقادانهٔ نمونه‌ها', [table(['ادعا یا ساختار', 'ارزیابی'], [
      ['«اصلاح قیمتی یا اصلاح زمانی»', 'این دو با هم تقریباً هر نتیجه‌ای جز شکست قاطع را پوشش می‌دهند. برای همین نتیجه‌ها این‌جا جدا و با تعریف عددی ثبت می‌شوند.'],
      ['آپدیت‌های «تحقق»', 'فقط موارد موفق منتشر می‌شوند و نرخ پایه گفته نمی‌شود. در آزمون بالا، با همین قواعد، پس از ماندن قیمت زیر سطح دلخواه هم حدود ۳۰٪ اصلاح قیمتی رخ داده است؛ یک مورد موفق شاهد اعتبار نیست.'],
      ['پنجره‌های زمانی', 'با ۸ پنجره در افق موج، ۵۷ تا ۶۵٪ نقاط عطف بعدی در یکی از پنجره‌ها می‌افتند، چه نسبت‌ها فیبوناچی باشند چه نباشند.'],
      ['پنجرهٔ ژئوپلیتیک (۱۴ آذر تا ۲۹ دی ۱۴۰۵)', 'روش استخراج این پنجره از لنگرهای تاریخی در متن نیامده و رویدادهای ژئوپلیتیک با دادهٔ این برنامه آزمودنی نیستند. این بخش پیش‌بینی جنگ یا بحران نمی‌سازد. آزمون همان ایده روی بازار (سالگرد نقاط عطف بزرگ) اثری نشان نداد.'],
      ['آنچه ارزش دارد', 'قالب شرطی (سطح، مهلت، معیار بسته‌شدن، شرط ابطال) چارچوب خوبی برای مدیریت ریسک و ثبت پیش از وقوع است، حتی اگر نسبت‌های فیبوناچی برتری آماری نداشته باشند.']]),
      P('پژوهش‌ها: سطوح بازگشت فیبوناچی در برخی پژوهش‌ها با بازگشت قیمت هم‌زمان بوده‌اند، ولی احتمال «برگشت» با پهن‌تر کردن ناحیهٔ سطح بالا می‌رود و این لزوماً استراتژی سودآور نیست (Tsinaslanidis و همکاران، Expert Systems with Applications، ۲۰۲۱). پژوهش دیگری برای بعضی سطوح (۳۸٫۲، ۵۰ و ۶۱٫۸٪) قدرت پیش‌بینی گزارش کرده است (Shanaev و همکاران، SSRN، ۲۰۲۲؛ داوری‌نشده). نتیجهٔ آزمون این برنامه روی داده‌های ایران و بازارهای جهانی در زبانهٔ آزمون تاریخی است.', 'small')])]); }

  function W(fn) { return function (ctx) { var r = fn(ctx); return r && r.el && !r.nodeType ? r : ctx.group([r]); }; }
  TK.define({
    id: 'time-price', title: 'Time & price scenarios (Fibonacci fan, time windows, conditional scenarios)', sections: ['trading'], priority: 3, version: 1, storeKey: KEY, noFile: true,
    summary: 'A standalone section for the conditional time-and-price style: the Fibonacci fan and retracements of the last swing, the deciding level, the deciding time window and the candle-close condition, with invalidation; every scenario registered before its window and graded after it; back-tested against non-Fibonacci and arbitrary-level controls. Analysis input only.',
    sample: sample, blank: sample, run: run, scenarios: false,
    eyebrow: function () { return 'Trading · Time & price'; }, heading: function () { return 'تحلیل هم‌زمان زمان و قیمت (سناریوی شرطی)'; }, filename: function () { return 'Time_price_scenarios'; },
    kpis: function (ctx) { var R = function () { return ctx.R; }; return [
      ['Key level', function () { var s = R().sc; return s && s.ok ? n(s.level) : '—'; }, function () { var s = R().sc; return s && s.ok ? (s.up ? 'مقاومت' : 'حمایت') + ' · ' + s.tools.length + ' ابزار' : (s && s.why) || ''; }],
      ['Decision window', function () { var s = R().sc, S = R().cur && R().cur.S; return s && s.ok && S ? when(S, s.win.a) : '—'; }, function () { var s = R().sc, S = R().cur && R().cur.S; return s && s.ok && S ? 'تا ' + when(S, s.win.b) : ''; }],
      ['Registered', function () { return fa(TP.logLoad().f.length, 0); }, function () { var st = TP.logStats(); return 'نمره‌خورده ' + fa(st.n, 0) + (R().reg ? ' · امروز ' + fa(R().reg, 0) + ' تازه' : ''); }],
      ['Central decision', function () { var a = R().a; return a ? cenFa(R(), a.key).split(' — ')[0] : '—'; }, function () { return 'فقط حکم مرکزی اقدام معاملاتی است'; }]]; },
    tabs: [{ group: 'زمان و قیمت', items: [['now', 'سناریوی جاری', W(nowTab)], ['scan', 'همهٔ دارایی‌ها', W(scanTab)], ['log', 'ثبت پیش از وقوع و نتیجه', W(logTab)], ['bt', 'آزمون تاریخی و اعتبار', W(btTab)], ['meth', 'روش، منابع و نقد', W(methTab)]] }]
  });
})(window);
