/* دیده‌بان بازار · option strategy engine (pure functions, no DOM, no network).
 * Used by market/options.js (#/opt/scan) in the browser and by scripts/market/optfeat.mjs in Node.
 *
 * Eight strategies, with the metric names of the strategy pages of Kahkeshan (kahkeshan.app/strategy, by Ramand Tech), so the
 * two can be compared row by row. The fee model and every formula below were checked against Kahkeshan's own numbers on
 * 2026-12-16 (see docs/options-strategies.md); the differences from Kahkeshan are deliberate and listed there:
 *   1. Prices are executable: a leg we buy is priced at the best ask, a leg we sell at the best bid. A row with an empty
 *      side on any leg is left out (Kahkeshan showed conversions with a zero put ask as profitable).
 *   2. Every row carries the number of contracts that can be traded at those prices (the smallest queue among its legs).
 *   3. Fees are parameters with the source of each value; the option commission is not confirmed and is marked so.
 * Everything here is at expiry, European exercise, per share; multiply by the contract size for one contract.
 * Nothing here is a trade call. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OptStrat = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Fee rates (fractions). baseBuy and the exercise costs were fitted to Kahkeshan's covered-call, bull-spread and conversion
   * rows (7 of 7 break-even prices reproduced). optBuy / optSell: Kahkeshan applies a commission to option legs but its leg
   * prices could not be reproduced, so the rate below is an assumption to replace with the broker's schedule. */
  var FEES = {
    baseBuy: 0.003712,     // buying the underlying share (fitted)
    optBuy: 0.00103,       // buying an option (assumed, not confirmed)
    optSell: 0.00103,      // selling an option (assumed, not confirmed)
    exercise: 0.0005,      // exercise / settlement fee, on the strike, each side (fitted)
    sellTax: 0.005,        // tax on delivering shares at exercise, on the strike (fitted); 0 for ETFs
    etfSellTax: 0,
    baseSell: 0.0088       // selling the underlying in the market at expiry, commission and 0.5% tax (assumed; used only when settling the forward test)
  };
  var SOURCES = {
    baseBuy: 'fitted to Kahkeshan rows, 2026-12-16', optBuy: 'assumed', optSell: 'assumed',
    exercise: 'fitted to Kahkeshan rows, 2026-12-16', sellTax: 'fitted to Kahkeshan rows, 2026-12-16', baseSell: 'assumed'
  };
  function fees(o) { var f = {}, k; for (k in FEES) f[k] = FEES[k]; if (o) for (k in o) if (o[k] != null) f[k] = o[k]; return f; }

  function pos(x) { return typeof x === 'number' && isFinite(x) && x > 0; }
  function yr(r, days, base) { return pos(days) && r > -1 ? Math.min(100, Math.pow(1 + r, base / days) - 1) : null; }

  /* ---------- Black-Scholes (European, no dividend), the same model as market/options.js ---------- */
  function N(x) { var t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989422804014327 * Math.exp(-x * x / 2), p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return x > 0 ? 1 - p : p; }
  function bs(t, S, K, T, r, v) {
    if (!(S > 0 && K > 0 && T > 0 && v > 0)) return t === 'C' ? Math.max(S - K, 0) : Math.max(K - S, 0);
    var sq = Math.sqrt(T), d1 = (Math.log(S / K) + (r + v * v / 2) * T) / (v * sq), d2 = d1 - v * sq, df = Math.exp(-r * T);
    return t === 'C' ? S * N(d1) - K * df * N(d2) : K * df * N(-d2) - S * N(-d1);
  }
  function iv(t, price, S, K, T, r) {
    if (!(price > 0 && S > 0 && K > 0 && T > 0) || r == null) return null;
    var lo = t === 'C' ? Math.max(S - K * Math.exp(-r * T), 0) : Math.max(K * Math.exp(-r * T) - S, 0);
    if (price <= lo + 1e-9 || bs(t, S, K, T, r, 6) < price) return null;
    var a = 0.001, c = 6;
    for (var i = 0; i < 80; i++) { var m = (a + c) / 2; if (bs(t, S, K, T, r, m) > price) c = m; else a = m; }
    return (a + c) / 2;
  }

  /* ---------- legs ---------- */
  // c: one contract as built by market/options.js: { t:'C'|'P', K, bid, bq, ask, aq, S, days, size, etf? }
  function buyOpt(c, f) { return pos(c && c.ask) ? c.ask * (1 + f.optBuy) : null; }
  function sellOpt(c, f) { return pos(c && c.bid) ? c.bid * (1 - f.optSell) : null; }
  function buyBase(c, f) { var p = pos(c.uaAsk) ? c.uaAsk : c.S; return pos(p) ? p * (1 + f.baseBuy) : null; }
  function tax(c, f) { return c.etf ? f.etfSellTax : f.sellTax; }
  function q(list) { var m = null; list.forEach(function (x) { var v = pos(x) ? x : 0; m = m == null ? v : Math.min(m, v); }); return m || 0; }

  /* ---------- the eight strategies; each returns null when a leg has no executable price ---------- */
  // 1. covered call: buy the share, sell a call. Market: bullish or neutral.
  function coveredCall(c, f) {
    f = fees(f); var A = buyBase(c, f), P = sellOpt(c, f); if (A == null || P == null) return null;
    var cost = A - P, payK = c.K * (1 - f.exercise - tax(c, f)), mp = payK - cost; if (!(cost > 0)) return null;
    var bep = cost + (f.exercise + tax(c, f)) * c.K, r = mp / cost;
    return { key: 'CoveredCall', legs: [c], cost: cost, bep: bep, maxProfit: mp, maxProfitPct: r, maxLoss: -cost, unlimitedProfit: false, unlimitedLoss: false,
      ytm: yr(r, c.days, 365), monthly: yr(r, c.days, 30), riskCoverage: P / A, bepDiffPct: bep / c.S - 1, qty: q([c.bq]) };
  }
  // 2. long call. Market: bullish.
  function longCall(c, f) {
    f = fees(f); var P = buyOpt(c, f); if (P == null) return null;
    var bep = c.K * (1 + f.exercise) + P;
    return { key: 'LongCall', legs: [c], cost: P, bep: bep, maxProfit: null, maxProfitPct: null, maxLoss: -P, unlimitedProfit: true, unlimitedLoss: false,
      bepDiffPct: bep / c.S - 1, leverage: c.S / P, qty: q([c.aq]) };
  }
  // 3. long put. Market: bearish. The holder delivers shares at the strike, so the delivery tax applies.
  function longPut(c, f) {
    f = fees(f); var P = buyOpt(c, f); if (P == null) return null;
    var payK = c.K * (1 - f.exercise - tax(c, f)), bep = payK - P, mp = payK - P;
    return { key: 'LongPut', legs: [c], cost: P, bep: bep, maxProfit: mp, maxProfitPct: mp / P, maxLoss: -P, unlimitedProfit: false, unlimitedLoss: false,
      bepDiffPct: bep / c.S - 1, leverage: c.S / P, qty: q([c.aq]) };
  }
  // 4. protective put: buy the share and a put. Market: bullish with a floor.
  function protectivePut(c, f) {
    f = fees(f); var A = buyBase(c, f), P = buyOpt(c, f); if (A == null || P == null) return null;
    var cost = A + P, floor = c.K * (1 - f.exercise - tax(c, f)), ml = floor - cost;
    return { key: 'ProtectivePut', legs: [c], cost: cost, bep: cost, maxProfit: null, maxProfitPct: null, maxLoss: Math.min(0, ml), maxLossPct: Math.min(0, ml) / cost,
      unlimitedProfit: true, unlimitedLoss: false, bepDiffPct: cost / c.S - 1, insuredPct: floor / cost, qty: q([c.aq]) };
  }
  // 5. bull call spread: buy the lower-strike call, sell the higher-strike call (same expiry). Market: bullish.
  function bullCallSpread(lo, hi, f) {
    f = fees(f); if (!(hi.K > lo.K)) return null; var B = buyOpt(lo, f), Sx = sellOpt(hi, f); if (B == null || Sx == null) return null;
    var D = B - Sx; if (!(D > 0)) return null;
    var fe = f.exercise * lo.K + (f.exercise + tax(hi, f)) * hi.K, mp = hi.K - lo.K - D - fe, r = mp / D, bep = lo.K * (1 + f.exercise) + D;
    return { key: 'BullCallSpread', legs: [lo, hi], cost: D, bep: bep, maxProfit: mp, maxProfitPct: r, maxLoss: -D, unlimitedProfit: false, unlimitedLoss: false,
      ytm: yr(r, lo.days, 365), monthly: yr(r, lo.days, 30), bepDiffPct: bep / lo.S - 1, qty: q([lo.aq, hi.bq]) };
  }
  // 6. bear put spread: buy the higher-strike put, sell the lower-strike put. Market: bearish.
  function bearPutSpread(lo, hi, f) {
    f = fees(f); if (!(hi.K > lo.K)) return null; var B = buyOpt(hi, f), Sx = sellOpt(lo, f); if (B == null || Sx == null) return null;
    var D = B - Sx; if (!(D > 0)) return null;
    var fe = (f.exercise + tax(hi, f)) * hi.K + f.exercise * lo.K, mp = hi.K - lo.K - D - fe, r = mp / D, bep = hi.K * (1 - f.exercise - tax(hi, f)) - D;
    return { key: 'BearPutSpread', legs: [lo, hi], cost: D, bep: bep, maxProfit: mp, maxProfitPct: r, maxLoss: -D, unlimitedProfit: false, unlimitedLoss: false,
      ytm: yr(r, hi.days, 365), monthly: yr(r, hi.days, 30), bepDiffPct: bep / hi.S - 1, qty: q([hi.aq, lo.bq]) };
  }
  // 7. long straddle: buy a call and a put at the same strike. Market: a large move either way.
  function longStraddle(call, put, f) {
    f = fees(f); var C = buyOpt(call, f), P = buyOpt(put, f); if (C == null || P == null) return null;
    var D = C + P, hiB = call.K * (1 + f.exercise) + D, loB = put.K * (1 - f.exercise - tax(put, f)) - D;
    return { key: 'LongStraddle', legs: [call, put], cost: D, lowBEP: loB, highBEP: hiB, bep: null, maxProfit: null, maxLoss: -D, unlimitedProfit: true, unlimitedLoss: false,
      bepGapPct: (hiB - loB) / call.S, moveNeeded: Math.min(hiB / call.S - 1, 1 - loB / call.S), qty: q([call.aq, put.aq]) };
  }
  // 8. conversion: buy the share, buy a put and sell a call at one strike. Worth the strike at expiry whatever the price.
  function conversion(call, put, f) {
    f = fees(f); var A = buyBase(call, f), P = buyOpt(put, f), C = sellOpt(call, f); if (A == null || P == null || C == null) return null;
    var cost = A + P - C; if (!(cost > 0)) return null;
    var payK = call.K * (1 - f.exercise - tax(call, f)), mp = payK - cost, r = mp / cost;
    return { key: 'Conversion', legs: [call, put], cost: cost, bep: null, maxProfit: mp, maxProfitPct: r, maxLoss: Math.min(0, mp), unlimitedProfit: false, unlimitedLoss: false,
      ytm: yr(r, call.days, 365), monthly: yr(r, call.days, 30), qty: q([call.bq, put.aq]) };
  }

  var META = {
    CoveredCall: { fa: 'خرید سهم و فروش اختیار خرید (پوشش‌دار)', mkt: ['bull', 'neutral'], sort: 'monthly' },
    LongCall: { fa: 'خرید اختیار خرید', mkt: ['bull'], sort: 'bepDiffPct' },
    LongPut: { fa: 'خرید اختیار فروش', mkt: ['bear'], sort: 'bepDiffPctNeg' },
    ProtectivePut: { fa: 'خرید سهم و خرید اختیار فروش (بیمه)', mkt: ['bull'], sort: 'insuredPct' },
    BullCallSpread: { fa: 'اسپرد صعودی با اختیار خرید', mkt: ['bull'], sort: 'monthly' },
    BearPutSpread: { fa: 'اسپرد نزولی با اختیار فروش', mkt: ['bear'], sort: 'monthly' },
    LongStraddle: { fa: 'استرادل خرید', mkt: ['move'], sort: 'moveNeeded' },
    Conversion: { fa: 'کانورژن (بازده قفل‌شده)', mkt: ['bull', 'bear', 'neutral', 'move'], sort: 'monthly' }
  };

  /* ---------- scanner over a whole option list ---------- */
  // L: contracts as built by market/options.js (each with ua, end, K, t and, when both exist, pair = the other type at the same strike).
  // o: { fees, minDays (default 3), minQty (default 1), keys (strategy names), maxPerKey (default 400) }
  // what to do with each leg of a row, in order: 'base' is the underlying share, a number is the index in row.legs
  var STEPS = {
    CoveredCall: [['base', 'buy'], [0, 'sell']], LongCall: [[0, 'buy']], LongPut: [[0, 'buy']], ProtectivePut: [['base', 'buy'], [0, 'buy']],
    BullCallSpread: [[0, 'buy'], [1, 'sell']], BearPutSpread: [[1, 'buy'], [0, 'sell']], LongStraddle: [[0, 'buy'], [1, 'buy']], Conversion: [['base', 'buy'], [1, 'buy'], [0, 'sell']]
  };
  function scan(L, o) {
    o = o || {}; var f = fees(o.fees), minDays = o.minDays == null ? 3 : o.minDays, minQty = o.minQty == null ? 1 : o.minQty, want = o.keys || Object.keys(META), out = {};
    want.forEach(function (k) { out[k] = []; });
    var live = L.filter(function (c) { return c.days >= minDays && pos(c.S) && pos(c.K); });
    var push = function (r) { if (r && out[r.key] && r.qty >= minQty) out[r.key].push(r); };
    var groups = {};
    live.forEach(function (c) {
      if (out.CoveredCall && c.t === 'C') push(coveredCall(c, f));
      if (out.LongCall && c.t === 'C') push(longCall(c, f));
      if (out.LongPut && c.t === 'P') push(longPut(c, f));
      if (out.ProtectivePut && c.t === 'P') push(protectivePut(c, f));
      if (c.t === 'C' && c.pair) { if (out.LongStraddle) push(longStraddle(c, c.pair, f)); if (out.Conversion) push(conversion(c, c.pair, f)); }
      var g = c.ua + '|' + c.end + '|' + c.t; (groups[g] = groups[g] || []).push(c);
    });
    Object.keys(groups).forEach(function (g) {
      var A = groups[g].slice().sort(function (a, b) { return a.K - b.K; });
      for (var i = 0; i < A.length; i++) for (var j = i + 1; j < A.length; j++) {
        if (A[i].t === 'C' && out.BullCallSpread) push(bullCallSpread(A[i], A[j], f));
        if (A[i].t === 'P' && out.BearPutSpread) push(bearPutSpread(A[i], A[j], f));
      }
    });
    Object.keys(out).forEach(function (k) {
      var s = META[k].sort, v = function (r) { return s === 'bepDiffPctNeg' ? -r.bepDiffPct : r[s]; };
      var asc = s === 'bepDiffPct' || s === 'moveNeeded';
      out[k].sort(function (a, b) { var x = v(a), y = v(b); if (x == null) return 1; if (y == null) return -1; return asc ? x - y : y - x; });
      if (out[k].length > (o.maxPerKey || 400)) out[k].length = o.maxPerKey || 400;
    });
    return out;
  }

  /* ---------- model features for one day (one row per underlying) ---------- */
  // Inputs: L as above; r = annual simple rate (e.g. the put-call parity rate of the day); hv = { ua: annualised historical volatility }.
  // Each feature needs real quotes; when a feature cannot be measured it is null, never 0.
  function features(L, r, hv, o) {
    o = o || {}; var f = fees(o.fees), rc = r == null ? null : Math.log(1 + r), U = {};
    L.forEach(function (c) { if (pos(c.S) && pos(c.K) && c.days > 0) (U[c.ua] = U[c.ua] || []).push(c); });
    var mid = function (c) { return pos(c.bid) && pos(c.ask) && c.ask >= c.bid ? (c.bid + c.ask) / 2 : (c.tr > 0 && pos(c.last) ? c.last : null); };
    var ivAt = function (c) { var p = mid(c); return p == null || rc == null ? null : iv(c.t, p, c.S, c.K, c.days / 365, rc); };
    var near = function (A, t, m) { var C = A.filter(function (c) { return c.t === t; }); if (!C.length) return null; var S = C[0].S; return C.reduce(function (a, c) { return Math.abs(c.K / S - m) < Math.abs(a.K / S - m) ? c : a; }); };
    return Object.keys(U).map(function (ua) {
      var A = U[ua], S = A[0].S, ends = {};
      A.forEach(function (c) { ends[c.end] = c.days; });
      var e = Object.keys(ends).filter(function (k) { return ends[k] >= (o.minDays || 7); }).sort(function (a, b) { return ends[a] - ends[b]; })[0];
      var E = e ? A.filter(function (c) { return c.end === e; }) : [];
      var aC = near(E, 'C', 1), aP = near(E, 'P', 1), ivC = aC && Math.abs(aC.K / S - 1) < 0.1 ? ivAt(aC) : null, ivP = aP && Math.abs(aP.K / S - 1) < 0.1 ? ivAt(aP) : null;
      var atm = ivC != null && ivP != null ? (ivC + ivP) / 2 : ivC != null ? ivC : ivP;
      var oC = near(E, 'C', 1.1), oP = near(E, 'P', 0.9), sk = null;
      if (oC && oP && Math.abs(oC.K / S - 1.1) < 0.05 && Math.abs(oP.K / S - 0.9) < 0.05) { var a = ivAt(oP), b = ivAt(oC); sk = a != null && b != null ? a - b : null; }
      var sum = function (t, k) { return A.filter(function (c) { return c.t === t; }).reduce(function (s, c) { return s + (pos(c[k]) ? c[k] : 0); }, 0); };
      var oiC = sum('C', 'oi'), oiP = sum('P', 'oi'), vC = sum('C', 'val'), vP = sum('P', 'val'), yo = sum('C', 'yoi') + sum('P', 'yoi');
      var conv = A.filter(function (c) { return c.t === 'C' && c.pair && c.days >= 3; }).map(function (c) { return conversion(c, c.pair, f); }).filter(function (x) { return x && x.qty > 0; });
      var cc = A.filter(function (c) { return c.t === 'C' && c.days >= 3 && Math.abs(c.K / S - 1) < 0.1; }).map(function (c) { return coveredCall(c, f); }).filter(function (x) { return x && x.qty > 0; });
      var h = hv && pos(hv[ua]) ? hv[ua] : null;
      return {
        ua: ua, sym: A[0].uaS || '', S: S, expiry: e || null, days: e ? ends[e] : null, contracts: A.length,
        atmIV: atm, hv: h, ivMinusHv: atm != null && h != null ? atm - h : null, skew: sk,
        oiCall: oiC, oiPut: oiP, pcOI: oiC > 0 ? oiP / oiC : null, pcVal: vC > 0 ? vP / vC : null, oiChange: yo > 0 ? (oiC + oiP) / yo - 1 : null,
        convYield: conv.length ? Math.max.apply(null, conv.map(function (x) { return x.ytm; })) : null,
        ccMonthly: cc.length ? Math.max.apply(null, cc.map(function (x) { return x.monthly; })) : null
      };
    });
  }


  /* ---------- value at expiry, for the forward test (scripts/market/optledger.mjs) ---------- */
  // What one unit of the strategy is worth per share on the expiry day, net of fees, if the underlying closes at ST: options in the
  // money are exercised (physical delivery), shares held are sold in the market, nothing is rolled. K = strikes in leg order as the
  // strategy builds them (spreads: [lower, higher]). Realised return = settle(...) / cost − 1.
  function settle(key, K, ST, f, etf) {
    f = fees(f); if (!pos(ST)) return null; var ex = f.exercise, tx = etf ? f.etfSellTax : f.sellTax, sell = ST * (1 - f.baseSell), buy = ST * (1 + f.baseBuy);
    var callX = function (k) { return Math.max(0, sell - k * (1 + ex)); }, putX = function (k) { return Math.max(0, k * (1 - ex - tx) - buy); };
    switch (key) {
      case 'CoveredCall': return ST >= K[0] ? K[0] * (1 - ex - tx) : sell;
      case 'LongCall': return callX(K[0]);
      case 'LongPut': return putX(K[0]);
      case 'ProtectivePut': return Math.max(sell, K[0] * (1 - ex - tx));
      case 'BullCallSpread': return ST >= K[1] ? K[1] * (1 - ex - tx) - K[0] * (1 + ex) : callX(K[0]);
      case 'BearPutSpread': return ST <= K[0] ? K[1] * (1 - ex - tx) - K[0] * (1 + ex) : putX(K[1]);
      case 'LongStraddle': return callX(K[0]) + putX(K[0]);
      case 'Conversion': return K[0] * (1 - ex - tx);
    }
    return null;
  }

  return { FEES: FEES, SOURCES: SOURCES, META: META, STEPS: STEPS, fees: fees, N: N, bs: bs, iv: iv, settle: settle,
    coveredCall: coveredCall, longCall: longCall, longPut: longPut, protectivePut: protectivePut,
    bullCallSpread: bullCallSpread, bearPutSpread: bearPutSpread, longStraddle: longStraddle, conversion: conversion,
    scan: scan, features: features };
}));
