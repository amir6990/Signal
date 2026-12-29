// The individual money of the Altis home page (scripts/market/money.mjs): computed from the engine's read of a session and laid over dash.json and all.json.
// Small made-up data, then the published files as they are.
import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert'; import { fileURLToPath } from 'node:url';
import { compute, overlay, fromLive, namesOf, NOTE } from '../../scripts/market/money.mjs';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS', m); };

const D = [20261214, 20261215, 20261216, 20261219], N0 = 400, code = (i) => String(10000 + i), sect = (i) => 'صنعت' + (i % 5);
const watch = Array.from({ length: N0 }, (_, i) => ({ symbol: 'ن' + i + 'ا', name: 'شرکت ' + i, insCode: code(i), csName: sect(i) }))
  .concat([{ symbol: 'صندوق', insCode: '900', ftype: 'fixed', cs: '68' }, { symbol: 'طلا', insCode: '901', ftype: 'gold', cs: '68' }, { symbol: 'ن0ا2', insCode: '902', csName: 'x' }]);
const N = namesOf(watch); ok(N.shares.size === N0 && N.funds.size === 2 && !N.shares.has('902') && !N.funds.has('902'), 'shares and funds apart; the block board of a share is not counted again');
const K = ['date', 'val', 'close', 'chg', 'bi', 'si', 'bc', 'sc'], val = (i) => 2e10 + i * 1e8, row = (d, i, s = 1) => [d, val(i), 1000, 0.01, 0.6 * val(i), (0.6 - s * (i % 2 ? 0.1 : -0.05)) * val(i), 100, 50];
const R = { v: 1, last: 20261219, dates: D, k: K, px: Object.fromEntries(Array.from({ length: N0 }, (_, i) => [code(i), D.filter((d) => d !== 20261216).map((d) => row(d, i))])) };
const P = compute({ R, N, seed: [[20261212, 5e14, 3e13, 755, 1, 2, 3]] }), want = Array.from({ length: N0 }, (_, i) => (i % 2 ? 0.1 : -0.05) * val(i)).reduce((a, b) => a + b, 0);
ok(P.date === 20261219 && P.jdate === '1405/09/28' && P.src === 'store' && Math.abs(P.shares.net - want) < 1e7 && P.shares.nFlow === N0 && P.shares.bic === 100 * N0, 'the newest session: net is what individuals bought less what they sold');
ok(Math.abs(P.shares.pw - (P.shares.bi / P.shares.bic) / (P.shares.si / P.shares.sic)) < 1e-3, 'buying power is money per buyer over money per seller');
ok(P.gap.join() === '20261216' && P.hist.map((x) => x[0]).join() === '20261212,20261214,20261215,20261219' && P.hist[0][4] === 1, 'a session nobody read is named and left out of the line, never filled with a guess; the older line stays');
ok(P.inflow.length === 10 && P.inflow[0].s === 'ن399ا' && P.outflow[0].net < 0 && P.inflow.every((x, i, a) => !i || x.net <= a[i - 1].net), 'the two lists are ranked by net money');
ok(Object.keys(P.inflow[0]).sort().join() === 'ind,n,net,s' && P.k.join() === 'ins,net,pw,big' && P.r.every((x) => x.length === 4 && (x[3] === 0 || x[3] === 1)), 'no volume, price, traded value or count of a single share is published');
assert.throws(() => compute({ R: { ...R, last: 20261216 }, N })); ok(true, 'a session without a read is refused, so the page keeps its last figures and the job reports it');

// a whole market read of the same session: funds too
const mk = (d, f = 1) => ({ ov: { 1: { date: d } }, mw: { k: ['ins', 'vol', 'val'], r: [...Array(N0).keys()].map((i) => [code(i), 1e6 * f, val(i) * f]).concat([['900', 1e6, 4e10], ['901', 1e6, 6e10]]) },
  ct: { k: ['ins', 'buyIc', 'sellIc', 'buyIv', 'sellIv'], r: [...Array(N0).keys()].map((i) => [code(i), 100, 50, 6e5 * f, 5e5 * f]).concat([['900', 9, 9, 2e5, 5e5], ['901', 9, 9, 7e5, 5e5]]) } });
