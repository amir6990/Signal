"""smart.py: money flow, flow strength and the smart-money index of every share (definitions and test plan: docs/SMART_MONEY.md).
Library of the indicators, used by the test (smarttest.py) and by the daily step (smartday.py), so that what is tested is what runs.
Every value at session t uses nothing later than the close of t."""
import os, gzip, json, numpy as np
KEYS = ('buy_I_Volume', 'buy_N_Volume', 'sell_I_Volume', 'sell_N_Volume', 'buy_I_Value', 'buy_N_Value', 'sell_I_Value', 'sell_N_Value', 'buy_CountI', 'buy_CountN', 'sell_CountI', 'sell_CountN')
IND = ('nf5', 'nf20', 'nf60', 'nfmc20', 'nfz5', 'pw5', 'pw20', 'pw60', 'pwz5', 'tk5', 'pwN20', 'cnN20', 'vs5', 'ip20', 'per20', 'perN20', 'abI20', 'abN20', 'cmf20', 'px20')
SET_I = ('nf5', 'nfz5', 'pw5', 'pw20', 'pw60', 'pwz5', 'tk5', 'per20', 'abI20', 'vs5', 'cmf20', 'px20')
SET_N = ('nf20', 'nf60', 'nfmc20', 'pwN20', 'cnN20', 'ip20', 'perN20', 'abN20', 'vs5', 'cmf20')
H0, REFIT, EMB, STRIDE, START, TOP, COST = 20, 120, 5, 5, 20110321, 0.2, 0.0125


def rsum(a, w, frac=0.6):
    """Rolling sum over w rows; NaN where fewer than frac*w values are present."""
    f = np.isfinite(a); v = np.where(f, a, 0.0).astype(np.float64); c = np.cumsum(v, 0); n = np.cumsum(f, 0)
    s = c.copy(); s[w:] -= c[:-w]; m = n.copy(); m[w:] -= n[:-w]; return np.where(m >= int(w * frac), s, np.nan)


def rcount(a, w): n = np.cumsum(np.isfinite(a), 0); m = n.copy(); m[w:] -= n[:-w]; return m
def rmean(a, w, frac=0.6): return rsum(a, w, frac) / np.maximum(rcount(a, w), 1)
def rstd(a, w, frac=0.6): m = rmean(a, w, frac); return np.sqrt(np.maximum(rmean(a * a, w, frac) - m * m, 0))
def div(a, b): return np.where(b > 0, a / np.where(b > 0, b, 1), np.nan)
def lnr(a, b): r = div(a, b); return np.log(np.where(r > 0, r, np.nan))


def rank(a, mask):
    """Day rank among mask, -0.5 .. 0.5 (ties averaged), NaN elsewhere."""
    o = np.full(a.shape, np.nan, np.float32); f = mask & ~np.isnan(a)
    for t in np.flatnonzero(f.any(1)):
        j = np.flatnonzero(f[t]); v = a[t, j]; k = np.argsort(v, kind='stable'); w = v[k]; n = len(j); s = np.flatnonzero(np.r_[True, w[1:] != w[:-1]]); c = np.diff(np.r_[s, n]); o[t, j[k]] = np.repeat(s + (c + 1) / 2, c) / n - 0.5
    return o


def shares_out(changes, dates, codes, now=None):
    """Shares outstanding per session from TSETMC's list of capital changes ({code: [(date, new, old), ...]}); now = {code: shares today} for names without one."""
    S = np.full((len(dates), len(codes)), np.nan, np.float64)
    for j, c in enumerate(codes):
        ch = sorted(changes.get(str(c)) or [])
        if not ch:
            if now and now.get(str(c)): S[:, j] = now[str(c)]
            continue
        S[:, j] = ch[0][2] or np.nan
        for d, new, old in ch: S[np.searchsorted(dates, d):, j] = new
    return np.where(S > 0, S, np.nan)


def clean(F, close, val):
    """Drop a share-day whose two sides differ or whose flow does not equal the share's own trading by more than 2%."""
    b = F['buy_I_Volume'].astype(float) + F['buy_N_Volume']; s = F['sell_I_Volume'].astype(float) + F['sell_N_Volume']
    v = F['buy_I_Value'].astype(float) + F['buy_N_Value']; v = np.where(v > 0, v, b * close)
    ok = (b > 0) & (np.abs(s / np.where(b > 0, b, 1) - 1) <= 0.02) & (np.abs(v / np.where(val > 0, val, np.nan) - 1) <= 0.02)
    return {k: np.where(ok, F[k], np.nan) for k in F}, ok


