// A buy list and the option orders made on one session are for the first session that really takes place after it. On 1405/10/05 the page
// took 10/01, an official holiday, for the session after 09/30: 157 buys and 6 option orders were hidden on the only day they were valid,
// and the same list stood among the sells. This replays that day (open session, after the close, the holiday itself, the day after) on the
// page, in the bot and in the builder. Every figure is written for this test; no network. Usage: node tests/market/test_session_gap.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm'; import { createRequire } from 'node:module';
import { calendar } from '../../scripts/market/forecast.mjs';
const rq = createRequire(import.meta.url), J = rq('../../market/jcal.js'), L = rq('../../market/livecore.js'), P = rq('../../market/phonecore.js'), AL = rq('../../hub-telegram/altis.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };
const teh = (d, h, m) => Date.UTC(Math.floor(d / 1e4), Math.floor(d / 100) % 100 - 1, d % 100, h, m || 0) - 210 * 6e4, tick = () => new Promise((r) => setTimeout(r, 15));
const S28 = 20261219, S30 = 20261221, H1 = 20261222, T5 = 20261226, T6 = 20261227;                  // 09/28 · 09/30 · 10/01 (holiday) · 10/05 · 10/06; 10/02 had no session either
const CAL = { s: [20261214, 20261215, 20261216, S28, 20261220, S30], q: [[S30, 20261225]] };

// ---- 1. the rule
const next = (cal, live, d) => J.toG(J.sessions(cal, live).next(J.gd(d)));
ok(next(null, [], S30) === H1 && next(CAL, [], S30) === T5 && next(null, [[S30, 20261225]], S30) === T5 && next(CAL, [], 20261216) === S28 && next(null, [], 20261216) === S28, 'the session after 09/30 is 10/05 once the holidays are known, from the file or from the page\'s own read; a weekend needs no evidence');
ok(next({ s: [20261214, 20261216, S28], q: [] }, [], 20261214) === 20261216 && next({ s: [20261214, 20261216], q: [] }, [], 20261216) === S28, 'a weekday missing inside the known sessions was a holiday; past them the calendar goes on');
const en = (A, open, now, C) => J.entry({ D: J.gd(S30), C: J.sessions(C === undefined ? CAL : C), A: A && J.gd(A), open, now });
ok(en(T5, true, teh(T5, 11, 54)).ok && !en(T5, false, teh(T5, 13)).ok && !en(T6, true, teh(T6, 10)).ok, 'valid during that session, not after its close, not a session later');
ok(en(S30, false, teh(H1, 14)).ok && en(S30, false, teh(T5, 11)).ok && !en(S30, false, teh(T5, 12, 31)).ok && !en(null, false, teh(T6, 10)).ok, 'when TSETMC does not answer, the clock decides the same thing');
ok(!en(T5, true, teh(T5, 11), null).ok && en(T5, true, teh(T5, 11), null).sure === false, 'without any evidence of the holiday the list stays hidden, marked as not certain');

// ---- 2. what the page's own read proves
const K = ['ins', 's', 'p', 'td', 'cl'], A = { k: K, r: Array.from({ length: 300 }, (_, i) => [String(i), 'ن' + i, 1000 + i, 1, 1000 + i]) }, D = { asOf: { date: S30 } };
const read = (date, traded, mul) => ({ ov: { 1: { date } }, mw: { k: L.MWK, r: A.r.map((r) => L.MWK.map((k) => (k === 'ins' ? r[0] : k === 'yclose' ? Math.round(r[2] * (mul || 1)) : k === 'close' ? r[2] : k === 'trades' ? (traded ? 5 : 0) : null))) } });
const js = JSON.stringify;
ok(js(L.quiet(D, A, read(T5, true), teh(T5, 11, 53))) === js([[S30, 20261225]]), 'a new session whose previous closes are the published ones: nothing took place in between');
ok(js(L.quiet(D, A, read(T5, true, 1.03), teh(T5, 11, 53))) === '[]' && js(L.quiet(D, A, read(H1, false, 1.03), teh(H1, 14))) === '[]', 'other previous closes: a session may be missing, so nothing is claimed');
ok(js(L.quiet(D, A, read(H1, false), teh(H1, 11))) === '[]' && js(L.quiet(D, A, read(H1, false), teh(H1, 14))) === js([[S30, H1]]) && js(L.quiet(D, A, read(S30, true), teh(20261225, 15))) === js([[S30, 20261225]]), 'a day without trades counts as closed only from 13:00; a later read of the same session closes the days between');
ok(P.gapBefore(S30, T5) && !P.gapBefore(S30, T5, [[S30, 20261225]]) && P.gapBefore(20261220, T5, [[S30, 20261225]]), 'the phone does not start a full read for a holiday, and still does for a missed session');

// ---- 3. the builder
const hist = { s: Object.fromEntries(Array.from({ length: 120 }, (_, i) => ['s:' + i, { d: CAL.s.filter((_, j) => (i + j) % 9) }])) }, desk = { asOf: '2026-12-21' };
const st = { code: 'no-new-session', deskAsOf: '2026-12-21', source: 'altis-relay', at: '2026-12-26T08:00:00Z', relayReadAt: '2026-12-25T12:10:35Z' };
let c = calendar({ hist, desk, status: st, prev: null });
ok(js(c) === js(CAL), 'sessions from the price history; the days TSETMC was read without a new session, up to the time of that read and not of the run');
ok(js(calendar({ hist, desk, status: { code: 'fetch', ok: false }, prev: c })) === js(c) && js(calendar({ hist: null, desk, status: null, prev: c })) === js(c), 'a failed run or a missing history keeps what was known');
ok(js(calendar({ hist, desk, status: Object.assign({}, st, { relayReadAt: '2026-12-22T07:00:00Z' }), prev: null }).q) === '[]', 'a read before the close says nothing about its own day');

// ---- 4. the page
const F = { v: 1, src: { desk: { asOf: '2026-12-21', dataThrough: '1405/09/30', forDay: 'جلسهٔ پس از ۱۴۰۵/۰۹/۳۰' } }, orders: [{ sym: 'خریدنما', kind: 'buy', horizon: 10, rank: 1, entry: { lo: 90, hi: 110, when: 'پایانی' }, act: 'خرید' }], queue: { bq: [], sq: [] }, fc: [], index: [], cells: [], models: [], noSig: [], log: [], fam: {},
  opens: [{ date: '1405/09/25', sym: 'فروش‌نما', horizon: 10 }, { date: '1405/09/30', sym: 'خریدنما', horizon: 10 }] };
const opt = (end) => ({ d: S30, k: 'CoveredCall', ua: 'U', uaS: 'پایه' + end, end: String(end), K: [900], ins: ['c'], s: ['ض' + end], S: 1000, cost: 900, mp: 0.05, days: 9, qty: 5, o: [['base', 'buy', 1000], [0, 'sell', 100]], t: ['C'], size: 1000, ml: 0, mx: 1 });
const LED = { v: 1, asOf: S30, stats: { CoveredCall: { n: 50, expiries: 5, mean: 0.05, hit: 0.7, posExp: 4, status: 'passed' } }, open: [opt(20261230), opt(T5)], settled: [], rules: {} };
async function page({ cal, live, asOf, now }) {
  const f = Object.assign({}, F, cal ? { cal } : {}), el = { innerHTML: '', contains: () => true };
  const w = { MK: { fa: String, num: String, pct: String, esc: (x) => String(x == null ? '' : x), tone: () => '', b: (x) => '<b>' + x + '</b>', toman: String, get: (x) => Promise.resolve(JSON.parse(js(x === 'optledger.json' ? LED : f))) }, MKJ: J, AltisLive: { quiet: () => live || [] }, location: { hash: '#/fc/sig' }, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} },
    document: { addEventListener() {}, getElementById: () => null, activeElement: null, hidden: false }, fetch: () => Promise.resolve({ ok: false, status: 404, json: async () => null }), Date, Promise, JSON, Math, Object, Array, String, Number, setTimeout, clearTimeout, setInterval: () => 0, isFinite, encodeURIComponent, decodeURIComponent };
  w.window = w; vm.createContext(w); for (const x of ['optstrat.js', 'verdict.js', 'forecast.js']) vm.runInContext(fs.readFileSync('market/' + x, 'utf8'), w);
  const M = w.MarketForecast, api = { asOf: () => asOf, bySym: () => null }; M._s.now = now; for (let i = 0; i < 3; i++) { M.render(['fc', 'sig'], el, api); await tick(); }
  const cnt = {}; for (const m of el.innerHTML.matchAll(/data-fcs="(\w+)"[^>]*>.*?<b[^>]*>(\d+)<\/b>/g)) cnt[m[1]] = +m[2]; return { h: el.innerHTML, cnt, M };
}
const ses = (d, open) => ({ jdate: J.toJ(J.gd(d)), open });
for (const [name, o] of [['with the page\'s own read', { live: [[S30, 20261225]] }], ['with the published sessions', { cal: CAL }]]) {
  const g = await page(Object.assign({ asOf: ses(T5, true), now: teh(T5, 11, 54) }, o));
  ok(g.cnt.buy === 1 && g.cnt.opt === 1 && /معتبر تا پایان جلسهٔ <b>1405\/10\/05/.test(g.h) && g.h.includes('پایه20261230') && !g.h.includes('پایه' + T5), 'open session after the holidays, ' + name + ': the buys and the option orders are shown, except a contract that expires that day');
}
let g = await page({ cal: CAL, asOf: ses(T5, true), now: teh(T5, 11, 54) });
ok(g.cnt.sell === 1 && /1405\/10\/14/.test(g.h) && !/1405\/10\/12/.test(g.h), 'the list not bought yet is not among the sells, and the holidays do not count towards the tenth session');
g = await page({ cal: CAL, asOf: ses(T5, false), now: teh(T5, 13) });
ok(g.cnt.buy === 0 && g.cnt.opt === 0 && (g.h.match(/فقط برای جلسهٔ <b>1405\/10\/05<\/b> بود و معاملات آن جلسه تمام شد/g) || []).length >= 2, 'after that session closes both are empty, and the page says which session they were for');
g = await page({ cal: CAL, asOf: ses(T6, true), now: teh(T6, 10) });
ok(g.cnt.buy === 0 && g.cnt.sell === 2 && /آن جلسه گذشته است/.test(g.h) && /1405\/10\/19/.test(g.h), 'a session later the list is gone and its positions are held until the tenth session after 10/05');
g = await page({ live: [[S30, H1]], asOf: ses(S30, false), now: teh(H1, 14) }); ok(g.cnt.buy === 1, 'on the holiday itself, read as closed, the list stays');
g = await page({ asOf: ses(T5, true), now: teh(T5, 11) }); ok(g.cnt.buy === 0 && /تعطیل رسمی بوده/.test(g.h), 'when a session may be missing the list stays hidden and the page says the date is only from the calendar');

