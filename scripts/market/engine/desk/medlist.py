"""medlist.py: the weekly medium-term buy list of Altis (docs/MEDIUM_TERM.md): the one rule that passed the test of 2026-12-26 (medium.py, gbmPF, 20 sessions).
Once a week, at the close of the week's first session, the fifth of the liquid shares with the highest model rank is listed. A name may be bought at the
close of any of the next 7 sessions (not in a buy queue); all of them are sold at the close of the 21st session after the list. A published list never changes,
except that fixed-income funds and bonds (fixedinc.py) are struck off; they are left out of training, ranking and comparison too (Amir, 2026-12-29).
The individual / institutional flows it needs are kept in a store of their own (release market-state, medium-flows.npz), built once from the two
history releases and extended with every client-type read that reaches the cloud. A session without a read is taken from the smart-money store (smart-flows.npz),
whose own gaps market-flow.yml refills from BrsApi the same evening; one that neither store has is named in the job's warning and in medium.json (gap), and the page
says so (tested: 8 missing sessions leave the advantage at 1.6 to 1.0 points instead of 1.9 to 1.1).
Stop: when the published lists that have ended trail the other liquid shares by STOP1 on average over the last 13, or by STOP2 over the last 26, no new list is made.
Usage: python3 -I medlist.py panel.npz scores.npz medium.json --flows medium-flows.npz --hist dir --relay f1,f2 --archive archive/flows --smart smart-flows.npz"""
import sys, os, glob, gzip, json, tempfile, datetime as dt, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
KEYS = ('buy_I_Value', 'buy_N_Value', 'sell_I_Value', 'sell_N_Value', 'buy_CountI', 'sell_CountI'); ALIAS = {'buy_CountI': 'buy_I_Count', 'sell_CountI': 'sell_I_Count'}
H, WIN, LATEST, KEEP, STOP1, STOP2 = 20, 7, 5, 60, -0.01, -0.005


def lib(name='medium'):
    import importlib.util as u   # by path: this folder holds a queue.py, so it must not be on sys.path
    s = u.spec_from_file_location(name, os.path.join(HERE, name + '.py')); m = u.module_from_spec(s); s.loader.exec_module(m); return m


# ---------------- the flow store ----------------
def from_history(folder, dates, codes):
    """The store built once from flows-history.jsonl.gz and flows-extra.jsonl.gz (one line per name)."""
    di = {int(x): i for i, x in enumerate(dates)}; ci = {str(c): j for j, c in enumerate(codes)}; A = {k: np.full((len(dates), len(codes)), np.nan, np.float32) for k in KEYS}
    for f in sorted(glob.glob(os.path.join(folder, '*.jsonl.gz'))):
        for line in gzip.open(f, 'rt'):
            x = json.loads(line); j = ci.get(x['insCode']); cols = x.get('cols')
            if j is None: continue
            for r in x['rows']:
                if cols: r = dict(zip(cols, r))
                i = di.get(r['date'] if cols else r['recDate'])
                if i is None: continue
                for k in KEYS:
                    v = r.get(k); v = r.get(ALIAS.get(k)) if v is None else v
                    if v is not None: A[k][i, j] = v
    return A


def align(store, dates, codes):
    """The store's rows and columns laid on the panel's sessions and names (a name or session it lacks is empty)."""
    A = {k: np.full((len(dates), len(codes)), np.nan, np.float32) for k in KEYS}; di = {int(x): i for i, x in enumerate(store['dates'])}; ci = {str(c): j for j, c in enumerate(store['codes'])}
    a = [(i, di[int(x)]) for i, x in enumerate(dates) if int(x) in di]; b = [(j, ci[str(c)]) for j, c in enumerate(codes) if str(c) in ci]
    if a and b:
        ti, si = map(np.array, zip(*a)); tj, sj = map(np.array, zip(*b))
        for k in KEYS: A[k][np.ix_(ti, tj)] = store[k][np.ix_(si, sj)]
    return A


