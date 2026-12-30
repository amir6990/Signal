"""monitor.py: daily health check of the live champion model (part of the self-learning loop, Amir's rule of 2026-12-13).
Reads the scores and calibrated odds that desk-daily just rebuilt and measures, on matured sessions only:
  - ranking power: mean per-session AUC of the 5-session buy-lock (up5) and sell-lock (dn5) scores over the last WIN sessions,
    against the same rolling statistic over the champion's own out-of-sample history;
  - calibration: observed vs predicted lock rate in the zones the desk acts on (buy odds >= 20%, sell odds >= 15%), as a z score;
  - model age: sessions since the last refit and the last probability map;
  - BQ10 (the desk's trade rule) net result per signal day over the window, for the record;
  - the buy-list order (Amir's yes of 2026-12-14): over the last ORDER_WIN signal sessions whose exits have closed, the same-day
    net of the desk's first 8 buys minus the whole BQ10 list, with a block bootstrap. It cannot be fixed by a retest (the order is
    not a fitted model), so a significantly worse first 8 raises an alert (alerts[], code order-edge) with the evidence, not a retest.
  - the order switch (Amir's choice of 2026-12-14: drop the order only once it is proven worse): the first order-edge alert sets
    order.dropped (kept in the output file), and deskbuild.py then publishes the buy list with no ranks, in symbol order.
    The order comes back only when the first 8 are proven better over the same window (p_better <= ORDER_ALERT['p_worse']), so one
    noisy day cannot switch it back and forth. Every switch is logged in order.history with its evidence.
It changes nothing. When a pre-registered trigger fires it sets retest=true (startRetest=true at most once every min_gap sessions;
the date of the last one is kept in the output file itself), and desk-daily then starts model-learn.yml, where a
challenger has to beat the champion out of sample before anything changes (learn.py). Triggers and their thresholds are fixed
here in advance (TRIG); they come from the drift study of 2026-12-13 (signal-research/drift).
Usage: python3 -I monitor.py panel.npz scores.npz calib.npz lock.json out.json"""
import sys, os, json, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import learnlib as L, lockrisk as K

WIN = 60   # sessions in the recent window (about three months of trading)
TRIG = dict(
    auc_pct=10,        # recent mean AUC below this percentile of the champion's own rolling history (since 2016) -> retest
    cal_z=3.0,         # |observed - predicted| in an acting zone beyond this many standard errors -> retest
    cal_min_rows=200,  # ... only with at least this many rows in the zone
    max_age=240,       # sessions since the last refit or map beyond which a retest is due anyway (model decay, drift study)
    min_gap=10,        # sessions between two retests started by this monitor
)
ORDER_WIN = 250   # signal sessions (about a year) for the buy-list order check: a 60-session window holds only ~6 independent 10-session trades
ORDER_ALERT = dict(p_worse=0.05, min_days=60, block=10)   # alert when the first 8 are worse than the whole list with p <= 0.05 (fixed 2026-12-14)


def order_switch(prev, oe, worse, asof):
    """Keep or change the buy-list order state. prev: last state from the output file (or None). worse: order-edge alert today."""
    st = dict(dropped=None, history=[]) if not isinstance(prev, dict) else dict(dropped=prev.get('dropped'), history=list(prev.get('history') or []))
    ev = {k: oe.get(k) for k in ('start', 'end', 'days', 'meanDiff', 'p_worse', 'p_better', 'fillFirstK', 'fillAll')}
    if worse and not st['dropped']:
        st['dropped'] = dict(since=asof, **ev); st['history'].append(dict(at=asof, act='dropped', **ev))
    elif st['dropped'] and oe.get('meanDiff') is not None and oe['meanDiff'] > 0 and oe.get('p_better', 1) <= ORDER_ALERT['p_worse']:
        st['dropped'] = None; st['history'].append(dict(at=asof, act='restored', **ev))
    st['history'] = st['history'][-50:]
    st['rule'] = 'dropped when the first 8 are worse than the whole list with p <= %.2f; restored only when they are better with p <= %.2f' % (ORDER_ALERT['p_worse'], ORDER_ALERT['p_worse'])
    return st


