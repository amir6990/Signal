// F4 (coin / 18k gold bubble mean reversion, daily) and F5 (weekly cross-asset lead-lag into TEDPIX). Expanding-window OLS, purged, OOS R^2 vs expanding mean, Clark-West.
const D = require('./data.js'), fs = require('fs');
function ols(X, y) { const k = X[0].length, A = Array.from({ length: k }, () => new Array(k + 1).fill(0)); for (let i = 0; i < X.length; i++) for (let p = 0; p < k; p++) { A[p][k] += X[i][p] * y[i]; for (let q = 0; q < k; q++) A[p][q] += X[i][p] * X[i][q]; }
  for (let p = 0; p < k; p++) A[p][p] += 1e-12; for (let p = 0; p < k; p++) { let m = p; for (let q = p + 1; q < k; q++) if (Math.abs(A[q][p]) > Math.abs(A[m][p])) m = q; [A[p], A[m]] = [A[m], A[p]]; for (let q = p + 1; q < k; q++) { const f = A[q][p] / A[p][p]; for (let j = p; j <= k; j++) A[q][j] -= f * A[p][j]; } }
  const x = new Array(k).fill(0); for (let p = k - 1; p >= 0; p--) { let s = A[p][k]; for (let j = p + 1; j < k; j++) s -= A[p][j] * x[j]; x[p] = s / A[p][p]; } return x; }
// rows: [{d, x:[...], y}] in time order; forecast at i uses rows j with j + h <= i (purge), refit every `step`
function oos(rows, h, burn, step) { const out = []; let w = null;
  for (let i = burn; i < rows.length; i++) { if (!isFinite(rows[i].y)) continue; if (!w || (i - burn) % step === 0) { const tr = rows.slice(0, i - h + 1).filter(r => isFinite(r.y)); w = ols(tr.map(r => [1].concat(r.x)), tr.map(r => r.y)); w.mu = D.mean(tr.map(r => r.y)); }
    const f = [1].concat(rows[i].x).reduce((s, v, j) => s + v * w[j], 0); out.push({ d: rows[i].d, y: rows[i].y, f, b: w.mu }); }
  return out; }
function score(o, h) { const r2 = q => 1 - q.reduce((s, z) => s + (z.y - z.f) ** 2, 0) / q.reduce((s, z) => s + (z.y - z.b) ** 2, 0);
  const cw = o.map(z => (z.y - z.b) ** 2 - ((z.y - z.f) ** 2 - (z.b - z.f) ** 2)), m = D.mean(cw); let lr = D.mean(cw.map(x => (x - m) ** 2)); for (let l = 1; l <= h; l++) { let g = 0; for (let i = l; i < cw.length; i++) g += (cw[i] - m) * (cw[i - l] - m); lr += 2 * (1 - l / (h + 1)) * g / cw.length; }
  const med = o[o.length >> 1].d; return { n: o.length, from: o[0].d, to: o[o.length - 1].d, r2: +r2(o).toFixed(4), cwT: +(m / Math.sqrt(Math.max(lr, 1e-30) / cw.length)).toFixed(2), r2H1: +r2(o.filter(z => z.d < med)).toFixed(4), r2H2: +r2(o.filter(z => z.d >= med)).toFixed(4),
    perFold: [0, 1, 2].map(k => { const q = o.slice(Math.floor(k * o.length / 3), Math.floor((k + 1) * o.length / 3)); return { from: q[0].d, to: q[q.length - 1].d, value: +r2(q).toFixed(4) }; }),
    r2vsZero: +(1 - o.reduce((s, z) => s + (z.y - z.f) ** 2, 0) / o.reduce((s, z) => s + z.y ** 2, 0)).toFixed(4) }; }
