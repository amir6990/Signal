// Altis engine · index correction risk (Amir, 2026-12-17: «زمان اصلاح شاخص … را هم پیش بینی کنی»).
// For TEDPIX it estimates the probability that the index falls by X % or more below today's close at any session within the next
// H sessions, and it measures that estimate out of sample before it may be shown:
//   model     logistic regression on three features known at the close: log(close / 200-session mean), 20-session return,
//             20-session volatility of daily log returns. Nothing else; no feature, threshold or weight is tuned on the test period.
//   test      walk-forward: from session 1250 on, every 20 sessions the model is refitted on all earlier sessions whose outcome was
//             already known (label window closed before the cut-off), then it forecasts the next 20 sessions. Each forecast is scored
//             by the Brier score against the expanding historical base rate (the honest «no model» answer).
//   gate      a cell (H, X) is shown only if its Brier skill over the base rate is positive over the whole test, positive in at least
//             60 % of calendar years, and positive in at least 2 of the last 3 years. Cells that fail are written with ok:false and the
//             page does not show them.
// No date of a correction is forecast: the test supports a probability over a window, nothing finer.
// Support and resistance levels were tested on the same history and were not better than no level; they are not produced here.
// Input: market/data/engine/ref.json (series.tedpix, written by ref.mjs); if it is missing or short, Finance Hub's stored daily
// TEDPIX (hub/data/tse.json hub.sigtemporal.v1), with sessions still marked live left out. Output: market/data/engine/index-risk.json
// Usage: node scripts/market/engine/fc/corrisk.mjs [--ref <file>] [--out <file>]
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
export const CELLS = [[10, 0.05], [20, 0.05], [10, 0.10], [20, 0.10]];
const START = 1250, STEP = 20, MINROWS = 1500;

export function features(c) {
  const n = c.length, F = new Array(n).fill(null), lr = c.map((v, i) => (i ? Math.log(v / c[i - 1]) : 0));
  let s200 = 0;
  for (let i = 0; i < n; i++) {
    s200 += c[i]; if (i >= 200) s200 -= c[i - 200];
    if (i < 200) continue;
    let mu = 0; for (let k = i - 19; k <= i; k++) mu += lr[k]; mu /= 20;
    let v = 0; for (let k = i - 19; k <= i; k++) v += (lr[k] - mu) ** 2;
    F[i] = [Math.log(c[i] / (s200 / 200)), Math.log(c[i] / c[i - 20]), Math.sqrt(v / 19) * 100];
  }
  return F;
}
export function label(c, i, H, X) { if (i + H >= c.length) return null; for (let k = i + 1; k <= i + H; k++) if (c[k] / c[i] - 1 <= -X) return 1; return 0; }

export function fit(X, y, l2 = 1, it = 300) {
  const p = X[0].length, mu = new Array(p).fill(0), sd = new Array(p).fill(0);
  for (const r of X) r.forEach((v, j) => { mu[j] += v / X.length; });
  for (const r of X) r.forEach((v, j) => { sd[j] += (v - mu[j]) ** 2 / X.length; });
  for (let j = 0; j < p; j++) sd[j] = Math.sqrt(sd[j]) || 1;
  const Z = X.map((r) => r.map((v, j) => (v - mu[j]) / sd[j])), w = new Array(p + 1).fill(0);
  for (let t = 0; t < it; t++) {
    const g = new Array(p + 1).fill(0);
    for (let i = 0; i < Z.length; i++) { let z = w[0]; for (let j = 0; j < p; j++) z += w[j + 1] * Z[i][j]; const e = 1 / (1 + Math.exp(-z)) - y[i]; g[0] += e; for (let j = 0; j < p; j++) g[j + 1] += e * Z[i][j]; }
    for (let j = 0; j <= p; j++) w[j] -= 0.5 * (g[j] / Z.length + (j ? (l2 * w[j]) / Z.length : 0));
  }
  return (r) => { let z = w[0]; for (let j = 0; j < p; j++) z += (w[j + 1] * (r[j] - mu[j])) / sd[j]; return 1 / (1 + Math.exp(-z)); };
}
const trainSet = (c, F, H, X, upto) => { const tx = [], ty = []; for (let i = 200; i + H < upto; i++) { const y = label(c, i, H, X); if (y != null && F[i]) { tx.push(F[i]); ty.push(y); } } return [tx, ty]; };
const r4 = (x) => Math.round(x * 1e4) / 1e4;

