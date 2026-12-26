// The way a session reaches Altis with the PC off (2026-12-25): the page's own read of TSETMC (market/livecore.js), the quick file a phone
// sends (market/phonecore.js, market/sw.js), the engine taking it (relay-in.mjs, extend.py, check.py), the reminder (nudge.mjs), the fund
// watch from the phone's lists (fundwatch-in.mjs) and the bot's lines. No network: TSETMC, GitHub and the push service are faked, and
// every figure is WRITTEN FOR THIS TEST. Usage: node tests/market/test_phone_read.mjs   (needs python3 with numpy)
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import vm from 'node:vm'; import zlib from 'node:zlib'; import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process'; import { createRequire } from 'node:module';
import { ingest } from '../../scripts/market/engine/desk/relay-in.mjs';
import * as NU from '../../scripts/market/nudge.mjs';
import { apply } from '../../scripts/market/fundwatch-in.mjs';
import { relayRows } from '../../scripts/market/engine/ref.mjs';
const rq = createRequire(import.meta.url), L = rq('../../market/livecore.js'), P = rq('../../market/phonecore.js'), AL = rq('../../hub-telegram/altis.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };
const W = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-')), ENG = 'scripts/market/engine/desk', TOKEN = 'github_pat_' + 'A'.repeat(40);
const gz = async (t) => new Uint8Array(zlib.gzipSync(t));
const res = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });

