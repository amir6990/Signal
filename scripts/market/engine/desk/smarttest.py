"""smarttest.py: the tests of docs/SMART_MONEY.md. Research only; changes nothing in the app.
Usage: python3 -I smarttest.py alone  X.npz ctx.npz scores.npz out.json        tests 1 and 2 (each indicator alone, and beyond price)
       python3 -I smarttest.py index  X.npz ctx.npz out.json smi.npz            test 3 (walk-forward scores, probability, highest and lowest fifth)
       python3 -I smarttest.py more   X.npz ctx.npz smi.npz calib.npz out.json  tests 4, 5a, 5c and 6
       python3 -I smarttest.py medium panel.npz scores.npz medium-flows.npz X.npz out.json    test 5b
       python3 -I smarttest.py pairs X.npz ctx.npz out.json; record alone.json index.json more.json medium.json placebo.json pairs.json smart-record.json
       python3 -I smarttest.py placebo X.npz ctx.npz out.json                   the same machinery on meaningless scores"""
import sys, os, json, numpy as np, importlib.util as u
HERE = os.path.dirname(os.path.abspath(__file__)); s = u.spec_from_file_location('smart', os.path.join(HERE, 'smart.py')); M = u.module_from_spec(s); s.loader.exec_module(M)
HS, REPS = (5, 10, 20, 60), 4000


def blk(H): return max(60, 2 * H)


def boot(X, block, reps=REPS, seed=23):
    """Moving-block bootstrap of column means, joint over columns. Mean, t, one-sided p, two-sided p, both corrected for all columns by the maximum."""
    n, K = X.shape; F = np.isfinite(X); V = np.where(F, X, 0.0); cv = np.vstack([np.zeros(K), np.cumsum(V, 0)]); cf = np.vstack([np.zeros(K), np.cumsum(F, 0)]); st = np.arange(n - block + 1)
    bv = cv[st + block] - cv[st]; bf = cf[st + block] - cf[st]; rng = np.random.default_rng(seed); nb = int(np.ceil(n / block)); m = V.sum(0) / np.maximum(F.sum(0), 1); D = np.empty((reps, K))
    for i in range(reps): q = rng.integers(0, len(st), nb); D[i] = bv[q].sum(0) / np.maximum(bf[q].sum(0), 1)
    sd = np.where(D.std(0) > 0, D.std(0), np.inf); Z = (D - D.mean(0)) / sd; t = m / sd; r = reps + 1; a = np.abs(Z).max(1); b = Z.max(1)
    return dict(m=m, t=t, p1=(1 + (Z >= t).sum(0)) / r, p2=(1 + (np.abs(Z) >= np.abs(t)).sum(0)) / r, f1=(1 + (b[:, None] >= t).sum(0)) / r, f2=(1 + (a[:, None] >= np.abs(t)).sum(0)) / r)


def eras(d): last = int(d[-1]); return dict(pre=(d >= M.START) & (d < 20210321), y1400=d >= 20210321, m12=d >= last - 10000)


def rowcorr(a, b):
    m = np.isfinite(a) & np.isfinite(b); n = m.sum(1); a = np.where(m, a, 0.0); b = np.where(m, b, 0.0); k = np.maximum(n, 1); ma, mb = a.sum(1) / k, b.sum(1) / k
    c = (a * b).sum(1) / k - ma * mb; v = np.sqrt(np.maximum(((a * a).sum(1) / k - ma ** 2) * ((b * b).sum(1) / k - mb ** 2), 1e-18)); return np.where(n >= 20, c / v, np.nan)


