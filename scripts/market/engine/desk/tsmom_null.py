"""tsmom_null.py: how often does a meaningless signal of the same slowness do as well as the trend signal of tsmom.py? Written after the first results of test 1 because its
block resampling proved too generous on placebo signals; it only makes the verdict stricter or more exact. All 24 cells of the look-back × holding table at once.
Two kinds of null: "noise" (sums of random numbers over the same look-back, with a common and an industry part, so names move in groups as real trends do) and "shift" (the
real signal, all names together, moved in time by 250 sessions or more). Usage: python3 -I tsmom_null.py panel.npz scores.npz all.json out.npz sets seed"""
import sys, os, json, importlib.util as iu, numpy as np
s = iu.spec_from_file_location('tsmom', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tsmom.py')); X = iu.module_from_spec(s); s.loader.exec_module(X)
KS, HS = (1, 3, 6, 9, 12, 24), (20, 60, 120, 240)
def main(panel, scores, allj, out, sets, seed):
    P = X.load(panel, scores); d = P['d']; T, N = P['tr'].shape; t0 = int(np.searchsorted(d, X.START)); rf = X.rf_index(d); V = X.ewvol(P['TR'], P['tr']); W = X.weight(V); nxt = X.M.next_exit(P['tr'], P['DQ']); ix = np.arange(N)
    use = np.where(P['liq'][t0:].any(0))[0]; tk = json.load(open(allj)); k = tk['k']; ind = {r[0]: r[k.index('ind')] for r in tk['r']}; lab = [ind.get(str(c), 'x' + str(i % 12)) for i, c in enumerate(P['codes'])]; gi = np.unique([lab[j] for j in use], return_inverse=True)[1]; ng = gi.max() + 1
    R, B = {}, {}
    for H in HS:   # return, tradable mask and weight of every name and list day, once
        r = np.zeros((T - t0, len(use)), np.float32); b = np.zeros((T - t0, len(use)), bool)
        for t in range(t0, T - 1 - H): e = t + 1; b[t - t0] = (P['liq'][t] & P['tr'][e] & ~P['UQ'][e] & np.isfinite(W[t]))[use]; r[t - t0] = (P['TR'][nxt[e + H], ix] / P['TR'][e] - 1 - X.COST)[use]
        w = np.where(b, W[t0:][:, use], 0).astype(np.float32); R[H], B[H] = np.nan_to_num(r) * w, w
    y4 = d[t0:] >= 20210321
    def cell(L, H, few=20):
        w, rw = B[H], R[H]; ok = w > 0; f = np.isfinite(L); s = f & (L > 0) & ok; o = f & ~(L > 0) & ok; ns, no = s.sum(1), o.sum(1); g = (ns >= few) & (no >= few)
        a = np.full(len(w), np.nan); a[g] = ((rw * s).sum(1) / np.maximum((w * s).sum(1), 1e-9) - (rw * o).sum(1) / np.maximum((w * o).sum(1), 1e-9))[g]; return float(np.nanmean(a)), float(np.nanmean(a[y4]))
    S = {k: X.signal(P, rf, k)[t0:][:, use] for k in KS}; real = np.array([[cell(S[k], H) for H in HS] for k in KS]); rng = np.random.default_rng(seed); nul = []; sh = []
    look = {k: max(20, round(k * 20)) for k in KS}
    for i in range(sets):
        n = T - t0 + 500; e = rng.standard_normal((n, len(use))) + 0.7 * rng.standard_normal((n, 1)) + 0.7 * rng.standard_normal((n, ng))[:, gi]; c = np.cumsum(e, 0).astype(np.float32); q = []
        for k in KS: z = c[500:] - c[500 - look[k]:n - look[k]]; z = np.where(np.isfinite(S[k]), z, np.nan); q.append([cell(z, H) for H in HS])
        nul.append(q)
    if seed == 1:
        for j in range(250, T - t0 - 249, 25): sh.append([[cell(np.roll(S[k], j, 0), H) for H in HS] for k in KS])
    np.savez(out, real=real, noise=np.array(nul), shift=np.array(sh))
def read(files):
    Z = [np.load(f) for f in files]; real = Z[0]['real']; o = {'real': real.round(4).tolist()}
    for nm in ('noise', 'shift'):
        A = np.concatenate([z[nm] for z in Z if z[nm].size]); m, sd = A.mean(0), A.std(0); t = (real - m) / sd; Q = (A - m) / sd; mx = Q.reshape(len(A), -1, 2).max(1); n = len(A) + 1
        o[nm] = dict(sets=len(A), mean=m.round(4).tolist(), sd=sd.round(4).tolist(), p=((1 + (A >= real).sum(0)) / n).round(4).tolist(), pFam=((1 + (mx[:, None, None, :] >= t[None]).sum(0)) / n).round(4).tolist())
    return o
if __name__ == '__main__':
    a = sys.argv
    if a[1] == 'read': o = read(a[3:]); json.dump(o, open(a[2], 'w')); [print(nm, KS[i], HS[j], 'adv all/1400', o['real'][i][j], 'p', o[nm]['p'][i][j], 'family', o[nm]['pFam'][i][j], 'null mean', o[nm]['mean'][i][j]) for nm in ('noise', 'shift') for i in range(6) for j in range(4)]
    else: main(*a[1:5], int(a[5]), int(a[6]))
