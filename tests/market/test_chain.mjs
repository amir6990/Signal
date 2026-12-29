// From the close of a session to the published list (Amir, 2026-12-26: «این موضوع را باید برای همیشه درست و اصلاح کنی»): the job that
// follows every session (scripts/market/chain.mjs), the stage in words (market/chain.js), the late warnings, the check of the published
// files, and the days that were no session. The dates are the real ones: 1405/09/30 = 20261221 was the last session before the holidays
// of 10/01 (20261222) and 10/02 (20261223); 10/05 = 20261226 was the first one after them.
// Run: node tests/market/test_chain.mjs
import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
import { parseName, decide, keyOf, finished, TRIES } from '../../scripts/market/chain.mjs';
import { quickOf } from '../../scripts/market/replay.mjs';
import { calendar } from '../../scripts/market/forecast.mjs';
import { dropClosed, fromBundle } from '../../scripts/market/optfeat.mjs';
const require = createRequire(import.meta.url), C = require('../../market/chain.js'), J = require('../../market/jcal.js');
let n = 0, bad = 0; const ok = (t, c, x) => { n++; if (!c) { bad++; console.log('FAIL ' + t + (x === undefined ? '' : ' · ' + JSON.stringify(x).slice(0, 400))); } else console.log('PASS ' + t); };
const T = (ymd, h, m) => Date.UTC(Math.floor(ymd / 1e4), Math.floor(ymd / 100) % 100 - 1, ymd % 100, h, m || 0) - 210 * 6e4, MIN = 6e4;
const D0 = 20261221, D1 = 20261226, D2 = 20261227, cal = { s: [20261219, 20261220, D0], q: [[D0, 20261223]] };
const file = (d, ymd, h, m) => { const x = new Date(T(ymd, h, m)).toISOString().replace(/[-:]|\.\d+/g, ''); return parseName('relayw-' + d + '-' + x.slice(0, 15) + '.json.gz'); };
const run = (at, st, end, x) => Object.assign({ id: 7, status: st, conclusion: st === 'completed' ? 'success' : null, at, end: end || at }, x);
const S = (o) => Object.assign({ files: [], desk: D0, status: {}, cal, opt: D0, runs: [], optRuns: [], closed: [], prev: null, problems: [] }, o);

