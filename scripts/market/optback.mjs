// Historical walk-forward test of the option strategy scanner (market/optstrat.js) on past option prices read in Iran.
// Input: the newest optback-*.json.gz that the Windows app Altis sends (market-desktop/opthist.js): every option contract it found
// on TSETMC, live and expired (searched on cdn.tsetmc.com and on old.tsetmc.com, the two compared on the contracts both serve),
// with one row per day the contract traded, and the daily closes of each underlying.
// Output: market/data/optback.json (coverage, spread used, per-strategy record and verdict, the settled trades) and the `back`
// part of market/data/optledger.json, which the forward record combines with its own (optledger.combine).
//
// The replay walks the sessions in order and does exactly what the forward record does each session, with nothing from later days:
//   1. settle the positions whose expiry has passed, at the underlying's close on the expiry day (optstrat.settle, all fees);
//   2. rebuild that day's chain from the contracts that traded that day and had not expired, and book the scanner's top 3 rows
//      per strategy (optledger.picks), skipping combinations already open.
// TSETMC keeps no past order book, so each contract's price that day is its closing price and the quotes are modelled around it:
// ask = close × (1 + h), bid = close × (1 − h), with h the median half-spread of the option market watch the app last read
// (floor 2%, cap 25%; 5% when unknown). Volume that day stands for the quantity on both sides; the underlying is bought at its
// close × 1.005. Because these are modelled quotes, a strategy counts as validated here only when all of these hold:
//   · the record passes with at least 30 positions over at least 6 expiry dates, a positive mean after fees and a positive mean in
//     60% of the expiry dates;
//   · the mean stays positive when the spread is doubled (stress);
//   · the mean is positive in both halves of the period, split by entry date.
// Usage: node scripts/market/optback.mjs <optback-….json.gz> [--out market/data/optback.json] [--ledger market/data/optledger.json]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { picks, settleAll, summary, combine, MIN_N } from './optledger.mjs';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const X = require(path.join(ROOT, 'market', 'optstrat.js'));
const J = require(path.join(ROOT, 'market', 'jcal.js'));

export const MIN_EXP_BACK = 6, H_MIN = 0.02, H_MAX = 0.25, H_DEF = 0.05, BASE_MARKUP = 0.005, KEEP_TRADES = 400;
const r6 = (v) => (typeof v === 'number' && isFinite(v) ? +v.toPrecision(6) : null);

/** half-spread from the market watch's [bid, ask] pairs: median of (ask − bid) / (ask + bid), floored and capped */
export function spreadOf(sp) {
  const v = (sp || []).filter((x) => x && x[0] > 0 && x[1] >= x[0]).map((x) => (x[1] - x[0]) / (x[1] + x[0])).sort((a, b) => a - b);
  if (v.length < 20) return { h: H_DEF, n: v.length, median: v.length ? r6(v[v.length >> 1]) : null, why: 'too few quotes in the market watch; default used' };
  const m = v.length % 2 ? v[v.length >> 1] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
  return { h: r6(Math.min(H_MAX, Math.max(H_MIN, m))), n: v.length, median: r6(m), why: m < H_MIN ? 'floored' : m > H_MAX ? 'capped' : null };
}

/** the bundle as tables: contracts, option rows by contract, underlying closes by underlying */
export function load(B) {
  if (!B || B.kind !== 'optback' || !Array.isArray(B.c)) throw new Error('not an Altis option-history file');
  const ix = (keys, k) => keys.indexOf(k), ck = B.ck, hk = B.hk || ['date', 'last', 'close', 'trades', 'vol'], uk = B.uk || ['date', 'close', 'last'];
  const C = B.c.map((r) => ({ ins: String(r[ix(ck, 'ins')]), ua: String(r[ix(ck, 'ua')]), uaS: r[ix(ck, 'uaS')] || '', s: r[ix(ck, 's')] || '', t: r[ix(ck, 't')], K: +r[ix(ck, 'K')], end: +r[ix(ck, 'end')],
    size: +r[ix(ck, 'size')] || 1000, live: +r[ix(ck, 'live')] ? 1 : 0, src: r[ix(ck, 'src')] || 'cdn' })).filter((c) => (c.t === 'C' || c.t === 'P') && c.K > 0 && c.end > 19000101);
  const iD = ix(hk, 'date'), iC = ix(hk, 'close'), iL = ix(hk, 'last'), iV = ix(hk, 'vol'), iT = ix(hk, 'trades');
  const H = {};
  for (const c of C) {
    const rows = (B.h && B.h[c.ins]) || [], m = new Map();
    for (const x of rows) { const p = x[iC] > 0 ? +x[iC] : x[iL] > 0 ? +x[iL] : 0; if (p > 0 && +x[iD] < c.end && (iT < 0 || x[iT] > 0)) m.set(+x[iD], { p, v: Math.max(1, Math.round(+x[iV] || 0)) }); }
    if (m.size) H[c.ins] = m;
  }
  const uD = ix(uk, 'date'), uC = ix(uk, 'close'), uL = ix(uk, 'last'), U = {}, closes = {};
  for (const u of Object.keys(B.ua || {})) {
    const m = new Map(), s = [];
    for (const x of B.ua[u]) { const p = x[uC] > 0 ? +x[uC] : x[uL] > 0 ? +x[uL] : 0; if (p > 0) { m.set(+x[uD], p); s.push([+x[uD], p]); } }
    U[u] = m; closes[u] = s.sort((a, b) => a[0] - b[0]);
  }
  return { C: C.filter((c) => H[c.ins]), H, U, closes };
}

