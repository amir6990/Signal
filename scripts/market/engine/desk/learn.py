"""learn.py: the self-learning step (Amir's rule of 2026-12-13: the model monitors itself and retrains on evidence, without
overfitting to noise). Started by model-learn.yml when monitor.py fires a trigger. It can make exactly two kinds of change to
scripts/market/engine/desk/lock.json (the market engine's own copy of the Finance Hub method), and only after the pre-registered tests below:
  promote   add a refit date and/or a probability-map date at the latest session (a challenger replaces the champion);
  rollback  remove the last promotion when, on the sessions since it went live, the previous champion has done significantly better.
Nothing else (features, model family, hyper-parameters, the BQ10 rule, its thresholds and cost) ever changes here.
Thresholds: the desk's thresholds act on calibrated odds, so a promoted probability map already moves where they cut the raw
score. Choosing the threshold itself from recent data was tested walk-forward on 2014-2026 (grid 15-35%, look-back 120, 250 and
500 sessions): it did worse than the fixed 20% every time (-0.12 to -0.17% per signal day), so it is not part of the loop.

How a challenger is tested (all fixed in advance; RULES below):
  1. Holdout = the last HOLD matured sessions. A probe challenger is built as if it had been promoted at the first holdout session
     P: the same refit/map procedure, fitted only on outcomes that had closed before P. The champion's scores on the holdout are
     out of sample too (its last fit and map are older than P).
  2. Candidates: M = a new probability map at P (ranking unchanged); RM = a refit at P plus a new map at P.
  3. Measures per holdout session, challenger minus champion: AUC of the 5-session buy-lock and sell-lock scores (RM only), log
     loss of the calibrated odds (both), and the BQ10 trade rule's net result per signal day after 1.25% cost (both).
  4. One-sided p-values from a moving-block bootstrap over sessions (blocks of 5: the labels overlap), Holm-corrected across every
     improvement hypothesis of every candidate in the run. A candidate passes if at least one improvement is significant and at
     least MIN_* in size, none of its measures is significantly worse (p < WORSE_P), and the BQ10 result is not significantly worse.
  5. RM is preferred when both pass. The promoted change is the same procedure applied at the latest session (fitted on all closed
     outcomes), so what goes live is what was tested, refreshed.
Rollback: once ROLL matured sessions have passed since the last promotion, the previous champion is rebuilt and compared on those
sessions with the same measures; if it is significantly better (same Holm rule), the promotion is removed.
Every run appends its evidence to scripts/market/engine/desk/model-changes.jsonl when it changes the lock, and always writes learn-result.json.
Usage: python3 -I learn.py panel.npz champ_scores.npz champ_calib.npz lock.json workdir"""
import sys, os, json, subprocess, datetime as dt, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import learnlib as L, lockrisk as K

RULES = dict(HOLD=60, ROLL=40, ALPHA=0.05, WORSE_P=0.05, MIN_AUC=0.005, MIN_LL_REL=0.01, BLOCK=5)


def run(cmd, env=None):
    e = dict(os.environ); e.update(env or {})
    print('$', ' '.join(cmd), flush=True); subprocess.run(cmd, check=True, env=e)


def build(panel, lock, wd, tag, scores=None):
    """Rebuild scores (unless given) and calibration for a lock; returns (scores path, calib path)."""
    lf = os.path.join(wd, f'lock-{tag}.json'); json.dump(lock, open(lf, 'w'))
    if scores is None:
        scores = os.path.join(wd, f'scores-{tag}.npz')
        run([sys.executable, '-I', os.path.join(HERE, 'run', 'scores.py'), panel, scores], dict(SCORES_LOCK=lf))
    cal = os.path.join(wd, f'calib-{tag}.npz')
    run([sys.executable, '-I', os.path.join(HERE, 'run', 'calib.py'), panel, scores, cal, cal + '.json'], dict(CALIB_LOCK=lf))
    return scores, cal


