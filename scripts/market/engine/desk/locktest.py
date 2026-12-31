"""locktest.py: the tests of docs/LOCK_RISK.md, part B, and the figures of part A for the two buy lists. Research only.
Usage: python3 -I locktest.py panel.npz scores.npz calib.npz q.npz med.npz codal-meetings.json.gz out.json
  q.npz: q (rank by smart-money index, smartday.py) from panel row k0 on; med.npz: P (daily scores of the weekly model, medium.py gbmPF 20) from row off on, liq."""
import sys, os, json, gzip, importlib.util as u, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
def mod(n): s = u.spec_from_file_location(n, os.path.join(HERE, n + '.py')); m = u.module_from_spec(s); s.loader.exec_module(m); return m
L, ST, ML = mod('lockrisk'), mod('smarttest'), mod('medlist'); COST = 0.0125; W0 = ('R50', 'MEET', 'SQ')
TAKEN = dict(S1=['MEET'])     # an announced assembly closes the symbol: taken off the short list too, although line (b) failed there (docs/LOCK_RISK.md, result)


def next_ok(tr, bad):
    T, N = tr.shape; o = np.empty((T, N), np.int32); o[-1] = T - 1
    for k in range(T - 2, -1, -1): o[k] = np.where(tr[k] & ~bad[k], k, o[k + 1])
    return o


def load(pf, sf, cf, qf, mf, gf):
    Z = np.load(pf, allow_pickle=True); Z = {k: Z[k] for k in Z.files}; S = np.load(sf); S = {k: S[k] for k in S.files}; C = np.load(cf); T, N = S['UQ'].shape; d = Z['dates'][:T]
    tr = np.isfinite(Z['ret'][:T]); TR = np.cumprod(1 + np.nan_to_num(Z['ret'][:T].astype(float)), 0); mk = L.sessions(tr); NB, NS = L.fills(Z, S)
    Q = np.load(qf); q = np.full((T, N), np.nan); q[int(Q['k0']):] = Q['q'][:T - int(Q['k0'])]; M = np.load(mf); o = int(M['off']); P = np.full((T, N), np.nan); P[o:] = M['P']; ml = np.zeros((T, N), bool); ml[o:] = M['liq']
    p5, d5, d1 = (np.nan_to_num(C[k].astype(float)) for k in ('cup5', 'cdn5', 'cdn1')); G = json.load(gzip.open(gf))['r'] if gf != '-' else []
    F = {}
    for k in (1, 2, 3): a, b, g = L.r50(TR, tr, mk, S['limU'], S['limD'], k); F[f'R50_{k}'] = a | b; F['gain'] = g
    F['R50'] = F['R50_2']; F['MEET'], kind = L.meetings(G, d, Z['meta'][:, 0]); F['MEET30'] = L.meetings(G, d, Z['meta'][:, 0], old=30)[0]; F['SQ'] = (d5 >= L.SQ5) | (d1 >= L.SQ1)
    s0 = (p5 >= .2) & S['liq']; lists = dict(S0=s0, S1=s0 & (np.nan_to_num(q) > .5)); wk = np.zeros((T, N), bool); W = ML.lib(); top = W.top_share(P, ml); seen = set(); c = tr.sum(1)
    for t in range(int(np.searchsorted(d, W.START)), T):
        w = ML.week(d[t])
        if mk[t] and w not in seen:
            seen.add(w); wk[t] = top[t]
    lists['M'] = wk; return dict(d=d, tr=tr, TR=TR, mk=mk, NB=NB, NS=NS, UQ=S['UQ'], DQ=S['DQ'], liq=S['liq'], ml=ml, F=F, lists=lists, q=q, p5=p5, kind=kind, limU=S['limU'], sym=Z['meta'][:, 0], close=Z['close'][:T])


def trades(X, name, NB=None, NS=None, cap=None):
    """Every purchase of a list and of the names beside it: rows (list day, buying day k, name, bought on, planned sale, listed, net, locked, sessions late, sessions stuck)."""
    d, tr, TR, mk = X['d'], X['tr'], X['TR'], X['mk']; T, N = tr.shape; NB = X['NB'] if NB is None else NB; NS = X['NS'] if NS is None else NS; nx = next_ok(tr, NS); A = X['lists'][name]; ix = np.arange(N)
    cum = lambda a: np.vstack([np.zeros((1, N), int), np.cumsum(a, 0)]); bad = cum(X['DQ'] | (~tr & mk[:, None])); ks = range(1, 8) if name == 'M' else (1,); H = 20 if name == 'M' else 10; base = X['ml'] if name == 'M' else X['liq']; out = []
    for t in np.where(A.any(1))[0]:
        for k in ks:
            e = t + k; x = t + 21 if name == 'M' else e + H
            if x >= T: continue
            m = base[t] & tr[e] & ~NB[e]
            if cap: m = m & (TR[e] / TR[t] <= 1 + cap)
            j = np.where(m)[0]
            if not len(j): continue
            y = nx[x, j]; s = bad[x + 1, j] - bad[e + 1, j]
            out.append(np.column_stack([np.full(len(j), t), np.full(len(j), k), j, np.full(len(j), e), np.full(len(j), x), A[t, j], TR[y, j] / TR[e, j] - 1 - COST, s > 0, y - x, s]))
    return np.vstack(out)


