'use strict';
/* fw/drift — live versus backtest. For a production model, outcomes realised AFTER its freeze date are compared with what
   the backtest promised. Each outcome is the same per-period score the gate used, in "higher is better" form
   (net excess for a strategy, Brier/log-loss improvement over climatology for a forecast). Outcomes must not overlap
   (one per horizon, as hub/js/core/scorecard.js already does), so they are independent enough to test.
   Test: one-sided lower CUSUM (Page 1954) on standardised outcomes z = (x − μ_backtest)/σ_backtest,
     S_t = max(0, S_{t−1} − z_t − k), alarm when S_t > h.  k = 0.5 (detects a 1σ drop), h = 5 (in-control ARL ≈ 900).
   Plus a plain mean test and an execution check (realised vs expected trade frequency, Poisson).
   States: ok | watch (S > h/2 or mean significantly below) | degraded (alarm) | insufficient (n < minN). */
const C = require('./core');
const F = 'drift.jsonl', DEF = { k: 0.5, h: 5, minN: 20 };
function cusum(z, k, h) { let S = 0, max = 0, alarmAt = -1; for (let i = 0; i < z.length; i++) { S = Math.max(0, S - z[i] - k); if (S > max) max = S; if (alarmAt < 0 && S > h) alarmAt = i; } return { S, max, alarmAt }; }
/* o: {modelId, expect:{mu, sd, tradesPerYear?}, outcomes:[{date, value}], trades?, years?} */
function evaluate(o, opt) {
  const p = Object.assign({}, DEF, opt || {}), xs = (o.outcomes || []).filter(x => C.isF(x.value)), n = xs.length, mu = o.expect.mu, sd = o.expect.sd;
  if (!(sd > 0)) throw new Error('expected sd must be > 0');
  const res = { modelId: o.modelId, n, expected: mu, at: C.now(), k: p.k, h: p.h };
  if (n < p.minN) return Object.assign(res, { status: 'insufficient', why: 'only ' + n + ' independent live outcomes (need ' + p.minN + ')' });
  const z = xs.map(x => (x.value - mu) / sd), cs = cusum(z, p.k, p.h), m = C.mean(xs.map(x => x.value)), tMean = (m - mu) / (sd / Math.sqrt(n));
  let status = 'ok', why = 'live results consistent with backtest';
  if (cs.alarmAt >= 0) { status = 'degraded'; why = 'CUSUM alarm at outcome ' + (cs.alarmAt + 1) + ' (' + xs[cs.alarmAt].date + '): live results persistently below backtest'; }
  else if (cs.S > p.h / 2 || tMean < -1.96) { status = 'watch'; why = 'live results drifting below backtest (S=' + cs.S.toFixed(2) + ', t=' + tMean.toFixed(2) + ')'; }
  Object.assign(res, { status, why, meanRealised: m, tMean, S: cs.S, maxS: cs.max, alarmAt: cs.alarmAt >= 0 ? xs[cs.alarmAt].date : null });
  if (o.expect.tradesPerYear && o.trades != null && o.years > 0) {   // execution decay: are trades happening at the backtest's rate?
    const lam = o.expect.tradesPerYear * o.years, zT = (o.trades - lam) / Math.sqrt(lam); res.execution = { trades: o.trades, expected: +lam.toFixed(1), z: +zT.toFixed(2), flag: Math.abs(zT) > 3 };
    if (res.execution.flag && status === 'ok') { res.status = 'watch'; res.why = 'trade frequency differs from backtest (z=' + zT.toFixed(2) + ')'; }
  }
  return res;
}
/* evaluate, store, and (if settings allow) suspend a degraded production model */
function run(o, opt) {
  const r = evaluate(o, opt); C.append(F, Object.assign({ id: o.modelId + '@' + r.at }, r));
  const R = require('./registry'), m = R.model(o.modelId);
  if (m) { R.recordDrift(o.modelId, r); const auto = require('./costs').settings().autoDemote !== false;
    if (auto && r.status === 'degraded' && m.state === 'production') { R.demote(o.modelId, r.why, true); r.demoted = true; } }
  return r;
}
module.exports = { cusum, evaluate, run, DEF };
