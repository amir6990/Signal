'use strict';
/* fw/hypotheses — the hypothesis registry. A hypothesis is written BEFORE any test: what is claimed, why it should be true
   (economic mechanism), what result would refute it, and how many trials it may consume. Every experiment links to one.
   The trial budget is the guard against model accumulation: once spent, the hypothesis closes; a new idea needs a new,
   separately justified hypothesis. All trials in a hypothesis FAMILY share one multiple-testing correction (BH in the gate). */
const C = require('./core');
const F = 'hypotheses.jsonl', STATUS = ['open', 'testing', 'supported', 'rejected', 'exhausted', 'retired'];
const SOURCES = ['literature', 'lesson', 'gap', 'user', 'legacy'];
const DEFAULT_BUDGET = 6;

function register(h) {
  ['statement', 'mechanism', 'prediction', 'falsification', 'family'].forEach(k => { if (!h[k]) throw new Error('hypothesis needs ' + k); });
  if (!h.source || SOURCES.indexOf(h.source.type) < 0) throw new Error('hypothesis needs source.type in ' + SOURCES.join('|'));
  const id = h.id || 'H-' + C.hashObj([h.statement, h.family], 10), prev = get(id); if (prev) return prev;
  const rec = Object.assign({ assetClasses: [], horizons: [], trialBudget: DEFAULT_BUDGET, gapId: null }, h, { id, status: 'open', registeredAt: C.now(), rev: 1 });
  return C.append(F, rec);
}
function get(id) { return C.latest(F).find(h => h.id === id) || null; }
function list(filter) { return C.latest(F).filter(h => !filter || Object.keys(filter).every(k => h[k] === filter[k])); }
function setStatus(id, status, reason) {
  const h = get(id); if (!h) throw new Error('unknown hypothesis ' + id); if (STATUS.indexOf(status) < 0) throw new Error('bad status ' + status);
  if (!reason) throw new Error('status change needs a reason');
  return C.append(F, Object.assign({}, h, { status, statusReason: reason, statusAt: C.now(), rev: (h.rev || 1) + 1 }));
}
/* trials already charged to a hypothesis (every pre-registered experiment counts, finished or not, passed or not) */
function trials(id) { return require('./experiments').list().filter(e => e.hypothesisId === id).length; }
function budgetLeft(id) { const h = get(id); return h ? h.trialBudget - trials(id) : 0; }
module.exports = { register, get, list, setStatus, trials, budgetLeft, STATUS, SOURCES, DEFAULT_BUDGET };
