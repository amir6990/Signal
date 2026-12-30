// Altis engine · gold, currency and crypto signals: scripts/market/engine/assets/{rules,run}.mjs and their part of the page. No network.
// Usage: node tests/market/test_engine_assets.mjs
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const K = await import(path.join(ROOT, 'scripts/market/engine/assets/rules.mjs')), R = await import(path.join(ROOT, 'scripts/market/engine/assets/run.mjs'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };
const rd = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const dayOf = (i) => { const d = new Date(Date.UTC(2014, 0, 1) + i * 864e5); return d.getUTCFullYear() * 1e4 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };
let seed = 5; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }, gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());

/* ---------- no rule may see the future ---------- */
const walk = [100]; for (let i = 1; i < 900; i++) walk.push(walk[i - 1] * Math.exp(0.012 * gauss()));
const b = walk.map((x, i) => Math.sin(i / 17) * 0.05 + 0.03 * gauss());
let peek = 0; for (const [k, r] of Object.entries(K.RULES)) { const full = r.f(walk, b).p; for (const t of [300, 411, 555, 702, 898]) { const cut = r.f(walk.slice(0, t + 1), b.slice(0, t + 1)).p; for (let i = 0; i <= t; i++) if (cut[i] !== full[i]) peek++; } if (!full.some((x) => x) ) console.log('  (never in on the random walk: ' + k + ')'); }
ok(peek === 0, 'rules: a position decided on day t is the same with or without the days after t (all ' + Object.keys(K.RULES).length + ' rules)');

/* ---------- the back-test arithmetic, by hand ---------- */
{ const rows = [100, 110, 121, 100, 90, 95].map((c, i) => [dayOf(i), c]), q = K.run(rows, [1, 1, 0, 0, 0, 0], 0.02, 1);
  // decided at day 0, bought at the close of day 1 (110); switched off at day 2, sold at the close of day 3 (100)
  ok(q.tr.length === 1 && q.tr[0].i === 1 && q.tr[0].x === 3 && Math.abs(q.tr[0].r - (100 / 110 - 1 - 0.02)) < 1e-12, 'back-test: bought and sold at the close after the decision, round-trip cost taken off');
  const P = K.pool([q], 0.02); ok(Math.abs(P.reduce((s, x) => s + x.s, 0) - (121 / 110 - 1 + 100 / 121 - 1 - 0.02)) < 1e-12, 'back-test: the daily record holds the same days and the same cost'); }
{ const rows = [[1, 100], [2, 101], [3, 4], [4, 102], [5, 101], [6, 103], [7, 104], [8, 105]]; ok(K.clean(rows).length === 7 && !K.clean(rows).some((r) => r[1] === 4), 'data: a mistyped quote is dropped, real moves stay'); }

/* ---------- the chance test: skill is seen, luck is not ---------- */
{ const c = [100], pos = []; for (let i = 1; i < 1500; i++) c.push(c[i - 1] * Math.exp(0.01 * gauss())); for (let t = 0; t < 1500; t++) pos.push(t + 2 < 1500 && c[t + 2] > c[t + 1] ? 1 : 0);
  const rows = c.map((x, i) => [dayOf(i), x]), blind = pos.map((_, i) => (Math.floor(i / 40) % 2)); const g = K.shiftTest([K.run(rows, pos, 0)], 0, 0, 99999999), l = K.shiftTest([K.run(rows, blind, 0)], 0, 0, 99999999);
  ok(g.p < 0.005 && l.p > 0.05, 'chance test: perfect timing passes (' + g.p.toFixed(4) + '), a fixed on-off pattern on a random walk does not (' + l.p.toFixed(2) + ')'); }

