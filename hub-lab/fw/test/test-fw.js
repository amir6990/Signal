'use strict';
/* Tests for the governance layer. Run: node hub-lab/fw/test/test-fw.js  (uses a temporary FW_DIR; touches no real records) */
const fs = require('fs'), os = require('os'), path = require('path');
process.env.FW_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fwtest-'));
const C = require('../core'), H = require('../hypotheses'), X = require('../experiments'), G = require('../gate'), R = require('../registry'), D = require('../drift'), GP = require('../gaps'), M = require('../manifest'), SC = require('../scorecard'), K = require('../costs');
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x === undefined ? '' : JSON.stringify(x)); } };
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re ? re.test(e.message) : true; } };
let clock = Date.parse('2026-12-01T00:00:00Z'); const tick = () => { clock += 60000; process.env.FW_NOW = new Date(clock).toISOString(); }; tick();
const man = () => M.build({ code: ['hub-lab/bt.js'], data: { object: { series: [1, 2, 3] } }, params: { a: 1 }, seed: 1, cmd: 'test' });
const hyp = (fam, s, budget) => { tick(); return H.register({ statement: s, mechanism: 'm', prediction: 'p', falsification: 'f', family: fam, source: { type: 'user' }, trialBudget: budget }); };
const good = (o) => Object.assign({ p: 0.001, vsBenchmark: { metric: 'excess', value: 0.001, p: 0.001 }, dsr: 0.97, pbo: 0.2, net: { flat: 0.004, flat2: 0.001 },
  perFold: [{ value: 1 }, { value: 1 }, { value: 1 }, { value: -1 }], perRegime: { up: { n: 300, value: 0.001 }, down: { n: 200, value: 0.0005 } },
  risk: { maxDD: -0.15, benchMaxDD: -0.2 }, sample: { trades: 150, missedShare: 0.05, nIndependent: 120 } }, o || {});
const strat = (h, name, ver, extra) => { tick(); return X.preregister(Object.assign({ hypothesisId: h.id, model: { name, version: ver, task: 'strategy', use: 'signal' }, scope: { assetClass: 'gold', horizon: 1 },
  design: { split: 'walkforward' }, costs: { mode: 'flat' }, benchmark: { id: 'bh' }, accept: { rule: 'G1-G10' } }, extra || {})); };
const done = (e, res) => { tick(); return X.complete(e.id, res, man()); };

/* statistics */
{ const q = C.bh([0.01, 0.04, 0.03, 0.2]); ok('BH q-values (step-up)', [0.04, 0.16 / 3, 0.16 / 3, 0.2].every((v, i) => Math.abs(q[i] - v) < 1e-12), q);
  const q2 = C.bh([0.01, 0.02, 0.03, 0.04]); ok('BH: equal spacing gives q = 0.04 for all', q2.every(v => Math.abs(v - 0.04) < 1e-12), q2); }

/* registration rules */
ok('experiment needs a registered hypothesis', throws(() => X.preregister({ hypothesisId: 'H-none', model: { name: 'a', version: 1, task: 'strategy' }, scope: { assetClass: 'gold', horizon: 1 }, design: { split: 'walkforward' }, costs: { mode: 'flat' }, benchmark: { id: 'b' }, accept: { rule: 'r' } }), /hypothesis/));
ok('hypothesis needs a falsification test', throws(() => H.register({ statement: 's', mechanism: 'm', prediction: 'p', family: 'f', source: { type: 'user' } }), /falsification/));
{ const h = hyp('fam-budget', 'budget test', 2); strat(h, 'b1', 1); strat(h, 'b2', 1); ok('trial budget is enforced', throws(() => strat(h, 'b3', 1), /budget/)); }

