"""F3 direction rules, F4 price levels, F5 patterns. PROTOCOL.md sections 5 and 6."""
import json, pickle, math, sys, numpy as np, pandas as pd, f1, f2, feats, windows as W
from sklearn.linear_model import Ridge
COST = dict(tedpix=.0125, usd=.01, gold18=.015, coin=.015, xau=.001, brent=.002, btc=.003)
RF = dict(usd=.2, gold18=.2, coin=.2, tedpix=.2, xau=0, brent=0, btc=0)
FA = dict(R1='مومنتوم ۲۵۰', R2='مومنتوم ۶۰', R3='میانگین ۲۰۰', R4='تقاطع ۵۰ و ۲۰۰', R5='دونچیان ۵۵ و ۲۰', R6='بازگشت RSI', R7='رژیم آرام', R8='فاز چرخهٔ طیفی', R9='ماه شمسی', R10='نیمهٔ ماه نو',
          R11='شکاف ارزش منصفانه', R12='ریج چندمتغیره', R13='خروج الیوت و واگرایی', R14='خروج در خوشهٔ زمانی', R15='خروج در پنجرهٔ سیاره‌ای')

def rsi_div(a, rs):
    """+1/-1 at confirmation of a pivot: bearish = higher top with lower RSI than the previous top; bullish mirrored"""
    o = {}
    for kind in (1, -1):
        P = [(i, c) for i, c, k in a.piv1 if k == kind]
        for (i0, _), (i1, c1) in zip(P, P[1:]):
            if kind * (a.lp[i1] - a.lp[i0]) > 0 and kind * (rs[i1] - rs[i0]) < 0: o[c1] = -kind
    return o
def elliott(a):
    """five confirmed legs that obey the three hard rules; signal when the end of wave 5 is confirmed. value = expected direction"""
    o = {}; P = a.piv1
    for j in range(5, len(P)):
        q = P[j - 5:j + 1]; s = q[5][2]; x = [s * a.lp[i] for i, _, _ in q]; w1, w3, w5 = x[1] - x[0], x[3] - x[2], x[5] - x[4]
        if min(w1, w3, w5) > 0 and x[2] > x[0] and not (w3 < w1 and w3 < w5) and x[4] > x[1] and x[5] > x[3]: o[q[5][1]] = -s
    return o
def hold(n, ev, H=20):
    z = np.zeros(n, bool)
    for t in ev: z[t:t + H] = True
    return z
def state(enter, exit_):
    p = np.zeros(len(enter)); s = 0
    for t in range(len(enter)): s = 1 if enter[t] else (0 if exit_[t] else s); p[t] = s
    return p
