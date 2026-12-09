// node tests/forecast/test_scenario.js — pure checks of Hub.scenario (no page): range order, grading, coverage on simulated data, schema validator.
const S = require('../../hub/js/core/scenario.js'); let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.error('FAIL', m); } else console.log('ok  ', m); };
let seed = 11; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
const mk = n => { const c = [100]; for (let i = 1; i < n; i++) c.push(c[i - 1] * Math.exp(0.01 * gauss())); return c; };
const dates = n => { const o = []; let d = new Date(Date.UTC(2020, 0, 1)); while (o.length < n) { d = new Date(d.getTime() + 864e5); o.push(+d.toISOString().slice(0, 10).replace(/-/g, '')); } return o; };
const c = mk(3000), d = dates(3000), hz = 5, hist = c.map((x, i) => ({ d: d[i], c: x }));
// walk forward: forecast at every 7th session from 1500, grade against history
const fc = []; for (let t = 1500; t < 2900; t += 7) { const cc = c.slice(0, t + 1), Q = S.poolQuantiles([cc.slice(0, cc.length - hz)], hz), R = S.range(cc, hz, Q); fc.push({ id: 'x|' + t, asset: 'x', cls: 'gold', h: hz, asOf: d[t], expires: d[t] + 30, px: R.px, range: { p80: R.p80, p95: R.p95 } }); }
ok(fc.every(f => f.range.p95[0] < f.range.p80[0] && f.range.p80[0] < f.px && f.px < f.range.p80[1] && f.range.p80[1] < f.range.p95[1]), 'range ordering');
const g = S.grade(fc, { x: hist }, d[2999]); ok(g.length === fc.length, 'all forecasts due and graded (' + g.length + ')');
const sm = S.summarise(fc, g)['gold|h5']; ok(Math.abs(sm.cov95 - 0.95) < 0.04 && Math.abs(sm.cov80 - 0.80) < 0.05, 'coverage on simulated iid data ≈ nominal (' + sm.cov95.toFixed(3) + ', ' + sm.cov80.toFixed(3) + ')');
ok(S.grade([fc[fc.length - 1]], { x: hist.slice(0, 2894) }, d[2999]).length === 0, 'not graded before h sessions exist');
ok(S.gradeOne(fc[0], hist.map(r => Object.assign({}, r, { d: r.d + 0.5 })), d[2999]).why === 'asOf-not-in-history', 'asOf must be in history');
const good = { schema: 1, month: '2026-12', forecasts: [Object.assign({ model: 'm', status: 'unscorable', scen: { base: { p: null }, bull: { p: null }, bear: { p: null }, tail: { p: null } }, confirm: ['c'], invalid: ['i'] }, fc[0])], outcomes: [] };
ok(S.validate(good).length === 0, 'valid shard accepted ' + JSON.stringify(S.validate(good)));
const bad = JSON.parse(JSON.stringify(good)); bad.forecasts[0].scen.base.p = 0.5; ok(S.validate(bad).indexOf('f0:p-partial') >= 0, 'partial probabilities rejected');
bad.forecasts[0].scen = { base: { p: 0.4 }, bull: { p: 0.3 }, bear: { p: 0.2 }, tail: { p: 0.2 } }; ok(S.validate(bad).indexOf('f0:p-sum') >= 0, 'probabilities must sum to 1');
const b2 = JSON.parse(JSON.stringify(good)); delete b2.forecasts[0].expires; b2.forecasts[0].invalid = []; const v = S.validate(b2); ok(v.indexOf('f0:expires') >= 0 && v.indexOf('f0:invalid') >= 0, 'expiry and invalidation required');
const corr = S.correction([].concat(Array(300).fill(0).map((_, i) => 100 + i * 0.1), Array(60).fill(0).map((_, i) => 130 - i * 0.5), [101, 103, 105, 106]), 40); ok(corr.inCorr && corr.pNewLow > 0 && corr.pNewLow < 1, 'correction state returns a probability');
const rf = { range: { p80: [95, 105], p95: [90, 110] } }; ok(S.state(100, rf) === 'base' && S.state(107, rf) === 'bull' && S.state(93, rf) === 'bear' && S.state(111, rf) === 'tail' && S.state(NaN, rf) === null, 'scenario state follows the published range');
process.exit(fail ? 1 : 0);
