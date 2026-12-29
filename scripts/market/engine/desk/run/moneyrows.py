"""moneyrows.py: the last sessions' individual buys and sells of every share as JSON, for scripts/market/money.mjs (the individual-money part of the Altis home
page). Input: the engine's panel and the smart-money store (smart-flows.npz). The rows stay in the job: they are neither committed, uploaded nor printed;
money.mjs publishes only what it computes from them.
Usage: python3 -I moneyrows.py panel.npz smart-flows.npz out.json.gz [sessions=25]
  {"v":1, "last":yyyymmdd, "dates":[...], "k":["date","val","close","chg","bi","si","bc","sc"], "px":{insCode:[[...], ...]}}   rial; only sessions the name traded and was read"""
import sys, gzip, json, numpy as np
Z = np.load(sys.argv[1], allow_pickle=True); S = np.load(sys.argv[2], allow_pickle=True); n = int(sys.argv[4]) if len(sys.argv) > 4 else 25
D = [int(d) for d in Z['dates'][-n:]]; k0 = len(Z['dates']) - len(D); sd = {int(d): i for i, d in enumerate(S['dates'])}; sc = {str(c): j for j, c in enumerate(S['codes'])}
P = {k: np.asarray(Z[k][k0:], dtype=float) for k in ('val', 'close', 'ret')}; rows = [sd.get(d, -1) for d in D]; F = {k: np.asarray(S[k][[max(r, 0) for r in rows]], dtype=float) for k in ('buy_I_Value', 'sell_I_Value', 'buy_CountI', 'sell_CountI')}
px = {}; seen = [0] * len(D); traded = [0] * len(D)
for j, code in enumerate(Z['codes']):
    q = sc.get(str(code)); out = []
    for i, d in enumerate(D):
        v, c, r = P['val'][i, j], P['close'][i, j], P['ret'][i, j]
        if not (np.isfinite(r) and np.isfinite(v) and v > 0 and np.isfinite(c)): continue
        traded[i] += 1; x = [F[k][i, q] for k in F] if q is not None and rows[i] >= 0 else [np.nan]
        if not np.isfinite(x).all(): continue
        seen[i] += 1; out.append([d, int(v), int(round(c)), round(float(r), 4)] + [int(round(y)) for y in x])
    if out: px[str(code)] = out
with gzip.open(sys.argv[3], 'wt') as f: json.dump({'v': 1, 'last': D[-1], 'dates': D, 'k': ['date', 'val', 'close', 'chg', 'bi', 'si', 'bc', 'sc'], 'px': px}, f, separators=(',', ':'))
print('individual money: %d names, %d sessions through %d, read for %.0f%% of the names that traded on the last one' % (len(px), len(D), D[-1], 100 * seen[-1] / max(traded[-1], 1)))
