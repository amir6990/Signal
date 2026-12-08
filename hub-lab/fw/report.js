'use strict';
/* fw/report — the baseline / status report in Markdown: verdicts per producer, which criteria fail, and the legacy
   champions production uses today with the gate's verdict on each. Numbers only from stored records. */
const X = require('./experiments'), G = require('./gate'), R = require('./registry'), K = require('./costs');
const PROD = e => e.id.startsWith('L-d45') ? 'hub-lab strategies (d45)' : e.id.startsWith('L-d38') ? 'research engine selections (d38)' : e.id.startsWith('ML-') ? 'Model Lab (d33)' : e.id.startsWith('AM-') ? 'AMMIM (d34)' : 'new (fw)';
function build() {
  const rep = {}; G.reports().forEach(r => { rep[r.expId] = r; });
  const E = X.list().filter(e => e.status === 'done' && rep[e.id]), by = {}, crit = {};
  E.forEach(e => { const p = PROD(e), r = rep[e.id]; by[p] = by[p] || { n: 0, promotable: 0, insufficient: 0, reject: 0 }; by[p].n++; by[p][r.verdict]++;
    r.criteria.forEach(c => { const k = p + '|' + c.id; crit[k] = crit[k] || { pass: 0, fail: 0, insufficient: 0, warn: 0, na: 0 }; crit[k][c.status]++; }); });
  const S = R.state(), champs = Object.values(S.models).filter(m => m.state === 'production');
  const L = [], th = G.DEFAULTS, cs = K.settings();
  L.push('# Model governance baseline', '', 'Generated ' + new Date().toISOString().slice(0, 10) + ' by `node hub-lab/fw/cli.js report`. Cost mode: **' + cs.costMode + '** (stress: ' + cs.stressMode + '). Thresholds: ' + Object.keys(th).map(k => k + '=' + +(+th[k]).toFixed(3)).join(', ') + '.', '');
  L.push('## Verdicts by producer', '', '| Producer | Graded | Promotable | Insufficient sample | Rejected |', '|---|---:|---:|---:|---:|');
  Object.keys(by).forEach(p => { const b = by[p]; L.push('| ' + p + ' | ' + b.n + ' | ' + b.promotable + ' | ' + b.insufficient + ' | ' + b.reject + ' |'); });
  L.push('', '## Criteria outcomes (pass / fail / insufficient / warn / n.a.)', '', '| Producer | ' + Object.keys(G.NAMES).join(' | ') + ' |', '|---|' + Object.keys(G.NAMES).map(() => '---').join('|') + '|');
  Object.keys(by).forEach(p => L.push('| ' + p + ' | ' + Object.keys(G.NAMES).map(g => { const c = crit[p + '|' + g] || {}; return [c.pass, c.fail, c.insufficient, c.warn, c.na].map(x => x || 0).join('/'); }).join(' | ') + ' |'));
  L.push('', Object.keys(G.NAMES).map(g => g + ' ' + G.NAMES[g]).join(' · '), '');
  L.push('## Models production uses today (legacy champions)', '', 'Approved by their own module before this framework. Read by `hub/js/core/central.js` as brakes.', '', '| Model | Gate verdict | Failed | Insufficient | Holdout skill | Independent n |', '|---|---|---|---|---:|---:|');
  champs.forEach(m => { const e = X.get(m.expId), r = rep[m.expId] || {}; L.push('| `' + m.modelId + '` | ' + (r.verdict || '—') + ' | ' + ((r.failed || []).join(', ') || '—') + ' | ' + ((r.insufficient || []).join(', ') || '—') + ' | ' + (e.results.skill ? e.results.skill.hold : '—') + ' | ' + (e.results.sample ? e.results.sample.nIndependent : '—') + ' |'); });
  const val = Object.values(S.models).filter(m => ['validated', 'held', 'shadow', 'awaiting-approval'].indexOf(m.state) >= 0);
  L.push('', '## Challengers that pass the gate (not in production)', '', val.length ? '| Model | State |\n|---|---|\n' + val.map(m => '| `' + m.modelId + '` | ' + m.state + ' |').join('\n') : 'None.', '');
  return L.join('\n');
}
module.exports = { build };
