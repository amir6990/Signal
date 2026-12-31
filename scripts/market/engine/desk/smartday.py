"""smartday.py: the money-flow and smart-money file of the page, after every session (docs/SMART_MONEY.md).
The flow store (smart-flows.npz, private draft release) holds TSETMC's individual / institutional volumes, values and account counts per share and session. It is built
once from the two history releases and only grows: the day's read is added, a session nobody read is filled when a source has it, and nothing stored is replaced.
Only shares are scored: a fund, a housing-loan paper or a bond follows its assets and its legal side is mostly the market maker (docs/SMART_MONEY.md).
Scores are walked forward from 1390 every time with the code of the test, so the figures shown are the tested ones; those already published are never rewritten.
What is written for the public page is computed here (net flows, ratios, ranks, probabilities). The rows read from BrsApi (each group's bought and sold volumes,
prices) stay in the store.
Usage: python3 -I smartday.py need  panel.npz need.json --store f --hist dir                 which sessions of the last 60 no source has brought yet
       python3 -I smartday.py build panel.npz scores.npz smart.json smart-hist.json --store f [--hist dir] [--relay a,b] [--archive dir] [--refill refill.json.gz] [--calib calib.npz]"""
import sys, os, glob, gzip, json, datetime as dt, numpy as np, importlib.util as u
HERE = os.path.dirname(os.path.abspath(__file__))
def lib(n): s = u.spec_from_file_location(n, os.path.join(HERE, n + '.py')); m = u.module_from_spec(s); s.loader.exec_module(m); return m
M = lib('smart'); NOT = lib('tsmom').not_share; FROM, KEEP, WIN = 20071201, 60, (1, 5, 20, 60)
ALIAS = {'buy_CountI': 'buy_I_Count', 'buy_CountN': 'buy_N_Count', 'sell_CountI': 'sell_I_Count', 'sell_CountN': 'sell_N_Count'}
VOL = M.KEYS[:4]


def get(r, k): v = r.get(k); return r.get(ALIAS.get(k)) if v is None else v


def from_history(folder, dates, codes):
    """TSETMC's per-share history (flows-*.jsonl.gz) and capital changes (universe.json.gz), as downloaded in Iran-reachable days."""
    di = {int(x): i for i, x in enumerate(dates)}; ci = {str(c): j for j, c in enumerate(codes)}; A = {k: np.full((len(dates), len(codes)), np.nan, np.float32) for k in M.KEYS}
    for f in sorted(glob.glob(os.path.join(folder, 'flows-*.jsonl.gz'))):
        for line in gzip.open(f, 'rt'):
            x = json.loads(line); j = ci.get(x['insCode']); cols = x.get('cols')
            if j is None: continue
            for r in x['rows']:
                if cols: r = dict(zip(cols, r))
                i = di.get(r['date'] if cols else r['recDate'])
                if i is None: continue
                for k in M.KEYS:
                    v = get(r, k)
                    if v is not None: A[k][i, j] = v
    U = json.load(gzip.open(os.path.join(folder, 'universe.json.gz'))); U = U if isinstance(U, list) else next(v for v in U.values() if isinstance(v, list))
    ch = {x['insCode']: [(c['dEven'], c['numberOfShareNew'], c['numberOfShareOld']) for c in (x.get('shareChanges') or [])] for x in U}
    A['shares'] = M.shares_out(ch, dates, codes).astype(np.float64); return A


def align(S, dates, codes):
    A = {k: np.full((len(dates), len(codes)), np.nan, np.float64 if k == 'shares' else np.float32) for k in M.KEYS + ('shares',)}; di = {int(x): i for i, x in enumerate(S['dates'])}; ci = {str(c): j for j, c in enumerate(S['codes'])}
    a = [(i, di[int(x)]) for i, x in enumerate(dates) if int(x) in di]; b = [(j, ci[str(c)]) for j, c in enumerate(codes) if str(c) in ci]; ti, si = map(np.array, zip(*a)); tj, sj = map(np.array, zip(*b))
    for k in A: v = S[k]; A[k][np.ix_(ti, tj)] = v[np.ix_(si, sj)]
    return A


