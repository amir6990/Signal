"""extend.py: add sessions after the panel's last date from the research/fullhist TSETMC files (same fields, keyed by insCode).
Usage: python3 -I extend.py panel.npz fullhist_px_dir out.npz"""
import sys, glob, gzip, json, numpy as np
Z = dict(np.load(sys.argv[1], allow_pickle=True)); last = int(Z['dates'][-1]); ci = {c: i for i, c in enumerate(Z['codes'])}
new = {}
for f in glob.glob(sys.argv[2] + '/*.json.gz'):
    x = json.load(gzip.open(f)); j = ci.get(x['insCode'])
    if j is None: continue
    for r in x['r']:
        r = dict(zip(x['k'], r))
        if r['date'] > last and r['trades'] and r['trades'] > 0 and r['high'] > 0 and r['close'] > 0 and r['yclose'] > 0: new.setdefault(r['date'], {})[j] = r
nd = sorted(new); N = len(Z['codes']); add = len(nd)
for k in ('ret', 'close', 'op', 'hi', 'lo', 'val'):
    a = np.full((add, N), 0 if k == 'val' else np.nan, np.float32)
    for i, dd in enumerate(nd):
        for j, r in new[dd].items():
            a[i, j] = {'ret': np.clip(r['close'] / r['yclose'] - 1, -0.6, 1.5), 'close': r['close'], 'op': r['open'] if r['open'] > 0 else r['close'], 'hi': r['high'], 'lo': r['low'], 'val': r['val']}[k]
    Z[k] = np.vstack([Z[k], a])
Z['dates'] = np.r_[Z['dates'], np.array(nd, Z['dates'].dtype)]
np.savez_compressed(sys.argv[3], **Z)
print('added', [(dd, len(new[dd])) for dd in nd], 'dates', len(Z['dates']), Z['dates'][-1])
