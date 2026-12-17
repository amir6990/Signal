// Unit checks for the market engine's own reference series reader (scripts/market/engine/ref.mjs). No network.
import assert from 'node:assert/strict';
import { parseTgju, parseIndex, mergeRows, relayRows, storeRows } from '../../scripts/market/engine/ref.mjs';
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

// rows the Altis app read in Iran (market-desktop/relay.js), used only when the runner cannot read a series
const NOW = Date.parse('2026-12-17T12:00:00Z');
const B = { v: 1, by: 'altis', at: '2026-12-17T11:30:00Z', index: [[20261217, 4010000], [20261216, 4000000], [0, 5]], tgju: { geram18: [[20261217, 125e5]], price_dollar_rl: [[20261217, 1e6]], ons: [[20261217, 4300]], sekee: [[20261217, -1]] } };
ok(JSON.stringify(relayRows(B, 'tedpix', NOW)) === JSON.stringify([[20261216, 4000000], [20261217, 4010000]]), 'relay: index rows sorted, bad row dropped');
ok(relayRows(B, 'gold18', NOW)[0][1] === 125e5 && relayRows(B, 'usd', NOW)[0][1] === 1e6 && relayRows(B, 'g:ons', NOW).length === 1, 'relay: gold18, usd and extra keys map to the TGJU names');
ok(relayRows(B, 'g:sekee', NOW).length === 0 && relayRows(B, 'g:nim', NOW).length === 0, 'relay: a bad or missing series gives nothing');
ok(relayRows(Object.assign({}, B, { at: '2026-12-10T00:00:00Z' }), 'tedpix', NOW).length === 0, 'relay: a file read more than 5 days ago is not used');
ok(relayRows(Object.assign({}, B, { by: 'x' }), 'tedpix', NOW).length === 0 && relayRows(null, 'tedpix', NOW).length === 0, 'relay: not an Altis file, or none');

// the repo's TGJU store (hub/data/tgju.json), used only when the direct read and the relay files have nothing
const ST = { publishedAt: '2026-12-17T10:00:00Z', stores: { 'hub.sig-gold.v1': { data: { geram18: [{ date: 20261216, close: 2.5e8 }, { date: 20261215, close: 2.4e8 }, { date: 0, close: 9 }, { date: 20261214, close: 0 }], ons: [{ date: 20261216, close: 3600 }] } }, 'hub.sig-fx.v1': { data: { price_dollar_rl: [{ date: 20261216, close: 2.86e6 }] } } } };
ok(JSON.stringify(storeRows(ST, 'gold18', NOW)) === JSON.stringify([[20261215, 2.4e8], [20261216, 2.5e8]]), 'store: gold rows sorted, bad rows dropped');
ok(storeRows(ST, 'usd', NOW)[0][1] === 2.86e6 && storeRows(ST, 'g:ons', NOW).length === 1, 'store: dollar and extra keys map to the TGJU names');
ok(storeRows(ST, 'tedpix', NOW).length === 0 && storeRows(ST, 'g:nim', NOW).length === 0, 'store: no index, a missing series gives nothing');
ok(storeRows(Object.assign({}, ST, { publishedAt: '2026-12-10T00:00:00Z' }), 'gold18', NOW).length === 0 && storeRows(null, 'gold18', NOW).length === 0, 'store: a store older than 5 days, or none, is not used');
console.log('engine ref: ' + n + ' checks passed');
