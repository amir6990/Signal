"""Causal swing (turning point) detection on log prices."""
import numpy as np

def trailing_sigma(r, n=250, minp=120):
    """std of daily log returns over the last n sessions, known at the close of t. r[0] is nan."""
    r = np.asarray(r, float); out = np.full(len(r), np.nan)
    c1 = np.nancumsum(r); c2 = np.nancumsum(r * r); m = np.cumsum(np.isfinite(r))
    for t in range(len(r)):
        a = max(0, t - n + 1); k = m[t] - (m[a - 1] if a else 0)
        if k >= minp:
            s1 = c1[t] - (c1[a - 1] if a else 0); s2 = c2[t] - (c2[a - 1] if a else 0)
            out[t] = np.sqrt(max(s2 / k - (s1 / k) ** 2, 1e-12))
    return out

def zigzag(lp, thr):
    """lp log price, thr reversal size per session (log units, known at t). Returns
    pivots: list of (i_extreme, i_confirm, kind) kind=+1 top, -1 bottom
    state arrays, all known at t: leg (+1 up leg/-1 down leg), ext index (running extreme), start index of leg."""
    n = len(lp); piv = []; leg = np.zeros(n, int); ext = np.full(n, -1); beg = np.full(n, -1)
    t0 = next((i for i in range(n) if np.isfinite(thr[i])), n)
    if t0 >= n: return piv, leg, ext, beg
    hi = lo = t0; d = 0; b = t0
    for t in range(t0, n):
        if d >= 0 and lp[t] > lp[hi]: hi = t
        if d <= 0 and lp[t] < lp[lo]: lo = t
        if d == 0:
            if lp[hi] - lp[t] >= thr[hi if np.isfinite(thr[hi]) else t]: piv.append((hi, t, 1)); d = -1; b = hi; lo = hi + int(np.argmin(lp[hi:t + 1]))
            elif lp[t] - lp[lo] >= thr[lo if np.isfinite(thr[lo]) else t]: piv.append((lo, t, -1)); d = 1; b = lo; hi = lo + int(np.argmax(lp[lo:t + 1]))
        elif d == 1 and lp[hi] - lp[t] >= thr[hi]: piv.append((hi, t, 1)); d = -1; b = hi; lo = hi + int(np.argmin(lp[hi:t + 1]))
        elif d == -1 and lp[t] - lp[lo] >= thr[lo]: piv.append((lo, t, -1)); d = 1; b = lo; hi = lo + int(np.argmax(lp[lo:t + 1]))
        leg[t] = d; ext[t] = hi if d == 1 else lo; beg[t] = b
    return piv, leg, ext, beg
