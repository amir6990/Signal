// F3: direction forecasting per group x horizon vs climatology. Walk-forward by calendar year, purged. Models: CLIM (bench), MOM, REV, RIDGE, ENS.
const D = require('./data.js'), fs = require('fs');
const HS = [5, 20, 60], STEP = 5;
const all = D.daily(), byKey = Object.fromEntries(all.map(a => [a.key, a]));
// cross-asset daily maps (date -> close)
const mapOf = a => { const m = new Map(); a.d.forEach((d, i) => m.set(d, a.c[i])); return m; };
const USD = byKey['g:price_dollar_rl'], OZ = byKey['g:ons'], IX = byKey['i:tedpix'];
function xret(A, dates, look) { // return over `look` calendar-aligned bars of series A ending at date (last available <= date)
  const out = new Map(); let j = 0; for (const d of dates) { while (j + 1 < A.d.length && A.d[j + 1] <= d) j++; out.set(d, A.d[j] <= d && j - look >= 0 ? Math.log(A.c[j] / A.c[j - look]) : NaN); } return out; }
const calendar = IX.d.filter((_, i) => i % STEP === 0), calSet = new Set(calendar);
const allDates = [...new Set(all.flatMap(a => a.d))].sort((a, b) => a - b);
const X = { u20: xret(USD, allDates, 20), u60: xret(USD, allDates, 60), o20: xret(OZ, allDates, 20), i20: xret(IX, allDates, 20) };
const FN = ['r5', 'r20', 'r60', 'r120', 'vr', 'dd', 'tau', 'm50', 'm200', 'rsi', 'vz', 'u20', 'u60', 'o20', 'i20'];
function feats(A) { const c = A.c, n = c.length, rows = [], L = i => Math.log(c[i]);
  const rsi = new Array(n).fill(NaN); { let u = 0, d = 0; for (let i = 1; i < n; i++) { const x = c[i] - c[i - 1], up = Math.max(x, 0), dn = Math.max(-x, 0); if (i <= 14) { u += up / 14; d += dn / 14; if (i === 14) rsi[i] = d === 0 ? 100 : 100 - 100 / (1 + u / d); } else { u = (u * 13 + up) / 14; d = (d * 13 + dn) / 14; rsi[i] = d === 0 ? 100 : 100 - 100 / (1 + u / d); } } }
  const r = c.map((x, i) => i ? Math.log(x / c[i - 1]) : 0), sq = r.map(x => x * x), cs = [0], cc = [0], cv = [0]; for (let i = 0; i < n; i++) { cs.push(cs[i] + sq[i]); cc.push(cc[i] + c[i]); cv.push(cv[i] + (A.v[i] || 0)); }
  for (let t = 250; t < n; t++) { if (!calSet.has(A.d[t])) continue; let pk = 0, pki = 0; for (let k = t - 249; k <= t; k++) if (c[k] >= pk) { pk = c[k]; pki = k; }
    const v20 = (cs[t + 1] - cs[t - 19]) / 20, v120 = (cs[t + 1] - cs[t - 119]) / 120, ma50 = (cc[t + 1] - cc[t - 49]) / 50, ma200 = (cc[t + 1] - cc[t - 199]) / 200, val20 = (cv[t + 1] - cv[t - 19]) / 20, val120 = (cv[t + 1] - cv[t - 119]) / 120;
    const f = { r5: L(t) - L(t - 5), r20: L(t) - L(t - 20), r60: L(t) - L(t - 60), r120: L(t) - L(t - 120), vr: v120 > 0 && v20 > 0 ? Math.log(v20 / v120) : 0, dd: c[t] / pk - 1, tau: (t - pki) / 250,
      m50: Math.log(c[t] / ma50), m200: Math.log(c[t] / ma200), rsi: (rsi[t] - 50) / 50, vz: val120 > 0 && val20 > 0 ? Math.log(val20 / val120) : 0,
      u20: X.u20.get(A.d[t]), u60: X.u60.get(A.d[t]), o20: X.o20.get(A.d[t]), i20: X.i20.get(A.d[t]) };
    const y = {}; HS.forEach(h => { if (t + h < n) y[h] = Math.log(c[t + h] / c[t]); });
    const v = FN.map(k => f[k]); if (v.every(isFinite)) rows.push({ a: A.key, d: A.d[t], ye: t + h0(n, t), x: v, y, dEnd: HS.map(h => t + h < n ? A.d[t + h] : 99999999) }); }
  return rows; }
