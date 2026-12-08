'use strict';
/* fw/gate — the single promotion gate. Every criterion is RECOMPUTED from the experiment record (never taken from a
   pass/fail flag supplied by the caller). Statuses: pass | fail | insufficient (sample too small to judge) | warn
   (shown, does not block) | na (does not apply to this task/use). Verdict: any fail → reject; else any insufficient →
   insufficient; else promotable. Headline return and hit rate are reported elsewhere but never gate on their own.
   Thresholds live in DEFAULTS; an override is written into the report so a changed bar is always visible. */
const C = require('./core'), H = require('./hypotheses'), X = require('./experiments'), M = require('./manifest'), K = require('./costs');
const F = 'gate-reports.jsonl';
const DEFAULTS = { alpha: 0.05, dsrMin: 0.95, pboMax: 0.5, holdRetain: 0.5, foldShare: 2 / 3, minFolds: 3, regimeMinN: 60, regimeZ: 1.96,
  ddMult: 1.25, eceMax: 0.10, minSkill: 0.02, minTrades: 100, minIndep: 60, missedMax: 0.20 };
const NAMES = { G1: 'Pre-registered', G2: 'Reproducible', G3: 'Significant after multiple testing', G4: 'Not overfit', G5: 'Survives costs',
  G6: 'Beats benchmark', G7: 'Beats current champion', G8: 'Stable across folds and regimes', G9: 'Risk / calibration', G10: 'Sample and tradability' };
const NAMES_FA = { G1: 'ثبت پیشین فرضیه و معیار', G2: 'قابل بازتولید', G3: 'معنادار پس از کنترل آزمون‌های چندگانه', G4: 'بدون بیش‌برازش', G5: 'سودآور پس از هزینه',
  G6: 'برتر از معیار', G7: 'برتر از مدل فعلی', G8: 'پایدار در دوره‌ها و رژیم‌ها', G9: 'ریسک / کالیبراسیون', G10: 'حجم نمونه و قابلیت اجرا' };
const isF = C.isF, fmt = (x, d) => isF(x) ? +x.toFixed(d == null ? 4 : d) : x;
const isForecast = t => t === 'direction' || t === 'return' || t === 'vol' || t === 'scenario';
const tradesMoney = e => e.model.task === 'strategy' || e.model.use === 'signal' || e.model.use === 'sizing';

function crit(id, status, value, threshold, note) { return { id, name: NAMES[id], fa: NAMES_FA[id], status, value: value === undefined ? null : value, threshold: threshold || null, note: note || null }; }

