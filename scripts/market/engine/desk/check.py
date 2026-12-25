"""check.py: the daily desk job's own validation tests. Each mode prints one JSON line {ok, code, why, ...} and exits
0 = pass, 3 = nothing new to publish (no new session; not a failure), 1 = fail (publish nothing).
These are data-quality and safety checks only: none of them looks at, filters or ranks signals.

  data  old.npz new.npz fetch-report.json   new session appended, matches TSETMC's latest session, enough names traded
  model scores.log lock.json calib.json     the rebuild used exactly the live champion's refits and probability maps (lock.json)
  out   actiondesk.json new.npz log_before.csv log_after.csv   desk file shape, date, forecast log only grew"""
import os, sys, json, csv, datetime as dt, numpy as np
QUIET = ('no-new-session', 'session-open')   # nothing to publish yet: exit 3, the published desk stays current
def done(ok, code, why, **kw):
    print(json.dumps(dict(ok=ok, code=code, why=why, **kw), ensure_ascii=False)); sys.exit(0 if ok else 3 if code in QUIET else 1)
def tehran_now():   # CHECK_NOW=YYYYMMDDHHMM (Tehran) only for tests
    e = os.environ.get('CHECK_NOW')
    return dt.datetime.strptime(e, '%Y%m%d%H%M') if e else dt.datetime.now(dt.timezone(dt.timedelta(hours=3, minutes=30))).replace(tzinfo=None)
CLOSED = 13 * 60   # minutes after midnight Tehran: the market closes at 12:30; before 13:00 today's session cannot have a closing row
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
        now = tehran_now()
        # From early morning TSETMC already lists today as its latest session, before any trade (seen 2026-12-14 at 06:35 Tehran).
        # Until the market has closed that is not missing data: the desk built from the last closed session is the current one.
        if int(rep['session']) == int(now.strftime('%Y%m%d')) and now.hour * 60 + now.minute < CLOSED:
            done(False, 'session-open', 'TSETMC lists today (%s) as its session but trading has not closed yet; the desk from %d stays current' % (rep['session'], da[-1]))
        # a closed day: TSETMC names it as its session but nothing traded (relay-in.mjs / fetch-recent.mjs set closedDay)
        if rep.get('closedDay'):
            done(False, 'no-new-session', 'TSETMC lists %s as its session but nothing traded that day (market closed); the desk from %d stays current' % (rep['session'], da[-1]))
        done(False, 'missing-session', 'TSETMC reports session %s but no rows after %d arrived' % (rep['session'], da[-1]))
    today = int(tehran_now().strftime('%Y%m%d'))
    if new[-1] > today: done(False, 'future', 'a session dated after today: %d' % new[-1])
    # relay-in.mjs sets `through` only when the Altis file held no row of its own session in (almost) any name and no usable
    # market watch: its rows then end, complete, at the session before, and the desk is built through that session
    target = int(rep.get('through') or rep['session'])
    if new[-1] != target: done(False, 'session-mismatch', 'last row %d but TSETMC latest session is %s' % (new[-1], rep['session']) + ('' if target == int(rep['session']) else ' (relay complete through %d)' % target))
    cnt = np.isfinite(B['ret']).sum(1); base = float(np.median(cnt[len(da) - 20:len(da)]))
    low = [(d, int(c)) for d, c in zip(new, cnt[len(da):]) if c < 0.8 * base]
    if low: done(False, 'coverage', 'too few names on %s (usual about %d)' % (low, base))
    behind = None if target == int(rep['session']) else {'session': int(rep['session']), 'through': target, 'why': rep.get('throughWhy')}
    done(True, 'ok', 'appended sessions %s' % new + ('' if behind is None else '; TSETMC session %d not yet in the daily lists' % behind['session']), new=new, names=[int(c) for c in cnt[len(da):]], usual=base, behind=behind)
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
        r = [it['rank'] for it in D['items'] if it['list'] == L]
        if L == 'buy' and (D.get('meta') or {}).get('orderDropped'):   # order switched off by the monitor: no ranks at all
            if any(x is not None for x in r): done(False, 'ranks', 'the buy-list order is dropped but some buy items still carry a rank')
            continue
        if any(not isinstance(x, int) for x in r) or sorted(r) != list(range(1, len(r) + 1)): done(False, 'ranks', 'ranks in the %s list are not 1..n' % L)
    old = list(csv.reader(open(sys.argv[4], encoding='utf-8'))); new = list(csv.reader(open(sys.argv[5], encoding='utf-8')))
    if new[:len(old)] != old: done(False, 'log-rewritten', 'the forecast log lost or changed earlier rows')
    kinds = {}
    for it in D['items']: kinds[it['kind']] = kinds.get(it['kind'], 0) + 1
    done(True, 'ok', 'desk %s: %d items, %d log rows added' % (want, len(D['items']), len(new) - len(old)), kinds=kinds)
done(False, 'usage', 'unknown mode ' + mode)
