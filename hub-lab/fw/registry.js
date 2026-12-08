'use strict';
/* fw/registry — champion / challenger lifecycle per cell, as an append-only event log (registry.jsonl).
   States: rejected | insufficient | validated | held (challenger budget full) | shadow | awaiting-approval | production |
           fallback (previous champion, kept for one-step rollback) | suspended | retired
   Rules enforced here:
   - a model reaches production ONLY through approve(), which needs a named approver and evidence (Amir's message),
     a current "promotable" gate report, and a report computed against the champion that is in place now;
   - per cell at most MAX_CHALLENGERS models wait in validated / shadow / awaiting-approval;
   - demotion (drift alarm) is allowed automatically; it never promotes anything in its place (the cell falls back to
     no model = brakes only); rollback to the fallback is a separate, logged, human action.
   exportPublic() writes the one file production may read (hub/data/model-registry.json). */
const path = require('path'), C = require('./core'), X = require('./experiments'), G = require('./gate');
const F = 'registry.jsonl', MAX_CHALLENGERS = 2;
const WAITING = ['validated', 'shadow', 'awaiting-approval'];
const ev = o => C.append(F, Object.assign({ id: 'E-' + C.hashObj([o, C.now(), Math.random()], 12), at: C.now() }, o));

function state() {
  const models = {}, cells = {};
  C.readLines(F).forEach(e => {
    const m = models[e.modelId] = models[e.modelId] || { modelId: e.modelId, cell: e.cell, expId: e.expId, state: null, history: [] };
    if (e.expId) m.expId = e.expId; m.history.push({ at: e.at, type: e.type, to: e.to, by: e.by || null, reason: e.reason || null });
    if (e.to) m.state = e.to; if (e.reportId) m.reportId = e.reportId; if (e.verdict) m.verdict = e.verdict; if (e.failed) m.failed = e.failed;
    if (e.type === 'approve' || e.type === 'legacy-production') { m.approvedBy = e.by; m.approvedAt = e.at; m.evidence = e.evidence || null; m.legacy = e.type === 'legacy-production'; if (e.type === 'approve' && m.legacyImport) m.reproPending = true; }
    if (e.type === 'legacy-production') m.legacyImport = true;
    if (e.type === 'drift') m.drift = e.drift;
  });
  Object.values(models).forEach(m => { const c = cells[m.cell] = cells[m.cell] || { cell: m.cell, champion: null, fallback: null, challengers: [], other: [] };
    if (m.state === 'production') c.champion = m.modelId; else if (m.state === 'fallback') c.fallback = m.modelId; else if (WAITING.indexOf(m.state) >= 0) c.challengers.push(m.modelId); else c.other.push(m.modelId); });
  return { models, cells };
}
const model = id => state().models[id] || null;
function championRec(cell) { const S = state(), c = S.cells[cell], m = c && c.champion && S.models[c.champion]; return m ? X.get(m.expId) : null; }
function need(m, states, act) { if (!m) throw new Error('unknown model'); if (states.indexOf(m.state) < 0) throw new Error(act + ' needs state ' + states.join('|') + '; ' + m.modelId + ' is ' + m.state); }

