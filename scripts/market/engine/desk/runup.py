"""runup.py: the test of docs/ASSEMBLY_RUNUP.md: do shares rise before an assembly or around a capital increase, and can it be bought? Research only.
Usage: python3 -I runup.py panel.npz scores.npz calib.npz q.npz med.npz codal-meetings.json.gz codal-capital.json.gz out.json"""
import sys, os, json, gzip, importlib.util as u, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
def mod(n): s = u.spec_from_file_location(n, os.path.join(HERE, n + '.py')); m = u.module_from_spec(s); s.loader.exec_module(m); return m
L, ST, LT = mod('lockrisk'), mod('smarttest'), mod('locktest'); COST = 0.0125; NAMES = 'YOCEPAM'; CASES = [(k, h) for k in 'YOCE' for h in (2, 3, 4, 5)] + [(k, h) for k in 'PAM' for h in (5, 10, 20)]


def events(meet, cap, days, sym, until='13:00'):
    """[(session known, name, event)], and every letter as (session, name) for «no open event». days: the dates of the market's sessions."""
    o = np.array([L.dt.date(int(x) // 10000, int(x) // 100 % 100, int(x) % 100).toordinal() for x in days]); at = {}
    for j, s in enumerate(sym): at.setdefault(L.norm(s), []).append(j)
    G = lambda a: L.j2g(*L.day(a)).toordinal(); K = lambda a: int(np.searchsorted(o, G(a) + (0 if a[11:16] < until else 1))); yr = {r[3] for r in cap if r[1] in 'yY'}; by = {}; every = []
    for s, k, a, n in [r for r in meet if r[1] in 'ie'] + [r for r in cap if r[1] in 'pamrPAM']:
        s = L.norm(s)
        if s in at: by.setdefault(s, []).append((a, {'i': 'Y' if n in yr else 'O', 'e': 'E', 'p': 'P', 'a': 'A', 'm': 'M', 'r': 'r'}.get(k, '-')))
    out = []
    for s, R in by.items():
        last = {}; prop = reg = None
        for a, k in sorted(R):
            g = G(a); t = K(a)
            if k == 'r': reg = g; continue
            if t < len(o): every += [(t, j) for j in at[s]]
            if k == '-': continue
            if k == 'P': prop = g
            if k == 'E' and prop is not None and g - prop <= 365 and not (reg is not None and reg >= prop): k = 'C'
            if g - last.get(k, -999) >= 60 and t < len(o): out += [(t, j, k) for j in at[s]]
            last[k] = g
    return out, every


class Mkt:
    """The market's sessions only, with the fills of LOCK_RISK.md part A."""
    def __init__(s, pf, sf):
        Z = np.load(pf, allow_pickle=True); Z = {k: Z[k] for k in Z.files}; S = np.load(sf); S = {k: S[k] for k in S.files}; T = len(S['UQ']); tr = np.isfinite(Z['ret'][:T]); m = np.where(L.sessions(tr))[0]; TR = np.cumprod(1 + np.nan_to_num(Z['ret'][:T].astype(float)), 0)
        NB, NS = L.fills(Z, S); up, _, _ = L.r50(TR, tr, L.sessions(tr), S['limU'], S['limD']); s.d = Z['dates'][:T][m]; s.sym = Z['meta'][:, 0]; s.tr, s.TR, s.NB, s.NS, s.DQ, s.liq, s.up = (a[m] for a in (tr, TR, NB, NS, S['DQ'], S['liq'], up)); s.T, s.N = s.tr.shape
        v = np.nan_to_num(Z['val'][:T][m].astype(float)); c = np.vstack([np.zeros(s.N), np.cumsum(v, 0)]); s.val = np.array([(c[t + 1] - c[max(0, t - 19)]) for t in range(s.T)]); s.nx = LT.next_ok(s.tr, s.NS); s.bad = np.vstack([np.zeros((1, s.N), int), np.cumsum(s.DQ | ~s.tr, 0)])
    def pool(s, t, busy):
        """Bucket of every name that may be bought on the list of session t, -1 for the others: third by 15-session return, half by value."""
        ok = s.liq[t] & s.tr[t] & ~s.up[t]; b = np.full(s.N, -1)
        if t < 20 or ok.sum() < 30: return b, ok
        r = s.TR[t] / s.TR[t - 15]; a = np.searchsorted(np.quantile(r[ok], [1 / 3, 2 / 3]), r); b[ok] = (a * 2 + (s.val[t] > np.median(s.val[t][ok])))[ok]; return b, ok & ~busy
    def trade(s, t, h):
        """Net return, locked, bought, for every name: bought at t+1, sold h sessions later."""
        e = t + 1; x = e + h
        if x >= s.T: return None
        ix = np.arange(s.N); y = s.nx[x]; return s.TR[y, ix] / s.TR[e] - 1 - COST, (s.bad[x + 1] - s.bad[e + 1]) > 0, s.tr[e] & ~s.NB[e]


def run(M, ev, every):
    busy = np.zeros((M.T, M.N), bool)
    o = np.array([L.dt.date(int(x) // 10000, int(x) // 100 % 100, int(x) % 100).toordinal() for x in M.d])
    for t, j in every: busy[t:np.searchsorted(o, o[t] + 46), j] = True
    P = {}; get = lambda t: P.setdefault(t, M.pool(t, busy[t])); R = {c: [] for c in CASES}; fun = {k: [0, 0, 0] for k in NAMES}; path = {k: [] for k in NAMES}; stay = {k: [] for k in 'YOCE'}; OFF = (-20, -10, -5, -1, 0, 1, 3, 5, 10); by = {}
    for t, j, k in ev: by.setdefault((t, k), []).append(j)
    for (t, k), J in sorted(by.items()):
        b, free = get(t); J = np.array([j for j in J if b[j] >= 0])
        if not len(J): continue
        fun[k][0] += len(J)
        if t + 10 < M.T:
            for j in J:
                c = free & (b == b[j])
                if c.sum() >= 5: path[k].append([t] + [float(M.TR[t + i, j] / M.TR[t, j] - np.mean(M.TR[t + i, c] / M.TR[t, c])) for i in OFF])
        for h in [h for q, h in CASES if q == k]:
            z = M.trade(t, h)
            if z is None: continue
            net, lk, ok = z
            for j in J:
                c = free & ok & (b == b[j])
                if ok[j] and c.sum() >= 5: R[k, h].append((t, j, net[j], net[j] - net[c].mean(), lk[j], lk[c].mean()))
        if k in stay and t + 1 < M.T:
            e = t + 1
            for j in J:
                if not (M.tr[e, j] and not M.NB[e, j]): continue
                z = np.where(~M.tr[e + 1:e + 31, j])[0]
                if not len(z): continue
                q = np.where(M.tr[e + 1 + z[0]:, j])[0]; q = e + 1 + z[0] + q
                if len(q) < 5: continue
                c = free & M.tr[e] & ~M.NB[e] & (b == b[j])
                if c.sum() >= 5: stay[k].append((t, float(z[0]), float(q[0] - e - 1 - z[0]), *[float(v) for x in (q[0], q[4]) for v in (M.TR[x, j] / M.TR[e, j] - 1 - COST, M.TR[x, j] / M.TR[e, j] - np.mean(M.TR[x, c] / M.TR[e, c]))]))
    d = M.d; E = dict(y1400=d >= 20210321, a=(d >= 20210321) & (d < 20240320), b=d >= 20240320, m12=d >= int(d[-1]) - 10000); X = []; rows = []
    for c in CASES:
        A = np.array(R[c], float).reshape(-1, 6); t = A[:, 0].astype(int); S = np.full(M.T, np.nan); q = np.bincount(t, minlength=M.T); s = np.bincount(t, A[:, 3], minlength=M.T); S[q > 0] = s[q > 0] / q[q > 0]; X.append(S); r = dict(k=c[0], h=c[1])
        for e, m in E.items():
            g = m[t]
            if g.any(): r[e] = dict(n=int(g.sum()), days=int((m & (q > 0)).sum()), net=A[g, 2].mean(), adv=float(np.nanmean(S[m])), advT=A[g, 3].mean(), hit=(A[g, 2] > 0).mean(), lock=A[g, 4].mean(), lock0=A[g, 5].mean())
        rows.append(r)
    y = int(np.searchsorted(d, 20210321)); W = np.column_stack(X)[y:]; keep = np.isfinite(W).sum(0) >= 30; f = ST.boot(W[:, keep], 20); i = 0
    for r, k in zip(rows, keep):
        r['p'] = r['p1'] = None
        if k: r['p'], r['p1'] = float(f['f1'][i]), float(f['p1'][i]); i += 1
        Q = [r.get(e) for e in ('y1400', 'a', 'b', 'm12')]; full = all(Q); w = r.get('y1400'); z = r.get('m12')
        r['lines'] = [bool(full and w['n'] >= 100 and z['n'] >= 30), bool(full and w['net'] > 0 and z['net'] > 0), bool(full and all(x['adv'] > 0 for x in Q[1:])), bool(k and r['p'] <= .05), bool(full and w['lock'] <= w['lock0'] + .10)]; r['ok'] = all(r['lines'])
    pa = {k: dict(n=len(v), off=list(OFF), y1400=np.mean([x[1:] for x in v], 0).tolist(), m12=np.mean([x[1:] for x in v if E['m12'][x[0]]] or [[np.nan] * len(OFF)], 0).tolist()) for k, v in path.items() if v}
    sy = {k: {e: dict(zip(('n', 'to', 'shut', 'net1', 'adv1', 'net5', 'adv5'), [len(V)] + [float(np.median(V[:, 1])), float(np.median(V[:, 2]))] + V[:, 3:].mean(0).tolist())) for e, V in ((e, np.array([x for x in v if E[e][x[0]]])) for e in ('y1400', 'm12')) if len(V)} for k, v in stay.items() if v}
    return dict(asOf=int(d[-1]), events={k: v[0] for k, v in fun.items()}, rows=rows, path=pa, stay=sy)


def before(M, ev, every, meet):
    """The last days before a closing that belongs to an assembly (known afterwards only): bought 3, 5 or 10 sessions before the last open session, sold at its close."""
    busy = np.zeros((M.T, M.N), bool); o = np.array([L.dt.date(int(x) // 10000, int(x) // 100 % 100, int(x) % 100).toordinal() for x in M.d])
    for t, j in every: busy[t:np.searchsorted(o, o[t] + 46), j] = True
    dec = {}; R = {(k, h): [] for k in 'YOCE' for h in (3, 5, 10)}; seen = {k: 0 for k in 'YOCE'}; P = {}; end = o[-1]
    for r in meet:
        if r[1] == 'd': dec.setdefault(L.norm(r[0]), []).append(L.j2g(*L.day(r[2])).toordinal())
    for t, j, k in ev:
        if k not in 'YOCE' or not M.tr[t, j]: continue
        z = np.where(~M.tr[t + 1:, j])[0]
        if not len(z): continue
        c = t + 1 + z[0]
        if o[c] - o[t] > 45 or not any(o[c] <= g <= o[c] + 10 for g in dec.get(L.norm(M.sym[j]), [])): continue
        x = c - 1
        if M.up[x, j]: continue
        seen[k] += 1
        for h in (3, 5, 10):
            e = x - h
            if e - 1 < t: continue
            b, free = P.setdefault(e - 1, M.pool(e - 1, busy[e - 1]))
            if b[j] < 0 or not M.tr[e, j] or M.NB[e, j]: continue
            ix = np.arange(M.N); y = M.nx[x]; net = M.TR[y, ix] / M.TR[e] - 1 - COST; q = free & (b == b[j]) & M.tr[e] & ~M.NB[e]
            if q.sum() >= 5: R[k, h].append((e, net[j], net[j] - net[q].mean(), M.NS[x, j]))
    d = M.d; E = dict(y1400=d >= 20210321, a=(d >= 20210321) & (d < 20240320), b=d >= 20240320, m12=d >= int(d[-1]) - 10000); X = []; rows = []; y = int(np.searchsorted(d, 20210321))
    for c, v in R.items():
        A = np.array(v, float).reshape(-1, 4); t = A[:, 0].astype(int); q = np.bincount(t, minlength=M.T); S = np.full(M.T, np.nan); S[q > 0] = np.bincount(t, A[:, 2], minlength=M.T)[q > 0] / q[q > 0]; X.append(S); r = dict(k=c[0], h=c[1])
        for e, m in E.items():
            g = m[t]
            if g.any(): r[e] = dict(n=int(g.sum()), net=A[g, 1].mean(), adv=float(np.nanmean(S[m])), hit=(A[g, 1] > 0).mean(), lock=A[g, 3].mean())
        rows.append(r)
    W = np.column_stack(X)[y:]; keep = np.isfinite(W).sum(0) >= 30; i = 0; f = ST.boot(W[:, keep], 20) if keep.any() else None
    for r, k in zip(rows, keep):
        r['p'] = float(f['f1'][i]) if k else None; i += int(k); w, z = r.get('y1400'), r.get('m12'); full = all(r.get(e) for e in E)
        r['lines'] = [bool(full and w['n'] >= 100 and z['n'] >= 30), bool(full and w['net'] > 0 and z['net'] > 0), bool(full and all(r[e]['adv'] > 0 for e in ('a', 'b', 'm12'))), bool(k and r['p'] <= .05)]; r['ok'] = all(r['lines'])
    return dict(closings=seen, rows=rows)


def month(a, ev, M):
    """The one-month list: its names with a P, A or M letter in the last 60 days against its other names."""
    X = LT.load(*a); T, N = X['tr'].shape; f = np.zeros((T, N), bool); d = X['d']; o = np.array([L.dt.date(int(x) // 10000, int(x) // 100 % 100, int(x) % 100).toordinal() for x in d]); pos = np.searchsorted(d, M.d)
    for t, j, k in ev:
        if k in 'PAM': f[pos[t]:np.searchsorted(o, o[pos[t]] + 61), j] = True
    R = LT.trades(X, 'M'); own = R[:, 5] > 0; g = f[R[:, 0].astype(int), R[:, 2].astype(int)]; a1, b1 = LT.by_day(R, R[:, 6], own & g, T), LT.by_day(R, R[:, 6], own & ~g, T); out = {}
    for e, m in LT.ERA(d).items():
        q = m & np.isfinite(a1 - b1)
        if e != 'pre' and q.any(): out[e] = dict(lists=int(q.sum()), n=int((own & g & m[R[:, 0].astype(int)]).sum()), withL=float(a1[q].mean()), rest=float(b1[q].mean()), gap=float((a1 - b1)[q].mean()))
    y = X['d'] >= 20210321; w = (a1 - b1)[y]; w = w[np.isfinite(w)]; out['p1'] = float(ST.boot(w[:, None], 12)['p1'][0]) if len(w) > 40 else None; return out


if __name__ == '__main__':
    a = sys.argv[1:]; J = lambda f: json.load(gzip.open(f))['r']; M = Mkt(a[0], a[1]); ev, every = events(J(a[5]), J(a[6]), M.d, M.sym); O = run(M, ev, every); O['before'] = before(M, ev, every, J(a[5])); O['month'] = month(a[:6], ev, M); json.dump(O, open(a[7], 'w'), default=float, indent=0); p = lambda x: f'{x * 100:6.2f}'
    print(O['asOf'], O['events'])
    for r in O['rows']: print(r['k'], r['h'], 'p', r['p'], ''.join('+' if x else '-' for x in r['lines']), *(f"| {e} n{r[e]['n']} net{p(r[e]['net'])} adv{p(r[e]['adv'])} lock{p(r[e]['lock'])}/{p(r[e]['lock0'])}" for e in ('y1400', 'a', 'b', 'm12') if e in r))
    for k, v in O['path'].items(): print('path', k, v['n'], v['off'], [p(x) for x in v['y1400']], '12m', [p(x) for x in v['m12']])
    for k, v in O['stay'].items(): print('stay', k, {e: {a: round(b, 4) for a, b in x.items()} for e, x in v.items()})
    print('before', O['before']['closings'])
    for r in O['before']['rows']: print(r['k'], r['h'], 'p', r['p'], ''.join('+' if x else '-' for x in r['lines']), *(f"| {e} n{r[e]['n']} net{p(r[e]['net'])} adv{p(r[e]['adv'])} hit{p(r[e]['hit'])} sq{p(r[e]['lock'])}" for e in ('y1400', 'a', 'b', 'm12') if e in r))
    print('month', O['month'])
