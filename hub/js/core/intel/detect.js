/* =====================================================================
 * ECONOMIC INTELLIGENCE — early-warning detectors (pure functions, no DOM, no store).
 * Thresholds are the pre-registered ones in docs/intel/preregistration.md (v0.1, 2026-12-08); change them only with a new version there.
 * Input: weekly bars [[yyyymmdd, open, high, low, close], …] oldest first. Output: one record per week where the detector fires.
 * D1 price break · D2 regime change (weekly approximation of the medium trend rule) · D3 ratio dislocation · D4 volatility shift.
 * D5 macro surprise and D6 news intensity need inputs not yet collected (official releases, news archive); D7 confluence combines the others.
 * ===================================================================== */
(function (root) {
  'use strict';
  var P = { d1Sigma: 2.5, d1Win: 52, d3Z: 2, d3Win: 52, d4Win: 4, d4Look: 104, d4Pct: 0.9, d2Fast: 10, d2Slow: 40, d7Weeks: 2, d6Base: 8, d6P: 0.01 };
  function day(d) {
    d = String(d);
    return Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8)) / 864e5;
  }
  function wk(d) {
    return Math.floor((day(d) + 3) / 7);
  } // week number (Monday-based), shared by every series so ratios align
  function closes(W) {
    return W.filter(function (r) {
      return r && r[4] > 0;
    }).map(function (r) {
      return { w: wk(r[0]), d: r[0], c: r[4] };
    });
  }
  function mean(a) {
    var s = 0;
    for (var i = 0; i < a.length; i++) s += a[i];
    return s / a.length;
  }
  function sd(a) {
    var m = mean(a),
      s = 0;
    for (var i = 0; i < a.length; i++) s += (a[i] - m) * (a[i] - m);
    return Math.sqrt(s / (a.length - 1));
  }
  function rets(C) {
    var o = [];
    for (var i = 1; i < C.length; i++) o.push({ w: C[i].w, d: C[i].d, r: Math.log(C[i].c / C[i - 1].c) });
    return o;
  }
  // D1: |weekly log return| > 2.5 sd of the previous 52 weekly returns (current week excluded)
  function d1(W) {
    var R = rets(closes(W)),
      out = [];
    for (var i = P.d1Win; i < R.length; i++) {
      var s = sd(
        R.slice(i - P.d1Win, i).map(function (x) {
          return x.r;
        }),
      );
      if (s > 0 && Math.abs(R[i].r) > P.d1Sigma * s) out.push({ det: 'D1', w: R[i].w, d: R[i].d, dir: R[i].r > 0 ? 1 : -1, size: R[i].r / s });
    }
    return out;
  }
  // D2: medium trend state from weekly closes vs 10- and 40-week averages (≈ 50 and 200 trading days); fires when the state flips between up and down
  function d2(W) {
    var C = closes(W),
      out = [],
      prev = 0;
    for (var i = P.d2Slow; i < C.length; i++) {
      var c = C[i].c,
        f = mean(
          C.slice(i - P.d2Fast + 1, i + 1).map(function (x) {
            return x.c;
          }),
        ),
        s = mean(
          C.slice(i - P.d2Slow + 1, i + 1).map(function (x) {
            return x.c;
          }),
        ),
        st = c > f && c > s && f > s ? 1 : c < f && c < s && f < s ? -1 : 0;
      if (st && prev && st !== prev) out.push({ det: 'D2', w: C[i].w, d: C[i].d, dir: st });
      if (st) prev = st;
    }
    return out;
  }
  // D3: 52-week z-score of a ratio A/B (product when B is an array of two series, e.g. ounce × USD) at |z| >= 2
  function ratio(A, B) {
    var ma = {},
      mb = {};
    closes(A).forEach(function (x) {
      ma[x.w] = x;
    });
    closes(B).forEach(function (x) {
      mb[x.w] = x.c;
    });
    return Object.keys(ma)
      .filter(function (w) {
        return mb[w] > 0;
      })
      .sort(function (a, b) {
        return a - b;
      })
      .map(function (w) {
        return { w: +w, d: ma[w].d, c: ma[w].c / mb[w] };
      });
  }
  function product(A, B) {
    var mb = {};
    closes(B).forEach(function (x) {
      mb[x.w] = x.c;
    });
    return closes(A)
      .filter(function (x) {
        return mb[x.w] > 0;
      })
      .map(function (x) {
        return [x.d, 0, 0, 0, x.c * mb[x.w]];
      });
  }
  function d3(A, B) {
    var Q = ratio(A, B),
      out = [];
    for (var i = P.d3Win; i < Q.length; i++) {
      var v = Q.slice(i - P.d3Win, i).map(function (x) {
          return Math.log(x.c);
        }),
        s = sd(v),
        z = s > 0 ? (Math.log(Q[i].c) - mean(v)) / s : NaN;
      if (Math.abs(z) >= P.d3Z) out.push({ det: 'D3', w: Q[i].w, d: Q[i].d, dir: z > 0 ? 1 : -1, size: z });
    }
    return out;
  }
  // D4: 4-week realised volatility above the 90th percentile of the previous 104 weeks' 4-week volatilities
  function rv(R, i) {
    return sd(
      R.slice(i - P.d4Win + 1, i + 1).map(function (x) {
        return x.r;
      }),
    );
  }
  function d4(W) {
    var R = rets(closes(W)),
      V = [],
      out = [];
    for (var i = P.d4Win - 1; i < R.length; i++) V.push({ w: R[i].w, d: R[i].d, v: rv(R, i) });
    for (var j = P.d4Look; j < V.length; j++) {
      var past = V.slice(j - P.d4Look, j)
          .map(function (x) {
            return x.v;
          })
          .sort(function (a, b) {
            return a - b;
          }),
        q = past[Math.floor(P.d4Pct * (past.length - 1))];
      if (V[j].v > q) out.push({ det: 'D4', w: V[j].w, d: V[j].d, size: V[j].v / q });
    }
    return out;
  }
  // D7: two or more different detectors on linked series within 2 weeks. sig = [{det, w, series}], linked(a, b) -> bool
  function d7(sig, linked) {
    var s = sig.slice().sort(function (a, b) {
        return a.w - b.w;
      }),
      out = [],
      last = -1e9;
    for (var i = 0; i < s.length; i++)
      for (var j = i - 1; j >= 0 && s[i].w - s[j].w <= P.d7Weeks; j--)
        if (s[j].det !== s[i].det && linked(s[i].series, s[j].series) && s[i].w - last > P.d7Weeks) {
          out.push({ det: 'D7', w: s[i].w, d: s[i].d, series: s[i].series, with: [s[j].det + ':' + s[j].series, s[i].det + ':' + s[i].series] });
          last = s[i].w;
          break;
        }
    return out;
  }
  // D6 news intensity: weekly topic counts oldest -> newest, last entry = the week under test; fires when P(X >= k | Poisson(mean of the previous 8 weeks)) < 0.01
  // and at least 2 distinct tier A/B outlets carried the topic that week. Returns null while fewer than 8 earlier weeks exist (no baseline, no signal).
  function poissonTail(k, mu) {
    if (!(mu > 0)) return k > 0 ? 0 : 1;
    var term = Math.exp(-mu),
      cdf = term;
    for (var i = 1; i < k; i++) {
      term *= mu / i;
      cdf += term;
    }
    return k <= 0 ? 1 : Math.max(0, 1 - cdf);
  }
  function d6(counts, outlets) {
    var n = counts.length;
    if (n < P.d6Base + 1) return null;
    var prev = counts.slice(n - 1 - P.d6Base, n - 1),
      mu = mean(prev),
      k = counts[n - 1],
      p = poissonTail(k, mu);
    return { det: 'D6', k: k, mu: mu, p: p, outlets: outlets, fires: p < P.d6P && outlets >= 2 };
  }
  var api = {
    P: P,
    poissonTail: poissonTail,
    d6: d6,
    wk: wk,
    closes: closes,
    rets: rets,
    d1: d1,
    d2: d2,
    d3: d3,
    d4: d4,
    d7: d7,
    ratio: ratio,
    product: product,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    var Hub = (root.Hub = root.Hub || {});
    Hub.intel = Hub.intel || {};
    Hub.intel.detect = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
