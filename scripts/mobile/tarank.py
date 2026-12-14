"""tarank.py: three separate priority lists for the iPhone home, each with its own out-of-sample record.

  models    the Action desk's buy list (deskbuild.py BQ10): liquid names with calibrated 5-session buy-lock odds cup5 >= 0.2.
            Read-only here: the list the phone shows comes from actiondesk.json; this file only repeats its record with the
            same harness so the three tabs are measured the same way.
  ta        technical analysis only. Score fixed before any test (research/ta-priority, 14 Dec 2026; no fitted parameter):
              ichi  = (+1 close above the cloud under today's price, -1 below, 0 inside) + (+1 tenkan > kijun, else -1)
                      + (+1 cloud ahead bullish, else -1)                       Ichimoku 9 / 26 / 52 on adjusted bars
              trend = +1 if the last confirmed ZigZag turn (3 x ATR14) is a low, -1 if a high
              room  = (distance to the nearest swing high above - distance to the nearest swing low below) / ATR, clipped +-3, / 3
              score = ichi + trend + room;  the top 8 liquid names a day
  combined  models and technical analysis together, fixed before this test (14 Dec 2026): the mean of the two within-day
            percentile ranks among liquid names, rank(cup5) and rank(ta score); the top 8 a day.
Execution for all three (the desk's own rule): chosen at the close of t; buy at the close of t+1 unless t+1 is a full buy lock or
no trade; sell at the close 10 sessions later, pushed past sell locks / halts; 1.25% round trip. cup5 and the locks are the
champion walk-forward files of the daily desk job (release desk-state), so every day uses only what was known that day.
Usage: python3 -I scripts/mobile/tarank.py panel.npz champion-scores.npz champion-calib.npz out.json"""
import sys, json, numpy as np, pandas as pd
PANEL, SC, CA, OUTJ = sys.argv[1:5]
H, COST, KTOP = 10, 0.0125, 8
Z = np.load(PANEL, allow_pickle=True); S = np.load(SC); C = np.load(CA)
d = Z['dates'].astype(np.int64); T, N = len(d), len(Z['codes']); meta = Z['meta']
close = Z['close'].astype(np.float64); hi = Z['hi'].astype(np.float64); lo = Z['lo'].astype(np.float64); ret = Z['ret'].astype(np.float64)
tr = np.isfinite(ret); TR = np.cumprod(1 + np.nan_to_num(ret), 0)   # traded flag and total-return index, as in replay.py
hi = np.where(tr, np.fmax(hi, close), np.nan); lo = np.where(tr, np.fmin(lo, close), np.nan)
liq, UQ, DQ, limU = S['liq'], S['UQ'], S['DQ'], S['limU']; cup5 = C['cup5'].astype(np.float64)
assert liq.shape == (T, N) and cup5.shape == (T, N), 'panel and champion files differ in shape'

def roll(a, w, fn): return getattr(pd.DataFrame(a).rolling(w, min_periods=w), fn)().to_numpy()
f = np.where(tr, TR / close, np.nan); Ac = np.where(tr, TR, np.nan); Ah = hi * f; Al = lo * f
Acf = pd.DataFrame(Ac).ffill().to_numpy(); Ahf = pd.DataFrame(Ah).ffill().to_numpy(); Alf = pd.DataFrame(Al).ffill().to_numpy()
ten = (roll(Ahf, 9, 'max') + roll(Alf, 9, 'min')) / 2; kij = (roll(Ahf, 26, 'max') + roll(Alf, 26, 'min')) / 2
sA = (ten + kij) / 2; sB = (roll(Ahf, 52, 'max') + roll(Alf, 52, 'min')) / 2
sh = lambda a, k: np.vstack([np.full((k, a.shape[1]), np.nan), a[:-k]])
cA, cB = sh(sA, 26), sh(sB, 26); top = np.fmax(cA, cB); bot = np.fmin(cA, cB)
pos = np.where(Acf > top, 1, np.where(Acf < bot, -1, 0)).astype(float)
ichi = pos + np.where(ten > kij, 1, -1) + np.where(sA > sB, 1, -1)
ichi = np.where(np.isfinite(top) & np.isfinite(kij) & np.isfinite(sB), ichi, np.nan)
pc = sh(Acf, 1); trg = np.fmax(Ahf - Alf, np.fmax(np.abs(Ahf - pc), np.abs(Alf - pc)))
atr = pd.DataFrame(trg).ewm(alpha=1 / 14, adjust=False, min_periods=14).mean().to_numpy()
trend = np.full((T, N), np.nan); room = np.full((T, N), np.nan)
for j in range(N):
    idx = np.where(np.isfinite(Acf[:, j]) & np.isfinite(atr[:, j]))[0]
    if len(idx) < 60: continue
    dirn = 0; hiP = Ahf[idx[0], j]; loP = Alf[idx[0], j]; lastH = []; lastL = []; ext = None
    for t in idx:
        h_, l_, a_ = Ahf[t, j], Alf[t, j], 3 * atr[t, j]
        if dirn == 0:
            hiP = max(hiP, h_); loP = min(loP, l_)
            if hiP - l_ >= a_: lastH.append(hiP); dirn = -1; ext = l_
            elif h_ - loP >= a_: lastL.append(loP); dirn = 1; ext = h_
        elif dirn == 1:
            if h_ > ext: ext = h_
            elif ext - l_ >= a_: lastH.append(ext); dirn = -1; ext = l_
        else:
            if l_ < ext: ext = l_
            elif h_ - ext >= a_: lastL.append(ext); dirn = 1; ext = h_
        if not (lastH or lastL) or not tr[t, j]: continue
        trend[t, j] = 1.0 if dirn == 1 else -1.0
        p = Acf[t, j]; a1 = atr[t, j]
        up = [x for x in lastH[-20:] if x > p]; dn = [x for x in lastL[-20:] if x < p]
        du = (min(up) - p) / a1 if up else 3.0; dd = (p - max(dn)) / a1 if dn else 3.0
        room[t, j] = np.clip(du - dd, -3, 3) / 3
