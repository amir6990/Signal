'use strict';
const assert = require('assert'), V = require('../val'), W = require('../wf'), Fm = require('../families'), I = require('../ind'), B = require('../bt');
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x || ''); } };
function mkX(c, seed, lockAt) { const n = c.length, X = { n, d: [], o: [], h: [], l: [], c: [], v: [], val: [], lock: [] }, R = V.rng(seed); for (let i = 0; i < n; i++) { const o = i ? c[i - 1] * (1 + (R() - 0.5) * 0.004) : c[0]; X.d.push(20000101 + i); X.o.push(o); X.c.push(c[i]); X.h.push(Math.max(o, c[i]) * 1.003); X.l.push(Math.min(o, c[i]) * 0.997); X.v.push(1); X.val.push(1); X.lock.push(lockAt && lockAt.has(i) ? 1 : 0); } return X; }
const walk = (n, seed, drift, vol) => { const R = V.rng(seed); let p = 100; const c = []; for (let i = 0; i < n; i++) { const u = Math.sqrt(-2 * Math.log(R() + 1e-12)) * Math.cos(2 * Math.PI * R()); p *= 1 + drift + vol * u; c.push(p); } return c; };
/* 1 — causality: perturbing the future must not change any earlier signal */
{ const c = walk(800, 1, 0.0003, 0.015), X1 = mkX(c, 1), c2 = c.slice(); for (let i = 600; i < 800; i++) c2[i] *= 1.5; const X2 = mkX(c2, 1); let bad = 0;
  for (const fam of Object.keys(Fm.F)) for (const p of Fm.F[fam].grid) { const a = Fm.F[fam].sig(X1, p), b = Fm.F[fam].sig(X2, p); for (let i = 0; i < 590; i++) if (a.enter[i] !== b.enter[i] || a.exit[i] !== b.exit[i]) bad++; }
  ok('1 signals are causal (future perturbation changes no earlier signal), all families/params', bad === 0, bad); }
/* 2 — fills: entry at next open; locked-limit-up open cancels the entry; costs charged */
{ const c = walk(400, 2, 0, 0.01), X = mkX(c, 2); const e = new Uint8Array(400); e[100] = 1; const ex = new Uint8Array(400); ex[110] = 1; const R = B.sim(X, { enter: e, exit: ex }, { cost: 0.02 });
  ok('2a entry fills at open of t+1, exit at open of t+11', R.trades.length === 1 && R.trades[0].i0 === 101 && R.trades[0].i1 === 111, JSON.stringify(R.trades[0]));
  ok('2b trade net = gross - round-trip cost', Math.abs(R.trades[0].ret - (X.o[111] / X.o[101] - 1 - 0.02)) < 1e-12);
  const X3 = mkX(c, 2, new Set([101])), R3 = B.sim(X3, { enter: e, exit: ex }, { cost: 0.02 }); ok('2c buy into locked limit-up is cancelled (counted as missed)', R3.trades.length === 0 && R3.missed === 1); }
/* 3 — random-walk universe: the procedure must NOT find a repeatable edge (false-positive control) */
{ let acc = 0, trial = 0, n = 0; const costs = { base: 0.01, pess: 0.02 };
  for (let rep = 0; rep < 3; rep++) { const U = []; for (let k = 0; k < 14; k++) U.push({ key: 'rw' + k, X: mkX(walk(1500, 100 * rep + k, 0, 0.015), k) });
    for (const fam of ['donchian', 'smacross', 'rsirev', 'momentum', 'pullback']) { const r = W.procedure(U, fam, {}, costs), vd = W.verdict(r, r.excess.p); n++; if (vd.v === 'accepted') acc++; if (vd.v === 'trial') trial++; } }
  ok('3 random-walk data: 0 accepted of ' + n + ' procedures (trial=' + trial + ')', acc === 0, acc); }
/* 4 — planted persistent trend + noise: the trend families should show positive OOS excess and survive */
{ const costs = { base: 0.005, pess: 0.01 }, U = []; for (let k = 0; k < 14; k++) { const R = V.rng(900 + k); const c = []; let p = 100, tr = 0; for (let i = 0; i < 1800; i++) { if (i % 300 === 0) tr = R() < 0.5 ? 0.005 : -0.005; p *= 1 + tr + 0.006 * (R() - 0.5) * 2; c.push(p); } U.push({ key: 'tr' + k, X: mkX(c, k) }); }
  const r = W.procedure(U, 'smacross', {}, costs); ok('4 planted regime-persistent series: OOS excess > 0 and positive in >= 3 folds', r.excess.mean > 0 && r.foldsPos >= 3, JSON.stringify({ m: r.excess.mean, fp: r.foldsPos, p: r.excess.p })); }
/* 5 — statistics */
ok('5a ninv/ncdf round trip', Math.abs(V.ncdf(V.ninv(0.9)) - 0.9) < 1e-6);
ok('5b PBO of pure-noise configs averages near 0.5 over 12 samples (selection has no skill)', (() => { let s = 0; for (let q = 0; q < 12; q++) { const R = V.rng(40 + q), M = []; for (let k = 0; k < 12; k++) M.push(Array.from({ length: 800 }, () => R() - 0.5)); s += V.pbo(M, 8).pbo; } s /= 12; return s > 0.3 && s < 0.7; })());
ok('5c DSR of pure noise with many trials is below 0.95', (() => { const R = V.rng(9), x = Array.from({ length: 600 }, () => (R() - 0.5) * 0.02), srs = Array.from({ length: 30 }, () => (R() - 0.5) * 0.1); return V.dsr(x, srs) < 0.95; })());
console.log('\n' + pass + ' pass, ' + fail + ' fail'); process.exit(fail ? 1 : 0);
