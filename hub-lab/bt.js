'use strict';
/* Single-asset long-only simulator. Decision at the CLOSE of day t (data <= t); fill at the OPEN of day t+1 — no look-ahead.
   Iran constraints: no buy into a locked limit-up open (X.lock[i]===1), no sale into a locked limit-down (lock===-1; the order stays pending);
   stops execute at min(open, stop) on a gap; round-trip cost (from hub-research/costs40.json, assumption-labelled) is charged half on entry and half on exit. */
function sim(X, sig, o) {   // sig:{enter,exit} Uint8Array; o:{cost, stopArr?(atr at t), stopK, maxHold, filter?:Uint8Array}
  const n = X.n, r = new Float64Array(n), inpos = new Uint8Array(n), trades = [], half = (o.cost || 0) / 2; let pos = 0, pe = 0, px = 0, stop = NaN, held = 0, pendExit = 0, missed = 0, ent = -1, hi = 0;
  const exitAt = (i, price, why) => { trades.push({ i0: ent, i1: i, d0: X.d[ent], d1: X.d[i], ret: price / px - 1 - o.cost, why }); pos = 0; pendExit = 0; };
  for (let i = 1; i < n; i++) {
    if (pe) { pe = 0; if (X.lock[i] === 1) missed++; else { pos = 1; px = X.o[i]; ent = i; held = 0; hi = X.h[i]; stop = o.stopK && o.atr && isFinite(o.atr[i - 1]) ? px - o.stopK * o.atr[i - 1] : NaN;
      if (isFinite(stop) && X.l[i] <= stop && X.lock[i] !== -1) { const f = Math.min(X.o[i], stop); r[i] = f / px - 1 - o.cost; inpos[i] = 1; exitAt(i, f, 'stop'); } else { r[i] = X.c[i] / px - 1 - half; inpos[i] = 1; } } }
    else if (pos) {
      held++; if (X.h[i] > hi) hi = X.h[i];
      if (isFinite(stop) && o.trail && o.atr && isFinite(o.atr[i - 1])) stop = Math.max(stop, hi - o.stopK * o.atr[i - 1]);
      if (pendExit && X.lock[i] !== -1) { r[i] = X.o[i] / X.c[i - 1] - 1 - half; inpos[i] = 1; exitAt(i, X.o[i], 'signal'); }
      else if (isFinite(stop) && X.l[i] <= stop && X.lock[i] !== -1) { const f = Math.min(X.o[i], stop); r[i] = f / X.c[i - 1] - 1 - half; inpos[i] = 1; exitAt(i, f, 'stop'); }
      else { r[i] = X.c[i] / X.c[i - 1] - 1; inpos[i] = 1; }
    }
    if (!pos && !pe && sig.enter[i] && (!o.filter || o.filter[i])) pe = 1;
    if (pos && !pendExit && (sig.exit[i] || (o.maxHold && held + 1 >= o.maxHold))) pendExit = 1;
  }
  return { r, inpos, trades, missed };
}
const cum = r => { let e = 1; for (let i = 0; i < r.length; i++) e *= 1 + r[i]; return e - 1; };
function mdd(r) { let e = 1, pk = 1, m = 0; for (let i = 0; i < r.length; i++) { e *= 1 + r[i]; if (e > pk) pk = e; const d = e / pk - 1; if (d < m) m = d; } return m; }
function metrics(r, trades, ppy) {   // r: portfolio daily series; trades: pooled trade list
  ppy = ppy || 245; const n = r.length; let s = 0, s2 = 0, dn = 0; for (let i = 0; i < n; i++) { s += r[i]; s2 += r[i] * r[i]; if (r[i] < 0) dn += r[i] * r[i]; }
  const m = s / n, sd = Math.sqrt(Math.max(0, s2 / n - m * m)), tot = cum(r), cagr = n > 0 ? Math.pow(1 + tot, ppy / n) - 1 : NaN, dd = mdd(r);
  const w = trades.filter(t => t.ret > 0), l = trades.filter(t => t.ret <= 0), gw = w.reduce((a, t) => a + t.ret, 0), gl = -l.reduce((a, t) => a + t.ret, 0);
  return { n, netReturn: tot, cagr, sharpe: sd > 0 ? m / sd * Math.sqrt(ppy) : NaN, sortino: dn > 0 ? m * ppy / Math.sqrt(dn / n * ppy) : NaN, maxDD: dd, calmar: dd < 0 ? cagr / -dd : NaN, recovery: dd < 0 ? tot / -dd : NaN,
    trades: trades.length, winRate: trades.length ? w.length / trades.length : NaN, avgWin: w.length ? gw / w.length : NaN, avgLoss: l.length ? -gl / l.length : NaN, profitFactor: gl > 0 ? gw / gl : (gw > 0 ? Infinity : NaN),
    expectancy: trades.length ? trades.reduce((a, t) => a + t.ret, 0) / trades.length : NaN, tradesPerYear: n ? trades.length / (n / ppy) : NaN };
}
module.exports = { sim, metrics, cum, mdd };
