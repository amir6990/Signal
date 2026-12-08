// F2b (exploratory, NOT pre-registered): calibrated scenario ranges. EWMA scale x empirical quantiles of standardised past h-returns (filtered historical simulation) vs Gaussian +-1.96.
const D = require('./data.js'), fs = require('fs'), out = {};
for (const h of [5, 20, 60]) { const acc = {};
  for (const A of D.daily()) { if (A.cls === 'fund') continue; const n = A.c.length; if (n < 1000) continue; const r2 = A.c.map((c, i) => { if (!i) return 0; const x = Math.log(c / A.c[i - 1]); return isFinite(x) && Math.abs(x) <= 0.5 ? x * x : 0; });
    const ew = new Array(n).fill(0); ew[60] = r2.slice(1, 61).reduce((s, x) => s + x, 0) / 60; for (let t = 61; t < n; t++) ew[t] = 0.94 * ew[t - 1] + 0.06 * r2[t];
    const z = new Array(n).fill(NaN); for (let t = 60; t + h < n; t++) z[t] = Math.log(A.c[t + h] / A.c[t]) / Math.sqrt(h * ew[t] + 1e-12);
    let q = null; const cls = A.cls, a = acc[cls] = acc[cls] || { n: 0, g95: 0, e95: 0, e80: 0, g80: 0, med: [] };
    for (let t = 750; t + h < n; t++) { if ((t - 750) % 250 === 0) { const tr = z.slice(60, t - h + 1).filter(isFinite).sort((u, v) => u - v), Q = p => tr[Math.floor(p * (tr.length - 1))]; q = { l95: Q(0.025), h95: Q(0.975), l80: Q(0.10), h80: Q(0.90), m: Q(0.5) }; }
      if (!isFinite(z[t])) continue; a.n++; a.g95 += Math.abs(z[t]) <= 1.96; a.g80 += Math.abs(z[t]) <= 1.2816; a.e95 += z[t] >= q.l95 && z[t] <= q.h95; a.e80 += z[t] >= q.l80 && z[t] <= q.h80; a.med.push(q.m); } }
  out['h' + h] = Object.fromEntries(Object.entries(acc).map(([k, a]) => [k, { n: a.n, gauss95: +(a.g95 / a.n).toFixed(3), fhs95: +(a.e95 / a.n).toFixed(3), gauss80: +(a.g80 / a.n).toFixed(3), fhs80: +(a.e80 / a.n).toFixed(3), medianZ: +D.mean(a.med).toFixed(2) }])); }
fs.writeFileSync(__dirname + '/f2b-results.json', JSON.stringify(out, null, 1)); console.log(JSON.stringify(out, null, 1));