def indicators(F, close, hi, lo, val, tr, TR, liq, mcap, show=False):
    """show: also for the shares outside the liquid set (figures on the page; the index and its test use the liquid set)."""
    f = {k: v.astype(np.float64) for k, v in F.items()}; close = close.astype(float); val = np.where(tr, val, np.nan).astype(float); X = {}
    B = f['buy_I_Volume'] + f['buy_N_Volume']; net = f['buy_I_Volume'] - f['sell_I_Volume']; cp = np.where(tr, close, np.nan)
    for w in (5, 20, 60): X[f'nf{w}'] = div(rsum(net, w), rsum(B, w))
    X['nfmc20'] = rsum(net * cp, 20) / mcap
    z = lambda a: (a - rmean(a, 250, .5)) / np.where(rstd(a, 250, .5) > 1e-9, rstd(a, 250, .5), np.nan)
    X['nfz5'] = z(X['nf5'])
    def power(g, w): return lnr(div(rsum(f[f'buy_{g}_Volume'] * cp, w), rsum(f['buy_Count' + g], w)), div(rsum(f[f'sell_{g}_Volume'] * cp, w), rsum(f['sell_Count' + g], w)))
    for w in (5, 20, 60): X[f'pw{w}'] = power('I', w)
    X['pwz5'] = z(X['pw5']); X['pwN20'] = power('N', 20)
    tk = lambda w: div(rsum(f['buy_I_Volume'] * cp, w), rsum(f['buy_CountI'], w)); a = lnr(tk(5), tk(120)); a = np.where(liq, a, np.nan)
    import warnings
    with warnings.catch_warnings(): warnings.simplefilter('ignore'); X['tk5'] = a - np.nanmedian(a, 1, keepdims=True)
    X['cnN20'] = np.log1p(rsum(f['buy_CountN'], 20)) - np.log1p(rsum(f['sell_CountN'], 20))
    v0 = np.where(tr, np.nan_to_num(val), 0.0); X['vs5'] = lnr(rsum(v0, 5), rsum(v0, 120) * 5 / 120)
    X['ip20'] = div(rsum(f['buy_N_Volume'] + f['sell_N_Volume'], 20), 2 * rsum(B, 20))
    d = lnr(div(f['buy_I_Volume'], f['buy_CountI']), div(f['sell_I_Volume'], f['sell_CountI'])); X['per20'] = rmean(np.where(np.isfinite(d), d > 0, np.nan).astype(float), 20)
    X['perN20'] = rmean(np.where(np.isfinite(net), net < 0, np.nan).astype(float), 20)
    l20 = np.full(TR.shape, np.nan); l20[20:] = np.log(TR[20:] / TR[:-20]); X['r20'] = np.where(tr, l20, np.nan); r = rank(l20, liq & tr)
    for k, a in (('abI20', X['pw20']), ('abN20', -X['nf20'])):
        q = rank(a, liq & tr); m = np.isfinite(q) & np.isfinite(r); o = np.full(q.shape, np.nan)
        for t in np.where(m.sum(1) >= 20)[0]:
            j = m[t]; x, y = r[t, j], q[t, j]; b = np.cov(x, y, bias=True)[0, 1] / max(x.var(), 1e-9); o[t, j] = y - y.mean() - b * (x - x.mean())
        X[k] = o
    h = np.where(tr, np.fmax(hi, close), np.nan).astype(float); l = np.where(tr, np.fmin(lo, close), np.nan).astype(float); clv = np.where(h > l, (2 * close - h - l) / np.where(h > l, h - l, 1), 0.0)
    X['cmf20'] = div(rsum(np.where(tr, clv * val, np.nan), 20), rsum(val, 20))
    pb = div(f['buy_I_Value'], f['buy_I_Volume']); pv = div(f['buy_I_Value'] + f['buy_N_Value'], B); X['px20'] = rmean(lnr(pb, pv), 20)
    return {k: np.where(tr if show else tr & liq, v, np.nan) for k, v in X.items()}


def next_exit(tr, DQ):
    T, N = tr.shape; o = np.empty((T, N), np.int32); o[T - 1] = T - 1
    for k in range(T - 2, -1, -1): o[k] = np.where(tr[k] & ~DQ[k], k, o[k + 1])
    return o


def fwd(tr, TR, UQ, DQ, H, nxt=None, entry=1):
    """Return from the close of t+entry (NaN if not tradable or a full buy queue) to the close of t+entry... sold H sessions after t+1, or when a sell queue opens."""
    T, N = tr.shape; nxt = next_exit(tr, DQ) if nxt is None else nxt; y = np.full((T, N), np.nan); ix = np.arange(N)
    for t in range(T - 1 - H): e = t + entry; y[t] = np.where(tr[e] & ~UQ[e], TR[nxt[t + 1 + H], ix] / TR[e] - 1, np.nan)
    return y


