// Altis engine · timing rules for gold and coins, currencies, the world ounce and silver, and crypto: the rules, the back-test and the gate.
// One series = [[yyyymmdd, close], …], oldest first. Everything is decided on the close of day t with data up to t and traded at the
// close of day t+1. Long or out only: the physical assets cannot be sold short, and the page gives no short orders.
// The numbers in the rules are the usual textbook ones and were written down before the first run; none was fitted here.

const mean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
export const isF = (x) => typeof x === 'number' && Number.isFinite(x);
const hiN = (c, t, n) => { let m = -Infinity; for (let i = Math.max(0, t - n + 1); i <= t; i++) if (c[i] > m) m = c[i]; return m; };
const loN = (c, t, n) => { let m = Infinity; for (let i = Math.max(0, t - n + 1); i <= t; i++) if (c[i] < m) m = c[i]; return m; };
export function sma(c, n) { const o = new Array(c.length).fill(NaN); let s = 0; for (let i = 0; i < c.length; i++) { s += c[i]; if (i >= n) s -= c[i - n]; if (i >= n - 1) o[i] = s / n; } return o; }
/** mean absolute daily change over 20 days, in price units (closes only) */
export function adr(c, n = 20) { const o = new Array(c.length).fill(NaN); let s = 0; for (let i = 1; i < c.length; i++) { s += Math.abs(c[i] - c[i - 1]); if (i > n) s -= Math.abs(c[i - n] - c[i - n - 1]); if (i >= n) o[i] = s / n; } return o; }

/** a mistyped quote: a value more than 30 % away from the median of the five before and the five after it */
export function clean(rows, lim = 0.3) {
  const out = [], R = rows.filter((r) => r && r[1] > 0);
  for (let i = 0; i < R.length; i++) {
    const w = R.slice(Math.max(0, i - 5), i).concat(R.slice(i + 1, i + 6)).map((r) => r[1]).sort((a, b) => a - b), m = w.length ? w[w.length >> 1] : R[i][1];
    if (Math.abs(Math.log(R[i][1] / m)) <= Math.log(1 + lim) ) out.push(R[i]);
  }
  return out;
}