// ---- 5. the bot, from the published file alone
const B = Object.assign({}, F, { cal: CAL }), LB = Object.assign({}, LED, { cal: CAL }), at = (d, h, m) => [AL.liveOrders(B, teh(d, h, m)).length, AL.optOrders(LB, teh(d, h, m)).length].join();
ok(at(T5, 11, 54) === '1,1' && at(T5, 12, 31) === '0,0' && at(H1, 14) === '1,1' && at(T6, 10) === '0,0', 'the bot shows the same lists on the same days');
const ev = (f, d, h) => AL.detect({ F: f, L: null, err: [] }, {}, teh(d, h)).map((x) => x.id).join();
ok(!/stale/.test(ev(B, T5, 11)) && /stale/.test(ev(F, T5, 11)) && AL.exitsDue(B, teh(T5, 11)).length === 1, 'two holidays are not reported as two missing sessions');
// ---- 6. the deadline, the price limit and the sale date of a buy, the same on the page, in the file and in the bot (Amir, 2026-12-26)
const WIN = { v: 1, asOf: S30, window: 1, tests: 576, alpha: 0.05, rows: [['hi', 1, 0.031, true], ['lo', 1, 0.018, true], ['hi', 2, 0.01, false], ['lo', 2, 0.008, false]].map(([band, d, exc, ok]) => ({ band, d, n: 100, net: 0.03, exc, hit: 0.6, exc12: 0.001, p: ok ? 0.0002 : 0.8, ok })) };
F.win = WIN; const E5 = J.gd(T5), X5 = J.exit(J.sessions(CAL), E5, 10), D5 = J.day(E5) + ' ' + J.toJ(E5), DX = J.day(X5) + ' ' + J.toJ(X5);
ok(J.toJ(X5) === '1405/10/19' && J.day(E5) === 'شنبه' && J.day(X5) === 'شنبه', 'bought at the close of Saturday 10/05, sold at the close of the tenth session after it, Saturday 10/19');
g = await page({ cal: CAL, asOf: ses(T5, true), now: teh(T5, 11, 54) });
ok(g.h.includes('تا ۱۲:۳۰ ' + D5) && g.h.includes('امروز آخرین روز است') && g.h.includes('پایانی <b>' + DX) && /<b>110<\/b><br><span class="dim">بازه از 90/.test(g.h), 'open session: the row says until when, up to what price and when to sell');
ok(/چرا دیرتر نخریم/.test(g.h) && /آزموده شد و قبول نشد/.test(g.h), 'and why the deadline is not longer, with the tested figures');
g = await page({ cal: CAL, asOf: ses(S30, false), now: teh(H1, 14) }); ok(g.h.includes('تا ۱۲:۳۰ ' + D5) && g.h.includes('4 روز مانده'), 'on the holiday the deadline is still the next real session');
g = await page({ cal: CAL, asOf: ses(T5, false), now: teh(T5, 13) }); ok(!g.h.includes('تا ۱۲:۳۰ ' + D5) && /چرا تمدید نشد/.test(g.h), 'after the close the buy leaves the list and the page says why it was not extended');
g = await page({ cal: CAL, asOf: ses(T6, true), now: teh(T6, 10) }); ok(g.h.includes('پایانی <b>1405/10/19'), 'a position bought then is due on the date the buy row gave');
g = await page({ asOf: ses(S30, false), now: teh(S30, 15) }); ok(/از روی تقویم؛ اگر آن روز تعطیل رسمی باشد/.test(g.h), 'a deadline known only from the calendar says so');
const sh = async (o) => { const p = await page(o); return p.M._sheets().filter(Boolean); }, col = (s, h) => s[2][0][s[1].indexOf(h)];
let xs = await sh({ cal: CAL, asOf: ses(T5, true), now: teh(T5, 11, 54) }), od = xs.find((s) => s[0] === 'دستورها');
ok(col(od, 'مهلت خرید تا') === '1405/10/05 ۱۲:۳۰' && col(od, 'فروش در پایانی') === '1405/10/19' && col(od, 'حداکثر قیمت خرید') === 110 && xs.every((s) => s[2].every((r) => r.length === s[1].length)) && od[3].map((i) => od[1][i - 1]).join().includes('بازده خالص مورد انتظار') && xs.some((s) => s[0] === 'آزمون مهلت خرید' && s[2].length === 4), 'the Excel file carries the same deadline, price limit and sale date');
const faD = (s) => s.replace(/\d/g, (c) => '۰۱۲۳۴۵۶۷۸۹'[c]), A5 = { F: Object.assign({}, B, { win: WIN }), L: LB, err: [] };
let t = AL.signals(A5, [], teh(T5, 11));
ok(t.includes('مهلت خرید: <b>تا ۱۲:۳۰ ' + faD(D5)) && t.includes('حداکثر <b>۱۱۰</b> ریال') && t.includes('فروش: پایانی ' + faD(DX)), 'the bot gives the same three');
t = AL.detect(A5, {}, teh(H1, 14)).find((x) => /^altis:list/.test(x.id)).text; ok(t.includes('مهلت: <b>تا ۱۲:۳۰ ' + faD(D5)), 'and the new-list message too');
ok(/قبول نشد/.test(AL.signals(A5, ['خریدنما'], teh(T5, 13))) && !/مهلت خرید: <b>/.test(AL.signals(A5, [], teh(T5, 13))), 'after the close the bot gives the reason instead of the order');
const BM = rq('../../hub-telegram/messages.js'), DK = { dataThrough: '۱۴۰۵/۰۹/۳۰', asOf: '2026-12-21', buy: [{ rank: 1, kind: 'buy', list: 'buy', sym: 'خریدنما', horizon: 10, entry: { lo: 90, hi: 110 } }], strict: [], kinds: {}, F: B };
t = BM.deskList({ desk: DK, now: teh(T5, 11) }, [], 'buy'); ok(t.includes('مهلت خرید: تا ۱۲:۳۰ ' + faD(D5) + ' · حداکثر قیمت ۱۱۰') && t.includes(faD(DX)), '/trades shows the deadline');
t = BM.deskList({ desk: DK, now: teh(T5, 13) }, [], 'buy'); ok(/تمام شده است/.test(t) && !/🟢/.test(t) && /⛔️/.test(BM.deskItem({ desk: DK, now: teh(T5, 13) }, ['خریدنما'])), '/trades and /desk stop calling it an order once the deadline has passed');
const { build } = await import('../../scripts/market/forecast.mjs');
const lg = (date, sym) => ({ date, sym, kind: 'buy', horizon: 10, exp: 0.04 }), it = (sym, rank) => ({ kind: 'buy', sym, rank, score: 1, horizon: 10 });
const bd = build({ desk: { meta: { asOf: '2026-12-21', dataThrough: '۱۴۰۵/۰۹/۳۰' }, items: [it('الف', 1), it('ب', 2)], log: [lg('۱۴۰۵/۰۹/۲۸', 'ب'), lg('۱۴۰۵/۰۹/۲۹', 'الف'), lg('۱۴۰۵/۰۹/۳۰', 'الف'), lg('۱۴۰۵/۰۹/۳۰', 'ب')] }, now: teh(S30, 20), win: WIN });
ok(bd.orders.find((o) => o.sym === 'الف').again === '۱۴۰۵/۰۹/۲۹' && !bd.orders.find((o) => o.sym === 'ب').again && bd.win.rows.length === 4, 'a name that was on the previous list too is marked as renewed');
ok(!build({ desk: null, now: 0, win: Object.assign({}, WIN, { window: 2 }) }).win, 'a test result with another window is not shown over a one-session list');

console.log('\nsession gap: ' + n + ' checks passed');