def add_day(A, i, rows, codes, close, val):
    """One client-type read (volumes per name) as values of session i: volume times closing price. Taken only when it matches the session's own traded
    value (a read of another day does not), so the date never rests on the file's word. Returns the names added, 0 when it does not match."""
    ci = {str(c): j for j, c in enumerate(codes)}; got = []
    for r in rows:
        j = ci.get(str(r.get('insCode')))
        if j is None or not (close[i, j] > 0 and val[i, j] > 0): continue
        v = [float(r.get(k) or 0) for k in ('buy_I_Volume', 'buy_N_Volume', 'sell_I_Volume', 'sell_N_Volume', 'buy_CountI', 'sell_CountI')]
        if v[0] + v[1] > 0: got.append((j, v))
    if len(got) < 100: return 0
    q = np.median([abs((v[0] + v[1]) * close[i, j] / val[i, j] - 1) for j, v in got])
    if not q < 0.02: return 0
    for j, v in got:
        for k, x in zip(KEYS, v): A[k][i, j] = x * close[i, j] if k.endswith('Value') else x
    return len(got)


def reads(relays, archive):
    """[(yyyymmdd or None, rows)] of every client-type read at hand; None: the date is found by matching."""
    out = []
    for f in relays:
        try: ct = (json.load(gzip.open(f)).get('live') or {}).get('ct') or {}
        except Exception as e: print('relay file not read:', os.path.basename(f), e); continue
        if ct.get('clientTypeAllDto'): out.append((None, ct['clientTypeAllDto']))
    for f in sorted(glob.glob(os.path.join(archive, '*.jsonl')) if archive else [])[-2:]:
        for line in open(f):
            try: x = json.loads(line); out.append((int(x['date']), [dict(zip(x['cols'], r)) for r in x['rows']]))
            except Exception: pass
    return out


def fill(A, dates, codes, close, val, R, back=40):
    n = {}
    for day, rows in R:
        for i in range(len(dates) - 1, max(-1, len(dates) - 1 - back), -1):
            if day is not None and int(dates[i]) != day: continue
            if np.isfinite(A['buy_I_Value'][i]).sum() >= 100: continue
            k = add_day(A, i, rows, codes, close, val)
            if k: n[int(dates[i])] = k; break
    return n


def gaps(A, tr, dates, back=60):
    """Sessions of the last `back` with flows for less than half of the names that traded."""
    return [i for i in range(max(0, len(dates) - back), len(dates)) if tr[i].sum() >= 100 and np.isfinite(A['buy_I_Value'][i][tr[i]]).mean() < 0.5]


def borrow(A, tr, dates, codes, store):
    """Sessions this store lacks, copied from the smart-money store where that one has them. Stored figures are kept. Returns {session: names added}."""
    g = gaps(A, tr, dates, len(dates) if len(dates) < 300 else 300); n = {}
    if not g: return n
    di = {int(x): i for i, x in enumerate(store['dates'])}; g = [i for i in g if int(dates[i]) in di]
    if not g: return n
    B = align({k: store[k] for k in KEYS} | {'dates': store['dates'], 'codes': store['codes']}, dates, codes)
    for i in g:
        if np.isfinite(B['buy_I_Value'][i][tr[i]]).mean() < 0.5: continue
        for k in KEYS: A[k][i] = np.where(np.isfinite(A[k][i]), A[k][i], B[k][i])
        n[int(dates[i])] = int(np.isfinite(A['buy_I_Value'][i]).sum())
    return n