/* ---------- the rules: each returns pos[t] (1 = the rule wants to be in at the close of t) and the level that would end the trade ---------- */
function channel(c, nIn, nOut) { // Donchian: in on a new nIn-day high, out on a new nOut-day low
  const p = new Array(c.length).fill(0), ex = new Array(c.length).fill(NaN); let on = 0;
  for (let t = nIn; t < c.length; t++) { const up = hiN(c, t - 1, nIn), dn = loN(c, t - 1, nOut); if (!on && c[t] > up) on = 1; else if (on && c[t] < dn) on = 0; p[t] = on; ex[t] = loN(c, t, nOut); }
  return { p, ex };
}
function bracket(c, nIn, k, rr, T) { // breakout with a fixed stop (k × daily range), a target (rr × risk) and a time limit
  const p = new Array(c.length).fill(0), ex = new Array(c.length).fill(NaN), tg = new Array(c.length).fill(NaN), a = adr(c); let on = 0, st = 0, tp = 0, d = 0;
  for (let t = Math.max(nIn, 21); t < c.length; t++) {
    if (on) { d++; if (c[t] <= st || c[t] >= tp || d >= T) on = 0; }
    else if (c[t] > hiN(c, t - 1, nIn) && a[t] > 0) { on = 1; d = 0; st = c[t] - k * a[t]; tp = c[t] + rr * k * a[t]; }
    p[t] = on; if (on) { ex[t] = st; tg[t] = tp; }
  }
  return { p, ex, tg };
}
function maState(c, f, s) { // in while the close is above the fast average and the fast above the slow; out under the fast
  const A = sma(c, f), B = sma(c, s), p = new Array(c.length).fill(0); let on = 0;
  for (let t = s; t < c.length; t++) { if (!on && c[t] > A[t] && A[t] > B[t]) on = 1; else if (on && c[t] < A[t]) on = 0; p[t] = on; }
  return { p, ex: A };
}
function maCross(c, f, s) { const A = sma(c, f), B = sma(c, s), p = new Array(c.length).fill(0); for (let t = s; t < c.length; t++) p[t] = A[t] > B[t] ? 1 : 0; return { p, ex: new Array(c.length).fill(NaN) }; }
function above(c, n) { // in 1 % above the long average, out 1 % under it (the band stops daily flips)
  const A = sma(c, n), p = new Array(c.length).fill(0), ex = A.map((x) => x * 0.99); let on = 0;
  for (let t = n; t < c.length; t++) { if (!on && c[t] > A[t] * 1.01) on = 1; else if (on && c[t] < A[t] * 0.99) on = 0; p[t] = on; }
  return { p, ex };
}
function mom(c, L, s) { // in while both the L-day and the s-day return are positive, checked every 5th day; out when the L-day return turns negative
  const p = new Array(c.length).fill(0), ex = new Array(c.length).fill(NaN); let on = 0;
  for (let t = L; t < c.length; t++) { if (!on && c[t] > c[t - L] && c[t] > c[t - s]) on = 1; else if (on && c[t] < c[t - L]) on = 0; p[t] = on; ex[t] = t + 1 < c.length ? c[t + 1 - L] : c[t - L + 1]; }
  return { p, ex };
}
function dip(c, z, T) { // a sharp 5-day fall inside a long up-trend; out after a close above the 5-day average or T days
  const A = sma(c, 200), F = sma(c, 5), a = adr(c), p = new Array(c.length).fill(0); let on = 0, d = 0;
  for (let t = 205; t < c.length; t++) { if (on) { d++; if (c[t] > F[t] || d >= T) on = 0; } else if (c[t] > A[t] && c[t] - c[t - 5] < -z * a[t] * Math.sqrt(5)) { on = 1; d = 0; } p[t] = on; }
  return { p, ex: new Array(c.length).fill(NaN) };
}
export function zscore(b, L) { const o = new Array(b.length).fill(NaN); for (let t = L - 1; t < b.length; t++) { const w = b.slice(t - L + 1, t + 1); if (!w.every(isF)) continue; const m = mean(w), s = Math.sqrt(mean(w.map((x) => (x - m) ** 2))); o[t] = s > 0 ? (b[t] - m) / s : NaN; } return o; }
function cheap(c, b, L, zi, T) { // price unusually low against its fair value (b = ln(price / fair)); out when back to its own average or after T days
  const z = zscore(b, L), p = new Array(c.length).fill(0); let on = 0, d = 0;
  for (let t = L; t < c.length; t++) { if (on) { d++; if (z[t] >= 0 || d >= T) on = 0; } else if (z[t] <= -zi) { on = 1; d = 0; } p[t] = on; }
  return { p, ex: new Array(c.length).fill(NaN), z };
}
export const RULES = {
  DON20: { fa: 'شکست سقف ۲۰ روزه، خروج زیر کف ۱۰ روزه', f: (c) => channel(c, 20, 10) },
  DON55: { fa: 'شکست سقف ۵۵ روزه، خروج زیر کف ۲۰ روزه', f: (c) => channel(c, 55, 20) },
  DON120: { fa: 'شکست سقف ۱۲۰ روزه، خروج زیر کف ۶۰ روزه', f: (c) => channel(c, 120, 60) },
  BRK20: { fa: 'شکست سقف ۲۰ روزه با حد ضرر، هدف ۲ برابر ریسک و مهلت ۲۰ روز', f: (c) => bracket(c, 20, 4, 2, 20) },
  BRK55: { fa: 'شکست سقف ۵۵ روزه با حد ضرر، هدف ۳ برابر ریسک و مهلت ۶۰ روز', f: (c) => bracket(c, 55, 4, 3, 60) },
  MA50: { fa: 'قیمت بالای میانگین ۵۰ و آن بالای میانگین ۲۰۰', f: (c) => maState(c, 50, 200) },
  MA20_100: { fa: 'میانگین ۲۰ بالای میانگین ۱۰۰', f: (c) => maCross(c, 20, 100) },
  SMA200: { fa: 'قیمت بالای میانگین ۲۰۰ روزه', f: (c) => above(c, 200) },
  SMA100: { fa: 'قیمت بالای میانگین ۱۰۰ روزه', f: (c) => above(c, 100) },
  MOM60: { fa: 'مومنتوم ۶۰ روزه', f: (c) => mom(c, 60, 20) },
  MOM120: { fa: 'مومنتوم ۱۲۰ روزه', f: (c) => mom(c, 120, 20) },
  DIP: { fa: 'خرید افت تند ۵ روزه در روند صعودی', f: (c) => dip(c, 2, 10) },
  CHEAP: { fa: 'ارزان نسبت به ارزش ذاتی (حباب پایین)', need: 'fair', f: (c, b) => cheap(c, b, 120, 1.5, 40) },
};
export const WARM = 205; // no rule trades before this many closes, so all start on the same day

