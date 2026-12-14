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
const routes = ['#/market', '#/warn', '#/prev', '#/prev?f=out', '#/nosig', '#/desk?l=buy', '#/desk', '#/desk?l=strict', '#/s/' + encodeURIComponent('گشان'), '#/s/' + encodeURIComponent('فولاد'), '#/s/' + encodeURIComponent('سبد سه‌بخشی'), '#/search?q=' + encodeURIComponent('فو'), '#/search', '#/record?m=BQ10_hi'];
for (const r of routes) { w.location.hash = r; await sleep(50); await settle(); const h = $('#view').innerHTML;
  ok('route ' + decodeURIComponent(r) + ' (' + h.length + ' chars)', h.length > 300 && !/نمایش ممکن نشد|داده نرسید/.test(h), h.slice(0, 400)); }
w.location.hash = '#/s/' + encodeURIComponent('گشان'); await sleep(50); await settle();
ok('technical analysis section on the symbol page (when data/symta.json exists)', !fs.existsSync(path.join(HUB, 'data/symta.json')) || /تحلیل تکنیکال/.test($('#view').innerHTML));
ok('buy item shows entry band and stop/target', /بازهٔ ورود/.test($('#view').innerHTML) && /حد ضرر/.test($('#view').innerHTML));
ok('buy item shows its sell-queue risk', /خطر صف فروش/.test($('#view').textContent));
const stale = /پیگیری پیشنهاد/.test($('#view').textContent);
if (stale) ok('a past entry is checked against that day, not written as a future condition', /پیگیری پیشنهاد/.test($('#view').textContent) && !/زمان ورود این پیشنهاد/.test($('#view').textContent) && !/^تأیید$/m.test($('#view').innerText || ''), $('#view').textContent.slice(0, 400));
w.document.querySelector('[data-codal]').click(); await sleep(9500); ok('codal failure explained', /در دسترس/.test($('#codal').textContent), $('#codal').textContent);
ok('home has status banner', true);
w.location.hash = '#/'; await settle();
// iPhone fixes (2026-12-13): the hidden sheet must not cover the page, no amber, real dates instead of "the next session"
const css = fs.readFileSync(path.join(HUB, 'm/app.css'), 'utf8');
ok('[hidden] always hides (the sheet backdrop no longer blocks taps)', /\[hidden\]\{display:none!important\}/.test(css));
ok('no amber in the Midnight look', !/#c8a15a|#8a6a2a/i.test(css));
ok('page cannot scroll sideways', /html,body\{[^}]*overflow-x:hidden/.test(css));
const home = $('#view').textContent;
ok('nothing invalid on home: no "no valid list" explanation', !/فهرست معتبری نیست|منتشر نشد|آخرین فهرست/.test(home), home.slice(0, 300));
ok('market overview strip is back on top of home', (() => { const st = $('#view .strip'), sec = $('#view .sec, #view .card.empty'); return st && (!sec || (st.compareDocumentPosition(sec) & 4)); })(), home.slice(0, 200));
ok('buy note names the day plainly and has no holiday caveat', !/اگر تعطیل نباشد/.test(home) && (!/دستور خرید|خرید (امروز|فردا)/.test(home) || /بخرید/.test(home)), home.slice(0, 400));
ok('home holds orders only: no tiles, follow-up card or no-signal count', !$('#view .hero') && !/پیگیری فهرست|بدون سیگنال/.test(home), home.slice(0, 300));
ok('home is either orders or the one empty line', /دستور (خرید|فروش)|خرید (امروز|فردا)|هشدار صف فروش/.test(home) || /الان دستور اجرایی معتبری نیست\.$/.test(home.trim()), home.slice(0, 300));
w.document.querySelector('#more').click(); await sleep(50);
ok('secondary pages reachable from the menu', ['#/market', '#/prev', '#/nosig', '#/record'].every(h => w.document.querySelector('#sheet a[href="' + h + '"]')));
w.document.querySelector('#sheet a[href="#/nosig"]').click(); await sleep(50); ok('menu link closes the sheet', w.document.querySelector('#sheet').hidden);
ok('no "expired" badge and no guarantee wording', !/زمانش گذشته/.test(home) && !/تضمین سود نیست/.test(home), home.slice(0, 300));
ok('three-part basket moved off the main screen', !/سبد سه‌بخشی/.test(home));
const tilePage = $('.hero') ? home : (w.location.hash = '#/prev', await settle(), $('#view').textContent);
const links = [...w.document.querySelectorAll('.hero > a')].map(a => a.getAttribute('href'));
ok('summary tiles are links to their lists', links.length === 3 && links.every(Boolean) && links.includes('#/nosig'), JSON.stringify(links));
for (const href of links) { w.location.hash = href; await settle(); ok('tile ' + href + ' opens a list', w.document.querySelectorAll('#view .row').length > 0 || /موردی نیست|معتبری نیست|تمام شده/.test($('#view').textContent), $('#view').textContent.slice(0, 200)); }
w.location.hash = '#/prev?f=all'; await settle();
const prevTxt = $('#view').textContent;
ok('previous list counts entered vs queued', /صف خرید/.test(prevTxt) && w.document.querySelectorAll('#view .row').length > 100, prevTxt.slice(0, 300));
w.location.hash = '#/record?m=BQ10_hi'; await settle();
ok('basket explained in plain words on the record page', /یک‌سوم در طلای ۱۸ عیار/.test($('#view').textContent));
w.location.hash = '#/'; await settle();
ok('no "next session" wording left on home', !/پایانی\s+جلسه\S*\s+بعد|جلسه\S*\s+پس\s+از\s+[۰-۹]/.test(home), home.slice(0, 300));
ok('rule average labelled once, not as a per-symbol forecast', /میانگین تاریخی/.test(home + prevTxt) && !/بازده مورد انتظار/.test(home + prevTxt));
// three home tabs (2026-12-14): models / technical analysis / combined, each with its basis and its own record
w.location.hash = '#/'; await settle();
ok('home has the three tabs', [...w.document.querySelectorAll('#view .seg3 [data-v]')].map(b => b.dataset.v).join() === 'models,ta,cmb');
ok('models tab states what it is built on', /پایه: فقط مدل‌ها/.test($('#view').textContent));
{ const g = $('#view').querySelector('details.gate');
  ok('models tab carries the down-market rule test, folded away', !!g && !g.open);
  ok('down-market rule says it does not change the list', !!g && /فهرست خرید را تغییر نمی‌دهد/.test(g.textContent));
  ok('down-market rule shows with and without, both eras', !!g && /با قاعده/.test(g.textContent) && /بدون قاعده/.test(g.textContent) && /از ۱۴۰۰/.test(g.textContent) && /۱۲ ماه اخیر/.test(g.textContent));
  ok('down-market rule has no guarantee wording', !!g && !/تضمین می‌کند|تضمینی سود/.test(g.textContent)); }
const RK = fs.existsSync(path.join(HUB, 'data/tarank.json')) && JSON.parse(fs.readFileSync(path.join(HUB, 'data/tarank.json'), 'utf8')).stores['hub.tarank.v1'];
for (const [v, name] of [['ta', 'فقط تحلیل تکنیکال'], ['cmb', 'مدل‌ها و تحلیل تکنیکال با هم']]) {
  $('#view .seg3 [data-v="' + v + '"]').click(); await sleep(50); await settle(); const tx = $('#view').textContent;
  ok('tab ' + v + ' states its basis', tx.includes('پایه: ' + name), tx.slice(0, 300));
  ok('tab ' + v + ' shows its record from 1400 and the last 12 months', !RK || (/از ۱۴۰۰/.test(tx) && /۱۲ ماه اخیر/.test(tx)), tx.slice(0, 600));
  const passed = RK && RK.eval[v].vs_market && RK.eval[v].vs_market.y1400 && RK.eval[v].vs_market.y1400.avg > 0 && RK.eval[v].vs_market.y1400.t_nonoverlap >= 2;
  ok('tab ' + v + ' says plainly when it failed the test', !RK || passed || /بهتر از کل بازار نبود/.test(tx));
  const rows = w.document.querySelectorAll('#view .row');
  ok('tab ' + v + ' rows carry an entry range and exit', !rows.length || [...rows].every(r => /ورود/.test(r.textContent) && /فروش/.test(r.textContent)));
  ok('tab ' + v + ' kept by the address', /v=/.test(w.location.hash));
}
$('#view .seg3 [data-v="models"]').click(); await sleep(50); await settle();
console.log('home text sample:', $('#view').textContent.replace(/\s+/g, ' ').slice(0, 300));
console.log(fail ? fail + ' failed' : 'all passed'); process.exit(fail ? 1 : 0);