def by_day(R, v, sel, T): n = np.bincount(R[sel, 0].astype(int), minlength=T); s = np.bincount(R[sel, 0].astype(int), v[sel], minlength=T); return np.where(n > 0, s / np.maximum(n, 1), np.nan)


def summary(X, R):
    """Per era: trades, mean net (over list days), advantage over the other liquid shares, locked share, sale late, for the list and beside it."""
    d = X['d']; T = len(d); own = R[:, 5] > 0; o = {}
    a, b = by_day(R, R[:, 6], own, T), by_day(R, R[:, 6], ~own, T); la, lb = by_day(R, R[:, 7], own, T), by_day(R, R[:, 7], ~own, T); ta, tb = by_day(R, (R[:, 8] > 0) * 1.0, own, T), by_day(R, (R[:, 8] > 0) * 1.0, ~own, T)
    for e, f in ERA(d).items():
        g = f & np.isfinite(a) & np.isfinite(b); z = own & f[R[:, 0].astype(int)]
        if g.any(): o[e] = dict(days=int(g.sum()), n=int(z.sum()), net=a[g].mean(), adv=(a - b)[g].mean(), hit=(R[z, 6] > 0).mean(), hit0=(R[~own & f[R[:, 0].astype(int)], 6] > 0).mean(), p10=np.quantile(R[z, 6], .1), lock=la[g].mean(), lock0=lb[g].mean(), late=ta[g].mean(), late0=tb[g].mean(), stuck=R[z & (R[:, 7] > 0), 9].mean())
    return o


def ERA(d): return dict(pre=(d >= 20110321) & (d < 20210321), y1400=d >= 20210321, m12=d >= int(d[-1]) - 10000)


def test(X, out):
    d = X['d']; T = len(d); E = ERA(d); J = dict(asOf=int(d[-1]), lists={}, rows=[]); col = []; meta = []; RR = {}
    for nm in ('S0', 'S1', 'M'):
        R = RR[nm] = trades(X, nm); J['lists'][nm] = dict(strict=summary(X, R), old=summary(X, trades(X, nm, X['UQ'], X['DQ'])))
    def split(nm, w):
        R = RR[nm]; own = R[:, 5] > 0; t = (R[:, 3] - 1).astype(int); f = X['F'][w][t, R[:, 2].astype(int)] if isinstance(w, str) else np.any([X['F'][z][t, R[:, 2].astype(int)] for z in w], 0)
        a, b = by_day(R, R[:, 7], own & f, T), by_day(R, R[:, 7], own & ~f, T); al, rest = by_day(R, R[:, 6], own, T), by_day(R, R[:, 6], own & ~f, T); wn = by_day(R, R[:, 6], own & f, T); non = by_day(R, R[:, 6], ~own, T); out = {}
        days = R[own, 0].astype(int); n = np.bincount(days, minlength=T); kept = np.bincount(R[own & ~f, 0].astype(int), minlength=T)
        for e, m in E.items():
            z = own & m[R[:, 0].astype(int)]; g = m & np.isfinite(a - b); h = m & np.isfinite(al - rest)
            if not z.any() or not (z & f).any(): continue
            out[e] = dict(n=int((z & f).sum()), share=float(f[z].mean()), lockW=float(R[z & f, 7].mean()), lockR=float(R[z & ~f, 7].mean()), gap=float((a - b)[g].mean()), lateW=float((R[z & f, 8] > 0).mean()), lateR=float((R[z & ~f, 8] > 0).mean()), stuckW=float(R[z & f, 9].mean()), stuckR=float(R[z & ~f, 9].mean()),
                          netW=float(np.nanmean(wn[m])), netAll=float(np.nanmean(al[h])), netRest=float(np.nanmean(rest[h])), gain=float((rest - al)[h].mean()), advAll=float(np.nanmean((al - non)[h])), advRest=float(np.nanmean((rest - non)[h])), empty=float((kept[m & (n > 0)] == 0).mean()), keep=float(np.median((kept / np.maximum(n, 1))[m & (n > 0)])))
        return out, a - b
    for nm in ('S0', 'S1', 'M'):
        for w in W0: o, g = split(nm, w); J['rows'].append(dict(list=nm, warn=w, **o)); col.append(g); meta.append((nm, w))
    y4 = int(np.searchsorted(d, 20210321)); X4 = np.column_stack(col)[y4:]; keep = np.isfinite(X4).sum(0) > 30; b = ST.boot(X4[:, keep], 60); k = 0
    for i, r in enumerate(J['rows']):
        if not keep[i]: r.update(p=None, a=False, b=False); continue
        r['p'] = float(b['f1'][k]); r['p1'] = float(b['p1'][k]); k += 1; q = [r.get(e) for e in ('y1400', 'm12')]
        r['a'] = all(q) and all(x['gap'] > 0 for x in q) and r['p'] <= .05; r['b'] = all(q) and all(x['gain'] >= -.001 for x in q)
    J['joint'] = {}
    for nm in ('S0', 'S1', 'M'):
        ok = [r['warn'] for r in J['rows'] if r['list'] == nm and r['a'] and r['b']]
        if ok: o, _ = split(nm, ok); J['joint'][nm] = dict(warn=ok, **o, ok=all(o[e]['gain'] >= -.001 and o[e]['keep'] >= .5 for e in ('y1400', 'm12')))
    J['robust'] = [dict(list=nm, warn=w, **split(nm, w)[0]) for nm in ('S0', 'S1', 'M') for w in ('R50_1', 'R50_3', 'MEET30')]
    J['cap10'] = dict(strict=summary(X, trades(X, 'M', cap=.10)))
    json.dump(J, open(out, 'w'), default=float, indent=0); return J


