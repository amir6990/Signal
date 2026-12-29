"""Replication of the trend rule on industry baskets (equal weight, daily, total return) built from every share with an industry label.
Shares that left the market have no label in the source, so these baskets carry survivorship bias; replication only, no weight."""
import json, os, numpy as np, pandas as pd, tdata, windows as W, feats, f1, f3, daily
w = tdata._j('hub/data/stocks-base.json')['stores']['hub.sigstocks.v1']['watch']; sec = {x['insCode']: x.get('csName') for x in w if x.get('csName')}
idx, codes, meta, ret, val, bi, si = tdata.load_panel(); lab = np.array([sec.get(c) or '' for c in codes]); rec = np.nansum(val[-250:], 0); G = pd.Series(rec).groupby(lab).sum().drop('', errors='ignore'); n = pd.Series(lab).value_counts()
pick = [g for g in G.sort_values(ascending=False).index if n[g] >= 5][:16]; o = {}; rng = np.random.default_rng(3); L = rng.integers(60, 6000, 1000); Z, OB = [], []; act = np.isfinite(ret) & (val > 0)
for g in pick:
    m = lab == g; a_ = act[:, m]; r = np.where(a_, np.clip(ret[:, m], -.5, .5), np.nan); k = a_.sum(1); q = pd.Series(np.where(k >= 3, np.nanmean(np.where(k[:, None] >= 3, r, 0), 1), np.nan), idx).dropna(); q = q['2009-01-01':]; s = tdata.clean(np.exp(np.log1p(q).cumsum())); a = W.Asset(g, s, 'iran')
    if a.n < 1500: continue
    st = a.t0 + 752; pos = daily.donchian(a.p); x, h, rr, t = f3.pnl(pos, a, st, .0125); N = len(rr); gross = (h * rr).mean() - h.mean() * rr.mean(); cc = np.fft.irfft(np.conj(np.fft.rfft(h)) * np.fft.rfft(rr), N) / N; nu = cc[60 + L % (N - 120)] - h.mean() * rr.mean(); Z.append(nu / rr.std()); OB.append(gross / rr.std()); ch = np.where(np.diff(pos) != 0)[0]
    o[g] = dict(shares=int(m.sum()), start=str(a.idx[0].date()), net_gain_y=float((gross - (t * .0125 / 2).mean()) * 245), p=float((1 + (nu >= gross).sum()) / 1001), state=int(pos[-1]), since=str(a.idx[ch[-1] + 1].date()) if len(ch) else None, exit_pct=float(a.p[-20:].min() / a.p[-1] - 1), enter_pct=float(a.p[-55:].max() / a.p[-1] - 1), ret20=float(a.p[-1] / a.p[-21] - 1), date=str(a.idx[-1].date()))
pool = float((1 + (np.mean(Z, 0) >= np.mean(OB)).sum()) / 1001); import pickle; A, F, tr = pickle.load(open('/tmp/feat.pkl', 'rb')); T = {}
for k in f1.IR:
    a = A[k]; s = a.t0 + 752; x, h, r, t = f3.pnl(daily.donchian(a.p), a, s, f3.COST[k]); seg = np.split(np.arange(len(h)), np.where(np.diff(h) != 0)[0] + 1); tp = [(np.prod(1 + x[q]) - 1, len(q)) for q in seg if h[q[0]] > 0]; g = np.array([z[0] for z in tp]); T[k] = dict(trades=len(g), win=float((g > 0).mean()), median=float(np.median(g)), avg_win=float(g[g > 0].mean()), avg_loss=float(g[g <= 0].mean()), hold_med=float(np.median([z[1] for z in tp])), since=str(a.idx[s].date()))
json.dump(dict(industries=o, pooled_p=pool, trades=T), open(f1.OUT + '/industries.json', 'w'), ensure_ascii=False, indent=0, default=float); print(pool, pd.DataFrame(o).T.to_string()); print(pd.DataFrame(T).T.round(3).to_string())
