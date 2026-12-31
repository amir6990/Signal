// Money flow and smart money: the refill of missing sessions (desk/brs-hist.mjs), the filter of the short buys (forecast.mjs smartOf) and, when the
// file is there, the page's data (engine/smart.json). No network. Usage: node tests/market/test_smart.mjs [smart.json]
import assert from 'node:assert'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), at = (...f) => path.join(ROOT, ...f);
const BH = await import(at('scripts/market/engine/desk/brs-hist.mjs')), FC = await import(at('scripts/market/forecast.mjs'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };

/* the refill */
const row = (date, v) => ({ date, Buy_CountI: 10, Buy_CountN: 1, Sell_CountI: '1,020', Sell_CountN: 0, Buy_I_Volume: v, Buy_N_Volume: 5, Sell_I_Volume: v, Sell_N_Volume: 5 });
let r = BH.rowsOf(JSON.stringify([row('1405-09-24', 7), row('1405/09/25', 8), row('1405-09-23', 9)]), '77', [20261215, 20261216]);
ok(Object.keys(r).join() === '20261215,20261216' && r[20261215].buy_I_Volume === 7 && r[20261215].sell_CountI === 1020 && r[20261215].insCode === '77' && r[20261215].buy_I_Value === null, 'only the missing sessions are kept, in the field names of the store; a value that is not given stays empty');
let asked = 0; const get = async (p, q) => { asked++; if (q.l18 === 'بد') throw new Error('x'); return JSON.stringify([row('1405-09-24', 7)]); };
r = await BH.refill({ need: { days: [], names: [['1', 'الف']] }, get, say: () => {} }); ok(asked === 0, 'no missing session, no request');
r = await BH.refill({ need: { days: [20261215], names: [['1', 'الف'], ['2', 'بد'], ['3', 'ج']] }, get, say: () => {} }); ok(r.out[20261215].length === 2 && r.bad === 1, 'one name that fails does not stop the rest');
r = await BH.refill({ need: { days: [20261215], names: [['1', 'الف'], ['2', 'ب']] }, get: async () => { const e = new Error('q'); e.fault = 'quota'; throw e; }, say: () => {} }); ok(r.n === 1, 'a used-up quota stops the refill at once');
{ let live = 0, top = 0; const slow = async (p, q) => { live++; top = Math.max(top, live); await new Promise((z) => setTimeout(z, 3)); live--; return get(p, q); }; r = await BH.refill({ need: { days: [20261215], names: Array.from({ length: 12 }, (_, i) => ['' + i, 'ا' + i]) }, get: slow, lanes: 3, say: () => {} });
  ok(top === 3 && r.n === 12 && new Set(r.out[20261215].map((x) => x.insCode)).size === r.out[20261215].length, 'three names are asked side by side, each once'); }
let clock = 0; r = await BH.refill({ need: { days: [20261215], names: Array.from({ length: 50 }, (_, i) => ['' + i, 'ا' + i]) }, get, minutes: 1, now: () => (clock += 1e4), say: () => {} }); ok(r.n > 0 && r.n < 10, 'a slow service does not hold the job: it stops at its time limit and keeps what came');

/* the filter of the short buys */
const k = ['ins', 's', 'lab', 'p', 'q', 'v20'], S = (o) => Object.assign({ v: 1, asOf: 20261228, k, gate: { on: true, gain: 0.002 }, r: [['1', 'بالا', 0, 0.56, 0.95, 9], ['2', 'پایین', 2, 0.45, 0.1, 5], ['3', 'مرز', 4, 0.5, 0.5, 5], ['4', 'بی‌امتیاز', -1, null, null, 1], ['5', 'خروج', 3, 0.44, 0.05, 2]] }, o);
const day = '۱۴۰۵/۱۰/۰۷', m = { asOf: '2026-12-28', dataThrough: day }, mk = () => ['بالا', 'پایین', 'مرز', 'بی‌امتیاز', 'نامعلوم'].map((s) => ({ kind: 'buy', sym: s })).concat([{ kind: 'sell', sym: 'پایین' }]);
let q = FC.smartOf(S(), mk(), m, {});
ok(q.on && q.n === 5 && q.drop.map((x) => x.sym).join() === 'پایین,مرز', 'the lower half is left out; a share without a score stays');
ok(q.warn.map((x) => x.sym).join() === 'خروج,پایین', 'the lowest fifth is the warning for holders, weakest first');
const z = FC.smartOf(S({ r: [['1', 'بالا', 2, 0.44, 0.1, 9], ['2', 'پایین', 0, 0.56, 0.9, 5]] }), mk(), m, q.hist); ok(z.drop.map((x) => x.sym).join() === 'پایین,مرز', "a list's decision is made once and never again");
q = FC.smartOf(S({ gate: { on: false, gain: -0.001 } }), mk(), m, {}); ok(!q.on && q.why === 'off' && !q.drop.length && !q.hist[day], 'the filter whose own record of the last 250 sessions is not positive leaves the list alone');
ok(FC.smartOf(null, mk(), m, {}).why === 'missing' && FC.smartOf(S({ asOf: 20261227 }), mk(), m, {}).why === 'other-day' && !FC.smartOf(S({ asOf: 20261227 }), mk(), m, {}).warn, 'no file, or a file of another session: the list is published whole and says so');
const old = {}; for (let i = 0; i < 30; i++) old['1405/08/' + String(i + 1).padStart(2, '0')] = ['x']; ok(Object.keys(FC.smartOf(null, [], m, old).hist).length === 14, 'the record of past lists stays short');
const D = JSON.parse(fs.readFileSync(at('market/data/engine/actiondesk.json'), 'utf8')).stores['hub.actiondesk.v1'], dm = D.meta, asOf = Number(dm.asOf.replace(/-/g, '')), B = (D.log || []).filter((x) => x.kind === 'buy' && x.date === dm.dataThrough);
const now = Date.parse(dm.asOf + 'T12:00:00Z'), F0 = FC.build({ desk: D, now }), // since VD.OFF the short buys stand in info, not in orders; the filter works on them all the same
  buys = (F) => F.orders.concat((F.info || { short: [] }).short).filter((o) => o.kind === 'buy').map((o) => o.sym), b0 = buys(F0);
if (b0.length > 1) {
  const sm = S({ asOf, r: b0.map((s, i) => [String(i), s, i % 2 ? 4 : 0, 0.5, i % 2 ? 0.2 : 0.9, 1]) }), F1 = FC.build({ desk: D, now, smart: sm }), b1 = buys(F1);
  ok(b1.join() === b0.filter((s, i) => !(i % 2)).join() && F1.orders.filter((o) => o.kind !== 'buy').length === F0.orders.filter((o) => o.kind !== 'buy').length, 'on the real list: only the short buys change, sells and options stay');
  ok(!F1.opens.some((o) => o.date === dm.dataThrough && !b1.includes(o.sym)) && F1.opens.filter((o) => o.date !== dm.dataThrough).length === F0.opens.filter((o) => o.date !== dm.dataThrough).length, 'a share that was left out is not announced for sale later; older lists are as they were');
} else console.log('SKIP the list in the repository has no two buys');
ok(F0.smart.why === 'missing' && b0.length === new Set(B.map((x) => x.sym)).size, 'without the file every short buy of the desk is published');

/* the page's data */
const f = process.argv[2] || at('market/data/engine/smart.json');
if (fs.existsSync(f)) {
  const J = JSON.parse(fs.readFileSync(f, 'utf8')), K = {}; J.k.forEach((x, i) => { K[x] = i; }); const L = J.r.filter((x) => x[K.lab] >= 0), share = (g) => L.filter((x) => g.includes(x[K.lab])).length / L.length;
  ok(J.v === 1 && J.r.length > 300 && J.r.every((x) => x.length === J.k.length) && new Set(J.r.map((x) => x[K.ins])).size === J.r.length, 'smart.json: every share once, every row complete (' + J.r.length + ')');
  ok(L.length > 100 && Math.abs(share([0, 1]) - 0.2) < 0.02 && Math.abs(share([2, 3]) - 0.2) < 0.02, 'smart.json: a fifth of the scored shares at each end');
  ok(L.every((x) => x[K.p] === null || (x[K.p] > 0.3 && x[K.p] < 0.7)), 'smart.json: probabilities are modest, as in the test');
  ok(J.r.every((x) => [1, 5, 20, 60].every((w) => x[K['nr' + w]] === null || Math.abs(x[K['nr' + w]]) <= 1)), 'smart.json: a net flow never exceeds the traded amount');
  ok(!J.k.some((x) => /volume|value|count|close|price/i.test(x)), "smart.json: no group's own volumes, values or counts and no price");
  ok(Object.keys(J.weights.SMI.w).every((x) => J.ind.includes(x)) && ['nf5', 'nf20', 'nf60'].every((x) => J.weights.SMI.w[x] == null), 'smart.json: net money flow, which failed the test, has no weight');
  const h = path.join(path.dirname(f), 'smart-hist.json'); if (fs.existsSync(h)) { const H = JSON.parse(fs.readFileSync(h, 'utf8')); ok(H.asOf === J.asOf && Object.values(H.s).every((s) => ['n', 'p'].every((x) => s[x].length === H.d.length)), 'smart-hist.json: one figure a session, of the same day'); }
} else console.log('SKIP smart.json is not there yet');
console.log(n + ' checks passed');