/* gate computes, never trusts flags */
const hA = hyp('fam-A', 'trend persists in gold');
const e1 = done(strat(hA, 'champ', 1), good({ pass: true, verdict: 'accepted' }));
{ const r = G.evaluate(e1.id, { save: false }); ok('good record is promotable', r.verdict === 'promotable', r.failed.concat(r.insufficient));
  const bad = done(strat(hA, 'flagged', 1), good({ p: 0.4, vsBenchmark: { metric: 'excess', value: 0.0001, p: 0.4 }, pass: true, verdict: 'accepted', criteria: { A1: true } }));
  const r2 = G.evaluate(bad.id, { save: false }); ok('caller pass flags are ignored (p=0.4 rejects)', r2.verdict === 'reject' && r2.failed.indexOf('G3') >= 0, r2.failed); }
{ const e = strat(hA, 'gross', 1, { costs: { mode: 'none' } }); const d = done(e, good({ net: { none: 0.01 } })); const r = G.evaluate(d.id, { save: false });
  ok('gross-only (cost mode none) cannot promote', r.failed.indexOf('G5') >= 0, r.failed); }
{ const d = done(strat(hA, 'stress', 1), good({ net: { flat: 0.002, flat2: -0.001 } })); ok('must survive the 2× cost stress', G.evaluate(d.id, { save: false }).failed.indexOf('G5') >= 0); }
{ const d = done(strat(hA, 'dd', 1), good({ risk: { maxDD: -0.4, benchMaxDD: -0.2 } })); ok('drawdown worse than 1.25× benchmark fails', G.evaluate(d.id, { save: false }).failed.indexOf('G9') >= 0); }
{ const d = done(strat(hA, 'regime', 1), good({ perRegime: { wild: { n: 200, value: -0.002, se: 0.0005 } } })); ok('significantly negative regime fails G8', G.evaluate(d.id, { save: false }).failed.indexOf('G8') >= 0); }
{ const d = done(strat(hA, 'small', 1), good({ sample: { trades: 40 } })); const r = G.evaluate(d.id, { save: false }); ok('small sample → insufficient, not promotable', r.verdict === 'insufficient', r.verdict); }
{ const e = strat(hA, 'late', 1), at = e.preRegisteredAt; tick(); const d = X.complete(e.id, good(), man(), { completedAt: '2026-01-01T00:00:00Z' }); void at;
  ok('results dated before registration fail G1', G.evaluate(d.id, { save: false }).failed.indexOf('G1') >= 0); }
{ const e = strat(hA, 'peek', 1, { design: { split: 'walkforward', selectionUsedHoldout: true } }); const d = done(e, good()); ok('holdout used for selection fails G1', G.evaluate(d.id, { save: false }).failed.indexOf('G1') >= 0); }
{ tick(); const e = X.preregister({ hypothesisId: hA.id, model: { name: 'fc', version: 1, task: 'direction', use: 'brake' }, scope: { assetClass: 'gold', horizon: 5 }, design: { split: 'val-holdout' }, costs: { mode: 'none' }, benchmark: { id: 'clim' }, accept: { rule: 'r' } });
  const d = done(e, { p: 0.001, skill: { val: 0.10, hold: 0.03 }, vsBenchmark: { metric: 'bss', value: 0.03, p: 0.001 }, perFold: [{ value: 1 }, { value: 1 }, { value: 1 }], calibration: { ece: 0.04 }, sample: { nIndependent: 80 } });
  const r = G.evaluate(d.id, { save: false }); ok('forecast losing >50% of skill val→holdout fails G4', r.failed.indexOf('G4') >= 0, r.failed); ok('brake-only forecast: costs n/a', r.criteria.find(c => c.id === 'G5').status === 'na'); }
{ tick(); const e = X.preregister({ hypothesisId: hA.id, model: { name: 'tiny', version: 1, task: 'direction', use: 'brake' }, scope: { assetClass: 'gold', horizon: 20 }, design: { split: 'val-holdout' }, costs: { mode: 'none' }, benchmark: { id: 'clim' }, accept: { rule: 'r' } });
  const d = done(e, { p: 0.0001, skill: { val: 0.008, hold: 0.008 }, vsBenchmark: { metric: 'bss', value: 0.008, p: 0.0001 }, perFold: [{ value: 1 }, { value: 1 }, { value: 1 }], calibration: { ece: 0.02 }, sample: { nIndependent: 5000 } });
  ok('significant but immaterial skill (0.8 %) fails G6', G.evaluate(d.id, { save: false }).failed.indexOf('G6') >= 0); }

