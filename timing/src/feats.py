"""Causal features. Row t uses only what was known at the close of session t (globals and macro with a publication lag)."""
import json, math, os, warnings
import numpy as np, pandas as pd
import tdata, windows as W
warnings.filterwarnings('ignore')
JM = [31] * 6 + [30] * 6
def _nowruz(y):   # Gregorian date of 1 Farvardin of the Jalali year that starts in Gregorian year y (20 or 21 March, from the sun's longitude at 12:00 Tehran = 08:30 UT)
    import ephem
    t = ephem.next_equinox(f'{y}/3/1').datetime() + pd.Timedelta(hours=3.5); return pd.Timestamp(t.date()) + pd.Timedelta(days=int(t.hour >= 12))
NR = {y: _nowruz(y) for y in range(1995, 2029)}
def jalali(ts):
    y = ts.year if ts >= NR[ts.year] else ts.year - 1; n = (ts.normalize() - NR[y]).days; m = min(n // 31, 5) if n < 186 else 6 + min((n - 186) // 30, 5)
    d = n - 31 * m if n < 186 else n - 186 - 30 * (m - 6); return y - 621, m + 1, d + 1
def jfirst(jy, jm): s = NR[jy + 621]; return s + pd.Timedelta(days=31 * (jm - 1) if jm <= 7 else 186 + 30 * (jm - 7))
def roll(x, n, f='mean'): return getattr(pd.Series(x).rolling(n, min_periods=max(2, n // 2)), f)().values
def mom(lp, n): o = np.full(len(lp), np.nan); o[n:] = lp[n:] - lp[:-n]; return o
def zs(x, n=250, mp=120): s = pd.Series(x); r = s.rolling(n, min_periods=mp); return ((s - r.mean()) / r.std()).values
def rsi(r, n=14):
    u = pd.Series(np.clip(r, 0, None)).ewm(alpha=1 / n, min_periods=n).mean(); d = pd.Series(np.clip(-r, 0, None)).ewm(alpha=1 / n, min_periods=n).mean(); return (100 * u / (u + d)).values
def asof(s, idx, lag_days=1):
    """last value of s dated at least lag_days before each date in idx"""
    s = s.copy(); s.index = s.index + pd.Timedelta(days=lag_days); return s[~s.index.duplicated(keep='last')].sort_index().reindex(idx.union(s.index)).ffill().reindex(idx).values

def hmm_calm(r, sig, step=250, start=750, win=1500, seed=0):
    """filtered probability of the low-variance state of a 2-state Gaussian HMM, refitted every step sessions on past data"""
    from hmmlearn.hmm import GaussianHMM
    n = len(r); out = np.full(n, np.nan); x = np.nan_to_num(r) * 100; f0 = int(np.argmax(np.isfinite(sig)))
    for t in range(max(start, f0 + 250), n, step):
        a = max(1, t - win); h = GaussianHMM(2, 'diag', n_iter=60, tol=1e-3, random_state=seed, min_covar=1e-4)
        h.fit(x[a:t, None]); v = h.covars_.ravel(); lo = int(np.argmin(v)); T, m, sd = h.transmat_, h.means_.ravel(), np.sqrt(v); p = h.startprob_.copy(); e = min(n, t + step)
        for u in range(a, e):
            p = p @ T if u > a else p; l = np.exp(-.5 * ((x[u] - m) / sd) ** 2) / sd + 1e-300; p = p * l; p /= p.sum()
            if u >= t: out[u] = p[lo]
    return out

def macro_ir(idx):
    d = json.load(open(os.path.join(tdata.MACRO, 'series.json'))); mm = d['ir_cpi_m']['data']; yy = dict(d['ir_cpi_yoy']['data']); lv, l, yo = {}, 0.0, {}
    for k, v in mm:
        l += math.log1p(v / 100); y, m = map(int, k.split('-')); ny, nm = (y + (m + 1) // 12, (m + 1) % 12 + 1)  # month m is usable from the first day of month m+2
        lv[jfirst(ny, nm)] = (l, yy.get(k, np.nan), v)
    T = pd.DataFrame.from_dict(lv, orient='index', columns=['lcpi', 'yoy', 'm']); T['acc'] = T.m.rolling(3).mean() * 12 - T.yoy
    return {c: asof(T[c], idx, 0) for c in T}
def macro_us(idx):
    s = tdata.load_open()['uscpi']; s.index = [t + pd.DateOffset(months=2) for t in s.index]; return asof(s, idx, 0)

def build(A, raw, tracks, hmm=True):
    """A: dict key->Asset. returns key -> (dict block->DataFrame)"""
    C = {k: v['close'] for k, v in raw.items()}; O = tdata.load_open(); F = {}
    L = {k: np.log(s) for k, s in {**C, 'dxy': O['dxy']}.items()}
    def gm(k, n, idx): s = L[k]; return asof(s - s.shift(n), idx, 1 if k in ('dxy', 'brent', 'btc', 'xau', 'silver') else 0)
    def gchg(k, n, idx): s = O[k]; return asof(s - s.shift(n), idx, 1)
    pan = internals() if 'tedpix' in A else None
    moon, merc = W.moons()[0], W.mercury(); nm = np.array([d for d, k in moon if k == 1])
    for key, a in A.items():
        n, lp, r, sig, idx = a.n, a.lp, a.r, a.sig, a.idx; s20 = a.thr1; B = {}
        sd = lambda w: roll(r, w, 'std')
        B['vol'] = pd.DataFrame({'v5': np.log(sd(5) / sig + .05), 'v20': np.log(sd(20) / sig + .05), 'v60': np.log(sd(60) / sig + .05)})
        ma200 = roll(a.p, 200); hi55, lo55 = roll(lp, 55, 'max'), roll(lp, 55, 'min'); ext = lp[np.clip(a.ext1, 0, None)]; retr = np.abs(lp - ext) / a.thr1
        B['price'] = pd.DataFrame({**{f'm{w}': mom(lp, w) / (sig * math.sqrt(w)) for w in (5, 20, 60, 250)}, 'ma200': (lp - np.log(ma200)) / s20, 'pos55': (lp - lo55) / (hi55 - lo55 + 1e-9), 'leg': a.leg1.astype(float),
                                   'retr': retr, 'retr_leg': retr * a.leg1, 'rsi': rsi(r)})
        age = np.arange(n) - a.beg1; dur = np.full(n, np.nan); ds = []; last = 0; ip = 0
        for t in range(n):
            while ip < len(a.piv1) and a.piv1[ip][1] <= t:
                if ip: ds.append(a.piv1[ip][0] - a.piv1[ip - 1][0])
                ip += 1
            if len(ds) >= 5: dur[t] = np.median(ds)
        amp = np.abs(ext - lp[np.clip(a.beg1, 0, None)]) / a.thr1; age2 = np.arange(n) - a.beg2
        B['age'] = pd.DataFrame({'lage': np.log1p(age), 'rel': np.log((age + 1) / dur), 'amp': np.log1p(amp), 'lage2': np.log1p(age2), 'since_ext': np.log1p(np.arange(n) - a.ext1)})
        if hmm: B['hmm'] = pd.DataFrame({'calm': hmm_calm(r, sig)})
        doy = np.array([(t - NR[t.year if t >= NR[t.year] else t.year - 1]).days for t in idx]); w = 2 * np.pi * doy / 365.25
        B['season'] = pd.DataFrame({'s1': np.sin(w), 'c1': np.cos(w), 's2': np.sin(2 * w), 'c2': np.cos(2 * w), 'nowruz': ((doy <= 15) | (doy >= 350)).astype(float)})
        cs = W.centres(a, tracks.get(key, [])); d = a.day
        def cnt(c, H=28):
            o = np.zeros(n)
            for cc, vf, vt, _ in c: i, j = np.searchsorted(d, (max(cc - H, vf), min(cc - 1, vt)), side='left'); o[i:np.searchsorted(d, min(cc - 1, vt), side='right')] += 1
            return o
        B['gann'] = pd.DataFrame({m: np.log1p(cnt(cs[m])) for m in ('T1', 'T2', 'T3', 'T4', 'T5', 'T6')})
        ph = np.array([(x - nm[np.searchsorted(nm, x, 'right') - 1]) / 29.53 for x in d]) * 2 * np.pi; rd = dict(zip(merc[2], merc[1]))
        B['astro'] = pd.DataFrame({**{m: cnt(cs[m]) for m in ('T8', 'T9', 'T10')}, 'retro': [float(rd.get(x, False)) for x in d], 'ms': np.sin(ph), 'mc': np.cos(ph)})
        sp = np.zeros((n, 3))
        for t0, p, P, phi, s0 in tracks.get(key, []):
            u = np.arange(t0, min(n, t0 + 60)); g = float(p <= .05); ang = 2 * np.pi * (u - s0) / P + phi; sp[u] = np.c_[np.full(len(u), g), g * np.sin(ang), g * np.cos(ang)]
        B['spec'] = pd.DataFrame(sp, columns=['sg', 'ss', 'sc'])
        X = {}
        lx, lu, lg, lc = (asof(L[k], idx, l) for k, l in (('xau', 1), ('usd', 0), ('gold18', 0), ('coin', 0)))
        gap_usd = lg + math.log(tdata.G18_PER_OZ) - lx - lu; bub = lc - lg - math.log(tdata.COIN_G18)
        if a.pool == 'iran':
            aed = asof(L['aed'], idx, 0) + math.log(3.6725) - lu; tet = asof(L['usdt'], idx, 0) - lu
            if key in ('usd', 'gold18', 'coin'):
                X = dict(gap=gap_usd, gapz=zs(gap_usd), bub=bub, bubz=zs(bub), aed=aed, tet=np.nan_to_num(tet), x20=gm('xau', 20, idx), x60=gm('xau', 60, idx), u20=gm('usd', 20, idx), u60=gm('usd', 60, idx))
            else:
                X = dict(u20=gm('usd', 20, idx), u60=gm('usd', 60, idx), u250=gm('usd', 250, idx), real=zs(lp - lu, 750, 250), g60=gm('gold18', 60, idx), x20=gm('xau', 20, idx), b60=gm('brent', 60, idx))
            m = macro_ir(idx); dev = lp - m['lcpi']; B['macro'] = pd.DataFrame({'yoy': m['yoy'], 'acc': m['acc'], 'realdev': dev - roll(dev, 1250)})
        else:
            base = dict(d20=gm('dxy', 20, idx), d60=gm('dxy', 60, idx), y20=gchg('ust10', 20, idx), y60=gchg('ust10', 60, idx))
            sx = asof(L['silver'], idx, 1) - lx
            X = {'xau': dict(**base, sx=zs(sx), b20=gm('brent', 20, idx), c20=np.nan_to_num(gm('btc', 20, idx))), 'brent': dict(**base, x20=gm('xau', 20, idx)), 'btc': dict(**base, x20=gm('xau', 20, idx), e20=np.nan_to_num(gm('eth', 20, idx)) if 'eth' in L else 0)}[key]
            B['macro'] = pd.DataFrame({'us10': asof(O['ust10'], idx, 1), 'curve': asof(O['ust10'] - O['ust2'], idx, 1), 'uscpi': macro_us(idx)})
        B['inter'] = pd.DataFrame(X)
        if key == 'tedpix': B['flow'] = pan.reindex(idx).ffill(limit=5).reset_index(drop=True)
        F[key] = {k: v.reset_index(drop=True).astype(float) for k, v in B.items()}
    return F

_P = None
def internals():
    """market-wide individual flow, breadth and turnover from every share, listed or delisted (TSETMC)"""
    global _P
    if _P is not None: return _P
    c = '/tmp/internals.pkl'
    if os.path.exists(c): _P = pd.read_pickle(c); return _P
    idx, codes, meta, ret, val, bi, si = tdata.load_panel()
    V = val.sum(1); V[V == 0] = np.nan; net = np.nansum(bi - si, 1) / V; act = np.isfinite(ret) & (val > 0); br = np.where(act.sum(1) > 20, ((ret > 0) & act).sum(1) / np.maximum(act.sum(1), 1), np.nan)
    ew = np.where(act.sum(1) > 20, np.nanmean(np.where(act, np.clip(ret, -.5, .5), np.nan), 1), np.nan)
    d = pd.DataFrame({'net': net, 'V': V, 'br': br, 'ew': ew}, idx); d = d[np.isfinite(d.V) & np.isfinite(d.ew)]
    _P = pd.DataFrame({'net5': d.net.rolling(5).mean(), 'net20': d.net.rolling(20).mean(), 'net60': d.net.rolling(60).mean(), 'br20': d.br.rolling(20).mean(), 'to': np.log(d.V.rolling(20).mean() / d.V.rolling(250).mean())})
    _P.attrs = {}; d.to_pickle('/tmp/ewraw.pkl'); _P.to_pickle(c); return _P