def rules(key, a, F, tr):
    n, lp, p = a.n, a.lp, a.p; f = F; R = {}; ma = lambda w: feats.roll(p, w)
    R['R1'] = feats.mom(lp, 250) > 0; R['R2'] = feats.mom(lp, 60) > 0; R['R3'] = p > ma(200); R['R4'] = ma(50) > ma(200)
    hi = pd.Series(p).shift(1).rolling(55).max().values; lo = pd.Series(p).shift(1).rolling(20).min().values; R['R5'] = state(p > hi, p < lo)
    rs = feats.rsi(a.r); R['R6'] = state(rs < 30, rs > 50); R['R7'] = f['hmm'].calm.values > .5
    R['R8'] = (f['spec'].sg.values == 0) | (f['spec'].sc.values > 0)
    jm = np.array([feats.jalali(t)[1] for t in a.idx]); r = np.nan_to_num(np.expm1(a.r)); R9 = np.ones(n, bool); cs = np.zeros(13); cn = np.zeros(13)
    for t in range(n):
        cs[jm[t]] += r[t]; cn[jm[t]] += 1; nx = jm[min(t + 2, n - 1)]
        if t > 750: R9[t] = cs[nx] / max(cn[nx], 1) > cs.sum() / cn.sum()          # the coming month's past mean against the overall past mean
    R['R9'] = R9; R['R10'] = f['astro'].mc.values > 0
    I = f['inter']; R['R11'] = {'usd': lambda: I.gapz.values > 0, 'gold18': lambda: I.gapz.values < 0, 'coin': lambda: I.bubz.values < 0, 'tedpix': lambda: I.real.values < 0, 'xau': lambda: I.sx.values > 0,
                               'brent': lambda: f['price'].ma200.values < 0, 'btc': lambda: f['price'].ma200.values < 0}[key]()
    X = np.hstack([f[b].values for b in ('vol', 'price', 'inter', 'macro')]); y = np.full(n, np.nan); y[:-22] = (lp[22:] - lp[2:-20]) / a.thr1[:-22]; pr = np.full(n, np.nan)
    for t in range(a.t0 + 750, n, 60):
        A, yy = X[a.t0:t - 22], y[a.t0:t - 22]; g = np.isfinite(yy); mu, sd = np.nanmean(A, 0), np.nanstd(A, 0); sd = np.where(sd > 1e-9, sd, 1); z = lambda Q: np.clip(np.nan_to_num((Q - mu) / sd), -4, 4); m = Ridge(alpha=.1 * g.sum()).fit(z(A[g]), np.clip(yy[g], -4, 4)); pr[t:t + 60] = m.predict(z(X[t:t + 60]))
    R['R12'] = pr > 0
    dv = rsi_div(a, rs); el = elliott(a); R['R13'] = ~hold(n, [t for e in (dv, el) for t, s in e.items() if s < 0])
    d0, D, trd, _ = f1.prep(a); M, _, _ = W.masks(a, W.centres(a, tr), d0, D); M10 = M['T10'] | M['T9'] | M['T8']
    def ex(m): on = m[np.clip(a.day - d0, 0, D - 1)] & (a.day >= d0); st = np.where(on & ~np.r_[False, on[:-1]] & (a.leg1 == 1))[0]; return ~hold(n, st)
    R['R14'] = ex(M['T12']); R['R15'] = ex(M10)
    return {k: np.asarray(v, float) for k, v in R.items()}, dv, el, rs

def pnl(pos, a, s, cost, rf=0.0):
    """pos[t] decided at close t, traded at close t+1, earns from t+2. returns daily net strategy return from index s on"""
    r = np.nan_to_num(np.expm1(a.r)); h = np.r_[0, 0, pos[:-2]]; tr = np.abs(np.diff(np.r_[h[0], h])); dt = np.r_[1, np.diff(a.day)]; return (h * r + (1 - h) * ((1 + rf) ** (dt / 365) - 1) - tr * cost / 2)[s:], h[s:], r[s:], tr[s:]
def sharpe(x, per): return float(x.mean() / x.std() * math.sqrt(per)) if x.std() > 0 else 0.0
def mdd(x): c = np.cumprod(1 + x); return float((c / np.maximum.accumulate(c) - 1).min())
def dsr(x, trials, srs):
    from scipy.stats import norm, skew, kurtosis
    s = x.mean() / x.std(); v = np.std(srs) or 1e-9; g = .5772156649; e = v * ((1 - g) * norm.ppf(1 - 1 / trials) + g * norm.ppf(1 - 1 / (trials * math.e))); return float(norm.cdf((s - e) * math.sqrt(len(x) - 1) / math.sqrt(1 - skew(x) * s + kurtosis(x) / 4 * s * s)))

