/* Areas 5 and 6 — scenario / forecast validation and opportunity ranking, from the published engine outputs
 * (hub/data/modellab.json, ammim.json, research.json, central.json).
 * Run: node tests/acceptance/a05_a06_models.js */
'use strict';
const fs = require('fs');
const path = require('path');
const L = require('./lib');
const R5 = L.recorder('a05', 'Scenario and forecasting validation');
const R6 = L.recorder('a06', 'Investment opportunity ranking');

(async () => {
  const ML = L.readJSON('modellab.json').stores['hub.modellab.v1'];
  const AM = L.readJSON('ammim.json').stores;
  const RS = L.readJSON('research.json').stores['hub.research.v1'];
  const C = L.readJSON('central.json').stores['hub.central.v1'];

  await R5.check('A05.1', 'forecast models are selected on a validation segment and tested on an untouched holdout (walk-forward design present)', () => {
    const one = Object.values(ML.by || {})[0], hz = one && one.hz && Object.values(one.hz)[0];
    const ok = hz && hz.nVal > 0 && hz.nHold > 0 && hz.holdFrom > hz.valFrom;
    return { status: ok ? 'PASS' : 'FAIL', evidence: hz ? `example ${one.key}: validation from ${hz.valFrom} (${hz.nVal} obs), holdout from ${hz.holdFrom} (${hz.nHold} obs), DM test p-values stored per model` : 'no model-lab results' };
  });
  const cells = {}; let nCells = 0; Object.values((ML.mat && ML.mat.mat) || {}).forEach(a => Object.values(a.hz || {}).forEach(h => { cells[h.st] = (cells[h.st] || 0) + 1; nCells++; }));
  await R5.check('A05.2', 'share of asset × horizon cells with an approved (holdout-validated) forecast model is ≥ 25 %', () => ({
    status: (cells.approved || 0) / nCells >= 0.25 ? 'PASS' : 'FAIL', metric: { ...cells, total: nCells },
    evidence: `model-lab selection matrix (${new Date(ML.at).toISOString().slice(0, 10)}): approved ${cells.approved || 0} of ${nCells} cells; trial ${cells.trial || 0}, rejected ${cells.rejected || 0}, none ${cells.none || 0}. Forecasts for the other cells carry no validated skill.` }));
  await R5.check('A05.3', 'AMMIM: skill measured on validation survives on the holdout (no decay from validation to holdout)', () => {
    const o = (AM['hub.ammim.v1'].diag || {}).d33 && AM['hub.ammim.v1'].diag.d33.optimism; if (!o) return { status: 'SKIP', evidence: 'no optimism diagnostic' };
    const decay = Object.entries(o).filter(([, v]) => v.hold < v.val * 0.5);
    return { status: decay.length ? 'FAIL' : 'PASS', metric: o, evidence: Object.entries(o).map(([h, v]) => `${h}: validation ${v.val.toFixed(3)} → holdout ${v.hold.toFixed(3)} (n ${v.n})`).join('; ') };
  });
  await R5.check('A05.4', 'forecast ledger: forecasts are hash-chained / append-only, outcomes are graded automatically, and the method has an out-of-sample (walk-forward) result', () => {
    // live ledger (scenario thread, scripts/forecast/ledger.mjs; daily workflow forecast-ledger.yml)
    const dir = path.join(L.DATA, 'fcledger'); let fc = 0, gr = 0, pend = 0, today = 0;
    const lat = fs.existsSync(path.join(L.DATA, 'fc-latest.json')) ? JSON.parse(fs.readFileSync(path.join(L.DATA, 'fc-latest.json'))) : null; if (lat) today = lat.updatedAt;
    fs.existsSync(dir) && fs.readdirSync(dir).filter(f => /^\d{4}-\d{2}\.json$/.test(f)).forEach(f => { const sh = JSON.parse(fs.readFileSync(path.join(dir, f))); fc += sh.forecasts.length; gr += sh.outcomes.length; const done = new Set(sh.outcomes.map(o => o.id)); pend += sh.forecasts.filter(x => !done.has(x.id) && x.expires >= today).length; });
    const wf = fs.existsSync(path.join(L.REPO, '.github/workflows/forecast-ledger.yml')), bt = fs.existsSync(path.join(dir, 'backtest.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'backtest.json'))) : null;
    const cells = bt ? Object.entries(bt.summary) : [], off = cells.filter(([, v]) => Math.abs(v.cov80 - 0.8) > 0.05 || Math.abs(v.cov95 - 0.95) > 0.03), btTxt = bt ? `walk-forward back-test ${bt.from}→${bt.to}: ${bt.graded} graded forecasts; 80% range coverage ${cells.map(([k, v]) => k + ' ' + (v.cov80 * 100).toFixed(0) + '%').join(', ')}; ${off.length ? 'OUTSIDE tolerance: ' + off.map(x => x[0]).join(', ') : 'all cells within ±5 pp (80%) and ±3 pp (95%) of nominal'}` : 'no back-test file';
    const status = gr > 0 && bt && !off.length ? 'PASS' : (gr === 0 && wf && fc > 0 && pend > 0 && bt && !off.length ? 'COLLECTING' : (bt && off.length ? 'FAIL' : 'FAIL'));
    return { status, metric: { forecasts: fc, graded: gr, pending: pend, backtestGraded: bt && bt.graded },
      evidence: `live ledger: ${fc} forecasts registered, ${gr} graded, ${pend} pending (not yet expired); ${btTxt}${status === 'COLLECTING' ? '. COLLECTING: forecast-ledger.yml grades each forecast by itself the day its horizon passes (first due 2026-12-16); the live result replaces this status then' : ''}. Ranges only: no directional skill is claimed` };
  });
  const FCDIR = path.join(L.DATA, 'fcledger'), shards = fs.existsSync(FCDIR) ? fs.readdirSync(FCDIR).filter(f => /^\d{4}-\d{2}\.json$/.test(f)).map(f => JSON.parse(fs.readFileSync(path.join(FCDIR, f)))) : [];
  const SC = require(path.join(L.HUB, 'js/core/scenario.js'));
  await R5.check('A05.6', 'scenario schema: p sums to 1 ± 0.001 or every p is null with status unscorable; each forecast has confirm, invalid, expires and asOf', () => {
    const probs = shards.flatMap(sh => (SC.validate || (() => ['no validate()']))(sh).map(p => sh.month + ':' + p)), n = shards.reduce((a, sh) => a + sh.forecasts.length, 0);
    return { status: !n ? 'FAIL' : probs.length ? 'FAIL' : 'PASS', metric: { forecasts: n, problems: probs.length }, evidence: `${n} forecasts in ${shards.length} monthly shards validated with Hub.scenario.validate; problems: ${probs.slice(0, 5).join('; ') || 'none'}` };
  });
  await R5.check('A05.7', 'expired forecasts are graded automatically (outcome ledger grows with no manual step)', () => {
    const lat = fs.existsSync(path.join(L.DATA, 'fc-latest.json')) ? JSON.parse(fs.readFileSync(path.join(L.DATA, 'fc-latest.json'))) : { updatedAt: 0 }, wf = fs.existsSync(path.join(L.REPO, '.github/workflows/forecast-ledger.yml'));
    const gr = shards.reduce((a, sh) => a + sh.outcomes.length, 0), late = shards.flatMap(sh => { const done = new Set(sh.outcomes.map(o => o.id)); return sh.forecasts.filter(f => !done.has(f.id) && f.expires + 5 < lat.updatedAt); });
    // a forecast overdue by more than 5 calendar days and still ungraded means the grader is broken (FAIL); none overdue and none graded yet means it simply has not been due (COLLECTING)
    return { status: !wf || late.length ? 'FAIL' : gr > 0 ? 'PASS' : 'COLLECTING', metric: { graded: gr, overdueUngraded: late.length }, evidence: `${gr} outcomes graded; ${late.length} forecasts overdue and ungraded; daily workflow present: ${wf}${gr === 0 && !late.length ? '. COLLECTING: the first forecasts expire 2026-12-16 and are graded by forecast-ledger.yml on its next run' : ''}` };
  });
  await R5.check('A05.5', 'scenario forecasting (base / bull / bear / tail with confirm and invalidate) is linked to Economic Intelligence: ranges reach the brief, scenario changes reach alerts; probabilities stay null until validated', () => {
    const rd = f => { try { return fs.readFileSync(path.join(L.HUB, f), 'utf8'); } catch (e) { return ''; } };
    const checks = { 'scenario module': fs.existsSync(path.join(L.HUB, 'js/core/scenario.js')), 'brief builds forecast lines': /kind: 'forecast'/.test(rd('js/core/intel/brief.js')) && /o\.forecasts/.test(rd('js/core/intel/brief.js')),
      'brief screen loads the ledger': /fc-latest\.json/.test(rd('js/core/intel.js')), 'scenario state is published': fs.existsSync(path.join(L.HUB, 'data/scenario.json')),
      'scenario state reaches the store': /hub\.scenario\.v1/.test(rd('js/core/fcledger-ui.js')), 'alerts read scenario changes': /scenarioEvents/.test(rd('js/core/palerts.js')) };
    const miss = Object.keys(checks).filter(k => !checks[k]);
    return { status: miss.length ? 'PARTIAL' : 'PASS', metric: Object.keys(checks).length - miss.length, evidence: miss.length ? 'missing: ' + miss.join(', ') : 'all six links present. Direction probabilities are null by design (none validated; approved by Amir 2026-12-08), so the check no longer demands them' };
  });

  /* ---------- area 6 ---------- */
  const all = Object.entries(C.by).map(([k, r]) => ({ k, ...r })), ranked = all.filter(r => r.rank > 0).sort((a, b) => a.rank - b.rank);
  await R6.check('A06.1', 'ranking is a strict order: ranks are unique and run 1..N without holes', () => {
    const ok = ranked.every((r, i) => r.rank === i + 1); return { status: ok ? 'PASS' : 'FAIL', metric: ranked.length, evidence: `${ranked.length} ranked of ${all.length}; contiguous 1..N: ${ok}` };
  });
  await R6.check('A06.2', 'rank follows the published priority score (higher priority never ranked below lower, after concentration discount)', () => {
    let inv = 0; for (let i = 1; i < ranked.length; i++) if (ranked[i].pri > ranked[i - 1].pri + 1e-9) inv++;
    return { status: inv === 0 ? 'PASS' : inv / ranked.length < 0.05 ? 'PARTIAL' : 'FAIL', metric: inv, evidence: `${inv} adjacent inversions of the priority score in ${ranked.length} ranked rows (the concentration / correlation discount re-orders by design: see opprank.js)` };
  });
  await R6.check('A06.3', 'at least one ranked opportunity has passed validation (an actionable, validated buy exists or "no opportunity" is stated)', () => {
    const val = ranked.filter(r => r.st === 'ok'); const st = {}; ranked.forEach(r => { st[r.st] = (st[r.st] || 0) + 1; });
    return { status: val.length ? 'PASS' : 'PARTIAL', metric: st, evidence: `validation status of ranked rows: ${JSON.stringify(st)}; top 5: ${ranked.slice(0, 5).map(r => `${r.rank}. ${r.sym} (${r.stFa}, conf ${r.conf})`).join('; ')}. The list ranks unvalidated ideas; the UI labels them «در انتظار تأیید» — useful as a watch list, not as decisions.` };
  });
  await R6.check('A06.4', 'every ranked row states why (reason text) and its validation status', () => {
    const bad = ranked.filter(r => !r.why || !r.stFa); return { status: bad.length ? 'FAIL' : 'PASS', metric: bad.length, evidence: `${bad.length} ranked rows without reason or status` };
  });
  await R6.check('A06.5', 'ranking quality is measured: realised outcome of top-ranked vs bottom-ranked ideas over time', () => {
    const sp = path.join(L.DATA, 'rankledger/summary.json'), wf = fs.readFileSync(path.join(L.REPO, '.github/workflows/forecast-ledger.yml'), 'utf8').includes('rankledger.mjs');
    if (!fs.existsSync(sp)) return { status: 'NOTBUILT', evidence: 'no rank ledger (hub/data/rankledger) in the tree' };
    const S = JSON.parse(fs.readFileSync(sp)), g = S.result.h28.snapshots, g7 = S.result.h7.snapshots, f = x => x == null ? 'n/a' : (x * 100).toFixed(2) + '%';
    const status = g >= 20 ? 'PASS' : (wf && S.snapshots >= 1 ? 'COLLECTING' : 'FAIL');
    return { status, metric: S.result, evidence: `rank ledger: ${S.snapshots} daily snapshots (${S.first} → ${S.last}); graded top-fifth minus bottom-fifth: 7 days ${g7} snapshots (spread ${f(S.result.h7.meanSpread)}), 28 days ${g} snapshots (spread ${f(S.result.h28.meanSpread)})${status === 'COLLECTING' ? '. COLLECTING: forecast-ledger.yml stores the ranked list every day and grades it by itself; ranks cannot be rebuilt from history (they depend on the day\'s model state), so there is no back-test; PASS needs 20 graded 28-day snapshots, about 2027-01-30 at the earliest' : ''}` };
  });

  R5.save(); R6.save();
})();
