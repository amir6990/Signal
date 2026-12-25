// fillFromDaily (scripts/market/live.mjs): a relay read made while the market is closed finds every instrument with 0 trades
// (on 1405/10/01, a national shutdown, the overview even named that closed day as its session). The daily rows in the same
// relay file give the last day that traded, so the home page shows it instead of staying on an old session. No network.
import assert from 'node:assert';
import { fillFromDaily, MWK } from '../../scripts/market/live.mjs';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };
const CLOSED = 20261222, LAST = 20261221, K = ['date', 'open', 'high', 'low', 'close', 'last', 'yclose', 'vol', 'val', 'trades'];
const row = (ins, trades) => { const r = MWK.map(() => null); r[0] = ins; r[1] = 'n' + ins; r[3] = 100; r[4] = 100; r[5] = 100; r[9] = 0; r[10] = 0; r[11] = trades; r[15] = 99; r[16] = 5; r[20] = 7; r[21] = 8; return r; };
const mk = (trades) => ({ src: 'altis-relay', ov: { 1: { date: CLOSED, hEven: 71051, val: 0, vol: 0, trades: 0 }, 2: { date: CLOSED, val: 0 } }, mw: { k: MWK, r: Array.from({ length: 150 }, (_, i) => row(String(1000 + i), trades)) }, ct: { r: [] }, day: { x: [[900, 1]] } });
const px = {}; for (let i = 0; i < 150; i++) px[String(1000 + i)] = [[20261220, 90, 95, 88, 92, 93, 91, 10, 1000, 3], [LAST, 92, 99, 91, 97, 98, 92, 500, 48500, 40]];
px['1005'] = [[20261220, 90, 95, 88, 92, 93, 91, 10, 1000, 3]];   // a name that did not trade on the last day stays as it was
const A = mk(0), f = fillFromDaily(A, { k: K, px });
const r1 = A.mw.r[1], r5 = A.mw.r[5];
ok(f === 149 && A.ov[1].date === LAST && A.ov[2].date === LAST && A.fromDaily.session === LAST && A.fromDaily.readOn === CLOSED, 'closed market: the session shown is the last day that traded (149 names from its daily rows), not the closed day');
ok(r1[4] === 97 && r1[3] === 98 && r1[5] === 92 && r1[6] === 92 && r1[7] === 99 && r1[8] === 91 && r1[9] === 500 && r1[10] === 48500 && r1[11] === 40, 'close, last, yesterday, open, high, low, volume, value and trades come from that day\'s row');
ok(r1[15] === null && r1[16] === null && r1[20] === 0 && A.ct === null && A.ov[1].val === null && !Object.keys(A.day).length, 'the closed day\'s order book, client types, zero totals and index lines are dropped');
ok(r5[11] === 0 && r5[4] === 100, 'a name without a row of that day is left as it was');
const B = mk(25); ok(fillFromDaily(B, { k: K, px }) === 0 && B.ov[1].date === CLOSED && B.mw.r[1][11] === 25, 'a watch that has trades is not touched');
ok(fillFromDaily(mk(0), {}) === 0, 'a relay file without daily rows changes nothing');
const few = { '1000': px['1000'] }; ok(fillFromDaily(mk(0), { k: K, px: few }) === 0, 'a day with daily rows for fewer than 100 names is not taken as a session');
console.log('\nlive fill: ' + n + ' checks passed');
