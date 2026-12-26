// What starts the day's list with no device in Iran on (scripts/market/brsclose.mjs), what the phone reminder does then (nudge.mjs), and what the
// line under the menu says when the cloud's own read is the newest (market/live.js). Pure decisions, no network.
// Usage: node tests/market/test_brsclose.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm'; import { createRequire } from 'node:module';
import { decide, TRIES } from '../../scripts/market/brsclose.mjs'; import * as NU from '../../scripts/market/nudge.mjs';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };
const at = (hm, day = '2026-12-27') => Date.parse(day + 'T' + hm + ':00+03:30'), D = 20261227, P = 20261226;   // Sunday 1405/10/06, Tehran times
const S = (hm, o) => Object.assign({ now: at(hm), ix: { date: D, open: false }, fault: null, desk: P, opt: P, runs: [], optRuns: [] }, o), run = (hm, status = 'completed', end = hm) => ({ status, at: at(hm), end: at(end) });

ok(decide(S('02:00')).do === 'end' && decide(S('12:40')).do === 'wait' && decide(S('12:40')).ask === 22 * 6e4, 'before 13:02 nothing is asked of BrsApi');
ok(decide(S('13:03')).do === 'engine', 'the session is closed and the desk is of yesterday: the engine is started');
ok(decide(S('13:03', { ix: { date: D, open: true } })).do === 'wait' && decide(S('13:03', { ix: { date: P, open: false } })).do === 'wait' && decide(S('13:03', { ix: null })).do === 'wait', 'market still open, date not turned yet, or no answer: wait and look again');
ok(decide(S('14:01', { ix: { date: P, open: false } })).do === 'end', 'a holiday: BrsApi still names the earlier session at 14:00, nothing is started');
ok(decide(S('13:06', { runs: [run('13:03', 'in_progress')] })).do === 'wait' && decide(S('13:06', { runs: [run('13:03', 'queued')] })).do === 'wait', 'a run that is going is left alone, whoever started it');
ok(decide(S('13:12', { runs: [run('13:03', 'completed', '13:09')] })).do === 'wait' && decide(S('13:20', { runs: [run('13:03', 'completed', '13:09')] })).do === 'engine', 'a run that ended without a list: tried again ten minutes later');
ok(decide(S('14:20', { runs: [run('13:03'), run('13:20'), run('13:40')] })).do === 'end' && TRIES === 3, 'three tries without a list: it stops, the status says why');
ok(decide(S('13:20', { runs: [run('08:10'), run('12:10')] })).do === 'engine', 'runs of the morning do not count as tries');
for (const f of ['key', 'plan', 'quota']) assert.equal(decide(S('13:03', { ix: null, fault: f })).do, 'end'); ok(/سهمیه/.test(decide(S('13:03', { ix: null, fault: 'quota' })).why), 'key refused, plan over or quota used up: it ends and says which');
ok(decide(S('13:06', { ix: null, fault: 'down' })).do === 'wait', 'BrsApi not reachable for a moment: asked again');
ok(decide(S('13:25', { desk: D, ix: null })).do === 'options', 'the list is there: the option orders are started next');
ok(decide(S('13:28', { desk: D, optRuns: [run('13:25', 'in_progress')] })).do === 'wait' && decide(S('13:28', { desk: D, opt: D })).do === 'end', 'option orders being built: wait; both there: done');
ok(decide(S('14:28', { desk: D, optRuns: [run('13:25'), run('13:50')] })).do === 'end' && decide(S('14:36')).do === 'end', 'it never runs on: two tries for the options, and 14:35 is the end');

// the reminder to the phone: held back while the cloud builds the list itself, sent when that did not work
const page = (hm, o) => ({ asOf: Object.assign({ date: D, open: false, read: new Date(at(hm)).toISOString(), src: 'BrsApi' }, o) });
ok(NU.final(page('13:05')) === 0 && NU.final(page('13:05', { src: 'TSETMC' })) === D && NU.final(page('12:20', { src: 'TSETMC' })) === 0, 'a BrsApi page alone does not mean that the list has its data; a page read before the close never did');
const brs = { ok: true, session: D };
ok(NU.building(brs, at('13:10')) && !NU.building(brs, at('14:10')) && !NU.building({ ok: false, session: D }, at('13:10')) && !NU.building({ ok: true, session: P }, at('13:10')) && !NU.building(null, at('13:10')), '13:10 is held back when BrsApi brought the session, 14:10 is not');
{ const res = (status, j) => ({ ok: status < 300, status, json: async () => j, text: async () => '' }); let sent = 0;
  const subs = { sha: 's', content: Buffer.from(JSON.stringify({ subs: [{ endpoint: 'https://web.push.apple.com/Q' }] })).toString('base64') };
  const go = (hm, desk) => NU.run({ gh: async (m, p) => (/subs/.test(p) ? res(200, subs) : res(404, {})), fetchFn: async () => { sent++; return res(201, {}); }, nowMs: at(hm), secret: '123456789:' + 'k'.repeat(35), names: [], desk: { deskAsOf: desk }, dash: page('12:30'), brs, prev: null });
  let o = await go('13:10', '2026-12-26'); ok(sent === 0 && o.day.why === 'brsapi', 'no needless push at 13:10');
  o = await go('14:10', '2026-12-26'); ok(sent === 1 && o.day.why === 'missing', 'the list is still not there at 14:10: the phone is woken, as before');
  o = await go('14:10', '2026-12-27'); ok(sent === 1 && o.day.why === 'arrived', 'the list is there: no push'); }

// the line under the menu
{ const R = createRequire(import.meta.url), win = { MKJ: R('../../market/jcal.js'), MK: { fa: String, esc: String }, AltisLiveCore: R('../../market/livecore.js') };
  const ctx = { window: win, document: { getElementById: () => null, addEventListener() {}, hidden: true }, navigator: {}, setInterval() {}, setTimeout() {}, addEventListener() {}, console, Date, Promise, JSON, Object, Number, String }; win.addEventListener = () => {};
  try { vm.runInNewContext(fs.readFileSync('market/live.js', 'utf8'), ctx); } catch (e) { if (!win.AltisLive) throw e; }
  const F = win.AltisLive.fromCloud, a = (hm, o) => page(hm, o).asOf;
  ok(F(a('11:00', { open: true }), at('11:15')) && !F(a('11:00', { open: true }), at('11:40')), 'during the session: a BrsApi page is current for 25 minutes');
  ok(F(a('13:10'), at('22:00')) && F(a('13:10'), at('08:30', '2026-12-28')) && !F(a('13:10'), at('10:00', '2026-12-28')), 'after the close: current until the next session opens');
  ok(F(page('13:10', { date: 20261223, read: '2026-12-23T09:45:00Z' }).asOf, at('20:00', '2026-12-25')), 'and over a Thursday and Friday');
  ok(!F(a('13:10', { src: 'TSETMC' }), at('13:12')) && !F(a('12:20'), at('15:00')) && !F(null, at('13:12')), 'any other page keeps the line that the update failed'); }
console.log('\nstart after the close: ' + n + ' checks passed');
