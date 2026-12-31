"""medium.py: is there a buy signal with a buying period of days to weeks and a holding of one to six months? The plan
(docs/MEDIUM_TERM.md) was fixed before the first result. Research only: reads the desk's panel and scores and the flow history, changes nothing.
Usage: python3 -I medium.py scores panel.npz scores.npz flows.npz lists.npz      builds the eight lists (needs pandas, scikit-learn)
       python3 -I medium.py placebo panel.npz scores.npz out.json                the same test on meaningless scores
       python3 -I medium.py test panel.npz scores.npz lists.npz out.json [p-threshold]"""
import sys, os, json, numpy as np
HS, DM, COST, TOP, CAP, REPS, ALPHA, START = (20, 40, 60, 120), 15, 0.0125, 0.2, 0.10, 4000, 0.05, 20110321
SIG = ('inst60', 'pow60', 'rev250', 'slow', 'rank20', 'ridgeP', 'ridgePF', 'gbmPF'); LIM = ('none', 'cap10')
REFIT, EMB, STRIDE, FIRST = 120, 5, 5, 250


def next_exit(tr, DQ):
    T, N = tr.shape; o = np.empty((T, N), np.int32); o[T - 1] = T - 1
    for k in range(T - 2, -1, -1): o[k] = np.where(tr[k] & ~DQ[k], k, o[k + 1])
    return o


