// The fundamental page (market/fundamental.js) inside the Windows app: with window.mktApp it shows the app's own Codal
// reader, asks it for a symbol it does not have yet, and draws that symbol's EPS when it arrives. Without mktApp nothing changes.
// A bare stand-in for the browser (no DOM library); TSETMC and GitHub are answered «not found». Usage: node tests/page.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'market', 'fundamental.js'), 'utf8');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 20));

function page(app) {
  const listeners = {};
  const win = {
    MK: { fa: (x) => String(x), num: (x) => String(x), pct: (x) => String(x), esc: (x) => String(x == null ? '' : x).replace(/[<>&"]/g, ''), tone: () => '', b: (x) => '<b>' + x + '</b>', toman: (x) => String(x), cnt: (x) => String(x) },
    location: { hash: '#/fa/111' },
    document: { addEventListener: (t, f) => { listeners[t] = f; }, activeElement: null, readyState: 'complete' },
    fetch: () => Promise.resolve({ status: 404, ok: false, json: () => Promise.resolve(null) }),
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    Intl, Date, Promise, JSON, Math, Object, Array, String, Number, setTimeout, clearTimeout, isFinite, parseFloat, encodeURIComponent, decodeURIComponent
  };
  if (app) win.mktApp = app;
  win.window = win;
  vm.createContext(win);
  vm.runInContext(SRC, win);
  const el = { innerHTML: '', contains: () => true };
  const api = { tse: (u) => (/GetMarketWatch/.test(u) ? Promise.resolve({ marketwatch: [{ insCode: 111, pcl: 6000, eps: 500 }] }) : Promise.reject(new Error('offline'))), by: (ins) => (ins === '111' ? { s: 'فولاد', n: 'فولاد مبارکه', ins: '111' } : null) };
  return { win, el, api, listeners };
}

(async () => {
  // 1. in a browser (no mktApp), nothing published yet: the page says Codal has not arrived, as before
  const P0 = page(null);
  P0.win.MarketFundamental.render(['fa', '111'], P0.el, P0.api); await tick(50);
  ok(/هنوز هیچ دادهٔ کدالی/.test(P0.el.innerHTML) && /Altis/.test(P0.el.innerHTML), 'browser: «not arrived yet», and it names the Windows app');

  // 2. in the app: its status shows, the symbol is read on the spot, then drawn with its EPS and date
  const asked = []; let upd = null, rec = null;
  const at = Date.now() - 6e4;
  const app = {
    codal: () => Promise.resolve({ store: rec ? { cv: 'codal1', at, data: { 'فولاد': rec } } : { cv: 'codal1', at: 0, data: {} },
      status: { version: 1, by: 'app', at: new Date().toISOString(), reach: 'ok', lastOk: new Date(at).toISOString(), lastTry: new Date(at).toISOString(), next: new Date(Date.now() + 6e5).toISOString(), symbols: rec ? 1 : 0, letters: rec ? 1 : 0, withEps: rec ? 1 : 0, newestLetter: rec ? '1404/07/29 18:00:00' : null } }),
    codalSym: (s) => { asked.push(s); return new Promise((r) => setTimeout(() => { rec = { at, letters: [{ title: 'صورت‌های مالی ۶ ماهه', t: '1404/07/29 18:00:00', url: 'https://codal.ir/Reports/Decision.aspx?LetterSerial=a1' }], eps: { ok: true, ttm: 600, months: 6, end: '1404/6/31', how: '۶ ماههٔ جاری + سال مالی قبل − ۶ ماههٔ سال قبل', url: 'https://codal.ir/Reports/Decision.aspx?LetterSerial=a1' }, why: null }; r({ ok: true, rec }); }, 60)); },
    codalNow: () => Promise.resolve({}),
    onCodal: (f) => { upd = f; }
  };
  const P = page(app);
  ok(typeof upd === 'function', 'the page listens for the app\'s Codal updates');
  P.win.MarketFundamental.render(['fa', '111'], P.el, P.api); await tick(30);
  ok(asked.length === 1 && asked[0] === 'فولاد', 'the symbol the user opened is asked from the app once');
  ok(/در حال خواندن این نماد از کدال/.test(P.el.innerHTML), 'while it reads: «reading this symbol from Codal»');
  await tick(150);
  ok(/<b>600<\/b>/.test(P.el.innerHTML) && /خوانده‌شده در همین برنامه/.test(P.el.innerHTML) && /codal\.ir\/Reports/.test(P.el.innerHTML), 'then: TTM EPS 600, the source «read in this app», the Codal link');
  ok(asked.length === 1, 'not asked twice');

  // 3. the list page shows the app's reader: last successful read and the «read Codal now» button
  P.win.location.hash = '#/fa';
  P.win.MarketFundamental.render(['fa'], P.el, P.api); await tick(80);
  ok(/آخرین خواندن موفق کدال/.test(P.el.innerHTML) && /data-fa="codalnow"/.test(P.el.innerHTML) && /توکن GitHub لازم ندارد/.test(P.el.innerHTML), 'list page: the app status card with «read Codal now»');

  // 4. Codal not answering in the app: the reason is shown, no number
  const app2 = Object.assign({}, app, { codal: () => Promise.resolve({ store: { cv: 'codal1', at: 0, data: {} }, status: { by: 'app', at: new Date().toISOString(), reach: 'no', why: 'کدال جواب نداد (فیلترشکن روشن است)', lastTry: new Date().toISOString(), symbols: 0 } }),
    codalSym: () => Promise.resolve({ ok: false, why: 'کدال جواب نداد' }) });
  const P2 = page(app2);
  P2.win.MarketFundamental.render(['fa', '111'], P2.el, P2.api); await tick(120);
  ok(/این نماد از کدال خوانده نشد/.test(P2.el.innerHTML) && /عددی حدس زده نشد/.test(P2.el.innerHTML) && /data-fa="codalsym"/.test(P2.el.innerHTML), 'unreachable: the reason, no number, a «read again» button');

  // 5. coverage, a wait asked by Codal, and a newer statement that could not be read
  const app3 = Object.assign({}, app, { codal: () => Promise.resolve({ store: { cv: 'codal1', at, data: { 'فولاد': { at: at - 5 * 864e5, seen: at, letters: [], eps: { ok: true, ttm: 600, months: 6, end: '1405/6/31' }, skip: { title: 'صورت ۹ ماهه', url: 'https://codal.ir/x', why: 'صفحه داده نداشت' } } } },
    status: { by: 'app', at: new Date().toISOString(), reach: 'ok', lastOk: new Date(at).toISOString(), lastTry: new Date(at).toISOString(), holdUntil: new Date(Date.now() + 18e5).toISOString(), withEps: 180, coverage: { universe: 798, read: 400, withEps: 380, noEps: 6, waiting: 412 }, pace: { perHour: 55 }, app: '1.0.60', next: new Date(Date.now() + 6e5).toISOString(),
      journal: [{ t: at, k: 'feed', code: 'HTTP 200', n: 20 }, { t: at - 6e4, k: 'page', s: 'فولاد', code: 'net::ERR_CONNECTION_TIMED_OUT' }] } }) });
  const P3 = page(app3); P3.win.location.hash = '#/fa';
  P3.win.MarketFundamental.render(['fa'], P3.el, P3.api); await tick(80);
  ok(/<b>400<\/b> از <b>798<\/b>/.test(P3.el.innerHTML) && /<b>412<\/b>/.test(P3.el.innerHTML) && /<b>55<\/b> درخواست در ساعت/.test(P3.el.innerHTML), 'coverage: read of all shares, waiting, the hourly pace');
  ok(/کدال موقتاً محدود کرده/.test(P3.el.innerHTML) && !/کدال جواب نداد/.test(P3.el.innerHTML), 'a wait asked by Codal is not shown as «did not answer»');
  ok(/آخرین پاسخ کدال/.test(P3.el.innerHTML) && /HTTP 200/.test(P3.el.innerHTML) && /<b>20<\/b> اطلاعیه/.test(P3.el.innerHTML) && /نوبت بعد/.test(P3.el.innerHTML) && /ERR_CONNECTION_TIMED_OUT/.test(P3.el.innerHTML) && /1\.0\.60/.test(P3.el.innerHTML), 'the exact last answer: time, code, count, next try, app version, and the list of the last requests');
  P3.win.location.hash = '#/fa/111'; P3.win.MarketFundamental.render(['fa', '111'], P3.el, P3.api); await tick(80);
  ok(/صورت مالی تازه‌تری هم منتشر شده/.test(P3.el.innerHTML) && /صفحه داده نداشت/.test(P3.el.innerHTML), 'an unreadable newer statement is named beside the older EPS');

  console.log(n + ' checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