def add_day(A, i, rows, codes, close, val, better=False):
    """One read of session i. The volumes must fit the session's own traded value (median within 2%), so a read of another day is refused whatever date it carries.
    A read without rial values gets them from the share's average price of the day. Stored figures are kept. Returns the names added.
    better: a later read of the same session. BrsApi and TSETMC settle the split into individuals and institutions some time after the close (at 13:03 on
    1405/10/09 a third of the names still lacked part of it), so a stored name is replaced when the new read covers at least as many of its shares."""
    ci = {str(c): j for j, c in enumerate(codes)}; got = []
    for r in rows:
        j = ci.get(str(r.get('insCode'))); v = {k: get(r, k) for k in M.KEYS} if j is not None else None
        if v is None or any(v[k] is None for k in VOL) or not (close[i, j] > 0 and val[i, j] > 0): continue
        n = float(v['buy_I_Volume']) + float(v['buy_N_Volume'])
        o = A['buy_I_Volume'][i, j] + A['buy_N_Volume'][i, j]
        if n > 0 and (np.isnan(o) or better): got.append((j, v, n, o))
    if len(got) < 100: return 0
    if not np.median([abs(n * close[i, j] / val[i, j] - 1) for j, v, n, o in got]) < 0.02: return 0
    c = 0
    for j, v, n, o in got:
        if abs(n * close[i, j] / val[i, j] - 1) > 0.15 or n < o * (1 - 1e-6) or (n <= o * (1 + 1e-6) and all(abs(float(v[k]) - A[k][i, j]) <= 1e-6 * o for k in VOL)): continue   # the store holds 32-bit figures
        for k in M.KEYS:
            x = v[k]
            if x is None and k.endswith('Value'): x = float(v[k.replace('Value', 'Volume')]) * val[i, j] / n
            if x is not None: A[k][i, j] = float(x)
        c += 1
    return c


def reads(relays, archive, refill):
    """[(yyyymmdd or None, rows, {code: shares outstanding})] of every client-type read at hand; None: the session is found by matching."""
    out = []
    for f in relays:
        try: L = json.load(gzip.open(f)).get('live') or {}
        except Exception as e: print('not read:', os.path.basename(f), type(e).__name__); continue
        ct = (L.get('ct') or {}).get('clientTypeAllDto')
        if ct: out.append((None, ct, {str(x.get('insCode')): x['ztd'] for x in ((L.get('mw') or {}).get('marketwatch') or []) if x.get('ztd')}))
    for f in sorted(glob.glob(os.path.join(archive, '*.jsonl')) if archive else [])[-2:]:
        for line in open(f):
            try: x = json.loads(line); out.append((int(x['date']), [dict(zip(x['cols'], r)) for r in x['rows']], {}))
            except Exception: pass
    if refill and os.path.exists(refill):
        for d, rows in json.load(gzip.open(refill)).items(): out.append((int(d), rows, {}))
    return out


def fill(A, dates, codes, close, val, R, back=60):
    n = {}; ci = {str(c): j for j, c in enumerate(codes)}
    for day, rows, cap in R:
        for i in range(len(dates) - 1, max(-1, len(dates) - 1 - back), -1):
            if day is not None and int(dates[i]) != day: continue
            if day is None and np.isfinite(A['buy_I_Volume'][i]).sum() >= 100: continue
            k = add_day(A, i, rows, codes, close, val)
            if k:
                n[int(dates[i])] = n.get(int(dates[i]), 0) + k
                for c, s in cap.items():
                    if c in ci and s > 0: A['shares'][i, ci[c]] = s
                break
    S = A['shares']
    for i in range(1, len(S)): S[i] = np.where(np.isnan(S[i]), S[i - 1], S[i])   # unchanged until a read says otherwise
    return n


def load(panel, opt):
    Z = np.load(panel, allow_pickle=True); k0 = int(np.searchsorted(Z['dates'], FROM)); g = lambda k: Z[k][k0:]; P = dict(k0=k0, dates=g('dates'), codes=Z['codes'], meta=Z['meta'], close=g('close').astype(float), val=g('val').astype(float), hi=g('hi'), lo=g('lo'), ret=g('ret').astype(float))
    P['tr'] = np.isfinite(P['ret']); P['TR'] = np.cumprod(1 + np.nan_to_num(P['ret']), 0); f = opt.get('store')
    if f and os.path.exists(f): S = np.load(f, allow_pickle=True); A = align({k: S[k] for k in S.files}, P['dates'], P['codes'])
    else: A = from_history(opt['hist'], P['dates'], P['codes'])
    if np.isfinite(A['buy_I_Volume']).sum() < 5e5: raise SystemExit('the flow store is empty or damaged')
    n = fill(A, P['dates'], P['codes'], P['close'], P['val'], reads([x for x in opt.get('relay', '').split(',') if x and os.path.exists(x)], opt.get('archive'), opt.get('refill'))); print('flows added', n)
    n = settle(A, P['dates'], P['codes'], P['close'], P['val'], [x for x in opt.get('settle', '').split(',') if x and os.path.exists(x)])
    if n: print('settled by a later read', n)
    P['settled'] = n; return P, A