/* run the gate against the current champion and record the outcome */
function submit(expId, opt) {
  const e = X.get(expId); if (!e) throw new Error('unknown experiment ' + expId); const cell = X.cellOf(e), id = X.modelId(e);
  const cur = model(id); if (cur && ['production', 'fallback'].indexOf(cur.state) >= 0) throw new Error(id + ' is already ' + cur.state + '; submit a new version instead');
  const champ = championRec(cell), rep = G.evaluate(e, { champion: champ, thresholds: opt && opt.thresholds });
  let to = rep.verdict === 'promotable' ? 'validated' : rep.verdict === 'reject' ? 'rejected' : 'insufficient';
  if (to === 'validated') { const c = state().cells[cell]; if (c && c.challengers.filter(x => x !== id).length >= MAX_CHALLENGERS) to = 'held'; }
  ev({ type: 'submit', modelId: id, expId, cell, to, verdict: rep.verdict, failed: rep.failed.concat(rep.insufficient), reportId: rep.id, reason: to === 'held' ? 'challenger budget full (' + MAX_CHALLENGERS + ')' : null });
  return { modelId: id, state: to, report: rep };
}
function startShadow(id) { const m = model(id); need(m, ['validated'], 'shadow'); return ev({ type: 'shadow', modelId: id, cell: m.cell, to: 'shadow' }); }
function requestApproval(id) {
  const m = model(id); need(m, ['validated', 'shadow'], 'request approval');
  const e = X.get(m.expId); if (e.legacy) throw new Error(id + ' is a legacy import: re-run it under a fw runner (reproducible manifest, verifiable pre-registration) before it can be approved');
  const champ = championRec(m.cell), rep = G.evaluate(e, { champion: champ });   // re-check against today's champion
  if (rep.verdict !== 'promotable') { ev({ type: 'recheck', modelId: id, cell: m.cell, to: rep.verdict === 'reject' ? 'rejected' : 'insufficient', reportId: rep.id, failed: rep.failed }); throw new Error('re-check failed: ' + rep.failed.concat(rep.insufficient).join(', ')); }
  return ev({ type: 'request-approval', modelId: id, cell: m.cell, to: 'awaiting-approval', reportId: rep.id });
}
function approve(id, a) {
  if (!a || !a.by || !a.evidence) throw new Error('approval needs {by, evidence} — the approver and a link to their message');
  const m = model(id); need(m, ['awaiting-approval'], 'approve');
  const rep = G.reports(m.expId).filter(r => r.id === m.reportId)[0]; if (!rep || rep.verdict !== 'promotable') throw new Error('no promotable gate report on file');
  const champ = championRec(m.cell); if ((champ ? X.modelId(champ) : null) !== rep.champion) throw new Error('champion changed since the gate report; request approval again');
  const S = state(), c = S.cells[m.cell];
  if (c && c.fallback) ev({ type: 'retire', modelId: c.fallback, cell: m.cell, to: 'retired', reason: 'replaced as fallback by ' + c.champion });
  if (c && c.champion) ev({ type: 'step-down', modelId: c.champion, cell: m.cell, to: 'fallback', reason: 'replaced by ' + id });
  return ev({ type: 'approve', modelId: id, cell: m.cell, to: 'production', by: a.by, evidence: a.evidence, reportId: rep.id });
}
function reject(id, reason, by) { const m = model(id); need(m, WAITING.concat(['held', 'insufficient']), 'reject'); return ev({ type: 'reject', modelId: id, cell: m.cell, to: 'rejected', reason, by: by || null }); }
function demote(id, reason, auto) { const m = model(id); need(m, ['production'], 'demote'); return ev({ type: 'demote', modelId: id, cell: m.cell, to: 'suspended', reason, by: auto ? 'auto (drift monitor)' : null }); }
function rollback(cell, a) {
  if (!a || !a.by || !a.reason) throw new Error('rollback needs {by, reason}');
  const c = state().cells[cell]; if (!c || !c.fallback) throw new Error('no fallback in ' + cell);
  if (c.champion) ev({ type: 'rollback-out', modelId: c.champion, cell, to: 'retired', reason: 'rolled back: ' + a.reason, by: a.by });
  return ev({ type: 'rollback-in', modelId: c.fallback, cell, to: 'production', reason: a.reason, by: a.by });
}
function retire(id, reason) { const m = model(id); if (!m) throw new Error('unknown model'); if (m.state === 'production') throw new Error('demote or roll back a production model before retiring it'); return ev({ type: 'retire', modelId: id, cell: m.cell, to: 'retired', reason }); }
/* models that production uses today but that were approved by their own module, not by this gate */
function legacyProduction(expId, note) { const e = X.get(expId), id = X.modelId(e); return ev({ type: 'legacy-production', modelId: id, expId, cell: X.cellOf(e), to: 'production', by: 'legacy (approved by its own module before the framework)', evidence: note }); }
/* owner's explicit decision to keep a legacy champion that passes today's gate. Reproducibility (G2) stays an open item on
   the record; the model is actionable but flagged until it is re-run under a fw runner. */
