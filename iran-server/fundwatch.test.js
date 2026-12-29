// Tests for the fund watch (market-desktop/fundwatch.js, shared by the Iran server and the Altis app). No network: fetch is replaced by answers in the shapes TSETMC and the
// fund sites use (shareholder rows as pytse-client's test data has them). Usage: node iran-server/fundwatch.test.js
'use strict';
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
const FW = require('./fundwatch.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };

const seed = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'market-desktop', 'fundwatch-seed.json'), 'utf8'));
// names as TSETMC spells them, with Arabic yeh and kaf
const AHROM = 'صندوق سرمايه گذاري اهرمي كاريزما', MOJ = 'صندوق س.سهامي اهرمي موج فيروزه', PRX = 'PRXسبد-شرك63048--شرك79403-';
const who = FW.matcher(seed.targets);
ok(who(AHROM) === 'ahrom' && who(MOJ) === 'moj' && who(PRX) === 'prx63048', 'the three holders are recognised in TSETMC spelling (Arabic yeh and kaf)');
ok(who('صندوق اختصاصي بازارگرداني توسعه فيروزه موج') === null && who('شخص حقيقي') === null && who('PRXسبد-شرك63048--شرك11111-') === null, 'a market maker, a person and another PRX account are not taken for them');
ok(FW.norm('۱۴۰۵/۰۹/۱۰') === '1405/09/10', 'Persian digits become Latin');
ok(who('صندوق سرمايه گذاري سهامي اهرمي موج فيروز') === 'moj', 'Moj as TSETMC writes it, cut at 40 characters («...موج فيروز»), is recognised');
ok(who('صندوق سرمايه گذاري بخشي گستره فيروزه -ذژنمك') === 'namak' && who('صندوق سرمایه گذاری بخشی گستره فیروزه -ذژنمک') === 'namak', 'نمک as TSETMC and BrsApi write it');
ok(who('شركت سرمايه گذاري سبحان') === 'sobhan' && who('شرکت سرمایه گذاری سبحان -سهامی عام-') === 'sobhan', 'Sobhan Investment Company as TSETMC and BrsApi write it');
ok(who('شركت گروه دارويي سبحان') === null && who('شركت سرمايه گذاري دارويي سبحان') === null && who('صندوق سرمايه گذاري سبحان') === null && who('صندوق سرمايه گذاري بخشي گستره فيروزه -ذژسورنا') === null,
  'Sobhan pharma, a Sobhan fund and another گستره فیروزه sector fund are not taken for them');

const D = FW.diff({ A: { s: 'a', shares: 100, pct: 1.1 }, B: { s: 'b', shares: 50, pct: 1 }, C: { s: 'c', shares: 70, pct: 1.2 }, X: { s: 'x', shares: 10, pct: 1 } },
  { A: { s: 'a', shares: 150, pct: 1.6 }, B: { s: 'b', shares: 40, pct: 0.9 }, N: { s: 'n', shares: 5, pct: 1 } }, (c) => c !== 'X');
const k = (c) => (D.find((e) => e.cIsin === c) || {}).kind;
ok(k('A') === 'add' && k('B') === 'cut' && k('N') === 'new' && k('C') === 'exit' && !k('X'), 'diff: higher % = buy, lower % = sale, new name = new, gone = exit, unread company = no event');
ok(FW.classify({ shares: 100, pct: 2 }, { shares: 150, pct: 2 }) === null && FW.classify({ shares: 100, pct: 2 }, { shares: 100, pct: 1.6 }) === null,
  'a capital increase (more shares, same %) and a share-count change (same shares, new %) are not trades');
ok(FW.classify({ shares: 100, pct: 2 }, { shares: 100.0001, pct: 2.0004 }) === null && FW.classify({ shares: 100, pct: 2 }, { shares: 101, pct: 2.02 }) === 'add', 'a % move within TSETMC\'s rounding is not a trade; a real one is');
ok(D.find((e) => e.cIsin === 'A').pctPrev === 1.1 && D.find((e) => e.cIsin === 'C').pctPrev === 1.2, 'each event keeps the % before and after');