def settle(A, dates, codes, close, val, files):
    """Later and complete reads of sessions already stored: a market read made in the afternoon (brs-in.mjs --page) or BrsApi's history (brs-hist.mjs)."""
    n = {}
    for f in files:
        J = json.load(gzip.open(f)); R = [(None, (J['live'].get('ct') or {}).get('clientTypeAllDto') or [])] if 'live' in J else [(int(d), rows) for d, rows in J.items()]
        for day, rows in R:
            for i in range(len(dates) - 1, max(-1, len(dates) - 1 - (3 if day is None else 60)), -1):
                if day is not None and int(dates[i]) != day: continue
                k = add_day(A, i, rows, codes, close, val, better=True)
                if k: n[int(dates[i])] = n.get(int(dates[i]), 0) + k
                if k or day is not None: break
    return n


def partial(P, A, back=20, lim=.05):
    """Sessions whose read was made before the split into individuals and institutions was complete: more than `lim` of the shares have it for less than 98% of their trades."""
    out = []; sh = ~NOT(P['meta'])
    for i in range(max(0, len(P['dates']) - back), len(P['dates'])):
        t = P['tr'][i] & sh & (P['val'][i] > 0); b = A['buy_I_Volume'][i].astype(float) + A['buy_N_Volume'][i]
        if t.sum() >= 100 and 1 - (b[t] * P['close'][i, t] / P['val'][i, t] >= .98).mean() > lim: out.append(int(P['dates'][i]))
    return out


def missing(P, A, back=60):
    """Sessions of the last `back` with flows for less than half of the names that traded."""
    out = []
    for i in range(max(0, len(P['dates']) - back), len(P['dates'])):
        t = P['tr'][i]
        if t.sum() >= 100 and np.isfinite(A['buy_I_Volume'][i, t]).mean() < .5: out.append(int(P['dates'][i]))
    return out


