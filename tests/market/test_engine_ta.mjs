// Altis engine technical-analysis pack (scripts/market/engine/ta/symta.mjs) on synthetic bars and flows. No network.
import assert from 'node:assert/strict';
import { build } from '../../scripts/market/engine/ta/symta.mjs';
import { rowsOf, readAll, STOP_AFTER } from '../../scripts/market/engine/ta/flows.mjs';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const rows = []; let p = 1000;
for (let i = 0; i < 300; i++) { const d = 20250101 + Math.floor(i / 28) * 100 + (i % 28); p *= 1 + Math.sin(i / 9) * 0.02; rows.push([d, p * 0.99, p * 1.02, p * 0.98, Math.round(p), null]); }
const bars = { by: { 'الف': { code: '111', rows }, 'ب': { code: '222', rows: rows.slice(0, 5) } } };
const flows = { by: { '111': rows.map(([d]) => [d, 5e9, 4e9, 1e9, 2e9, 100, 120]) } };
const desk = { stores: { 'hub.actiondesk.v1': { meta: { asOf: '2026-12-15' }, items: [{ kind: 'buy', sym: 'الف' }, { kind: 'alloc', sym: null }], noSig: [{ sym: 'ب' }, { sym: 'ج' }] } } };
const S = build(bars, flows, desk).stores['hub.symta.v1'];
ok(S.by['الف'] && S.by['الف'].ok, 'a name with 300 bars gets a full analysis');
ok(S.by['الف'].mf && S.by['الف'].mf.net5 !== undefined, 'money flow comes from the flows file');
ok(S.by['ب'] && !S.by['ب'].ok && S.thin === 1, 'a name with 5 bars is marked thin');
ok(S.missing === 1 && !S.by['ج'], 'a desk name with no bars is counted as missing');
ok(build(bars, null, desk).stores['hub.symta.v1'].by['الف'].ok, 'no flows file: prices still analysed');
const f = rowsOf({ clientType: [{ recDate: 20261216, buy_I_Value: 10, sell_I_Value: 5, buy_N_Value: 1, sell_N_Value: 2, buy_I_Count: 3, sell_I_Count: 4 }, { recDate: 20261215, buy_I_Value: 0, sell_I_Value: 0 }, { recDate: 20261214, buy_I_Value: 7, sell_I_Value: 0 }] });
ok(f.length === 2 && f[0][0] === 20261214 && f[1][6] === 4, 'flow rows: empty days dropped, oldest first, counts kept');
// TSETMC silent: the read stops after the first few failures and every name keeps its previous rows
const codes = Array.from({ length: 300 }, (_, i) => String(1000 + i)), prev = { '1000': [[20261216, 1, 1, 0, 0, 1, 1]], '1299': [[20261216, 2, 2, 0, 0, 1, 1]] };
let calls = 0;
const dead = await readAll(codes, async () => { calls++; throw new Error('timeout'); }, prev, 0);
ok(dead.stopped && calls <= STOP_AFTER + 1 && dead.kept === 2 && dead.by['1299'] && dead.ok === 0, 'TSETMC silent: stops after ' + STOP_AFTER + ' failed calls and keeps the previous rows of every name');
calls = 0;
const live = await readAll(codes.slice(0, 20), async (c) => { calls++; if (c === '1003') throw new Error('HTTP 500'); return { clientType: [{ recDate: 20261217, buy_I_Value: 1, sell_I_Value: 1 }] }; }, prev, 0);
ok(!live.stopped && calls === 20 && live.ok === 19 && Object.keys(live.fail).length === 1 && live.by['1000'][0][0] === 20261217, 'TSETMC answering: one failed name does not stop the read');
console.log('engine TA: ' + n + ' checks passed');
