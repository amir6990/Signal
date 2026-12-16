/* Finance Hub — AMMIM: Adaptive Multi-Factor Market Intelligence Model (directive 34, version am1)
   Why it exists: the per-asset lab (directive 33) could not detect any realistic edge — with 2–30 independent outcomes per asset the minimum
   detectable Brier skill was 8–38 %, while real market edges are 1–5 %. AMMIM pools assets of one behavioural FAMILY into one model
   (assets share parameters, features are family-specific), forecasts SIX targets instead of one binary sign, and is judged per family with a
   date-block bootstrap (cross-asset dependence and overlapping horizons respected) and Benjamini–Hochberg across all pre-registered tests.
   Layers: L1 price structure (multi-horizon momentum, acceleration, causal ZigZag swings, structure, failed breakouts, support/resistance,
   accumulation/distribution) · L2 volume, liquidity, limit locks · L3 volatility and regime · L4 cycle phase and turning-point position ·
   L5 intermarket per family (market and sector breadth, dollar, ounce, ECM gap, tether premium, BTC) + cross-sectional ranks per date.
   Learners: pooled ridge (linear / logistic), pooled histogram gradient boosting, a regime-gated choice, a non-negative stack.
   Targets per horizon h (σ = 20-session vol at t, s = σ√h): T1 up/flat/down beyond ±0.5s · T2 10/50/90 % quantiles of r/s · T3 high and low
   excursion /s · T4 bottom / top · T5 take-profit +s before stop −0.5s · T6 drawdown ≤ −1.5s. Pre-registration: claude/directive-34-preregistration.md. */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  var VER = 'am1', KEY = 'hub.ammim.v1', NOWK = 'hub.ammimnow.v1', LOGK = 'hub.amlog.v1', HS = [5, 20, 60], HZID = { 5: 'S', 20: 'M', 60: 'L' };
  function isF(x) { return typeof x === 'number' && isFinite(x); }
  var sig = function (z) { return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z)))); }, clip = function (p) { return Math.min(0.995, Math.max(0.005, p)); };
  var TG = [{ id: 'T1', fa: 'جهت سه‌حالته (رشد / خنثی / افت)', k: 2, bin: true }, { id: 'T2', fa: 'بازده و بازهٔ محتمل (چندک ۱۰، ۵۰، ۹۰٪)', k: 3 }, { id: 'T3', fa: 'سقف و کف محتمل (بیشینهٔ بالا و پایین)', k: 2 },
    { id: 'T4', fa: 'نقطهٔ عطف (کف / سقف)', k: 2, bin: true }, { id: 'T5', fa: 'فرصت معاملاتی (هدف پیش از حد ضرر)', k: 1, bin: true }, { id: 'T6', fa: 'ریسک افت شدید', k: 1, bin: true }];
  // fixed-income funds were removed from AMMIM by the user's decision (2026-12-01): their prices are near-deterministic (daily accrual and
  // distribution drops), so their «skill» is mechanical, not a trading edge. They are neither modelled, forecast nor used in decisions.
  var EXCLUDED = { fixed: 'صندوق‌های درآمد ثابت' };
  var CAND = [{ id: 'B0', fa: 'نرخ پایه (فراوانی خود دارایی)', cx: 0 }, { id: 'B1', fa: 'نرخ پایهٔ شرطی بر رژیم', cx: 1 }, { id: 'PREV', fa: 'مدل قبلی: لجستیک تک‌دارایی (ویژگی‌های رهنمود ۳۳)', cx: 2 },
    { id: 'PPREV', fa: 'همان ویژگی‌ها، یادگیری تجمیعی خانواده', cx: 2 }, { id: 'LIN', fa: 'AMMIM خطی (Ridge تجمیعی روی لایه‌های ۱ تا ۵)', cx: 3 }, { id: 'GBM', fa: 'AMMIM گرادیان‌بوستینگ تجمیعی', cx: 5 },
    { id: 'ADP', fa: 'AMMIM تطبیقی (انتخاب بر پایهٔ رژیم)', cx: 6 }, { id: 'STK', fa: 'AMMIM ترکیبی (Stacking غیرمنفی)', cx: 6 },
    { id: 'LAS', fa: 'AMMIM لاسو (L1) تجمیعی — d38', cx: 3 }, { id: 'ENT', fa: 'AMMIM الاستیک‌نت تجمیعی — d38', cx: 3 }, { id: 'QR', fa: 'AMMIM رگرسیون چندکی خطی (فقط چندک‌ها) — d38', cx: 4 }];
  var CI = {}; CAND.forEach(function (c, i) { CI[c.id] = i; });
  var FAM = { gold: { fa: 'طلا و سکه', refit: 60, cost: 0.01, slip: 0.005 }, fx: { fa: 'ارز و تتر', refit: 60, cost: 0.01, slip: 0.005 }, crypto: { fa: 'رمزارز', refit: 60, cost: 0.002, slip: 0.001 },
    stock: { fa: 'سهام', refit: 120, cost: 0.012, slip: 0.005, panel: true, stride: 3 }, eqfund: { fa: 'صندوق‌های سهامی، مختلط و شاخصی', refit: 120, cost: 0.003, slip: 0.002, panel: true, stride: 2 },
    cfund: { fa: 'صندوق‌های کالایی (طلا)', refit: 120, cost: 0.003, slip: 0.002, panel: true, stride: 1 },
    cmdty: { fa: 'نفت و کالاهای جهانی', refit: 60, cost: 0.002, slip: 0.001 }, world: { fa: 'انس و نرخ بهرهٔ جهانی', refit: 60, cost: 0.002, slip: 0.001 }, index: { fa: 'شاخص‌های بورس', refit: 60, cost: 0.012, slip: 0.005 } };

  /* ---------- features ---------- */
  var FB = ['m1', 'm5', 'm20', 'm60', 'm120', 'acc', 'hi250', 'lo250', 'dSH', 'dSL', 'struct', 'failBO', 'srDen', 'srUp', 'srDn',     // L1
    'cmf', 'vz', 'valTr', 'illiq', 'lockBal', 'lockNow',                                                                                // L2
    'lv20', 'vr', 'park', 'bbw', 'trendz', 'dTrend', 'shock',                                                                           // L3
    'rsi', 'z20', 'don20', 'don60', 'phase'];                                                                                           // L4
  var LAYER = { L1: FB.slice(0, 15), L2: FB.slice(15, 21), L3: FB.slice(21, 28), L4: FB.slice(28) };
  // per-asset causal features. A = { d, c, h, l, v?, val?, lock? }
  function own(A, from) { from = from || 0; var n = A.c.length, c = A.c, H = A.h || c, Lo = A.l || c, lr = new Float64Array(n), F = {}; FB.forEach(function (k) { F[k] = new Float64Array(n).fill(NaN); });
    for (var i = 1; i < n; i++) lr[i] = Math.log(c[i] / c[i - 1]);
    // rolling sums for volatility
    var s1 = new Float64Array(n + 1), s2 = new Float64Array(n + 1); for (var i2 = 0; i2 < n; i2++) { s1[i2 + 1] = s1[i2] + lr[i2]; s2[i2 + 1] = s2[i2] + lr[i2] * lr[i2]; }
    var sdw = function (e, w) { var a = e - w + 1; if (a < 1) return NaN; var m = (s1[e + 1] - s1[a]) / w; return Math.sqrt(Math.max(1e-12, ((s2[e + 1] - s2[a]) - w * m * m) / (w - 1))); };
    var atr = new Float64Array(n); var a14 = NaN; for (var i3 = 1; i3 < n; i3++) { var tr = Math.max(H[i3] - Lo[i3], Math.abs(H[i3] - c[i3 - 1]), Math.abs(Lo[i3] - c[i3 - 1])); if (!(tr > 0)) tr = Math.abs(c[i3] - c[i3 - 1]); a14 = isF(a14) ? a14 + (tr - a14) / 14 : tr; atr[i3] = a14 || c[i3] * 0.01; }
    // causal ZigZag (3 ATR): a pivot is usable only from its confirmation bar
    var piv = [], dir = 0, ep = c[0], ei = 0, conf = []; for (var j = 1; j < n; j++) { var th = 3 * atr[j], x = c[j];
      if (dir >= 0) { if (x > ep || (dir === 0 && x >= ep)) { ep = x; ei = j; if (!dir && x - c[0] > th) dir = 1; } if (dir === 1 && ep - x >= th) { piv.push({ i: ei, t: j, ty: 1, p: ep }); dir = -1; ep = x; ei = j; continue; } }
      if (dir <= 0) { if (x < ep || (dir === 0 && x <= ep)) { ep = x; ei = j; if (!dir && c[0] - x > th) dir = -1; } if (dir === -1 && x - ep >= th) { piv.push({ i: ei, t: j, ty: -1, p: ep }); dir = 1; ep = x; ei = j; } } }
    var pk = 0, P = [];   // P: confirmed pivots so far
    var hasV = !!(A.v && A.v.some(function (q) { return q > 0; })), hasVal = !!(A.val && A.val.some(function (q) { return q > 0; }));
    for (var t = 0; t < n; t++) { while (pk < piv.length && piv[pk].t <= t) P.push(piv[pk++]); if (t < from) continue; var s20 = sdw(t, 20); if (!(s20 > 0) || t < 60) continue;
      var L = function (k) { return t >= k ? Math.log(c[t] / c[t - k]) : NaN; }, at = atr[t] / c[t];
      F.m1[t] = lr[t] / s20; F.m5[t] = L(5) / (s20 * Math.sqrt(5)); F.m20[t] = L(20) / (s20 * Math.sqrt(20)); F.m60[t] = L(60) / (s20 * Math.sqrt(60)); F.m120[t] = L(120) / (s20 * Math.sqrt(120));
      F.acc[t] = F.m20[t] - F.m60[t] / Math.sqrt(3);
      var hh = -Infinity, ll = Infinity; for (var q = Math.max(0, t - 249); q <= t; q++) { if (H[q] > hh) hh = H[q]; if (Lo[q] < ll) ll = Lo[q]; } F.hi250[t] = Math.log(c[t] / hh) / s20; F.lo250[t] = Math.log(c[t] / ll) / s20;
      var lh = null, lL = null, lh2 = null, lL2 = null; for (var q2 = P.length - 1; q2 >= 0 && (!lh2 || !lL2); q2--) { var pv = P[q2]; if (pv.ty > 0) { if (!lh) lh = pv; else if (!lh2) lh2 = pv; } else { if (!lL) lL = pv; else if (!lL2) lL2 = pv; } }
      F.dSH[t] = lh ? Math.max(-10, Math.min(10, Math.log(c[t] / lh.p) / at)) : NaN; F.dSL[t] = lL ? Math.max(-10, Math.min(10, Math.log(c[t] / lL.p) / at)) : NaN;
      F.struct[t] = (lh && lh2 ? Math.sign(lh.p - lh2.p) : 0) + (lL && lL2 ? Math.sign(lL.p - lL2.p) : 0);
      // failed breakout (+1 failed upside break, −1 failed downside break) within the last 5 sessions
      var fb = 0; if (t >= 26) { var h20 = -Infinity, l20 = Infinity; for (var q3 = t - 25; q3 < t - 5; q3++) { if (H[q3] > h20) h20 = H[q3]; if (Lo[q3] < l20) l20 = Lo[q3]; } var mx = -Infinity, mn = Infinity; for (var q4 = t - 5; q4 <= t; q4++) { if (H[q4] > mx) mx = H[q4]; if (Lo[q4] < mn) mn = Lo[q4]; }
        if (mx > h20 && c[t] < h20) fb = 1; else if (mn < l20 && c[t] > l20) fb = -1; } F.failBO[t] = fb;
      // support / resistance from the last 12 confirmed pivots: density within 1 ATR and distance to the nearest level above / below
      var den = 0, up = 10, dn = 10; for (var q5 = Math.max(0, P.length - 12); q5 < P.length; q5++) { var dd = Math.log(P[q5].p / c[t]) / at; if (Math.abs(dd) <= 1) den++; if (dd > 0 && dd < up) up = dd; if (dd < 0 && -dd < dn) dn = -dd; } F.srDen[t] = den; F.srUp[t] = up; F.srDn[t] = dn;
      if (hasV) { var mfv = 0, vv = 0; for (var q6 = t - 19; q6 <= t; q6++) { var rg = H[q6] - Lo[q6], clv = rg > 0 ? ((c[q6] - Lo[q6]) - (H[q6] - c[q6])) / rg : 0; mfv += clv * (A.v[q6] || 0); vv += A.v[q6] || 0; } F.cmf[t] = vv > 0 ? mfv / vv : NaN;
        var lv = [], cur = A.v[t] > 0 ? Math.log(A.v[t]) : NaN; for (var q7 = t - 59; q7 <= t; q7++) if (A.v[q7] > 0) lv.push(Math.log(A.v[q7])); if (lv.length > 20 && isF(cur)) { var m7 = 0; lv.forEach(function (x) { m7 += x; }); m7 /= lv.length; var s7 = 0; lv.forEach(function (x) { s7 += (x - m7) * (x - m7); }); s7 = Math.sqrt(s7 / (lv.length - 1)); F.vz[t] = s7 > 0 ? (cur - m7) / s7 : 0; } }
      if (hasVal && t >= 120) { var a20 = 0, a120 = 0, il = 0, ni = 0; for (var q8 = t - 119; q8 <= t; q8++) { var vl = A.val[q8] || 0; a120 += vl; if (q8 > t - 20) { a20 += vl; if (vl > 0) { il += Math.abs(lr[q8]) / vl; ni++; } } }
        F.valTr[t] = a120 > 0 && a20 > 0 ? Math.log((a20 / 20) / (a120 / 120)) : NaN; F.illiq[t] = ni ? Math.log(il / ni * 1e9 + 1e-12) : NaN; }
      if (A.lock) { var lb = 0; for (var q9 = t - 19; q9 <= t; q9++) lb += A.lock[q9] || 0; F.lockBal[t] = lb / 20; F.lockNow[t] = A.lock[t] || 0; }
      var s250 = sdw(t, 250), s60 = sdw(t, 60); F.lv20[t] = Math.log(s20); F.vr[t] = isF(s250) ? Math.log(s20 / s250) : NaN;
      var pk2 = 0; for (var qa = t - 19; qa <= t; qa++) { var hl = Math.log(Math.max(H[qa], c[qa]) / Math.max(1e-12, Math.min(Lo[qa], c[qa]))); pk2 += hl * hl; } var pv2 = Math.sqrt(pk2 / (20 * 4 * Math.LN2)); F.park[t] = pv2 > 0 ? Math.log(pv2 / s20) : NaN;
      if (t >= 250) { var below = 0; for (var qb = t - 249; qb <= t; qb += 5) if (sdw(qb, 20) < s20) below++; F.bbw[t] = below / 50; }
      F.trendz[t] = isF(s60) && t >= 120 ? L(120) / (s60 * Math.sqrt(120)) : NaN; F.dTrend[t] = isF(F.trendz[t]) && isF(F.trendz[t - 20]) ? F.trendz[t] - F.trendz[t - 20] : NaN;
      var sh = 0; for (var qc = t - 4; qc <= t; qc++) sh = Math.max(sh, Math.abs(lr[qc]) / s20); F.shock[t] = sh;
      var g = 0, ls = 0; for (var qd = t - 13; qd <= t; qd++) { if (lr[qd] > 0) g += lr[qd]; else ls -= lr[qd]; } F.rsi[t] = g + ls > 0 ? g / (g + ls) : 0.5;
      var m20 = 0; for (var qe = t - 19; qe <= t; qe++) m20 += c[qe]; m20 /= 20; var sc = 0; for (var qf = t - 19; qf <= t; qf++) sc += (c[qf] - m20) * (c[qf] - m20); sc = Math.sqrt(sc / 19); F.z20[t] = sc > 0 ? (c[t] - m20) / sc : 0;
      var dh = -Infinity, dl = Infinity; for (var qg = t - 59; qg <= t; qg++) { if (H[qg] > dh) dh = H[qg]; if (Lo[qg] < dl) dl = Lo[qg]; } F.don60[t] = dh > dl ? (c[t] - dl) / (dh - dl) : 0.5;
      var dh2 = -Infinity, dl2 = Infinity; for (var qh = t - 19; qh <= t; qh++) { if (H[qh] > dh2) dh2 = H[qh]; if (Lo[qh] < dl2) dl2 = Lo[qh]; } F.don20[t] = dh2 > dl2 ? (c[t] - dl2) / (dh2 - dl2) : 0.5;
      if (P.length >= 4) { var sp = []; for (var qi = Math.max(1, P.length - 6); qi < P.length; qi++) sp.push(P[qi].i - P[qi - 1].i); sp.sort(function (a, b) { return a - b; }); var md = sp[sp.length >> 1]; F.phase[t] = md > 0 ? Math.log((t - P[P.length - 1].i + 1) / md) : NaN; } }
    return { F: F, lr: lr, atr: atr, sd20: function (t) { return sdw(t, 20); }, sd60: function (t) { return sdw(t, 60); }, sd250: function (t) { return sdw(t, 250); } }; }

  /* ---------- targets for horizon h ---------- */
  function targets(A, O, h) { var n = A.c.length, c = A.c, H = A.h || c, Lo = A.l || c, Y = { up: new Float64Array(n).fill(NaN), dn: new Float64Array(n).fill(NaN), z: new Float64Array(n).fill(NaN), hi: new Float64Array(n).fill(NaN), lo: new Float64Array(n).fill(NaN),
      bot: new Float64Array(n).fill(NaN), top: new Float64Array(n).fill(NaN), tp: new Float64Array(n).fill(NaN), tpr: new Float64Array(n).fill(NaN), dd: new Float64Array(n).fill(NaN), s: new Float64Array(n).fill(NaN), r: new Float64Array(n).fill(NaN) };
    for (var t = 60; t + h < n; t++) { var s20 = O.sd20(t); if (!(s20 > 0)) continue; var s = s20 * Math.sqrt(h), r = Math.log(c[t + h] / c[t]), mx = -Infinity, mn = Infinity, lab = 0, done = false, TP = Math.log(1 + s), SL = Math.log(1 - 0.5 * s), ret = null;
      for (var q = t + 1; q <= t + h; q++) { var hq = Math.log(Math.max(H[q], c[q]) / c[t]), lq = Math.log(Math.min(Lo[q], c[q]) / c[t]); if (hq > mx) mx = hq; if (lq < mn) mn = lq;
        if (!done) { if (lq <= SL) { lab = 0; done = true; ret = Math.exp(SL) - 1; } else if (hq >= TP) { lab = 1; done = true; ret = Math.exp(TP) - 1; } } }
      Y.s[t] = s; Y.r[t] = r; Y.up[t] = r > 0.5 * s ? 1 : 0; Y.dn[t] = r < -0.5 * s ? 1 : 0; Y.z[t] = r / s; Y.hi[t] = Math.max(0, mx) / s; Y.lo[t] = Math.max(0, -mn) / s;
      Y.bot[t] = mn >= Math.log(1 - 0.25 * s) && mx >= Math.log(1 + s) ? 1 : 0; Y.top[t] = mx <= Math.log(1 + 0.25 * s) && mn <= Math.log(1 - s) ? 1 : 0;
      Y.tp[t] = lab; Y.tpr[t] = done ? ret : Math.exp(r) - 1; Y.dd[t] = mn <= Math.log(1 - 1.5 * s) ? 1 : 0; }
    return Y; }
  // the components each target learns (binary components → probability; others → regression on the s-scaled value)
  var COMP = { T1: [['up', 'b'], ['dn', 'b']], T2: [['z', 'q']], T3: [['hi', 'r'], ['lo', 'r']], T4: [['bot', 'b'], ['top', 'b']], T5: [['tp', 'b']], T6: [['dd', 'b']] };
  var QS = [0.1, 0.5, 0.9];
  function lossOf(tg, p, Y, t) { // p: prediction vector for the target; returns loss or NaN
    if (tg === 'T1') { var u = Y.up[t], d = Y.dn[t]; if (!isF(u)) return NaN; var pu = p[0], pd = p[1], s = pu + pd; if (s > 0.99) { pu /= s / 0.99; pd /= s / 0.99; } var F1 = pd, F2 = 1 - pu, O1 = d, O2 = 1 - u; return ((F1 - O1) * (F1 - O1) + (F2 - O2) * (F2 - O2)) / 2; }
    if (tg === 'T2') { var z = Y.z[t]; if (!isF(z)) return NaN; var L = 0; for (var k = 0; k < 3; k++) { var e = z - p[k]; L += Math.max(QS[k] * e, (QS[k] - 1) * e); } return L / 3; }
    if (tg === 'T3') { var a = Y.hi[t], b = Y.lo[t]; if (!isF(a)) return NaN; return (Math.abs(a - p[0]) + Math.abs(b - p[1])) / 2; }
    if (tg === 'T4') { var x = Y.bot[t], y = Y.top[t]; if (!isF(x)) return NaN; return ((p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y)) / 2; }
    if (tg === 'T5') { var w = Y.tp[t]; return isF(w) ? (p[0] - w) * (p[0] - w) : NaN; }
    var v = Y.dd[t]; return isF(v) ? (p[0] - v) * (p[0] - v) : NaN; }

  /* ---------- learners ---------- */
  function solve(A, b) { var n = b.length, M = A.map(function (r, i) { return r.slice().concat([b[i]]); });
    for (var c = 0; c < n; c++) { var p = c; for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; if (Math.abs(M[p][c]) < 1e-12) return null; var t = M[c]; M[c] = M[p]; M[p] = t;
      for (var r2 = 0; r2 < n; r2++) { if (r2 === c) continue; var f = M[r2][c] / M[c][c]; if (!f) continue; for (var c2 = c; c2 <= n; c2++) M[r2][c2] -= f * M[c][c2]; } }
    return M.map(function (r, i) { return r[n] / r[i]; }); }
  // design rows are Float64Array(k) of standardised features (NaN → 0); kind 'b' logistic (IRLS), 'r' / 'q' least squares; ridge λ on slopes
  function ridge(X, y, kind, lam) { var n = y.length, k = X.length ? X[0].length + 1 : 1, b = new Float64Array(k), it = kind === 'b' ? 5 : 1;
    if (kind === 'b') { var m = 0; for (var i = 0; i < n; i++) m += y[i]; m = Math.min(0.99, Math.max(0.01, m / n)); b[0] = Math.log(m / (1 - m)); }
    for (var s = 0; s < it; s++) { var G = new Float64Array(k), Hm = []; for (var a = 0; a < k; a++) Hm.push(new Float64Array(k));
      for (var i2 = 0; i2 < n; i2++) { var x = X[i2], z = b[0]; for (var j = 1; j < k; j++) z += b[j] * x[j - 1]; var w, r; if (kind === 'b') { var p = sig(z); w = Math.max(1e-6, p * (1 - p)); r = y[i2] - p; } else { w = 1; r = y[i2] - z; }
        G[0] += r; Hm[0][0] += w; for (var j2 = 1; j2 < k; j2++) { var xj = x[j2 - 1]; G[j2] += r * xj; Hm[j2][0] += w * xj; var wx = w * xj; for (var j3 = 1; j3 <= j2; j3++) Hm[j2][j3] += wx * x[j3 - 1]; } }
      var HH = []; for (var a2 = 0; a2 < k; a2++) { var row = new Array(k); for (var a3 = 0; a3 < k; a3++) row[a3] = a3 <= a2 ? Hm[a2][a3] : Hm[a3][a2]; if (a2) { row[a2] += lam * n / 1000; G[a2] -= lam * n / 1000 * b[a2]; } row[a2] += 1e-9; HH.push(row); }
      var d = solve(HH, Array.prototype.slice.call(G)); if (!d) break; var mx = 0; for (var j4 = 0; j4 < k; j4++) { b[j4] += d[j4]; mx = Math.max(mx, Math.abs(d[j4])); } if (mx < 1e-6) break; }
    return Array.prototype.slice.call(b); }

  // d38: elastic-net by coordinate descent (alpha 1 = lasso). kind 'r' squared error, 'b' logistic via 3 IRLS rounds. λ on the standardised scale of the loss (per-observation).
  function enet(X, y, kind, lam, alpha) { var n = y.length, k = X.length ? X[0].length + 1 : 1, b = new Float64Array(k), m = 0; for (var i = 0; i < n; i++) m += y[i]; m /= n;
    if (kind === 'b') { var mm = Math.min(0.99, Math.max(0.01, m)); b[0] = Math.log(mm / (1 - mm)); } else b[0] = m;
    var rounds = kind === 'b' ? 3 : 1, st = function (z, g) { return z > g ? z - g : z < -g ? z + g : 0; };
    for (var rd = 0; rd < rounds; rd++) { var w = new Float64Array(n), z = new Float64Array(n), eta = new Float64Array(n);
      for (var i2 = 0; i2 < n; i2++) { var x = X[i2], e = b[0]; for (var j = 1; j < k; j++) e += b[j] * x[j - 1]; eta[i2] = e; if (kind === 'b') { var p = sig(e); w[i2] = Math.max(1e-6, p * (1 - p)); z[i2] = e + (y[i2] - p) / w[i2]; } else { w[i2] = 1; z[i2] = y[i2]; } }
      var r = new Float64Array(n), sw = 0; for (var i3 = 0; i3 < n; i3++) { r[i3] = z[i3] - eta[i3]; sw += w[i3]; }
      for (var it = 0; it < 60; it++) { var mx = 0, d0 = 0; for (var i4 = 0; i4 < n; i4++) d0 += w[i4] * r[i4]; d0 /= sw; b[0] += d0; for (var i5 = 0; i5 < n; i5++) r[i5] -= d0;
        for (var j2 = 1; j2 < k; j2++) { var num = 0, den = 0; for (var i6 = 0; i6 < n; i6++) { var xv = X[i6][j2 - 1]; num += w[i6] * xv * r[i6]; den += w[i6] * xv * xv; } num /= sw; den /= sw; var old = b[j2], nb = st(num + den * old, lam * alpha) / (den + lam * (1 - alpha)); if (nb !== old) { var df = nb - old; for (var i7 = 0; i7 < n; i7++) r[i7] -= df * X[i7][j2 - 1]; b[j2] = nb; mx = Math.max(mx, Math.abs(df)); } }
        if (Math.abs(d0) < 1e-7 && mx < 1e-5) break; } }
    return Array.prototype.slice.call(b); }
  // d38: linear quantile regression (check loss) by iteratively reweighted ridge least squares
  function qreg(X, y, q, lam) { var n = y.length, k = X.length ? X[0].length + 1 : 1, sd = 0, mn = 0; for (var i = 0; i < n; i++) mn += y[i]; mn /= n; for (var i0 = 0; i0 < n; i0++) sd += (y[i0] - mn) * (y[i0] - mn); sd = Math.sqrt(sd / n) || 1; var dl = 0.05 * sd, b = new Float64Array(k), ys = y.slice().sort(function (a, c) { return a - c; }); b[0] = ys[Math.min(n - 1, Math.max(0, Math.floor(q * (n - 1))))];
    for (var it = 0; it < 12; it++) { var Hm = [], G = new Float64Array(k); for (var a = 0; a < k; a++) Hm.push(new Float64Array(k));
      for (var i2 = 0; i2 < n; i2++) { var x = X[i2], z = b[0]; for (var j = 1; j < k; j++) z += b[j] * x[j - 1]; var res = y[i2] - z, w = (res >= 0 ? q : 1 - q) / Math.max(Math.abs(res), dl), t = w * y[i2];
        G[0] += t; Hm[0][0] += w; for (var j2 = 1; j2 < k; j2++) { var xj = x[j2 - 1]; G[j2] += t * xj; Hm[j2][0] += w * xj; var wx = w * xj; for (var j3 = 1; j3 <= j2; j3++) Hm[j2][j3] += wx * x[j3 - 1]; } }
      var HH = [], tr = 0; for (var a2 = 0; a2 < k; a2++) tr += Hm[a2][a2] / k; for (var a3 = 0; a3 < k; a3++) { var row = new Array(k); for (var a4 = 0; a4 < k; a4++) row[a4] = a4 <= a3 ? Hm[a3][a4] : Hm[a4][a3]; if (a3) row[a3] += lam * tr; row[a3] += 1e-9; HH.push(row); }
      var nb = solve(HH, Array.prototype.slice.call(G)); if (!nb) break; var mx = 0; for (var j4 = 0; j4 < k; j4++) { mx = Math.max(mx, Math.abs(nb[j4] - b[j4])); b[j4] = nb[j4]; } if (mx < 1e-6) break; }
    return Array.prototype.slice.call(b); }
  function linPred(b, x, kind) { var z = b[0]; for (var j = 1; j < b.length; j++) z += b[j] * x[j - 1]; return kind === 'b' ? clip(sig(z)) : z; }
  // histogram gradient boosting on pre-binned features (Uint8 bins, 0 = missing); kind 'b' logloss, 'r' / 'q' squared error
  function gbmFit(B, k, y, kind, o) { var n = y.length, T = [], F = new Float64Array(n), base;
    if (kind === 'b') { var m = 0; for (var i = 0; i < n; i++) m += y[i]; m = Math.min(0.99, Math.max(0.01, m / n)); base = Math.log(m / (1 - m)); } else { var s = 0; for (var i1 = 0; i1 < n; i1++) s += y[i1]; base = s / n; }
    F.fill(base); var g = new Float64Array(n), hs = new Float64Array(n), seed = 12345, rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, NB = 33;
    for (var m2 = 0; m2 < o.trees; m2++) { var idx = []; for (var i2 = 0; i2 < n; i2++) { if (kind === 'b') { var p = sig(F[i2]); g[i2] = p - y[i2]; hs[i2] = Math.max(1e-6, p * (1 - p)); } else { g[i2] = F[i2] - y[i2]; hs[i2] = 1; } if (rnd() < o.sub) idx.push(i2); }
      var grow = function (rows, depth) { var G = 0, Hh = 0; for (var q = 0; q < rows.length; q++) { G += g[rows[q]]; Hh += hs[rows[q]]; } var leaf = { v: -G / (Hh + o.lam) }; if (depth === 0 || rows.length < 2 * o.minLeaf) return leaf;
        var best = null, gb = new Float64Array(NB), hb = new Float64Array(NB), cb = new Int32Array(NB);
        for (var j = 0; j < k; j++) { gb.fill(0); hb.fill(0); cb.fill(0); for (var q2 = 0; q2 < rows.length; q2++) { var r = rows[q2], bb = B[r * k + j]; gb[bb] += g[r]; hb[bb] += hs[r]; cb[bb]++; }
          var gl = 0, hl = 0, cl = 0; for (var b2 = 0; b2 < NB - 1; b2++) { gl += gb[b2]; hl += hb[b2]; cl += cb[b2]; var cr = rows.length - cl; if (cl < o.minLeaf || cr < o.minLeaf) continue; var gr = G - gl, hr = Hh - hl, gain = gl * gl / (hl + o.lam) + gr * gr / (hr + o.lam) - G * G / (Hh + o.lam); if (!best || gain > best.gain) best = { gain: gain, j: j, b: b2 }; } }
        if (!best || best.gain <= 1e-9) return leaf; var Lr = [], Rr = []; for (var q3 = 0; q3 < rows.length; q3++) { var r3 = rows[q3]; (B[r3 * k + best.j] <= best.b ? Lr : Rr).push(r3); }
        return { j: best.j, b: best.b, l: grow(Lr, depth - 1), r: grow(Rr, depth - 1) }; };
      var tr = grow(idx, o.depth); T.push(tr); for (var i3 = 0; i3 < n; i3++) { var nd = tr; while (nd.l) nd = B[i3 * k + nd.j] <= nd.b ? nd.l : nd.r; F[i3] += o.lr * nd.v; } }
    return { base: base, T: T, lr: o.lr, kind: kind }; }
  function gbmPred(M, bins) { var f = M.base; for (var i = 0; i < M.T.length; i++) { var nd = M.T[i]; while (nd.l) nd = bins[nd.j] <= nd.b ? nd.l : nd.r; f += M.lr * nd.v; } return M.kind === 'b' ? clip(sig(f)) : f; }
  // bin edges from training values (31 quantile edges; NaN → bin 0)
  function edges(cols) { return cols.map(function (col) { var a = []; for (var i = 0; i < col.length; i++) if (isF(col[i])) a.push(col[i]); a.sort(function (x, y) { return x - y; }); var e = []; if (!a.length) return e; for (var q = 1; q < 32; q++) { var v = a[Math.floor(q * (a.length - 1) / 32)]; if (!e.length || v > e[e.length - 1]) e.push(v); } return e; }); }
  function binOf(e, v) { if (!isF(v)) return 0; var lo = 0, hi = e.length; while (lo < hi) { var m = (lo + hi) >> 1; if (v > e[m]) lo = m + 1; else hi = m; } return lo + 1; }


  /* one row's targets from raw arrays (live grading): A = { c, h, l }, t = issue index */
  function targetAt(A, t, h) { var c = A.c, n = c.length; if (t < 21 || t + h >= n) return null; var s1 = 0, s2 = 0; for (var q = t - 19; q <= t; q++) { var r = Math.log(c[q] / c[q - 1]); s1 += r; s2 += r * r; } var s20 = Math.sqrt(Math.max(1e-12, (s2 - s1 * s1 / 20) / 19)), O = { sd20: function () { return s20; } };
    var B = { c: c.slice(0, t + h + 1), h: (A.h || c).slice(0, t + h + 1), l: (A.l || c).slice(0, t + h + 1) }, Y = targets(B, O, h), o = {}; Object.keys(Y).forEach(function (k) { o[k] = Y[k][t]; }); return o; }
  function lossOne(tg, p, y) { var Y = {}; Object.keys(y).forEach(function (k) { Y[k] = [y[k]]; }); return lossOf(tg, p, Y, 0); }
  Hub.ammim = { EXCLUDED: EXCLUDED, targetAt: targetAt, lossOne: lossOne, VER: VER, KEY: KEY, NOWK: NOWK, LOGK: LOGK, HS: HS, HZID: HZID, TG: TG, CAND: CAND, CI: CI, FAM: FAM, FB: FB, LAYER: LAYER, COMP: COMP, QS: QS,
    own: own, targets: targets, lossOf: lossOf, ridge: ridge, enet: enet, qreg: qreg, linPred: linPred, gbmFit: gbmFit, gbmPred: gbmPred, edges: edges, binOf: binOf, isF: isF, clip: clip, sig: sig };
})(typeof window !== 'undefined' ? window : globalThis);
