'use strict';
/* fw/gaps — the research-gap pipeline. A material analytical gap moves through Amir's ten stages in order; each stage
   has an entry requirement so a gap cannot be "integrated" without methods reviewed, data specified, alternatives
   designed, tested and validated. A gap may also close as "no-solution" (with the alternatives tried) or be parked. */
const C = require('./core');
const F = 'gaps.jsonl';
const STAGES = ['defined', 'researched', 'data-specified', 'designed', 'developing', 'compared', 'validated', 'robustness', 'integrated', 'monitoring'];
const STAGE_FA = { defined: 'تعریف دقیق مسئله', researched: 'بررسی روش‌های علمی و حرفه‌ای', 'data-specified': 'تعیین دادهٔ لازم', designed: 'طراحی مدل‌های جایگزین', developing: 'ساخت و آزمون نامزدها', compared: 'مقایسه با مدل‌های موجود و معیار', validated: 'اعتبارسنجی خارج از نمونه و پیش‌رونده', robustness: 'پایداری در رژیم‌های بازار', integrated: 'ورود به سیستم تولید', monitoring: 'پایش عملکرد واقعی' };
/* what each stage needs before it can be entered */
const REQ = {
  defined: g => g.problem && g.evidence && g.decisionValue && g.decisionValue.basis ? null : 'problem, evidence and decisionValue{estimate,basis}',
  researched: g => (g.methods || []).filter(m => m.ref).length >= 2 ? null : 'at least 2 reviewed methods with a reference',
  'data-specified': g => (g.data || []).length && g.data.every(d => d.need && d.source && d.available != null) ? null : 'data[] with need, source, available',
  designed: g => (g.candidates || []).length >= 2 ? null : 'at least 2 alternative candidate designs',
  developing: g => (g.candidates || []).some(c => c.hypothesisId) ? null : 'a candidate linked to a registered hypothesis',
  compared: g => (g.experiments || []).length ? null : 'experiment ids comparing candidates with the current model and benchmark',
  validated: g => (g.gateReports || []).length ? null : 'a gate report for the leading candidate',
  robustness: g => g.regimeReview ? null : 'regimeReview (per-regime results and verdict)',
  integrated: g => g.productionModel ? null : 'productionModel (registry model id in production, approved by Amir)',
  monitoring: g => g.driftRef ? null : 'driftRef (drift monitor entry)'
};
function open(g) {
  const id = g.id || 'G-' + C.hashObj([g.title, g.problem], 8); if (get(id)) return get(id);
  const rec = Object.assign({ methods: [], data: [], candidates: [], experiments: [], gateReports: [] }, g, { id, stage: null, openedAt: C.now(), log: [] });
  const miss = REQ.defined(rec); if (miss) throw new Error('gap cannot be defined without ' + miss);
  rec.stage = 'defined'; rec.log = [{ at: C.now(), stage: 'defined' }]; return C.append(F, rec);
}
function get(id) { return C.latest(F).find(g => g.id === id) || null; }
function list() { return C.latest(F); }
/* add information and, optionally, move to the next stage (only one step at a time) */
function advance(id, patch, toStage) {
  const g = get(id); if (!g) throw new Error('unknown gap ' + id); const nx = Object.assign({}, g, patch || {});
  if (toStage) {
    const cur = STAGES.indexOf(g.stage), to = STAGES.indexOf(toStage);
    if (to !== cur + 1) throw new Error('gap ' + id + ' is at "' + g.stage + '"; next stage is "' + STAGES[cur + 1] + '", not "' + toStage + '"');
    const miss = REQ[toStage](nx); if (miss) throw new Error('stage "' + toStage + '" needs ' + miss);
    nx.stage = toStage; nx.log = (g.log || []).concat([{ at: C.now(), stage: toStage }]);
  }
  return C.append(F, nx);
}
function close(id, outcome, reason, alternativesTried) {
  const g = get(id); if (!g) throw new Error('unknown gap ' + id); if (['no-solution', 'parked', 'solved'].indexOf(outcome) < 0) throw new Error('outcome: no-solution|parked|solved');
  if (outcome === 'no-solution' && !(alternativesTried && alternativesTried.length)) throw new Error('no-solution needs the alternatives tried and why each was rejected');
  if (outcome === 'solved' && g.stage !== 'monitoring') throw new Error('a gap is solved only once its model is in production and monitored');
  return C.append(F, Object.assign({}, g, { closed: { outcome, reason, alternativesTried: alternativesTried || [], at: C.now() } }));
}
module.exports = { open, get, list, advance, close, STAGES, STAGE_FA, REQ };
