#!/usr/bin/env node
// Opens one page of the market platform and prints every network request (start, end, status, time) and every console
// message for a fixed time, to find what a page waits on. Read-only. Usage: trace.mjs <url> [seconds]
import { createRequire } from 'node:module';
const require = createRequire(process.env.NODE_PATH ? process.env.NODE_PATH + '/' : import.meta.url);
const { chromium } = require('playwright');
const [url, secs = '70'] = process.argv.slice(2);
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(1).padStart(5), short = (u) => u.replace(/^https?:\/\/[^/]+/, '').slice(0, 110);
p.on('request', (r) => console.log(T(), 'req ', r.method(), short(r.url())));
p.on('requestfinished', async (r) => { const s = await r.response(); console.log(T(), 'done', s ? s.status() : '-', short(r.url())); });
p.on('requestfailed', (r) => console.log(T(), 'FAIL', r.failure() && r.failure().errorText, short(r.url())));
p.on('console', (m) => console.log(T(), 'console.' + m.type(), m.text().slice(0, 200)));
p.on('pageerror', (e) => console.log(T(), 'PAGEERROR', String(e).slice(0, 300)));
await p.goto(url, { waitUntil: 'domcontentloaded' }).catch((e) => console.log('goto', e.message));
await p.waitForTimeout(+secs * 1000);
console.log(T(), 'main:', (await p.evaluate(() => document.querySelector('main') && document.querySelector('main').innerText.slice(0, 300))).replace(/\s+/g, ' '));
await b.close();