const Q = compute({ R, reads: [mk(20261218), mk(20261219, 0.7), mk(20261219)], N, prev: P }), F = Object.fromEntries(Q.funds.map((x) => [x.t, x.net]));
ok(Q.src === 'read' && Q.shares.nFlow === N0 && Math.abs(F.fixed + 1.2e10) < 1e7 && Math.abs(F.gold - 1.2e10) < 1e7 && Q.hist.at(-1)[4] === F.fixed, 'volume times the average price of the session; funds by type');
const rows = new Map(Object.entries(R.px).map(([k, L]) => [k, { val: L.at(-1)[1] }]));
ok(!fromLive(mk(20261218), 20261219, rows) && !fromLive(mk(20261219, 0.7), 20261219, rows) && !!fromLive(mk(20261219), 20261219, rows), 'a read of another day, or one made before the close, is not used');
const R2 = JSON.parse(JSON.stringify(R)); for (let i = 0; i < N0; i++) R2.px[code(i)].push(row(20261216, i)); const S = compute({ R: R2, N, prev: Q });
ok(S.src === 'read' && S.shares.net === Q.shares.net && S.funds.length === 2 && !S.gap.length && S.hist.some((x) => x[0] === 20261216), 'a refill the same evening closes the gap of the line and keeps the whole read of the day');

// over the page
const page = (m) => ({ asOf: { date: 20261216 }, money: m, top: { inflow: [1] }, sectors: [{ name: sect(1), net: 1 }, { name: 'دیگر', net: 5 }], notes: ['الف', 'ارزش ورود و خروج پول حقیقی، قدیم'] });
const all = () => ({ k: ['ins', 's', 'n', 'ind', 'td', 'net', 'pw', 'p'], r: [[code(1), 'ن1ا', 'شرکت', sect(1), 1, 7, 7, 10], [code(6), 'ن6ا', 'شرکت', sect(1), 1, 7, 7, 10], ['77', 'نو', '', 'دیگر', 1, 7, 7, 10]] });
let d = page({ date: 20261212 }), a = all(); ok(overlay(d, a, Q) && d.money.date === 20261219 && d.money.est === 1 && d.top.inflow === Q.inflow && a.r[0][5] === Q.r[1][1] && a.r[2][5] === null, 'the page gets the new session; a share without a read gets none, not an old figure');
ok(d.sectors[0].net === Q.r[1][1] + Q.r[6][1] && d.sectors[1].net === null && d.top.power.length === 2 && d.notes.join() === 'الف,' + NOTE, 'industries, the power list and the notes follow');
d = page({ date: 20261219 }); ok(!overlay(d, all(), Q) && d.money.shares === undefined, "TSETMC's own settled values of the same session are not replaced");
d = page({ date: 20261219, est: 1 }); ok(overlay(d, all(), Q), 'an earlier computation of the same session is');

// the published files
const f = (x) => path.join(ROOT, 'market/data', x);
if (fs.existsSync(f('engine/money.json'))) {
  const M = JSON.parse(fs.readFileSync(f('engine/money.json'), 'utf8')), DA = JSON.parse(fs.readFileSync(f('dash.json'), 'utf8')), txt = JSON.stringify(M);
  ok(M.shares.nFlow > 500 && M.r.length === M.shares.nFlow && M.k.join() === 'ins,net,pw,big' && !/"(vol|val|close|bi|si|bc|sc)":\[/.test(txt) && M.inflow.every((x) => Object.keys(x).length === 4), 'money.json holds computed figures only');
  ok(DA.money && DA.money.date >= M.date, 'the home page shows this session or a newer one');
  ok(Math.abs(M.r.reduce((s, x) => s + x[1], 0) - M.shares.net) < 1e7 * M.r.length, "the market's net is the sum of the shares'");
}
console.log(n + ' checks passed');
