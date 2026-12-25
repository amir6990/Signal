// Altis engine · signals for gold and coins, currencies, the world ounce and silver, and crypto: market/data/engine/assetsig.json
//
// Every asset class is tested on its own, walk-forward and after cost, each time this file runs:
//   choice   at the start of each year the rule (rules.mjs) with the best Sharpe ratio on the data before that year is chosen for the
//            whole class; that year is then traded with it. The years are joined into one out-of-sample record.
//   gate     the class may give signals only when that record passes every line of GATE below. The lines were written down before the
//            out-of-sample years were looked at and are not to be moved to let a signal through.
//   watch    the verdict is given again with every new close, in both directions: a class can pass on any day, and one that passed is dropped the
//            day a line breaks. Asking every day has a price: over five years luck crosses a 5% line on some day in 12% of cases. GATE.p is
//            therefore the line that luck crosses on any day of PLAN in at most PLAN.alpha of cases. Each day's figures and every change of
//            verdict are kept (mon, log), so the page can show where a class stands.
//   asset    and only for an asset whose own trades in that record are enough and positive at double cost.
// A signal is an order for the rule's own entry only: the rule has just switched on (or off) in the last FRESH closes. A rule that has been
// in for weeks is not a new buy. Whatever fails is published with its numbers, so the page can say why an asset has no signal.
// An asset that was given as a buy keeps its exit: the sell order comes when the rule switches off, also if its class has lost its pass since.
// Data: ref.json (TGJU), hub/data/tgju.json (world silver, BTC, ETH), crypto-hist.json (long crypto history). No network.
// Usage: node scripts/market/engine/assets/run.mjs [--out file] [--now ms]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as K from './rules.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
/** the watch: every day from the launch to `last`; a new plan has to be written after that */
export const PLAN = { v: 2, first: 20261224, last: 20311231, every: 'day', alpha: 0.05 };
export const GATE = { n: 30, pf: 1.3, years: 0.6, p: 0.015, pKeep: 0.05, ownN: 8 }; // pKeep: a class that already passed is dropped above it (or on any other line)
const FRESH = 3;
export const CLASSES = {
  gold: { fa: 'طلا و سکه', rt: 0.02, yr: 290, from: 2017, age: 5, list: [['gold18', 'g:geram18', 'طلای ۱۸ عیار', 1, 0.75], ['g:geram24', 'g:geram24', 'طلای ۲۴ عیار', 1, 0.9999], ['g:mesghal', 'g:mesghal', 'مثقال طلا', 4.3318, 0.705], ['g:sekee', 'g:sekee', 'سکهٔ امامی', 8.133, 0.9], ['g:sekeb', 'g:sekeb', 'سکهٔ بهار آزادی', 8.133, 0.9], ['g:nim', 'g:nim', 'نیم‌سکه', 4.0665, 0.9], ['g:rob', 'g:rob', 'ربع‌سکه', 2.0332, 0.9], ['g:gerami', 'g:gerami', 'سکهٔ گرمی', 1.01, 0.9]] },
  fx: { fa: 'دلار و ارز', rt: 0.02, yr: 290, from: 2017, age: 5, list: [['usd', 'g:price_dollar_rl', 'دلار آزاد'], ['g:crypto-tether-irr', 'g:crypto-tether-irr', 'تتر'], ['g:price_eur', 'g:price_eur', 'یورو'], ['g:price_aed', 'g:price_aed', 'درهم امارات']] },
  crypto: { fa: 'رمزارز', rt: 0.004, yr: 365, from: 2017, age: 2, list: [['c:btc', 'x:btc', 'بیت‌کوین'], ['c:eth', 'x:eth', 'اتریوم']], more: ['ltc', 'xrp', 'bnb', 'ada', 'doge', 'trx', 'link', 'bch', 'xlm', 'dot', 'etc', 'xmr'] },
  world: { fa: 'انس طلا و نقره', rt: 0.004, yr: 260, from: 2003, age: 5, list: [['g:ons', 'g:ons', 'انس طلا'], ['x:silver', 'x:silver', 'انس نقره']] },
};
const isF = K.isF, r4 = (x) => (isF(x) ? Math.round(x * 1e4) / 1e4 : null), rp = (x) => (isF(x) ? (Math.abs(x) >= 1000 ? Math.round(x) : Number(x.toPrecision(6))) : null);
const ymdMs = (d) => Date.UTC(Math.floor(d / 1e4), Math.floor(d / 100) % 100 - 1, d % 100);
const dayOf = (ms) => { const d = new Date(ms); return d.getUTCFullYear() * 1e4 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };

/* ---------- series: finished days only ---------- */
export function loadSeries({ ref, store, hist, now }) {
  const S = {}, tehran = dayOf(now + 3.5 * 36e5), utc = dayOf(now), G = (store && store.stores && store.stores['hub.sigglobal.v1'] && store.stores['hub.sigglobal.v1'].data) || {};
  const live = (k) => (G[k] || []).map((r) => [r.date, r.close]).filter((r) => r[1] > 0);
  for (const [k, r] of Object.entries((ref && ref.series) || {})) S[k] = r;
  S['x:silver'] = live('silver');
  for (const [k, h] of Object.entries((hist && hist.series) || {})) {
    const t0 = ymdMs(h.from), m = new Map(); h.c.forEach((c, i) => { if (c > 0) m.set(dayOf(t0 + i * 864e5), c); });
    const last = Math.max(...m.keys()); if (k === 'btc' || k === 'eth') for (const [d, c] of live(k)) if (d > last) m.set(d, c);
    S['c:' + k] = [...m.entries()].sort((a, b) => a[0] - b[0]);
  }
  for (const k of Object.keys(S)) S[k] = K.clean(S[k].filter((r) => r[0] < (k.startsWith('c:') || k === 'g:ons' || k === 'x:silver' ? utc : tehran)), k.startsWith('c:') ? 1.5 : 0.3);
  return S;
}
/** ln(price / fair value) of a gold item: ounce / 31.1035 × grams × purity × free dollar, each at its last close up to that day */
export function premium(rows, ons, usd, g, pu) {
  let i = -1, j = -1; return rows.map(([d, c]) => { while (i + 1 < ons.length && ons[i + 1][0] <= d) i++; while (j + 1 < usd.length && usd[j + 1][0] <= d) j++; return i < 0 || j < 0 ? NaN : Math.log(c / (ons[i][1] / 31.1035 * g * pu * usd[j][1])); });
}