def alone(xf, cf, sf, out):
    Z = np.load(xf); C = np.load(cf); d = C['dates']; tr, TR, liq, UQ, DQ = (C[k] for k in ('tr', 'TR', 'liq', 'UQ', 'DQ')); T, N = tr.shape; E = eras(d); t0 = int(np.searchsorted(d, M.START)); nxt = M.next_exit(tr, DQ)
    R = {k: M.rank(Z[k], liq) for k in M.IND}
    S = np.load(sf)['rank20']; q = np.full((T, N), np.nan); off = int(Z['k0']); n = min(T, len(S) - off); q[:n] = S[off:off + n]   # the score file starts at the panel's first session
    ctl = M.controls(tr, TR, liq, C['val'], Z['vs5'], q)
    rows, S1, S2 = [], [], []
    for H in HS:
        y = M.rank(M.fwd(tr, TR, UQ, DQ, H, nxt), liq); A = np.column_stack([rowcorr(R[k], y) for k in M.IND]); G = M.beyond(R, ctl, y, 300, H)
        S1.append(A); S2.append(G)
    for nm, SS in (('ic', S1), ('beta', S2)):
        XX = np.column_stack([a[t0:] for a in SS]); keep = np.isfinite(XX).any(0); XX = XX[:, keep]; cs = [c for c, k in zip([(k, H) for H in HS for k in M.IND], keep) if k]; b = boot(XX, blk(60))
        for i, (k, H) in enumerate(cs):
            x = SS[HS.index(H)][:, M.IND.index(k)]; r = dict(test=nm, ind=k, H=H, mean=b['m'][i], t=b['t'][i], p=b['p2'][i], pFam=b['f2'][i])
            for e, f in E.items(): r[e] = float(np.nanmean(x[f]))
            r['ok'] = bool(r['pFam'] <= .05 and len({np.sign(r[e]) for e in E}) == 1); rows.append(r)
    json.dump(rows, open(out, 'w'), default=float); np.savez(out + '.npz', dates=d, beta20=S2[HS.index(20)])


def sides(P, liq, share=M.TOP):
    """Highest and lowest fifth of the day's liquid names by score."""
    q = M.rank(P, liq & np.isfinite(P)) + 0.5; return q > 1 - share, q <= share


def adv(A, y, liq, cost=M.COST, base=None):
    """Daily mean net return of list A and its advantage over the other liquid names (or base)."""
    T = len(y); f = np.isfinite(y) & liq; a = f & A; b = f & (~A if base is None else base); na, nb = a.sum(1), b.sum(1); ok = (na >= 1) & (nb >= 20); v = np.where(f, y, 0.0)
    m = np.where(ok, (v * a).sum(1) / np.maximum(na, 1), np.nan); return m - cost, m - np.where(ok, (v * b).sum(1) / np.maximum(nb, 1), np.nan), na


def index(xf, cf, out, smi, beta=None):
    """beta: the daily coefficients of test 2 (alone's out.npz). With it an indicator enters a refit only if it had by then proved itself beyond price (smart.proved);
    all others weigh zero."""
    from sklearn.ensemble import HistGradientBoostingRegressor as GB
    Z = np.load(xf); C = np.load(cf); d = C['dates']; tr, TR, liq, UQ, DQ = (C[k] for k in ('tr', 'TR', 'liq', 'UQ', 'DQ')); T, N = tr.shape; t0 = int(np.searchsorted(d, M.START)); nxt = M.next_exit(tr, DQ); E = eras(d)
    R = {k: M.rank(Z[k], liq) for k in M.IND}; raw = M.fwd(tr, TR, UQ, DQ, M.H0, nxt); y = M.rank(raw, liq); sets = dict(SMI_I=M.SET_I, SMI_N=M.SET_N, SMI=M.IND)
    if not beta: sets['SMI_g'] = M.IND
    tree = lambda xs, ys: GB(max_iter=150, max_depth=3, learning_rate=0.05, min_samples_leaf=500, early_stopping=False, random_state=1).fit(xs, ys).predict
    SC, coef = M.walk(R, y, liq, t0, sets, np.load(beta)['beta20'] if beta else None, dict(SMI_g=tree)); coef = {k: [[int(d[r]), c] for r, c in v] for k, v in coef.items()}
    beat = M.beats(raw, liq); PB = {k: M.probability(SC[k], beat, t0, M.H0) for k in SC}
    rows, cols, cs = [], [], []
    for H in (10, 20, 60):
        yy = M.fwd(tr, TR, UQ, DQ, H, nxt)
        for k in SC:
            hi, lw = sides(SC[k], liq)
            for sd, A in (('hi', hi), ('lo', lw)): n, x, c = adv(A, yy, liq); cols.append(x if sd == 'hi' else -x); cs.append((k, H, sd, n, x))
    b = boot(np.column_stack(cols)[t0:], blk(60)); b4 = boot(np.column_stack(cols)[np.searchsorted(d, 20210321):], blk(60))
    for i, (k, H, sd, n, x) in enumerate(cs):
        r = dict(score=k, H=H, side=sd, pFam=b['f1'][i], p1400=b4['p1'][i])
        for e, f in E.items(): r[e] = dict(net=float(np.nanmean(n[f])), adv=float(np.nanmean(x[f])), days=int(np.isfinite(x[f]).sum()))
        g = 1 if sd == 'hi' else -1; r['ok'] = bool(all(g * r[e]['adv'] > 0 for e in E) and (sd == 'lo' or all(r[e]['net'] > 0 for e in E)) and r['pFam'] <= .05 and r['p1400'] <= .05); rows.append(r)
    cal = {}
    for k in PB:
        cal[k] = []
        f = np.isfinite(PB[k]) & np.isfinite(beat) & (d >= 20210321)[:, None]; p, h = PB[k][f], beat[f]; q = np.quantile(p, np.linspace(0, 1, 6)); g = np.clip(np.searchsorted(q, p, side='right') - 1, 0, 4)
        for i in range(5):
            if (g == i).any(): cal[k].append([round(float(p[g == i].mean()), 4), round(float(h[g == i].mean()), 4), int((g == i).sum())])
    json.dump(dict(rows=rows, calib1400=cal, coef=coef, names={k: list(v) for k, v in sets.items()}), open(out, 'w'), default=float); np.savez_compressed(smi, dates=d, **{k: v.astype(np.float32) for k, v in SC.items()}, **{'P_' + k: v for k, v in PB.items()})