def record(X, J, words, asof):
    """lock-record.json, what the page says about its own verdicts: the lists as they are now shown (names taken off by the passed warnings or in a sell queue at the last close left out)."""
    T = len(X['d']); r4 = lambda v: round(float(v), 4); o = dict(v=1, asOf=int(asof), lists={}, out={}, warn={}); joint = J['joint']; S = X['NS'].copy(); mk = np.where(X['mk'])[0]
    for nm in ('S1', 'M'):
        # a name that leaves the whole short rule (S0) leaves the published half of it as well
        w = sorted({r['warn'] for r in J['rows'] if r['a'] and r['b'] and (r['list'] == nm or (nm == 'S1' and r['list'] == 'S0'))} | set(TAKEN.get(nm, []))); bad = {('S0' if nm == 'S1' else nm), nm} - {k for k, v in joint.items() if v['ok']}
        if bad and any(k in joint for k in bad): raise SystemExit('the passed warnings do not hold together: ' + str(bad))
        o['out'][nm] = w; o['warn'][nm] = [r['warn'] for r in J['rows'] if r['list'] == nm and r['a'] and not r['b'] and r['warn'] not in w]; R = trades(X, nm); t = (R[:, 3] - 1).astype(int); j = R[:, 2].astype(int); f = X['NS'][t, j].copy()
        for z in w: f |= X['F'][z][t, j]
        q = summary(X, R[(R[:, 5] == 0) | ~f]); o['lists'][nm] = {e: {k: (int(v) if k in ('n', 'days') else r4(v)) for k, v in q[e].items() if k in ('n', 'days', 'net', 'adv', 'hit', 'hit0', 'lock', 'lock0')} for e in ('y1400', 'm12')}
    A = X['NS'] & X['liq']; A[X['d'] < 20210321] = False; nx = np.append(mk[1:], -1); a = mk[:-1]; b = mk[1:]; first = A[a] & ~np.vstack([np.zeros((1, A.shape[1]), bool), X['NS'][a[:-1]]]); o['open'] = dict(n=int(first.sum()), next=r4((X['tr'][b] & ~X['NS'][b])[first].mean()))
    weak = dict(BUY='buy', SELL='sell', buy='none', sell='none', none='none'); o['words'] = {}
    for g in ('BUY', 'SELL', 'buy', 'sell', 'none'):
        w = g
        while w != 'none' and not words[w]['use']: w = weak[w]
        o['words'][g] = w
    o['odds'] = {g: {e: {k: (r4(v) if k != 'n' and v is not None else v) for k, v in words[g][e].items()} for e in ('y1400', 'm12')} for g in words}; return o


if __name__ == '__main__' and sys.argv[1] == 'record':     # record words.json lock-record.json, then the arguments of the test
    X = load(*sys.argv[4:10]); J = json.load(open(sys.argv[10])); json.dump(record(X, J, json.load(open(sys.argv[2])), X['d'][-1]), open(sys.argv[3], 'w'), separators=(',', ':')); raise SystemExit
if __name__ == '__main__':
    J = test(load(*sys.argv[1:7]), sys.argv[7]); f = lambda x: ' '.join(f'{k}={v:.4f}' if isinstance(v, float) else f'{k}={v}' for k, v in x.items())
    for k, v in J['lists'].items():
        for z in v:
            for e in v[z]: print(k, z, e, f(v[z][e]))
    for r in J['rows']:
        print('\n', r['list'], r['warn'], 'p', r['p'], 'a', r['a'], 'b', r['b'])
        for e in ('pre', 'y1400', 'm12'):
            if e in r: print('   ', e, f(r[e]))
    print('\njoint', json.dumps(J['joint'], default=float))
