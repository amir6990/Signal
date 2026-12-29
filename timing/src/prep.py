import pickle, time, numpy as np, tdata, windows as W, f1, feats
t = time.time(); raw = tdata.load_all(); A = f1.load(f1.IR + f1.GL, raw); tr = {k: W.spectral_track(a, null='rw') for k, a in A.items()}
F = feats.build(A, raw, tr); pickle.dump((A, F, tr), open('/tmp/feat.pkl', 'wb')); print(round(time.time() - t))
for k in F: print(k, {b: (d.shape[1], round(float(d.iloc[1000:].isna().mean().max()), 2)) for b, d in F[k].items()})
print(feats.jalali(feats.pd.Timestamp('2026-12-28')), feats.jalali(feats.pd.Timestamp('2025-03-20')), feats.jalali(feats.pd.Timestamp('2021-03-20')), feats.jfirst(1405, 10))
print(F['tedpix']['flow'].tail(2)); print(F['usd']['inter'].tail(1).T)
