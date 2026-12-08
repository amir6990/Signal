/* A new app version must not reload the page under a half-typed entry: the page reloads only when the person asks.
 * Run: node tests/e2e/test_update_no_reload.js   (Playwright + Chromium; files served from disk through request routing, no server) */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '../../hub');
const TYPES = { html: 'text/html', js: 'application/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', png: 'image/png', svg: 'image/svg+xml' };
const results = [];
async function test(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, e.message]); } }

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  // a stand-in service worker container: an update that activates by itself fires 'controllerchange' on it
  await ctx.addInitScript(() => { const sw = new EventTarget(); sw.controller = {}; sw.register = () => Promise.resolve({ waiting: null, addEventListener() {}, update: () => Promise.resolve() }); Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true }); });
  await ctx.route('http://hub.test/**', route => {
    const p = path.join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname));
    if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) return route.fulfill({ status: 404, body: '' });
    route.fulfill({ status: 200, body: fs.readFileSync(p), headers: { 'content-type': TYPES[path.extname(p).slice(1)] || 'application/octet-stream' } });
  });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  let loads = 0; page.on('load', () => loads++);
  await page.goto('http://hub.test/desk.html#my-invest', { waitUntil: 'load' });
  await page.waitForSelector('#mi-s', { timeout: 30000 });

  await test('a version activated by itself does not reload the page; typed text stays; the bar offers the reload', async () => {
    await page.fill('#mi-s', 'نماد-آزمون'); await page.focus('#mi-p'); await page.keyboard.type('123');
    const l0 = loads;
    await page.evaluate(() => { const sw = navigator.serviceWorker; sw.dispatchEvent(new Event('controllerchange')); sw.dispatchEvent(new Event('controllerchange')); });
    await page.waitForTimeout(1500);
    assert.strictEqual(loads, l0, 'page reloaded');
    assert.deepStrictEqual(await page.evaluate(() => [document.getElementById('mi-s').value, document.getElementById('mi-p').value]), ['نماد-آزمون', '123']);
    const bar = await page.evaluate(() => { const b = document.getElementById('pwa-bar'); return b && b.style.display !== 'none' ? b.textContent : ''; });
    assert.ok(/تازه کردن صفحه/.test(bar), 'no reload offer: ' + bar);
  });

  await test('pressing the bar button reloads', async () => {
    const l0 = loads;
    await page.click('#pwa-bar button'); await page.waitForTimeout(3000);
    assert.ok(loads > l0, 'no reload after the button');
  });

  await test('no uncaught page errors', async () => { assert.deepStrictEqual(errors.filter(m => !/serviceWorker|service worker/i.test(m)), []); });
  await browser.close();
  results.forEach(r => console.log(r.join(' | ')));
  process.exit(results.some(r => r[0] === 'FAIL') ? 1 : 0);
})();
