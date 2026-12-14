// node tests/archive/test_flows_backfill.mjs — offline checks of the flow-history backfill (no network)
import assert from 'node:assert/strict';
import { instruments, historyRows, COLS } from '../../scripts/archive/flows-backfill.mjs';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
t('instruments: universe from the flow feed, names from the market watch when present', () => {
  const all = { clientTypeAllDto: [{ insCode: 1 }, { insCode: '1' }, { nocode: 1 }, { insCode: 2 }, { insCode: 3 }] };
  const mw = { marketwatch: [{ insCode: 1, lva: ' فولاد ', lvc: 'فولاد مباركه' }, { insCode: 2, lva: 'شپنا' }, { insCode: 99, lva: 'not in feed' }] };
  assert.deepEqual(instruments(all, mw), [{ insCode: '1', sym: 'فولاد', name: 'فولاد مباركه' }, { insCode: '2', sym: 'شپنا', name: '' }, { insCode: '3', sym: '', name: '' }]);
  assert.deepEqual(instruments(all, null).map(x => x.insCode), ['1', '2', '3'], 'works without a market watch');
  assert.deepEqual(instruments(null, null), []);
});
t('historyRows: oldest first, one row per date, bad dates dropped, COLS order', () => {
  const r = historyRows({ clientType: [{ recDate: 20261207, buy_I_Value: 5, sell_CountN: '3' }, { recDate: 20081126, buy_I_Value: 1 }, { recDate: 20261207, buy_I_Value: 99 }, { recDate: 0 }] });
  assert.equal(r.length, 2); assert.equal(r[0][0], 20081126); assert.equal(r[1][0], 20261207);
  assert.equal(r[1][COLS.indexOf('buy_I_Value')], 5, 'first row for a date wins');
  assert.equal(r[1][COLS.indexOf('sell_CountN')], 3, 'numeric strings converted');
  assert.equal(r[0][COLS.indexOf('sell_N_Value')], null, 'missing field is null');
  assert.deepEqual(historyRows(undefined), []);
});
t('historyRows: reads the history endpoint\'s count names (buy_I_Count …), 2026-12-14 bug', () => {
  const r = historyRows({ clientType: [{ recDate: 20261207, buy_I_Count: 412, sell_I_Count: 388, buy_N_Count: 3, sell_N_Count: 5 }, { recDate: 20261208, buy_CountI: 7 }] });
  const at = k => COLS.indexOf(k);
  assert.equal(r[0][at('buy_CountI')], 412); assert.equal(r[0][at('sell_CountI')], 388); assert.equal(r[0][at('buy_CountN')], 3); assert.equal(r[0][at('sell_CountN')], 5);
  assert.equal(r[1][at('buy_CountI')], 7, 'the live-list name still works'); assert.equal(r[1][at('sell_CountI')], null);
});
console.log(`${n} checks passed`);