export function cell(d, c, F, H, X) {
  const n = c.length, yr = {}, rel = Array.from({ length: 5 }, () => [0, 0, 0]); let bm = 0, bb = 0, N = 0;
  for (let t0 = START; t0 < n - 1; t0 += STEP) {
    const [tx, ty] = trainSet(c, F, H, X, t0); if (ty.length < 500) continue;
    const base = ty.reduce((a, b) => a + b, 0) / ty.length, m = fit(tx, ty);
    for (let i = t0; i < Math.min(t0 + STEP, n); i++) {
      const y = label(c, i, H, X); if (y == null) continue;
      const p = m(F[i]), Y = String(d[i]).slice(0, 4);
      bm += (p - y) ** 2; bb += (base - y) ** 2; N++;
      const a = (yr[Y] = yr[Y] || [0, 0, 0]); a[0] += (p - y) ** 2; a[1] += (base - y) ** 2; a[2]++;
      const k = Math.min(4, Math.floor(p * 5)); rel[k][0] += p; rel[k][1] += y; rel[k][2]++;
    }
  }
  const years = Object.keys(yr).sort().map((Y) => ({ y: +Y, n: yr[Y][2], skill: yr[Y][1] > 0 ? r4(1 - yr[Y][0] / yr[Y][1]) : null }));
  const scored = years.filter((v) => v.skill != null && isFinite(v.skill)), pos = scored.filter((v) => v.skill > 0).length, last3 = scored.slice(-3).filter((v) => v.skill > 0).length;
  const skill = bb > 0 ? 1 - bm / bb : null;
  const ok = skill != null && skill > 0 && scored.length > 0 && pos / years.length >= 0.6 && last3 >= 2;
  const [tx, ty] = trainSet(c, F, H, X, n), base = ty.reduce((a, b) => a + b, 0) / ty.length, p = fit(tx, ty)(F[n - 1]);
  return { h: H, x: X, p: r4(p), base: r4(base), skill: skill == null ? null : r4(skill), n: N, yearsPos: pos, years: years.length, last3, ok,
    rel: rel.filter((b) => b[2]).map((b) => ({ pred: r4(b[0] / b[2]), obs: r4(b[1] / b[2]), n: b[2] })), byYear: years };
}

export function corrRisk(rows) {
  const d = rows.map((r) => r[0]), c = rows.map((r) => r[1]), F = features(c);
  return { asOf: d[d.length - 1], px: c[c.length - 1], from: d[0], test: { start: d[START] || null, refit: STEP }, cells: CELLS.map(([H, X]) => cell(d, c, F, H, X)) };
}

export function loadRows(refFile) {
  try { const t = (JSON.parse(fs.readFileSync(refFile, 'utf8')).series || {}).tedpix || []; const r = t.filter((x) => x && x[0] > 19000000 && x[1] > 0); if (r.length >= MINROWS) return { rows: r, src: 'engine ref.json (TSETMC GetIndexB2History)' }; } catch (e) { /* fall through */ }
  try {
    const s = JSON.parse(fs.readFileSync(path.join(ROOT, 'hub/data/tse.json'), 'utf8')).stores['hub.sigtemporal.v1'].data.series;
    const r = s.filter((x) => x.close > 0 && !x.live).map((x) => [x.date, x.close]); if (r.length >= MINROWS) return { rows: r, src: 'Finance Hub tse.json (TSETMC daily TEDPIX)' };
  } catch (e) { /* none */ }
  return null;
}

function main() {
  const a = process.argv.slice(2), arg = (k, v) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : v; };
  const ref = arg('--ref', path.join(ROOT, 'market/data/engine/ref.json')), out = arg('--out', path.join(ROOT, 'market/data/engine/index-risk.json'));
  const L = loadRows(ref); if (!L) { console.error('index-risk: no TEDPIX history of ' + MINROWS + '+ sessions; nothing written'); return; }
  const R = Object.assign({ v: 1, src: L.src, note: 'Probability of a fall of x or more below the close within h sessions. Walk-forward Brier skill vs the historical base rate; shown only where ok.' }, corrRisk(L.rows));
  let prev = null; try { prev = JSON.parse(fs.readFileSync(out, 'utf8')); } catch (e) { /* first */ }
  if (prev && JSON.stringify(prev) === JSON.stringify(R)) { console.log('index-risk.json unchanged'); return; }
  fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, JSON.stringify(R));
  console.log('index-risk.json: ' + R.asOf + ' ' + R.cells.map((x) => 'h' + x.h + ' ' + x.x * 100 + '% p ' + x.p + ' base ' + x.base + ' skill ' + x.skill + (x.ok ? ' ok' : ' not shown')).join(' · '));
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