// ---- a market of 1100 instruments; the first 300 are shares; the session is Tuesday 1405/09/24 = 20261215
const D0 = 20261214, D1 = 20261215, NOW = Date.parse('2026-12-15T10:00:00Z');   // 13:30 Tehran on D1
const code = (i) => String(50000 + i), close0 = (i) => 1000 + i, close1 = (i) => Math.round((1000 + i) * (i % 3 ? 1.02 : 0.99));
function tse(o) {
  o = Object.assign({ session: D1, trades: true, absent: [299], down: false, move: 1 }, o || {});
  const seen = [];
  const mw = () => ({ marketwatch: Array.from({ length: 1100 }, (_, i) => i).filter((i) => !o.absent.includes(i)).map((i) => ({ insCode: code(i), lva: 'ن' + i, lvc: 'نماد ' + i, csv: '27 ', py: close0(i) * o.move, pcl: close1(i), pdv: close1(i) + 1, pf: close0(i), pmx: close1(i) + 5, pmn: close0(i) - 5,
    qtj: o.trades ? 1000 : 0, qtc: o.trades ? 2e10 + i : 0, ztt: o.trades ? 50 : 0, pMax: close0(i) * 1.05, pMin: close0(i) * 0.95, ztd: 1e6, hEven: 122959, blDs: [{ n: 1, pmd: close1(i), qmd: 10, pmo: close1(i) + 2, qmo: 5, rid: 9 }, { n: 2, pmd: 0, qmd: 0, pmo: 0, qmo: 0 }] })) });
  const ix = (ids) => ({ indexB1: ids.map((id) => ({ insCode: id, lVal30: 'شاخص', xDrNivJIdx004: 3100000, indexChange: 1000, xVarIdxJRfV: 0.03, xPhNivJIdx004: 3100001, xPbNivJIdx004: 3090000, hEven: 123000 })) });
  return { seen, fetch: async (url, init) => {
    const u = new URL(url); assert.equal(u.hostname, 'cdn.tsetmc.com'); seen.push(u.pathname); if (o.down) throw new TypeError('Load failed'); const p = u.pathname;
    if (/GetMarketOverview/.test(p)) return res(200, { marketOverview: { marketActivityDEven: o.session, marketActivityHEven: 123000, marketStateTitle: 'بسته', marketActivityZTotTran: o.trades ? 9000 : 0, marketActivityQTotCap: 1e13, marketValue: 1e16 } });
    if (/GetIndexB1LastAll\/All\/1/.test(p)) return res(200, ix(['32097828799138957', '67130298613737946'])); if (/GetIndexB1LastAll\/All\/2/.test(p)) return res(200, ix(['43685683301327984']));
    if (/GetIndexB1LastDay/.test(p)) return res(200, { indexB1: [{ dEven: D1, hEven: 90000, xDrNivJIdx004: 3099000 }, { dEven: D1, hEven: 100000, xDrNivJIdx004: 3100000 }] });
    if (/GetMarketWatch/.test(p)) return res(200, mw());
    if (/GetClientTypeAll/.test(p)) return res(200, { clientTypeAllDto: Array.from({ length: 1000 }, (_, i) => ({ insCode: code(i), buy_CountI: 30, sell_CountI: 25, buy_I_Volume: 700, sell_I_Volume: 500, buy_CountN: 1, sell_CountN: 1, buy_N_Volume: 300, sell_N_Volume: 500 })) });
    if (/GetInstrumentOptionMarketWatch/.test(p)) return res(200, { instrumentOptMarketWatch: [{ uaInsCode: code(0), strikePrice: 900, endDate: '20270120', insCode_C: '9' }] });
    const m = /GetClosingPriceInfo\/(\d+)/.exec(p); if (m) { const i = +m[1] - 50000; return res(200, { closingPriceInfo: i === 299 ? { finalLastDate: o.session, priceFirst: close0(i), priceMax: close1(i) + 5, priceMin: close0(i) - 5, pClosing: close1(i), pDrCotVal: close1(i), priceYesterday: close0(i), qTotTran5J: 1000, qTotCap: 2e10, zTotTran: 50 } : { finalLastDate: 20261201, zTotTran: 0 } }); }
    const s = /GetInstrumentShareHolderLast\/(\d+)/.exec(p); if (s) return res(200, { shareHolder: [{ shareHolderName: 'صندوق س.اهرمی کاریزما-س', cIsin: 'IR' + s[1], numberOfShares: 200, perOfShares: 2.5, change: 1, changeAmount: 0, dEven: 0, shareHolderID: 7 }] });
    return res(404, {});
  } };
}
function github(files) {
  const store = Object.assign({}, files || {}), calls = [];
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
  return { store, calls, fetch: async (url, init) => {
    const u = new URL(url), m = (init && init.method) || 'GET', p = u.pathname.replace('/repos/amir6990/Signal/', ''); calls.push({ m, p, auth: init && init.headers && init.headers.Authorization, body: init && init.body ? JSON.parse(init.body) : null });
    if (m === 'GET' && p === 'contents/codes.json') return res(200, { last: D0, codes: store.codes });
    if (m === 'GET' && p === 'contents/relay') return res(200, []);
    if (m === 'GET' && store[p]) return res(200, { sha: 'x', content: b64(store[p]) });
    if (m === 'PUT') { if (/phone\//.test(p)) store[p] = JSON.parse(Buffer.from(JSON.parse(init.body).content, 'base64')); else store[p] = JSON.parse(init.body).content; return res(201, {}); }
    if (m === 'POST' && /dispatches$/.test(p)) return res(204, {});
    return res(404, {});
  } };
}
const both = (a, b) => (u, i) => (new URL(u).hostname === 'api.github.com' ? b.fetch(u, i) : a.fetch(u, i));

// ---- 1. the page's own read over the published files
const K = ['ins', 's', 'n', 'ind', 'mk', 'p', 'c', 'v', 'vol', 'tr', 'mcap', 'm1', 'a20', 'a50', 'v20', 'hi20', 'lo20', 'ni', 'bic', 'sic', 'biv', 'siv', 'net', 'pw', 'q', 'qv', 'up', 'lo', 'td', 'cl', 'b19', 'av20', 'av50', 'n19', 'n20', 'n50', 'nv20', 'nh20', 'nl20'];
const all = (date) => ({ builtAt: 'b', asOf: { date }, date, k: K, r: Array.from({ length: 300 }, (_, i) => [code(i), 'ن' + i, 'نماد ' + i, 'صنعت ' + (i % 10), i % 2 ? 'بورس' : 'فرابورس', close0(i), 0.01, 1e10, 1000, 40, 1e9, 0.1, 1, 1, 5e9, 1200, 900, null, null, null, null, null, i % 5 ? 1e6 : null, 1.2, 0, 0, null, null, 1, close0(i), 1.08, 990 + i, 980 + i, 1.1, 995 + i, 985 + i, 6e9, 1250, 910]) });
const dash = (date, more) => Object.assign({ builtAt: 'a', asOf: { date, jdate: date === D0 ? '1405/09/23' : '1405/09/24', time: '12:30', open: false, read: '2026-12-14T09:30:00Z' }, idx: [{ id: '32097828799138957', name: 'شاخص کل', val: 3000000, ytd: 0.5, m3: 0.2, spark: Array.from({ length: 60 }, (_, i) => 2400000 + i * 10169) }], market: {}, breadth: { hist: [[20261213, 1, 2, 3], [date, 4, 5, 9]] }, sectors: [{ name: 'صنعت 1', cs: '27' }], top: { inflow: [{ s: 'ن1' }], power: [{ s: 'ن2', p: 1 }] }, sp: { ن1: [1, 2, 3] }, notes: ['قدیمی'], coverage: { shares: 300 } }, more || {});
let T = tse(), R = await L.read({ fetch: T.fetch, now: () => NOW }), X = L.fromRaw(R.raw);
ok(T.seen.length === 11 && R.opt === null, 'one read of the page is 11 requests to TSETMC (the option watch only when it is sent)');
ok(JSON.stringify(L.stateOf(X, NOW)) === JSON.stringify({ session: D1, traded: 1099, closed: true, today: true }) && !L.stateOf(X, Date.parse('2026-12-15T08:00:00Z')).closed, 'a session is over from 13:00 Tehran');
let O = L.overlay(dash(D0), all(D0), X); const col = (o, i, k) => o.all.r[i][K.indexOf(k)];
ok(O.how === 'next' && O.dash.asOf.date === D1 && O.dash.asOf.jdate === '1405/09/24' && O.dash.asOf.time === '12:30' && O.dash.asOf.device === 1, 'the next session over the published one: date and hour of the read');
ok(col(O, 1, 'p') === close1(1) + 1 && col(O, 1, 'c') === L.r4((close1(1) + 1) / close0(1) - 1) && col(O, 1, 'm1') === L.r4(1.1 * (close1(1) + 1) / close0(1) - 1) && col(O, 1, 'v20') === 6e9 && col(O, 1, 'ni') === 0.2, 'price, day change, month change (the next-session factor), 20-session value and individual net from the read');
ok(O.traded === 299 && O.dash.breadth.n === 299 && O.dash.breadth.up === 199 && O.dash.breadth.down === 100 && O.dash.breadth.hist.length === 3 && O.dash.market.shares.n === 299 && O.dash.crowd.buyers === 299 * 30, 'counts, totals and buyers are of the read; a name missing from the watch is not counted as traded');
ok(O.dash.idx[0].val === 3100000 && O.dash.idx[0].ytd === L.r4(3100000 / 2000000 - 1) && O.dash.idx[0].spark.length === 60 && O.dash.idx[0].day.length === 2 && O.dash.top.inflow[0].s === 'ن1' && O.dash.sp['ن1'].join() === '1,2,3,' + (close1(1) + 1), 'indices, their returns and lines follow the read; the settled money lists stay');
O = L.overlay(dash(D1), all(D1), X); ok(O.how === 'same' && col(O, 1, 'm1') === L.r4(1.08 * (close1(1) + 1) / close0(1) - 1) && O.dash.breadth.hist.length === 2, 'the same session read again replaces its own figures');
O = L.overlay(dash(D0), all(D0), L.fromRaw((await L.read({ fetch: tse({ move: 1.03 }).fetch, now: () => NOW })).raw)); ok(O.how === 'gap' && col(O, 1, 'm1') === null && col(O, 1, 'a20') === null && O.dash.idx[0].w1 === null && /جا|جلسه هنوز به سامانه نرسیده/.test(O.dash.notes.join()), 'a missing session in between: month change and averages are left empty and the page says so');
ok(L.overlay(dash(D0), all(D0), L.fromRaw((await L.read({ fetch: tse({ trades: false }).fetch, now: () => NOW })).raw)).why === 'no trades' && L.overlay(dash(20261216), all(20261216), X).why === 'older', 'no trades, or an older session, never replaces the published page');
T = tse({ down: true }); await assert.rejects(L.read({ fetch: T.fetch, now: () => NOW }), (e) => e.code === 'unreachable'); ok(T.seen.length === 2, 'TSETMC out of reach (VPN on): known after the first request and one retry, nothing else is asked');

// ---- 2. the quick file a phone sends, and the engine taking it
const CODES = Array.from({ length: 300 }, (_, i) => code(i)).concat(['70001']);             // 299 is not in the watch but traded; 70001 did not trade
let G = github({ codes: CODES }); T = tse();
let s = await P.session({ fetch: both(T, G), token: TOKEN, now: () => NOW, quick: true, gzip: gz, app: 'altis-push' });
ok(s.code === 'sent' && s.name === 'relayw-20261215-20261215T100000.json.gz' && s.engineStarted && s.engineLast === D0 && /۱۴۰۵\/۰۹\/۲۴/.test(s.text), 'the phone sends relayw-<session>-<time>.json.gz and starts the engine');
const B = JSON.parse(zlib.gunzipSync(Buffer.from(G.store['contents/relay/' + s.name], 'base64')));
ok(B.kind === 'watch' && B.session === D1 && B.px[code(299)][0][4] === close1(299) && B.idle.join() === '70001' && !Object.keys(B.fail).length && B.opt.rows.length === 1 && B.index[0].join() === '20261215,3100000', 'names the watch leaves out are asked for one by one: traded ones get a row, the others are listed as idle');
ok(!JSON.stringify(B).includes('rid') && !JSON.stringify(B).includes(TOKEN) && G.calls.every((c) => c.auth === 'Bearer ' + TOKEN) && G.calls.filter((c) => c.m === 'POST')[0].p === 'actions/workflows/market-engine.yml/dispatches', 'only the fields the cloud reads are sent, and the token goes only to api.github.com');
const DATES = Array.from({ length: 22 }, (_, i) => 20261123 + i).filter((d) => d <= 20261130).concat([20261201, 20261202, 20261205, 20261206, 20261207, 20261208, 20261209, 20261212, 20261213, D0]);
execFileSync('python3', ['-I', '-c', `
import numpy as np, sys
codes = np.array(sys.argv[2].split(','), dtype=object); dates = np.array([int(x) for x in sys.argv[3].split(',')], dtype=np.int64)
T, N = len(dates), len(codes); c = np.tile(np.array([1000 + i for i in range(N)], np.float32), (T, 1))
np.savez_compressed(sys.argv[1], dates=dates, codes=codes, ret=np.zeros((T, N), np.float32), close=c, op=c, hi=c + 5, lo=c - 5, val=np.full((T, N), 1e7, np.float32))
`, path.join(W, 'panel.npz'), CODES.join(','), DATES.join(',')]);
const st = JSON.parse(execFileSync('python3', ['-I', ENG + '/run/state.py', path.join(W, 'panel.npz')], { encoding: 'utf8' }));
const rec = () => { const d = fs.mkdtempSync(path.join(W, 'rec-')); fs.writeFileSync(d + '/fetch-report.json', JSON.stringify({ session: null, stopped: 'no market overview', asked: 301, ok: 0, failed: 0 })); return d; };
const check = (d) => { execFileSync('python3', ['-I', ENG + '/run/extend.py', path.join(W, 'panel.npz'), d + '/px', d + '/new.npz']); const r = spawnSync('python3', ['-I', ENG + '/check.py', 'data', path.join(W, 'panel.npz'), d + '/new.npz', d + '/fetch-report.json'], { encoding: 'utf8', env: Object.assign({}, process.env, { CHECK_NOW: '202612151330' }) }); return JSON.parse(r.stdout.trim().split('\n').pop()); };
let d = rec(), r = ingest(st, d, B, s.name, NOW), c = check(d);
ok(r.used && r.report.failed === 0 && r.report.ok === 301 && r.report.latestRowDates[D1] === 300 && c.ok && c.new.join() === String(D1), 'relay-in.mjs, extend.py and check.py accept it: 300 names traded, one idle, none failed');
r = ingest(Object.assign({}, st, { close: Object.fromEntries(CODES.map((x, i) => [x, (1000 + i) * 0.97])) }), rec(), B, s.name, NOW);
ok(!r.used && /missing in between/.test(r.why), 'a quick file that does not continue the engine\'s last session is refused, never stitched over a hole');
const B2 = JSON.parse(JSON.stringify(B)); B2.idle = []; for (let i = 0; i < 40; i++) { B2.live.mw.marketwatch.splice(0, 1); } d = rec(); r = ingest(st, d, B2, s.name, NOW); c = check(d);
ok(r.used && r.report.failed === 41 && !c.ok && c.code === 'fetch', 'names that were neither in the watch nor answered count as failed, and check.py then publishes nothing');
ok(relayRows(B, 'tedpix', NOW, [[D0, 3000000]]).length === 1 && relayRows(B, 'tedpix', NOW, [[D0, 300000]]).length === 0, 'its total index is used only when it is near the last stored one');
execFileSync('python3', ['-I', ENG + '/run/hist.py', path.join(W, 'panel.npz'), path.join(W, 'hist.json.gz'), '10']); const H = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(W, 'hist.json.gz'))));
ok(H.last === D0 && H.px[code(1)].length === 10 && H.px[code(1)][9].slice(0, 3).join() === D0 + ',1001,1001', 'hist.py writes the panel\'s last sessions for the home page and the option record');

