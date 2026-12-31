"""lockrisk.py / lockday.py on made-up prices (docs/LOCK_RISK.md): fills at a limit, the exchange's 50% rule, open assemblies, words, the daily file. python3 tests/desk/test_lockrisk.py"""
import os, json, importlib.util as iu, datetime as dt, numpy as np
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'scripts', 'market', 'engine', 'desk')
def mod(n): s = iu.spec_from_file_location(n, os.path.join(R, n + '.py')); m = iu.module_from_spec(s); s.loader.exec_module(m); return m
L, D = mod('lockrisk'), mod('lockday'); n = 0
def ok(c, m):
    global n; n += 1; print(('PASS ' if c else 'FAIL ') + m); assert c, m
T, N = 80, 230; d0 = dt.date(2026, 6, 6); days = [d0 + dt.timedelta(i) for i in range(200) if (d0 + dt.timedelta(i)).weekday() not in (3, 4)][:T]; dates = np.array([int(x.strftime('%Y%m%d')) for x in days])
ret = np.zeros((T, N), np.float32); ret[:, :] = .001; lim = np.full((T, N), .05)
ret[-6:, 0] = .05; ret[-8:, 1] = .05                                                    # 0: up 34% in six sessions, two more at the limit pass 50%; 1: 48%
ret[-1, 2] = -.05; ret[-1, 3] = .05; ret[-3:, 4] = np.nan; ret[-7:-3, 5] = np.nan; ret[-12:-7, 5] = .06; ret[-3:, 5] = .05   # 5: closed for four sessions in between, so its window starts again
ret[-4:, 6] = -.07
c = np.cumprod(1 + np.nan_to_num(ret), 0) * 1000; hi, lo = c * 1.01, c * .99; at = np.isclose(np.nan_to_num(ret), .05); hi[at] = c[at]; dn = np.isclose(np.nan_to_num(ret), -.05); lo[dn] = c[dn]
meta = np.array([['نماد%d' % i, 'x', 'x'] for i in range(N)]); Z = dict(dates=dates, ret=ret, close=c, hi=hi, lo=lo, meta=meta, codes=np.arange(N).astype(str))
z = np.zeros((T, N), bool); S = dict(UQ=z.copy(), DQ=z.copy(), liq=~z, limU=lim, limD=lim); p = np.full((T, N), .05); C = dict(cup5=p.copy(), cdn5=p.copy(), cdn1=p.copy() * .1); C['cup5'][-1, 10] = .3; C['cdn5'][-1, 11] = .2
nb, ns = L.fills(Z, S); ok(nb[-1, 0] and nb[-1, 3] and not nb[-1, 7] and ns[-1, 2] and not ns[-1, 6], 'a close at the limit of the day is a queue; a fall that is not at the high or low of a limit is not')
q = L.strict(Z, S); ok(q['UQ'] is not S['UQ'] and q['UQ'][-1, 3] and not S['UQ'][-1, 3], 'trades are settled by the wider queue, the model keeps its own label')
tr = np.isfinite(ret); TR = np.cumprod(1 + np.nan_to_num(ret), 0); mk = L.sessions(tr); up, down, g = L.r50(TR, tr, mk, lim, lim)
ok(up[-1, 1] and not up[-1, 7] and abs(g[-1, 1] - (1.05 ** 8 * 1.001 ** 7 - 1)) < 1e-6, 'eight limit days: 48% within 15 sessions, two more would pass 50%')
ok(not up[-1, 5] and abs(g[-1, 5] - (1.05 ** 2 - 1)) < 1e-6, 'after a halt the window starts again at the first close')
ok(down[-1, 6] and not up[-1, 6], 'the same for a fall of more than 30%')
for k in (1, 2, 3): a, b, _ = L.r50(TR, tr, mk, lim, lim, k); ok((a >= L.r50(TR, tr, mk, lim, lim, 1)[0]).all(), 'more limit days never name fewer symbols (%d)' % k)
cut = 60; a, _, h = L.r50(TR[:cut], tr[:cut], mk[:cut], lim[:cut], lim[:cut]); ok(np.array_equal(a, up[:cut]) and np.array_equal(np.nan_to_num(h), np.nan_to_num(g[:cut])), 'nothing later than the evening is used')
ok(L.j2g(1405, 10, 9) == dt.date(2026, 12, 30) and L.j2g(1403, 12, 30) == dt.date(2025, 3, 20), 'Jalali dates')
J = lambda x: next('%04d/%02d/%02d' % (y, m, k) for y in (1405,) for m in range(1, 13) for k in range(1, 32) if (m < 7 or k < 31) and L.j2g(y, m, k) == x)
rows = [['نماد7', 'i', J(days[10]) + ' 10:00:00', '1'], ['نماد7', 'd', J(days[20]) + ' 10:00:00', '2'], ['نماد8', 'e', J(days[30]) + ' 18:00:00', '3'], ['نماد9', 'i', J(days[40]) + ' 09:00:00', '4'], ['نماد9', 'x', J(days[42]) + ' 09:00:00', '5']]
f, k = L.meetings(rows, dates, meta[:, 0]); ok(f[10, 7] and f[19, 7] and not f[20, 7] and not f[9, 7], 'an assembly is ahead from its invitation until its decisions')
ok(not f[30, 8] and f[31, 8] and k[31, 8] == 'e' and f[:, 8].sum() < 46 and not f[-1, 8], 'a letter of the evening counts from the next session; an old invitation lapses'); ok(f[41, 9] and not f[42, 9], 'a withdrawn invitation ends')
ok(L.words([.6, .1, .3, .05, .2], [.1, .6, .1, .2, .15]).tolist() == ['BUY', 'SELL', 'buy', 'sell', 'none'], 'the words')
j = D.build(Z, S, C, at='x'); by = {r[0]: dict(zip(j['k'], r)) for r in j['r']}; e = by['نماد1']; ok(j['asOf'] == int(dates[-1]) and e['near'] == 1 and e['q'] == 1 and e['run'] == 8, 'the daily row: near the rule, in a buy queue for eight sessions')
ok(by['نماد4']['gone'] == 3 and by['نماد4']['q'] == 0 and j['last']['نماد4'] == int(dates[-4]) and by['نماد2']['q'] == -1, 'a closed symbol with the day of its last trade; a sell queue'); ok(by['نماد10']['w'] == 'buy' and by['نماد11']['sq'] == 1 and by['نماد11']['w'] == 'sell' and by['نماد12']['w'] == 'none', 'the word and the warning')
Z2 = dict(Z, close=np.full_like(np.asarray(Z['ret'], float), 1234.4)); q = D.build(Z2, S, C, at='x', med=dict(lists=[dict(items=[dict(s='نماد1'), dict(s='نماد4')])])); ok(q['px'] == {'نماد1': 1234} and j['px'] == {}, 'the close of the names on the weekly lists only, and none for a closed one')
m2 = np.array(Z['meta'], copy=True); m2[4, 0] = m2[1, 0]; q = D.build(dict(Z, meta=m2), S, C, at='x'); same = [r for r in q['r'] if r[0] == str(m2[1, 0])]
ok(len(same) == 1 and same[0][2] == 0 and same[0][0] not in q['last'], 'an old code with the name of a share that trades does not make it closed')
json.dumps(j, allow_nan=False); print(n, 'checks passed')