{ const d = done(strat(hA, 'prereg-no', 1), good({ preRegPromote: false })); ok('producer pre-registered rule preRegPromote:false blocks promotion', G.evaluate(d.id, { save: false }).failed.indexOf('G1') >= 0); }

{ const f = C.file('settings.json'); fs.writeFileSync(f, JSON.stringify({ costMode: 'none', decidedBy: 'test' })); const d = done(strat(hA, 'nocost', 1), good({ net: { none: 0.01 } }));
  const r = G.evaluate(d.id, { save: false }); ok('owner setting costMode none: G5 n/a and gross record promotable', r.criteria.find(c => c.id === 'G5').status === 'na' && r.verdict === 'promotable', r.failed); fs.unlinkSync(f); }

/* lifecycle: champion / challenger / approval / rollback / budget */
{ const s1 = R.submit(e1.id); ok('submit promotable → validated', s1.state === 'validated', s1.state);
  ok('cannot approve without request', throws(() => R.approve(s1.modelId, { by: 'Amir', evidence: 'msg' }), /awaiting-approval/));
  R.requestApproval(s1.modelId); ok('approval needs approver and evidence', throws(() => R.approve(s1.modelId, { by: 'Amir' }), /evidence/));
  R.approve(s1.modelId, { by: 'Amir', evidence: 'thread message' }); ok('approved → production', R.model(s1.modelId).state === 'production');
  const c2 = done(strat(hA, 'challenger', 2), good()); const s2 = R.submit(c2.id); ok('challenger not compared with champion is rejected (G7)', s2.state === 'rejected' && s2.report.failed.indexOf('G7') >= 0, s2.report.failed);
  const c3 = done(strat(hA, 'challenger', 3), good({ vsChampion: { vs: s1.modelId, diff: 0.0004, p: 0.01, n: 500 } })); const s3 = R.submit(c3.id); ok('challenger beating champion on paired test → validated', s3.state === 'validated', s3.report.failed);
  R.requestApproval(s3.modelId); R.approve(s3.modelId, { by: 'Amir', evidence: 'thread message 2' });
  ok('new champion in production, old one kept as fallback', R.model(s3.modelId).state === 'production' && R.model(s1.modelId).state === 'fallback');
  const cell = X.cellOf(c3); R.rollback(cell, { by: 'Amir', reason: 'test rollback' }); ok('rollback restores the fallback in one step', R.model(s1.modelId).state === 'production' && R.model(s3.modelId).state === 'retired');
  R.demote(s1.modelId, 'drift', true); const ex = R.exportPublic().doc; ok('suspended model is not actionable; cell has no champion', !ex.cells[cell].champion, ex.cells[cell]); }
{ const hB = hyp('fam-B', 'budget per cell'), mk = (n) => { tick(); return done(strat(hB, 'm' + n, 1, { scope: { assetClass: 'fx', horizon: 1 } }), good()); };
  const a = R.submit(mk(1).id), b = R.submit(mk(2).id), c = R.submit(mk(3).id); ok('max 2 challengers per cell; third is held', a.state === 'validated' && b.state === 'validated' && c.state === 'held', [a.state, b.state, c.state]); }