/* ---- the job ---- */
{ const f = file(D1, D1, 13, 3); ok('a sent file is known by its name', f && f.session === D1 && f.kind === 'relayw' && f.at === T(D1, 13, 3) && parseName('codes.json') === null, f); }
{ const { j, act } = decide(S({}), T(D1, 12, 45)); ok('before the close the last list is the one that is due', j.stage === 'ready' && j.due === D0 && !act.length, j); }
{ const run = { id: 7, status: 'in_progress', at: T(D1, 13, 4) }, brs = { v: 1, ok: true, session: D1 }, st = (o) => decide(S(o), T(D1, 13, 10));
  ok('BrsApi brought the session and the engine is on it: being built, with no file from Iran', st({ runs: [run], brs }).j.stage === 'build' && !st({ runs: [run], brs }).act.length, st({ runs: [run], brs }).j);
  ok('when BrsApi refused, names another session, or no run is going, it still waits', [{ runs: [run] }, { runs: [run], brs: { ok: false, session: D1 } }, { runs: [run], brs: { ok: true, session: D0 } }, { runs: [], brs }].every((o) => st(o).j.stage === 'wait')); }
{ const { j, act } = decide(S({}), T(D1, 13, 30)); ok('after the close the new session is due: waiting for its prices, nothing to start', j.stage === 'wait' && j.due === D1 && !act.length, j); }
{ const s = S({ files: [file(D1, D1, 13, 3)] });
  ok('a file that just arrived leaves its sender a minute to start the engine', !decide(s, T(D1, 13, 3) + 30e3).act.length);
  const a = decide(s, T(D1, 13, 5)); ok('a file with no engine run on it starts the engine', a.act.join() === 'engine' && a.j.stage === 'build', a);
  ok('a running engine is left alone', !decide(Object.assign({}, s, { runs: [run(T(D1, 13, 4), 'in_progress')] }), T(D1, 13, 9)).act.length);
  ok('an engine run that began before the file arrived does not count: it may have missed it', decide(Object.assign({}, s, { runs: [run(T(D1, 12, 58), 'in_progress')] }), T(D1, 13, 5)).act.join() === 'engine');
  const st = { ok: false, at: new Date(T(D1, 13, 9)).toISOString(), fa: 'میز اقدام امروز منتشر نشد: ۴۰۰ نماد کم است' }, once = [run(T(D1, 13, 5), 'completed', T(D1, 13, 9))];
  ok('a failed run is repeated after ten minutes, not at once', !decide(Object.assign({}, s, { runs: once, status: st }), T(D1, 13, 14)).act.length && decide(Object.assign({}, s, { runs: once, status: st }), T(D1, 13, 20)).act.join() === 'engine');
  const thrice = [0, 1, 2].map((i) => run(T(D1, 13, 5 + 20 * i), 'completed', T(D1, 13, 9 + 20 * i), { id: i })), z = decide(Object.assign({}, s, { runs: thrice, status: Object.assign({}, st, { at: new Date(T(D1, 13, 49)).toISOString() }) }), T(D1, 15, 0));
  ok('after ' + TRIES + ' runs it stops and says why; the file is never let past the engine\'s checks', !z.act.length && z.j.stage === 'refused' && z.j.why === '۴۰۰ نماد کم است', z.j);
  ok('a newer file starts the count again', decide(Object.assign({}, s, { files: [file(D1, D1, 13, 3), file(D1, D1, 14, 40)], runs: thrice, status: st }), T(D1, 15, 0)).act.join() === 'engine');
  ok('a file of a session whose list is already built starts nothing', !decide(S({ files: [file(D0, D0, 13, 5)] }), T(D1, 12, 45)).act.length); }
{ const s = S({ desk: D1, opt: D0, cal: { s: cal.s.concat(D1), q: cal.q } });
  ok('list built, option orders of an earlier session: they are started', decide(s, T(D1, 13, 40)).act.join() === 'options');
  ok('… not while one is running, and not again within ten minutes', !decide(Object.assign({}, s, { optRuns: [run(T(D1, 13, 39), 'queued')] }), T(D1, 13, 40)).act.length && !decide(Object.assign({}, s, { optRuns: [run(T(D1, 13, 30), 'completed', T(D1, 13, 35))] }), T(D1, 13, 40)).act.length);
  const a = decide(Object.assign({}, s, { opt: D1, problems: null }), T(D1, 13, 45)); ok('everything built: the published files are checked', a.act.join() === 'verify' && a.j.stage === 'ready', a);
  const b = decide(Object.assign({}, s, { opt: D1, problems: [{ code: 'count', why: 'x' }] }), T(D1, 13, 45)); ok('a list that fails its check is marked bad, with the reason', b.j.stage === 'bad' && b.j.why === 'x' && !finished(b.j, T(D1, 14)), b.j);
  { const old = Object.assign({}, s, { opt: D1, problems: [{ code: 'old-list', why: 'x' }] }), at = T(D1, 13, 45), pg = (r) => decide(Object.assign({}, old, { pageRuns: r }), at).act.join();
    ok('the desk is new and the page data is of an older one: it is built again by itself', pg([]) === 'page' && decide(Object.assign({}, s, { opt: D1, problems: [{ code: 'no-file', why: 'x' }] }), at).act.join() === 'page');
    ok('… not while a build is running or just ended, and not without end', pg([run(at - MIN, 'in_progress')]) === '' && pg([run(at - 3 * MIN, 'completed', at - 2 * MIN)]) === '' && pg([run(at - 9 * MIN, 'completed', at - 8 * MIN)]) === 'page' && pg([1, 2, 3, 4, 5, 6].map((i) => run(at - i * 20 * MIN, 'completed'))) === '');
    ok('… and a fault no build can put right starts nothing', decide(Object.assign({}, s, { opt: D1, problems: [{ code: 'row', why: 'x' }] }), at).act.join() === ''); }
  const c = decide(Object.assign({}, s, { opt: D1 }), T(D1, 13, 45)); ok('new, valid and complete: the day\'s work is finished', finished(c.j, T(D1, 14)) && !finished(decide(Object.assign({}, s, { opt: D0 }), T(D1, 14)).j, T(D1, 14))); }
{ const a = decide(S({ cal: { s: cal.s, q: [] }, closed: [20261222, 20261223] }), T(20261223, 15)); ok('a day the device found closed is recorded and no list is awaited for it', a.j.stage === 'ready' && a.j.closed.join() === '20261222,20261223', a.j);
  const b = decide(S({ prev: a.j, files: [file(D1, D1, 13, 3)], closed: [D1] }), T(D1, 13, 10)); ok('… but a day with prices is never closed, whatever was reported', !b.j.closed.includes(D1) && b.act.join() === 'engine' && b.j.closed.includes(20261222), b.j); }
{ const a = decide(S({}), T(D1, 13, 30)).j, b = decide(S({}), T(D1, 13, 32)).j, c = decide(S({ replay: { ok: false, at: 'x', why: 'y' } }), T(D1, 13, 32)).j;
  ok('the hour alone is no reason for a new commit; a failed nightly test is', keyOf(a) === keyOf(b) && keyOf(b) !== keyOf(c) && c.replay.ok === false); }

