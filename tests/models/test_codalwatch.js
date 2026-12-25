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
ok(L.core === 5, 'all five from holdings and the desk');
// the market list's companies come after, without duplicates; core stays the holdings + desk count
const LF = W.watchList(desk, ['فملی'], F);
ok(JSON.stringify(LF) === JSON.stringify(['فملی', 'ف1', 'ب1', 'ب2', 'ص1', 'خودرو']) && LF.core === 5, 'market-list companies appended: ' + JSON.stringify(LF));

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
// a market-list company never pushes back a holding: core old before a never-read market company
const PF = W.plan(LF, data, F, now);
ok(PF.map(r => r.sym + ':' + r.why).join(' ') === 'فملی:new ب1:none ص1:old ب2:old خودرو:none', 'core first: ' + PF.map(r => r.sym + ':' + r.why).join(' '));
// status file: counts and newest letter, no holdings list, no token
const SS = W.status({ reach: 'ok', lastOk: now, lastTry: now, pubAt: now, read: 7 }, { at: now, data: { 'فملی': { at: now, eps: { ok: true, ttm: 1200 }, letters: [{ t: '1405/09/23 12:00:00' }, { t: '1405/09/20 10:00:00' }] }, 'خودرو': { at: now, eps: null, letters: [{ t: '1405/09/22 09:00:00' }] } } }, now, '1.1.50');
ok(SS.symbols === 2 && SS.letters === 3 && SS.withEps === 1 && SS.newestLetter === '1405/09/23 12:00:00' && SS.app === '1.1.50' && SS.reach === 'ok' && SS.lastOk === new Date(now).toISOString(), 'status: ' + JSON.stringify(SS));
ok(!/فملی|خودرو|token/.test(JSON.stringify(SS)), 'status names no symbol and no token');

// prune: 12 letters a symbol; a symbol off the list for over 60 days is dropped, a 20-day one kept
const many = Array.from({ length: 20 }, (_, i) => ({ tn: i }));
const S = { cv: 'codal1', at: now, data: { 'فملی': { at: now, letters: many }, 'قدیمی': { at: now - 61 * 24 * H, letters: [] }, 'تازه': { at: now - 20 * 24 * H, letters: [] } } };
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
  let beats = [];
  Hub.dataSync = { served: () => false, cfg: () => ({ token: 'ghp_x' }), putFile: (path, text, msg) => { beats.push({ path, j: JSON.parse(text), msg }); return Promise.resolve({}); }, publish: (names) => { pubs++; ok(JSON.stringify(names) === '["codal"]', 'publishes codal.json only'); return Promise.resolve({}); } };
  const realNow = Date.now; Date.now = () => Date.parse('2026-12-14T06:00:00Z') + (realNow() - T0); const T0 = realNow();
  Hub.news = { fetchAll: () => Promise.resolve({ ok: 8, total: 14 }) };
  Hub.data = { web: () => Promise.resolve({ Letters: [] }) };
  let st = await W.tick(true);
  ok(st.reach === 'ok' && gets.length === 5 && pubs === 1 && st.newsOk === '8 از 14', 'reachable: 5 read, 1 publish, news read: ' + JSON.stringify({ gets, pubs, news: st.newsOk }));
  ok(mem['hub.codal.v1'].data['فملی'].letters.length === 12, 'store pruned after the cycle');
  ok(st.next - Date.now() > 5 * 6e4, 'next cycle scheduled');
  ok(beats.length === 1 && beats[0].path === 'hub/data/codal-status.json' && beats[0].j.symbols === 5 && beats[0].j.reach === 'ok' && /status/.test(beats[0].msg), 'status published once: ' + JSON.stringify(beats[0] && beats[0].j));
  gets = []; st = await W.tick(true);
  ok(gets.length === 0 && pubs === 1 && beats.length === 1, 'second cycle: nothing due, nothing published, status not repeated within 2 h');
  // unreachable (a VPN or no internet): nothing read, retry in 15 minutes, reason stated
  Hub.data.web = () => Promise.reject(new Error('net::ERR_NAME_NOT_RESOLVED'));
  st = await W.tick(true);
  ok(st.reach === 'no' && /IP ایران/.test(st.why) && Math.abs(st.next - Date.now() - 15 * 6e4) < 5000, 'unreachable → retry in 15 min');
  // no token: read but not published, and the reason kept
  Hub.data.web = () => Promise.resolve({ Letters: [{ Symbol: 'ب1', Title: 'اطلاعیه تازه', TracingNo: 999 }] });
  Hub.dataSync.cfg = () => ({ token: '' });
  st = await W.tick(true);
  ok(gets.length === 1 && gets[0] === 'ب1' && pubs === 1 && /توکن/.test(st.pubWhy), 'new letter read; no token → not published, reason kept');
  // Altis reads Codal (its status file is fresh): a scheduled cycle asks Codal nothing; «now» still does; a stale status does not count
  let asked = 0; Hub.data.web = () => { asked++; return Promise.resolve({ Letters: [] }); };
  Hub.desktop = { ui: true }; let stat = { by: 'app', at: new Date(Date.now() - 3 * H).toISOString() };
  global.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve(stat) });
  st = await W.tick(false); ok(asked === 0 && st.by === 'altis' && st.reach === 'ok', 'Altis reads: Finance Hub stands back');
  st = await W.tick(true); ok(asked === 1 && !st.by, 'the button still reads');
  stat = { by: 'app', at: new Date(Date.now() - 30 * H).toISOString() }; st = await W.tick(false); ok(asked === 2, 'a status older than 26 hours: Finance Hub reads itself');
  // HTTP 429: nothing for an hour
  Hub.data.web = () => { asked++; return Promise.reject(new Error('HTTP 429')); };
  st = await W.tick(false); ok(st.reach === 'no' && st.next - Date.now() > 59 * 6e4, '429 → the next cycle in an hour');
  asked = 0; st = await W.tick(false); ok(asked === 0 && /429/.test(st.why), 'during that hour nothing is sent');
  delete Hub.desktop;
  // switched off: a scheduled cycle does nothing
  W.setOn(false); gets = []; st = await W.tick(false);
  ok(gets.length === 0 && st.on === false, 'switched off');
  console.log('codalwatch: ' + n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
