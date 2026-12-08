// F3 robustness (not pre-registered; diagnostic only): is the stock 5-session reversal rank IC an artefact of limit-locks, closing-price bounce or illiquidity?
const D = require('./data.js'), L = require('../lib/load.js'), fs = require('fs');
const S = L.stocks().filter(a => a.cls === 'stock' && a.rows.length >= 1000).map(a => ({ k: a.key, X: L.prep(a.rows) }));
const H = [5, 20], out = {};
for (const variant of ['base', 'skip1', 'noLock', 'liquid', 'skip1+noLock+liquid']) for (const h of H) {
  const byD = {};
  for (const { k, X } of S) { const c = X.c, n = X.n, idx = new Map(X.d.map((d, i) => [d, i]));
    for (let t = 250; t + h + 1 < n; t += 5) { if (X.d[t] < 20250101) continue;
      const lock = X.lock.slice(t - 4, t + 2).some(x => x !== 0), val20 = X.val.slice(t - 19, t + 1).reduce((s, x) => s + x, 0) / 20;
      if (/noLock/.test(variant) && lock) continue; if (/liquid/.test(variant) && !(val20 > 0)) continue;
      const s0 = /skip1/.test(variant) ? 1 : 0, r5 = Math.log(c[t] / c[t - 5]), y = Math.log(c[t + s0 + h] / c[t + s0]);
      (byD[X.d[t]] = byD[X.d[t]] || []).push({ s: -r5, y, v: val20 }); } }
  if (/liquid/.test(variant)) for (const d in byD) { const q = byD[d].sort((a, b) => b.v - a.v); byD[d] = q.slice(0, Math.ceil(q.length / 2)); } // top half by value traded
  const rank = v => { const o = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]), r = new Array(v.length); o.forEach(([, i], k) => r[i] = k); return r; };
  const ics = []; for (const [d, q] of Object.entries(byD)) { if (q.length < 20) continue; const a = rank(q.map(o => o.s)), b = rank(q.map(o => o.y)), ma = D.mean(a), mb = D.mean(b); let ab = 0, aa = 0, bb = 0; for (let i = 0; i < a.length; i++) { ab += (a[i] - ma) * (b[i] - mb); aa += (a[i] - ma) ** 2; bb += (b[i] - mb) ** 2; } ics.push(ab / Math.sqrt(aa * bb)); }
  const m = D.mean(ics), sd = Math.sqrt(D.mean(ics.map(x => (x - m) ** 2))), t = m / sd * Math.sqrt(ics.length / Math.max(1, h / 5));
  out[variant + '|h' + h] = { dates: ics.length, ic: +m.toFixed(4), t: +t.toFixed(2) }; }
fs.writeFileSync(__dirname + '/f3c-results.json', JSON.stringify(out, null, 1)); console.log(out);