/* ---------- back-test ---------- */
/** daily net log-less returns of one asset under positions p: the position decided at t is held from close t+1 to close t+2 */
export function run(rows, p, rt, from = WARM) {
  const c = rows.map((r) => r[1]), n = c.length, day = [], tr = []; let e = -1;
  for (let t = from; t < n; t++) { // held during (t-1 → t): decided at t-2 or before → h = p[t-2]
    const h = t >= 2 ? p[t - 2] : 0, h0 = t >= 3 && t - 1 >= from ? p[t - 3] : 0, g = c[t] / c[t - 1] - 1;
    day.push({ d: rows[t][0], g, h, k: h !== h0 ? 1 : 0 });
    if (h && !h0) e = t - 1;
    if (!h && h0 && e >= 0) { tr.push({ i: e, x: t - 1, d: rows[e][0], dx: rows[t - 1][0], days: t - 1 - e, g: c[t - 1] / c[e] - 1, r: c[t - 1] / c[e] - 1 - rt }); e = -1; }
  }
  const open = e >= 0 ? { i: e, d: rows[e][0], days: n - 1 - e, g: c[n - 1] / c[e] - 1 } : null;
  return { day, tr, open };
}
/** equal-weight pool of several assets by calendar date → [{d, s: strategy net, b: hold}] */
export function pool(runs, rt, a = 0, z = 99999999) {
  const M = new Map();
  for (const R of runs) for (const x of R.day) { if (x.d < a || x.d > z) continue; const o = M.get(x.d) || { d: x.d, s: 0, b: 0, h: 0, n: 0 }; o.s += x.h * x.g - x.k * rt / 2; o.b += x.g; o.h += x.h; o.n++; M.set(x.d, o); }
  return [...M.values()].sort((p, q) => p.d - q.d).map((o) => ({ d: o.d, s: o.s / o.n, b: o.b / o.n, h: o.h / o.n }));
}
export function stats(P, yr = 250) {
  const f = (k) => { let e = 1, pk = 1, dd = 0; for (const x of P) { e *= 1 + x[k]; if (e > pk) pk = e; dd = Math.min(dd, e / pk - 1); } const m = mean(P.map((x) => x[k])), s = Math.sqrt(mean(P.map((x) => (x[k] - m) ** 2))); return { ann: Math.pow(Math.max(e, 1e-9), yr / P.length) - 1, sh: s > 0 ? m / s * Math.sqrt(yr) : 0, dd }; };
  return { n: P.length, s: f('s'), b: f('b'), exp: mean(P.map((x) => x.h)) };
}
/** trades' figures */
export function trStats(T, rt) {
  if (!T.length) return { n: 0 }; const w = T.filter((x) => x.r > 0), l = T.filter((x) => x.r <= 0), gl = -l.reduce((s, x) => s + x.r, 0), q = T.map((x) => x.r).sort((a, b) => a - b), Q = (p) => q[Math.min(q.length - 1, Math.floor(p * q.length))];
  const by = {}; T.forEach((x) => { const y = Math.floor(x.d / 1e4); (by[y] = by[y] || []).push(x.r); }); const ys = Object.keys(by);
  return { n: T.length, hit: w.length / T.length, avg: mean(T.map((x) => x.r)), c2: mean(T.map((x) => x.r)) - rt, pf: gl > 0 ? w.reduce((s, x) => s + x.r, 0) / gl : null, q10: Q(0.1), med: Q(0.5), q90: Q(0.9), win: w.length ? mean(w.map((x) => x.r)) : null, loss: l.length ? mean(l.map((x) => x.r)) : null, days: mean(T.map((x) => x.days)), ypos: ys.filter((y) => mean(by[y]) > 0).length, yn: ys.length };
}
/** is the timing better than the same holding pattern started on another day? All assets' positions are shifted together (circular),
    so their common moves and the length of the holdings are kept. Every shift from 20 days up is tried, so no random draw is involved.
    p = share of shifts at least as good as the real one. */
export function shiftTest(runs, rt, a, z) {
  const dates = [...new Set(runs.flatMap((R) => R.day.filter((x) => x.d >= a && x.d <= z).map((x) => x.d)))].sort((p, q) => p - q), ix = new Map(dates.map((d, i) => [d, i])), N = dates.length;
  const A = runs.map((R) => { const g = new Float64Array(N).fill(NaN), h = new Uint8Array(N); let last = 0; R.day.forEach((x) => { const i = ix.get(x.d); if (i == null) return; g[i] = x.g; h[i] = x.h; }); for (let i = 0; i < N; i++) { if (g[i] === g[i]) last = h[i]; else h[i] = last; } return { g, h }; });
  const cnt = new Uint8Array(N); for (const x of A) for (let i = 0; i < N; i++) if (x.g[i] === x.g[i]) cnt[i]++;
  for (const x of A) for (let i = 0; i < N; i++) x.g[i] = x.g[i] === x.g[i] && cnt[i] ? x.g[i] / cnt[i] : 0;
  // prefix sums over the returns and the runs of held days: one shift costs only the number of runs
  const Q = A.map((x) => { const c = new Float64Array(2 * N + 1), r = []; for (let i = 0; i < 2 * N; i++) c[i + 1] = c[i] + x.g[i % N]; for (let i = 0; i < N; i++) if (x.h[i]) { const a0 = i; while (i < N && x.h[i]) i++; r.push([a0, i]); } return { c, r }; });
  const score = (k) => { let tot = 0; for (const x of Q) for (const [p, q] of x.r) { let u = p - k; if (u < 0) u += N; tot += x.c[u + q - p] - x.c[u]; } return tot; };
  const real = score(0); let ge = 0, B = 0; for (let k = 20; k <= N - 20; k++) { B++; if (score(k) >= real) ge++; }
  return { p: (ge + 1) / (B + 1), real, days: N };
}
