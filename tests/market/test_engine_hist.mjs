// Engine price-history store and its public-source parsers (offline: fixed source answers, no network).
import assert from 'node:assert/strict';
import { parseTgju, parseCg, parseCnbc, parseTreasury, parseIndex, parseDaily, SERIES } from '../../scripts/market/engine/hist/sources.mjs';
import { empty, put, merge } from '../../scripts/market/engine/hist/store.mjs';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
t('TGJU summary rows -> [d,o,h,l,c] (source order open, low, high, close)', () => {
  const r = parseTgju({ data: [['1,000', '<span>990</span>', '1,050', '1,020', '+20', '2%', '1405/09/25', '2026/12/16'], ['x', 'y'], ['0', '0', '0', '0', '', '', '', '2026/12/15']] });
  assert.deepEqual(r, [[20261216, 1000, 1050, 990, 1020]]);
});
t('CoinGecko drops the running day', () => {
  const today = Date.now(), r = parseCg({ prices: [[Date.UTC(2026, 11, 14), 100], [Date.UTC(2026, 11, 15), 101], [today, 999]] });
  assert.deepEqual(r, [[20261214, null, null, null, 100], [20261215, null, null, null, 101]]);
});
t('CNBC bars with a unit multiplier', () => {
  const r = parseCnbc({ barData: { priceBars: [{ open: '4', high: '5', low: '3', close: '4.5', tradeTime: '20261215000000' }, { close: 0, tradeTime: '20261216000000' }] } }, 2);
  assert.deepEqual(r, [[20261215, 8, 10, 6, 9]]);
});
t('Treasury CSV column', () => {
  const r = parseTreasury('Date,"1 Mo","10 Yr"\n12/15/2026,4.1,4.25\n12/12/2026,4.0,N/A\n', '10 Yr');
  assert.deepEqual(r, [[20261215, null, null, null, 4.25]]);
  assert.throws(() => parseTreasury('Date,"1 Mo"\n12/15/2026,4.1\n', '10 Yr'));
});
t('TSETMC index history', () => {
  assert.deepEqual(parseIndex({ indexB2: [{ dEven: 20261215, xNivInuClMresIbs: 3000000, xNivInuPhMresIbs: 3010000, xNivInuPbMresIbs: 2990000 }, { dEven: 20261216, xNivInuClMresIbs: 0 }] }), [[20261215, null, 3010000, 2990000, 3000000]]);
});
t('TSETMC daily rows keep trading days only', () => {
  const r = parseDaily({ closingPriceDaily: [{ dEven: 20261215, priceFirst: 10, priceMax: 11, priceMin: 9, pClosing: 10.5, priceYesterday: 10, qTotTran5J: 100, qTotCap: 1050, zTotTran: 5 }, { dEven: 20261214, pClosing: 10, zTotTran: 0 }] });
  assert.deepEqual(r, [[20261215, 10, 11, 9, 10.5, 10, 100, 1050]]);
});
t('store: append-only, never rewrites stored dates, rejects bad rows', () => {
  const S = empty();
  put(S, 'ons', 'px', 'a', [[20261214, 1, 2, 0.5, 1.5], [20261215, 1, 2, 0.5, 1.6]], 1);
  const r = put(S, 'ons', 'px', 'b', [[20261213, 1, 1, 1, 9], [20261215, null, null, null, 1.605], [20261216, 1, 2, 1, NaN], [20261217, 1, 2, 1, 1.7], [123, 1, 1, 1, 1]], 2);
  assert.deepEqual(S.series.ons.rows, [[20261214, 1, 2, 0.5, 1.5], [20261215, 1, 2, 0.5, 1.6], [20261217, 1, 2, 1, 1.7]]);
  assert.equal(r.added, 1); assert.equal(S.series.ons.ok, 2); assert.equal(S.series.ons.src, 'b');
  assert.throws(() => put(S, 'ons', 'tse', 'c', [], 3));
  assert.deepEqual(merge('px', [], [[20261216, 1, 1, 1, 1], [20261215, 1, 1, 1, 1]]).map((x) => x[0]), [20261215, 20261216]);
});
t('store: a source that disagrees on the last stored date is not spliced in', () => {
  const S = empty();
  put(S, 'wti', 'px', 'seed', [[20250310, null, null, null, 66.25], [20250311, null, null, null, 67.68]], 0);
  const r = put(S, 'wti', 'px', 'cnbc', [[20250311, 1, 1, 1, 66.25], [20250312, 1, 1, 1, 67.68]], 5);
  assert.equal(r.added, 0); assert.deepEqual(r.mismatch, { date: 20250311, stored: 67.68, source: 66.25 });
  assert.equal(S.series.wti.rows.length, 2); assert.equal(S.series.wti.ok, 0); assert.equal(S.series.wti.src, 'seed');
});
t('every non-fund series the AMMIM families use has a source', () => {
  for (const k of ['mesghal', 'geram18', 'geram24', 'sekee', 'sekeb', 'nim', 'rob', 'gerami', 'ons', 'price_dollar_rl', 'price_eur', 'price_aed', 'crypto-tether-irr', 'btc', 'eth', 'brent', 'wti', 'ng', 'copper', 'alu', 'ust10', 'i:tot', 'i:eqw'])
    assert.ok(SERIES[k] && typeof SERIES[k].fetch === 'function', k);
});
console.log(n + ' checks passed');
