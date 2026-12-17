/* Altis · اوراق و اخزا: the one copy of the bond arithmetic, used by the page (window.MKBond, market/bonds.js) and by the
 * builder of the published file (scripts/market/bonds.mjs, scripts/market/live.mjs through module.exports).
 *
 * Treasury bills (اسناد خزانهٔ اسلامی, «اخزا») pay nothing until maturity, then 1,000,000 rial per paper. Their maturity is
 * written in the long name, last six digits YYMMDD Shamsi (e.g. «اسنادخزانه-م5بودجه02-050218» matures 1405/02/18).
 * From a price P and the days d from the session to maturity:
 *   yield to maturity (effective annual)  (1,000,000 / P) ^ (365 / d) − 1
 *   simple annual rate                    (1,000,000 / P − 1) × 365 / d
 * A bill whose maturity cannot be read from its name, or has passed, or whose price is not below the face value, gets no
 * yield: nothing is estimated. Papers with coupons need their coupon rate and payment dates, which TSETMC's market watch does
 * not publish, so for them only the market figures are kept.
 *
 * History: TSETMC's daily list of one paper (ClosingPrice/GetClosingPriceDailyList/<code>/0) gives its closing price on
 * every day it traded; the yield of that day is the same formula with the days left from that day. Only days the paper
 * actually traded are used. */
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var B = factory(node ? require('./jcal.js') : root.MKJ);
  if (node) module.exports = B; else root.MKBond = B;
})(typeof self !== 'undefined' ? self : this, function (J) {
  'use strict';
  var FACE = 1e6;
  // the market watch with every paper type and the best bid and ask (the page and scripts/market/live.mjs read the same)
  var MW = 'ClosingPrice/GetMarketWatch?market=0&paperTypes[0]=1&paperTypes[1]=2&paperTypes[2]=3&paperTypes[3]=4&paperTypes[4]=5&paperTypes[5]=6&paperTypes[6]=7&paperTypes[7]=8&paperTypes[8]=9&showTraded=false&withBestLimits=true&hEven=0&RefID=0';
  var OV = 'MarketData/GetMarketOverview/1';
  var n = function (v) { var x = Number(v); return v != null && v !== '' && isFinite(x) ? x : null; };
  function fa2en(s) { return String(s == null ? '' : s).replace(/[۰-۹]/g, function (c) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(c); }).replace(/[٠-٩]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(c); }); }
  function norm(s) { return fa2en(s).replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\u200d\u200e\u200f]/g, ''); }

  function isAkhza(sym, name) { var a = norm(sym), b = norm(name).replace(/\s+/g, ''); return /^اخزا/.test(a) || /اسنادخزانه/.test(b); }
  // maturity of a treasury bill from its long name: the last group of six digits, YYMMDD in the 1400s
  function maturity(name) {
    var m = norm(name).match(/(\d{6})\D*$/); if (!m) return null;
    var y = 1400 + +m[1].slice(0, 2), mo = +m[1].slice(2, 4), d = +m[1].slice(4, 6);
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || (mo > 6 && d > 30)) return null;
    var s = y + '/' + (mo < 10 ? '0' : '') + mo + '/' + (d < 10 ? '0' : '') + d;
    return J.jd(s) == null ? null : s;
  }
  function ytm(p, days) { return p > 0 && p < FACE && days > 0 ? Math.pow(FACE / p, 365 / days) - 1 : null; }
  function simple(p, days) { return p > 0 && p < FACE && days > 0 ? (FACE / p - 1) * 365 / days : null; }
  function r6(v) { return v == null || !isFinite(v) ? null : Math.round(v * 1e6) / 1e6; }
  var KINDS = [['مرابحه', /مرابح/], ['اجاره', /اجاره/], ['صکوک', /صکوک/], ['مشارکت', /مشارکت/], ['منفعت', /منفعت/], ['سلف', /سلف/], ['گام', /گام/], ['رهنی', /رهنی/], ['استصناع', /استصناع/]];
  function kind(sym, name) { var t = norm(sym) + ' ' + norm(name); for (var i = 0; i < KINDS.length; i++) if (KINDS[i][1].test(t)) return KINDS[i][0]; return 'سایر'; }

  // TSETMC answers → the rows the builder reads
  function overview(j) {
    var o = (j && j.marketOverview) || {};
    return { date: n(o.marketActivityDEven), hEven: n(o.marketActivityHEven), state: String(o.marketState || ''), stateFa: String(o.marketStateTitle || '') };
  }
  // fixed-income rows (treasury bills, murabaha, ijara, sukuk, participation papers): kept with their long name, because a
  // treasury bill's maturity is written only there
  var FIRE = /اخزا|اسناد\s*خزانه|خزانه|مرابح|اجاره|صکوک|مشارکت|منفعت|سلف|گام|استصناع|رهنی/;
  var FIK = ['ins', 'sym', 'name', 'cs', 'last', 'close', 'yclose', 'vol', 'val', 'trades', 'bp', 'bq', 'ap', 'aq', 'hEven'];
  function fixedIncome(j) {
    return ((j && j.marketwatch) || []).filter(function (m) { return m && m.insCode && FIRE.test(String(m.lva || '') + ' ' + String(m.lvc || '')); }).map(function (m) {
      var b = (Array.isArray(m.blDs) && m.blDs[0]) || {};
      return [String(m.insCode), String(m.lva || '').trim(), String(m.lvc || '').trim(), String(m.csv == null ? '' : m.csv).trim(), n(m.pdv), n(m.pcl), n(m.py),
        n(m.qtj), n(m.qtc), n(m.ztt), n(b.pmd), n(b.qmd), n(b.pmo), n(b.qmo), n(m.hEven)];
    });
  }

  // { fi: {k, r}, ov: {1: overview} } → the bonds table of one session
  function build(live, now, src) {
    var fi = live && live.fi, ov = live && live.ov && live.ov[1];
    if (!fi || !Array.isArray(fi.r) || !Array.isArray(fi.k)) throw new Error('no fixed-income rows in the live read');
    var date = ov && ov.date; if (!(date > 20000000)) throw new Error('session date missing');
    var day = J.gd(date), jdate = J.toJ(day), K = fi.k, akhza = [], other = [];
    var at = function (r, k) { return r[K.indexOf(k)]; };
    fi.r.forEach(function (r) {
      var sym = at(r, 'sym'), name = at(r, 'name');
      if (!sym) return;
      var close = at(r, 'close'), last = at(r, 'last'), yc = at(r, 'yclose');
      var base = { ins: at(r, 'ins'), sym: sym, name: name, close: close > 0 ? close : null, last: last > 0 ? last : null, chg: close > 0 && yc > 0 ? r6(close / yc - 1) : null,
        vol: at(r, 'vol') || 0, val: at(r, 'val') || 0, trades: at(r, 'trades') || 0, bp: at(r, 'bp') > 0 ? at(r, 'bp') : null, ap: at(r, 'ap') > 0 ? at(r, 'ap') : null };
      if (isAkhza(sym, name)) {
        var mat = maturity(name); if (!mat) return;
        var days = J.jd(mat) - day; if (!(days > 0)) return;
        var y = ytm(base.close, days); if (y == null) return;
        base.mat = mat; base.days = days; base.ytm = r6(y); base.simple = r6(simple(base.close, days)); base.ytmAsk = r6(ytm(base.ap, days)); base.ytmBid = r6(ytm(base.bp, days));
        akhza.push(base);
      } else if (base.close) {
        base.kind = kind(sym, name); other.push(base);
      }
    });
    akhza.sort(function (a, b) { return a.days - b.days || a.sym.localeCompare(b.sym); });
    other.sort(function (a, b) { return b.val - a.val || a.sym.localeCompare(b.sym); });
    return { v: 1, builtAt: (now || new Date()).toISOString(), src: src || 'TSETMC · ClosingPrice/GetMarketWatch', session: { date: date, jdate: jdate, hEven: ov.hEven || null, state: ov.stateFa || '' },
      face: FACE, akhza: akhza, other: other };
  }
  // straight from TSETMC's two answers (the page's own read)
  function fromTse(ovJson, mwJson, now) { return build({ ov: { 1: overview(ovJson) }, fi: { k: FIK, r: fixedIncome(mwJson) } }, now, 'TSETMC · خوانده‌شده در همین دستگاه'); }

  // one bill's daily list → [[yyyymmdd, close, ytm], …], oldest first, only days it traded and before its maturity
  function history(daily, mat) {
    var M = J.jd(mat); if (M == null) return [];
    return ((daily && daily.closingPriceDaily) || []).map(function (d) { return [n(d.dEven), n(d.pClosing), n(d.priceMax), n(d.zTotTran)]; })
      .filter(function (x) { return x[0] > 20000000 && x[1] > 0 && x[2] > 0 && (x[3] == null || x[3] > 0); })
      .sort(function (a, b) { return a[0] - b[0]; })
      .map(function (x) { var y = ytm(x[1], M - J.gd(x[0])); return y == null ? null : [x[0], x[1], r6(y)]; }).filter(Boolean);
  }
  // per day, the median yield of the bills that traded that day (only days with at least `min` bills)
  function medianSeries(H, min) {
    var by = {};
    Object.keys(H).forEach(function (k) { (H[k] || []).forEach(function (p) { (by[p[0]] = by[p[0]] || []).push(p[2]); }); });
    return Object.keys(by).map(Number).sort(function (a, b) { return a - b; }).filter(function (d) { return by[d].length >= (min || 3); }).map(function (d) {
      var s = by[d].slice().sort(function (a, b) { return a - b; }), m = s.length >> 1;
      return [d, r6(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2), s.length];
    });
  }
  // the yield of a series `back` calendar days before its newest point (the newest point on or before that day)
  function ago(S, back) {
    if (!S || !S.length) return null;
    var last = J.gd(S[S.length - 1][0]), target = last - back, v = null;
    for (var i = 0; i < S.length; i++) { var d = J.gd(S[i][0]); if (d <= target) v = S[i]; else break; }
    return v && last - J.gd(v[0]) <= back + 10 ? v : null;
  }

  return { FACE: FACE, MW: MW, OV: OV, FIRE: FIRE, FIK: FIK, norm: norm, isAkhza: isAkhza, maturity: maturity, ytm: ytm, simple: simple, kind: kind,
    overview: overview, fixedIncome: fixedIncome, build: build, fromTse: fromTse, history: history, medianSeries: medianSeries, ago: ago };
});
