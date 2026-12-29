"""Amendment A3: how much of the 'turn' skill is plain geometry? First-passage probability of a driftless random walk with today's volatility."""
import json, pickle, math, numpy as np, pandas as pd, f1, f2, feats
def table(h=20, n=6000, seed=5):
    rng = np.random.default_rng(seed); U = np.linspace(0, 1, 21); V = np.exp(np.linspace(math.log(.15), math.log(4), 20)); T = math.sqrt(20); Z = rng.normal(size=(n, h)); Z = np.vstack([Z, -Z]); G = np.empty((21, 20))
    for j, v in enumerate(V):
        C = np.cumsum(Z * v, 1)
        for i, u in enumerate(U): p = C - u * T; M = np.maximum(np.maximum.accumulate(p, 1), 0); G[i, j] = ((M - p) >= T).any(1).mean()
    return U, np.log(V), G
def rw_prob(a, F, tab):
    from scipy.interpolate import RegularGridInterpolator as I
    U, V, G = tab; f = I((U, V), G, bounds_error=False, fill_value=None); u = np.clip(F['price']['retr'].values, 0, 1); s = pd.Series(a.r).rolling(20, min_periods=10).std().values / a.sig; ok = np.isfinite(s) & np.isfinite(u); p = np.full(a.n, np.nan); p[ok] = f(np.c_[u[ok], np.clip(np.log(np.maximum(s[ok], 1e-6)), V[0], V[-1])]); return np.clip(p, .01, .99)
if __name__ == '__main__':
    A, F, _ = pickle.load(open('/tmp/feat.pkl', 'rb')); tab = table(); res = {}; D = json.load(open(f1.OUT + '/f2.json'))['asset']
    for pool, keys in (('iran', f1.IR), ('world', f1.GL)):
        out, Y, B = pickle.load(open(f'/tmp/f2_{pool}_20.pkl', 'rb')); P = out[('turn', 'M12')]; RW = {k: np.where(np.isfinite(P[k]), rw_prob(A[k], F[k], tab), np.nan) for k in keys}; BB = {k: B[('turn', k)] for k in keys}
        for nm, X, Q in (('RW vs base', RW, BB), ('M12 vs RW', P, RW)):
            d = f2.pooled_diff(A, keys, X, Q, Y, 'turn'); hv = len(d) // 2; b = pd.concat([pd.Series((Q[k] - Y[k]['turn']) ** 2, A[k].idx) for k in keys], axis=1).mean(1).reindex(d.index).mean()
            res[f'{pool}|{nm}'] = dict(skill=d.mean() / b, p=f2.boot(d), h1=d[:hv].mean() / b, h2=d[hv:].mean() / b)
        for k in keys:
            y = Y[k]['turn']; ok = np.isfinite(y) & np.isfinite(P[k]); q = P[k][ok]; yy = y[ok]; bins = np.quantile(q, np.linspace(0, 1, 6)); g = np.clip(np.digitize(q, bins[1:-1]), 0, 4)
            res[k] = dict(**D[f'20|{k}|turn|M12|M0'], brier=float(np.mean((q - yy) ** 2)), brier_rw=float(np.mean((RW[k][ok] - yy) ** 2)), brier_base=float(np.mean((BB[k][ok] - yy) ** 2)), rel=[(round(float(q[g == i].mean()), 3), round(float(yy[g == i].mean()), 3), int((g == i).sum())) for i in range(5)], now=float(P[k][-1]), now_rw=float(rw_prob(A[k], F[k], tab)[-1]), now_base=float(BB[k][-1]))
    json.dump(res, open(f1.OUT + '/turn.json', 'w'), indent=0, default=float)
    for k, v in res.items(): print(k, {a: (round(b, 4) if isinstance(b, float) else b) for a, b in v.items()})
