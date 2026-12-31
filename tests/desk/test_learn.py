"""Tests for the self-learning loop: scripts/desk/learnlib.py, learn.decide (the promotion rule) and monitor.py, on synthetic data.
The promotion rule must refuse noise, refuse a challenger that is worse anywhere, and accept a real improvement."""
import os, sys, json, subprocess, tempfile, numpy as np
R = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); D = os.path.join(R, os.environ.get('DESK_DIR', 'scripts/desk')); sys.path.insert(0, D)   # DESK_DIR=scripts/market/engine/desk tests the Altis engine copy
import learnlib as L, learn
fails = 0
def ok(name, cond, extra=''):
    global fails; print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra))); fails += 0 if cond else 1

rng = np.random.default_rng(0)
# AUC matches the pairwise definition, ties counted half
y = rng.random(500) < .2; s = np.round(rng.random(500) + y * .4, 1)
pw = (s[y][:, None] > s[~y][None, :]).mean() + .5 * (s[y][:, None] == s[~y][None, :]).mean()
ok('AUC equals the pairwise rate with ties', abs(L.auc(s, y) - pw) < 1e-12, (L.auc(s, y), pw))
# Holm
ok('Holm rejects in step-down order', list(L.holm([.01, .04, .03])) == [True, False, False] and list(L.holm([.01, .02, .6])) == [True, True, False])
# bootstrap: noise is not significant, a clear shift is
_, p0, _ = L.block_bootstrap_mean(rng.normal(0, 1, 60)); _, p1, _ = L.block_bootstrap_mean(rng.normal(.6, 1, 60))
ok('bootstrap: noise is not an improvement', p0 > .05, p0); ok('bootstrap: a clear shift is', p1 < .01, p1)
# false promotions on pure noise stay rare: 200 runs of six null hypotheses
fp = 0
for k in range(200):
    r = np.random.default_rng(100 + k)
    t = {c: {m: None for m in ms} for c, ms in (('M', ('ll_up5', 'll_dn5', 'bq10')), ('RM', ('auc_up5', 'auc_dn5', 'll_up5', 'll_dn5', 'bq10')))}
    for c in t:
        for m in t[c]:
            d = r.normal(0, .01, 60); mm, pb, _ = L.block_bootstrap_mean(d); _, pw_, _ = L.block_bootstrap_mean(-d)
            t[c][m] = dict(diff=mm, champion=.3, p_better=pb, p_worse=pw_)
    fp += learn.decide(t)[0] is not None
ok('noise promotes a challenger in at most 5% of runs', fp <= 10, fp)
def T(diff, pb, pw, champ=.3): return dict(diff=diff, champion=champ, p_better=pb, p_worse=pw)
base = {'ll_up5': T(0, .5, .5), 'll_dn5': T(0, .5, .5), 'bq10': T(0, .5, .5)}
w, v = learn.decide({'M': dict(base, ll_up5=T(.01, .001, .99)), 'RM': dict(base, auc_up5=T(0, .5, .5), auc_dn5=T(0, .5, .5))})
ok('a significant, large enough calibration gain promotes M', w == 'M', v)
w, v = learn.decide({'M': dict(base, ll_up5=T(.001, .001, .99))})
ok('a significant but tiny gain does not promote', w is None, v)
w, v = learn.decide({'M': dict(base, ll_up5=T(.01, .001, .99), bq10=T(-.01, .99, .01))})
ok('a gain with a significantly worse trade result does not promote', w is None, v)
w, v = learn.decide({'M': dict(base, ll_up5=T(.01, .001, .99)), 'RM': dict(base, auc_up5=T(.02, .001, .99), auc_dn5=T(0, .5, .5), ll_up5=T(.01, .001, .99))})
ok('when both pass, the refit plus map (RM) is preferred', w == 'RM', v)
w, v = learn.decide({'RM': dict(base, auc_up5=T(.02, .001, .99), auc_dn5=T(-.02, .99, .01))})
ok('better buy-lock ranking but significantly worse sell-lock ranking does not promote', w is None, v)

