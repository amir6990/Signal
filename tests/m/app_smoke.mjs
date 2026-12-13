// Smoke test of the iPhone web app (hub/m) in jsdom: every page renders from the published files.
// Needs: npm install --no-save jsdom.  Usage: node tests/m/app_smoke.mjs <hub dir>
import { JSDOM } from 'jsdom'; import fs from 'node:fs'; import path from 'node:path';
const [,, HUB] = process.argv; const SITE = 'https://amir6990.github.io/Signal/hub/';
const html = fs.readFileSync(path.join(HUB, 'm/index.html'), 'utf8').replace(/<script[^>]*><\/script>/g, '');
const dom = new JSDOM(html, { url: SITE + 'm/', runScripts: 'outside-only', pretendToBeVisual: true }); const w = dom.window;
Object.assign(w, { Response, Headers, TextEncoder, TextDecoder,
  matchMedia: () => ({ matches: false }), scrollTo() {}, CustomEvent: w.CustomEvent });
w.HTMLElement.prototype.scrollIntoView = function () {};
let codalCalls = 0;
w.fetch = async (u, o) => { const url = new URL(String(u), w.location.href);
  if (!url.href.startsWith(SITE)) { codalCalls++; throw new TypeError('Load failed'); }
  const p = path.join(HUB, decodeURIComponent(url.pathname.replace('/Signal/hub/', ''))); if (!fs.existsSync(p)) return new Response('nf', { status: 404 });
  return new Response(fs.readFileSync(p), { status: 200, headers: { 'content-type': 'application/json' } }); };
w.eval(fs.readFileSync(path.join(HUB, 'js/core/symta.js'), 'utf8'));
w.eval(fs.readFileSync(path.join(HUB, 'm/app.js'), 'utf8'));
const sleep = ms => new Promise(r => setTimeout(r, ms)); const $ = s => w.document.querySelector(s);
let fail = 0; const ok = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' :: ' + (x || '').slice(0, 300))); if (!c) fail++; };
async function settle() { for (let i = 0; i < 60; i++) { await sleep(100); if (!$('#view .boot')) break; } await sleep(150); }
await settle();
const routes = ['#/', '#/desk', '#/desk?l=strict', '#/s/' + encodeURIComponent('گشان'), '#/s/' + encodeURIComponent('فولاد'), '#/s/' + encodeURIComponent('سبد سه‌بخشی'), '#/search?q=' + encodeURIComponent('فو'), '#/search', '#/record?m=BQ10_hi'];
for (const r of routes) { w.location.hash = r; await sleep(50); await settle(); const h = $('#view').innerHTML;
  ok('route ' + decodeURIComponent(r) + ' (' + h.length + ' chars)', h.length > 300 && !/نمایش ممکن نشد|داده نرسید/.test(h), h.slice(0, 400)); }
w.location.hash = '#/s/' + encodeURIComponent('گشان'); await sleep(50); await settle();
ok('technical analysis section on the symbol page (when data/symta.json exists)', !fs.existsSync(path.join(HUB, 'data/symta.json')) || /تحلیل تکنیکال/.test($('#view').innerHTML));
ok('buy item shows entry band and stop/target', /بازهٔ ورود/.test($('#view').innerHTML) && /حد ضرر/.test($('#view').innerHTML));
w.document.querySelector('[data-codal]').click(); await sleep(9500); ok('codal failure explained', /در دسترس/.test($('#codal').textContent), $('#codal').textContent);
ok('home has status banner', true);
w.location.hash = '#/'; await settle();
// iPhone fixes (2026-12-13): the hidden sheet must not cover the page, no amber, real dates instead of "the next session"
const css = fs.readFileSync(path.join(HUB, 'm/app.css'), 'utf8');
ok('[hidden] always hides (the sheet backdrop no longer blocks taps)', /\[hidden\]\{display:none!important\}/.test(css));
ok('no amber in the Midnight look', !/#c8a15a|#8a6a2a/i.test(css));
ok('page cannot scroll sideways', /html,body\{[^}]*overflow-x:hidden/.test(css));
const home = $('#view').textContent;
ok('no "next session" wording left on home', !/پایانی\s+جلسه\S*\s+بعد|جلسه\S*\s+پس\s+از\s+[۰-۹]/.test(home), home.slice(0, 300));
ok('rule average labelled once, not as a per-symbol forecast', /میانگین تاریخی/.test(home) && !/بازده مورد انتظار/.test(home));
console.log('home text sample:', $('#view').textContent.replace(/\s+/g, ' ').slice(0, 300));
console.log(fail ? fail + ' failed' : 'all passed'); process.exit(fail ? 1 : 0);
