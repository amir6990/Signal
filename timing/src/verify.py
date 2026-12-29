"""Second look, written separately: (1) nothing uses the future, (2) R5 recomputed with a plain loop, (3) M12 recomputed with another solver and another bootstrap."""
import json, pickle, math, numpy as np, pandas as pd, tdata, windows as W, feats, f1, f2, f3
A, F, tr = pickle.load(open('/tmp/feat.pkl', 'rb')); o = {}
# 1. truncation: rebuild swings, vol and price features on data cut at t; the last row must equal row t of the full run
raw = tdata.load_all(); bad = 0; tot = 0; rng = np.random.default_rng(0)
def vp(a):
    n, lp, r, sig = a.n, a.lp, a.r, a.sig; sd = lambda w: feats.roll(r, w, 'std'); ext = lp[np.clip(a.ext1, 0, None)]; retr = np.abs(lp - ext) / a.thr1; hi, lo = feats.roll(lp, 55, 'max'), feats.roll(lp, 55, 'min')
    return np.c_[np.log(sd(5) / sig + .05), np.log(sd(20) / sig + .05), np.log(sd(60) / sig + .05), *[feats.mom(lp, w) / (sig * math.sqrt(w)) for w in (5, 20, 60, 250)], (lp - np.log(feats.roll(a.p, 200))) / a.thr1, (lp - lo) / (hi - lo + 1e-9), a.leg1, retr, retr * a.leg1, feats.rsi(r)]
for k in A:
    full = np.c_[F[k]['vol'].values, F[k]['price'].values]; sm = W.sky and None
    for t in rng.integers(A[k].t0 + 300, A[k].n - 1, 12):
        b = W.Asset(k, pd.Series(A[k].p[:t + 1], A[k].idx[:t + 1]), A[k].pool); d = np.nanmax(np.abs(vp(b)[-1] - full[t])); tot += 1; bad += d > 1e-8
        c1, c2 = W.centres(b, []), W.centres(A[k], []); day = A[k].day[t]
        for m in ('T1', 'T3', 'T5'): x = {c for c, vf, vt, _ in c1[m] if vf <= day <= vt}; y = {c for c, vf, vt, _ in c2[m] if vf <= day <= vt}; tot += 1; bad += x != y
o['causality'] = dict(checks=int(tot), differences=int(bad))
# 2. R5 by hand
D = json.load(open(f1.OUT + '/f3.json'))['asset']; o['R5'] = {}
for k in f1.IR:
    p = list(raw[k]['close'].values); s = A[k].t0 + 752; pos = 0; sig = []
    for t in range(len(p)):
        if t >= 55 and p[t] > max(p[t - 55:t]): pos = 1
        elif t >= 20 and p[t] < min(p[t - 20:t]): pos = 0
        sig.append(pos)
    eq = 1.0; hold = []; ret = []; cost = 0.0; prev = sig[s - 2]
    for t in range(s, len(p)): h = sig[t - 2]; r = p[t] / p[t - 1] - 1; c = f3.COST[k] / 2 * abs(h - prev); eq *= 1 + h * r - c; cost += c; hold.append(h); ret.append(r); prev = h
    m = sum(h * r for h, r in zip(hold, ret)) / len(ret) - (sum(hold) / len(hold)) * (sum(ret) / len(ret)) - cost / len(ret); yrs = (A[k].day[-1] - A[k].day[s]) / 365.25; per = (len(p) - s) / yrs
    o['R5'][k] = dict(net_gain_y=m * per, main=D[f'{k}|R5']['net_gain_y'], ann=eq ** (per / len(ret)) - 1, main_ann=D[f'{k}|R5']['ann'])
# 3. M12, statsmodels-free Newton ridge logistic; stationary bootstrap
def fit(X, y, lam=10.0):
    X1 = np.c_[np.ones(len(X)), X]; w = np.zeros(X1.shape[1]); Lm = np.r_[0, np.full(X.shape[1], lam)]
    for _ in range(25):
        q = 1 / (1 + np.exp(-X1 @ w)); g = X1.T @ (q - y) + Lm * w; H = (X1 * (q * (1 - q))[:, None]).T @ X1 + np.diag(Lm); d = np.linalg.solve(H, g); w -= d
        if np.abs(d).max() < 1e-8: break
    return w
def statboot(x, L=60, B=20000, seed=9):
    rng = np.random.default_rng(seed); n = len(x); z = x - x.mean(); c = 0
    for b in range(0, B, 500):
        st = rng.random((500, n)) < 1 / L; st[:, 0] = True; j = np.where(st, rng.integers(0, n, (500, n)), 0); g = np.maximum.accumulate(np.where(st, np.arange(n), 0), 1); idx = (np.take_along_axis(j, g, 1) + np.arange(n) - g) % n; c += (z[idx].mean(1) >= x.mean()).sum()
    return (1 + c) / (B + 1)
o['M12'] = {}
for pool, keys in (('iran', f1.IR), ('world', f1.GL)):
    out, Y, B = pickle.load(open(f'/tmp/f2_{pool}_20.pkl', 'rb')); Pm = out[('turn', 'M12')]; P2 = {k: np.full(A[k].n, np.nan) for k in keys}; first = min(A[k].day[A[k].t0 + 750] for k in keys)
    for c in range(first, max(A[k].day[-1] for k in keys) + 1, 84):
        Xs, ys, T = [], [], {}
        for k in keys:
            d = A[k].day; i, j = np.searchsorted(d, (c, c + 84)); t0 = A[k].t0; e = i - 20
            if e - t0 < 250: continue
            X = np.c_[F[k]['vol'].values, F[k]['price'].values]; y = Y[k]['turn']; mu, sd = np.nanmean(X[t0:e], 0), np.nanstd(X[t0:e], 0); Z = np.clip(np.nan_to_num((X - mu) / sd), -4, 4); g = np.where(np.isfinite(y[t0:e]))[0] + t0; Xs.append(Z[g]); ys.append(y[g]); T[k] = (max(i, t0 + 750), j, Z)
        if Xs:
            w = fit(np.vstack(Xs), np.concatenate(ys))
            for k, (i, j, Z) in T.items():
                if j > i: P2[k][i:j] = 1 / (1 + np.exp(-(w[0] + Z[i:j] @ w[1:])))
    dd = f2.pooled_diff(A, keys, P2, {k: B[('turn', k)] for k in keys}, Y, 'turn'); o['M12'][pool] = dict(max_gap=float(max(np.nanmax(np.abs(P2[k] - Pm[k])) for k in keys)), p={L: statboot(dd.values, L, 6000) for L in (40, 60, 120)}, mean=float(dd.mean()))
json.dump(o, open(f1.OUT + '/verify.json', 'w'), indent=0, default=float); print(json.dumps(o, indent=0, default=float))