# monitor on a synthetic champion: well calibrated -> quiet; odds that understate the real rate -> calibration trigger
tmp = tempfile.mkdtemp(); Tn, N = 700, 300
dates = np.array([int((np.datetime64('2016-01-02') + np.timedelta64(i, 'D')).astype(str).replace('-', '')) for i in range(Tn)])
ret = rng.normal(0, .02, (Tn, N)).astype(np.float32); BAR = dict(close=np.ones((Tn, N)), hi=np.ones((Tn, N)) * 1.01, lo=np.ones((Tn, N)) * .99)
np.savez_compressed(os.path.join(tmp, 'p.npz'), dates=dates, ret=ret, **BAR)
p = np.clip(rng.beta(2, 6, (Tn, N)), 1e-3, .9); Yu = rng.random((Tn, N)) < p; Yd = rng.random((Tn, N)) < p
cand = np.ones((Tn, N), bool); z = np.zeros((Tn, N), bool)
np.savez_compressed(os.path.join(tmp, 's.npz'), pup5=p, pdn5=p, Yu5=Yu, Yd5=Yd, cand=cand, liq=cand, UQ=z, DQ=z, limU=z + 9., limD=z + 9.)
np.savez_compressed(os.path.join(tmp, 'c.npz'), cup5=p, cdn5=p)
json.dump(dict(champion='c0', refits=[int(dates[0]), int(dates[600])], calibAt=[int(dates[600])]), open(os.path.join(tmp, 'lock.json'), 'w'))
def mon(sf, cf):
    o = os.path.join(tmp, 'm.json'); r = subprocess.run([sys.executable, '-I', os.path.join(D, 'monitor.py'), os.path.join(tmp, 'p.npz'), sf, cf, os.path.join(tmp, 'lock.json'), o], capture_output=True, text=True)
    return r.returncode, json.load(open(o)) if r.returncode == 0 else r.stderr
rc, m = mon(os.path.join(tmp, 's.npz'), os.path.join(tmp, 'c.npz'))
ok('monitor: a healthy, well calibrated model fires no calibration trigger', rc == 0 and not any(t['code'].startswith('cal') for t in m['triggers']), m)
np.savez_compressed(os.path.join(tmp, 'c2.npz'), cup5=p * .7, cdn5=p)
rc, m = mon(os.path.join(tmp, 's.npz'), os.path.join(tmp, 'c2.npz'))
ok('monitor: odds that understate the real buy-lock rate fire cal-up5', rc == 0 and any(t['code'] == 'cal-up5' for t in m['triggers']), m)

ok('monitor: random returns raise no buy-list order alert', rc == 0 and 'orderEdge' in m and not m['alerts'], m.get('orderEdge') if isinstance(m, dict) else m)
# buy-list order: the desk's first 8 (highest odds) lose money while the rest earn -> order-edge alert, and no retest because of it
pc = np.tile(np.linspace(.21, .6, N)[None, :], (Tn, 1))          # fixed odds per name: the last 8 columns are always the first 8
r2 = rng.normal(.001, .01, (Tn, N)); r2[:, -8:] -= .004
np.savez_compressed(os.path.join(tmp, 'p3.npz'), dates=dates, ret=r2.astype(np.float32), **BAR)
np.savez_compressed(os.path.join(tmp, 'c3.npz'), cup5=pc, cdn5=p)
o3 = os.path.join(tmp, 'm3.json'); r = subprocess.run([sys.executable, '-I', os.path.join(D, 'monitor.py'), os.path.join(tmp, 'p3.npz'), os.path.join(tmp, 's.npz'), os.path.join(tmp, 'c3.npz'), os.path.join(tmp, 'lock.json'), o3], capture_output=True, text=True)
m3 = json.load(open(o3)) if r.returncode == 0 else r.stderr
ok('monitor: a first 8 that is worse than the whole list raises order-edge with its evidence', r.returncode == 0 and [a['code'] for a in m3['alerts']] == ['order-edge'] and m3['orderEdge']['meanDiff'] < -0.03 and m3['orderEdge']['p_worse'] <= .05, m3)
ok('monitor: the order alert alone does not start a model retest', r.returncode == 0 and not any(t['code'] == 'order-edge' for t in m3['triggers']), m3)
ok('monitor: the first order-edge alert drops the buy-list order and logs why', r.returncode == 0 and m3['order']['dropped'] and m3['order']['dropped']['since'] == m3['asOf'] and [h['act'] for h in m3['order']['history']] == ['dropped'], m3.get('order') if isinstance(m3, dict) else m3)
r = subprocess.run([sys.executable, '-I', os.path.join(D, 'monitor.py'), os.path.join(tmp, 'p3.npz'), os.path.join(tmp, 's.npz'), os.path.join(tmp, 'c3.npz'), os.path.join(tmp, 'lock.json'), o3], capture_output=True, text=True)
m4 = json.load(open(o3)) if r.returncode == 0 else r.stderr
ok('monitor: a second run keeps the drop and its first date, with one log entry', r.returncode == 0 and m4['order']['dropped']['since'] == m3['order']['dropped']['since'] and len(m4['order']['history']) == 1, m4.get('order') if isinstance(m4, dict) else m4)
import monitor as MON
E = lambda md, pb, pw: dict(start=1, end=2, days=200, meanDiff=md, p_better=pb, p_worse=pw, fillFirstK=.7, fillAll=.8)
st = MON.order_switch(None, E(-.01, .99, .01), True, 20261214)
ok('order switch: an alert drops the order', st['dropped'] and st['dropped']['since'] == 20261214, st)
st2 = MON.order_switch(st, E(.001, .4, .6), False, 20261215)
ok('order switch: no longer proven worse is not enough to bring the order back', st2['dropped'] and len(st2['history']) == 1, st2)
st3 = MON.order_switch(st2, E(.01, .01, .99), False, 20261216)
ok('order switch: proven better (p <= 0.05) brings the order back and logs it', st3['dropped'] is None and [h['act'] for h in st3['history']] == ['dropped', 'restored'], st3)
st4 = MON.order_switch(None, E(.001, .4, .6), False, 20261214)
ok('order switch: no alert and no earlier drop keeps the order', st4['dropped'] is None and st4['history'] == [], st4)
# order_edge pairs within a day: a busy good day and a quiet bad day must not make the first 8 look worse
tr_ = np.ones((40, 20), bool); UQ_ = np.zeros((40, 20), bool); TR_ = np.ones((40, 20)); C_ = np.full((40, 20), np.nan); lq = np.ones((40, 20), bool)
C_[0, :] = np.linspace(.21, .5, 20); C_[1, :10] = np.linspace(.21, .5, 10)   # day 0: 20 names, day 1: 10 names
TR_[12:, :] = 1.10                                   # day 0 entries (bought at session 1) all gain 10%: top 8 equal to the rest
TR_[13:, :10] = TR_[12, :10] * 0.95                  # day 1 entries (bought at session 2) all lose 5%
dif, ft, fa = L.order_edge(C_, np.array([0, 1]), tr_, UQ_, UQ_, TR_, lq)
ok('order_edge compares each day with itself (no edge when every name of a day earns the same)', np.allclose(dif, 0, atol=1e-12) and np.all(ft == 1), (dif, ft))

