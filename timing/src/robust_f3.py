"""Checks on the one direction rule that passed (R5, Donchian 55/20): joint-shuffle null, lag, neighbours, regimes, replication."""
import json, pickle, numpy as np, pandas as pd, f1, f3, tdata, windows as W, feats
A, F, tr = pickle.load(open('/tmp/feat.pkl', 'rb')); rng = np.random.default_rng(8); keys = f1.IR; o = {}
def don(p, n=55, m=20): P = pd.Series(p); return f3.state((P > P.shift(1).rolling(n).max()).values, (P < P.shift(1).rolling(m).min()).values)
def gain(p, r, s, n=55, m=20, lag=2, cost=0.0):
    h = np.r_[np.zeros(lag), don(p, n, m)[:-lag]][s:]; t = np.abs(np.diff(np.r_[h[0], h])); return (h * r[s:]).mean() - h.mean() * r[s:].mean() - (t * cost / 2).mean()
R = {k: np.nan_to_num(np.expm1(A[k].r)) for k in keys}; S = {k: A[k].t0 + 752 for k in keys}; sd = {k: R[k][S[k]:].std() for k in keys}
obs = np.mean([gain(A[k].p, R[k], S[k]) / sd[k] for k in keys]); allday = np.unique(np.concatenate([A[k].day for k in keys])); c = 0; N = 1500; z = []
for _ in range(N):
    key = dict(zip(allday, rng.random(len(allday)))); g = []
    for k in keys:
        a = A[k]; q = np.argsort([key[d] for d in a.day[1:]]); r = a.r[1:][q]; p = np.exp(np.r_[0, np.cumsum(r)]); x = np.r_[0, np.expm1(r)]; g.append(gain(p, x, S[k]) / x[S[k]:].std())
    z.append(np.mean(g))
o['joint_shuffle_p'] = float((1 + (np.array(z) >= obs).sum()) / (N + 1)); o['obs'] = float(obs)
o['lag'] = {k: {l - 1: round(gain(A[k].p, R[k], S[k], lag=l, cost=f3.COST[k]) * 250, 3) for l in (2, 3, 4, 6)} for k in keys}
o['params'] = {k: {f'{n}/{m}': round(gain(A[k].p, R[k], S[k], n, m, cost=f3.COST[k]) * 250, 3) for n, m in ((20, 10), (40, 15), (55, 20), (70, 30), (100, 50))} for k in keys}
def regimes(a, F_):
    n = a.n; r120 = feats.mom(a.lp, 120) / (a.sig * np.sqrt(120)); q = pd.Series(a.r).rolling(20, min_periods=10).std().values / a.sig; g = {'صعودی': r120 > .5, 'نزولی': r120 < -.5, 'رنج': np.abs(r120) <= .5, 'بحران نوسان': q >= 1.5, 'آرام یا کنترل‌شده': q <= .5}
    if a.pool == 'iran': g['تورم بالای ۴۰'] = F_['macro'].yoy.values >= 40; g['تورم زیر ۴۰'] = F_['macro'].yoy.values < 40
    return g
o['regime'] = {}
for k in keys:
    a = A[k]; h = np.r_[0, 0, don(a.p)[:-2]]; s = S[k]; o['regime'][k] = {}
    for g, m in regimes(a, F[k]).items():
        m = np.r_[False, m[:-1]]; m[:s] = False
        if m.sum() > 60: o['regime'][k][g] = [round(float((h[m] * R[k][m]).mean() - h[m].mean() * R[k][m].mean()) * 250, 3), int(m.sum())]
raw = tdata.load_all(); rep = f1.load(['melt', 'half', 'quarter', 'usdt', 'eur', 'aed', 'silver', 'eth'], raw)
feats.internals(); ew = pd.read_pickle('/tmp/ewraw.pkl').ew; ew = ew['2008-12-05':]; ews = np.exp(np.log1p(ew).cumsum()); rep['eqw_daily'] = W.Asset('eqw_daily', tdata.clean(ews), 'iran'); L = rng.integers(60, 6000, 1000); o['replication'] = {}
for k, a in rep.items():
    s = min(a.t0 + 252, a.n - 300) if k == 'usdt' else a.t0 + 752; r = np.nan_to_num(np.expm1(a.r)); h = np.r_[0, 0, don(a.p)[:-2]][s:]; rr = r[s:]; n = len(rr); cc = np.fft.irfft(np.conj(np.fft.rfft(h)) * np.fft.rfft(rr), n) / n; m = h.mean() * rr.mean(); g = (h * rr).mean() - m
    o['replication'][k] = dict(gross_y=round(g * 250, 3), p=round(float((1 + (cc[60 + L % (n - 120)] - m >= g).sum()) / 1001), 4), n=n, start=str(a.idx[s].date()))
json.dump(o, open(f1.OUT + '/robust_f3.json', 'w'), indent=0, ensure_ascii=False, default=float); print(json.dumps(o, ensure_ascii=False, indent=0, default=float))
