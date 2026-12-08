// G2: end-of-correction hazard. Events as d47/E1. Benchmark = E1 table (depth tercile x tau tercile cell mean, training only). Candidate = ridge-logistic.
const D = require('../d49/data.js'), L = require('../lib/load.js'), fs = require('fs');
const H = 40, ASSETS = D.daily().filter(a => a.cls !== 'fund' || false);
const ix = ASSETS.find(a => a.key === 'i:tedpix'), usd = ASSETS.find(a => a.sym === 'price_dollar_rl');
const at = (A, d) => { let lo = 0, hi = A.d.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (A.d[m] <= d) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
const ixdd = A => { let pk = 0; return A.c.map(c => { pk = Math.max(pk, c); return c / pk - 1; }); };
const IXDD = ixdd(ix);
const ev = [];
for (const A of ASSETS) { const c = A.c, n = c.length; if (n < 1000 || c.some(v => !(v > 0))) continue;
  const lr = new Float64Array(n); for (let i = 1; i < n; i++) lr[i] = Math.log(c[i] / c[i - 1]);
  let pk = 0, pki = 0, tr = 1e99, tri = 0, last = -99;
  for (let t = 250; t < n - H; t++) { if (c[t] >= pk) { pk = c[t]; pki = t; tr = c[t]; tri = t; } if (c[t] < tr) { tr = c[t]; tri = t; }
    const dd = 1 - c[t] / pk, tau = t - pki; if (dd < 0.10) continue;
    let s20 = 0, s120 = 0; for (let k = t - 19; k <= t; k++) s20 += lr[k] ** 2; for (let k = t - 119; k <= t; k++) s120 += lr[k] ** 2; const sg = Math.sqrt(s20 / 20) * Math.sqrt(20);
    const b = c[t] / tr - 1; if (b < Math.max(0.05, sg) || !(sg > 0) || t - last < 10) continue; last = t;
    let nl = 0; for (let k = 1; k <= H; k++) if (c[t + k] < tr) { nl = 1; break; }
    const ti = at(ix, A.d[t]), ui = at(usd, A.d[t]); if (ti < 20 || ui < 20) continue;
    const val = A.v, v20 = val.slice(t - 19, t + 1).reduce((s, x) => s + x, 0) / 20, v120 = val.slice(t - 119, t + 1).reduce((s, x) => s + x, 0) / 120;
    ev.push({ a: A.key, d: A.d[t], end: A.d[t + H], dd, tau, nl, pB: Math.min(0.999, Math.max(0.001, D.normP(b / (sg / Math.sqrt(20) * Math.sqrt(H))))), x: [dd / (sg || 1), Math.log(1 + tau), b / (sg || 1), Math.log(1 + t - tri), s120 > 0 ? Math.log(s20 / 20 / (s120 / 120)) : 0, Math.log(c[t] / c[t - 5]) / (sg || 1), IXDD[ti], Math.log(ix.c[ti] / ix.c[ti - 20]), Math.log(usd.c[ui] / usd.c[ui - 20]), v120 > 0 && v20 > 0 && A.key[0] === 's' ? Math.log(v20 / v120) : 0] }); } }
const yr = e => Math.floor(e.d / 10000), years = [...new Set(ev.map(yr))].sort(), terc = (v, cuts) => v < cuts[0] ? 0 : v < cuts[1] ? 1 : 2;
function logit(X, y, lam) { const k = X[0].length + 1; let w = new Array(k).fill(0);
  for (let it = 0; it < 15; it++) { const g = new Array(k).fill(0), Hh = Array.from({ length: k }, () => new Array(k).fill(0));
    for (let i = 0; i < X.length; i++) { const x = [1].concat(X[i]); let z = 0; for (let j = 0; j < k; j++) z += w[j] * x[j]; const p = 1 / (1 + Math.exp(-z)), q = p * (1 - p); for (let j = 0; j < k; j++) { g[j] += (p - y[i]) * x[j]; for (let l = 0; l < k; l++) Hh[j][l] += q * x[j] * x[l]; } }
    for (let j = 1; j < k; j++) { g[j] += lam * w[j]; Hh[j][j] += lam; } Hh[0][0] += 1e-9; const A = Hh.map((r, i) => r.concat([g[i]]));
    for (let p = 0; p < k; p++) { let m = p; for (let q = p + 1; q < k; q++) if (Math.abs(A[q][p]) > Math.abs(A[m][p])) m = q; [A[p], A[m]] = [A[m], A[p]]; for (let q = p + 1; q < k; q++) { const f = A[q][p] / A[p][p]; for (let j = p; j <= k; j++) A[q][j] -= f * A[p][j]; } }
    const dx = new Array(k).fill(0); for (let p = k - 1; p >= 0; p--) { let s = A[p][k]; for (let j = p + 1; j < k; j++) s -= A[p][j] * dx[j]; dx[p] = s / A[p][p]; } let mx = 0; for (let j = 0; j < k; j++) { w[j] -= dx[j]; mx = Math.max(mx, Math.abs(dx[j])); } if (mx < 1e-6) break; }
  return w; }
const FSETS = JSON.parse(process.env.FS || 'null'); if (FSETS) ev.forEach(e => e.x = FSETS.map(j => e.x[j]));
const oos = [];
for (const Y of years) { const ys = Y * 10000, tr = ev.filter(e => e.end < ys), te = ev.filter(e => yr(e) === Y); if (tr.length < 1500 || !te.length) continue;
  const dc = (a => [a[Math.floor(a.length / 3)], a[Math.floor(2 * a.length / 3)]])(tr.map(e => e.dd).sort((a, b) => a - b)), tc = (a => [a[Math.floor(a.length / 3)], a[Math.floor(2 * a.length / 3)]])(tr.map(e => e.tau).sort((a, b) => a - b));
  const cell = Array.from({ length: 9 }, () => [0, 0]); tr.forEach(e => { const q = cell[terc(e.dd, dc) * 3 + terc(e.tau, tc)]; q[0] += e.nl; q[1]++; });
  const mu = tr[0].x.map((_, j) => D.mean(tr.map(e => e.x[j]))), sd = tr[0].x.map((_, j) => Math.sqrt(D.mean(tr.map(e => (e.x[j] - mu[j]) ** 2))) || 1), S = e => e.x.map((v, j) => Math.max(-5, Math.min(5, (v - mu[j]) / sd[j])));
  const w = logit(tr.map(S), tr.map(e => e.nl), tr.length * 0.01);
  te.forEach(e => { const q = cell[terc(e.dd, dc) * 3 + terc(e.tau, tc)], z = [1].concat(S(e)).reduce((s, v, j) => s + v * w[j], 0); oos.push({ pB: e.pB, d: e.d, ym: Math.floor(e.d / 100), y: e.nl, pT: q[1] ? q[0] / q[1] : D.mean(tr.map(x => x.nl)), pM: 1 / (1 + Math.exp(-z)) }); }); }
const med = oos.map(o => o.d).sort((a, b) => a - b)[oos.length >> 1], br = (q, k) => D.mean(q.map(o => (o[k] - o.y) ** 2)), bss = q => 1 - br(q, 'pM') / br(q, 'pT');
const auc = (p, y) => { const o = p.map((v, i) => [v, y[i]]).sort((a, b) => a[0] - b[0]); let r = 0, np = 0, nn = 0; o.forEach(([, yy], i) => { if (yy) { r += i + 1; np++; } else nn++; }); return (r - np * (np + 1) / 2) / (np * nn); };
const bt = D.clusterBoot(oos, o => o.ym, bss, 500), h1 = oos.filter(o => o.d < med), h2 = oos.filter(o => o.d >= med);
const bssB = q => 1 - br(q, 'pM') / br(q, 'pB'), btB = D.clusterBoot(oos, o => o.ym, bssB, 500);
const res = { barrier: { brier: +br(oos, 'pB').toFixed(4), auc: +auc(oos.map(o => o.pB), oos.map(o => o.y)).toFixed(4), bssModelVsBarrier: +btB.est.toFixed(4), ci: [+btB.lo.toFixed(4), +btB.hi.toFixed(4)], p: btB.p, bssBarrierVsTable: +(1 - br(oos, 'pB') / br(oos, 'pT')).toFixed(4) }, events: ev.length, oos: oos.length, from: Math.min(...oos.map(o => o.d)), base: +D.mean(oos.map(o => o.y)).toFixed(3), bssVsTable: +bt.est.toFixed(4), ci: [+bt.lo.toFixed(4), +bt.hi.toFixed(4)], p: bt.p, bssH1: +bss(h1).toFixed(4), bssH2: +bss(h2).toFixed(4), aucModel: +auc(oos.map(o => o.pM), oos.map(o => o.y)).toFixed(4), aucTable: +auc(oos.map(o => o.pT), oos.map(o => o.y)).toFixed(4), brierModel: +br(oos, 'pM').toFixed(4), brierTable: +br(oos, 'pT').toFixed(4), brierClimat: +D.mean(oos.map(o => (o.y - D.mean(oos.map(z => z.y))) ** 2)).toFixed(4) };
res.byYear = [...new Set(oos.map(o => Math.floor(o.d / 10000)))].sort().map(y => { const q = oos.filter(o => Math.floor(o.d / 10000) === y); return { y, n: q.length, bssTable: +bss(q).toFixed(3), bssBarrier: +bssB(q).toFixed(3), base: +D.mean(q.map(o => o.y)).toFixed(3) }; }); res.features = FSETS || 'all10'; res.months = new Set(oos.map(o => o.ym)).size;
res.promote = res.bssVsTable >= 0.02 && bt.p < 0.05 && res.bssH1 > 0 && res.bssH2 > 0;
fs.writeFileSync(__dirname + (FSETS ? '/g2-ablation-stockonly.json' : '/g2-results.json'), JSON.stringify(res, null, 1)); console.log(res);
