// Unit checks for the market engine's own reference series reader (scripts/market/engine/ref.mjs). No network.
import assert from 'node:assert/strict';
import { parseTgju, parseIndex, mergeRows } from '../../scripts/market/engine/ref.mjs';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

const tg = { data: [
  ['<span>1,000</span>', '900', '1,100', '<span class="high">1,050</span>', '50', '5%', '1405/09/25', '2026/12/16'],
  ['990', '950', '1000', '1,000', '0', '0', '1405/09/24', '2026/12/15'],
  ['x', 'x', 'x', 'bad', '', '', '1405/09/23', '2026/12/14'],        // no close
  ['1', '1', '1', '5', '', '', '', 'not a date'],                       // no date
  ['short row'],
] };
const r = parseTgju(tg);
ok(r.length === 2, 'tgju: two valid rows');
ok(r[0][0] === 20261215 && r[0][1] === 1000, 'tgju: oldest first, comma number parsed');
ok(r[1][0] === 20261216 && r[1][1] === 1050, 'tgju: html stripped from close');
ok(parseTgju(null).length === 0 && parseTgju({}).length === 0, 'tgju: empty input');

const ix = parseIndex({ indexB2: [{ dEven: 20261216, xNivInuClMresIbs: 3100000.5 }, { dEven: 20261215, xNivInuClMresIbs: 3000000 }, { dEven: 0, xNivInuClMresIbs: 5 }, { dEven: 20261214, xNivInuClMresIbs: 0 }] });
ok(ix.length === 2 && ix[0][0] === 20261215 && ix[1][1] === 3100000.5, 'index: valid rows sorted');

const m = mergeRows([[20261214, 1], [20261215, 2]], [[20261215, 3], [20261216, 4]]);
ok(JSON.stringify(m) === JSON.stringify([[20261214, 1], [20261215, 3], [20261216, 4]]), 'merge: new read replaces same date, keeps older');
ok(mergeRows(null, [[1, 2]]).length === 1 && mergeRows([[1, 2]], null).length === 1, 'merge: missing side');
console.log('engine ref: ' + n + ' checks passed');