def measures(ctx, S, C, ts, rank_too):
    """Per-session series for one model: AUC up5/dn5 (if rank_too), log loss up5/dn5, BQ10 net per day (0 on no-trade days)."""
    out = {}
    if rank_too:
        out['auc_up5'] = L.session_auc(S['pup5'], S['Yu5'], S['cand'], ts); out['auc_dn5'] = L.session_auc(S['pdn5'], S['Yd5'], S['cand'], ts)
    out['ll_up5'] = L.session_logloss(C['cup5'], S['Yu5'], S['cand'], ts)[0]; out['ll_dn5'] = L.session_logloss(C['cdn5'], S['Yd5'], S['cand'], ts)[0]
    tsb = ts[ts <= ctx['T'] - 2 - L.H]
    r, _ = L.bq_trades(C['cup5'], tsb, ctx['tr'], ctx['UQ'], ctx['DQ'], ctx['TR'], S['liq']); out['bq10'] = np.nan_to_num(r)
    return out


def compare(ch, x):
    """Challenger minus champion, oriented so that positive = challenger better. Returns {measure: (mean, p_better, p_worse)}."""
    res = {}
    for k in x:
        if k not in ch: continue
        d = (x[k] - ch[k]) if not k.startswith('ll_') else (ch[k] - x[k])
        m, p_b, _ = L.block_bootstrap_mean(d, RULES['BLOCK']); _, p_w, _ = L.block_bootstrap_mean(-np.asarray(d, float), RULES['BLOCK'])
        base = float(np.nanmean(ch[k]))
        res[k] = dict(diff=round(float(m), 5), champion=round(base, 5), p_better=round(p_b, 4), p_worse=round(p_w, 4))
    return res


def decide(tests):
    """tests: {candidate: {measure: {diff, champion, p_better, p_worse}}}. Pure function (unit-tested).
    Returns (winner or None, per-candidate verdicts)."""
    hyp = [(c, k) for c, t in tests.items() for k in t if k != 'bq10']
    rej = L.holm([tests[c][k]['p_better'] for c, k in hyp], RULES['ALPHA']) if hyp else []
    sig = {h: bool(r) for h, r in zip(hyp, rej)}; verdict = {}
    for c, t in tests.items():
        def big(k):
            v = t[k]; return v['diff'] >= RULES['MIN_AUC'] if k.startswith('auc_') else v['diff'] >= RULES['MIN_LL_REL'] * abs(v['champion'])
        better = [k for k in t if k != 'bq10' and sig.get((c, k)) and big(k)]
        worse = [k for k in t if t[k]['p_worse'] < RULES['WORSE_P']]
        verdict[c] = dict(passes=bool(better) and not worse, better=better, worse=worse)
    for c in ('RM', 'M'):
        if c in verdict and verdict[c]['passes']: return c, verdict
    return None, verdict


