"""medfix.py: the test of docs/MEDIUM_TERM.md repeated for a holding of 20 sessions with the fixed-income names (fixedinc.py) left out of everything: training, ranking, list and
comparison. Same signals, same lines; the correction for 64 cases stays (max over the 16 cases of the holding length, times 4). The boosting is the numpy version of tsmom_lists.py.
Usage: python3 -I medfix.py lists   panel.npz scores.npz flows.npz lists.npz all|nofix     (needs pandas, about 15 minutes)
       python3 -I medfix.py placebo panel.npz scores.npz out.json all|nofix
       python3 -I medfix.py test    panel.npz scores.npz lists.npz out.json all|nofix      lists of `all` with `nofix`: the names only struck off the old lists
       python3 -I medfix.py record  panel.npz scores.npz lists.npz out.json all|nofix test.json      the weekly lists (first session of each week), in the form of medium-record.json"""
import sys, os, json, importlib.util as iu, tempfile, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
def mod(n, argv=None):
    s = iu.spec_from_file_location(n, os.path.join(HERE, n + '.py')); m = iu.module_from_spec(s); av = sys.argv
    if argv: sys.argv = [n] + argv
    try: s.loader.exec_module(m)
    except SystemExit: pass   # tsmom_lists.py stops there when it is only imported
    sys.argv = av; return m
M = mod('medium'); FI = mod('fixedinc'); M.HS = (20,)
def files(panel, scores, which):
    """Panel cut to the sessions of the scores, and scores whose liquid list lacks the fixed-income names."""
    Z = np.load(panel, allow_pickle=True); S = dict(np.load(scores)); n = len(S['liq']); t = tempfile.mkdtemp()
    if len(Z['dates']) != n: panel = os.path.join(t, 'p.npz'); np.savez(panel, **{k: Z[k][:n] if k not in ('codes', 'meta') else Z[k] for k in Z.files})
    if which == 'nofix': f = FI.mask(Z['codes'], Z['meta'], Z['ret'][:n]); print('left out', int(f.sum()), 'names,', int(S['liq'][:, f].sum()), 'of', int(S['liq'].sum()), 'liquid cells'); S['liq'] = S['liq'] & ~f; scores = os.path.join(t, 's.npz'); np.savez(scores, **S)
    return panel, scores
def weekly(dates, tr, t0):
    W = mod('medlist').week; c = tr.sum(1); o = []; seen = set()
    for t in range(len(dates)):
        if c[t] >= np.median(c[max(0, t - 60):t + 1]) / 3 and W(dates[t]) not in seen:
            seen.add(W(dates[t]))
            if t >= t0: o.append(t)
    return o
def record(p, s, lists, tst, H=20, D=7):
    d, tr, TR, S = M.load(p, s); A = np.load(lists)['gbmPF_20'] & S['liq']; t0 = int(np.searchsorted(d, M.START)); wk = [t for t in weekly(d, tr, t0) if t < len(d) - 1 - H and A[t].any()]; B = np.zeros_like(A); B[wk] = A[wk]; last = int(d[-1])
    R = M.excess({'a': B}, S['liq'], tr, S['UQ'], S['DQ'], TR, H, range(1, D + 1), t0); q = {r['d']: r for r in json.load(open(tst))['rows'] if r['sig'] == 'gbmPF' and r['limit'] == 'none'}; r4 = lambda v: round(float(v), 4); rows = []
    for k in range(1, D + 1):
        a, x, n = R['a', 'none', k]; r = dict(d=k)
        for e, lo, hi in (('pre', M.START, 20210321), ('y1400', 20210321, 99999999), ('m12', last - 10000, 99999999)): f = (d >= lo) & (d < hi) & np.isfinite(x); r[e] = dict(n=int(f.sum()), net=r4(a[f].mean()), exc=r4(x[f].mean()))
        rows.append(dict(r, p=q[k]['pFam'], p1400=q[k]['p1400']))
    nxt = M.next_exit(tr, S['DQ']); ix = np.arange(tr.shape[1]); T1 = []; T0 = []; m1 = []; m0 = []; want = 0
    for t in [t for t in wk if d[t] >= 20210321]:
        for k in range(1, D + 1):
            e = t + k; g = S['liq'][t] & tr[e] & ~S['UQ'][e]; z = TR[nxt[t + 1 + H], ix] / TR[e] - 1 - M.COST; want += int((S['liq'][t] & A[t]).sum())
            if not (g & A[t]).any() or not (g & ~A[t]).any(): continue   # no share traded that session
            T1.append(z[g & A[t]]); T0.append(z[g & ~A[t]]); m1.append(T1[-1].mean()); m0.append(T0[-1].mean())
    a, b = np.concatenate(T1), np.concatenate(T0); m1, m0 = np.array(m1), np.array(m0)
    trade = dict(n=len(a), hit=round(float((a > 0).mean()), 3), hit0=round(float((b > 0).mean()), 3), avg=r4(a.mean()), avg0=r4(b.mean()), p10=r4(np.quantile(a, .1)), p90=r4(np.quantile(a, .9)), lose=round(float((m1 < 0).mean()), 3), lose0=round(float((m0 < 0).mean()), 3), worst=r4(m1.min()))
    return dict(asOf=last, from_=int(d[wk[0]]), lists=len(wk), fill=round(len(a) / want, 3), rows=rows, trade=trade)
if __name__ == '__main__':
    a = sys.argv; p, s = files(a[2], a[3], a[-2] if a[1] == 'record' else a[-1])
    if a[1] == 'record': json.dump(record(p, s, a[4], a[-1]), open(a[5], 'w')); raise SystemExit
    if a[1] == 'lists': M.boost = mod('tsmom_lists', [p, s, a[4], os.path.join(tempfile.mkdtemp(), 'x.npz')]).Boost; M.build(p, s, a[4], a[5])
    elif a[1] == 'placebo': M.placebo(p, s, a[4])
    else:
        M.test(p, s, a[4], a[5], {'20': [M.ALPHA, M.ALPHA]}); J = json.load(open(a[5])); J['cases'] = 64; J['window'] = {}   # medium.py multiplies by the holding lengths it ran, here one: the other three are put back
        for r in J['rows']: r['pFam'] = min(1.0, 4 * r['pFam']); r['g3'] = r['pFam'] <= M.ALPHA; r['ok'] = r['g1'] and r['g2'] and r['g3'] and r['g4']
        for k, li in {(r['sig'], r['limit']) for r in J['rows']}: v = [r['ok'] for r in sorted((r for r in J['rows'] if (r['sig'], r['limit']) == (k, li)), key=lambda r: r['d'])]; J['window'][f'{k}|20|{li}'] = (v + [False]).index(False)
        json.dump(J, open(a[5], 'w')); print('after the correction for 64 cases', {k: v for k, v in J['window'].items() if v})