// ---- 3. every other outcome has its own code; nothing is sent
const go = (over, o) => { G = github({ codes: CODES }); return P.session(Object.assign({ fetch: both(tse(over), G), token: TOKEN, now: () => NOW, gzip: gz }, o || {})); };
s = await go({}, { last: D1 }); ok(s.code === 'dup' && !G.calls.length, 'a session already sent is not sent again');
s = await go({}, { now: () => Date.parse('2026-12-15T08:00:00Z') }); ok(s.code === 'open' && !G.calls.length, 'nothing is sent while the session is open');
s = await go({ down: true }); ok(s.code === 'unreachable' && /VPN/.test(s.text) && !G.calls.length, 'TSETMC out of reach: said plainly, with the VPN hint');
s = await go({}, { token: '' }); ok(s.code === 'notoken' && !G.calls.length, 'without a token nothing is sent');
s = await go({ trades: false }); ok(s.code === 'notrade' && G.store['contents/phone/closed.json'].day === D1 && G.calls.every((x) => !/relay/.test(x.p)), 'a weekday without any trade after the close is marked as a holiday, and no market file is sent');
s = await go({ trades: false }, { now: () => Date.parse('2026-12-15T04:00:00Z') }); ok(s.code === 'notrade' && !G.calls.length, 'before the session opens the same answer marks nothing');
ok(!P.gapBefore(20261214, 20261215) && !P.gapBefore(20261216, 20261219) && P.gapBefore(20261214, 20261216) && !P.gapBefore(20261215, 20261215), 'a missing session is seen across weekdays, and a weekend is not one');