# year boundary: with the champion's last map dated 1 January 2026, sessions in 2027 still get calibrated odds (no freeze)
cd = np.array([int((np.datetime64('2024-06-01') + np.timedelta64(i, 'D')).astype(str).replace('-', '')) for i in range(1100)]); n2 = 800
np.savez_compressed(os.path.join(tmp, 'p2.npz'), dates=cd)
raw = np.clip(rng.beta(2, 8, (1100, n2)), 1e-3, .9).astype(np.float32); lab = rng.random((1100, n2)) < raw; c2 = np.ones((1100, n2), bool)
np.savez_compressed(os.path.join(tmp, 's2.npz'), pdn5=raw, pdn1=raw, pup5=raw, pup1=raw, Yd5=lab, Yd1=lab, Yu5=lab, Yu1=lab, cand=c2)
json.dump(dict(champion='c0', refits=[20090103], calibAt=[20260101]), open(os.path.join(tmp, 'lock2.json'), 'w'))
env = dict(os.environ, CALIB_LOCK=os.path.join(tmp, 'lock2.json'))
r = subprocess.run([sys.executable, '-I', os.path.join(D, 'run', 'calib.py'), os.path.join(tmp, 'p2.npz'), os.path.join(tmp, 's2.npz'), os.path.join(tmp, 'c2o.npz'), os.path.join(tmp, 'c2o.json')], env=env, capture_output=True, text=True)
co = np.load(os.path.join(tmp, 'c2o.npz'))['cup5'] if r.returncode == 0 else None
y27 = cd >= 20270101
ok('a new calendar year keeps the last probability map (odds exist in 2027)', co is not None and y27.any() and np.isfinite(co[y27]).all() and not np.isfinite(co[cd < 20260101]).any(), r.stderr[-300:])
# a promoted map is appended: the odds before it must not move (each later map samples its own rows)
json.dump(dict(champion='c1', refits=[20090103], calibAt=[20260101, 20270301]), open(os.path.join(tmp, 'lock3.json'), 'w'))
r3 = subprocess.run([sys.executable, '-I', os.path.join(D, 'run', 'calib.py'), os.path.join(tmp, 'p2.npz'), os.path.join(tmp, 's2.npz'), os.path.join(tmp, 'c3o.npz'), os.path.join(tmp, 'c3o.json')], env=dict(os.environ, CALIB_LOCK=os.path.join(tmp, 'lock3.json')), capture_output=True, text=True)
A3 = np.load(os.path.join(tmp, 'c2o.npz')); B3 = np.load(os.path.join(tmp, 'c3o.npz')) if r3.returncode == 0 else None; pre = cd < 20270301
ok('appending a probability map leaves every earlier odds value unchanged', B3 is not None and all(np.array_equal(A3[k][pre], B3[k][pre], equal_nan=True) for k in A3.files), r3.stderr[-300:])
print('all passed' if not fails else f'{fails} FAILED'); sys.exit(1 if fails else 0)
