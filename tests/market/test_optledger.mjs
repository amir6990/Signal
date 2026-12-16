// node tests/market/test_optledger.mjs — forward test of the option strategy scanner (scripts/market/optledger.mjs) and the
// expiry values it settles with (market/optstrat.js settle()). No network.
import assert from 'node:assert';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { picks, closeAt, settleAll, summary, update, MIN_N, MIN_EXP } from '../../scripts/market/optledger.mjs';
const require = createRequire(import.meta.url);
const X = require(path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), 'market', 'optstrat.js'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };
const near = (a, b, t) => Math.abs(a - b) <= t;
const F = X.FEES;

/* ---------- expiry values agree with the scanner's own maximum profit ---------- */
const cc = X.coveredCall({ t: 'C', K: 1200, S: 1078, bid: 58, bq: 10, days: 14 });
ok(near(X.settle('CoveredCall', [1200], 1300) - cc.cost, cc.maxProfit, 1e-9), 'covered call above the strike earns exactly the stated maximum profit');
ok(near(X.settle('CoveredCall', [1200], 1000), 1000 * (1 - F.baseSell), 1e-9), 'covered call below the strike: the share is sold at the close less fees');
const lo = { t: 'C', K: 900, S: 1078, ask: 220, aq: 5, days: 14 }, hi = { t: 'C', K: 1200, S: 1078, bid: 56, bq: 3, days: 14 }, bcs = X.bullCallSpread(lo, hi);
ok(near(X.settle('BullCallSpread', [900, 1200], 1500) - bcs.cost, bcs.maxProfit, 1e-9), 'bull spread above the upper strike earns the stated maximum profit');
ok(X.settle('BullCallSpread', [900, 1200], 800) === 0, 'bull spread below the lower strike is worth nothing');
const plo = { t: 'P', K: 900, S: 1000, bid: 20, bq: 5, days: 14 }, phi = { t: 'P', K: 1100, S: 1000, ask: 130, aq: 5, days: 14 }, bps = X.bearPutSpread(plo, phi);
ok(near(X.settle('BearPutSpread', [900, 1100], 700) - bps.cost, bps.maxProfit, 1e-9), 'bear spread below the lower strike earns the stated maximum profit');
const call = { t: 'C', K: 1000, S: 1000, bid: 60, bq: 5, days: 20 }, put = { t: 'P', K: 1000, S: 1000, ask: 20, aq: 5, days: 20 }, conv = X.conversion(call, put);
ok([500, 1000, 2000].every((st) => near(X.settle('Conversion', [1000], st) - conv.cost, conv.maxProfit, 1e-9)), 'conversion is worth the strike less fees whatever the close');
ok(X.settle('LongStraddle', [1000], 1000) === 0 && X.settle('LongStraddle', [1000], 1500) > 0 && X.settle('LongStraddle', [1000], 500) > 0, 'straddle pays only on a move either way');
ok(X.settle('LongPut', [1000], 1200) === 0 && near(X.settle('ProtectivePut', [1000], 700), 1000 * (1 - F.exercise - F.sellTax), 1e-9), 'put and protective put floor at the strike');

/* ---------- closes on the expiry day ---------- */
const ser = [[20261201, 100], [20261202, 101], [20261206, 105]];
ok(closeAt(ser, 20261204).st === 101, 'expiry on a holiday settles at the last close before it');
ok(closeAt(ser, 20261210).why === 'wait', 'expiry after the last close waits');
ok(closeAt(ser, 20261120).why === 'gone', 'expiry before the history cannot be settled');

/* ---------- picks: the top rows of each strategy, no duplicate open combination ---------- */
const mk = (ins, t, K, bid, ask) => ({ ins, s: ins, ua: 'U1', uaS: 'پایه', S: 1000, K, end: '20261230', days: 14, t, bid, ask, bq: 5, aq: 5, tr: 4, last: (bid + ask) / 2 });
const L = [mk('c9', 'C', 900, 110, 115), mk('c10', 'C', 1000, 40, 45), mk('c11', 'C', 1100, 12, 15), mk('p10', 'P', 1000, 30, 34)];
L[1].pair = L[3]; L[3].pair = L[1];
const P = picks(20261216, L, []);
ok(P.length > 0 && P.every((e) => e.cost > 0 && e.d === 20261216 && e.ins.length >= 1), 'entries carry the cost and legs at the time of the pick');
ok(Object.keys(X.META).every((k) => P.filter((e) => e.k === k).length <= 3), 'at most three entries per strategy per session');
ok(picks(20261217, L, P).length === 0, 'a combination already open is not entered again');

/* ---------- settlement and the verdict ---------- */
const s1 = settleAll(P, { U1: [[20261229, 1000], [20261230, 1150], [20261231, 1160]] }, 20261231);
ok(s1.open.length === 0 && s1.done.length === P.length && s1.done.every((x) => typeof x.r === 'number' && x.ST === 1150), 'all positions settle at the expiry-day close');
ok(settleAll(P, { U1: [[20261229, 1000]] }, 20261229).open.length === P.length, 'nothing settles before expiry');
const mkS = (k, end, r) => ({ k, end, r, mp: 0.05 });
const good = [], bad = [];
for (let e = 0; e < MIN_EXP; e++) for (let i = 0; i < 12; i++) { good.push(mkS('Conversion', '2027010' + e, 0.02)); bad.push(mkS('LongCall', '2027010' + e, i % 3 ? -0.5 : 0.3)); }
const sm = summary(good.concat(bad));
ok(sm.Conversion.n >= MIN_N && sm.Conversion.status === 'passed', 'a strategy with a positive record over enough expiries passes');
ok(sm.LongCall.status === 'failed', 'a strategy that loses after fees fails');
ok(summary(good.slice(0, 10)).Conversion.status === 'testing', 'too few positions stays under test');

/* ---------- a whole session ---------- */
const f1 = update(null, 20261216, L, {}), f2 = update(f1, 20261216, L, {});
ok(f1.open.length === P.length && f2.open.length === P.length, 'a re-run of the same session replaces its entries, not adds to them');
const f3 = update(f1, 20261231, [], { U1: [[20261230, 1150], [20261231, 1160]] });
ok(f3.open.length === 0 && f3.settled.length === P.length && f3.stats.Conversion.status === 'testing', 'next session after expiry: settled and still under test');

console.log(`all ${n} option-ledger checks passed`);