const h0 = () => 0;
function logit(Xs, y, lam, w0) { // Newton-IRLS ridge logistic; Xs rows already standardised, intercept unpenalised
  const k = Xs[0].length + 1; let w = w0 || new Array(k).fill(0);
  for (let it = 0; it < 12; it++) { const g = new Array(k).fill(0), H = Array.from({ length: k }, () => new Array(k).fill(0));
    for (let i = 0; i < Xs.length; i++) { const x = [1].concat(Xs[i]); let z = 0; for (let j = 0; j < k; j++) z += w[j] * x[j]; const p = 1 / (1 + Math.exp(-z)), q = p * (1 - p);
      for (let j = 0; j < k; j++) { g[j] += (p - y[i]) * x[j]; for (let l = j; l < k; l++) H[j][l] += q * x[j] * x[l]; } }
    for (let j = 0; j < k; j++) for (let l = 0; l < j; l++) H[j][l] = H[l][j]; for (let j = 1; j < k; j++) { g[j] += lam * w[j]; H[j][j] += lam; } H[0][0] += 1e-9;
    // solve H dx = g
    const A = H.map((r, i) => r.concat([g[i]])); for (let p = 0; p < k; p++) { let m = p; for (let q = p + 1; q < k; q++) if (Math.abs(A[q][p]) > Math.abs(A[m][p])) m = q; [A[p], A[m]] = [A[m], A[p]]; for (let q = p + 1; q < k; q++) { const f = A[q][p] / A[p][p]; for (let j = p; j <= k; j++) A[q][j] -= f * A[p][j]; } }
    const dx = new Array(k).fill(0); for (let p = k - 1; p >= 0; p--) { let s = A[p][k]; for (let j = p + 1; j < k; j++) s -= A[p][j] * dx[j]; dx[p] = s / A[p][p]; }
    let mx = 0; for (let j = 0; j < k; j++) { w[j] -= dx[j]; mx = Math.max(mx, Math.abs(dx[j])); } if (mx < 1e-6) break; }
  return w; }
