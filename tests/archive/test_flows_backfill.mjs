// node tests/archive/test_flows_backfill.mjs — offline checks of the flow-history backfill (no network)
import assert from 'node:assert/strict';
import { instruments, historyRows, COLS } from '../../scripts/archive/flows-backfill.mjs';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
t('instruments: unique insCodes, symbol and name kept', () => {
  const r = instruments({ marketwatch: [{ insCode: 1, lva: ' فولاد ', lvc: 'فولاد مباركه' }, { insCode: '1', lva: 'x' }, { lva: 'no code' }, { insCode: 2, lva: 'شپنا' }] });
  assert.deepEqual(r, [{ insCode: '1', sym: 'فولاد', name: 'فولاد مباركه' }, { insCode: '2', sym: 'شپنا', name: '' }]);
  assert.deepEqual(instruments(null), []);
});
t('historyRows: oldest first, one row per date, bad dates dropped, COLS order', () => {
  const r = historyRows({ clientType: [{ recDate: 20261207, buy_I_Value: 5, sell_CountN: '3' }, { recDate: 20081126, buy_I_Value: 1 }, { recDate: 20261207, buy_I_Value: 99 }, { recDate: 0 }] });
  assert.equal(r.length, 2); assert.equal(r[0][0], 20081126); assert.equal(r[1][0], 20261207);
  assert.equal(r[1][COLS.indexOf('buy_I_Value')], 5, 'first row for a date wins');
  assert.equal(r[1][COLS.indexOf('sell_CountN')], 3, 'numeric strings converted');
  assert.equal(r[0][COLS.indexOf('sell_N_Value')], null, 'missing field is null');
  assert.deepEqual(historyRows(undefined), []);
});
console.log(`${n} checks passed`);
