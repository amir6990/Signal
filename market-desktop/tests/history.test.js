// Codal history backfill (market-desktop/history.js) against a fake Codal: no network, no Electron.
// The fixtures are WRITTEN FOR THIS TEST in the layout Finance Hub's codal.js reads (search.codal.ir «Letters»/«Page», the
// statement page's «var datasource»); they are not copies of live Codal answers, which the cloud cannot reach.
// Usage: node tests/history.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };

const H = require('../history.js');
const C = require('../codal.js');

// 1. titles
const t1 = H.titleMeta('اطلاعات و صورت‌های مالی میاندوره‌ای دوره ۶ ماهه منتهی به ۱۴۰۴/۰۶/۳۱ (حسابرسی نشده)');
ok(t1.end === 14040631 && t1.months === 6 && !t1.cons && !t1.aud && !t1.fix, 'title: 6 months to 1404/06/31, separate, not audited');
const t2 = H.titleMeta('صورت‌های مالی تلفیقی سال مالی منتهی به ۱۴۰۳/۱۲/۳۰ (حسابرسی شده) (اصلاحیه)');
ok(t2.end === 14031230 && t2.months === 12 && t2.cons && t2.aud && t2.fix, 'title: consolidated year to 1403/12/30, audited, a correction');
ok(H.titleMeta('گزارش فعالیت ماهانه').end === 0, 'a title with no period end gives none');

// 2. first letter per period: the earliest one, separately for consolidated and separate; before the floor left out
const F = H.firstPerPeriod([
  { sym: 'فولاد', tn: 3, pub: '1404/08/10 10:00:00', title: 'صورت‌های مالی میاندوره‌ای ۶ ماهه منتهی به ۱۴۰۴/۰۶/۳۱ (حسابرسی شده)' },
  { sym: 'فولاد', tn: 2, pub: '1404/07/29 18:00:00', title: 'صورت‌های مالی میاندوره‌ای ۶ ماهه منتهی به ۱۴۰۴/۰۶/۳۱ (حسابرسی نشده)' },
  { sym: 'فولاد', tn: 4, pub: '1404/07/30 09:00:00', title: 'صورت‌های مالی تلفیقی میاندوره‌ای ۶ ماهه منتهی به ۱۴۰۴/۰۶/۳۱' },
  { sym: 'فولاد', tn: 1, pub: '1398/05/01 09:00:00', title: 'صورت‌های مالی میاندوره‌ای ۳ ماهه منتهی به ۱۳۹۸/۰۳/۳۱' }
], 13990101);
ok(F.length === 2 && F.some((x) => x.tn === 2 && !x.cons) && F.some((x) => x.tn === 4 && x.cons), 'first published letter kept per period, consolidated and separate apart, 1398 left out');

// 3. a statement page kept as rows
function page(eps, rev) {
  const ends = ['۱۴۰۴/۰۶/۳۱', '۱۴۰۳/۰۶/۳۱', '۱۴۰۳/۱۲/۲۹'], cells = [], rows = [['درآمدهای عملیاتی', ...rev], ['سود (زیان) پایه هر سهم', ...eps]];
  rows.forEach((r, i) => { cells.push({ rowSequence: i + 1, columnSequence: 1, value: r[0] }); r.slice(1).forEach((v, j) => cells.push({ rowSequence: i + 1, columnSequence: j + 2, value: v, periodEndToDate: ends[j] })); });
  return '<script>var datasource = ' + JSON.stringify({ period: 6, periodEndToDate: ends[0], yearEndToDate: '۱۴۰۴/۱۲/۲۹', isConsolidated: false, sheets: [{ tables: [{ cells }] }] }) + ';</script>';
}
const V = C.create({ fetch: () => Promise.reject(new Error('no network')), store: { get: (k, d) => d, set: () => true, flush: () => {} }, gap: 0 })._codal;
const cp = H.compact(V.datasource(page(['۳۰۰', '۲۰۰', '(۵۰)'], ['۱۲٬۰۰۰', '۹٬۰۰۰', '۲۰٬۰۰۰'])));
ok(cp && cp.end === 14040631 && cp.yearEnd === 14041229 && cp.period === 6 && cp.rows.length === 2, 'page: period, ends and both rows kept');
ok(JSON.stringify(cp.rows[1][3]) === JSON.stringify([[14040631, 300, 2], [14030631, 200, 3], [14031229, -50, 4]]) && /سود/.test(cp.rows[1][2]), 'page: numbers by period end, «(۵۰)» read as −50, label kept');