ta = ichi + trend + room

# ---------- per-day lists ----------
def pr(x):   # within-day percentile rank, NaN outside the mask
    return pd.DataFrame(x).rank(axis=1, pct=True).to_numpy()
base = liq & np.isfinite(ta) & np.isfinite(cup5)
cmb = np.where(base, (pr(np.where(base, cup5, np.nan)) + pr(np.where(base, ta, np.nan))) / 2, np.nan)
def topk(score, mask):
    out = np.zeros((T, N), bool)
    for t in range(T):
        js = np.where(mask[t] & np.isfinite(score[t]))[0]
        if len(js) < 30: continue
        out[t, js[np.argsort(-score[t, js], kind='stable')[:KTOP]]] = True
    return out
SEL = dict(models=liq & np.isfinite(cup5) & (cup5 >= 0.2), models8=topk(cup5, liq & (cup5 >= 0.2)) & (cup5 >= 0.2),
           ta=topk(ta, liq), cmb=topk(cmb, base), market=liq & np.isfinite(ta))

# ---------- executable outcome of a buy chosen at the close of t ----------
ok = tr & ~DQ; nxt = np.full((T, N), T - 1)
for t in range(T - 2, -1, -1): nxt[t] = np.where(ok[t], t, nxt[t + 1])
NET = np.full((T, N), np.nan); FILL = np.zeros((T, N), bool)
for t in range(0, T - 1 - H):
    e = t + 1; k = nxt[e + H]; fl = tr[e] & ~UQ[e]; JJ = np.arange(N)
    FILL[t] = fl; NET[t] = np.where(fl, TR[k, JJ] / np.where(fl, TR[e], 1) - 1 - COST, np.nan)
ERAS = (('y1400', 20210321, 99999999), ('m12', 20251208, 99999999))
def tt(x): x = np.asarray(x, float); return float(x.mean() / (x.std(ddof=1) / np.sqrt(len(x)))) if len(x) > 2 else float('nan')
def stats(M):
    out = {}; M = M.copy(); M[:260] = False; M[T - 1 - H:] = False
    for era, a, b in ERAS:
        rows = M & ((d >= a) & (d < b))[:, None]; filled = rows & FILL; x = NET[filled]
        if len(x) < 10: continue
        dm = np.array([NET[t][filled[t]].mean() for t in range(T) if filled[t].any()]); nov = dm[::H]
        out[era] = dict(n=int(len(x)), fill=round(float(filled.sum() / rows.sum()), 3), hit=round(float((x > 0).mean()), 3), avg=round(float(x.mean()), 4),
                        p10=round(float(np.percentile(x, 10)), 4), p90=round(float(np.percentile(x, 90)), 4), days=int(len(dm)), t_nonoverlap=round(tt(nov), 2))
    return out
EV = {k: stats(v) for k, v in SEL.items()}
def excess(M):   # paired by day against every liquid name
    out = {}
    for era, a, b in ERAS:
        ex = []
        for t in range(260, T - 1 - H):
            if not (a <= d[t] < b): continue
            s = M[t] & FILL[t]; m = SEL['market'][t] & FILL[t]
            if s.any() and m.any(): ex.append(NET[t][s].mean() - NET[t][m].mean())
        ex = np.array(ex); nov = ex[::H]
        if len(nov) > 5: out[era] = dict(avg=round(float(ex.mean()), 4), beat=round(float((nov > 0).mean()), 3), t_nonoverlap=round(tt(nov), 2))
    return out