def placebo(xf, cf, out, sets=200):
    C = np.load(cf); d = C['dates']; tr, TR, liq, UQ, DQ = (C[k] for k in ('tr', 'TR', 'liq', 'UQ', 'DQ')); T, N = tr.shape; t0 = int(np.searchsorted(d, M.START)); nxt = M.next_exit(tr, DQ); res = {}
    for H in (10, 20, 60):
        y = M.fwd(tr, TR, UQ, DQ, H, nxt); rng = np.random.default_rng(100 + H); rho = 0.5 ** (1 / 10); cols = []
        for i in range(sets):
            z = np.empty((T, N), np.float32); z[t0] = rng.standard_normal(N); e = rng.standard_normal((T, N)).astype(np.float32) * (1 - rho * rho) ** .5
            for t in range(t0 + 1, T): z[t] = rho * z[t - 1] + e[t]
            z[:t0] = np.nan; cols.append(adv(sides(z, liq)[0], y, liq)[1])
        X = np.column_stack(cols); a = boot(X[t0:], blk(60), 1000); b = boot(X[np.searchsorted(d, 20210321):], blk(60), 1000); res[H] = dict(all=float((a['p1'] <= .05).mean()), y1400=float((b['p1'] <= .05).mean()), q5=[float(np.quantile(a['p1'], .05)), float(np.quantile(b['p1'], .05))])
        print(H, res[H], flush=True)
    json.dump(res, open(out, 'w'))


