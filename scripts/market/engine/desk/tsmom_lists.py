"""tsmom_lists.py: the weekly model's lists (gbmPF, 20 sessions, as in medium.py) and the same model with the 12-month excess return and its volatility-scaled
value as extra inputs (gbmPFT), for test 3c of docs/TIME_SERIES_MOMENTUM.md. Needs pandas and scikit-learn. Usage: python3 -I tsmom_lists.py panel.npz scores.npz flows.npz out.npz"""
import sys, os, importlib.util as iu, numpy as np
s = iu.spec_from_file_location('tsmom', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tsmom.py')); T_ = iu.module_from_spec(s); s.loader.exec_module(T_); M = T_.M
panel, scores, flows, out = sys.argv[1:5]; n = len(np.load(scores)['liq'])
Z = np.load(panel, allow_pickle=True)
if len(Z['dates']) != n: panel = out + '.panel.npz'; np.savez(panel, **{k: Z[k][:n] if k not in ('codes', 'meta') else Z[k] for k in Z.files})
G = M.features(panel, scores, flows); P = T_.load(panel, scores); x = T_.signal(P, T_.rf_index(P['d']), 12); z = x / T_.ewvol(P['TR'], P['tr'])
def full(a): o = np.full((G['T'], G['N']), np.nan); o[P['keep']] = a; return np.where(G['tr'], o, np.nan)
def rank(a): return (G['D'](np.where(G['liq'], a, np.nan)).rank(axis=1, pct=True).to_numpy() - 0.5).astype(np.float32)
x, z = full(x), full(z); extra = [np.clip(x, -50, 50).astype(np.float32), np.clip(z, -50, 50).astype(np.float32), rank(x), rank(z), np.where(np.isfinite(x), (x > 0).astype(np.float32), np.nan).astype(np.float32)]
t0 = int(np.searchsorted(G['dates'], M.START)); y = M.target(G, 20); sc = {k: np.full((G['T'], G['N']), np.nan) for k in ('gbmPF', 'gbmPFT')}
for nm, cols in (('gbmPF', G['PF']), ('gbmPFT', G['PF'] + extra)):
    for t in range(t0, G['T']):
        if (t - t0) % M.REFIT == 0: m = M.boost(*M.rows(G, cols, y, G['tf'], t, 20)); print(nm, G['dates'][t], flush=True)
        js = np.where(G['liq'][t])[0]
        if len(js): sc[nm][t, js] = m.predict(G['X'](cols, t, js))
np.savez_compressed(out, dates=G['dates'], **{k: M.top_share(v, G['liq']) for k, v in sc.items()})