for k in ('models', 'models8', 'ta', 'cmb'): EV[k]['vs_market'] = excess(SEL[k])

# ---------- market gate "don't buy in a falling market" (fixed 14 Dec 2026, shadow test only: it does not change the desk) ----------
# Open at the close of t when the equal-weight market of liquid names rose over both the last 5 and the last 20 sessions.
# Closed -> the desk list would not buy that day (cash). Chosen as the best of three rules fixed before one test on
# 14 Dec 2026 (the others: 20 sessions alone; share of sell locks below its 60-session median); the 'live' era starts the day after.
rl = np.where(tr & liq, ret, np.nan); nl = np.isfinite(rl).sum(1)
with np.errstate(invalid='ignore'): mr = np.where(nl > 20, np.nansum(rl, 1) / np.maximum(nl, 1), 0.0)
MI = np.cumprod(1 + mr); M5 = np.full(T, np.nan); M20 = np.full(T, np.nan); M5[5:] = MI[5:] / MI[:-5] - 1; M20[20:] = MI[20:] / MI[:-20] - 1
GOPEN = (M5 > 0) & (M20 > 0)
lf = liq & FILL; nm = lf.sum(1)
with np.errstate(invalid='ignore'): MKT = np.where(nm > 20, np.nansum(np.where(lf, NET + COST, 0), 1) / np.maximum(nm, 1), np.nan)
def gstats():
    out = {}; L = SEL['models']
    for era, a, b in ERAS + (('live', 20261215, 99999999),):
        days = [u for u in range(260, T - 1 - H) if a <= d[u] < b and (L[u] & FILL[u]).any()]
        if len(days) < 1: continue
        port = np.array([NET[u][L[u] & FILL[u]].mean() for u in days]); op = GOPEN[days]; g = np.where(op, port, 0.0)
        dn = MKT[days] < 0
        f = lambda x: round(float(x.mean()), 4) if len(x) else None
        out[era] = dict(days=len(days), open=round(float(op.mean()), 3), trade_open=f(port[op]), trade_all=f(port),
                        day_gate=f(g), day_all=f(port), down_days=int(dn.sum()), down_gate=f(g[dn]), down_all=f(port[dn]),
                        p10_gate=round(float(np.percentile(g, 10)), 4), p10_all=round(float(np.percentile(port, 10)), 4))
    return out
GATE = dict(rule='EW liquid market up over the last 5 and the last 20 sessions', fixed=20261214, open=bool(GOPEN[T - 1]),
            m5=round(float(M5[T - 1]), 4), m20=round(float(M20[T - 1]), 4), eval=gstats())
print('gate', json.dumps(GATE, ensure_ascii=False))

# ---------- today's lists (close of the last session in the panel) ----------
t = T - 1; SYM = meta[:, 0]
def today(score, mask, key):
    js = np.where(mask[t] & np.isfinite(score[t]))[0]; o = js[np.argsort(-score[t, js], kind='stable')][:KTOP]; out = []
    for r, j in enumerate(o, 1):
        lim = float(limU[t, j]) if np.isfinite(limU[t, j]) else 0.05; c0 = float(close[t, j])
        out.append(dict(rank=r, sym=str(SYM[j]), score=round(float(score[t, j]), 3), ta=round(float(ta[t, j]), 2), ichi=int(ichi[t, j]), trend=int(trend[t, j]),
                        room=round(float(room[t, j]), 2), cup5=round(float(cup5[t, j]), 3) if np.isfinite(cup5[t, j]) else None,
                        inModels=bool(np.isfinite(cup5[t, j]) and cup5[t, j] >= 0.2), close=round(c0), entry=dict(lo=round(c0 * (1 - lim)), hi=round(c0 * (1 + lim))), horizon=H))
    return out
store = dict(version=1, asOf=int(d[t]), method=dict(K=KTOP, H=H, cost=COST), eval=EV, gate=GATE,
             lists=dict(ta=today(ta, liq, 'ta'), cmb=today(cmb, base, 'cmb')))
json.dump({'version': 1, 'stores': {'hub.tarank.v1': store}}, open(OUTJ, 'w'), ensure_ascii=False, separators=(',', ':'))
print(json.dumps(EV, ensure_ascii=False))
print(json.dumps(store['lists'], ensure_ascii=False)[:1500])
