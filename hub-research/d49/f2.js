// F2: volatility forecasting vs EWMA. Models: EWMA (bench), ROLL60, GARCH(1,1), GJR, HAR (direct, per horizon), MS2 (2-state Markov-switching variance), ENS (mean of GARCH, GJR, HAR, MS2).
const D = require('./data.js'), fs = require('fs');
const HS = [1, 5, 20], BURN = 750, REFIT = 250;
function nm(f, x0, it = 300) { // Nelder-Mead
  const n = x0.length; let S = [x0.slice()]; for (let i = 0; i < n; i++) { const x = x0.slice(); x[i] += 0.5; S.push(x); } let F = S.map(f);
  for (let k = 0; k < it; k++) { const o = F.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]); S = o.map(q => S[q[1]]); F = o.map(q => q[0]);
    const c = new Array(n).fill(0); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += S[i][j] / n;
    const pt = (t) => c.map((v, j) => v + t * (S[n][j] - v)); const xr = pt(-1), fr = f(xr);
    if (fr < F[0]) { const xe = pt(-2), fe = f(xe); if (fe < fr) { S[n] = xe; F[n] = fe; } else { S[n] = xr; F[n] = fr; } }
    else if (fr < F[n - 1]) { S[n] = xr; F[n] = fr; }
    else { const xc = pt(0.5), fc = f(xc); if (fc < F[n]) { S[n] = xc; F[n] = fc; } else { for (let i = 1; i <= n; i++) { S[i] = S[i].map((v, j) => S[0][j] + 0.5 * (v - S[0][j])); F[i] = f(S[i]); } } }
    if (Math.abs(F[n] - F[0]) < 1e-9) break; }
  return S[0]; }
const sig = x => 1 / (1 + Math.exp(-x));
// GARCH/GJR with variance targeting. p = [a, g, b] (g=0 for GARCH)
function garchPath(r, from, to, s2bar, a, g, b) { const w = s2bar * Math.max(1e-6, 1 - a - g / 2 - b), v = new Float64Array(r.length + 1); v[from] = s2bar; let ll = 0;
  for (let t = from; t <= to; t++) { if (t > from) { const e = r[t - 1]; v[t] = w + (a + (e < 0 ? g : 0)) * e * e + b * v[t - 1]; } ll += Math.log(v[t]) + r[t] * r[t] / v[t]; }
  return { v, ll }; }
function fitGarch(r, to, gjr) { const from = 1, s2 = D.mean(Array.from(r.slice(from, to + 1), x => x * x)) || 1e-8;
  const par = x => { const p = sig(x[0]) * 0.3, g = gjr ? sig(x[2]) * 0.3 : 0, b = sig(x[1]); const s = p + g / 2 + b; return s < 0.999 ? [p, g, b] : [p / s * 0.999, g / s * 0.999, b / s * 0.999]; };
  const f = x => { const [a, g, b] = par(x); return garchPath(r, from, to, s2, a, g, b).ll; };
  const x = nm(f, gjr ? [-1.5, 2, -2] : [-1.5, 2], 250); const [a, g, b] = par(x); return { s2, a, g, b }; }