/* ---------- one class ---------- */
/** the walk-forward choice: each year's rule from the data before it, and the positions that follow */
export function choose(id, S, now) {
  const C = CLASSES[id], keys = C.list.map((x) => x[0]).concat((C.more || []).map((k) => 'c:' + k)).filter((k) => (S[k] || []).length > K.WARM + 60), Y = Number(String(dayOf(now)).slice(0, 4));
  const cl = keys.map((k) => S[k].map((r) => r[1])), pos = {}, runs = {}, names = Object.keys(K.RULES).filter((r) => !K.RULES[r].need || id === 'gold');
  const fair = id === 'gold' ? keys.map((k) => { const x = C.list.find((q) => q[0] === k); return premium(S[k], S['g:ons'], S.usd, x[3], x[4]); }) : null;
  for (const r of names) { pos[r] = cl.map((c, i) => K.RULES[r].f(c, fair && fair[i]).p); runs[r] = keys.map((k, i) => K.run(S[k], pos[r][i], C.rt)); }
  const sel = {}, wf = cl.map((c) => new Array(c.length).fill(0));
  for (let y = C.from; y <= Y; y++) {
    let best = null, bs = -Infinity;
    for (const r of names) { const P = K.pool(runs[r], C.rt, 0, y * 1e4); if (P.length < 500) continue; const s = K.stats(P, C.yr).s.sh; if (s > bs) { bs = s; best = r; } }
    sel[y] = best; if (best) keys.forEach((k, i) => S[k].forEach((x, t) => { if (Math.floor(x[0] / 1e4) === y) wf[i][t] = pos[best][i][t]; }));
  }
  // closes since this year's rule itself last switched: at the turn of a year the class can move to another rule that has been in for months, which is not a new entry
  const ruleAge = keys.map((k, i) => { const q = pos[sel[Y]] ? pos[sel[Y]][i] : [0], m = q.length; let a0 = m - 1; while (a0 > 0 && q[a0 - 1] === q[m - 1]) a0--; return m - 1 - a0; });
  return { C, keys, Y, cl, runs, names, sel, wf, ruleAge, rule: sel[Y] };
}
/** the verdict on that record with the closes up to the day `look` */
export function testClass(id, S0, look, prevPassed, lite) {
  const S = {}; for (const k of Object.keys(S0)) S[k] = S0[k].filter((r) => r[0] <= look);
  const { C, keys, Y, runs, names, sel, wf } = choose(id, S, ymdMs(look));
  const W = keys.map((k, i) => K.run(S[k], wf[i], C.rt)), a = C.from * 1e4, z = 99999999;
  const rec = (R, from) => { const T = K.trStats(R.flatMap((q) => q.tr.filter((t) => t.d >= from)), C.rt), P = K.pool(R, C.rt, from, z), s = K.stats(P, C.yr); return { T, P, s }; };
  const M = rec(W, a), last2 = K.pool(W, C.rt, (Y - 1) * 1e4, z).reduce((e, x) => e * (1 + x.s), 1) - 1, by = {};
  M.P.forEach((x) => { const y = Math.floor(x.d / 1e4); by[y] = (by[y] || 1) * (1 + x.s); });
  const ys = Object.values(by), p = K.shiftTest(W, C.rt, a, z).p, T = M.T, fails = [];
  if (!(T.n >= GATE.n)) fails.push('n'); if (!(T.avg > 0)) fails.push('avg'); else if (!(T.c2 > 0)) fails.push('c2'); if (!(T.pf >= GATE.pf || T.pf === null)) fails.push('pf');
  if (ys.filter((v) => v > 1).length / ys.length < GATE.years) fails.push('years'); if (!(last2 > 0)) fails.push('recent');
  if (!(M.s.s.dd >= M.s.b.dd)) fails.push('dd'); if (!(p <= (prevPassed ? GATE.pKeep : GATE.p))) fails.push('p');
  const rows = lite ? null : names.map((r) => { const x = rec(runs[r], a); return { r, n: x.T.n, hit: r4(x.T.hit), avg: r4(x.T.avg), c2: r4(x.T.c2), pf: r4(x.T.pf), ann: r4(x.s.s.ann), dd: r4(x.s.s.dd), p: r4(K.shiftTest(runs[r], C.rt, a, z).p) }; });
  const own = {}; keys.forEach((k, i) => { const t = K.trStats(W[i].tr.filter((q) => q.d >= a), C.rt); own[k] = { n: t.n, hit: r4(t.hit), avg: r4(t.avg), c2: r4(t.c2), ok: t.n >= GATE.ownN && t.c2 > 0 }; });
  return { look, passed: !fails.length, fails, own, tested: sel[Y], rows, series: keys.length,
    rec: { from: C.from, to: S[keys[0]][S[keys[0]].length - 1][0], n: T.n, hit: r4(T.hit), avg: r4(T.avg), c2: r4(T.c2), pf: r4(T.pf), q10: r4(T.q10), med: r4(T.med), q90: r4(T.q90), days: T.days ? Math.round(T.days) : null, win: r4(T.win), loss: r4(T.loss), ypos: ys.filter((v) => v > 1).length, yn: ys.length, last2: r4(last2), ann: r4(M.s.s.ann), dd: r4(M.s.s.dd), hold: r4(M.s.b.ann), holdDd: r4(M.s.b.dd), exp: r4(M.s.exp), p: r4(p) } };
}

