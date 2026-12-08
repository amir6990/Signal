'use strict';
/* fw/scorecard — one evaluation grid for every producer: asset class × horizon × task × market regime.
   Regimes are causal (computed only from data before the day): trend = price above/below its 200-day average,
   volatility = 20-day vol below/above the 67th percentile of its trailing 500 days (same rule as hub-lab/wf.js).
   metrics() gives the full risk-adjusted block for a daily return series against its benchmark; grid() collects every
   finished experiment's per-regime results so weak regimes are visible per cell, with n, instead of hidden in an average. */
const C = require('./core'), X = require('./experiments');
const PPY = 245;
function regimes(close) {
  const n = close.length, out = new Array(n).fill(null), r = [0]; for (let i = 1; i < n; i++) r.push(close[i] / close[i - 1] - 1);
  const vol = new Array(n).fill(NaN); for (let i = 20; i < n; i++) { const w = r.slice(i - 19, i + 1), m = C.mean(w); vol[i] = Math.sqrt(w.reduce((s, x) => s + (x - m) ** 2, 0) / 19); }
  let s = 0; const sma = new Array(n).fill(NaN); for (let i = 0; i < n; i++) { s += close[i]; if (i >= 200) s -= close[i - 200]; if (i >= 199) sma[i] = s / 200; }
  for (let i = 1; i < n; i++) { const j = i - 1; if (!isFinite(sma[j]) || !isFinite(vol[j])) continue; let c = 0, t = 0; for (let q = Math.max(20, j - 500); q < j; q++) if (isFinite(vol[q])) { t++; if (vol[q] <= vol[j]) c++; }
    out[i] = { trend: close[j] > sma[j] ? 'up' : 'down', vol: t > 100 ? (c / t < 0.67 ? 'calm' : 'wild') : null }; }
  return out;
}
function mdd(r) { let e = 1, pk = 1, m = 0; for (const x of r) { e *= 1 + x; if (e > pk) pk = e; m = Math.min(m, e / pk - 1); } return m; }
/* r, b: daily net returns of the model and its benchmark (same dates); trades: [{ret}] net; turnover: average daily turnover */
function metrics(r, b, o) {
  o = o || {}; const n = r.length, m = C.mean(r), s = C.sd(r), dn = Math.sqrt(r.reduce((a, x) => a + (x < 0 ? x * x : 0), 0) / n), tot = r.reduce((e, x) => e * (1 + x), 1) - 1;
  const cagr = Math.pow(1 + tot, PPY / n) - 1, dd = mdd(r), ex = b ? r.map((x, i) => x - b[i]) : null, bp = ex ? C.blockP(ex, 20, 2000, 7) : null, tr = o.trades || [], w = tr.filter(t => t.ret > 0).length;
  return { n, sharpe: s > 0 ? m / s * Math.sqrt(PPY) : null, sortino: dn > 0 ? m * PPY / (dn * Math.sqrt(PPY)) : null, maxDD: dd, calmar: dd < 0 ? cagr / -dd : null, cagr,
    benchMaxDD: b ? mdd(b) : null, excess: bp ? { mean: bp.mean, p: bp.p, ci95: [bp.lo, bp.hi] } : null,
    hitRate: tr.length ? { rate: w / tr.length, ci95: C.wilson(w, tr.length), n: tr.length } : null, turnover: o.turnover == null ? null : o.turnover, costDrag: o.costDrag == null ? null : o.costDrag };
}
/* split a daily series by regime label; value = mean excess, se from the plain sd (a block-bootstrap se is better when available) */
function byRegime(ex, labels) { const g = {}; ex.forEach((x, i) => { const L = labels[i]; if (!L || !C.isF(x)) return; [L.trend, L.vol].filter(Boolean).forEach(k => { (g[k] = g[k] || []).push(x); }); });
  const out = {}; Object.keys(g).forEach(k => { const a = g[k]; out[k] = { n: a.length, value: C.mean(a), se: a.length > 1 ? C.sd(a) / Math.sqrt(a.length) : null }; }); return out; }
/* grid over every finished experiment; champion rows are flagged so the page can show "what production uses" first */
function grid(champions) {
  const champ = new Set(champions || []), rows = [];
  X.list().filter(e => e.status === 'done' && e.results).forEach(e => { const R = e.results.perRegime || {}, base = { assetClass: e.scope.assetClass, asset: e.scope.asset || null, horizon: e.scope.horizon, task: e.model.task, modelId: X.modelId(e), expId: e.id, champion: champ.has(X.modelId(e)) };
    rows.push(Object.assign({ regime: 'all', n: e.results.sample && (e.results.sample.nIndependent || e.results.sample.trades) || null, value: e.results.vsBenchmark ? e.results.vsBenchmark.value : null, p: e.results.p }, base));
    Object.keys(R).forEach(k => rows.push(Object.assign({ regime: k, n: R[k].n, value: R[k].value, se: R[k].se == null ? null : R[k].se }, base))); });
  return rows;
}
module.exports = { regimes, metrics, byRegime, grid, mdd, PPY };
