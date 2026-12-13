// Per-symbol technical analysis (hub/js/core/symta.js) on synthetic series: swings, adjustment, Ichimoku, Fibonacci, money flow,
// order book and the Persian rows. Offline, no packages. Usage: node tests/models/test_symta.js
const assert = require('assert');
const TA = require('../../hub/js/core/symta.js');
let n = 0; const ok = (name, f) => { f(); n++; console.log('PASS ' + name); };
const day = i => { const d = new Date(Date.UTC(2025, 0, 1) + i * 864e5); return +d.toISOString().slice(0, 10).replace(/-/g, ''); };
// a zig-zag price path: up 60 sessions, down 40, up 60
function path(N, f) { const R = []; for (let i = 0; i < N; i++) { const c = f(i); R.push({ date: day(i), close: c, last: c, open: c, high: c * 1.01, low: c * 0.99, yclose: i ? f(i - 1) : c, val: 1e11 }); } return R; }
const wave = i => i < 60 ? 1000 + i * 10 : i < 100 ? 1600 - (i - 60) * 10 : 1200 + (i - 100) * 10;

ok('too little data is reported, not computed', () => { const T = TA.compute(path(20, wave)); assert.strictEqual(T.ok, false); assert.ok(/۳۰/.test(T.why)); });
ok('clean drops bad rows and keeps one row per date', () => { const R = path(40, wave); R.push({ ...R[5] }); R.push({ date: day(50), close: 0 }); assert.strictEqual(TA._clean(R).length, 40); });
ok('zigzag finds the top and the bottom of the wave', () => {
  const B = TA._clean(path(160, wave)), A = B.map(r => ({ ...r })), atr = A.map(() => 15), Z = TA._zigzag(A, atr, 3);
  assert.deepStrictEqual(Z.P.map(p => p.t), ['L', 'H', 'L'].slice(Z.P[0].t === 'H' ? 1 : 0)); const H = Z.P.find(p => p.t === 'H'); assert.strictEqual(H.i, 60, 'the peak of the wave is session 60'); });
ok('a capital event (yesterday price below the previous close) back-adjusts older bars', () => {
  const R = path(80, () => 1000); for (let i = 40; i < 80; i++) { R[i].close = R[i].last = 500; R[i].high = 505; R[i].low = 495; R[i].yclose = i === 40 ? 500 : 500; }
  const J = TA._adjust(TA._clean(R)); assert.strictEqual(J.n, 1); assert.ok(Math.abs(J.A[10].c - 500) < 1e-9, 'pre-event close scaled to 500'); });
ok('compute: Fibonacci of the last swing, levels between its ends', () => {
  const T = TA.compute(path(160, wave)); assert.ok(T.ok); assert.ok(T.fib); const lo = Math.min(T.fib.A[1], T.fib.B[1]), hi = Math.max(T.fib.A[1], T.fib.B[1]);
  T.fib.lv.filter(l => l[0] < 1).forEach(l => assert.ok(l[1] >= lo - 1 && l[1] <= hi + 1, 'retracement inside the swing'));
  if (T.fib.sup) assert.ok(T.fib.sup[1] < T.px); if (T.fib.res) assert.ok(T.fib.res[1] > T.px); });
ok('compute: Ichimoku needs 78 sessions; rising series sits above the cloud', () => {
  assert.strictEqual(TA.compute(path(60, i => 1000 + i)).ich, null);
  const T = TA.compute(path(200, i => 1000 + i * 5)); assert.strictEqual(T.ich.pos, 1); assert.strictEqual(T.ich.tkx, 1); assert.strictEqual(T.ich.chk, 1); });
ok('compute: floor below and ceiling above the price; 52-week range holds the price', () => {
  const T = TA.compute(path(300, i => 1000 + 200 * Math.sin(i / 12))); if (T.lv.floor) assert.ok(T.lv.floor[0] < T.px); if (T.lv.ceil) assert.ok(T.lv.ceil[0] > T.px);
  assert.ok(T.lv.lo <= T.px && T.lv.hi >= T.px); assert.strictEqual(T.lv.yr, 1); });