def LR():
    import os, importlib.util as u   # by path: this folder holds a queue.py
    s = u.spec_from_file_location('lockrisk', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lockrisk.py')); m = u.module_from_spec(s); s.loader.exec_module(m); return m


def load(panel, scores):
    Z = np.load(panel, allow_pickle=True); S = LR().strict(Z, np.load(scores)); ret = Z['ret'].astype(float); tr = np.isfinite(ret)
    return Z['dates'], tr, np.cumprod(1 + np.nan_to_num(ret), 0), S


def top_share(score, liq, share=TOP):
    """Names in the top `share` of each day's liquid names by score (NaN never selected)."""
    out = np.zeros(liq.shape, bool)
    for t in range(len(liq)):
        j = np.where(liq[t] & np.isfinite(score[t]))[0]
        if len(j) >= 20: out[t, j[np.argsort(-score[t, j], kind='stable')[:int(round(share * len(j)))]]] = True
    return out


def excess(lists, liq, tr, UQ, DQ, TR, H, days, t0, stress=None):
    """{(list, limit, d): (net[t], excess[t], n[t])} of the daily means. stress: value lost by a name that never trades again."""
    T, N = tr.shape; nxt = next_exit(tr, DQ); ix = np.arange(N); out = {}
    lastT = np.where(tr.any(0), T - 1 - np.argmax(tr[::-1], 0), -1)
    for k in lists:
        for li in LIM:
            for d in days: out[k, li, d] = np.full((3, T), np.nan)
    for t in range(t0, T - 1 - H):
        x = t + 1 + H; base = TR[nxt[x], ix]
        if stress is not None: base = np.where(lastT < x, base * (1 - stress), base)
        L = liq[t]
        for d in days:
            e = t + d; ok = L & tr[e] & ~UQ[e]; r = base / TR[e] - 1 - COST; near = TR[e] / TR[t] <= 1 + CAP + 1e-9
            for li in LIM:
                m = ok & near if li == 'cap10' else ok
                for k, A in lists.items():
                    s = m & A[t]; b = m & ~A[t]; n = s.sum()
                    if n and b.sum() >= 20: v = r[s].mean(); out[k, li, d][:, t] = v, v - r[b].mean(), n
    return out


def boot(X, block, reps=REPS, seed=23):
    """Joint moving-block bootstrap of the column means (rows = consecutive list days, NaN = no list). Mean, sd, centred studentised draws."""
    n, K = X.shape; F = np.isfinite(X); V = np.where(F, X, 0.0); cv = np.vstack([np.zeros(K), np.cumsum(V, 0)]); cf = np.vstack([np.zeros(K), np.cumsum(F, 0)])
    st = np.arange(n - block + 1); bv = cv[st + block] - cv[st]; bf = cf[st + block] - cf[st]; rng = np.random.default_rng(seed); nb = int(np.ceil(n / block))
    m = V.sum(0) / np.maximum(F.sum(0), 1); D = np.empty((reps, K))
    for i in range(reps): s = rng.integers(0, len(st), nb); D[i] = bv[s].sum(0) / np.maximum(bf[s].sum(0), 1)
    sd = D.std(0); return m, sd, (D - D.mean(0)) / np.where(sd > 0, sd, np.inf)


def blk(H): return max(60, 2 * H)


def pvals(X, block):
    m, sd, B = boot(X, block); t = m / np.where(sd > 0, sd, np.inf); mx = B.max(1); n = len(B) + 1
    return [(1 + (B[:, i] >= t[i]).sum()) / n for i in range(len(t))], [(1 + (mx >= t[i]).sum()) / n for i in range(len(t))]


# ---------------- the eight lists ----------------
def features(panel, scores, flows, since=0):
    """Everything known at each close: price features, flow features and the context columns. since: first session kept (yyyymmdd), to save memory."""
    import warnings; warnings.filterwarnings('ignore')
    here = os.path.dirname(os.path.abspath(__file__)); src = open(os.path.join(here, 'replay.py')).read().split('# target: forward H-session')[0]
    if since:   # the live list needs no history older than its training rows plus the longest look-back
        import tempfile; Z = np.load(panel, allow_pickle=True); k = Z['dates'] >= since; panel = os.path.join(tempfile.mkdtemp(), 'p.npz'); np.savez(panel, **{n: Z[n][k] if n not in ('codes', 'meta') else Z[n] for n in Z.files})
    g = {}; av = sys.argv; sys.argv = ['replay.py', panel, '20', '/dev/null']; exec(compile(src, 'replay_head', 'exec'), g); sys.argv = av
    T, N, tr, TR, lTR, F, FB, R, ctx, dates, D = (g[k] for k in ('T', 'N', 'tr', 'TR', 'lTR', 'F', 'FB', 'R', 'ctx', 'dates', 'pd')); D = D.DataFrame; g.clear()
    S = np.load(scores); W = np.load(flows, allow_pickle=True); off = len(S['liq']) - T; liq = S['liq'][off:]; codes = np.load(panel, allow_pickle=True)['codes']
    wi = np.searchsorted(W['dates'], dates); wi = np.where((wi < len(W['dates'])) & (W['dates'][np.minimum(wi, len(W['dates']) - 1)] == dates), wi, -1); wc = {c: j for j, c in enumerate(W['codes'])}; cj = np.array([wc.get(c, -1) for c in codes])
    def fl_(k):
        A = W[k]; o = np.full((T, N), np.nan); r = wi >= 0; c = cj >= 0; o[np.ix_(r, c)] = A[np.ix_(wi[r], cj[c])]; return np.where(tr, o, np.nan)
    f = {k: fl_(k) for k in ('buy_I_Value', 'buy_N_Value', 'sell_I_Value', 'sell_N_Value', 'buy_CountI', 'sell_CountI')}
    S_ = lambda a, w: D(a).rolling(w, min_periods=int(w * .6)).sum().to_numpy()
    div = lambda a, b: np.where(b > 0, a / np.where(b > 0, b, 1), np.nan); fl = {}
    for w in (5, 20, 60, 120):
        v = S_(f['buy_I_Value'] + f['buy_N_Value'], w); fl[f'inst{w}'] = div(S_(f['buy_N_Value'] - f['sell_N_Value'], w), v)
        a = div(S_(f['buy_I_Value'], w), S_(f['buy_CountI'], w)); b = div(S_(f['sell_I_Value'], w), S_(f['sell_CountI'], w)); q = div(a, b)
        fl[f'pow{w}'] = np.log(np.where(q > 0, q, np.nan)); fl[f'ind{w}'] = div(S_(f['buy_I_Value'], w), v)
    fl['dinst'] = fl['inst20'] - fl['inst60']; fl['dpow'] = fl['pow20'] - fl['pow60']
    for k in fl: fl[k] = np.where(tr & liq, fl[k], np.nan)
    flr = {k + '_r': D(np.where(liq, fl[k], np.nan)).rank(axis=1, pct=True).to_numpy() - 0.5 for k in fl}
    P = [np.clip(F.pop(k), -50, 50).astype(np.float32) for k in FB] + [R.pop(k).astype(np.float32) for k in list(R)]
    PF = P + [np.clip(fl[k], -50, 50).astype(np.float32) for k in fl] + [v.astype(np.float32) for v in flr.values()]; C = [ctx[k] for k in ctx]
    cov = np.isfinite(fl['inst60']) & liq
    return dict(T=T, N=N, dates=dates, codes=codes, tr=tr, TR=TR, lTR=lTR, D=D, liq=liq, S=S, fl=fl, P=P, PF=PF, tf=int(np.argmax(cov.sum(1) >= 20)),
                X=lambda cols, t, js: np.column_stack([c[t, js] for c in cols] + [np.full(len(js), c[t]) for c in C]).astype(np.float32))


def target(G, H):
    """Rank of each liquid name's return from the next close to H sessions after it, among the liquid names of the day (-0.5 … 0.5)."""
    T, N, D, liq = G['T'], G['N'], G['D'], G['liq']; LT = D(np.where(G['tr'], G['lTR'], np.nan)).ffill().to_numpy(); y = np.full((T, N), np.nan); y[:T - 1 - H] = LT[1 + H:] - LT[1:T - H]
    return D(np.where(liq, y, np.nan)).rank(axis=1, pct=True).to_numpy() - 0.5


def rows(G, cols, y, lo, t, H):
    """Training rows for a model used from session t on: outcomes that had ended EMB sessions before t."""
    xs = []; ys = []
    for s in range(lo, t - (1 + H) - EMB, STRIDE):
        js = np.where(G['liq'][s] & np.isfinite(y[s]))[0]
        if len(js) >= 20: xs.append(G['X'](cols, s, js)); ys.append(y[s, js])
    return np.vstack(xs), np.concatenate(ys)


def boost(xs, ys):
    from sklearn.ensemble import HistGradientBoostingRegressor as GB
    return GB(max_iter=150, max_depth=3, learning_rate=0.05, min_samples_leaf=500, early_stopping=False, random_state=1).fit(xs, ys)


def build(panel, scores, flows, out):
    G = features(panel, scores, flows); T, N, tr, TR, lTR, D, liq, S, fl, P, PF, X, dates = (G[k] for k in ('T', 'N', 'tr', 'TR', 'lTR', 'D', 'liq', 'S', 'fl', 'P', 'PF', 'X', 'dates'))
    ma = D(TR).rolling(200).mean().to_numpy(); r250 = np.full((T, N), np.nan); r250[250:] = lTR[250:] - lTR[:-250]; old = np.cumsum(tr, 0) >= 250
    raw = dict(inst60=fl['inst60'], pow60=fl['pow60'], rev250=np.where(old, -r250, np.nan), rank20=S['rank20'].astype(float)); L = {k: top_share(v, liq) for k, v in raw.items()}
    up = np.zeros((T, N), bool); up[220:] = (TR[220:] > ma[220:]) & (ma[220:] > ma[200:-20]); L['slow'] = up & liq & old
    t0 = int(np.searchsorted(dates, START)); print('flow features from', dates[G['tf']])
    for H in HS:
        y = target(G, H); sc = {k: np.full((T, N), np.nan) for k in ('ridgeP', 'ridgePF', 'gbmPF')}; M = {}
        for t in range(t0, T):
            if (t - t0) % REFIT == 0:
                for nm, cols, lo in (('ridgeP', P, FIRST), ('ridgePF', PF, G['tf']), ('gbmPF', PF, G['tf'])):
                    xs, ys = rows(G, cols, y, lo, t, H)
                    if nm == 'gbmPF': M[nm] = boost(xs, ys)
                    else:
                        mu = np.nan_to_num(np.nanmean(xs, 0)); sd = np.nanstd(xs, 0); sd[~(sd > 0)] = 1; Q = np.clip(np.nan_to_num((xs - mu) / sd), -5, 5).astype(float); A = np.c_[np.ones(len(Q)), Q]
                        W = A.T @ A; W[1:, 1:] += 10 * len(Q) / 1000 * np.eye(Q.shape[1]); M[nm] = (mu, sd, np.linalg.solve(W, A.T @ ys))
                if (t - t0) % 1200 == 0: print(H, dates[t], len(ys), flush=True)
            js = np.where(liq[t])[0]
            if not len(js): continue
            for nm, cols in (('ridgeP', P), ('ridgePF', PF)):
                mu, sd, b = M[nm]; sc[nm][t, js] = b[0] + np.clip(np.nan_to_num((X(cols, t, js) - mu) / sd), -5, 5) @ b[1:]
            sc['gbmPF'][t, js] = M['gbmPF'].predict(X(PF, t, js))
        for nm in sc: L[f'{nm}_{H}'] = top_share(sc[nm], liq)
    np.savez_compressed(out, **L); print('lists', {k: round(float(v[t0:].sum(1).mean()), 1) for k, v in L.items()})


def placebo(panel, scores, out, sets=200):
    """How often does a list drawn from a meaningless slow-moving score look significant at 5%? (one buying day, no price limit)"""
    d, tr, TR, S = load(panel, scores); liq = S['liq']; T, N = tr.shape; t0 = int(np.searchsorted(d, START)); res = {}
    for H in HS:
        rng = np.random.default_rng(100 + H); p1 = []; p2 = []; rho = 0.5 ** (1 / 60); y4 = d >= 20210321
        for b in range(0, sets, 20):
            L = {}
            for i in range(20):
                z = rng.standard_normal(N); A = np.zeros((T, N), bool)
                for t in range(t0, T):
                    z = rho * z + (1 - rho * rho) ** .5 * rng.standard_normal(N); js = np.where(liq[t])[0]; A[t, js[np.argsort(-z[js])[:int(round(TOP * len(js)))]]] = True
                L[i] = A
            R = excess(L, liq, tr, S['UQ'], S['DQ'], TR, H, (1,), t0); X = np.column_stack([R[i, 'none', 1][1] for i in range(20)])
            p1 += pvals(X[t0:T - 1 - H], blk(H))[0]; w = np.where(y4)[0]; p2 += pvals(X[w[0]:T - 1 - H], blk(H))[0]
        res[H] = {'all': {a: float(np.mean(np.array(p1) <= a)) for a in (.01, .02, .03, .04, .05)}, 'y1400': {a: float(np.mean(np.array(p2) <= a)) for a in (.01, .02, .03, .04, .05)},
                  'q5': [float(np.quantile(p1, .05)), float(np.quantile(p2, .05))]}; print(H, res[H], flush=True)
    json.dump(res, open(out, 'w'))


def test(panel, scores, lists, out, thr=None):
    d, tr, TR, S = load(panel, scores); liq = S['liq']; T = len(d); t0 = int(np.searchsorted(d, START)); Z = np.load(lists); last = int(d[-1])
    thr = thr or {str(H): [ALPHA, ALPHA] for H in HS}; rows = []; win = {}
    eras = (('pre', START, 20210321), ('y1400', 20210321, 99999999), ('m12', last - 10000, 99999999)); y4 = int(np.searchsorted(d, 20210321))
    for H in HS:
        days = tuple(range(1, min(DM, H // 2) + 1)); L = {k: Z[k] if k in Z.files else Z[f'{k}_{H}'] for k in SIG}
        R = excess(L, liq, tr, S['UQ'], S['DQ'], TR, H, days, t0); RS = excess(L, liq, tr, S['UQ'], S['DQ'], TR, H, (1, days[-1]), t0, 0.5); cs = [(k, li) for k in SIG for li in LIM]
        for dd in days:
            X = np.column_stack([R[k, li, dd][1] for k, li in cs]); _, pf = pvals(X[t0:T - 1 - H], blk(H)); p4, _ = pvals(X[y4:T - 1 - H], blk(H)); p1, _ = pvals(X[t0:T - 1 - H], blk(H))
            for i, (k, li) in enumerate(cs):
                a, x, n = R[k, li, dd]; r = dict(sig=k, H=H, limit=li, d=dd, p=p1[i], pFam=min(1.0, pf[i] * len(HS)), p1400=p4[i])
                for nm, lo, hi in eras:
                    f = (d >= lo) & (d < hi) & np.isfinite(x); r[nm] = dict(days=int(f.sum()), names=float(n[f].mean()), net=float(a[f].mean()), exc=float(x[f].mean()), pos=float((x[f] > 0).mean()))
                if (k, li, dd) in RS: r['stressExc'] = float(np.nanmean(RS[k, li, dd][1]))
                r['g1'] = all(r[e]['net'] > 0 for e, _, _ in eras); r['g2'] = all(r[e]['exc'] > 0 for e, _, _ in eras)
                r['g3'] = r['pFam'] <= thr[str(H)][0]; r['g4'] = r['p1400'] <= thr[str(H)][1]; r['ok'] = r['g1'] and r['g2'] and r['g3'] and r['g4']; rows.append(r)
        for k, li in cs:
            w = 0
            while w + 1 in days and next(r for r in rows if (r['sig'], r['H'], r['limit'], r['d']) == (k, H, li, w + 1))['ok']: w += 1
            win[f'{k}|{H}|{li}'] = w
        print(H, {k: v for k, v in win.items() if v}, flush=True)
    json.dump(dict(v=1, asOf=last, cost=COST, cases=len(win), thr=thr, window=win, rows=rows), open(out, 'w'), default=lambda v: v.item())


if __name__ == '__main__':
    a = sys.argv
    if a[1] == 'scores': build(*a[2:6])
    elif a[1] == 'placebo': placebo(*a[2:5])
    else: test(*a[2:6], thr=json.load(open(a[6])) if len(a) > 6 else None)
