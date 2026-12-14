#!/usr/bin/env node
// Screenshots of the market platform page: desktop and phone width, the whole page. Used by market-screens.yml.
//   node scripts/market/screens.mjs <url> <outdir>
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(process.env.NODE_PATH ? process.env.NODE_PATH + '/' : import.meta.url);
const { chromium } = require('playwright');
const [url, out = 'shots'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const [name, w, h] of [['desktop', 1440, 900], ['phone', 390, 844]]) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: name === 'phone' ? 2 : 1, locale: 'fa-IR', timezoneId: 'Asia/Tehran' });
  const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(url, { waitUntil: 'networkidle' });
  await p.waitForSelector('.ibar', { timeout: 20000 });
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${out}/${name}.jpg`, fullPage: true, type: 'jpeg', quality: name === 'phone' ? 60 : 70 });
  console.log(name, errs.length ? 'errors: ' + errs.join(' | ') : 'no page errors');
  await p.close();
}
await browser.close();
