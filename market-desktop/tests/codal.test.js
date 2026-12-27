// Market Watch's own Codal reader (market-desktop/codal.js) against a fake Codal: no network, no Electron.
// The fixtures are WRITTEN FOR THIS TEST in the layout hub/js/core/codal.js reads; they are not copies of live Codal pages,
// which the cloud cannot reach. Usage: node tests/codal.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };

// 1. the reading code is Finance Hub's, byte for byte
['codal.js', 'codalwatch.js'].forEach((f) => {
  const a = fs.readFileSync(path.join(__dirname, '..', 'vendor', f)), b = fs.readFileSync(path.join(__dirname, '..', '..', 'hub', 'js', 'core', f));
  ok(a.equals(b), 'vendor/' + f + ' is identical to hub/js/core/' + f + ' (copy it again after a change there)');
});

const M = require('../codal.js');
ok(M.validSym('فولاد') === 'فولاد' && M.validSym('وبانک') && !M.validSym('<script>') && !M.validSym('') && !M.validSym('x'.repeat(40)), 'symbols: Persian only, 1–20 characters');

// fake Codal: the market list, one company's letters, its 6-month statement page
function page() {
  const ends = ['۱۴۰۴/۰۶/۳۱', '۱۴۰۳/۰۶/۳۱', '۱۴۰۳/۱۲/۲۹'], cells = [], rows = [['درآمدهای عملیاتی', '۱۲٬۰۰۰', '۹٬۰۰۰', '۲۰٬۰۰۰'], ['سود (زیان) پایه هر سهم', '۳۰۰', '۲۰۰', '۵۰۰']];
  rows.forEach((r, i) => { cells.push({ rowSequence: i + 1, value: r[0] }); r.slice(1).forEach((v, j) => cells.push({ rowSequence: i + 1, value: v, periodEndToDate: ends[j] })); });
  return '<script>var datasource = ' + JSON.stringify({ period: 6, periodEndToDate: ends[0], yearEndToDate: '۱۴۰۴/۱۲/۲۹', sheets: [{ tables: [{ cells }] }] }) + ';</script>';
}
const FEED = { Letters: [{ Symbol: 'فولاد', Title: 'اطلاعات و صورت‌های مالی میاندوره‌ای دوره ۶ ماهه', PublishDateTime: '1404/07/29 18:00:00', Url: '/Reports/Decision.aspx?LetterSerial=a1', TracingNo: 11 }] };
const LET = { Letters: [
  { Symbol: 'فولاد', Title: 'اطلاعات و صورت‌های مالی میاندوره‌ای دوره ۶ ماهه', PublishDateTime: '1404/07/29 18:00:00', Url: '/Reports/Decision.aspx?LetterSerial=a1', TracingNo: 11 },
  { Symbol: 'فولاد', Title: 'گزارش فعالیت ماهانه', PublishDateTime: '1404/07/10 10:00:00', Url: '/Reports/Decision.aspx?LetterSerial=a0', TracingNo: 10 }] };
const DESK = { stores: { 'hub.actiondesk.v1': { items: [{ kind: 'buy', sym: 'شپنا', rank: 1 }] } } };
function res(body, status) { return { ok: (status || 200) === 200, status: status || 200, json: () => Promise.resolve(typeof body === 'string' ? JSON.parse(body) : body), text: () => Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)) }; }
function fakeFetch(calls, opt) {
  opt = opt || {};
  return (url) => { calls.push(url); const u = new URL(url);
    if (u.hostname === 'amir6990.github.io') return Promise.resolve(res(/actiondesk/.test(url) ? DESK : { nothing: 1 }));
    if (opt.down) return Promise.reject(new Error('getaddrinfo EAI_AGAIN search.codal.ir'));
    if (u.hostname === 'search.codal.ir') { const s = u.searchParams.get('Symbol'); return Promise.resolve(res(s ? (s === 'فولاد' ? LET : { Letters: [{ Symbol: s, Title: 'گزارش فعالیت ماهانه', PublishDateTime: '1404/07/01 10:00:00', Url: '/Reports/Decision.aspx?LetterSerial=m' + encodeURIComponent(s), TracingNo: 'm' + s }] }) : FEED)); }
    if (u.hostname === 'codal.ir') return Promise.resolve(res(page()));
    return Promise.resolve(res('no', 404)); };
}
function memStore() { const S = {}; return { get: (k, d) => (k in S ? S[k] : d), set: (k, v) => { S[k] = v; return true; }, flush: () => {}, S }; }

