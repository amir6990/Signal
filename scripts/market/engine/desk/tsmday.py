"""tsmday.py: the 12-month trend of every liquid share, the market and industry indexes, gold and currencies, for the page (docs/TIME_SERIES_MOMENTUM.md). Information only: no order,
rank or list is made from it. The tests are repeated with every session, in both directions (Amir, 2026-12-25: pass or fail must be watched all the time, not on fixed dates); asked every day, the
chance line is 1.5% (the daily watch of assets/run.mjs). A pass is only said on the page: giving it weight is a decision of its own. A trend is the return of the last 12 calendar months less what a one-year deposit at the highest permitted rate paid. Percentages only, no price.
Usage: python3 -I tsmday.py panel.npz scores.npz ref.json all.json trend.json"""
import sys, os, json, importlib.util as iu, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); s = iu.spec_from_file_location('tsmom', os.path.join(HERE, 'tsmom.py')); X = iu.module_from_spec(s); s.loader.exec_module(X)
NAME = {'tedpix': 'شاخص کل', 'equal': 'میانگین هم‌وزن سهم‌های نقدشونده', 'gold18': 'طلای ۱۸ عیار', 'g:geram24': 'طلای ۲۴ عیار', 'g:mesghal': 'مثقال طلا', 'g:sekee': 'سکهٔ امامی', 'g:sekeb': 'سکهٔ بهار آزادی', 'g:nim': 'نیم‌سکه', 'g:rob': 'ربع‌سکه', 'g:gerami': 'سکهٔ گرمی', 'usd': 'دلار آزاد', 'g:crypto-tether-irr': 'تتر', 'g:price_eur': 'یورو', 'g:price_aed': 'درهم امارات'}
SHOW = {'gold': ('gold18', 'g:sekee'), 'fx': ('usd', 'g:price_eur')}
LINE = 0.015
r4 = lambda x: round(float(x), 4) if np.isfinite(x) else None
def watch(P, x, V, rf, step=25):
    """Today's figures of test 1: the advantage in each period and the chance that the same signals, moved in time by a year or more, do as well."""
    d = P['d']; t0 = int(np.searchsorted(d, X.START)); T, N = P['tr'].shape; H = X.H; nxt = X.M.next_exit(P['tr'], P['DQ']); ix = np.arange(N); W = X.weight(V); w = np.zeros((T - t0, N)); r = np.zeros((T - t0, N))
    for t in range(t0, T - 1 - H): e = t + 1; w[t - t0] = np.where(P['liq'][t] & P['tr'][e] & ~P['UQ'][e] & np.isfinite(W[t]), W[t], 0); r[t - t0] = P['TR'][nxt[e + H], ix] / P['TR'][e] - 1 - X.COST
    rw = np.nan_to_num(r) * w; on = w > 0; S = x[t0:]; y4 = d[t0:] >= 20210321; m12 = d[t0:] >= d[-1] - 10000
    def adv(L):
        f = np.isfinite(L); s = f & (L > 0) & on; o = f & ~(L > 0) & on; g = (s.sum(1) >= 20) & (o.sum(1) >= 20); a = np.full(len(w), np.nan); a[g] = ((rw * s).sum(1)[g] / (w * s).sum(1)[g] - (rw * o).sum(1)[g] / (w * o).sum(1)[g]); return a
    a = adv(S); re = (np.nanmean(a), np.nanmean(a[y4])); q = [adv(np.roll(S, k, 0)) for k in range(250, T - t0 - 249, step)]; p = [(1 + sum(np.nanmean(v if i == 0 else v[y4]) >= re[i] for v in q)) / (len(q) + 1) for i in (0, 1)]
    pre = float(np.nanmean(a[d[t0:] < 20210321])); m = float(np.nanmean(a[m12])) if np.isfinite(a[m12]).any() else float('nan'); return dict(adv=[r4(pre), r4(re[1]), r4(m)], p=[r4(v) for v in p], ok=bool(pre > 0 and re[1] > 0 and m > 0 and max(p) <= LINE))
def build(panel, scores, ref, allj, prev=None):
    P = X.load(panel, scores); d = P['d']; rf = X.rf_index(d); t = len(d) - 1; x = X.signal(P, rf, 12); V = X.ewvol(P['TR'], P['tr']); meta = np.load(panel, allow_pickle=True)['meta']; j = np.where(P['liq'][t] & np.isfinite(x[t]))[0]
    wt = dict(shares=watch(P, x, V, rf), cls={}); sh = sorted([[str(meta[i, 0]), str(P['codes'][i]), r4(x[t, i]), r4(V[t, i])] for i in j], key=lambda r: -r[2]); cl = {}
    for c, (rt, S) in X.classes(P, ref, allj).items():
        o = []; Q = {k: X.one(rows, rt) for k, rows in S.items() if rows}; Q = {k: q for k, q in Q.items() if q}; A = X.assess(list(Q.values()), rt); wt['cls'][c] = dict(p=r4(A['p']), fails=[k for k, v in A['lines'].items() if not v], ok=A['ok'])
        for k, q in Q.items():
            if c in SHOW and k not in SHOW[c]: continue
            if X.day(d[-1]) - X.day(q['now']['asOf']) <= 10 and np.isfinite(q['now']['ex12']): o.append([NAME.get(k, k), int(q['now']['asOf']), r4(q['now']['ex12'])])
        cl[c] = sorted(o, key=lambda r: -r[2]) if c == 'industry' else o
    mon = [m for m in ((prev or {}).get('mon') or []) if m[0] < int(d[-1])][-399:] + [[int(d[-1])] + wt['shares']['p'] + [wt['cls'][c]['p'] for c in ('market', 'industry', 'gold', 'fx')]]; log = ((prev or {}).get('log') or [])[-40:]; old = (prev or {}).get('watch')
    if old:
        for k, a, b in [('shares', old['shares']['ok'], wt['shares']['ok'])] + [(c, old['cls'].get(c, {}).get('ok', False), wt['cls'][c]['ok']) for c in wt['cls']]:
            if a != b: log.append([int(d[-1]), k, int(b)])
    return dict(v=1, line=LINE, watch=wt, mon=mon, log=log, asOf=int(d[-1]), rate=X.rate(d[-1]), pos=int(sum(r[2] > 0 for r in sh)), n=len(sh), cls=cl, shares=sh, rec=json.load(open(os.path.join(HERE, 'tsmom-record.json'))))
if __name__ == '__main__':
    a = sys.argv
    try: prev = json.load(open(a[5]))
    except Exception: prev = None
    o = build(a[1], a[2], json.load(open(a[3])), json.load(open(a[4])), prev); assert o['n'] >= 50, 'too few shares'
    json.dump(o, open(a[5] + '.tmp', 'w'), ensure_ascii=False, separators=(',', ':'), allow_nan=False); os.replace(a[5] + '.tmp', a[5]); print('trend', o['asOf'], o['pos'], 'of', o['n'], 'positive', json.dumps(o['watch']), {k: len(v) for k, v in o['cls'].items()})
