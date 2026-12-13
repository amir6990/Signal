"""scores.py: point-in-time daily scores for the executable-rule tests (research only).
- rank20: ridge (lambda 10) forecast of the 20-session return, same features/target/purge as replay.py, refit every 120 sessions.
- pdn5: queue.py's sell-lock model (any full sell lock in the next 5 sessions), refit every 120 sessions.
Refit dates: env SCORES_LOCK=lock.json -> its "refits" list (the live champion; the last fit stays in use until a new refit is
promoted); without it, every 120 sessions from 2009-01-01 (the research default). Each day's score uses only models fitted on
data that had closed before it.
Usage: python3 -I scores.py panel.npz out.npz"""
import sys, os, json, numpy as np
PANEL, OUTF = sys.argv[1], sys.argv[2]
qsrc = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'queue.py')).read().split('T0 = int(np.searchsorted')[0]
qsrc = qsrc.replace("PANEL, OUTF = sys.argv[1], sys.argv[2]", "")
_keep = (PANEL, OUTF); sys.argv = ['queue.py', PANEL, '/dev/null']
exec(compile(qsrc.replace("os.path.dirname(os.path.abspath(__file__))", repr(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))), 'queue_head', 'exec'))
PANEL, OUTF = _keep
H2 = 20
fwd20 = np.vstack([LTRf[H2:] - LTRf[:-H2], np.full((H2, N), np.nan)]); zt20 = fwd20 / (s20 * np.sqrt(H2))
T0 = int(np.searchsorted(dates, 20090101)); REF = 120; rng = np.random.default_rng(7)
rank20 = np.full((T, N), np.nan, np.float32); pdn5 = np.full((T, N), np.nan, np.float32); pdn1 = np.full((T, N), np.nan, np.float32); pup5 = np.full((T, N), np.nan, np.float32); pup1 = np.full((T, N), np.nan, np.float32)
tdates = np.arange(260, T, 5)
_lock = os.environ.get('SCORES_LOCK')
REFAT = set(int(x) for x in json.load(open(_lock))['refits']) if _lock else None
if REFAT is not None: assert int(dates[T0]) in REFAT, 'the first refit must be the first session of 2009'
def due(t): return (int(dates[t]) in REFAT) if REFAT is not None else (t - T0) % REF == 0
for t in range(T0, T):
    if due(t):
        cut = t - H2 - 5; Xs, ys = [], []
        for s in tdates[tdates <= cut]:
            js = np.where(liq[s] & np.isfinite(zt20[s]))[0]
            if len(js): Xs.append(X_at(s, js)); ys.append(np.clip(zt20[s, js], -5, 5))
        KQ = K; K = Xs[0].shape[1]
        Mr = ridge_fit(np.vstack(Xs), np.concatenate(ys), lam=10.0)
        K = KQ
        end = t - 6; XX = []; y5 = []; y1 = []; u5 = []; u1 = []
        for s in np.arange(260, end, 2):
            js = np.where(cand[s])[0]
            if not len(js): continue
            yv = Y['dn_h5'][s, js] | Y['up_h5'][s, js]; keep = yv | (rng.random(len(js)) < 0.2); js = js[keep]
            XX.append(XQ(s, js)); y5.append(Y['dn_h5'][s, js].astype(float)); y1.append(Y['dn_h1'][s, js].astype(float))
            u5.append(Y['up_h5'][s, js].astype(float)); u1.append(Y['up_h1'][s, js].astype(float))
        XX = np.vstack(XX)
        Md5 = gbm_fit(XX, np.concatenate(y5), trees=60, depth=3, lrate=0.1, sub=0.3, minLeaf=300)
        Md1 = gbm_fit(XX, np.concatenate(y1), trees=60, depth=3, lrate=0.1, sub=0.3, minLeaf=300)
        Mu5 = gbm_fit(XX, np.concatenate(u5), trees=60, depth=3, lrate=0.1, sub=0.3, minLeaf=300)
        Mu1 = gbm_fit(XX, np.concatenate(u1), trees=60, depth=3, lrate=0.1, sub=0.3, minLeaf=300)
        # sampling weight: negatives kept at 20%, so raw scores are odds-shifted; store the factor to calibrate later

        print('refit', dates[t], flush=True)
    js = np.where(liq[t])[0]
    if len(js): rank20[t, js] = ridge_pred(Mr, X_at(t, js)) * s20[t, js] * np.sqrt(H2)
    js = np.where(cand[t])[0]
    if len(js): X = XQ(t, js); pdn5[t, js] = gbm_pred(Md5, X); pdn1[t, js] = gbm_pred(Md1, X); pup5[t, js] = gbm_pred(Mu5, X); pup1[t, js] = gbm_pred(Mu1, X)
np.savez_compressed(OUTF, rank20=rank20, pdn5=pdn5, pdn1=pdn1, pup5=pup5, pup1=pup1, Yu1=Y['up_h1'], Yu5=Y['up_h5'], Yd1=Y['dn_h1'], Yd5=Y['dn_h5'], cand=cand, UQ=UQ, DQ=DQ, liq=liq, elig=elig, limU=limU.astype(np.float32), limD=limD.astype(np.float32))
print('done', OUTF)