/* ---------- the published data ---------- */
const ref = rd('market/data/engine/ref.json'), store = rd('hub/data/tgju.json'), hist = rd('market/data/engine/crypto-hist.json');
const pub = rd('market/data/engine/assetsig.json'), now = Date.parse(pub.builtAt);
const J1 = R.build({ ref, store, hist, prev: null, now });
ok(Object.keys(J1.cls).length === 4 && J1.assets.length === 16 && Object.values(J1.cls).every((c) => !c.fails.includes('error')), 'build: four classes, sixteen assets, every test ran');
ok(J1.assets.every((a) => (a.sig ? ((J1.cls[a.cls].passed && a.own.ok) || (a.sig.side === 'sell' && a.bought)) && a.age < J1.fresh && !a.no.length : a.no.length)), 'build: a signal only from a class that passed, on an asset that passed, just switched; every other asset has a reason');
ok(Object.values(J1.cls).every((c) => c.passed === !c.fails.length && (!c.passed || (c.v.rec.p <= 0.05 && c.v.rec.c2 > 0 && c.v.rec.dd >= c.v.rec.holdDd && c.v.rec.last2 > 0))), 'build: «passed» means every line of the gate, with its numbers');
ok(R.GATE.p === 0.015 && R.GATE.pKeep === 0.05 && R.GATE.pf === 1.3 && R.GATE.years === 0.6 && R.GATE.n === 30 && R.GATE.ownN === 8, 'gate: the lines are the ones written down before the test, the chance line only tighter');
{ // the chance line pays for being asked every day: the running score as a Brownian motion over the years of record, from ten at the launch to fifteen; its odds of touching the line on any day
  const D0 = 9.98, days = Math.round((Date.UTC(2031, 11, 31) - Date.UTC(2026, 11, 24)) / 864e5), runs = 12000, sd = Math.sqrt(1 / 365.25), rt = Array.from({ length: days + 1 }, (_, i) => Math.sqrt(D0 + i / 365.25)); let a = 0, b5 = 0, sp = null;
  let s1 = 7; const u = () => { s1 = (s1 + 0x6D2B79F5) | 0; let t = Math.imul(s1 ^ s1 >>> 15, 1 | s1); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const g = () => { if (sp !== null) { const x = sp; sp = null; return x; } const r = Math.sqrt(-2 * Math.log(1 - u())), q = 2 * Math.PI * u(); sp = r * Math.sin(q); return r * Math.cos(q); };
  for (let r = 0; r < runs; r++) { let w = g() * rt[0], m = w / rt[0]; for (let i = 1; i <= days; i++) { w += sd * g(); const z = w / rt[i]; if (z > m) m = z; } if (m >= 2.1701) a++; if (m >= 1.6449) b5++; } // the scores a chance of 1.5% and of 5% stand for
  ok(R.PLAN.first === 20261224 && R.PLAN.last === 20311231 && a / runs <= R.PLAN.alpha && b5 / runs > 2 * R.PLAN.alpha, 'gate: read every day for five years, luck crosses the 1.5% line in ' + (100 * a / runs).toFixed(1) + '% of cases (a 5% line: ' + (100 * b5 / runs).toFixed(1) + '%)'); }
{ const D = (d) => Date.UTC(Math.floor(d / 1e4), Math.floor(d / 100) % 100 - 1, d % 100, 6), day = (i) => { const d = new Date(Date.UTC(2026, 11, 24) + i * 864e5); return d.getUTCFullYear() * 1e4 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };
  // every new close is a new reading; the same closes give the same verdict and no second reading
  const up = JSON.parse(JSON.stringify(ref)); for (const [k] of R.CLASSES.gold.list) { const q = up.series[k]; if (q) q.push([day(1), q[q.length - 1][1] * 1.01], [day(2), q[q.length - 1][1] * 1.02]); }
  const A = R.build({ ref: up, store, hist, prev: J1, now: D(day(2)) }), B = R.build({ ref: up, store, hist, prev: A, now: D(day(3)) }), C = R.build({ ref: up, store, hist, prev: B, now: D(day(3)) + 36e5 }), m = (j) => j.cls.gold.mon.map((x) => x[0]);
  ok(A.cls.gold.v.look === day(1) && B.cls.gold.v.look === day(2) && m(B).slice(-2).join() === [day(1), day(2)].join() && JSON.stringify(C.cls.gold) === JSON.stringify(B.cls.gold), 'watch: a verdict with every new close, each kept once');
  // a class that holds a pass is dropped on the day a line breaks: gold's chance figure is over the keeping line too
  const P = JSON.parse(JSON.stringify(J1)); P.cls.gold.passed = true; P.assets[0].bought = P.assets[0].since; const F = R.build({ ref, store, hist, prev: P, now }), L = F.cls.gold.log;
  ok(!F.cls.gold.passed && L.length === 1 && L[0].to === 0 && L[0].d === F.cls.gold.v.look && L[0].why.join() === 'p' && F.assets[0].bought === F.assets[0].since && !F.assets[0].sig, 'watch: a class that passed is dropped the day a line breaks, with the day and the reason; the buy given before stays on record');
  // and that buy still gets its sell order when the rule switches off, although the class holds no pass (bitcoin's rule went out on 2026-10-07)
  const s0 = J1.assets.find((a) => a.key === 'x:btc').since, at = D(s0) + 864e5, sell = (prev) => R.build({ ref, store, hist, prev, now: at }), G = sell({ assets: [{ key: 'x:btc', bought: 20260901 }] }), Z = sell(null), x = (j) => j.assets.find((a) => a.key === 'x:btc');
  ok(!G.cls.crypto.passed && x(G).sig && x(G).sig.side === 'sell' && !x(Z).sig, 'watch: a buy given before gets its sell order also after the class was dropped; nobody else does');
  const E = R.build({ ref, store, hist, prev: null, now: D(20320301) }); ok(Object.values(E.cls).every((c) => !c.passed && c.fails[0] === 'plan'), 'watch: no signal after the period the line was set for'); }
{ // the current day is never read: a wild price dated today changes nothing
  const today = Number(new Date(now + 3.5 * 36e5).toISOString().slice(0, 10).replace(/-/g, '')), r2 = JSON.parse(JSON.stringify(ref)); for (const k of ['usd', 'gold18']) r2.series[k] = r2.series[k].filter((x) => x[0] < today).concat([[today, r2.series[k][r2.series[k].length - 1][1] * 1.2]]);
  const J2 = R.build({ ref: r2, store, hist, prev: null, now }), f = (j) => j.assets.filter((a) => a.key === 'g:price_dollar_rl' || a.key === 'g:geram18').map((a) => [a.d, a.px, a.on]); ok(JSON.stringify(f(J1)) === JSON.stringify(f(J2)), 'build: an unfinished day is not a close'); }

/* ---------- a made-up market where the rule works: the order and the sell order are complete ---------- */
const trend = (k0) => { const c = [100]; let up = 1, left = 150; for (let i = 1; i < 4560; i++) { if (--left < 0) { up = -up; left = up > 0 ? 130 + Math.floor(rnd() * 60) : 90 + Math.floor(rnd() * 50); } c.push(c[i - 1] * Math.exp((up > 0 ? 0.006 : -0.005) + 0.006 * gauss())); } return c.map((x, i) => [dayOf(i), x * k0]); };
{ const T = {}; for (const [k] of R.CLASSES.fx.list) T[k] = trend(1000);
  let last = null; const S = (day) => last = R.build({ ref: { series: T }, store: {}, hist: {}, prev: last, now: Date.UTC(Math.floor(day / 1e4), Math.floor(day / 100) % 100 - 1, day % 100) + 864e5 + 6 * 36e5 });
  let buy = null, sell = null, cls = null; for (let i = 4200; i < 4555 && !(buy && sell); i += 3) { const j = S(dayOf(i)); cls = j.cls.fx; for (const a of j.assets) if (a.sig) { if (a.sig.side === 'buy') buy = buy || [a, j]; else sell = sell || [a, j]; } }
  ok(cls.passed, 'gate: a market with real trends passes'); ok(buy && sell, 'signal: both a buy and a sell come out of it');
  const g = buy[0].sig; ok(g.lo < g.hi && buy[0].px <= g.hi && (g.stop == null || g.stop < g.hi) && g.days > 0 && g.exp.m > 0, 'signal: a buy carries its entry range, exit level, horizon and expected return');

  /* ---------- the page ---------- */
  const J = require(path.join(ROOT, 'market/jcal.js'));
  const page = async (assets, sig) => { const E = { v: 1, src: {}, orders: [], queue: { bq: [], sq: [] }, fc: [], index: [], cells: [], models: [], noSig: [], log: [], fam: {}, opens: [] }, L = {};
    const w = { MK: { fa: String, num: String, pct: (x) => (100 * x).toFixed(1) + '%', esc: (x) => String(x == null ? '' : x).replace(/[<>&"]/g, ''), tone: () => '', b: (x) => '<b>' + x + '</b>', toman: String, get: (f) => (f === 'engine/assetsig.json' ? Promise.resolve(JSON.parse(JSON.stringify(assets))) : f === 'forecast.json' ? Promise.resolve(JSON.parse(JSON.stringify(E))) : f === 'fchist.json' ? Promise.resolve({ s: {} }) : Promise.reject(new Error('none'))) }, MKJ: J, location: { hash: '#/fc/sig' }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
      document: { addEventListener: (t, f) => { (L[t] = L[t] || []).push(f); }, getElementById: () => null, activeElement: null, hidden: false }, fetch: () => Promise.resolve({ status: 404, ok: false, json: () => Promise.resolve(null) }), Date, Promise, JSON, Math, Object, Array, String, Number, setTimeout, clearTimeout, setInterval: () => 0, isFinite, encodeURIComponent };
    w.window = w; vm.createContext(w); for (const f of ['verdict.js', 'forecast.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'market', f), 'utf8'), w);
    const el = { innerHTML: '', contains: () => true }, M = w.MarketForecast; M._s.sig = sig || ''; M.render(['fc', 'sig'], el, { asOf: () => null, bySym: () => null }); await new Promise((r) => setTimeout(r, 40)); return { el, M, again: async () => { M.render(['fc', M._s.tab], el, { asOf: () => null, bySym: () => null }); await new Promise((r) => setTimeout(r, 40)); } }; };
  const re = (j) => Object.assign({}, j, { builtAt: new Date().toISOString() });
  const P = await page(re(buy[1])), H = P.el.innerHTML; ok(H.includes('data-fcs="ast"') && H.includes('>خرید<') && H.includes(buy[0].sym) && H.includes(String(g.hi)), 'page: a valid buy is listed under gold, currencies and crypto with its range');
  P.M._s.open.b0 = true; await P.again(); ok(/<b>ابطال:<\/b>/.test(P.el.innerHTML) && /<b>ریسک‌ها:<\/b>/.test(P.el.innerHTML) && P.el.innerHTML.includes('fcchart'), 'page: its row opens the chart, what cancels it and the risks');
  const xs = P.M._sheets().filter(Boolean); ok(xs.every((s) => s[2].every((r) => r.length === s[1].length)) && xs.find((s) => s[0] === 'دستورها')[2].some((r) => r[0] === buy[0].sym) && xs.find((s) => s[0] === 'طلا، ارز و رمزارز')[2].some((r) => r[4] === 'خرید'), 'page: the Excel file carries it');
  ok((await page(re(sell[1]))).el.innerHTML.includes('خاموش شدن روند'), 'page: a sell signal says who it is for');
  ok(!(await page(Object.assign({}, buy[1], { builtAt: new Date(Date.now() - 6 * 864e5).toISOString() }))).el.innerHTML.includes('<b class="good">خرید</b>'), 'page: a file six days old gives no signal');
  const Q = await page(re(J1), 'ast'); for (const a of J1.assets) if (!a.sig) assert.ok(Q.el.innerHTML.includes(a.sym), a.sym); ok(!/undefined|NaN|null/.test(Q.el.innerHTML.replace(/<[^>]*>/g, ' ')), 'page: today\'s file: every asset is listed with a reason, no empty figure');
  for (const a of J1.assets) Q.M._s.open['a' + a.key] = true; await Q.again(); const txt = Q.el.innerHTML.replace(/<[^>]*>/g, ' '); ok(!/undefined|NaN|null/.test(txt) && (Q.el.innerHTML.match(/fcchart/g) || []).length >= J1.assets.filter((a) => !a.sig).length, 'page: every asset opens its chart and explanation');
  Q.M._s.tab = 'more'; Q.M._s.more = 'ast'; await Q.again(); ok(Q.el.innerHTML.includes('همهٔ قاعده‌های آزموده‌شده') && !/undefined|NaN/.test(Q.el.innerHTML), 'page: every rule tried is listed with its result');
  if (process.env.SHOW) console.log(txt.replace(/\s+/g, ' '));
}
console.log(n + ' checks passed');