/* ---- the stage in words ---- */
const V = (now, o) => C.view(Object.assign({ now, cal, desk: D0 }, o));
ok('12:45: the session is over and the prices come from 13:00; nothing is late', V(T(D1, 12, 45)).code === 'soon' && V(T(D1, 12, 45)).ready);
ok('14:00 without a file: waiting, not a bare 0', V(T(D1, 14)).code === 'wait' && !V(T(D1, 14)).ready && !V(T(D1, 14)).bad);
ok('16:00 without a file: said as a problem, with the one step that helps', V(T(D1, 16)).bad && /فیلترشکن خاموش/.test(V(T(D1, 16)).act));
{ const a = V(T(D1, 13, 35), { app: { v: 1, token: true, step: 'names', done: 134, of: 856 } }); ok('this computer is reading: n of m', a.code === 'read' && /۱۳۴ از ۸۵۶/.test(a.t) && Math.abs(a.pct - 134 / 856) < 1e-9, a); }
ok('no token, or one GitHub refused, is said as such', V(T(D1, 13, 35), { app: { v: 1, token: false } }).code === 'token' && /نپذیرفت/.test(V(T(D1, 13, 35), { app: { v: 1, token: true, authErr: true } }).t));
{ const at = new Date(T(D1, 13, 5)).toISOString(), a = V(T(D1, 13, 10), { chain: { due: D1, stage: 'build', run: { at } }, app: { v: 1, token: true, step: 'names', done: 9, of: 856 } }); ok('the engine at work outranks the computer, with the time the list is due', a.code === 'build' && a.eta === T(D1, 13, 5) + C.BUILD_MIN * MIN, a); }
{ const a = V(T(D1, 15), { chain: { due: D1, stage: 'refused', why: '۴۰۰ نماد کم است' } }); ok('refused: with the engine\'s reason', a.code === 'refused' && a.bad && /۴۰۰ نماد/.test(a.t)); }
ok('built but not on this page yet', V(T(D1, 13, 40), { chain: { due: D1, stage: 'ready', desk: D1 } }).code === 'publish');
ok('a stage of an earlier session says nothing about today', V(T(D1, 14), { chain: { due: D0, stage: 'ready', desk: D0 } }).code === 'wait');
ok('holidays: no list is awaited on 10/01 and 10/02', [20261222, 20261223].every((d) => V(T(d, 16)).ready));
ok('a holiday announced late: awaited until a device finds the day closed, then not', !V(T(20261222, 16), { cal: { s: cal.s, q: [] } }).ready && V(T(20261222, 16), { cal: { s: cal.s, q: [] }, chain: { due: D0, stage: 'ready', closed: [20261222] } }).ready);

/* ---- the warnings ---- */
const L = (now, o) => C.late(Object.assign({ now, cal, desk: D0 }, o));
ok('late: silent until 18:00, then once for the evening', L(T(D1, 17, 59)) === null && L(T(D1, 18)).id === '20261226:eve' && L(T(D1, 22)).id === '20261226:eve');
ok('late: again from 07:30 before the next session, before 08:30, and not after the open', L(T(D2, 7, 29)) === null && L(T(D2, 7, 31)).id === '20261226:morn' && L(T(D2, 9, 5)) === null);
ok('late: nothing when the list is there, or being built, or on a holiday', L(T(D1, 18), { desk: D1, cal: { s: cal.s.concat(D1), q: cal.q } }) === null && L(T(D1, 18), { chain: { due: D1, stage: 'build', run: { at: new Date(T(D1, 17, 55)).toISOString() } } }) === null && L(T(20261223, 18)) === null);

