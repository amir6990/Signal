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
  await R5.check('A05.4', 'forecast ledger: forecasts are hash-chained and their real outcomes are being graded', () => {
    const lg = RS.ledger || {}; const f = lg.forecasts || {}, o = lg.outcomes || {};
    return { status: !lg.vf || !lg.vf.ok ? 'FAIL' : (o.seq || 0) === 0 ? 'FAIL' : 'PASS', metric: { forecasts: f.seq, outcomes: o.seq, chainOK: lg.vf && lg.vf.ok },
      evidence: `ledger ${lg.at}: ${f.seq} forecasts registered, chain verified ${lg.vf && lg.vf.ok}; outcomes graded: ${o.seq} (hash ${o.hash}) — no forecast has been scored against what happened` };
  });
  await R5.check('A05.5', 'integrated scenario forecasting (base / upside / downside with probabilities, linked to Economic Intelligence) exists', () => {
    const has = fs.existsSync(path.join(L.HUB, 'js/core/scenario.js')) || fs.existsSync(path.join(L.HUB, 'js/core/scenarios.js'));
    return { status: has ? 'PARTIAL' : 'NOTBUILT', evidence: has ? 'module present — needs its own checks' : 'no integrated scenario module; per-asset scenario text exists (Hub.dossier, time-price) but no shared scenario engine (thread "integrated scenario forecasting" is scoping)' };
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
  await R6.check('A06.5', 'ranking quality is measured: realised outcome of top-ranked vs bottom-ranked ideas over time', () => ({
    status: 'NOTBUILT', evidence: 'no rank-decile performance record found in the published stores (scorecard holds per-signal records, not rank buckets)' }));

  R5.save(); R6.save();
})();
