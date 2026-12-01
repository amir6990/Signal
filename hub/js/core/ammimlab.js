/* Finance Hub — AMMIM family evaluation (directive 34). One walk-forward per family × horizon: every candidate (B0, B1, PREV, PPREV, LIN, GBM,
   ADP, STK) forecasts every target for every asset on every OOS date, with purge (h) + embargo (5) between training labels and the refit date.
   Selection on the first 60 % of OOS dates, judgement on the last 40 % (holdout) with a moving-block bootstrap over dates; BH across all tests.
   Also: the final fit on all resolved data and the forecast for the latest date of every asset (scored again in the browser on new data). */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {}, AM = Hub.ammim; if (!AM) return;
  var isF = AM.isF, clip = AM.clip, TG = AM.TG, COMP = AM.COMP, QS = AM.QS, CANDS = ['B0', 'B1', 'PREV', 'PPREV', 'LIN', 'GBM', 'ADP', 'STK'], BASEC = ['B0', 'B1', 'PREV', 'PPREV', 'LIN', 'GBM'], EXT = false, XC = ['LAS', 'ENT', 'QR'];
  var VALF = 0.6, EMB = 5, TGS = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6'], NV = 11, OFF = { T1: 0, T2: 2, T3: 5, T4: 7, T5: 9, T6: 10 }, LEN = { T1: 2, T2: 3, T3: 2, T4: 2, T5: 1, T6: 1 }, CX = {}; CANDS.forEach(function (c, i) { CX[c] = i * NV; });
  /* d38: the three extra candidates are opt-in (the harness or an attached store that holds them switches this on); indices of the old candidates never move */
  function setExt(on) { if (on === EXT) return; EXT = on; if (on) { CANDS.push.apply(CANDS, XC); BASEC.push.apply(BASEC, XC); } else { CANDS.length = 8; BASEC.length = 6; } CX = {}; CANDS.forEach(function (c, i) { CX[c] = i * NV; }); }
  function getP(buf, cd, tg) { var o = CX[cd] + OFF[tg], a = []; for (var i = 0; i < LEN[tg]; i++) a.push(buf[o + i]); return a; }
  function setP(buf, cd, tg, v) { var o = CX[cd] + OFF[tg]; for (var i = 0; i < LEN[tg]; i++) buf[o + i] = v[i]; }
  function L(row, cd, tg, Y) { return AM.lossOf(tg, getP(row.p, cd, tg), Y[row.ai], row.t); }
  var D33 = ['r1', 'r5', 'r20', 'r60', 'r120', 'v20', 'v60', 'vr', 'z20', 'rsi', 'hi250', 'lo250', 'ma2060', 'don20', 'up20', 'vz'];

  /* ---------- the family panel: features (own + L5 + cross-sectional ranks), calendar, regimes ---------- */
  function al(E, dates) { var o = new Float64Array(dates.length).fill(NaN), j = 0; if (!E) return o; for (var i = 0; i < dates.length; i++) { while (j + 1 < E.d.length && E.d[j + 1] <= dates[i]) j++; if (E.d[j] <= dates[i]) o[i] = E.c[j]; } return o; }
  function lret(a, t, k) { return t >= k && a[t] > 0 && a[t - k] > 0 ? Math.log(a[t] / a[t - k]) : NaN; }
  function zgap(x, t, w) { if (t < w) return NaN; var s = 0, s2 = 0, n = 0; for (var q = t - w + 1; q <= t; q++) if (isF(x[q])) { s += x[q]; s2 += x[q] * x[q]; n++; } if (n < w / 2 || !isF(x[t])) return NaN; var m = s / n, sd = Math.sqrt(Math.max(1e-12, s2 / n - m * m)); return (x[t] - m) / sd; }
  function build(fam, assets, ext, bo) { bo = bo || {}; var cal = {}, P = { fam: fam, A: [], names: null };
    assets.forEach(function (a) { a.d.forEach(function (d) { cal[d] = 1; }); }); P.cal = Object.keys(cal).map(Number).sort(function (x, y) { return x - y; }); var cix = {}; P.cal.forEach(function (d, i) { cix[d] = i; });
    var L5 = [];
    assets.forEach(function (a) { var O = AM.own(a, bo.last ? Math.max(0, a.c.length - 25) : 0), n = a.c.length, ci = new Int32Array(n); for (var i = 0; i < n; i++) ci[i] = cix[a.d[i]]; P.A.push({ a: a, O: O, F: O.F, ci: ci, n: n, X: {} }); });
    var mk = null, sec = {}; if (/stock|eqfund|fixed|cfund/.test(fam)) {   // equal-weight market (and sector) daily return per calendar date from the members themselves
      var S = new Float64Array(P.cal.length), N = new Float64Array(P.cal.length), SS = {}; P.A.forEach(function (x) { var sc = x.a.sector || '-'; SS[sc] = SS[sc] || [new Float64Array(P.cal.length), new Float64Array(P.cal.length)];
        for (var t = 1; t < x.n; t++) { var r = x.O.lr[t]; if (!isF(r) || Math.abs(r) > 0.5) continue; S[x.ci[t]] += r; N[x.ci[t]]++; SS[sc][0][x.ci[t]] += r; SS[sc][1][x.ci[t]]++; } });
      mk = new Float64Array(P.cal.length + 1); for (var c = 0; c < P.cal.length; c++) mk[c + 1] = mk[c] + (N[c] ? S[c] / N[c] : 0); Object.keys(SS).forEach(function (k) { var o = new Float64Array(P.cal.length + 1); for (var c2 = 0; c2 < P.cal.length; c2++) o[c2 + 1] = o[c2] + (SS[k][1][c2] >= 3 ? SS[k][0][c2] / SS[k][1][c2] : (N[c2] ? S[c2] / N[c2] : 0)); sec[k] = o; });
      L5.push('mk5', 'mk20', 'mk60', 'rel20', 'rel60'); if (fam === 'stock') L5.push('secRel20'); }
    var E = {}; Object.keys(ext || {}).forEach(function (k) { if (ext[k]) E[k] = al(ext[k], P.cal); });
    if (E.usd) L5.push('usd20', 'usd60'); if (E.ons && fam !== 'world') L5.push('ons20', 'ons60'); if (fam === 'gold' && E.ons && E.usd) L5.push('ecm'); if (fam === 'fx' && E.teth && E.usd) L5.push('tethGap');
    if (fam === 'crypto' && E.btc) L5.push('btc20'); if (fam === 'crypto' && E.btc && E.eth) L5.push('ethbtc'); if ((fam === 'cmdty' || fam === 'world') && E.brent) L5.push('brent20'); if (fam === 'index' && E.tot && E.eqw) L5.push('idxSpread');
    if (fam === 'cfund' && E.gold) L5.push('vsGold');
    P.A.forEach(function (x) { var a = x.a, n = x.n, c = a.c, F = x.F; L5.forEach(function (k) { F[k] = new Float64Array(n).fill(NaN); });
      var gap = null; if (L5.indexOf('ecm') >= 0) { gap = new Float64Array(n); for (var t = 0; t < n; t++) { var o = E.ons[x.ci[t]], u = E.usd[x.ci[t]]; gap[t] = o > 0 && u > 0 ? Math.log(c[t] / (o * u)) : NaN; } }
      var vg = null; if (L5.indexOf('vsGold') >= 0) { vg = new Float64Array(n); for (var t1 = 0; t1 < n; t1++) { var g = E.gold[x.ci[t1]]; vg[t1] = g > 0 ? Math.log(c[t1] / g) : NaN; } }
      var tg = null; if (L5.indexOf('tethGap') >= 0) { tg = new Float64Array(n); for (var t2 = 0; t2 < n; t2++) { var te = E.teth[x.ci[t2]], us = E.usd[x.ci[t2]]; tg[t2] = te > 0 && us > 0 ? Math.log(te / us) : NaN; } }
      var eb = null; if (L5.indexOf('ethbtc') >= 0) { eb = new Float64Array(n); for (var t3 = 0; t3 < n; t3++) { var e1 = E.eth[x.ci[t3]], b1 = E.btc[x.ci[t3]]; eb[t3] = e1 > 0 && b1 > 0 ? Math.log(e1 / b1) : NaN; } }
      var sp = null; if (L5.indexOf('idxSpread') >= 0) { sp = new Float64Array(n); for (var t4 = 0; t4 < n; t4++) { var to = E.tot[x.ci[t4]], ew = E.eqw[x.ci[t4]]; sp[t4] = to > 0 && ew > 0 ? Math.log(to / ew) : NaN; } }
      for (var t5 = bo.last ? Math.max(60, n - 25) : 60; t5 < n; t5++) { var s20 = x.O.sd20(t5); if (!(s20 > 0)) continue; var ci = x.ci[t5], sc = function (v, k) { return v / (s20 * Math.sqrt(k)); };
        if (mk) { var mr = function (k) { return ci >= k ? mk[ci + 1] - mk[ci + 1 - k] : NaN; }; F.mk5[t5] = mr(5) * 100; F.mk20[t5] = mr(20) * 100; F.mk60[t5] = mr(60) * 100; F.rel20[t5] = sc(lret(c, t5, 20) - mr(20), 20); F.rel60[t5] = sc(lret(c, t5, 60) - mr(60), 60);
          if (F.secRel20) { var so = sec[a.sector || '-']; F.secRel20[t5] = so && ci >= 20 ? sc(lret(c, t5, 20) - (so[ci + 1] - so[ci + 1 - 20]), 20) : NaN; } }
        var ex = function (k, w) { var s = E[k]; return s ? lret(s, ci, w) * 100 : NaN; };
        if (F.usd20) { F.usd20[t5] = ex('usd', 20); F.usd60[t5] = ex('usd', 60); } if (F.ons20) { F.ons20[t5] = ex('ons', 20); F.ons60[t5] = ex('ons', 60); }
        if (gap) F.ecm[t5] = zgap(gap, t5, 250); if (vg) F.vsGold[t5] = zgap(vg, t5, 250); if (tg) F.tethGap[t5] = zgap(tg, t5, 250); if (eb) F.ethbtc[t5] = zgap(eb, t5, 250); if (sp) F.idxSpread[t5] = zgap(sp, t5, 250);
        if (F.btc20) F.btc20[t5] = ex('btc', 20); if (F.brent20) F.brent20[t5] = ex('brent', 20); } });
    // cross-sectional percentile ranks per date (panel families only)
    var RK = []; if (AM.FAM[fam] && AM.FAM[fam].panel) { RK = ['m5', 'm20', 'm60', 'm120', 'vz', 'lv20', 'illiq'].filter(function (k) { return P.A.some(function (x) { return x.F[k].some(isF); }); });
      RK.forEach(function (k) { var by = new Array(P.cal.length); P.A.forEach(function (x, ai) { var v = x.F[k], o = x.F['rk_' + k] = new Float64Array(x.n).fill(NaN); for (var t = 0; t < x.n; t++) if (isF(v[t])) (by[x.ci[t]] = by[x.ci[t]] || []).push([v[t], ai, t]); });
        by.forEach(function (L) { if (!L || L.length < 10) return; L.sort(function (p, q) { return p[0] - q[0]; }); for (var i = 0; i < L.length; i++) P.A[L[i][1]].F['rk_' + k][L[i][2]] = i / (L.length - 1); }); }); }
    var names = AM.FB.concat(L5).concat(RK.map(function (k) { return 'rk_' + k; })).filter(function (k) { var c = 0, m = 0; P.A.forEach(function (x) { var v = x.F[k]; for (var t = 0; t < x.n; t += 7) { m++; if (isF(v[t])) c++; } }); return m && c / m > 0.3; });
    if (bo.names) { names = bo.names; P.A.forEach(function (x) { names.forEach(function (k) { if (!x.F[k]) x.F[k] = new Float64Array(x.n).fill(NaN); }); }); }
    P.names = names; P.L5 = L5.filter(function (k) { return names.indexOf(k) >= 0; }); P.RK = RK;
    // the d33 feature set (for PREV / PPREV) and the regime cell of every row (trend 3 × volatility 3)
    P.A.forEach(function (x) { var rows = []; for (var t = 0; t < x.n; t++) rows.push({ date: x.a.d[t], close: x.a.c[t], high: x.a.h ? x.a.h[t] : x.a.c[t], low: x.a.l ? x.a.l[t] : x.a.c[t], vol: x.a.v ? x.a.v[t] : null });
      var D = Hub.modellab && bo.need33 !== false ? Hub.modellab.prep(rows) : null;
      // the d33 preparation drops rows its outlier filter rejects: align its features by date (rejected rows stay NaN)
      if (D) { var pos = {}; for (var q = 0; q < D.n; q++) pos[D.d[q]] = q; x.F33 = D33.map(function (k) { var src = D.F[Hub.modellab.FN.indexOf(k)], o = new Float64Array(x.n).fill(NaN); for (var t3 = 0; t3 < x.n; t3++) { var j3 = pos[x.a.d[t3]]; if (j3 != null) o[t3] = src[j3]; } return o; }); } else x.F33 = null;
      x.rg = new Int8Array(x.n).fill(-1); for (var t2 = 0; t2 < x.n; t2++) { var tz = x.F.trendz[t2], vr = x.F.vr[t2]; if (isF(tz) && isF(vr)) x.rg[t2] = (tz > 1 ? 2 : tz < -1 ? 0 : 1) * 3 + (vr > Math.log(1.25) ? 2 : vr < Math.log(0.8) ? 0 : 1); } });
    return P; }
  var RGFA = ['نزولی · کم‌نوسان', 'نزولی · عادی', 'نزولی · پرنوسان', 'خنثی · کم‌نوسان', 'خنثی · عادی', 'خنثی · پرنوسان', 'صعودی · کم‌نوسان', 'صعودی · عادی', 'صعودی · پرنوسان'];

  /* ---------- fitting one block: every base candidate, every component of every target ---------- */
  function rowX(x, t, names) { var o = new Float64Array(names.length); for (var j = 0; j < names.length; j++) { var v = x.F[names[j]][t]; o[j] = v; } return o; }
  function stdz(rows) { var k = rows[0].length, m = new Float64Array(k), s = new Float64Array(k), c = new Float64Array(k); rows.forEach(function (r) { for (var j = 0; j < k; j++) if (isF(r[j])) { m[j] += r[j]; c[j]++; } }); for (var j = 0; j < k; j++) m[j] = c[j] ? m[j] / c[j] : 0;
    rows.forEach(function (r) { for (var j = 0; j < k; j++) if (isF(r[j])) s[j] += (r[j] - m[j]) * (r[j] - m[j]); }); for (var j2 = 0; j2 < k; j2++) s[j2] = c[j2] > 1 ? Math.sqrt(s[j2] / (c[j2] - 1)) || 1 : 1; return { m: Array.from(m), s: Array.from(s) }; }
  function apz(r, Z) { var o = new Float64Array(r.length); for (var j = 0; j < r.length; j++) { var v = isF(r[j]) ? (r[j] - Z.m[j]) / Z.s[j] : 0; o[j] = Math.max(-6, Math.min(6, v)); } return o; }
  function quant(a, q) { if (!a.length) return NaN; var b = Array.from(a).sort(function (x, y) { return x - y; }); return b[Math.min(b.length - 1, Math.floor(q * (b.length - 1)))]; }
  var RT = function (y) { return Math.log(y + 0.1); }, IRT = function (v) { return Math.max(0, Math.exp(v) - 0.1); };   // range targets are fit on log(y + 0.1)
  function fitBlock(P, Y, tr, opt) {   // tr: training rows [ai, t] (labels resolved before the refit date − h − 5)
    var M = { names: P.names }, fam = AM.FAM[P.fam], panel = fam && fam.panel, stride = panel ? (fam.stride || 1) : 1;
    var sub = tr.filter(function (r, i) { return i % stride === 0; });
    // standardised AMMIM design
    var Xr = sub.map(function (r) { return rowX(P.A[r[0]], r[1], P.names); }); if (Xr.length < 200) return null; M.Z = stdz(Xr); var Xs = Xr.map(function (r) { return apz(r, M.Z); });
    M.E = AM.edges(P.names.map(function (k, j) { return Xr.map(function (r) { return r[j]; }); })); var k = P.names.length, Bn = new Uint8Array(Xr.length * k); Xr.forEach(function (r, i) { for (var j = 0; j < k; j++) Bn[i * k + j] = AM.binOf(M.E[j], r[j]); });
    var X3 = null, Z3 = null; if (P.A[0].F33) { var R3 = sub.map(function (r) { var x = P.A[r[0]]; return Float64Array.from(x.F33.map(function (col) { return col[r[1]]; })); }); Z3 = stdz(R3); X3 = R3.map(function (r) { return apz(r, Z3); }); M.Z3 = Z3; }
    M.c = {}; var gopt = { trees: opt.trees || 60, depth: 3, lr: 0.08, sub: 0.5, lam: 1, minLeaf: Math.max(panel ? 200 : 40, Math.floor(Xr.length / 400)) };
    // per asset and family statistics for B0 / B1
    Object.keys(COMP).forEach(function (tg) { COMP[tg].forEach(function (cp) { var key = cp[0], kind = cp[1], ys = sub.map(function (r) { return Y[r[0]][key][r[1]]; }), ok = ys.map(isF), C = M.c[key] = { kind: kind };
        var yv = ys.filter(isF); if (yv.length < 100) { C.bad = true; return; }
        // B0: asset value shrunk to the family value (weight n / (n + 250)); binary → frequency; q → empirical quantiles of z; r → median of y
        var fv = kind === 'b' ? yv.reduce(function (s, v) { return s + v; }, 0) / yv.length : kind === 'q' ? QS.map(function (q) { return quant(yv, q); }) : quant(yv, 0.5), per = {};
        tr.forEach(function (r) { var y = Y[r[0]][key][r[1]]; if (isF(y)) (per[r[0]] = per[r[0]] || []).push(y); });
        C.B0 = {}; Object.keys(per).forEach(function (ai) { var a = per[ai], n = a.length, w = n / (n + 250); C.B0[ai] = kind === 'b' ? w * a.reduce(function (s, v) { return s + v; }, 0) / n + (1 - w) * fv : kind === 'q' ? QS.map(function (q, i) { return w * quant(a, q) + (1 - w) * fv[i]; }) : w * quant(a, 0.5) + (1 - w) * fv; }); C.fam = fv;
        // B1: regime cell value (family level) as a shift on B0, shrunk with weight n_cell / (n_cell + 100)
        var cell = {}; tr.forEach(function (r) { var y = Y[r[0]][key][r[1]], g = P.A[r[0]].rg[r[1]]; if (isF(y) && g >= 0) (cell[g] = cell[g] || []).push(y); });
        C.B1 = {}; Object.keys(cell).forEach(function (g) { var a = cell[g], w = a.length / (a.length + 100); C.B1[g] = kind === 'b' ? w * (a.reduce(function (s, v) { return s + v; }, 0) / a.length - fv) : kind === 'q' ? QS.map(function (q, i) { return w * (quant(a, q) - fv[i]); }) : w * (quant(a, 0.5) - fv); });
        // pooled learners on rows with a label
        var Xi = [], yi = [], X3i = [], Bi = []; for (var i = 0; i < sub.length; i++) if (ok[i]) { Xi.push(Xs[i]); yi.push(kind === 'r' ? RT(ys[i]) : ys[i]); if (X3) X3i.push(X3[i]); Bi.push(i); }
        var lin = AM.ridge(Xi, yi, kind === 'b' ? 'b' : 'r', 10), resid = null;
        if (kind === 'q') { resid = yi.map(function (y, i) { return y - AM.linPred(lin, Xi[i], 'r'); }); C.LINq = QS.map(function (q) { return quant(resid, q); }); }
        C.LIN = lin;
        if (EXT) { var sdy = 0, my = 0, ny = yi.length; for (var iy = 0; iy < ny; iy++) my += yi[iy]; my /= ny; for (var iz = 0; iz < ny; iz++) sdy += (yi[iz] - my) * (yi[iz] - my); sdy = Math.sqrt(sdy / ny) || 1;
          [['LAS', 1, 0.02], ['ENT', 0.5, 0.04]].forEach(function (sp) { var cs = Math.max(1, Math.ceil(ny / 20000)), Xe = cs > 1 ? Xi.filter(function (_, i) { return i % cs === 0; }) : Xi, ye = cs > 1 ? yi.filter(function (_, i) { return i % cs === 0; }) : yi; /* d38 addendum B: ≤ 20,000 stride-sampled rows for speed */ var bb = AM.enet(Xe, ye, kind === 'b' ? 'b' : 'r', sp[2] * (kind === 'b' ? 0.5 : sdy), sp[1]); C[sp[0]] = bb; if (kind === 'q') { var rs = yi.map(function (y, i) { return y - AM.linPred(bb, Xi[i], 'r'); }); C[sp[0] + 'q'] = QS.map(function (q) { return quant(rs, q); }); } });
          if (kind === 'q') { var cap = 8000, stp = Math.max(1, Math.ceil(ny / cap)), Xq = [], yq = []; for (var iq = 0; iq < ny; iq += stp) { Xq.push(Xi[iq]); yq.push(yi[iq]); } C.QR = QS.map(function (q) { return AM.qreg(Xq, yq, q, 0.01); }); } }
        var Bs = new Uint8Array(Bi.length * k); Bi.forEach(function (src, i) { Bs.set(Bn.subarray(src * k, src * k + k), i * k); });
        var g = AM.gbmFit(Bs, k, Float64Array.from(yi), kind === 'b' ? 'b' : 'r', gopt); C.GBM = g;
        if (kind === 'q') { var rg = []; for (var i2 = 0; i2 < Bi.length; i2++) rg.push(yi[i2] - AM.gbmPred(g, Bs.subarray(i2 * k, i2 * k + k))); C.GBMq = QS.map(function (q) { return quant(rg, q); }); }
        if (X3) { C.PPREV = AM.ridge(X3i, yi, kind === 'b' ? 'b' : 'r', 10); if (kind === 'q') { var r3 = yi.map(function (y, i) { return y - AM.linPred(C.PPREV, X3i[i], 'r'); }); C.PPREVq = QS.map(function (q) { return quant(r3, q); }); } }
        // PREV: per asset, the asset's own rows (all of them, no stride), own standardisation
        if (P.A[0].F33) { C.PREV = {}; var byA = {}; tr.forEach(function (r) { var y = Y[r[0]][key][r[1]]; if (isF(y)) (byA[r[0]] = byA[r[0]] || []).push(r[1]); });
          Object.keys(byA).forEach(function (ai) { var ts = byA[ai]; if (ts.length < 150) return; var x = P.A[ai], R = ts.map(function (t) { return Float64Array.from(x.F33.map(function (col) { return col[t]; })); }), Z = stdz(R), Xa = R.map(function (r) { return apz(r, Z); }), ya = ts.map(function (t) { var y = Y[ai][key][t]; return kind === 'r' ? RT(y) : y; });
            var b = AM.ridge(Xa, ya, kind === 'b' ? 'b' : 'r', 10), o = { b: b, Z: Z }; if (kind === 'q') { var rr = ya.map(function (y, i) { return y - AM.linPred(b, Xa[i], 'r'); }); o.q = QS.map(function (q) { return quant(rr, q); }); } C.PREV[ai] = o; }); } }); });
    return M; }
  // predictions of every base candidate for one row → { cand: { tg: vector } }
  function predRow(P, M, ai, t) { var x = P.A[ai], raw = rowX(x, t, P.names), xs = apz(raw, M.Z), k = P.names.length, bins = new Uint8Array(k), out = {}, g = x.rg[t];
    for (var j = 0; j < k; j++) bins[j] = AM.binOf(M.E[j], raw[j]); var x3 = x.F33 && M.Z3 ? apz(Float64Array.from(x.F33.map(function (col) { return col[t]; })), M.Z3) : null;
    BASEC.forEach(function (cd) { out[cd] = {}; });
    Object.keys(COMP).forEach(function (tg) { BASEC.forEach(function (cd) { out[cd][tg] = []; });
      COMP[tg].forEach(function (cp) { var key = cp[0], kind = cp[1], C = M.c[key];
        var put = function (cd, v) { if (kind === 'q') { for (var q = 0; q < 3; q++) out[cd][tg].push(v[q]); } else out[cd][tg].push(v); };
        if (!C || C.bad) { BASEC.forEach(function (cd) { put(cd, kind === 'q' ? [NaN, NaN, NaN] : NaN); }); return; }
        var b0 = C.B0[ai] != null ? C.B0[ai] : C.fam, sh = C.B1[g]; put('B0', b0);
        put('B1', kind === 'b' ? clip(b0 + (sh || 0)) : kind === 'q' ? b0.map(function (v, i) { return v + (sh ? sh[i] : 0); }) : Math.max(0, b0 + (sh || 0)));
        var lin = AM.linPred(C.LIN, xs, kind === 'b' ? 'b' : 'r'), gb = AM.gbmPred(C.GBM, bins);
        put('LIN', kind === 'b' ? lin : kind === 'q' ? C.LINq.map(function (e) { return lin + e; }) : IRT(lin));
        put('GBM', kind === 'b' ? gb : kind === 'q' ? C.GBMq.map(function (e) { return gb + e; }) : IRT(gb));
        if (C.LAS) { ['LAS', 'ENT'].forEach(function (id) { var v = AM.linPred(C[id], xs, kind === 'b' ? 'b' : 'r'); put(id, kind === 'b' ? v : kind === 'q' ? C[id + 'q'].map(function (e) { return v + e; }) : IRT(v)); }); put('QR', kind === 'q' && C.QR ? C.QR.map(function (bq) { return AM.linPred(bq, xs, 'r'); }) : b0); }
        else if (EXT) { ['LAS', 'ENT', 'QR'].forEach(function (id) { put(id, b0); }); }
        if (C.PPREV && x3) { var pp = AM.linPred(C.PPREV, x3, kind === 'b' ? 'b' : 'r'); put('PPREV', kind === 'b' ? pp : kind === 'q' ? C.PPREVq.map(function (e) { return pp + e; }) : IRT(pp)); } else put('PPREV', b0);
        var pv = C.PREV && C.PREV[ai]; if (pv && x.F33) { var xa = apz(Float64Array.from(x.F33.map(function (col) { return col[t]; })), pv.Z), v = AM.linPred(pv.b, xa, kind === 'b' ? 'b' : 'r'); put('PREV', kind === 'b' ? v : kind === 'q' ? pv.q.map(function (e) { return v + e; }) : IRT(v)); } else put('PREV', b0); }); });
    return out; }
  // monotone quantiles (q10 ≤ q50 ≤ q90) and T1 probabilities that leave room for «flat»
  function tidy(tg, v) { if (tg === 'T2') { var s = v.slice().sort(function (a, b) { return a - b; }); return s; } if (tg === 'T1') { var u = v[0], d = v[1], s2 = u + d; if (s2 > 0.98) { u *= 0.98 / s2; d *= 0.98 / s2; } return [u, d]; } return v; }

  /* ---------- one family × horizon ---------- */
  function run(P, h, opt) { opt = opt || {}; var fam = AM.FAM[P.fam], Y = P.A.map(function (x) { return AM.targets(x.a, x.O, h); }), cal = P.cal, nC = cal.length;
    // OOS start: panel → first date with ≥ 250 calendar sessions of feature-valid rows; else max(600, 35 %)
    var first = Infinity; P.A.forEach(function (x) { for (var t = 0; t < x.n; t++) if (isF(x.F.m120[t]) && isF(x.F.trendz[t])) { first = Math.min(first, x.ci[t]); break; } });
    var start = opt.start != null ? opt.start : fam.panel ? first + 250 : Math.max(600, Math.floor(nC * 0.35), first + 250); if (start >= nC - 3 * h) return null;
    var lastLab = nC - 1 - h, oosEnd = lastLab; var refit = fam.refit, blocks = []; for (var b = start; b <= oosEnd; b += refit) blocks.push(b);
    var split = start + Math.floor((oosEnd - start + 1) * VALF);
    // rows by calendar index
    var byC = new Array(nC); P.A.forEach(function (x, ai) { for (var t = 0; t < x.n; t++) { if (!isF(x.F.m60[t])) continue; (byC[x.ci[t]] = byC[x.ci[t]] || []).push([ai, t]); } });
    var endC = function (ai, t) { var x = P.A[ai]; return t + h < x.n ? x.ci[t + h] : Infinity; };
    var R = [];   // OOS rows: { ai, t, c, end, g, p: { cand: { tg: vec } } }
    var Mlast = null;
    for (var bi = 0; bi < blocks.length; bi++) { var R0 = blocks[bi], R1 = bi + 1 < blocks.length ? blocks[bi + 1] - 1 : oosEnd, tr = [];
      for (var c = 0; c < R0; c++) { var Lc = byC[c]; if (!Lc) continue; for (var q = 0; q < Lc.length; q++) { var r = Lc[q]; if (endC(r[0], r[1]) <= R0 - EMB) tr.push(r); } }
      var M = fitBlock(P, Y, tr, opt); if (!M) continue; Mlast = M;
      for (var c2 = R0; c2 <= R1; c2++) { var L2 = byC[c2]; if (!L2) continue; for (var q2 = 0; q2 < L2.length; q2++) { var r2 = L2[q2], e = endC(r2[0], r2[1]); if (e === Infinity) continue; var pr = predRow(P, M, r2[0], r2[1]), buf = new Float32Array(CANDS.length * NV); BASEC.forEach(function (cd) { TGS.forEach(function (tg) { setP(buf, cd, tg, pr[cd][tg]); }); }); R.push({ ai: r2[0], t: r2[1], c: c2, end: e, g: P.A[r2[0]].rg[r2[1]], p: buf }); } }
      if (opt.progress) opt.progress(bi + 1, blocks.length); }
    if (!R.length) return null;
    // ADP and STK, causal: only rows whose outcome is resolved (end ≤ current calendar index) inform the choice / weights
    var tgs = TGS, RS = {}, W = {}; tgs.forEach(function (tg) { RS[tg] = {}; W[tg] = [1 / 3, 1 / 3, 1 / 3]; }); var res = R.slice().sort(function (a, b) { return a.end - b.end; }), rp = 0, stkAll = {}; tgs.forEach(function (tg) { stkAll[tg] = []; });
    var grid = []; for (var a1 = 0; a1 <= 10; a1++) for (var a2 = 0; a2 <= 10 - a1; a2++) grid.push([a1 / 10, a2 / 10, (10 - a1 - a2) / 10]);
    var blend = function (w, row, tg) { var A = getP(row.p, 'LIN', tg), B2 = getP(row.p, 'GBM', tg), C0 = getP(row.p, 'B0', tg); return A.map(function (v, i) { return w[0] * v + w[1] * B2[i] + w[2] * C0[i]; }); };
    var minReg = fam.panel ? 200 : 60, lastStk = -1;
    R.sort(function (a, b) { return a.c - b.c || a.ai - b.ai; });
    for (var i = 0; i < R.length; i++) { var row = R[i];
      if (i === 0 || row.c !== R[i - 1].c) { while (rp < res.length && res[rp].end <= row.c) { var rr = res[rp++]; tgs.forEach(function (tg) { ['B0', 'LIN', 'GBM'].forEach(function (cd) { var l = L(rr, cd, tg, Y); if (!isF(l)) return; var o = (RS[tg][rr.g] = RS[tg][rr.g] || {}); (o[cd] = o[cd] || [0, 0]); o[cd][0] += l; o[cd][1]++; }); stkAll[tg].push(rr); if (stkAll[tg].length > 6000) stkAll[tg] = stkAll[tg].slice(-3000); }); }
        // the stack's weights are re-chosen at each refit date from the last 3,000 resolved OOS rows
        var blk = Math.floor((row.c - start) / refit); if (blk !== lastStk) { lastStk = blk; tgs.forEach(function (tg) { var S = stkAll[tg].slice(-3000); if (S.length < (fam.panel ? 500 : 60)) return; var best = null, stp = Math.max(1, Math.floor(S.length / 1500));
            grid.forEach(function (w) { var s2 = 0, n = 0; for (var q3 = 0; q3 < S.length; q3 += stp) { var l = AM.lossOf(tg, tidy(tg, blend(w, S[q3], tg)), Y[S[q3].ai], S[q3].t); if (isF(l)) { s2 += l; n++; } } if (n && (!best || s2 / n < best.v)) best = { v: s2 / n, w: w }; }); if (best) W[tg] = best.w; }); } }
      tgs.forEach(function (tg) { var o = RS[tg][row.g], pick = 'B0'; if (o) { var bv = Infinity; ['B0', 'LIN', 'GBM'].forEach(function (cd) { var x = o[cd]; if (x && x[1] >= minReg && x[0] / x[1] < bv) { bv = x[0] / x[1]; pick = cd; } }); }
        setP(row.p, 'ADP', tg, getP(row.p, pick, tg)); setP(row.p, 'STK', tg, tidy(tg, blend(W[tg], row, tg))); });
      CANDS.forEach(function (cd) { tgs.forEach(function (tg) { setP(row.p, cd, tg, tidy(tg, getP(row.p, cd, tg))); }); }); }
    return { P: P, h: h, Y: Y, R: R, start: start, split: split, end: oosEnd, cal: cal, W: W, M: Mlast, RS: RS }; }

  /* ---------- statistics: per-date loss differences, moving-block bootstrap, thirds, regimes, assets, economics ---------- */
  function dateSeries(Rn, tg, cd, base, Y, from, to) { var S = {}; for (var i = 0; i < Rn.R.length; i++) { var r = Rn.R[i]; if (r.c < from || r.c > to) continue; var a = L(r, cd, tg, Y), b = L(r, base, tg, Y); if (!isF(a) || !isF(b)) continue; var o = S[r.c] = S[r.c] || [0, 0, 0]; o[0] += b - a; o[1] += b; o[2]++; }
    var ks = Object.keys(S).map(Number).sort(function (x, y) { return x - y; }); return { d: ks.map(function (k) { return S[k][0] / S[k][2]; }), b: ks.map(function (k) { return S[k][1] / S[k][2]; }), n: ks.map(function (k) { return S[k][2]; }) }; }
  function boot(d, blk, B, seed) { var n = d.length; if (n < 2 * blk) return null; var m = 0; d.forEach(function (v) { m += v; }); m /= n; var s = seed || 7, rnd = function () { s = (s * 16807) % 2147483647; return s / 2147483647; }, ge = 0, nb = Math.ceil(n / blk);
    for (var b = 0; b < B; b++) { var t = 0, k = 0; for (var j = 0; j < nb; j++) { var st = Math.floor(rnd() * (n - blk + 1)); for (var q = 0; q < blk && k < n; q++, k++) t += d[st + q]; } t /= k; if (t - m >= m) ge++; }
    return { mean: m, p: (ge + 1) / (B + 1) }; }
  function skillOf(Rn, tg, cd, from, to, filt) { var a = 0, b = 0, n = 0; for (var i = 0; i < Rn.R.length; i++) { var r = Rn.R[i]; if (r.c < from || r.c > to || (filt && !filt(r))) continue; var x = L(r, cd, tg, Rn.Y), y = L(r, 'B0', tg, Rn.Y); if (!isF(x) || !isF(y)) continue; a += x; b += y; n++; } return n ? { skill: 1 - a / b, loss: a / n, base: b / n, n: n } : null; }
  function judge(Rn, opt) { opt = opt || {}; var h = Rn.h, blk = Math.max(h, 10), B = opt.boot || 2000, out = {}, s0 = Rn.start, sp = Rn.split, e = Rn.end, th = [s0, s0 + Math.floor((e - s0 + 1) / 3), s0 + Math.floor(2 * (e - s0 + 1) / 3), e + 1];
    TGS.forEach(function (tg) { var T = out[tg] = { cand: {} };
      CANDS.forEach(function (cd) { var v = skillOf(Rn, tg, cd, s0, sp - 1), ho = skillOf(Rn, tg, cd, sp, e); T.cand[cd] = { v: v ? rnd(v.skill) : null, h: ho ? rnd(ho.skill) : null, lossV: v ? rnd(v.loss, 5) : null, lossH: ho ? rnd(ho.loss, 5) : null, nV: v ? v.n : 0, nH: ho ? ho.n : 0 }; });
      // selection on validation: best skill > 0; a simpler candidate that also has skill > 0 wins unless the better one beats it at p < 0.10 (bootstrap on validation dates)
      var cs = CANDS.filter(function (cd) { return cd !== 'B0' && T.cand[cd].v > 0; }).sort(function (a, b) { return T.cand[b].v - T.cand[a].v; }), sel = cs[0] || 'B0', cx = function (cd) { return AM.CAND[AM.CI[cd]].cx; };
      if (sel !== 'B0') { var simp = cs.filter(function (cd) { return cx(cd) < cx(sel); }).sort(function (a, b) { return cx(a) - cx(b); }); for (var i = 0; i < simp.length; i++) { var ds = dateSeries(Rn, tg, simp[i], sel, Rn.Y, s0, sp - 1), bt = boot(ds.d.map(function (v) { return -v; }), blk, 500, 11); if (!bt || bt.p >= 0.1) { T.alt = sel; sel = simp[i]; break; } } }
      if (!T.alt) T.alt = cs.filter(function (cd) { return cd !== sel; })[0] || null; T.sel = sel;
      // the primary test: selected vs B0 on the holdout dates
      if (sel !== 'B0') { var dh = dateSeries(Rn, tg, sel, 'B0', Rn.Y, sp, e), bh = boot(dh.d, blk, B, 3); T.p = bh ? bh.p : 1; T.nDates = dh.d.length; } else { T.p = 1; T.nDates = 0; }
      T.indep = Math.floor((e - sp + 1) / h);
      T.thirds = [0, 1, 2].map(function (q) { var s = skillOf(Rn, tg, sel, th[q], th[q + 1] - 1); return s ? rnd(s.skill) : null; });
      T.reg = {}; for (var g = 0; g < 9; g++) { var sg = skillOf(Rn, tg, sel, s0, e, function (r) { return r.g === g; }), sl = skillOf(Rn, tg, 'LIN', s0, e, function (r) { return r.g === g; }), sb = skillOf(Rn, tg, 'GBM', s0, e, function (r) { return r.g === g; }); if (sg && sg.n >= 100) T.reg[g] = [sg.n, rnd(sg.skill), sl ? rnd(sl.skill) : null, sb ? rnd(sb.skill) : null]; }
      // per asset (selected candidate, whole OOS)
      if (sel !== 'B0') { var pa = {}; Rn.R.forEach(function (r) { var a = L(r, sel, tg, Rn.Y), b = L(r, 'B0', tg, Rn.Y); if (!isF(a) || !isF(b)) return; var o = pa[r.ai] = pa[r.ai] || [0, 0, 0]; o[0] += a; o[1] += b; o[2]++; });
        T.asset = Object.keys(pa).map(function (ai) { var o = pa[ai]; return [Rn.P.A[ai].a.key, o[2], rnd(1 - o[0] / o[1])]; }); }
      // calibration (binary components of the selected candidate on the holdout): expected calibration error over 10 bins
      if (AM.TG.filter(function (x) { return x.id === tg; })[0].bin) { var bins = []; for (var q = 0; q < 10; q++) bins.push([0, 0, 0]); var yk = COMP[tg].map(function (cp) { return cp[0]; });
        Rn.R.forEach(function (r) { if (r.c < sp) return; yk.forEach(function (key, j) { var y = Rn.Y[r.ai][key][r.t], p = r.p[CX[sel] + OFF[tg] + j]; if (!isF(y) || !isF(p)) return; var b = bins[Math.min(9, Math.floor(p * 10))]; b[0]++; b[1] += p; b[2] += y; }); });
        var N = 0, ece = 0; bins.forEach(function (b) { N += b[0]; }); bins.forEach(function (b) { if (b[0]) ece += b[0] / N * Math.abs(b[1] / b[0] - b[2] / b[0]); }); T.ece = rnd(ece); T.rel = bins.map(function (b) { return b[0] ? [b[0], rnd(b[1] / b[0]), rnd(b[2] / b[0])] : null; }); }
      if (tg === 'T2') { var cov = 0, nc = 0; Rn.R.forEach(function (r) { if (r.c < sp) return; var z = Rn.Y[r.ai].z[r.t], v = getP(r.p, sel, 'T2'); if (!isF(z) || !isF(v[0])) return; nc++; if (z >= v[0] && z <= v[2]) cov++; }); T.cov80 = nc ? rnd(cov / nc) : null; }
      if (tg === 'T5' || tg === 'T1') T.econ = econ(Rn, tg, sel); });
    return out; }
  function rnd(x, d) { var k = Math.pow(10, d || 4); return isF(x) ? Math.round(x * k) / k : null; }
  // economic value: long-only trades on a grid every h calendar sessions; threshold chosen on validation; no entry on a limit-up day; costs per family
  function econ(Rn, tg, cd) { var fam = AM.FAM[Rn.P.fam], cost = fam.cost + 2 * fam.slip, h = Rn.h, sp = Rn.split;
    var val = function (r) { return tg === 'T5' ? Rn.Y[r.ai].tpr[r.t] : Math.exp(Rn.Y[r.ai].r[r.t]) - 1; }, score = function (r, c) { var v = getP(r.p, c, tg); return tg === 'T5' ? v[0] : v[0] - v[1]; };
    var exe = function (r) { var lk = Rn.P.A[r.ai].a.lock; return (r.c - Rn.start) % h === 0 && !(lk && lk[r.t] > 0) && isF(val(r)); };
    var grid = tg === 'T5' ? [0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.7] : [0, 0.1, 0.2, 0.3, 0.4];
    var stats = function (c, thr, from, to) { var a = [], all = []; Rn.R.forEach(function (r) { if (r.c < from || r.c > to || !exe(r)) return; var v = val(r) - cost; all.push(v); if (score(r, c) >= thr) a.push(v); }); var m = function (x) { return x.length ? x.reduce(function (s, v) { return s + v; }, 0) / x.length : null; };
      return { n: a.length, mean: rnd(m(a)), win: a.length ? rnd(a.filter(function (v) { return v > 0; }).length / a.length) : null, all: rnd(m(all)), nAll: all.length }; };
    var best = null; grid.forEach(function (g) { var s = stats(cd, g, Rn.start, sp - 1); if (s.n >= 20 && (!best || s.mean > best.s.mean)) best = { g: g, s: s }; });
    if (!best) return null; var ho = stats(cd, best.g, sp, Rn.end); return { thr: best.g, val: best.s, hold: ho, cost: rnd(cost) }; }
  // the decided table over all families × horizons × targets: BH over the pre-registered primary tests
  function decide(J) { var T = []; Object.keys(J).forEach(function (f) { Object.keys(J[f]).forEach(function (h) { var X = J[f][h]; if (!X || !X.t) return; Object.keys(X.t).forEach(function (tg) { T.push({ f: f, h: h, tg: tg, x: X.t[tg] }); }); }); });
    var m = T.length; T.sort(function (a, b) { return a.x.p - b.x.p; }); var mn = 1; for (var i = m - 1; i >= 0; i--) { mn = Math.min(mn, T[i].x.p * m / (i + 1)); T[i].x.q = rnd(mn); }
    T.forEach(function (o) { var x = o.x, c = x.cand[x.sel], sk = c ? c.h : null; x.skillH = sk; x.nPos = (x.thirds || []).filter(function (v) { return v > 0; }).length;
      if (x.sel === 'B0') { x.st = 'none'; x.why = 'هیچ نامزدی در دورهٔ اعتبارسنجی از نرخ پایه بهتر نبود'; }
      else if (!(sk > 0)) { x.st = 'rejected'; x.why = 'در اعتبارسنجی انتخاب شد ولی در دادهٔ نگه‌داشته از نرخ پایه بهتر نبود'; }
      else if (x.q < 0.05 && x.nPos >= 2 && x.indep >= 10) { x.st = 'approved'; x.why = 'بهتر از نرخ پایه در دادهٔ نگه‌داشته (q=' + x.q + ')، پایدار در ' + x.nPos + ' دوره از ۳، ' + x.indep + ' نتیجهٔ مستقل'; }
      else { x.st = 'trial'; x.why = x.q >= 0.05 ? 'مهارت مثبت در دادهٔ نگه‌داشته ولی پس از اصلاح آزمون چندگانه معنادار نیست (q=' + x.q + ')' : x.indep < 10 ? 'معنادار، ولی فقط ' + x.indep + ' نتیجهٔ مستقل در دادهٔ نگه‌داشته (کمتر از ۱۰)' : 'معنادار، ولی فقط در ' + x.nPos + ' دوره از ۳ مثبت (ناپایدار)'; } });
    return { m: m }; }

  /* ---------- the final fit on all resolved data and the forecast for the latest date of every asset ---------- */
  function finalNow(P, h, opt) { opt = opt || {}; var Y = P.A.map(function (x) { return AM.targets(x.a, x.O, h); }), nC = P.cal.length, tr = [];
    P.A.forEach(function (x, ai) { for (var t = 0; t < x.n; t++) { if (!isF(x.F.m60[t])) continue; var e = t + h < x.n ? x.ci[t + h] : Infinity; if (e <= nC - 1 - EMB) tr.push([ai, t]); } });
    var M = fitBlock(P, Y, tr, opt); if (!M) return null; var now = {};
    P.A.forEach(function (x, ai) { var t = x.n - 1; if (!isF(x.F.m60[t])) return; var p = predRow(P, M, ai, t); Object.keys(p).forEach(function (cd) { Object.keys(p[cd]).forEach(function (tg) { p[cd][tg] = tidy(tg, p[cd][tg]).map(function (v) { return rnd(v); }); }); });
      now[x.a.key] = { d: x.a.d[t], g: x.rg[t], s: rnd(x.O.sd20(t) * Math.sqrt(h), 5), px: x.a.c[t], p: p }; });
    return { M: M, now: now }; }


  /* ---------- serialisation for the browser and scoring on new data ---------- */
  function gz(T) { return T.l ? [T.j, T.b, gz(T.l), gz(T.r)] : [Math.round(T.v * 1e5) / 1e5]; }
  function ugz(a) { return a.length === 1 ? { v: a[0] } : { j: a[0], b: a[1], l: ugz(a[2]), r: ugz(a[3]) }; }
  var R5 = function (a) { return Array.isArray(a) ? a.map(function (v) { return Math.round(v * 1e6) / 1e6; }) : a; };
  // need: the candidates the stored selection may use (B0 always: STK / ADP fall back to it)
  function serialize(P, M, need) { var o = { names: M.names, Z: { m: R5(M.Z.m), s: R5(M.Z.s) }, E: M.E.map(R5), Z3: M.Z3 ? { m: R5(M.Z3.m), s: R5(M.Z3.s) } : null, c: {} }, key = function (ai) { return P.A[ai].a.key; };
    Object.keys(M.c).forEach(function (k) { if (need.comps && need.comps.indexOf(k) < 0) return; var C = M.c[k], z = o.c[k] = { kind: C.kind, bad: !!C.bad }; if (C.bad) return; z.fam = C.fam; z.B0 = {}; Object.keys(C.B0).forEach(function (ai) { z.B0[key(ai)] = C.B0[ai]; }); z.B1 = C.B1;
      if (need.LIN) { z.LIN = R5(C.LIN); z.LINq = C.LINq; } if (need.GBM) { z.GBM = { base: C.GBM.base, lr: C.GBM.lr, kind: C.GBM.kind, T: C.GBM.T.map(gz) }; z.GBMq = C.GBMq; }
      ['LAS', 'ENT'].forEach(function (id) { if (need[id] && C[id]) { z[id] = R5(C[id]); z[id + 'q'] = C[id + 'q']; } }); if (need.QR && C.QR) z.QR = C.QR.map(R5);
      if (need.PPREV && C.PPREV) { z.PPREV = R5(C.PPREV); z.PPREVq = C.PPREVq; } if (need.PREV && C.PREV) { z.PREV = {}; Object.keys(C.PREV).forEach(function (ai) { var q = C.PREV[ai]; z.PREV[key(ai)] = { b: R5(q.b), Z: { m: R5(q.Z.m), s: R5(q.Z.s) }, q: q.q }; }); } });
    return o; }
  function attach(P, S) { var idx = {}; P.A.forEach(function (x, ai) { idx[x.a.key] = ai; }); var M = { names: S.names, Z: S.Z, E: S.E, Z3: S.Z3, c: {} };
    Object.keys(S.c).forEach(function (k) { var z = S.c[k], C = M.c[k] = { kind: z.kind, bad: z.bad }; if (z.bad) return; C.fam = z.fam; C.B0 = {}; Object.keys(z.B0).forEach(function (kk) { if (idx[kk] != null) C.B0[idx[kk]] = z.B0[kk]; }); C.B1 = z.B1 || {};
      C.LIN = z.LIN || [0]; C.LINq = z.LINq || [0, 0, 0]; C.GBM = z.GBM ? { base: z.GBM.base, lr: z.GBM.lr, kind: z.GBM.kind, T: z.GBM.T.map(ugz) } : { base: 0, lr: 0, kind: z.kind === 'b' ? 'b' : 'r', T: [] }; C.GBMq = z.GBMq || [0, 0, 0];
      ['LAS', 'ENT'].forEach(function (id) { if (z[id]) { C[id] = z[id]; C[id + 'q'] = z[id + 'q']; setExt(true); } }); if (z.QR) { C.QR = z.QR; setExt(true); }
      if (z.PPREV) { C.PPREV = z.PPREV; C.PPREVq = z.PPREVq; } if (z.PREV) { C.PREV = {}; Object.keys(z.PREV).forEach(function (kk) { if (idx[kk] != null) C.PREV[idx[kk]] = z.PREV[kk]; }); } });
    return M; }
  // the forecast of the SELECTED candidate (ADP: the regime's chosen base candidate; STK: the stored weights) for asset ai at its row t
  function selPred(P, M, sel, tg, ai, t, adp, W) { var pr = predRow(P, M, ai, t), g = P.A[ai].rg[t];
    if (sel === 'ADP') { var c = adp && adp[g] ? adp[g] : 'B0'; return tidy(tg, pr[c][tg]); }
    if (sel === 'STK') { var w = W || [1 / 3, 1 / 3, 1 / 3], A = pr.LIN[tg], B = pr.GBM[tg], C0 = pr.B0[tg]; return tidy(tg, A.map(function (v, i) { return w[0] * v + w[1] * B[i] + w[2] * C0[i]; })); }
    return tidy(tg, pr[sel][tg]); }
  function adpTable(Rn) { var fam = AM.FAM[Rn.P.fam], minReg = fam.panel ? 200 : 60, o = {}; TGS.forEach(function (tg) { o[tg] = {}; Object.keys(Rn.RS[tg] || {}).forEach(function (g) { var x = Rn.RS[tg][g], pick = 'B0', bv = Infinity; ['B0', 'LIN', 'GBM'].forEach(function (cd) { var y = x[cd]; if (y && y[1] >= minReg && y[0] / y[1] < bv) { bv = y[0] / y[1]; pick = cd; } }); o[tg][g] = pick; }); }); return o; }
  Hub.ammimlab = { setExt: setExt, isExt: function () { return EXT; }, serialize: serialize, attach: attach, selPred: selPred, adpTable: adpTable, predRow: predRow, getP: getP, TGS: TGS, build: build, run: run, judge: judge, decide: decide, finalNow: finalNow, boot: boot, dateSeries: dateSeries, skillOf: skillOf, econ: econ, CANDS: CANDS, RGFA: RGFA, VALF: VALF, EMB: EMB };
})(typeof window !== 'undefined' ? window : globalThis);
