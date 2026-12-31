// BrsApi as the cloud engine's first source after the close (scripts/market/engine/desk/brs-in.mjs), end to end with relay-in.mjs and the real
// extend.py and check.py on a small panel built for this test. No network: the BrsApi answers are WRITTEN FOR THIS TEST in the
// shape BrsApi's own pages document (AllSymbols: id, l18, pf, pmax, pmin, pc, pl, py, tvol, tval, tno; Index: date, time, index).
// Usage: node tests/market/test_engine_brs.mjs   (needs python3 with numpy)
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib';
import { execFileSync, spawnSync } from 'node:child_process';
import { j2g, parseJalali, parseAllSymbols, parseIndex, parseIndexRaw, toRow, build, tehran, pageLive, optionBoard, optionsFile, OPT_K, client, readMarket, faultOf, FAULT } from '../../scripts/market/engine/desk/brs-in.mjs';
import { publicState } from '../../scripts/market/engine/desk/brs-in.mjs';
import { fromRaw } from '../../scripts/market/live.mjs';
import { ingest, relayUsable, quietReport } from '../../scripts/market/engine/desk/relay-in.mjs';
import { relayRows } from '../../scripts/market/engine/ref.mjs';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };
const ENG = 'scripts/market/engine/desk';
const W = fs.mkdtempSync(path.join(os.tmpdir(), 'brsin-'));
const NOW = Date.parse('2026-12-16T12:00:00Z');   // Wednesday 15:30 Tehran, after the close

// 1. dates
ok(j2g(1405, 9, 1) === 20261122 && j2g(1405, 9, 26) === 20261217 && j2g(1403, 12, 18) === 20250308 && j2g(1404, 1, 1) === 20250321 && j2g(1403, 1, 1) === 20240320, 'Jalali to Gregorian: 1405-09-01, 1405-09-26, 1403-12-18, 1404-01-01, 1403-01-01');
ok(parseJalali('۱۴۰۵/۰۹/۲۵') === 20261216 && parseJalali('1405-09-25') === 20261216 && parseJalali('2026-12-16') === null && parseJalali('') === null, 'Jalali text with Persian or Latin digits; a Gregorian date is refused');
ok(tehran(NOW).ymd === 20261216 && tehran(NOW).min === 15 * 60 + 30 && tehran(Date.parse('2026-12-16T21:00:00Z')).ymd === 20261217, 'Tehran clock (UTC+3:30), across midnight');

// 2. answers
const big = parseAllSymbols('[{"id": 65883838195688438, "l18": "x", "pc": 1}, {"id": "778253364357513", "l18": "y"}]');
ok(big[0].id === '65883838195688438' && big[1].id === '778253364357513', 'ids above 2^53 keep every digit');
ok(parseAllSymbols('{"data":[{"id":"1"}]}').length === 1, 'a list inside {data: [...]} is read too');
assert.throws(() => parseAllSymbols('{"message":"invalid key"}'), /not a list.*invalid key/); n++; console.log('PASS an error answer is not taken as data');
const ix = parseIndex('{"date":"1405-09-25","time":"12:30:00","index":"3,512,345.6","state":"closed"}');
ok(ix.date === 20261216 && ix.value === 3512345.6 && ix.time === '12:30:00', 'Index: date, value with separators');
ok(parseIndex('[{"date":"۱۴۰۵/۰۹/۲۵","index":3500000}]').date === 20261216, 'Index as a one-item list');
ok(toRow({ pf: 990, pmax: 1020, pmin: 980, pc: 1010, pl: 1012, py: 1000, tvol: 5e5, tval: 5e8, tno: 120 }, 20261216).join() === '20261216,990,1020,980,1010,1012,1000,500000,500000000,120', 'row in the relay layout: date, open, high, low, close, last, yesterday, volume, value, trades');
ok(toRow({ pf: 0, pmax: 0, pmin: 0, pc: 1000, pl: 0, py: 1000, tvol: 0, tval: 0, tno: 0 }, 20261216) === null, 'a name with no trade gives no row');

