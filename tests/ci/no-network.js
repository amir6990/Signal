/* CI preload: keeps every test offline so a run never depends on live sources.
 * Use: NODE_OPTIONS="--require ./tests/ci/no-network.js" node tests/e2e/test_x.js
 * - Playwright browsers: every request that is not file:, data:, blob: or localhost is aborted.
 *   Routes a test adds itself still win (Playwright runs the newest context route and page routes first).
 * - Node fetch: http(s) to anything but localhost rejects.
 * Blocked hosts are counted and printed when the process exits, so a test that quietly needed the network shows up in the log. */
'use strict';
const blocked = {};
const LOCAL = /^(file|data|blob|about|chrome|devtools):|^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\//i;
const note = url => { let h; try { h = new URL(url).host; } catch (e) { h = String(url).slice(0, 60); } blocked[h] = (blocked[h] || 0) + 1; };

async function guard(ctx) {
  await ctx.route('**/*', route => { const u = route.request().url(); if (LOCAL.test(u)) return route.fallback(); note(u); return route.abort('internetdisconnected'); });
  return ctx;
}

try {
  const pw = require('playwright');
  for (const name of ['chromium', 'firefox', 'webkit']) {
    const bt = pw[name]; if (!bt) continue;
    const launch = bt.launch.bind(bt);
    bt.launch = async (...a) => {
      const browser = await launch(...a);
      const newContext = browser.newContext.bind(browser);
      browser.newContext = async (...o) => guard(await newContext(...o));
      browser.newPage = async (...o) => { const c = await browser.newContext(...o); const p = await c.newPage(); p.once('close', () => c.close().catch(() => {})); return p; };
      return browser;
    };
    const lpc = bt.launchPersistentContext.bind(bt);
    bt.launchPersistentContext = async (...a) => guard(await lpc(...a));
  }
} catch (e) { /* playwright not installed: Node-only tests */ }

if (typeof globalThis.fetch === 'function') {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const u = typeof input === 'string' ? input : (input && input.url) || String(input);
    if (/^https?:/i.test(u) && !LOCAL.test(u)) { note(u); return Promise.reject(new TypeError('network disabled in CI: ' + u)); }
    return realFetch(input, init);
  };
}

process.on('exit', () => {
  const k = Object.keys(blocked);
  if (k.length) console.log('[no-network] blocked requests: ' + k.map(h => `${h} x${blocked[h]}`).join(', '));
});
