// node tests/market/test_engine_ranges.mjs — the Altis engine's range forecasts (scripts/market/engine/fc) must give exactly the
// same walk-forward result as Finance Hub's (scripts/forecast) on the same data. The engine reads market/data/engine/ref.json, so the
// test writes one from the hub's published history (hub/data/tgju.json, tse.json) and runs both back-tests on the last 80 sessions.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
import { seriesFromRef } from '../../scripts/market/engine/fc/series.mjs';
const require = createRequire(import.meta.url), ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.error('FAIL', m); } else console.log('ok  ', m); };
const D = path.join(ROOT, 'hub', 'data'); process.env.DATA_DIR = D;
const L = require(path.join(ROOT, 'hub-research/lib/load.js'));
const tse = JSON.parse(fs.readFileSync(path.join(D, 'tse.json'), 'utf8')).stores['hub.sigtemporal.v1'].data.series;
const series = { tedpix: tse.filter(x => x.close > 0).map(x => [x.date, x.close]) }, AL = { geram18: 'gold18', price_dollar_rl: 'usd' };
for (const a of L.tgju()) { const k = AL[a.sym] || 'g:' + a.sym; if (!series[k]) series[k] = a.rows.map(r => [r.date, r.close]); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'altis-ranges-')), REF = path.join(tmp, 'ref.json');
fs.writeFileSync(REF, JSON.stringify({ v: 1, series }));

// series: same keys and classes as the hub ledger
const hubKeys = [], seen = {};
for (const a of L.tgju()) { if (seen[a.sym] || a.rows.length < 1000) continue; seen[a.sym] = 1; hubKeys.push(a.key + '|' + (a.sym === 'price_dollar_rl' ? 'fx' : a.cls)); }
hubKeys.push('i:tedpix|index');
const engKeys = seriesFromRef({ series }).map(s => s.key + '|' + s.cls);
ok(JSON.stringify([...engKeys].sort()) === JSON.stringify([...hubKeys].sort()), 'same series and classes as the Finance Hub ledger (' + engKeys.length + ')');
ok(seriesFromRef({ series: { tedpix: [[20260101, 1]], usd: [[20260101, 5]] } }).length === 1, 'a series shorter than 1000 closes is left out');

// walk-forward: identical summary
const run = (script, env) => JSON.parse(execFileSync('node', [path.join(ROOT, script), '--dry', '--sessions=80'], { cwd: ROOT, env: { ...process.env, ...env }, maxBuffer: 64 << 20 }).toString());
const hub = run('scripts/forecast/walkforward.mjs', {}), eng = run('scripts/market/engine/fc/walkforward.mjs', { MKREF: REF, FC_DIR: tmp });
ok(hub.graded > 0 && Object.keys(hub.summary).length >= 4, 'the hub back-test graded forecasts (' + hub.graded + ')');
ok(JSON.stringify(eng.summary) === JSON.stringify(hub.summary) && eng.cutoffs === hub.cutoffs && eng.graded === hub.graded, 'engine walk-forward equals Finance Hub (coverage, pinball, counts)');

// ledger: writes only into its own folder and validates
const out = execFileSync('node', [path.join(ROOT, 'scripts/market/engine/fc/ledger.mjs')], { cwd: ROOT, env: { ...process.env, MKREF: REF, FC_DIR: tmp } }).toString();
const last = JSON.parse(out.trim().split('\n').pop()), latest = JSON.parse(fs.readFileSync(path.join(tmp, 'fc-latest.json'), 'utf8'));
const S = require(path.join(ROOT, 'scripts/market/engine/fc/scenario.js'));
const shard = JSON.parse(fs.readFileSync(path.join(tmp, 'fcledger', fs.readdirSync(path.join(tmp, 'fcledger')).sort().pop()), 'utf8'));
ok(last.added > 0 && latest.latest && latest.latest.length === last.added && latest.latest.every(f => f.model === 'FHS-POOL'), 'the ledger recorded range forecasts (' + last.added + ')');
ok(S.validate(shard).length === 0, 'the monthly ledger file passes the schema check');
ok(fs.existsSync(path.join(tmp, 'scenario.json')) && fs.readdirSync(path.join(tmp, 'fcledger')).some(f => /^\d{4}-\d{2}\.json$/.test(f)), 'scenario.json and the monthly ledger file are written in the engine folder');
fs.rmSync(tmp, { recursive: true, force: true });
if (fail) { console.error(fail + ' failed'); process.exit(1); } console.log('all passed');
