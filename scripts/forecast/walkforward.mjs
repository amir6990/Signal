// Walk-forward (out-of-sample) back-test of the forecast ledger's method on stored history (directive: "back-test the historical data").
// At each cut-off date the forecast is built ONLY from data up to that date (same code path as ledger.mjs: pooled volatility-scaled quantiles from history
// that excludes the last h sessions), then graded against what happened afterwards with Hub.scenario.gradeOne. Output: hub/data/fcledger/backtest.json
// (summary by class x horizon: coverage of the 80 % / 95 % ranges vs nominal, pinball loss). It never writes into the live ledger shards.
// Usage: node scripts/forecast/walkforward.mjs [--sessions=750] [--step=5] [--dry]
import fs from 'fs'; import path from 'path'; import { createRequire } from 'module'; import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), here = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(here, '..', '..');
process.env.DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'hub', 'data');
const S = require(path.join(ROOT, 'hub/js/core/scenario.js')), L = require(path.join(ROOT, 'hub-research/lib/load.js'));
const arg = (k, d) => { const a = process.argv.find(x => x.startsWith('--' + k + '=')); return a ? +a.split('=')[1] : d; };
const SESS = arg('sessions', 750), STEP = arg('step', 5), DRY = process.argv.includes('--dry'), HZ = [5, 20];
const series = [], seen = {};
for (const a of L.tgju()) { if (seen[a.sym] || a.rows.length < 1000) continue; seen[a.sym] = 1; series.push({ key: a.key, cls: a.sym === 'price_dollar_rl' ? 'fx' : a.cls, h: a.rows.map(r => ({ d: r.date, c: r.close })) }); }
const tse = JSON.parse(fs.readFileSync(path.join(process.env.DATA_DIR, 'tse.json'))).stores['hub.sigtemporal.v1'].data.series.filter(x => x.close > 0);
series.push({ key: 'i:tedpix', cls: 'index', h: tse.map(x => ({ d: x.date, c: x.close })) });
const full = Object.fromEntries(series.map(s => [s.key, s.h])), today = Math.max(...series.map(s => s.h[s.h.length - 1].d));
const cal = tse.map(x => x.date); const cuts = []; for (let i = cal.length - 1 - SESS; i < cal.length - 5; i += STEP) if (i > 300) cuts.push(cal[i]);
const fcs = [], outs = [];
for (const D of cuts) for (const hz of HZ) for (const cls of ['gold', 'fx', 'index']) { if (!S.CALIBRATED[cls].includes(hz)) continue;
  const cut = series.filter(s => s.cls === cls).map(s => { let n = 0; while (n < s.h.length && s.h[n].d <= D) n++; return { key: s.key, h: s.h.slice(0, n) }; }).filter(s => s.h.length > 300 && D - s.h[s.h.length - 1].d <= 7);
  if (!cut.length) continue;
  for (const s of cut) { const last = s.h[s.h.length - 1], Q = S.poolQuantiles(cut.map(x => x.h.slice(0, x.h.length - hz).map(r => r.c)), hz), R = Q && S.range(s.h.map(r => r.c), hz, Q); if (!R) continue;
    const f = { id: `${s.key}|h${hz}|${last.d}`, asset: s.key, cls, h: hz, asOf: last.d, px: R.px, range: { p80: R.p80, p95: R.p95 } }; const g = S.gradeOne(f, full[s.key], today); if (g && g.due) { fcs.push(f); outs.push({ id: f.id, outcome: g.outcome }); } } }
const summary = S.summarise(fcs, outs), n = outs.length;
const body = { schema: 1, kind: 'walk-forward back-test', method: 'ledger.mjs method re-run at each cut-off using data up to the cut-off only; graded on later actuals', cutoffs: cuts.length, step: STEP, from: cuts[0], to: cuts[cuts.length - 1], graded: n, nominal: { cov80: 0.8, cov95: 0.95 }, summary,
  note: 'Overlapping horizons make observations dependent: coverage is indicative, not an independent-sample test. Ranges, not directions: no directional skill is claimed.' };
console.log(JSON.stringify({ cutoffs: cuts.length, graded: n, summary }, null, 1));
if (!DRY) fs.writeFileSync(path.join(process.env.DATA_DIR, 'fcledger', 'backtest.json'), JSON.stringify(body));
