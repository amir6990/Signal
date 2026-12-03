'use strict';
/* Causal indicators: value at index t uses data up to and including t only. NaN where undefined. */
const N = n => new Float64Array(n).fill(NaN);
function sma(a, p) { const o = N(a.length); let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= p) s -= a[i - p]; if (i >= p - 1) o[i] = s / p; } return o; }
function hh(a, p) { const o = N(a.length); for (let i = p - 1; i < a.length; i++) { let m = -Infinity; for (let j = i - p + 1; j <= i; j++) if (a[j] > m) m = a[j]; o[i] = m; } return o; }
function ll(a, p) { const o = N(a.length); for (let i = p - 1; i < a.length; i++) { let m = Infinity; for (let j = i - p + 1; j <= i; j++) if (a[j] < m) m = a[j]; o[i] = m; } return o; }
function atr(X, p) { const n = X.n, tr = N(n), o = N(n); for (let i = 1; i < n; i++) tr[i] = Math.max(X.h[i] - X.l[i], Math.abs(X.h[i] - X.c[i - 1]), Math.abs(X.l[i] - X.c[i - 1])); let s = 0; for (let i = 1; i < n; i++) { s += tr[i]; if (i > p) s -= tr[i - p]; if (i >= p) o[i] = s / p; } return o; }
function rsi(c, p) { const n = c.length, o = N(n); let g = 0, l = 0; for (let i = 1; i < n; i++) { const d = c[i] - c[i - 1], u = d > 0 ? d : 0, w = d < 0 ? -d : 0; if (i <= p) { g += u; l += w; if (i === p) { g /= p; l /= p; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } } else { g = (g * (p - 1) + u) / p; l = (l * (p - 1) + w) / p; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } } return o; }
function roc(c, p) { const o = N(c.length); for (let i = p; i < c.length; i++) o[i] = c[i] / c[i - p] - 1; return o; }
function rvol(c, p) { const n = c.length, o = N(n), r = N(n); for (let i = 1; i < n; i++) r[i] = Math.log(c[i] / c[i - 1]); for (let i = p; i < n; i++) { let m = 0; for (let j = i - p + 1; j <= i; j++) m += r[j]; m /= p; let v = 0; for (let j = i - p + 1; j <= i; j++) v += (r[j] - m) * (r[j] - m); o[i] = Math.sqrt(v / (p - 1)); } return o; }
module.exports = { sma, hh, ll, atr, rsi, roc, rvol };
