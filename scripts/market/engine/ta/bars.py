"""Altis market engine: the last 400 daily bars of every name on the engine's desk (trades and warnings) and every desk name
without a signal, exported from the engine's own price panel for the technical-analysis pack (ta/symta.mjs).
Bars carry yclose = close / (1 + ret), so a capital event in the panel's returns is adjusted the same way TSETMC adjusts it.
Usage: python3 -I bars.py panel.npz actiondesk.json out.json"""
import sys, json, numpy as np
PANEL, DESK, OUT = sys.argv[1:4]
Z = np.load(PANEL, allow_pickle=True); d = Z['dates']; codes = [str(c) for c in Z['codes']]; sym = [str(m[0]) for m in Z['meta']]
D = json.load(open(DESK))['stores']['hub.actiondesk.v1']
want = {it['sym'] for it in D.get('items', []) if it.get('kind') != 'alloc' and it.get('sym')} | {r['sym'] for r in D.get('noSig', []) if r.get('sym')}
c, o, h, l, r = (Z[k].astype(float) for k in ('close', 'op', 'hi', 'lo', 'ret'))
out = {}
for j, s in enumerate(sym):
    if s not in want or s in out: continue
    ok = np.where(np.isfinite(c[:, j]) & (c[:, j] > 0))[0][-400:]
    rows = []
    for t in ok:
        cl = float(c[t, j]); yc = cl / (1 + r[t, j]) if np.isfinite(r[t, j]) and r[t, j] > -1 else None
        f = lambda x: float(x) if np.isfinite(x) and x > 0 else cl
        rows.append([int(d[t]), f(o[t, j]), f(h[t, j]), f(l[t, j]), cl, round(yc, 4) if yc else None])
    if rows: out[s] = {'code': codes[j], 'rows': rows}
json.dump({'want': len(want), 'by': out}, open(OUT, 'w'), separators=(',', ':'))
print('bars:', len(out), 'of', len(want), 'desk names')