def main():
    A, F, tr = pickle.load(open('/tmp/feat.pkl', 'rb')); rng = np.random.default_rng(2); res = {}; pooled = {}; posn = {}; ev = {}
    for k, a in A.items(): posn[k], dv, el, rs = rules(k, a, F[k], tr[k]); ev[k] = (dv, el, rs)
    L = rng.integers(60, 6000, 2000)
    for pool, keys in (('iran', f1.IR), ('world', f1.GL)):
        for R in FA:
            ob, nul = [], []
            for k in keys:
                a = A[k]; s = a.t0 + 752; per = (len(a.p) - s) / ((a.day[-1] - a.day[s]) / 365.25); pos = posn[k][R]; x, h, r, t = pnl(pos, a, s, COST[k]); g = float((h * r).mean() - h.mean() * r.mean()); net = g - float((t * COST[k] / 2).mean()); vol = r.std()
                n = len(r); fr = np.fft.rfft(r); fh = np.fft.rfft(h); cc = np.fft.irfft(np.conj(fh) * fr, n) / n; ng = cc[(60 + L % (n - 120))] - h.mean() * r.mean()
                ob.append(g / vol); nul.append(ng / vol); x2, *_ = pnl(pos, a, s, 2 * COST[k]); x20, *_ = pnl(pos, a, s, COST[k], RF[k]); hv = n // 2; tc = t * COST[k] / 2
                y = np.sign(np.r_[np.convolve(r, np.ones(20), 'valid')[1:] if n > 20 else [], np.full(20, np.nan)][:n]); ok = np.isfinite(y) & (h > 0); trades = np.split(np.arange(n), np.where(np.diff(h) != 0)[0] + 1); tp = [np.prod(1 + x[q]) - 1 for q in trades if h[q[0]] > 0]; w, l = sum(z for z in tp if z > 0), -sum(z for z in tp if z < 0)
                res[f'{k}|{R}'] = dict(exposure=float(h.mean()), trades=len(tp), net_gain_y=net * per, net_gain2_y=(g - 2 * float(tc.mean())) * per, h1=float(((h * r)[:hv].mean() - h[:hv].mean() * r[:hv].mean() - tc[:hv].mean()) * per), h2=float(((h * r)[hv:].mean() - h[hv:].mean() * r[hv:].mean() - tc[hv:].mean()) * per),
                    p=float((1 + (ng >= g).sum()) / (len(L) + 1)), ann=float(np.prod(1 + x) ** (per / n) - 1), ann_rf=float(np.prod(1 + x20) ** (per / n) - 1), bh_ann=float(np.prod(1 + r) ** (per / n) - 1), sharpe=sharpe(x, per), bh_sharpe=sharpe(r, per), mdd=mdd(x), bh_mdd=mdd(r), pf=float(w / l) if l > 0 else None, dir_acc=float((y[ok] > 0).mean()) if ok.sum() else None, base_acc=float((y[np.isfinite(y)] > 0).mean()), now=float(pos[-1]), _x=x)
            o = float(np.mean(ob)); z = np.mean(nul, 0); pooled[f'{pool}|{R}'] = dict(gain_sd=o, p=float((1 + (z >= o).sum()) / (len(L) + 1)), net=float(np.mean([res[f'{k}|{R}']['net_gain_y'] for k in keys])), net2=float(np.mean([res[f'{k}|{R}']['net_gain2_y'] for k in keys])))
    for k in A:
        srs = [res[f'{k}|{R}']['_x'].mean() / (res[f'{k}|{R}']['_x'].std() or 1) for R in FA]
        for R in FA: x = res[f'{k}|{R}'].pop('_x'); res[f'{k}|{R}']['dsr'] = dsr(x, len(FA), srs) if x.std() > 0 else None
    q = f1.bh([v['p'] for v in pooled.values()]); [v.update(q=float(x)) for v, x in zip(pooled.values(), q)]
    json.dump(dict(pooled=pooled, asset=res), open(f1.OUT + '/f3.json', 'w'), indent=0, default=float); pickle.dump((posn, ev), open('/tmp/pos.pkl', 'wb'))
    T = pd.DataFrame(pooled).T.sort_values('p'); print(T.round(4).to_string()); S = pd.DataFrame(res).T; print(S[S.p < .05][['exposure', 'trades', 'net_gain_y', 'net_gain2_y', 'h1', 'h2', 'p', 'sharpe', 'bh_sharpe', 'dsr', 'mdd', 'bh_mdd']].astype(float).round(3).to_string())
if __name__ == '__main__': main()
