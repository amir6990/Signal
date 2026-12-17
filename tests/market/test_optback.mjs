// node tests/market/test_optback.mjs — historical walk-forward test of the option strategy scanner (scripts/market/optback.mjs)
// and how its verdict combines with the forward record (scripts/market/optledger.mjs combine). No network.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spreadOf, load, chainAt, replay, verdicts, run, MIN_EXP_BACK } from '../../scripts/market/optback.mjs';
import { combine, summary, update, MIN_N } from '../../scripts/market/optledger.mjs';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const X = require(path.join(ROOT, 'market', 'optstrat.js'));
const J = require(path.join(ROOT, 'market', 'jcal.js'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };

/* ---------- the spread used to model quotes ---------- */
ok(spreadOf([]).h === 0.05 && spreadOf([[10, 11]]).why, 'too few quotes: the default half-spread, with the reason');
const many = Array.from({ length: 41 }, (_, i) => [100, 100 + 2 * (i + 1)]);   // half-spreads (ask − bid)/(ask + bid); median i=20 → 42/242
ok(Math.abs(spreadOf(many).h - 42 / 242) < 1e-5, 'median half-spread of the market watch');
ok(spreadOf(Array.from({ length: 30 }, () => [100, 100.2])).h === 0.02, 'a very tight market watch is floored at 2%');
ok(spreadOf(Array.from({ length: 30 }, () => [10, 30])).h === 0.25, 'a very wide market watch is capped at 25%');

/* ---------- a synthetic history: one underlying, eight monthly expiries, four strikes, calls and puts ---------- */
const g0 = J.gd(20260101), dates = Array.from({ length: 260 }, (_, i) => J.toG(g0 + i));
const S = (i) => Math.round(1000 * (1 + 0.15 * Math.sin(i / 23)));             // up and down, so strategies win and lose
const ends = Array.from({ length: 8 }, (_, e) => dates[30 * e + 29]);
const ck = ['ins', 'ua', 'uaS', 's', 't', 'K', 'end', 'size', 'live', 'src'], c = [], h = {};
let id = 20000;
for (const [e, end] of ends.entries()) for (const K of [900, 1000, 1100, 1200]) for (const t of ['C', 'P']) {
  const ins = String(++id), rows = [];
  for (let i = 0; i < dates.length && dates[i] <= end + 3; i++) {
    if (i < 30 * e - 25) continue;                                                // a contract trades for about two months
    const iv = t === 'C' ? Math.max(0, S(i) - K) : Math.max(0, K - S(i)), tv = Math.max(2, (J.gd(end) - J.gd(dates[i])) * 1.2);
    rows.push([dates[i], Math.round(iv + tv) + 1, Math.round(iv + tv), i % 7 === 3 ? 0 : 5, 10 + (i % 5)]);   // some days with no trade
  }
  c.push([ins, 'U1', 'پایه', (t === 'C' ? 'ضپایه' : 'طپایه') + (e * 10 + K / 100), t, K, end, 1000, e === 7 ? 1 : 0, e === 2 ? 'old' : 'cdn']);
  h[ins] = rows;
}
c.push(['29999', 'U1', 'پایه', 'بی‌سابقه', 'C', 1000, ends[7], 1000, 1, 'cdn']);    // a contract with no rows
const ua = { U1: dates.map((d, i) => [d, S(i), S(i) + 1]) };
const sp = Array.from({ length: 50 }, () => [100, 110]);                       // half-spread 10/210
const B = { v: 1, kind: 'optback', by: 'altis', app: '1.0.21', at: '2026-12-17T20:00:00Z', session: 20261217, ck, c, hk: ['date', 'last', 'close', 'trades', 'vol'], h, uk: ['date', 'close', 'last'], ua, sp, search: {}, check: { contracts: 3, rows: 40, same: 40 } };

/* ---------- reading the file ---------- */
const T = load(B);
ok(T.C.length === 64 && !T.C.some((x) => x.ins === '29999'), 'contracts with no traded day are dropped');
ok(T.C.every((x) => [...T.H[x.ins].keys()].every((d) => d < x.end)), 'rows on or after the expiry are dropped');
ok([...T.H['20001'].values()].every((q) => q.p > 0) && !T.H['20001'].has(dates[3]), 'only days with trades are kept, at the closing price');
assert.throws(() => load({ kind: 'relay' }), /option-history/); n++; console.log('PASS a file of another kind is refused');

/* ---------- one past session's chain ---------- */
const d = dates[40], L = chainAt(d, T, 0.05);
ok(L.length > 0 && L.every((x) => x.end > d && x.days === J.gd(x.end) - J.gd(d)), 'chain holds only contracts not yet expired, with calendar days to expiry');
ok(L.every((x) => Math.abs(x.ask / x.last - 1.05) < 1e-4 && Math.abs(x.bid / x.last - 0.95) < 1e-4 && x.S === S(40)), 'quotes are modelled around the close; the underlying is that day\'s close');
ok(L.filter((x) => x.t === 'C').every((x) => !x.pair || (x.pair.t === 'P' && x.pair.K === x.K && x.pair.end === x.end)), 'a call is paired with the put of the same strike and expiry');
ok(chainAt(dates[3], T, 0.05).length === 0, 'a day with no trade in any contract gives an empty chain');

/* ---------- the replay ---------- */
const R0 = replay(T, 0.05), R2 = replay(T, 0.10);
ok(R0.settled.length > 0 && R0.settled.every((x) => x.d < +x.end), 'every position was entered before its expiry');
const close = new Map(ua.U1.map((x) => [x[0], x[1]]));
ok(R0.settled.every((x) => x.ST === close.get(+x.end)), 'every position settles at the underlying close on its expiry day');
ok(R0.settled.every((x) => Object.keys(X.META).includes(x.k)), 'only the eight scanner strategies are booked');
const byK = (R, k) => R.settled.filter((x) => x.k === k);
ok(Object.keys(X.META).every((k) => !byK(R0, k).length || byK(R2, k).length === 0 ||
  byK(R2, k).reduce((s, x) => s + x.r, 0) / byK(R2, k).length <= byK(R0, k).reduce((s, x) => s + x.r, 0) / byK(R0, k).length + 1e-9), 'a wider spread never improves a strategy\'s mean');
// no hindsight: changing the underlying after a date leaves every entry made before it unchanged
const B2 = JSON.parse(JSON.stringify(B)); B2.ua.U1 = B2.ua.U1.map((x, i) => (i > 150 ? [x[0], x[1] * 2, x[2] * 2] : x));
const E1 = replay(load(B), 0.05).settled.concat(replay(load(B), 0.05).open).filter((x) => x.d <= dates[120]).map((x) => x.k + x.ins.join() + x.d).sort();
const E2 = replay(load(B2), 0.05).settled.concat(replay(load(B2), 0.05).open).filter((x) => x.d <= dates[120]).map((x) => x.k + x.ins.join() + x.d).sort();
ok(E1.length > 0 && E1.join() === E2.join(), 'entries do not depend on prices after their date');

/* ---------- the verdict ---------- */
const mk = (k, i, r) => ({ k, d: 20260101 + i, end: String(20260200 + (i % 6)), r, mp: 0.05 });
const set = (k, f) => Array.from({ length: 36 }, (_, i) => mk(k, i, f(i)));
const V = verdicts({ settled: set('Conversion', () => 0.02).concat(set('LongCall', (i) => (i < 18 ? -0.1 : 0.3)), set('LongPut', () => 0.01)) },
  { settled: set('Conversion', () => 0.01).concat(set('LongCall', () => 0.1), set('LongPut', () => -0.01)) });
ok(V.Conversion.verdict === 'passed' && V.Conversion.n === 36 && V.Conversion.expiries === 6, 'positive over 6 expiries, under stress and in both halves: passed');
ok(V.LongCall.status === 'passed' && V.LongCall.verdict === 'failed' && /halves/.test(V.LongCall.why), 'a record made only in the second half fails');
ok(V.LongPut.verdict === 'failed' && /doubled/.test(V.LongPut.why), 'a record that turns negative with twice the spread fails');
ok(V.CoveredCall.verdict === 'testing' && /fewer than 30/.test(V.CoveredCall.why), 'no positions: still under test, with the reason');
const few = verdicts({ settled: Array.from({ length: 40 }, (_, i) => ({ k: 'Conversion', d: 20260101 + i, end: String(20260200 + (i % 3)), r: 0.02 })) }, { settled: [] });
ok(few.Conversion.verdict === 'testing' && MIN_EXP_BACK === 6, 'three expiry dates are not enough for the historical test');

/* ---------- combined with the forward record ---------- */
const live0 = summary([]), back = { stats: V };
const C1 = combine(live0, back);
ok(C1.Conversion.status === 'passed' && C1.Conversion.by === 'back' && C1.Conversion.n === 36 && C1.Conversion.live.n === 0, 'passed on history while the forward record is young: passed, with the historical numbers');
ok(C1.LongCall.status === 'failed' && C1.LongPut.status === 'failed' && C1.CoveredCall.status === 'testing', 'failed on history: failed; untested: under test');
const badLive = Array.from({ length: MIN_N }, (_, i) => ({ k: 'Conversion', end: String(20270100 + (i % 3)), r: -0.05 }));
ok(combine(summary(badLive), back).Conversion.status === 'failed' && combine(summary(badLive), back).Conversion.by === 'live', 'a failed forward record overrides a passed history');
ok(combine(live0, null).Conversion.status === 'testing', 'with no history the forward record alone decides');
const f1 = update({ open: [], settled: [], lost: 0, back }, 20261218, [], {});
ok(f1.back === back && f1.stats.Conversion.status === 'passed', 'each forward session keeps the historical verdict');

/* ---------- the whole test, and the command line ---------- */
const out = run(B);
ok(out.report.coverage.contracts === 64 && out.report.coverage.expired === 56 && out.report.coverage.bySource.old === 8, 'coverage counts contracts, expired ones and the source of each');
ok(Math.abs(out.report.spread.h - 10 / 210) < 1e-5 && out.report.coverage.check.same === 40, 'the spread and the source comparison are reported');
ok(Object.keys(X.META).every((k) => out.back.stats[k] && ['passed', 'failed', 'testing'].includes(out.back.stats[k].verdict)), 'a verdict for each of the eight strategies');
ok(out.report.trades.every((x) => x.d < +x.end), 'the trades listed were entered before expiry');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'optback-')), gz = path.join(tmp, 'optback-20261217-x.json.gz');
fs.writeFileSync(gz, zlib.gzipSync(JSON.stringify(B)));
const led0 = update(null, 20261217, [], {}); fs.writeFileSync(path.join(tmp, 'led.json'), JSON.stringify(led0));
execFileSync(process.execPath, [path.join(ROOT, 'scripts/market/optback.mjs'), gz, '--out', path.join(tmp, 'ob.json'), '--ledger', path.join(tmp, 'led.json')], { stdio: 'pipe' });
const ob = JSON.parse(fs.readFileSync(path.join(tmp, 'ob.json'), 'utf8')), led = JSON.parse(fs.readFileSync(path.join(tmp, 'led.json'), 'utf8'));
ok(ob.kind === 'optback' && led.back && led.back.contracts === 64 && led.asOf === 20261217 && Object.keys(led.stats).length === 8, 'the command writes the report and the historical part of the ledger, keeping the forward record');
fs.rmSync(tmp, { recursive: true, force: true });

console.log(n + ' passed');