def build(panel, scores, out, hist, opt):
    P, A = load(panel, opt); d, tr, TR = P['dates'], P['tr'], P['TR']; T, N = tr.shape; S = np.load(scores); S = {k: S[k][P['k0']:] for k in ('liq', 'UQ', 'DQ', 'rank20')}; f = opt.get('store')
    if len(S['liq']) != T: raise SystemExit('scores and panel differ in length')
    if f: tmp = f + '.new.npz'; np.savez_compressed(tmp, dates=d, codes=P['codes'], **A); os.replace(tmp, f)
    F, ok = M.clean({k: A[k] for k in M.KEYS}, P['close'], P['val']); liq = S['liq'] & ~NOT(P['meta'])[None]; mc = np.where(tr, A['shares'] * P['close'], np.nan)
    show = M.indicators(F, P['close'], P['hi'], P['lo'], P['val'], tr, TR, liq, mc, show=True); X = {k: np.where(liq, v, np.nan) for k, v in show.items()}; R = {k: M.rank(X[k], liq) for k in M.IND}
    t0 = int(np.searchsorted(d, M.START)); raw = M.fwd(tr, TR, S['UQ'], S['DQ'], M.H0); y = M.rank(raw, liq); beta = M.beyond(R, M.controls(tr, TR, liq, P['val'], X['vs5'], S['rank20']), y, 300, M.H0)
    SC, coef = M.walk(R, y, liq, t0, dict(SMI=M.IND, SMI_I=M.SET_I, SMI_N=M.SET_N), beta); beat = M.beats(raw, liq); PB = {k: M.probability(SC[k], beat, t0, M.H0) for k in SC}; lab, q = M.label(SC['SMI'], X['r20'], liq)
    t = T - 1; fresh = np.isfinite(F['buy_I_Volume'][t, tr[t]]).mean() >= .5; miss = missing(P, A)
    if not fresh: raise SystemExit('no individual / institutional read for ' + str(int(d[t])))
    net = (F['buy_I_Volume'].astype(float) - F['sell_I_Volume']) * np.where(tr, P['close'], np.nan); NF = {w: M.rsum(net, w, .6) for w in WIN}; B = (F['buy_I_Volume'] + F['buy_N_Volume']).astype(float); nr = {w: M.div(M.rsum(F['buy_I_Volume'].astype(float) - F['sell_I_Volume'], w), M.rsum(B, w)) for w in WIN}
    pw1 = M.lnr(M.div(F['buy_I_Volume'], F['buy_CountI']), M.div(F['sell_I_Volume'], F['sell_CountI']))
    w5 = lambda k: M.rsum(F[k][-5:].astype(float), 5)[-1:]; pn5 = M.lnr(M.div(w5('buy_N_Volume'), w5('buy_CountN')), M.div(w5('sell_N_Volume'), w5('sell_CountN')))[0]
    r1 = np.where(tr, P['ret'], np.nan); r5 = np.full((T, N), np.nan); r5[5:] = TR[5:] / TR[:-5] - 1
    n = lambda v, k=0: None if v is None or not np.isfinite(v) else (int(round(float(v))) if k == 0 else round(float(v), k)); ex = lambda v: n(np.exp(v), 2) if np.isfinite(v) else None; ml = lambda v: n(v / 1e7)   # million toman
    rk = lambda a: M.rank(np.where(liq, a, np.nan)[t:t + 1], liq[t:t + 1])[0] + .5; rr, rp = rk(X['r20']), rk(X['pw20'])
    def turn(j):   # price against buyer strength, each pair with its own record in the test
        o = []
        if rr[j] <= 1 / 3 and rp[j] > 2 / 3: o.append('lowStrong')
        if rr[j] > 2 / 3 and rp[j] <= 1 / 3: o.append('highWeak')
        if nr[20][t, j] < -.05 and rp[j] > 2 / 3: o.append('outStrong')
        if nr[20][t, j] > .05 and rp[j] <= 1 / 3: o.append('inWeak')
        return o
    K = ('ins', 's', 'liq', 'lab', 'p', 'pI', 'pN', 'q', 'p5', 'v20') + tuple(f'nf{w}' for w in WIN) + tuple(f'nr{w}' for w in WIN) + ('mc20', 'z5', 'pw1', 'pw5', 'pw20', 'pn5', 'pn20', 'ip20', 'up20', 'upN20', 'vs5', 'cmf', 'r1', 'r5', 'r20', 'div'); rows = []; a20 = M.rmean(np.where(tr, P['val'], np.nan), 20); g = lambda k, j: show[k][t, j]
    for j in np.where(tr[t] & np.isfinite(F['buy_I_Volume'][t]))[0]:
        p = lambda k, i=t: n(PB[k][i, j], 3)
        rows.append([str(P['codes'][j]), str(P['meta'][j, 0]), int(liq[t, j]), int(lab[t, j]), p('SMI'), p('SMI_I'), p('SMI_N'), n(q[t, j], 3), p('SMI', t - 5), ml(a20[t, j])] + [ml(NF[w][t, j]) for w in WIN] + [n(nr[w][t, j], 3) for w in WIN] +
                    [n(g('nfmc20', j), 5), n(g('nfz5', j), 1), ex(pw1[t, j]), ex(g('pw5', j)), ex(g('pw20', j)), ex(pn5[j]), ex(g('pwN20', j)), n(g('ip20', j), 3), n(g('per20', j), 2), n(g('perN20', j), 2), ex(g('vs5', j)), n(g('cmf20', j), 2), n(r1[t, j], 4), n(r5[t, j], 4), n(np.expm1(g('r20', j)), 4), turn(j)])
    w = coef['SMI'][-1]; last = lambda k: {'at': int(d[coef[k][-1][0]]), 'w': coef[k][-1][1]}
    # the market line counts shares only, like the home page; scripts/market/money.mjs then puts the home page's own figure on the sessions it has, so both pages say one number
    mnet = np.where(NOT(P['meta'])[None], np.nan, net); s250 = range(max(0, T - 250), T); mk = [[int(d[i]), ml(np.nansum(mnet[i])), n(np.nansum(mnet[i]) / max(np.nansum(np.where(np.isfinite(mnet[i]), P['val'][i], np.nan)), 1), 4), int((lab[i] == 0).sum() + (lab[i] == 1).sum()), int((lab[i] == 2).sum() + (lab[i] == 3).sum())] if int(d[i]) not in miss else [int(d[i]), None, None, None, None] for i in s250]
    rec = json.load(open(os.path.join(HERE, 'smart-record.json')))
    gate = None
    if opt.get('calib'): C = np.load(opt['calib'])['cup5'][P['k0']:]; NB, NS = lib('lockrisk').fills(np.load(panel, allow_pickle=True), np.load(scores)); gate = M.short_gate(C, q, liq, tr, TR, NB[P['k0']:], NS[P['k0']:]) if len(C) == T else None
    J = dict(v=1, asOf=int(d[t]), at=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'), H=M.H0, labels=list(M.LABELS), miss=miss, gate=gate, unit='million toman', k=list(K), r=rows, mk=mk, weights={k: last(k) for k in coef}, ind=list(M.IND), sets=dict(SMI_I=list(M.SET_I), SMI_N=list(M.SET_N)), rec=rec)
    dump(J, out)
    # history of the page: a session keeps the probability published at its close (the newest one follows a later read of the same day); the net money is always the best read of each session
    try: O = json.load(open(hist))
    except Exception: O = {}
    D = [int(x) for x in d[max(0, T - KEEP):]]; old = {x: i for i, x in enumerate(O.get('d') or [])}; H = dict(v=1, asOf=int(d[t]), d=D, s={}); base = T - len(D)
    for r in rows:
        c = r[0]; j = int(np.where(P['codes'] == c)[0][0]); o = (O.get('s') or {}).get(c); nf, pr = [], []
        for i, x in enumerate(D):
            z = old.get(x); keep = o is not None and z is not None and o['n'][z] is not None
            q1 = ml(net[base + i, j]); nf.append(o['n'][z] if q1 is None and keep else q1); pr.append(o['p'][z] if keep and i < len(D) - 1 else (None if not np.isfinite(PB['SMI'][base + i, j]) else int(round(1000 * float(PB['SMI'][base + i, j])))))
        H['s'][c] = dict(n=nf, p=pr)
    dump(H, hist); C = np.bincount(lab[t][lab[t] >= 0], minlength=5); print(int(d[t]), len(rows), 'names;', dict(zip(M.LABELS, C.tolist())), 'missing', miss, 'weights', last('SMI'), 'gate', gate)


def dump(J, f): json.dump(J, open(f + '.tmp', 'w'), ensure_ascii=False, separators=(',', ':'), allow_nan=False); os.replace(f + '.tmp', f)


def main():
    a = sys.argv[1:]; opt = {a[i][2:]: a[i + 1] for i in range(len(a) - 1) if a[i].startswith('--')}
    if a[0] == 'need':
        # days: sessions to ask the history service for: missing ones, incomplete ones and those named by hand. Today's session is not in it yet: `late` asks for a market read instead
        P, A = load(a[1], opt); i = len(P['dates']) - 1; now = int((dt.datetime.now(dt.timezone.utc) + dt.timedelta(minutes=210)).strftime('%Y%m%d')); hand = [int(x) for x in opt.get('days', '').split(',') if x]
        w = sorted(set(missing(P, A)) | set(partial(P, A)) | (set(hand) & {int(x) for x in P['dates']})); mo = json.load(open(opt['money'])) if os.path.exists(opt.get('money', '')) else {}
        late = int(P['dates'][i]) in w or (mo.get('date') == int(P['dates'][i]) and mo.get('early') == 1 and not P['settled']); m = [x for x in w if x != now]; names = [[str(P['codes'][j]), str(P['meta'][j, 0])] for j in range(len(P['codes'])) if P['tr'][max(0, i - 60):, j].any()] if m else []
        if m and opt.get('watch'):   # the home page also counts shares and funds the engine's panel does not hold
            W = [x for x in json.load(open(opt['watch']))['stores']['hub.sigstocks.v1']['watch'] if x and x.get('symbol') and x.get('insCode')]; have = {x[0] for x in names}; sy = {x['symbol'] for x in W}
            names += [[str(x['insCode']), x['symbol']] for x in W if str(x['insCode']) not in have and not (x['symbol'][-1].isdigit() and x['symbol'].rstrip('0123456789') in sy)]   # not the block boards
        dump(dict(days=m, names=names, late=late, settled=P['settled']), a[2]); print('sessions to ask for', m, 'names', len(names), 'the last session is incomplete' if late else 'the last session is complete')
        if opt.get('store'): np.savez_compressed(opt['store'] + '.new.npz', dates=P['dates'], codes=P['codes'], **A); os.replace(opt['store'] + '.new.npz', opt['store'])
    else: build(a[1], a[2], a[3], a[4], opt)


if __name__ == '__main__': main()
