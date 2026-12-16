"""Build a survivorship-free daily panel of Iranian shares from the universe-history release (active + stopped).
Usage: python3 panel.py <prices-history.jsonl.gz> <universe.json.gz> <out.npz>
Return of day t = pClosing_t / priceYesterday_t - 1 (TSETMC adjusts priceYesterday for capital increases and dividends,
so the chained index is a total-return index). Only real trading days (trades > 0, high > 0) count."""
import sys, gzip, json, numpy as np
P, U, OUT = sys.argv[1:4]
uni = {u['insCode']: u for u in json.load(gzip.open(U))}
recs = []
for line in gzip.open(P, 'rt'):
    x = json.loads(line); rows = [r for r in x['rows'] if r['zTotTran'] > 0 and r['priceMax'] > 0 and r['pClosing'] > 0 and r['priceYesterday'] > 0]
    if len(rows) < 20: continue
    rows.sort(key=lambda r: r['dEven']); recs.append((x['insCode'], rows))
dates = sorted({r['dEven'] for _, rows in recs for r in rows}); di = {d: i for i, d in enumerate(dates)}
T, N = len(dates), len(recs)
ret = np.full((T, N), np.nan, np.float32); close = np.full((T, N), np.nan, np.float32); val = np.zeros((T, N), np.float32)
op = np.full((T, N), np.nan, np.float32); hi = np.full((T, N), np.nan, np.float32); lo = np.full((T, N), np.nan, np.float32)
for j, (_, rows) in enumerate(recs):
    for r in rows:
        i = di[r['dEven']]; ret[i, j] = r['pClosing'] / r['priceYesterday'] - 1; close[i, j] = r['pClosing']
        hi[i, j] = r['priceMax']; op[i, j] = r['priceFirst'] if r['priceFirst'] > 0 else r['pClosing']; lo[i, j] = r['priceMin']; val[i, j] = r['qTotCap']
ret = np.clip(ret, -0.6, 1.5)   # guard against bad rows (capital changes TSETMC did not adjust)
codes = [c for c, _ in recs]
meta = np.array([[uni.get(c, {}).get('sym', ''), uni.get(c, {}).get('status', ''), uni.get(c, {}).get('board', '')] for c in codes])
np.savez_compressed(OUT, dates=np.array(dates), codes=np.array(codes), meta=meta, ret=ret, close=close, op=op, hi=hi, lo=lo, val=val)
print('dates', T, dates[0], dates[-1], 'shares', N, 'trading obs', int(np.isfinite(ret).sum()), 'extreme clipped', int(((ret <= -0.6) | (ret >= 1.5)).sum()))
