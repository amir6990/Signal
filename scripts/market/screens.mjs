#!/usr/bin/env node
// Screenshots of the market platform: every section at desktop and phone width. Used by market-screens.yml.
//   node scripts/market/screens.mjs <base url> <outdir> [route ...]
// A route is the part after # (watch, map, sym/<ins> …); an empty route is the home page.
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(process.env.NODE_PATH ? process.env.NODE_PATH + '/' : import.meta.url);
const { chromium } = require('playwright');
const [url, out = 'shots', ...routes] = process.argv.slice(2);
const list = routes.length ? routes : [''];
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
let bad = 0;
for (const r of list) {
  const tag = (r || 'home').replace(/[^a-z0-9]+/gi, '-');
  for (const [name, w, h] of [['desktop', 1440, 900], ['phone', 390, 844]]) {
    const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: name === 'phone' ? 2 : 1, locale: 'fa-IR', timezoneId: 'Asia/Tehran' });
    const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(url + (r ? '#/' + r : ''), { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(e => errs.push('open: ' + e.message.split('\n')[0]));
    await p.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {});
    try {
      if (!r) await p.waitForSelector('.ibar', { timeout: 20000 });
      else { await p.waitForSelector('main .card, main .boot', { timeout: 30000 }); await p.waitForFunction(() => !document.querySelector('main .boot'), null, { timeout: 190000 }).catch(() => errs.push('still loading after 190 s')); }
    } catch (e) { errs.push('no content: ' + e.message.split('\n')[0]); }
    await p.waitForTimeout(1200);
    await p.screenshot({ path: `${out}/${tag}-${name}.jpg`, fullPage: true, type: 'jpeg', quality: name === 'phone' ? 55 : 65 });
    const height = await p.evaluate(() => document.documentElement.scrollHeight);
    if (errs.length) bad++;
    console.log(tag, name, 'height', height, errs.length ? 'errors: ' + errs.join(' | ') : 'no page errors');
    await p.close();
  }
}
await browser.close();
console.log(bad ? bad + ' pages with errors' : 'all pages without errors');
