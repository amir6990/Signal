// directive 38, phase 2 — per-asset models, pooled by date block within a family, judged separately from the AMMIM tests (A).
//   C: volatility  HAR-RV (Parkinson inputs), GJR-GARCH(1,1), EGARCH(1,1)  vs EWMA 0.94   (QLIKE on realized mean r² over the next h sessions)
//   B: direction   Theta (log price, SES + half-slope drift)               vs expanding up-frequency   (log-loss)   [SARIMA: not implemented]
// usage: FAM=gold,fx H=5,20 node phase2.js   (DATA_DIR, OUT, LEAK=1 for the leak test).  Pre-registration: d38/PREREGISTRATION.md (tests B, C).
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, 'am.js'), 'utf8').split('const FAMS')[0];
const boot_ = new Function('require', '__dirname', 'process', src + '; return { family, AL };')(require, __dirname, process); const family = boot_.family, AL = boot_.AL;
const OUT = process.env.OUT || path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const FAMS = (process.env.FAM || 'gold,fx,world,index,crypto,cmdty').split(','), HS = (process.env.H || '5,20').split(',').map(Number), STEP = 5, MIN = 750;
// ---------- helpers
function nm(f, x0, it) { const n = x0.length, S = [x0.slice()]; for (let i = 0; i < n; i++) { const p = x0.slice(); p[i] += Math.max(0.05, Math.abs(p[i]) * 0.2); S.push(p); } let V = S.map(f);
  for (let k = 0; k < (it || 160); k++) { const o = V.map((v, i) => i).sort((a, b) => V[a] - V[b]), s = o.map(i => S[i]), v = o.map(i => V[i]); for (let i = 0; i <= n; i++) { S[i] = s[i]; V[i] = v[i]; }
    const c = new Array(n).fill(0); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += S[i][j] / n; const mv = (a, t) => c.map((cj, j) => cj + t * (a[j] - cj)), r = mv(S[n], -1), fr = f(r);
    if (fr < V[0]) { const e = mv(S[n], -2), fe = f(e); if (fe < fr) { S[n] = e; V[n] = fe; } else { S[n] = r; V[n] = fr; } } else if (fr < V[n - 1]) { S[n] = r; V[n] = fr; } else { const q = mv(S[n], 0.5), fq = f(q); if (fq < V[n]) { S[n] = q; V[n] = fq; } else for (let i = 1; i <= n; i++) { S[i] = S[0].map((a, j) => a + 0.5 * (S[i][j] - a)); V[i] = f(S[i]); } } }
  let b = 0; for (let i = 1; i <= n; i++) if (V[i] < V[b]) b = i; return S[b]; }
const ncdf = z => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2), p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
const qlike = (R, f) => Math.log(f) + R / f;
// GJR: s2_t = w + (a + g*1[r<0]) r_{t-1}² + b s2_{t-1}, variance targeting
function gjrFilter(r, th, v) { const a = th[0], g = th[1], b = th[2], w = v * (1 - a - g / 2 - b); let s = v; const out = [s]; for (let i = 0; i < r.length; i++) { s = w + (a + (r[i] < 0 ? g : 0)) * r[i] * r[i] + b * s; out.push(s); } return { s2: out, w }; }
function gjrFit(r) { const v = r.reduce((a, x) => a + x * x, 0) / r.length;
  const f = th => { const a = th[0], g = th[1], b = th[2]; if (a < 0 || b < 0 || a + g < 0 || a + g / 2 + b > 0.998 || b > 0.999) return 1e12; const w = v * (1 - a - g / 2 - b); let s = v, ll = 0; for (let i = 0; i < r.length; i++) { if (s <= 1e-14) return 1e12; ll += Math.log(s) + r[i] * r[i] / s; s = w + (a + (r[i] < 0 ? g : 0)) * r[i] * r[i] + b * s; } return ll; };
  return { th: nm(f, [0.05, 0.05, 0.88]), v }; }
// EGARCH: ln s2_t = w + b ln s2_{t-1} + a(|z|-E|z|) + g z
function egFilter(r, th, lv) { const w = th[0], b = th[1], a = th[2], g = th[3], Ez = Math.sqrt(2 / Math.PI); let l = lv; const out = [l]; for (let i = 0; i < r.length; i++) { const z = r[i] / Math.sqrt(Math.exp(l)); l = w + b * l + a * (Math.abs(z) - Ez) + g * z; if (!isFinite(l)) l = lv; l = Math.max(-40, Math.min(5, l)); out.push(l); } return out; }
function egFit(r) { const v = r.reduce((a, x) => a + x * x, 0) / r.length, lv = Math.log(v), Ez = Math.sqrt(2 / Math.PI);
  const f = th => { if (Math.abs(th[1]) > 0.999) return 1e12; let l = lv, ll = 0; for (let i = 0; i < r.length; i++) { const s = Math.exp(l); ll += l + r[i] * r[i] / s; const z = r[i] / Math.sqrt(s); l = th[0] + th[1] * l + th[2] * (Math.abs(z) - Ez) + th[3] * z; if (!isFinite(l)) return 1e12; l = Math.max(-40, Math.min(5, l)); } return ll; };
  return { th: nm(f, [lv * (1 - 0.95), 0.95, 0.1, -0.03]), lv }; }
