"""Amendment A2: null C. The whole date-model pipeline is rerun on synthetic prices (28-day calendar blocks of real returns, the same blocks for
all assets of a run). Swing-anchored dates fit such prices too, so a model only counts if it beats what it scores there."""
import sys, json, numpy as np, pandas as pd, f1, windows as W
def synth(A, rng, blk=28):
    lo = min(a.day[1] for a in A.values()); hi = max(a.day[-1] for a in A.values()); st = rng.integers(lo, hi - blk, 3000); o = {}
    for k, a in A.items():
        r, d = a.r[1:], a.day[1:]; x = []; n = 0
        for s in st:
            i, j = np.searchsorted(d, (s, s + blk)); x.append(r[i:j]); n += j - i
            if n >= len(r): break
        x = np.concatenate(x)[:len(r)]; o[k] = W.Asset(k, pd.Series(np.exp(np.r_[0, np.cumsum(x)]), a.idx), a.pool)
    return o
if __name__ == '__main__':
    part, reps = int(sys.argv[1]), int(sys.argv[2]); A = f1.load(f1.IR + f1.GL); pools = dict(iran=f1.IR, world=f1.GL); mods = [m for m in W.MODELS if m != 'T11']; o = []
    for i in range(reps):
        S = synth(A, np.random.default_rng([part, i])); _, s, p = f1.run(S, pools, nA=31, seed=i, tracks={k: [] for k in S}, scr=False, models=mods)
        o.append({**{'|'.join(k): v['z'] for k, v in p.items()}, **{'|'.join(k): v['z'] for k, v in s.items()}})
    json.dump(o, open(f'/tmp/nullc_{part}.json', 'w'), default=float)
