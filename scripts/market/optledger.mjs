// Walk-forward record of the option strategy scanner (market/optstrat.js, the eight Kahkeshan strategies): market/data/optledger.json.
// Every session after the close the scanner's top rows per strategy are recorded at the executable prices of that moment, as a
// paper position held to expiry. On the first session after each expiry the position is settled from the underlying's close on
// the expiry day (optstrat.settle: in-the-money legs exercised, shares sold, all fees). Nothing is predicted after the entry and
// nothing is re-picked with hindsight, so the result is an out-of-sample test of "take the scanner's top row".
//
// A strategy counts as a validated signal only when it has at least MIN_N settled positions over at least MIN_EXP expiry dates,
// a positive mean return after fees, and a positive mean in at least 60% of the expiry dates. Until then the page labels it a
// signal under test; when the record says otherwise it is labelled as having failed. No other part of Altis reads this file.
//
// Used by scripts/market/optfeat.mjs (same TSETMC read, opt-features.yml). Pure functions below; no network here.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const X = require(path.join(ROOT, 'market', 'optstrat.js'));

export const TOP = 3, MIN_N = 30, MIN_EXP = 3, KEEP = 6000;   // settled positions kept (about a year)
const r6 = (v) => (typeof v === 'number' && isFinite(v) ? +v.toPrecision(6) : null);
const combo = (e) => e.k + '|' + e.ins.join(',');

/** the day's entries: the first TOP rows of each strategy, skipping a combination already open in the ledger */
export function picks(date, L, open, o) {
  const R = X.scan(L, Object.assign({ minDays: 3, minQty: 1 }, o || {})), have = new Set((open || []).map(combo)), out = [];
  for (const k of Object.keys(X.META)) {
    let n = 0;
    for (const r of R[k] || []) {
      if (n >= TOP) break;
      if (!(r.cost > 0)) continue;
      const c0 = r.legs[0], e = { d: date, k, ua: c0.ua, uaS: c0.uaS || '', end: c0.end, K: r.legs.map((c) => c.K), ins: r.legs.map((c) => c.ins), s: r.legs.map((c) => c.s || ''),
        S: r6(c0.S), cost: r6(r.cost), mp: r6(r.maxProfitPct), days: c0.days, qty: r.qty,
        // the order as booked: each step's executable price at that moment (fees not included), for the page's order card
        o: (X.STEPS[k] || []).map(([g, side]) => g === 'base' ? ['base', side, r6(c0.uaAsk > 0 ? c0.uaAsk : c0.S)] : [g, side, r6(side === 'buy' ? r.legs[g].ask : r.legs[g].bid)]),
        t: r.legs.map((c) => c.t), size: c0.size || 1000, ml: r6(r.maxLoss), mx: r6(r.maxProfit), bep: r6(r.bep), lb: r6(r.lowBEP), hb: r6(r.highBEP) };
      if (k === 'LongStraddle') e.K = [c0.K];
      if (have.has(combo(e))) continue;
      have.add(combo(e)); out.push(e); n++;
    }
  }
  return out;
}

/** close of the underlying on the expiry day: the last session on or before it; null if the series does not reach that day yet */
export function closeAt(series, end) {
  const s = (series || []).filter((x) => x && x[1] > 0).sort((a, b) => a[0] - b[0]); if (!s.length) return { st: null, why: 'nodata' };
  if (+end < s[0][0]) return { st: null, why: 'gone' };            // the expiry fell before the history we hold: cannot settle
  if (s[s.length - 1][0] < +end) return { st: null, why: 'wait' };  // expiry not reached in the data yet
  let v = null; for (const x of s) { if (x[0] <= +end) v = x[1]; else break; }
  return { st: v, why: v == null ? 'gone' : null };
}

/** settle open positions whose expiry has passed; closes = { ua: [[yyyymmdd, close], …] } */
export function settleAll(open, closes, today) {
  const still = [], done = [], lost = [];
  for (const e of open) {
    if (+e.end > +today) { still.push(e); continue; }
    const c = closeAt(closes[e.ua], e.end);
    if (c.why === 'wait' || c.why === 'nodata') { still.push(e); continue; }
    if (c.st == null) { lost.push(e); continue; }
    const v = X.settle(e.k, e.K, c.st);
    if (v == null || !(e.cost > 0)) { lost.push(e); continue; }
    done.push(Object.assign({}, e, { ST: r6(c.st), val: r6(v), r: r6(v / e.cost - 1) }));
  }
  return { open: still, done, lost };
}

