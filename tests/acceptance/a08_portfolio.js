/* Area 8 (pure part) — portfolio risk on holdings and the alert replay, checked against independently computed numbers.
 * Run: node tests/acceptance/a08_portfolio.js */
'use strict';
const L = require('./lib');
const R = L.recorder('a08b', 'Portfolio risk and alert replay (pure functions)');

let W = null; try { W = L.sandbox(['js/core/portfolio.js', 'js/core/posreview.js', 'js/core/palerts.js'], { Hub: {} }); } catch (e) { W = null; }
const PF = W && W.Hub && W.Hub.portfolio, PA = W && W.Hub && W.Hub.palerts;

(async () => {
  await R.check('A08.2b', 'holdings risk: weights, HHI, capital at risk, historical VaR / max drawdown equal an independent computation', () => {
    if (!PF || !PF.risk) return { status: 'FAIL', evidence: 'Hub.portfolio.risk not available' };
    // two holdings, 120 sessions of known prices
    const n = 120, d = Array.from({ length: n }, (_, i) => 20260000 + i), a = d.map((_, i) => 100 * Math.pow(1.002, i) * (1 + 0.03 * Math.sin(i / 2))), b = d.map((_, i) => 50 * Math.pow(1.001, i) * (1 + 0.02 * Math.cos(i / 3)));
    const pos = [{ key: 'a', sym: 'A', cls: 'x', qty: 10, px: a[n - 1], stop: 90 }, { key: 'b', sym: 'B', cls: 'y', qty: 40, px: b[n - 1] }], r = PF.risk(pos, { a: { d, c: a }, b: { d, c: b } }, { cash: 1000 });
    const va = 10 * a[n - 1], vb = 40 * b[n - 1], tot = va + vb + 1000;
    const path = d.map((_, i) => 10 * a[i] + 40 * b[i]).slice(-250), pnl = path.slice(1).map((v, i) => v - path[i]).sort((x, y) => x - y);
    const var95 = -pnl[Math.floor(pnl.length * 0.05)]; let pk = path[0], dd = 0; path.forEach(v => { pk = Math.max(pk, v); dd = Math.min(dd, v / pk - 1); });
    const eq = (x, y) => Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(y));
    const checks = { top1: eq(r.top1, Math.max(va, vb) / tot), hhi: eq(r.hhi, (va * va + vb * vb) / (tot * tot)), atRisk: eq(r.atRisk, 10 * (a[n - 1] - 90)), var95: eq(r.var95, var95), maxDD: eq(r.maxDD, dd), noStop: JSON.stringify(r.noStop) === '["B"]' };
    const bad = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
    return { status: bad.length ? 'FAIL' : 'PASS', metric: checks, evidence: `got top1 ${r.top1}, hhi ${r.hhi}, atRisk ${r.atRisk}, VaR95 ${r.var95} (expected ${var95}), maxDD ${r.maxDD} (expected ${dd}); mismatching: ${bad.join(', ') || 'none'}` };
  });
  await R.check('A08.2c', 'holdings risk is honest about missing history: no price history → VaR / correlation are null, not zero', () => {
    if (!PF || !PF.risk) return { status: 'FAIL', evidence: 'missing' };
    const r = PF.risk([{ key: 'a', sym: 'A', qty: 5, px: 10 }], {}, {});
    return { status: r.var95 === null && r.corr === null ? 'PASS' : 'FAIL', evidence: `var95 ${r.var95}, corr ${r.corr}` };
  });
  await R.check('A08.4', 'alert replay: a quiet price path raises nothing; a stop hit is delivered once', () => {
    if (!PF || !PF.replay || !PA) return { status: 'FAIL', evidence: 'Hub.portfolio.replay / Hub.palerts not available' };
    const T0 = Date.UTC(2026, 11, 8, 6, 0), H = 3600e3;
    const P = [{ sym: 'ONE', key: 's:ONE', qty: 10, plan: { stop: 90, tp1: 130 } }];
    const snap = (i, px) => ({ at: T0 + i * H, px: { ONE: px }, central: {}, stale: {} });
    const quiet = PF.replay(P, [snap(0, 100), snap(1, 101), snap(2, 99), snap(3, 102)]), hit = PF.replay(P, [snap(0, 100), snap(1, 89), snap(2, 88), snap(3, 88)]);
    const nq = (quiet.delivered || quiet || []).length, nh = (hit.delivered || []).filter(e => e.type === 'pos-stop').length;
    return { status: nq === 0 && nh === 1 ? 'PASS' : nq === 0 && nh >= 1 ? 'PARTIAL' : 'FAIL', metric: { quiet: nq, stopHits: nh }, evidence: `quiet path delivered ${nq}; stop breach delivered ${nh} stop alert(s) (expected exactly 1, no repeats)` };
  });
  R.save();
})();
