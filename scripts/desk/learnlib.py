"""learnlib.py: shared measurements for the self-learning loop (monitor.py and learn.py). numpy only.
All measurements use matured rows only: a 5-session label at session t is known once session t+5 has closed, so the last
MATURE sessions of the panel are never scored against their labels (the same 6-session purge the fits use)."""
import numpy as np

MATURE = 6          # sessions a label needs before it counts (5-session horizon + the next close)
H = 10              # BQ10 holding period, sessions
COST = 0.0125       # BQ10 round-trip cost
ENTRY = 0.2         # BQ10 entry: calibrated 5-session buy-lock odds at or above this


def rank_avg(x):
    """Ranks 1..n with ties averaged (numpy only)."""
    o = np.argsort(x, kind='mergesort'); xs = x[o]; r = np.empty(len(x), float)
    b = np.r_[0, np.flatnonzero(np.diff(xs)) + 1, len(x)]
    for a, c in zip(b[:-1], b[1:]): r[o[a:c]] = (a + c + 1) / 2.0
    return r


def auc(score, y):
    y = y.astype(bool); n1 = int(y.sum()); n0 = len(y) - n1
    if n1 < 3 or n0 < 3: return np.nan
    r = rank_avg(score.astype(float)); return float((r[y].sum() - n1 * (n1 + 1) / 2.0) / (n1 * n0))


def session_auc(P, Y, cand, ts):
    """AUC of score P for label Y among the candidates of each session in ts (NaN where too few positives)."""
    out = np.full(len(ts), np.nan)
    for i, t in enumerate(ts):
        m = cand[t] & np.isfinite(P[t])
        if m.sum() > 20: out[i] = auc(P[t, m], Y[t, m])
    return out


def session_logloss(C, Y, cand, ts):
    """Mean log loss of calibrated odds C per session, and the rows behind it."""
    ll = np.full(len(ts), np.nan); n = np.zeros(len(ts), int)
    for i, t in enumerate(ts):
        m = cand[t] & np.isfinite(C[t])
        if m.any():
            p = np.clip(C[t, m].astype(float), 1e-4, 1 - 1e-4); y = Y[t, m].astype(float)
            ll[i] = float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))); n[i] = int(m.sum())
    return ll, n


def zone_calibration(C, Y, cand, ts, lo=ENTRY, block=5, reps=2000, seed=5):
    """Observed vs predicted lock rate in an acting zone (odds >= lo). Rows of one session move together and 5-session labels
    overlap, so the spread of the gap is measured by resampling blocks of sessions, not rows. z = gap / that spread."""
    e = np.zeros(len(ts)); n = np.zeros(len(ts)); ps = np.zeros(len(ts))
    for i, t in enumerate(ts):
        m = cand[t] & np.isfinite(C[t]) & (C[t] >= lo)
        if m.any(): p = C[t, m].astype(float); e[i] = float(np.sum(Y[t, m] - p)); n[i] = m.sum(); ps[i] = p.sum()
    N = n.sum()
    if N == 0: return dict(n=0)
    gap = e.sum() / N; k = len(ts); rng = np.random.default_rng(seed); nb = int(np.ceil(k / block))
    st = rng.integers(0, max(1, k - block + 1), size=(reps, nb)); idx = (st[:, :, None] + np.arange(block)).reshape(reps, -1)[:, :k]
    nn = n[idx].sum(1); g = np.where(nn > 0, e[idx].sum(1) / np.maximum(nn, 1), np.nan); sd = float(np.nanstd(g))
    pred = ps.sum() / N
    return dict(n=int(N), sessions=int((n > 0).sum()), pred=round(float(pred), 4), obs=round(float(pred + gap), 4),
                z=round(float(gap / sd), 2) if sd > 0 else None)