/** per-strategy record and verdict (minExp: expiry dates needed; the historical test asks for more, see optback.mjs) */
export function summary(settled, minExp) {
  const needExp = minExp || MIN_EXP;
  const out = {};
  for (const k of Object.keys(X.META)) {
    const A = settled.filter((x) => x.k === k && typeof x.r === 'number'), byEnd = {};
    A.forEach((x) => { (byEnd[x.end] = byEnd[x.end] || []).push(x.r); });
    const ends = Object.keys(byEnd), cm = ends.map((e) => byEnd[e].reduce((s, v) => s + v, 0) / byEnd[e].length);
    const mean = A.length ? A.reduce((s, x) => s + x.r, 0) / A.length : null, hit = A.length ? A.filter((x) => x.r > 0).length / A.length : null;
    const posExp = cm.filter((v) => v > 0).length, prom = A.filter((x) => typeof x.mp === 'number');
    const gap = prom.length ? prom.reduce((s, x) => s + (x.r - x.mp), 0) / prom.length : null;
    let status = 'testing';
    if (A.length >= MIN_N && ends.length >= needExp) status = mean > 0 && posExp / ends.length >= 0.6 ? 'passed' : 'failed';
    out[k] = { n: A.length, expiries: ends.length, mean: r6(mean), hit: r6(hit), posExp, vsPromised: r6(gap), status };
  }
  return out;
}

/** the verdict shown: the forward record and the historical test (scripts/market/optback.mjs, market/data/optback.json) together.
 *  A strategy that fails its forward record never gives an order. Otherwise it passes when either record passed (the historical
 *  test only with its stress and both-halves checks), fails when the historical test failed, and stays under test otherwise.
 *  The numbers shown are those of the record that decided; both records are kept under live and back. */
export function combine(live, back) {
  const out = {}, B = (back && back.stats) || {};
  for (const k of Object.keys(X.META)) {
    const l = live[k] || { n: 0, expiries: 0, mean: null, hit: null, posExp: 0, vsPromised: null, status: 'testing' }, b = B[k] || null;
    let status = 'testing', by = null;
    if (l.status === 'failed') { status = 'failed'; by = 'live'; }
    else if (l.status === 'passed') { status = 'passed'; by = 'live'; }
    else if (b && b.verdict === 'passed') { status = 'passed'; by = 'back'; }
    else if (b && b.verdict === 'failed') { status = 'failed'; by = 'back'; }
    const src = by === 'back' ? b : l;
    out[k] = { n: src.n, expiries: src.expiries, mean: src.mean, hit: src.hit, posExp: src.posExp, vsPromised: src.vsPromised == null ? null : src.vsPromised, status, by,
      live: { n: l.n, expiries: l.expiries, mean: l.mean, hit: l.hit, status: l.status },
      back: b ? { n: b.n, expiries: b.expiries, mean: b.mean, hit: b.hit, status: b.status, verdict: b.verdict, stress: b.stress, halves: b.halves, why: b.why || null } : null };
  }
  return out;
}

/** one session: settle what expired, add the day's entries, recompute the verdicts */
export function update(file, date, L, closes) {
  const f = file && Array.isArray(file.open) ? file : { open: [], settled: [], lost: 0 };
  const s = settleAll(f.open.filter((e) => e.d !== date), closes, date), settled = (f.settled || []).concat(s.done).slice(-KEEP);   // a re-run of the same session replaces its entries
  const open = s.open.concat(picks(date, L, s.open));
  return {
    v: 1, note: 'Walk-forward record of the option strategy scanner: top ' + TOP + ' rows per strategy each session, held to expiry, settled at the expiry-day close with all fees. Validated only with ' + MIN_N + '+ positions over ' + MIN_EXP + '+ expiries, mean return > 0 and positive in 60% of expiries.',
    asOf: date, rules: { top: TOP, minN: MIN_N, minExp: MIN_EXP, fees: X.FEES }, open, settled, lost: (f.lost || 0) + s.lost.length,
    back: f.back || null, stats: combine(summary(settled), f.back)
  };
}
