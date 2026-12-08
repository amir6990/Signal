'use strict';
/* fw/experiments — reproducible experiment records (schema v1). Two steps, two timestamps:
   preregister() writes design, benchmark, cost mode and acceptance rule BEFORE results exist;
   complete() adds results + manifest + result hash. The gate refuses records whose results predate registration.
   Results use one normalised vocabulary so every producer (hub-lab strategies, Model Lab, AMMIM, the forecasting
   harness in hub-research/d49) is graded by the same code:
     p                       one-sided OOS p-value of the primary claim (model better than benchmark)
     vsBenchmark {metric, value, p}      vsChampion {metric, diff, p, n}
     skill {val, hold}       forecast skill vs benchmark on validation and on the untouched holdout
     dsr, pbo                strategies (Deflated Sharpe, probability of backtest overfitting)
     net {none, flat, flat2, table}      mean net result per trade/day under each cost mode
     perFold [{from, to, value}]         perRegime {name: {n, value, se?}}
     risk {maxDD, benchMaxDD, sharpe, sortino, calmar}       calibration {ece}
     sample {nIndependent, trades, missedShare}
     scenario {rps, rpsClim, timing {n, hits, expected, p}, events {n, confirmed, invalidated, open}, unscorable}  */
const C = require('./core'), H = require('./hypotheses'), M = require('./manifest'), K = require('./costs');
const F = 'experiments.jsonl', VERSION = 1;
const TASKS = ['direction', 'return', 'vol', 'strategy', 'scenario'];
const USES = ['signal', 'brake', 'sizing', 'info'];   // how a production model may influence decisions
const SPLITS = ['walkforward', 'val-holdout', 'walkforward+holdout'];

function checkDesign(e) {
  const err = [];
  if (!e.hypothesisId || !H.get(e.hypothesisId)) err.push('hypothesisId must name a registered hypothesis');
  if (!e.model || !e.model.name || e.model.version == null || TASKS.indexOf(e.model.task) < 0) err.push('model{name, version, task in ' + TASKS.join('|') + '}');
  if (e.model && e.model.use && USES.indexOf(e.model.use) < 0) err.push('model.use in ' + USES.join('|'));
  if (!e.scope || !e.scope.assetClass || e.scope.horizon == null) err.push('scope{assetClass, horizon}');
  if (!e.design || SPLITS.indexOf(e.design.split) < 0) err.push('design.split in ' + SPLITS.join('|'));
  if (!e.costs || !K.MODES[e.costs.mode]) err.push('costs.mode in ' + Object.keys(K.MODES).join('|'));
  if (!e.benchmark || !e.benchmark.id) err.push('benchmark{id, description}');
  if (!e.accept || !e.accept.rule) err.push('accept{rule} (written before results)');
  return err;
}
function preregister(e) {
  const err = checkDesign(e); if (err.length) throw new Error('experiment not registrable: ' + err.join('; '));
  const id = e.id || 'X-' + C.hashObj([e.hypothesisId, e.model, e.scope, e.design], 12), prev = get(id); if (prev) return prev;
  if (!e.legacy && H.budgetLeft(e.hypothesisId) <= 0) throw new Error('trial budget of ' + e.hypothesisId + ' is spent; register a new, separately justified hypothesis');
  const h = H.get(e.hypothesisId); if (h.status === 'open') H.setStatus(h.id, 'testing', 'first experiment ' + id);
  return C.append(F, Object.assign({ schema: VERSION, parentId: null, legacy: false }, e, { id, status: 'registered', preRegisteredAt: e.preRegisteredAt || C.now(), results: null, manifest: null }));
}
function complete(id, results, manifest, opt) {
  const e = get(id); if (!e) throw new Error('unknown experiment ' + id); if (!results) throw new Error('results required');
  if (!manifest) throw new Error('manifest required (use fw/manifest.build)');
  const rec = Object.assign({}, e, { status: 'done', results, manifest, resultHash: M.resultHash(results), completedAt: (opt && opt.completedAt) || C.now() });
  return C.append(F, rec);
}
function get(id) { return C.latest(F).find(x => x.id === id) || null; }
function list(filter) { return C.latest(F).filter(x => !filter || Object.keys(filter).every(k => x[k] === filter[k])); }
/* every finished trial in the same hypothesis family (for the family-wide BH correction) */
function family(familyName) { const ids = new Set(H.list().filter(h => h.family === familyName).map(h => h.id)); return list().filter(e => ids.has(e.hypothesisId)); }
/* cell = where a model competes: asset class × (single asset or pooled) × horizon × task */
const cellOf = e => [e.scope.assetClass, e.scope.asset || '*', e.scope.horizon, e.model.task + (e.scope.target ? ':' + e.scope.target : '')].join('|');
const modelId = e => e.model.name + '@' + e.model.version + '#' + cellOf(e);   // one model version competes in exactly one cell
module.exports = { preregister, complete, get, list, family, cellOf, modelId, checkDesign, TASKS, USES, SPLITS, VERSION };
