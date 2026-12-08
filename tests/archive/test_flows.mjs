// node tests/archive/test_flows.mjs — offline checks of the flow archive (no network)
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { buildRecord, appendIfNew, storedDates, fileFor, summariseHistory, MIN_ROWS } from '../../scripts/archive/flows.mjs';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const ov = (d, st = 'C') => ({ marketOverview: { marketActivityDEven: d, marketState: st } });
const dto = k => Array.from({ length: k }, (_, i) => ({ insCode: String(1000 + i), buy_I_Value: i * 10, sell_N_Volume: i, buy_CountI: 3 }));

t('builds a record with insCode first and all fields kept', () => {
  const r = buildRecord(ov(20261207), { clientTypeAllDto: [...dto(MIN_ROWS), { insCode: '1000', buy_I_Value: 999 }, { insCode: '9', extra: 5 }] }, 'X');
  assert.equal(r.date, 20261207); assert.equal(r.at, 'X'); assert.equal(r.state, 'C'); assert.equal(r.cols[0], 'insCode');
  assert.deepEqual(r.cols, ['insCode', 'buy_CountI', 'buy_I_Value', 'extra', 'sell_N_Volume']);
  assert.equal(r.n, MIN_ROWS + 1, 'duplicate insCode dropped, new one kept');
  assert.equal(r.rows.find(x => x[0] === '1000')[2], 0, 'first occurrence of a duplicate wins');
  assert.equal(r.rows.find(x => x[0] === '9')[1], null, 'missing field stored as null');
});
t('rejects a missing session date', () => assert.throws(() => buildRecord(ov(0), { clientTypeAllDto: dto(MIN_ROWS) }), /session date/));
t('rejects an open market (partial intraday totals)', () => assert.throws(() => buildRecord(ov(20261207, 'F'), { clientTypeAllDto: dto(MIN_ROWS) }), /market is open/));
t('rejects a short response', () => assert.throws(() => buildRecord(ov(20261207), { clientTypeAllDto: dto(MIN_ROWS - 1) }), /only/));
t('rejects an empty response', () => assert.throws(() => buildRecord(ov(20261207), null), /only 0/));
t('appends once per session, monthly files', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flows-'));
  const a = buildRecord(ov(20261207), { clientTypeAllDto: dto(MIN_ROWS) }), b = buildRecord(ov(20261208), { clientTypeAllDto: dto(MIN_ROWS) }), c = buildRecord(ov(20270101), { clientTypeAllDto: dto(MIN_ROWS) });
  assert.equal(appendIfNew(dir, a), true); assert.equal(appendIfNew(dir, a), false, 'same session twice is skipped');
  assert.equal(appendIfNew(dir, b), true); assert.equal(appendIfNew(dir, c), true);
  assert.deepEqual([...storedDates(fileFor(dir, 20261207))].sort(), [20261207, 20261208]);
  assert.deepEqual([...storedDates(fileFor(dir, 20270101))], [20270101]);
  const lines = fs.readFileSync(fileFor(dir, 20261207), 'utf8').trim().split('\n'); assert.equal(lines.length, 2);
  assert.equal(JSON.parse(lines[0]).rows.length, MIN_ROWS);
});
t('history summary: rows, first and last session', () => {
  assert.deepEqual(summariseHistory({ clientType: [{ recDate: 20261207 }, { recDate: 20080321 }, { recDate: 0 }] }), { rows: 2, first: 20080321, last: 20261207 });
  assert.deepEqual(summariseHistory(null), { rows: 0, first: null, last: null });
});
console.log(`${n} checks passed`);
