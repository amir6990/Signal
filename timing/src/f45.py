"""F4 price levels, F5 patterns."""
import json, pickle, math, numpy as np, pandas as pd, f1, f3
A, F, tr = pickle.load(open('/tmp/feat.pkl', 'rb')); posn, ev = pickle.load(open('/tmp/pos.pkl', 'rb')); rng = np.random.default_rng(6)
def outcome(a, t, d, step):      # after touching a level while moving in direction d: +1 bounce (against d) by step before going step further
    for u in range(t + 1, min(a.n, t + 121)):
        m = d * (a.lp[u] - a.lp[t])
        if m <= -step: return 1
        if m >= step: return 0
    return None
def fib(a, ratios):              # retracement levels of the last completed leg, touched after its end was confirmed
    o = []
    for (i0, c0, k0), (i1, c1, k1), nx in zip(a.piv1, a.piv1[1:], a.piv1[2:] + [(a.n, a.n, 0)]):
        for q in ratios:
            lv = a.lp[i1] - q * (a.lp[i1] - a.lp[i0]); d = -k1
            if d * (a.lp[c1] - lv) >= 0: continue
            for t in range(c1 + 1, min(nx[1], a.n)):
                if d * (a.lp[t] - lv) >= 0: o.append(outcome(a, t, d, a.thr1[t] / 2)); break
    return [x for x in o if x is not None]
def prior(a, off=0.0):           # last confirmed swing top / bottom, optionally moved by off thresholds
    o = []; P = a.piv1
    for j, (i, c, k) in enumerate(P):
        lv = a.lp[i] + off * a.thr1[i]; e = next((c2 for i2, c2, k2 in P[j + 1:] if k2 == k), a.n)
        if k * (a.lp[c] - lv) >= 0: continue
        for t in range(c + 1, e):
            if k * (a.lp[t] - lv) >= 0: o.append(outcome(a, t, k, a.thr1[t] / 2)); break
    return [x for x in o if x is not None]
def rnd(a, frac=0.0):            # round numbers: 1,1.5,2,2.5,3,4,5,6,7,8,9 x 10^k ; placebo moves the grid by frac
    g = np.sort(np.concatenate([np.log(np.array([1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 9]) * 10.0 ** k) for k in range(-1, 10)])) + frac; o = []; last = -99
    for t in range(a.t0 + 1, a.n):
        q0, q1 = np.searchsorted(g, a.lp[t - 1]), np.searchsorted(g, a.lp[t])
        if q0 != q1 and t - last > 10: o.append(outcome(a, t, 1 if q1 > q0 else -1, a.thr1[t] / 2)); last = t
    return [x for x in o if x is not None]
res = {}
for pool, keys in (('iran', f1.IR), ('world', f1.GL)):
    for nm, fn, pl in (('fib', lambda a: fib(a, (.382, .5, .618)), lambda a: fib(a, rng.uniform(.2, .8, 3))), ('prior', prior, lambda a: prior(a, rng.uniform(-.6, .6))), ('round', rnd, lambda a: rnd(a, rng.uniform(.03, .2)))):
        x = [z for k in keys for z in fn(A[k])]; ob = np.mean(x); pb = np.array([np.mean([z for k in keys for z in pl(A[k])]) for _ in range(150)]); res[f'{pool}|{nm}'] = dict(bounce=float(ob), n=len(x), placebo=float(pb.mean()), p=float((1 + (pb >= ob).sum()) / 151))
h = f1.holm([v['p'] for v in res.values()]); [v.update(holm=float(x)) for v, x in zip(res.values(), h)]
pat = {}; H = 20
def fbreak(a):                   # 55-day breakout that closes back inside within 5 sessions -> expected direction opposite
    P = pd.Series(a.p); hi, lo = P.shift(1).rolling(55).max().values, P.shift(1).rolling(55).min().values; o = {}
    for t in range(a.t0, a.n - 5):
        for s, lv in ((1, hi[t]), (-1, lo[t])):
            if np.isfinite(lv) and s * (a.p[t] - lv) > 0 and s * (a.p[t - 1] - (hi if s == 1 else lo)[t - 1]) <= 0:
                for u in range(t + 1, t + 6):
                    if s * (a.p[u] - lv) < 0: o[u] = -s; break
    return o
for pool, keys in (('iran', f1.IR), ('world', f1.GL)):
    T = {}
    for k in keys:
        a = A[k]; dv, el, _ = ev[k]; fb = fbreak(a); fut = np.full(a.n, np.nan); fut[:-H - 1] = (a.lp[H + 1:] - a.lp[1:-H]) / a.thr1[:-H - 1]
        for nm, e, s in (('elliott_up_end', el, -1), ('elliott_down_end', el, 1), ('bear_div', dv, -1), ('bull_div', dv, 1), ('false_break', fb, None)): T.setdefault(nm, []).append((a, fut, [(t, v) for t, v in e.items() if s is None or v == s]))
    for nm, L in T.items():
        def score(shift):
            z = []
            for a, fut, e in L:
                lo = a.t0; m = a.n - lo
                for t, v in e: u = lo + (t - lo + shift) % m; z.append(v * fut[u])
            z = np.array(z); return np.nanmean(z) if np.isfinite(z).any() else 0
        ob = score(0); nu = np.array([score(int(q)) for q in rng.integers(40, 5000, 1000)]); pat[f'{pool}|{nm}'] = dict(effect_sigma=float(ob), n=int(sum(len(e) for _, _, e in L)), p=float((1 + (nu >= ob).sum()) / 1001))
h = f1.holm([v['p'] for v in pat.values()]); [v.update(holm=float(x)) for v, x in zip(pat.values(), h)]
json.dump(dict(levels=res, patterns=pat), open(f1.OUT + '/f45.json', 'w'), indent=0); print(pd.DataFrame(res).T.round(3).to_string()); print(pd.DataFrame(pat).T.round(3).to_string())
