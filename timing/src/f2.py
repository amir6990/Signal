"""F2: probability of a fall, a jump and a swing reversal within h sessions. PROTOCOL.md section 4."""
import numpy as np, pandas as pd, warnings, math
from sklearn.linear_model import LogisticRegression
warnings.filterwarnings('ignore')
START, STEP = 750, 60
SHARED = {'M1': ['vol'], 'M2': ['price'], 'M3': ['age'], 'M4': ['hmm'], 'M7': ['season'], 'M8': ['gann'], 'M9': ['astro'], 'M10': ['spec'], 'M12': ['vol', 'price'],
          'M12+M3': ['vol', 'price', 'age'], 'M12+M7': ['vol', 'price', 'season'], 'M12+M8': ['vol', 'price', 'gann'], 'M12+M9': ['vol', 'price', 'astro'], 'M12+M10': ['vol', 'price', 'spec']}
OWN = {'M5': ['inter'], 'M6': ['macro'], 'M11': ['flow']}
EV = ('down', 'up', 'turn')

def labels(a, h):
    n, lp = a.n, a.lp; x = a.sig * math.sqrt(h); fut = np.lib.stride_tricks.sliding_window_view(np.r_[lp, np.full(h, np.nan)], h + 1)[:n]   # rows t: lp[t..t+h]
    ok = np.arange(n) + h < n; mn, mx = fut[:, 1:].min(1), fut[:, 1:].max(1); y = {'down': (mn <= lp - x).astype(float), 'up': (mx >= lp + x).astype(float)}
    nxt = np.full(n, 10 ** 9); cur = 10 ** 9; conf = {c for _, c, _ in a.piv1}
    for t in range(n - 1, -1, -1): nxt[t] = cur; cur = t if t in conf else cur
    y['turn'] = (nxt - np.arange(n) <= h).astype(float); bad = ~ok | ~np.isfinite(x) | (a.leg1 == 0)
    for k in y: y[k][bad] = np.nan
    return y
def design(F, blocks): return np.hstack([F[b].values for b in blocks])

def base(y, start, h):
    """expanding frequency; label t is only known at t+h"""
    v = np.nan_to_num(y); m = np.isfinite(y); cs, cm = np.cumsum(v), np.cumsum(m); p = np.full(len(y), np.nan)
    for t in range(start, len(y)): p[t] = (cs[t - h] + .5) / (cm[t - h] + 1)
    return np.clip(p, .01, .99)

def walk(panel, h, live=False):
    """panel: list of (X, y, day array, t0). Pooled ridge logistic, expanding, refit on a common calendar every ~60 sessions, purged by h sessions."""
    P = [np.full(len(y), np.nan) for _, y, _, _ in panel]; first = min(d[t0 + START] for _, _, d, t0 in panel if t0 + START < len(d)); last = max(d[-1] for _, _, d, _ in panel); cuts = np.arange(first, last + 1, 84)
    for c in cuts:
        Xs, Ys, te = [], [], []
        for X, y, d, t0 in panel:
            i = np.searchsorted(d, c); j = np.searchsorted(d, c + 84); e = i - h
            if e - t0 < 250: te.append(None); continue
            A, yy = X[t0:e], y[t0:e]; g = np.isfinite(yy); mu = np.nanmean(np.where(np.isfinite(A), A, np.nan), 0); sd = np.nanstd(np.where(np.isfinite(A), A, np.nan), 0); mu, sd = np.nan_to_num(mu), np.where(np.nan_to_num(sd) > 1e-9, sd, 1)
            f = lambda Q, mu=mu, sd=sd: np.clip(np.nan_to_num((Q - mu) / sd), -4, 4); Xs.append(f(A[g])); Ys.append(yy[g]); te.append((max(i, t0 + START), j, f))
        if not Xs: continue
        X, Y = np.vstack(Xs), np.concatenate(Ys)
        if Y.min() == Y.max(): continue
        m = LogisticRegression(C=0.1, max_iter=500, tol=1e-6).fit(X, Y)
        for q, t in enumerate(te):
            if t and t[1] > t[0]: P[q][t[0]:t[1]] = m.predict_proba(t[2](panel[q][0][t[0]:t[1]]))[:, 1]
    return P

def run(A, F, keys, h=20, models=None):
    """-> dict (event, model) -> {key: p}, labels, base"""
    Y = {k: labels(A[k], h) for k in keys}; out = {}; B = {(e, k): base(Y[k][e], A[k].t0 + START, h) for e in EV for k in keys}
    for e in EV:
        for m, bl in SHARED.items():
            if models and m not in models: continue
            r = walk([(design(F[k], bl), Y[k][e], A[k].day, A[k].t0) for k in keys], h); out[(e, m)] = dict(zip(keys, r))
        for m, bl in OWN.items():
            if models and m not in models: continue
            ks = [k for k in keys if bl[0] in F[k]]
            if ks: out[(e, m)] = {k: walk([(design(F[k], bl), Y[k][e], A[k].day, A[k].t0)], h)[0] for k in ks}
    return out, Y, B

def diff(p, q, y): return (q - y) ** 2 - (p - y) ** 2           # >0 : p better than q
def pooled_diff(A, keys, P, Q, Y, e):
    s = [pd.Series(diff(P[k], Q[k], Y[k][e]), A[k].idx) for k in keys if k in P]; return pd.concat(s, axis=1).mean(1).dropna()
def boot(d, block=60, B=2000, seed=0):
    """one-sided p that mean(d) <= 0, moving blocks, centred"""
    x = np.asarray(d); n = len(x); rng = np.random.default_rng(seed); c = np.r_[0, np.cumsum(x - x.mean())]; nb = int(np.ceil(n / block)); j = rng.integers(0, n - block + 1, (B, nb)); s = (c[j + block] - c[j]).sum(1) / (nb * block)
    return float((1 + (s >= x.mean()).sum()) / (B + 1))