const pred = (w, x) => { let z = w[0]; for (let j = 0; j < x.length; j++) z += w[j + 1] * x[j]; return 1 / (1 + Math.exp(-z)); };
function auc(p, y) { const o = p.map((v, i) => [v, y[i]]).sort((a, b) => a[0] - b[0]); let r = 0, np = 0, nn = 0; o.forEach(([, yy], i) => { if (yy) { r += i + 1; np++; } else nn++; }); return np && nn ? (r - np * (np + 1) / 2) / (np * nn) : NaN; }
const GROUPS = { stock: a => a.cls === 'stock', fund: a => a.cls === 'fund', gold: a => a.cls === 'gold', fx: a => a.cls === 'fx', index: a => a.cls === 'index' };
const MODELS = { MOM: ['r60', 'r120'], REV: ['r5'], RIDGE: FN };
const results = [], icRes = [];
for (const [g, sel] of Object.entries(GROUPS)) {
  let rows = all.filter(sel).flatMap(feats); if (!rows.length) continue;
  if (g === 'gold' || g === 'fx' || g === 'index') rows.forEach(r => r.x[FN.indexOf('vz')] = 0);
  const years = [...new Set(rows.map(r => Math.floor(r.d / 10000)))].sort(), firstY = years[0];
  for (const [hi, h] of HS.entries()) {
    const oos = []; // {d, a, y, ret, p:{}}
    for (const Y of years) { if (Y < firstY + 3) continue; const ys = Y * 10000, train = rows.filter(r => r.dEnd[hi] < ys && r.y[h] !== undefined), test = rows.filter(r => r.d >= ys && r.d < ys + 10000 && r.y[h] !== undefined);
      if (train.length < 300 || !test.length) continue;
      const yt = train.map(r => r.y[h] > 0 ? 1 : 0), clim = D.mean(yt), P = {}, ca = {}; train.forEach((r, i) => { const q = ca[r.a] || (ca[r.a] = [0, 0]); q[0] += yt[i]; q[1]++; }); const cla = a => ca[a] && ca[a][1] >= 20 ? (ca[a][0] + clim * 5) / (ca[a][1] + 5) : clim;
      for (const [m, fs_] of Object.entries(MODELS)) { const ix = fs_.map(f => FN.indexOf(f)), mu = ix.map(j => D.mean(train.map(r => r.x[j]))), sd = ix.map((j, q) => Math.sqrt(D.mean(train.map(r => (r.x[j] - mu[q]) ** 2))) || 1);
        const S = r => ix.map((j, q) => Math.max(-5, Math.min(5, (r.x[j] - mu[q]) / sd[q])));
        const sub = train.length > 60000 ? train.filter((_, i) => i % Math.ceil(train.length / 60000) === 0) : train;
        const w = logit(sub.map(S), sub.map(r => r.y[h] > 0 ? 1 : 0), m === 'RIDGE' ? sub.length * 0.01 : 1e-6); P[m] = test.map(r => pred(w, S(r))); }
      test.forEach((r, i) => oos.push({ d: r.d, a: r.a, y: r.y[h] > 0 ? 1 : 0, ret: r.y[h], p: { CLIM: clim, CLA: cla(r.a), MOM: P.MOM[i], REV: P.REV[i], RIDGE: P.RIDGE[i], ENS: (P.MOM[i] + P.REV[i] + P.RIDGE[i]) / 3 } })); }
    if (oos.length < 100) continue;
    const med = oos.map(o => o.d).sort((a, b) => a - b)[oos.length >> 1], br = (q, m) => D.mean(q.map(o => (o.p[m] - o.y) ** 2));
    for (const m of ['MOM', 'REV', 'RIDGE', 'ENS', 'CLA']) {
      const bssA = q => 1 - br(q, m) / br(q, 'CLA'), btA = D.clusterBoot(oos, o => Math.floor(o.d / 100), bssA, 300);
      const bss = q => 1 - br(q, m) / br(q, 'CLIM'), bt = D.clusterBoot(oos, o => Math.floor(o.d / 100), bss, 400);
      const h1 = oos.filter(o => o.d < med), h2 = oos.filter(o => o.d >= med), A = auc(oos.map(o => o.p[m]), oos.map(o => o.y));
      const R = { group: g, h, model: m, n: oos.length, assets: new Set(oos.map(o => o.a)).size, from: oos[0].d, bss: +bt.est.toFixed(4), lo: +bt.lo.toFixed(4), hi: +bt.hi.toFixed(4), p: bt.p, auc: +A.toFixed(4), bssH1: +bss(h1).toFixed(4), bssH2: +bss(h2).toFixed(4), aucH1: +auc(h1.map(o => o.p[m]), h1.map(o => o.y)).toFixed(4), aucH2: +auc(h2.map(o => o.p[m]), h2.map(o => o.y)).toFixed(4), upRate: +D.mean(oos.map(o => o.y)).toFixed(3), bssA: +btA.est.toFixed(4), pA: btA.p, bssAH1: +bssA(h1).toFixed(4), bssAH2: +bssA(h2).toFixed(4) };
      results.push(R);
      if (g === 'stock' || g === 'fund') { // cross-sectional rank IC per date
        const byD = {}; oos.forEach(o => (byD[o.d] = byD[o.d] || []).push(o)); const ics = [];
        const rank = v => { const o = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]), r = new Array(v.length); o.forEach(([, i], k) => r[i] = k); return r; };
        for (const [d, q] of Object.entries(byD)) { if (q.length < 20) continue; const a = rank(q.map(o => o.p[m])), b = rank(q.map(o => o.ret)), ma = D.mean(a), mb = D.mean(b); let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < a.length; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; } ics.push({ d: +d, ic: sab / Math.sqrt(saa * sbb) }); }
        const mi = D.mean(ics.map(x => x.ic)), sd = Math.sqrt(D.mean(ics.map(x => (x.ic - mi) ** 2))), neff = ics.length / Math.max(1, h / STEP), md = ics.map(x => x.d).sort((a, b) => a - b)[ics.length >> 1];
        const yr = {}; ics.forEach(x => (yr[Math.floor(x.d / 10000)] = yr[Math.floor(x.d / 10000)] || []).push(x.ic)); const byYear = Object.fromEntries(Object.entries(yr).map(([y, v]) => [y, +D.mean(v).toFixed(3)]));
        icRes.push({ byYear, group: g, h, model: m, dates: ics.length, ic: +mi.toFixed(4), t: +(mi / sd * Math.sqrt(neff)).toFixed(2), icH1: +D.mean(ics.filter(x => x.d < md).map(x => x.ic)).toFixed(4), icH2: +D.mean(ics.filter(x => x.d >= md).map(x => x.ic)).toFixed(4) }); }
    } }
  console.error('done', g);
}
const pass = D.bh(results.map(r => r.p)), passA = D.bh(results.map(r => r.pA)); results.forEach((r, i) => { r.bh = pass[i]; r.bhA = passA[i]; r.promoteA = r.model !== 'CLA' && r.bhA && r.bssA >= 0.01 && r.bssAH1 > 0 && r.bssAH2 > 0 && r.auc >= 0.53; r.promote = r.model !== 'CLA' && r.bh && r.bss >= 0.01 && r.auc >= 0.53 && r.bssH1 > 0 && r.bssH2 > 0 && r.aucH1 > 0.5 && r.aucH2 > 0.5; });
icRes.forEach(r => r.promote = r.ic >= 0.03 && r.t >= 2 && r.icH1 > 0 && r.icH2 > 0);
fs.writeFileSync(__dirname + '/f3-results.json', JSON.stringify({ direction: results, rankIC: icRes }, null, 1));
results.forEach(r => console.log(r.group.padEnd(6), String(r.h).padStart(2), r.model.padEnd(5), 'n', r.n, 'BSS', r.bss, '[' + r.lo + ',' + r.hi + ']', 'AUC', r.auc, 'h1/h2', r.bssH1, r.bssH2, r.bh ? 'BH' : '', r.promote ? 'PROMOTE' : '', '| vsAssetClim', r.bssA, r.bssAH1, r.bssAH2, r.promoteA ? 'PROMOTE-A' : ''));
icRes.forEach(r => console.log('IC', r.group, r.h, r.model, r.ic, 't', r.t, r.icH1, r.icH2, r.promote ? 'PROMOTE' : '', JSON.stringify(r.byYear)));