// 3. a panel of 60 names through 20261215, every name closing at 1000 on its last day
const CODES = Array.from({ length: 60 }, (_, i) => String(20000 + i));
const DATES = [20261113, 20261114, 20261115, 20261116, 20261117, 20261118, 20261119, 20261120, 20261121, 20261122, 20261123, 20261124, 20261125,
  20261126, 20261129, 20261130, 20261201, 20261202, 20261203, 20261206, 20261207, 20261208, 20261209, 20261212, 20261213, 20261214, 20261215];
function panel(file, dates) {
  execFileSync('python3', ['-I', '-c', `
import numpy as np, sys
codes = np.array(sys.argv[2].split(','), dtype=object); dates = np.array([int(x) for x in sys.argv[3].split(',')], dtype=np.int64)
T, N = len(dates), len(codes); c = np.full((T, N), 1000, np.float32)
np.savez_compressed(sys.argv[1], dates=dates, codes=codes, ret=np.zeros((T, N), np.float32), close=c, op=c, hi=c + 5, lo=c - 5, val=np.full((T, N), 1e7, np.float32))
`, file, CODES.join(','), dates.join(',')]);
  return JSON.parse(execFileSync('python3', ['-I', path.join(ENG, 'run/state.py'), file], { encoding: 'utf8' }));
}
const st = panel(path.join(W, 'panel.npz'), DATES);
ok(st.last === 20261215 && st.codes.length === 60 && st.close[CODES[0]] === 1000 && Object.keys(st.close).length === 60, 'state.py also gives the last close of each name');

const sym = (code, py, over) => Object.assign({ id: code, l18: 'S' + code, pf: py, pmax: py + 30, pmin: py - 20, pc: py + 10, pl: py + 12, py, tvol: 1000, tval: 1e7, tno: 30 }, over || {});
const SNAP = [...CODES.map((c) => sym(c, 1000)), sym('99999', 500)];   // one name that is not in the panel
const IDX = { date: 20261216, value: 3512345.6, time: '12:30:00' };
const AT = '2026-12-16T11:55:00Z';