def bq_trades(C, ts, tr, UQ, DQ, TR, liq):
    """BQ10 net outcome per signal day: mean net return of that day's filled entries (NaN if none). Same rule as deskbuild.py."""
    T = tr.shape[0]; out = np.full(len(ts), np.nan); cnt = np.zeros(len(ts), int)
    for i, t in enumerate(ts):
        js = np.where(np.isfinite(C[t]) & (C[t] >= ENTRY) & liq[t])[0]; r = []
        for j in js:
            e = t + 1
            if e > T - 1 or not tr[e, j] or UQ[e, j]: continue
            k = e + H
            if k > T - 1: continue
            while k < T - 1 and (not tr[k, j] or DQ[k, j]): k += 1
            r.append(TR[k, j] / TR[e, j] - 1 - COST)
        if r: out[i] = float(np.mean(r)); cnt[i] = len(r)
    return out, cnt


def order_edge(C, ts, tr, UQ, DQ, TR, liq, k=8, hi=0.3):
    """Does the desk's buy-list order pick better trades than the whole BQ10 list on the same day?
    Desk order (deskbuild.py): odds band >= hi first, then calibrated 5-session buy-lock odds, highest first.
    Only days with more than k names count (otherwise the order changes nothing). Per day: mean net of the first k filled
    entries minus the mean of all filled entries (same-day pairing, so busy and quiet days are not mixed), and the share of
    first-k and all entries that could be bought (not locked in the buy queue at entry). NaN where a day has no filled entry."""
    T = tr.shape[0]; diff = np.full(len(ts), np.nan); ftop = np.full(len(ts), np.nan); fall = np.full(len(ts), np.nan)
    for i, t in enumerate(ts):
        js = np.where(np.isfinite(C[t]) & (C[t] >= ENTRY) & liq[t])[0]
        if len(js) <= k: continue
        o = js[np.lexsort((-C[t, js], -(C[t, js] >= hi).astype(int)))]
        net = {}
        for j in js:
            e = t + 1
            if e > T - 1 or not tr[e, j] or UQ[e, j]: net[int(j)] = np.nan; continue
            x = e + H
            if x > T - 1: net[int(j)] = np.nan; continue
            while x < T - 1 and (not tr[x, j] or DQ[x, j]): x += 1
            net[int(j)] = TR[x, j] / TR[e, j] - 1 - COST
        top = np.array([net[int(j)] for j in o[:k]]); al = np.array(list(net.values()))
        ftop[i] = np.isfinite(top).mean(); fall[i] = np.isfinite(al).mean()
        if np.isfinite(top).any() and np.isfinite(al).any(): diff[i] = np.nanmean(top) - np.nanmean(al)
    return diff, ftop, fall


def block_bootstrap_mean(d, block=5, reps=4000, seed=11):
    """One-sided p-value that the mean of the per-session series d is <= 0 (moving blocks, to respect overlapping labels).
    Returns (mean, p, 5th percentile of the bootstrap mean)."""
    d = np.asarray(d, float); d = d[np.isfinite(d)]; n = len(d)
    if n < 2 * block: return float(np.mean(d)) if n else np.nan, 1.0, np.nan
    rng = np.random.default_rng(seed); nb = int(np.ceil(n / block)); starts = rng.integers(0, n - block + 1, size=(reps, nb))
    idx = (starts[:, :, None] + np.arange(block)[None, None, :]).reshape(reps, -1)[:, :n]
    bm = d[idx].mean(1); m = float(d.mean())
    # centre the bootstrap on zero to get the null distribution of the mean
    p = float(np.mean(bm - m >= m))
    return m, p, float(np.percentile(bm, 5))


def holm(pvals, alpha=0.05):
    """Holm step-down: which hypotheses are rejected at family-wise level alpha."""
    p = np.asarray(pvals, float); o = np.argsort(p); rej = np.zeros(len(p), bool)
    for k, i in enumerate(o):
        if p[i] <= alpha / (len(p) - k): rej[i] = True
        else: break
    return rej
