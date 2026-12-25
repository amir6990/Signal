"""Tests for scripts/desk/check.py and status.mjs (the daily desk job's own gates), on small synthetic panels.
Each case must end the way the job relies on: pass (0), nothing new (3) or stop and publish nothing (1)."""
import os, sys, json, subprocess, tempfile, csv, datetime as dt, numpy as np
R = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); CHK = os.path.join(R, os.environ.get('DESK_DIR', 'scripts/desk'), 'check.py')   # DESK_DIR=scripts/market/engine/desk tests the Altis engine copy
T = tempfile.mkdtemp(); fails = 0
def ok(name, cond, extra=''):
    global fails; print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra))); fails += 0 if cond else 1
def panel(path, dates, names=900, traded=780, seed=1):
    rng = np.random.default_rng(seed); T_, N = len(dates), names; ret = np.full((T_, N), np.nan, np.float32)
    for t in range(T_): ret[t, rng.choice(N, traded, replace=False)] = rng.normal(0, .02, traded)
    Z = dict(dates=np.array(dates, np.int64), codes=np.array([str(1000 + i) for i in range(N)]), meta=np.array([['s%d' % i, 'active', 'b'] for i in range(N)]), ret=ret,
             close=np.where(np.isfinite(ret), 100, np.nan).astype(np.float32), op=ret.copy(), hi=ret.copy(), lo=ret.copy(), val=np.zeros((T_, N), np.float32))
    np.savez_compressed(path, **Z); return Z
def run(*a, now=None):
    env = dict(os.environ, **({'CHECK_NOW': now} if now else {}))
    p = subprocess.run([sys.executable, '-I', CHK] + [str(x) for x in a], capture_output=True, text=True, env=env); line = (p.stdout.strip().splitlines() or ['{}'])[-1]
    return p.returncode, json.loads(line)
D = [20261101 + i for i in range(25)]; today = int(dt.datetime.now(dt.timezone(dt.timedelta(hours=3, minutes=30))).strftime('%Y%m%d'))
old = os.path.join(T, 'old.npz'); new = os.path.join(T, 'new.npz'); rep = os.path.join(T, 'rep.json')
Zo = panel(old, D[:24]); Zn = panel(new, D, seed=1)
def report(session, failed=0): json.dump(dict(session=session, asked=900, ok=900 - failed, failed=failed), open(rep, 'w')); return rep
rc, j = run('data', old, new, report(D[24])); ok('a complete new session passes', rc == 0 and j['new'] == [D[24]], j)
rc, j = run('data', old, old, report(D[23])); ok('no new session -> nothing to publish (3), not a failure', rc == 3 and j['code'] == 'no-new-session', j)
rc, j = run('data', old, old, report(D[24])); ok('session announced but no rows -> stop', rc == 1 and j['code'] == 'missing-session', j)
rc, j = run('data', old, old, report(D[24]), now='%d0635' % D[24]); ok('TSETMC lists today before the market closed -> nothing to publish yet (3), not a failure', rc == 3 and j['code'] == 'session-open', j)
rc, j = run('data', old, old, report(D[24]), now='%d1400' % D[24]); ok('today listed, market closed, still no rows -> stop', rc == 1 and j['code'] == 'missing-session', j)
with open(rep, 'w') as f: json.dump(dict(session=D[24], asked=900, ok=900, failed=0, closedDay=True), f)
rc, j = run('data', old, old, rep); ok('a closed day (TSETMC names it as its session, nothing traded) -> nothing to publish (3), not a failure', rc == 3 and j['code'] == 'no-new-session', j)
rc, j = run('data', old, new, report(D[24]), now='%d0635' % D[24]); ok('rows for the session do arrive -> passes as before', rc == 0 and j['new'] == [D[24]], j)
rc, j = run('data', old, new, report(D[24] + 1)); ok('rows end before the latest session -> stop', rc == 1 and j['code'] == 'session-mismatch', j)
rc, j = run('data', old, new, report(D[24], failed=200)); ok('many failed fetches -> stop', rc == 1 and j['code'] == 'fetch', j)
json.dump(dict(session=None, asked=900, ok=900, failed=0, overviewError='timeout'), open(rep, 'w')); rc, j = run('data', old, new, rep); ok('no session date from TSETMC -> stop', rc == 1 and j['code'] == 'no-overview', j)
Zt = dict(Zn); Zt['ret'] = Zn['ret'].copy(); Zt['ret'][-1, :500] = np.nan; thin = os.path.join(T, 'thin.npz'); np.savez_compressed(thin, **Zt)
rc, j = run('data', old, thin, report(D[24])); ok('too few names traded -> stop', rc == 1 and j['code'] == 'coverage', j)
Zc = dict(Zn); Zc['ret'] = Zn['ret'].copy(); Zc['ret'][3, :] = 0.5; chg = os.path.join(T, 'chg.npz'); np.savez_compressed(chg, **Zc)
rc, j = run('data', old, chg, report(D[24])); ok('history rewritten -> stop', rc == 1 and j['code'] == 'history-changed', j)
fut = [today + 1] if today % 100 < 28 else [today + 100 - today % 100 + 1]; Zf = panel(os.path.join(T, 'f.npz'), D[:24] + fut, seed=1)
rc, j = run('data', old, os.path.join(T, 'f.npz'), report(fut[0])); ok('session dated in the future -> stop', rc == 1 and j['code'] == 'future', j)
# model gate: the rebuild must use exactly the live champion (lock.json); a new calendar year alone changes nothing
lock = os.path.join(T, 'lock.json'); json.dump(dict(champion='c0', refits=[20090103, 20260713], calibAt=[20250101, 20260101]), open(lock, 'w')); lg = os.path.join(T, 'scores.log')
cj = os.path.join(T, 'calib.json'); json.dump(dict(calibAt=[20250101, 20260101]), open(cj, 'w'))
open(lg, 'w').write('refit 20090103\nrefit 20260713\ndone\n'); rc, j = run('model', lg, lock, cj); ok('same refits and maps as the champion -> pass', rc == 0, j)
open(lg, 'w').write('refit 20090103\nrefit 20260713\nrefit 20270105\ndone\n'); rc, j = run('model', lg, lock, cj); ok('a refit the champion does not have -> stop', rc == 1 and j['code'] == 'refit-mismatch', j)
open(lg, 'w').write('refit 20090103\nrefit 20260713\n'); json.dump(dict(calibAt=[20250101, 20260101, 20270101]), open(cj, 'w')); rc, j = run('model', lg, lock, cj); ok('a probability map the champion does not have -> stop', rc == 1 and j['code'] == 'calib-mismatch', j)
# output gate
def desk(path, asof, items, **meta):
    json.dump(dict(stores={'hub.actiondesk.v1': dict(meta=dict(asOf=asof, **meta), items=items)}), open(path, 'w'))