/* ---- the published files ---- */
const row = (sym, x) => Object.assign({ kind: 'buy', sym, horizon: 20, entry: { lo: 100, hi: 102 }, exp: { p: 1 } }, x);
const F = (o) => Object.assign({ cal: { s: cal.s.concat(D1), q: cal.q }, orders: [row('الف'), row('ب')], opens: [{ date: '1405/10/05', sym: 'الف' }], src: { desk: { dataThrough: '1405/10/05' } } }, o), DESK = { stores: { 'hub.actiondesk.v1': { items: [{ kind: 'buy' }, { kind: 'buy' }] } } };
const chk = (f, l, d) => C.check({ F: f, L: l || { asOf: D1 }, desk: d === undefined ? DESK : d }, D1).map((p) => p.code).join();
ok('a new, valid, complete list passes', chk(F()) === '', C.check({ F: F(), L: { asOf: D1 }, desk: DESK }, D1));
ok('an old list, a missing file, a half row, a name twice, lost buys, lost sales, old options: each is named',
  chk(F({ src: { desk: { dataThrough: '1405/09/30' } } })) === 'old-list' && chk(null) === 'no-file' && chk(F({ orders: [row('الف'), row('ب', { entry: { lo: 0, hi: 0 } })] })) === 'row' && chk(F({ orders: [row('الف'), row('الف')] })) === 'twice' &&
  chk(F({ orders: [row('الف')] })) === 'count' && chk(F({ opens: [] })) === 'sales' && chk(F(), { asOf: D0 }) === 'options');
{ const DS = { stores: { 'hub.actiondesk.v1': { items: [{ kind: 'buy', sym: 'الف' }, { kind: 'buy', sym: 'ب' }, { kind: 'buy', sym: 'پ' }] } } }, sm = (o) => ({ smart: Object.assign({ on: true, asOf: D1, drop: [{ sym: 'پ' }] }, o) });
  ok('buys left out by the smart-money index are not lost buys; one that is missing without being named there is, and so is any when the index is off or of another day',
    chk(F(sm()), null, DS) === '' && chk(F(Object.assign({ orders: [row('الف')] }, sm())), null, DS) === 'count' && chk(F(sm({ on: false })), null, DS) === 'count' && chk(F(sm({ asOf: D0 })), null, DS) === 'count' && chk(F(sm({ drop: [{ sym: 'ت' }] })), null, DS) === 'count'); }
ok('a true zero passes: no buy qualified, and nothing is invented to fill it', chk(F({ orders: [], opens: [] }), null, { stores: { 'hub.actiondesk.v1': { items: [] } } }) === '');

/* ---- days that were no session ---- */
{ const c = calendar({ hist: null, desk: null, status: null, prev: { s: cal.s, q: [] }, closed: [20261222, 20261223] }), w = calendar({ hist: null, desk: null, status: null, prev: { s: cal.s, q: [] } });
  ok('forecast.json carries the days found closed, so the page counts no session there', J.toG(J.sessions(c).next(J.gd(D0))) === D1 && J.toG(J.sessions(w).next(J.gd(D0))) === 20261222, c); }
ok('a closed day that TSETMC names as its session gives no option prices', fromBundle({ v: 1, session: 20261222, live: { o1: { marketOverview: { marketActivityDEven: 20261222, marketActivityZTotTran: 0 } } }, opt: { k: [], rows: [] } }) === null);
{ const feat = { days: [{ date: D0 }, { date: 20261222 }] }, led = { asOf: 20261222, open: [{ d: D0, id: 1 }, { d: 20261222, id: 2 }] }, r = dropClosed(feat, led, cal);
  ok('option records of a holiday are taken out, the real ones stay', r.n === 2 && r.feat.days.length === 1 && r.led.open.length === 1 && r.led.open[0].id === 1 && dropClosed(feat, led, null).n === 0, r); }

/* ---- the nightly replay ---- */
{ const px = {}; for (let i = 0; i < 400; i++) px['c' + i] = [[D0, 10, 11, 9, 10, 10, 10, 100, 1000, 5]].concat(i < 350 ? [[D1, 10, 12, 10, 11, 11, 10, 200, 2200, 6]] : []);
  const q = quickOf({ session: D1, k: [], px, index: [[D0, 1], [D1, 2]] }, D1); ok('a full file gives the session as a phone sends it', q && q.kind === 'watch' && q.live.mw.marketwatch.length === 350 && q.idle.length === 50 && q.live.mw.marketwatch[0].py === 10 && q.index.length === 1);
  ok('… and nothing for a session it does not hold', quickOf({ session: D1, px, index: [] }, D2) === null); }

console.log('\nchain: ' + (n - bad) + ' of ' + n + ' checks passed'); process.exit(bad ? 1 : 0);
