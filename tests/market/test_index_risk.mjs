// node tests/market/test_index_risk.mjs — the Altis index correction-risk model (scripts/market/engine/fc/corrisk.mjs) and how the
// forecast page data carries it. Checks the label and features on hand-made series, that the walk-forward gate hides a cell with no
// out-of-sample skill, and that scripts/market/forecast.mjs copies only cells that passed and data that is fresh.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { label, features, cell, corrRisk, CELLS } from '../../scripts/market/engine/fc/corrisk.mjs';
import { build } from '../../scripts/market/forecast.mjs';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.error('FAIL', m); } else console.log('ok  ', m); };

// label: a fall of x or more below today's close on any of the next h closes
const c = [100, 99, 97, 96, 101, 94.9, 100];
ok(label(c, 0, 3, 0.05) === 0, 'no 5% fall in the next 3 closes');
ok(label(c, 0, 5, 0.05) === 1, '5% fall on the 5th close counts');
ok(label(c, 0, 4, 0.04) === 1, '4% fall on the 3rd close counts');
ok(label(c, 5, 3, 0.05) === null, 'no label when the horizon runs past the data');

// features: undefined before 200 sessions, finite after
const up = Array.from({ length: 260 }, (_, i) => 100 * Math.exp(0.001 * i));
const F = features(up);
ok(F[150] == null && Array.isArray(F[230]) && F[230].every(Number.isFinite), 'features start after 200 sessions');
ok(F[230][0] > 0 && F[230][1] > 0, 'trend features are positive on a rising series');

// gate: on a random walk the model has nothing to learn, so no cell may pass
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const rows = []; let px = 1000, day = Date.UTC(2010, 0, 1);
for (let i = 0; i < 2600; i++) { px *= Math.exp((rnd() - 0.5) * 0.03); const t = new Date(day + i * 864e5); rows.push([+(t.toISOString().slice(0, 10).replace(/-/g, '')), px]); }
const R = corrRisk(rows);
ok(R.cells.length === CELLS.length, 'every horizon and fall size is tested');
ok(R.cells.every((x) => x.base >= 0 && x.base <= 1 && x.p >= 0 && x.p <= 1), 'probabilities lie in 0..1');
ok(R.cells.filter((x) => x.ok).length === 0, 'random walk: no cell passes the walk-forward gate');
const d = rows.map((r) => r[0]), cl = rows.map((r) => r[1]);
const one = cell(d, cl, features(cl), 20, 0.05);
ok(one.ok === (one.skill > 0 && one.yearsPos / one.years >= 0.6 && one.last3 >= 2), 'gate is skill > 0, 60% of years, 2 of the last 3');

// forecast page data: only cells that passed, only when fresh
const asOf = 20261215, now = Date.UTC(2026, 11, 16, 12);
const risk = { asOf, px: 10191826.4, from: 20081204, src: 'test', cells: [
  { h: 20, x: 0.05, p: 0.1974, base: 0.2075, skill: 0.0776, n: 3000, yearsPos: 9, years: 13, ok: true },
  { h: 20, x: 0.10, p: 0.0557, base: 0.0416, skill: 0.0493, n: 3000, yearsPos: 7, years: 13, ok: false }] };
const out = build({ now, risk });
ok(out.risk && out.risk.cells.length === 1 && out.risk.cells[0].x === 0.05, 'page shows only the cell that passed');
ok(out.src.risk && out.src.risk.tested === 2 && out.src.risk.shown === 1, 'page records how many cells were tested and shown');
const stale = build({ now: now + 10 * 864e5, risk });
ok(!stale.risk && stale.src.risk && stale.src.risk.fresh === false, 'data older than a week is not shown');
ok(!build({ now, risk: null }).risk, 'no risk file, no card');

// script: writes the file from a reference series and leaves it alone when nothing changed
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'altis-risk-')), REF = path.join(tmp, 'ref.json'), OUT = path.join(tmp, 'index-risk.json');
fs.writeFileSync(REF, JSON.stringify({ v: 1, series: { tedpix: rows } }));
const run = () => execFileSync('node', [path.join(ROOT, 'scripts/market/engine/fc/corrisk.mjs'), '--ref', REF, '--out', OUT], { encoding: 'utf8' });
run(); const w = JSON.parse(fs.readFileSync(OUT, 'utf8'));
ok(w.v === 1 && w.asOf === rows[rows.length - 1][0] && /ref\.json/.test(w.src), 'script writes index-risk.json from ref.json');
ok(/unchanged/.test(run()), 'second run with the same data writes nothing');
fs.rmSync(tmp, { recursive: true, force: true });

if (fail) { console.error(fail + ' failed'); process.exit(1); }
console.log('all index-risk tests passed');