function G1(e) {
  const h = H.get(e.hypothesisId), why = [];
  if (!h) return crit('G1', 'fail', null, 'hypothesis registered', 'hypothesis missing');
  if (e.legacy) {   // imported record: the pre-registration document must have been committed before the results
    const t = e.preregDoc ? M.commitTime(e.preregDoc) : null;
    if (!t) return crit('G1', 'warn', null, 'pre-registration doc committed before results', 'legacy record; pre-registration document ' + (e.preregDoc || 'not named') + ' not found in git history');
    // git only proves when the file entered THIS repo; a later commit is unverifiable, not proof of a violation
    return t <= e.completedAt ? crit('G1', 'pass', t, 'doc committed ≤ ' + e.completedAt, 'legacy: ' + e.preregDoc)
      : crit('G1', 'warn', t, 'doc committed ≤ ' + e.completedAt, 'legacy: ' + e.preregDoc + ' first committed after the results; order cannot be verified from git');
  }
  if (e.results && e.results.preRegPromote === false) return crit('G1', 'fail', false, 'pre-registered promotion rule met', 'the pre-registered promotion rule excludes this record' + (e.results.note ? ': ' + e.results.note : ''));
  if (!(h.registeredAt <= e.preRegisteredAt)) why.push('hypothesis registered after the experiment');
  if (!(e.preRegisteredAt < e.completedAt)) why.push('results recorded before registration');
  if (e.design.selectionUsedHoldout === true) why.push('holdout used for model selection');
  return crit('G1', why.length ? 'fail' : 'pass', e.preRegisteredAt, 'registered before results; holdout untouched', why.join('; ') || null);
}
function G2(e) {
  const miss = M.gaps(e.manifest), v = e.manifest ? M.verify(e.manifest) : null, rp = e.replay;
  if (e.legacy) return crit('G2', 'warn', null, 'run-time manifest + replay', 'legacy record: manifest taken at import, not at run time; re-run under a fw runner to make it reproducible' + (miss.length ? ' (missing: ' + miss.join(', ') + ')' : ''));
  if (miss.length) return crit('G2', 'fail', null, 'complete manifest', 'missing: ' + miss.join(', '));
  if (rp && rp.ran && !rp.match) return crit('G2', 'fail', rp.resultHash, e.resultHash, 'replay produced a different result');
  const note = (rp && rp.ran ? 'replay matched' : 'not replayed yet') + (v && !v.codeMatch ? '; code changed since: ' + v.changed.join(', ') : '');
  return crit('G2', 'pass', e.manifest.gitSha && e.manifest.gitSha.slice(0, 10), 'complete manifest', note);
}
function G3(e, t) {
  const p = e.results.p; if (!isF(p)) return crit('G3', 'fail', null, 'q < ' + t.alpha, 'no p-value recorded');
  const fam = X.family(H.get(e.hypothesisId).family).filter(x => x.status === 'done' && x.results && isF(x.results.p));
  const ps = fam.map(x => x.results.p), q = C.bh(ps)[fam.findIndex(x => x.id === e.id)];
  const qq = e.results.pIsAdjusted ? p : Math.max(isF(q) ? q : p, isF(e.results.q) ? e.results.q : 0);   // pIsAdjusted: producer stored only its BH q   // a producer's own BH (over a wider set) can only make it stricter
  return crit('G3', qq < t.alpha ? 'pass' : 'fail', fmt(qq), '< ' + t.alpha, 'BH over ' + fam.length + ' trial(s) in family "' + H.get(e.hypothesisId).family + '"' + (isF(e.results.q) ? '; producer q=' + fmt(e.results.q) : ''));
}
function G4(e, t) {
  const r = e.results;
  if (e.model.task === 'strategy') {
    if (!isF(r.dsr) || !isF(r.pbo)) return crit('G4', 'fail', null, 'DSR ≥ ' + t.dsrMin + ', PBO < ' + t.pboMax, 'DSR/PBO not computed');
    return crit('G4', r.dsr >= t.dsrMin && r.pbo < t.pboMax ? 'pass' : 'fail', { dsr: fmt(r.dsr, 3), pbo: fmt(r.pbo, 3) }, 'DSR ≥ ' + t.dsrMin + ', PBO < ' + t.pboMax);
  }
  // a walk-forward with NO selection on the OOS period leaves all of it untouched; its two halves then play validation/holdout
  const s = r.skill || {}; if (!/holdout/.test(e.design.split) && e.design.noOosSelection !== true) return crit('G4', 'fail', null, 'untouched holdout', 'design has no holdout (set design.noOosSelection=true if nothing was chosen on the OOS period)');
  if (!isF(s.hold)) return crit('G4', 'fail', null, 'holdout skill > 0', 'holdout skill not recorded');
  const keep = isF(s.val) && s.val > 0 ? s.hold / s.val : null, ok = s.hold > 0 && (keep == null || keep >= t.holdRetain);
  return crit('G4', ok ? 'pass' : 'fail', { val: fmt(s.val), hold: fmt(s.hold), retained: fmt(keep, 2) }, 'holdout skill > 0 and ≥ ' + t.holdRetain * 100 + '% of validation skill');
}
function G5(e, t) {
  if (!tradesMoney(e)) return crit('G5', 'na', null, null, 'model used as ' + (e.model.use || 'info') + '; does not trade by itself');
  const S = K.settings(), base = S.costMode, n = e.results.net || {};
  if (base === 'none') return crit('G5', 'na', isF(n.none) ? { none: fmt(n.none, 5) } : null, null, 'costs excluded by owner decision' + (S.decidedBy ? ' (' + S.decidedBy + ')' : '') + '; results judged gross');
  if (e.costs.mode === 'none' && !isF(n[base])) return crit('G5', 'fail', null, 'net of ' + base + ' > 0', 'gross results only (cost mode "none" cannot promote)');
  if (!isF(n[base]) || !isF(n[S.stressMode])) return crit('G5', 'fail', n, 'net ' + base + ' > 0 and net ' + S.stressMode + ' ≥ 0', 'net results under both cost modes are required');
  return crit('G5', n[base] > 0 && n[S.stressMode] >= 0 ? 'pass' : 'fail', { [base]: fmt(n[base], 5), [S.stressMode]: fmt(n[S.stressMode], 5) }, 'net ' + base + ' > 0 and net ' + S.stressMode + ' ≥ 0');
}
function G6(e, t) {
  const b = e.results.vsBenchmark; if (!b || !isF(b.value)) return crit('G6', 'fail', null, 'excess > 0, p < ' + t.alpha, 'benchmark comparison not recorded');
  const p = isF(b.p) ? b.p : e.results.p;
  // forecasts must also be MATERIAL: a skill of 0.5 % can be "significant" on 100,000 rows and still change no decision
  const min = isForecast(e.model.task) ? t.minSkill : 0, ok = b.value > min && p < t.alpha;
  return crit('G6', ok ? 'pass' : 'fail', { metric: b.metric, value: fmt(b.value, 5), p: fmt(p) }, 'value > ' + min + ' and p < ' + t.alpha, 'benchmark: ' + e.benchmark.id + (min && b.value > 0 && b.value <= min && p < t.alpha ? '; significant but below the materiality bar' : ''));
}
function G7(e, t, champ) {
  if (!champ || X.modelId(champ) === X.modelId(e)) return crit('G7', 'na', null, null, 'no other champion in this cell');
  const c = e.results.vsChampion;
  if (!c || c.vs !== X.modelId(champ)) return crit('G7', 'fail', null, 'paired test vs ' + X.modelId(champ), 'not compared with the current champion on the same OOS dates');
  return crit('G7', c.diff > 0 && c.p < t.alpha ? 'pass' : 'fail', { diff: fmt(c.diff, 5), p: fmt(c.p), n: c.n }, 'diff > 0 and p < ' + t.alpha + ' (ties keep the incumbent)');
}
function G8(e, t) {
  const f = e.results.perFold || [], R = e.results.perRegime || {}, k = f.length;
  if (k < t.minFolds) return crit('G8', 'insufficient', { folds: k }, '≥ ' + t.minFolds + ' folds', 'too few OOS folds to judge stability');
  const pos = f.filter(x => x.value > 0).length, need = Math.ceil(t.foldShare * k - 1e-9), bad = [], soft = [];
  Object.keys(R).forEach(g => { const x = R[g]; if (!x || !(x.n >= t.regimeMinN) || !isF(x.value) || x.value >= 0) return; if (isF(x.se) && x.se > 0 && x.value / x.se < -t.regimeZ) bad.push(g); else soft.push(g); });
  const st = pos >= need && !bad.length ? (soft.length ? 'warn' : 'pass') : 'fail';
  return crit('G8', st, { positiveFolds: pos + '/' + k, badRegimes: bad, weakRegimes: soft }, '≥ ' + need + '/' + k + ' folds positive; no regime (n ≥ ' + t.regimeMinN + ') significantly negative',
    soft.length ? 'negative but not significant in: ' + soft.join(', ') : null);
}
function G9(e, t) {
  const r = e.results;
  if (e.model.task === 'strategy' || tradesMoney(e)) {
    const k = r.risk || {}; if (!isF(k.maxDD) || !isF(k.benchMaxDD)) return crit('G9', 'fail', null, 'max DD ≤ ' + t.ddMult + ' × benchmark', 'drawdowns not recorded');
    const dd = Math.abs(k.maxDD), bd = Math.abs(k.benchMaxDD);
    return crit('G9', dd <= t.ddMult * bd ? 'pass' : 'fail', { maxDD: fmt(dd, 3), benchMaxDD: fmt(bd, 3), sharpe: fmt(k.sharpe, 2), sortino: fmt(k.sortino, 2), calmar: fmt(k.calmar, 2) }, 'max DD ≤ ' + t.ddMult + ' × benchmark');
  }
  if (e.model.task === 'direction' || e.model.task === 'scenario') { const c = r.calibration || {}; if (!isF(c.ece)) return crit('G9', 'warn', null, 'ECE ≤ ' + t.eceMax, 'calibration not recorded');
    return crit('G9', c.ece <= t.eceMax ? 'pass' : 'fail', { ece: fmt(c.ece, 3) }, 'ECE ≤ ' + t.eceMax); }
  return crit('G9', 'na', null, null, 'no probability or position to assess');
}
function G10(e, t) {
  const s = e.results.sample || {};
  if (tradesMoney(e) && e.model.task === 'strategy') {
    const okN = s.trades >= t.minTrades, okM = !isF(s.missedShare) || s.missedShare < t.missedMax;
    return crit('G10', !okN ? 'insufficient' : okM ? 'pass' : 'fail', { trades: s.trades, missedShare: fmt(s.missedShare, 3) }, '≥ ' + t.minTrades + ' OOS trades; missed fills < ' + t.missedMax * 100 + '%');
  }
  const sc = e.results.scenario;   // scenario forecasts: a forecast without numeric probabilities cannot be scored at all
  if (e.model.task === 'scenario' && sc && sc.unscorable) return crit('G10', 'insufficient', { unscorable: sc.unscorable }, 'numeric scenario probabilities', 'scenario forecasts carry no numeric probability; cannot be scored');
  return crit('G10', s.nIndependent >= t.minIndep ? 'pass' : 'insufficient', { nIndependent: s.nIndependent }, '≥ ' + t.minIndep + ' independent outcomes');
}