def more(xf, cf, smi, calib, out):
    Z = np.load(xf); C = np.load(cf); I = np.load(smi); d = C['dates']; tr, TR, liq, UQ, DQ = (C[k] for k in ('tr', 'TR', 'liq', 'UQ', 'DQ')); T, N = tr.shape; t0 = int(np.searchsorted(d, M.START)); y4 = int(np.searchsorted(d, 20210321)); nxt = M.next_exit(tr, DQ); E = eras(d); J = {}
    P = I['SMI'].astype(float); q = M.rank(P, liq & np.isfinite(P)) + .5; hi, lw = q > .8, q <= .2; ys = {H: M.fwd(tr, TR, UQ, DQ, H, nxt) for H in HS}
    off = int(Z['k0']); K = np.load(calib)
    def cal(k): o = np.full((T, N), np.nan); a = K[k][off:]; n = min(T, len(a)); o[:n] = a[:n]; return o
    era = lambda x: {e: float(np.nanmean(x[f])) for e, f in E.items()}
    # 5a: the short buys, as they are and with each filter
    L = np.nan_to_num(cal('cup5')) >= .2; L &= liq & np.isfinite(q); y = ys[10]; all_, xall, n0 = adv(L, y, liq); cs, cols, rows = [], [], []
    for nm, keep in (('drop lowest third', q > 1 / 3), ('drop lowest fifth', q > .2), ('keep highest half', q > .5)):
        a, x, n = adv(L & keep, y, liq, base=~L); a0 = adv(L, y, liq, base=~L)[0]; cs.append((nm, a, x, n)); cols.append(a - a0)
    b = boot(np.column_stack(cols)[t0:], 60); b4 = boot(np.column_stack(cols)[y4:], 60)
    J['short'] = dict(now=dict(net=era(all_), adv=era(xall), names=float(np.mean(n0[y4:][n0[y4:] > 0]))), cases=[dict(name=nm, net=era(a), adv=era(x), gain=era(cols[i]), names=float(np.mean(n[y4:][n[y4:] > 0])), kept=float(n[y4:].sum() / n0[y4:].sum()), pFam=b['f1'][i], p1400=b4['f1'][i],
                       ok=bool(min(era(cols[i]).values()) > 0 and b4['f1'][i] <= .05)) for i, (nm, a, x, n) in enumerate(cs)])
    # 5c: the lowest fifth against shares with the same sell-queue odds
    g = M.rank(cal('cdn5'), liq) + .5; g = np.where(np.isfinite(g), np.minimum((g * 5), 4.999).astype(int), -1); cols = []; Yd = np.zeros((T, N), bool); dq = DQ.copy()
    for k in range(1, 6): Yd[:-k] |= dq[k:]
    def paired(y):
        o = np.full((T, 5), np.nan); w = np.zeros((T, 5))
        for k in range(5):
            f = np.isfinite(y) & liq & (g == k) & np.isfinite(q); a, bb = f & lw, f & ~lw; ok = (a.sum(1) >= 1) & (bb.sum(1) >= 5); v = np.where(f, y, 0); o[:, k] = np.where(ok, (v * a).sum(1) / np.maximum(a.sum(1), 1) - (v * bb).sum(1) / np.maximum(bb.sum(1), 1), np.nan); w[:, k] = np.where(ok, a.sum(1), 0)
        return np.where(w.sum(1) > 0, np.nansum(o * w, 1) / np.maximum(w.sum(1), 1), np.nan)
    cols = [paired(ys[H]) for H in (5, 10, 20)]; b = boot(-np.column_stack(cols)[t0:], 60); b4 = boot(-np.column_stack(cols)[y4:], 60); yq = paired(np.where(np.isfinite(ys[5]) & ~DQ, Yd.astype(float), np.nan))
    J['sell'] = [dict(H=H, gap=era(c), pFam=b['f1'][i], p1400=b4['f1'][i], ok=bool(max(era(c).values()) < 0 and b4['f1'][i] <= .05)) for i, (H, c) in enumerate(zip((5, 10, 20), cols))]; J['sellQueueGap'] = era(yq)
    # 4: when it works
    with np.errstate(all='ignore'): mk = np.nanmean(np.where(liq & tr, np.diff(np.log(TR), axis=0, prepend=np.log(TR[:1])), np.nan), 1)
    m60 = np.concatenate([np.full(60, np.nan), np.convolve(np.nan_to_num(mk), np.ones(60), 'valid')[1:]]); v = M.rank(M.rmean(np.where(tr, np.log1p(C['val']), np.nan), 60), liq) + .5; r = M.rank(Z['r20'], liq) + .5; uq = M.rsum(np.where(tr, UQ, np.nan).astype(float), 5) > 0; one = M.rmean(C['ncN'].astype(float), 20) <= 1.2; up = (m60 > 0)[:, None] & np.ones((1, N), bool)
    cond = {'market up over 60 sessions': up, 'market down over 60 sessions': ~up, 'most traded third': v > 2 / 3, 'least traded third': v <= 1 / 3, 'price in the top third (20 sessions)': r > 2 / 3, 'price in the middle third': (r > 1 / 3) & (r <= 2 / 3), 'price in the bottom third': r <= 1 / 3, 'a full buy queue in the last 5 sessions': uq, 'about one legal buyer a day': one}
    J['when'] = []
    y = ys[20]; f0 = (d >= M.START)
    for nm, c in cond.items():
        o = dict(when=nm)
        for sd, A in (('hi', hi), ('lo', lw)):
            a, x, n = adv(A & c, y, liq & (c if 'market' in nm else True), base=~A); ok = np.isfinite(x) & f0; o[sd] = dict(n=int(n[ok].sum()), net=float(a[ok].mean()), adv=float(x[ok].mean()), y1400=float(x[ok & E['y1400']].mean()), m12=float(np.nanmean(np.where(ok & E['m12'], x, np.nan)))); w = np.isfinite(y) & A & c & f0[:, None]; o[sd]['lose'] = float((y[w] - M.COST < 0).mean())
        J['when'].append(o)
    lab = {'Accumulation': hi & (r <= 2 / 3), 'Smart Money Inflow': hi & (r > 2 / 3), 'Distribution': lw & (r > 1 / 3), 'Smart Money Outflow': lw & (r <= 1 / 3), 'Neutral': ~hi & ~lw & np.isfinite(q)}; J['labels'] = {}
    for nm, A in lab.items():
        J['labels'][nm] = {}
        for H in (5, 10, 20): a, x, n = adv(A, ys[H], liq); J['labels'][nm][H] = dict(net=era(a), adv=era(x), names=float(n[-250:].mean()))
    # 6: robustness of the index
    # the dates on which the share market was shut and only funds traded, taken out of the calendar before the holding is counted
    J['robust'] = []; cnt = tr.sum(1); usual = np.array([np.median(cnt[max(0, t - 250):t + 1]) for t in range(T)]); real = np.where(cnt >= usual / 3)[0]; yc = np.full((T, N), np.nan); yc[real] = M.fwd(tr[real], TR[real], UQ[real], DQ[real], 20)
    J['closed'] = int((d >= M.START).sum() - (d[real] >= M.START).sum())
    e2 = np.full((T, N), np.nan)
    if 'op' in C.files:   # stricter than the plan: bought at the open of t+2, a price a person can really get
        op = C['op'] / C['cl']
        for t in range(T - 22): e2[t] = np.where(tr[t + 2] & ~UQ[t + 2], TR[nxt[t + 21], np.arange(N)] / (TR[t + 2] * op[t + 2]) - 1, np.nan)
    for nm, yy, msk, cost in (('as tested', ys[20], liq, .0125), ('cost doubled', ys[20], liq, .025), ('more traded half', ys[20], liq & (v > .5), .0125), ('closed dates left out', yc, liq, .0125), ('bought at the open two sessions later', e2, liq, .0125)):
        for sd, A in (('hi', hi), ('lo', lw)): a, x, n = adv(A, yy, msk, cost); bb = boot((x if sd == 'hi' else -x)[y4:, None], 60); J['robust'].append(dict(case=nm, side=sd, net=era(a), adv=era(x), p1400=bb['p1'][0]))
    # share of weekly lists that lose, and by year
    a, x, n = adv(hi, ys[20], liq); J['years'] = {}; jy = d // 10000 - 621 - (d % 10000 < 321)
    for Y in np.unique(jy[t0:]): f = (jy == Y) & np.isfinite(x); J['years'][int(Y)] = [float(x[f].mean()), float(adv(lw, ys[20], liq)[1][f].mean())] if f.sum() > 20 else None
    json.dump(J, open(out, 'w'), default=float)


