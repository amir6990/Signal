"""F1 date models. Every model returns a list of (centre_day, valid_from_day, valid_to_day, kind) in calendar-day ordinals.
A window [centre-w, centre+w] only counts on days d with valid_from < d <= valid_to, so nothing uses a pivot before it was confirmed."""
import math, functools
import numpy as np, pandas as pd, ephem
import swings

GANN = [30, 45, 60, 90, 120, 144, 180, 270, 360]
ANNIV = [1, 2, 3, 5, 7, 10]
FIBN = [8, 13, 21, 34, 55, 89, 144, 233]
FIBR = [0.382, 0.618, 1.0, 1.618, 2.618]
EV_IR = ['2012-07-01', '2013-11-24', '2015-07-14', '2016-01-16', '2018-05-08', '2018-11-05', '2020-01-03', '2025-06-13', '2025-09-28', '2026-02-28']
EV_W = ['2001-09-11', '2008-09-15', '2016-06-23', '2020-03-11', '2022-02-24', '2023-10-07']
FAR = 10 ** 7
EPOCH = pd.Timestamp('1970-01-01')
def dn(ts): return int((pd.Timestamp(ts) - EPOCH).days)

class Asset:
    def __init__(self, key, close, pool, weekly=False):
        self.key, self.pool = key, pool
        self.idx = close.index; self.p = close.values.astype(float); self.lp = np.log(self.p)
        self.r = np.r_[np.nan, np.diff(self.lp)]
        self.day = np.array([(t - EPOCH).days for t in self.idx])
        nn, mm, h = (52, 26, 4) if weekly else (250, 120, 20)
        self.sig = swings.trailing_sigma(self.r, nn, mm); self.h20 = h
        self.thr1 = self.sig * math.sqrt(h); self.thr2 = 2 * self.thr1
        self.piv1, self.leg1, self.ext1, self.beg1 = swings.zigzag(self.lp, self.thr1)
        self.piv2, self.leg2, self.ext2, self.beg2 = swings.zigzag(self.lp, self.thr2)
        self.t0 = int(np.argmax(np.isfinite(self.sig)))
        self.n = len(self.p)
    def tp_days(self, k=1):
        return np.array([self.day[i] for i, _, _ in (self.piv1 if k == 1 else self.piv2)])

# ---------- swing-anchored ----------
def gann(a, counts=GANN):
    o = []; P = a.piv2
    for j, (i, c, k) in enumerate(P):
        vt = a.day[P[j + 3][1]] if j + 3 < len(P) else FAR
        o += [(a.day[i] + int(round(n)), a.day[c], vt, 0) for n in counts]
    return o
def anniv(a, years=ANNIV):
    return [(a.day[i] + int(round(365.2425 * y)), a.day[c], FAR, 0) for i, c, _ in a.piv2 for y in years]
def fibzone(a, ns=FIBN):
    o = []; P = a.piv2; per = (a.day[-1] - a.day[0]) / (a.n - 1)
    for j, (i, c, k) in enumerate(P):
        vt = a.day[P[j + 1][1]] if j + 1 < len(P) else FAR
        for n in ns:
            m = i + int(round(n)); d = a.day[m] if m < a.n else int(a.day[-1] + round((m - a.n + 1) * per))
            o.append((d, a.day[c], vt, 0))
    return o
def fibratio(a, rs=FIBR):
    o = []; P = a.piv1
    for j in range(1, len(P)):
        A, B = a.day[P[j - 1][0]], a.day[P[j][0]]; vt = a.day[P[j + 1][1]] if j + 1 < len(P) else FAR
        o += [(int(round(B + q * (B - A))), a.day[P[j][1]], vt, 0) for q in rs]
    return o
def events(a, counts=GANN, years=ANNIV):
    ev = EV_IR if a.pool == 'iran' else EV_W
    return [(dn(e) + int(round(x)), dn(e), FAR, 0) for e in ev for x in list(counts) + [365.2425 * y for y in years]]