def follow(A, tr, dates, codes, store, back=60):
    """The read of a session made right after the close lacks part of the split into individuals and institutions; the smart-money store gets a later, complete
    read of the same session (market-flow.yml). Its figures replace this store's for the last `back` sessions, name by name. Returns {session: names changed}."""
    di = {int(x): i for i, x in enumerate(store['dates'])}; B = align({k: store[k] for k in KEYS} | {'dates': store['dates'], 'codes': store['codes']}, dates, codes); n = {}
    for i in range(max(0, len(dates) - back), len(dates)):
        if int(dates[i]) not in di or np.isfinite(B['buy_I_Value'][i][tr[i]]).mean() < 0.5: continue
        b = np.all([np.isfinite(B[k][i]) for k in KEYS], 0); d = b & np.any([~(np.abs(A[k][i] - B[k][i]) <= 1e-3 * np.abs(B[k][i])) for k in KEYS], 0)
        for k in KEYS: A[k][i] = np.where(d, B[k][i], A[k][i])
        if d.any(): n[int(dates[i])] = int(d.sum())
    return n


# ---------------- lists ----------------
def shares_only(scores, codes, meta, ret):
    """The scores with the fixed-income names taken off the liquid list (a file of its own, because the features read it too), and which names those are."""
    f = lib('fixedinc').mask(codes, meta, ret); S = dict(np.load(scores)); S['liq'] = S['liq'] & ~f; p = os.path.join(tempfile.mkdtemp(), 'scores.npz'); np.savez(p, **S); return p, f


def strike(lists, codes, fixed, today):
    """Fixed-income names on a published list that has not ended are taken off it; the list keeps what was struck off and when."""
    bad = {str(c) for c, x in zip(codes, fixed) if x}
    for L in lists:
        out = [x['s'] for x in L['items'] if x['c'] in bad]
        if out and not L.get('end'): L['items'] = [x for x in L['items'] if x['c'] not in bad]; L['cut'] = dict(d=int(today), s=(L.get('cut') or {}).get('s', []) + out)
    return lists


