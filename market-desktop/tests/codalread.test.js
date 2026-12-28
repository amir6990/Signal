// Altis's Codal reader (market-desktop/codalread.js through codal.js): the pure parts, then a simulated Codal with 210 companies
// that blocks an address for an hour after a burst, read on a virtual clock. No network, no Electron; the pages are written for
// this test in the layout hub/js/core/codal.js reads, not copies of live ones. Usage: node tests/codalread.test.js
'use strict';
const assert = require('assert');
const V = require('../codalread.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };
const H = 36e5, M = 6e4, DAY = 864e5;
const memStore = () => { const S = {}; return { S, get: (k, d) => (k in S ? S[k] : d), set: (k, v) => { S[k] = v; return true; }, flush() {} }; };

/* ---------- dates ---------- */
ok(V.jms('1405/10/04 03:30:00') === Date.UTC(2026, 11, 25) && V.jms('1405/09/30 15:30:00') === Date.UTC(2026, 11, 21, 12) && V.jms('1404/12/29 00:00:00') === Date.UTC(2026, 2, 19, 20, 30) && V.jms('1403/12/30 12:00') === Date.UTC(2025, 2, 20, 8, 30) && V.jms('') === 0,
  'Jalali letter times to UTC, across a leap year');

/* ---------- the allowance ---------- */
{ let t = Date.UTC(2026, 11, 25, 6); const st = memStore(), P = V.Pace(st, () => t);
  P.sent(); const w = P.wait(1) - t; ok(w === H / V.CFG.cap && P.wait(0) === 0, 'pace: one request every ' + w / 6e4 + ' minutes, spread over the hour; a symbol the user opens goes at once');
  let h = 0, max10 = 0; const t1 = t, L = []; while (t < t1 + 6 * H) { if (!P.wait(1)) { P.sent(); P.ok(); h++; L.push(t); max10 = Math.max(max10, L.filter((x) => x > t - 10 * M).length); } t += 6000; }
  const inf = P.info(); ok(inf.perHour > V.CFG.cap && inf.perHour <= 120, 'pace: clean busy hours raise the allowance slowly (' + V.CFG.cap + ' → ' + inf.perHour + ' in 6 hours, at most ' + max10 + ' in ten minutes)');
  const before = inf.perHour; P.hit('HTTP 429', 0); const af = P.info(); ok(af.perHour < before && af.perHour >= 10 && af.blocks24h === 1, 'pace: a block lowers it (' + before + ' → ' + af.perHour + ')');
  t += 2 * H; P.sent(); P.hit('HTTP 429', 0); ok(P.info().perHour === af.perHour, 'pace: a refused probe after the wait does not lower it again');
  for (const t2 = t; t < t2 + 20 * H; t += 6000) if (!P.wait(1)) { P.sent(); P.ok(); }
  ok(P.info().perHour > af.perHour && P.info().perHour < before * 0.9, 'pace: for a day it stays under the rate that met the block (' + P.info().perHour + ' of ' + before + ')');
  ok(V.Pace(st, () => t).info().perHour === P.info().perHour, 'pace: kept across a restart'); }

/* ---------- a simulated Codal ---------- */
const FA = 'ابپتجحدرزسشفقکگلمنوهی';
const name = (i) => 'س' + FA[i % 21] + FA[Math.floor(i / 21) % 21] + FA[(i * 7) % 21] + FA[Math.floor(i / 441) % 21];
function jal(ms) { const p = {}; new Intl.DateTimeFormat('en-US-u-ca-persian', { timeZone: 'Asia/Tehran', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).forEach((x) => { p[x.type] = x.value; });
  const z = (x) => String(x).padStart(2, '0'); return parseInt(p.year, 10) + '/' + z(p.month) + '/' + z(p.day) + ' ' + z(p.hour) + ':' + z(p.minute) + ':' + z(p.second); }
function page(o) {
  const cells = []; [['درآمدهای عملیاتی', 900, 800, 700], ['سود (زیان) پایه هر سهم ناشی از عملیات در حال تداوم', 1, 2, 3], ['سود (زیان) پایه هر سهم'].concat(o.v)].forEach((r, i) => { cells.push({ rowSequence: i + 1, value: r[0] }); r.slice(1).forEach((v, j) => cells.push({ rowSequence: i + 1, value: String(v), periodEndToDate: o.ends[j] })); });
  return '<html><script>var datasource = ' + JSON.stringify({ period: o.m, periodEndToDate: o.ends[0], yearEndToDate: o.y, sheets: [{ tables: [{ cells }] }] }) + ';</script></html>';
}
function world(N) {
  const W = { t: Date.UTC(2026, 11, 25, 5), letters: [], pages: {}, tn: 1000, sent: [], block: 0, hits: 0, byKind: {}, pub: null, down: false };
  W.add = (sym, title, ms, code, html) => { const tn = W.tn++, L = { Symbol: sym, Title: title, PublishDateTime: jal(ms), Url: '/Reports/Decision.aspx?LetterSerial=L' + tn, TracingNo: tn, LetterCode: code, _t: ms }; W.letters.push(L); W.letters.sort((a, b) => b._t - a._t); if (html) W.pages['L' + tn] = html; return L; };
  W.syms = Array.from({ length: N }, (_, i) => name(i)); if (N > 5) W.syms[5] = 'فن افزار'; ok(new Set(W.syms).size === N, N + ' different symbols');
  const six = (e) => page({ m: 6, ends: ['1405/06/31', '1404/06/31', '1404/12/29'], y: '1405/12/29', v: [e, 100, 500] });
  W.syms.forEach((s, i) => { const b = W.t - 30 * DAY - i * 36e5;
    const cs = s === 'فن افزار' ? 'فن‌افزار' : s;                       // Codal's own spelling, with a half-space
    W.add(cs, 'اطلاعات و صورت‌های مالی میاندوره‌ای دوره ۶ ماهه منتهی به ۱۴۰۵/۰۶/۳۱ (حسابرسی نشده)', b - 60 * DAY, 'ن-۱۰', six(300 + i));
    for (let k = 0; k < (i % 10 === 3 ? 25 : 3); k++) W.add(cs, k ? 'توضیحات در خصوص اطلاعات و صورت های مالی منتشر شده' : 'گزارش فعالیت ماهانه', b + k * M, k ? 'ن-۲۶' : 'ن-۳۰', '<html>' + 'x'.repeat(70000) + '</html>'); });
  const res = (b, s) => ({ ok: (s || 200) === 200, status: s || 200, headers: { get: () => null }, text: () => Promise.resolve(typeof b === 'string' ? b : JSON.stringify(b)), json: () => Promise.resolve(typeof b === 'string' ? JSON.parse(b) : b) });
  W.fetch = (url) => { const u = new URL(url);
    if (u.hostname === 'amir6990.github.io') { if (/all\.json/.test(url)) return Promise.resolve(res({ k: ['s', 'ind', 'mcap'], r: W.syms.map((s, i) => [s, 'سیمان', 1e6 - i]).concat([['صندوقیک', 'صندوق کالایی', 9e9]]) }));
      if (/codal\.json/.test(url)) return Promise.resolve(W.pub ? res(W.pub) : res('', 404)); return Promise.resolve(res({ stores: { 'hub.actiondesk.v1': { items: [{ kind: 'buy', sym: W.syms[N - 1], rank: 1 }] } } })); }
    W.t += 6000; if (W.down) return Promise.reject(new Error('net::ERR_INTERNET_DISCONNECTED'));
    // the block seen in practice: about 40 requests in a few minutes, or 130 in an hour → refused for an hour
    W.sent = W.sent.filter((x) => x > W.t - H); if (W.t < W.block) return Promise.resolve(res('', 429));
    if (W.sent.filter((x) => x > W.t - 5 * M).length >= 40 || W.sent.length >= (W.limit || 130)) { W.block = W.t + H; W.hits++; return Promise.resolve(res('', 429)); }
    W.sent.push(W.t); W.total = (W.total || 0) + 1;
    if (u.hostname === 'codal.ir') { const id = u.searchParams.get('LetterSerial'); W.byKind[id] = (W.byKind[id] || 0) + 1; return Promise.resolve(res(W.pages[id] || '<html></html>')); }
    const s = u.searchParams.get('Symbol'), typed = u.searchParams.get('LetterType') === '6', p = +u.searchParams.get('PageNumber'); W.searches = (W.searches || 0) + (s ? 1 : 0); if (!s) W.feeds = (W.feeds || 0) + 1;
    const L = W.letters.filter((x) => x._t <= W.t && (!s || x.Symbol === s) && (!typed || x.LetterCode === 'ن-۱۰'));
    return Promise.resolve(res({ Total: L.length, Page: Math.ceil(L.length / 20), Letters: L.slice((p - 1) * 20, p * 20) })); };
  return W;
}
function app(W, store, extra) { globalThis.Hub = {}; Object.keys(require.cache).forEach((p) => { if (/vendor[\\/]codal/.test(p)) delete require.cache[p]; });
  return require('../codal.js').create(Object.assign({ fetch: W.fetch, store, gap: 0, now: () => W.t }, extra)); }
async function run(W, C, ms, until) { const end = W.t + ms; let k = 0; while (W.t < end) { const t0 = W.t; await C._cycle(); k++; if (until && until()) return k; const nx = Date.parse(C.status().next); W.t = Math.max(W.t + 1000, Math.min(nx, end)); if (W.t <= t0) W.t = t0 + 1000; } return k; }

(async () => {
  const N = 210, W = world(N), st = memStore(); let C = app(W, st), t0 = W.t;

  // 1. every share is read, without one block
  await run(W, C, 3 * DAY, () => C.status().coverage.waiting === 0);
  let c = C.status().coverage; const hours = (W.t - t0) / H;
  ok(c.universe === N && c.read === N && c.withEps === N, 'all ' + N + ' shares read with EPS (' + W.total + ' requests, ' + hours.toFixed(1) + ' hours)');
  ok(W.hits === 0, 'no block on the way');
  ok(Object.values(W.byKind).every((x) => x === 1) && Object.keys(W.byKind).length === N, 'each statement page opened once, no explanation letter opened');
  const D = () => C.snapshot().store.data;
  ok(D()[W.syms[0]].eps.ttm === 300 + 500 - 100 && D()[W.syms[13]].eps, 'the right number, also where 25 newer letters hide the statement');
  ok(D()['فن افزار'] && D()['فن افزار'].eps, 'a symbol Codal spells with a half-space is found');
  ok(!D()['صندوقیک'], 'funds are not asked for');

  // 2. a day later: only the feed and new statements
  const k0 = W.total, s0 = W.searches; for (let i = 0; i < 60; i++) W.add(W.syms[i * 3], 'گزارش فعالیت ماهانه', W.t + (i + 1) * 8 * M, 'ن-۳۰');
  const A = W.syms[40]; W.add(A, 'صورت‌های مالی سال مالی منتهی به ۱۴۰۵/۰۹/۳۰ (حسابرسی نشده)', W.t + 100 * M, 'ن-۱۰', page({ m: 12, ends: ['1405/09/30', '1404/09/30', '1404/09/30'], y: '1405/09/30', v: [777, 500, 480] }));
  await run(W, C, DAY);
  ok(D()[A].eps.ttm === 777 && D()[A].eps.months === 12, 'a new annual statement replaces the interim one, although its earlier year has two figures (restated)');
  ok(W.searches === s0 && W.total - k0 < 160 && D()[W.syms[30]].letters[0].title === 'گزارش فعالیت ماهانه' && C.status().coverage.waiting === 0, 'a whole day costs ' + (W.total - k0) + ' requests and no search per symbol');
  ok(D()[W.syms[200]].seen > W.t - 2 * H, 'a symbol with nothing new is still marked as checked');

  // 3. the app is closed for 20 hours and 150 letters appear: it pages back and searches nobody again
  for (let i = 0; i < 150; i++) W.add(W.syms[i], 'افشای اطلاعات بااهمیت', W.t + (i + 1) * 7 * M, 'ن-۲۰');
  W.t += 20 * H; C = app(W, st); const s1 = W.searches; await run(W, C, 3 * H);
  ok(W.searches === s1 && W.syms.slice(0, 150).every((s) => D()[s].letters.some((L) => /افشای/.test(L.title))) && !C.status().coverage.feedOpen, 'after a 20-hour stop all 150 missed letters are caught up through the feed alone');

  // 4. a statement that cannot be parsed keeps the older EPS and says so; it is not opened again
  const B = W.syms[50], bad = W.add(B, 'اطلاعات و صورت‌های مالی میاندوره‌ای دوره ۹ ماهه منتهی به ۱۴۰۵/۰۹/۳۰ (حسابرسی نشده)', W.t + M, 'ن-۱۰', '<html>' + 'x'.repeat(70000) + '</html>');
  await run(W, C, 3 * H);
  ok(D()[B].eps.end === '1405/6/31' && D()[B].skip && /ساختاریافته/.test(D()[B].skip.why) && W.byKind['L' + bad.TracingNo] === 1, 'an unreadable newer statement: older EPS kept, the reason shown, one request');
  // a late correction of an older period does not take over
  W.add(A, 'اطلاعات و صورت‌های مالی میاندوره‌ای دوره ۶ ماهه منتهی به ۱۴۰۵/۰۳/۳۱ (اصلاحیه)', W.t + M, 'ن-۱۰', page({ m: 6, ends: ['1405/03/31', '1404/03/31', '1404/09/30'], y: '1405/09/30', v: [1, 1, 1] }));
  await run(W, C, H); ok(D()[A].eps.ttm === 777, 'a late correction of an older period does not replace the newer EPS');

  // 5. a stricter Codal: blocked, waits, slows down, still finishes; no failed page is recorded as «no EPS»
  const W2 = world(120); W2.limit = 35; const st2 = memStore(), C2 = app(W2, st2); let refused = 0; const f0 = W2.fetch; W2.fetch = f0;
  await run(W2, C2, 6 * DAY, () => { const s = C2.status(); Object.values(C2.snapshot().store ? C2.snapshot().store.data : {}).forEach((E) => { if (/429/.test(E.why || '')) refused++; }); return s.coverage.waiting === 0; });
  const s2 = C2.status(); ok(s2.coverage.withEps === 120 && refused === 0, 'a Codal that allows only 35 an hour: still complete (' + W2.hits + ' blocks, pace now ' + s2.pace.perHour + ' an hour)');
  ok(W2.hits <= 6, 'and few blocks: the pace settles under the limit');

  // 6. a captcha page is a block, not a statement without data
  const W3 = world(3), st3 = memStore(), g = W3.fetch; W3.fetch = (u) => (/Decision/.test(u) ? Promise.resolve({ ok: true, status: 200, headers: { get: () => null }, text: () => Promise.resolve('<html>لطفاً کد امنیتی را وارد کنید <img src="captcha.png"></html>') }) : g(u));
  const C3 = app(W3, st3); await run(W3, C3, H, () => C3.limitedUntil()); const s3 = C3.status();
  ok(s3.holdUntil && s3.pace.kind === 'captcha' && s3.reach === 'no' && /کد امنیتی/.test(s3.why) && !/وصل نشد/.test(s3.why) && s3.journal[0].code === 'captcha' && Object.values(C3.snapshot().store.data).every((E) => !Object.keys(E.tried || {}).length), 'a captcha page stops the reading for a while and marks nothing as unreadable');

  // 6b. the plain list is empty, or fails: the site's own list, or symbol by symbol; nothing stops because of the feed alone
  const feedless = (W, how) => { const g0 = W.fetch; W.fetch = (u) => { const q = new URL(u); if (q.hostname === 'search.codal.ir' && !q.searchParams.get('Symbol') && (how === 'err' || q.searchParams.get('Childs') === 'false')) { W.t += 6000; return Promise.resolve(how === 'err' ? { ok: false, status: 500, headers: { get: () => null }, text: () => Promise.resolve('') } : { ok: true, status: 200, headers: { get: () => null }, text: () => Promise.resolve('{"Letters":[],"Page":0}') }); } return g0(u); }; return W; };
  const W5 = feedless(world(12), 'empty'), C5 = app(W5, memStore()); await run(W5, C5, 8 * H); W5.add(W5.syms[2], 'افشای تازه', W5.t + M, 'ن-۲۰'); await run(W5, C5, H);
  ok(C5.status().coverage.withEps === 12 && C5.snapshot().store.data[W5.syms[2]].letters[0].title === 'افشای تازه', 'plain list empty: the site\'s list takes over and a new letter leads to a search');
  const W6 = feedless(world(12), 'err'), C6 = app(W6, memStore()); await run(W6, C6, 8 * H);
  ok(C6.status().coverage.withEps === 12 && /HTTP 500/.test(C6.status().why) && W6.hits === 0, 'list answers with an error: the symbols are still read one by one');

  // 7. two readers share one file: neither loses the other's symbols, and an overwritten file is repaired
  const W4 = world(40), pubs = []; const put = (p, text) => { if (/codal\.json/.test(p)) { W4.pub = JSON.parse(text); pubs.push(Object.keys(W4.pub.stores['hub.codal.v1'].data).length); } return Promise.resolve(true); };
  W4.pub = { stores: { 'hub.codal.v1': { cv: 'codal1', at: 5, data: { [W4.syms[7]]: { at: W4.t - H, letters: [{ title: 'نامهٔ رایانهٔ دیگر', t: jal(W4.t - 2 * H), url: 'https://codal.ir/z', tn: 9 }], eps: { ok: true, ttm: 4321, end: '1405/6/31', months: 6, url: 'https://codal.ir/y', pub: '1405/09/01' } } } } } };
  const C4 = app(W4, memStore(), { publish: put }); await run(W4, C4, 2.2 * H);
  ok(W4.pub.stores['hub.codal.v1'].data[W4.syms[7]].eps.ttm === 4321 && pubs[pubs.length - 1] > 1, 'publishing keeps the symbol another computer had read');
  await run(W4, C4, DAY); ok(Math.max.apply(null, pubs) === 40, 'the published file holds every share');
  W4.pub = { stores: { 'hub.codal.v1': { cv: 'codal1', at: 6, data: { [W4.syms[1]]: { at: 1, letters: [], eps: null, why: 'x' } } } } };
  await run(W4, C4, 2.2 * H); ok(Object.keys(W4.pub.stores['hub.codal.v1'].data).length === 40, 'a file overwritten by an older copy is put back within two hours');

  // 7b. 2026-12-26 on his computer: a morning with the VPN on, then Codal answers, with the history backfill switched on. The regular
  //     reading must start with the first answer; before the fix it did not (failed tries and the backfill had used the allowance)
  const W7 = world(60), C7 = app(W7, memStore()); W7.down = true;
  for (let i = 0; i < 14; i++) { await C7._cycle(); W7.t += 20e3; }
  const off = C7.status(); ok(off.reach === 'no' && off.pace.lastHour === 0 && Date.parse(off.next) - W7.t <= 10 * M && /DISCONNECTED/.test(off.journal[0].code), 'tries that never reached Codal do not count; the journal has the exact error');
  W7.down = false; await run(W7, C7, 25 * M);
  let e7 = null; await C7.req('https://search.codal.ir/api/search/v2/q?x=1', 'json', 2, ['history']).catch((e) => { e7 = e; });
  const on = C7.status(); ok(on.reach === 'ok' && on.coverage.read >= 5 && e7 && e7.budget, 'the first answer starts the reading at once (' + on.coverage.read + ' shares in 25 minutes), and the backfill waits its turn');
  ok(on.journal.length === 15 && on.journal[0].code === 'HTTP 200' && on.journal.some((x) => x.k === 'page' && x.n === 1 && x.s) && on.journal.some((x) => x.k === 'search' && x.n > 0), 'status: the last 15 answers with time, code and count');
  await run(W7, C7, 10 * H, () => !C7._reader.busy()); W7.t += 2 * H; await C7._cycle(); W7.t += 3 * M; e7 = null; await C7.req('https://search.codal.ir/api/search/v2/q?x=1', 'json', 2, ['history']).catch((e) => { e7 = e; });
  ok(!e7 && C7.status().coverage.withEps === 60, 'when every share is read the backfill goes on');
  // Codal alone does not connect: TSETMC tells it apart from a VPN
  const g7 = W7.fetch; W7.fetch = g7; const C8 = app({ fetch: (u) => (/tsetmc/.test(u) ? Promise.resolve({ ok: true, status: 200 }) : /codal\.ir/.test(u) ? Promise.reject(new Error('net::ERR_CONNECTION_TIMED_OUT')) : g7(u)), get t() { return W7.t; } }, memStore());
  await C8._cycle(); ok(/TSETMC از همین رایانه جواب می‌دهد/.test(C8.status().why) && /ERR_CONNECTION_TIMED_OUT/.test(C8.status().why), 'Codal down while TSETMC answers: said so, not «VPN»');

  // 9. 2026-12-27: the list of letters comes from the private file (BrsApi, through GitHub). Codal is asked for statement pages only
  const listOf = (W, days) => { const from = W.t - (days || 10) * DAY; return { v: 1, at: W.t, from, r: W.letters.filter((L) => L._t <= W.t && (L._t >= from || /صورت‌های مالی/.test(L.Title))).map((L) => [L.Symbol, L.Title, L.LetterCode, L.PublishDateTime, L.TracingNo, 'https://codal.ir' + L.Url]) }; };
  const W9 = world(120), pub9 = []; let asked9 = 0, dead = false; const st9 = memStore();
  const put9 = (p, text) => { if (/codal\.json/.test(p)) { W9.pub = JSON.parse(text); pub9.push(text); } return Promise.resolve(true); };
  const list9 = () => { asked9++; return dead ? Promise.reject(new Error('HTTP 503')) : Promise.resolve(listOf(W9)); };
  let C9 = app(W9, st9, { list: list9, publish: put9 }); const t9 = W9.t;
  await C9._cycle(); const first = Object.keys(W9.byKind)[0], s90 = C9.status().coverage;
  ok(s90.list.on && s90.pages >= 118 && s90.waiting === s90.pages && W9.pages[first] && W9.letters.find((L) => L.Url.endsWith('=' + first)).Symbol === W9.syms[119], 'list: every statement still to read is known after one download, and the desk\'s symbol is opened first');
  await run(W9, C9, 3 * DAY, () => C9.status().coverage.waiting === 0); const s91 = C9.status();
  ok(s91.coverage.withEps === 120 && !W9.searches && !W9.feeds && W9.total === 120 && W9.hits === 0, 'list: 120 shares read with exactly 120 requests to Codal, no search and no list page (' + ((W9.t - t9) / H).toFixed(1) + ' hours, pace now ' + s91.pace.perHour + ')');
  ok(asked9 <= (W9.t - t9) / H + 2, 'list: the private file is fetched about once an hour (' + asked9 + ')');
  const D9 = () => C9.snapshot().store.data, X = W9.syms[7]; W9.add(X, 'افشای خصوصی فقط در فهرست', W9.t + M, 'ن-۲۰');
  W9.add(X, 'صورت‌های مالی سال مالی منتهی به ۱۴۰۵/۰۹/۳۰ (حسابرسی نشده)', W9.t + 2 * M, 'ن-۱۰', page({ m: 12, ends: ['1405/09/30', '1404/09/30', '1404/09/30'], y: '1405/09/30', v: [888, 1, 1] })); const n9 = W9.total;
  await run(W9, C9, 3 * H); ok(D9()[X].eps.ttm === 888 && W9.total === n9 + 1 && D9()[X].letters.some((L) => /افشای خصوصی/.test(L.title)) && D9()[X].seen > W9.t - 1.5 * H, 'list: a new statement is read within the hour with one request; the window shows its letters');
  const P9 = W9.pub.stores['hub.codal.v1'].data; ok(pub9.length && pub9.every((t) => !/"b":1/.test(t) && !/افشای خصوصی|گزارش فعالیت ماهانه/.test(t)) && P9[X].eps.ttm === 888 && P9[X].letters.every((L) => W9.byKind[L.url.split('=')[1]]), 'published file: only what was opened on Codal itself, no row of the private list');
  const np = pub9.length; await run(W9, C9, 5 * H); ok(pub9.length <= np + 1, 'published file: not written again every hour because of the letters it leaves out');
  // the list stops coming: the last one serves six hours, then Codal's own list goes on from where it ended
  dead = true; const f9 = W9.total; await run(W9, C9, 5 * H); ok(W9.total === f9 && !W9.feeds, 'list gone for 5 hours: still no list request to Codal');
  W9.add(W9.syms[3], 'نامهٔ تازه', W9.t + 2 * H, 'ن-۲۰'); await run(W9, C9, 4 * H); const s92 = C9.status();
  ok(W9.feeds > 0 && !W9.searches && D9()[W9.syms[3]].letters[0].title === 'نامهٔ تازه' && /503/.test(s92.listWhy) && !s92.coverage.list.on, 'then Codal\'s list is read again (' + W9.feeds + ' pages, no search), with the reason in the status');
  dead = false; await run(W9, C9, 2 * H); const f92 = W9.feeds; await run(W9, C9, 4 * H); ok(W9.feeds === f92 && C9.status().coverage.list.on, 'and the private list takes over again');
  // no internet in the middle: no page is written off
  const W10 = world(40), C10 = app(W10, memStore(), { list: () => Promise.resolve(listOf(W10)) }); await run(W10, C10, 20 * M); W10.down = true; const g10 = W10.fetch; await run(W10, C10, 12 * H); W10.down = false;
  ok(C10.status().reach === 'no' && Object.values(C10.snapshot().store.data).every((E) => !Object.values(E.tried || {}).some((x) => x !== 'ok')), 'half a day with the VPN on: no statement is marked as unreadable');
  await run(W10, C10, 6 * H); ok(C10.status().coverage.withEps === 40, 'and all are read once Codal is reachable');

  // 10. the one look at TSETMC: beside the reading, once, a short sample in the status; without a connection one request an hour
  const W11 = world(3), seen11 = []; let up = false; const g11 = W11.fetch; W11.fetch = (u) => { if (/all\.json/.test(u)) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ k: ['ins', 's', 'ind', 'mcap'], r: W11.syms.map((s, i) => ['1234567890' + i, s, 'سیمان', 9 - i]) }) });
    if (!/tsetmc/.test(u)) return g11(u); seen11.push(u); return up ? Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('{"x":"' + 'y'.repeat(900) + ' سود هر سهم 12"}') }) : Promise.reject(new Error('net::ERR_CONNECTION_TIMED_OUT')); };
  const C11 = app(W11, memStore()), tick = () => new Promise((r) => setTimeout(r, 20)); await C11._cycle(); await tick(); await C11._cycle(); await tick();
  ok(seen11.length === 1 && !C11.status().tse, 'TSETMC not reachable: one request, nothing kept, not again within the hour');
  up = true; W11.t += 61 * M; await C11._cycle(); await tick(); const n11 = seen11.length; W11.t += 3 * H; await C11._cycle(); await tick(); const T11 = C11.status().tse;
  ok(n11 === 5 && seen11.length === 5 && T11.r.length === 4 && T11.r.every((x) => x.code === 200 && x.head.length === 500 && /هر سهم/.test(x.eps)) && /12345678900$/.test(seen11[1]), 'reachable: four addresses once, sizes and a short sample in the status');

  // 8. no internet: nothing is lost, the reason is the internet, not the limit
  W.down = true; await C._cycle(); ok(C.status().reach === 'no' && /اینترنت/.test(C.status().why) && C.status().coverage.withEps === N, 'offline: the reason, and the data stays');

  console.log(n + ' checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