# ---------- astronomical (geocentric, ecliptic of date) ----------
@functools.lru_cache(None)
def sky(y0=1995, y1=2029):
    d0, d1 = dn(f'{y0}-01-01'), dn(f'{y1}-01-01'); days = np.arange(d0, d1); bod = dict(sun=ephem.Sun(), mercury=ephem.Mercury(), mars=ephem.Mars(), jupiter=ephem.Jupiter(), saturn=ephem.Saturn(), uranus=ephem.Uranus())
    L = {k: np.empty(len(days)) for k in bod}
    base = ephem.Date('1970/1/1 12:00')
    for n, d in enumerate(days):
        t = ephem.Date(base + int(d))
        for k, b in bod.items():
            b.compute(t); L[k][n] = math.degrees(ephem.Ecliptic(b, epoch=t).lon)
    return days, L
def _cross(days, x, targets):
    o = []
    for tg in targets:
        z = (x - tg + 180) % 360 - 180
        j = np.where((np.sign(z[:-1]) != np.sign(z[1:])) & (np.abs(z[1:] - z[:-1]) < 90))[0]
        o += [int(days[i] if abs(z[i]) < abs(z[i + 1]) else days[i + 1]) for i in j]
    return sorted(o)
@functools.lru_cache(None)
def seasonal_days(): d, L = sky(); return tuple(_cross(d, L['sun'], range(0, 360, 45)))
@functools.lru_cache(None)
def moons():
    o = []; e = []
    for f, kind in ((ephem.next_new_moon, 1), (ephem.next_full_moon, -1)):
        t = ephem.Date('1995/1/1')
        while t < ephem.Date('2029/1/1'):
            t = f(t); d = int(math.floor(t - ephem.Date('1970/1/1'))); o.append((d, kind))
            m = ephem.Moon(); m.compute(t); lat = abs(math.degrees(ephem.Ecliptic(m, epoch=t).lat))
            if lat < (1.5 if kind == 1 else 1.0): e.append(d)
            t = ephem.Date(t + 1)
    return tuple(sorted(o)), tuple(sorted(e))
@functools.lru_cache(None)
def mercury():
    d, L = sky(); v = (np.diff(L['mercury']) + 180) % 360 - 180; s = np.where(np.sign(v[:-1]) != np.sign(v[1:]))[0] + 1
    return tuple(int(d[i]) for i in s), v < 0, d[:-1]
PAIRS = [('sun', 'mars'), ('sun', 'jupiter'), ('sun', 'saturn'), ('mars', 'jupiter'), ('mars', 'saturn'), ('jupiter', 'saturn'), ('jupiter', 'uranus'), ('saturn', 'uranus')]
@functools.lru_cache(None)
def aspects():
    d, L = sky(); o = []
    for p, q in PAIRS: o += _cross(d, (L[p] - L[q]) % 360, (0, 90, 180, 270))
    return tuple(sorted(o))
def fixed(days): return [(int(x), -FAR, FAR, 0) for x in days]

# ---------- spectral ----------
@functools.lru_cache(None)
def _basis(N=1000, pmin=20, pmax=250, m=60):
    t = np.arange(N); X = np.c_[np.ones(N), t - t.mean()]; Qx, _ = np.linalg.qr(X)
    per = np.exp(np.linspace(math.log(pmin), math.log(pmax), m)); Q = np.empty((m, 2, N))
    for i, P in enumerate(per):
        B = np.c_[np.sin(2 * np.pi * t / P), np.cos(2 * np.pi * t / P)]; B -= Qx @ (Qx.T @ B); q, _ = np.linalg.qr(B); Q[i] = q.T
    return per, Q, Qx