def medium(panel, scores, flows, xf, out):
    """5b: the weekly list's model with and without the 20 indicators, same settings, same rows; buying days 1, 4, 7."""
    s = u.spec_from_file_location('medium', os.path.join(HERE, 'medium.py')); W = u.module_from_spec(s); s.loader.exec_module(W); G = W.features(panel, scores, flows); Z = np.load(xf); T, N, liq, tr, TR, d, S = (G[k] for k in ('T', 'N', 'liq', 'tr', 'TR', 'dates', 'S'))
    off = int(np.searchsorted(d, Z['dates'][0])); ex = []
    for k in M.IND:
        a = np.full((T, N), np.nan, np.float32); x = Z[k]; n = min(T - off, len(x)); a[off:off + n] = M.rank(x[:n], liq[off:off + n]); ex.append(a)
    t0 = int(np.searchsorted(d, M.START)); y = W.target(G, 20); L = {}
    for nm, cols in (('now', G['PF']), ('with', G['PF'] + ex)):
        P = np.full((T, N), np.nan)
        for r in range(t0, T, W.REFIT):
            m = W.boost(*W.rows(G, cols, y, G['tf'], r, 20))
            for t in range(r, min(r + W.REFIT, T)):
                j = np.where(liq[t])[0]
                if len(j): P[t, j] = m.predict(G['X'](cols, t, j))
            print(nm, d[r], flush=True)
        L[nm] = W.top_share(P, liq)
    n = len(S['liq']); f = lambda a: a[n - T:] if n >= T else np.vstack([a, np.zeros((T - n, N), a.dtype)]); R = W.excess(L, liq, tr, f(S['UQ']), f(S['DQ']), TR, 20, (1, 4, 7), t0); E = eras(d); cols = [R['with', 'none', k][1] - R['now', 'none', k][1] for k in (1, 4, 7)]
    y4 = int(np.searchsorted(d, 20210321)); X = np.column_stack(cols); b = boot(X[t0:T - 21], 60); b4 = boot(X[y4:T - 21], 60); era = lambda x: {e: float(np.nanmean(x[f])) for e, f in E.items()}
    J = [dict(day=k, now=era(R['now', 'none', k][1]), with_=era(R['with', 'none', k][1]), netNow=era(R['now', 'none', k][0]), netWith=era(R['with', 'none', k][0]), gain=era(cols[i]), pFam=b['f1'][i], p1400=b4['f1'][i], ok=bool(min(era(cols[i]).values()) > 0 and b4['f1'][i] <= .05)) for i, k in enumerate((1, 4, 7))]
    json.dump(dict(rows=J, same=float((L['now'] & L['with']).sum() / L['now'].sum())), open(out, 'w'), default=float); np.savez_compressed(out + '.npz', **L)


