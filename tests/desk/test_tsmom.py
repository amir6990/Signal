"""tsmom.py on made-up prices: the risk-free account, no look-ahead, volatility, and that a real trend is found and pure noise is not. python3 tests/desk/test_tsmom.py"""
import os, sys, json, tempfile, importlib.util as iu, datetime as dt, numpy as np
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'scripts', 'market', 'engine', 'desk')
s = iu.spec_from_file_location('tsmom', os.path.join(R, 'tsmom.py')); X = iu.module_from_spec(s); s.loader.exec_module(X)
d0 = dt.date(2009, 1, 3); D = np.array([int((d0 + dt.timedelta(i)).strftime('%Y%m%d')) for i in range(0, 6500) if (d0 + dt.timedelta(i)).weekday() not in (3, 4)]); T, N = len(D), 60
def make(trend, seed=3):
    g = np.random.default_rng(seed); e = g.standard_normal((T, N)) * .015; m = np.zeros((T, N)); s = np.zeros(N)
    for t in range(T):
        s = np.where(g.random(N) < 1 / 400, g.choice([-1, 1], N), s) if t else g.choice([-1.0, 1.0], N); m[t] = s * trend
    r = e + m + .0007; tr = np.ones((T, N), bool); f = tempfile.mkdtemp(); p, q = f + '/p.npz', f + '/s.npz'; z = np.zeros((T, N), bool); L = np.ones((T, N), bool); L[:250] = False
    np.savez(p, dates=D, codes=np.array([str(i) for i in range(N)]), meta=np.zeros((N, 3), str), ret=r.astype(np.float32), close=z + 1., hi=z + 1.01, lo=z + .99); np.savez(q, liq=L, UQ=z, DQ=z, limU=z + 9., limD=z + 9.); return p, q
n = 0
def ok(c, m):
    global n; n += 1; print(('ok   ' if c else 'FAIL ') + m); assert c, m
rf = X.rf_index([20110321, 20120320]); ok(abs(rf[1] - (1 + .125 * 365 / 365)) < 1e-9, 'one year at 12.5% simple')
ok([X.rate(x) for x in (20100101, 20140623, 20140624, 20230129, 20230130, 20261228)] == [11.94, 20.0, 22.0, 16.0, 20.5, 20.5], 'the rate changes on its own day')
p, q = make(.004); P = X.load(p, q); r1 = X.rf_index(P['d']); a = X.signal(P, r1, 12); V = X.ewvol(P['TR'], P['tr'])
t = 2000; b = X.back(P['d'], 12)[t]; ok(X.day(P['d'][t]) - X.day(P['d'][b]) >= 365 and X.day(P['d'][t]) - X.day(P['d'][b + 1]) < 366, '12 months back by the calendar')
ok(np.allclose(a[t], P['TR'][t] / P['TR'][b] - r1[t] / r1[b]), 'signal = own 12-month return less the risk-free account')
P2 = {k: (v[:t + 1] if k in ('d', 'tr', 'TR', 'liq', 'UQ', 'DQ') else v) for k, v in P.items()}; ok(np.allclose(X.signal(P2, r1[:t + 1], 12)[t], a[t]) and np.allclose(X.ewvol(P2['TR'], P2['tr'])[t], V[t]), 'nothing later than the close is used')
ok(abs(np.nanmean(V[1000:]) / (.0155 * 240 ** .5) - 1) < .1, 'volatility on the right scale')
L = a > 0; W = X.weight(V); Q = X.lists_ret(P, L, W, r1, 20, t0=t, d=1); e, x = t + 1, t + 21; i = L[t] & P['liq'][t]; w = W[t][i]; h = ((P['TR'][x][i] / P['TR'][e][i] - 1 - X.COST) * w).sum() / w.sum(); ok(abs(Q[0, t] - h) < 1e-12, 'bought at the next close, sold 20 sessions later, 1/σ weights, after cost')
m = X.adv(X.lists_ret(P, L, W, r1, 20, t0=600)); ok(np.nanmean(m) > .02, 'a real trend is found (%.3f)' % np.nanmean(m))
p, q = make(0.0); P = X.load(p, q); a0 = X.signal(P, r1, 12); m = X.adv(X.lists_ret(P, a0 > 0, W, r1, 20, t0=600)); ok(abs(np.nanmean(m)) < .006, 'none in noise (%.4f)' % np.nanmean(m))
u = np.concatenate([np.full(k, v) for k, v in ((900, .003), (420, -.003), (700, .002), (1100, -.002), (600, .004), (500, -.003), (900, .003))])[:T]; w = np.exp(np.cumsum(u + np.random.default_rng(4).standard_normal(len(u)) * .005)); rows = [[int(D[i]), float(w[i])] for i in range(len(w))]; o = X.one(rows, .02); r = X.assess([o], .02); ok(r['rule']['exc'] > r['hold']['exc'] and r['rule']['dd'] > r['hold']['dd'] and r['p'] < .1, 'one series: the rule avoids the long falls (p %.3f; with a handful of turns one series alone cannot give much less)' % r['p'])
y = o['b'] ; h = o['h']; k = len(y); real = (y * h).sum(); br = [(y * np.roll(h, j)).sum() for j in range(20, k - 19)]; ok(abs(r['p'] - (1 + sum(v >= real - 1e-12 for v in br)) / (len(br) + 1)) < 2 / k, 'the chance by shifts equals the plain loop')
g = np.random.default_rng(1); rows = [[int(D[i]), v] for i, v in enumerate(np.exp(np.cumsum(g.standard_normal(T) * .01 + .0006)))]; r = X.assess([X.one(rows, .02)], .02); ok(.02 < r['p'], 'one series of noise is not called timing (p %.2f)' % r['p'])
o = X.one(rows, .0); hh = o['h']; k = np.where(np.diff(hh) > 0)[0]; dd = list(D); ok(all(dd[dd.index(o['d'][i + 1]) - 2] // 100 != dd[dd.index(o['d'][i + 1]) - 1] // 100 for i in k[:10]), 'held from the close after the month end')
print(n, 'checks passed')
