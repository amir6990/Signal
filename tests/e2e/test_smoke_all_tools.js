/* Smoke test: every tool of every module page opens without an uncaught error, and opens again after a restart.
 * Run: node tests/e2e/test_smoke_all_tools.js   (Playwright + Chromium; hub pages opened from disk) */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const HUB = path.resolve(__dirname, '../../hub');
const src = fs.readFileSync(path.join(HUB, 'js/core/manifest.js'), 'utf8');
const W = {}; require('vm').runInNewContext(src, { window: W }); const M = W.HUB_MANIFEST;

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  const fails = []; let n = 0;
  for (const pass of ['first open', 'after restart']) {
    for (const m of M.modules) {
      const page = await ctx.newPage(); let errs = [];
      page.on('pageerror', e => errs.push(e.message.slice(0, 200)));
      for (const id of m.tools) {
        errs = [];
        await page.goto('file://' + path.join(HUB, m.file) + '#' + id, { waitUntil: 'load' });
        await page.waitForTimeout(2500);
        const ok = await page.evaluate(() => !!document.querySelector('#view') && document.querySelector('#view').children.length > 0);
        n++;
        if (!ok || errs.length) fails.push(`${pass} · ${m.file}#${id}: ${ok ? '' : 'empty view; '}${errs.join(' | ')}`);
      }
      await page.close();
    }
  }
  await browser.close();
  console.log(`${n - fails.length}/${n} tool opens clean`);
  fails.forEach(f => console.log('FAIL ' + f));
  process.exit(fails.length ? 1 : 0);
})();