// 4. when it is not used
ok(/no session after/.test(build({ st, symbols: SNAP, index: { date: 20261215, value: 1 }, nowMs: NOW, readAt: AT }).why), 'BrsApi still on the panel\'s last session: not used');
ok(/not closed yet/.test(build({ st, symbols: SNAP, index: IDX, nowMs: Date.parse('2026-12-16T09:00:00Z'), readAt: AT }).why), 'today before 13:00 Tehran: not used');
ok(/after today/.test(build({ st, symbols: SNAP, index: { date: 20261217, value: 1 }, nowMs: NOW, readAt: AT }).why), 'a date after today: not used');
const moved = CODES.map((c, i) => sym(c, i < 20 ? 1000 : 1060));     // 40 of 60 names' yesterday price differs from the panel
let b = build({ st, symbols: moved, index: IDX, nowMs: NOW, readAt: AT });
ok(!b.ok && /session is missing/.test(b.why) && Math.abs(b.link - 20 / 60) < 1e-9, 'yesterday price differs from the panel close for most names: a session is missing in between, not used');
ok(/only 30 of/.test(build({ st, symbols: CODES.map((c, i) => sym(c, 1000, i < 30 ? { tno: 0 } : {})), index: IDX, nowMs: NOW, readAt: AT }).why), 'fewer than 50 panel names traded: not used');
b = build({ st, symbols: SNAP.slice(0, 52), index: IDX, nowMs: NOW, readAt: AT });
ok(!b.ok && b.code === 'short' && /8 of the panel's 60/.test(b.why), 'more than 12% of the panel names not listed at all: the snapshot is not complete, not used');
b = build({ st, symbols: SNAP.slice(0, 55), index: IDX, nowMs: NOW, readAt: AT });
ok(b.ok && b.bundle.idle.length === 5 && b.bundle.kind === 'watch', 'a few names not listed (halted): used, and they are named as idle');

// 5. the normal case: one new session, continuity proven, every check passes
b = build({ st, symbols: SNAP, index: IDX, nowMs: NOW, readAt: AT });
ok(b.ok && b.bundle.by === 'brsapi' && b.bundle.session === 20261216 && Object.keys(b.bundle.px).length === 60 && !b.bundle.px['99999'] && b.bundle.indexPrev === 20261215, 'bundle: 60 panel names, the stranger left out, session 20261216');
const FILE = path.join(W, 'brsapi.json.gz'); fs.writeFileSync(FILE, zlib.gzipSync(JSON.stringify(b.bundle)));
const DOWN = { session: null, overviewError: 'fetch failed', stopped: 'no market overview', asked: 60, ok: 0, failed: 0 };
function rec(report) { const d = fs.mkdtempSync(path.join(W, 'rec-')); fs.mkdirSync(path.join(d, 'px')); fs.writeFileSync(path.join(d, 'fetch-report.json'), JSON.stringify(report)); return d; }
function check(panelFile, recDir, now) {
  execFileSync('python3', ['-I', path.join(ENG, 'run/extend.py'), panelFile, path.join(recDir, 'px'), path.join(recDir, 'new.npz')]);
  const r = spawnSync('python3', ['-I', path.join(ENG, 'check.py'), 'data', panelFile, path.join(recDir, 'new.npz'), path.join(recDir, 'fetch-report.json')], { encoding: 'utf8', env: Object.assign({}, process.env, { CHECK_NOW: now }) });
  return { code: r.status, out: JSON.parse(r.stdout.trim().split('\n').pop()) };
}
const STF = path.join(W, 'state.json'); fs.writeFileSync(STF, JSON.stringify(st));
let d = rec(DOWN);
let o = execFileSync('node', [path.join(ENG, 'relay-in.mjs'), STF, d, FILE, path.join(W, 'no-relay.json.gz')], { encoding: 'utf8', env: Object.assign({}, process.env, { RELAY_IN_NOW: new Date(NOW).toISOString() }) });
const rep = JSON.parse(fs.readFileSync(path.join(d, 'fetch-report.json'), 'utf8'));
ok(/brsapi\.json\.gz: USED/.test(o) && rep.source === 'brsapi' && rep.session === 20261216 && rep.failed === 0, 'relay-in.mjs takes the BrsApi file; report marked brsapi');
let c = check(path.join(W, 'panel.npz'), d, '202612161530');
ok(c.code === 0 && c.out.ok && JSON.stringify(c.out.new) === '[20261216]', 'extend.py + check.py: session 20261216 appended and accepted: ' + c.out.why);
const z = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(d, 'px', CODES[0] + '.json.gz'))));
ok(z.r.length === 1 && z.r[0][4] === 1010 && z.r[0][6] === 1000, 'the appended row: close 1010 over yesterday 1000');

// 6. BrsApi first, whatever order the files come in; the files sent from Iran are the second source
const altis = { v: 1, by: 'altis', at: AT, session: 20261216, k: b.bundle.k, px: Object.fromEntries(CODES.map((x) => [x, [[20261216, 1000, 1030, 980, 1020, 1020, 1000, 1000, 1e7, 30]]])), fail: {} };
const AF = path.join(W, 'relay-20261216-20261216T115500.json.gz'); fs.writeFileSync(AF, zlib.gzipSync(JSON.stringify(altis)));
const relayIn = (dd, ...f) => execFileSync('node', [path.join(ENG, 'relay-in.mjs'), STF, dd, ...f], { encoding: 'utf8', env: Object.assign({}, process.env, { RELAY_IN_NOW: new Date(NOW).toISOString() }) }), source = (dd) => JSON.parse(fs.readFileSync(path.join(dd, 'fetch-report.json'))).source;
d = rec(DOWN); o = relayIn(d, AF, FILE);
ok(/brsapi\.json\.gz: USED/.test(o) && !/relay-2026/.test(o) && source(d) === 'brsapi', 'both hold the session: BrsApi is used and the relay is left alone');
d = rec(DOWN); o = relayIn(d, '', AF);
ok(/relay-20261216\S*: USED/.test(o) && source(d) === 'altis-relay', 'BrsApi wrote no file (key refused, quota used up, a missed session): the relay is used');
fs.writeFileSync(path.join(W, 'brsapi-bad.json.gz'), zlib.gzipSync(JSON.stringify(Object.assign({}, b.bundle, { indexPrev: 20261208 }))));
d = rec(DOWN); o = relayIn(d, path.join(W, 'brsapi-bad.json.gz'), AF);
ok(/brsapi-bad\.json\.gz: not used/.test(o) && /relay-20261216\S*: USED/.test(o), 'a BrsApi file that fails its check: the relay is used');

