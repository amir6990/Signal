import json, time, numpy as np, f1, windows as W
t = time.time(); A = f1.load(f1.IR + f1.GL); tr = {k: W.spectral_track(a) for k, a in A.items()}
pools = dict(iran=f1.IR, world=f1.GL)
info, S, P = f1.run(A, pools, tracks=tr); ks = list(P)
import glob
C = [r for f in sorted(glob.glob('/tmp/nullc_*.json')) for r in json.load(open(f))]
trw = {k: W.spectral_track(a, null='rw') for k, a in A.items()}; _, _, pb = f1.run(A, pools, tracks=trw, scr=False, models=['T11'])
for pn in pools: P[(pn, 'T11b')] = pb[(pn, 'T11')]
ks = list(P)
for k in ks:
    key = '|'.join(k)
    if key in C[0]: P[k]['pC'] = (1 + sum(r[key] >= P[k]['z'] for r in C)) / (len(C) + 1); P[k]['zC'] = float(np.mean([r[key] for r in C])); P[k]['p_protocol'] = P[k]['p']; P[k]['p'] = max(P[k]['p'], P[k]['pC'])
for k in S:
    key = '|'.join(k)
    if key in C[0]: S[k]['pC'] = (1 + sum(r[key] >= S[k]['z'] for r in C)) / (len(C) + 1); S[k]['p'] = max(S[k]['pA'], S[k]['pC'])
    else: S[k]['p'] = S[k]['pA']
h = f1.holm([P[k]['p'] for k in ks]); [P[k].update(holm=float(x)) for k, x in zip(ks, h)]
q = f1.bh([S[k]['p'] for k in S]); [S[k].update(q=float(x)) for k, x in zip(S, q)]
sens = {}
for w, k in ((2, 1), (7, 1), (4, 2)): _, s, p = f1.run(A, pools, w=w, k=k, tracks=tr, scr=False); sens[f'w{w}k{k}'] = {'|'.join(x): dict(z=v['z'], pA=v['pA'], recall=v['recall'], cover=v['cover']) for x, v in p.items()}
spec = {k: dict(fits=len(v), signif=sum(x[1] <= .05 for x in v), last=dict(p=v[-1][1], period=v[-1][2]), rw_signif=sum(x[1] <= .05 for x in trw[k]), rw_last=dict(p=trw[k][-1][1], period=trw[k][-1][2])) for k, v in tr.items()}
R = f1.load(f1.REP); _, rs, _ = f1.run(R, {}, scr=False)
json.dump(dict(pooled={'|'.join(k): v for k, v in P.items()}, single={'|'.join(k): v for k, v in S.items()}, sens=sens, spectral=spec, replication={'|'.join(k): v for k, v in rs.items()}, cluster_m={k: i['m'] for k, i in info.items()}), open(f1.OUT + '/f1.json', 'w'), indent=0, default=float)
for k in ks: v = P[k]; print(k, 'pC', v.get('pC'), 'zC', v.get('zC'), 'rec %.3f cov %.3f z %.2f pA %.3f pB %s holm %.2f' % (v['recall'], v['cover'], v['z'], v['pA'], v['pB'], v['holm']))
print({k: (sum(x[1] <= .05 for x in v), len(v)) for k, v in trw.items()}); print('min q single', min(S.items(), key=lambda x: x[1]['q'])); print('share p<.05 single', np.mean([v['pA'] < .05 for v in S.values()])); print(round(time.time() - t))