def spectral_fit(x, rng, nsur=200, N=1000, null="ar1"):
    """dominant period in x (N log prices) against AR(1) surrogates. Returns (p, period, alpha, beta) with the wave alpha sin + beta cos in t=0..N-1."""
    per, Q, Qx = _basis(N); y = x - Qx @ (Qx.T @ x)
    ph = min(0.9999, float(y[1:] @ y[:-1] / (y[:-1] @ y[:-1]))); s = np.std(y[1:] - ph * y[:-1])
    if null == 'ar1':
        e = rng.normal(0, s, (N + 300, nsur)); S = np.empty_like(e); S[0] = e[0]
        for t in range(1, N + 300): S[t] = ph * S[t - 1] + e[t]
        S = S[300:]
    else:                                   # amendment A1: random walk built from the window's own returns in shuffled 5-day blocks
        d = np.diff(x); d = d - d.mean(); j = rng.integers(0, len(d) - 5, (N // 5 + 1, nsur)); S = np.cumsum(d[(j[:, None, :] + np.arange(5)[None, :, None])].reshape(-1, nsur)[:N], 0)
    S -= Qx @ (Qx.T @ S)
    pw = lambda Z: ((Q @ Z) ** 2).sum(1) / (Z ** 2).sum(0)
    ps = pw(S); po = pw(y[:, None])[:, 0]; mu = ps.mean(1)
    ro = po / mu; k = int(np.argmax(ro)); p = (1 + (((ps / mu[:, None]).max(0)) >= ro[k]).sum()) / (nsur + 1)
    P = per[k]; t = np.arange(N); B = np.c_[np.sin(2 * np.pi * t / P), np.cos(2 * np.pi * t / P)]; B2 = B - Qx @ (Qx.T @ B)
    co, *_ = np.linalg.lstsq(B2, y, rcond=None)
    return p, P, co[0], co[1]
def spectral_track(a, N=1000, step=60, seed=7, null='ar1'):
    """list of fits: (t_fit, p, period, phase) ; phase phi so that wave = sin(2pi (u)/P + phi), u = sessions since window start"""
    rng = np.random.default_rng(seed); o = []
    for t in range(N - 1, a.n, step):
        p, P, al, be = spectral_fit(a.lp[t - N + 1:t + 1], rng, null=null); o.append((t, p, P, math.atan2(be, al), t - N + 1))
    return o
def spectral(a, track=None, step=60):
    o = []; per = (a.day[-1] - a.day[0]) / (a.n - 1)
    for t, p, P, phi, s in (track if track is not None else spectral_track(a)):
        if p > 0.05: continue
        for kind, tgt in ((1, math.pi / 2), (-1, 3 * math.pi / 2)):
            u0 = ((tgt - phi) % (2 * math.pi)) * P / (2 * math.pi); m = math.ceil((t - s - u0) / P)
            while True:
                u = u0 + m * P; j = int(round(s + u)); m += 1
                if j > t + step + 5: break
                d = a.day[j] if j < a.n else int(a.day[-1] + round((j - a.n + 1) * per))
                o.append((d, a.day[t], a.day[t + step] if t + step < a.n else FAR, kind))
    return o

MODELS = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12']
FA = dict(T1='شمارش گن', T2='تاریخ‌های فصلی گن', T3='سالگرد نقاط چرخش', T4='مناطق زمانی فیبوناچی', T5='نسبت زمانی فیبوناچی', T6='لنگر رویدادی', T7='ماه نو و کامل',
          T8='ایست عطارد', T9='گرفت‌ها', T10='زاویه‌های سیارات کند', T11='چرخهٔ طیفی', T12='خوشهٔ زمانی')
def centres(a, track=None):
    return dict(T1=gann(a), T2=fixed(seasonal_days()), T3=anniv(a), T4=fibzone(a), T5=fibratio(a), T6=events(a), T7=fixed([d for d, _ in moons()[0]]),
                T8=fixed(mercury()[0]), T9=fixed(moons()[1]), T10=fixed(aspects()), T11=spectral(a, track))
def mask(cs, d0, D, w):
    """0/1 over calendar days d0..d0+D-1"""
    m = np.zeros(D, bool)
    for c, vf, vt, _ in cs:
        lo, hi = max(c - w, vf + 1, d0), min(c + w, vt, d0 + D - 1)
        if hi >= lo: m[lo - d0:hi - d0 + 1] = True
    return m
def width(model, w): return 1 if model == 'T7' and w == 4 else w
def masks(a, cs, d0, D, w=4):
    M = {k: mask(cs[k], d0, D, width(k, w)) for k in cs}
    cnt = np.sum([M[k] for k in M], axis=0); tr = np.zeros(D, bool); q = a.day[(a.day >= d0) & (a.day < d0 + D)] - d0; tr[q] = True
    m = 1
    while (cnt[tr] >= m).mean() > 0.25: m += 1
    M['T12'] = cnt >= m; return M, cnt, m
