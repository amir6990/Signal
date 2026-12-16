"""Export the engine's share panel (panel.npz) as the TSETMC daily rows the AMMIM stock family is built from (ammim/lib.cjs, family 'stock').
Usage: python3 shares.py <panel.npz> <out .json.gz> [first date, default 20210831]
Rows [date, open, high, low, close, yclose, vol, val], trading days only, shares with at least 750 sessions.
yclose = close / (1 + ret): TSETMC's adjusted previous close, so lib.cjs's split adjustment is the same as the Finance Hub's.
vol: the panel keeps traded value, not share count, so vol = value / close (the volume features AMMIM uses are ratios of volume to its
own averages, which this keeps up to the day's average-to-close price ratio). A symbol reused by an older, stopped instrument keeps
its symbol only on the newest instrument; older ones get the TSETMC code appended.
First date: 20210831, where the Finance Hub's share history (and so the pre-registered study) starts; a longer history is extra data
and is used only once it beats this one in the walk-forward test after costs."""
import sys, gzip, json, numpy as np
P, OUT = sys.argv[1:3]; FROM = int(sys.argv[3]) if len(sys.argv) > 3 else 20210831
z = np.load(P, allow_pickle=False)
dates, codes, meta = z['dates'], z['codes'], z['meta']
ret, close, op, hi, lo, val = z['ret'], z['close'], z['op'], z['hi'], z['lo'], z['val']
f = lambda x: None if not np.isfinite(x) else (round(float(x), 2) if abs(x) < 1e6 else round(float(x)))
recs = []
for j in range(len(codes)):
    ix = np.where((dates >= FROM) & np.isfinite(ret[:, j]) & np.isfinite(close[:, j]) & (close[:, j] > 0))[0]
    if len(ix) < 750: continue
    rows = []
    for i in ix:
        c = float(close[i, j]); yc = c / (1 + float(ret[i, j])); v = float(val[i, j])
        rows.append([int(dates[i]), f(op[i, j]), f(hi[i, j]), f(lo[i, j]), f(c), f(yc), round(v / c) if c > 0 else 0, f(v)])
    recs.append({'sym': str(meta[j][0]) or str(codes[j]), 'ins': str(codes[j]), 'status': str(meta[j][1]), 'rows': rows})
last = {}
for r in recs: last.setdefault(r['sym'], []).append(r)
for sym, L in last.items():
    L.sort(key=lambda r: r['rows'][-1][0], reverse=True)
    for r in L[1:]: r['sym'] = sym + '~' + r['ins']
with gzip.open(OUT, 'wt') as g: json.dump(recs, g, separators=(',', ':'))
print('shares', len(recs), 'from', len(codes), 'panel instruments; through', int(dates[-1]))
