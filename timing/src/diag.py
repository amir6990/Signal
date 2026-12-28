"""Descriptive cycle diagnostics (no weight) and the inter-market map."""
import json, pickle, math, numpy as np, pandas as pd, pywt, f1, feats, tdata, windows as W
A, F, tr = pickle.load(open('/tmp/feat.pkl', 'rb')); rng = np.random.default_rng(12); o = {}
def dfa(x):
    y = np.cumsum(x - x.mean()); S = np.unique(np.round(np.exp(np.linspace(math.log(10), math.log(len(x) // 6), 14))).astype(int)); f = []
    for s in S:
        n = len(y) // s; Y = y[:n * s].reshape(n, s).T; t = np.arange(s); X = np.c_[np.ones(s), t]; r = Y - X @ np.linalg.lstsq(X, Y, rcond=None)[0]; f.append(math.sqrt((r ** 2).mean()))
    return float(np.polyfit(np.log(S), np.log(f), 1)[0])
def vr(x, q=20): c = np.r_[0, np.cumsum(x - x.mean())]; return float(((c[q:] - c[:-q]) ** 2).mean() / (q * x.var()))
def wave(lp, S=np.exp(np.linspace(math.log(20), math.log(500), 24))):
    c, _ = pywt.cwt(lp - np.linspace(lp[0], lp[-1], len(lp)), S * .8125, 'cmor1.5-0.8125', method='fft'); return (np.abs(c) ** 2).mean(1) / S
def cv_period(lp):
    from scipy.signal import butter, sosfiltfilt, hilbert
    z = sosfiltfilt(butter(3, [2 / 120, 2 / 40], 'band', output='sos'), lp - np.linspace(lp[0], lp[-1], len(lp))); w = np.diff(np.unwrap(np.angle(hilbert(z)))); return float(w.std() / abs(w.mean()))
def blk(x, b=10): j = rng.integers(0, len(x) - b, len(x) // b + 1); return np.concatenate([x[i:i + b] for i in j])[:len(x)]
for k, a in A.items():
    x = a.r[max(a.t0, 1):]; sh = [rng.permutation(x) for _ in range(150)]; h, v = dfa(x), vr(x); hs = [dfa(q) for q in sh]; vs = [vr(q) for q in sh]
    lp = np.cumsum(x); w = wave(lp); ws = np.array([wave(np.cumsum(blk(x))) for _ in range(80)]); mu = ws.mean(0); rt = w / mu; pw = (1 + ((ws / mu).max(1) >= rt.max()).sum()) / 81; S = np.exp(np.linspace(math.log(20), math.log(500), 24))
    c = cv_period(lp); cs = [cv_period(np.cumsum(blk(x))) for _ in range(80)]
    ix = a.idx[max(a.t0, 1):]; jm = pd.Series([feats.jalali(t)[:2] for t in ix]); m = pd.Series(x).groupby([jm.str[0], jm.str[1]]).sum().unstack(); st = lambda M: np.nansum(np.nanmean(M, 0) ** 2 * np.isfinite(M).sum(0)); M = (m.values - np.nanmean(m.values, 1, keepdims=True)); ob = st(M); pm = (1 + sum(st(np.array([np.roll(row, rng.integers(12)) for row in M])) >= ob for _ in range(1000))) / 1001
    o[k] = dict(acf1=float(pd.Series(x).autocorr(1)), hurst=h, hurst_p=float((1 + sum(abs(q - np.mean(hs)) >= abs(h - np.mean(hs)) for q in hs)) / 151), vr20=v, vr20_p=float((1 + sum(q >= v for q in vs)) / 151), wavelet_p=float(pw), wavelet_period=float(S[int(np.argmax(rt))]), hilbert_cv=c, hilbert_p=float((1 + sum(q <= c for q in cs)) / 81), month_p=float(pm), best_month=int(np.nanargmax(np.nanmean(M, 0)) + 1), worst_month=int(np.nanargmin(np.nanmean(M, 0)) + 1), years=int(m.shape[0]))
raw = tdata.load_all(); O = tdata.load_open(); keys = ['usd', 'gold18', 'coin', 'tedpix', 'xau', 'brent', 'btc']; P = pd.concat({**{k: raw[k]['close'] for k in keys}, 'dxy': O['dxy']}, axis=1).sort_index().ffill(); WK = np.log(P.resample('W-THU').last()).diff(); reg = {'کل دوره از ۱۳۹۲': WK['2013-08-01':], 'تورم زیر ۴۰': None, 'تورم بالای ۴۰': None, 'یک سال اخیر': WK[-52:]}
y = pd.Series(feats.macro_ir(WK.index)['yoy'], WK.index); z = WK['2013-08-01':]; reg['تورم زیر ۴۰'] = z[y.reindex(z.index) < 40]; reg['تورم بالای ۴۰'] = z[y.reindex(z.index) >= 40]
cor = {n: dict(n=len(d), m=d.corr().round(2).values.tolist()) for n, d in reg.items()}
lead = {}                                          # does last week's move of x say anything about this week's y?
from scipy.stats import norm
for i in keys[:4]:
    for j in keys + ['dxy']:
        if i != j: d = pd.concat([z[i], z[j].shift(1), z[i].shift(1)], axis=1).dropna().values; d = (d - d.mean(0)) / d.std(0); X = d[:, 1:]; b = np.linalg.lstsq(X, d[:, 0], rcond=None)[0]; e = d[:, 0] - X @ b; iX = np.linalg.inv(X.T @ X); V = iX @ (X * e[:, None] ** 2).T @ X @ iX; lead[f'{j}->{i}'] = dict(beta=float(b[0]), p=float(2 * norm.sf(abs(b[0]) / math.sqrt(V[0, 0]))))
q = f1.bh([v['p'] for v in lead.values()]); [v.update(q=float(x)) for v, x in zip(lead.values(), q)]
json.dump(dict(diag=o, corr=dict(keys=keys + ['dxy'], regimes=cor), lead=lead), open(f1.OUT + '/diag.json', 'w'), ensure_ascii=False, indent=0, default=float)
print(pd.DataFrame(o).T.round(3).to_string()); print({k: (round(v['beta'], 2), round(v['q'], 3)) for k, v in lead.items() if v['q'] < .1}); print({n: (c['n'], [c['m'][i][j] for i, j in ((0, 1), (0, 3), (1, 4), (3, 4), (0, 4), (0, 7))]) for n, c in cor.items()})
