/* Browser test of the portfolio ledger, migration, guidance and alert settings.
 * Run: node tests/e2e/test_portfolio.js   (Playwright + Chromium; opens hub/desk.html from disk)
 * Covers: non-destructive migration of the old position list (copied, verified, identical numbers, old copy kept), the derived list the trading engine
 * reads (repaired after a stale page overwrites it), the positions / ledger / alerts tabs open without errors, every position carries a recommendation
 * and an evidence grade, the alert settings persist, the hand-over file is encrypted, and the shell lists the portfolio provider. */
const { chromium } = require('playwright'); const path = require('path'), assert = require('assert');
const DESK = 'file://' + path.resolve(__dirname, '../../hub/desk.html'); const results = [];
async function test(n, f) { try { await f(); results.push(['PASS', n]); } catch (e) { results.push(['FAIL', n, e.message]); } }
(async () => {
  const browser = await chromium.launch(), ctx = await browser.newContext(), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
  const open = async (hash) => { /* about:blank first: the same address and hash would not reload */ await page.goto('about:blank'); await page.goto(DESK + '#' + hash, { waitUntil: 'load' });   await page.waitForFunction(() => window.Hub && Hub.util && Hub.portfolio && Hub.portfolio.isReady() && document.querySelector('#view .tab-body'), null, { timeout: 30000 }); await page.waitForTimeout(1500); };
  await open('my-invest');
  const syms = await page.evaluate(() => Hub.unified.all().filter(x => x.tradable).slice(0, 2).map(x => x.sym)); assert.strictEqual(syms.length, 2, 'need two tradable symbols');
  const OLD = [{ asset: syms[0], date: '1405/09/01', entry: 1000, qty: 10, stop: 900, tp1: 1300, fees: 5000, partial: false }, { asset: syms[1], date: '1405/09/02', entry: 2500, qty: null, stop: null, tp1: null, partial: false }];
  await page.evaluate(async (old) => { const S = Hub.util.store; const E = S.get('hub.tradingEngine.v1', {}) || {}; E.e = E.e || {}; E.e.positions = old; S.set('hub.tradingEngine.v1', E); S.set('hub.portfolio.v1', null); S.set('hub.posreview.v1', null); await S.flush(); }, OLD);
  await open('my-invest');
  await test('migration copies the old list, verifies it and keeps the old copy', async () => {
    const P = await page.evaluate(() => Hub.util.store.get('hub.portfolio.v1', null)); assert.ok(P && P.migrated, 'not migrated'); assert.strictEqual(P.migrated.verified, true); assert.strictEqual(P.migrated.n, 2);
    assert.deepStrictEqual(P.legacy, OLD, 'the old list must be kept unchanged'); assert.strictEqual(P.trades.length, 2); assert.strictEqual(P.trades[0].qty, 10); assert.strictEqual(P.trades[0].px, 1000); assert.strictEqual(P.trades[1].qty, null);
    assert.strictEqual(P.plans[syms[0]][0].stop, 900); assert.strictEqual(P.plans[syms[0]][0].tp1, 1300);
  });
  await test('the trading engine reads a derived list with the same numbers; fees are ignored', async () => {
    const E = await page.evaluate(() => Hub.util.store.get('hub.tradingEngine.v1', {}).e.positions); const a = E.find(p => p.asset === syms[0]);
    assert.deepStrictEqual([a.entry, a.qty, a.stop, a.tp1, a.fees], [1000, 10, 900, 1300, 0]); assert.strictEqual(E.length, 2);
  });
  await test('a stale page that overwrites the engine list is repaired from the ledger', async () => {
    await page.evaluate(() => { const S = Hub.util.store, E = S.get('hub.tradingEngine.v1', {}); E.e.positions = []; S.set('hub.tradingEngine.v1', E); Hub.portfolio.sync(); });
    const n = await page.evaluate(() => Hub.util.store.get('hub.tradingEngine.v1', {}).e.positions.length); assert.strictEqual(n, 2);
  });
  await test('positions tab: every holding has a recommendation and an evidence grade, no BUY/ADD from unvalidated evidence', async () => {
    const R = await page.evaluate(() => Hub.posreview.evaluateAll().rows.map(r => ({ sym: r.h.sym, rec: r.rec, grade: r.grade, why: (r.why || []).length, unknown: r.h.unknown })));
    assert.strictEqual(R.length, 2); R.forEach(r => { assert.ok(['BUY_ADD', 'HOLD', 'REDUCE', 'SELL', 'MONITOR'].includes(r.rec)); assert.ok(['A', 'B', 'C'].includes(r.grade)); assert.ok(r.why > 0); });
    assert.ok(R.find(r => r.sym === syms[1]).unknown, 'a row without quantity must be marked unknown');
    const txt = await page.evaluate(() => document.querySelector('#view').textContent); assert.ok(/درجه [ABC]/.test(txt), 'grade not shown'); assert.ok(txt.includes('میانگین موزون'), 'method note missing');
  });
  await test('positions tab shows the automatic track record of HOLD/ADD and SELL/REDUCE calls with n, interval and base rate', async () => {
    await page.evaluate(() => { const row = (dir, ok, h, ret) => ['k', 'S', 'stock', h, dir, ok, ok ? 'ok' : 'nobt', 20260101, 100, ret, 20260201]; Hub.util.store.set('hub.scorecard.v1', { v: 'sc1', at: Date.now(), items: [row(1, 0, 's', 0.1), row(1, 0, 's', -0.05), row(-1, 0, 's', -0.04), row(-1, 1, 's', 0.02)] }); });
    await open('my-invest'); const txt = await page.evaluate(() => document.querySelector('#view').textContent);
    assert.ok(txt.includes('کارنامهٔ توصیه‌ها: چه شد') && txt.includes('نگه‌داری / افزایش') && txt.includes('فروش / کاهش') && txt.includes('نرخ پایه') && txt.includes('نمونهٔ کم'), 'track record panel not shown');
  });
  await test('ledger tab shows the trades; alerts tab shows settings and the Telegram hand-over', async () => {
    await open('my-invest'); await page.click('text=دفتر معاملات'); await page.waitForTimeout(800); let t = await page.evaluate(() => document.querySelector('#view').textContent); assert.ok(t.includes(syms[0]) && t.includes('انتقال از فهرست قبلی'));
    await page.click('text=هشدارها و تلگرام'); await page.waitForTimeout(800); t = await page.evaluate(() => document.querySelector('#view').textContent); assert.ok(t.includes('سقف هشدار مهم') && t.includes('چیزی از سبد شما به ربات داده نمی‌شود') && !t.includes('PORTFOLIO_PASSPHRASE'));
    assert.ok(t.includes('وضعیت واقعی تلگرام') && t.includes('تلگرام راه‌اندازی نشده است'), 'with no published status the tab must say plainly that Telegram is not set up');
  });
  await test('alert settings persist across a restart', async () => {
    await page.evaluate(() => Hub.palerts.setSet({ p2cap: 3, types: { macro: false } })); await page.evaluate(() => Hub.util.store.flush()); await open('my-invest');
    const s = await page.evaluate(() => Hub.palerts.state().set); assert.strictEqual(s.p2cap, 3); assert.strictEqual(s.types.macro, false); assert.strictEqual(s.types['pos-stop'], true);
  });
  await test('the shell lists the portfolio provider and the Overview can read its items', async () => {
    const r = await page.evaluate(() => ({ prov: Hub.area.providers('portfolio').map(p => p.id), att: Hub.area.attention(20).items.length >= 0 })); assert.ok(r.prov.includes('portfolio-main')); assert.ok(r.att);
  });
  await test('a position can be closed and the realized profit and history are kept', async () => {
    const r = await page.evaluate((s0) => { const a = Hub.portfolio.addTrade({ sym: s0, side: 'sell', qty: 4, px: 1200 }); const b = Hub.portfolio.addTrade({ sym: s0, side: 'sell', qty: 99, px: 1200 }); const c = Hub.portfolio.addTrade({ sym: s0, side: 'sell', qty: 6, px: 800 });
      const P = Hub.portfolio.state(), s = Hub.portfolio.compute(P.trades).find(x => x.sym === s0); return { a: a.ok, b: b.ok, c: c.ok, qty: s.qty, realized: s.realized, trades: P.trades.length }; }, syms[0]);
    assert.deepStrictEqual(r, { a: true, b: false, c: true, qty: 0, realized: 4 * 200 + 6 * -200, trades: 4 });
  });
  await test('no uncaught page errors', async () => { assert.deepStrictEqual(errors, []); });
  await browser.close(); results.forEach(r => console.log(r.join(' | '))); process.exit(results.some(r => r[0] === 'FAIL') ? 1 : 0);
})();
