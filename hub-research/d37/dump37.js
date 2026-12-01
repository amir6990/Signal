// d37 step 1 (no arm is evaluated here): dump the walk-forward record of the share direction model (h = 20) as flat arrays
const fs = require('fs'); const FL = require('./famlib.js'); const AM = Hub.ammim, AL = Hub.ammimlab; const FAM = process.env.FAM || 'stock', h = +(process.env.H || 20);
const F = FL.family(FAM), P = AL.build(FAM, F.A, F.ext), Rn = AL.run(P, h, {}); const L = JSON.parse(fs.readFileSync('am-' + FAM + '.json')), sel = L.h[h].t.T1.sel;
const n = Rn.R.length, C = new Int32Array(n), A = new Int32Array(n), S = new Float32Array(n), RO = new Float32Array(n), M = new Float32Array(n), K = new Uint8Array(n);
Rn.R.forEach((r, i) => { const x = P.A[r.ai], a = x.a, t = r.t, p = AL.getP(r.p, sel, 'T1'), e = t + 1 <= x.n - 1 ? t + 1 : null; C[i] = r.c; A[i] = r.ai; S[i] = p[0] - p[1];
  const ok = e != null && t + h < x.n && a.o && a.o[e] > 0 && !(a.lock[t] > 0) && !(a.lock[e] > 0); RO[i] = ok ? a.c[t + h] / a.o[e] - 1 : NaN; M[i] = x.F.rk_m20 ? x.F.rk_m20[t] : NaN; K[i] = ok ? 1 : 0; });
const cal = Rn.cal; fs.writeFileSync('d37-' + FAM + h + '.json', JSON.stringify({ fam: FAM, h, sel, split: Rn.split, start: Rn.start, end: Rn.end, cal: Array.from(cal), n, C: Array.from(C), A: Array.from(A), S: Array.from(S, v => +v.toFixed(5)), RO: Array.from(RO, v => isFinite(v) ? +v.toFixed(5) : null), K: Array.from(K) }));
console.log('rows', n, 'executable', K.reduce((a, b) => a + b, 0), 'OOS', cal[Rn.start], cal[Rn.split], cal[Rn.end]);
