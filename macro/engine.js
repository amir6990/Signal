/* Altis Macro · calculations. Pure functions with no page access, so the same file is tested in Node against the Python reference. */
(function (root) {
  'use strict';
  var H = 12;
  function mean(a) { var s = 0; a.forEach(function (v) { s += v; }); return s / a.length; }
  function sdp(a) { var m = mean(a), s = 0; a.forEach(function (v) { s += (v - m) * (v - m); }); return Math.sqrt(s / a.length); }
  function quant(a, q) { var x = a.slice().sort(function (p, r) { return p - r; }), i = (x.length - 1) * q, l = Math.floor(i); return x[l] + (i - l) * ((x[l + 1] == null ? x[l] : x[l + 1]) - x[l]); }
  function per(p, i) { var t = +p.slice(0, 4) * 12 + +p.slice(5, 7) - 1 + i, y = Math.floor(t / 12), m = t % 12 + 1; return y + '-' + (m < 10 ? '0' : '') + m; }
  function gapM(a, b) { return (+b.slice(0, 4) * 12 + +b.slice(5, 7)) - (+a.slice(0, 4) * 12 + +a.slice(5, 7)); }
  function ols(X, y) {               // normal equations with partial pivoting
    var k = X[0].length, A = [], i, j, r; for (i = 0; i < k; i++) { A.push(new Array(k + 1).fill(0)); }
    X.forEach(function (x, n) { for (i = 0; i < k; i++) { for (j = 0; j < k; j++) A[i][j] += x[i] * x[j]; A[i][k] += x[i] * y[n]; } });
    for (i = 0; i < k; i++) { var p = i; for (r = i + 1; r < k; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; var t = A[i]; A[i] = A[p]; A[p] = t; for (r = 0; r < k; r++) if (r !== i) { var f = A[r][i] / A[i][i]; for (j = i; j <= k; j++) A[r][j] -= f * A[i][j]; } }
    return A.map(function (row, i2) { return row[k] / row[i2]; });
  }
  function ar(y, p, h) { var X = [], Y = [], t, i; for (t = p; t < y.length; t++) { var r = [1]; for (i = 1; i <= p; i++) r.push(y[t - i]); X.push(r); Y.push(y[t]); } var b = ols(X, Y), x = y.slice(), o = []; for (t = 0; t < h; t++) { var v = b[0]; for (i = 1; i <= p; i++) v += b[i] * x[x.length - i]; x.push(v); o.push(v); } return o; }
  function fill(v, n) { return new Array(n).fill(v); }
  function cum(a) { var s = 0; return a.map(function (v) { s += v; return s; }); }
  // the methods in use; growth methods return cumulated log growth, level methods return the level itself
  var M = {
    'no-change': function (g, lv) { return fill(lv ? g[g.length - 1] : 0, H); },
    drift: function (g) { return cum(fill(mean(g), H)); },
    avg12: function (g) { return cum(fill(mean(g.slice(-12)), H)); },
    avg3: function (g) { return cum(fill(mean(g.slice(-3)), H)); },
    ar1: function (g) { return cum(ar(g, 1, H)); },
    shrink: function (g) { return cum(fill(.5 * mean(g.slice(-12)) + .5 * mean(g), H)); },
    ar1m: function (y) { return ar(y, 1, H); }, ar2m: function (y) { return ar(y, 2, H); },
    mean5: function (y) { var m = mean(y.slice(-60)), l = y[y.length - 1]; return fill(0, H).map(function (_, i) { return l + (m - l) * .5 * (i + 1) / H; }); }
  };
  /* the two official price indices. The statistical centre's whole-country index leads every page: it covers the whole country and comes out first.
     The central bank's urban index keeps its own forecast. The two are never joined into one series. */
  var CP = { ir_sci: { m: 'ir_sci_m', ix: 'ir_sci_idx', y: 'ir_sci_yoy', a: 'ir_sci_avg', c: 'sci_cond' }, ir_cpi: { m: 'ir_cpi_m', ix: 'ir_cpi_idx', y: 'ir_cpi_yoy', a: 'ir_cpi_avg', c: 'cpi_cond' } };
  function logs(S, id) {                   // monthly log growth of prices: from the index where it is long and exact, otherwise from the published monthly rate
    if (id === 'ir_cpi') return S.ir_cpi_m.data.map(function (d) { return [d[0], Math.log(1 + d[1] / 100)]; });
    var s = S[CP[id].ix].data, o = []; for (var i = 1; i < s.length; i++) o.push([s[i][0], Math.log(s[i][1] / s[i - 1][1])]); return o;
  }
  // {per, g, level0} for a forecast series from the data points on the page
  function input(id, S, mdl, now) {
    var i;
    if (CP[id]) { var a = logs(S, id).filter(function (d) { return d[0] >= '1390-10'; }), ix = S[CP[id].ix].data; return { per: a.map(function (d) { return d[0]; }), g: a.map(function (d) { return d[1]; }), level0: ix[ix.length - 1][1] }; }
    var s = S[id].data;
    if (mdl.kind === 'growth') { var p = [], g = []; for (i = 1; i < s.length; i++) { p.push(s[i][0]); g.push(Math.log(s[i][1] / s[i - 1][1])); } return { per: p, g: g, level0: s[s.length - 1][1] }; }
    var d = s.slice(); if ((id === 'ust10' || id === 'effr') && d[d.length - 1][0] === now) d.pop();           // the running month is not complete
    var P = [], V = []; d.forEach(function (x) { while (P.length && per(P[P.length - 1], 1) !== x[0]) { V.push(V[V.length - 1] + (x[1] - V[V.length - 1]) / gapM(P[P.length - 1], x[0])); P.push(per(P[P.length - 1], 1)); } P.push(x[0]); V.push(x[1]); });
    return { per: P, g: V, level0: V[V.length - 1] };
  }
  function forecast(id, S, mdl, now) {
    var x = input(id, S, mdl, now), lv = mdl.kind !== 'growth', c = M[mdl.use](x.g, lv), dg = lv ? x.g.map(function (v, i) { return i ? v - x.g[i - 1] : 0; }) : x.g, sd = sdp(dg.slice(-24)), last = x.per[x.per.length - 1], rows = [];
    for (var h = 1; h <= H; h++) {
      var z = mdl.zq[h], k = mdl.vol_scaled ? sd : 1;
      rows.push({ h: h, p: per(last, h), c: lv ? c[h - 1] : x.level0 * Math.exp(c[h - 1]), q: z.map(function (e) { var v = c[h - 1] + e * k; return lv ? v : x.level0 * Math.exp(v); }), lc: c[h - 1], lq: z.map(function (e) { return c[h - 1] + e * k; }) });
    }
    return { id: id, last: last, level0: x.level0, rows: rows, sd: sd };
  }
  /* the inflation and money rates that follow from a newer index or stock. S[id].base = the built-in points, S[id].data = points in use */
  function atp(a, p) { for (var i = a.length - 1; i >= 0; i--) if (a[i][0] === p) return a[i][1]; return null; }
  function derive(S) {
    // the statistical centre publishes rates on time and the index file later: the index goes on with the yearly rate (or the monthly one), and gaps in the rates are filled from it
    if (S.ir_sci_idx) {
      var J = S.ir_sci_idx.data.slice(), j = {}, q, o; J.forEach(function (d) { j[d[0]] = d[1]; });
      for (;;) { q = per(J[J.length - 1][0], 1); o = per(q, -12); var y1 = atp(S.ir_sci_yoy.data, q), m1 = atp(S.ir_sci_m.data, q), v1 = y1 != null && j[o] ? j[o] * (1 + y1 / 100) : m1 != null ? J[J.length - 1][1] * (1 + m1 / 100) : null; if (v1 == null) break; J.push([q, v1]); j[q] = v1; (S.ir_sci_idx.calc = S.ir_sci_idx.calc || {})[q] = 1; }
      S.ir_sci_idx.data = J; J.slice(-6).forEach(function (d) { var p = d[0], s0 = 0, s1 = 0, r1 = function (x) { return Math.round(x * 10) / 10; }; for (var i = 0; i < 12; i++) { s0 += j[per(p, -i)]; s1 += j[per(p, -12 - i)]; } if (atp(S.ir_sci_m.data, p) == null) push('ir_sci_m', p, r1((d[1] / j[per(p, -1)] - 1) * 100)); if (atp(S.ir_sci_yoy.data, p) == null) push('ir_sci_yoy', p, r1((d[1] / j[per(p, -12)] - 1) * 100)); if (atp(S.ir_sci_avg.data, p) == null) push('ir_sci_avg', p, r1((s0 / s1 - 1) * 100)); });
    }
    function push(id, p, v) { var s = S[id], a = (s.data || s.base).filter(function (d) { return d[0] !== p; }); a.push([p, v]); a.sort(function (x, y) { return x[0] < y[0] ? -1 : 1; }); s.data = a; (s.calc = s.calc || {})[p] = 1; }
    function lastOf(id) { var b = S[id].base || S[id].data; return b[b.length - 1][0]; }
    var ix = {}, l = lastOf('ir_cpi_m'); S.ir_cpi_idx.data.forEach(function (d) { ix[d[0]] = d[1]; });
    S.ir_cpi_idx.data.forEach(function (d) { var p = d[0]; if (p <= l) return; var a = ix[per(p, -1)], y = ix[per(p, -12)], s0 = 0, s1 = 0, ok = 1; for (var i = 0; i < 12; i++) { var u = ix[per(p, -i)], v = ix[per(p, -12 - i)]; if (u == null || v == null) ok = 0; s0 += u; s1 += v; }
      if (a) push('ir_cpi_m', p, (d[1] / a - 1) * 100); if (y) push('ir_cpi_yoy', p, (d[1] / y - 1) * 100); if (ok) push('ir_cpi_avg', p, (s0 / s1 - 1) * 100); });
    // money growth from the central bank's own stocks always replaces the figure quoted in the news
    [['ir_m2', 'ir_m2_yoy'], ['ir_mb', 'ir_mb_yoy']].forEach(function (q) { var B = S[q[0]].base || S[q[0]].data, L = B[B.length - 1][0]; S[q[0]].data.forEach(function (d) { var y = atp(S[q[0]].data, per(d[0], -12)); if (d[0] > L && y) push(q[1], d[0], (d[1] / y - 1) * 100); }); });
    var Lm = lastOf('ir_mult'); S.ir_m2.data.forEach(function (d) { var x = atp(S.ir_mb.data, d[0]); if (d[0] > Lm && x) push('ir_mult', d[0], d[1] / x); });
  }
  /* a forecast in the unit people read: CPI as point-to-point inflation, the rest as levels */
  function view(id, S, m, now) {
    var f = forecast(id, S, m, now), cpi = CP[id], ix = cpi && S[cpi.ix].data, tr = cpi ? function (v, p2) { return (v / atp(ix, per(p2, -12)) - 1) * 100; } : function (v) { return v; }, yy = cpi && S[cpi.y].data;
    return { id: id, last: f.last, now: cpi ? yy[yy.length - 1][1] : f.level0, rows: f.rows.map(function (r) { var q = r.q.map(function (v) { return tr(v, r.p); }); return { h: r.h, p: r.p, c: tr(r.c, r.p), q: q, lo: q[1], a: q[2], md: q[3], z: q[4], hi: q[5] }; }) };
  }
  /* put the cloud file's points over the built-in ones (used by the cloud run itself; the page keeps its own store on the device) */
  function lay(S, L) {
    Object.keys(S).forEach(function (k) { S[k].base = S[k].data; });
    Object.keys((L && L.pts) || {}).forEach(function (k) { if (!S[k] || !S[k].base.length) return; var m = {}, l = /^ir_(usd|gold18|coin)$/.test(k) ? S[k].base[S[k].base.length - 1][0] : ''; S[k].base.forEach(function (d) { m[d[0]] = d[1]; }); Object.keys(L.pts[k]).forEach(function (p) { if (p > l) m[p] = L.pts[k][p]; }); S[k].data = Object.keys(m).sort().map(function (p) { return [p, m[p]]; }); });
    derive(S); return S;
  }
  /* how long after the end of a period each family of series is normally out, in days: older than that counts as late */
  var LAG = [[/^ir_cpi/, 25], [/^ir_sci_(yoy|m|avg|idx)$/, 15], [/^ir_pmi/, 32], [/^ir_m2_yoy$/, 40], [/^ir_(m2|mb|m1|mult)/, 110], [/^ir_(ib|repo|ceil)$/, 25], [/^ir_(usd|gold18|coin)$/, 10], [/^ir_(usd|gold18)_d$/, 6], [/^ir_unemp$/, 100], [/^ir_sci_gdp/, 100], [/^ir_g_.*_q$/, 200], [/^ir_(g_|ca|xoil|xnon|imp|tb|usd_cbi|usd_off)/, 220], [/^ir_b_/, 600], [/^ir_tse$/, 6], [/^wb_/, 400], [/^w_/, 40], [/^oe_G20|^oe_OECD/, 80], [/^oe_|^ecb_hicp/, 55], [/^ecb_eurusd$/, 12], [/^ust|^effr/, 8]];
  function endOf(p, freq) {            // last day of a period, as ms
    var j = freq ? freq[0] === 'j' : +p.slice(0, 4) < 1700, m = /^(\d{4})(?:-(Q?)(\d+))?(?:-(\d\d))?/.exec(p), y = +m[1], mo = m[3] ? (m[2] ? m[3] * 3 : +m[3]) : 12;
    if (!j) return m[4] ? Date.UTC(y, mo - 1, +m[4]) : Date.UTC(y, mo, 0);
    var c = jcal(y), s = Date.UTC(c.gy, 2, c.mar), off = function (mm) { return mm <= 6 ? mm * 31 : 186 + (mm - 6) * 30; }; if (m[4]) return s + (off(mo - 1) + +m[4] - 1) * 864e5; if (mo === 12) { var n = jcal(y + 1); return Date.UTC(n.gy, 2, n.mar) - 864e5; } return s + (off(mo) - 1) * 864e5;
  }
  function late(id, S, nowMs) {        // days past the usual release of the next period; 0 or less = not late
    var a = S[id].data, l = a.length && a[a.length - 1][0], g = LAG.filter(function (x) { return x[0].test(id); })[0]; if (!l || !g) return 0;
    var step = /-Q/.test(l) ? 92 : /^\d{4}$/.test(l) ? 366 : /-\d\d-\d\d$/.test(l) ? 7 : 31; return Math.floor((nowMs - endOf(l, S[id].freq)) / 864e5) - step - g[1];
  }
  /* inflation given a path of the dollar (coefficients estimated in Python) */
  function condPath(b, g, x, fut) {
    var G = g.slice(), X = x.concat(fut), o = [], m = function (a, i, j) { return mean(a.slice(i, j)); };
    fut.forEach(function () { var t = G.length, f = [1, G[t - 1], m(G, t - 12, t), X[t], m(X, t - 3, t), m(X, t - 6, t - 3), m(X, t - 12, t - 6)], v = 0; f.forEach(function (q, i) { v += q * b[i]; }); G.push(v); o.push(v); });
    return o;
  }
  /* one Iran scenario: mUsd = assumed monthly dollar growth (percent) after the last known month. Returns monthly rows. */
  function iran(S, C, mUsd, addPrice, id) {   // addPrice: extra log price growth over 1406, spread evenly over its months
    var IX = S[CP[id || 'ir_sci'].ix].data, cp = logs(S, id || 'ir_sci'), us = S.ir_usd.data, ud = {}, i; for (i = 1; i < us.length; i++) ud[us[i][0]] = Math.log(us[i][1] / us[i - 1][1]);
    var a = cp.slice(-13), g = a.map(function (d) { return d[1]; }), x = a.map(function (d) { return ud[d[0]]; }), last = a[12][0], fut = [], usd = us[us.length - 1][1], ul = us[us.length - 1][0], rows = [], lv = usd;
    for (i = 1; i <= H; i++) { var p = per(last, i); fut.push(ud[p] != null ? ud[p] : Math.log(1 + mUsd / 100)); }
    var cg = condPath(C.b, g, x, fut), ix = {}; IX.forEach(function (d) { ix[d[0]] = d[1]; }); var L = ix[last], s = 0;
    cg.forEach(function (v, k) {
      var q = per(last, k + 1); if (addPrice && q.slice(0, 4) === '1406') v += addPrice / 12; s += v; ix[q] = L * Math.exp(s); if (q > ul) lv *= 1 + mUsd / 100;
      var qs = C.q_scaled[k + 1], lo = qs[2], hi = qs[4], b0 = ix[per(q, -12)];
      rows.push({ p: q, m: (Math.exp(v) - 1) * 100, idx: ix[q], pp: (ix[q] / b0 - 1) * 100, ppLo: (L * Math.exp(s + lo) / b0 - 1) * 100, ppHi: (L * Math.exp(s + hi) / b0 - 1) * 100, usd: q > ul ? lv : (us.filter(function (d) { return d[0] === q; })[0] || [0, null])[1] });
    });
    var yr = last.slice(0, 4), avg = function (y) { var t = 0, n = 0; for (var m = 1; m <= 12; m++) { var v = ix[y + '-' + (m < 10 ? '0' : '') + m]; if (v == null) return null; t += v; n++; } return t / n; };
    var A1 = avg(yr), A0 = avg(String(yr - 1)); return { rows: rows, year: yr, yearAvg: A1 && A0 ? (A1 / A0 - 1) * 100 : null, meanIdx: A1, last: L };
  }
  /* what monthly inflation is still needed for a stated end-of-year figure to come true */
  function needed(S, target, id) {
    var IX = S[CP[id || 'ir_sci'].ix].data, ix = {}; IX.forEach(function (d) { ix[d[0]] = d[1]; }); var l = IX[IX.length - 1], y = l[0].slice(0, 4), n = 12 - +l[0].slice(5, 7), b = ix[(y - 1) + '-12'];
    if (!n || !b) return null; return { n: n, year: y, m: (Math.pow(b * (1 + target / 100) / l[1], 1 / n) - 1) * 100, sofar: (l[1] / b - 1) * 100 };
  }
  function fisher(n, i) { return ((1 + n / 100) / (1 + i / 100) - 1) * 100; }
  /* the state of the economy in words: activity below or above last month (PMI 50) and prices up by 25 percent a year or more */
  function regime(pmi, infl) { return pmi < 50 ? (infl >= 25 ? 'رکود تورمی' : 'رکود') : (infl >= 25 ? 'رونق تورمی' : 'رونق با تورم مهار‌شده'); }
  /* the central bank's figure for a month the statistical centre has already published: the tested link between the two monthly rates.
     Returns null when the central bank is up to date. The error range comes from refitting at every past month and looking one month ahead. */
  function bridge(S) {
    var a = {}, X = [], Y = [], i, last = S.ir_cpi_idx.data[S.ir_cpi_idx.data.length - 1], p = per(last[0], 1); logs(S, 'ir_sci').forEach(function (d) { a[d[0]] = d[1]; }); if (a[p] == null) return null;
    logs(S, 'ir_cpi').forEach(function (d) { if (d[0] >= '1390-10' && a[d[0]] != null) { X.push(a[d[0]]); Y.push(d[1]); } });
    var fit = function (n) { var mx = 0, my = 0, sxy = 0, sxx = 0; for (i = 0; i < n; i++) { mx += X[i] / n; my += Y[i] / n; } for (i = 0; i < n; i++) { sxy += (X[i] - mx) * (Y[i] - my); sxx += (X[i] - mx) * (X[i] - mx); } return [my - sxy / sxx * mx, sxy / sxx]; }, e = [], n0 = 48;
    for (var t = n0; t < X.length; t++) { var k = fit(t); e.push(Y[t] - k[0] - k[1] * X[t]); }
    var f = fit(X.length), c = f[0] + f[1] * a[p], y0 = atp(S.ir_cpi_idx.data, per(p, -12)), yy = function (v) { return (last[1] * Math.exp(v) / y0 - 1) * 100; };
    return { p: p, m: (Math.exp(c) - 1) * 100, idx: last[1] * Math.exp(c), y: yy(c), lo: yy(c + quant(e, .1)), hi: yy(c + quant(e, .9)), n: e.length, mae: mean(e.map(Math.abs)) * 100 };
  }
  /* the whole stock market when the dollar changes by dU (log) and prices by dP (log) over about nine months: the past relation, its middle half, and 'as much as the dollar' */
  function market(h, dU, dP) { var c = h.a + h.b * dU, x = function (v) { return (Math.exp(v) - 1) * 100; }; return { c: x(c), lo: x(c + h.q[1]), hi: x(c + h.q[3]), one: x(dU), real: x(c - dP), rlo: x(c + h.q[1] - dP), rhi: x(c + h.q[3] - dP), rone: x(dU - dP), infl: x(dP), usd: x(dU) }; }
  /* score a record of forecasts: rows {c, lo, hi, a} */
  function score(R) { var x = R.filter(function (r) { return r.a != null; }); if (!x.length) return null; var e = x.map(function (r) { return r.a - r.c; }), iv = x.filter(function (r) { return r.lo != null; }); return { n: x.length, bias: mean(e), mae: mean(e.map(Math.abs)), hit: iv.length ? iv.filter(function (r) { return r.a >= r.lo && r.a <= r.hi; }).length / iv.length : null }; }
  /* dates */
  function jcal(jy) { var B = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178], d = function (a, b) { return ~~(a / b); }, gy = jy + 621, lj = -14, jp = B[0], jm, j, n, i; for (i = 1; i < B.length; i++) { jm = B[i]; j = jm - jp; if (jy < jm) break; lj += d(j, 33) * 8 + d(j % 33, 4); jp = jm; } n = jy - jp; lj += d(n, 33) * 8 + d(n % 33 + 3, 4); if (j % 33 === 4 && j - n === 4) lj++; return { gy: gy, mar: 20 + lj - (d(gy, 4) - d((d(gy, 100) + 1) * 3, 4) - 150) }; }
  function g2j(y, m, dd) { var t = Date.UTC(y, m - 1, dd) / 864e5, jy = y - 621, c = jcal(jy), s = Date.UTC(c.gy, 2, c.mar) / 864e5; if (t < s) { jy--; c = jcal(jy); s = Date.UTC(c.gy, 2, c.mar) / 864e5; } var k = t - s; return k < 186 ? [jy, Math.floor(k / 31) + 1, k % 31 + 1] : [jy, Math.floor((k - 186) / 30) + 7, (k - 186) % 30 + 1]; }
  var E = { H: H, mean: mean, sdp: sdp, quant: quant, per: per, gapM: gapM, ols: ols, input: input, forecast: forecast, iran: iran, needed: needed, fisher: fisher, regime: regime, score: score, g2j: g2j, condPath: condPath, derive: derive, view: view, lay: lay, endOf: endOf, late: late, CP: CP, bridge: bridge, market: market, atp: atp, FC: ['ir_sci', 'ir_cpi', 'ir_usd', 'ir_gold18', 'ir_coin', 'w_brent', 'w_gold', 'w_copper', 'ust10', 'effr', 'oe_USA', 'ecb_hicp', 'oe_G20', 'oe_IND', 'ecb_eurusd'] };
  if (typeof module === 'object' && module.exports) module.exports = E; else root.ME = E;
})(typeof window !== 'undefined' ? window : this);
