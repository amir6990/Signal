import assert from 'node:assert/strict';
import { changes, lastByCode } from '../../scripts/archive/eps-vintages.mjs';
const rows = [{ insCode: 1, lva: 'a', eps: 100, pe: '5.5', pClosing: 550 }, { insCode: 2, lva: 'b', eps: 0 }, { insCode: 3, lva: 'c', eps: 7, pe: null }];
let c = changes(rows, new Map(), 20261209); assert.equal(c.length, 2); assert.equal(c[0].pe, 5.5);
const last = lastByCode(c.map(o => JSON.stringify(o)).join('\n'));
assert.equal(changes(rows, last, 20261210).length, 0, 'unchanged EPS writes nothing');
rows[0].eps = 120; c = changes(rows, last, 20261210); assert.deepEqual(c.map(x => [x.c, x.eps, x.d]), [['1', 120, 20261210]]);
console.log('eps-vintages: all checks passed');
