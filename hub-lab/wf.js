'use strict';
/* Walk-forward procedure for one (family, asset universe): parameters are chosen on the TRAIN window only (net Sharpe), applied to the next fold;
   OOS windows never feed selection. Returns the out-of-sample series + all pre-registered acceptance statistics. */
const V = require('./val'), B = require('./bt'), Fm = require('./families');
const PPY = 245, FOLDS = 4, TRAIN0 = 0.4;
const srOf = (a, lo, hi) => { let m = 0, n = 0; for (let i = lo; i < hi; i++) { m += a[i]; n++; } m /= n; let v = 0; for (let i = lo; i < hi; i++) v += (a[i] - m) ** 2; return n > 5 ? m / (Math.sqrt(v / n) + 1e-12) : -Infinity; };
function regimeTable(mk, ex, r, lo, hi) {   // market regimes from the equal-weight index, causal
  const n = mk.length, idx = new Float64Array(n); let e = 1; for (let i = 0; i < n; i++) { e *= 1 + mk[i]; idx[i] = e; }
  const sma = new Float64Array(n).fill(NaN); let s = 0; for (let i = 0; i < n; i++) { s += idx[i]; if (i >= 200) s -= idx[i - 200]; if (i >= 199) sma[i] = s / 200; }
  const vol = new Float64Array(n).fill(NaN); for (let i = 20; i < n; i++) { let m = 0; for (let j = i - 19; j <= i; j++) m += mk[j]; m /= 20; let q = 0; for (let j = i - 19; j <= i; j++) q += (mk[j] - m) ** 2; vol[i] = Math.sqrt(q / 19); }
  const R = { up: [], down: [], calm: [], wild: [] }; for (let i = lo; i < hi; i++) { if (!isFinite(sma[i - 1]) || !isFinite(vol[i - 1])) continue; (idx[i - 1] > sma[i - 1] ? R.up : R.down).push(i); let c = 0, t = 0; for (let j = Math.max(20, i - 500); j < i; j++) if (isFinite(vol[j])) { t++; if (vol[j] <= vol[i - 1]) c++; } if (t > 100) (c / t < 0.67 ? R.calm : R.wild).push(i); }
  const out = {}; Object.keys(R).forEach(k => { const ix = R[k]; out[k] = { days: ix.length, excess: ix.length ? V.mean(ix.map(i => ex[i])) : null, net: ix.length ? V.mean(ix.map(i => r[i])) : null }; }); return out; }
function procedure(U, family, mod, costs, opt) {   // mod:{filter,stopK,trail}; costs:{base,pess}
  opt = opt || {}; const cal = V.calendar(U), nD = cal.dates.length, grid = Fm.F[family].grid, cells = grid.map(p => Object.assign({ family, params: p }, mod || {}));
  const P = cells.map(sp => V.portfolio(U, sp, costs.base, cal)), Q = cells.map(sp => V.portfolio(U, sp, costs.pess, cal));
  const t0 = Math.floor(nD * TRAIN0), step = Math.floor((nD - t0) / FOLDS), folds = [], oos = { r: [], ex: [], mk: [], rp: [], idx: [], ep: [] }, trades = [];
  for (let f = 0; f < FOLDS; f++) { const lo = t0 + f * step, hi = f === FOLDS - 1 ? nD : lo + step; let best = 0, bs = -Infinity; P.forEach((p, k) => { const s = srOf(p.r, 0, lo); if (s > bs) { bs = s; best = k; } });
    const ch = P[best]; for (let i = lo; i < hi; i++) { oos.r.push(ch.r[i]); oos.ex.push(0); oos.mk.push(ch.mk[i]); oos.rp.push(Q[best].r[i]); oos.idx.push(i); oos.ep.push(ch.expo[i]); }
    const dlo = cal.dates[lo], dhi = cal.dates[hi - 1], ft = ch.trades.filter(t => t.d1 >= dlo && t.d1 <= dhi); ft.forEach(t => trades.push(t));
    folds.push({ from: dlo, to: dhi, chosen: cells[best].params, trainSharpe: +bs.toFixed(4), meanExcess: null, meanNet: V.mean(oos.r.slice(oos.r.length - (hi - lo))), trades: ft.length, days: hi - lo }); }
  const eBar = V.mean(oos.ep); for (let i = 0; i < oos.r.length; i++) oos.ex[i] = oos.r[i] - eBar * oos.mk[i];   // benchmark: same AVERAGE exposure, no timing (beta-matched)
  let off = 0; folds.forEach(f => { const len = f.days; f.meanExcess = V.mean(oos.ex.slice(off, off + len)); off += len; });
  const ex = oos.ex, bp = V.blockP(ex, 20, 2000, 11), bpn = V.blockP(oos.r, 20, 2000, 13), met = B.metrics(Float64Array.from(oos.r), trades, PPY), metP = B.metrics(Float64Array.from(oos.rp), [], PPY);
  const trialSr = P.map(p => { const a = []; for (let i = t0; i < nD; i++) a.push(p.r[i]); const m = V.mean(a), s = V.sd(a); return s > 0 ? m / s : 0; });
  const mat = P.map(p => Array.from(p.r.slice(t0, t0 + Math.floor((nD - t0) / 8) * 8)));
  const act = oos.idx.map(i => P[0].active[i]), nAssets = Math.max.apply(null, P[0].active);
  return { family, mod: mod || {}, nCells: cells.length, folds, oos: { days: oos.r.length, from: cal.dates[t0], to: cal.dates[nD - 1] }, metrics: met, netPess: { mean: V.mean(oos.rp), cagr: metP.cagr, sharpe: metP.sharpe },
    excess: { mean: bp.mean, p: bp.p, lo: bp.lo, hi: bp.hi }, net: { mean: bpn.mean, p: bpn.p }, dsr: V.dsr(oos.ex, trialSr), pbo: V.pbo(mat, 8), foldsPos: folds.filter(x => x.meanExcess > 0).length, nTrades: trades.length, nAssets, exposure: eBar,
    regimes: (() => { const exF = new Float64Array(nD), rF = new Float64Array(nD); oos.idx.forEach((g, k) => { exF[g] = oos.ex[k]; rF[g] = oos.r[k]; }); return regimeTable(P[0].mk, exF, rF, t0, nD); })(), series: { ex: Float64Array.from(ex), r: Float64Array.from(oos.r) }, missedEntries: P[0].missed, trialSr };
}
const ACCEPT = { q: 0.05, minTrades: 100, minAssets: 10, foldsPos: 3, dsr: 0.95, pbo: 0.5 };
function verdict(res, q, minAssets) {   // acceptance written BEFORE any result (see register in run2.js)
  const A = { A1: q != null && q < ACCEPT.q, A2: res.metrics.expectancy > 0 && res.netPess.mean > 0, A3: res.foldsPos >= ACCEPT.foldsPos, A4: res.dsr >= ACCEPT.dsr && res.pbo.pbo < ACCEPT.pbo, A5: res.nTrades >= ACCEPT.minTrades && res.nAssets >= (minAssets || ACCEPT.minAssets) };
  const v = !A.A5 ? 'inconclusive' : (A.A1 && A.A2 && A.A3 && A.A4) ? 'accepted' : (A.A1 || (A.A2 && A.A3)) ? 'trial' : 'rejected'; return { v, A }; }
module.exports = { procedure, verdict, ACCEPT, PPY, FOLDS, TRAIN0 };