// 7. a direct read that worked wins over both
d = rec({ session: 20261216, asked: 60, ok: 60, failed: 0 });
ok(!ingest(st, d, b.bundle, 'x', NOW).used, 'direct TSETMC read wins over BrsApi');

// 8. a BrsApi file checked against another panel is refused
ok(/checked against panel/.test(relayUsable(Object.assign({}, b.bundle, { indexPrev: 20261208 }), 20261215, NOW)), 'a BrsApi file is used only on the panel it was checked against');

// 9. a hole: panel through 20261208, BrsApi on 20261216 with prices that moved in between -> no file, panel not extended
const st2 = panel(path.join(W, 'panel2.npz'), DATES.slice(0, DATES.indexOf(20261208) + 1));
b = build({ st: st2, symbols: CODES.map((x) => sym(x, 1060)), index: IDX, nowMs: NOW, readAt: AT });
ok(!b.ok && /20261208/.test(b.why) && /missing/.test(b.why), 'panel through 20261208 and BrsApi on 20261216: refused, the hole is never bridged');

// 10. brs-in.mjs itself: no network call when it is not needed or has no key
const run = (rep2, env) => { const dd = rec(rep2); return execFileSync('node', [path.join(ENG, 'brs-in.mjs'), STF, dd, path.join(dd, 'b.json.gz')], { encoding: 'utf8', env: Object.assign({}, process.env, { BRSAPI_KEY: '', MARKET_API_KEY: '' }, env || {}) }); };
ok(/not needed - direct/.test(run({ session: 20261216, asked: 60, ok: 60, failed: 0 })), 'direct read fine: BrsApi not called');
ok(/no BRSAPI_KEY or MARKET_API_KEY/.test(run(DOWN)), 'no key in the repository: BrsApi not called, the run goes on as before');

// 11. ref.mjs: BrsApi's total index stands in for TSETMC's only on the same scale
const old = [[20261214, 3400000], [20261215, 3450000]];
const bb = { v: 1, by: 'brsapi', at: new Date().toISOString(), index: [[20261216, 3512345.6]], tgju: {} };
ok(relayRows(bb, 'tedpix', Date.now(), old).length === 1 && relayRows(bb, 'gold18', Date.now(), old).length === 0, 'BrsApi index used for tedpix only');
ok(relayRows(Object.assign({}, bb, { index: [[20261216, 35123.456]] }), 'tedpix', Date.now(), old).length === 0 && relayRows(bb, 'tedpix', Date.now(), null).length === 0, 'an index on another scale, or with no stored series to compare, is not used');

