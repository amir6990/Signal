"""[replay.py: strict point-in-time replay; features and learners copied unchanged from fcast.py]
Walk-forward test of AMMIM-style pooled forecast models for shares (research only; changes nothing in the app).
Question: if each period we buy the shares the model ranks highest, do we beat the equal-weight market and Statistical Centre inflation?
Features: the AMMIM layer 1-4 features that can be built from the panel (close, high, low, traded value, one-price days), each also as a
cross-sectional rank, plus market context (equal-weight market 20/60-session return, breadth). Left out: ZigZag-based features
(dSH, dSL, struct, srDen, srUp, srDn, phase), cmf and vz (no volume in the panel), bbw.
Target: AMMIM T2 median, z = forward H-session log return / (20-session vol * sqrt(H)). Score used for ranking: predicted z * vol * sqrt(H).
Learners: pooled ridge (numpy) and pooled histogram gradient boosting (numpy, 32 bins, 80 trees of depth 3, same design as ammim.js gbmFit).
Training rows: every 5th session.
Walk-forward: expanding window, refit every 120 sessions, training rows end H + 5 sessions before the refit date (purge + embargo).
Portfolio: every H sessions, equal weight of the top decile of eligible liquid shares not in a buy queue on the entry day; held H sessions
on the total-return index (a share that stops trading is carried at its last price). Cost 1.2% per round trip on the share of names changed.
Usage: python3 -I fcast.py panel.npz H out.json [buffer, e.g. 0.3]"""
import sys, json, warnings, numpy as np, pandas as pd, datetime as dt
warnings.filterwarnings('ignore')
Z = np.load(sys.argv[1]); H = int(sys.argv[2]); OUT = sys.argv[3]; START = int(sys.argv[4]) if len(sys.argv) > 4 else 20040101; BUF = 0.0   # buffer: keep a held name while it ranks in the top BUF share
dates = Z['dates']; ret = Z['ret'].astype(np.float64); c = Z['close'].astype(np.float64); hi = Z['hi'].astype(np.float64); lo = Z['lo'].astype(np.float64); val = Z['val'].astype(np.float64)
T, N = ret.shape; tr = np.isfinite(ret); r0 = np.nan_to_num(ret)
TR = np.cumprod(1 + r0, 0); lTR = np.log(TR)
hi = np.where(tr, np.fmax(hi, c), np.nan); lo = np.where(tr, np.fmin(lo, c), np.nan)
oneP = tr & (hi == lo); upQ = oneP & (r0 > 0); dnQ = oneP & (r0 < 0)
D = lambda a: pd.DataFrame(a)
lr = np.where(tr, np.log1p(r0), np.nan)
def rmean(a, w, mp=None): return D(a).rolling(w, min_periods=mp or w).mean().to_numpy()
def rstd(a, w, mp=None): return D(a).rolling(w, min_periods=mp or w).std().to_numpy()
s20 = rstd(lr, 20, 15); s20 = np.where(s20 > 1e-6, s20, np.nan); s60 = rstd(lr, 60, 40); s60 = np.where(s60 > 1e-6, s60, np.nan); s250 = rstd(lr, 250, 150); s250 = np.where(s250 > 1e-6, s250, np.nan)
LTRf = D(np.where(tr, lTR, np.nan)).ffill().to_numpy()
def L(k): return lTR - np.vstack([np.full((k, N), np.nan), lTR[:-k]])
F = {}
F['m1'] = lr / s20
for k in (5, 20, 60, 120): F[f'm{k}'] = L(k) / (s20 * np.sqrt(k))
F['acc'] = F['m20'] - F['m60'] / np.sqrt(3)
hh = D(hi).rolling(250, min_periods=60).max().to_numpy(); ll = D(lo).rolling(250, min_periods=60).min().to_numpy()
F['hi250'] = np.log(c / hh) / s20; F['lo250'] = np.log(c / ll) / s20
v0 = np.where(tr, val, 0.0)
a20 = rmean(v0, 20); a120 = rmean(v0, 120)
F['valTr'] = np.log(np.where((a20 > 0) & (a120 > 0), a20 / np.where(a120 > 0, a120, 1), np.nan))
il = np.where(tr & (val > 0), np.abs(lr) / np.where(val > 0, val, 1), np.nan)
F['illiq'] = np.log(D(il).rolling(20, min_periods=5).mean().to_numpy() * 1e9 + 1e-12)
lock = np.where(upQ, 1.0, np.where(dnQ, -1.0, 0.0)); F['lockBal'] = rmean(lock, 20); F['lockNow'] = lock
F['lv20'] = np.log(s20); F['vr'] = np.log(s20 / s250)
hl = np.where(tr, np.log(hi / lo), np.nan); F['park'] = np.log(np.sqrt(D(hl ** 2).rolling(20, min_periods=10).mean().to_numpy() / (4 * np.log(2))) / s20)
F['trendz'] = L(120) / (s60 * np.sqrt(120)); F['dTrend'] = F['trendz'] - np.vstack([np.full((20, N), np.nan), F['trendz'][:-20]])
F['shock'] = D(np.abs(lr) / s20).rolling(5, min_periods=1).max().to_numpy()
g = D(np.clip(np.nan_to_num(lr), 0, None)).rolling(14).sum().to_numpy(); ls = D(np.clip(-np.nan_to_num(lr), 0, None)).rolling(14).sum().to_numpy()
F['rsi'] = np.where(g + ls > 0, g / np.where(g + ls > 0, g + ls, 1), 0.5)
m20 = rmean(c, 20, 15); sd = rstd(c, 20, 15); F['z20'] = (c - m20) / sd
for w in (20, 60):
    dh = D(hi).rolling(w, min_periods=w // 2).max().to_numpy(); dl = D(lo).rolling(w, min_periods=w // 2).min().to_numpy()
    F[f'don{w}'] = np.where(dh > dl, (c - dl) / np.where(dh > dl, dh - dl, 1), 0.5)
FB = list(F)
for k in FB: F[k] = np.where(tr, F[k], np.nan)
# eligibility: traded >= 60% of the last 60 sessions and at least 250 sessions of history; liquid = top 60% by traded value among eligible
age = np.cumsum(tr, 0); trf = rmean(tr.astype(float), 60)
lv = D(np.where(tr, np.log1p(np.nan_to_num(val)), np.nan)).rolling(60, min_periods=20).mean().to_numpy()
elig = (trf >= 0.6) & (age >= 250) & tr & np.isfinite(s20)
pct = D(np.where(elig, lv, np.nan)).rank(axis=1, pct=True).to_numpy(); liq = elig & (np.nan_to_num(pct) >= 0.4)
# cross-sectional ranks (among eligible) and market context
R = {k + '_r': D(np.where(elig, F[k], np.nan)).rank(axis=1, pct=True).to_numpy() - 0.5 for k in FB}
mkt = np.array([np.nanmean(r0[t, elig[t - 1]]) if t and elig[t - 1].any() else 0.0 for t in range(T)])
lm = np.cumsum(np.log1p(mkt)); ctx = {'mk20': lm - np.r_[np.full(20, np.nan), lm[:-20]], 'mk60': lm - np.r_[np.full(60, np.nan), lm[:-60]]}
ma50 = np.exp(D(lTR).rolling(50).mean().to_numpy()); br = np.where(elig, (TR > ma50).astype(float), np.nan)
ctx['breadth'] = np.array([np.nanmean(br[t][elig[t]]) if elig[t].any() else np.nan for t in range(T)])
NAMES = FB + list(R) + list(ctx); K = len(NAMES)
def X_at(t, js):
    cols = [np.clip(F[k][t, js], -50, 50) for k in FB] + [R[k][t, js] for k in R] + [np.full(len(js), ctx[k][t]) for k in ctx]
    return np.column_stack(cols)
# target: forward H-session log return from the close of t (AMMIM convention), scaled
fwd = np.vstack([LTRf[H:] - LTRf[:-H], np.full((H, N), np.nan)])
zt = fwd / (s20 * np.sqrt(H))
# ---------------- learners ----------------
def standardize_fit(X):
    mu = np.nanmean(X, 0); sdv = np.nanstd(X, 0); sdv[~(sdv > 0)] = 1; mu = np.nan_to_num(mu); return mu, sdv
def ridge_fit(X, y, lam=10.0):
    mu, sdv = standardize_fit(X); Xs = np.nan_to_num((X - mu) / sdv); Xs = np.clip(Xs, -5, 5); A = np.c_[np.ones(len(Xs)), Xs]
    P = A.T @ A; P[1:, 1:] += lam * len(Xs) / 1000 * np.eye(K); b = np.linalg.solve(P, A.T @ y); return ('ridge', mu, sdv, b)
def ridge_pred(M, X):
    _, mu, sdv, b = M; Xs = np.clip(np.nan_to_num((X - mu) / sdv), -5, 5); return b[0] + Xs @ b[1:]
NB = 33
def edges_fit(X):
    E = []
    for j in range(X.shape[1]):
        a = X[:, j]; a = a[np.isfinite(a)]
        E.append(np.unique(np.quantile(a, np.arange(1, 32) / 32)) if len(a) else np.array([]))
    return E
def binize(X, E):
    B = np.zeros(X.shape, np.uint8)
    for j, e in enumerate(E):
        x = X[:, j]; f = np.isfinite(x); B[f, j] = (np.searchsorted(e, x[f], side='left') + 1).astype(np.uint8)
    return B
def gbm_fit(X, y, trees=80, depth=3, lrate=0.08, sub=0.3, lam=1.0, minLeaf=200, seed=12345):
    rng = np.random.default_rng(seed); E = edges_fit(X); B = binize(X, E); n = len(y); base = y.mean(); Fp = np.full(n, base); Ts = []
    for _ in range(trees):
        gr = Fp - y; idx = np.where(rng.random(n) < sub)[0]
        def grow(rows, d):
            G = gr[rows].sum(); Hh = len(rows); leaf = ('L', -G / (Hh + lam))
            if d == 0 or len(rows) < 2 * minLeaf: return leaf
            best = None; Bs = B[rows]; gg = gr[rows]
            for j in range(K):
                gb = np.bincount(Bs[:, j], gg, NB); cb = np.bincount(Bs[:, j], minlength=NB).astype(float)
                gl = np.cumsum(gb)[:-1]; cl = np.cumsum(cb)[:-1]; cr = Hh - cl; ok = (cl >= minLeaf) & (cr >= minLeaf)
                if not ok.any(): continue
                gain = gl ** 2 / (cl + lam) + (G - gl) ** 2 / (cr + lam) - G * G / (Hh + lam); gain[~ok] = -np.inf; b = int(np.argmax(gain))
                if best is None or gain[b] > best[0]: best = (gain[b], j, b)
            if best is None or best[0] <= 1e-9: return leaf
            _, j, b = best; m = Bs[:, j] <= b
            return ('N', j, b, grow(rows[m], d - 1), grow(rows[~m], d - 1))
        t_ = grow(idx, depth); Ts.append(t_); Fp += lrate * tree_pred(t_, B)
    return ('gbm', E, base, Ts, lrate)
def tree_pred(t_, B):
    out = np.zeros(len(B))
    def walk(nd, rows):
        if nd[0] == 'L': out[rows] = nd[1]; return
        m = B[rows, nd[1]] <= nd[2]; walk(nd[3], rows[m]); walk(nd[4], rows[~m])
    walk(t_, np.arange(len(B))); return out
def gbm_pred(M, X):
    _, E, base, Ts, lrate = M; B = binize(X, E); return base + lrate * sum(tree_pred(t_, B) for t_ in Ts)

# ---------------- strict point-in-time replay ----------------
# Same panel (listed and delisted shares; a share enters the universe only once it has traded 250 sessions and is in the eligible set that day).
# At each rebalance t (close of t): scores use features up to t; models were fitted on rows whose H-session outcome ended at least
# H+5 sessions before the last refit. Entry at the close of t+1, only if the share trades that day and is not locked in a buy queue.
# Exit after H sessions; if the share is locked in a sell queue (one-price day, down) or not trading on the exit day, the exit moves to
# the first later day it trades without a sell lock (up to 60 extra sessions; then the last price is used).
# Specs: ridge with lambda 1/10/100, GBM, 120-session momentum, trend z; each at top 10% and top 20%. Ranks of every spec are recorded.
codes = [str(x) for x in Z['codes']]; syms = [str(m[0]) for m in Z['meta']]
import os
NOQ = os.environ.get('NOQ') == '1'; RIDGEONLY = os.environ.get('RIDGEONLY') == '1'
def exit_idx(e, js):
    x = np.full(len(js), min(e + H, T - 1))
    if NOQ: return x
    for i, j in enumerate(js):
        k = x[i]; lim = min(k + 60, T - 1)
        while k < lim and ((not tr[k, j]) or dnQ[k, j]): k += 1
        x[i] = k
    return x
t_start = int(np.searchsorted(dates, START)) + int(os.environ.get('OFFSET', '0')); REFIT = 120; STRIDE = 5; EMB = 5
rebal = list(range(t_start, T - H - 2, H)); train_dates = np.arange(260, T, STRIDE)
LAMS = (1.0, 10.0, 100.0); TOPS = (0.1, 0.2)
MODELS = [f'ridge{int(l)}' for l in LAMS] + ['gbm', 'mom', 'trend']
SPECS = [f'{m}@{q}' for m in MODELS for q in TOPS]
rows = {k: [] for k in SPECS}; held = {k: np.array([], int) for k in SPECS}; ranks = []; last_fit = -10 ** 9; M = {}; ntrain = []
def fit_until(tcut):
    Xs, ys = [], []
    for t in train_dates[train_dates <= tcut]:
        js = np.where(liq[t] & np.isfinite(zt[t]))[0]
        if len(js): Xs.append(X_at(t, js)); ys.append(np.clip(zt[t, js], -5, 5))
    X = np.vstack(Xs); y = np.concatenate(ys)
    out = {f'ridge{int(l)}': ridge_fit(X, y, lam=l) for l in LAMS}; out['gbm'] = ridge_fit(X, y, lam=10.0) if RIDGEONLY else gbm_fit(X, y); return out, len(y)
for t in rebal:
    if t - last_fit >= REFIT:
        M, n_ = fit_until(t - H - EMB); last_fit = t; ntrain.append((int(dates[t]), n_)); print('refit', dates[t], n_, flush=True)
    js = np.where(liq[t])[0]; e = t + 1; js = js[tr[e, js] & ~upQ[e, js]]
    if len(js) < 30: continue
    X = X_at(t, js); sc_ = s20[t, js] * np.sqrt(H)
    sc = {k: ridge_pred(M[k], X) * sc_ for k in M if k.startswith('ridge')}
    sc['gbm'] = (ridge_pred(M['gbm'], X) if RIDGEONLY else gbm_pred(M['gbm'], X)) * sc_; sc['mom'] = np.nan_to_num(F['m120'][t, js], nan=-9); sc['trend'] = np.nan_to_num(F['trendz'][t, js], nan=-9)
    xi = exit_idx(e, js); rr = TR[xi, js] / TR[e, js] - 1
    lret = rr.mean(); allj = np.where(elig[t])[0]; x1 = min(e + H, T - 1); mret = np.mean(TR[x1, allj] / TR[e, allj] - 1)
    snap = {'date': int(dates[t]), 'entry': int(dates[e]), 'n': int(len(js))}
    for m, s in sc.items():
        order = np.argsort(-s); snap[m] = [syms[j] for j in js[order[:max(10, int(len(js) * 0.2))]]]
        for q in TOPS:
            k = f'{m}@{q}'; n_top = max(10, int(round(len(js) * q))); top = order[:n_top]; pick = js[top]
            turn = 1 - len(np.intersect1d(pick, held[k])) / len(pick); held[k] = pick
            gross = rr[top].mean(); hit = float(np.mean(rr[top] > lret))
            rows[k].append([int(dates[t]), int(dates[e]), int(dates[int(np.median(xi[top]))]), gross, lret, mret, turn, hit, len(js)])
    ranks.append(snap)
json.dump({'H': H, 'start': START, 'specs': SPECS, 'cols': ['date', 'entry', 'exit_median', 'gross', 'lret', 'mret', 'turn', 'hit_in_period', 'n'],
           'ntrain': ntrain, 'rows': rows}, open(OUT, 'w'))
json.dump(ranks, open(OUT.replace('.json', '_ranks.json'), 'w'), ensure_ascii=False)
print('done', OUT)