/** the price that ends the trade: the highest next close (or five closes in a row) at which the rule switches off; {x, days} or null */
export function exitLevel(rule, c, need) {
  if (need) return null; const px = c[c.length - 1], off = (x, h) => { const q = c.concat(new Array(h).fill(x)); return !K.RULES[rule].f(q, null).p[q.length - 1]; };
  for (const h of [1, 5]) { if (off(px, h)) return { x: px, days: h }; let lo = px * 0.75, hi = px; if (!off(lo, h)) continue; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (off(m, h)) lo = m; else hi = m; } return { x: lo, days: h }; }
  return null;
}

/* ---------- the published file ---------- */
const LINES = 7; // the lines of the gate: trades, average (also at double cost), gains to losses, years, last two years, drawdown, chance
export function build({ ref, store, hist, prev, now, back }) {
  const S = loadSeries({ ref, store, hist, now }), over = now > ymdMs(PLAN.last) + 2 * 864e5, was = new Map(((prev && prev.assets) || []).map((a) => [a.key, a]));
  const out = { v: 3, builtAt: new Date(now).toISOString(), plan: PLAN, gate: GATE, fresh: FRESH, rules: {}, cls: {}, assets: [] };
  const same = !!(prev && JSON.stringify([prev.plan, prev.gate]) === JSON.stringify([PLAN, GATE])); // only a verdict given under these very lines counts as «already passed»
  for (const r of Object.keys(K.RULES)) out.rules[r] = K.RULES[r].fa;
  for (const id of Object.keys(CLASSES)) {
    const C = CLASSES[id], old = (same && prev.cls && prev.cls[id]) || {}, mon = (old.mon || []).slice(), log = (old.log || []).slice(); let X, V;
    try {
      X = choose(id, S, now); const look = Math.max(...C.list.map(([k]) => (S[k] && S[k].length ? S[k][S[k].length - 1][0] : 0)));
      V = over ? { look, passed: false, fails: ['plan'], own: {} } : testClass(id, S, look, !!old.passed);
      if (!over) {
        if (!mon.length && back) for (let q = 12; q >= 1; q--) { const d = dayOf(ymdMs(look) - q * 30 * 864e5), B = testClass(id, S, d, false, true); mon.push([d, B.rec.p, LINES - B.fails.length, null]); } // readings from before the watch: figures only, no verdict
        const m = [look, V.rec.p, LINES - V.fails.length, V.passed ? 1 : 0], e = mon[mon.length - 1]; if (e && e[0] >= look) mon[mon.length - 1] = m; else mon.push(m);
      }
      if (old.v && !!old.passed !== V.passed) log.push({ d: look, to: V.passed ? 1 : 0, why: V.fails });
    } catch (e) { // keep what is known: a buy that was given must not lose its exit over one failed run
      out.cls[id] = { fa: C.fa, passed: !!old.passed, fails: ['error'], error: String(e.message || e).slice(0, 160), v: old.v, mon, log };
      C.list.forEach(([, key, sym]) => { const a = Object.assign({ key, sym, cls: id }, was.get(key), { no: ['data'] }); delete a.sig; out.assets.push(a); }); continue;
    }
    out.cls[id] = { fa: C.fa, passed: V.passed, fails: V.fails, rule: X.rule, sel: X.sel, cost: C.rt, v: V, mon: mon.slice(-400), log: log.slice(-40) };
    C.list.forEach(([k, key, sym]) => {
      const i = X.keys.indexOf(k); if (i < 0) { const a = Object.assign({ key, sym, cls: id }, was.get(key), { no: ['data'] }); delete a.sig; out.assets.push(a); return; }
      const R = S[k], c = X.cl[i], n = c.length, w = X.wf[i], st = w[n - 1]; let b = n - 1; while (b > 0 && w[b - 1] === st) b--;
      const o = { key, sym, cls: id, d: R[n - 1][0], px: rp(c[n - 1]), chg20: n > 20 ? r4(c[n - 1] / c[n - 21] - 1) : null, on: st, since: R[b][0], sincePx: rp(c[b]), age: n - 1 - b, own: V.own[k] || { n: 0, ok: false }, no: [], h: { d: R.slice(-130).map((r) => r[0]), c: c.slice(-130).map(rp) } };
      const late = (now - ymdMs(o.d)) / 864e5 > C.age + 1; if (late) o.no.push('stale'); if (!V.passed) o.no.push('gate'); else if (!o.own.ok) o.no.push('own');
      const e = st ? exitLevel(X.rule, c, K.RULES[X.rule].need) : null; if (e) o.exit = { x: rp(e.x), days: e.days };
      // a buy given earlier: kept while the rule stays in, closed with a sell order when it switches off, whatever the class's verdict is by then
      const pr = was.get(key), b0 = pr && (pr.bought || (pr.sig && pr.sig.side === 'buy' ? pr.since : null)); if (b0 && (st ? o.since <= b0 : o.age < FRESH)) o.bought = b0;
      if (o.bought && !st && !late) { o.sig = { side: 'sell' }; o.no = []; }
      if (!o.no.length && !o.sig) {
        if (o.age < FRESH && st && X.ruleAge[i] < FRESH) {
          // the entry range: the test fills at the next close and stays positive at double cost, so paying up to one extra round-trip cost is covered by it
          const lo = Math.max(o.sincePx * (1 - C.rt), e && e.x < o.sincePx ? e.x : 0), hi = o.sincePx * (1 + C.rt), tg = K.RULES[X.rule].f(c, null).tg, t1 = tg && tg[n - 1];
          if (c[n - 1] > hi) o.no.push('above'); else o.sig = { side: 'buy', lo: rp(lo), hi: rp(hi), stop: e ? rp(e.x) : null, tgt: isF(t1) ? [rp(t1)] : [], days: V.rec.days, exp: { m: V.rec.avg, lo: V.rec.q10, hi: V.rec.q90 }, rr: V.rec.loss ? r4(V.rec.win / Math.abs(V.rec.loss)) : null };
        } else if (o.age < FRESH && !st && b > 0) o.sig = { side: 'sell' }; else o.no.push(st ? 'running' : 'out');
      }
      out.assets.push(o);
    });
  }
  return out;
}

