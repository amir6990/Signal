import pickle, json, numpy as np, pandas as pd, f1, f2
A, F, _ = pickle.load(open('/tmp/feat.pkl', 'rb')); R = {}; asset = {}
for h in (20, 60):
    tests = []
    for pool, keys in (('iran', f1.IR), ('world', f1.GL)):
        out, Y, B = pickle.load(open(f'/tmp/f2_{pool}_{h}.pkl', 'rb')); 
        for (e, m), P in out.items():
            refs = [('M0', {k: B[(e, k)] for k in P})] + ([('M12', out[(e, 'M12')])] if '+' in m else [])
            for rn, Q in refs:
                if '+' in m and rn == 'M0': continue
                d = f2.pooled_diff(A, keys, P, Q, Y, e); bs = pd.concat([pd.Series((Q[k] - Y[k][e]) ** 2, A[k].idx) for k in P], axis=1).mean(1).reindex(d.index).mean()
                hv = len(d) // 2; yr = d.groupby(d.index.year).agg(['mean', 'size']); yr = yr[yr['size'] >= 60]
                tests.append(dict(pool=pool, event=e, model=m, vs=rn, h=h, skill=float(d.mean() / bs), p=f2.boot(d, 60 if h == 20 else 120), half1=float(d[:hv].mean() / bs), half2=float(d[hv:].mean() / bs), years=float((yr['mean'] > 0).mean()), last=float(d['2024':].mean() / bs), n=len(d)))
                for k in P:
                    dk = pd.Series(f2.diff(P[k], Q[k], Y[k][e]), A[k].idx).dropna(); b = np.nanmean(((Q[k] - Y[k][e]) ** 2)[np.isfinite(P[k])]); H = len(dk) // 2; yk = dk.groupby(dk.index.year).agg(['mean', 'size']); yk = yk[yk['size'] >= 60]
                    asset[f'{h}|{k}|{e}|{m}|{rn}'] = dict(skill=float(dk.mean() / b), h1=float(dk[:H].mean() / b), h2=float(dk[H:].mean() / b), years=float((yk['mean'] > 0).mean()), p=f2.boot(dk, 60 if h == 20 else 120, 1000), n=len(dk), base=float(np.nanmean(Y[k][e])), last=float(dk['2024':].mean() / b))
    q = f1.bh([t['p'] for t in tests]); [t.update(q=float(x)) for t, x in zip(tests, q)]; R[h] = tests
json.dump(dict(tests=R, asset=asset), open(f1.OUT + '/f2.json', 'w'), indent=0, default=float)
if __name__ == '__main__':
    for h in (20, 60):
        T = pd.DataFrame(R[h]); print(h, len(T), 'pass q<.05:', (T.q <= .05).sum()); print(T.sort_values('p').head(24 if h == 20 else 12).round(4).to_string())
    T = pd.DataFrame(R[20]); print(T[T.model.isin(['M3','M7','M8','M9','M10']) | T.model.str.contains(r'\+')].sort_values(['pool','event']).round(4).to_string())
