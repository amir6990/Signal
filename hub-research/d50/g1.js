// G1: calibrated ranges. Models GAUSS, FHS-OWN, FHS-POOL, FHS-POOL-W. Coverage 80/95 + pinball loss (in units of the EWMA scale s).
const D = require('../d49/data.js'), fs = require('fs');
const QS = [0.025, 0.10, 0.90, 0.975], ZG = { 0.025: -1.96, 0.10: -1.2816, 0.90: 1.2816, 0.975: 1.96 }, HS = [5, 20, 60];
const qtl = (s, p) => s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))];
const series = D.daily().filter(a => a.cls !== 'fund');
const out = { cells: [] };
for (const h of HS) {
  // per asset: z_t, s_t, vr_t
  const obs = { stock: [], gold: [], fx: [], index: [] }, pool = { stock: [], gold: [], fx: [], index: [] };
  const per = series.map(A => { const n = A.c.length, r = A.c.map((c, i) => { if (!i) return 0; const x = Math.log(c / A.c[i - 1]); return isFinite(x) && Math.abs(x) <= 0.5 ? x : 0; });
    const ew = new Array(n).fill(0); ew[60] = r.slice(1, 61).reduce((s, x) => s + x * x, 0) / 60; for (let t = 61; t < n; t++) ew[t] = 0.94 * ew[t - 1] + 0.06 * r[t] * r[t];
    const cs = [0]; for (let i = 0; i < n; i++) cs.push(cs[i] + r[i]);
    const z = new Array(n).fill(NaN), s = new Array(n).fill(NaN), y = new Array(n).fill(NaN);
    for (let t = 60; t + h < n; t++) { s[t] = Math.sqrt(h * ew[t] + 1e-12); y[t] = Math.log(A.c[t + h] / A.c[t]); z[t] = y[t] / s[t]; if (isFinite(z[t])) pool[A.cls].push({ end: A.d[t + h], z: z[t] }); }
    const vr = t => { if (t < 310) return 1; let v1 = 0, vh = 0, m = 0; for (let k = t - 249; k <= t; k++) v1 += r[k] * r[k]; v1 /= 250; for (let k = t - 249 + h; k <= t; k++) { const x = cs[k + 1] - cs[k + 1 - h]; vh += x * x; m++; } vh /= m; return Math.min(3, Math.max(0.5, v1 > 0 ? vh / (h * v1) : 1)); };
    return { A, n, z, s, y, vr }; });
  for (const k in pool) pool[k].sort((a, b) => a.end - b.end);
  // pooled quantiles by quarter (data with end < quarter start)
  const pq = {}; const poolQ = (cls, d) => { const Q = Math.floor(d / 10000) * 10000 + (Math.floor((Math.floor(d / 100) % 100 - 1) / 3) * 3 + 1) * 100 + 1, key = cls + Q; if (pq[key]) return pq[key];
    const P = pool[cls], zs = []; for (const o of P) { if (o.end >= Q) break; zs.push(o.z); } if (zs.length < 500) return (pq[key] = null); zs.sort((a, b) => a - b); return (pq[key] = Object.fromEntries(QS.map(q => [q, qtl(zs, q)]))); };
  for (const p of per) { const { A, n, z, s, y } = p; let own = null;
    for (let t = 750; t + h < n; t++) { if ((t - 750) % 250 === 0) { const zs = z.slice(60, t - h + 1).filter(isFinite).sort((a, b) => a - b); own = Object.fromEntries(QS.map(q => [q, qtl(zs, q)])); }
      if (!isFinite(z[t])) continue; const P = poolQ(A.cls, A.d[t]); if (!P) continue; const w = Math.sqrt(p.vr(t));
      const M = { GAUSS: ZG, 'FHS-OWN': own, 'FHS-POOL': P, 'FHS-POOL-W': Object.fromEntries(QS.map(q => [q, P[q] * w])) };
      const o = { d: A.d[t], ym: Math.floor(A.d[t] / 100) }; for (const [m, Q] of Object.entries(M)) { const zz = z[t]; o[m] = { c95: zz >= Q[0.025] && zz <= Q[0.975] ? 1 : 0, c80: zz >= Q[0.10] && zz <= Q[0.90] ? 1 : 0, pl: QS.reduce((s2, q) => s2 + (zz - Q[q]) * (q - (zz < Q[q] ? 1 : 0)), 0) / QS.length }; }
      obs[A.cls].push(o); } }
  for (const [cls, O] of Object.entries(obs)) { if (!O.length) continue; const med = O.map(o => o.d).sort((a, b) => a - b)[O.length >> 1];
    for (const m of ['GAUSS', 'FHS-OWN', 'FHS-POOL', 'FHS-POOL-W']) { const cov = (q, k) => D.mean(q.map(o => o[m][k])), h1 = O.filter(o => o.d < med), h2 = O.filter(o => o.d >= med);
      const c = { cls, h, model: m, n: O.length, cov95: +cov(O, 'c95').toFixed(3), cov80: +cov(O, 'c80').toFixed(3), cov95H: [+cov(h1, 'c95').toFixed(3), +cov(h2, 'c95').toFixed(3)], cov80H: [+cov(h1, 'c80').toFixed(3), +cov(h2, 'c80').toFixed(3)], pinball: +D.mean(O.map(o => o[m].pl)).toFixed(4) };
      if (m !== 'GAUSS') { const bt = D.clusterBoot(O, o => o.ym, q => D.mean(q.map(o => o.GAUSS.pl - o[m].pl)), 400); c.gainVsGauss = +bt.est.toFixed(4); c.p = bt.p; }
      out.cells.push(c); } }
  console.error('h', h, 'done');
}
const T = out.cells.filter(c => c.model !== 'GAUSS'), pass = D.bh(T.map(c => c.p));
T.forEach((c, i) => { c.bh = pass[i]; const ok = (v, nom) => Math.abs(v - nom) <= 0.025; c.promote = c.bh && c.gainVsGauss > 0 && c.cov95H.every(v => ok(v, 0.95)) && c.cov80H.every(v => ok(v, 0.80)); });
const choice = {}; for (const c of T.filter(c => c.promote)) { const k = c.cls + '|h' + c.h; if (!choice[k] || c.pinball < choice[k].pinball) choice[k] = { model: c.model, pinball: c.pinball, cov80: c.cov80, cov95: c.cov95 }; }
out.choice = choice; fs.writeFileSync(__dirname + '/g1-results.json', JSON.stringify(out, null, 1));
out.cells.forEach(c => console.log(c.cls.padEnd(5), 'h' + c.h, c.model.padEnd(10), 'cov95', c.cov95, c.cov95H, 'cov80', c.cov80, c.cov80H, 'pin', c.pinball, c.gainVsGauss ?? '', c.promote ? 'PROMOTE' : ''));
console.log('choice', JSON.stringify(choice));