it = lambda r, l='strict', k='sq': dict(kind=k, sym='s%s' % r, model='m', horizon=5, why='w', validation='v', list=l, rank=r)
dj = os.path.join(T, 'd.json'); la = os.path.join(T, 'a.csv'); lb = os.path.join(T, 'b.csv')
open(la, 'w').write('date,sym\n1,a\n'); open(lb, 'w').write('date,sym\n1,a\n2,b\n'); last = '%d-%02d-%02d' % (D[24] // 10000, D[24] // 100 % 100, D[24] % 100)
desk(dj, last, [it(1), it(2), it(1, 'buy', 'buy')]); rc, j = run('out', dj, new, la, lb); ok('good desk passes', rc == 0, j)
desk(dj, last, []); rc, j = run('out', dj, new, la, lb); ok('an empty desk is a valid day', rc == 0, j)
desk(dj, '2026-11-01', [it(1)]); rc, j = run('out', dj, new, la, lb); ok('wrong desk date -> stop', rc == 1 and j['code'] == 'desk-date', j)
desk(dj, last, [it(1), it(3)]); rc, j = run('out', dj, new, la, lb); ok('broken ranking -> stop', rc == 1 and j['code'] == 'ranks', j)
desk(dj, last, [it(1), it(2), it(None, 'buy', 'buy'), dict(it(None, 'buy', 'buy'), sym='b2')], orderDropped=dict(since=D[24])); rc, j = run('out', dj, new, la, lb); ok('buy order dropped: an unranked buy list passes', rc == 0, j)
desk(dj, last, [it(1), it(1, 'buy', 'buy'), dict(it(None, 'buy', 'buy'), sym='b2')], orderDropped=dict(since=D[24])); rc, j = run('out', dj, new, la, lb); ok('buy order dropped but a buy keeps a rank -> stop', rc == 1 and j['code'] == 'ranks', j)
desk(dj, last, [it(1), it(None, 'buy', 'buy')]); rc, j = run('out', dj, new, la, lb); ok('order not dropped: a buy without a rank -> stop', rc == 1 and j['code'] == 'ranks', j)
desk(dj, last, [{k: v for k, v in it(1).items() if k != "validation"}]); rc, j = run('out', dj, new, la, lb); ok('item without its validation -> stop', rc == 1 and j['code'] == 'item-shape', j)
desk(dj, last, [it(1)]); rc, j = run('out', dj, new, lb, la); ok('forecast log losing rows -> stop', rc == 1 and j['code'] == 'log-rewritten', j)
print(('%d failed' % fails) if fails else 'all passed'); sys.exit(1 if fails else 0)
