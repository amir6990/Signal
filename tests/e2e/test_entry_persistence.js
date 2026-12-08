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
  const open = async (hash) => { await page.goto(DESK + '#' + hash, { waitUntil: 'load' }); await page.waitForFunction(() => window.Hub && Hub.util && document.querySelector('#view .tab-body'), null, { timeout: 30000 }); await page.waitForTimeout(1500); };
  const vals = () => page.evaluate(() => ['mi-s', 'mi-d', 'mi-p', 'mi-q', 'mi-f'].map(id => (document.getElementById(id) || {}).value));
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
    const n0 = await page.evaluate(() => (Hub.util.store.get('hub.tradingEngine.v1', {}).e || {}).positions?.length || 0);
    await page.click('button:text-is("ثبت موقعیت")'); await page.waitForTimeout(300);
    const msg = await page.evaluate(() => (document.querySelector('[role=status]') || {}).textContent || '');
    assert.ok(/پیدا نشد/.test(msg), 'no message: ' + msg);
    assert.strictEqual((await vals())[0], 'نماد-آزمون');
    const n1 = await page.evaluate(() => (Hub.util.store.get('hub.tradingEngine.v1', {}).e || {}).positions?.length || 0);
    assert.strictEqual(n1, n0);
  });

  await test('add a position, restart the app, it is still there; delete, restart, it is gone', async () => {
    assert.ok(sym, 'no tradable symbol in the bundled data');
    await page.fill('#mi-s', sym); await page.fill('#mi-p', '۱۲٬۳۴۵'); await page.fill('#mi-q', '100'); await page.fill('#mi-f', '');
    await page.click('button:text-is("ثبت موقعیت")'); await page.waitForTimeout(800);
    assert.deepStrictEqual(await vals(), ['', '', '', '', ''], 'form not cleared after a successful save');
    await page.waitForTimeout(1500);                       // let the IndexedDB write land
    await open('my-invest');                               // restart
    const saved = await page.evaluate((s) => (Hub.util.store.get('hub.tradingEngine.v1', {}).e.positions || []).filter(p => p.asset === s), sym);
    assert.strictEqual(saved.length, 1, 'position not persisted across restart');
    assert.strictEqual(saved[0].entry, 12345, 'Persian digits / separator parsed wrong: ' + saved[0].entry);
    assert.strictEqual(saved[0].qty, 100);
    const shown = await page.evaluate((s) => [...document.querySelectorAll('#view table b')].some(b => b.textContent === s), sym);
    assert.ok(shown, 'saved position not shown in the table');
    await page.evaluate((s) => { const row = [...document.querySelectorAll('#view table tr')].find(tr => tr.querySelector('b') && tr.querySelector('b').textContent === s); row.querySelector('button').click(); }, sym);
    await page.waitForTimeout(1500);
    await open('my-invest');
    const left = await page.evaluate((s) => (Hub.util.store.get('hub.tradingEngine.v1', {}).e.positions || []).filter(p => p.asset === s).length, sym);
    assert.strictEqual(left, 0, 'deleted position came back after restart');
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
    const cnt = p => p.evaluate(s => ((Hub.util.store.get('hub.tradingEngine.v1', {}).e || {}).positions || []).filter(x => x.asset === s).length, sym);
    assert.strictEqual(await cnt(A), 1, 'the trading page never saw the new position');
    // an edit on the trading page (any committed field), then leaving it: both write the page's state
    await A.evaluate(() => { const i = document.querySelector('#view input[type=number], #view select'); if (i) i.dispatchEvent(new Event('change', { bubbles: true })); });
    await A.waitForTimeout(1500);
    await A.evaluate(() => { location.hash = '#data-center'; }); await A.waitForTimeout(2500);
    await open('my-invest');
    assert.strictEqual(await cnt(page), 1, 'position erased by the other page');
    // clean up
    await page.evaluate(s => { const S = Hub.util.store.get('hub.tradingEngine.v1', {}); S.e.positions = S.e.positions.filter(p => p.asset !== s); Hub.util.store.set('hub.tradingEngine.v1', S); }, sym);
    await A.close();
  });

  await test('no uncaught page errors', async () => { assert.deepStrictEqual(errors, []); });

  await browser.close();
  results.forEach(r => console.log(r.join(' | ')));
  process.exit(results.some(r => r[0] === 'FAIL') ? 1 : 0);
})();