const html = '<table><tr><th>تاریخ</th></tr><tr><td>۱۴۰۵/۰۹/۱۰</td><td>گزارش صورت وضعیت پرتفوی آبان ماه ۱۴۰۵ صندوق</td><td><a href="/Download/DownloadPDFByAttachmentId?attachmentId=1783">دانلود</a></td></tr>' +
  '<tr><td>۱۴۰۵/۰۸/۱۳</td><td>صورت های مالی میان دوره ای</td><td><a href="/Download/DownloadPDFByAttachmentId?attachmentId=1780">دانلود</a></td></tr></table>';
const R = FW.parseReports(html, 'https://mojfund.ir');
ok(R.length === 1 && R[0].id === '1783' && R[0].date === '1405/09/10' && /پرتفوی آبان/.test(R[0].title) && R[0].url === 'https://mojfund.ir/Download/DownloadPDFByAttachmentId?attachmentId=1783', 'fund site: only portfolio reports, with date, title and link');

// a whole watcher against a fake market
const row = (name, cIsin, shares, pct, extra) => Object.assign({ shareHolderID: 0, shareHolderName: name, cIsin, dEven: 0, numberOfShares: shares, perOfShares: pct, change: 1, changeAmount: 0, shareHolderShareID: 1 }, extra || {});
let holders = { '35425587644337450': [row(AHROM, 'IRO1MSMI0007', 4e8, 2.1), row('شخص حقيقي', 'IRO1MSMI0007', 1e8, 1.2)], '41935584690956944': [row(MOJ, 'IRO1KHAZ0007', 3.5e9, 4.4)], '23214828924506640': [] };
let changes = [], session = 20261222, siteHtml = html, fail = new Set();
const fetch = async (url) => {
  const ans = (j) => ({ ok: true, status: 200, json: async () => j, text: async () => (typeof j === 'string' ? j : JSON.stringify(j)) });
  if (url.startsWith('https://amir6990.github.io/Signal/market/data/all.json')) return ans({ r: [['35425587644337450', 'فملی', 'ملی صنایع مس ایران'], ['41935584690956944', 'وخارزم', 'سرمایه گذاری خوارزمی'], ['23214828924506640', 'شستا', 'سرمایه گذاری تامین اجتماعی'], ['11111111111111111', 'الف', 'الف'], ['22222222222222222', 'ب', 'ب'], ['33333333333333333', 'پ', 'پ']] });
  if (url.includes('GetMarketOverview')) return ans({ marketOverview: { marketActivityDEven: session } });
  let m = /GetInstrumentShareHolderLast\/(\d+)/.exec(url); if (m) { if (fail.has(m[1])) return { ok: false, status: 500 }; return ans({ shareHolder: holders[m[1]] || [] }); }
  if (url.includes('GetShareHolderChanges')) return ans({ shareHoldersChanges: changes });
  if (url.includes('mojfund.ir')) return ans(siteHtml);
  if (url.includes('charismafunds.ir')) return ans('<table></table>');
  throw new Error('unexpected ' + url);
};
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fw-')); let clock = Date.parse('2026-12-22T14:00:00Z'); const pubs = [];
const W = FW.create({ fetch, file: path.join(dir, 'state.json'), gap: 0, now: () => clock, seed, version: 'test', publish: async (p, body) => { pubs.push({ p, j: JSON.parse(body) }); return true; } });
(async () => {
  await W.scan(); await W.reports();
  let S = W.state();
  ok(S.holdings.ahrom.baseline && S.holdings.ahrom.rows['35425587644337450'].s === 'فملی' && S.holdings.moj.rows['41935584690956944'].shares === 3.5e9 && S.events.length === 0, 'first scan and first site read only learn: holdings kept, no event');
  // next day: Ahrom buys more فملی, Moj enters شستا, Moj's خوارزمی list cannot be read
  clock += 864e5; session = 20261223;
  holders['35425587644337450'][0] = row(AHROM, 'IRO1MSMI0007', 5e8, 2.6); holders['23214828924506640'] = [row(MOJ, 'IRO1SSTA0007', 2e9, 1.1)]; fail.add('41935584690956944');
  await W.scan();
  S = W.state();
  const add = S.events.find((e) => e.t === 'ahrom' && e.kind === 'add'), nw = S.events.find((e) => e.t === 'moj' && e.kind === 'new');
  ok(add && add.s === 'فملی' && add.prev === 4e8 && add.shares === 5e8 && add.dEven === 20261223 && nw && nw.s === 'شستا', 'second scan: Ahrom added to فملی, Moj newly listed in شستا, with the session date');
  ok(!S.events.some((e) => e.kind === 'exit'), 'a company whose list was not read (وخارزم) is not reported as sold');
  // quick check: Moj's خوارزمی holding falls; the same change must not come again from the evening scan
  fail.clear(); changes = [row(MOJ, 'IRO1KHAZ0007', 3.1e9, 3.9, { dEven: 20261224, change: 3, changeAmount: -4e8 })];
  clock += 864e5; session = 20261224;
  const q = await W.quick();
  const cut = W.state().events.find((e) => e.kind === 'cut');
  ok(q.events === 1 && cut && cut.s === 'وخارزم' && cut.shares === 3.1e9 && cut.src === 'changes', 'quick check: a change TSETMC lists becomes an event at once, symbol taken from the scan');
  holders['41935584690956944'] = [row(MOJ, 'IRO1KHAZ0007', 3.1e9, 3.9)];
  const before = W.state().events.length; await W.scan();
  ok(W.state().events.length === before, 'the evening scan does not report the quick check\'s change twice');
  // a new monthly report on the fund site
  siteHtml = html.replace('<table>', '<table><tr><td>۱۴۰۵/۱۰/۰۸</td><td>گزارش صورت وضعیت پرتفوی آذر ماه ۱۴۰۵</td><td><a href="/Download/DownloadPDFByAttachmentId?attachmentId=1801">دانلود</a></td></tr>');
  clock += 4 * 36e5; await W.reports();
  const rep = W.state().events.find((e) => e.kind === 'report');
  ok(rep && rep.t === 'moj' && /آذر/.test(rep.n) && /attachmentId=1801/.test(rep.url) && rep.date === '1405/10/08', 'a new monthly portfolio report on the fund site is announced with its link');
  // a half-read market is not used
  for (const c of ['35425587644337450', '41935584690956944', '23214828924506640', '11111111111111111']) fail.add(c);
  const bad = await W.scan();
  ok(bad.err && W.state().holdings.ahrom.rows['35425587644337450'].shares === 5e8, 'a scan that could not read most names changes nothing');
  // the 30-minute watch scan: only the companies where a holder is listed; a mid-day sale and a capital increase
  fail.clear(); holders['41935584690956944'] = [row(MOJ, 'IRO1KHAZ0007', 2.6e9, 3.3)]; holders['35425587644337450'][0] = row(AHROM, 'IRO1MSMI0007', 6e8, 2.6);
  const L = W.watchList();
  ok(L.length === 3 && L.some((u) => u.s === 'فملی') && L.some((u) => u.s === 'شستا') && !L.some((u) => u.s === 'الف'), 'watch list: only the companies where a holder is listed');
  const n0 = W.state().events.length; await W.scan(L);
  const sale = W.state().events.slice(n0).find((e) => e.kind === 'cut' && e.s === 'وخارزم');
  ok(sale && sale.pctPrev === 3.9 && sale.pct === 3.3 && sale.src === 'watch' && W.state().events.slice(n0).length === 1, 'watch scan: Moj\'s % in وخارزم fell = one sale event; Ahrom\'s capital increase in فملی is no event');
  ok(W.state().holdings.ahrom.rows['35425587644337450'].shares === 6e8 && W.state().holdings.moj.rows['23214828924506640'], 'the snapshot follows the capital increase and keeps the names not in the list');
  // the quick check reports a holder that left the list
  changes = [row(MOJ, 'IRO1SSTA0007', 0, 0, { dEven: 20261225, change: 3 })];
  const n1 = W.state().events.length; await W.quick();
  const ex = W.state().events.slice(n1)[0];
  ok(ex && ex.kind === 'exit' && ex.s === 'شستا' && ex.pctPrev === 1.1 && !W.state().holdings.moj.rows['23214828924506640'], 'quick check: a holder that left the list is a sale (exit), with the % it had');
  // the schedule: at 10:00 Tehran on a trading day one tick runs the quick check and the watch scan, not the full scan
  fail.clear(); changes = []; clock = Date.parse('2026-12-27T06:30:00Z');   // Sunday 10:00 Tehran
  const fullBefore = W.state().status.scan.at; await W.tick();
  ok(W.state().status.quick.at === new Date(clock).toISOString() && W.state().status.watch.at === new Date(clock).toISOString() && W.state().status.scan.at === fullBefore, 'every 30 minutes in the day: quick check and watch scan; the full scan waits for 17:00');
  // the published file
  await W.publish(true);
  const P = pubs[pubs.length - 1];
  ok(P.p === 'hub/data/fundwatch.json' && P.j.targets.length === 5 && P.j.holdings.ahrom.rows[0].s === 'فملی' && P.j.monthly.moj.rows.length === 24 && P.j.events.length >= 6 && !/token/i.test(JSON.stringify(P.j)), 'published file: targets, holdings, monthly lists, events; nothing secret');
  ok(!(await W.publish(false)), 'an unchanged file is not published again');
  ok(P.j.src === 'server', 'the server marks its file as the server\'s');

  // the Altis app: notifies each new change, catches up the full scan, and leaves publishing to a fresh server file
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'fw2-')); const got = [], pubs2 = []; let serverFresh = null;
  holders['35425587644337450'][0] = row(AHROM, 'IRO1MSMI0007', 6e8, 2.6);
  clock = Date.parse('2026-12-27T06:30:00Z');                                // Sunday 10:00 Tehran, no snapshot yet
  const A = FW.create({ fetch, file: path.join(dir2, 'state.json'), gap: 0, now: () => clock, seed, version: 'Altis test', source: 'altis', catchUp: 20,
    onEvents: (L) => got.push(...L), defer: async () => serverFresh, publish: async (p, body) => { pubs2.push(JSON.parse(body)); return true; } });
  await A.tick();
  ok(A.state().status.scan && A.state().holdings.ahrom.baseline && got.length === 0, 'Altis: with no snapshot the first tick runs the full scan at once (baseline, no notification)');
  ok(pubs2.length === 1 && pubs2[0].src === 'altis', 'Altis publishes while no server keeps the file fresh, marked as Altis\'s');
  clock += 30 * 6e4; holders['35425587644337450'][0] = row(AHROM, 'IRO1MSMI0007', 7e8, 3.1);
  const c = await A.check();
  ok(got.length === 1 && got[0].kind === 'add' && got[0].t === 'ahrom' && got[0].s === 'فملی' && c.published, 'Altis «check now»: a buy becomes one notification and is published');
  clock += 30 * 6e4; holders['35425587644337450'][0] = row(AHROM, 'IRO1MSMI0007', 6.5e8, 2.9); serverFresh = 'سرور داخل ایران';
  const c2 = await A.check();
  ok(got.length === 2 && got[1].kind === 'cut' && !c2.published && c2.deferred && pubs2.length === 2, 'with a fresh server file Altis still notifies but does not publish');
  clock += 21 * 36e5; serverFresh = null; const scanAt = A.state().status.scan.at; await A.tick();
  ok(A.state().status.scan.at !== scanAt && !A.state().status.deferred, 'Altis: a full scan older than 20 hours is caught up at the next tick; publishing comes back when the server file is stale');
  // the seed's match words change: that target's snapshot is dropped and read again as a baseline (no false buys)
  const seed2 = JSON.parse(JSON.stringify(seed)); seed2.targets.find((t) => t.id === 'moj').all.push('سهامی');
  const A2 = FW.create({ fetch, file: path.join(dir2, 'state.json'), gap: 0, now: () => clock, seed: seed2, version: 'Altis test', source: 'altis', catchUp: 20, onEvents: (L) => got.push(...L), publish: async () => true });
  ok(!A2.state().holdings.moj && A2.state().holdings.ahrom, 'new match words for a target: only its snapshot is dropped');
  const g0 = got.length; await A2.tick();
  ok(A2.state().holdings.moj && A2.state().holdings.moj.baseline && got.length === g0, 'the next tick reads it again at once as a baseline, with no notification');
  fs.rmSync(dir2, { recursive: true, force: true });
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('\nfund watch: ' + n + ' checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
