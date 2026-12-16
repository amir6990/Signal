// «دیده‌بان بازار» option strategy engine: market/optstrat.js. No network.
// The fixed numbers come from Kahkeshan's strategy pages (kahkeshan.app/strategy), read on 2026-12-16 after the close:
// covered call on خودرو (price 1,078, strike 1,200, 14 days), a share covered call (strike 5,500), an ETF covered call on
// اهرم (strike 130,000) and a bull call spread (900 / 1,200). Option commissions are set to 0 where Kahkeshan's leg price is
// used as given, because its leg prices already include them.
// Usage: node tests/market/test_optstrat.mjs
import assert from 'node:assert';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const O = require(path.join(ROOT, 'market', 'optstrat.js'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };
const near = (a, b, t) => Math.abs(a - b) <= t;
const F0 = { optBuy: 0, optSell: 0 };

/* ---------- formulas reproduced from Kahkeshan rows ---------- */
const cc = O.coveredCall({ t: 'C', K: 1200, S: 1078, bid: 58, bq: 10, days: 14 }, F0);
ok(near(cc.cost, 1024.06, 0.1), 'covered call: total cost = price × (1 + buy fee) − premium (Kahkeshan 1,024.06)');
ok(near(cc.maxProfit, 169.34, 0.1) && near(cc.maxProfitPct, 0.1654, 0.0005), 'covered call: max profit = strike × (1 − 0.55%) − cost (Kahkeshan 169.34, 16.54%)');
ok(Math.ceil(cc.bep) === 1031, 'covered call: break-even = cost + 0.55% of strike, rounded up (Kahkeshan 1,031)');
ok(near(cc.monthly, 0.388, 0.002), 'covered call: monthly yield = (1 + r)^(30 / days) − 1 (Kahkeshan 38.8%)');
ok(near(cc.riskCoverage, 0.0536, 0.0005), 'covered call: risk coverage = premium ÷ cost of the share (Kahkeshan 5.36%)');
const cc2 = O.coveredCall({ t: 'C', K: 5500, S: 5400, bid: 34.37, bq: 1, days: 30 }, F0);
ok(Math.ceil(cc2.bep) === Math.ceil(cc2.cost + 30.25), 'covered call on a share: 0.55% of a 5,500 strike is 30.25');
const etf = O.coveredCall({ t: 'C', K: 130000, S: 126000, bid: 869.4, bq: 1, days: 30, etf: true }, F0);
ok(near(etf.bep - etf.cost, 65, 1e-9), 'covered call on an ETF: only the 0.05% exercise fee, no delivery tax (Kahkeshan +65 on 130,000)');
const bcs = O.bullCallSpread({ t: 'C', K: 900, S: 1078, ask: 220.28, aq: 5, days: 14 }, { t: 'C', K: 1200, S: 1078, bid: 56, bq: 3, days: 14 }, F0);
ok(near(bcs.cost, 164.28, 1e-9) && near(bcs.maxProfit, 128.67, 0.01), 'bull call spread: max profit = width − debit − 0.05% × K1 − 0.55% × K2 (Kahkeshan 128.7)');
ok(bcs.maxLoss === -bcs.cost && bcs.qty === 3, 'bull call spread: loss limited to the debit; tradable size is the smaller queue');

/* ---------- executable prices: an empty side drops the row ---------- */
const call = { ua: 'u', uaS: 'خودرو', end: '20261230', t: 'C', K: 1000, S: 1078, bid: 120, bq: 4, ask: 125, aq: 2, days: 14, oi: 100 };
const put0 = { ua: 'u', uaS: 'خودرو', end: '20261230', t: 'P', K: 1000, S: 1078, bid: 20, bq: 9, ask: 0, aq: 0, days: 14, oi: 50 };
call.pair = put0; put0.pair = call;
ok(O.conversion(call, put0) === null, 'conversion: no row when the put has no seller (Kahkeshan showed these as profitable)');
ok(O.longStraddle(call, put0) === null && O.protectivePut(put0) === null, 'straddle and protective put: no row without a put ask');
const put = Object.assign({}, put0, { ask: 30, aq: 6 }); call.pair = put; put.pair = call;
const cv = O.conversion(call, put);
ok(cv && near(cv.cost, 1078 * (1 + O.FEES.baseBuy) + 30 * (1 + O.FEES.optBuy) - 120 * (1 - O.FEES.optSell), 1e-9), 'conversion: buy share and put at the ask, sell the call at the bid, with fees');
ok(cv.qty === 4 && cv.maxProfit === 1000 * (1 - 0.0055) - cv.cost, 'conversion: worth the strike less 0.55% at expiry; size = min(call bid queue, put ask queue)');
const st = O.longStraddle(call, put);
ok(st.highBEP > 1000 && st.lowBEP < 1000 && near(st.highBEP - st.lowBEP, 2 * st.cost + 0.0005 * 1000 + 0.0055 * 1000, 1e-9), 'straddle: two break-evens around the strike');
const lc = O.longCall(call), lp = O.longPut(put);
ok(lc.unlimitedProfit && lc.maxLoss === -125 * (1 + O.FEES.optBuy) && lc.bep > 1000, 'long call: loss limited to the premium, break-even above the strike');
ok(!lp.unlimitedProfit && lp.maxProfit === 1000 * (1 - 0.0055) - 30 * (1 + O.FEES.optBuy), 'long put: profit capped at strike − delivery costs − premium');
const pp = O.protectivePut(put);
ok(pp.maxLoss <= 0 && near(pp.maxLoss, Math.min(0, 1000 * 0.9945 - pp.cost), 1e-9), 'protective put: the floor is the strike less delivery costs');
const bps = O.bearPutSpread(Object.assign({}, put, { K: 900, bid: 8, bq: 2 }), Object.assign({}, put, { K: 1000 }));
ok(bps && bps.maxProfit > 0 && bps.qty === 2, 'bear put spread: buy the higher put, sell the lower put');
ok(O.bullCallSpread(call, Object.assign({}, call, { K: 900 })) === null, 'spreads need the bought strike on the right side');

/* ---------- scanner ---------- */
const L = [call, put, Object.assign({}, call, { K: 1100, bid: 60, ask: 64, pair: null }), Object.assign({}, call, { K: 1200, bid: 0, ask: 30, bq: 0, pair: null }),
  Object.assign({}, call, { K: 1100, days: 1, pair: null })];
const R = O.scan(L);
ok(R.CoveredCall.length === 2, 'scan: covered calls only where a buyer is waiting (strike 1,200 has none; 1-day row left out)');
ok(R.BullCallSpread.length === 1 && R.BullCallSpread[0].legs[1].K === 1100, 'scan: spreads only with an executable price on both legs (no buyer for the 1,200 call)');
ok(R.Conversion.length === 1 && R.LongStraddle.length === 1, 'scan: conversion and straddle from the call / put pair');
ok(R.CoveredCall[0].monthly >= R.CoveredCall[1].monthly, 'scan: limited-profit strategies sorted by monthly yield');
ok(O.scan(L, { minQty: 5 }).CoveredCall.length === 0, 'scan: minimum tradable size filter');

/* ---------- Black-Scholes and features ---------- */
const r = 0.3, rc = Math.log(1.3), sig = 0.35, T = 30 / 365, S = 1000;
const mk = (t, K) => { const p = O.bs(t, S, K, T, rc, sig); return { ua: 'x', uaS: 'نماد', end: '20270115', t, K, S, days: 30, bid: p * 0.99, ask: p * 1.01, bq: 5, aq: 5, oi: t === 'C' ? 100 : 60, yoi: t === 'C' ? 90 : 50, val: 1e6, tr: 3 }; };
const chain = [];
[900, 1000, 1100].forEach((K) => { const c = mk('C', K), p = mk('P', K); c.pair = p; p.pair = c; chain.push(c, p); });
ok(near(O.iv('C', O.bs('C', S, 1000, T, rc, sig), S, 1000, T, rc), sig, 1e-4), 'iv: inverts Black-Scholes');
const fe = O.features(chain, r, { x: 0.3 })[0];
ok(near(fe.atmIV, sig, 0.01), 'features: at-the-money implied volatility of the nearest expiry with at least 7 days');
ok(near(fe.ivMinusHv, 0.05, 0.01) && near(fe.skew, 0, 0.02), 'features: IV − HV, and no skew when every strike has the same volatility');
ok(near(fe.pcOI, 0.6, 1e-9) && near(fe.oiChange, 480 / 420 - 1, 1e-9), 'features: put / call open interest and its change from yesterday');
ok(O.features(chain, null, {})[0].atmIV === null, 'features: no implied volatility without a rate (null, never 0)');


/* ---------- daily feature archive (scripts/market/optfeat.mjs), on rows shaped like TSETMC's option market watch ---------- */
const OF = await import(path.join(ROOT, 'scripts', 'market', 'optfeat.mjs'));
const row = (K, d) => ({ uaInsCode: 77, lval30_UA: 'نماد', pDrCotVal_UA: 1000, strikePrice: K, endDate: d === 30 ? 20270115 : 20270214, remainedDay: d, contractSize: 1000,
  insCode_C: 'c' + K + d, lVal18AFC_C: 'ض' + K, pDrCotVal_C: +(O.bs('C', 1000, K, d / 365, rc, sig)).toFixed(3), zTotTran_C: 5, qTotCap_C: 1e6, oP_C: 100, yesterdayOP_C: 90,
  pMeDem_C: O.bs('C', 1000, K, d / 365, rc, sig) * 0.99, qTitMeDem_C: 5, pMeOf_C: O.bs('C', 1000, K, d / 365, rc, sig) * 1.01, qTitMeOf_C: 5,
  insCode_P: 'p' + K + d, lVal18AFC_P: 'ط' + K, pDrCotVal_P: +(O.bs('P', 1000, K, d / 365, rc, sig)).toFixed(3), zTotTran_P: 5, qTotCap_P: 1e6, oP_P: 60, yesterdayOP_P: 50,
  pMeDem_P: O.bs('P', 1000, K, d / 365, rc, sig) * 0.99, qTitMeDem_P: 5, pMeOf_P: O.bs('P', 1000, K, d / 365, rc, sig) * 1.01, qTitMeOf_P: 5 });
const TL = OF.parseRows([900, 950, 1000, 1050, 1100].flatMap((K) => [row(K, 30), row(K, 60)]));
ok(TL.length === 20 && TL.filter((c) => c.pair).length === 20, 'optfeat: one contract per side, calls and puts paired by strike and expiry');
const pr = OF.parity(TL);
ok(pr.n === 10 && Math.abs(pr.r - r) < 0.01, 'optfeat: put-call parity gives back the 30% rate used to price the chain');
const hv = OF.hvOf(Array.from({ length: 30 }, (_, i) => 1000 * Math.exp(0.02 * (i % 2 ? 1 : -1))));
ok(Math.abs(hv - 0.04 * Math.sqrt(240) * Math.sqrt(20 / 19) / 1) < 0.05 && OF.hvOf([1, 2, 3]) === null, 'optfeat: 20-day historical volatility, null with too few days');
const rec = OF.record(20261216, TL, { 77: 0.3 });
ok(rec.rows.length === 1 && rec.rate != null && Math.abs(rec.rows[0][OF.KEYS.indexOf('atmIV')] - sig) < 0.02, 'optfeat: one row per underlying with its at-the-money IV');
let file = OF.merge(null, rec); file = OF.merge(file, Object.assign({}, rec, { date: 20261215 })); file = OF.merge(file, Object.assign({}, rec, { rows: [] }));
ok(file.days.length === 2 && file.days[0].date === 20261215 && file.days[1].rows.length === 0, 'optfeat: one record per session, oldest first, a rerun replaces the day');
ok(OF.record(20261216, TL.map((c) => Object.assign({}, c, { tr: 0 })), {}).rate === null, 'optfeat: no rate (and no IV) without enough traded parity pairs');

console.log('\n' + n + ' checks passed');