# ---------------- the index ----------------
def train_rows(X, names, y, liq, lo, t, H):
    xs, ys = [], []
    for s in range(lo, t - (1 + H) - EMB, STRIDE):
        j = np.where(liq[s] & np.isfinite(y[s]) & np.isfinite(X['nf20'][s]))[0]
        if len(j) >= 20: xs.append(np.column_stack([np.nan_to_num(X[k][s, j]) for k in names])); ys.append(y[s, j])
    return np.vstack(xs), np.concatenate(ys)


def proved(B, block=60, chance=0.05):
    """Indicators whose daily coefficient beyond price (test 2; rows = past sessions whose outcome had ended) differs from zero: t of the means of 60-session blocks,
    two-sided, chance divided by the number of indicators. Everything else gets weight zero until it proves itself; one that stops doing so drops out at the next refit."""
    from scipy.stats import t as tdist
    out = []; B = B[np.isfinite(B).any(1)]; n = len(B) // block
    if n < 6: return out
    lim = tdist.ppf(1 - chance / 2 / len(IND), n - 1)
    for i, k in enumerate(IND):
        x = B[len(B) - n * block:, i].reshape(n, block); f = np.isfinite(x).sum(1) >= block / 2
        if f.sum() < 6: continue
        v = np.nanmean(x[f], 1); s = v.std(ddof=1) / np.sqrt(len(v))
        if s > 0 and abs(v.mean() / s) >= lim: out.append(k)
    return out


def ridge(xs, ys, lam=10.0):
    A = np.c_[np.ones(len(xs)), xs].astype(float); W = A.T @ A; W[1:, 1:] += lam * len(xs) / 1000 * np.diag(xs.var(0).clip(1e-9)); return np.linalg.solve(W, A.T @ ys)


def probability(score, beat, t0, H, bins=20, every=20):
    """Score -> chance of beating the day's median liquid share. The map of a day: 20 equal groups of the day's score rank, frequencies over all sessions
    whose outcome had ended, made monotone (pool adjacent violators)."""
    T = len(score); P = np.full(score.shape, np.nan, np.float32); g = np.full(score.shape, -1, np.int8); n = np.zeros((T, bins)); w = np.zeros((T, bins)); f = np.isfinite(score)
    q = rank(score, f) + 0.5; g[f] = np.minimum((q[f] * bins).astype(int), bins - 1)
    for t in range(t0, T):
        ok = f[t] & np.isfinite(beat[t]); n[t] = np.bincount(g[t, ok], minlength=bins); w[t] = np.bincount(g[t, ok], beat[t, ok], minlength=bins)
    cn, cw = np.cumsum(n, 0), np.cumsum(w, 0); m = None
    for t in range(t0, T):
        c = t - (1 + H) - EMB
        if (t - t0) % every == 0 and c > 0 and cn[c].sum() > 20000: m = pav(cw[c] / np.maximum(cn[c], 1), cn[c])
        if m is not None: P[t, f[t]] = m[g[t, f[t]]]
    return P


def pav(v, w):
    b = [[v[0], w[0], 1]]
    for x, y in zip(v[1:], w[1:]):
        b.append([x, y, 1])
        while len(b) > 1 and b[-2][0] > b[-1][0]: x2, y2, k2 = b.pop(); x1, y1, k1 = b.pop(); s = max(y1 + y2, 1e-9); b.append([(x1 * y1 + x2 * y2) / s, y1 + y2, k1 + k2])
    return np.concatenate([[x] * k for x, _, k in b])


def controls(tr, TR, liq, val, vs5, rank20):
    """What the price already says (test 2): day ranks of the 1, 5, 20, 60 and 250-session returns, volatility, traded value, vs5 and the desk's rank20."""
    T, N = tr.shape; lT = np.log(TR); lr = np.where(tr, np.diff(lT, axis=0, prepend=lT[:1]), np.nan)
    def lag(k): o = np.full((T, N), np.nan); o[k:] = lT[k:] - lT[:-k]; return o
    return [rank(a, liq) for a in (lag(1), lag(5), lag(20), lag(60), lag(250), rstd(lr, 20), rmean(np.where(tr, np.log1p(val), np.nan), 60), vs5, rank20)]


