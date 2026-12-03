'use strict';
/* Validation toolkit: portfolio assembly, walk-forward with train-only parameter selection, date-block bootstrap, Deflated Sharpe, PBO (CSCV), regimes, cost stress. */
const B = require('./bt'), Fm = require('./families');
const rng = seed => { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
const mean = a => { let s = 0; for (const x of a) s += x; return a.length ? s / a.length : NaN; };
const sd = a => { const m = mean(a); let s = 0; for (const x of a) s += (x - m) * (x - m); return a.length > 1 ? Math.sqrt(s / (a.length - 1)) : NaN; };
const ncdf = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989423 * Math.exp(-x * x / 2), p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
function ninv(p) { if (p <= 0) return -Infinity; if (p >= 1) return Infinity; const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239], b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572], c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425; let q, r; if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - pl) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  q = p - 0.5; r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
/* centered circular block bootstrap: one-sided p that the true mean is <= 0 */
function blockP(x, block, nb, seed) { const n = x.length; if (n < block * 3) return { p: NaN, lo: NaN, hi: NaN, mean: mean(x) }; const m = mean(x), c = x.map(v => v - m), R = rng(seed || 1), bm = new Float64Array(nb), nbk = Math.ceil(n / block);
  for (let b = 0; b < nb; b++) { let s = 0, k = 0; for (let j = 0; j < nbk; j++) { const st = Math.floor(R() * n); for (let q = 0; q < block && k < n; q++, k++) s += c[(st + q) % n]; } bm[b] = s / n; }
  const sorted = Array.from(bm).sort((a, b) => a - b); let ge = 0; for (let b = 0; b < nb; b++) if (bm[b] >= m) ge++;
  return { p: (ge + 1) / (nb + 1), lo: m - sorted[Math.floor(0.975 * nb)], hi: m - sorted[Math.floor(0.025 * nb)], mean: m }; }
/* Deflated Sharpe (Bailey & Lopez de Prado): srs = per-period Sharpe of every trial in the family; sr, skew, kurt, T from the selected series */
function dsr(x, srs) { const T = x.length, m = mean(x), s = sd(x); if (!(s > 0) || T < 30) return NaN; let g3 = 0, g4 = 0; for (const v of x) { const z = (v - m) / s; g3 += z ** 3; g4 += z ** 4; } g3 /= T; g4 /= T; const sr = m / s, N = Math.max(2, srs.length), vs = Math.max(1e-12, sd(srs) ** 2), eg = 0.5772156649;
  const sr0 = Math.sqrt(vs) * ((1 - eg) * ninv(1 - 1 / N) + eg * ninv(1 - 1 / (N * Math.E))); const den = Math.sqrt(1 - g3 * sr + (g4 - 1) / 4 * sr * sr); return ncdf((sr - sr0) * Math.sqrt(T - 1) / den); }
/* PBO via CSCV: M rows = configs, each a daily series (equal length). S slices; share of IS-best configs ranking below the OOS median */
function pbo(M, S) { const K = M.length, T = M[0].length, L = Math.floor(T / S); if (K < 3 || L < 20) return { pbo: NaN, combos: 0 }; S = S || 8; const sr = (row, idx) => { let m = 0, v = 0, n = 0; idx.forEach(s => { for (let t = s * L; t < (s + 1) * L; t++) { m += row[t]; n++; } }); m /= n; idx.forEach(s => { for (let t = s * L; t < (s + 1) * L; t++) v += (row[t] - m) ** 2; }); return m / (Math.sqrt(v / n) + 1e-12); };
  const all = [...Array(S).keys()], combos = []; (function rec(st, cur) { if (cur.length === S / 2) { combos.push(cur.slice()); return; } for (let i = st; i < S; i++) { cur.push(i); rec(i + 1, cur); cur.pop(); } })(0, []);
  let bad = 0; combos.forEach(is => { const os = all.filter(s => !is.includes(s)); let best = -1, bs = -Infinity; for (let k = 0; k < K; k++) { const v = sr(M[k], is); if (v > bs) { bs = v; best = k; } } const o = []; for (let k = 0; k < K; k++) o.push(sr(M[k], os)); const rank = o.filter(v => v < o[best]).length / (K - 1); if (rank <= 0.5) bad++; });
  return { pbo: bad / combos.length, combos: combos.length }; }
/* portfolio of one spec over a universe: equal weight over assets listed on that day */
function portfolio(U, spec, cost, cal) {   // U:[{key,X}], cal:{dates, idx:Map}
  const nD = cal.dates.length, sum = new Float64Array(nD), cnt = new Float64Array(nD), bh = new Float64Array(nD), expo = new Float64Array(nD), tb = new Float64Array(nD), trades = []; let missed = 0;
  U.forEach(a => { const b = Fm.build(a.X, spec), o = Object.assign({ cost }, b.opt), R = B.sim(a.X, b.sig, o); missed += R.missed;
    for (let i = 1; i < a.X.n; i++) { const g = cal.idx.get(a.X.d[i]); if (g == null) continue; cnt[g]++; sum[g] += R.r[i]; const br = a.X.c[i] / a.X.c[i - 1] - 1; bh[g] += br; if (R.inpos[i]) { expo[g]++; tb[g] += br; } }
    R.trades.forEach(t => trades.push(Object.assign({ key: a.key }, t))); });
  const r = new Float64Array(nD), ex = new Float64Array(nD), mk = new Float64Array(nD), ev = new Float64Array(nD); for (let g = 0; g < nD; g++) if (cnt[g]) { r[g] = sum[g] / cnt[g]; mk[g] = bh[g] / cnt[g]; ev[g] = expo[g] / cnt[g]; ex[g] = r[g] - tb[g] / cnt[g]; } return { r, mk, expo: ev, excess: ex, trades, missed, active: cnt }; }
function calendar(U) { const set = new Set(); U.forEach(a => { for (let i = 0; i < a.X.n; i++) set.add(a.X.d[i]); }); const dates = Array.from(set).sort((a, b) => a - b), idx = new Map(); dates.forEach((d, i) => idx.set(d, i)); return { dates, idx }; }
module.exports = { rng, mean, sd, ncdf, ninv, blockP, dsr, pbo, portfolio, calendar };