// ---- 4. the service worker, woken by a push with the page closed
async function wake(over, box0) {
  const box = Object.assign({ token: TOKEN }, box0 || {}), shown = [], handlers = {}, gh = github({ codes: CODES }), T2 = tse(over), waits = [];
  const net = async (u, i) => { if (/^\.\.?\/|^data\//.test(u)) return res(200, /fundwatch/.test(u) ? { holdings: { ahrom: { rows: [{ s: 'ن1' }] } } } : all(D1)); return both(T2, gh)(u, i); };
  const RealDate = Date; class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW + Math.round(performance.now() - t0); } } const t0 = performance.now();
  const self = { addEventListener: (k, f) => { handlers[k] = f; }, registration: { showNotification: async (t, o) => { shown.push(Object.assign({ t }, o)); } }, clients: {}, location: { origin: 'https://x' } };
  const ctx = vm.createContext({ self, console, setTimeout, clearTimeout, Promise, Date: FakeDate, URL, AbortController, TextEncoder, btoa, atob, fetch: net, caches: {}, Blob, Response, CompressionStream, indexedDB: {}, Uint8Array });
  ctx.importScripts = (...f) => f.forEach((x) => { vm.runInContext(fs.readFileSync(path.join('market', x.split('?')[0]), 'utf8').replace(/\}\)\(typeof window !== 'undefined' \? window : this\);\s*$/, '})(self);'), ctx); if (/phonecore/.test(x)) { self.AltisPhone.box.get = async (k) => box[k]; self.AltisPhone.box.set = async (k, v) => { box[k] = v; }; } });
  vm.runInContext(fs.readFileSync('market/sw.js', 'utf8'), ctx); handlers.push({ waitUntil: (p) => waits.push(p) }); await Promise.all(waits); return { box, shown, gh };
}
let w = await wake();
ok(w.shown.length === 1 && /رسید/.test(w.shown[0].t) && w.box.last.session === D1 && w.box.push.code === 'sent' && Object.keys(w.gh.store).some((k) => /relay\/relayw-20261215-/.test(k)), 'a push with the page closed: the session is read, sent, and one notification says so');
ok(Object.keys(w.gh.store).some((k) => /relay\/funds-20261215-/.test(k)) && w.box.fundsAt && w.gh.calls.some((x) => x.p === 'actions/workflows/fund-watch.yml/dispatches'), 'with time left, the shareholder lists for the fund watch follow');
w = await wake({ down: true }); ok(w.shown.length === 1 && /نرسیده/.test(w.shown[0].t) && /VPN/.test(w.shown[0].body) && /Altis را باز کنید/.test(w.shown[0].body) && !w.gh.calls.length, 'TSETMC out of reach: the notification says the data did not arrive and what to do');
w = await wake({}, { token: undefined }); ok(w.shown.length === 1 && /توکن/.test(w.shown[0].body), 'without a token the notification says so');

