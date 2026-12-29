"""Negative and positive controls for F1 and the size/power of the spectral detector."""
import sys, json, numpy as np, pandas as pd, f1, windows as W
part = sys.argv[1]; rng = np.random.default_rng(11)
A = f1.load(f1.IR + f1.GL); pools = dict(iran=f1.IR, world=f1.GL); mods = [m for m in W.MODELS if m != 'T11']
def synth(a, b=20):
    r = a.r[1:]; j = rng.integers(0, len(r) - b, len(r) // b + 1); x = np.concatenate([r[i:i + b] for i in j])[:len(r)]
    return W.Asset(a.key, pd.Series(np.exp(np.r_[0, np.cumsum(x)]), a.idx), a.pool)
if part == 'neg':
    ps = []
    for i in range(60):
        S = {k: synth(a) for k, a in A.items()}; _, s, p = f1.run(S, pools, nA=600, seed=i, tracks={k: [] for k in S}, scr=False, models=mods)
        ps.append([p[k]['pA'] for k in p])
    ps = np.array(ps); o = dict(reps=60, tests=int(ps.size), share05=float((ps < .05).mean()), share002=float((ps < .0021).mean()), by_model={'|'.join(k): float((ps[:, i] < .05).mean()) for i, k in enumerate(p)})
elif part == 'pow':
    o = {}
    base, _, _ = f1.run(A, pools, nA=50, tracks={k: [] for k in A}, scr=False, models=mods)
    for pn, keys in pools.items():
        for mod in ('T1', 'T4', 'T10', 'T12'):
            for add in (.05, .10, .15, .20):
                hit = 0; L = rng.integers(30, 6000, 1500)
                for rep in range(60):
                    rows, nul = [], []
                    for q in keys:
                        i = base[q]; m = i['M'][mod]; trd = np.where(i['tr'])[0]; inn = trd[m[trd]]
                        tp = rng.choice(trd, len(i['tp'])); mv = rng.random(len(tp)) < add / (1 - m[trd].mean()) * 1.0; out = ~m[tp]; mv &= out; tp = tp.copy(); tp[mv] = rng.choice(inn, mv.sum())
                        La = 30 + (L - 30) % (i['D'] - 60); rows.append(f1.stat(m, i['tr'], tp)); nul.append(np.stack([f1.hit_shifts(m, tp, La), f1.cov_shifts(m, i['tr'], La), np.full(len(L), len(tp))], -1))
                    p = (1 + (f1.Z(np.stack(nul, 1)) >= f1.Z(rows)).sum()) / (len(L) + 1); hit += p < .05 / 24
                o[f'{pn}|{mod}|+{int(add*100)}pts'] = hit / 60
else:
    t = np.arange(1000); r = A['tedpix'].r[A['tedpix'].t0:]; bb = lambda: np.cumsum(np.concatenate([r[j:j + 20] for j in rng.integers(0, len(r) - 20, 51)])[:1000]); o = {}
    for null in ('ar1', 'rw'):
        ps = [W.spectral_fit(bb(), rng, null=null)[0] for _ in range(150)]; o[null + ' size'] = float(np.mean(np.array(ps) <= .05))
        for amp in (.03, .06, .10): o[f'{null} power amp {amp}'] = float(np.mean([W.spectral_fit(bb() + amp * np.sin(2 * np.pi * t / 90 + rng.uniform(0, 6)), rng, null=null)[0] <= .05 for _ in range(60)]))
json.dump(o, open(f'{f1.OUT}/ctrl_f1_{part}.json', 'w'), indent=0, default=float); print(part, json.dumps(o, default=float)[:1800])
