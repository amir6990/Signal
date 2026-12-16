/* Finance Hub — model selection & ensemble lab (directive 33)
   Which model forecasts THIS asset at THIS horizon best — decided by an experiment, not by reputation. For every asset and horizon
   (5, 20, 60 sessions) every eligible model forecasts on a walk-forward basis (fit only on the past, refit every block). The out-of-sample
   record is split in time: the first 70 % (VALIDATION) is where models and ensembles are compared and ONE is selected; the last 30 %
   (HOLDOUT) is never used for any choice and gives the honest estimate of the selected model. A model is approved only if on the holdout it
   beats climatology (the historical up-frequency) with a HAC Diebold–Mariano test that survives Benjamini–Hochberg across every asset and
   horizon. Otherwise the asset × horizon is «without an approved model». Simpler models win ties.
   Tasks: direction (probability of a rise over h: Brier, log loss, AUC, calibration, accuracy), return (MAE vs random walk, out-of-sample R²),
   volatility / range (QLIKE, 80 % interval coverage), and a long/flat trading rule after costs (Sharpe, Sortino, drawdown, profit factor). */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  function U() { return Hub.util; }
  function CY() { return Hub.cycles; }
  function isF(x) { return typeof x === 'number' && isFinite(x); }
  var VER = 'ml1', KEY = 'hub.modellab.v1', LOGK = 'hub.mllog.v1', HZS = [{ id: 'S', h: 5, fa: 'کوتاه‌مدت (۵ جلسه)' }, { id: 'M', h: 20, fa: 'میان‌مدت (۲۰ جلسه)' }, { id: 'L', h: 60, fa: 'بلندمدت (۶۰ جلسه)' }];
  var BLOCK = 20, MLBLOCK = 60, VALF = 0.7;
  var mean = function (a) { var s = 0, n = 0; for (var i = 0; i < a.length; i++) if (isF(a[i])) { s += a[i]; n++; } return n ? s / n : NaN; };
  var sd = function (a) { var m = mean(a), s = 0, n = 0; for (var i = 0; i < a.length; i++) if (isF(a[i])) { s += (a[i] - m) * (a[i] - m); n++; } return n > 1 ? Math.sqrt(s / (n - 1)) : NaN; };
  var sig = function (z) { return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z)))); };
  var clip = function (p) { return Math.min(0.99, Math.max(0.01, p)); };
  function Phi(z) { var t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2), p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; }

  /* ---------- features (all from data up to t) ---------- */
  var FN = ['r1', 'r5', 'r20', 'r60', 'r120', 'v20', 'v60', 'vr', 'z20', 'rsi', 'hi250', 'lo250', 'ma2060', 'don20', 'up20', 'vz'];
  function prep(rows, ext) { var R = (rows || []).filter(function (r) { return r && r.close > 0 && !r.live; }), S = CY().ser(R), n = S.n, c = S.c, lr = [0];
    var vol = R.map(function (r) { return r.vol || r.v || null; }); for (var i = 1; i < n; i++) lr.push(Math.log(c[i] / c[i - 1]));
    var F = FN.map(function () { return new Array(n); }), wsd = function (e, w) { var a = Math.max(1, e - w + 1); if (e - a + 1 < Math.min(w, 15)) return NaN; return sd(lr.slice(a, e + 1)); };
    var ma = function (e, w) { if (e < w - 1) return NaN; var s = 0; for (var j = e - w + 1; j <= e; j++) s += c[j]; return s / w; };
    for (var t = 0; t < n; t++) { var L = function (k) { return t >= k ? Math.log(c[t] / c[t - k]) : NaN; }, v20 = wsd(t, 20), v60 = wsd(t, 60), v250 = wsd(t, 250);
      F[0][t] = lr[t]; F[1][t] = L(5); F[2][t] = L(20); F[3][t] = L(60); F[4][t] = L(120); F[5][t] = v20; F[6][t] = v60; F[7][t] = isF(v250) && v250 > 0 ? v60 / v250 : NaN;
      var m20 = ma(t, 20), s20 = t >= 19 ? sd(c.slice(t - 19, t + 1)) : NaN; F[8][t] = s20 > 0 ? (c[t] - m20) / s20 : NaN;
      var g = 0, ls = 0; if (t >= 14) { for (var j = t - 13; j <= t; j++) { if (lr[j] > 0) g += lr[j]; else ls -= lr[j]; } F[9][t] = g + ls > 0 ? g / (g + ls) : 0.5; } else F[9][t] = NaN;
      if (t >= 60) { var hh = -Infinity, ll = Infinity; for (var k = Math.max(0, t - 249); k <= t; k++) { if (c[k] > hh) hh = c[k]; if (c[k] < ll) ll = c[k]; } F[10][t] = Math.log(c[t] / hh); F[11][t] = Math.log(c[t] / ll); } else { F[10][t] = F[11][t] = NaN; }
      var m60 = ma(t, 60); F[12][t] = isF(m60) && m60 > 0 ? Math.log(m20 / m60) : NaN;
      if (t >= 20) { var h2 = -Infinity, l2 = Infinity; for (var q = t - 20; q < t; q++) { if (S.h[q] > h2) h2 = S.h[q]; if (S.l[q] < l2) l2 = S.l[q]; } F[13][t] = h2 > l2 ? (c[t] - l2) / (h2 - l2) : 0.5; var u = 0; for (var q2 = t - 19; q2 <= t; q2++) if (lr[q2] > 0) u++; F[14][t] = u / 20; } else { F[13][t] = F[14][t] = NaN; }
      if (vol[t] > 0 && t >= 60) { var vs = []; for (var q3 = t - 59; q3 <= t; q3++) if (vol[q3] > 0) vs.push(Math.log(vol[q3])); var vm = mean(vs), vsd = sd(vs); F[15][t] = vsd > 0 ? (Math.log(vol[t]) - vm) / vsd : NaN; } else F[15][t] = NaN; }
    var X = { S: S, n: n, c: c, lr: lr, F: F, d: S.d, hasVol: F[15].some(isF), ext: null };
    // intermarket inputs (aligned by date, last known value at or before t): dollar and ounce returns; for Iranian gold the deviation from ounce × dollar
    if (ext) { var al = function (E) { var m = {}, o = new Array(n), j = 0, Ed = E.d; for (var i2 = 0; i2 < n; i2++) { while (j + 1 < Ed.length && Ed[j + 1] <= X.d[i2]) j++; o[i2] = Ed[j] <= X.d[i2] ? E.c[j] : NaN; } return o; };
      X.ext = {}; Object.keys(ext).forEach(function (k) { if (ext[k] && ext[k].n > 100) X.ext[k] = al(ext[k]); }); }
    return X; }
  // regime at t: trend (120-session return in units of its own volatility) and volatility (σ60 / σ250), from data up to t
  function regimeAt(X, t) { var v = X.F[5][t], z = isF(X.F[4][t]) && X.F[6][t] > 0 ? X.F[4][t] / (X.F[6][t] * Math.sqrt(120)) : NaN, vr = X.F[7][t];
    return [isF(z) ? (z > 1 ? 'bull' : z < -1 ? 'bear' : 'flat') : null, isF(vr) ? (vr > 1.25 ? 'hiVol' : vr < 0.8 ? 'loVol' : 'midVol') : null, isF(v) ? v : null]; }

  /* ---------- learners ---------- */
  // ridge logistic regression by Newton steps (few features); X rows standardised with the training mean / sd
  function stdz(rows) { var k = rows[0].length, m = [], s = []; for (var j = 0; j < k; j++) { var col = rows.map(function (r) { return r[j]; }); m.push(mean(col)); s.push(sd(col) || 1); } return { m: m, s: s }; }
  function logit(rows, y, lam, w0) { var k = rows[0].length + 1, b = new Array(k).fill(0), Z = rows.map(function (r) { return [1].concat(r); });
    for (var it = 0; it < 12; it++) { var g = new Array(k).fill(0), H = []; for (var a = 0; a < k; a++) H.push(new Array(k).fill(0));
      for (var i = 0; i < Z.length; i++) { var z = 0; for (var j = 0; j < k; j++) z += b[j] * Z[i][j]; var p = sig(z), wi = (w0 ? w0[i] : 1), r = (y[i] - p) * wi, ww = p * (1 - p) * wi; for (var j2 = 0; j2 < k; j2++) { g[j2] += r * Z[i][j2]; var zz = ww * Z[i][j2]; for (var j3 = 0; j3 <= j2; j3++) H[j2][j3] += zz * Z[i][j3]; } }
      for (var j4 = 0; j4 < k; j4++) { for (var j5 = 0; j5 < j4; j5++) H[j5][j4] = H[j4][j5]; if (j4) { g[j4] -= lam * b[j4]; H[j4][j4] += lam; } H[j4][j4] += 1e-9; }
      var d = solve(H, g); if (!d) break; var mx = 0; for (var j6 = 0; j6 < k; j6++) { b[j6] += d[j6]; mx = Math.max(mx, Math.abs(d[j6])); } if (mx < 1e-6) break; }
    return b; }
  function solve(A, b) { var n = b.length, M = A.map(function (r, i) { return r.slice().concat([b[i]]); });
    for (var c = 0; c < n; c++) { var p = c; for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; if (Math.abs(M[p][c]) < 1e-12) return null; var t = M[c]; M[c] = M[p]; M[p] = t;
      for (var r2 = 0; r2 < n; r2++) { if (r2 === c) continue; var f = M[r2][c] / M[c][c]; if (!f) continue; for (var c2 = c; c2 <= n; c2++) M[r2][c2] -= f * M[c][c2]; } }
    return M.map(function (r, i) { return r[n] / r[i]; }); }
  function ols(rows, y, lam) { var k = rows[0].length + 1, A = [], g = new Array(k).fill(0); for (var a = 0; a < k; a++) A.push(new Array(k).fill(0));
    rows.forEach(function (r, i) { var z = [1].concat(r); for (var j = 0; j < k; j++) { g[j] += z[j] * y[i]; for (var j2 = 0; j2 < k; j2++) A[j][j2] += z[j] * z[j2]; } }); for (var j3 = 1; j3 < k; j3++) A[j3][j3] += lam || 0; return solve(A, g) || new Array(k).fill(0); }
  // histogram trees: features binned on the training quantiles (32 bins); gradient boosting (logistic loss) and a random forest share them
  function bins(rows) { var k = rows[0].length, E = []; for (var j = 0; j < k; j++) { var col = rows.map(function (r) { return r[j]; }).sort(function (a, b) { return a - b; }), e = []; for (var q = 1; q < 32; q++) e.push(col[Math.floor(q * (col.length - 1) / 32)]); E.push(e); } return E; }
  function binOf(E, j, v) { var e = E[j], lo = 0, hi = e.length; while (lo < hi) { var m = (lo + hi) >> 1; if (v > e[m]) lo = m + 1; else hi = m; } return lo; }
  function tree(B, g, hss, idx, feats, depth, minLeaf, lam) {   // B[i][j] = bin; g / hss = gradient / hessian (squared loss: hss = 1)
    var G = 0, H = 0; idx.forEach(function (i) { G += g[i]; H += hss[i]; }); var leaf = { v: -G / (H + lam) };
    if (depth === 0 || idx.length < 2 * minLeaf) return leaf; var best = null;
    feats.forEach(function (j) { var gb = new Float64Array(33), hb = new Float64Array(33), cb = new Int32Array(33); idx.forEach(function (i) { var b = B[i][j]; gb[b] += g[i]; hb[b] += hss[i]; cb[b]++; });
      var gl = 0, hl = 0, cl = 0; for (var b2 = 0; b2 < 32; b2++) { gl += gb[b2]; hl += hb[b2]; cl += cb[b2]; var cr = idx.length - cl; if (cl < minLeaf || cr < minLeaf) continue; var gr = G - gl, hr = H - hl, gain = gl * gl / (hl + lam) + gr * gr / (hr + lam) - G * G / (H + lam); if (!best || gain > best.gain) best = { gain: gain, j: j, b: b2 }; } });
    if (!best || best.gain <= 1e-9) return leaf; var L = [], R = []; idx.forEach(function (i) { (B[i][best.j] <= best.b ? L : R).push(i); });
    return { j: best.j, b: best.b, l: tree(B, g, hss, L, feats, depth - 1, minLeaf, lam), r: tree(B, g, hss, R, feats, depth - 1, minLeaf, lam) }; }
  function tval(T, bb) { while (T.l) T = bb[T.j] <= T.b ? T.l : T.r; return T.v; }
  function gbm(rows, y, o) { o = o || {}; var E = bins(rows), B = rows.map(function (r) { return r.map(function (v, j) { return binOf(E, j, v); }); }), n = y.length, p0 = Math.min(0.95, Math.max(0.05, mean(y))), F0 = Math.log(p0 / (1 - p0)), F = new Array(n).fill(F0), T = [], all = rows[0].map(function (_, j) { return j; }), idx = []; for (var i = 0; i < n; i++) idx.push(i);
    for (var m = 0; m < (o.trees || 60); m++) { var g = new Array(n), hs = new Array(n); for (var i2 = 0; i2 < n; i2++) { var p = sig(F[i2]); g[i2] = p - y[i2]; hs[i2] = Math.max(1e-6, p * (1 - p)); }
      var t = tree(B, g, hs, idx, all, o.depth || 2, o.minLeaf || 40, 1); T.push(t); for (var i3 = 0; i3 < n; i3++) F[i3] += (o.lr || 0.05) * tval(t, B[i3]); }
    return function (r) { var bb = r.map(function (v, j) { return binOf(E, j, v); }), f = F0; T.forEach(function (t) { f += (o.lr || 0.05) * tval(t, bb); }); return clip(sig(f)); }; }
  function forest(rows, y, o, seed) { o = o || {}; var E = bins(rows), B = rows.map(function (r) { return r.map(function (v, j) { return binOf(E, j, v); }); }), n = y.length, k = rows[0].length, T = [], s = seed || 1, rnd = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (var m = 0; m < (o.trees || 40); m++) { var idx = [], g = new Array(n), hs = new Array(n).fill(1); for (var i = 0; i < n; i++) { idx.push(Math.floor(rnd() * n)); g[i] = -y[i]; }
      var fe = []; while (fe.length < Math.max(2, Math.round(Math.sqrt(k)))) { var j = Math.floor(rnd() * k); if (fe.indexOf(j) < 0) fe.push(j); }
      T.push(tree(B, g, hs, idx, fe, o.depth || 4, o.minLeaf || 30, 1e-6)); }
    return function (r) { var bb = r.map(function (v, j) { return binOf(E, j, v); }), s2 = 0; T.forEach(function (t) { s2 += tval(t, bb); }); return clip(s2 / T.length); }; }
  // a small neural network (one hidden layer of 12 tanh units, Adam, early stop on the last 20 % of the training rows)
  function mlp(rows, y, seed) { var k = rows[0].length, H = 12, s = seed || 7, rnd = function () { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
    var W1 = [], b1 = new Array(H).fill(0), W2 = [], b2 = 0; for (var a = 0; a < H; a++) { var r = []; for (var j = 0; j < k; j++) r.push(rnd() * 0.6 / Math.sqrt(k)); W1.push(r); W2.push(rnd() * 0.6 / Math.sqrt(H)); }
    var P = [W1, b1, W2], mo = {}, ve = {}, step = 0, n = y.length, ntr = Math.floor(n * 0.8), lr = 0.01, best = { loss: Infinity, W: null };
    var fwd = function (x) { var hh = new Array(H); for (var a2 = 0; a2 < H; a2++) { var z = b1[a2]; for (var j2 = 0; j2 < k; j2++) z += W1[a2][j2] * x[j2]; hh[a2] = Math.tanh(z); } var o = b2; for (var a3 = 0; a3 < H; a3++) o += W2[a3] * hh[a3]; return [hh, sig(o)]; };
    var snap = function () { return JSON.stringify([W1, b1, W2, b2]); };
    for (var ep = 0; ep < 25; ep++) { for (var i = 0; i < ntr; i += 32) { var gW1 = W1.map(function (r2) { return r2.map(function () { return 0; }); }), gb1 = new Array(H).fill(0), gW2 = new Array(H).fill(0), gb2 = 0, m = 0;
        for (var q = i; q < Math.min(ntr, i + 32); q++) { var f = fwd(rows[q]), e = f[1] - y[q]; m++; gb2 += e; for (var a4 = 0; a4 < H; a4++) { gW2[a4] += e * f[0][a4]; var dh = e * W2[a4] * (1 - f[0][a4] * f[0][a4]); gb1[a4] += dh; for (var j3 = 0; j3 < k; j3++) gW1[a4][j3] += dh * rows[q][j3]; } }
        step++; var upd = function (key, val, grad) { mo[key] = 0.9 * (mo[key] || 0) + 0.1 * grad; ve[key] = 0.999 * (ve[key] || 0) + 0.001 * grad * grad; var mh = mo[key] / (1 - Math.pow(0.9, step)), vh = ve[key] / (1 - Math.pow(0.999, step)); return val - lr * (mh / (Math.sqrt(vh) + 1e-8) + 1e-4 * val); };
        for (var a5 = 0; a5 < H; a5++) { for (var j4 = 0; j4 < k; j4++) W1[a5][j4] = upd('w' + a5 + '_' + j4, W1[a5][j4], gW1[a5][j4] / m); b1[a5] = upd('b' + a5, b1[a5], gb1[a5] / m); W2[a5] = upd('v' + a5, W2[a5], gW2[a5] / m); } b2 = upd('c', b2, gb2 / m); }
      var vl = 0; for (var q2 = ntr; q2 < n; q2++) { var pp = clip(fwd(rows[q2])[1]); vl -= y[q2] * Math.log(pp) + (1 - y[q2]) * Math.log(1 - pp); } if (vl < best.loss) best = { loss: vl, W: snap() }; }
    if (best.W) { var Wb = JSON.parse(best.W); W1 = Wb[0]; b1 = Wb[1]; W2 = Wb[2]; b2 = Wb[3]; } void P; return function (x) { return clip(fwd(x)[1]); }; }
  // GARCH(1,1) by maximum likelihood (Nelder–Mead on transformed parameters); returns the h-step variance forecast
  function garch(r) { var n = r.length, v0 = 0; for (var i = 0; i < n; i++) v0 += r[i] * r[i]; v0 /= n; if (!(v0 > 0)) return null;
    var nll = function (th) { var w = Math.exp(th[0]) * v0, a = sig(th[1]) * 0.3, b = sig(th[2]) * 0.99; if (a + b >= 0.999) return 1e12; var v = v0, L = 0; for (var i2 = 1; i2 < n; i2++) { v = w + a * r[i2 - 1] * r[i2 - 1] + b * v; L += Math.log(v) + r[i2] * r[i2] / v; } return L; };
    var x = nm(nll, [Math.log(0.05), 0, 2]), w = Math.exp(x[0]) * v0, a = sig(x[1]) * 0.3, b = sig(x[2]) * 0.99, v = v0; for (var i3 = 1; i3 < n; i3++) v = w + a * r[i3 - 1] * r[i3 - 1] + b * v; v = w + a * r[n - 1] * r[n - 1] + b * v;
    return { w: w, a: a, b: b, next: v, fc: function (h) { var lr = w / Math.max(1e-12, 1 - a - b), s = 0, vv = v; for (var k = 0; k < h; k++) { s += vv; vv = lr + (a + b) * (vv - lr); } return s; } }; }
  function nm(f, x0) { var n = x0.length, P = [x0.slice()]; for (var i = 0; i < n; i++) { var x = x0.slice(); x[i] += 0.5; P.push(x); } var F = P.map(f);
    for (var it = 0; it < 120; it++) { var o = P.map(function (_, i2) { return i2; }).sort(function (a, b) { return F[a] - F[b]; }); P = o.map(function (i3) { return P[i3]; }); F = o.map(function (i4) { return F[i4]; });
      var c = new Array(n).fill(0); for (var i5 = 0; i5 < n; i5++) for (var j = 0; j < n; j++) c[j] += P[i5][j] / n; var xr = c.map(function (v, j2) { return v + (v - P[n][j2]); }), fr = f(xr);
      if (fr < F[0]) { var xe = c.map(function (v, j3) { return v + 2 * (v - P[n][j3]); }), fe = f(xe); if (fe < fr) { P[n] = xe; F[n] = fe; } else { P[n] = xr; F[n] = fr; } }
      else if (fr < F[n - 1]) { P[n] = xr; F[n] = fr; } else { var xc = c.map(function (v, j4) { return v + 0.5 * (P[n][j4] - v); }), fc = f(xc); if (fc < F[n]) { P[n] = xc; F[n] = fc; } else { for (var i6 = 1; i6 <= n; i6++) { P[i6] = P[i6].map(function (v, j5) { return P[0][j5] + 0.5 * (v - P[0][j5]); }); F[i6] = f(P[i6]); } } } }
    return P[0]; }

  /* ---------- the model catalogue: family, task, eligibility, and how each forecasts the h-session move at t from data up to t ---------- */
  var M = [
    { id: 'clim', fa: 'اقلیمی (فراوانی تاریخی رشد) — معیار پایه', fam: 'پایه', cx: 0 },
    { id: 'drift', fa: 'رانش تاریخی (میانگین بازده)', fam: 'پایه', cx: 1 },
    { id: 'mom', fa: 'مومنتوم سری زمانی (TSMOM)', fam: 'روش‌های بازار', cx: 2, f: ['r20', 'r60', 'r120'] },
    { id: 'trend', fa: 'دنبال‌کردن روند (تقاطع میانگین ۲۰/۶۰)', fam: 'روش‌های بازار', cx: 2, f: ['ma2060'] },
    { id: 'mr', fa: 'بازگشت به میانگین (z-score و RSI)', fam: 'روش‌های بازار', cx: 2, f: ['z20', 'rsi'] },
    { id: 'brk', fa: 'شکست و گسترش نوسان (دانچیان)', fam: 'روش‌های بازار', cx: 2, f: ['don20', 'vr', 'hi250'] },
    { id: 'volm', fa: 'مبتنی بر حجم', fam: 'روش‌های بازار', cx: 2, f: ['vz', 'r5'], need: 'vol' },
    { id: 'ar', fa: 'ARIMA(p,1,0) روی لگاریتم قیمت (AR روی بازده، p با AIC)', fam: 'آماری', cx: 3 },
    { id: 'ets', fa: 'هموارسازی نمایی Holt (روند خطی)', fam: 'آماری', cx: 3 },
    { id: 'kal', fa: 'فیلتر کالمن (روند محلی خطی)', fam: 'آماری', cx: 3 },
    { id: 'logit', fa: 'رگرسیون لجستیک (Ridge) روی همهٔ ویژگی‌ها', fam: 'یادگیری ماشین', cx: 4, ml: true },
    { id: 'gbm', fa: 'گرادیان بوستینگ درخت (خانوادهٔ XGBoost/LightGBM)', fam: 'یادگیری ماشین', cx: 6, ml: true, heavy: true },
    { id: 'rf', fa: 'جنگل تصادفی', fam: 'یادگیری ماشین', cx: 6, ml: true, heavy: true },
    { id: 'mlp', fa: 'شبکهٔ عصبی کوچک (MLP یک لایه)', fam: 'یادگیری عمیق (پایه)', cx: 7, ml: true, heavy: true },
    { id: 'im', fa: 'بین‌بازاری (دلار و انس، با تأخیر)', fam: 'بین‌بازاری و کلان', cx: 4, need: 'ext' },
    { id: 'ecm', fa: 'تصحیح خطا (VECM ساده): انحراف طلای داخلی از انس × دلار', fam: 'بین‌بازاری و کلان', cx: 4, need: 'ecm' }];
  var MI = {}; M.forEach(function (m) { MI[m.id] = m; });
  // ensembles over the eligible models (weights from past out-of-sample forecasts only)
  var EN = [{ id: 'e_eq', fa: 'ترکیب هم‌وزن', fam: 'ترکیبی', cx: 5 }, { id: 'e_ibw', fa: 'ترکیب وزنی بر پایهٔ عملکرد (عکس Brier)', fam: 'ترکیبی', cx: 5 }, { id: 'e_stack', fa: 'Stacking (لجستیک روی خروجی مدل‌ها)', fam: 'ترکیبی', cx: 6 },
    { id: 'e_dma', fa: 'میانگین‌گیری پویای مدل‌ها (DMA، فراموشی ۰٫۹۹)', fam: 'ترکیبی', cx: 6 }, { id: 'e_moe', fa: 'ترکیب متخصصان بر پایهٔ رژیم (بهترین مدل هر رژیم)', fam: 'ترکیبی', cx: 6 }, { id: 'e_best', fa: 'انتخاب تطبیقی (بهترین مدل ۲۵۰ پیش‌بینی اخیر)', fam: 'ترکیبی', cx: 5 }];
  EN.forEach(function (m) { MI[m.id] = m; });
  // methods that are not run here, with the reason (screened for fit before testing)
  var SCREEN = [['SARIMA', 'بازارهای روزانه این برنامه فصلی‌بودن منظم ندارند؛ بخش فصلی فقط پارامتر اضافه است'], ['VAR / VECM کامل', 'نسخهٔ دومتغیرهٔ مرتبط (طلای داخلی در برابر انس × دلار) به‌صورت مدل تصحیح خطا آزموده می‌شود؛ VAR کامل روی صدها سهم، پارامتر بیش از داده دارد'],
    ['XGBoost / LightGBM / CatBoost (کتابخانه)', 'در مرورگر قابل اجرا نیستند؛ الگوریتم همین خانواده (درخت گرادیان‌بوستینگ هیستوگرامی) پیاده‌سازی و آزموده شده است'], ['SVM با کرنل', 'هزینهٔ محاسبه از مرتبهٔ مربع نمونه‌ها؛ نسخهٔ خطی معادل رگرسیون لجستیک Ridge آزموده می‌شود'],
    ['LSTM / GRU / CNN / TCN / Transformer / TFT / N-BEATS / N-HiTS', 'برای آموزش روی هزاران دارایی در مرورگر سنگین‌اند. LSTM و GRU در آزمایش جداگانه روی زیرمجموعهٔ بازارها آزموده شدند (گزارش آزمایشگاه)؛ بدون برتری بر مدل‌های ساده وارد چرخه نمی‌شوند'],
    ['الیوت، گن، فیبوناچی، چرخه‌های زمانی، اخترشناسی مالی', 'وظیفهٔ آن‌ها نقطهٔ عطف و پنجرهٔ زمانی است، نه جهت ۵/۲۰/۶۰ جلسه؛ در آزمایشگاه‌های اختصاصی خودشان با کنترل آزموده شده‌اند (کتابخانهٔ چرخه، زمان و قیمت، اخترشناسی) و نتیجه‌شان این‌جا نقل می‌شود'],
    ['تشخیص رژیم و نقطهٔ تغییر', 'به‌عنوان ابزار تفکیک عملکرد (رژیم صعودی/نزولی/خنثی و پرنوسان/کم‌نوسان) و در ترکیب متخصصان استفاده می‌شود'], ['اخبار و شوک‌های سیاسی', 'دادهٔ رویداد ساخت‌یافته و معتبر در دسترس نیست؛ دوره‌های شوک فقط از راه رژیم پرنوسان دیده می‌شوند']];

  function fRow(X, t, names) { var o = []; for (var i = 0; i < names.length; i++) { var v = X.F[FN.indexOf(names[i])][t]; if (!isF(v)) return null; o.push(v); } return o; }
  function extRow(X, t) { var E = X.ext; if (!E) return null; var o = [], ks = Object.keys(E).filter(function (k) { return k !== 'gold'; }).sort(); if (!ks.length) return null;
    for (var i = 0; i < ks.length; i++) { var a = E[ks[i]]; if (!(t >= 20 && a[t] > 0 && a[t - 5] > 0 && a[t - 20] > 0)) return null; o.push(Math.log(a[t] / a[t - 5]), Math.log(a[t] / a[t - 20])); } return o; }
  function ecmRow(X, t) { var E = X.ext; if (!E || !E.gold) return null; var g = E.gold[t]; if (!(g > 0) || !(t >= 5)) return null; return [Math.log(X.c[t] / g), X.F[1][t]]; }
  function eligible(X) { return M.filter(function (m) { if (m.need === 'vol') return X.hasVol; if (m.need === 'ext') return !!(X.ext && Object.keys(X.ext).some(function (k) { return k !== 'gold'; })); if (m.need === 'ecm') return !!(X.ext && X.ext.gold); return true; }); }

  /* fit(model, X, h, tEnd) → predictor(t) for t > tEnd − h (training labels end at tEnd − h, so no label overlaps the forecast) */
  function fit(m, X, h, tEnd, seed) { var c = X.c, lr = X.lr, t0 = Math.max(130, 1), last = tEnd - h, yh = function (t) { return Math.log(c[t + h] / c[t]); };
    if (last - t0 < 150) return null;
    var Y = [], T = []; for (var t = t0; t <= last; t++) { Y.push(yh(t)); T.push(t); } var up = Y.map(function (v) { return v > 0 ? 1 : 0; }), sdh = sd(Y) || 1e-6;
    var asP = function (mu, s) { return clip(Phi(mu / (s || sdh))); };
    if (m.id === 'clim') { var pc = clip(mean(up)); return function () { return { p: pc, mu: 0 }; }; }
    if (m.id === 'drift') { var mu0 = mean(Y); return function () { return { p: asP(mu0), mu: mu0 }; }; }
    var feat = function (names, extra) { var R = [], yy = [], yr = []; T.forEach(function (t, i) { var r = names ? fRow(X, t, names) : extra(t); if (r) { R.push(r); yy.push(up[i]); yr.push(Y[i]); } }); return { R: R, y: yy, yr: yr }; };
    var lin = function (names, extra, lam) { var D = feat(names, extra); if (D.R.length < 150) return null; var z = stdz(D.R), Rs = D.R.map(function (r) { return r.map(function (v, j) { return (v - z.m[j]) / z.s[j]; }); }), b = logit(Rs, D.y, lam || 1), br = ols(Rs, D.yr, lam || 1);
      return function (t) { var r = names ? fRow(X, t, names) : extra(t); if (!r) return null; var zz = b[0], mu = br[0]; r.forEach(function (v, j) { var s = (v - z.m[j]) / z.s[j]; zz += b[j + 1] * s; mu += br[j + 1] * s; }); return { p: clip(sig(zz)), mu: mu }; }; };
    if (m.f) return lin(m.f, null, 2);
    if (m.id === 'logit') return lin(FN.filter(function (f) { return f !== 'vz' || X.hasVol; }), null, 5);
    if (m.id === 'im') return lin(null, function (t) { return extRow(X, t); }, 2);
    if (m.id === 'ecm') return lin(null, function (t) { return ecmRow(X, t); }, 2);
    if (m.id === 'ar') { var rr = lr.slice(Math.max(1, tEnd - 1500), tEnd + 1), best = null;
      for (var p = 1; p <= 5; p++) { var R2 = [], y2 = []; for (var i = p; i < rr.length; i++) { R2.push(rr.slice(i - p, i).reverse()); y2.push(rr[i]); } var b2 = ols(R2, y2, 0), e = 0; R2.forEach(function (r, i2) { var f = b2[0]; r.forEach(function (v, j) { f += b2[j + 1] * v; }); e += (y2[i2] - f) * (y2[i2] - f); });
        var aic = y2.length * Math.log(e / y2.length) + 2 * (p + 1); if (!best || aic < best.aic) best = { aic: aic, b: b2, p: p }; }
      return function (t) { var hist = lr.slice(t - best.p + 1, t + 1).reverse(), s = 0; for (var k = 0; k < h; k++) { var f = best.b[0]; for (var j2 = 0; j2 < best.p; j2++) f += best.b[j2 + 1] * hist[j2]; s += f; hist.unshift(f); hist.pop(); } return { p: asP(s), mu: s }; }; }
    if (m.id === 'ets') { var lp = c.map(function (v) { return Math.log(v); }), bestE = null; [0.05, 0.1, 0.2, 0.4].forEach(function (a) { [0.01, 0.05, 0.1].forEach(function (b) { var l = lp[t0], tr = 0, e = 0;
        for (var t = t0 + 1; t <= last; t++) { var l1 = a * lp[t] + (1 - a) * (l + tr); tr = b * (l1 - l) + (1 - b) * tr; l = l1; e += Math.pow(lp[t] - (l - tr), 2); }
        if (!bestE || e < bestE.e) bestE = { e: e, a: a, b: b }; }); });
      var run = function (t) { var l = lp[Math.max(0, t - 500)], tr = 0; for (var q = Math.max(1, t - 499); q <= t; q++) { var l1 = bestE.a * lp[q] + (1 - bestE.a) * (l + tr); tr = bestE.b * (l1 - l) + (1 - bestE.b) * tr; l = l1; } return h * tr; };
      return function (t) { var mu = run(t); return { p: asP(mu), mu: mu }; }; }
    if (m.id === 'kal') { var lp2 = c.map(function (v) { return Math.log(v); }), vr = Math.pow(sd(lr.slice(t0, last)) || 0.01, 2), q1 = vr * 0.01, q2 = vr * 1e-4;
      return function (t) { var x0 = lp2[Math.max(0, t - 500)], x1 = 0, P00 = vr, P01 = 0, P11 = q2 * 100; for (var s2 = Math.max(1, t - 499); s2 <= t; s2++) { x0 += x1; P00 += 2 * P01 + P11 + q1; P01 += P11; P11 += q2; var S2 = P00 + vr, k0 = P00 / S2, k1 = P01 / S2, e2 = lp2[s2] - x0; x0 += k0 * e2; x1 += k1 * e2; var a00 = P00, a01 = P01; P00 -= k0 * a00; P01 -= k0 * a01; P11 -= k1 * a01; } var mu = h * x1; return { p: asP(mu), mu: mu }; }; }
    if (m.ml) { var names = FN.filter(function (f) { return f !== 'vz' || X.hasVol; }), D = feat(names); if (D.R.length < 200) return null; var z2 = stdz(D.R), Rs2 = D.R.map(function (r) { return r.map(function (v, j) { return (v - z2.m[j]) / z2.s[j]; }); });
      var pr = m.id === 'gbm' ? gbm(Rs2, D.y) : m.id === 'rf' ? forest(Rs2, D.y, null, seed) : mlp(Rs2, D.y, seed), sdr = sd(D.yr);
      return function (t) { var r = fRow(X, t, names); if (!r) return null; var p = pr(r.map(function (v, j) { return (v - z2.m[j]) / z2.s[j]; })); return { p: p, mu: (p - 0.5) * 2 * 0.8 * sdr }; }; }
    return null; }

  /* ---------- walk-forward over one asset and horizon ---------- */
  /* walk-forward as a resumable job (the browser runs it in slices between frames; Node runs it straight through) */
  function walkInit(X, hz, opt) { opt = opt || {}; var h = hz.h, n = X.n, t0 = Math.max(opt.t0 || 600, Math.floor(n * 0.35)), Ms = eligible(X).filter(function (m) { return !opt.only || opt.only.indexOf(m.id) >= 0; }), P = {};
    if (n - h - t0 < 120) return null; Ms.forEach(function (m) { P[m.id] = []; }); return { X: X, h: h, n: n, t0: t0, Ms: Ms, P: P, cur: {}, a: t0, done: false }; }
  function walkStep(J, ms) { var X = J.X, h = J.h, n = J.n, T = Date.now();
    while (J.a < n - h) { var a = J.a, b = Math.min(n - h - 1, a + BLOCK - 1), cur = J.cur, P = J.P;
      J.Ms.forEach(function (m) { if (m.heavy && cur[m.id] && (a - cur[m.id].at) < MLBLOCK) { /* reuse */ } else { try { cur[m.id] = { at: a, f: fit(m, X, h, a - 1, a) }; } catch (e) { cur[m.id] = { at: a, f: null }; } }
        var f = cur[m.id].f; for (var t = a; t <= b; t++) { var o = f ? f(t) : null; P[m.id].push(o ? { t: t, p: o.p, mu: o.mu } : null); } });
      J.a += BLOCK; if (Date.now() - T > ms) break; }
    return J.done = J.a >= n - h; }
  function walkEnd(J) { var X = J.X, h = J.h, n = J.n, now = {};
    // the forecast for NOW: every model refit on all labelled data
    J.Ms.forEach(function (m) { try { var f = fit(m, X, h, n - 1, n); var o = f ? f(n - 1) : null; if (o) now[m.id] = o; } catch (e) { /* skip */ } });
    var ys = [], ts = []; for (var t2 = J.t0; t2 < n - h; t2++) { ts.push(t2); ys.push(Math.log(X.c[t2 + h] / X.c[t2])); }
    return { h: h, t0: J.t0, ts: ts, y: ys, P: J.P, now: now, models: J.Ms.map(function (m) { return m.id; }) }; }
  function walk(X, hz, opt) { var J = walkInit(X, hz, opt); if (!J) return null; while (!walkStep(J, 1e12)); return walkEnd(J); }

  // ensembles, causal: at each t only forecasts whose outcome was known (resolved h sessions earlier) inform the weights
  function ensembles(W, X) { var ids = W.models.filter(function (k) { return k !== 'clim' && k !== 'drift'; }), n = W.ts.length, h = W.h, out = {}; EN.forEach(function (e) { out[e.id] = new Array(n).fill(null); });
    var br = {}, dmaW = {}, regB = {}, stackRows = [], stackY = [], stackB = null; ids.forEach(function (k) { br[k] = []; dmaW[k] = 1 / ids.length; });
    for (var i = 0; i < n; i++) { var t = W.ts[i], ps = {}; ids.forEach(function (k) { var o = W.P[k][i]; if (o) ps[k] = o.p; }); var ks = Object.keys(ps);
      // outcomes that became known at t: index i − h
      var j = i - h; if (j >= 0) { var yj = W.y[j] > 0 ? 1 : 0, rg = regimeAt(X, W.ts[j]), rk = (rg[0] || '-') + '|' + (rg[1] || '-');
        ids.forEach(function (k) { var o = W.P[k][j]; if (!o) return; var e = (o.p - yj) * (o.p - yj); br[k].push(e); if (br[k].length > 250) br[k].shift(); dmaW[k] = Math.pow(dmaW[k], 0.99) * (yj ? o.p : 1 - o.p); (regB[rk] = regB[rk] || {})[k] = ((regB[rk] || {})[k] || []).concat([e]).slice(-150); });
        var sw = 0; ids.forEach(function (k) { sw += dmaW[k]; }); if (sw > 0) ids.forEach(function (k) { dmaW[k] /= sw; });
        var row = ids.map(function (k) { var o = W.P[k][j]; return o ? Math.log(clip(o.p) / (1 - clip(o.p))) : 0; }); stackRows.push(row); stackY.push(yj); }
      if (!ks.length) continue;
      out.e_eq[i] = mean(ks.map(function (k) { return ps[k]; }));
      var wsum = 0, acc = 0; ks.forEach(function (k) { var b = br[k].length >= 30 ? mean(br[k]) : 0.25, w = 1 / Math.max(0.01, b); wsum += w; acc += w * ps[k]; }); out.e_ibw[i] = acc / wsum;
      var s2 = 0, a2 = 0; ks.forEach(function (k) { s2 += dmaW[k]; a2 += dmaW[k] * ps[k]; }); out.e_dma[i] = s2 > 0 ? a2 / s2 : out.e_eq[i];
      var bk = null; ks.forEach(function (k) { if (br[k].length >= 60 && (!bk || mean(br[k]) < mean(br[bk]))) bk = k; }); out.e_best[i] = bk ? ps[bk] : out.e_eq[i];
      var rg2 = regimeAt(X, t), rk2 = (rg2[0] || '-') + '|' + (rg2[1] || '-'), R = regB[rk2] || {}, bm = null; ks.forEach(function (k) { if (R[k] && R[k].length >= 40 && (!bm || mean(R[k]) < mean(R[bm]))) bm = k; }); out.e_moe[i] = bm ? ps[bm] : out.e_best[i];
      if (i % BLOCK === 0 && stackRows.length >= 250) { var Rr = stackRows.slice(-1000), Yr = stackY.slice(-1000); try { stackB = logit(Rr, Yr, 10); } catch (e) { stackB = null; } }
      if (stackB) { var z = stackB[0]; ids.forEach(function (k, q) { var o = ps[k]; z += stackB[q + 1] * (isF(o) ? Math.log(clip(o) / (1 - clip(o))) : 0); }); out.e_stack[i] = clip(sig(z)); } else out.e_stack[i] = out.e_eq[i]; }
    return out; }

  /* ---------- metrics ---------- */
  function auc(ps, ys) { var a = ps.map(function (p, i) { return [p, ys[i]]; }).sort(function (x, y) { return x[0] - y[0]; }), r = 0, n1 = 0, n0 = 0; a.forEach(function (q, i) { if (q[1]) { r += i + 1; n1++; } else n0++; }); return n1 && n0 ? (r - n1 * (n1 + 1) / 2) / (n1 * n0) : null; }
  // Diebold–Mariano with Newey–West variance (lag h − 1, the overlap of h-session outcomes): one-sided p that loss A < loss B
  function dm(la, lb, h) { var d = la.map(function (v, i) { return v - lb[i]; }), n = d.length; if (n < 30) return null; var m = mean(d), g0 = 0; d.forEach(function (v) { g0 += (v - m) * (v - m); }); g0 /= n; var s = g0, L = Math.min(h - 1, Math.floor(n / 4));
    for (var k = 1; k <= L; k++) { var g = 0; for (var i = k; i < n; i++) g += (d[i] - m) * (d[i - k] - m); g /= n; s += 2 * (1 - k / (L + 1)) * g; } var se = Math.sqrt(Math.max(s, 1e-18) / n); return { z: m / se, p: Phi(m / se) }; }
  function score(ps, ys, mus, yr, clim) { var n = ps.length; if (n < 30) return null; var B = 0, Bc = 0, ll = 0, hit = 0, cal = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], mae = 0, mae0 = 0, ss = 0, ss0 = 0;
    for (var i = 0; i < n; i++) { var p = clip(ps[i]), y = ys[i]; B += (p - y) * (p - y); Bc += (clim[i] - y) * (clim[i] - y); ll -= y * Math.log(p) + (1 - y) * Math.log(1 - p); if ((p > 0.5) === (y === 1)) hit++;
      var b = Math.min(4, Math.floor(p * 5)); cal[b][0]++; cal[b][1] += p; cal[b][2] += y; if (mus && isF(mus[i])) { mae += Math.abs(yr[i] - mus[i]); mae0 += Math.abs(yr[i]); ss += Math.pow(yr[i] - mus[i], 2); ss0 += yr[i] * yr[i]; } }
    var ece = 0; cal.forEach(function (c) { if (c[0]) ece += c[0] / n * Math.abs(c[1] / c[0] - c[2] / c[0]); });
    return { n: n, brier: B / n, bss: 1 - B / Bc, ll: ll / n, acc: hit / n, auc: auc(ps, ys), ece: ece, maeR: mae0 ? mae / mae0 : null, r2: ss0 ? 1 - ss / ss0 : null }; }
  // the long / flat rule on the holdout: every h sessions, long when p > 0.55; costs per round trip (commission + 2 × slippage)
  function trade(ps, ys, h, cost) { var R = [], eq = 1, pk = 1, mdd = 0, gp = 0, gl = 0, w = 0, n = 0, inPos = false;
    for (var i = 0; i < ps.length; i += h) { var on = ps[i] > 0.55, r = 0; if (on) { r = Math.exp(ys[i]) - 1 - (inPos ? 0 : cost / 2); n++; if (r > 0) { w++; gp += r; } else gl -= r; } else if (inPos) r = -cost / 2; inPos = on; R.push(r); eq *= 1 + r; pk = Math.max(pk, eq); mdd = Math.max(mdd, 1 - eq / pk); }
    var bh = 1; for (var j = 0; j < ps.length; j += h) bh *= Math.exp(ys[j]); var m = mean(R), s = sd(R), dn = Math.sqrt(mean(R.map(function (v) { return v < 0 ? v * v : 0; }))), k = 250 / h;
    return { net: eq - 1, bh: bh - 1, sharpe: s > 0 ? m / s * Math.sqrt(k) : null, sortino: dn > 0 ? m / dn * Math.sqrt(k) : null, mdd: mdd, pf: gl > 0 ? gp / gl : null, win: n ? w / n : null, trades: n, expo: n / Math.max(1, R.length) }; }
  // volatility forecasts on the holdout: QLIKE of the h-session variance and coverage of the 80 % interval
  function volScore(X, W, i0) { var h = W.h, out = {}, lr = X.lr, RV = [], keep = [];
    for (var i = i0; i < W.ts.length; i += h) { var t = W.ts[i], rv = 0; for (var q = t + 1; q <= t + h; q++) rv += lr[q] * lr[q]; RV.push(rv); keep.push(t); }
    var fc = { hist: function (t) { var s = sd(lr.slice(t - 59, t + 1)); return s * s * h; }, ewma: function (t) { var v = Math.pow(sd(lr.slice(t - 99, t - 59)) || 0.01, 2); for (var q = t - 59; q <= t; q++) v = 0.94 * v + 0.06 * lr[q] * lr[q]; return v * h; } };
    var G = null, Gat = -1e9; fc.garch = function (t) { if (!G || t - Gat >= 120) { G = garch(lr.slice(Math.max(1, t - 1500), t + 1)); Gat = t; } if (!G) return NaN; var v = G.next, lrv = G.w / Math.max(1e-12, 1 - G.a - G.b), s = 0; /* advance the filter to t */ for (var q = Gat + 2; q <= t + 1; q++) v = G.w + G.a * lr[q - 1] * lr[q - 1] + G.b * v; for (var k = 0; k < h; k++) { s += v; v = lrv + (G.a + G.b) * (v - lrv); } return s; };
    Object.keys(fc).forEach(function (k) { var ql = 0, cov = 0, n = 0; keep.forEach(function (t, i) { var f = fc[k](t), rv = RV[i]; if (!(f > 0) || !(rv > 0)) return; n++; ql += rv / f - Math.log(rv / f) - 1; var y = Math.log(X.c[t + h] / X.c[t]); if (Math.abs(y) <= 1.2816 * Math.sqrt(f)) cov++; }); out[k] = n ? { qlike: ql / n, cov80: cov / n, n: n } : null; });
    return out; }

  /* ---------- one asset: all horizons, selection on validation, honest numbers on the holdout ---------- */
  /* one asset: all horizons, selection on validation, honest numbers on the holdout. job(a).step(ms) → true when finished; job.out is the result */
  function job(a, opt) { opt = opt || {}; var X = prep(a.rows, a.ext), out = { key: a.key, sym: a.sym, cls: a.cls, ok: X.n >= 900, v: VER, at: Date.now(), n: X.n, from: X.d[0], to: X.d[X.n - 1], hz: {} }, k = 0, J = null;
    if (!out.ok) { out.why = 'تاریخچه کمتر از ۹۰۰ جلسه'; return { out: out, step: function () { return true; } }; }
    return { out: out, step: function (ms) { var T = Date.now(); while (k < HZS.length) { var hz = HZS[k]; if (!J) { J = walkInit(X, hz, opt); if (!J) { k++; continue; } }
        if (!walkStep(J, Math.max(1, ms - (Date.now() - T)))) return false; post(X, hz, walkEnd(J), out, opt); J = null; k++; if (Date.now() - T > ms) return k >= HZS.length; } return true; } }; }
  function evalAsset(a, opt) { var Jb = job(a, opt); while (!Jb.step(1e12)); return Jb.out; }
  function post(X, hz, W, out, opt) { var cost = isF(opt.cost) ? opt.cost : 0.012; { var E = ensembles(W, X), n = W.ts.length, cut = Math.floor(n * VALF), ys = W.y.map(function (v) { return v > 0 ? 1 : 0; });
      var climP = W.P.clim.map(function (o) { return o ? o.p : 0.5; }), rows = {}, all = W.models.map(function (k) { return { id: k, p: W.P[k].map(function (o) { return o ? o.p : null; }), mu: W.P[k].map(function (o) { return o ? o.mu : null; }) }; })
        .concat(EN.map(function (e) { return { id: e.id, p: E[e.id], mu: null }; }));
      var seg = function (m, a0, b0) { var ps = [], yy = [], mu = [], yr = [], cl = []; for (var i = a0; i < b0; i++) { if (!isF(m.p[i])) continue; ps.push(m.p[i]); yy.push(ys[i]); mu.push(m.mu ? m.mu[i] : null); yr.push(W.y[i]); cl.push(climP[i]); } return { ps: ps, ys: yy, mu: mu, yr: yr, cl: cl }; };
      all.forEach(function (m) { var V = seg(m, 0, cut), H = seg(m, cut, n), sv = score(V.ps, V.ys, V.mu, V.yr, V.cl), sh = score(H.ps, H.ys, H.mu, H.yr, H.cl);
        var lv = V.ps.map(function (p, i) { return (p - V.ys[i]) * (p - V.ys[i]); }), lcv = V.cl.map(function (p, i) { return (p - V.ys[i]) * (p - V.ys[i]); }), lh = H.ps.map(function (p, i) { return (p - H.ys[i]) * (p - H.ys[i]); }), lch = H.cl.map(function (p, i) { return (p - H.ys[i]) * (p - H.ys[i]); });
        // the record by regime and by third of the whole out-of-sample record (stability)
        var rg = {}, th = [0, 1, 2].map(function (q) { var a0 = Math.floor(q * n / 3), b0 = Math.floor((q + 1) * n / 3), S3 = seg(m, a0, b0), s3 = score(S3.ps, S3.ys, null, null, S3.cl); return s3 ? r3(s3.bss) : null; });
        for (var i = 0; i < n; i++) { if (!isF(m.p[i])) continue; var g = regimeAt(X, W.ts[i]); [g[0], g[1]].forEach(function (k) { if (!k) return; var o = rg[k] = rg[k] || [0, 0, 0]; o[0]++; o[1] += Math.pow(m.p[i] - ys[i], 2); o[2] += Math.pow(climP[i] - ys[i], 2); }); }
        Object.keys(rg).forEach(function (k) { var o = rg[k]; rg[k] = o[0] >= 40 ? [o[0], r3(1 - o[1] / o[2])] : null; });
        rows[m.id] = { v: sv ? pick(sv) : null, h: sh ? pick(sh) : null, dmV: dm(lv, lcv, hz.h), dmH: dm(lh, lch, hz.h), rg: rg, th: th, tr: H.ps.length > 4 * hz.h ? trade(H.ps, H.yr, hz.h, cost + 2 * (opt.slip || 0.005)) : null }; });
      // SELECTION on the validation segment only: beat climatology (DM p < 0.05), best Brier skill; a simpler model wins unless the better one is significantly better
      var cand = Object.keys(rows).filter(function (k) { var r = rows[k]; return k !== 'clim' && r.v && r.v.bss > 0 && r.dmV && r.dmV.p < 0.05; }).sort(function (x, y) { return rows[y].v.bss - rows[x].v.bss; }), sel = cand[0] || null, alt = cand[1] || null;
      if (sel) { var simp = cand.filter(function (k) { return MI[k].cx < MI[sel].cx; }).sort(function (x, y) { return MI[x].cx - MI[y].cx; }); for (var s = 0; s < simp.length; s++) { var A = all.filter(function (m) { return m.id === sel; })[0], B = all.filter(function (m) { return m.id === simp[s]; })[0], la = [], lb = [];
          for (var i2 = 0; i2 < cut; i2++) if (isF(A.p[i2]) && isF(B.p[i2])) { la.push(Math.pow(A.p[i2] - ys[i2], 2)); lb.push(Math.pow(B.p[i2] - ys[i2], 2)); } var d = dm(la, lb, hz.h); if (!d || d.p >= 0.1) { alt = sel; sel = simp[s]; break; } } }
      var vol = volScore(X, W, cut), errs = sel ? weak(rows[sel]) : [];
      out.hz[hz.id] = { h: hz.h, nOOS: n, nVal: cut, nHold: n - cut, valFrom: X.d[W.ts[0]], holdFrom: X.d[W.ts[cut]], to: X.d[W.ts[n - 1]], rows: rows, sel: sel, alt: alt, nCand: cand.length, vol: vol, weak: errs,
        now: sel ? nowP(W, E, sel) : null, nowAll: Object.keys(W.now).reduce(function (o, k) { o[k] = r3(W.now[k].p); return o; }, {}) }; } }
  function nowP(W, E, sel) { if (W.now[sel]) return { p: r3(W.now[sel].p), mu: W.now[sel].mu }; var e = E[sel]; for (var i = e.length - 1; i >= 0; i--) if (isF(e[i])) return { p: r3(e[i]), mu: null, lag: W.ts.length - 1 - i }; return null; }
  function weak(r) { var o = []; if (!r) return o; Object.keys(r.rg || {}).forEach(function (k) { var x = r.rg[k]; if (x && x[1] < 0) o.push(k); }); return o; }
  function pick(s) { return { n: s.n, brier: r4(s.brier), bss: r4(s.bss), ll: r4(s.ll), acc: r3(s.acc), auc: r3(s.auc), ece: r3(s.ece), maeR: r3(s.maeR), r2: r4(s.r2) }; }
  function r3(x) { return isF(x) ? Math.round(x * 1e3) / 1e3 : x; }
  function r4(x) { return isF(x) ? Math.round(x * 1e4) / 1e4 : x; }

  /* ---------- the selection matrix over all assets: the holdout test of every selected model, corrected (BH) as one family ---------- */
  function decide(results) { var T = []; results.forEach(function (R) { if (!R || !R.ok) return; Object.keys(R.hz).forEach(function (hz) { var H = R.hz[hz]; if (!H.sel) return; var r = H.rows[H.sel]; T.push({ R: R, hz: hz, p: r.dmH ? r.dmH.p : 1 }); }); });
    var m = T.length; T.sort(function (a, b) { return a.p - b.p; }); var q = new Array(m), mn = 1; for (var i = m - 1; i >= 0; i--) { mn = Math.min(mn, T[i].p * m / (i + 1)); q[i] = mn; } T.forEach(function (x, i) { x.q = q[i]; });
    var mat = {}; results.forEach(function (R) { if (!R || !R.ok) return; mat[R.key] = { sym: R.sym, cls: R.cls, hz: {} }; HZS.forEach(function (z) { var H = R.hz[z.id]; if (!H) return; var e = { st: 'none', sel: H.sel, alt: H.alt, why: '' };
        if (!H.sel) { e.why = 'هیچ مدلی در دورهٔ اعتبارسنجی به‌طور معنادار از معیار اقلیمی بهتر نبود (' + H.nCand + ' نامزد)'; }
        else { var r = H.rows[H.sel], t = T.filter(function (x) { return x.R === R && x.hz === z.id; })[0]; e.q = t ? r4(t.q) : null; e.bssH = r.h ? r.h.bss : null; e.aucH = r.h ? r.h.auc : null; e.bssV = r.v ? r.v.bss : null; e.tr = r.tr;
          e.stable = (r.th || []).filter(function (x) { return isF(x) && x > 0; }).length;
          e.nInd = Math.floor(H.nHold / H.h);   // independent (non-overlapping) holdout outcomes: below 10 the HAC test is not reliable
          if (r.h && r.h.bss > 0 && t && t.q < 0.05 && e.nInd < 10) { e.st = 'trial'; e.why = 'در دادهٔ نگه‌داشته بهتر از معیار (q=' + t.q.toFixed(3) + ') ولی فقط ' + e.nInd + ' نتیجهٔ مستقل (بدون هم‌پوشانی) دارد؛ برای تأیید دست‌کم ۱۰ لازم است'; }
          else if (r.h && r.h.bss > 0 && t && t.q < 0.05) { e.st = e.stable >= 2 ? 'approved' : 'trial'; e.why = e.stable >= 2 ? 'برتر از معیار در دادهٔ نگه‌داشته (q=' + t.q.toFixed(3) + ') و پایدار در دست‌کم ۲ دوره از ۳' : 'برتر در دادهٔ نگه‌داشته ولی فقط در ' + e.stable + ' دوره از ۳ مثبت (ناپایدار)'; }
          else if (r.h && r.h.bss > 0) { e.st = 'trial'; e.why = 'در دادهٔ نگه‌داشته بهتر از معیار ولی پس از اصلاح آزمون چندگانه معنادار نیست (q=' + (t ? t.q.toFixed(3) : '—') + ')'; }
          else { e.st = 'rejected'; e.why = 'در اعتبارسنجی انتخاب شد ولی در دادهٔ نگه‌داشته از معیار اقلیمی بهتر نبود (Brier skill ' + (r.h ? r.h.bss : '—') + ')'; } }
        e.now = H.now; mat[R.key].hz[z.id] = e; }); });
    return { at: Date.now(), v: VER, m: m, mat: mat }; }

  /* ---------- the stored lab: per-asset results (resumable), the decided matrix, versions, rollback ---------- */
  function load() { var L = U() && U().store.get(KEY, null); return L && L.v === VER ? L : null; }
  function save(L) { try { U().store.set(KEY, L); return true; } catch (e) { return false; } }
  /* run(list, opt): evaluates assets not yet evaluated (or older than 14 days) within the time budget, then decides the matrix; a new matrix
     becomes a version only when a status or a selection changed, and replaces an approved selection only if the new one rests on the holdout */
  function runLab(list, opt) { opt = opt || {}; var L = load() || { v: VER, by: {}, ver: 0, hist: [], snaps: [], mat: null }, t0 = Date.now(), budget = opt.budget || 20000, done = 0;
    var todo = list.filter(function (a) { var r = L.by[a.key]; return !r || Date.now() - r.at > 14 * 864e5 || opt.force; });
    for (var i = 0; i < todo.length; i++) { if (Date.now() - t0 > budget || (opt.stop && opt.stop())) break; var a = todo[i]; try { L.by[a.key] = slim(evalAsset(a, { cost: a.cost, slip: a.slip })); } catch (e) { L.by[a.key] = { key: a.key, sym: a.sym, ok: false, why: String(e && e.message), at: Date.now() }; } done++; }
    var r = commit(L, todo.length - done); r.done = done; return r; }
  function rollback(ver) { var L = load(); if (!L) return false; var s = (L.snaps || []).filter(function (x) { return x.ver === ver; })[0]; if (!s) return false; L.mat = { at: Date.now(), v: VER, m: L.mat ? L.mat.m : 0, mat: s.mat, rolled: ver }; L.hist.push({ ver: L.ver, at: Date.now(), n: 0, rb: ver, ch: [] }); return save(L); }
  // the stored per-asset record keeps the numbers the views and the decision need (not the forecast series)
  function slim(R) { if (!R || !R.ok) return R; Object.keys(R.hz).forEach(function (k) { var H = R.hz[k]; Object.keys(H.rows).forEach(function (m) { var r = H.rows[m]; r.dmV = r.dmV ? { p: r4(r.dmV.p) } : null; r.dmH = r.dmH ? { p: r4(r.dmH.p) } : null; if (r.tr) Object.keys(r.tr).forEach(function (q) { r.tr[q] = r3(r.tr[q]); }); }); }); return R; }
  // what the central decision reads: the approved model's probability for the record's horizon (null when not approved)
  function loadRO() { var S = U() && U().store, L = S && (S.getRO ? S.getRO(KEY, null) : S.get(KEY, null)); return L && L.v === VER ? L : null; }
  function forKey(key, hzc) { var L = loadRO(), e = L && L.mat && L.mat.mat[key] && L.mat.mat[key].hz[hzc]; if (!e) return null; return { st: e.st, sel: e.sel, fa: e.sel ? MI[e.sel].fa : null, p: e.now ? e.now.p : null, q: e.q, bssH: e.bssH, ver: L.ver, at: L.mat.at, dataTo: L.by[key] ? L.by[key].to : null }; }
  /* the live register: the forecast of every approved / trial selection is recorded at each evaluation and graded after h sessions */
  function logNow(key, sym, hz, e, lastDate, px) { if (!e || !e.now || !isF(e.now.p)) return; var L = (U() && U().store.get(LOGK, null)) || { v: 1, f: [] }, id = key + '|' + hz + '|' + lastDate; if (L.f.some(function (x) { return x.id === id; })) return;
    L.f.push({ id: id, key: key, sym: sym, hz: hz, h: (HZS.filter(function (z) { return z.id === hz; })[0] || {}).h, d: lastDate, px: px, p: e.now.p, sel: e.sel, st: e.st, at: Date.now(), res: null }); L.f = L.f.slice(-5000); try { U().store.set(LOGK, L); } catch (er) { /* full */ } }
  function gradeLog(key, rows) { var L = (U() && U().store.get(LOGK, null)); if (!L) return 0; var ch = 0, R = (rows || []).filter(function (r) { return r.close > 0 && !r.live; });
    L.f.forEach(function (e) { if (e.key !== key || e.res) return; var i = -1; for (var j = R.length - 1; j >= 0; j--) if (R[j].date === e.d) { i = j; break; } if (i < 0 || i + e.h >= R.length) return; var up = R[i + e.h].close > R[i].close ? 1 : 0; e.res = { up: up, brier: r4(Math.pow(e.p - up, 2)), at: Date.now() }; ch++; });
    if (ch) try { U().store.set(LOGK, L); } catch (er) { /* ignore */ } return ch; }

  /* the browser runner: assets in slices of ≈ 40 ms between frames, saving after every asset (resumable after a reload) */
  function runAsync(list, opt) { opt = opt || {}; var L = load() || { v: VER, by: {}, ver: 0, hist: [], snaps: [], mat: null }, todo = list.filter(function (a) { var r = L.by[a.key]; return opt.force || !r || Date.now() - r.at > 14 * 864e5; }), i = 0, cur = null, done = 0;
    return new Promise(function (res) { var tick = function () { if (opt.stop && opt.stop()) return fin(); var T = Date.now();
        while (Date.now() - T < (opt.slice || 40)) { if (!cur) { if (i >= todo.length) return fin(); var a = todo[i++]; try { cur = job(a, { cost: a.cost, slip: a.slip }); } catch (e) { L.by[a.key] = { key: a.key, sym: a.sym, ok: false, why: String(e && e.message), at: Date.now() }; continue; } }
          var ok; try { ok = cur.step(opt.slice || 40); } catch (e2) { cur.out.ok = false; cur.out.why = String(e2 && e2.message); ok = true; }
          if (ok) { L.by[cur.out.key] = slim(cur.out); cur = null; done++; if (opt.progress) opt.progress(done, todo.length); save(L); } }
        setTimeout(tick, 0); };
      var fin = function () { var r = commit(L, todo.length - done); res(r); }; setTimeout(tick, 0); }); }
  function commit(L, pending) { var D = decide(Object.keys(L.by).map(function (k) { return L.by[k]; })), ch = []; if (L.mat) Object.keys(D.mat).forEach(function (k) { HZS.forEach(function (z) { var a = L.mat.mat[k] && L.mat.mat[k].hz[z.id], b = D.mat[k].hz[z.id]; if (b && (!a || a.st !== b.st || a.sel !== b.sel)) ch.push({ k: k, sym: D.mat[k].sym, hz: z.id, a: a ? a.st + ':' + a.sel : null, b: b.st + ':' + b.sel }); }); });
    if (!L.mat || ch.length) { L.ver++; L.hist.push({ ver: L.ver, at: Date.now(), n: ch.length, ch: ch.slice(0, 60) }); L.hist = L.hist.slice(-30); L.snaps.push({ ver: L.ver, at: Date.now(), mat: D.mat }); L.snaps = L.snaps.slice(-3); }
    L.mat = D; L.pending = pending; L.at = Date.now(); save(L); return { pending: pending, ver: L.ver, ch: ch.length }; }

  Hub.modellab = { VER: VER, KEY: KEY, LOGK: LOGK, HZS: HZS, M: M, EN: EN, MI: MI, SCREEN: SCREEN, FN: FN, prep: prep, fit: fit, walk: walk, ensembles: ensembles, score: score, dm: dm, trade: trade, volScore: volScore,
    evalAsset: evalAsset, job: job, runAsync: runAsync, commit: commit, walkInit: walkInit, walkStep: walkStep, walkEnd: walkEnd, decide: decide, load: load, runLab: runLab, rollback: rollback, forKey: forKey, logNow: logNow, gradeLog: gradeLog, regimeAt: regimeAt, garch: garch, gbm: gbm, forest: forest, mlp: mlp, logit: logit };
})(typeof window !== 'undefined' ? window : globalThis);
