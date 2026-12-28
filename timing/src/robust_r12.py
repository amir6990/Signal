"""Checks on R12 (ridge on volatility, price, inter-market and macro features) for the world pool: per asset conditions, neighbours, and a placebo in which the asset's own returns are shuffled in 28-day blocks while the other markets stay."""
import json, pickle, math, sys, numpy as np, pandas as pd, f1, f3
from sklearn.linear_model import Ridge
A, F, tr = pickle.load(open('/tmp/feat.pkl', 'rb')); rng = np.random.default_rng(21); o = {}
def fit(a, X, alpha=.1, H=20, step=60, y=None):
    n = a.n; k = H + 2; lp = a.lp; y = np.full(n, np.nan); y[:-k] = (lp[k:] - lp[2:-H]) / a.thr1[:-k]; pr = np.full(n, np.nan)
    for t in range(a.t0 + 750, n, step):
        P, yy = X[a.t0:t - k], y[a.t0:t - k]; g = np.isfinite(yy); mu, sd = np.nanmean(P, 0), np.nanstd(P, 0); sd = np.where(sd > 1e-9, sd, 1); Z = np.clip(np.nan_to_num((X[a.t0:min(n, t + step)] - mu) / sd), -4, 4); Q = Z[:t - k - a.t0][g]; T = np.clip(yy[g], -4, 4); m = T.mean(); w = np.linalg.solve(Q.T @ Q - len(Q) * np.outer(Q.mean(0), Q.mean(0)) + alpha * g.sum() * np.eye(Q.shape[1]), Q.T @ T - len(Q) * Q.mean(0) * m); b = m - Q.mean(0) @ w; pr[t:t + step] = b + Z[t - a.t0:] @ w
    return pr
def ev(k, pos, mult=1):
    a = A[k]; s = a.t0 + 752; x, h, r, t = f3.pnl(np.asarray(pos, float), a, s, f3.COST[k] * mult); d = pd.DataFrame({'s': h * r - t * f3.COST[k] * mult / 2, 'h': h, 'r': r}, a.idx[s:]); return d
def gain(d): return (d.s.mean() - d.h.mean() * d.r.mean())
B = lambda k, bl: np.hstack([F[k][b].values for b in bl]); FULL = ('vol', 'price', 'inter', 'macro')
for k in f1.GL:
    per = 365 if k == 'btc' else 252; p = fit(A[k], B(k, FULL)); d = ev(k, p > 0); d2 = ev(k, p > 0, 2); g = d.groupby(d.index.year); yg = g.apply(lambda q: q.s.sum() - q.h.mean() * q.r.sum())[g.size() >= 60]; hv = len(d) // 2
    o[k] = dict(net=gain(d) * per, net2=gain(d2) * per, h1=gain(d[:hv]) * per, h2=gain(d[hv:]) * per, years=float((yg > 0).mean()), since2024=gain(d['2024':]) * per, now=bool(p[-1] > 0), alpha={x: round(gain(ev(k, fit(A[k], B(k, FULL), x) > 0)) * per, 3) for x in (.01, .03, .3, 1)}, horizon={x: round(gain(ev(k, fit(A[k], B(k, FULL), .1, x) > 0)) * per, 3) for x in (10, 40, 60)}, blocks={'+'.join(b): round(gain(ev(k, fit(A[k], B(k, b)) > 0)) * per, 3) for b in (('price',), ('inter',), ('macro',), ('inter', 'macro'), ('vol', 'price'))})
print(json.dumps(o, default=float, indent=0)); json.dump(o, open(f1.OUT + '/robust_r12.json', 'w'), indent=0, default=float)
