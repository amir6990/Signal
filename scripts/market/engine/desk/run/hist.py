"""hist.py: the last sessions of the engine's panel as JSON, for the parts of Altis that need past closes and cannot read TSETMC
from the cloud: the home page's month change and averages (scripts/market/build.mjs --hist) and the option record's volatility
(scripts/market/optfeat.mjs --hist). Published by market-engine.yml in the release "market-state".
Usage: python3 -I hist.py panel.npz out.json.gz [sessions=70]
  {"v":1, "last":yyyymmdd, "k":["date","close","yclose","high","low","val"], "px":{insCode:[[...], ...]}}   only sessions the name traded"""
import sys, gzip, json, numpy as np
Z = np.load(sys.argv[1], allow_pickle=True); n = int(sys.argv[3]) if len(sys.argv) > 3 else 70
D = [int(d) for d in Z['dates'][-n:]]; C, R, H, L, V = (np.asarray(Z[k][-n:], dtype=float) for k in ('close', 'ret', 'hi', 'lo', 'val'))
px = {}
for j, code in enumerate(Z['codes']):
    rows = []
    for i, d in enumerate(D):
        c, r = C[i, j], R[i, j]
        # the panel keeps return = close / yesterday's close - 1, clipped to [-0.6, 1.5]; a clipped return has no yesterday's close to give back
        if not (np.isfinite(c) and c > 0 and np.isfinite(r) and -0.6 < r < 1.5): continue
        rows.append([d, round(c), round(c / (1 + r), 1), round(H[i, j]) if np.isfinite(H[i, j]) else None, round(L[i, j]) if np.isfinite(L[i, j]) else None, int(V[i, j]) if np.isfinite(V[i, j]) else 0])
    if rows: px[str(code)] = rows
with gzip.open(sys.argv[2], 'wt') as f: json.dump({'v': 1, 'last': D[-1], 'k': ['date', 'close', 'yclose', 'high', 'low', 'val'], 'px': px}, f, separators=(',', ':'))
print('hist: %d names, %d sessions through %d' % (len(px), len(D), D[-1]))
