"""queue.py: can we see a full-day buy or sell lock (صف خرید/فروش) coming? Research only; changes nothing in the app.
Lock definition (fixed here; replay.py's old upQ/dnQ = any one-price day, which also caught funds and tiny moves):
  daily price limit inferred point-in-time per date and board = most common intraday max move (hi/prev close - 1) in (1.5%, 20%) with >= 3 shares;
  full buy lock UQ = traded, hi == lo, and hi/prev close - 1 >= limit - 0.3pt; full sell lock DQ mirrors it with lo.
Targets at the close of t (shares not locked today): new lock tomorrow (h1) and any lock in the next 5 sessions (h5), for buy and sell.
Model: the AMMIM features (replay head) + queue features; pooled GBM (numpy), walk-forward, refit every 120 sessions, rows whose
5-session outcome closed >= 6 sessions before the refit; all positives + 20% of negatives. Baseline: one simple rule per side.
Economic test: top 10 names a day by predicted buy lock (liquid, not locked): buy at the next open if that day is not a full buy lock,
exit at the close 5 sessions later (pushed past sell locks); excess vs the same trade on every liquid unlocked share; 1.25% cost.
Sell side: top 10 by predicted sell lock: return from the next open to 5 sessions later vs the average (negative = loss a holder avoids).
Usage: python3 -I queue.py panel.npz out.json"""
import sys, json, os, numpy as np
PANEL, OUTF = sys.argv[1], sys.argv[2]
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'replay.py')).read().split('# ---------------- strict point-in-time replay')[0]
sys.argv = ['replay.py', PANEL, '5', '/dev/null']; exec(compile(src, 'replay_head', 'exec'))
board = np.array([str(m[2]) for m in Z['meta']]); op = Z['op'].astype(np.float64)
cp = np.vstack([np.full((1, N), np.nan), c[:-1]]); qh = hi / cp - 1; ql = lo / cp - 1; rr = c / cp - 1
limU = np.full((T, N), np.nan); limD = np.full((T, N), np.nan)
UB = np.unique(board)
for t in range(1, T):
    m = tr[t]
    if m.sum() < 3: continue
    def mode(v):
        v = np.round(v[np.isfinite(v)], 3); v = v[(v > 0.015) & (v < 0.2)]
        if len(v) < 3: return np.nan
        u, cn = np.unique(v, return_counts=True); return u[np.argmax(cn)] if cn.max() >= 3 else np.nan
    gu = mode(qh[t, m]); gd = mode(-ql[t, m])
    for b in UB:
        js = np.where(m & (board == b))[0]
        if not len(js): continue
        u = mode(qh[t, js]); dd = mode(-ql[t, js])
        limU[t, js] = u if np.isfinite(u) else gu; limD[t, js] = dd if np.isfinite(dd) else gd
one = tr & (hi == lo)
UQ = one & np.isfinite(limU) & (qh >= limU - 0.003); DQ = one & np.isfinite(limD) & (ql <= -limD + 0.003)
UQ = np.nan_to_num(UQ).astype(bool); DQ = np.nan_to_num(DQ).astype(bool)
eq = elig & (board != 'بازار ابزارهای نوین مالی فرابورس')
# queue features
Q = {}
Q['rOverLim'] = np.where(tr, rr / np.where(limU > 0, limU, 0.05), np.nan)
Q['hiOverLim'] = np.where(tr, qh / np.where(limU > 0, limU, 0.05), np.nan); Q['loOverLim'] = np.where(tr, ql / np.where(limD > 0, limD, 0.05), np.nan)
Q['clPos'] = np.where(tr & (hi > lo), (c - lo) / np.where(hi > lo, hi - lo, 1), 0.5)
Q['opGap'] = np.where(tr, op / cp - 1, np.nan) / np.where(limU > 0, limU, 0.05)
lk = np.where(UQ, 1.0, np.where(DQ, -1.0, 0.0))
def runlen(b):
    o = np.zeros(b.shape); 
    for t in range(1, T): o[t] = np.where(b[t], o[t - 1] + 1, 0)
    return o
Q['upRun'] = runlen(UQ); Q['dnRun'] = runlen(DQ)
Q['lock20'] = rmean(lk, 20); Q['upCnt60'] = rmean(UQ.astype(float), 60); Q['dnCnt60'] = rmean(DQ.astype(float), 60)
Q['valSpike'] = np.log(np.where((v0 > 0) & (a20 > 0), v0 / np.where(a20 > 0, a20, 1), np.nan))
Q['nearUp'] = rmean((tr & (rr >= limU - 0.005)).astype(float), 5); Q['nearDn'] = rmean((tr & (rr <= -limD + 0.005)).astype(float), 5)
Q['stopDays'] = rmean((~tr).astype(float), 20)
QK = list(Q)
for k in QK: Q[k] = np.where(tr, Q[k], np.nan)
mU = np.array([UQ[t, eq[t]].mean() if eq[t].any() else np.nan for t in range(T)]); mD = np.array([DQ[t, eq[t]].mean() if eq[t].any() else np.nan for t in range(T)])
ctx['mktUp'] = mU; ctx['mktDn'] = mD; ctx['mktUp5'] = rmean(mU[:, None], 5)[:, 0]; ctx['mktDn5'] = rmean(mD[:, None], 5)[:, 0]
NAMES = FB + QK + list(R) + list(ctx); K = len(NAMES)
def XQ(t, js):
    cols = [np.clip(F[k][t, js], -50, 50) for k in FB] + [np.clip(Q[k][t, js], -50, 50) for k in QK] + [R[k][t, js] for k in R] + [np.full(len(js), ctx[k][t]) for k in ctx]
    return np.column_stack(cols)
