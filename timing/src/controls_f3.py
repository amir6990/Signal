"""Size of the F3 test: the same rules on prices with no memory (daily returns shuffled)."""
import json, pickle, numpy as np, pandas as pd, f1, f3, windows as W, feats
A, F, tr = pickle.load(open('/tmp/feat.pkl', 'rb')); rng = np.random.default_rng(4); keys = f1.IR; L = rng.integers(60, 6000, 600); cnt = {'R1': [], 'R2': [], 'R3': [], 'R4': [], 'R5': []}
for rep in range(150):
    nul = {q: [] for q in cnt}; ob = {q: [] for q in cnt}
    for k in keys:
        a = A[k]; r = rng.permutation(np.nan_to_num(a.r[1:])); lp = np.r_[0, np.cumsum(r)]; p = np.exp(lp); s = a.t0 + 752; ma = lambda w: feats.roll(p, w); P = pd.Series(p)
        pos = {'R1': feats.mom(lp, 250) > 0, 'R2': feats.mom(lp, 60) > 0, 'R3': p > ma(200), 'R4': ma(50) > ma(200), 'R5': f3.state(p > P.shift(1).rolling(55).max().values, p < P.shift(1).rolling(20).min().values)}
        ret = np.expm1(np.r_[0, r])[s:]; n = len(ret); fr = np.fft.rfft(ret)
        for q in cnt:
            h = np.r_[0, 0, np.asarray(pos[q], float)[:-2]][s:]; cc = np.fft.irfft(np.conj(np.fft.rfft(h)) * fr, n) / n; m = h.mean() * ret.mean(); ob[q].append(((h * ret).mean() - m) / ret.std()); nul[q].append((cc[60 + L % (n - 120)] - m) / ret.std())
    for q in cnt: cnt[q].append((1 + (np.mean(nul[q], 0) >= np.mean(ob[q])).sum()) / (len(L) + 1))
o = {q: dict(p05=float(np.mean(np.array(v) < .05)), p01=float(np.mean(np.array(v) < .01))) for q, v in cnt.items()}; json.dump(o, open(f1.OUT + '/ctrl_f3.json', 'w')); print(o)
