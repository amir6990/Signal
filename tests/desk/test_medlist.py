"""The weekly medium-term list (scripts/market/engine/desk/medlist.py): the flow store, the list day, the week's list once, the outcome and the stop. Small made-up data."""
import importlib.util as u, os, sys, numpy as np
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'scripts', 'market', 'engine', 'desk')
s = u.spec_from_file_location('medlist', os.path.join(R, 'medlist.py')); L = u.module_from_spec(s); s.loader.exec_module(L); M = L.lib(); n = 0
def ok(c, m):
    global n; assert c, m; n += 1; print('PASS', m)
rng = np.random.default_rng(1); N = 150; dates = np.array([20261213, 20261214, 20261215, 20261216, 20261219, 20261220, 20261221, 20261224, 20261226]); T = len(dates); codes = np.array([str(1000 + j) for j in range(N)])
close = rng.uniform(1e3, 1e4, (T, N)); vol = rng.integers(1e5, 1e7, (T, N)).astype(float); val = close * vol
def rows(i): return [dict(insCode=codes[j], buy_I_Volume=.7 * vol[i, j], buy_N_Volume=.3 * vol[i, j], sell_I_Volume=.5 * vol[i, j], sell_N_Volume=.5 * vol[i, j], buy_CountI=10, sell_CountI=20) for j in range(N)]
E = lambda: {k: np.full((T, N), np.nan, np.float32) for k in L.KEYS}
A = E(); got = L.fill(A, dates, codes, close, val, [(None, rows(6))])
ok(got == {20261221: N}, 'a read without a date lands on the session whose traded value it matches')
ok(np.allclose(A['buy_I_Value'][6], .7 * val[6], rtol=1e-4) and np.isnan(A['buy_I_Value'][5]).all() and A['sell_CountI'][6, 0] == 20, 'values are volume times the closing price; other sessions stay empty')
bad = rows(6)
for r in bad: r['buy_I_Volume'] *= 1.3
ok(L.fill(E(), dates, codes, close, val, [(20261221, bad)]) == {} and L.fill(E(), dates, codes, close, val, [(20261220, rows(6))]) == {}, 'a read that does not match the session is refused, also when it names the date')
ok(L.fill(A, dates, codes, close, val, [(None, rows(6))]) == {}, 'a session already filled is left as it is')
B = L.align(dict(dates=dates[:7], codes=codes[::-1], **{k: v[:7, ::-1] for k, v in A.items()}), dates, codes)
ok(all(np.array_equal(B[k], A[k], equal_nan=True) for k in L.KEYS), 'the store follows the panel when names change places and sessions are added')
tr = np.ones((T, N), bool); tr[7, 5:] = False
A2 = {k: v.copy() for k, v in A.items()}; st = {k: np.full((T, N), 7.0, np.float32) for k in L.KEYS}; st['buy_I_Value'][4] = np.nan; store = dict(dates=dates[1:], codes=codes[::-1], **{k: v[1:, ::-1] for k, v in st.items()})
ok([int(dates[i]) for i in L.gaps(A2, tr, dates)] == [int(x) for i, x in enumerate(dates) if i not in (6, 7)], 'every session without flows is found; a day on which only a few funds traded is none')
ok(L.borrow(A2, tr, dates, codes, store) == {int(dates[i]): N for i in (1, 2, 3, 5, 8)} and np.array_equal(A2['buy_I_Value'][6], A['buy_I_Value'][6]) and (A2['sell_CountI'][3] == 7).all() and [int(dates[i]) for i in L.gaps(A2, tr, dates)] == [int(dates[0]), int(dates[4])], 'a missing session comes from the smart-money store, stored figures stay, and what neither store has is still named')
ok(dates[L.list_day(dates, tr)] == 20261226 and dates[L.list_day(dates[:7], tr[:7])] == 20261219, 'the list day is the first session of the week, Saturday to Friday')
tr2 = tr.copy(); tr2[8, 5:] = False; ok(dates[L.list_day(dates, tr2)] == 20261219, 'a day on which only a few funds traded is not a session')
mk = lambda a, k: [dict(d=i, end=[[1, 0.0, a], [7, 0.0, a]]) for i in range(k)]
ok(L.stopped(mk(-.011, 12)) is None and L.stopped(mk(-.011, 13))['n'] == 13 and L.stopped(mk(-.006, 25)) is None and L.stopped(mk(-.006, 26))['n'] == 26 and L.stopped(mk(.001, 40)) is None, 'the stop: 13 lists at -1 point or 26 at -0.5, not before')
T2 = 40; tr3 = np.ones((T2, N), bool); TR = np.ones((T2, N)); TR[22:, :30] = 1.1; F0 = np.zeros((T2, N), bool); S = dict(liq=np.ones((T2, N), bool), UQ=F0, DQ=F0); ds = np.arange(20260101, 20260101 + T2)
P = [dict(d=int(ds[5]), items=[dict(c=c) for c in codes[:30]]), dict(d=int(ds[30]), items=[dict(c=c) for c in codes[:30]])]; L.close_out(M, P, ds, codes, tr3, TR, S)
ok(P[0]['end'][0] == [1, round(.1 - M.COST, 4), .1] and 'end' not in P[1], 'the outcome of an ended list is net of the cost and beside the other shares; an open list has none')
FI = L.lib('fixedinc'); meta = np.array([['s', 'active', FI.BOARD + ' فرابورس'] if j < 4 else ['s', 'active', ''] for j in range(N)]); ret = rng.normal(0, .02, (80, N)); ret[:, 0] = rng.normal(.0013, .0004, 80); ret[:, 5] = .0013; ret[:77, 1] = np.nan; ret[:, 1] *= .01
cd = codes.astype("U20"); cd[9] = next(iter(FI.FUNDS)); cd[10] = next(iter(FI.DEBT)); mk_ = FI.mask(cd, meta, ret)
ok(list(np.where(mk_)[0]) == [0, 9, 10], 'fixed income: the named funds and bonds, and an unnamed one on the board of new instruments whose days hardly move; not a calm share elsewhere, nor one with three trades')
ok(len(FI.FUNDS) == 17 and len(FI.DEBT) == 19 and not set(FI.FUNDS) & set(FI.DEBT) and not {'خوشه', 'امین شهر', 'مدیر', 'موج', 'تسه1404'} & set({**FI.FUNDS, **FI.DEBT}.values()), 'equity, sector, real-estate and leveraged funds stay')
import tempfile; q = os.path.join(tempfile.mkdtemp(), 's.npz'); np.savez(q, liq=np.ones((80, N), bool), UQ=np.zeros(3)); p2, fx = L.shares_only(q, cd, meta, ret); ok(not np.load(p2)['liq'][:, [0, 9, 10]].any() and np.load(p2)['liq'].sum() == 80 * (N - 3) and np.load(q)['liq'].all(), 'they leave the liquid list the model is trained, ranked and compared on; the scores file itself is untouched')
P = [dict(d=1, items=[dict(c=cd[9], s='a'), dict(c=cd[11], s='b')]), dict(d=0, end=[1], items=[dict(c=cd[9], s='a')])]; L.strike(P, cd, fx, 20261229); L.strike(P, cd, fx, 20261230)
ok(P[0] == dict(d=1, items=[dict(c=cd[11], s='b')], cut=dict(d=20261229, s=['a'])) and len(P[1]['items']) == 1 and 'cut' not in P[1], 'struck off an open list once, with the date; an ended list keeps its names')
P = [dict(d=1, items=[dict(c=cd[9], s='a'), dict(c=cd[11], s='b')], off=dict(d=20261230, miss=[1], c=[cd[11]], s=['b']))]; L.strike(P, cd, fx, 20270102)
ok(P[0]['off'] == dict(d=20261230, miss=[1], c=[cd[11]], s=['b']) and P[0]['items'] == [dict(c=cd[11], s='b')], 'names taken off «بخر» of a list stay on it and stay marked when the next session is worked')
d4 = np.arange(20260101, 20260104); tr4 = np.ones((3, N), bool); own = {k: np.full((3, N), 100., np.float32) for k in L.KEYS}; st = {k: own[k][1:].copy() for k in L.KEYS} | {'dates': d4[1:], 'codes': codes}; st['buy_I_Value'][1, :7] = 120; st['sell_I_Value'][0, 3] = np.nan
ok(L.follow(own, tr4, d4, codes, st) == {int(d4[2]): 7} and (own['buy_I_Value'][2, :7] == 120).all() and (own['buy_I_Value'][2, 7:] == 100).all() and np.isfinite(own['sell_I_Value']).all(), "the later, complete read of a session replaces this store's early one; a name without one keeps its figure")
print(n, 'checks passed')
