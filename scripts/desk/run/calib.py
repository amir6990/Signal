"""calib.py: turn the queue-model scores into calibrated probabilities, out of sample (research only).
For each Gregorian year Y >= 2010, a 1-D logistic map (on the logit of the raw score) is fitted on all not-locked liquid-or-eligible
rows dated before Y minus 6 sessions, then applied to year Y. Reliability: predicted bins vs observed frequency, by era.
Usage: python3 -I calib.py panel.npz scores.npz out.npz out.json"""
import sys, json, numpy as np
Z = np.load(sys.argv[1], allow_pickle=True); S = np.load(sys.argv[2]); dates = Z['dates']; T = len(dates)
cand = S['cand']; yr = dates // 10000
def lg(p): p = np.clip(p, 1e-4, 1 - 1e-4); return np.log(p / (1 - p))
def fit(x, y):
    a, b = 1.0, 0.0
    for _ in range(50):
        z = a * x + b; p = 1 / (1 + np.exp(-z)); w = p * (1 - p) + 1e-9
        g = np.array([np.sum((p - y) * x), np.sum(p - y)]); Hm = np.array([[np.sum(w * x * x), np.sum(w * x)], [np.sum(w * x), np.sum(w)]])
        st = np.linalg.solve(Hm + 1e-6 * np.eye(2), g); a -= st[0]; b -= st[1]
        if np.abs(st).max() < 1e-6: break
    return a, b
out = {}; rep = {}; rng = np.random.default_rng(3)
for raw, yk, ok in (('pdn5', 'Yd5', 'cdn5'), ('pdn1', 'Yd1', 'cdn1'), ('pup5', 'Yu5', 'cup5'), ('pup1', 'Yu1', 'cup1')):
    P = S[raw]; Y = S[yk]; Cc = np.full(P.shape, np.nan, np.float32)
    m = np.isfinite(P) & cand; ti, ji = np.where(m); x = lg(P[ti, ji]); y = Y[ti, ji].astype(float); valid = ti < T - 6
    for Yr in range(2010, int(yr[-1]) + 1):
        start = int(np.searchsorted(dates, Yr * 10000 + 101)); tr_ = valid & (ti < start - 6); ap = (yr[ti] == Yr)
        if tr_.sum() < 1000 or not ap.any(): continue
        idx = np.where(tr_)[0]
        if len(idx) > 400000: idx = rng.choice(idx, 400000, replace=False)
        a, b = fit(x[idx], y[idx]); Cc[ti[ap], ji[ap]] = 1 / (1 + np.exp(-(a * x[ap] + b)))
    out[ok] = Cc
    cp = Cc[ti, ji]; f = np.isfinite(cp) & valid; bins = [0, .02, .05, .1, .2, .3, .5, .7, 1.01]
    tab = {}
    for era, lo_, hi_ in (('2010-1399', 20100101, 20210321), ('1400+', 20210321, 99999999), ('last12m', 20251208, 99999999)):
        ee = f & (dates[ti] >= lo_) & (dates[ti] < hi_); rows = []
        for a_, b_ in zip(bins[:-1], bins[1:]):
            mm = ee & (cp >= a_) & (cp < b_)
            if mm.sum(): rows.append([a_, b_, int(mm.sum()), round(float(cp[mm].mean()), 4), round(float(y[mm].mean()), 4)])
        # top-1% precision and base rate per day
        tab[era] = {'bins[lo,hi,n,pred,obs]': rows, 'base_rate': round(float(y[ee].mean()), 4), 'brier': round(float(np.mean((cp[ee] - y[ee]) ** 2)), 5)}
    rep[ok] = tab; print(ok, json.dumps(tab['1400+']), flush=True)
np.savez_compressed(sys.argv[3], **out); json.dump(rep, open(sys.argv[4], 'w'), indent=1)