(async () => {
  const calls = [], st = memStore(); let changed = 0;
  const C = M.create({ fetch: fakeFetch(calls), store: st, version: '1.0.9', gap: 0, pace: { even: false }, onChange: () => changed++ });

  // 2. host guard: the reader fetches Codal and nothing else
  await assert.rejects(globalThis.Hub.data.web('https://example.com/x'), /فقط کدال/); n++; console.log('PASS other hosts refused');
  await assert.rejects(globalThis.Hub.data.web('http://search.codal.ir/x'), /فقط کدال/); n++; console.log('PASS plain http refused');

  // 3. one cycle with Codal answering: desk + market list read, both symbols read, EPS from the statement
  await C.now();
  const S = C.snapshot();
  ok(S.store && S.store.data['فولاد'] && S.store.data['فولاد'].eps && S.store.data['فولاد'].eps.ttm === 600, 'TTM EPS read from the statement page: 300 + 500 − 200 = 600');
  ok(S.store.data['فولاد'].letters.length === 2 && S.store.data['فولاد'].letters[0].url === 'https://codal.ir/Reports/Decision.aspx?LetterSerial=a1', 'letters kept with their Codal links');
  ok(S.store.data['شپنا'] && S.store.data['شپنا'].eps === null && /صورت مالی/.test(S.store.data['شپنا'].why), 'desk symbol read; no statement → a reason, no number');
  ok(S.status.by === 'app' && S.status.reach === 'ok' && S.status.lastOk && S.status.symbols === 2 && S.status.withEps === 1 && S.status.app === '1.0.9', 'status in the codal-status.json shape, by: app');
  ok(changed >= 1, 'the window is told after a cycle');
  ok(calls.some((u) => u.indexOf('codal.ir/Reports/Decision.aspx') > 0 && u.indexOf('SheetId=1') > 0), 'statement opened on codal.ir, sheet 1');

  // 4. a fresh record is not read again; an opened symbol never read is read at once; bad symbols refused
  const k = calls.length;
  const r1 = await C.sym('فولاد'); ok(r1.ok && r1.cached && calls.length === k, 'fresh symbol served from the store, no request');
  const r2 = await C.sym('خودرو'); ok(r2.ok && !r2.cached && calls.length > k && C.snapshot().store.data['خودرو'], 'a symbol the user opened is read now');
  const r3 = await C.sym('<b>'); ok(!r3.ok, 'bad symbol refused');

  // 5. Codal not answering (no internet, or a VPN): reach no, a reason, nothing invented
  const C2calls = [];
  globalThis.Hub = {}; Object.keys(require.cache).forEach((p) => { if (/vendor[\\/]codal/.test(p)) delete require.cache[p]; });
  const st2 = memStore(), C2 = M.create({ fetch: fakeFetch(C2calls, { down: true }), store: st2, gap: 0, pace: { even: false } });
  await C2.now();
  const s2 = C2.status();
  ok(s2.reach === 'no' && /نه کدال وصل شد/.test(s2.why) && /فیلترشکن را خاموش/.test(s2.why) && !s2.lastOk && s2.symbols === 0, 'unreachable: reach no, the reason, no data');
  ok(s2.next && Date.parse(s2.next) - Date.now() <= 15 * 6e4 + 5e3, 'tries again within 15 minutes');

  // 5b. HTTP 429 = Codal limits this computer's requests: the reason says so (not "VPN / not Iran"), and the app sends
  //     nothing to Codal until the wait is over (Retry-After, else 10 minutes doubling); a normal answer resets the wait
  const C3calls = []; let t3 = Date.now(), limit = true;
  globalThis.Hub = {}; Object.keys(require.cache).forEach((p) => { if (/vendor[\\/]codal/.test(p)) delete require.cache[p]; });
  const base3 = fakeFetch(C3calls);
  const f3 = (url) => { const u = new URL(url); if (limit && /codal\.ir$/.test(u.hostname)) { C3calls.push(url); return Promise.resolve({ ok: false, status: 429, headers: { get: (h) => (h === 'retry-after' ? '120' : null) } }); } return base3(url); };
  const st3 = memStore();
  const C3 = M.create({ fetch: f3, store: st3, gap: 0, pace: { even: false }, now: () => t3 });
  await C3.now();
  const s3 = C3.status(), sent3 = C3calls.filter((u) => /codal\.ir/.test(new URL(u).hostname)).length;
  ok(s3.reach === 'no' && /HTTP 429/.test(s3.why) && /محدود/.test(s3.why) && !/IP ایران نیست/.test(s3.why), '429: the reason names the request limit, not a VPN or a non-Iranian IP');
  ok(sent3 === 1, '429: after the first refusal no further request reaches Codal in that cycle (' + sent3 + ')');
  ok(s3.holdUntil && Date.parse(s3.holdUntil) - t3 === 30 * 6e4, '429: waits 30 minutes (Retry-After 120 s is shorter, the longer wait holds)');
  ok(Date.parse(s3.next) >= Date.parse(s3.holdUntil), '429: the next cycle is not before the wait ends');
  ok(C3.limitedUntil() === Date.parse(s3.holdUntil), 'limitedUntil() gives the same moment for the menu');
  globalThis.Hub = {}; Object.keys(require.cache).forEach((p) => { if (/vendor[\\/]codal/.test(p)) delete require.cache[p]; });
  const C3b = M.create({ fetch: f3, store: st3, gap: 0, pace: { even: false }, now: () => t3 });
  ok(C3b.limitedUntil() === Date.parse(s3.holdUntil), '429: the wait survives a restart of the app (kept in the store)');
  globalThis.Hub = {}; Object.keys(require.cache).forEach((p) => { if (/vendor[\\/]codal/.test(p)) delete require.cache[p]; });
  const C3c = M.create({ fetch: f3, store: st3, gap: 0, pace: { even: false }, now: () => t3 });
  let e3 = null; try { await C3c.req('https://search.codal.ir/api/search/v2/q?x=1', 'json'); } catch (e) { e3 = e; }
  ok(e3 && e3.limited && C3calls.filter((u) => /codal\.ir/.test(new URL(u).hostname)).length === 1, '429: during the wait a request is refused here and never sent');
  ok(/HTTP 429/.test(C3c._watch.failWhy(e3)) && /کدال جواب نداد/.test(C3c._watch.failWhy(new Error('getaddrinfo EAI_AGAIN'))) && /با خطا/.test(C3c._watch.failWhy(new Error('HTTP 503'))), 'reasons: 429 limit · no answer (internet/VPN) · another HTTP error');
  t3 += 30 * 6e4 + 1; let e4 = null; try { await C3c.req('https://search.codal.ir/api/search/v2/q?x=2', 'json'); } catch (e) { e4 = e; }
  ok(e4 && e4.limited && Math.abs(C3c.limitedUntil() - t3 - 60 * 6e4) < 2, 'a second 429 doubles the wait to 60 minutes');
  t3 = C3c.limitedUntil() + 1; limit = false;
  const j3 = await C3c.req('https://search.codal.ir/api/search/v2/q?x=3', 'json');
  ok(j3 && !C3c.limitedUntil(), 'after the wait a request goes through and the wait is cleared');
  limit = true; let e5 = null; try { await C3c.req('https://search.codal.ir/api/search/v2/q?x=4', 'json'); } catch (e) { e5 = e; }
  ok(e5 && e5.limited && Math.abs(C3c.limitedUntil() - t3 - 30 * 6e4) < 2, 'a normal answer resets the wait to 30 minutes');

  // 6. publishing with the relay's token: codal.json when something new was read (at most hourly), codal-status.json on a
  //    change of reach or every 2 hours in the day; nothing else, and a refusal is kept as the reason
  const pubs = []; let t4 = Date.UTC(2026, 11, 19, 6, 0);   // 09:30 Tehran
  const C4 = M.create({ fetch: fakeFetch([]), store: memStore(), gap: 0, pace: { even: false }, now: () => t4, publish: (p, text, msg) => { pubs.push({ p, j: JSON.parse(text), msg }); return Promise.resolve(true); } });
  await C4.now();
  const pc = pubs.find((x) => x.p === 'hub/data/codal.json'), ps = pubs.find((x) => x.p === 'hub/data/codal-status.json');
  ok(pubs.length === 2 && pc && pc.j.by === 'app' && pc.j.stores['hub.codal.v1'].data['فولاد'].eps.ttm === 600 && ps && ps.j.reach === 'ok' && ps.j.codalPublishedAt,
    'publish: codal.json (the store, in Finance Hub\'s shape) then codal-status.json with the publish time');
  t4 += 30 * 6e4; await C4.now();
  ok(pubs.length === 2, 'publish: nothing again within the hour when nothing new and Codal still answers');
  const pubs5 = []; const C5 = M.create({ fetch: fakeFetch([]), store: memStore(), gap: 0, pace: { even: false }, now: () => t4, publish: (p) => { pubs5.push(p); return Promise.reject(new Error('HTTP 403')); } });
  await C5.now();
  ok(pubs5.length === 2 && /HTTP 403/.test(C5.status().publishWhy) && C5.status().codalPublishedAt === null, 'publish: a refusal is kept as the reason, nothing marked as published');
  ok(C.status().publishWhy === null && C.status().codalPublishedAt === null, 'publish: without a publisher nothing leaves the computer');

  // 6b. the earlier records shipped with the app: taken over once, and only as far as they are newer than what is there
  const stS = memStore(), CS = M.create({ fetch: fakeFetch([], { down: true }), store: stS, gap: 0, pace: { even: false }, seed: M.SEED });
  const nS = Object.keys(CS.snapshot().store.data).length; ok(nS >= 193 && CS.status().withEps >= 180 && stS.get('altis.codalseed'), 'earlier records taken over: ' + nS + ' symbols, ' + CS.status().withEps + ' with EPS');

  // 7. the file store survives a restart
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mktc-')), f = path.join(dir, 'codal-store.json');
  const fs1 = M.fileStore(f); fs1.set('a', { x: 1 }); fs1.flush();
  ok(M.fileStore(f).get('a').x === 1, 'store written to the file and read back');
  fs.rmSync(dir, { recursive: true, force: true });

  console.log(n + ' checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