def beyond(R, ctl, y, t0, H):
    """Per session the coefficient of each indicator's rank on the later return's rank, next to the controls (test 2). Rows without an outcome stay NaN."""
    T = len(y); G = np.full((T, len(IND)), np.nan); vs = IND.index('vs5')
    for t in range(t0, T - 1 - H):
        j = np.where(np.isfinite(y[t]))[0]
        if len(j) < 40: continue
        W = np.column_stack([np.ones(len(j))] + [np.nan_to_num(c[t, j]) for c in ctl]); K = np.column_stack([np.nan_to_num(R[k][t, j]) for k in IND]); has = np.array([np.isfinite(R[k][t, j]).mean() > .5 for k in IND]); yy = y[t, j]
        Q, _ = np.linalg.qr(W); e = yy - Q @ (Q.T @ yy); L = K - Q @ (Q.T @ K); v = (L * L).sum(0); g = np.where(v > 1e-3, L.T @ e / np.where(v > 1e-3, v, 1), np.nan); g[~has] = np.nan; g[vs] = np.nan; G[t] = g
    return G


def walk(R, y, liq, t0, sets, beta=None, fit=None):
    """Walk-forward scores: refitted every REFIT sessions on outcomes that had ended. beta: an indicator enters a refit only when proved() on the sessions known by then."""
    T, N = liq.shape; lo = int(np.argmax(np.isfinite(R['nf20']).sum(1) >= 20)); SC, coef = {}, {}
    for k, names in sets.items():
        P = np.full((T, N), np.nan); coef[k] = []
        for r in range(t0, T, REFIT):
            use = list(names) if beta is None else [c for c in names if c in proved(beta[:max(0, r - (1 + H0) - EMB)])]
            if not use: coef[k].append([r, {}]); continue
            xs, ys = train_rows(R, use, y, liq, lo, r, H0)
            if fit and k in fit: f = fit[k](xs, ys)
            else: b = ridge(xs, ys); coef[k].append([r, {c: round(float(v), 5) for c, v in zip(use, b[1:])}]); f = lambda q, b=b: b[0] + q @ b[1:]
            for t in range(r, min(r + REFIT, T)):
                j = np.where(liq[t] & np.isfinite(R['nf20'][t]))[0]
                if len(j) >= 20: P[t, j] = f(np.column_stack([np.nan_to_num(R[c][t, j]) for c in use]))
        SC[k] = P
    return SC, coef


def beats(raw, liq):
    """1 where a share's later return beat the median liquid share of its day."""
    import warnings
    with warnings.catch_warnings(): warnings.simplefilter('ignore'); med = np.nanmedian(np.where(liq, raw, np.nan), 1, keepdims=True)
    return np.where(np.isfinite(raw) & liq, raw > med, np.nan)


LABELS = ('Accumulation', 'Smart Money Inflow', 'Distribution', 'Smart Money Outflow', 'Neutral')
def label(score, r20, liq):
    """0..4 = LABELS, -1 without a score."""
    q = rank(score, liq & np.isfinite(score)) + .5; r = rank(r20, liq) + .5; o = np.where(np.isfinite(q), 4, -1); hi, lo = q > 1 - TOP, q <= TOP
    o[hi & (r <= 2 / 3)] = 0; o[hi & (r > 2 / 3)] = 1; o[lo & (r > 1 / 3)] = 2; o[lo & (r <= 1 / 3)] = 3; return o.astype(np.int8), q


def short_gate(cup5, q, liq, tr, TR, UQ, DQ, H=10, back=250):
    """Test 5a kept going: what keeping only the upper half by index did for the short buys (odds of a buy queue 20% or more, sold after 10 sessions), in points a
    signal day over the last `back` sessions whose trades have ended. The filter works while that is above zero (in the test it fell below on 1.3% of days)."""
    L = (np.nan_to_num(cup5) >= .2) & liq & np.isfinite(q); y = fwd(tr, TR, UQ, DQ, H); f = np.isfinite(y) & L; k = f & (q > .5); v = np.where(f, y, 0.0); n, m = f.sum(1), k.sum(1); ok = (n > 0) & (m > 0)
    a, b = (v * k).sum(1) / np.maximum(m, 1), (v * f).sum(1) / np.maximum(n, 1); e = len(y) - 1 - H; w = slice(max(0, e - back), e); g = ok[w]
    if g.sum() < back / 4: return dict(on=False, n=int(g.sum()), gain=None)
    x = float((a[w] - b[w])[g].mean()); return dict(on=bool(x > 0), n=int(g.sum()), gain=round(x, 4), kept=round(float(a[w][g].mean()) - COST, 4), all=round(float(b[w][g].mean()) - COST, 4))