// ---- 5. the reminder job
const SECRET = '123456789:' + 'k'.repeat(35), v = NU.vapid(SECRET), pub = Buffer.from(v.pub, 'base64url');
ok(pub.length === 65 && pub[0] === 4 && NU.vapid(SECRET).pub === v.pub && NU.vapid(SECRET + 'x').pub !== v.pub, 'the push key is always the same for the same secret');
const hd = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(NU.authHeader(v, 'https://web.push.apple.com/QX', NOW)), jwt = JSON.parse(Buffer.from(hd[2], 'base64url'));
ok(jwt.aud === 'https://web.push.apple.com' && jwt.exp * 1000 > NOW && jwt.exp * 1000 < NOW + 24 * 36e5 && crypto.verify('sha256', Buffer.from(hd[1] + '.' + hd[2]), { key: crypto.createPublicKey(v.key), dsaEncoding: 'ieee-p1363' }, Buffer.from(hd[3], 'base64url')), 'the signature is valid ES256 for the published key, for that push service, for less than a day');
ok(NU.decide(NOW, D0).send && NU.decide(NOW, D1).why === 'arrived' && NU.decide(Date.parse('2026-12-15T09:00:00Z'), D0).why === 'before-close' && NU.decide(Date.parse('2026-12-17T10:00:00Z'), D0).why === 'weekend' && NU.decide(NOW, D0, false, D1).why === 'holiday' && NU.decide(Date.parse('2026-12-18T10:00:00Z'), D1, true).send, 'a reminder goes out only on a trading day after the close while the session is missing; a test always goes');
ok(NU.arrived(['relayw-20261215-20261215T100000.json.gz', 'relay-20261214-x', 'optback-20261222-1'], '2026-12-13', 20261212) === D1, 'what has arrived is read from the file names, the desk and the page');
G = github({ 'contents/phone/subs.json': { v: 1, subs: [{ endpoint: 'https://web.push.apple.com/A' }, { endpoint: 'https://web.push.apple.com/GONE' }, { endpoint: 'https://evil.example/x' }] } });
const sent = [], ghf = async (m, p, body) => G.fetch('https://api.github.com/repos/amir6990/Signal/' + p, { method: m, body: body && JSON.stringify(body) });
let o = await NU.run({ gh: ghf, fetchFn: async (u, i) => { sent.push([u, i]); return res(/GONE/.test(u) ? 410 : 201, {}); }, nowMs: NOW, secret: SECRET, names: [], desk: { deskAsOf: '2026-12-14' }, prev: null });
ok(sent.length === 2 && sent[0][1].method === 'POST' && sent[0][1].body === undefined && o.last.sent === 1 && o.devices === 1 && G.store['contents/phone/subs.json'].subs[0].endpoint.endsWith('/A') && o.day.why === 'missing' && !o.day.arrived, 'an empty push to known push services only; a device that is gone is removed; the status says the session is missing');
ok(!JSON.stringify(o).includes(SECRET) && !JSON.stringify(o).includes('push.apple.com') && o.key === v.pub, 'the published status holds the public key, no secret and no device address');