// 6. the home page from the free AllSymbols and Index answers (no PC, no relay): pageLive → live.mjs fromRaw, the page's own reader
{ const mkSym = (i, traded) => ({ id: String(30000000 + i), l18: i < 1150 ? 'نماد' + i : 'اخزا' + i, l30: i < 1150 ? 'شرکت ' + i : 'اسناد خزانه ' + i, cs_id: i < 1150 ? '27' : '69', time: '12:30:00',
    pl: 1010, pc: 1005, py: 1000, pf: 995, pmax: 1020, pmin: 990, tvol: traded ? 1000 : 0, tval: traded ? 1e6 : 0, tno: traded ? 10 : 0, tmax: 1030, tmin: 970, z: 1e9,
    pd1: 1004, qd1: 50, po1: 1006, qo1: 70, pd2: 1003, qd2: 10, po2: 1007, qo2: 5, Buy_CountI: 5, Sell_CountI: 6, Buy_I_Volume: 700, Sell_I_Volume: 800, Buy_CountN: 1, Sell_CountN: 0, Buy_N_Volume: 300, Sell_N_Volume: 0 });
  const sym1 = Array.from({ length: 1150 }, (_, i) => mkSym(i, true)), sym4 = Array.from({ length: 50 }, (_, i) => mkSym(1150 + i, i % 2 === 0));
  const ix1 = parseIndexRaw('{"date":"1405-09-30","time":"12:30:00","state":"بسته","index":"10,419,889.2","index_change":"-1000","index_equalWeight":3290924.69,"index_equalWeight_change":10}');
  const ix2 = parseIndexRaw('[{"date":"۱۴۰۵/۰۹/۳۰","time":"12:30:00","state":"بسته","index":98235.87,"index_change":5}]');
  const P = pageLive({ ix1, ix2, sym1, sym4, readAt: '2026-12-21T10:00:00Z' });
  ok(P.ok, 'page: a full snapshot after the close is usable (' + P.why + ')');
  const out = fromRaw(P.live, 'brsapi test');
  ok(out.ov[1].date === 20261221 && out.ov[1].stateFa === 'بسته' && out.ov[1].idx === 10419889.2 && out.ov[2].idx === 98235.87, 'page: both market overviews carry the session date and index');
  ok(out.ov[1].val === null && out.ov[1].trades === null, 'page: market totals BrsApi does not give stay empty, not 0');
  ok(out.idx.map((x) => x.id).join() === '32097828799138957,67130298613737946,43685683301327984', 'page: total, equal-weight and Farabourse indices under their TSETMC ids');
  const r = out.mw.r.find((x) => x[0] === '30000007'), K = out.mw.k;
  ok(r && r[K.indexOf('close')] === 1005 && r[K.indexOf('last')] === 1010 && r[K.indexOf('yclose')] === 1000 && r[K.indexOf('trades')] === 10 && r[K.indexOf('upper')] === 1030 && r[K.indexOf('hEven')] === 123000, 'page: a row keeps close, last, yesterday, trades, price range and time');
  ok(r[K.indexOf('bv')] === 1004 * 50 + 1003 * 10 && r[K.indexOf('ap')] === 1006, 'page: order book value from the first rows');
  ok(out.fi.r.length === 50 && out.ct && out.ct.r.length >= 300, 'page: debt papers for the treasury-bill table, and client types');
  ok(!pageLive({ ix1, ix2, sym1: sym1.map((x) => mkSym(+x.id - 30000000, false)), sym4, readAt: 'x' }).ok, 'page: a reset snapshot with no trades (closed market) is not used');
  ok(!pageLive({ ix1, ix2, sym1: sym1.slice(0, 500), sym4: [], readAt: 'x' }).ok, 'page: a short snapshot is not used');
  ok(!pageLive({ ix1: null, sym1, readAt: 'x' }).ok, 'page: no Index answer, no page'); }

// 13. the market totals BrsApi gives, and the sector code as TSETMC writes it
{ const j = (o) => parseIndexRaw(JSON.stringify(Object.assign({ date: '1405-10-05', time: '14:00:00', state: 'بسته', index: 10809174, index_change: 1 }, o)));
  const s1 = Array.from({ length: 1100 }, (_, i) => ({ id: String(40000000 + i), l18: 'ن' + i, l30: 'ش', cs_id: i ? '27' : '1', time: '12:30:00', pl: 10, pc: 10, py: 10, pf: 10, pmax: 10, pmin: 10, tvol: 1, tval: 10, tno: 1 }));
  const L = pageLive({ ix1: j({ tval: 5e13, tvol: 2e10, tno: 4e5, mv: 1e17 }), ix2: j({ tval: 3e13, tvol: 1e10, tno: 2e5, mv: 9e16, mv_main: 2e16 }), sym1: s1, sym4: [], readAt: 'x' }).live;
  ok(L.o1.marketOverview.marketActivityQTotCap === 5e13 && L.o1.marketOverview.marketValue === 1e17 && L.o2.marketOverview.marketValue === 2e16, 'page: totals of both markets; Farabourse by its first and second markets');
  ok(L.mw.marketwatch[0].csv === '01' && L.mw.marketwatch[1].csv === '27', 'page: sector 1 is written «01», as TSETMC does'); }