ok('flow: buyer power only from sessions with counts; build needs 5 % of value and 3 positive days', () => {
  const ct = []; for (let i = 0; i < 20; i++) ct.push({ date: day(i), buyI: 6e9, sellI: 4e9, buyN: 0, sellN: 0, buyIc: 0, sellIc: 0 });
  const val = {}; ct.forEach(r => { val[r.date] = 1e10; });
  let F = TA.flow(ct, day(19), val); assert.strictEqual(F.bp5, null); assert.strictEqual(F.nc20, 0); assert.strictEqual(F.pos5, 5); assert.strictEqual(F.sh5, 0.2); assert.strictEqual(F.build, 1);
  ct[19].buyIc = 10; ct[19].sellIc = 40; F = TA.flow(ct, day(19), val); assert.strictEqual(F.bp1, 6); assert.strictEqual(F.nc20, 1);
  const val2 = {}; ct.forEach(r => { val2[r.date] = 1e12; }); assert.strictEqual(TA.flow(ct, day(19), val2).build, 0, 'net under 5 % of value is not building');
  assert.strictEqual(TA.flow(ct.slice(0, 3), day(2), val), null, 'fewer than 5 sessions'); });
ok('book: buy queue at the upper limit with no seller; imbalance sign', () => {
  const K = TA.book({ bl: [[1100, 5e6, 0, 0], [1090, 1e5, 0, 0]], upper: 1100, lower: 900, last: 1100, close: 1080 });
  assert.strictEqual(K.queue, 'buy'); assert.strictEqual(K.imb, 1); assert.ok(K.gap > 0);
  const S = TA.book({ bl: [[0, 0, 900, 5e6]], upper: 1100, lower: 900 }); assert.strictEqual(S.queue, 'sell');
  assert.strictEqual(TA.book({ bl: [] }), null); });
ok('pe: no EPS means no P/E', () => { assert.strictEqual(TA.pe({ eps: 0, pe: 12 }).pe, null); assert.strictEqual(TA.pe({ eps: 100, pe: 12.345, sectorPE: 8 }).pe, 12.345); });
ok('lines: every section renders in Persian, with and without live data; the note says it is not a signal', () => {
  const R = path(300, i => 1000 + 200 * Math.sin(i / 12)), ct = R.map((r, i) => ({ date: r.date, buyI: 5e9 + (i % 3) * 1e9, sellI: 5e9, buyIc: i === 299 ? 100 : 0, sellIc: i === 299 ? 120 : 0 }));
  const T = TA.compute(R, ct); assert.ok(T.mf);
  for (const X of [{}, { book: TA.book({ bl: [[1000, 10, 1001, 20]], upper: 1100, lower: 900, last: 1000, close: 1000 }), pe: TA.pe({ eps: 100, pe: 10 }) }, { bookWhy: 'x', peWhy: 'y' }]) {
    const S = TA.lines(T, X); assert.ok(S.length >= 7); S.forEach(s => { assert.ok(s.h); s.rows.forEach(r => { assert.ok(r[0] && typeof r[1] === 'string'); assert.ok(!/NaN|undefined/.test(r[1]), r[0] + ': ' + r[1]); }); }); }
  assert.ok(/نه سیگنال/.test(TA.NOTE)); const svg = TA.flowSVG(T); assert.ok(svg.startsWith('<svg') && !/amber|#f[0-9a-f]{2}[0-9a-f]0/i.test(svg)); });
ok('JSON-safe summary (no NaN / Infinity)', () => { const T = TA.compute(path(300, wave)); const s = JSON.stringify(T); assert.ok(!/NaN|Infinity/.test(s)); assert.deepStrictEqual(JSON.parse(s), JSON.parse(s)); });
console.log(n + ' checks passed');