/** the chain of one past session, as the scanner reads a live one */
export function chainAt(d, T, h) {
  const L = [], key = {};
  for (const c of T.C) {
    if (!(c.end > d)) continue;
    const q = T.H[c.ins].get(d), S = T.U[c.ua] && T.U[c.ua].get(d);
    if (!q || !(S > 0)) continue;
    const days = J.gd(c.end) - J.gd(d); if (!(days > 0)) continue;
    const x = { ins: c.ins, s: c.s, ua: c.ua, uaS: c.uaS, S, uaAsk: r6(S * (1 + BASE_MARKUP)), K: c.K, end: c.end, days, t: c.t, size: c.size,
      bid: r6(q.p * (1 - h)), ask: r6(q.p * (1 + h)), bq: q.v, aq: q.v, last: q.p, tr: 1 };
    L.push(x); key[c.ua + '|' + c.end + '|' + c.K + '|' + c.t] = x;
  }
  for (const x of L) { const o = key[x.ua + '|' + x.end + '|' + x.K + '|' + (x.t === 'C' ? 'P' : 'C')]; if (o) x.pair = o; }
  return L;
}

/** replay every session in order; returns the settled trades, the positions still open at the end and those that could not settle */
export function replay(T, h) {
  const dates = [...new Set(T.C.flatMap((c) => [...T.H[c.ins].keys()]))].sort((a, b) => a - b);
  let open = [], settled = [], lost = 0;
  for (const d of dates) {
    const s = settleAll(open, T.closes, d); settled = settled.concat(s.done); lost += s.lost.length;
    open = s.open.concat(picks(d, chainAt(d, T, h), s.open));
  }
  const last = dates.length ? dates[dates.length - 1] : null;
  const s = settleAll(open, T.closes, Object.values(T.closes).reduce((m, a) => Math.max(m, a.length ? a[a.length - 1][0] : 0), last || 0));   // expiries reached in the underlying data after the last option row
  return { dates, settled: settled.concat(s.done), open: s.open, lost: lost + s.lost.length };
}

const meanOf = (A) => (A.length ? A.reduce((s, x) => s + x.r, 0) / A.length : null);

/** verdict per strategy from the base replay and the stressed one */
export function verdicts(base, stress) {
  const S0 = summary(base.settled, MIN_EXP_BACK), out = {};
  for (const k of Object.keys(X.META)) {
    const A = base.settled.filter((x) => x.k === k && typeof x.r === 'number').sort((a, b) => a.d - b.d), st = S0[k];
    const B = stress.settled.filter((x) => x.k === k && typeof x.r === 'number');
    const mid = A.length ? A[Math.floor(A.length / 2)].d : null;
    const h1 = A.filter((x) => x.d < mid), h2 = A.filter((x) => x.d >= mid);
    const halves = [r6(meanOf(h1)), r6(meanOf(h2))], sm = r6(meanOf(B));
    let verdict = st.status, why = null;
    if (st.status === 'testing') why = A.length < MIN_N ? 'fewer than ' + MIN_N + ' positions' : 'fewer than ' + MIN_EXP_BACK + ' expiry dates';
    else if (st.status === 'failed') why = !(st.mean > 0) ? 'mean return after fees not positive' : 'positive in fewer than 60% of expiry dates';
    else if (!(sm > 0)) { verdict = 'failed'; why = 'not positive with the spread doubled'; }
    else if (!(halves[0] > 0 && halves[1] > 0)) { verdict = 'failed'; why = 'not positive in both halves of the period'; }
    out[k] = Object.assign({}, st, { stress: { n: B.length, mean: sm }, halves, verdict, why });
  }
  return out;
}