function egForecast(th, l1, h) { // mean daily variance over the next h sessions, Monte Carlo (fixed seed)
  const Ez = Math.sqrt(2 / Math.PI); let seed = 12345; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, nrm = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const P = 120; let tot = 0; for (let p = 0; p < P; p++) { let l = l1, acc = 0; for (let k = 0; k < h; k++) { acc += Math.exp(l); const z = nrm(); l = th[0] + th[1] * l + th[2] * (Math.abs(z) - Ez) + th[3] * z; l = Math.max(-40, Math.min(5, l)); } tot += acc / h; } return tot / P; }
function ols(X, y) { const k = X[0].length, A = Array.from({ length: k }, () => new Array(k + 1).fill(0)); for (let i = 0; i < X.length; i++) for (let a = 0; a < k; a++) { for (let b = 0; b < k; b++) A[a][b] += X[i][a] * X[i][b]; A[a][k] += X[i][a] * y[i]; }
  for (let a = 0; a < k; a++) A[a][a] += 1e-12; for (let a = 0; a < k; a++) { let p = a; for (let i = a + 1; i < k; i++) if (Math.abs(A[i][a]) > Math.abs(A[p][a])) p = i; [A[a], A[p]] = [A[p], A[a]]; for (let i = 0; i < k; i++) if (i !== a) { const f = A[i][a] / A[a][a]; for (let j = a; j <= k; j++) A[i][j] -= f * A[a][j]; } } return A.map((r, i) => r[k] / r[i]); }
// Theta (Hyndman–Billah form) on log price: SES level + half the OLS slope drift
function thetaFc(lp, h) { const y = lp.slice(-250), T = y.length; let best = null, bs = 1e99; for (let a = 0.05; a < 0.96; a += 0.1) { let l = y[0], s = 0; for (let t = 1; t < T; t++) { const e = y[t] - l; s += e * e; l += a * e; } if (s < bs) { bs = s; best = a; } }
  let l = y[0]; for (let t = 1; t < T; t++) l += best * (y[t] - l); let mx = (T - 1) / 2, my = y.reduce((a, b) => a + b, 0) / T, sxy = 0, sxx = 0; for (let t = 0; t < T; t++) { sxy += (t - mx) * (y[t] - my); sxx += (t - mx) * (t - mx); } const b0 = sxy / sxx;
  const a = best; return l + 0.5 * b0 * (h - 1 + 1 / a - Math.pow(1 - a, T) / a) - y[T - 1]; }

// SARIMA(p,0,q)(1,0,1)_5 on log returns (d = 1 on log price), p,q in {0,1} chosen by AIC on the training window; CSS estimation (Nelder–Mead)
function sarmaRes(x, th, ord) { const [p, q] = ord, ph = p ? th[0] : 0, tt = q ? th[p] : 0, Ph = th[p + q], Th = th[p + q + 1], n = x.length, e = new Array(n).fill(0); let ss = 0;
  for (let t = 0; t < n; t++) { const g = (a, k) => (t - k >= 0 ? a[t - k] : 0); const ar = ph * g(x, 1) + Ph * g(x, 5) - ph * Ph * g(x, 6), ma = tt * g(e, 1) + Th * g(e, 5) + tt * Th * g(e, 6); e[t] = x[t] - ar - ma; if (t >= 6) ss += e[t] * e[t]; } return { e, ss }; }