// MS2: Baum-Welch on zero-mean returns
function fitMS(r, to) { const T = to; let s = [0.5, 2].map(k => k * (D.mean(Array.from(r.slice(1, T + 1), x => x * x)) || 1e-8)), P = [[0.97, 0.03], [0.05, 0.95]], pi = [0.7, 0.3];
  const den = (x, v) => Math.exp(-x * x / (2 * v)) / Math.sqrt(2 * Math.PI * v) + 1e-300;
  for (let it = 0; it < 40; it++) { const al = [], c = []; let a0 = [pi[0] * den(r[1], s[0]), pi[1] * den(r[1], s[1])], sc = a0[0] + a0[1]; al.push([a0[0] / sc, a0[1] / sc]); c.push(sc);
    for (let t = 2; t <= T; t++) { const p = al[al.length - 1], e = [den(r[t], s[0]), den(r[t], s[1])], a = [(p[0] * P[0][0] + p[1] * P[1][0]) * e[0], (p[0] * P[0][1] + p[1] * P[1][1]) * e[1]], z = a[0] + a[1]; al.push([a[0] / z, a[1] / z]); c.push(z); }
    const n = al.length, be = new Array(n); be[n - 1] = [1, 1];
    for (let k = n - 2; k >= 0; k--) { const t = k + 2, e = [den(r[t], s[0]), den(r[t], s[1])], b1 = be[k + 1]; const x0 = P[0][0] * e[0] * b1[0] + P[0][1] * e[1] * b1[1], x1 = P[1][0] * e[0] * b1[0] + P[1][1] * e[1] * b1[1]; be[k] = [x0 / c[k + 1], x1 / c[k + 1]]; }
    const num = [0, 0], dd = [0, 0], xi = [[0, 0], [0, 0]], g0 = [0, 0];
    for (let k = 0; k < n; k++) { const t = k + 1, g = [al[k][0] * be[k][0], al[k][1] * be[k][1]], z = g[0] + g[1]; g[0] /= z; g[1] /= z; if (k === 0) { g0[0] = g[0]; g0[1] = g[1]; }
      num[0] += g[0] * r[t] * r[t]; num[1] += g[1] * r[t] * r[t]; dd[0] += g[0]; dd[1] += g[1];
      if (k < n - 1) { const e = [den(r[t + 1], s[0]), den(r[t + 1], s[1])]; let tot = 0; const q = [[0, 0], [0, 0]]; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { q[i][j] = al[k][i] * P[i][j] * e[j] * be[k + 1][j]; tot += q[i][j]; } for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) xi[i][j] += q[i][j] / tot; } }
    s = [Math.max(1e-12, num[0] / dd[0]), Math.max(1e-12, num[1] / dd[1])]; for (let i = 0; i < 2; i++) { const z = xi[i][0] + xi[i][1]; P[i] = [xi[i][0] / z, xi[i][1] / z]; } pi = g0; }
  if (s[0] > s[1]) { s = [s[1], s[0]]; P = [[P[1][1], P[1][0]], [P[0][1], P[0][0]]]; }
  return { s, P }; }
function ols(X, y, lam = 1e-10) { const k = X[0].length, A = Array.from({ length: k }, () => new Array(k).fill(0)), b = new Array(k).fill(0);
  for (let i = 0; i < X.length; i++) for (let p = 0; p < k; p++) { b[p] += X[i][p] * y[i]; for (let q = 0; q < k; q++) A[p][q] += X[i][p] * X[i][q]; }
  for (let p = 0; p < k; p++) A[p][p] += lam; // gauss
  for (let p = 0; p < k; p++) { let m = p; for (let q = p + 1; q < k; q++) if (Math.abs(A[q][p]) > Math.abs(A[m][p])) m = q; [A[p], A[m]] = [A[m], A[p]]; [b[p], b[m]] = [b[m], b[p]];
    for (let q = p + 1; q < k; q++) { const f = A[q][p] / A[p][p]; for (let j = p; j < k; j++) A[q][j] -= f * A[p][j]; b[q] -= f * b[p]; } }
  const x = new Array(k).fill(0); for (let p = k - 1; p >= 0; p--) { let s = b[p]; for (let j = p + 1; j < k; j++) s -= A[p][j] * x[j]; x[p] = s / A[p][p]; } return x; }
