"""The late-entry test (scripts/market/engine/desk/entrywin.py) against plain loops on random made-up prices, and its chance test on
series with and without an effect. Usage: python3 tests/desk/test_entrywin.py"""
import os, sys, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'scripts', 'market', 'engine', 'desk'))
import entrywin as W
rng = np.random.default_rng(1); T, N = 330, 60; n = 0
def ok(c, m):
    global n
    assert c, m; n += 1; print('PASS', m)
tr = rng.random((T, N)) > 0.05; ret = np.where(tr, rng.normal(0, 0.02, (T, N)), 0); TR = np.cumprod(1 + ret, 0); UQ = tr & (rng.random((T, N)) < 0.1); DQ = tr & ~UQ & (rng.random((T, N)) < 0.1)
P = np.where(rng.random((T, N)) < 0.9, rng.random((T, N)) * 0.45, np.nan); P[rng.random((T, N)) < 0.7] = 0.05; liq = rng.random((T, N)) < 0.9; lim = np.full((T, N), 0.03)
R = W.per_day(P, tr, UQ, DQ, TR, liq, lim, (1, 2, 4)); sig = lambda t, j: np.isfinite(P[t, j]) and P[t, j] >= 0.2 and liq[t, j]
def sell(j, k):
    while k < T - 1 and (not tr[k, j] or DQ[k, j]): k += 1
    return k
bad = 0; cmp = 0
for d in (1, 2, 4):
    for ex in 'AB':
        for t in range(260, T - 1):
            e = t + d; k = t + 11 if ex == 'A' else e + 10; day = {}; bench = []
            if k <= T - 1:
                for j in range(N):
                    if not tr[e, j] or UQ[e, j]: continue
                    r = TR[sell(j, k), j] / TR[e, j] - 1 - 0.0125
                    if liq[e - 1, j] and not any(sig(s, j) for s in range(e - 10, e)): bench.append(r)
                    if not sig(t, j): continue
                    mv = TR[e, j] / TR[t, j] - 1; b = 'hi' if P[t, j] >= 0.3 else 'lo'
                    for li, y in (('none', True), ('top', mv <= 0.03), ('range', abs(mv) <= 0.03), ('close', mv <= 0)):
                        for se in ('all', 'dropped'):
                            if y and (se == 'all' or not any(sig(s, j) for s in range(t + 1, e))): day.setdefault((se, b, li), []).append(r)
            for se in W.SETS:
                for b in W.BANDS:
                    for li in W.LIMITS:
                        a, x = R[se, b, ex, li, d][0][t], R[se, b, ex, li, d][1][t]; v = day.get((se, b, li)); cmp += 1
                        want = np.mean(v) if v else np.nan; wx = want - (np.mean(bench) if len(bench) >= 20 else np.nan)
                        bad += not (np.isclose(a, want, equal_nan=True) and np.isclose(x, wx, equal_nan=True))
ok(bad == 0, f'{cmp} daily means equal the plain loops: queues, untraded days, exits, price limits, names listed again')
X = rng.normal(0, 1, (900, 40)); X[:, 0] += 0.25; X[rng.random(X.shape) < 0.3] = np.nan; m, sd, B = W.boot_t(X); p = [(1 + (B.max(1) >= v).sum()) / (len(B) + 1) for v in m / sd]
ok(p[0] < 0.01 and min(p[1:]) > 0.05, 'the corrected chance test finds the one real effect among 40 and none of the others')
fake = dict(asOf=1, tests=2, cost=0.0125, alpha=0.05, window={'a': 1, 'b': 3}, rows=[dict(set=s, limit='none', exit='B', band='hi', d=d, y1400=dict(n=3, day=.1, exc=.1, hit=.5), m12=dict(exc=None), p=.1, pExc=.01, pExcFam=.2, ok=False) for s in W.SETS for d in (1, 2, 9)])
s = W.summary(fake); ok(s['window'] == 1 and [(r['d'], r['p']) for r in s['rows']] == [(1, .01), (2, .2)], 'the published summary takes the shortest window and only the rows the page shows')
print(f'{n} checks passed')
