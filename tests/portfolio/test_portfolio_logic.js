/* Pure-logic tests of the portfolio ledger, the graded guidance and the alert router (no browser).
 * Run: node tests/portfolio/test_portfolio_logic.js */
const path = require('path'), assert = require('assert');
global.window = global; global.Hub = {};
for (const f of ['portfolio', 'posreview', 'palerts']) require(path.resolve(__dirname, '../../hub/js/core', f + '.js'));
const PF = Hub.portfolio, PR = Hub.posreview, PA = Hub.palerts, H = 3600e3, T0 = Date.UTC(2026, 11, 8, 6, 0);   // 09:30 Tehran
let SCSTORE = null; global.Hub.util = { store: { get: (k, d) => SCSTORE || d, set: (k, v) => { SCSTORE = v; return true; } } };
require(path.resolve(__dirname, '../../hub/js/core/scorecard.js'));
const results = []; const test = (n, f) => { try { f(); results.push(['PASS', n]); } catch (e) { results.push(['FAIL', n, e.message]); } };

test('average cost, realized P/L, partial sale keeps history (no costs)', () => {
  const T = [{ at: 1, sym: 'A', side: 'buy', qty: 100, px: 10 }, { at: 2, sym: 'A', side: 'buy', qty: 100, px: 20 }, { at: 3, sym: 'A', side: 'sell', qty: 50, px: 30 }];
  const a = PF.compute(T)[0]; assert.strictEqual(a.qty, 150); assert.strictEqual(a.avg, 15); assert.strictEqual(a.realized, 750); assert.ok(a.open);
  const b = PF.compute(T.concat([{ at: 4, sym: 'A', side: 'sell', qty: 150, px: 10 }]))[0]; assert.strictEqual(b.qty, 0); assert.strictEqual(b.realized, 0); assert.ok(!b.open);   // 750 - 750
  const c = PF.compute(T.concat([{ at: 4, sym: 'A', side: 'sell', qty: 150, px: 10 }, { at: 5, sym: 'A', side: 'buy', qty: 10, px: 50 }]))[0]; assert.strictEqual(c.avg, 50, 'a new entry after a full exit starts a fresh average');
});
test('a sale larger than the holding is clamped, not negative', () => { const a = PF.compute([{ at: 1, sym: 'A', side: 'buy', qty: 10, px: 5 }, { at: 2, sym: 'A', side: 'sell', qty: 99, px: 6 }])[0]; assert.strictEqual(a.qty, 0); assert.strictEqual(a.realized, 10); });
test('migrated row without quantity: percent only, quantity declared later', () => {
  const T = [{ at: 1, sym: 'B', side: 'buy', qty: null, px: 8 }]; let b = PF.compute(T)[0]; assert.ok(b.unknown && b.open && b.avg === 8);
  b = PF.compute(T.concat([{ at: 2, sym: 'B', side: 'qtyset', qty: 40 }]))[0]; assert.ok(!b.unknown); assert.strictEqual(b.qty, 40); assert.strictEqual(b.avg, 8);
});
test('portfolio risk: concentration, heat, VaR, drawdown, correlation, no-stop list', () => {
  const d = []; for (let i = 0; i < 80; i++) d.push(20260100 + i);
  const hist = { a: { d, c: d.map((x, i) => 100 + Math.sin(i / 3) * 5 + i * 0.1) }, b: { d, c: d.map((x, i) => 50 + Math.sin(i / 3) * 2.5 + i * 0.05) } };
  const r = PF.risk([{ key: 'a', sym: 'A', cls: 'x', qty: 10, px: 108, stop: 95 }, { key: 'b', sym: 'B', cls: 'y', qty: 20, px: 54 }], hist, { cash: 500 });
  assert.ok(Math.abs(r.top1 - 1080 / 2660) < 1e-9); assert.ok(Math.abs(r.heat - 10 * 13 / 2660) < 1e-9); assert.deepStrictEqual(r.noStop, ['B']);
  assert.ok(r.var95 > 0 && r.var99 >= r.var95 && r.es95 >= r.var95 && r.maxDD < 0 && r.corr[0][1] > 0.9 && r.sessions >= 70);
});
test('grades: own rules are A, validated model is B, unvalidated can only MONITOR', () => {
  const base = { px: 100, plan: { stop: 90, tp1: 130 }, weight: 0.1, cap: null, central: { act: 'hold', tier: 1 } }, d = o => PR.decide(Object.assign({}, base, o));
  assert.deepStrictEqual([d({ px: 89 }).rec, d({ px: 89 }).grade], ['SELL', 'A']); assert.deepStrictEqual([d({ px: 131 }).rec, d({ px: 131 }).grade], ['REDUCE', 'A']);
  assert.strictEqual(d({ stale: true }).rec, 'MONITOR'); assert.strictEqual(d({ stale: true, central: { act: 'sell', tier: 1 } }).rec, 'MONITOR', 'stale data blocks every model action');
  assert.deepStrictEqual([d({ central: { act: 'sell', tier: 1 } }).rec, d({ central: { act: 'sell', tier: 1 } }).grade], ['SELL', 'B']);
  for (const tier of [2, 3, 4, null]) for (const act of ['sell', 'close', 'reduce', 'tp', 'buy', 'scale']) { const r = d({ central: { act, tier, planOk: true } }); assert.ok(r.rec === 'MONITOR' || r.rec === 'HOLD', `tier ${tier} ${act} produced ${r.rec}`); assert.notStrictEqual(r.grade, 'B'); }
  assert.strictEqual(d({ central: { act: 'scale', tier: 1, planOk: true } }).rec, 'BUY_ADD'); assert.strictEqual(d({ central: { act: 'scale', tier: 1 } }).rec, 'HOLD', 'no complete plan: no ADD');
  assert.strictEqual(d({ central: { act: 'scale', tier: 1, planOk: true }, weight: 0.3, cap: 0.25 }).rec, 'REDUCE', 'over the weight cap');
});
test('noise: a model verdict needs two different data states; an own-rule trigger is immediate', () => {
  const hold = { rec: 'HOLD', grade: 'A' }, m = { rec: 'REDUCE', grade: 'B' };
  let s = PR.step(null, hold, 's1'); s = PR.step(s, m, 's1'); assert.strictEqual(s.rec, 'HOLD'); s = PR.step(s, m, 's1'); assert.strictEqual(s.rec, 'HOLD', 'same data state does not count twice'); s = PR.step(s, m, 's2'); assert.strictEqual(s.rec, 'REDUCE');
  s = PR.step(null, hold, 's1'); s = PR.step(s, m, 's2'); s = PR.step(s, hold, 's3'); s = PR.step(s, m, 's4'); assert.strictEqual(s.rec, 'HOLD', 'a flip-flop never accumulates');
  assert.strictEqual(PR.step(PR.step(null, hold, 's1'), { rec: 'SELL', grade: 'A', immediate: true }, 's1').rec, 'SELL');
});
const P2 = [{ sym: 'AAA', key: 's:AAA', qty: 100, plan: { stop: 90, tp1: 130 } }, { sym: 'BBB', key: 's:BBB', qty: 50, plan: { stop: 180 } }];
const snap = (i, a, b, o) => Object.assign({ at: T0 + i * H, px: { AAA: a, BBB: b }, central: {}, stale: {} }, o || {});
test('A08.4 replay: quiet price wobble raises nothing', () => { const r = PA.replay(P2, [snap(0, 100, 200), snap(1, 101, 199), snap(2, 99, 202), snap(3, 103, 198), snap(4, 97, 201)]); assert.deepStrictEqual(r.delivered, []); assert.deepStrictEqual(r.digest.filter(e => e.pri < 3), []); });
test('A08.4 replay: stop, target and validated sell are delivered with grade, action and as-of; stale data is P1', () => {
  const r = PA.replay(P2, [snap(0, 100, 200), snap(1, 89, 200), snap(2, 89, 200), snap(3, 140, 200, { central: { BBB: { act: 'sell', tier: 1 } } }), snap(4, 140, 200, { central: { BBB: { act: 'sell', tier: 1 } } }), snap(5, 140, 200, { stale: { AAA: true } })]);
  const ty = r.delivered.map(e => e.type + ':' + e.sym); assert.ok(ty.includes('pos-stop:AAA'), ty.join()); assert.ok(ty.includes('pos-sell:BBB'), ty.join()); assert.ok(ty.includes('data-stale:AAA'), ty.join());
  const e = r.delivered.find(x => x.type === 'pos-stop'); assert.strictEqual(e.pri, 1); assert.strictEqual(e.grade, 'A'); assert.ok(e.action.fa && e.asOf && e.body.fa);
  assert.strictEqual(r.delivered.filter(x => x.type === 'pos-stop').length, 1, 'the same stop alert is not repeated');
});
test('A08.4 replay: unvalidated model change never delivers an instruction (grade C stays out of P1/P2)', () => {
  const r = PA.replay(P2, [snap(0, 100, 200), snap(1, 100, 200, { central: { AAA: { act: 'sell', tier: 3 } } }), snap(2, 100, 200, { central: { AAA: { act: 'sell', tier: 3 } } }), snap(3, 100, 200, { central: { AAA: { act: 'sell', tier: 3 } } })]);
  assert.ok(r.delivered.every(e => e.grade !== 'C' || e.pri === 3), JSON.stringify(r.delivered.map(e => e.type))); assert.ok(!r.events.some(e => e.type === 'pos-sell'));
});
test('router: P2 daily cap, quiet hours go to the digest, P1 ignores both, cooldown dedupes', () => {
  const mk = (id, pri, type) => ({ id, type: type || (pri === 1 ? 'pos-stop' : 'pos-target'), pri, sym: 'X', title: { fa: 't', en: 't' }, body: { fa: 'b', en: 'b' }, asOf: 1 });
  let S = { set: { p2cap: 2 } }, day = T0 + 2 * H;   // 11:30 Tehran
  let r = PA.route([mk('a', 2), mk('b', 2), mk('c', 2), mk('p1', 1)], S, day); assert.deepStrictEqual(r.deliver.map(e => e.id), ['a', 'b', 'p1']); assert.deepStrictEqual(r.digest.map(e => e.id), ['c']);
  r = PA.route([mk('a', 2)], r.S, day + H); assert.strictEqual(r.deliver.length, 0, 'duplicate inside the cooldown'); assert.strictEqual(r.dropped[0].why, 'duplicate within cooldown');
  const night = Date.UTC(2026, 11, 8, 21, 0);   // 00:30 Tehran
  r = PA.route([mk('n2', 2), mk('n1', 1, 'app-fail')], { set: {} }, night); assert.deepStrictEqual(r.deliver.map(e => e.id), ['n1']); assert.deepStrictEqual(r.digest.map(e => e.id), ['n2']);
  r = PA.route([mk('off', 2)], { set: { types: { 'pos-target': false } } }, day); assert.strictEqual(r.deliver.length, 0); assert.strictEqual(r.dropped[0].why, 'switched off');
});
test('digest: once per Tehran day after the set time, then the queue is empty', () => {
  let S = PA.route([{ id: 'd1', type: 'pos-info', pri: 3, sym: 'X', title: { fa: 't' }, body: { fa: 'b' }, asOf: 1 }], {}, T0).S;
  assert.strictEqual(PA.digest(S, T0), null, '09:30 is before 13:30'); const noon = Date.UTC(2026, 11, 8, 10, 30); let d = PA.digest(S, noon); assert.ok(d && d.items.length === 1); assert.strictEqual(PA.digest(d.S, noon + H), null, 'only once a day');
});
test('A08.3 track record of position calls: grades up/down views against the realised return, gross, with the base rate; unscored rows are pending', () => {
  const row = (dir, ok, h, ret) => ['k', 'S', 'stock', h, dir, ok, ok ? 'ok' : 'nobt', 20260101, 100, ret, ret == null ? 0 : 20260201];
  SCSTORE = { v: 'sc1', at: 5, items: [row(1, 1, 's', 0.10), row(1, 1, 's', -0.05), row(1, 0, 'm', 0.02), row(-1, 1, 's', -0.04), row(-1, 0, 'm', 0.03), row(-1, 0, 'm', -0.01), row(1, 0, 'l', null), row(0, 0, 's', 0.01)] };
  const C = Hub.scorecard.calls(); assert.strictEqual(C.rows, 8); assert.strictEqual(C.pending, 1); assert.strictEqual(C.scored, 7); assert.strictEqual(C.calls, 6);   // the flat view is not a call
  assert.ok(Math.abs(C.base - 4 / 7) < 1e-9, 'base rate = share of ALL scored rows that rose'); assert.strictEqual(C.overall.n, 6); assert.strictEqual(C.overall.right, 4);   // +10, +2(up), -4(down), -1(down) are right
  const up = C.groups.find(g => g.call === 'HOLD / ADD' && g.grade === 'B' && g.h === 'all'), dn = C.groups.find(g => g.call === 'SELL / REDUCE' && g.grade === 'B' && g.h === 'all');
  assert.deepStrictEqual([up.n, up.right, dn.n, dn.right], [2, 1, 1, 1]); assert.ok(/نمونهٔ کم/.test(up.verdict), 'fewer than 30 calls never gets a verdict'); assert.ok(up.ci[0] < 0.5 && up.ci[1] > 0.5);
  assert.strictEqual(C.actionable.n, 3); assert.ok(Math.abs(C.overall.avg - (0.10 - 0.05 + 0.02 + 0.04 - 0.03 + 0.01) / 6) < 1e-9, 'average is gross: no costs');
  SCSTORE = null; const E = Hub.scorecard.calls(); assert.strictEqual(E.scored, 0); assert.strictEqual(E.base, null);
});
(async () => {
  results.forEach(r => console.log(r.join(' | '))); process.exit(results.some(r => r[0] === 'FAIL') ? 1 : 0);
})();
