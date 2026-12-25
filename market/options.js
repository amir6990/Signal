/* Altis · options (phase 4). Routes:
 *   #/opt              options watch: every listed contract, filterable
 *   #/opt/chain/<ua>/<end>   option chain of one underlying and expiry
 *   #/opt/calc[/<ins>]       Black-Scholes calculator (price, implied volatility, Greeks)
 *   #/opt/hist[/<ins>]       daily price history of one contract next to its underlying
 *   #/opt/strat[/<ua>/<end>] strategy builder: payoff at expiry and today's model value
 *   #/opt/cc                 covered-call returns
 *   #/opt/scan[/<key>]       strategy scanner: eight strategies on every underlying, executable prices and fees (market/optstrat.js)
 *   #/opt/conv               conversion: yield locked by buying the underlying, buying a put and selling a call, next to the treasury-bill yield
 * Source: TSETMC Instrument/GetInstrumentOptionMarketWatch/0 and ClosingPrice/GetClosingPriceDailyList, read by the browser.
 * Model choices are stated on the page: European exercise, Black-Scholes, no dividends, no fees, 365-day year. The rate is
 * either the one implied by put-call parity in today's trades or the user's own figure. Nothing here is a trade call. */
(function () {
  'use strict';
  var M = window.MK; if (!M) return;
  var fa = M.fa, num = M.num, pct = M.pct, esc = M.esc, tone = M.tone, b = M.b, toman = M.toman, cnt = M.cnt;
  var api = null, el = null, O = null, Oload = null, Ot = 0, timer = null;
  var S = { ua: '', type: '', end: '', q: '', sort: 'val', dir: -1, lim: 80, money: '', r: null, legs: [] };
  try { var sv = JSON.parse(localStorage.getItem('mk.opt') || 'null'); if (sv) { S.r = sv.r == null ? null : sv.r; S.legs = sv.legs || []; } } catch (e) {}
  var XD = {};          // what each tab last drew, for its Excel file
  function save() { try { localStorage.setItem('mk.opt', JSON.stringify({ r: S.r, legs: S.legs })); } catch (e) {} }

  /* ---------- dates ---------- */
  var fD = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' });
  function jd(g) { var s = String(g); if (s.length !== 8) return '—'; return fa(fD.format(new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8))))); }

  /* ---------- data ---------- */
  function z(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
  function load(force) {
    if (O && !force && Date.now() - Ot < 60000) return Promise.resolve(O);
    if (Oload) return Oload;
    // the full option list is about 1,200 rows and TSETMC sometimes answers slowly: wait up to 90 s, and try once more
    var get = function () { return api.tse('Instrument/GetInstrumentOptionMarketWatch/0', 90000); };
    Oload = get().catch(function () { return new Promise(function (r) { setTimeout(r, 3000); }).then(get); }).then(function (j) {
      var rows = j.instrumentOptMarketWatch || [], L = [], by = {}, U = {};
      rows.forEach(function (x) {
        var S0 = z(x.pDrCotVal_UA) || z(x.pClosing_UA), base = { ua: String(x.uaInsCode), uaS: x.lval30_UA || '', S: S0, Sc: z(x.pClosing_UA), Sy: z(x.priceYesterday_UA), K: x.strikePrice, end: String(x.endDate), begin: String(x.beginDate), days: x.remainedDay, size: x.contractSize || 1000, mOI: z(x.marketSameRiskOP_C) };
        [['C', '_C'], ['P', '_P']].forEach(function (t) {
          var k = t[1], ins = x['insCode' + k]; if (!ins || ins === '0') return;
          var c = Object.assign({}, base, {
            ins: String(ins), t: t[0], s: x['lVal18AFC' + k] || '', n: x['lVal30' + k] || '', last: z(x['pDrCotVal' + k]), close: z(x['pClosing' + k]), py: z(x['priceYesterday' + k]),
            tr: x['zTotTran' + k] || 0, vol: x['qTotTran5J' + k] || 0, val: x['qTotCap' + k] || 0, oi: z(x['oP' + k]), yoi: z(x['yesterdayOP' + k]),
            bid: z(x['pMeDem' + k]), bq: z(x['qTitMeDem' + k]), ask: z(x['pMeOf' + k]), aq: z(x['qTitMeOf' + k]), notional: z(x['notionalValue' + k])
          });
          c.p = c.tr > 0 && c.last > 0 ? c.last : c.close > 0 ? c.close : null;            // price used: today's last trade, else closing price
          c.ch = c.p && c.py > 0 ? c.p / c.py - 1 : null;
          L.push(c); by[c.ins] = c;
          var u = U[c.ua] || (U[c.ua] = { ua: c.ua, s: c.uaS, S: c.S, Sy: c.Sy, ends: {}, n: 0, val: 0 }); u.ends[c.end] = (u.ends[c.end] || 0) + 1; u.n++; u.val += c.val;
        });
      });
      L.forEach(function (c) { c.pair = null; });
      var key = {}; L.forEach(function (c) { var k = c.ua + '|' + c.end + '|' + c.K; (key[k] = key[k] || {})[c.t] = c; });
      Object.keys(key).forEach(function (k) { var p = key[k]; if (p.C && p.P) { p.C.pair = p.P; p.P.pair = p.C; } });
      O = { L: L, by: by, U: U, at: new Date(), rows: rows.length }; Ot = Date.now(); Oload = null;
      O.rImp = parity(L); enrich();
      return O;
    }).catch(function (e) { Oload = null; throw e; });
    return Oload;
  }
  function rate() { return S.r != null ? S.r : O && O.rImp && O.rImp.n >= 5 ? O.rImp.r : null; }   // annual, simple
  function rc() { var r = rate(); return r == null ? null : Math.log(1 + r); }                         // continuous

  /* ---------- Black-Scholes (European, no dividend) ---------- */
  function N(x) { var t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989422804014327 * Math.exp(-x * x / 2), p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return x > 0 ? 1 - p : p; }
  function phi(x) { return 0.3989422804014327 * Math.exp(-x * x / 2); }
  function bs(t, S0, K, T, r, v) {
    if (!(S0 > 0 && K > 0 && T > 0 && v > 0)) { var iv = t === 'C' ? Math.max(S0 - K, 0) : Math.max(K - S0, 0); return { p: iv, d: t === 'C' ? (S0 > K ? 1 : 0) : (S0 < K ? -1 : 0), g: 0, ve: 0, th: 0, rho: 0 }; }
    var sq = Math.sqrt(T), d1 = (Math.log(S0 / K) + (r + v * v / 2) * T) / (v * sq), d2 = d1 - v * sq, df = Math.exp(-r * T);
    var p = t === 'C' ? S0 * N(d1) - K * df * N(d2) : K * df * N(-d2) - S0 * N(-d1);
    return {
      p: p, d: t === 'C' ? N(d1) : N(d1) - 1, g: phi(d1) / (S0 * v * sq), ve: S0 * phi(d1) * sq / 100,
      th: (-(S0 * phi(d1) * v) / (2 * sq) - (t === 'C' ? r * K * df * N(d2) : -r * K * df * N(-d2))) / 365,
      rho: (t === 'C' ? K * T * df * N(d2) : -K * T * df * N(-d2)) / 100
    };
  }
  function ivOf(t, price, S0, K, T, r) {
    if (!(price > 0 && S0 > 0 && K > 0 && T > 0) || r == null) return null;
    var lo = t === 'C' ? Math.max(S0 - K * Math.exp(-r * T), 0) : Math.max(K * Math.exp(-r * T) - S0, 0);
    if (price <= lo + 1e-9) return null;                                           // at or under the no-arbitrage floor: no volatility fits
    var a = 0.001, c = 6; if (bs(t, S0, K, T, r, c).p < price) return null;
    for (var i = 0; i < 80; i++) { var m = (a + c) / 2; if (bs(t, S0, K, T, r, m).p > price) c = m; else a = m; }
    return (a + c) / 2;
  }
  /* rate implied by put-call parity: C − P = S − K·e^(−rT), from pairs where both legs and the underlying traded today */
  function parity(L) {
    var R = [];
    L.forEach(function (c) {
      if (c.t !== 'C' || !c.pair || c.days < 20 || c.tr < 3 || c.pair.tr < 3 || !(c.last > 0 && c.pair.last > 0 && c.S > 0)) return;
      var pv = c.S - c.last + c.pair.last, T = c.days / 365; if (!(pv > 0)) return;
      var r = Math.exp(-Math.log(pv / c.K) / T) - 1; if (isFinite(r)) R.push(r);
    });
    R.sort(function (a, c) { return a - c; });
    if (!R.length) return { n: 0 };
    var q = function (f) { return R[Math.min(R.length - 1, Math.max(0, Math.round(f * (R.length - 1))))]; };
    return { n: R.length, r: q(0.5), lo: q(0.25), hi: q(0.75) };
  }
  function enrich() {
    var r = rc();
    O.L.forEach(function (c) {
      var T = c.days / 365;
      c.intr = c.S > 0 ? (c.t === 'C' ? Math.max(c.S - c.K, 0) : Math.max(c.K - c.S, 0)) : null;
      c.tv = c.p != null && c.intr != null ? c.p - c.intr : null;
      c.mny = c.S > 0 ? (c.t === 'C' ? c.S / c.K - 1 : c.K / c.S - 1) : null;            // > 0 in the money
      c.be = c.p != null ? (c.t === 'C' ? c.K + c.p : c.K - c.p) : null;
      c.beg = c.be != null && c.S > 0 ? c.be / c.S - 1 : null;                          // move the underlying needs to break even at expiry
      c.iv = r != null && c.p != null ? ivOf(c.t, c.p, c.S, c.K, T, r) : null;
      var g = c.iv ? bs(c.t, c.S, c.K, T, r, c.iv) : null;
      c.delta = g ? g.d : null; c.gamma = g ? g.g : null; c.vega = g ? g.ve : null; c.theta = g ? g.th : null;
      c.lev = g && c.p > 0 ? g.d * c.S / c.p : null;
      c.doi = c.oi != null && c.yoi != null ? c.oi - c.yoi : null;
    });
  }

  /* ---------- page shell ---------- */
  var TABS = [['', 'دیده‌بان اختیار'], ['chain', 'زنجیرهٔ اختیار'], ['calc', 'ماشین حساب'], ['hist', 'تاریخچه'], ['strat', 'استراتژی'], ['cc', 'بازده پوشش‌دار'], ['conv', 'بازده قفل‌شده'], ['scan', 'اسکنر استراتژی']];
  function nav(cur) { return '<div class="tabs optnav">' + TABS.filter(function (t) { return t[0] !== 'scan' || passed().length; }).map(function (t) { return '<a class="' + (t[0] === cur ? 'on' : '') + '" href="#/opt' + (t[0] ? '/' + t[0] : '') + '">' + t[1] + '</a>'; }).join('') + '</div>'; }
  function card(span, title, sub, body) { return '<section class="card ' + span + '"><div class="hd"><h2>' + title + '</h2>' + (sub ? '<span class="sub">' + sub + '</span>' : '') + '</div>' + body + '</section>'; }
  function head(cur) {
    var r = rate(), ri = O.rImp;
    return '<section class="card span12"><div class="hd"><h2>اختیار معامله</h2><span class="sub">' + num(O.L.length) + ' قرارداد روی ' + num(Object.keys(O.U).length) + ' دارایی پایه · TSETMC ساعت ' + b(fa(O.at.toLocaleTimeString('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' }))) + '</span></div>' + nav(cur) +
      '<div class="tools rateline"><span class="lbl">نرخ بهرهٔ سالانهٔ مدل</span><input id="or" inputmode="decimal" placeholder="درصد" value="' + (S.r != null ? fa(String(+(S.r * 100).toFixed(2))) : '') + '"><button class="btn" data-o="rate">به‌کار ببر</button>' +
      (S.r != null ? '<button class="btn" data-o="rateclr">نرخ ضمنی بازار</button>' : '') +
      '<span class="muted">' + (S.r != null ? 'نرخ شما: ' + b(pct(S.r, 1, false)) : ri.n >= 5 ? 'نرخ ضمنی برابری خرید و فروش امروز: ' + b(pct(ri.r, 1, false)) + ' (میانه از ' + num(ri.n) + ' جفت؛ نیمهٔ میانی ' + b(pct(ri.lo, 0, false)) + ' تا ' + b(pct(ri.hi, 0, false)) + ')' : 'برای نرخ ضمنی جفت معامله‌شدهٔ کافی نیست (' + num(ri.n || 0) + ' جفت)؛ نرخ را خودتان وارد کنید تا نوسان ضمنی و یونانی‌ها حساب شود.') + '</span></div></section>';
  }

  /* ---------- 1. watch ---------- */
  var COLS = [['s', 'نماد', 0], ['uaS', 'پایه', 0], ['t', 'نوع', 0], ['K', 'اعمال', 1], ['days', 'روز', 1], ['p', 'قیمت', 1], ['ch', 'تغییر', 1], ['val', 'ارزش معاملات', 1], ['oi', 'موقعیت باز', 1], ['doi', 'تغییر موقعیت', 1], ['S', 'قیمت پایه', 1], ['mny', 'در سود / زیان', 1], ['beg', 'سربه‌سر', 1], ['iv', 'نوسان ضمنی', 1], ['delta', 'دلتا', 1], ['lev', 'اهرم', 1]];
  function cell(c, k) {
    switch (k) {
      case 's': return '<a class="sym" href="#/opt/calc/' + esc(c.ins) + '">' + esc(c.s) + '</a>';
      case 'uaS': return '<a class="accent" href="#/opt/chain/' + esc(c.ua) + '/' + esc(c.end) + '">' + esc(c.uaS) + '</a>';
      case 't': return c.t === 'C' ? '<span class="good">خرید</span>' : '<span class="crit">فروش</span>';
      case 'K': return b(num(c.K)); case 'days': return b(num(c.days)); case 'p': return b(num(c.p));
      case 'ch': return b(pct(c.ch, 1), tone(c.ch)); case 'val': return b(toman(c.val)); case 'oi': return b(num(c.oi));
      case 'doi': return c.doi == null ? '—' : b((c.doi > 0 ? '+' : c.doi < 0 ? '−' : '') + num(Math.abs(c.doi)), tone(c.doi));
      case 'S': return b(num(c.S)); case 'mny': return c.mny == null ? '—' : b(pct(c.mny, 1), c.mny > 0.02 ? 'good' : c.mny < -0.02 ? 'crit' : 'muted');
      case 'beg': return b(pct(c.beg, 1)); case 'iv': return c.iv ? b(pct(c.iv, 0, false)) : '—';
      case 'delta': return c.delta == null ? '—' : b(num(c.delta, 2)); case 'lev': return c.lev == null ? '—' : b(num(c.lev, 1) + '×');
    }
    return '';
  }
  function sel(id, list, cur, all) { return '<select id="' + id + '">' + '<option value="">' + all + '</option>' + list.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === cur ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select>'; }
  function uaList() { return Object.keys(O.U).map(function (k) { return O.U[k]; }).sort(function (a, c) { return c.val - a.val; }).map(function (u) { return [u.ua, u.s + ' (' + fa(u.n) + ')']; }); }
  // default expiry: the nearest one with at least 7 days left (a 1–2 day series is mostly deep in or out of the money)
  function defEnd(ua, E) { var d = {}; O.L.forEach(function (c) { if (c.ua === ua) d[c.end] = c.days; }); var f = E.filter(function (x) { return d[x[0]] >= 7; })[0]; return f ? f[0] : E.length ? E[0][0] : ''; }
  function endList(ua) { var E = {}; O.L.forEach(function (c) { if (!ua || c.ua === ua) E[c.end] = c.days; }); return Object.keys(E).sort().map(function (e) { return [e, jd(e) + ' · ' + fa(E[e]) + ' روز']; }); }
  function watch() {
    var L = O.L.filter(function (c) { return (!S.ua || c.ua === S.ua) && (!S.type || c.t === S.type) && (!S.end || c.end === S.end) && (!S.q || c.s.indexOf(S.q) >= 0 || c.uaS.indexOf(S.q) >= 0) && (!S.money || (S.money === 'itm' ? c.mny > 0.02 : S.money === 'otm' ? c.mny < -0.02 : Math.abs(c.mny) <= 0.02)); });
    var k = S.sort, d = S.dir; L.sort(function (a, c) { var x = a[k], y = c[k]; if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return typeof x === 'string' ? d * x.localeCompare(y, 'fa') : d * (x - y); });
    XD.watch = L;
    var tv = L.reduce(function (s, c) { return s + c.val; }, 0), traded = L.filter(function (c) { return c.tr > 0; }).length;
    var tools = '<div class="tools"><input id="oq" type="search" placeholder="نماد یا پایه" value="' + esc(S.q) + '">' + sel('oua', uaList(), S.ua, 'همهٔ پایه‌ها') + sel('oend', endList(S.ua), S.end, 'همهٔ سررسیدها') +
      '<div class="tabs" data-oset="type">' + [['', 'همه'], ['C', 'خرید'], ['P', 'فروش']].map(function (x) { return '<button class="' + (S.type === x[0] ? 'on' : '') + '" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div class="tabs" data-oset="money">' + [['', 'همه'], ['itm', 'در سود'], ['atm', 'نزدیک اعمال'], ['otm', 'در زیان']].map(function (x) { return '<button class="' + (S.money === x[0] ? 'on' : '') + '" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div></div>';
    var th = COLS.map(function (c) { return '<th class="' + (c[2] ? 'l ' : '') + 'srt' + (S.sort === c[0] ? ' on' : '') + '" data-osort="' + c[0] + '">' + c[1] + (S.sort === c[0] ? (S.dir < 0 ? ' ▾' : ' ▴') : '') + '</th>'; }).join('');
    var body = L.slice(0, S.lim).map(function (c) { return '<tr>' + COLS.map(function (x) { return '<td' + (x[2] ? ' class="l"' : '') + '>' + cell(c, x[0]) + '</td>'; }).join('') + '</tr>'; }).join('');
    el.innerHTML = head('') + card('span12', 'دیده‌بان اختیار معامله', num(L.length) + ' قرارداد · ' + num(traded) + ' معامله‌شده · ارزش ' + b(toman(tv)), tools +
      '<div class="scroll"><table class="rows opt"><thead><tr>' + th + '</tr></thead><tbody>' + (body || '<tr><td colspan="16" class="muted">قراردادی با این فیلترها نیست.</td></tr>') + '</tbody></table></div>' +
      (L.length > S.lim ? '<button class="btn more" data-o="more">' + num(L.length - S.lim) + ' قرارداد دیگر</button>' : '') +
      '<p class="note">قیمت: آخرین معاملهٔ امروز، اگر معامله نشده قیمت پایانی. در سود / زیان: برای خرید قیمت پایه ÷ اعمال − ۱، برای فروش اعمال ÷ قیمت پایه − ۱. سربه‌سر: تغییری که قیمت پایه تا سررسید لازم دارد تا خریدار اختیار بی‌سود و بی‌زیان شود (بدون کارمزد). اهرم: دلتا × قیمت پایه ÷ قیمت اختیار. نوسان ضمنی و دلتا از مدل بلک‌شولز با اعمال اروپایی، بدون سود نقدی و با نرخ بالای صفحه.</p>');
  }

  /* ---------- 2. chain ---------- */
  function chain(ua, end) {
    if (!ua) { var top = uaList()[0]; ua = top && top[0]; }
    var u = O.U[ua]; if (!u) { el.innerHTML = head('chain') + card('span12', 'زنجیرهٔ اختیار', '', '<div class="empty">این دارایی پایه در فهرست امروز نیست.</div>'); return; }
    var E = endList(ua); if (!end || !E.some(function (x) { return x[0] === end; })) end = defEnd(ua, E);
    var L = O.L.filter(function (c) { return c.ua === ua && c.end === end; }), K = {};
    L.forEach(function (c) { (K[c.K] = K[c.K] || {})[c.t] = c; });
    var ks = Object.keys(K).map(Number).sort(function (a, c) { return a - c; }), S0 = u.S;
    var side = function (c, cols) { return cols.map(function (k) { if (!c) return '<td class="l muted">—</td>'; var v = k === 'bid' ? b(num(c.bid)) : k === 'ask' ? b(num(c.ask)) : k === 'oi' ? b(num(c.oi)) : k === 'vol' ? b(num(c.vol)) : k === 'p' ? '<a href="#/opt/calc/' + esc(c.ins) + '">' + b(num(c.p)) + '</a>' : k === 'ch' ? b(pct(c.ch, 0), tone(c.ch)) : k === 'iv' ? (c.iv ? b(pct(c.iv, 0, false)) : '—') : k === 'delta' ? (c.delta == null ? '—' : b(num(c.delta, 2))) : ''; return '<td class="l">' + v + '</td>'; }).join(''); };
    var cc = ['oi', 'vol', 'iv', 'delta', 'bid', 'ask', 'ch', 'p'], pc = cc.slice().reverse();
    var rows = ks.map(function (k) { var C = K[k].C, P = K[k].P, itC = S0 > k, atm = S0 && Math.abs(S0 / k - 1) < 0.02; return '<tr class="' + (atm ? 'atm' : '') + '">' + side(C, cc).replace(/<td class="l">/g, '<td class="l' + (itC ? ' itm' : '') + '">') + '<td class="strike">' + b(num(k)) + '</td>' + side(P, pc).replace(/<td class="l">/g, '<td class="l' + (!itC ? ' itm' : '') + '">') + '</tr>'; }).join('');
    XD.chain = { u: u, end: end, rows: ks.map(function (k) { return { K: k, C: K[k].C, P: K[k].P }; }) };
    var lab = { oi: 'موقعیت باز', vol: 'حجم', iv: 'نوسان ضمنی', delta: 'دلتا', bid: 'بهترین خرید', ask: 'بهترین فروش', ch: 'تغییر', p: 'قیمت' };
    var thead = '<tr><th colspan="8" class="good c">اختیار خرید</th><th></th><th colspan="8" class="crit c">اختیار فروش</th></tr><tr>' + cc.map(function (k) { return '<th class="l">' + lab[k] + '</th>'; }).join('') + '<th class="c">قیمت اعمال</th>' + pc.map(function (k) { return '<th class="l">' + lab[k] + '</th>'; }).join('') + '</tr>';
    var tools = '<div class="tools">' + sel('cua', uaList(), ua, 'دارایی پایه').replace('<option value="">دارایی پایه</option>', '') + '<div class="tabs" data-ochain="' + esc(ua) + '">' + E.map(function (x) { return '<button class="' + (x[0] === end ? 'on' : '') + '" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div></div>';
    var chP = u.S && u.Sy ? u.S / u.Sy - 1 : null;
    el.innerHTML = head('chain') + card('span12', 'زنجیرهٔ اختیار ' + esc(u.s), 'قیمت پایه ' + b(num(u.S)) + ' ' + b(pct(chP, 1), tone(chP)) + ' · <a class="accent" href="#/opt/strat/' + esc(ua) + '/' + esc(end) + '">ساخت استراتژی</a> · <a class="accent" href="#/ta/' + esc(ua) + '">نمودار پایه</a>',
      tools + '<div class="scroll"><table class="rows chain"><thead>' + thead + '</thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="note">ردیف‌های پررنگ در سود هستند (خرید: قیمت پایه بالای اعمال؛ فروش: زیر اعمال). ردیف قاب‌دار نزدیک‌ترین اعمال به قیمت پایه است (فاصلهٔ کمتر از ۲٪). برای ماشین حساب هر قرارداد روی قیمت آن بزنید. «—» در نوسان ضمنی و دلتا یعنی قیمت قرارداد به کف بی‌آربیتراژ (ارزش ذاتی با تنزیل نرخ بهره) رسیده یا زیر آن است؛ هیچ نوسانی با آن قیمت جور درنمی‌آید و عددی ساخته نمی‌شود.</p>');
  }

  /* ---------- 3. calculator ---------- */
  function calc(ins) {
    var c = ins && O.by[ins], r = rate();
    var v = { t: c ? c.t : 'C', S: c ? c.S : '', K: c ? c.K : '', d: c ? c.days : '', r: r != null ? +(r * 100).toFixed(2) : '', p: c && c.p ? c.p : '', s: c && c.iv ? +(c.iv * 100).toFixed(1) : '' };
    var f = function (id, lab, val) { return '<label class="fld"><span>' + lab + '</span><input id="' + id + '" inputmode="decimal" value="' + (val === '' || val == null ? '' : fa(String(val))) + '"></label>'; };
    var title = c ? esc(c.s) + ' <span class="muted" style="font-weight:400">' + esc(c.n) + '</span>' : 'ماشین حساب اختیار';
    el.innerHTML = head('calc') + card('span12', title, c ? 'سررسید ' + jd(c.end) + ' · اندازهٔ قرارداد ' + b(num(c.size)) + ' · <a class="accent" href="#/opt/hist/' + esc(c.ins) + '">تاریخچه</a> · <a class="accent" href="#/opt/chain/' + esc(c.ua) + '/' + esc(c.end) + '">زنجیره</a>' : 'یک قرارداد را از دیده‌بان یا زنجیره انتخاب کنید یا اعداد را خودتان وارد کنید',
      '<div class="tools"><input id="cs" list="optlist" type="search" placeholder="نماد اختیار، مثل ضهرم۹۰۲۴" autocomplete="off"><button class="btn" data-o="cgo">بیاور</button></div>' + optlist() +
      '<div class="tabs" data-oset="ct">' + [['C', 'اختیار خرید'], ['P', 'اختیار فروش']].map(function (x) { return '<button class="' + (v.t === x[0] ? 'on' : '') + '" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div class="flds">' + f('cS', 'قیمت پایه (ریال)', v.S) + f('cK', 'قیمت اعمال', v.K) + f('cd', 'روز تا سررسید', v.d) + f('cr', 'نرخ بهرهٔ سالانه٪', v.r) + f('cp', 'قیمت بازار اختیار (برای نوسان ضمنی)', v.p) + f('cv', 'نوسان سالانه٪ (اگر قیمت خالی است)', v.s) + '</div>' +
      '<button class="btn" data-o="crun">حساب کن</button><div id="cout"></div>' +
      '<p class="note">بلک‌شولز با اعمال اروپایی و بدون سود نقدی. سال ۳۶۵ روزه. نرخ وارد شده سالانهٔ ساده است و برای مدل به نرخ پیوسته تبدیل می‌شود. اگر قیمت بازار را بدهید نوسان ضمنی از آن حساب می‌شود؛ وگرنه نوسانی که وارد کرده‌اید به کار می‌رود. تتا برای یک روز تقویمی است و وگا و رو برای یک واحد درصد.</p>');
    S.ct = v.t; runCalc();
  }
  function rd(id) { var e = document.getElementById(id); if (!e) return null; var s = String(e.value || '').replace(/[۰-۹]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(d); }).replace(/[٬,\s]/g, '').replace('٫', '.'); return s === '' ? null : +s; }
  function runCalc() {
    var t = S.ct || 'C', S0 = rd('cS'), K = rd('cK'), d = rd('cd'), r = rd('cr'), p = rd('cp'), sv = rd('cv'), out = document.getElementById('cout'); XD.calc = null; if (!out) return;
    if (!(S0 > 0 && K > 0 && d > 0) || r == null) { out.innerHTML = '<div class="empty">قیمت پایه، اعمال، روز تا سررسید و نرخ لازم است.</div>'; return; }
    var T = d / 365, R = Math.log(1 + r / 100), iv = p > 0 ? ivOf(t, p, S0, K, T, R) : null, v = iv || (sv > 0 ? sv / 100 : null);
    if (!v) { out.innerHTML = '<div class="empty">' + (p > 0 ? 'این قیمت زیر کف بی‌آربیتراژ است یا با هیچ نوسانی جور نمی‌شود. ' : '') + 'نوسان را وارد کنید.</div>'; return; }
    var g = bs(t, S0, K, T, R, v), price = p > 0 ? p : g.p, intr = t === 'C' ? Math.max(S0 - K, 0) : Math.max(K - S0, 0), be = t === 'C' ? K + price : K - price;
    XD.calc = { t: t, S: S0, K: K, d: d, r: r, p: p, v: v, iv: !!iv, g: g, price: price, intr: intr, be: be };
    var box = function (l, x, n) { return '<div class="stat"><div class="t">' + l + '</div><div class="v">' + x + '</div>' + (n ? '<div class="s">' + n + '</div>' : '') + '</div>'; };
    out.innerHTML = '<div class="stats">' + box(iv ? 'نوسان ضمنی' : 'نوسان به‌کاررفته', b(pct(v, 1, false))) + box('قیمت مدل', b(num(g.p, 0)), p > 0 ? 'قیمت بازار ' + b(num(p)) : '') + box('ارزش ذاتی', b(num(intr))) + box('ارزش زمانی', b(num(price - intr))) +
      box('دلتا', b(num(g.d, 3))) + box('گاما', b(num(g.g, 6))) + box('وگا (۱٪)', b(num(g.ve, 1))) + box('تتا (روزانه)', b(num(g.th, 1), 'crit')) + box('رو (۱٪)', b(num(g.rho, 1))) +
      box('سربه‌سر در سررسید', b(num(be)), b(pct(be / S0 - 1, 1)) + ' از قیمت پایه') + box('اهرم', b(num(g.d * S0 / price, 1) + '×')) + box('احتمال در سود ماندن (مدل)', b(pct(t === 'C' ? N((Math.log(S0 / K) + (R - v * v / 2) * T) / (v * Math.sqrt(T))) : N(-(Math.log(S0 / K) + (R - v * v / 2) * T) / (v * Math.sqrt(T))), 0, false)), 'در فرض‌های بلک‌شولز') + '</div>';
  }
  function optlist() { return '<datalist id="optlist">' + O.L.filter(function (c) { return c.val > 0 || c.oi > 0; }).map(function (c) { return '<option value="' + esc(c.s) + '">' + esc(c.n) + '</option>'; }).join('') + '</datalist>'; }
  function findOpt(s) { s = (s || '').trim().replace(/[۰-۹]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(d); }); return O.L.filter(function (c) { return c.s === s; })[0] || O.L.filter(function (c) { return c.s.indexOf(s) === 0; })[0]; }

  /* ---------- 4. history ---------- */
  var hcharts = [];
  function hist(ins) {
    var c = ins && O.by[ins];
    var pick = '<div class="tools"><input id="hs" list="optlist" type="search" placeholder="نماد اختیار" autocomplete="off"><button class="btn" data-o="hgo">نمایش</button></div>' + optlist();
    if (!c) {
      var top = O.L.slice().sort(function (a, x) { return x.val - a.val; }).slice(0, 18);
      el.innerHTML = head('hist') + card('span12', 'تاریخچهٔ قیمت اختیار', 'قیمت روزانهٔ قرارداد کنار قیمت دارایی پایه', pick + '<h3 class="grp">پرمعامله‌ترین قراردادهای امروز</h3><div class="chips">' + top.map(function (x) { return '<a class="chip" href="#/opt/hist/' + esc(x.ins) + '">' + esc(x.s) + '</a>'; }).join('') + '</div>'); return;
    }
    el.innerHTML = head('hist') + card('span12', 'تاریخچهٔ ' + esc(c.s), esc(c.n) + ' · <a class="accent" href="#/opt/calc/' + esc(c.ins) + '">ماشین حساب</a>', pick + '<div id="hbox">' + '<div class="boot"><div class="spin"></div><p>در حال خواندن سابقه از TSETMC…</p></div></div>');
    var dl = function (i) { return api.tse('ClosingPrice/GetClosingPriceDailyList/' + i + '/0', 45000).then(function (j) { return (j.closingPriceDaily || []).filter(function (x) { return x.pClosing > 0; }).sort(function (a, x) { return a.dEven - x.dEven; }); }); };
    Promise.all([dl(c.ins), dl(c.ua).catch(function () { return []; }), window.MarketTA && window.MarketTA.lib ? window.MarketTA.lib() : Promise.resolve(null)]).then(function (x) {
      var box = document.getElementById('hbox'); if (!box || location.hash.indexOf(c.ins) < 0) return;
      var D = x[0], U = x[1], L = window.LightweightCharts;
      if (!D.length) { box.innerHTML = '<div class="empty">برای این قرارداد هنوز جلسهٔ معاملاتی ثبت نشده است.</div>'; return; }
      var ymd = function (n) { var s = String(n); return s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8); }, first = D[0].dEven;
      var Um = {}; U.forEach(function (u) { if (u.dEven >= first) Um[u.dEven] = u.pClosing; });
      XD.hist = { c: c, D: D, U: Um };
      var rows = D.slice().reverse().slice(0, 30).map(function (d) { return '<tr><td>' + jd(d.dEven) + '</td><td class="l">' + b(num(d.priceFirst)) + '</td><td class="l">' + b(num(d.priceMax)) + '</td><td class="l">' + b(num(d.priceMin)) + '</td><td class="l">' + b(num(d.pClosing)) + '</td><td class="l">' + b(num(d.zTotTran)) + '</td><td class="l">' + b(num(d.qTotTran5J)) + '</td><td class="l">' + b(toman(d.qTotCap)) + '</td><td class="l">' + (Um[d.dEven] ? b(num(Um[d.dEven])) : '—') + '</td></tr>'; }).join('');
      box.innerHTML = '<div class="ta-legend"><span style="color:#8cb8ff">قیمت پایانی اختیار (محور راست)</span><span style="color:#c39bff">قیمت پایانی پایه (محور چپ)</span></div><div class="ta-wrap" id="hc"></div>' +
        '<div class="scroll"><table class="rows"><thead><tr><th>تاریخ</th><th class="l">اولین</th><th class="l">بیشترین</th><th class="l">کمترین</th><th class="l">پایانی</th><th class="l">دفعات</th><th class="l">حجم</th><th class="l">ارزش</th><th class="l">پایانی پایه</th></tr></thead><tbody>' + rows + '</tbody></table></div><p class="note">' + num(D.length) + ' جلسه از ' + jd(first) + '. سی جلسهٔ آخر در جدول.</p>';
      if (!L) return;
      hcharts.forEach(function (h) { try { h.remove(); } catch (e) {} }); hcharts = [];
      var wrap = document.getElementById('hc'), ch = L.createChart(wrap, { width: wrap.clientWidth || 900, height: wrap.clientWidth < 600 ? 280 : 360, layout: { background: { type: 'solid', color: '#050a14' }, textColor: '#8a9ab6', fontSize: 11 }, grid: { vertLines: { color: '#0c1628' }, horzLines: { color: '#0c1628' } }, rightPriceScale: { borderColor: '#13203a' }, leftPriceScale: { visible: true, borderColor: '#13203a' }, timeScale: { borderColor: '#13203a' }, localization: { priceFormatter: function (p) { return fa(Math.round(p).toLocaleString('en-US')); }, timeFormatter: function (t) { return jd(String(t).replace(/-/g, '')); } } });
      hcharts.push(ch);
      ch.addLineSeries({ color: '#8cb8ff', lineWidth: 2, priceScaleId: 'right' }).setData(D.map(function (d) { return { time: ymd(d.dEven), value: d.pClosing }; }));
      var us = Object.keys(Um).sort().map(function (k) { return { time: ymd(k), value: Um[k] }; }); if (us.length) ch.addLineSeries({ color: '#c39bff', lineWidth: 1.5, priceScaleId: 'left' }).setData(us);
      ch.timeScale().fitContent();
    }).catch(function (e) { var box = document.getElementById('hbox'); if (box) box.innerHTML = '<div class="empty">سابقه از TSETMC نرسید (' + esc(e.message || '') + ').</div>'; });
  }

  /* ---------- 5. strategy builder ---------- */
  var PRE = [['cc', 'خرید سهم و فروش اختیار خرید (پوشش‌دار)'], ['pp', 'خرید سهم و خرید اختیار فروش (بیمه)'], ['bcs', 'اسپرد صعودی با اختیار خرید'], ['bps', 'اسپرد نزولی با اختیار فروش'], ['str', 'استرادل خرید'], ['stg', 'استرانگل خرید'], ['conv', 'کانورژن (خرید سهم، فروش خرید، خرید فروش)']];
  function strat(ua, end) {
    if (!ua) { var top = uaList()[0]; ua = top && top[0]; }
    var u = O.U[ua], E = endList(ua); if (!u) { el.innerHTML = head('strat') + card('span12', 'استراتژی', '', '<div class="empty">این دارایی پایه در فهرست امروز نیست.</div>'); return; }
    if (!end || !E.some(function (x) { return x[0] === end; })) end = defEnd(ua, E);
    if (S.sua !== ua || S.send !== end) { S.sua = ua; S.send = end; }
    var L = O.L.filter(function (c) { return c.ua === ua && c.end === end; }).sort(function (a, c) { return a.K - c.K; });
    var legs = S.legs.filter(function (g) { return g.ua === ua && g.end === end; });
    var opts = L.map(function (c) { return '<option value="' + esc(c.ins) + '">' + esc(c.s) + ' · ' + (c.t === 'C' ? 'خرید' : 'فروش') + ' ' + fa(num(c.K)) + ' · ' + fa(num(c.p)) + '</option>'; }).join('');
    var legRows = legs.map(function (g, i) { var c = g.ins && O.by[g.ins]; return '<tr><td>' + (g.q > 0 ? '<span class="good">خرید</span>' : '<span class="crit">فروش</span>') + '</td><td>' + (g.k === 'U' ? 'سهم ' + esc(u.s) : esc(c ? c.s : g.s)) + '</td><td class="l">' + (g.k === 'U' ? '—' : b(num(g.K))) + '</td><td class="l">' + b(num(Math.abs(g.q))) + '</td><td class="l">' + b(num(g.pr)) + '</td><td><button class="btn sm" data-oleg="' + S.legs.indexOf(g) + '">حذف</button></td></tr>'; }).join('');
    el.innerHTML = head('strat') + card('span12', 'ساخت استراتژی روی ' + esc(u.s), 'قیمت پایه ' + b(num(u.S)) + ' · سررسید ' + jd(end),
      '<div class="tools">' + sel('sua', uaList(), ua, '').replace('<option value="">' + '</option>', '') + '<div class="tabs" data-ostrat="' + esc(ua) + '">' + E.map(function (x) { return '<button class="' + (x[0] === end ? 'on' : '') + '" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div></div>' +
      '<h3 class="grp">الگوهای آماده (اعمال نزدیک به قیمت پایه، با قیمت‌های امروز)</h3><div class="chips">' + PRE.map(function (p) { return '<button class="chip" data-opre="' + p[0] + '">' + p[1] + '</button>'; }).join('') + '</div>' +
      '<div class="tools"><select id="sleg">' + opts + '<option value="U">خود سهم ' + esc(u.s) + '</option></select><select id="sside"><option value="1">خرید</option><option value="-1">فروش</option></select><input id="sq" inputmode="numeric" placeholder="تعداد قرارداد" value="1" style="width:110px"><button class="btn" data-o="sadd">افزودن</button>' + (legs.length ? '<button class="btn" data-o="sclr">پاک کردن همه</button>' : '') + '</div>' +
      (legs.length ? '<div class="scroll"><table class="rows"><thead><tr><th>جهت</th><th>قرارداد</th><th class="l">اعمال</th><th class="l">تعداد</th><th class="l">قیمت</th><th></th></tr></thead><tbody>' + legRows + '</tbody></table></div><div id="spay"></div>' : '<div class="empty">یک الگو انتخاب کنید یا قراردادها را یکی‌یکی اضافه کنید.</div>') +
      '<p class="note">هر قرارداد ' + num(L[0] ? L[0].size : 1000) + ' سهم است و خود سهم به همین واحد حساب می‌شود. قیمت هر پا آخرین معاملهٔ امروز یا قیمت پایانی است. خط سبز سود و زیان در سررسید است؛ خط آبی ارزش امروز با بلک‌شولز و نوسان ضمنی هر پا (اگر حساب‌شدنی باشد). کارمزد، وجه تضمین و مالیات در نظر گرفته نشده است.</p>');
    XD.strat = { u: u, end: end, legs: legs, pay: null };
    if (legs.length) payoff(u, legs, end);
  }
  function addLeg(ua, end, ins, side, q) {
    if (ins === 'U') { var u = O.U[ua]; S.legs.push({ ua: ua, end: end, k: 'U', q: side * q, pr: u.S, K: 0, s: u.s }); }
    else { var c = O.by[ins]; if (!c || c.p == null) return false; S.legs.push({ ua: ua, end: end, k: c.t, ins: c.ins, s: c.s, K: c.K, q: side * q, pr: c.p, iv: c.iv }); }
    save(); return true;
  }
  function preset(ua, end, p) {
    var L = O.L.filter(function (c) { return c.ua === ua && c.end === end && c.p != null; }), u = O.U[ua], S0 = u.S;
    var near = function (t, f) { var C = L.filter(function (c) { return c.t === t; }); if (!C.length) return null; return C.reduce(function (a, c) { return Math.abs(c.K - S0 * f) < Math.abs(a.K - S0 * f) ? c : a; }); };
    S.legs = S.legs.filter(function (g) { return !(g.ua === ua && g.end === end); });
    var ok = true, add = function (c, side) { if (!c) { ok = false; return; } addLeg(ua, end, c === 'U' ? 'U' : c.ins, side, 1); };
    if (p === 'cc') { add('U', 1); add(near('C', 1.05), -1); }
    else if (p === 'pp') { add('U', 1); add(near('P', 0.95), 1); }
    else if (p === 'bcs') { var a = near('C', 1), c2 = near('C', 1.1); add(a, 1); if (c2 && a && c2.ins !== a.ins) add(c2, -1); else ok = false; }
    else if (p === 'bps') { var a2 = near('P', 1), c3 = near('P', 0.9); add(a2, 1); if (c3 && a2 && c3.ins !== a2.ins) add(c3, -1); else ok = false; }
    else if (p === 'str') { var cc = near('C', 1); add(cc, 1); add(cc && cc.pair, 1); }
    else if (p === 'stg') { add(near('C', 1.07), 1); add(near('P', 0.93), 1); }
    else if (p === 'conv') { var k = near('C', 1); add('U', 1); add(k, -1); add(k && k.pair, 1); }
    save(); return ok;
  }
  function payoff(u, legs, end) {
    var box = document.getElementById('spay'); if (!box) return;
    var size = (O.L.filter(function (c) { return c.ua === u.ua; })[0] || {}).size || 1000, S0 = u.S, r = rc(), days = (O.L.filter(function (c) { return c.ua === u.ua && c.end === end; })[0] || {}).days || 0, T = days / 365;
    var Ks = legs.filter(function (g) { return g.K; }).map(function (g) { return g.K; }), lo = Math.min.apply(null, Ks.concat([S0])) * 0.6, hi = Math.max.apply(null, Ks.concat([S0])) * 1.4, n = 240, X = [], P = [], V = [];
    var at = function (x) { return legs.reduce(function (s, g) { var v = g.k === 'U' ? x - g.pr : (g.k === 'C' ? Math.max(x - g.K, 0) : Math.max(g.K - x, 0)) - g.pr; return s + g.q * size * v; }, 0); };
    var now = function (x) { var ok = true, s = legs.reduce(function (s, g) { if (g.k === 'U') return s + g.q * size * (x - g.pr); if (!g.iv || r == null) { ok = false; return s; } return s + g.q * size * (bs(g.k, x, g.K, T, r, g.iv).p - g.pr); }, 0); return ok ? s : null; };
    for (var i = 0; i <= n; i++) { var x = lo + (hi - lo) * i / n; X.push(x); P.push(at(x)); V.push(now(x)); }
    var hasV = V.every(function (v) { return v != null; });
    var be = []; for (i = 1; i <= n; i++) if ((P[i - 1] < 0) !== (P[i] < 0)) { var t = P[i - 1] / (P[i - 1] - P[i]); be.push(X[i - 1] + t * (X[i] - X[i - 1])); }
    var slopeHi = legs.reduce(function (s, g) { return s + g.q * (g.k === 'U' || g.k === 'C' ? 1 : 0); }, 0);  // slope of the payoff above every strike
    var P0 = at(0), mx = Math.max(P0, Math.max.apply(null, P)), mn = Math.min(P0, Math.min.apply(null, P)), cost = legs.reduce(function (s, g) { return s + g.q * size * g.pr; }, 0);
    XD.strat.pay = { X: X, P: P, V: hasV ? V : null, be: be, mx: slopeHi > 0 ? null : mx, mn: slopeHi < 0 ? null : mn, cost: cost, size: size };
    var W = 900, H = 300, pad = 46, all = P.concat(hasV ? V : []), y0 = Math.min.apply(null, all.concat([0])), y1 = Math.max.apply(null, all.concat([0])), sx = function (x) { return W - pad - (x - lo) / (hi - lo) * (W - 2 * pad); }, sy = function (y) { return H - 26 - (y - y0) / ((y1 - y0) || 1) * (H - 46); };
    // the price axis runs right to left, like the rest of the page
    var path = function (A) { return A.map(function (y, i) { return (i ? 'L' : 'M') + sx(X[i]).toFixed(1) + ' ' + sy(y).toFixed(1); }).join(''); };
    var ticks = [0, 0.25, 0.5, 0.75, 1].map(function (f) { var x = lo + (hi - lo) * f; return '<text x="' + sx(x) + '" y="' + (H - 6) + '" text-anchor="middle">' + fa(Math.round(x).toLocaleString('en-US')) + '</text>'; }).join('');
    var yt = [y0, 0, y1].map(function (y) { return '<text x="' + (W - 4) + '" y="' + (sy(y) + 4) + '" text-anchor="end">' + fa(cntS(y)) + '</text>'; }).join('');
    var svg = '<svg class="payoff" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none"><line x1="' + pad + '" x2="' + (W - pad) + '" y1="' + sy(0) + '" y2="' + sy(0) + '" stroke="#1b2b4a"/>' +
      '<line x1="' + sx(S0) + '" x2="' + sx(S0) + '" y1="10" y2="' + (H - 26) + '" stroke="#5d6d8a" stroke-dasharray="3 3"/><text x="' + sx(S0) + '" y="10" text-anchor="middle" class="ax">قیمت امروز</text>' +
      (hasV ? '<path d="' + path(V) + '" fill="none" stroke="#8cb8ff" stroke-width="1.5"/>' : '') + '<path d="' + path(P) + '" fill="none" stroke="#2fd08a" stroke-width="2"/>' + ticks + yt + '</svg>';
    box.innerHTML = '<div class="stats">' +
      '<div class="stat"><div class="t">' + (cost >= 0 ? 'پرداخت خالص امروز' : 'دریافت خالص امروز') + '</div><div class="v">' + b(toman(Math.abs(cost))) + '</div></div>' +
      '<div class="stat"><div class="t">بیشترین سود در سررسید</div><div class="v">' + (slopeHi > 0 ? 'نامحدود' : b(toman(mx, true))) + '</div></div>' +
      '<div class="stat"><div class="t">بیشترین زیان در سررسید</div><div class="v crit">' + (slopeHi < 0 ? 'نامحدود' : b(toman(mn, true))) + '</div></div>' +
      '<div class="stat"><div class="t">نقاط سربه‌سر</div><div class="v">' + (be.length ? be.map(function (x) { return b(num(x)); }).join(' و ') : '—') + '</div><div class="s">' + be.map(function (x) { return b(pct(x / S0 - 1, 1)); }).join(' و ') + '</div></div></div>' + svg +
      '<p class="note">محور افقی قیمت پایه در سررسید است (از راست به چپ رو به بالا)، محور عمودی سود و زیان به ریال برای کل موقعیت. ' + (hasV ? '' : 'خط ارزش امروز کشیده نشد، چون نوسان ضمنی یکی از پاها یا نرخ بهره در دست نیست. ') + 'بیشترین سود و زیان روی همهٔ قیمت‌های ممکن پایه در سررسید حساب شده است؛ «نامحدود» یعنی با بالا رفتن قیمت پایه سود یا زیان بی‌سقف بالا می‌رود. نمودار بازهٔ ۶۰٪ تا ۱۴۰٪ قیمت‌ها را نشان می‌دهد.</p>';
    function cntS(y) { var a = Math.abs(y), s = y < 0 ? '−' : ''; return a >= 1e10 ? s + (a / 1e10).toFixed(1) + ' میلیارد ت' : a >= 1e7 ? s + (a / 1e7).toFixed(1) + ' میلیون ت' : s + Math.round(a / 10).toLocaleString('en-US') + ' ت'; }
  }

  /* ---------- 6. covered call ---------- */
  function cc() {
    var L = O.L.filter(function (c) { return c.t === 'C' && c.bid > 0 && c.S > 0 && c.days > 0 && c.oi > 0; }).map(function (c) {
      var cost = c.S - c.bid, ret = (Math.min(c.K, c.S) - cost) / cost;                  // stock bought at its last price, call sold at today's best bid
      var retUp = (c.K - cost) / cost;                                                    // if the underlying ends at or above the strike
      return { c: c, cost: cost, ret: retUp, flat: ret, yr: Math.pow(1 + retUp, 365 / c.days) - 1, prot: c.bid / c.S, ber: cost / c.S - 1 };
    }).filter(function (x) { return x.cost > 0; }).sort(function (a, x) { return x.yr - a.yr; });
    XD.cc = L;
    var rows = L.slice(0, S.lim).map(function (x) { var c = x.c; return '<tr><td><a class="sym" href="#/opt/calc/' + esc(c.ins) + '">' + esc(c.s) + '</a></td><td>' + esc(c.uaS) + '</td><td class="l">' + b(num(c.S)) + '</td><td class="l">' + b(num(c.K)) + '</td><td class="l">' + b(num(c.bid)) + '</td><td class="l">' + b(num(c.days)) + '</td><td class="l">' + b(pct(x.ret, 1), tone(x.ret)) + '</td><td class="l">' + b(pct(x.yr, 0), tone(x.yr)) + '</td><td class="l">' + b(pct(x.ber, 1)) + '</td><td class="l">' + b(num(c.oi)) + '</td></tr>'; }).join('');
    el.innerHTML = head('cc') + card('span12', 'بازده خرید سهم و فروش اختیار خرید', num(L.length) + ' قرارداد با خریدار در صف و موقعیت باز',
      '<div class="scroll"><table class="rows"><thead><tr><th>اختیار</th><th>پایه</th><th class="l">قیمت پایه</th><th class="l">اعمال</th><th class="l">بهترین خرید اختیار</th><th class="l">روز</th><th class="l">بازده تا سررسید</th><th class="l">سالانه (مرکب)</th><th class="l">سربه‌سر پایه</th><th class="l">موقعیت باز</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      (L.length > S.lim ? '<button class="btn more" data-o="more">' + num(L.length - S.lim) + ' ردیف دیگر</button>' : '') +
      '<p class="note">فرض: سهم به آخرین قیمت آن خریده و اختیار خرید به بهترین قیمت خرید فعلی فروخته می‌شود. بازده تا سررسید برای حالتی است که قیمت پایه در سررسید هم‌اندازهٔ اعمال یا بالاتر باشد: (اعمال − (قیمت سهم − قیمت اختیار)) ÷ (قیمت سهم − قیمت اختیار). سربه‌سر پایه: افتی که سهم تا سررسید تحمل می‌کند تا موقعیت بی‌زیان بماند. کارمزد، مالیات، وجه تضمین و سود نقدی در نظر گرفته نشده است. این جدول رتبه‌بندی ریاضی است و پیشنهاد معامله نیست.</p>');
  }

  /* ---------- 7. conversion: buy the underlying, buy a put and sell a call at the same strike; the position is worth the strike at expiry ---------- */
  var B = null, Bt = 0;
  function bills() {
    if (B && Date.now() - Bt < 300000) return Promise.resolve(B);
    return M.get('bonds.json').then(function (j) { B = (j && j.akhza) || []; Bt = Date.now(); return B; }, function () { B = []; Bt = Date.now(); return B; });
  }
  function nearBill(days) {   // the treasury bill whose maturity is nearest, with its yield for a buyer at today's best ask
    var best = null; (B || []).forEach(function (r) { if (r.ytmAsk == null || !(r.days > 0)) return; if (!best || Math.abs(r.days - days) < Math.abs(best.days - days)) best = r; });
    return best;
  }
  function convRows() {
    return O.L.filter(function (c) { return c.t === 'C' && c.pair && c.bid > 0 && c.pair.ask > 0 && c.S > 0 && c.days > 0; }).map(function (c) {
      var p = c.pair, cost = c.S + p.ask - c.bid, ret = c.K / cost - 1, bill = nearBill(c.days);
      var yr = cost > 0 ? Math.pow(c.K / cost, 365 / c.days) - 1 : null;
      return { c: c, p: p, cost: cost, ret: ret, yr: yr, q: Math.min(c.bq || 0, p.aq || 0), bill: bill, gap: bill && yr != null ? yr - bill.ytmAsk : null };
    }).filter(function (x) { return x.cost > 0 && x.yr != null; }).sort(function (a, x) { return x.yr - a.yr; });
  }
  function conv() {
    bills().then(function () {
      if (location.hash.indexOf('#/opt/conv') !== 0) return;
      var L = XD.conv = convRows();
      var rows = L.slice(0, S.lim).map(function (x) { var c = x.c, p = x.p; return '<tr><td>' + esc(c.uaS) + '</td><td><a class="sym" href="#/opt/calc/' + esc(c.ins) + '">' + esc(c.s) + '</a> · <a class="sym" href="#/opt/calc/' + esc(p.ins) + '">' + esc(p.s) + '</a></td><td class="l">' + b(num(c.K)) + '</td><td class="l">' + b(num(c.days)) + '</td><td class="l">' + b(num(c.S)) + '</td><td class="l">' + b(num(c.bid)) + '</td><td class="l">' + b(num(p.ask)) + '</td><td class="l">' + b(pct(x.ret, 1), tone(x.ret)) + '</td><td class="l">' + b(pct(x.yr, 0), tone(x.yr)) + '</td><td class="l">' + (x.bill ? b(pct(x.bill.ytmAsk, 0, false)) + ' <span class="dim">' + esc(x.bill.sym) + '</span>' : '—') + '</td><td class="l">' + (x.gap != null ? b(pct(x.gap, 0), tone(x.gap)) : '—') + '</td><td class="l">' + b(num(x.q)) + '</td></tr>'; }).join('');
      el.innerHTML = head('conv') + card('span12', 'بازده قفل‌شده با کانورژن', num(L.length) + ' جفت با خریدار اختیار خرید و فروشندهٔ اختیار فروش',
        '<div class="scroll"><table class="rows"><thead><tr><th>پایه</th><th>اختیار خرید · فروش</th><th class="l">اعمال</th><th class="l">روز</th><th class="l">قیمت پایه</th><th class="l">بهترین خرید اختیار خرید</th><th class="l">بهترین فروش اختیار فروش</th><th class="l">بازده تا سررسید</th><th class="l">سالانه (مرکب)</th><th class="l">اخزای هم‌سررسید</th><th class="l">فاصله با اخزا</th><th class="l">حجم در دسترس (قرارداد)</th></tr></thead><tbody>' + (rows || '<tr><td colspan="12" class="muted">اکنون جفتی با هر دو سفارش در دسترس نیست.</td></tr>') + '</tbody></table></div>' +
        (L.length > S.lim ? '<button class="btn more" data-o="more">' + num(L.length - S.lim) + ' ردیف دیگر</button>' : '') +
        '<p class="note">کانورژن: خرید سهم، خرید اختیار فروش و فروش اختیار خرید با یک قیمت اعمال و یک سررسید. ارزش این موقعیت در سررسید، هر قیمتی که پایه داشته باشد، برابر قیمت اعمال است؛ پس بازده آن از امروز ثابت می‌شود: اعمال ÷ (قیمت پایه + قیمت اختیار فروش − قیمت اختیار خرید) − ۱. فرض: سهم به آخرین قیمت آن خریده می‌شود (دیده‌بان اختیار بهترین قیمت فروش سهم را نمی‌دهد)، اختیار خرید به بهترین قیمت خرید و اختیار فروش به بهترین قیمت فروش فعلی. حجم در دسترس کمترِ حجم این دو سفارش است. اخزای هم‌سررسید نزدیک‌ترین اسناد خزانه از نظر روز مانده است، با بازده برای خریدار به بهترین قیمت فروش (از بخش «اوراق و اخزا»). کارمزد معامله و اعمال، مالیات، وجه تضمین و سود نقدی در نظر گرفته نشده است و ریسک اعمال‌نشدن یا تحویل‌نگرفتن در سررسید هم هست. این جدول محاسبه است و پیشنهاد معامله نیست.</p>');
    });
  }


  /* ---------- 8. strategy scanner (market/optstrat.js): every strategy on every underlying, at executable prices, with fees ---------- */
  // the scanner shows a strategy only after its record passed (scripts/market/optledger.mjs: every session the top rows are booked at
  // that moment's executable prices, held to expiry and settled at the expiry-day close with all fees). Nothing untested is shown.
  var LG = null, LGt = 0;
  function ledger() { if (LG && Date.now() - LGt < 6e5) return Promise.resolve(LG); return M.get('optledger.json').then(function (j) { LG = j || {}; LGt = Date.now(); return LG; }, function () { LG = {}; LGt = Date.now(); return LG; }); }
  function passed() { var X = window.OptStrat; return !X || !LG || !LG.stats ? [] : Object.keys(X.META).filter(function (k) { return LG.stats[k] && LG.stats[k].status === 'passed'; }); }
  function testLine(key) {
    var st = LG.stats[key], r = LG.rules || {}, B = LG.back;
    if (st.by === 'back' && B) return '<p class="note"><span class="good">آزمون‌شده روی قیمت‌های گذشته</span> · ' + b(num(st.n)) + ' موقعیت بسته‌شده در ' + b(fa(st.expiries)) + ' سررسید، از ' + esc(jd(B.from)) + ' تا ' + esc(jd(B.to)) + '، میانگین بازده پس از کارمزد ' + b(pct(st.mean, 1)) + '، سودده ' + b(pct(st.hit, 0, false)) +
      '. هر جلسهٔ گذشته ' + b(fa(r.top || 3)) + ' ردیف اول این جدول، بدون دیدن روزهای بعد، با قیمت پایانی همان روز و اختلاف خرید و فروش مدل‌شدهٔ ' + b(pct(B.spread, 1, false)) + ' در هر طرف ثبت و با قیمت پایانی روز سررسید و همهٔ کارمزدها تسویه شده است (قیمت‌ها از TSETMC، خوانده‌شده در ایران با برنامهٔ Altis). شرط نمایش: دست‌کم ' + b(fa(B.rules.minN || 30)) + ' موقعیت در ' + b(fa(B.rules.minExp || 6)) + ' سررسید، میانگین مثبت، مثبت در ۶۰٪ سررسیدها، مثبت با دو برابر اختلاف و در هر دو نیمهٔ دوره. ثبت رو‌به‌جلو هم ادامه دارد و اگر رد شود این استراتژی کنار می‌رود.</p>';
    return '<p class="note"><span class="good">آزمون‌شده</span> · ' + b(num(st.n)) + ' موقعیت بسته‌شده در ' + b(fa(st.expiries)) + ' سررسید، میانگین بازده پس از کارمزد ' + b(pct(st.mean, 1)) + '، سودده ' + b(pct(st.hit, 0, false)) + (st.vsPromised != null ? '، فاصله با بیشترین سود اعلام‌شده ' + b(pct(st.vsPromised, 1)) : '') +
      '. هر جلسه ' + b(fa(r.top || 3)) + ' ردیف اول این جدول با قیمت قابل اجرای همان لحظه ثبت، تا سررسید نگه داشته و با قیمت پایانی روز سررسید و همهٔ کارمزدها تسویه شده است. شرط نمایش: دست‌کم ' + b(fa(r.minN || 30)) + ' موقعیت در ' + b(fa(r.minExp || 3)) + ' سررسید، میانگین بازده مثبت و مثبت در ۶۰٪ سررسیدها.</p>';
  }
  var MK = [['', 'همهٔ بازارها'], ['bull', 'صعودی'], ['bear', 'نزولی'], ['neutral', 'خنثی'], ['move', 'جهت‌دار (حرکت بزرگ)']];
  function scan(key) {
    var X = window.OptStrat; if (!X) { el.innerHTML = head('scan') + card('span12', 'اسکنر استراتژی', '', '<div class="empty">موتور استراتژی بار نشد.</div>'); return; }
    if (!LG) { el.innerHTML = '<div class="boot"><div class="spin"></div></div>'; ledger().then(function () { if (location.hash.indexOf('#/opt/scan') === 0) scan(key); }); return; }
    var ok = passed(); if (!ok.length) { location.replace('#/opt'); return; }
    var keys = ok.filter(function (k) { return !S.mk || X.META[k].mkt.indexOf(S.mk) >= 0; });
    if (!keys.length) { S.mk = ''; keys = ok; }
    if (!key || keys.indexOf(key) < 0) key = keys[0];
    var f = S.nofee ? { baseBuy: 0, optBuy: 0, optSell: 0, exercise: 0, sellTax: 0 } : null;
    var R = X.scan(O.L, { fees: f, keys: [key], minDays: S.mind || 3, minQty: 1 })[key];
    XD.scan = { key: key, fa: X.META[key].fa, rows: R };
    var pc = function (x, d) { return x == null ? '—' : b(pct(x, d == null ? 1 : d)); }, nm = function (x) { return x == null ? '—' : b(num(Math.round(x))); };
    var lg = function (r) { return r.legs.map(function (c) { return '<a class="sym" href="#/opt/calc/' + esc(c.ins) + '">' + esc(c.s) + '</a>'; }).join(' · '); };
    var C = {
      lim: [['پایه', function (r) { return '<a class="accent" href="#/opt/chain/' + esc(r.legs[0].ua) + '/' + esc(r.legs[0].end) + '">' + esc(r.legs[0].uaS) + '</a>'; }], ['قراردادها', lg], ['اعمال', function (r) { return r.legs.map(function (c) { return b(num(c.K)); }).join(' / '); }],
        ['روز', function (r) { return b(fa(r.legs[0].days)); }], ['قیمت پایه', function (r) { return nm(r.legs[0].S); }], ['هزینه هر سهم', function (r) { return nm(r.cost); }], ['سربه‌سر', function (r) { return r.bep == null ? '—' : nm(r.bep) + ' <span class="muted">' + pc(r.bepDiffPct) + '</span>'; }],
        ['بیشترین سود', function (r) { return pc(r.maxProfitPct); }], ['بازده ماهانه', function (r) { return pc(r.monthly); }], ['بازده سالانه', function (r) { return pc(r.ytm, 0); }], ['حجم قابل معامله', function (r) { return b(num(r.qty)) + ' قرارداد'; }]],
      open: [['پایه', function (r) { return esc(r.legs[0].uaS); }], ['قراردادها', lg], ['اعمال', function (r) { return r.legs.map(function (c) { return b(num(c.K)); }).join(' / '); }], ['روز', function (r) { return b(fa(r.legs[0].days)); }],
        ['قیمت پایه', function (r) { return nm(r.legs[0].S); }], ['هزینه هر سهم', function (r) { return nm(r.cost); }],
        ['سربه‌سر', function (r) { return r.lowBEP != null ? nm(r.lowBEP) + ' و ' + nm(r.highBEP) : nm(r.bep); }],
        ['حرکت لازم پایه', function (r) { return r.moveNeeded != null ? pc(r.moveNeeded) : pc(r.bepDiffPct); }],
        ['بیشترین زیان', function (r) { return r.maxLossPct != null ? pc(r.maxLossPct) : nm(r.maxLoss); }], ['حجم قابل معامله', function (r) { return b(num(r.qty)) + ' قرارداد'; }]]
    };
    var cols = X.META[key].sort === 'monthly' ? C.lim : C.open;
    var body = R.slice(0, S.lim).map(function (r) { return '<tr>' + cols.map(function (c, i) { return '<td' + (i > 1 ? ' class="l"' : '') + '>' + c[1](r) + '</td>'; }).join('') + '</tr>'; }).join('');
    el.innerHTML = head('scan') + card('span12', 'اسکنر استراتژی · ' + X.META[key].fa, num(R.length) + ' ترکیب با قیمت قابل اجرا روی همهٔ پاها',
      '<div class="tools"><div class="tabs" data-oset="mk">' + MK.filter(function (x) { return !x[0] || ok.some(function (k) { return X.META[k].mkt.indexOf(x[0]) >= 0; }); }).map(function (x) { return '<button class="' + ((S.mk || '') === x[0] ? 'on' : '') + '" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div class="tabs" data-oset="fee">' + [['', 'با کارمزد'], ['0', 'بدون کارمزد']].map(function (x) { return '<button class="' + ((S.nofee ? '0' : '') === x[0] ? 'on' : '') + '" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="chips">' + keys.map(function (k) { return '<a class="chip' + (k === key ? ' on' : '') + '" href="#/opt/scan/' + k + '">' + X.META[k].fa + '</a>'; }).join('') + '</div>' +
      testLine(key) +
      (R.length ? '<div class="scroll"><table class="rows"><thead><tr>' + cols.map(function (c, i) { return '<th' + (i > 1 ? ' class="l"' : '') + '>' + c[0] + '</th>'; }).join('') + '</tr></thead><tbody>' + body + '</tbody></table></div>' : '<div class="empty">الان ترکیبی با خریدار و فروشنده روی همهٔ پاها نیست.</div>') +
      (R.length > S.lim ? '<button class="btn more" data-o="more">' + num(R.length - S.lim) + ' ردیف دیگر</button>' : '') +
      '<p class="note">قیمت هر پا قابل اجراست: پایی که خریده می‌شود با بهترین قیمت فروش و پایی که فروخته می‌شود با بهترین قیمت خرید؛ ردیفی که یکی از پاهایش در صف طرف مقابل خالی است نمی‌آید. سهم پایه با آخرین قیمت خریده می‌شود. ' +
      'کارمزدها: خرید سهم ' + b(pct(X.FEES.baseBuy, 2, false)) + '، کارمزد اعمال ' + b(pct(X.FEES.exercise, 2, false)) + ' و مالیات تحویل سهم ' + b(pct(X.FEES.sellTax, 1, false)) + ' روی قیمت اعمال (برابر اعداد کهکشان)، کارمزد هر پای اختیار ' + b(pct(X.FEES.optBuy, 3, false)) + ' (فرض، تأییدنشده). ' +
      'همه‌چیز در سررسید و با اعمال اروپایی حساب شده، برای صندوق‌های اهرمی هم مالیات تحویل لحاظ شده و حجم قابل معامله کوچک‌ترین صف بین پاهاست. این جدول پیشنهاد معامله نیست.</p>');
  }

  /* ---------- router ---------- */
  function render(R, target, A) {
    api = A; el = target; if (timer) { clearInterval(timer); timer = null; }
    var go = function () {
      if (location.hash.indexOf('#/opt') !== 0) return;
      var k = R[1] || '';
      if (k === '') watch(); else if (k === 'chain') chain(R[2], R[3]); else if (k === 'calc') calc(R[2]); else if (k === 'hist') hist(R[2]); else if (k === 'strat') strat(R[2], R[3]); else if (k === 'cc') cc(); else if (k === 'conv') conv(); else if (k === 'scan') scan(R[2]);
      else el.innerHTML = '<div class="empty">این بخش پیدا نشد.</div>';
    };
    if (!LG) ledger().then(function () { if (O && location.hash.indexOf('#/opt') === 0 && passed().length) go(); });
    if (!O) { el.innerHTML = '<div class="boot"><div class="spin"></div><p>در حال خواندن دیده‌بان اختیار معامله از TSETMC…</p></div>'; }
    else go();
    if (!O || Date.now() - Ot > 60000) load(!!O).then(function () { if (!document.activeElement || !document.activeElement.closest('input,select') || !O) go(); }).catch(function (e) { if (!O) el.innerHTML = '<section class="card span12"><div class="empty">دیده‌بان اختیار از TSETMC نرسید (' + esc(e.message || '') + '). <button class="btn sm" data-o="reload">دوباره بخوان</button></div></section>'; });
    if (!R[1] || R[1] === 'chain' || R[1] === 'cc' || R[1] === 'conv' || R[1] === 'scan') timer = setInterval(function () { if (!document.hidden && location.hash.indexOf('#/opt') === 0 && !(document.activeElement && document.activeElement.closest('input,select'))) load(true).then(go).catch(function () {}); }, 90000);
  }
  function route() { return (location.hash || '').replace(/^#\/?/, '').split('/').map(decodeURIComponent); }
  function redraw() { render(route(), el, api); }
  document.addEventListener('click', function (e) {
    if (!el || !el.contains(e.target) || location.hash.indexOf('#/opt') !== 0 || !O) return;
    var t, R = route();
    if ((t = e.target.closest('[data-osort]'))) { var k = t.getAttribute('data-osort'); if (S.sort === k) S.dir = -S.dir; else { S.sort = k; S.dir = -1; } watch(); return; }
    if ((t = e.target.closest('[data-oset] [data-v]'))) { var g = t.parentNode.getAttribute('data-oset'), v = t.getAttribute('data-v'); if (g === 'ct') { S.ct = v; t.parentNode.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === t); }); runCalc(); return; } if (g === 'mk' || g === 'fee') { if (g === 'mk') S.mk = v; else S.nofee = v === '0'; S.lim = 80; scan(R[2]); return; } S[g] = v; S.lim = 80; watch(); return; }
    if ((t = e.target.closest('[data-ochain] [data-v]'))) { location.hash = '#/opt/chain/' + t.parentNode.getAttribute('data-ochain') + '/' + t.getAttribute('data-v'); return; }
    if ((t = e.target.closest('[data-ostrat] [data-v]'))) { location.hash = '#/opt/strat/' + t.parentNode.getAttribute('data-ostrat') + '/' + t.getAttribute('data-v'); return; }
    if ((t = e.target.closest('[data-opre]'))) { preset(S.sua, S.send, t.getAttribute('data-opre')); strat(S.sua, S.send); return; }
    if ((t = e.target.closest('[data-oleg]'))) { S.legs.splice(+t.getAttribute('data-oleg'), 1); save(); strat(S.sua, S.send); return; }
    if (!(t = e.target.closest('[data-o]'))) return;
    var a = t.getAttribute('data-o');
    if (a === 'reload') { O = null; Ot = 0; redraw(); return; }
    if (a === 'more') { S.lim += 120; R[1] === 'cc' ? cc() : R[1] === 'conv' ? conv() : R[1] === 'scan' ? scan(R[2]) : watch(); }
    else if (a === 'rate') { var x = rd('or'); S.r = x == null ? null : x / 100; save(); enrich(); redraw(); }
    else if (a === 'rateclr') { S.r = null; save(); enrich(); redraw(); }
    else if (a === 'crun') runCalc();
    else if (a === 'cgo') { var c = findOpt(document.getElementById('cs').value); if (c) location.hash = '#/opt/calc/' + c.ins; }
    else if (a === 'hgo') { var h = findOpt(document.getElementById('hs').value); if (h) location.hash = '#/opt/hist/' + h.ins; }
    else if (a === 'sadd') { var q = Math.max(1, Math.round(rd('sq') || 1)); addLeg(S.sua, S.send, document.getElementById('sleg').value, +document.getElementById('sside').value, q); strat(S.sua, S.send); }
    else if (a === 'sclr') { S.legs = S.legs.filter(function (g) { return !(g.ua === S.sua && g.end === S.send); }); save(); strat(S.sua, S.send); }
  });
  document.addEventListener('change', function (e) {
    if (!el || !el.contains(e.target) || !O) return;
    var id = e.target.id;
    if (id === 'oua') { S.ua = e.target.value; S.end = ''; S.lim = 80; watch(); }
    else if (id === 'oend') { S.end = e.target.value; watch(); }
    else if (id === 'cua') location.hash = '#/opt/chain/' + e.target.value;
    else if (id === 'sua') location.hash = '#/opt/strat/' + e.target.value;
  });
  document.addEventListener('input', function (e) {
    if (!el || !el.contains(e.target) || !O) return;
    if (e.target.id === 'oq') { S.q = e.target.value.trim(); var pos = e.target.selectionStart; watch(); var i = document.getElementById('oq'); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch (x) {} } }
  });
  document.addEventListener('keydown', function (e) { if (e.key !== 'Enter' || !el || !el.contains(e.target)) return; var m = { cs: 'cgo', hs: 'hgo', or: 'rate' }[e.target.id]; if (m) { var bt = el.querySelector('[data-o="' + m + '"]'); if (bt) bt.click(); } else if (/^c[SKdrpv]$/.test(e.target.id)) runCalc(); });
  window.addEventListener('hashchange', function () { if (location.hash.indexOf('#/opt') !== 0) { if (timer) { clearInterval(timer); timer = null; } hcharts.forEach(function (h) { try { h.remove(); } catch (x) {} }); hcharts = []; } });

  /* ---------- Excel of the open tab (button: market/export.js); all rows of the page's filter, not only those shown so far ---------- */
  function xl(R) {
    var K = window.MKX, k = R[1] || '', S1, nm = k || 'watch', r = rate(); if (!K || !O) return null;
    var typ = function (c) { return c.t === 'C' ? 'خرید' : 'فروش'; }, dt = function (e) { return K.j(+e); };
    var info = [['زمان خواندن از TSETMC', O.at.toLocaleTimeString('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' })], ['نرخ بهرهٔ سالانهٔ مدل', r == null ? 'نامعلوم' : (r * 100).toFixed(2) + '% ' + (S.r != null ? '(واردشده)' : '(ضمنی بازار)')], ['مدل', 'بلک‌شولز، اعمال اروپایی، بدون سود نقدی']];
    if (k === '') {
      if (!XD.watch) return null;
      S1 = [K.sheet('دیده‌بان اختیار', [['نماد', function (c) { return c.s; }], ['نام', function (c) { return c.n; }], ['دارایی پایه', function (c) { return c.uaS; }], ['نوع', typ], ['قیمت اعمال', function (c) { return c.K; }], ['سررسید', function (c) { return dt(c.end); }], ['روز تا سررسید', function (c) { return c.days; }], ['اندازهٔ قرارداد', function (c) { return c.size; }], ['قیمت', function (c) { return c.p; }], ['تغییر', function (c) { return c.ch; }, 'p'],
        ['بهترین خرید', function (c) { return c.bid; }], ['حجم بهترین خرید', function (c) { return c.bq; }], ['بهترین فروش', function (c) { return c.ask; }], ['حجم بهترین فروش', function (c) { return c.aq; }], ['تعداد معامله', function (c) { return c.tr; }], ['حجم', function (c) { return c.vol; }], ['ارزش معاملات (ریال)', function (c) { return c.val; }], ['موقعیت باز', function (c) { return c.oi; }], ['تغییر موقعیت', function (c) { return c.doi; }],
        ['قیمت پایه', function (c) { return c.S; }], ['در سود / زیان', function (c) { return c.mny; }, 'p'], ['تغییر لازم تا سربه‌سر', function (c) { return c.beg; }, 'p'], ['نوسان ضمنی', function (c) { return c.iv; }, 'p'], ['دلتا', function (c) { return c.delta; }], ['اهرم', function (c) { return c.lev; }]], XD.watch)];
    } else if (k === 'chain') {
      if (!XD.chain) return null; var CH = XD.chain, side = function (t, fa1) { return [['موقعیت باز', 'oi'], ['حجم', 'vol'], ['نوسان ضمنی', 'iv', 'p'], ['دلتا', 'delta'], ['بهترین خرید', 'bid'], ['بهترین فروش', 'ask'], ['تغییر', 'ch', 'p'], ['قیمت', 'p']].map(function (x) { return [x[0] + ' (' + fa1 + ')', function (o) { return o[t] ? o[t][x[1]] : null; }, x[2]]; }); };
      S1 = [K.sheet('زنجیرهٔ اختیار', [['نماد خرید', function (o) { return o.C ? o.C.s : ''; }]].concat(side('C', 'خرید'), [['قیمت اعمال', function (o) { return o.K; }]], side('P', 'فروش').reverse(), [['نماد فروش', function (o) { return o.P ? o.P.s : ''; }]]), CH.rows)];
      info.unshift(['دارایی پایه', CH.u.s], ['قیمت پایه', CH.u.S], ['سررسید', dt(CH.end)]);
    } else if (k === 'calc') {
      var c = XD.calc, oc = R[2] && O.by[R[2]]; if (!c) return null;
      S1 = [K.kv('ماشین حساب', [oc ? ['قرارداد', oc.s] : null, ['نوع', c.t === 'C' ? 'اختیار خرید' : 'اختیار فروش'], ['قیمت پایه', c.S, 'ریال'], ['قیمت اعمال', c.K, 'ریال'], ['روز تا سررسید', c.d, 'روز'], ['نرخ بهرهٔ سالانه', K.p(c.r / 100)], ['قیمت بازار اختیار', c.p, 'ریال'], [c.iv ? 'نوسان ضمنی' : 'نوسان به‌کاررفته', K.p(c.v)], ['قیمت مدل', c.g.p, 'ریال'], ['ارزش ذاتی', c.intr, 'ریال'], ['ارزش زمانی', c.price - c.intr, 'ریال'],
        ['دلتا', c.g.d], ['گاما', { v: c.g.g, f: '0.000000' }], ['وگا', c.g.ve, 'ریال برای یک واحد درصد نوسان'], ['تتا', c.g.th, 'ریال در روز'], ['رو', c.g.rho, 'ریال برای یک واحد درصد نرخ'], ['سربه‌سر در سررسید', c.be, 'ریال'], ['فاصلهٔ سربه‌سر از قیمت پایه', K.p(c.be / c.S - 1)], ['اهرم', c.g.d * c.S / c.price, 'برابر']])];
    } else if (k === 'hist') {
      if (!R[2]) { S1 = [K.sheet('پرمعامله‌ترین‌ها', [['نماد', function (c) { return c.s; }], ['دارایی پایه', function (c) { return c.uaS; }], ['قیمت', function (c) { return c.p; }], ['ارزش معاملات (ریال)', function (c) { return c.val; }]], O.L.slice().sort(function (a, x) { return x.val - a.val; }).filter(function (c) { return c.val > 0; }))]; }
      else { var h = XD.hist; if (!h || h.c.ins !== R[2]) return null;
        S1 = [K.sheet('تاریخچهٔ قیمت', [['تاریخ', function (d) { return K.j(d.dEven); }], ['اولین', function (d) { return d.priceFirst; }], ['بیشترین', function (d) { return d.priceMax; }], ['کمترین', function (d) { return d.priceMin; }], ['پایانی', function (d) { return d.pClosing; }], ['تعداد معامله', function (d) { return d.zTotTran; }], ['حجم', function (d) { return d.qTotTran5J; }], ['ارزش (ریال)', function (d) { return d.qTotCap; }], ['پایانی دارایی پایه', function (d) { return h.U[d.dEven] || null; }]], h.D.slice().reverse())];
        info.unshift(['قرارداد', h.c.s], ['نام', h.c.n]); }
    } else if (k === 'strat') {
      var q = XD.strat, y = q && q.pay; if (!q || !q.legs.length || !y) return null;
      S1 = [K.sheet('پاهای استراتژی', [['جهت', function (g) { return g.q > 0 ? 'خرید' : 'فروش'; }], ['قرارداد', function (g) { return g.k === 'U' ? 'سهم ' + q.u.s : g.s; }], ['نوع', function (g) { return g.k === 'U' ? 'سهم پایه' : g.k === 'C' ? 'اختیار خرید' : 'اختیار فروش'; }], ['قیمت اعمال', function (g) { return g.K || null; }], ['تعداد قرارداد', function (g) { return Math.abs(g.q); }], ['قیمت (ریال)', function (g) { return g.pr; }], ['مبلغ (ریال)', function (g) { return g.q * y.size * g.pr; }]], q.legs),
        K.kv('خلاصه', [[y.cost >= 0 ? 'پرداخت خالص امروز' : 'دریافت خالص امروز', Math.abs(y.cost), 'ریال'], ['بیشترین سود در سررسید', y.mx == null ? 'نامحدود' : y.mx, 'ریال'], ['بیشترین زیان در سررسید', y.mn == null ? 'نامحدود' : y.mn, 'ریال']].concat(y.be.map(function (x, i) { return ['سربه‌سر ' + (i + 1), x, 'ریال']; }))),
        K.sheet('سود و زیان', [['قیمت پایه', function (x) { return x; }], ['سود و زیان در سررسید (ریال)', function (x, i) { return y.P[i]; }], ['سود و زیان امروز با مدل (ریال)', function (x, i) { return y.V ? y.V[i] : null; }]], y.X)];
      info.unshift(['دارایی پایه', q.u.s], ['سررسید', dt(q.end)]); info.push(['کارمزد', 'کارمزد، وجه تضمین و مالیات حساب نشده است']);
    } else if (k === 'cc') {
      if (!XD.cc) return null;
      S1 = [K.sheet('پوشش‌دار', [['اختیار', function (x) { return x.c.s; }], ['دارایی پایه', function (x) { return x.c.uaS; }], ['قیمت پایه', function (x) { return x.c.S; }], ['قیمت اعمال', function (x) { return x.c.K; }], ['بهترین خرید اختیار', function (x) { return x.c.bid; }], ['سررسید', function (x) { return dt(x.c.end); }], ['روز تا سررسید', function (x) { return x.c.days; }], ['بازده تا سررسید', function (x) { return x.ret; }, 'p'], ['بازده سالانه (مرکب)', function (x) { return x.yr; }, 'p'], ['سربه‌سر پایه', function (x) { return x.ber; }, 'p'], ['موقعیت باز', function (x) { return x.c.oi; }]], XD.cc)];
      info.push(['کارمزد', 'کارمزد، مالیات، وجه تضمین و سود نقدی حساب نشده است']);
    } else if (k === 'conv') {
      if (!XD.conv) return null;
      S1 = [K.sheet('کانورژن', [['دارایی پایه', function (x) { return x.c.uaS; }], ['اختیار خرید', function (x) { return x.c.s; }], ['اختیار فروش', function (x) { return x.p.s; }], ['قیمت اعمال', function (x) { return x.c.K; }], ['سررسید', function (x) { return dt(x.c.end); }], ['روز تا سررسید', function (x) { return x.c.days; }], ['قیمت پایه', function (x) { return x.c.S; }], ['بهترین خرید اختیار خرید', function (x) { return x.c.bid; }], ['بهترین فروش اختیار فروش', function (x) { return x.p.ask; }],
        ['بازده تا سررسید', function (x) { return x.ret; }, 'p'], ['بازده سالانه (مرکب)', function (x) { return x.yr; }, 'p'], ['اخزای هم‌سررسید', function (x) { return x.bill ? x.bill.sym : ''; }], ['بازده اخزا', function (x) { return x.bill ? x.bill.ytmAsk : null; }, 'p'], ['فاصله با اخزا', function (x) { return x.gap; }, 'p'], ['حجم در دسترس (قرارداد)', function (x) { return x.q; }]], XD.conv)];
      info.push(['کارمزد', 'کارمزد، مالیات، وجه تضمین و سود نقدی حساب نشده است']);
    } else if (k === 'scan') {
      var Z = XD.scan; if (!Z) return null;
      S1 = [K.sheet(Z.fa, [['دارایی پایه', function (x) { return x.legs[0].uaS; }], ['قراردادها', function (x) { return x.legs.map(function (c) { return c.s; }).join(' · '); }], ['قیمت‌های اعمال', function (x) { return x.legs.map(function (c) { return c.K; }).join(' / '); }], ['سررسید', function (x) { return dt(x.legs[0].end); }], ['روز تا سررسید', function (x) { return x.legs[0].days; }], ['قیمت پایه', function (x) { return x.legs[0].S; }], ['هزینهٔ هر سهم', function (x) { return x.cost; }],
        ['سربه‌سر', function (x) { return x.bep != null ? x.bep : x.lowBEP; }], ['سربه‌سر بالا', function (x) { return x.highBEP; }], ['فاصله تا سربه‌سر', function (x) { return x.moveNeeded != null ? x.moveNeeded : x.bepDiffPct; }, 'p'], ['بیشترین سود', function (x) { return x.maxProfitPct; }, 'p'], ['بیشترین زیان', function (x) { return x.maxLossPct; }, 'p'], ['بازده ماهانه', function (x) { return x.monthly; }, 'p'], ['بازده سالانه', function (x) { return x.ytm; }, 'p'], ['حجم قابل معامله (قرارداد)', function (x) { return x.qty; }]], Z.rows)];
      info.push(['کارمزد', S.nofee ? 'بدون کارمزد' : 'با کارمزد']);
    } else return null;
    return { name: 'options-' + nm, sheets: S1, info: info };
  }

  window.MarketOptions = { render: render, xl: xl, _t: { bs: bs, ivOf: ivOf, parity: parity, N: N, convRows: convRows, nearBill: nearBill, setO: function (o, b) { O = o; B = b; Bt = Date.now(); } } };
})();
