/* TGJU deep history in the app (2026-12-08): the deep fetch only ADDS rows older than the stored first row, never changes a stored row,
 * stamps and logs what it added, repairs TGJU's low > high rows with the raw values kept, and does not ask again once the series holds
 * TGJU's whole depth. Hub.data.tgju is stubbed (TGJU is not reachable from the test machine).
 * Run: node tests/e2e/test_history_backfill.js   (Playwright + Chromium; hub/trading.html opened from disk) */
const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');
const PAGE = 'file://' + path.resolve(__dirname, '../../hub/trading.html');
const results = [];
async function test(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, e.message]); } }
(async () => {
  const browser = await chromium.launch(), page = await (await browser.newContext()).newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(PAGE, { waitUntil: 'load' });
  await page.waitForFunction(() => window.Hub && Hub.signals && Hub.signals.gold && Hub.data && Hub.histMerge && Hub.histMerge.backfill, null, { timeout: 30000 });
  const out = await page.evaluate(async () => {
    const day = i => { const d = new Date(Date.UTC(2013, 6, 22) + i * 864e5); return d.getUTCFullYear() * 1e4 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };
    const N = 3500, src = []; for (let i = 0; i < N; i++) { const p = 1000 + i; src.push({ date: day(i), open: p, high: p + 2, low: p - 2, close: p + 1 }); }
    // TGJU's text-compare bug on one stored day and one old day
    src[N - 100] = { date: day(N - 100), open: 1007, low: 1100, high: 999, close: 994 }; src[50] = { date: day(50), open: 1060, low: 1100, high: 999, close: 1049 };
    const calls = []; Hub.data.tgju = function (k, len) { calls.push([k, len]); const n = len ? Math.min(len, N) : N; const rows = src.slice(-n).map(r => Hub.histMerge.fixOHLC(Object.assign({}, r))); Object.defineProperty(rows, 'total', { value: N }); return Promise.resolve(rows); };
    Hub.data.tgjuNow = () => Promise.reject(new Error('offline'));
    const stored = src.slice(N - 3000).map(r => Object.assign({}, r));            // the 3,000-row history, as published today (bug row still raw)
    const S = Hub.signals.gold.sample(); S.meta.source = 'TGJU'; S.meta.deep = { ons: { at: Date.now() - 20 * 864e5, n: 3000, got: 3000 } };
    S.ins = [{ series: 'ounce', key: 'ons', active: true }]; S.data = { ons: stored };
    const before = JSON.parse(JSON.stringify(stored));
    const e1 = await Hub.signals.gold.fetch(S); const after1 = S.data.ons, c1 = calls.slice(); calls.length = 0;
    const e2 = await Hub.signals.gold.fetch(S); const c2 = calls.slice();
    const old = after1.filter(r => !r.bf), added = after1.filter(r => r.bf);
    const changed = before.filter((r, i) => { const o = old.find(x => x.date === r.date); return !o || ['open', 'close'].some(f => o[f] !== r[f]) || (!o.ohlcFix && (o.high !== r.high || o.low !== r.low)); }).length;
    return { e1, e2, c1, c2, n: after1.length, added: added.length, firstAdded: added[0] && added[0].date, day0: day(0), changed, log: S.meta.backfill && S.meta.backfill.ons, deep: S.meta.deep.ons, fixLog: S.meta.ohlcFix && S.meta.ohlcFix.ons,
      bugStored: after1.find(r => r.date === day(N - 100)), bugOld: after1.find(r => r.date === day(50)), sorted: after1.every((r, i) => !i || r.date > after1[i - 1].date),
      un: Hub.histMerge.unbackfill(after1, S.meta.backfill.ons.id).length };
  });
  await test('the deep fetch asks TGJU for 8,000 rows once, then not again once the whole depth is held', async () => {
    assert.deepStrictEqual(out.c1.filter(c => c[0] === 'ons'), [['ons', 8000]]); assert.deepStrictEqual(out.c2.filter(c => c[0] === 'ons'), [['ons', 40]]);
  });
  await test('older rows are added (500), stamped and logged with source and time; the series is complete and in order', async () => {
    assert.strictEqual(out.n, 3500); assert.strictEqual(out.added, 500); assert.strictEqual(out.firstAdded, out.day0); assert.ok(out.sorted);
    assert.strictEqual(out.log.src, 'TGJU'); assert.strictEqual(out.log.added, 500); assert.ok(/^tgju-\d{4}-\d{2}-\d{2}$/.test(out.log.id)); assert.ok(out.log.at); assert.strictEqual(out.deep.total, 3500);
  });
  await test('no stored row changed its open/close, and only the TGJU low>high row changed its high/low (marked, raw kept)', async () => {
    assert.strictEqual(out.changed, 0);
    assert.deepStrictEqual([out.bugStored.high, out.bugStored.low, out.bugStored.ohlcFix], [1100, 994, 1]); assert.deepStrictEqual(out.bugStored.rawHL, [1100, 999]);
    assert.deepStrictEqual([out.bugOld.high, out.bugOld.low, out.bugOld.ohlcFix], [1100, 999, 1]);
  });
  await test('the backfill is reversible: removing its stamp gives back the 3,000 stored rows', async () => { assert.strictEqual(out.un, 3000); });
  await test('no page errors and no fetch errors', async () => { assert.deepStrictEqual(errors, []); assert.ok(!(out.e1 || []).some(e => /ons/.test(e)), JSON.stringify(out.e1)); });
  await browser.close();
  results.forEach(r => console.log(r.join(' — '))); const f = results.filter(r => r[0] === 'FAIL').length; console.log(`\n${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0);
})();
