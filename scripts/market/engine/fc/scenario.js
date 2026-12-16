/* Altis engine copy of hub/js/core/scenario.js (Hub.scenario) — directive 49/50: calibrated forecast ranges, distance-to-low probability, and PURE grading.
 * No DOM, no store, no network: usable from the page, the cloud job and node tests.
 * Evidence (hub-research/d49, d50): filtered-historical-simulation (FHS) ranges are calibrated for gold, FX and TEDPIX at 5 and 20 sessions
 * (95% -> 94-96%, 80% -> 79-81%, both halves); not for stocks or 60 sessions. The barrier probability is exploratory (post-hoc benchmark).
 * No direction probability is produced: no direction model is validated, so p stays null and status 'unscorable' for scenario probabilities. */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  var isF = function (x) { return typeof x === 'number' && isFinite(x); };
  var QS = [0.025, 0.10, 0.90, 0.975];
  var SCHEMA = 1;
  var CALIBRATED = { gold: [5, 20], fx: [5, 20], index: [5, 20] };         // class -> horizons that passed G1
  function ewma(c) { var n = c.length, ew = new Array(n).fill(NaN); if (n < 62) return ew; var s = 0, k; for (k = 1; k <= 60; k++) { var x = Math.log(c[k] / c[k - 1]); s += (isF(x) && Math.abs(x) <= 0.5 ? x * x : 0); } ew[60] = s / 60;
    for (var t = 61; t < n; t++) { var r = Math.log(c[t] / c[t - 1]); r = isF(r) && Math.abs(r) <= 0.5 ? r : 0; ew[t] = 0.94 * ew[t - 1] + 0.06 * r * r; } return ew; }
  function quant(sorted, p) { return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))))]; }
  /* standardised h-return samples z_t = log(c[t+h]/c[t]) / sqrt(h*ewma[t]) for one series (only t with t+h <= last) */
  function zs(c, h) { var ew = ewma(c), out = []; for (var t = 60; t + h < c.length; t++) { var z = Math.log(c[t + h] / c[t]) / Math.sqrt(h * ew[t] + 1e-12); if (isF(z)) out.push(z); } return out; }
  /* pooled quantiles from a list of series (arrays of closes) */
  function poolQuantiles(seriesList, h) { var all = []; seriesList.forEach(function (c) { all = all.concat(zs(c, h)); }); if (all.length < 500) return null; all.sort(function (a, b) { return a - b; }); var q = {}; QS.forEach(function (p) { q[p] = quant(all, p); }); return { q: q, n: all.length }; }
  /* range for one series now: prices for the 80% and 95% intervals h sessions ahead */
  function range(c, h, Q) { var ew = ewma(c), t = c.length - 1, s = Math.sqrt(h * ew[t] + 1e-12), px = c[t]; if (!Q || !isF(s)) return null;
    var f = function (p) { return Math.round(px * Math.exp(Q.q[p] * s) * 1e6) / 1e6; }; return { px: px, scale: s, p95: [f(0.025), f(0.975)], p80: [f(0.10), f(0.90)] }; }
  function normCdf(z) { var t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2), p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; }
  /* correction state and chance of a new low within H sessions: driftless-barrier approximation, distance to the trough in 20-day volatility units */
  function correction(c, H) { H = H || 40; var n = c.length; if (n < 260) return null; var pk = 0, tr = 1e99, pki = 0;
    for (var t = 0; t < n; t++) { if (c[t] >= pk) { pk = c[t]; pki = t; tr = c[t]; } if (c[t] < tr) tr = c[t]; }
    var dd = 1 - c[n - 1] / pk; if (dd < 0.10) return { inCorr: false, dd: dd };
    var s2 = 0; for (var k = n - 20; k < n; k++) { var x = Math.log(c[k] / c[k - 1]); s2 += x * x; } var sd = Math.sqrt(s2 / 20), b = c[n - 1] / tr - 1;
    var out = { inCorr: true, dd: dd, trough: tr, sinceTop: n - 1 - pki, bounce: b, pNewLow: null };
    if (b >= Math.max(0.05, sd * Math.sqrt(20)) && sd > 0) out.pNewLow = Math.min(0.999, Math.max(0.001, 2 * (1 - normCdf(Math.log(1 + b) / (sd * Math.sqrt(H))))));
    out.H = H; return out; }
  /* GRADING (pure). forecast = ledger record (see schema); hist = [{d: yyyymmdd, c: close}, ...] ascending; asOf = yyyymmdd "today".
   * Returns null while not due, else {due:true, outcome:{...}}. A forecast is due once h sessions after its asOf exist in hist and asOf <= today. */
  function gradeOne(f, hist, today) {
    if (!f || !hist || !hist.length) return null; var i0 = -1; for (var i = hist.length - 1; i >= 0; i--) if (hist[i].d <= f.asOf) { i0 = i; break; }
    if (i0 < 0 || hist[i0].d !== f.asOf) return { due: false, why: 'asOf-not-in-history' };
    if (i0 + f.h >= hist.length || hist[i0 + f.h].d > today) return { due: false };
    var end = hist[i0 + f.h], y = Math.log(end.c / f.px), o = { endDate: end.d, endPx: end.c, ret: y, in80: end.c >= f.range.p80[0] && end.c <= f.range.p80[1] ? 1 : 0, in95: end.c >= f.range.p95[0] && end.c <= f.range.p95[1] ? 1 : 0 };
    var lo = Math.log(f.range.p80[0] / f.px), hi = Math.log(f.range.p80[1] / f.px); o.side = y < lo ? 'below80' : y > hi ? 'above80' : 'inside80';
    var pin = 0, qs = [[f.range.p95[0], 0.025], [f.range.p80[0], 0.10], [f.range.p80[1], 0.90], [f.range.p95[1], 0.975]]; qs.forEach(function (q) { pin += (end.c - q[0]) * (q[1] - (end.c < q[0] ? 1 : 0)); }); o.pinballRel = pin / 4 / f.px;
    if (f.newLow && isF(f.newLow.trough)) { var j, hit = 0, last = Math.min(hist.length - 1, i0 + f.newLow.H); if (i0 + f.newLow.H >= hist.length) o.newLow = { pending: true }; else { for (j = i0 + 1; j <= last; j++) if (hist[j].c < f.newLow.trough) { hit = 1; break; } o.newLow = { hit: hit, p: f.newLow.p, brier: isF(f.newLow.p) ? (f.newLow.p - hit) * (f.newLow.p - hit) : null }; } }
    return { due: true, outcome: o }; }
  function grade(forecasts, histByAsset, today) { var res = []; (forecasts || []).forEach(function (f) { var g = gradeOne(f, histByAsset[f.asset], today); if (g && g.due) res.push({ id: f.id, outcome: g.outcome }); }); return res; }
  /* summary of graded forecasts: coverage, pinball, per class x horizon */
  function summarise(forecasts, outcomes) { var byId = {}; forecasts.forEach(function (f) { byId[f.id] = f; }); var g = {};
    outcomes.forEach(function (r) { var f = byId[r.id]; if (!f) return; var k = f.cls + '|h' + f.h, q = g[k] = g[k] || { n: 0, in80: 0, in95: 0, pin: 0 }; q.n++; q.in80 += r.outcome.in80; q.in95 += r.outcome.in95; q.pin += r.outcome.pinballRel; });
    Object.keys(g).forEach(function (k) { var q = g[k]; q.cov80 = q.in80 / q.n; q.cov95 = q.in95 / q.n; q.pinball = q.pin / q.n; delete q.in80; delete q.in95; delete q.pin; }); return g; }
  /* schema check for a ledger shard: {schema, month, forecasts:[...], outcomes:[{id,outcome}]}; returns list of problems ([] = valid) */
  function validate(shard) { var P = [], ids = {}; if (!shard || shard.schema !== SCHEMA) return ['schema']; if (!Array.isArray(shard.forecasts)) return ['forecasts']; if (!Array.isArray(shard.outcomes)) P.push('outcomes');
    shard.forecasts.forEach(function (f, i) { var w = 'f' + i + ':'; if (!f.id || ids[f.id]) P.push(w + 'id'); ids[f.id] = 1; ['asset', 'cls', 'model'].forEach(function (k) { if (!f[k]) P.push(w + k); }); if (!isF(f.h) || f.h <= 0) P.push(w + 'h'); if (!isF(f.asOf)) P.push(w + 'asOf'); if (!isF(f.expires)) P.push(w + 'expires'); if (!isF(f.px) || !(f.px > 0)) P.push(w + 'px');
      var r = f.range; if (!r || !r.p80 || !r.p95 || !(r.p95[0] < r.p80[0] && r.p80[0] < f.px && f.px < r.p80[1] && r.p80[1] < r.p95[1])) P.push(w + 'range-order');
      if (!f.scen || ['base', 'bull', 'bear', 'tail'].some(function (k) { return !(k in f.scen); })) P.push(w + 'scen'); else { var ps = ['base', 'bull', 'bear', 'tail'].map(function (k) { return f.scen[k] && f.scen[k].p; }), nn = ps.filter(isF).length;
        if (nn && nn !== 4) P.push(w + 'p-partial'); else if (nn === 4 && Math.abs(ps.reduce(function (a, b) { return a + b; }, 0) - 1) > 0.001) P.push(w + 'p-sum'); else if (!nn && f.status !== 'unscorable') P.push(w + 'status'); }
      if (!f.trigger && !(f.confirm && f.confirm.length)) P.push(w + 'confirm'); if (!f.invalid || !f.invalid.length) P.push(w + 'invalid'); });
    (shard.outcomes || []).forEach(function (o, i) { if (!ids[o.id]) P.push('o' + i + ':orphan'); }); return P; }
  /* where a close sits against an earlier published range: inside 80% base, above bull, below bear, outside 95% tail */
  function state(px, f) { var r = f && f.range; if (!r || !isFinite(px)) return null; return px > r.p95[1] || px < r.p95[0] ? 'tail' : px > r.p80[1] ? 'bull' : px < r.p80[0] ? 'bear' : 'base'; }
  Hub.scenario = { state: state, SCHEMA: SCHEMA, CALIBRATED: CALIBRATED, QS: QS, ewma: ewma, zs: zs, poolQuantiles: poolQuantiles, range: range, correction: correction, gradeOne: gradeOne, grade: grade, summarise: summarise, validate: validate };
  if (typeof module !== 'undefined' && module.exports) module.exports = Hub.scenario;
})(typeof window !== 'undefined' ? window : globalThis);