function main() {
  const argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; }, rd = (f) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch { return null; } };
  const OUT = path.resolve(arg('--out', path.join(ROOT, 'market/data/engine/assetsig.json'))); let prev = null; try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { /* first run */ }
  const j = build({ ref: rd('market/data/engine/ref.json'), store: rd('hub/data/tgju.json'), hist: rd('market/data/engine/crypto-hist.json'), prev, now: Number(arg('--now', Date.now())), back: true });
  if (prev && JSON.stringify(Object.assign({}, prev, { builtAt: 0 })) === JSON.stringify(Object.assign({}, j, { builtAt: 0 }))) { console.log('assetsig.json unchanged'); return; }
  fs.writeFileSync(OUT, JSON.stringify(j));
  for (const [k, c] of Object.entries(j.cls)) console.log(k, c.passed ? 'PASSED' : 'failed (' + c.fails.join(',') + ')', c.rule, JSON.stringify((c.v || {}).rec));
  for (const a of j.assets) console.log(' ', a.key, a.d, a.px, a.on ? 'in since ' + a.since : 'out since ' + a.since, a.exit ? 'exit ' + JSON.stringify(a.exit) : '', a.sig ? JSON.stringify(a.sig) : 'none: ' + a.no.join(','), JSON.stringify(a.own));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