// ---- 6. the fund watch from the phone's lists
const seed = { targets: [{ id: 'ahrom', label: 'اهرم', title: 'اهرم', all: ['اهرمی', 'کاریزما'], not: [] }] };
const fpub = { v: 1, at: '2026-12-14T10:00:00Z', holdings: { ahrom: { asOf: D0, at: '2026-12-14T10:00:00Z', baseline: true, rows: [{ cIsin: 'IR' + code(1), s: 'ن1', n: 'نماد 1', shares: 100, pct: 1.2 }] } }, events: [], reports: {}, status: { lastOk: '2026-12-14T10:00:00Z' } };
G = github({}); const fr = await P.funds({ fetch: both(tse(), G), token: TOKEN, now: () => NOW, gzip: gz, names: P.fundNames(fpub, all(D1)), session: D1 });
const FB = JSON.parse(zlib.gunzipSync(Buffer.from(G.store[Object.keys(G.store).find((k) => /funds-/.test(k))], 'base64')));
let fo = await apply(fpub, seed, FB, NOW + 6e4);
ok(fr.code === 'sent' && fr.ok === 1 && fo.events === 1 && fo.out.events[0].kind === 'add' && fo.out.events[0].prev === 100 && fo.out.events[0].shares === 200 && fo.out.holdings.ahrom.rows[0].pct === 2.5 && fo.out.src === 'phone', 'a rise in a holding seen by the phone becomes one buy event');
ok((await apply(fo.out, seed, FB, NOW + 6e4)).why.startsWith('the published file is newer') && (await apply(fpub, seed, Object.assign({}, FB, { sh: {} }), NOW)).why, 'the same lists are not compared twice, and unread lists never look like sales');

// ---- 7. what the bot says
const F = { src: { desk: { dataThrough: '1405/09/23' } } }, Pj = { key: 'k', devices: 1, day: { date: D1, why: 'missing', arrived: false, at: '2026-12-15T12:40:00Z' }, last: { at: '2026-12-15T12:40:00Z', sent: 1, failed: 0 } }, later = Date.parse('2026-12-15T13:10:00Z');
ok(AL.phoneMissed({ F, P: Pj }, later) && !AL.phoneMissed({ F, P: Pj }, Date.parse('2026-12-15T12:50:00Z')) && !AL.phoneMissed({ F: { src: { desk: { dataThrough: '1405/09/24' } } }, P: Pj }, later) && /نرسیده بود/.test(AL.phoneLine(Pj, later)), 'three reminders without the session: the bot says it was missed, once the last one has had its time');
ok(/روشن نیست/.test(AL.phoneLine({ key: 'k', devices: 0 }, later)) && /رسیده است/.test(AL.phoneLine(Object.assign({}, Pj, { day: Object.assign({}, Pj.day, { arrived: true }) }), later)) && AL.phoneLine(null, later) === null, 'the status line tells a reminder that is off from a session that arrived');
console.log('\nphone read: ' + n + ' checks passed');