/* evaluate one finished experiment; ctx.champion = the current production record of the same cell (or null) */
function evaluate(e, ctx) {
  ctx = ctx || {}; if (typeof e === 'string') e = X.get(e); if (!e || e.status !== 'done') throw new Error('gate needs a finished experiment');
  const t = Object.assign({}, DEFAULTS, ctx.thresholds || {}), overrides = Object.keys(ctx.thresholds || {});
  const cs = [G1(e), G2(e), G3(e, t), G4(e, t), G5(e, t), G6(e, t), G7(e, t, ctx.champion), G8(e, t), G9(e, t), G10(e, t)];
  const has = s => cs.some(c => c.status === s), STAT = ['G3', 'G4', 'G6', 'G7', 'G8'];
  // a small sample makes statistical failures inconclusive; a design failure (pre-registration, reproducibility, costs, risk) rejects regardless
  const hardFail = cs.some(c => c.status === 'fail' && STAT.indexOf(c.id) < 0);
  const verdict = hardFail ? 'reject' : has('insufficient') ? 'insufficient' : has('fail') ? 'reject' : 'promotable';
  const rep = { expId: e.id, modelId: X.modelId(e), cell: X.cellOf(e), task: e.model.task, use: e.model.use || null, costMode: K.settings().costMode, verdict,
    failed: cs.filter(c => c.status === 'fail').map(c => c.id), insufficient: cs.filter(c => c.status === 'insufficient').map(c => c.id), warnings: cs.filter(c => c.status === 'warn').map(c => c.id),
    criteria: cs, thresholds: t, overrides, champion: ctx.champion ? X.modelId(ctx.champion) : null, resultHash: e.resultHash, legacy: !!e.legacy, at: C.now() };
  rep.id = e.id + '@' + C.hashObj([rep.criteria, rep.thresholds, rep.resultHash, rep.champion], 10);
  if (ctx.save !== false) C.append(F, rep); return rep;
}
function reports(expId) { return C.latest(F).filter(r => !expId || r.expId === expId); }
module.exports = { evaluate, reports, DEFAULTS, NAMES, NAMES_FA };