def main(panel, champ_s, champ_c, lockf, wd):
    os.makedirs(wd, exist_ok=True)
    Z = np.load(panel, allow_pickle=True); d = Z['dates']; T = len(d)
    ret = Z['ret'].astype(float); ctx = dict(T=T, tr=np.isfinite(ret), TR=np.cumprod(1 + np.nan_to_num(ret), 0))
    lock = json.load(open(lockf)); hist = lock.setdefault('history', []); now = int(d[-1])
    last_m = T - L.MATURE; result = dict(at=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'), asOf=now, champion=lock['champion'], rules=RULES)
    S0 = np.load(champ_s); C0 = np.load(champ_c); ctx['UQ'], ctx['DQ'] = K.fills(Z, S0)   # the queues a trade is settled by (docs/LOCK_RISK.md)
    pos = lambda D: int(np.searchsorted(d, int(D)))
    changes = []
    # ---- rollback check of the last live promotion
    live = [h for h in hist if h.get('status') == 'live']
    if live:
        h = live[-1]; t0 = pos(h['date'])
        if last_m - t0 >= RULES['ROLL']:
            ts = np.arange(t0, last_m); prev = dict(lock, refits=h['prev']['refits'], calibAt=h['prev']['calibAt'])
            refit_changed = prev['refits'] != lock['refits']
            sp, cp = build(panel, prev, wd, 'prev', None if refit_changed else champ_s)
            Sp, Cp = np.load(sp), np.load(cp)
            tests = {'PREV': compare(measures(ctx, S0, C0, ts, refit_changed), measures(ctx, Sp, Cp, ts, refit_changed))}
            hyp = [k for k in tests['PREV'] if k != 'bq10']; rej = L.holm([tests['PREV'][k]['p_better'] for k in hyp], RULES['ALPHA'])
            prev_better = [k for k, r in zip(hyp, rej) if r]
            result['rollbackCheck'] = dict(promotion=h['date'], sessions=len(ts), tests=tests, prevBetter=prev_better)
            if prev_better:
                h['status'] = 'rolled-back'; h['rolledBackAt'] = now
                lock['refits'], lock['calibAt'] = prev['refits'], prev['calibAt']; lock['champion'] = h['prevChampion']
                changes.append(dict(kind='rollback', of=h['date'], champion=lock['champion'], evidence=result['rollbackCheck']))
            else:
                h['status'] = 'confirmed'; h['confirmedAt'] = now
                changes.append(dict(kind='confirm', of=h['date'], champion=lock['champion'], evidence=result['rollbackCheck']))
    # ---- challenger test (skipped right after a rollback, and while the last change is younger than the holdout)
    lastchange = max([pos(x) for x in lock['refits']] + [pos(x) for x in lock['calibAt'] if int(x) <= now])
    p = last_m - RULES['HOLD']
    if any(c['kind'] == 'rollback' for c in changes):
        result['test'] = 'skipped: rolled back in this run'
    elif lastchange >= p:
        result['test'] = f'skipped: the last change ({int(d[lastchange])}) falls inside the holdout'
    else:
        P = int(d[p]); ts = np.arange(p, last_m)
        lockM = dict(lock, calibAt=sorted(set(lock['calibAt']) | {P})); lockR = dict(lockM, refits=sorted(set(lock['refits']) | {P}))
        _, cm = build(panel, lockM, wd, 'M', champ_s)
        sr, cr = build(panel, lockR, wd, 'RM')
        ch = measures(ctx, S0, C0, ts, True)
        tests = {'M': compare({k: v for k, v in ch.items() if not k.startswith('auc_')}, measures(ctx, S0, np.load(cm), ts, False)),
                 'RM': compare(ch, measures(ctx, np.load(sr), np.load(cr), ts, True))}
        win, verdict = decide(tests)
        result['test'] = dict(probe=P, holdout=[P, int(d[last_m - 1])], sessions=len(ts), tests=tests, verdict=verdict, winner=win)
        if win:
            new = dict(lock); new['calibAt'] = sorted(set(lock['calibAt']) | {now})
            if win == 'RM': new['refits'] = sorted(set(lock['refits']) | {now})
            cid = f"c{len(hist) + 1}-{now}"
            hist.append(dict(date=now, kind=win, status='live', prevChampion=lock['champion'], prev=dict(refits=lock['refits'], calibAt=lock['calibAt']),
                             probe=P, champion=cid))
            new['champion'] = cid; new['since'] = dt.date.today().isoformat(); new['history'] = hist; lock = new
            changes.append(dict(kind='promote', what=win, champion=cid, date=now, evidence=result['test']))
    result['changes'] = [c['kind'] for c in changes]; result['championAfter'] = lock['champion']
    json.dump(result, open(os.path.join(wd, 'learn-result.json'), 'w'), indent=1)
    if changes:
        json.dump(lock, open(lockf, 'w'), indent=1)
        with open(os.path.join(HERE, 'model-changes.jsonl'), 'a') as f:
            for c in changes: f.write(json.dumps(dict(at=result['at'], asOf=now, **c)) + '\n')
    print(json.dumps(dict(changes=result['changes'], champion=lock['champion'], test=result.get('test') if isinstance(result.get('test'), str) else
                          {k: result['test'][k] for k in ('probe', 'winner', 'verdict')})))


if __name__ == '__main__':
    main(*sys.argv[1:6])