def week(x): x = int(x); return (dt.date(x // 10000, x // 100 % 100, x % 100).toordinal() + 1) // 7   # Saturday to Friday


def list_day(dates, tr):
    """Index of the first real session of the newest week (a day on which only a few funds traded is not a session)."""
    c = tr.sum(1); T = len(dates); ok = [t for t in range(max(0, T - 30), T) if c[t] >= np.median(c[max(0, t - 60):t + 1]) / 3]
    return min(t for t in ok if week(dates[t]) == week(dates[ok[-1]])) if ok else None


def make(M, G, i):
    """The list of panel row i: codes in the top fifth of the day's liquid names by the model fitted on outcomes that had ended before its refit day."""
    t0 = int(np.searchsorted(G['dates'], M.START)); r = t0 + (i - t0) // M.REFIT * M.REFIT; xs, ys = M.rows(G, G['PF'], M.target(G, H), G['tf'], r, H); m = M.boost(xs, ys)
    js = np.where(G['liq'][i])[0]; p = m.predict(G['X'](G['PF'], i, js)); s = js[np.argsort(-p, kind='stable')[:int(round(M.TOP * len(js)))]]
    return s, len(js), int(G['dates'][r]), len(ys)


def close_out(M, lists, dates, codes, tr, TR, S):
    """For each published list whose sale session has passed: the mean net return and the advantage over the other liquid shares, bought on day 1, 4 and 7."""
    di = {int(x): i for i, x in enumerate(dates)}; ci = {str(c): j for j, c in enumerate(codes)}; T, N = tr.shape
    for L in lists:
        i = di.get(L['d'])
        if L.get('end') or i is None or i + 1 + H + 5 >= T: continue   # five more sessions, so that most sell queues have opened
        A = np.zeros((T, N), bool); A[i, [ci[x['c']] for x in L['items'] if x['c'] in ci]] = True
        R = M.excess({'a': A}, S['liq'], tr, S['UQ'], S['DQ'], TR, H, (1, 4, WIN), i)
        L['end'] = [[k] + [None if not np.isfinite(R['a', 'none', k][z][i]) else round(float(R['a', 'none', k][z][i]), 4) for z in (0, 1)] for k in (1, 4, WIN)]


def stopped(lists):
    v = [np.mean([x[2] for x in L['end'] if x[2] is not None]) for L in lists if L.get('end') and any(x[2] is not None for x in L['end'])]
    for n, lim in ((13, STOP1), (26, STOP2)):
        if len(v) >= n and np.mean(v[-n:]) <= lim: return dict(n=n, adv=round(float(np.mean(v[-n:])), 4))
    return None


def main():
    a = sys.argv[1:]; opt = {a[i][2:]: a[i + 1] for i in range(len(a) - 1) if a[i].startswith('--')}; panel, scores, out = a[:3]; M = lib()
    Z = np.load(panel, allow_pickle=True); dates, codes, meta = Z['dates'], Z['codes'], Z['meta']; close = Z['close'].astype(float); val = Z['val'].astype(float); scores, fixed = shares_only(scores, codes, meta, Z['ret']); _, tr, TR, S = M.load(panel, scores)
    if len(S['liq']) != len(dates): raise SystemExit('scores and panel differ in length')
    try: J = json.load(open(out))
    except Exception: J = {}
    lists = strike(J.get('lists') or [], codes, fixed, dates[-1])
    f = opt.get('flows'); store = np.load(f, allow_pickle=True) if f and os.path.exists(f) else None
    A = align(store, dates, codes) if store is not None else from_history(opt['hist'], dates, codes)
    if np.isfinite(A['buy_I_Value']).sum() < 5e5: raise SystemExit('the flow store is empty or damaged')
    new = fill(A, dates, codes, close, val, reads([x for x in opt.get('relay', '').split(',') if x and os.path.exists(x)], opt.get('archive'))); print('flows added', new)
    f2 = opt.get('smart')
    if f2 and os.path.exists(f2):
        S2 = np.load(f2, allow_pickle=True); S2 = {k: S2[k] for k in KEYS + ('dates', 'codes')}; print('taken from the smart-money store', borrow(A, tr, dates, codes, S2)); print('corrected by its later reads', follow(A, tr, dates, codes, S2))
    gap = [int(dates[t]) for t in gaps(A, tr, dates)]
    if gap: print('::warning::the medium-term list has no individual / institutional flows for', gap)
    if f: tmp = f + '.new.npz'; np.savez_compressed(tmp, dates=dates, codes=codes, **A); os.replace(tmp, f)
    close_out(M, lists, dates, codes, tr, TR, S); halt = stopped(lists); T = len(dates); i = list_day(dates, tr); why = None
    if i is None: why = 'no session'
    elif any(L['d'] == int(dates[i]) for L in lists): why = 'the list of this week is out'
    elif halt: why = 'stopped'
    elif T - 1 - i > LATEST: why = 'too late for this week'
    elif lists and lists[-1]['d'] > int(dates[i]): why = 'a newer list exists'
    if why: print('no new list:', why)
    else:
        G = M.features(panel, scores, f or opt['hist']); s, n, fit, rows = make(M, G, i); w = slice(max(0, i - 19), i + 1); v20 = np.nanmean(np.where(tr[w], val[w], np.nan), 0); liq = S['liq'][i]
        have = [bool(np.isfinite(A['buy_I_Value'][t][S['liq'][t]]).mean() >= 0.5) for t in range(max(0, i - 19), i + 1)]
        items = sorted((dict(s=str(meta[j, 0]), c=str(codes[j]), p=round(float(close[i, j])), v=round(float(v20[j]))) for j in s), key=lambda x: -x['v'])
        lists.append(dict(d=int(dates[i]), of=n, fit=fit, miss=have.count(False), items=items)); print('list', dates[i], len(items), 'of', n, 'model fitted', fit, 'rows', rows, 'flow sessions missing in the last 20:', have.count(False))
    J = dict(v=1, rule=dict(H=H, win=WIN, share=M.TOP, cost=M.COST, cap=M.CAP), rec=json.load(open(os.path.join(HERE, 'medium-record.json'))), stop=halt, gap=gap, lists=lists[-KEEP:])
    json.dump(J, open(out + '.tmp', 'w'), ensure_ascii=False, separators=(',', ':'), allow_nan=False); os.replace(out + '.tmp', out)


if __name__ == '__main__': main()