function approveLegacy(id, a) {
  if (!a || !a.by || !a.evidence) throw new Error('approval needs {by, evidence}');
  const m = model(id); need(m, ['production'], 'approve legacy'); if (!m.legacy) throw new Error(id + ' is not a legacy champion');
  const rep = G.evaluate(X.get(m.expId), { champion: null }); if (rep.verdict !== 'promotable') throw new Error(id + ' does not pass the gate: ' + rep.failed.concat(rep.insufficient).join(', '));
  return ev({ type: 'approve', modelId: id, cell: m.cell, to: 'production', by: a.by, evidence: a.evidence, reportId: rep.id, reason: 'legacy kept by owner decision; reproducible re-run pending (G2 warn)' });
}
function recordDrift(id, d) { const m = model(id); return ev({ type: 'drift', modelId: id, cell: m && m.cell, drift: d }); }

/* the only file production may read: actionable = production, approved, not degraded */
function exportPublic(out) {
  const S = state(), cells = {}, sum = { cells: 0, champions: 0, actionable: 0, legacyChampions: 0, legacyFailingGate: 0, challengers: 0 };
  Object.values(S.cells).forEach(c => {
    const pub = m => { if (!m) return null; const rep = m.reportId ? G.reports(m.expId).filter(r => r.id === m.reportId)[0] : (G.reports(m.expId).slice(-1)[0] || null);
      return { modelId: m.modelId, expId: m.expId, state: m.state, legacy: !!m.legacy, reproPending: !!m.reproPending, approvedBy: m.approvedBy || null, approvedAt: m.approvedAt || null,
        gate: rep ? { verdict: rep.verdict, failed: rep.failed, insufficient: rep.insufficient, warnings: rep.warnings, reportId: rep.id } : null, drift: m.drift ? { status: m.drift.status, n: m.drift.n, at: m.drift.at } : null }; };
    const ch = pub(S.models[c.champion]); if (ch) { ch.actionable = ch.state === 'production' && !ch.legacy && !(ch.drift && ch.drift.status === 'degraded');   // legacy champions need Amir's approval under the gate first
      ch.inUseToday = !!ch.legacy; }
    cells[c.cell] = { champion: ch, fallback: pub(S.models[c.fallback]), challengers: c.challengers.map(id => pub(S.models[id])) };
    sum.cells++; if (ch) { sum.champions++; if (ch.actionable) sum.actionable++; if (ch.legacy) { sum.legacyChampions++; if (!ch.gate || ch.gate.verdict !== 'promotable') sum.legacyFailingGate++; } } sum.challengers += c.challengers.length;
  });
  const doc = { version: 1, schema: 'fw-registry-1', generatedAt: C.now(), costMode: require('./costs').settings().costMode,
    note: { en: 'Only champion entries with actionable=true may influence a recommendation. Legacy champions (inUseToday) were approved by their own module before this framework and are not actionable here until they pass the gate and Amir approves them.',
      fa: 'فقط مدل‌های قهرمان با actionable=true مجازند بر توصیه اثر بگذارند. قهرمان‌های قدیمی (inUseToday) پیش از این چارچوب توسط ماژول خودشان تأیید شده‌اند و تا قبولی در دروازه و تأیید امیر، اینجا قابل اقدام نیستند.' },
    summary: sum, live: C.readJson('live-status.json', null), actionableCells: Object.keys(cells).filter(k => cells[k].champion && cells[k].champion.actionable).sort(), cells };
  return out ? { path: C.writeJson(null, doc, out), doc } : { doc };
}
module.exports = { state, model, championRec, submit, startShadow, requestApproval, approve, reject, demote, rollback, retire, legacyProduction, approveLegacy, recordDrift, exportPublic, MAX_CHALLENGERS };
