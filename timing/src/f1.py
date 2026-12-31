"""F1: do the date windows find turning points? Tests exactly as PROTOCOL.md section 3."""
import json, sys, os
import numpy as np
import tdata, windows as W
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'out')
IR, GL = ['usd', 'gold18', 'coin', 'tedpix'], ['xau', 'brent', 'btc']
REP = ['melt', 'half', 'quarter', 'usdt', 'eur', 'aed', 'silver', 'eth']

def grid(a): d0 = a.day[a.t0]; return d0, int(a.day[-1] - d0 + 1)
def stat(m, tr, tp):
    cov = m[tr].mean(); h = m[tp].sum(); return h, cov, len(tp)
def Z(rows):
    rows = np.array(rows, float); num = (rows[..., 0] - rows[..., 1] * rows[..., 2]).sum(-1); den = np.sqrt((rows[..., 1] * (1 - rows[..., 1]) * rows[..., 2]).sum(-1))
    return np.where(den > 0, num / np.maximum(den, 1e-12), 0.0)
def cov_shifts(m, tr, L):   # coverage on trading days for each shift
    D = len(m); f = np.fft.rfft; c = np.fft.irfft(np.conj(f(m.astype(float))) * f(tr.astype(float)), D); return c[L % D] / tr.sum()
def hit_shifts(m, tp, L):
    D = len(m); x = np.zeros(D); np.add.at(x, tp, 1.0); f = np.fft.rfft; c = np.fft.irfft(np.conj(f(m.astype(float))) * f(x), D); return np.round(c[L % D])

def prep(a, k=1):
    d0, D = grid(a); tr = np.zeros(D, bool); tr[a.day[a.t0:] - d0] = True
    tp = a.tp_days(k) - d0; tp = tp[tp >= 0]; return d0, D, tr, tp
def scramble(name, a, rng):
    if name == 'T1': return W.gann(a, np.sort(rng.uniform(30, 360, 9)).round())
    if name == 'T3': return W.anniv(a, rng.uniform(1, 10, 6))
    if name == 'T4': return W.fibzone(a, np.exp(rng.uniform(np.log(8), np.log(233), 8)))
    if name == 'T5': return W.fibratio(a, np.exp(rng.uniform(np.log(.382), np.log(2.618), 5)))
    if name == 'T6': return W.events(a, rng.uniform(30, 360, 9), rng.uniform(1, 10, 6))

def run(assets, pools, w=4, k=1, nA=5000, nB=1000, seed=1, tracks=None, scr=True, models=W.MODELS):
    rng = np.random.default_rng(seed); info = {}
    for key, a in assets.items():
        d0, D, tr, tp = prep(a, k); cs = W.centres(a, (tracks or {}).get(key)); M, cnt, m = W.masks(a, cs, d0, D, w)
        info[key] = dict(a=a, d0=d0, D=D, tr=tr, tp=tp, cs=cs, M=M, m=m)
    Dmax = max(i['D'] for i in info.values()); L = rng.integers(30, Dmax - 30, nA); res = {}
    single, pooled = {}, {}
    for mod in models:
        nul = {}
        for key, i in info.items():
            m = i['M'][mod]; h, c, n = stat(m, i['tr'], i['tp']); La = 30 + (L - 30) % (i['D'] - 60)
            hs, csn = hit_shifts(m, i['tp'], La), cov_shifts(m, i['tr'], La); nul[key] = np.stack([hs, csn, np.full(nA, n)], -1)
            z = float(Z([[h, c, n]])); p = float((1 + (Z(nul[key][:, None, :]) >= z).sum()) / (nA + 1))
            # precision: share of separate windows that contain a turning point; timing error: median days from a turning point to the nearest window centre
            e = np.diff(np.r_[0, m.astype(int), 0]); st, en = np.where(e == 1)[0], np.where(e == -1)[0]; cum = np.r_[0, np.cumsum(np.bincount(i['tp'], minlength=i['D']))]
            prec = float(np.mean(cum[en] - cum[st] > 0)) if len(st) else None
            single[(key, mod)] = dict(hits=int(h), n=int(n), recall=h / n, cover=float(c), lift=float(h / n / c) if c else None, z=z, pA=p, precision=prec, windows=int(len(st)))
        for pn, keys in pools.items():
            keys = [q for q in keys if q in info]
            if not keys: continue
            obs = float(Z([[single[(q, mod)]['hits'], single[(q, mod)]['cover'], single[(q, mod)]['n']] for q in keys])); zz = Z(np.stack([nul[q] for q in keys], 1))
            pA = float((1 + (zz >= obs).sum()) / (nA + 1)); pB = None
            if scr and mod in ('T1', 'T3', 'T4', 'T5', 'T6'):
                cntB = 0
                for b in range(nB):
                    rows = []
                    seedb = rng.integers(1 << 31)
                    for q in keys:
                        i = info[q]; mm = W.mask(scramble(mod, i['a'], np.random.default_rng(seedb)), i['d0'], i['D'], w); rows.append(stat(mm, i['tr'], i['tp']))
                    cntB += Z(rows) >= obs
                pB = float((1 + cntB) / (nB + 1))
            hh = sum(single[(q, mod)]['hits'] for q in keys); nn = sum(single[(q, mod)]['n'] for q in keys); ec = sum(single[(q, mod)]['cover'] * single[(q, mod)]['n'] for q in keys)
            pooled[(pn, mod)] = dict(z=obs, pA=pA, pB=pB, p=max(pA, pB) if pB else pA, recall=hh / nn, cover=ec / nn, hits=int(hh), n=int(nn))
    return info, single, pooled

def holm(ps):
    o = np.argsort(ps); m = len(ps); adj = np.empty(m); run_ = 0
    for r, i in enumerate(o): run_ = max(run_, (m - r) * ps[i]); adj[i] = min(1, run_)
    return adj
def bh(ps):
    ps = np.asarray(ps); o = np.argsort(ps)[::-1]; m = len(ps); q = np.empty(m); c = 1
    for r, i in enumerate(o): c = min(c, ps[i] * m / (m - r)); q[i] = c
    return q
def load(keys, A=None):
    A = A or tdata.load_all(); return {k: W.Asset(k, A[k]['close'], A[k]['group']) for k in keys}