// 4. a whole run against a fake Codal
const ALL = { k: ['s', 'ind', 'mcap'], r: [['کوچک', 'سیمان', 5], ['فولاد', 'فلزات اساسی', 100], ['طلا', 'صندوق کالایی', 50]] };
const L = (sym, tn, title, pub) => ({ Symbol: sym, TracingNo: tn, Title: title, PublishDateTime: pub, Url: '/Reports/Decision.aspx?LetterSerial=s' + tn });
const S6 = 'صورت‌های مالی میاندوره‌ای دوره ۶ ماهه منتهی به ۱۴۰۴/۰۶/۳۱', S12 = 'صورت‌های مالی سال مالی منتهی به ۱۴۰۳/۱۲/۲۹ (حسابرسی شده)';
function fake(calls, opt) {
  opt = opt || {};
  return (url) => { calls.push(url); const u = new URL(url);
    const res = (body, st) => Promise.resolve({ ok: (st || 200) === 200, status: st || 200, json: () => Promise.resolve(body), text: () => Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)) });
    if (u.hostname === 'amir6990.github.io') return res(ALL);
    if (opt.down) return Promise.reject(new Error('getaddrinfo EAI_AGAIN'));
    if (u.hostname === 'search.codal.ir') {
      const s = u.searchParams.get('Symbol'), typed = u.searchParams.get('LetterType') === '6', p = +u.searchParams.get('PageNumber');
      // فولاد: the narrowed query answers with statements; کوچک: it does not, so the full list is paged (2 pages, the 2nd reaches 1398)
      if (s === 'فولاد') return res(typed ? { Page: 1, Letters: [L('فولاد', 11, S6, '1404/07/29 18:00:00'), L('فولاد', 10, S12, '1404/03/01 10:00:00')] } : { Page: 1, Letters: [] });
      if (s === 'کوچک') return res(typed ? { Page: 1, Letters: [L('کوچک', 99, 'آگهی دعوت به مجمع', '1404/07/01 10:00:00')] }
        : p === 1 ? { Page: 5, Letters: [L('کوچک', 21, 'گزارش فعالیت ماهانه', '1404/08/01 10:00:00'), L('کوچک', 20, S6, '1404/07/20 10:00:00')] }
          : { Page: 5, Letters: [L('کوچک', 19, 'صورت‌های مالی میاندوره‌ای ۳ ماهه منتهی به ۱۳۹۸/۰۳/۳۱', '1398/05/01 10:00:00')] });
      return res({ Page: 1, Letters: [] });
    }
    if (u.hostname === 'codal.ir') {
      if (u.searchParams.get('LetterSerial') === 's10' && opt.flaky && !opt.flaky.done) { opt.flaky.done = true; return res('err', 500); }
      return res(page(['۳۰۰', '۲۰۰', '۵۰۰'], ['۱۲٬۰۰۰', '۹٬۰۰۰', '۲۰٬۰۰۰']));
    }
    return res('no', 404); };
}
const memStore = () => { const S = {}; return { get: (k, d) => (k in S ? S[k] : d), set: (k, v) => { S[k] = v; return true; }, flush: () => {} }; };
async function drain(Hx, max) { for (let i = 0; i < (max || 60) && Hx._state().phase !== 'done'; i++) { try { await Hx._step(); } catch (e) { /* counted by the loop in the app */ } } }

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hist-')), calls = [];
  const Cx = C.create({ fetch: fake(calls, { flaky: {} }), store: memStore(), gap: 0, pace: { even: false } });
  const Hx = H.create({ req: Cx.req, fetch: fake(calls, { flaky: {} }), codal: Cx._codal, dir, version: '1.0.9' });
  Hx._state().phase = 'list'; Hx._state().on = true;
  await drain(Hx);
  const st = Hx.status();
  ok(st.phase === 'done' && st.companies === 2 && st.listed === 2, 'run: market list read, the fund left out, both companies listed');
  ok(calls.filter((u) => u.indexOf('search.codal.ir') > 0)[0].indexOf('Symbol=' + encodeURIComponent('فولاد')) > 0, 'largest market value first');
  ok(st.modes.typed === 1 && st.modes.all === 1, 'narrowed query kept for one company, full list paged for the other');
  ok(!calls.some((u) => /Symbol=/.test(u) && /PageNumber=3/.test(u)), 'paging stops at the floor (1399), not at the last page');
  ok(st.statements === 3 && st.read === 3 && st.failed === 0, 'three statements since 1399 read; one failed once, read on its retry');
  ok(calls.every((u) => u.indexOf('codal.ir/Reports') < 0 || /SheetId=1/.test(u)), 'statement pages opened at sheet 1 (income statement)');
  const lines = fs.readFileSync(path.join(dir, 'statements.ndjson'), 'utf8').trim().split('\n').map((x) => JSON.parse(x));
  ok(lines.length === 3 && lines.every((x) => x.ok && x.page.rows.length === 2), 'one line per statement, each with its rows');
  ok(lines[0].pub >= lines[1].pub, 'newest letters first');
  const f6 = lines.find((x) => x.tn === 11);
  ok(f6 && f6.eps && f6.eps.ttm === 600 && f6.months === 6 && f6.end === 14040631, "Finance Hub's TTM EPS kept beside the rows: 300 + 500 − 200 = 600");

  // export: gzip, a first line describing the run, then the statements
  const out = path.join(dir, 'x.ndjson.gz'); Hx.export(out);
  const ex = zlib.gunzipSync(fs.readFileSync(out)).toString('utf8').trim().split('\n');
  const head = JSON.parse(ex[0]);
  ok(head.kind === 'codal-history' && head.app === '1.0.9' && head.status.phase === 'done' && ex.length === 4, 'export: gzip file, run summary first, then the 3 statements');

  // resumes from the state file after the app is closed
  const H2 = H.create({ req: Cx.req, fetch: fake([]), codal: Cx._codal, dir });
  ok(H2.status().phase === 'done' && H2.status().read === 3, 'state read back after a restart');

  // Codal not reachable: three failures, then a pause; nothing written
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'hist-')), c2 = [];
  const Cd = C.create({ fetch: fake(c2, { down: true }), store: memStore(), gap: 0, pace: { even: false } });
  const Hd = H.create({ req: Cd.req, fetch: fake(c2, { down: true }), codal: Cd._codal, dir: dir2 });
  H.CFG.pause = 2000;
  Hd.start();
  await new Promise((r) => setTimeout(r, 200));
  const sd = Hd.status();
  ok(sd.pausedUntil && /EAI_AGAIN/.test(sd.why) && sd.phase === 'list' && sd.read === 0 && sd.statements === 0, 'Codal down: paused after 3 failures, with the reason');
  ok(!fs.existsSync(path.join(dir2, 'statements.ndjson')), 'nothing written while Codal does not answer');
  ok(sd.skipped.length === 1, 'a company whose list fails 3 times is set aside and named');
  Hd.pause();

  // Codal limiting this computer (HTTP 429): one request, then a wait with that reason; no company is set aside for it
  const dir3 = fs.mkdtempSync(path.join(os.tmpdir(), 'mkth-')), c3 = [];
  const f3 = (url, o) => { const u = new URL(url); if (/codal\.ir$/.test(u.hostname)) { c3.push(url); return Promise.resolve({ ok: false, status: 429, headers: { get: () => null } }); } return fake([])(url, o); };
  const Cl = C.create({ fetch: f3, store: memStore(), gap: 0 });
  const Hl = H.create({ req: Cl.req, fetch: f3, codal: Cl._codal, dir: dir3 });
  Hl.start();
  await new Promise((r) => setTimeout(r, 300));
  const sl = Hl.status();
  ok(c3.length === 1 && sl.pausedUntil && /429/.test(sl.why) && sl.skipped.length === 0 && Hl._state().symFail === 0, '429: one request, paused with the reason, no company set aside (' + c3.length + ' sent)');
  ok(Math.abs(Date.parse(sl.pausedUntil) - Cl.limitedUntil()) < 1000, '429: the backfill waits exactly as long as the Codal reader');
  Hl.pause(); fs.rmSync(dir3, { recursive: true, force: true });

  // the request line: only Codal, https
  await assert.rejects(Cx.req('https://example.com/x', 'json'), /فقط کدال/); n++; console.log('PASS other hosts refused');
  console.log(n + ' checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