// 14. the option board in the relay's columns
const OPTX = (i, type, tno) => ({ id: String(50000000 + i * 2 + (type === 'Call' ? 0 : 1)), l18: (type === 'Call' ? 'ض' : 'ط') + i, type, base_id: '65883838195688438', base_l18: 'خودرو', base_pl: 300, base_pc: 299, price_strike: 200 + i, date_end: '1405-11-15', day_remain: 40, size_contract: 1000, pl: 11, pc: 12, tno, tval: 1e6, interest_open: 7, pd1: 10, qd1: 3, po1: 13, qo1: 4 });
{ const list = []; for (let i = 0; i < 40; i++) list.push(OPTX(i, 'Call', 5), OPTX(i, 'Put', i % 2 ? 3 : 0)); list.push(OPTX(99, 'Call', 1), { id: '1', type: 'x' });
  const B = optionBoard(list), at = (row, k) => row[OPT_K.indexOf(k)], r0 = B.rows[0];
  ok(B.rows.length === 41 && at(r0, 'insCode_C') === '50000000' && at(r0, 'insCode_P') === '50000001' && at(r0, 'strikePrice') === 200 && at(r0, 'uaInsCode') === '65883838195688438', 'options: call and put of one strike and expiry on one row, ids whole');
  ok(at(r0, 'endDate') === 20270204 && at(r0, 'contractSize') === 1000 && at(r0, 'oP_C') === 7 && at(r0, 'pMeDem_C') === 10 && at(r0, 'qTitMeOf_C') === 4 && at(r0, 'yesterdayOP_C') === null, 'options: expiry, size, open interest, first order row; yesterday\'s open interest, which BrsApi does not give, stays empty and not 0');
  ok(at(B.rows[40], 'insCode_P') === null && optionBoard([]) === null, 'options: a strike with a call only; an empty board is no board');
  const sym1 = Array.from({ length: 1100 }, (_, i) => ({ id: String(40000000 + i), l18: 'n', cs_id: 27, time: '12:30:00', pl: 10, pc: 10, py: 10, pf: 10, pmax: 10, pmin: 10, tvol: 1, tval: 10, tno: 1 }));
  const m = (o) => Object.assign({ ix1Text: '{"date":"1405-09-25","time":"12:30:00","state":"بسته","index":3512345}', sym1, sym4: [], sym5: [], opt: B, readAt: AT }, o); for (const x of [m()]) { x.ix1 = parseIndexRaw(x.ix1Text); const f = optionsFile(x, NOW); ok(f.ok && f.name === 'relay-20261216-20261216T115500.json.gz' && f.b.session === 20261216, 'options: the closed session as a file optfeat.mjs reads'); }
  const mm = (o) => { const x = m(o); x.ix1 = parseIndexRaw(x.ix1Text); return x; };
  ok(!optionsFile(mm(), Date.parse('2026-12-16T09:00:00Z')).ok, 'options: before the close nothing is written');
  ok(!optionsFile(mm({ opt: optionBoard(list.map((x) => Object.assign({}, x, { tno: 0 }))) }), NOW).ok && !optionsFile(mm({ sym1: sym1.map((x) => Object.assign({}, x, { tno: 0 })) }), NOW).ok, 'options: a board or a market reset for the next day never replaces the evening\'s record'); }