const MODELS = ['EWMA', 'ROLL60', 'GARCH', 'GJR', 'HAR', 'MS2', 'ENS'];
const cells = []; // {a, cls, h, n, d:{model:meanDiff}, half1, half2, dm:{model:t}, cov:{model}}
for (const A of D.daily().filter(a => !process.env.ONLY || a.key === process.env.ONLY)) {
  const n = A.c.length, r = new Float64Array(n); for (let t = 1; t < n; t++) { let x = Math.log(A.c[t] / A.c[t - 1]); if (!isFinite(x) || Math.abs(x) > 0.5) x = 0; r[t] = x; }
  if (n < BURN + 300) continue; const r2 = Array.from(r, x => x * x);
  const cs = new Float64Array(n + 1); for (let t = 0; t < n; t++) cs[t + 1] = cs[t] + r2[t]; const msum = (a, b) => cs[b + 1] - cs[a]; // sum r2[a..b]
  if (msum(1, n - 1) / n < 1e-9) continue;   // flat series (e.g. fixed-income NAV) skipped
  // EWMA path
  const ew = new Float64Array(n); ew[1] = msum(1, 60) / 60; for (let t = 2; t < n; t++) ew[t] = 0.94 * ew[t - 1] + 0.06 * r2[t - 1]; // ew[t] = forecast of var at t, made at t-1
  const F = {}; MODELS.forEach(m => F[m] = HS.map(() => new Float64Array(n).fill(NaN)));
  let G, J, M, H;
  for (let t = BURN; t < n - 1; t++) { // forecast made at close of t for t+1..t+h
    if ((t - BURN) % REFIT === 0) { G = fitGarch(r, t, false); J = fitGarch(r, t, true); M = fitMS(r, t);
      H = HS.map(h => { const X = [], y = []; for (let s = 22; s + h <= t; s++) { X.push([1, r2[s], msum(s - 4, s) / 5, msum(s - 21, s) / 22]); y.push(msum(s + 1, s + h) / h); } return ols(X, y); });
      // GARCH/GJR variance paths up to t (recomputed on refit; extended incrementally below)
      G.v = garchPath(r, 1, t, G.s2, G.a, 0, G.b).v; G.last = t; J.v = garchPath(r, 1, t, J.s2, J.a, J.g, J.b).v; J.last = t;
      // MS filtered probabilities up to t
      M.p = [0.5, 0.5]; M.last = 0; }
    for (const Q of [G, J]) { while (Q.last < t) { const u = Q.last + 1, e = r[u - 1]; const w = Q.s2 * Math.max(1e-6, 1 - Q.a - Q.g / 2 - Q.b); Q.v[u] = w + (Q.a + (e < 0 ? Q.g : 0)) * e * e + Q.b * Q.v[u - 1]; Q.last = u; } }
    { const den = (x, v) => Math.exp(-x * x / (2 * v)) / Math.sqrt(2 * Math.PI * v) + 1e-300; while (M.last < t) { const u = M.last + 1, p = M.p, P = M.P; const a = [(p[0] * P[0][0] + p[1] * P[1][0]) * den(r[u], M.s[0]), (p[0] * P[0][1] + p[1] * P[1][1]) * den(r[u], M.s[1])], z = a[0] + a[1]; M.p = [a[0] / z, a[1] / z]; M.last = u; } }
    const vG1 = (() => { const Q = G, e = r[t], w = Q.s2 * Math.max(1e-6, 1 - Q.a - Q.b); return w + Q.a * e * e + Q.b * Q.v[t]; })();
    const vJ1 = (() => { const Q = J, e = r[t], w = Q.s2 * Math.max(1e-6, 1 - Q.a - Q.g / 2 - Q.b); return w + (Q.a + (e < 0 ? Q.g : 0)) * e * e + Q.b * Q.v[t]; })();
    const ewN = 0.94 * ew[t] + 0.06 * r2[t];
    HS.forEach((h, hi) => { if (t + h >= n) return;
      const sumG = (Q, v1, pers) => { let s = 0; for (let k = 1; k <= h; k++) s += Q.s2 + Math.pow(pers, k - 1) * (v1 - Q.s2); return s; };
      F.EWMA[hi][t] = h * ewN; F.ROLL60[hi][t] = h * msum(t - 59, t) / 60;
      F.GARCH[hi][t] = sumG(G, vG1, G.a + G.b); F.GJR[hi][t] = sumG(J, vJ1, J.a + J.g / 2 + J.b);
      const c = H[hi]; F.HAR[hi][t] = Math.max(1e-10, h * (c[0] + c[1] * r2[t] + c[2] * msum(t - 4, t) / 5 + c[3] * msum(t - 21, t) / 22));
      let p = M.p.slice(), s = 0; for (let k = 1; k <= h; k++) { p = [p[0] * M.P[0][0] + p[1] * M.P[1][0], p[0] * M.P[0][1] + p[1] * M.P[1][1]]; s += p[0] * M.s[0] + p[1] * M.s[1]; } F.MS2[hi][t] = s;
      F.ENS[hi][t] = (F.GARCH[hi][t] + F.GJR[hi][t] + F.HAR[hi][t] + F.MS2[hi][t]) / 4; });
  }
  if (process.env.ONLY) console.log(M && M.s, H, MODELS.map(m => F[m][1][n - 30]));
  HS.forEach((h, hi) => { const idx = []; for (let t = BURN; t + h < n; t++) if (isFinite(F.ENS[hi][t])) idx.push(t); if (idx.length < 200) return;
    const mid = idx[idx.length >> 1], cell = { a: A.key, cls: A.cls, h, n: idx.length, d: {}, h1: {}, h2: {}, dm: {}, cov: {} };
    const L = (f, y) => Math.log(Math.max(f, 1e-12)) + y / Math.max(f, 1e-12);
    for (const m of MODELS) { const d = idx.map(t => { const y = msum(t + 1, t + h); return L(F.EWMA[hi][t], y) - L(F[m][hi][t], y); }); const mu = D.mean(d);
      // HAC (Newey-West, lag h)
      let g0 = d.reduce((s, x) => s + (x - mu) ** 2, 0) / d.length, lr = g0; for (let l = 1; l <= h; l++) { let g = 0; for (let i = l; i < d.length; i++) g += (d[i] - mu) * (d[i - l] - mu); g /= d.length; lr += 2 * (1 - l / (h + 1)) * g; }
      cell.d[m] = mu; cell.dm[m] = mu / Math.sqrt(Math.max(lr, 1e-30) / d.length);
      cell.h1[m] = D.mean(d.filter((_, i) => idx[i] < mid)); cell.h2[m] = D.mean(d.filter((_, i) => idx[i] >= mid));
      cell.cov[m] = D.mean(idx.map(t => { const y = Math.log(A.c[t + h] / A.c[t]); return isFinite(y) && Math.abs(y) <= 1.96 * Math.sqrt(F[m][hi][t]) ? 1 : 0; })); }
    cells.push(cell); });
}
const out = { cells: cells.length, assets: new Set(cells.map(c => c.a)).size, summary: [] };
for (const h of HS) for (const m of MODELS.filter(m => m !== 'EWMA')) { const C = cells.filter(c => c.h === h), d = C.map(c => c.d[m]), mu = D.mean(d), sd = Math.sqrt(D.mean(d.map(x => (x - mu) ** 2))), tt = mu / (sd / Math.sqrt(d.length));
  const ps = C.map(c => D.normP(c.dm[m])), pass = D.bh(ps), winSig = C.filter((c, i) => pass[i] && c.d[m] > 0).length, loseSig = C.filter((c, i) => pass[i] && c.d[m] < 0).length;
  const byCls = {}; for (const k of ['stock', 'fund', 'gold', 'fx', 'index']) { const q = C.filter(c => c.cls === k); if (q.length) byCls[k] = { n: q.length, gain: +D.mean(q.map(c => c.d[m])).toFixed(4), win: +(q.filter(c => c.d[m] > 0).length / q.length).toFixed(3) }; }
  const s = { h, model: m, n: C.length, gain: +mu.toFixed(4), t: +tt.toFixed(1), winShare: +(C.filter(c => c.d[m] > 0).length / C.length).toFixed(3), sigWin: winSig, sigLose: loseSig,
    h1: +D.mean(C.map(c => c.h1[m])).toFixed(4), h2: +D.mean(C.map(c => c.h2[m])).toFixed(4), cov95: +D.mean(C.map(c => c.cov[m])).toFixed(3), byCls };
  s.promote = s.gain >= 0.02 && s.winShare >= 0.6 && s.h1 > 0 && s.h2 > 0 && Math.abs(s.t) >= 2; out.summary.push(s); }
for (const h of HS) out.summary.push({ h, model: 'EWMA', cov95: +D.mean(cells.filter(c => c.h === h).map(c => c.cov.EWMA)).toFixed(3) });
fs.writeFileSync(__dirname + '/f2-results.json', JSON.stringify(out, null, 1));
console.log(out.cells, out.assets); out.summary.forEach(s => console.log(JSON.stringify(s)));
