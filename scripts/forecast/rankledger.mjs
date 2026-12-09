// Ranking-quality ledger (acceptance A06.5). Once per run: store today's ranked list (rank + price per key) in hub/data/rankledger/YYYY-MM.json, then grade
// every stored snapshot that is old enough by comparing the price later with the price then, for the top-ranked fifth versus the bottom-ranked fifth.
// Ranks cannot be rebuilt from history (they come from the day's model state), so this collects forward only. Append-only per date; one snapshot per UTC date.
// Output: hub/data/rankledger/YYYY-MM.json (snapshots) and hub/data/rankledger/summary.json. Usage: node scripts/forecast/rankledger.mjs [--dry]
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), DATA = process.env.DATA_DIR || path.join(ROOT, 'hub', 'data'), OUT = path.join(DATA, 'rankledger'), DRY = process.argv.includes('--dry');
const C = JSON.parse(fs.readFileSync(path.join(DATA, 'central.json'))).stores['hub.central.v1'], day = new Date().toISOString().slice(0, 10), mk = day.slice(0, 7), HZ = [7, 28];
fs.mkdirSync(OUT, { recursive: true }); const snaps = {};
for (const f of fs.readdirSync(OUT).filter(f => /^\d{4}-\d{2}\.json$/.test(f))) Object.assign(snaps, JSON.parse(fs.readFileSync(path.join(OUT, f))).snapshots);
const ranked = Object.entries(C.by).filter(([, r]) => r.rank > 0 && r.px > 0).map(([k, r]) => [k, r.rank, r.px]);
const asOf = C.at ? new Date(C.at).toISOString().slice(0, 10) : day;
let added = 0; if (ranked.length && !snaps[asOf]) { snaps[asOf] = { n: ranked.length, r: Object.fromEntries(ranked.map(([k, rk, px]) => [k, [rk, px]])) }; added = 1; }
const dates = Object.keys(snaps).sort(), q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null; };
const res = {}; for (const hz of HZ) { const pairs = []; for (const d of dates) { const t = new Date(Date.parse(d) + hz * 864e5).toISOString().slice(0, 10), later = dates.find(x => x >= t); if (!later || Date.parse(later) - Date.parse(t) > 4 * 864e5) continue;
    const A = snaps[d].r, B = snaps[later].r, ks = Object.keys(A).filter(k => B[k]); if (ks.length < 50) continue; const n = Math.floor(ks.length / 5), byRank = ks.sort((a, b) => A[a][0] - A[b][0]);
    const m = list => list.reduce((s, k) => s + Math.log(B[k][1] / A[k][1]), 0) / list.length, top = m(byRank.slice(0, n)), bot = m(byRank.slice(-n)); pairs.push({ d, later, top, bot, spread: top - bot }); }
  res['h' + hz] = { snapshots: pairs.length, meanTop: pairs.length ? pairs.reduce((s, p) => s + p.top, 0) / pairs.length : null, meanBottom: pairs.length ? pairs.reduce((s, p) => s + p.bot, 0) / pairs.length : null,
    meanSpread: pairs.length ? pairs.reduce((s, p) => s + p.spread, 0) / pairs.length : null, hitRate: pairs.length ? pairs.filter(p => p.spread > 0).length / pairs.length : null }; }
const summary = { schema: 1, updatedAt: asOf, snapshots: dates.length, first: dates[0] || null, last: dates[dates.length - 1] || null, horizonsDays: HZ, result: res, note: 'top fifth by rank minus bottom fifth, mean log return; overlapping windows, indicative until ~20 graded snapshots' };
console.log(JSON.stringify({ added, snapshots: dates.length, result: res }));
if (!DRY) { const sh = {}; for (const d of dates) (sh[d.slice(0, 7)] = sh[d.slice(0, 7)] || { schema: 1, month: d.slice(0, 7), snapshots: {} }).snapshots[d] = snaps[d];
  for (const [m, v] of Object.entries(sh)) fs.writeFileSync(path.join(OUT, m + '.json'), JSON.stringify(v)); fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary)); }
