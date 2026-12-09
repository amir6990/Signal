// Forecast ledger job (directive 50). Reads the PUBLISHED data in hub/data, appends calibrated range forecasts for gold, FX and TEDPIX (5 and 20 sessions),
// grades every forecast that is due, and writes hub/data/fcledger/YYYY-MM.json + hub/data/fc-latest.json.
// Append-only: an existing forecast is never changed; outcomes are added once. No direction probabilities (none validated): scen.*.p = null, status 'unscorable'.
// Usage: node scripts/forecast/ledger.mjs [--dry]
import fs from 'fs'; import path from 'path'; import { createRequire } from 'module'; import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), here = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(here, '..', '..');
process.env.DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'hub', 'data');
const S = require(path.join(ROOT, 'hub/js/core/scenario.js')), L = require(path.join(ROOT, 'hub-research/lib/load.js'));
const DRY = process.argv.includes('--dry'), OUT = process.env.FC_OUT || path.join(process.env.DATA_DIR, 'fcledger'), LATEST = process.env.FC_LATEST || path.join(process.env.DATA_DIR, 'fc-latest.json'), HZ = [5, 20];
const isoDate = d => `${String(d).slice(0, 4)}-${String(d).slice(4, 6)}-${String(d).slice(6, 8)}`;
const addDays = (d, k) => { const t = new Date(isoDate(d) + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return +t.toISOString().slice(0, 10).replace(/-/g, ''); };
// series
const series = [], seen = {};
for (const a of L.tgju()) { if (seen[a.sym] || a.rows.length < 1000) continue; seen[a.sym] = 1; series.push({ key: a.key, cls: a.sym === 'price_dollar_rl' ? 'fx' : a.cls, h: a.rows.map(r => ({ d: r.date, c: r.close })) }); }
const tse = JSON.parse(fs.readFileSync(path.join(process.env.DATA_DIR, 'tse.json'))).stores['hub.sigtemporal.v1'].data.series.filter(x => x.close > 0);
series.push({ key: 'i:tedpix', cls: 'index', h: tse.map(x => ({ d: x.date, c: x.close })) });
const FULL = Object.fromEntries(series.map(s => [s.key, s.h]));   // test hook: FC_TRUNC=n replays the job n sessions ago against the same files
const TR = +process.env.FC_TRUNC || 0; if (TR) series.forEach(s => { s.h = s.h.slice(0, s.h.length - TR); });
const hist = Object.fromEntries(series.map(s => [s.key, s.h])), today = Math.max(...series.map(s => s.h[s.h.length - 1].d));
// existing shards
fs.mkdirSync(OUT, { recursive: true }); const shards = {}; for (const f of fs.readdirSync(OUT).filter(f => /^\d{4}-\d{2}\.json$/.test(f))) shards[f.slice(0, 7)] = JSON.parse(fs.readFileSync(path.join(OUT, f)));
const all = () => Object.values(shards).flatMap(s => s.forecasts), have = new Set(all().map(f => f.id));
// 1 · new forecasts
let added = 0;
for (const hz of HZ) for (const cls of ['gold', 'fx', 'index']) { if (!S.CALIBRATED[cls].includes(hz)) continue; const list = series.filter(s => s.cls === cls); if (!list.length) continue;
  for (const s of list) { const last = s.h[s.h.length - 1], id = `${s.key}|h${hz}|${last.d}`; if (have.has(id)) continue; if (last.d < today - 7) continue;   // stale series: do not forecast from old data
    // quantiles from history that excludes the last hz sessions (no overlap with outcomes still unknown)
    const Q = S.poolQuantiles(list.map(x => x.h.slice(0, x.h.length - hz).map(r => r.c)), hz), R = Q && S.range(s.h.map(r => r.c), hz, Q); if (!R) continue;
    const cor = S.correction(s.h.map(r => r.c), 40);
    const f = { id, asset: s.key, cls, h: hz, asOf: last.d, expires: addDays(last.d, Math.ceil(hz * 1.5)), px: R.px, model: 'FHS-POOL', status: 'unscorable', range: { p80: R.p80, p95: R.p95 }, qn: Q.n,
      scen: { base: { p: null, levels: R.p80 }, bull: { p: null, levels: [R.p80[1], R.p95[1]] }, bear: { p: null, levels: [R.p95[0], R.p80[0]] }, tail: { p: null, levels: [R.p95[0], R.p95[1]] } },
      confirm: [`close above ${R.p80[1]} (bull) or below ${R.p80[0]} (bear) at the horizon`], invalid: [`close outside ${R.p95[0]} to ${R.p95[1]} marks a tail outcome`], note: 'Ranges are volatility-scaled historical quantiles, not a directional forecast.' };
    if (cor && cor.inCorr && cor.pNewLow != null) f.newLow = { H: cor.H, trough: cor.trough, p: Math.round(cor.pNewLow * 1000) / 1000, dd: Math.round(cor.dd * 1000) / 1000, exploratory: true };
    const m = String(last.d).slice(0, 4) + '-' + String(last.d).slice(4, 6); const sh = shards[m] = shards[m] || { schema: S.SCHEMA, month: m, forecasts: [], outcomes: [] }; sh.forecasts.push(f); have.add(id); added++; } }
// 2 · grade due forecasts
let graded = 0; const done = new Set(Object.values(shards).flatMap(s => s.outcomes.map(o => o.id)));
for (const sh of Object.values(shards)) { const due = sh.forecasts.filter(f => !done.has(f.id)); for (const g of S.grade(due, hist, today)) { sh.outcomes.push({ id: g.id, gradedAt: today, outcome: g.outcome }); done.add(g.id); graded++; } }
// 3 · validate, write
const problems = Object.entries(shards).flatMap(([m, sh]) => S.validate(sh).map(p => m + ':' + p)); if (problems.length) { console.error('validation failed', problems.slice(0, 10)); process.exit(1); }
const latest = {}; for (const f of all()) { const k = f.asset + '|h' + f.h; if (!latest[k] || f.asOf > latest[k].asOf) latest[k] = f; }
const outcomes = Object.values(shards).flatMap(s => s.outcomes), summary = S.summarise(all(), outcomes);
const body = { schema: S.SCHEMA, updatedAt: today, forecasts: all().length, graded: outcomes.length, summary, latest: Object.values(latest).filter(f => f.asOf >= today - 7) };
// 4 · scenario state per asset (feeds alerts and the intel brief). Where the latest close sits against the range published >=5 sessions earlier (h5):
//     inside p80 -> base, above p80 -> bull, below p80 -> bear, outside p95 -> tail. Probabilities stay null (not validated). ver changes only when the state changes.
const stateOf = S.state;
const by = {}; for (const s of series) { const h = s.h, last = h[h.length - 1]; if (last.d < today - 7) continue; const prior = all().filter(f => f.asset === s.key && f.h === 5 && f.asOf <= (h[h.length - 6] || {}).d).sort((a, b) => b.asOf - a.asOf)[0]; if (!prior) continue;
  const active = stateOf(last.c, prior), side = last.c > prior.px ? 'up' : 'down', l20 = latest[s.key + '|h20'];
  by[s.key] = { sym: s.key, cls: s.cls, asOf: Date.parse(isoDate(last.d) + 'T00:00:00Z'), active, ver: active + (active === 'base' ? '' : ':' + side), px: last.c, against: prior.id, p: null, status: 'unscorable', range20: l20 ? { p80: l20.range.p80, p95: l20.range.p95, asOf: l20.asOf } : null }; }
const scen = { version: 1, publishedAt: new Date().toISOString(), by: 'cloud', stores: { 'hub.scenario.v1': { by, at: Date.now() } } };
console.log(JSON.stringify({ today, added, graded, total: all().length, gradedTotal: outcomes.length, summary }));
if (!DRY) { for (const [m, sh] of Object.entries(shards)) fs.writeFileSync(path.join(OUT, m + '.json'), JSON.stringify(sh)); fs.writeFileSync(LATEST, JSON.stringify(body)); fs.writeFileSync(path.join(process.env.DATA_DIR, 'scenario.json'), JSON.stringify(scen)); }
