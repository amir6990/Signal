/* Runs the whole acceptance suite against HUB_ROOT (default: this checkout), then the existing browser tests, and judges the final gate.
 * Run: node tests/acceptance/run_all.js            ACC_GH=1 also reads GitHub Actions history (needs the gh CLI)
 *      ACC_SKIP_E2E=1 skips the two e2e browser tests (~5 min)
 * Output: tests/acceptance/results/*.json and results/SUMMARY.md */
'use strict';
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const L = require('./lib');

const steps = ['a02_freshness.js', 'a03_history.js', 'a05_a06_models.js', 'a07_levels.js', 'a04_a09_ops.js', 'a14_maint.js', 'a08_portfolio.js', 'a10_browser.js'];
const log = [];
for (const s of steps) { const t0 = Date.now(); const r = spawnSync(process.execPath, [path.join(__dirname, s)], { env: process.env, stdio: 'inherit', timeout: 20 * 60e3 }); log.push({ s, code: r.status, sec: Math.round((Date.now() - t0) / 1000) }); }

// the existing e2e tests of the tree under test
const e2e = [];
if (process.env.ACC_SKIP_E2E !== '1') for (const [id, f] of [['E2E.entry', 'e2e/test_entry_persistence.js'], ['E2E.reliability', 'e2e/test_reliability.js'], ['E2E.backfill', 'e2e/test_history_backfill.js'], ['E2E.deepopen', 'e2e/test_deep_on_open.js'], ['E2E.integrity', 'data-integrity/test_history_integrity.mjs'], ['E2E.tsedb', 'data-integrity/test_tsedb.mjs'], ['E2E.flows', 'archive/test_flows.mjs'], ['E2E.nav', 'e2e/test_area_nav.js'], ['E2E.intelscreens', 'e2e/test_intel_screens.js'], ['E2E.portfolioui', 'e2e/test_portfolio.js'], ['E2E.intel', 'intel/test_intel.js'], ['E2E.portfolio', 'portfolio/test_portfolio_logic.js'], ['E2E.smoke', 'e2e/test_smoke_all_tools.js']]) {
  const p = path.join(L.REPO, 'tests', f);
  if (!fs.existsSync(p)) { e2e.push({ id, status: 'SKIP', criterion: f, evidence: 'not in this tree (PR #1 not merged?)' }); continue; }
  const r = spawnSync(process.execPath, [p], { cwd: L.REPO, encoding: 'utf8', timeout: 20 * 60e3 }); const out = (r.stdout || '') + (r.stderr || '');
  e2e.push({ id, status: r.status === 0 ? 'PASS' : 'FAIL', criterion: f, evidence: out.trim().split('\n').slice(-10).join(' | ') });
}
fs.mkdirSync(L.OUT, { recursive: true }); fs.writeFileSync(path.join(L.OUT, 'e2e.json'), JSON.stringify({ area: 'e2e', checks: e2e }, null, 1));

// gate
const byId = {}; fs.readdirSync(L.OUT).filter(f => /\.json$/.test(f) && f !== 'gate.json').forEach(f => { const d = JSON.parse(fs.readFileSync(path.join(L.OUT, f), 'utf8')); (d.checks || []).forEach(c => { byId[c.id] = c; }); });
const G = JSON.parse(fs.readFileSync(path.join(__dirname, 'gate.json'), 'utf8')).areas;
const lines = [`# Acceptance run ${new Date().toISOString()} — tree ${L.REPO} @ ${L.gitHead()}`, '', '| Area | Gate | Must-pass passing | Blocking checks | Checks still to be written |', '|---|---|---|---|---|'];
const gate = {};
Object.entries(G).forEach(([a, g]) => { const need = g.must_pass.concat((g.gate_when_present || []).filter(id => byId[id] && byId[id].status !== 'SKIP'));
  const coll = need.filter(id => byId[id] && byId[id].status === 'COLLECTING'); const block = need.filter(id => !byId[id] || (byId[id].status !== 'PASS' && byId[id].status !== 'COLLECTING')); const ok = !block.length && !(g.added_by || []).length;
  gate[a] = { ok, coll, block: block.map(id => `${id}=${byId[id] ? byId[id].status : 'MISSING'}`), todo: g.added_by || [] };
  lines.push(`| ${a} ${g.title} | ${ok ? (coll.length ? 'PASS*' : 'PASS') : 'BLOCKED'} | ${need.length - block.length - coll.length}/${need.length}${coll.length ? ' (+' + coll.length + ' collecting: ' + coll.join(', ') + ')' : ''} | ${gate[a].block.join(', ') || '—'} | ${(g.added_by || []).length} |`); });
lines.push('', `Final acceptance: ${Object.values(gate).every(x => x.ok) ? (Object.values(gate).some(x => x.coll.length) ? 'PROVISIONAL — all checks pass or are collecting data (PASS* = at least one check still needs elapsed time; not yet verified)' : 'PASS') : 'NOT PASSED'}`, '', 'Script runs: ' + log.map(x => `${x.s} (exit ${x.code}, ${x.sec}s)`).join(', '));
fs.writeFileSync(path.join(L.OUT, 'gate.json'), JSON.stringify(gate, null, 1)); fs.writeFileSync(path.join(L.OUT, 'SUMMARY.md'), lines.join('\n') + '\n');
console.log('\n' + lines.join('\n'));
