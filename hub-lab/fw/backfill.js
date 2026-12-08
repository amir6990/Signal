'use strict';
/* fw/backfill — imports what already exists so the gate grades it with the same code as new work:
   (1) hub-lab strategy experiments (directive 45, rule families, walk-forward on real history)
   (2) hub-lab selection experiments (directive 38 research engine, AMMIM-style targets)
   (3) Model Lab cells with a selected model (hub/data/modellab.json, directive 33)
   (4) AMMIM family × horizon × target cells with a selected model (hub/data/ammim.json, directive 34)
   Every imported record is marked legacy: its manifest is taken at import time, so G1/G2 can only warn, never pass on
   reproducibility. Models that production uses TODAY (Model Lab / AMMIM "approved") are entered as legacy champions so
   the registry shows which of them would survive the gate. Idempotent: re-running skips records already imported. */
const fs = require('fs'), path = require('path'), C = require('./core'), H = require('./hypotheses'), X = require('./experiments'), M = require('./manifest'), K = require('./costs'), R = require('./registry');
const ROOT = M.ROOT, rd = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const iso = ms => new Date(ms).toISOString();
const signFolds = (pos, n) => Array.from({ length: n || 0 }, (_, i) => ({ value: i < pos ? 1 : -1, signOnly: true }));
function hyp(family, statement, mechanism, cls, h, extra) {
  return H.register(Object.assign({ statement, mechanism, family, source: { type: 'legacy', ref: extra && extra.ref }, assetClasses: [cls], horizons: [h],
    prediction: 'out-of-sample skill/excess over the benchmark > 0', falsification: 'q ≥ 0.05 after BH, or non-positive holdout skill', trialBudget: 1000 }, extra || {}));
}
function put(e, results, manifestSpec, completedAt) {
  if (X.get(e.id) && X.get(e.id).status === 'done') return null;
  X.preregister(Object.assign({ legacy: true }, e)); return X.complete(e.id, results, M.build(manifestSpec), { completedAt });
}
/* (1) + (2) hub-lab experiments */
function lab() {
  const file = path.join(ROOT, 'hub-lab', 'memory', 'experiments.jsonl');
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(JSON.parse), first = {}, last = {};
  lines.forEach(x => { if (!first[x.id]) first[x.id] = x.at; last[x.id] = x; });
  let n = 0;
  Object.values(last).filter(x => x.result).forEach(x => {
    const r = x.result, at0 = first[x.id], at1 = x.at;
    if (x.type === 'strategy') {
      const o = r.oos || {}, m = o.metrics || {}, fam = 'lab-strategy-' + (x.params && x.params.family);
      const h = hyp(fam, x.hypothesis, x.idea, x.assetClass, 1, { ref: 'hub-lab/run2.js (directive 45)' }), base = x.cost && x.cost.base;
      const gross = isFinite(r.grossEv) ? r.grossEv : null;
      const res = { p: r.stats && r.stats.p, q: r.stats && r.stats.q, dsr: r.dsr, pbo: r.pbo,
        vsBenchmark: { metric: 'mean daily OOS excess vs exposure-matched buy-and-hold', value: o.excessDailyMean, p: r.stats && r.stats.p },
        net: { none: gross, flat: gross == null ? null : gross - K.FLAT, flat2: gross == null ? null : gross - 2 * K.FLAT, table: r.netEv },
        perFold: (o.folds || []).map(f => ({ from: f.from, to: f.to, value: f.meanExcess })),
        perRegime: Object.keys(r.regimes || {}).reduce((a, k) => (a[k] = { n: r.regimes[k].days, value: r.regimes[k].excess }, a), {}),
        risk: { maxDD: m.maxDD, benchMaxDD: null, sharpe: m.sharpe, sortino: m.sortino, calmar: m.calmar },
        sample: { trades: m.trades, nIndependent: r.stats && r.stats.indep, missedShare: o.missedEntries != null && m.trades ? o.missedEntries / (o.missedEntries + m.trades) : null },
        legacyVerdict: r.verdict, note: 'net per trade; flat/flat2 derived from gross expectancy; benchmark drawdown was not stored' };
      put({ id: 'L-' + x.id, hypothesisId: h.id, model: { name: x.strategy, version: x.version, task: 'strategy', use: 'signal' }, scope: { assetClass: x.assetClass, horizon: 1 },
        design: { split: 'walkforward', folds: (x.backtest || {}).folds, train0: (x.backtest || {}).train0 }, costs: { mode: 'table', roundTrip: base }, benchmark: { id: 'exposure-matched-bh', description: 'same average exposure, no timing' },
        accept: { rule: JSON.stringify(x.accept) }, preRegisteredAt: at0 },
        res, { code: ['hub-lab/wf.js', 'hub-lab/val.js', 'hub-lab/bt.js', 'hub-lab/families.js', 'hub-lab/run2.js'], params: x.params, cmd: 'node hub-lab/run2.js', seed: 11 }, at1) && n++;
    } else if (x.type === 'selection') {
      const s = r.stats || {}, h = hyp('d38-selection', x.hypothesis, x.idea, x.assetClass, x.horizon, { ref: 'hub-research/d38' });
      put({ id: 'L-' + x.id, hypothesisId: h.id, model: { name: 'D38-' + (r.model || 'none'), version: x.version, task: 'direction', use: 'brake' }, scope: { assetClass: x.assetClass, horizon: x.horizon, target: x.target },
        design: { split: 'walkforward+holdout' }, costs: { mode: 'none' }, benchmark: { id: r.baseline || 'base-rate', description: 'historical base rate' },
        accept: { rule: JSON.stringify(x.accept) }, preRegisteredAt: at0, preregDoc: 'hub-research/d38/PREREGISTRATION.md' },
        { p: s.p, q: s.q, skill: { val: s.skillV, hold: s.skillH }, vsBenchmark: { metric: 'holdout skill vs base rate', value: s.skillH, p: s.p }, perFold: signFolds(s.nPos, s.nPeriods), sample: { nIndependent: s.indep }, legacyVerdict: r.verdict },
        { code: ['hub-research/am.js'], cmd: 'node hub-research/final38.js' }, at1) && n++;
    }
  });
  return n;
}
/* (3) Model Lab */
function modelLab() {
  const S = rd('hub/data/modellab.json').stores['hub.modellab.v1'], mat = S.mat, at = iso(mat.at); let n = 0, champs = [];
  Object.keys(mat.mat).forEach(key => { const by = S.by[key] || {}; Object.keys(mat.mat[key].hz).forEach(hz => {
    const e = mat.mat[key].hz[hz]; if (!e.sel) return; const H0 = (by.hz || {})[hz] || {}, row = (H0.rows || {})[e.sel] || {}, hh = row.h || {}, h = { S: 5, M: 20, L: 60 }[hz];
    const hy = hyp('modellab-' + hz, 'A model beats climatology for ' + key + ' at ' + h + ' sessions', 'Model Lab selection (directive 33)', by.cls || 'unknown', h, { ref: 'hub/js/core/modellab.js' });
    const id = 'ML-' + key + '-' + hz, rg = row.rg || {};
    const rec = put({ id, hypothesisId: hy.id, model: { name: 'ML-' + e.sel, version: S.v || 'ml1', task: 'direction', use: 'brake' }, scope: { assetClass: by.cls || 'unknown', asset: key, horizon: h },
      design: { split: 'val-holdout', valFrom: H0.valFrom, holdFrom: H0.holdFrom, to: H0.to }, costs: { mode: 'flat', roundTrip: 0.012 }, benchmark: { id: 'climatology', description: 'historical up-frequency' },
      accept: { rule: 'HAC Diebold-Mariano vs climatology on holdout, BH across all asset × horizon cells, stable in ≥2 of 3 periods' } },
      { p: e.q, q: e.q, pIsAdjusted: true, skill: { val: e.bssV, hold: e.bssH }, vsBenchmark: { metric: 'holdout Brier skill vs climatology', value: e.bssH, p: e.q },
        perFold: signFolds(e.stable, 3), perRegime: Object.keys(rg).filter(k => Array.isArray(rg[k])).reduce((a, k) => (a[k] = { n: rg[k][0], value: rg[k][1] }, a), {}),
        calibration: { ece: hh.ece }, sample: { nIndependent: e.nInd }, tradingRule: e.tr, legacyVerdict: e.st, note: 'p not stored by Model Lab; its BH q is used as p (conservative)' },
      { code: ['hub/js/core/modellab.js'], data: { files: ['hub/data/modellab.json'] }, cmd: 'cloud engine (scripts/cloud/engine.mjs) → Hub.modellab' }, at);
    if (rec) n++; if (e.st === 'approved') champs.push(id); }); });
  return { n, champs };
}
/* (4) AMMIM */
function ammim() {
  const A = rd('hub/data/ammim.json').stores['hub.ammim.v1'], at = iso(A.at); let n = 0, champs = [];
  Object.keys(A.fam).forEach(f => Object.keys(A.fam[f].h).forEach(h => Object.keys(A.fam[f].h[h].t).forEach(t => {
    const y = A.fam[f].h[h].t[t]; if (!y.sel || y.st === 'none') return; const c = (y.cand || {})[y.sel] || {}, id = 'AM-' + f + '-' + h + '-' + t;
    const hy = hyp('ammim', 'AMMIM beats the base rate for ' + f + ' h' + h + ' ' + t, 'AMMIM family model (directive 34)', f, +h, { ref: 'hub/js/core/ammimlab.js' });
    const rec = put({ id, hypothesisId: hy.id, model: { name: 'AMMIM-' + y.sel, version: A.v + '.' + A.ver, task: 'direction', use: 'brake' }, scope: { assetClass: f, horizon: +h, target: t },
      design: { split: 'walkforward+holdout' }, costs: { mode: 'none' }, benchmark: { id: 'B0', description: 'base rate' }, accept: { rule: 'directive 34 pre-registration: holdout skill, BH, thirds, ≥60 independent' }, preregDoc: null },
      { p: y.p, skill: { val: c.v, hold: c.h }, vsBenchmark: { metric: 'holdout skill vs base rate', value: c.h, p: y.p }, perFold: (y.thirds || []).map(v => ({ value: v })), sample: { nIndependent: y.indep }, legacyVerdict: y.st },
      { code: ['hub/js/core/ammimlab.js', 'hub/js/core/ammim.js'], data: { files: ['hub/data/ammim.json'] }, cmd: 'GitHub Actions ammim-refit.yml' }, at);
    if (rec) n++; if (y.st === 'approved') champs.push(id); })));
  return { n, champs };
}
/* (5) HECM: gold error-correction model (domestic gold vs ounce × USD), h 60; frozen 2026-12-01, read by central.js as am.hecm */
function hecm() {
  const A = rd('hub/data/ammim.json').stores['hub.ammim.v1'], Hm = A.hecm; if (!Hm || !Hm.hist || !Hm.hist.primary) return { n: 0, champs: [] };
  const pr = Hm.hist.primary, id = 'HECM-gold-60', hy = hyp('hecm', 'Domestic gold priced above ounce × USD parity predicts weak 60-session growth (error correction)', 'H-ECM (directive 47 follow-up)', 'gold', 60, { ref: 'hub/js/core/ammimlab.js' });
  const rec = put({ id, hypothesisId: hy.id, model: { name: 'HECM', version: 'frozen-' + Hm.frozenAt, task: 'direction', use: 'brake' }, scope: { assetClass: 'gold', horizon: 60, target: 'hecm' },
    design: { split: 'val-holdout', note: 'frozenAt ' + Hm.frozenAt }, costs: { mode: 'none' }, benchmark: { id: 'B0', description: 'base rate' }, accept: { rule: 'skill > 0, p < 0.05, stable in thirds, ≥60 independent' }, preregDoc: null },
    { p: pr.all.p, skill: { val: pr.pre.skill, hold: pr.post.skill }, vsBenchmark: { metric: 'skill vs base rate', value: pr.all.skill, p: pr.all.p }, perFold: pr.thirds.map(t => ({ value: t.skill })), sample: { nIndependent: pr.all.indep }, legacyVerdict: Hm.st,
      note: 'holdout (post) has ' + pr.post.indep + ' independent outcomes, p ' + pr.post.p },
    { code: ['hub/js/core/ammimlab.js', 'hub/js/core/ammim.js'], data: { files: ['hub/data/ammim.json'] }, cmd: 'GitHub Actions ammim-refit.yml' }, iso(A.at));
  return { n: rec ? 1 : 0, champs: Hm.st === 'approved' ? [id] : [] };
}
function run() {
  const a = lab(), ml = modelLab(), am = ammim(), hc = hecm(); am.champs = am.champs.concat(hc.champs); am.n += hc.n;
  const st = R.state(), seeded = [];
  ml.champs.concat(am.champs).forEach(id => { const e = X.get(id), mid = X.modelId(e); if (!st.models[mid]) { R.legacyProduction(id, 'approved by its own module; read by hub/js/core/central.js today'); seeded.push(mid); } });
  // grade everything: legacy champions get a report without changing state; every other record is submitted as a challenger
  const G = require('./gate'), live = R.state(); let graded = 0;
  X.list().filter(e => e.legacy && e.status === 'done').forEach(e => { const mid = X.modelId(e), m = live.models[mid];
    if (m && m.state) { if (m.state === 'production' && !G.reports(e.id).length) { G.evaluate(e, { champion: null }); graded++; } return; }
    R.submit(e.id); graded++; });
  return { labImported: a, modelLabImported: ml.n, ammimImported: am.n, legacyChampions: seeded.length, graded };
}
module.exports = { run, lab, modelLab, ammim, hecm };