/* drift */
{ const rng = C.rng(5), norm = () => Math.sqrt(-2 * Math.log(rng() + 1e-12)) * Math.cos(2 * Math.PI * rng());
  const inCtl = Array.from({ length: 200 }, (_, i) => ({ date: i, value: 0.001 + 0.01 * norm() })); const r1 = D.evaluate({ modelId: 'x', expect: { mu: 0.001, sd: 0.01 }, outcomes: inCtl });
  ok('drift: in-control series → ok/watch, no alarm', r1.status !== 'degraded', r1);
  const shifted = Array.from({ length: 80 }, (_, i) => ({ date: i, value: 0.001 - 0.015 + 0.01 * norm() })); const r2 = D.evaluate({ modelId: 'x', expect: { mu: 0.001, sd: 0.01 }, outcomes: shifted });
  ok('drift: 1.5σ drop → degraded', r2.status === 'degraded', r2.status);
  ok('drift: < 20 outcomes → insufficient', D.evaluate({ modelId: 'x', expect: { mu: 0, sd: 1 }, outcomes: shifted.slice(0, 10) }).status === 'insufficient');
  const hC = hyp('fam-C', 'drift auto-demotion'); const e = done(strat(hC, 'live', 1, { scope: { assetClass: 'stock', horizon: 1 } }), good()); const s = R.submit(e.id); R.requestApproval(s.modelId); R.approve(s.modelId, { by: 'Amir', evidence: 'x' });
  const run = D.run({ modelId: s.modelId, expect: { mu: 0.001, sd: 0.01 }, outcomes: shifted }); ok('degraded production model is suspended automatically', run.demoted === true && R.model(s.modelId).state === 'suspended'); }

/* gaps pipeline */
{ const g = GP.open({ title: 'No validated positive signal', problem: 'p', evidence: 'audit', decisionValue: { estimate: 'high', basis: 'all brakes' } });
  ok('gap stages must go in order', throws(() => GP.advance(g.id, {}, 'designed'), /next stage/));
  ok('researched needs 2 referenced methods', throws(() => GP.advance(g.id, { methods: [{ name: 'x', ref: 'r' }] }, 'researched'), /2 reviewed/));
  GP.advance(g.id, { methods: [{ name: 'a', ref: 'r1' }, { name: 'b', ref: 'r2' }] }, 'researched'); ok('gap advances with requirements met', GP.get(g.id).stage === 'researched');
  ok('no-solution close needs alternatives tried', throws(() => GP.close(g.id, 'no-solution', 'x'), /alternatives/)); }

/* manifest + costs + scorecard */
{ const d = M.build({ code: ['hub-lab/fw/gate.js'], cmd: 'x', data: { object: 1 } }); ok('uncommitted code marks the manifest dirty (G2 would fail)', d.dirty === true || !require('child_process').execSync('git status --porcelain hub-lab/fw/gate.js', { cwd: M.ROOT }).toString().trim());
  const m = man(); ok('manifest has git sha, code hash, data hash', !!m.gitSha && Object.keys(m.codeHash).length === 1 && !!m.dataHash, m); ok('verify: unchanged code matches', M.verify(m).codeMatch);
  ok('manifest gaps flag missing command', M.gaps(Object.assign({}, m, { cmd: null })).indexOf('command') >= 0); }
{ ok('cost modes: flat 1.2 %, flat2 2.4 %, none 0', K.resolve('flat').roundTrip === 0.012 && K.resolve('flat2').roundTrip === 0.024 && K.resolve('none').roundTrip === 0 && !K.resolve('none').canPromote); }
{ const c = []; let p = 100; const rng = C.rng(9); for (let i = 0; i < 900; i++) { p *= 1 + 0.0004 + 0.012 * (rng() - 0.5); c.push(p); }
  const a = SC.regimes(c), c2 = c.slice(); for (let i = 700; i < 900; i++) c2[i] *= 2; const b = SC.regimes(c2); let diff = 0; for (let i = 0; i <= 700; i++) if (JSON.stringify(a[i]) !== JSON.stringify(b[i])) diff++;
  ok('regime labels are causal (future changes do not move past labels)', diff === 0, diff);
  const r = c.slice(1).map((x, i) => x / c[i] - 1), m = SC.metrics(r, r.map(x => x * 0.5)); ok('scorecard metrics include Sharpe, Sortino, max DD, excess CI', ['sharpe', 'sortino', 'maxDD', 'calmar'].every(k => m[k] != null) && m.excess && m.excess.ci95.length === 2); }

console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
