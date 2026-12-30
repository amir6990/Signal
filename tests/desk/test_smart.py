"""Money flow and smart money (scripts/market/engine/desk/smart.py and smartday.py): the indicators, no look-ahead, the store, the labels, the filter's own check. Small made-up data."""
import importlib.util as u, os, tempfile, json, numpy as np
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'scripts', 'market', 'engine', 'desk')
s = u.spec_from_file_location('smartday', os.path.join(R, 'smartday.py')); D = u.module_from_spec(s); s.loader.exec_module(D); M = D.M; n = 0
def ok(c, m):
    global n; assert c, m; n += 1; print('PASS', m)
rng = np.random.default_rng(3); T, N = 330, 120; tr = np.ones((T, N), bool); tr[200:215, 3] = False; ret = np.where(tr, rng.normal(0, .015, (T, N)), 0); TR = np.cumprod(1 + ret, 0); close = 1000 * TR; val = np.where(tr, rng.uniform(1e9, 9e9, (T, N)), 0); vol = val / close
a, b = rng.uniform(.3, .9, (2, T, N)); F = dict(buy_I_Volume=a * vol, buy_N_Volume=(1 - a) * vol, sell_I_Volume=b * vol, sell_N_Volume=(1 - b) * vol, buy_CountI=rng.integers(50, 500, (T, N)), sell_CountI=rng.integers(50, 500, (T, N)), buy_CountN=rng.integers(1, 9, (T, N)), sell_CountN=rng.integers(1, 9, (T, N)))
for g in 'IN':
    for q in ('buy', 'sell'): F[f'{q}_{g}_Value'] = F[f'{q}_{g}_Volume'] * close