/** the whole test: bundle → { report for optback.json, back part for optledger.json } */
export function run(B) {
  const T = load(B), sp = spreadOf(B.sp), base = replay(T, sp.h), stress = replay(T, Math.min(0.5, 2 * sp.h)), stats = verdicts(base, stress);
  const bySrc = {}, ex = T.C.filter((c) => !c.live).length;
  T.C.forEach((c) => { bySrc[c.src] = (bySrc[c.src] || 0) + 1; });
  const rows = T.C.reduce((s, c) => s + T.H[c.ins].size, 0);
  const from = base.dates[0] || null, to = base.dates[base.dates.length - 1] || null;
  const coverage = { contracts: T.C.length, expired: ex, live: T.C.length - ex, bySource: bySrc, rows, underlyings: Object.keys(T.U).length, from, to, sessions: base.dates.length,
    search: B.search || null, check: B.check || null };
  const rules = { top: 3, minN: MIN_N, minExp: MIN_EXP_BACK, stress: '2× spread', halves: 'mean > 0 in both halves by entry date', baseMarkup: BASE_MARKUP, fees: X.FEES };
  const report = { v: 1, kind: 'optback', note: 'Historical walk-forward test of the option strategy scanner on past TSETMC option closes (read in Iran by Altis). Quotes are modelled around each day\'s close with the half-spread h; validated only with 30+ positions over 6+ expiries, mean > 0 after fees, positive in 60% of expiries, still positive with 2× spread and in both halves.',
    at: new Date().toISOString(), source: { by: B.by || null, app: B.app || null, at: B.at || null, session: B.session || null }, coverage, spread: sp, rules,
    stats, open: base.open.length, lost: base.lost, trades: base.settled.slice(-KEEP_TRADES).map((x) => ({ d: x.d, k: x.k, uaS: x.uaS, s: x.s, K: x.K, end: x.end, cost: x.cost, ST: x.ST, r: x.r })) };
  const back = { at: report.at, file: B.at || null, from, to, contracts: T.C.length, expired: ex, spread: sp.h, rules: { minN: MIN_N, minExp: MIN_EXP_BACK }, stats };
  return { report, back };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
  const file = a.find((x) => !x.startsWith('--') && a[a.indexOf(x) - 1] !== '--out' && a[a.indexOf(x) - 1] !== '--ledger');
  if (!file) { console.error('usage: node scripts/market/optback.mjs <optback-….json.gz>'); process.exit(2); }
  const OUT = path.resolve(ROOT, opt('--out', 'market/data/optback.json')), LED = path.resolve(ROOT, opt('--ledger', 'market/data/optledger.json'));
  const raw = fs.readFileSync(file), B = JSON.parse((/\.gz$/.test(file) ? zlib.gunzipSync(raw) : raw).toString('utf8'));
  const { report, back } = run(B);
  fs.writeFileSync(OUT, JSON.stringify(report));
  const led = fs.existsSync(LED) ? JSON.parse(fs.readFileSync(LED, 'utf8')) : null;
  if (led && Array.isArray(led.open)) {
    led.back = back; led.stats = combine(summary(led.settled || []), back);
    fs.writeFileSync(LED, JSON.stringify(led));
  } else {
    fs.writeFileSync(LED, JSON.stringify({ v: 1, asOf: null, rules: { top: 3, minN: MIN_N, minExp: 3, fees: X.FEES }, open: [], settled: [], lost: 0, back, stats: combine(summary([]), back) }));
  }
  const c = report.coverage;
  console.log('contracts ' + c.contracts + ' (expired ' + c.expired + '), sessions ' + c.sessions + ' ' + c.from + '…' + c.to + ', half-spread ' + report.spread.h);
  for (const k of Object.keys(report.stats)) { const s = report.stats[k]; console.log(k.padEnd(15) + ' n=' + s.n + ' exp=' + s.expiries + ' mean=' + s.mean + ' stress=' + s.stress.mean + ' halves=' + s.halves.join('/') + ' → ' + s.verdict + (s.why ? ' (' + s.why + ')' : '')); }
}
