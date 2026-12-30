"""tsmom.py: does the rule of Moskowitz, Ooi and Pedersen (2012), the sign of an instrument's own 12-month return in excess of the risk-free rate,
work on Iranian shares, indexes, gold and currencies? The plan (docs/TIME_SERIES_MOMENTUM.md) was fixed before the first result. Research only.
Usage: python3 -I tsmom.py placebo panel.npz scores.npz out.json
       python3 -I tsmom.py shares  panel.npz scores.npz out.json [thresholds.json]     test 1 and the reading-only tables
       python3 -I tsmom.py assets  panel.npz scores.npz ref.json all.json out.json     test 2
       python3 -I tsmom.py add     panel.npz scores.npz calib.npz lists.npz out.json   test 3 (lists.npz from tsmom_lists.py; '-' = daily buys only)"""
import sys, os, re, json, datetime as dt, importlib.util as iu, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
def _lib():
    s = iu.spec_from_file_location('medium', os.path.join(HERE, 'medium.py')); m = iu.module_from_spec(s); s.loader.exec_module(m); return m
M = _lib()
COST, H, BLOCK, START, COM, YR = 0.0125, 20, 250, 20110321, 60, 240
ERAS = (('pre', START, 20210321), ('y1400', 20210321, 99999999), ('m12', None, 99999999))
WB = {2003: 11.675, 2004: 11.7, 2005: 11.777, 2006: 11.56, 2007: 11.6014, 2008: 13.3049, 2009: 13.14, 2010: 11.94}   # World Bank WDI FR.INR.DPST
STEPS = ((20110321, 12.5), (20120125, 20.0), (20140624, 22.0), (20150506, 20.0), (20160217, 18.0), (20160706, 15.0), (20200718, 16.0), (20230130, 20.5))