def main(panel, scores, calib, lockf, outf):
    Z = np.load(panel, allow_pickle=True); S = np.load(scores); C = np.load(calib); lock = json.load(open(lockf))
    d = Z['dates']; T = len(d); cand = S['cand']; liq = S['liq']
    ret = Z['ret'].astype(float); tr = np.isfinite(ret); UQ, DQ = K.fills(Z, S)   # the queues a trade is settled by (docs/LOCK_RISK.md)
    TR = np.cumprod(1 + np.nan_to_num(ret), 0)
    last_m = T - L.MATURE                       # first session whose label is not known yet
    ts = np.arange(last_m - WIN, last_m)
    out = dict(version=1, asOf=int(d[-1]), champion=lock.get('champion'), window=dict(start=int(d[ts[0]]), end=int(d[ts[-1]]), sessions=WIN))
    pos = {int(x): i for i, x in enumerate(d)}
    lr = max(pos[int(x)] for x in lock['refits'] if int(x) in pos)
    mapd = max(int(x) for x in lock['calibAt'] if int(x) <= int(d[-1]))   # a map date need not be a session
    lm = int(np.searchsorted(d, mapd))
    out['age'] = dict(sinceRefit=int(T - 1 - lr), sinceMap=int(T - 1 - lm), lastRefit=int(d[lr]), lastMap=mapd)
    trig = []
    # ranking power against the champion's own history
    hist0 = int(np.searchsorted(d, 20160101))
    for raw, lab, key in (('pup5', 'Yu5', 'up5'), ('pdn5', 'Yd5', 'dn5')):
        a = L.session_auc(S[raw], S[lab], cand, np.arange(hist0, last_m))
        cur = float(np.nanmean(a[-WIN:]))
        h = a[:-WIN]; roll = np.array([np.nanmean(h[i - WIN:i]) for i in range(WIN, len(h) + 1)])   # history before the current window
        ref = np.nanpercentile(roll, [TRIG['auc_pct'], 50])
        out['auc_' + key] = dict(recent=round(cur, 4), usualLow=round(float(ref[0]), 4), median=round(float(ref[1]), 4))
        if cur < ref[0]: trig.append(dict(code='auc-' + key, why=f'{key} ranking AUC {cur:.3f} is below its usual low ({ref[0]:.3f})'))
    # calibration in the zones the desk acts on
    for ck, lab, lo, key in (('cup5', 'Yu5', 0.2, 'up5'), ('cdn5', 'Yd5', 0.15, 'dn5')):
        z = L.zone_calibration(C[ck], S[lab], cand, ts, lo); out['cal_' + key] = z
        if z.get('n', 0) >= TRIG['cal_min_rows'] and z.get('z') is not None and abs(z['z']) > TRIG['cal_z']:
            trig.append(dict(code='cal-' + key, why=f'{key} odds >= {lo:.0%}: predicted {z["pred"]:.1%}, observed {z["obs"]:.1%} (z {z["z"]})'))
    if max(out['age']['sinceRefit'], out['age']['sinceMap']) > TRIG['max_age']:
        trig.append(dict(code='age', why=f"model {out['age']['sinceRefit']} sessions since refit, map {out['age']['sinceMap']} sessions old"))
    # BQ10 over the window, for the record (signal days whose 10-session exit has closed)
    tsb = ts[ts <= T - 2 - L.H]; r, n = L.bq_trades(C['cup5'], tsb, tr, UQ, DQ, TR, liq)
    out['bq10'] = dict(days=int(np.isfinite(r).sum()), trades=int(n.sum()), meanPerDay=round(float(np.nanmean(r)), 4) if np.isfinite(r).any() else None)
    # buy-list order: same-day first 8 vs the whole list (study of 2026-12-14)
    tso = np.arange(max(0, T - 2 - L.H - ORDER_WIN + 1), T - 1 - L.H)
    dif, ft, fa = L.order_edge(C['cup5'], tso, tr, UQ, DQ, TR, liq)
    alerts = []; ok_ = np.isfinite(dif)
    oe = dict(start=int(d[tso[0]]), end=int(d[tso[-1]]), days=int(ok_.sum()), firstK=8)
    if ok_.sum() >= ORDER_ALERT['min_days']:
        m, pb, _ = L.block_bootstrap_mean(dif[ok_], block=ORDER_ALERT['block']); _, pw, _ = L.block_bootstrap_mean(-dif[ok_], block=ORDER_ALERT['block'])
        oe.update(meanDiff=round(float(m), 4), p_better=round(pb, 4), p_worse=round(pw, 4), shareDaysBetter=round(float((dif[ok_] > 0).mean()), 3),
                  fillFirstK=round(float(np.nanmean(ft)), 3), fillAll=round(float(np.nanmean(fa)), 3))
        if m < 0 and pw <= ORDER_ALERT['p_worse']:
            alerts.append(dict(code='order-edge', why=f'first 8 buys earned {m * 100:+.2f}% a trade versus the whole list on the same days over {int(ok_.sum())} signal days (p {pw:.3f}); fill {oe["fillFirstK"]:.0%} vs {oe["fillAll"]:.0%}'))
    out['orderEdge'] = oe; out['alerts'] = alerts; out['ORDER_ALERT'] = ORDER_ALERT
    prev = {}
    try: prev = json.load(open(outf))
    except Exception: pass
    out['order'] = order_switch(prev.get('order'), oe, any(a['code'] == 'order-edge' for a in alerts), int(d[-1]))
    out['triggers'] = trig; out['TRIG'] = TRIG
    out['retest'] = bool(trig)
    # start a retest only if the last one this monitor started is at least min_gap sessions old (state kept in the output file)
    last = prev.get('lastRetest'); gap = int(T - 1 - np.searchsorted(d, int(last))) if last else None
    out['startRetest'] = bool(trig) and (gap is None or gap >= TRIG['min_gap'])
    out['lastRetest'] = int(d[-1]) if out['startRetest'] else last
    json.dump(out, open(outf, 'w'), indent=1); print(json.dumps(out))


if __name__ == '__main__':
    main(*sys.argv[1:6])
