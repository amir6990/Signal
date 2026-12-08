'use strict';
/* fw/live: labelling and per-date scoring with synthetic prices. Run: node hub-lab/fw/test/test-live.js */
const fs = require('fs'), os = require('os'), path = require('path'); process.env.FW_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fwlive-'));
const L = require('../live'); let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x || ''); } };
const d = [], c = [], h = [], l = []; for (let i = 0; i < 12; i++) { d.push(20260101 + i); const p = 100 * (1 + 0.01 * i); c.push(p); h.push(p * 1.002); l.push(p * 0.998); }
const P = { X: { d, c, h, l, o: c, n: 12 }, 'g:sekee': { d, n: 12 } };
const r1 = { cell: 'stock|*|5|direction:T1', asset: 'X', d: d[0], h: 5, s: 0.04, tg: 'T1' };
const y = L.label(r1, P); ok('rising prices label as up on T1', y && y.T1[0] === 1, JSON.stringify(y));
ok('T5 hit: TP +4% reached within 5 sessions', L.label(Object.assign({}, r1, { tg: 'T5' }), P).T5[0] === 1);
ok('not labelled while h sessions have not passed', L.label(Object.assign({}, r1, { d: d[9] }), P) === null);
ok('brier 3-class perfect = 0', L.brier([1, 0], [1, 0, 0]) === 0 && Math.abs(L.brier([0.5, 0.25], [1, 0, 0]) - (0.25 + 0.0625 + 0.0625)) < 1e-9);
// queue -> resolve -> score
const doc = { stores: { 'hub.ammimnow.v1': { by: { X: { fam: 'stock', h: { 5: { d: d[0], s: 0.04, p: { T1: [0.6, 0.2] }, b0: { T1: [0.4, 0.3] } } } } } } } };
ok('harvest ignores forecasts of cells that are not in production', L.harvest(doc, 't') === 0);
fs.writeFileSync(path.join(process.env.FW_DIR, L.QUEUE), JSON.stringify({ rows: [{ id: 'k|' + d[0], cell: 'stock|*|5|direction:T1', modelId: 'm', asset: 'X', d: d[0], h: 5, tg: 'T1', s: 0.04, p: [0.6, 0.2], b0: [0.4, 0.3] }] }));
const res = L.resolve(P, new Date('2026-01-20')); ok('resolve closes the labelled date', res.closed === 1 && res.pending === 0, JSON.stringify(res));
const S = L.score(P)['stock|*|5|direction:T1']; ok('skill positive when model beats base rate', S && S.outcomes.length === 1 && S.outcomes[0].value > 0, JSON.stringify(S));
console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