F = {k: np.where(tr, F[k], np.nan).astype(float) for k in M.KEYS}; liq = tr.copy(); mc = 1e6 * close
bad = {k: v.copy() for k, v in F.items()}; bad['sell_I_Volume'][50, 0] *= 1.5; C, good = M.clean(bad, close, val)
ok(not good[50, 0] and np.isnan(C['buy_I_Volume'][50, 0]) and good.sum() == tr.sum() - 1, 'a share-day whose two sides differ is dropped, nothing else')
X = M.indicators(F, close, close * 1.01, close * .99, val, tr, TR, liq, mc)
net = F['buy_I_Volume'] - F['sell_I_Volume']; ok(np.isclose(X['nf5'][100, 7], net[96:101, 7].sum() / vol[96:101, 7].sum()), 'net flow is what individuals bought less what they sold, over the traded volume')
w = slice(81, 101); pw = (F['buy_I_Value'][w, 7].sum() / F['buy_CountI'][w, 7].sum()) / (F['sell_I_Value'][w, 7].sum() / F['sell_CountI'][w, 7].sum()); ok(np.isclose(np.exp(X['pw20'][100, 7]), pw), 'buyer strength is money per buyer over money per seller')
k = 250; Y = M.indicators({q: v[:k] for q, v in F.items()}, close[:k], close[:k] * 1.01, close[:k] * .99, val[:k], tr[:k], TR[:k], liq[:k], mc[:k]); ok(all(np.allclose(X[q][:k], Y[q], equal_nan=True, rtol=1e-6, atol=1e-9) for q in X), 'no indicator changes when the later sessions are removed')
UQ = np.zeros((T, N), bool); DQ = UQ.copy(); DQ[111, 5] = True; UQ[101, 6] = True; y = M.fwd(tr, TR, UQ, DQ, 10)
ok(np.isclose(y[100, 7], TR[111, 7] / TR[101, 7] - 1) and np.isclose(y[100, 5], TR[112, 5] / TR[101, 5] - 1) and np.isnan(y[100, 6]), 'bought at the next close, sold 10 sessions later; a sell queue delays the sale, a buy queue means no purchase')
beta = rng.normal(0, 1, (900, len(M.IND))); beta[:, 3] += 1; ok('nfmc20' in M.proved(beta) and len(M.proved(beta)) <= 2 and M.proved(beta[:200]) == [], 'an indicator gets a weight only after it has proved itself on past sessions')
q = np.arange(100.0)[None]; r = np.r_[np.arange(50.0), np.arange(50.0)][None]; lab, rk = M.label(q, r, np.ones((1, 100), bool)); ok(np.bincount(lab[0]).tolist()[0] + np.bincount(lab[0]).tolist()[1] == 20 and (lab[0, 20:80] == 4).all() and set(lab[0, :20]) == {2, 3}, 'a fifth at each end is labelled, split by the price; the rest is neutral')
cup = np.where(np.arange(N) < 30, .3, 0) * np.ones((T, 1)); y10 = M.fwd(tr, TR, np.zeros((T, N), bool), np.zeros((T, N), bool), 10); see = np.nan_to_num(M.rank(y10, liq) + .5, nan=.4); g1, g0 = [M.short_gate(cup, z, liq, tr, TR, UQ * False, DQ * False) for z in (see, 1 - see)]
ok(g1['on'] and g1['gain'] > 0 and not g0['on'] and g0['gain'] < 0 and not M.short_gate(cup * 0, see, liq, tr, TR, UQ, DQ)['on'], 'the filter works while it helped over the last 250 sessions, and not before there is a record')
dates = np.arange(20260101, 20260101 + T); codes = np.array([str(1000 + j) for j in range(N)]); E = lambda: {q: np.full((T, N), np.nan) for q in M.KEYS + ('shares',)}; t = T - 2
rows = [dict(insCode=codes[j], **{q: float(F[q][t, j]) for q in M.KEYS if not q.endswith('Value')}) for j in range(N)]; A = E(); got = D.fill(A, dates, codes, close, val, [(None, rows, {codes[0]: 5e6})])
ok(got == {int(dates[t]): N} and np.allclose(A['buy_I_Value'][t], F['buy_I_Value'][t], rtol=1e-3) and A['shares'][t, 0] == 5e6 and A['shares'][T - 1, 0] == 5e6, 'a read lands on the session whose traded value it matches; missing rial values come from the average price; shares outstanding carry on')
ok(D.fill(A, dates, codes, close, val, [(int(dates[t]), rows, {})]) == {} and D.fill(E(), dates, codes, close, val, [(int(dates[t - 1]), rows, {})]) == {}, 'a stored session is not replaced, and a read of another session is refused whatever date it names')
P = dict(dates=dates, tr=tr); A['buy_I_Volume'][T - 60:T - 2] = 1; ok(D.missing(P, A) == [int(dates[T - 1])], 'a session without a read is reported as missing')
B = D.align({'dates': dates[:-5], 'codes': codes[::-1], **{q: v[:-5, ::-1] for q, v in A.items()}}, dates, codes); ok(all(np.allclose(B[q][:-5], A[q][:-5], equal_nan=True) and np.isnan(B[q][-5:]).all() for q in A), 'the store follows the panel when names change places and sessions are added')
# a read made right after the close and the complete one later the same day
full = [{k: v for k, v in r.items()} for r in rows]; A = E(); meta = np.array([['ن', 'x', 'بازار اول']] * N); i = T - 2; ds = dates[:i + 1]; Q = {q: v[:i + 1] for q, v in A.items()}
def f32(X): return {q: v.astype(np.float32) if q != 'shares' else v for q, v in X.items()}
Q = f32(Q); D.fill(Q, ds, codes, close[:i + 1], val[:i + 1], [(None, [r for j, r in enumerate(rows) if j % 10], {})]); Q['buy_I_Volume'][i, 1] *= .9; Q['buy_N_Volume'][i, 1] *= .9
P = dict(dates=ds, codes=codes, tr=tr[:i + 1], val=val[:i + 1], close=close[:i + 1], meta=meta); part = D.partial(P, Q, back=1); fd, page = tempfile.mkstemp(suffix='.json.gz'); os.close(fd)
import gzip; gzip.open(page, 'wt').write(json.dumps({'live': {'ct': {'clientTypeAllDto': full}}})); got = D.settle(Q, ds, codes, close[:i + 1], val[:i + 1], [page])
ok(part == [int(ds[i])] and got == {int(ds[i]): 13} and D.partial(P, Q, back=1) == [] and np.allclose(Q['buy_I_Volume'][i], F['buy_I_Volume'][t], rtol=1e-5), 'a later, complete read of the same session replaces the early one, name by name')
gzip.open(page, 'wt').write(json.dumps({str(int(ds[i])): [dict(r, **{q: r[q] * .99 for q in D.VOL}) for r in full]})); ok(D.settle(Q, ds, codes, close[:i + 1], val[:i + 1], [page]) == {}, 'a read that covers less than the stored one never replaces it')
print(n, 'checks passed')
