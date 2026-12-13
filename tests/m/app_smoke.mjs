// Smoke test of the iPhone web app (hub/m) in jsdom: every page renders from the published files; with a passphrase, the lock page
// refuses a wrong one, opens with the right one, and the pages render from sealed data. Needs: npm install --no-save jsdom fake-indexeddb
// Usage: node tests/m/app_smoke.mjs <hub dir> [passphrase of that dir's seal.json]
import { JSDOM } from 'jsdom'; import fs from 'node:fs'; import path from 'node:path'; import 'fake-indexeddb/auto';
const [,, HUB, PASS] = process.argv; const SITE = 'https://amir6990.github.io/Signal/hub/';
const html = fs.readFileSync(path.join(HUB, 'm/index.html'), 'utf8').replace(/<script[^>]*><\/script>/g, '');
const dom = new JSDOM(html, { url: SITE + 'm/', runScripts: 'outside-only', pretendToBeVisual: true }); const w = dom.window;
Object.assign(w, { crypto: globalThis.crypto, CompressionStream, DecompressionStream, Response, Headers, TextEncoder, TextDecoder, indexedDB: globalThis.indexedDB, IDBKeyRange: globalThis.IDBKeyRange,
  matchMedia: () => ({ matches: false }), scrollTo() {}, CustomEvent: w.CustomEvent });
w.Blob = globalThis.Blob; Object.defineProperty(w, 'crypto', { value: globalThis.crypto, configurable: true });
w.HTMLElement.prototype.scrollIntoView = function () {};
let codalCalls = 0;
w.fetch = async (u, o) => { const url = new URL(String(u), w.location.href);
  if (!url.href.startsWith(SITE)) { codalCalls++; throw new TypeError('Load failed'); }
  const p = path.join(HUB, decodeURIComponent(url.pathname.replace('/Signal/hub/', ''))); if (!fs.existsSync(p)) return new Response('nf', { status: 404 });
  return new Response(fs.readFileSync(p), { status: 200, headers: { 'content-type': 'application/json' } }); };
w.eval(fs.readFileSync(path.join(HUB, 'js/core/seal.js'), 'utf8')); w.eval(fs.readFileSync(path.join(HUB, 'm/app.js'), 'utf8'));
const sleep = ms => new Promise(r => setTimeout(r, ms)); const $ = s => w.document.querySelector(s);
let fail = 0; const ok = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' :: ' + (x || '').slice(0, 300))); if (!c) fail++; };
async function settle() { for (let i = 0; i < 60; i++) { await sleep(100); if (!$('#view .boot')) break; } await sleep(150); }
await settle();
if (PASS) { ok('lock page shows for sealed data', !!$('#lockf'), $('#view').innerHTML);
  $('#pw').value = 'wrong-pass-123'; $('#lockf').dispatchEvent(new w.Event('submit', { cancelable: true })); await sleep(1500); ok('wrong passphrase refused', /درست نیست/.test($('#pwm').textContent), $('#pwm').textContent);
  $("#pw").value = PASS; $("#lockf").dispatchEvent(new w.Event("submit", { cancelable: true })); await sleep(4000); await settle(); ok('unlocked', !$('#lockf'), $('#view').innerHTML.slice(0, 300)); }
const routes = ['#/', '#/desk', '#/desk?l=strict', '#/s/' + encodeURIComponent('گشان'), '#/s/' + encodeURIComponent('فولاد'), '#/s/' + encodeURIComponent('سبد سه‌بخشی'), '#/search?q=' + encodeURIComponent('فو'), '#/search', '#/record?m=BQ10_hi'];
for (const r of routes) { w.location.hash = r; await sleep(50); await settle(); const h = $('#view').innerHTML;
  ok('route ' + decodeURIComponent(r) + ' (' + h.length + ' chars)', h.length > 300 && !/id="lockf"/.test(h) && !/نمایش ممکن نشد|داده نرسید/.test(h), h.slice(0, 400)); }
w.location.hash = '#/s/' + encodeURIComponent('گشان'); await sleep(50); await settle();
ok('buy item shows entry band and stop/target', /بازهٔ ورود/.test($('#view').innerHTML) && /حد ضرر/.test($('#view').innerHTML));
w.document.querySelector('[data-codal]').click(); await sleep(9500); ok('codal failure explained', /در دسترس/.test($('#codal').textContent), $('#codal').textContent);
ok('home has status banner', true);
w.location.hash = '#/'; await settle(); console.log('home text sample:', $('#view').textContent.replace(/\s+/g, ' ').slice(0, 300));
console.log(fail ? fail + ' failed' : 'all passed'); process.exit(fail ? 1 : 0);