// 15. requests: refusals in words, the key never shown, one retry for a broken connection only
{ const KEY = 'SeCrEt+Key/1', res = (status, body) => ({ ok: status === 200, status, text: async () => body }); let calls = [];
  const C = (L) => { calls = []; return client(KEY, { gap: 0, fetch: async (u) => { calls.push(String(u)); const x = L.shift(); if (x instanceof Error) throw x; return x; } }); };
  let e = await C([res(429, '{"message_error":"limit for key ' + KEY + '"}')]).get('Index.php').catch((x) => x);
  ok(e.fault === 'quota' && calls.length === 1 && !e.message.includes(KEY) && /سهمیه/.test(FAULT.quota), 'quota used up: said once, not retried, and the key in the answer is masked');
  e = await C([res(403, 'no')]).get('Index.php').catch((x) => x); ok(e.fault === 'key' && calls.length === 1 && faultOf(402) === 'plan' && faultOf(500) === 'down', 'key refused, plan over, service down: told apart');
  e = await C([new Error('connect https://x/?key=' + encodeURIComponent(KEY)), new Error('again')]).get('Index.php').catch((x) => x); ok(e.fault === 'down' && calls.length === 2, 'a broken connection is tried once more');
  ok(!C([]).hide('GET https://x/?key=' + encodeURIComponent(KEY) + '&type=1 ' + KEY).includes('SeCrEt'), 'the key is masked in its plain and encoded forms');
  ok(await C([res(502, ''), res(200, 'fine')]).get('Index.php') === 'fine', 'a 502 followed by an answer: the answer is used');
  const g = await readMarket(C([res(200, '{"date":"1405-09-24","index":1}')]), { gate: () => ({ code: 'no-new' }), say() {} });
  ok(g.stop.code === 'no-new' && calls.length === 1, 'no new session: one small request and nothing more');
  e = await readMarket(C([res(200, '<html>')]), { say() {} }).catch((x) => x); ok(e.fault === 'shape', 'an answer that is no data is said to be unreadable'); }

// 15b. what is said of the read in public: no price, and the same answer twice is one file
{ const a = publicState({ ok: true, code: 'ok', session: 20261216, readAt: AT, why: 'x' }, null), q = publicState({ ok: false, code: 'quota', fa: FAULT.quota, at: AT, why: 'HTTP 429' }, a);
  ok(a.ok && a.session === 20261216 && Object.keys(a).join() === 'v,session,ok,code,fa,readAt' && q.fa === FAULT.quota && !q.ok && publicState({ ok: true, code: 'no-new', session: 20261216, at: 'later' }, a) === a, 'brs.json: session, accepted or not, the error in words'); }

// 16. an evening with no new session ends quietly; a failure stays a failure
{ const R = (x) => Object.assign({ at: AT, ok: true, code: 'no-new', session: 20261215 }, x); d = rec(DOWN);
  ok(quietReport(st, R({ ok: false, code: 'quota' }), d, NOW) === null && quietReport(st, R({ session: 20261214 }), d, NOW) === null && quietReport(st, null, d, NOW) === null, 'BrsApi refused, or on another session than the panel: the report stays as it was');
  ok(quietReport(st, R({ ok: false, code: 'quota' }), rec(DOWN), Date.parse('2026-12-15T15:00:00Z')).source === 'panel', 'the panel already has today: an evening failure of BrsApi is not a failure of the desk');
  const q = quietReport(st, R(), d, NOW); ok(q && q.overviewError === null && /no session after 20261215/.test(q.stopped), 'BrsApi names the panel\'s own last session: no new session, not a failure');
  const k = check(path.join(W, 'panel.npz'), d, '202612161530'); ok(k.out.code === 'no-new-session' || /no new session|no session/i.test(k.out.why), 'check.py reads it as «no new session»: ' + k.out.why); }
// 17. the morning runs before the open (1405/10/06, 06:47 Tehran): BrsApi already names today
{ const T = Date.parse('2026-12-16T03:17:37Z'), o = { at: AT, ok: true, code: 'open', session: 20261216 }, was = { v: 1, session: 20261215, ok: true, code: 'ok', fa: null, readAt: AT };
  ok(publicState(o, was) === was && publicState(o, null).session === null, 'brs.json: a session that is not closed is never named as one that has come');
  ok(quietReport(st, Object.assign({}, o, { session: 20261217 }), rec(DOWN), T) === null, 'a session that is not today is not «still open»');
  const d2 = rec(DOWN), q = quietReport(st, o, d2, T), k = check(path.join(W, 'panel.npz'), d2, '202612160647');
  ok(q && q.session === 20261216 && k.out.code === 'session-open', 'check.py reads it as «session still open», not as a failure: ' + k.out.why); }

fs.rmSync(W, { recursive: true, force: true });
console.log('\nengine BrsApi: ' + n + ' checks passed');