const res = { F4: [], F5: [] };
// ---- F4
const A = Object.fromEntries(D.daily().filter(a => a.key[0] === 'g').map(a => [a.sym, new Map(a.d.map((d, i) => [d, a.c[i]]))]));
const OZ_PER = { sekee: 8.133 * 0.900 / 31.1035, geram18: 0.750 / 31.1035 };
for (const sym of ['sekee', 'geram18']) { const P = A[sym], days = [...P.keys()].filter(d => A.ons.has(d) && A.price_dollar_rl.has(d)).sort((a, b) => a - b);
  const lb = days.map(d => Math.log(P.get(d) / (A.ons.get(d) * A.price_dollar_rl.get(d) * OZ_PER[sym]))), lp = days.map(d => Math.log(P.get(d)));
  for (const h of [5, 20]) for (const target of ['price', 'bubble']) {
    const rows = days.map((d, i) => ({ d, x: [lb[i]], y: i + h < days.length ? (target === 'price' ? lp[i + h] - lp[i] : lb[i + h] - lb[i]) : NaN }));
    const o = oos(rows, h, 500, 20), s = score(o, h); res.F4.push({ asset: sym, target, h, meanBubble: +D.mean(lb.map(Math.exp)).toFixed(3) - 1, lastBubble: +(Math.exp(lb[lb.length - 1]) - 1).toFixed(3), ...s, promote: target === 'price' && s.r2 >= 0.02 && s.r2H1 > 0 && s.r2H2 > 0 && s.cwT >= 1.645 }); } }
// ---- F5 weekly
const W = D.weekly(), jdn = g => { const s = String(g), y = +s.slice(0, 4), m = +s.slice(4, 6), d = +s.slice(6, 8), a = Math.floor((14 - m) / 12), yy = y + 4800 - a, mm = m + 12 * a - 3; return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045; };
const wk = s => new Map(s.map(b => [Math.floor((jdn(b.d) + 2) / 7), Math.log(b.c)]));
const IX = wk(W['شاخص کل بورس']), US = wk(W['دلار آزاد تهران']), OZ = wk(W['انس جهانی طلا']), BR = wk(W['نفت برنت']);
const weeks = [...IX.keys()].filter(k => US.has(k) && OZ.has(k) && BR.has(k)).sort((a, b) => a - b);
const lag = (M, k, l) => M.has(k) && M.has(k - l) ? M.get(k) - M.get(k - l) : NaN;
for (const h of [1, 4, 13]) for (const spec of ['own', 'usd', 'oz', 'brent', 'all']) {
  const rows = weeks.map(k => { const x = [lag(IX, k, 4), lag(IX, k, 13)]; if (spec === 'usd' || spec === 'all') x.push(lag(US, k, 4), lag(US, k, 13)); if (spec === 'oz' || spec === 'all') x.push(lag(OZ, k, 4), lag(OZ, k, 13)); if (spec === 'brent' || spec === 'all') x.push(lag(BR, k, 4), lag(BR, k, 13));
    return { d: k, x, y: IX.has(k + h) ? IX.get(k + h) - IX.get(k) : NaN }; }).filter(r => r.x.every(isFinite));
  const o = oos(rows, h, 260, 4), s = score(o, h); res.F5.push({ spec, h, ...s, promote: s.r2 >= 0.01 && s.r2H1 > 0 && s.r2H2 > 0 && s.cwT >= 1.645 }); }
// also: does adding USD beat own-lags model (nested)? report r2 difference
fs.writeFileSync(__dirname + '/f45-results.json', JSON.stringify(res, null, 1));
res.F4.forEach(r => console.log('F4', r.asset, r.target, r.h, 'R2', r.r2, 'vs0', r.r2vsZero, 'CW t', r.cwT, 'h1/h2', r.r2H1, r.r2H2, 'n', r.n, 'meanB', r.meanBubble, 'lastB', r.lastBubble, r.promote ? 'PROMOTE' : ''));
res.F5.forEach(r => console.log('F5', r.spec, r.h, 'R2', r.r2, 'CW t', r.cwT, 'h1/h2', r.r2H1, r.r2H2, 'n', r.n, r.promote ? 'PROMOTE' : ''));
// BH within each experiment (one-sided Clark-West p); promotion requires BH as pre-registered
for (const k of ['F4', 'F5']) { const ps = res[k].map(r => r.cwT > 0 ? D.normP(r.cwT) / 2 : 1 - D.normP(r.cwT) / 2), pass = D.bh(ps); res[k].forEach((r, i) => { r.p = +ps[i].toFixed(4); r.bh = pass[i]; r.promote = r.promote && r.bh; }); }
fs.writeFileSync(__dirname + '/f45-results.json', JSON.stringify(res, null, 1));
console.log('after BH:', res.F5.filter(r => r.promote).map(r => r.spec + '@' + r.h + 'w'), res.F4.filter(r => r.promote).length);