def pairs(xf, cf, out):
    """The four pairings of price or net flow with buyer strength shown on the page, 20 sessions (after the plan; description, not a rule)."""
    Z = np.load(xf); C = np.load(cf); d = C['dates']; tr, TR, liq, UQ, DQ = (C[k] for k in ('tr', 'TR', 'liq', 'UQ', 'DQ')); t0 = int(np.searchsorted(d, M.START)); E = eras(d); r = M.rank(Z['r20'], liq) + .5; p = M.rank(Z['pw20'], liq) + .5; nf = Z['nf20']; y = M.fwd(tr, TR, UQ, DQ, 20)
    D = dict(lowStrong=(r <= 1 / 3) & (p > 2 / 3), highWeak=(r > 2 / 3) & (p <= 1 / 3), outStrong=(nf < -.05) & (p > 2 / 3), inWeak=(nf > .05) & (p <= 1 / 3)); R = {k: adv(A, y, liq) for k, A in D.items()}; X = np.column_stack([v[1] for v in R.values()]); b = boot(X[t0:], 60); b4 = boot(X[np.searchsorted(d, 20210321):], 60)
    json.dump({k: dict(net={e: float(np.nanmean(v[0][f])) for e, f in E.items()}, adv={e: float(np.nanmean(v[1][f])) for e, f in E.items()}, pFam=b['f2'][i], p1400=b4['f2'][i]) for i, (k, v) in enumerate(R.items())}, open(out, 'w'), default=float)


def record(alone_, index_, more_, medium_, placebo_, pairs_, out):
    """The figures the page shows, taken from the result files."""
    L = lambda f: json.load(open(f)); A, I, O, W, Q, D = map(L, (alone_, index_, more_, medium_, placebo_, pairs_)); r = lambda x, k=4: {a: r(b, k) for a, b in x.items()} if isinstance(x, dict) else round(x, k) if isinstance(x, float) else x; ind = {}
    for x in A:
        if x['H'] == 20: ind.setdefault(x['ind'], {})[x['test']] = r(dict(m=x['mean'], pre=x['pre'], y1400=x['y1400'], m12=x['m12'], p=x['pFam'], ok=x['ok']))
    J = dict(v=1, H=20, cost=M.COST, ind=ind, index=[r({k: v for k, v in x.items()}) for x in I['rows']], calib=I['calib1400'], short=r(O['short']), sell=[r(x) for x in O['sell']], sellQueueGap=r(O['sellQueueGap']), when=[r(x) for x in O['when']], labels=r(O['labels']), robust=[r(x) for x in O['robust']], years=r(O['years']), weekly=[r(x) for x in W['rows']], placebo=Q, pairs=r(D))
    json.dump(J, open(out, 'w'), separators=(',', ':'))


if __name__ == '__main__':
    a = sys.argv; globals()[a[1]](*a[2:])