def day(x): x = int(x); return dt.date(x // 10000, x // 100 % 100, x % 100).toordinal()
def rate(x):
    x = int(x)
    if x < STEPS[0][0]: return WB[min(max(x // 10000, 2003), 2010)]
    return [r for d, r in STEPS if d <= x][-1]
def rf_index(dates, add=0.0, flat=None):
    """Cumulative simple-daily risk-free account at each date (level, starts at 1). add: points on top; flat: a fixed rate instead."""
    o = np.ones(len(dates)); dd = np.array([day(x) for x in dates])
    for i in range(1, len(dates)): o[i] = o[i - 1] * (1 + (flat if flat is not None else rate(dates[i - 1]) + add) / 100 * (dd[i] - dd[i - 1]) / 365)
    return o
def back(dates, months):
    """For each date the last index that lies at least `months` calendar months earlier (-1: none)."""
    dd = np.array([day(x) for x in dates]); return np.searchsorted(dd, dd - round(months * 365.25 / 12), side='right') - 1


def clean_rows(tr):
    """Sessions on which only a few funds traded (market shut) are not sessions."""
    c = tr.sum(1).astype(float); T = len(c); keep = np.ones(T, bool)
    for t in range(T): keep[t] = c[t] >= np.median(c[max(0, t - 60):t + 1]) / 3
    return keep


def not_share(meta):
    """The desk's liquid list also holds a few funds, housing-loan certificates and bonds; a fixed-income fund's low volatility would even give it several times a share's weight."""
    return np.array([str(b) in ('بازار ابزارهای نوین مالی فرابورس', 'بازار ابزارهای نوین مالی') or (str(b) == "-'" and str(s) not in ('شتبریز', 'فساپ', 'سیمکات', 'شوش', 'سپرده')) or bool(re.match(r'تسه\d', str(s))) or str(s) in ('پتروما', 'مدیر', 'ومدکو2') for s, _, b in meta])


def LR():
    import os, importlib.util as u   # by path: this folder holds a queue.py
    s = u.spec_from_file_location('lockrisk', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lockrisk.py')); m = u.module_from_spec(s); s.loader.exec_module(m); return m


def load(panel, scores):
    Z = np.load(panel, allow_pickle=True); S = LR().strict(Z, np.load(scores)); n = len(S['liq']); ret = Z['ret'][:n].astype(float); tr = np.isfinite(ret); k = clean_rows(tr)
    # the return of a dropped session is folded into the next kept one through the level, so nothing is lost
    TR = np.cumprod(1 + np.nan_to_num(ret), 0)[k]; tr = tr[k]
    return dict(d=Z['dates'][:n][k], tr=tr, TR=TR, liq=S['liq'][k] & ~not_share(Z['meta']), UQ=S['UQ'][k], DQ=S['DQ'][k], keep=k, codes=Z['codes'], n=n)


def ewvol(TR, tr):
    """Ex-ante annualised volatility (paper, equation 1): exponentially weighted squared deviations, centre of mass 60 sessions, traded sessions only, known at the close of t."""
    T, N = TR.shape; r = np.zeros((T, N)); r[1:] = TR[1:] / TR[:-1] - 1; dl = COM / (1 + COM); m = np.zeros(N); v = np.zeros(N); w = np.zeros(N); n = np.zeros(N, int); o = np.full((T, N), np.nan)
    for t in range(1, T):
        k = tr[t]; w[k] = dl * w[k] + 1; a = 1 / np.maximum(w, 1); e = r[t] - m; m = np.where(k, m + a * e, m); v = np.where(k, (1 - a) * (v + a * e * e), v); n += k; o[t] = np.where(n >= 60, np.sqrt(v * YR), np.nan)
    return np.where(o > 1e-4, o, np.nan)


def weight(V): return 1 / np.maximum(V, 0.10)   # 1/σ; a share that hardly moved is not given more than the weight of one with 10% volatility


def signal(P, rf, months):
    """Own return over the past `months` minus the risk-free return of the same days."""
    b = back(P['d'], months); T, N = P['TR'].shape; x = np.full((T, N), np.nan); first = np.where(P['tr'].any(0), P['tr'].argmax(0), T)
    for t in range(T):
        if b[t] >= 0: x[t] = np.where(first <= b[t], P['TR'][t] / P['TR'][b[t]] - rf[t] / rf[b[t]], np.nan)
    return x


def lists_ret(P, L, W, rf, H, base=None, t0=None, d=1):
    """Per list day: net return of the listed names, net return of the other liquid names, risk-free of the days, counts. Weighted by W (None: equal)."""
    T, N = P['tr'].shape; nxt = M.next_exit(P['tr'], P['DQ']); ix = np.arange(N); out = np.full((5, T), np.nan); base = P['liq'] if base is None else base
    for t in range(t0 or 0, T - d - H):
        e = t + d; x = e + H; ok = base[t] & P['tr'][e] & ~P['UQ'][e]; s = ok & L[t]; b = ok & ~L[t]
        if W is not None: ok2 = np.isfinite(W[t]); s &= ok2; b &= ok2
        r = P['TR'][nxt[x], ix] / P['TR'][e] - 1 - COST; w = np.ones(N) if W is None else W[t]
        if s.any(): out[0, t] = (r[s] * w[s]).sum() / w[s].sum()
        if b.sum() >= 5: out[1, t] = (r[b] * w[b]).sum() / w[b].sum()
        out[2, t] = rf[x] / rf[e] - 1; out[3, t] = s.sum(); out[4, t] = b.sum()
    return out


def eras(d): last = int(d[-1]); return [(n, lo if lo else last - 10000, hi) for n, lo, hi in ERAS]
def era_rows(d, R, few=20):
    o = {}
    for nm, lo, hi in eras(d):
        f = (d >= lo) & (d < hi) & np.isfinite(R[0]); g = f & np.isfinite(R[1]) & (R[3] >= few) & (R[4] >= few)
        o[nm] = dict(days=int(f.sum()), net=float(np.mean(R[0][f])) if f.any() else None, rf=float(np.mean(R[2][f])) if f.any() else None, adv=float(np.mean(R[0][g] - R[1][g])) if g.any() else None,
                     advDays=int(g.sum()), names=float(np.mean(R[3][f])) if f.any() else None, others=float(np.mean(R[4][f])) if f.any() else None, posAdv=float(np.mean(R[0][g] > R[1][g])) if g.any() else None)
    return o
def adv(R, few=20): return np.where((R[3] >= few) & (R[4] >= few), R[0] - R[1], np.nan)
def p_of(X, d, lo, block=BLOCK):
    w = np.where(d >= lo)[0]; Y = X[w]; f = np.where(np.isfinite(Y).any(1))[0]; Y = Y[f[0]:f[-1] + 1] if len(f) else Y
    return M.pvals(Y, min(block, len(Y) // 4))


# ---------------- placebo: signals as slow as a 12-month sum, without content ----------------
def placebo(panel, scores, out, sets=200):
    P = load(panel, scores); d = P['d']; T, N = P['tr'].shape; t0 = int(np.searchsorted(d, START)); rf = rf_index(d); W = weight(ewvol(P['TR'], P['tr'])); rng = np.random.default_rng(5); p1 = []; p2 = []
    for b in range(0, sets, 20):
        X = []
        for i in range(20):
            e = rng.standard_normal((T + 250, N)) + 0.7 * rng.standard_normal((T + 250, 1)); c = np.cumsum(e, 0); z = c[250:] - c[:-250]; X.append(adv(lists_ret(P, z > 0, W, rf, H, t0=t0)))
        X = np.column_stack(X); p1 += p_of(X, d, START)[0]; p2 += p_of(X, d, 20210321)[0]
        print(len(p1), np.mean(np.array(p1) <= .05), np.mean(np.array(p2) <= .05), flush=True)
    json.dump({'all': {a: float(np.mean(np.array(p1) <= a)) for a in (.01, .02, .03, .05, .1)}, 'y1400': {a: float(np.mean(np.array(p2) <= a)) for a in (.01, .02, .03, .05, .1)}, 'q5': [float(np.quantile(p1, .05)), float(np.quantile(p2, .05))], 'sets': sets}, open(out, 'w'))


# ---------------- test 1 ----------------
def curve(P, x, rf, d, W, hold=False):
    """Month-end portfolio of liquid names: weight 1/σ among all liquid names; the share of names whose trend is negative sits in cash at the risk-free rate."""
    T, N = P['tr'].shape; mth = d // 100; ends = [t for t in range(T - 1) if mth[t] != mth[t + 1] and d[t] >= START]; nxt = M.next_exit(P['tr'], P['DQ']); ix = np.arange(N); o = []; prev = np.zeros(N)
    for a, b in zip(ends[:-1], ends[1:]):
        e, f = a + 1, b + 1; ok = P['liq'][a] & P['tr'][e] & ~P['UQ'][e] & np.isfinite(W[a]) & np.isfinite(x[a])
        if not ok.any(): continue
        w = np.where(ok, W[a], 0); w = w / w.sum(); g = w if hold else w * (x[a] > 0); r = P['TR'][np.minimum(nxt[f], T - 1), ix] / P['TR'][e] - 1; c = rf[f] / rf[e] - 1
        tn = np.abs(g - prev).sum() / 2; o.append((int(d[f]), float((g * r).sum() + (1 - g.sum()) * c - tn * COST), c, float(g.sum()))); prev = g
    return o
def cstat(o, lo=0, hi=99999999):
    q = [x for x in o if lo <= x[0] < hi]; r = np.array([x[1] for x in q]); c = np.array([x[2] for x in q]); e = np.cumprod(1 + r); pk = np.maximum.accumulate(np.r_[1, e]); y = (day(q[-1][0]) - day(q[0][0])) / 365.25 + 1 / 12
    return dict(months=len(q), ann=float(e[-1] ** (1 / y) - 1), rf=float(np.prod(1 + c) ** (1 / y) - 1), sharpe=float((r - c).mean() / (r - c).std() * 12 ** .5), dd=float((np.r_[1, e] / pk - 1).min()), expo=float(np.mean([x[3] for x in q])))
def shares(panel, scores, out, thr=None):
    thr = thr or [0.05, 0.05]; P = load(panel, scores); d = P['d']; t0 = int(np.searchsorted(d, START)); T, N = P['tr'].shape; V = ewvol(P['TR'], P['tr']); W = weight(V); O = dict(asOf=int(d[-1]), thr=thr, cost=COST); res = {}
    for nm, kw, wt, mo in (('main', {}, W, 12), ('equal', {}, None, 12), ('rf0', dict(flat=0.0), W, 12), ('rf+10', dict(add=10.0), W, 12)):
        rf = rf_index(d, **kw); x = signal(P, rf, mo); R = lists_ret(P, x > 0, wt, rf_index(d), H, base=P['liq'] & np.isfinite(x), t0=t0); A = adv(R)[:, None]; g = era_rows(d, R); r = dict(eras=g, p=p_of(A, d, START)[0][0], p1400=p_of(A, d, 20210321)[0][0])
        r['c1'] = all(g[e]['net'] > g[e]['rf'] for e in g); r['c2'] = all(g[e]['adv'] is not None and g[e]['adv'] > 0 for e in g); r['c3'] = r['p'] <= thr[0] and r['p1400'] <= thr[1]; r['ok'] = r['c1'] and r['c2'] and r['c3']; r.update({k: bool(r[k]) for k in ('c1', 'c2', 'c3', 'ok')}); res[nm] = r; print(nm, json.dumps(r), flush=True)
        if nm == 'main': X0, R0 = x, R
    O['test1'] = res; rf = rf_index(d)
    O['share_pos'] = {int(y): float(np.mean([(X0[t][P['liq'][t]] > 0).mean() for t in np.where((d // 10000 == y) & P['liq'].any(1))[0]])) for y in range(2011, 2027)}
    a = adv(R0); O['years'] = {int(y): [float(np.nanmean(a[d // 10000 == y])) if np.isfinite(a[d // 10000 == y]).any() else None, float(np.nanmean(R0[0][d // 10000 == y])) if np.isfinite(R0[0][d // 10000 == y]).any() else None] for y in range(2011, 2027)}
    S, B = curve(P, X0, rf, d, W), curve(P, X0, rf, d, W, True); n = min(len(S), len(B)); xs = np.array([S[i][1] - S[i][2] for i in range(n)]); xb = np.array([B[i][1] - B[i][2] for i in range(n)])
    O['portfolio'] = {nm: dict(rule=cstat(S, lo, hi), hold=cstat(B, lo, hi)) for nm, lo, hi in eras(d)}; O['portfolio']['all'] = dict(rule=cstat(S), hold=cstat(B))
    be = np.cov(xs, xb)[0, 1] / xb.var(ddof=1); al = xs - be * xb; O['portfolio']['alpha'] = dict(beta=float(be), monthly=float(al.mean()), t=float(al.mean() / (al.std(ddof=2) / n ** .5)), n=n)
    print(json.dumps(O['portfolio']), O['years'], O['share_pos'], flush=True)
    # reading only: grid of look-backs and holdings
    cells = []; cols = []
    for k in (1, 3, 6, 9, 12, 24):
        x = signal(P, rf, k)
        for m in (1, 3, 6, 12): R = lists_ret(P, x > 0, W, rf, 20 * m, base=P['liq'] & np.isfinite(x), t0=t0); cells.append(dict(k=k, h=m, eras={e: [v['net'], v['rf'], v['adv']] for e, v in era_rows(d, R).items()})); cols.append(adv(R))
    X = np.column_stack(cols); p, pf = p_of(X, d, START); p4, pf4 = p_of(X, d, 20210321)
    for i, c in enumerate(cells): c.update(p=p[i], pFam=pf[i], p1400=p4[i], pFam1400=pf4[i]); c['ok'] = bool(pf[i] <= .05 and p4[i] <= .05 and all(v[2] is not None and v[2] > 0 and v[0] > v[1] for v in c['eras'].values()))
    O['grid'] = cells
    for c in cells: print(c['k'], c['h'], {e: [None if z is None else round(z * 100, 2) for z in v] for e, v in c['eras'].items()}, round(c['p'], 3), round(c['pFam'], 3), c['ok'], flush=True)
    # the paper's regression: this month's return / σ on the sign of the return of lag h, standard errors clustered by month
    mth = d // 100; e = np.array([t for t in range(T) if (t == T - 1 or mth[t] != mth[t + 1])]); lm = np.log(P['TR'][e]); q = np.diff(np.exp(lm), axis=0) / np.exp(lm[:-1]) - (rf[e][1:] / rf[e][:-1] - 1)[:, None]; lq = P['liq'][e]; ve = V[e]; reg = {}
    for lo, nm in ((START, 'all'), (20210321, 'y1400')):
        o = []
        for h in range(1, 25):
            num = den = 0; cl = []; xs = []; ys = []; g = []
            for i in range(h + 1, len(q)):
                if d[e[i + 1]] < lo: continue
                j = lq[i] & np.isfinite(ve[i]) & (q[i - h] != 0)
                if j.sum() < 5: continue
                xs.append(np.sign(q[i - h][j])); ys.append(q[i][j] / ve[i][j]); g.append(np.full(j.sum(), i))
            x_, y_, g_ = map(np.concatenate, (xs, ys, g)); A = np.c_[np.ones(len(x_)), x_]; iA = np.linalg.inv(A.T @ A); b = iA @ A.T @ y_; u = (y_ - A @ b)[:, None] * A; s = np.array([u[g_ == k].sum(0) for k in np.unique(g_)]); vc = iA @ (s.T @ s) @ iA; o.append(float(b[1] / vc[1, 1] ** .5))
        reg[nm] = o
    O['lagT'] = reg; print({k: [round(z, 1) for z in v] for k, v in reg.items()}); json.dump(O, open(out, 'w'))


# ---------------- test 2 ----------------
def tidy(rows, lim=0.3):
    r = [x for x in rows if x and x[1] > 0]; o = []
    for i in range(len(r)):
        w = sorted(x[1] for x in r[max(0, i - 5):i] + r[i + 1:i + 6]); m = w[len(w) // 2] if w else r[i][1]
        if abs(np.log(r[i][1] / m)) <= np.log(1 + lim): o.append(r[i])
    return o
def one(rows, rt, months=12, add=0.0, flat=None):
    """Daily excess returns of one series: rule (in after a month end with a positive 12-month excess return, from the next close), hold, paper's long-short scaled to 40%."""
    d = np.array([int(x[0]) for x in rows]); c = np.array([float(x[1]) for x in rows]); rf = rf_index(d); rs = rf_index(d, add, flat); b = back(d, months); n = len(d); r = np.r_[0, c[1:] / c[:-1] - 1]; f = np.r_[0, rf[1:] / rf[:-1] - 1]
    sig = np.where(b >= 0, c / c[np.maximum(b, 0)] - rs / rs[np.maximum(b, 0)], np.nan); me = np.r_[d[1:] // 100 != d[:-1] // 100, False]; V = ewvol(c[:, None], np.ones((n, 1), bool))[:, 0]
    p = np.zeros(n); q = np.zeros(n); on = np.nan; sz = 0.0; st = None
    for t in range(n):
        if me[t] and np.isfinite(sig[t]) and np.isfinite(V[t]): on = float(sig[t] > 0); sz = .4 / V[t]; st = t if st is None else st
        p[t] = on if on == on else 0; q[t] = (2 * on - 1) * sz if on == on else 0
    if st is None: return None
    h = np.r_[0, 0, p[:-2]]; g = np.r_[0, 0, q[:-2]]; s = st + 2; k = np.abs(np.diff(np.r_[0, h])) / 2 * rt; kg = np.abs(np.diff(np.r_[0, g])) / 2 * rt
    return dict(d=d[s:], h=h[s:], x=(h * (r - f) - k)[s:], x2=(h * (r - f) - 2 * k)[s:], b=(r - f)[s:], ls=(g * (r - f))[s:], lsn=(g * (r - f) - kg)[s:], f=f[s:], now=dict(asOf=int(d[-1]), ex12=float(sig[-1]), on=int(p[-1])))
def pool(Q, k):
    m = {}
    for q in Q:
        for a, v in zip(q['d'], q[k]): m.setdefault(int(a), []).append(v)
    return {a: float(np.mean(v)) for a, v in sorted(m.items())}
def shift(Q):
    """Chance that the same holding patterns, all moved together by any number of days, do as well (circular)."""
    ds = sorted({int(a) for q in Q for a in q['d']}); ix = {a: i for i, a in enumerate(ds)}; n = len(ds); G = np.zeros((len(Q), n)); Hh = np.zeros((len(Q), n)); cn = np.zeros(n)
    for z, q in enumerate(Q):
        last = 0; y = {ix[int(a)]: (b, h) for a, b, h in zip(q['d'], q['b'], q['h'])}
        for i in range(n):
            if i in y: G[z, i], last = y[i][0], y[i][1]; cn[i] += 1
            Hh[z, i] = last
    G = G / np.maximum(cn, 1); F = np.fft.rfft(G, axis=1); K = np.fft.rfft(Hh, axis=1); s = np.fft.irfft((F * np.conj(K)).sum(0), n); real = s[0]; o = s[20:n - 19]; return float((1 + (o >= real - 1e-12).sum()) / (len(o) + 1))
def assess(Q, rt):
    x, x2, b, f, h, ls, lsn = (pool(Q, k) for k in ('x', 'x2', 'b', 'f', 'h', 'ls', 'lsn')); ds = list(x); last = ds[-1]; yrs = {}
    def st(m, lo=0):
        r = np.array([m[a] for a in ds if a >= lo]); c = np.array([f[a] for a in ds if a >= lo]); y = (day(last) - day(max(lo, ds[0]))) / 365.25; e = np.cumprod(1 + r + c); pk = np.maximum.accumulate(np.r_[1, e]); return dict(ann=float(e[-1] ** (1 / y) - 1) if e[-1] > 0 else None, exc=float(r.sum() / y), sharpe=float(r.mean() / r.std() * (len(r) / y) ** .5) if r.std() > 0 else 0.0, dd=float((np.r_[1, e] / pk - 1).min()))
    for a in ds: yrs.setdefault(a // 10000, []).append(a)
    yr = {y: (float(np.prod([1 + x[a] for a in v]) - 1), float(np.mean([h[a] for a in v]))) for y, v in yrs.items()}; held = [v[0] for v in yr.values() if v[1] > 0.02]
    r = dict(series=len(Q), first=ds[0], last=last, months=round((day(last) - day(ds[0])) / 30.44), expo=float(np.mean(list(h.values()))), rule=st(x), rule2=st(x2), hold=st(b), ls=st(ls), lsn=st(lsn), y1400=dict(rule=st(x, 20210321), hold=st(b, 20210321)), m12=dict(rule=st(x, last - 10000), hold=st(b, last - 10000)),
             years=yr, last2=float(np.prod([1 + x[a] for a in ds if a // 10000 >= last // 10000 - 1]) - 1), p=shift(Q))
    X = np.array([x[a] for a in ds]); B = np.array([b[a] for a in ds]); mt = np.array([a // 100 for a in ds]); u = np.unique(mt); X = np.array([X[mt == k].sum() for k in u]); B = np.array([B[mt == k].sum() for k in u]); A = np.c_[np.ones(len(u)), B]; be = np.linalg.lstsq(A, X, rcond=None)[0]; e = X - A @ be; r['alpha'] = dict(monthly=float(be[0]), beta=float(be[1]), t=float(be[0] / (np.linalg.inv(A.T @ A)[0, 0] * e.var(ddof=2)) ** .5))
    L = dict(months=r['months'] >= 60, exc=r['rule']['exc'] > 0, cost2=r['rule2']['exc'] > 0, years=len(held) > 0 and np.mean([v > 0 for v in held]) >= 0.6, last2=r['last2'] > 0, dd=r['rule']['dd'] >= r['hold']['dd'], p=r['p'] <= 0.015); r['lines'] = {k: bool(v) for k, v in L.items()}; r['ok'] = all(L.values()); return r
def classes(P, ref, allj):
    S = ref['series']; tk = json.load(open(allj)) if isinstance(allj, str) else allj; k = tk['k']; ind = {r[0]: r[k.index('ind')] for r in tk['r']}; d, TR, liq = P['d'], P['TR'], P['liq']; T, N = TR.shape; r = np.zeros((T, N)); r[1:] = TR[1:] / TR[:-1] - 1
    def basket(sel, need):
        o = []; lv = 1.0; on = False
        for t in range(1, T):
            j = liq[t - 1] & sel; n = j.sum()
            if n >= need: on = True
            if on: lv *= 1 + (r[t, j].mean() if n else 0.0); o.append([int(d[t]), lv])
        return o
    lab = np.array([ind.get(str(c), '') for c in P['codes']]); I = {}
    for q in sorted(set(lab) - {''}):
        s = lab == q
        if (liq[:, s].sum(1) >= 5).sum() >= 240 * 6: I[q] = basket(s, 5)
    return {'market': (0.0125, {'tedpix': tidy(S['tedpix']), 'equal': basket(np.ones(N, bool), 20)}), 'industry': (0.0125, I), 'gold': (0.02, {q: tidy(S[q]) for q in ('gold18', 'g:geram24', 'g:mesghal', 'g:sekee', 'g:sekeb', 'g:nim', 'g:rob', 'g:gerami')}), 'fx': (0.02, {q: tidy(S[q]) for q in ('usd', 'g:crypto-tether-irr', 'g:price_eur', 'g:price_aed')})}
def assets(panel, scores, reff, allj, out):
    P = load(panel, scores); C = classes(P, json.load(open(reff)), allj); O = {}
    for c, (rt, S) in C.items():
        O[c] = {}
        for nm, kw in (('main', {}), ('rf0', dict(flat=0.0)), ('rf+10', dict(add=10.0)), ('k1', dict(months=1)), ('k3', dict(months=3)), ('k6', dict(months=6)), ('k9', dict(months=9)), ('k24', dict(months=24))):
            Q = {k: one(v, rt, **kw) for k, v in S.items()}; Q = {k: v for k, v in Q.items() if v}; r = assess(list(Q.values()), rt); O[c][nm] = r
            if nm == 'main': r['each'] = {k: dict(assess([v], rt), now=v['now']) for k, v in Q.items()}
            print(c, nm, 'OK' if r['ok'] else 'no ' + ','.join(k for k, v in r['lines'].items() if not v), {k: r[k] for k in ('first', 'months', 'expo', 'p', 'last2')}, 'rule', r['rule'], 'hold', r['hold'], 'ls', r['ls']['sharpe'], 'a', r['alpha'], '1400', r['y1400'], 'm12', r['m12'], flush=True)
    json.dump(O, open(out, 'w'), ensure_ascii=False)


# ---------------- test 3 ----------------
def split(P, base, x, rf, hold, t0, few):
    """Inside a list: the names with a positive 12-month excess return against the dropped ones, and both against the liquid names off the list."""
    liq = P['liq']; k = lists_ret(P, x > 0, None, rf, hold, base=base, t0=t0); full = lists_ret(P, base, None, rf, hold, t0=t0); kept = lists_ret(P, base & (x > 0), None, rf, hold, base=liq & ~(base & ~(x > 0)), t0=t0); D = np.where((k[3] >= few) & (k[4] >= few), k[0] - k[1], np.nan); d = P['d']; o = {}
    for nm, lo, hi in eras(d):
        w = (d >= lo) & (d < hi); f = w & np.isfinite(D); g = w & np.isfinite(full[0]) & np.isfinite(full[1]); z = w & np.isfinite(kept[0]) & np.isfinite(kept[1]); m = lambda a, q: float(np.mean(a[q])) if q.any() else None
        o[nm] = dict(days=int(f.sum()), diff=m(D, f), full=m(full[0] - full[1], g), kept=m(kept[0] - kept[1], z), share=float(np.nansum(k[3][w]) / max(1, np.nansum(k[3][w] + k[4][w]))))
    p = p_of(D[:, None], d, START)[0][0]; return dict(eras=o, p=p, ok=bool(p <= 0.017 and all(v['diff'] is not None and v['diff'] > 0 for v in o.values())))
def add(panel, scores, calib, lists, out):
    P = load(panel, scores); d = P['d']; t0 = int(np.searchsorted(d, START)); rf = rf_index(d); x = signal(P, rf, 12); O = {}
    up = np.load(calib)['cup5'][:P['n']][P['keep']]; B = P['liq'] & np.isfinite(up) & (up >= 0.2); O['short'] = split(P, B, x, rf, 10, t0, 3); O['short30'] = split(P, P['liq'] & np.isfinite(up) & (up >= 0.3), x, rf, 10, t0, 2); print('short', json.dumps(O['short']), '\n30%', json.dumps(O['short30']), flush=True)
    if lists != '-':
        Z = np.load(lists); L = {k: Z[k][:P['n']][P['keep']] & P['liq'] for k in ('gbmPF', 'gbmPFT')}; O['weekly'] = split(P, L['gbmPF'], x, rf, 20, t0, 5); print('weekly', json.dumps(O['weekly']), flush=True); R = {k: lists_ret(P, v, None, rf, 20, t0=t0) for k, v in L.items()}
        D = adv(R['gbmPFT']) - adv(R['gbmPF']); o = {nm: dict(old=float(np.nanmean(adv(R['gbmPF'])[(d >= lo) & (d < hi)])), new=float(np.nanmean(adv(R['gbmPFT'])[(d >= lo) & (d < hi)])), diff=float(np.nanmean(D[(d >= lo) & (d < hi)]))) for nm, lo, hi in eras(d)}
        p = p_of(D[:, None], d, START, 60)[0][0]; O['feature'] = dict(eras=o, p=p, overlap=float(np.mean([(L['gbmPF'][t] & L['gbmPFT'][t]).sum() / max(1, L['gbmPF'][t].sum()) for t in range(t0, len(d) - 1)])), ok=bool(p <= 0.017 and all(v['diff'] > 0 for v in o.values()))); print('feature', json.dumps(O['feature']), flush=True)
    json.dump(O, open(out, 'w'))


if __name__ == '__main__':
    a = sys.argv
    if a[1] == 'placebo': placebo(*a[2:5])
    elif a[1] == 'shares': shares(*a[2:5], thr=json.load(open(a[5])) if len(a) > 5 else None)
    elif a[1] == 'assets': assets(*a[2:7])
    else: add(*a[2:7])
