"""tsmom_lists.py: the weekly model's lists (gbmPF, 20 sessions, as in medium.py) and the same model with the 12-month excess return and its volatility-scaled
value as extra inputs (gbmPFT), for test 3c of docs/TIME_SERIES_MOMENTUM.md. Needs pandas. The boosting is a plain numpy version of the model's settings (150 trees, depth 3, rate 0.05, leaves of 500, 255 bins), so that nothing has to be installed or sent anywhere.
Usage: python3 -I tsmom_lists.py panel.npz scores.npz flows.npz out.npz [gbmPF|gbmPFT]"""
import sys, os, importlib.util as iu, numpy as np
s = iu.spec_from_file_location('tsmom', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tsmom.py')); T_ = iu.module_from_spec(s); s.loader.exec_module(T_); M = T_.M
panel, scores, flows, out = sys.argv[1:5]; n = len(np.load(scores)['liq']); WHICH = sys.argv[5:] or ['gbmPF', 'gbmPFT']
Z = np.load(panel, allow_pickle=True)
if len(Z['dates']) != n: panel = out + '.panel.npz'; np.savez(panel, **{k: Z[k][:n] if k not in ('codes', 'meta') else Z[k] for k in Z.files})
class Boost:
    def __init__(s, X, y, trees=150, depth=3, rate=0.05, leaf=500, bins=255):
        n, F = X.shape; s.E = []; s.F = F; q = np.random.default_rng(1).choice(n, min(n, 200000), replace=False)
        for j in range(F): a = X[q, j]; a = np.unique(a[np.isfinite(a)]); s.E.append((a[:-1] + a[1:]) / 2 if len(a) <= bins else np.unique(np.quantile(X[q, j][np.isfinite(X[q, j])], np.arange(1, bins) / bins)))
        B = s.bin(X); off = (np.arange(F) * 256).astype(np.int32); K = B.astype(np.int32) + off; s.base = float(y.mean()); p = np.full(n, s.base); s.T = []
        def hist(r, g): k = K[r].ravel(); return np.bincount(k, np.repeat(g[r], F), F * 256).reshape(F, 256), np.bincount(k, minlength=F * 256).reshape(F, 256)
        def best(h, c):
            G, C = h[0].sum(), c[0].sum(); o = (1e-12, None)
            for left in (0, 1):   # missing values (bin 0) go right or left, as the better split says
                a, b = h.copy(), c.copy()
                if not left: a[:, 0] = 0; b[:, 0] = 0
                l, m = np.cumsum(a, 1)[:, :-1], np.cumsum(b, 1)[:, :-1]; r, w = G - l, C - m; ok = (m >= leaf) & (w >= leaf); g = np.where(ok, l * l / np.maximum(m, 1) + r * r / np.maximum(w, 1) - G * G / C, -1); i = int(g.argmax())
                if g.flat[i] > o[0]: o = (g.flat[i], (i // 255, i % 255, left))
            return o[1]
        for _ in range(trees):
            g = y - p
            def grow(r, h, c, dp):
                sp = best(h, c) if dp and len(r) >= 2 * leaf else None
                if sp is None: v = rate * h[0].sum() / c[0].sum(); p[r] += v; return v
                j, b, left = sp; z = B[r, j]; m = (z <= b) if left else (z <= b) & (z > 0); a, d = r[m], r[~m]
                if dp > 1:   # the smaller side is counted, the other is the difference
                    if len(a) < len(d): ha, ca = hist(a, g); hd, cd = h - ha, c - ca
                    else: hd, cd = hist(d, g); ha, ca = h - hd, c - cd
                else: f = lambda q: (np.full((1, 1), g[q].sum()), np.full((1, 1), len(q))); (ha, ca), (hd, cd) = f(a), f(d)
                return j, b, left, grow(a, ha, ca, dp - 1), grow(d, hd, cd, dp - 1)
            r = np.arange(n); s.T.append(grow(r, *hist(r, g), depth))
    def bin(s, X):
        B = np.zeros(X.shape, np.uint8)
        for j, e in enumerate(s.E): f = np.isfinite(X[:, j]); B[f, j] = np.searchsorted(e, X[f, j]) + 1
        return B
    def predict(s, X):
        B = s.bin(X); o = np.full(len(B), s.base)
        def go(t, r):
            if not isinstance(t, tuple): o[r] += t; return
            j, b, left, x, y = t; z = B[r, j]; m = (z <= b) if left else (z <= b) & (z > 0); go(x, r[m]); go(y, r[~m])
        for t in s.T: go(t, np.arange(len(B)))
        return o
boost = Boost
if __name__ != '__main__': raise SystemExit
G = M.features(panel, scores, flows); P = T_.load(panel, scores); x = T_.signal(P, T_.rf_index(P['d']), 12); z = x / T_.ewvol(P['TR'], P['tr'])
def full(a): o = np.full((G['T'], G['N']), np.nan); o[P['keep']] = a; return np.where(G['tr'], o, np.nan)
def rank(a): return (G['D'](np.where(G['liq'], a, np.nan)).rank(axis=1, pct=True).to_numpy() - 0.5).astype(np.float32)
x, z = full(x), full(z); extra = [np.clip(x, -50, 50).astype(np.float32), np.clip(z, -50, 50).astype(np.float32), rank(x), rank(z), np.where(np.isfinite(x), (x > 0).astype(np.float32), np.nan).astype(np.float32)]
t0 = int(np.searchsorted(G['dates'], M.START)); y = M.target(G, 20); sc = {k: np.full((G['T'], G['N']), np.nan) for k in WHICH}
for nm, cols in (('gbmPF', G['PF']), ('gbmPFT', G['PF'] + extra)):
    if nm not in WHICH: continue
    for t in range(t0, G['T']):
        if (t - t0) % M.REFIT == 0: m = boost(*M.rows(G, cols, y, G['tf'], t, 20)); print(nm, G['dates'][t], flush=True)
        js = np.where(G['liq'][t])[0]
        if len(js): sc[nm][t, js] = m.predict(G['X'](cols, t, js))
np.savez_compressed(out, dates=G['dates'], **{k: M.top_share(v, G['liq']) for k, v in sc.items()})