def fwdany(A, h):
    o = np.zeros_like(A, bool)
    for s in range(1, h + 1): o[:-s] |= A[s:]
    o[-h:] = False; return o
Y = {'up_h1': fwdany(UQ, 1), 'up_h5': fwdany(UQ, 5), 'dn_h1': fwdany(DQ, 1), 'dn_h5': fwdany(DQ, 5)}
cand = eq & ~UQ & ~DQ                     # not locked today
valid = np.zeros(T, bool); valid[:T - 6] = True
# exit / entry helpers on the total-return index
def trade(t, js):
    e = t + 1; ok = tr[e, js] & ~UQ[e, js]; js = js[ok]
    if not len(js): return js, np.array([])
    x = np.full(len(js), min(e + 4, T - 1))
    for i, j in enumerate(js):
        k = x[i]; lim = min(k + 60, T - 1)
        while k < lim and ((not tr[k, j]) or DQ[k, j]): k += 1
        x[i] = k
    g = (c[e, js] / op[e, js]) * TR[x, js] / TR[e, js] - 1
    g = np.where(np.isfinite(g) & (op[e, js] > 0), g, 0.0); return js, np.clip(g, -0.9, 3)
T0 = int(np.searchsorted(dates, 20090101)); REF = 120; rng = np.random.default_rng(7)
res = {k: [] for k in Y}; econ = {'up': [], 'dn': [], 'up_rule': [], 'dn_rule': []}; models = {}
for t in range(T0, T - 6):
    if (t - T0) % REF == 0:
        end = t - 6; rows_t = np.arange(260, end, 2)
        for k, y in Y.items():
            XX = []; yy = []
            for s in rows_t:
                js = np.where(cand[s])[0]
                if not len(js): continue
                yv = y[s, js]; keep = yv | (rng.random(len(js)) < 0.2); js = js[keep]
                XX.append(XQ(s, js)); yy.append(y[s, js].astype(float))
            XX = np.vstack(XX); yy = np.concatenate(yy)
            models[k] = gbm_fit(XX, yy, trees=60, depth=3, lrate=0.1, sub=0.3, minLeaf=300)
        print('refit', dates[t], len(yy), flush=True)
    js = np.where(cand[t])[0]
    if len(js) < 30: continue
    X = XQ(t, js); P = {k: gbm_pred(models[k], X) for k in Y}
    for k in Y:
        yv = Y[k][t, js]; p = P[k]; n = len(js); kk = max(5, n // 100)
        top = np.argsort(-p)[:kk]
        # AUC via ranks
        rk = np.argsort(np.argsort(p)) + 1; npos = yv.sum(); auc = (rk[yv].sum() - npos * (npos + 1) / 2) / (npos * (n - npos)) if 0 < npos < n else np.nan
        side = k[:2]; rule = (Q['rOverLim'][t, js] if side == 'up' else -Q['rOverLim'][t, js]) + (Q['clPos'][t, js] if side == 'up' else 1 - Q['clPos'][t, js]) * 0.3
        rtop = np.argsort(-np.nan_to_num(rule, nan=-9))[:kk]
        res[k].append([int(dates[t]), n, int(npos), float(yv[top].mean()), float(yv[rtop].mean()), float(auc), float(yv.mean())])
    lq = js[liq[t, js]]
    if len(lq) >= 30:
        Xl = XQ(t, lq); base_js, base_g = trade(t, lq)
        if len(base_g):
            bm = base_g.mean()
            for side, key in (('up', 'up_h5'), ('dn', 'dn_h5')):
                p = gbm_pred(models[key], Xl); top = lq[np.argsort(-p)[:10]]; tj, tg = trade(t, top)
                ruleS = Q['rOverLim'][t, lq] * (1 if side == 'up' else -1); rtop = lq[np.argsort(-np.nan_to_num(ruleS, nan=-9))[:10]]; rj, rg = trade(t, rtop)
                hitm = Y[key][t, top].mean()
                econ[side].append([int(dates[t]), float(tg.mean() - bm) if len(tg) else np.nan, len(tg), float(hitm), float(bm)])
                econ[side + '_rule'].append([int(dates[t]), float(rg.mean() - bm) if len(rg) else np.nan, len(rg), float(Y[key][t, rtop].mean()), float(bm)])
json.dump({'cols_res': ['date', 'n', 'npos', 'prec_top1pct_model', 'prec_top1pct_rule', 'auc', 'base_rate'], 'res': res,
           'cols_econ': ['date', 'excess_5d_vs_avg', 'n_bought', 'lock_hit', 'avg_ret'], 'econ': econ,
           'lock_rates': {'UQ_per_1e4_elig': float(UQ[eq].mean() * 1e4), 'DQ_per_1e4_elig': float(DQ[eq].mean() * 1e4)},
           'continuation': {'P_up_tomorrow_if_up_today': float(Y['up_h1'][eq & UQ & valid[:, None]].mean()), 'P_dn_tomorrow_if_dn_today': float(Y['dn_h1'][eq & DQ & valid[:, None]].mean())}},
          open(OUTF, 'w'))
print('done', OUTF)
