'use strict';
/* fw/ingest — read experiment records written by another harness (e.g. hub-research/d49/fw-records.jsonl) and grade them.
   Adapts small shape differences (top-level use → model.use), registers one hypothesis per hypothesisId in the harness's
   family, and keeps the harness's own timestamps and manifest. Records are NOT legacy: they must meet G1/G2 in full. */
const fs = require('fs'), C = require('./core'), H = require('./hypotheses'), X = require('./experiments'), R = require('./registry');
function run(file, o) {
  o = o || {}; const rows = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(JSON.parse), out = [];
  rows.forEach(r => {
    if (!H.get(r.hypothesisId)) C.append('hypotheses.jsonl', { id: r.hypothesisId, statement: r.hypothesisId + ' (' + (o.prereg || 'harness pre-registration') + ')', mechanism: 'see ' + (o.prereg || 'pre-registration'), prediction: 'see pre-registration', falsification: 'see pre-registration',
      family: o.family || r.hypothesisId.split('-')[0], source: { type: 'gap', ref: o.prereg || null }, assetClasses: [], horizons: [], trialBudget: 1000, status: 'testing', registeredAt: r.preRegisteredAt, rev: 1 });
    const e = Object.assign({}, r, { model: Object.assign({ use: r.use || 'info' }, r.model), accept: r.accept || { rule: 'as pre-registered in ' + (o.prereg || 'the harness') }, status: 'done', schema: X.VERSION, legacy: false, source: file });
    e.resultHash = require('./manifest').resultHash(e.results); C.append('experiments.jsonl', e); out.push(e.id);
  });
  // grade only after every record is in, so the family-wide BH sees all trials
  return out.map(id => o.submit ? R.submit(id).report : require('./gate').evaluate(X.get(id), { champion: R.championRec(X.cellOf(X.get(id))), save: true }));
}
module.exports = { run };
