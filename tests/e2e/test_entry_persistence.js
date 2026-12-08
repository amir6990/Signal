/* Critical data-entry workflows of the desk (Trading Opportunities / My Investments).
 * Run: node tests/e2e/test_entry_persistence.js   (needs the pre-installed Playwright + Chromium; opens hub/desk.html from disk)
 * Covers: typing survives background redraws (live tick, store event, engine run), a draft survives losing focus,
 * add / reload (restart) / delete / reload of a position, a clear message for a bad entry, and no page errors. */
const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');

const DESK = 'file://' + path.resolve(__dirname, '../../hub/desk.html');
const results = [];
async function test(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, e.message]); } }

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const open = async (hash) => { /* about:blank first: the same address and hash would not reload */ await page.goto('about:blank'); await page.goto(DESK + '#' + hash, { waitUntil: 'load' });   await page.waitForFunction(() => window.Hub && Hub.util && Hub.portfolio && Hub.portfolio.isReady() && document.querySelector('#view .tab-body'), null, { timeout: 30000 }); await page.waitForTimeout(1500); };
  const vals = () => page.evaluate(() => ['mi-s', 'mi-d', 'mi-p', 'mi-q'].map(id => (document.getElementById(id) || {}).value));
  const tick = () => page.evaluate(() => { const S = Hub.util.store; S.set('hub.livepx.v1', Object.assign({}, S.get('hub.livepx.v1', {}) || {}, { at: Date.now() })); document.dispatchEvent(new CustomEvent('hub:store', { detail: { k: 'hub.livepx.v1' } })); });

  await open('my-invest');
  const sym = await page.evaluate(() => { const a = Hub.unified.all().filter(x => x.tradable); return a.length ? a[0].sym : null; });

  await test('typing survives a live-price tick (focused field)', async () => {
    await page.fill('#mi-s', 'نماد-آزمون'); await page.fill('#mi-p', '5000'); await page.focus('#mi-q'); await page.keyboard.type('12');
    await tick(); await page.waitForTimeout(4000);
    assert.deepStrictEqual((await vals()).slice(0, 4), ['نماد-آزمون', '', '5000', '12']);
    assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'mi-q', 'focus was lost');
  });

  await test('typed values survive a redraw after the field lost focus', async () => {
    await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(600);
    await tick(); await page.waitForTimeout(4000);
    await page.evaluate(() => Hub.rerenderAll()); await page.waitForTimeout(1500);
    assert.deepStrictEqual((await vals()).slice(0, 4), ['نماد-آزمون', '', '5000', '12']);
  });

  await test('unknown symbol: clear message, values kept, nothing saved', async () => {
    const n0 = await page.evaluate(() => ((Hub.util.store.get('hub.portfolio.v1', {}) || {}).trades || []).length);
    await page.click('button:text-is("ثبت موقعیت")'); await page.waitForTimeout(300);
    const msg = await page.evaluate(() => (document.querySelector('[role=status]') || {}).textContent || '');
    assert.ok(/پیدا نشد/.test(msg), 'no message: ' + msg);
    assert.strictEqual((await vals())[0], 'نماد-آزمون');
    const n1 = await page.evaluate(() => ((Hub.util.store.get('hub.portfolio.v1', {}) || {}).trades || []).length);
    assert.strictEqual(n1, n0);
  });

  const ledgerOf = (s) => page.evaluate((sym0) => { const P = Hub.util.store.get('hub.portfolio.v1', {}) || {}; return { trades: (P.trades || []).filter(t => t.sym === sym0), pos: Hub.portfolio.compute(P.trades || []).filter(x => x.sym === sym0)[0] || null }; }, s);
  await test('add a buy, restart the app, it is still there; sell it, restart, realized profit is kept and the position is closed', async () => {
    assert.ok(sym, 'no tradable symbol in the bundled data');
    await page.fill('#mi-s', sym); await page.fill('#mi-p', '۱۲٬۳۴۵'); await page.fill('#mi-q', '100');
    await page.click('button:text-is("ثبت موقعیت")'); await page.waitForTimeout(800);
    assert.deepStrictEqual(await vals(), ['', '', '', ''], 'form not cleared after a successful save');
    await page.waitForTimeout(1500);                       // let the IndexedDB write land
    await open('my-invest');                               // restart
    let L = await ledgerOf(sym);
    assert.strictEqual(L.trades.length, 1, 'trade not persisted across restart');
    assert.strictEqual(L.trades[0].px, 12345, 'Persian digits / separator parsed wrong: ' + L.trades[0].px);
    assert.strictEqual(L.pos.qty, 100); assert.strictEqual(L.pos.avg, 12345);
    const engine = await page.evaluate((s) => (Hub.util.store.get('hub.tradingEngine.v1', {}).e.positions || []).filter(p => p.asset === s), sym);
    assert.strictEqual(engine.length, 1, 'the trading engine list (derived view) does not show the position'); assert.strictEqual(engine[0].entry, 12345);
    const shown = await page.evaluate((s) => [...document.querySelectorAll('#view table a')].some(b => b.textContent.indexOf(s) >= 0), sym);
    assert.ok(shown, 'saved position not shown in the table');
    await page.fill('#mi-s', sym); await page.fill('#mi-p', '13000'); await page.fill('#mi-q', '100');
    await page.click('button:text-is("ثبت فروش")'); await page.waitForTimeout(800); await page.waitForTimeout(1500);
    await open('my-invest');
    L = await ledgerOf(sym);
    assert.strictEqual(L.trades.length, 2, 'the history must keep both trades'); assert.strictEqual(L.pos.qty, 0); assert.strictEqual(Math.round(L.pos.realized), 65500, 'realized P/L wrong: ' + L.pos.realized);
    const engine2 = await page.evaluate((s) => (Hub.util.store.get('hub.tradingEngine.v1', {}).e.positions || []).filter(p => p.asset === s).length, sym);
    assert.strictEqual(engine2, 0, 'closed position still in the trading engine list');
  });

  await test('Trading opportunities centre: typed search survives an engine redraw', async () => {
    await open('trade-center/opp');
    const sel = 'input[aria-label="جست‌وجوی نماد یا نام"]';
    await page.waitForSelector(sel, { timeout: 30000 });
    await page.focus(sel); await page.keyboard.type('فولا');
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('hub:engine', { detail: { job: 'test' } })));
    await page.waitForTimeout(1500);
    const v = await page.evaluate((s) => [(document.querySelector(s) || {}).value, document.activeElement && document.activeElement.getAttribute('aria-label')], sel);
    assert.deepStrictEqual(v, ['فولا', 'جست‌وجوی نماد یا نام']);
    // once the field is left, the deferred redraw runs (the page is not frozen)
    await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(1500);
    const pend = await page.evaluate(() => Hub.util.pendingIdle());
    assert.deepStrictEqual(pend, [], 'deferred redraw never ran');
  });

  await test('two pages open: a position added on the desk survives the trading page saving its own state', async () => {
    const A = await ctx.newPage(); A.on('pageerror', e => errors.push('trading page: ' + e.message));
    await A.goto('file://' + path.resolve(__dirname, '../../hub/trading.html') + '#trading-engine', { waitUntil: 'load' }); await A.waitForTimeout(8000);
    await open('my-invest');
    await page.fill('#mi-s', sym); await page.fill('#mi-p', '1000'); await page.click('button:text-is("ثبت موقعیت")'); await page.waitForTimeout(2500);
    const cnt = p => p.evaluate(s => ((Hub.util.store.get('hub.tradingEngine.v1', {}).e || {}).positions || []).filter(x => x.asset === s).length, sym);   // the derived view the engine reads
    assert.strictEqual(await cnt(A), 1, 'the trading page never saw the new position');
    // an edit on the trading page (any committed field), then leaving it: both write the page's state
    await A.evaluate(() => { const i = document.querySelector('#view input[type=number], #view select'); if (i) i.dispatchEvent(new Event('change', { bubbles: true })); });
    await A.waitForTimeout(1500);
    await A.evaluate(() => { location.hash = '#data-center'; }); await A.waitForTimeout(2500);
    await open('my-invest');
    assert.strictEqual(await cnt(page), 1, 'position erased by the other page');
    // clean up
    await page.evaluate(s => { const P = Hub.util.store.get('hub.portfolio.v1', {}); P.trades = P.trades.filter(t => t.sym !== s); Hub.util.store.set('hub.portfolio.v1', P); Hub.portfolio.sync(); }, sym);
    await A.close();
  });

  await test('no uncaught page errors', async () => { assert.deepStrictEqual(errors, []); });

  await browser.close();
  results.forEach(r => console.log(r.join(' | ')));
  process.exit(results.some(r => r[0] === 'FAIL') ? 1 : 0);
})();
