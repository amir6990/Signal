"""check.py: the daily desk job's own validation tests. Each mode prints one JSON line {ok, code, why, ...} and exits
0 = pass, 3 = nothing new to publish (no new session; not a failure), 1 = fail (publish nothing).
These are data-quality and safety checks only: none of them looks at, filters or ranks signals.

  data  old.npz new.npz fetch-report.json   new session appended, matches TSETMC's latest session, enough names traded
  model scores.log lock.json calib.json     the rebuild used exactly the live champion's refits and probability maps (lock.json)
  out   actiondesk.json new.npz log_before.csv log_after.csv   desk file shape, date, forecast log only grew"""
import sys, json, csv, datetime as dt, numpy as np
def done(ok, code, why, **kw):
    print(json.dumps(dict(ok=ok, code=code, why=why, **kw), ensure_ascii=False)); sys.exit(0 if ok else 3 if code == 'no-new-session' else 1)
mode = sys.argv[1]
if mode == 'data':
    A = np.load(sys.argv[2], allow_pickle=True); B = np.load(sys.argv[3], allow_pickle=True); rep = json.load(open(sys.argv[4]))
    da, db = A['dates'], B['dates']
    if len(db) < len(da) or not np.array_equal(db[:len(da)], da): done(False, 'history-changed', 'the stored history changed while appending')
    if B['ret'].shape[1] != A['ret'].shape[1]: done(False, 'names-changed', 'the list of names changed while appending')
    if np.any(np.diff(db) <= 0): done(False, 'dates', 'session dates are not strictly increasing')
    for k in ('ret', 'close', 'op', 'hi', 'lo', 'val'):
        if not np.array_equal(np.asarray(B[k][:len(da)]), np.asarray(A[k][:len(da)]), equal_nan=True): done(False, 'history-changed', 'stored rows changed: ' + k)
    new = [int(d) for d in db[len(da):]]
    if rep.get('session') is None: done(False, 'no-overview', 'TSETMC did not report its latest session date: ' + str(rep.get('overviewError')))
    if rep['failed'] > 0.05 * max(rep['asked'], 1): done(False, 'fetch', '%d of %d names could not be fetched' % (rep['failed'], rep['asked']))
    if not new:
        if int(da[-1]) >= int(rep['session']): done(False, 'no-new-session', 'no session after %d (TSETMC latest session %s)' % (da[-1], rep['session']))
        done(False, 'missing-session', 'TSETMC reports session %s but no rows after %d arrived' % (rep['session'], da[-1]))
    today = int(dt.datetime.now(dt.timezone(dt.timedelta(hours=3, minutes=30))).strftime('%Y%m%d'))
    if new[-1] > today: done(False, 'future', 'a session dated after today: %d' % new[-1])
    if new[-1] != int(rep['session']): done(False, 'session-mismatch', 'last row %d but TSETMC latest session is %s' % (new[-1], rep['session']))
    cnt = np.isfinite(B['ret']).sum(1); base = float(np.median(cnt[len(da) - 20:len(da)]))
    low = [(d, int(c)) for d, c in zip(new, cnt[len(da):]) if c < 0.8 * base]
    if low: done(False, 'coverage', 'too few names on %s (usual about %d)' % (low, base))
    done(True, 'ok', 'appended sessions %s' % new, new=new, names=[int(c) for c in cnt[len(da):]], usual=base)
if mode == 'model':
    # The daily job never changes a model: it must reproduce the live champion named in lock.json. Only learn.py, through the
    # promotion tests, writes lock.json.
    refits = [int(l.split()[1]) for l in open(sys.argv[2], encoding='utf-8') if l.startswith('refit ')]
    lock = json.load(open(sys.argv[3])); cal = json.load(open(sys.argv[4]))
    if refits != [int(x) for x in lock['refits']]: done(False, 'refit-mismatch', 'the model refit dates differ from the live champion')
    if [int(x) for x in cal.get('calibAt', [])] != [int(x) for x in lock['calibAt']]: done(False, 'calib-mismatch', 'the probability maps differ from the live champion')
    done(True, 'ok', 'live champion %s: %d refits, %d probability maps' % (lock.get('champion', '?'), len(refits), len(lock['calibAt'])))
if mode == 'out':
    J = json.load(open(sys.argv[2], encoding='utf-8')); Z = np.load(sys.argv[3], allow_pickle=True); d = int(Z['dates'][-1])
    D = (J.get('stores') or {}).get('hub.actiondesk.v1')
    if not D or not isinstance(D.get('items'), list): done(False, 'desk-shape', 'actiondesk.json has no hub.actiondesk.v1 items')
    want = '%d-%02d-%02d' % (d // 10000, d // 100 % 100, d % 100)
    if D['meta'].get('asOf') != want: done(False, 'desk-date', 'desk date %s, data through %s' % (D['meta'].get('asOf'), want))
    need = ('kind', 'sym', 'model', 'horizon', 'why', 'validation', 'list', 'rank')
    bad = [it.get('sym') for it in D['items'] if any(k not in it for k in need) or it['kind'] not in ('alloc', 'bq', 'sq', 'buy') or it['list'] not in ('strict', 'buy')]
    if bad: done(False, 'item-shape', 'items missing required fields: %s' % bad[:10])
    for L in ('strict', 'buy'):
        r = sorted(it['rank'] for it in D['items'] if it['list'] == L)
        if r != list(range(1, len(r) + 1)): done(False, 'ranks', 'ranks in the %s list are not 1..n' % L)
    old = list(csv.reader(open(sys.argv[4], encoding='utf-8'))); new = list(csv.reader(open(sys.argv[5], encoding='utf-8')))
    if new[:len(old)] != old: done(False, 'log-rewritten', 'the forecast log lost or changed earlier rows')
    kinds = {}
    for it in D['items']: kinds[it['kind']] = kinds.get(it['kind'], 0) + 1
    done(True, 'ok', 'desk %s: %d items, %d log rows added' % (want, len(D['items']), len(new) - len(old)), kinds=kinds)
done(False, 'usage', 'unknown mode ' + mode)
