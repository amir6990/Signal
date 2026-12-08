// d49 universe loader: daily series {key, cls, d[], c[], h[], l[], v[]} and weekly longview series. Adjusted closes (lib/load.js prep).
const path = require('path'); process.env.DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', '..', 'hub', 'data');
const L = require('../lib/load.js'), D = process.env.DATA_DIR;
function daily(minBars = 1000) {
  const out = [];
  for (const a of L.stocks()) { if (a.rows.length < minBars) continue; const X = L.prep(a.rows); out.push({ key: a.key, sym: a.sym, cls: a.cls, d: X.d, c: X.c, h: X.h, l: X.l, v: X.val }); }
  const seen = {};
  for (const a of L.tgju()) { if (seen[a.sym] || a.rows.length < minBars) continue; seen[a.sym] = 1; const r = a.rows;
    out.push({ key: a.key, sym: a.sym, cls: a.sym === 'price_dollar_rl' ? 'fx' : a.cls, d: r.map(x => x.date), c: r.map(x => x.close), h: r.map(x => x.high || x.close), l: r.map(x => x.low || x.close), v: r.map(() => 0) }); }
  const t = require(path.join(D, 'tse.json')).stores['hub.sigtemporal.v1'].data.series.filter(x => x.close > 0);
  out.push({ key: 'i:tedpix', sym: 'TEDPIX', cls: 'index', d: t.map(x => x.date), c: t.map(x => x.close), h: t.map(x => x.high || x.close), l: t.map(x => x.low || x.close), v: t.map(() => 0) });
  return out;
}
function weekly() { const lv = require(path.join(D, 'tse.json')).stores['hub.longview.v1'].data, o = {};
  for (const [k, v] of Object.entries(lv)) o[k] = (v.w || []).map(a => ({ d: a[0], o: a[1], h: a[2], l: a[3], c: a[4] })).filter(x => x.c > 0); return o; }
// statistics helpers
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
function bh(ps, q = 0.05) { const m = ps.length, idx = ps.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]); let k = -1; idx.forEach(([p], r) => { if (p <= q * (r + 1) / m) k = r; }); const pass = new Array(m).fill(false); for (let r = 0; r <= k; r++) pass[idx[r][1]] = true; return pass; }
function normP(z) { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2), p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return 2 * p; } // two-sided
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
// cluster bootstrap of a statistic f(rows) with rows grouped by key -> returns {lo, hi, p (two-sided vs 0 for diff stats)}
function clusterBoot(rows, keyOf, f, B = 1000, seed = 7) { const g = {}; rows.forEach(r => (g[keyOf(r)] = g[keyOf(r)] || []).push(r)); const G = Object.values(g), R = rng(seed), est = f(rows), bs = [];
  for (let b = 0; b < B; b++) { const s = []; for (let i = 0; i < G.length; i++) { const gg = G[Math.floor(R() * G.length)]; for (const r of gg) s.push(r); } bs.push(f(s)); }
  bs.sort((a, b) => a - b); const below = bs.filter(x => x <= 0).length / B, above = bs.filter(x => x >= 0).length / B;
  return { est, lo: bs[Math.floor(0.025 * B)], hi: bs[Math.floor(0.975 * B)], p: Math.min(1, 2 * Math.min(below, above)), groups: G.length }; }
module.exports = { daily, weekly, mean, bh, normP, rng, clusterBoot };
