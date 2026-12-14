// Codal watch (hub/js/core/codalwatch.js): market list parsing, which symbols matter, which are read each cycle, pruning, schedule,
// and one full cycle against a fake Codal (reachable and unreachable).
const assert = require('assert');
global.Hub = {};
const W = require('../../hub/js/core/codalwatch.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// parseFeed: Persian digits, Arabic yeh/kaf, relative URL, rows without symbol dropped; unknown shape refused
const F = W.parseFeed({ Total: 3, Letters: [
  { Symbol: 'فملي', Title: 'اطلاعات و صورت‌های مالی میاندوره‌ای ۶ ماهه', PublishDateTime: '۱۴۰۵/۰۹/۲۳ ۱۲:۰۰:۰۰', Url: '/Reports/Decision.aspx?LetterSerial=abc', LetterCode: 'ن-۱۰', TracingNo: 111 },
  { Symbol: 'خودرو', Title: 'گزارش فعالیت ماهانه', PublishDateTime: '1405/09/23 11:00:00', Url: 'https://codal.ir/x', LetterCode: 'ن-۳۰', TracingNo: 112 },
  { Symbol: '', Title: 'بدون نماد', TracingNo: 113 }] });
ok(F.length === 2, 'rows without a symbol dropped');
ok(F[0].sym === 'فملی' && F[0].t === '1405/09/23 12:00:00' && F[0].url === 'https://codal.ir/Reports/Decision.aspx?LetterSerial=abc', 'normalised symbol, digits, absolute url');
assert.throws(() => W.parseFeed({ foo: 1 }), /قالب/); n++;

// watchList: holdings first, then sell-queue warnings, buys by rank, buy-queue items; no duplicates; alloc skipped
const desk = { items: [{ kind: 'buy', sym: 'ب2', rank: 2 }, { kind: 'buy', sym: 'ب1', rank: 1 }, { kind: 'bq', sym: 'ص1' }, { kind: 'sq', sym: 'ف1' }, { kind: 'alloc', sym: 'صندوق' }, { kind: 'buy', sym: 'فملي', rank: 3 }] };
const L = W.watchList(desk, ['فملی']);
ok(JSON.stringify(L) === JSON.stringify(['فملی', 'ف1', 'ب1', 'ب2', 'ص1']), 'order and de-duplication: ' + JSON.stringify(L));

// plan: new letter first, then never read, then oldest past 12 h; fresh records skipped; capped per cycle
const now = Date.parse('2026-12-14T10:00:00Z'), H = 36e5;
const data = {
  'فملی': { at: now - H, letters: [{ tn: 100 }] },                      // fresh, but the market list has letter 111 → new
  'ف1': { at: now - H, letters: [{ tn: 5 }] },                           // fresh, nothing new → skipped
  'ب2': { at: now - 20 * H, letters: [] },                               // old
  'ص1': { at: now - 30 * H, letters: [] } };                             // older
const P = W.plan(L, data, F, now);
ok(P.map(r => r.sym + ':' + r.why).join(' ') === 'فملی:new ب1:none ص1:old ب2:old', 'plan order: ' + P.map(r => r.sym + ':' + r.why).join(' '));
ok(W.plan(L, data, F, now, Object.assign({}, W.CFG, { perCycle: 2 })).length === 2, 'capped per cycle');
ok(W.plan(L, data, null, now).every(r => r.why !== 'new'), 'no market list: no «new», the rest still planned');

// prune: 12 letters a symbol; a symbol off the list for over 14 days is dropped, a recent one kept
const many = Array.from({ length: 20 }, (_, i) => ({ tn: i }));
const S = { cv: 'codal1', at: now, data: { 'فملی': { at: now, letters: many }, 'قدیمی': { at: now - 20 * 24 * H, letters: [] }, 'تازه': { at: now - 2 * 24 * H, letters: [] } } };
const R = W.prune(S, ['فملی'], now);
ok(R.S.data['فملی'].letters.length === 12 && !R.S.data['قدیمی'] && R.S.data['تازه'] && R.dropped === 1, 'prune');
ok(S.data['فملی'].letters.length === 20, 'prune does not change its input');

// schedule: every 10 min by day (Tehran), hourly at night, 15 min after a failure
ok(W.nextDelay(true, Date.parse('2026-12-14T06:00:00Z')) === 10 * 6e4, '09:30 Tehran → 10 min');
ok(W.nextDelay(true, Date.parse('2026-12-14T00:00:00Z')) === 60 * 6e4, '03:30 Tehran → hourly');
ok(W.nextDelay(false, Date.parse('2026-12-14T06:00:00Z')) === 15 * 6e4, 'failure → 15 min');

// one full cycle with a fake store, Codal and GitHub
(async () => {
  const mem = {}; let pubs = 0, gets = [];
  Hub.util = { store: { get: (k, d) => (k in mem ? JSON.parse(JSON.stringify(mem[k])) : d), set: (k, v) => { mem[k] = JSON.parse(JSON.stringify(v)); } } };
  W.CFG.gap = 1;
  mem['hub.actiondesk.v1'] = desk;
  Hub.portfolio = { holdings: () => ({ rows: [{ sym: 'فملی' }] }) };
  Hub.codal = { KEY: 'hub.codal.v1', get: (sym) => { gets.push(sym); const C = mem['hub.codal.v1'] || { cv: 'codal1', at: 0, data: {} }; C.data[sym] = { at: Date.now(), letters: many }; C.at = Date.now(); mem['hub.codal.v1'] = C; return Promise.resolve(C.data[sym]); } };
  Hub.dataSync = { served: () => false, cfg: () => ({ token: 'ghp_x' }), publish: (names) => { pubs++; ok(JSON.stringify(names) === '["codal"]', 'publishes codal.json only'); return Promise.resolve({}); } };
  Hub.news = { fetchAll: () => Promise.resolve({ ok: 8, total: 14 }) };
  Hub.data = { web: () => Promise.resolve({ Letters: [] }) };
  let st = await W.tick(true);
  ok(st.reach === 'ok' && gets.length === 5 && pubs === 1 && st.newsOk === '8 از 14', 'reachable: 5 read, 1 publish, news read: ' + JSON.stringify({ gets, pubs, news: st.newsOk }));
  ok(mem['hub.codal.v1'].data['فملی'].letters.length === 12, 'store pruned after the cycle');
  ok(st.next - Date.now() > 5 * 6e4, 'next cycle scheduled');
  gets = []; st = await W.tick(true);
  ok(gets.length === 0 && pubs === 1, 'second cycle: nothing due, nothing published');
  // unreachable (a VPN or no internet): nothing read, retry in 15 minutes, reason stated
  Hub.data.web = () => Promise.reject(new Error('net::ERR_NAME_NOT_RESOLVED'));
  st = await W.tick(true);
  ok(st.reach === 'no' && /IP ایران/.test(st.why) && Math.abs(st.next - Date.now() - 15 * 6e4) < 5000, 'unreachable → retry in 15 min');
  // no token: read but not published, and the reason kept
  Hub.data.web = () => Promise.resolve({ Letters: [{ Symbol: 'ب1', Title: 'اطلاعیه تازه', TracingNo: 999 }] });
  Hub.dataSync.cfg = () => ({ token: '' });
  st = await W.tick(true);
  ok(gets.length === 1 && gets[0] === 'ب1' && pubs === 1 && /توکن/.test(st.pubWhy), 'new letter read; no token → not published, reason kept');
  // switched off: a scheduled cycle does nothing
  W.setOn(false); gets = []; st = await W.tick(false);
  ok(gets.length === 0 && st.on === false, 'switched off');
  console.log('codalwatch: ' + n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