function sarimaFit(r) { const c = r.reduce((a, b) => a + b, 0) / r.length, x = r.map(v => v - c); let best = null;
  [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(ord => { const k = ord[0] + ord[1] + 2, f = th => { if (th.some(v => Math.abs(v) > 0.98)) return 1e12; return sarmaRes(x, th, ord).ss; }, th = nm(f, new Array(k).fill(0.05), 120), ss = f(th), aic = x.length * Math.log(ss / x.length) + 2 * k; if (!best || aic < best.aic) best = { ord, th, aic }; }); best.c = c; return best; }
function sarimaFc(r, M, h) { const x = r.map(v => v - M.c), { e } = sarmaRes(x, M.th, M.ord), [p, q] = M.ord, ph = p ? M.th[0] : 0, tt = q ? M.th[p] : 0, Ph = M.th[p + q], Th = M.th[p + q + 1], xs = x.slice(), es = e.slice(); let sum = 0; const n0 = x.length;
  for (let k = 0; k < h; k++) { const t = n0 + k, g = (a, j) => (t - j >= 0 ? a[t - j] : 0), v = ph * g(xs, 1) + Ph * g(xs, 5) - ph * Ph * g(xs, 6) + tt * g(es, 1) + Th * g(es, 5) + tt * Th * g(es, 6); xs.push(v); es.push(0); sum += v + M.c; } return sum; }
// ---------- per asset forecasts at origins t (info up to and including t only)
function assetRun(A, h, cut) { const n = cut || A.c.length, c = A.c.slice(0, n), lh = A.h.slice(0, n), ll = A.l.slice(0, n), r = [0]; for (let i = 1; i < n; i++) r.push(Math.log(c[i] / c[i - 1]));
  const pk = lh.map((x, i) => { const a = Math.log(Math.max(x, ll[i]) / Math.min(x, ll[i])); return a * a / (4 * Math.LN2); });
  const rr = r.map(x => x * x), cs = [0]; rr.forEach(x => cs.push(cs[cs.length - 1] + x)); const ps = [0]; pk.forEach(x => ps.push(ps[ps.length - 1] + x));
  const mean = (S, a, b) => (S[b + 1] - S[a]) / (b - a + 1); const O = [];
  let ew = []; { let s = rr.slice(1, 60).reduce((a, b) => a + b, 0) / 59; ew[0] = s; for (let i = 1; i < n; i++) { s = 0.94 * s + 0.06 * rr[i]; ew[i] = s; } }
  let sar = null, sarAt = -1, gj = null, eg = null, gjAt = -1, egAt = -1, har = null, harAt = -1, hx = [], hy = [];
  for (let t = MIN; t + h < n; t += STEP) { const R = mean(cs, t + 1, t + h), o = { t, d: A.d[t], R, ewma: ew[t], cr: Math.log(c[t + h] / c[t]) };
    const feat = tt => [1, pk[tt], mean(ps, tt - 4, tt), mean(ps, tt - 21, tt)];
    if (t - harAt >= 63 * STEP / STEP * 1 || !har) { const X = [], y = []; for (let s = 60; s + h <= t; s += 2) { X.push(feat(s)); y.push(mean(cs, s + 1, s + h)); } if (X.length > 100) { har = ols(X, y); harAt = t; } }
    if (har) { const f = feat(t); o.har = Math.max(1e-10, har[0] * f[0] + har[1] * f[1] + har[2] * f[2] + har[3] * f[3]); }
    const w0 = Math.max(1, t - 999), rw = r.slice(w0, t + 1);
    if (t - gjAt >= 250 || !gj) { gj = gjrFit(rw); gjAt = t; } { const F = gjrFilter(rw, gj.th, gj.v), s1 = F.s2[F.s2.length - 1], ph = gj.th[0] + gj.th[1] / 2 + gj.th[2]; let sum = 0; for (let k = 1; k <= h; k++) sum += gj.v + Math.pow(ph, k - 1) * (s1 - gj.v); o.gjr = Math.max(1e-10, sum / h); }
    if (t - egAt >= 250 || !eg) { eg = egFit(rw); egAt = t; } { const L = egFilter(rw, eg.th, eg.lv); o.egarch = Math.max(1e-10, egForecast(eg.th, L[L.length - 1], h)); }
    // direction
    o.up = c[t + h] > c[t] ? 1 : 0; const lp = c.slice(0, t + 1).map(Math.log), fc = thetaFc(lp, h), sd = Math.sqrt(Math.max(1e-12, mean(cs, t - 59, t) * h)); o.pTheta = Math.min(0.99, Math.max(0.01, ncdf(fc / sd))); { let dm = 0; for (let k = Math.max(1, t - 249); k <= t; k++) dm += r[k]; dm /= Math.min(250, t); o.pDrift = Math.min(0.99, Math.max(0.01, ncdf(dm * h / sd))); }
    if (t - sarAt >= 250 || !sar) { sar = sarimaFit(r.slice(Math.max(1, t - 749), t + 1)); sarAt = t; } { const fcS = sarimaFc(r.slice(Math.max(1, t - 749), t + 1), sar, h); o.pSar = Math.min(0.99, Math.max(0.01, ncdf(fcS / sd))); }
    O.push(o); }
  // expanding up-frequency of completed outcomes (purged: only origins whose outcome is known by t)
  let ups = 0, cnt = 0, j = 0; O.forEach((o, i) => { while (j < i && O[j].t + h <= o.t) { ups += O[j].up; cnt++; j++; } o.pBase = cnt > 20 ? Math.min(0.99, Math.max(0.01, ups / cnt)) : 0.5; }); return O; }
// ---------- pooled judgement
function judgeFam(runs, h) { const dates = {}; runs.forEach(O => O.forEach(o => { (dates[o.t] = dates[o.t] || []).push(o); }));
  const T = Object.keys(dates).map(Number).sort((a, b) => a - b); if (T.length < 60) return null; const blk = Math.max(4, Math.ceil(h / STEP) * 2);
  const MODS = { HAR: ['vol', 'har'], GJR: ['vol', 'gjr'], EGARCH: ['vol', 'egarch'], THETA: ['dir', 'pTheta'], SARIMA: ['dir', 'pSar'], DRIFT: ['dir', 'pDrift'] }, res = {};
  Object.keys(MODS).forEach(m => { const [kind, key] = MODS[m], D = []; T.forEach(t => { let s = 0, k = 0; dates[t].forEach(o => { if (o[key] == null) return; let d; if (kind === 'vol') d = qlike(o.R, o.ewma) - qlike(o.R, o[key]); else { const L = (p) => -(o.up ? Math.log(p) : Math.log(1 - p)); d = L(o.pBase) - L(o[key]); } if (!isFinite(d)) return; s += d; k++; }); if (k) D.push(s / k); });
    const n = D.length, nv = Math.floor(n * 0.7), V = D.slice(0, nv), H = D.slice(nv), mean = a => a.reduce((x, y) => x + y, 0) / a.length, th = [0, Math.floor(n / 3), Math.floor(2 * n / 3), n].slice(0, 4), thirds = [0, 1, 2].map(i => mean(D.slice(th[i], th[i + 1])));
    const b = AL.boot(H, blk, 2000, 17); res[m] = { kind, n, nVal: nv, valMean: mean(V), holdMean: mean(H), thirds, nPos: thirds.filter(x => x > 0).length, p: b ? b.p : 1, indep: Math.floor(H.length * STEP / h) }; });
  { const cov = {}; ['ewma', 'har', 'gjr', 'egarch'].forEach(k => { let a = 0, n = 0; T.forEach(t => dates[t].forEach(o => { if (o[k] == null || !isFinite(o.cr)) return; n++; if (Math.abs(o.cr) <= 1.2816 * Math.sqrt(h * o[k])) a++; })); cov[k] = { cov: n ? a / n : null, n }; }); res._cov = cov; }
  [['SARIMA', 'pSar'], ['THETA', 'pTheta']].forEach(([m, key]) => { const D = []; T.forEach(t => { let s = 0, k = 0; dates[t].forEach(o => { if (o[key] == null || o.pDrift == null) return; const L = p => -(o.up ? Math.log(p) : Math.log(1 - p)), d = L(o.pDrift) - L(o[key]); if (!isFinite(d)) return; s += d; k++; }); if (k) D.push(s / k); });
    const nv = Math.floor(D.length * 0.7), H = D.slice(nv), b = AL.boot(H, blk, 2000, 19), mean = a => a.reduce((x, y) => x + y, 0) / a.length; res[m + '|DRIFT'] = { kind: 'inc', n: D.length, valMean: mean(D.slice(0, nv)), holdMean: mean(H), p: b ? b.p : 1, indep: Math.floor(H.length * STEP / h), nPos: 0, thirds: [] }; });
  return res; }
// ---------- main
const results = {}; for (const f of FAMS) { const F = family(f), t0 = Date.now(); results[f] = {};
  for (const h of HS) { const runs = F.A.filter(a => a.c.length > MIN + 100).map(a => assetRun(a, h)); const J = judgeFam(runs, h); results[f][h] = J;
    if (process.env.LEAK) { let diff = 0, chk = 0; F.A.filter(a => a.c.length > MIN + 100).forEach((a, i) => { const cut = Math.floor(a.c.length * 0.8), P = assetRun(a, h, cut), Q = runs[i]; P.forEach(o => { const q = Q.find(x => x.t === o.t); if (!q || o.t + h >= cut) return; chk++; ['har', 'gjr', 'egarch', 'pTheta', 'pSar', 'ewma'].forEach(k => { if (Math.abs(o[k] - q[k]) > 1e-9 * Math.max(1, Math.abs(q[k]))) diff++; }); }); }); console.log(f, 'h' + h, 'leak test: forecasts compared', chk, 'differences', diff); }
    console.log(f, 'h' + h, J ? Object.keys(J).filter(m => m[0] !== '_').map(m => m + ' hold' + J[m].holdMean.toFixed(4) + ' p' + J[m].p.toFixed(3) + ' thirds+' + J[m].nPos).join(' | ') : 'too short', ((Date.now() - t0) / 1000).toFixed(0) + 's'); } }
fs.writeFileSync(path.join(OUT, 'phase2-' + (process.env.TAG || FAMS.join('_')) + '.json'), JSON.stringify({ at: Date.now(), hs: HS, results }));
