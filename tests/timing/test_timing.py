"""Timing engine: no look-ahead, swing logic, the hash chain of the forecast register, and no price level in the public files. Offline. Run: python tests/timing/test_timing.py"""
import json, math, os, re, sys, tempfile
import numpy as np, pandas as pd
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')); sys.path.insert(0, os.path.join(ROOT, 'timing', 'src'))
import swings, tdata, windows as W, daily, feats
rng = np.random.default_rng(7); n = 1600; idx = pd.date_range('2018-01-01', periods=n); price = pd.Series(100 * np.exp(np.cumsum(rng.normal(0, .015, n))), idx)

def test_swings_known_path():
    lp = np.r_[np.linspace(0, 1, 11), np.linspace(.9, .4, 6), np.linspace(.5, .9, 5)]; piv, leg, ext, beg = swings.zigzag(lp, np.full(len(lp), .3))
    assert [(i, k) for i, _, k in piv] == [(0, -1), (10, 1), (16, -1)], piv
    assert all(c > i for i, c, _ in piv)                       # a turning point is known only after its extreme

def test_nothing_uses_the_future():
    full = W.Asset('x', price, 'iran'); F = daily.vp(full); pos = daily.donchian(full.p)
    for t in (700, 1000, 1333, 1500):
        cut = W.Asset('x', price[:t + 1], 'iran'); np.testing.assert_allclose(daily.vp(cut)[-1], F[t], atol=1e-9, equal_nan=True); assert daily.donchian(cut.p)[-1] == pos[t]
        assert [p for p in full.piv1 if p[1] <= t] == cut.piv1

def test_date_windows_use_confirmed_pivots_only():
    a = W.Asset('x', price, 'iran'); known = {}
    for i, c, _ in a.piv2: known[a.day[i]] = a.day[c]
    b = W.Asset('x', price[:1201], 'iran'); day = b.day[-1]
    for m in ('T1', 'T3', 'T5'):
        f = lambda z: {c for c, vf, vt, _ in W.centres(z, [])[m] if vf <= day <= vt}
        assert f(a) == f(b), m

def test_trend_rule_by_hand():
    p = price.values; pos = daily.donchian(p); h = 0
    for t in range(n):
        if t >= 55 and p[t] > p[t - 55:t].max(): h = 1
        elif t >= 20 and p[t] < p[t - 20:t].min(): h = 0
        assert pos[t] == h, t

def test_stale_quotes_dropped():
    s = pd.Series([1, 2, 2, 2, 2, 2, 3, 3, 4.], pd.date_range('2024-01-01', periods=9)); assert list(tdata.clean(s).values) == [1, 2, 3, 3, 4]

def test_jalali():
    assert feats.jalali(pd.Timestamp('2026-12-28')) == (1405, 10, 7) and feats.jalali(pd.Timestamp('2025-03-21')) == (1404, 1, 1)

def test_register_is_append_only():
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, 'r.jsonl'); r = daily.Register(p); assert r.add(id='a', type='forecast', p=.3) and r.add(id='b', type='forecast', p=.4) and not r.add(id='a', type='forecast', p=.9); r.save()
        r = daily.Register(p); r.add(id='c', type='forecast', p=.1); r.save(); t = open(p, encoding='utf-8').read(); assert len(t.splitlines()) == 3; daily.Register(p)
        for bad in (t.replace('0.3', '0.7'), '\n'.join(t.splitlines()[1:]) + '\n'):
            open(p, 'w', encoding='utf-8').write(bad)
            try: daily.Register(p)
            except SystemExit: pass
            else: raise AssertionError('an edited register was accepted')

def test_outcomes():
    a = W.Asset('usd', price, 'iran'); t = 1200; iso = daily.iso(a.day[t]); z = a.lp[t + 1:t + 21] - a.lp[t]
    with tempfile.TemporaryDirectory() as d:
        r = daily.Register(os.path.join(d, 'r.jsonl')); r.add(id='t', type='forecast', asset='usd', event='turn', issued=iso, horizon=20, p=.5); r.add(id='new', type='forecast', asset='usd', event='turn', issued=daily.iso(a.day[-3]), horizon=20, p=.5)
        r.add(id='c', type='external_shadow', asset='usd', event='ceiling', issued=iso, start=iso, horizon=20, x=.03); daily.resolve(r, {'usd': a}); o = {q['ref']: q['result'] for q in r.rows if q['type'] == 'outcome'}
        assert o == {'t': int(any(t < c <= t + 20 for _, c, _ in a.piv1)), 'c': int((z < .03).all())}, o

def test_published_files():
    daily.Register(os.path.join(ROOT, 'timing', 'register', 'forecasts.jsonl')); s = json.load(open(os.path.join(ROOT, 'timing', 'register', 'state.json'), encoding='utf-8'))
    seen = []
    def walk(x, path=''):
        if isinstance(x, dict): [walk(v, path + '/' + k) for k, v in x.items()]
        elif isinstance(x, list): [walk(v, path) for v in x]
        elif isinstance(x, float) and abs(x) > 400: seen.append((path, x))
        assert not re.search(r'/(price|level|enter_level|exit_level)$', path), path
    walk(s); walk([json.loads(l) for l in open(os.path.join(ROOT, 'timing', 'register', 'forecasts.jsonl'), encoding='utf-8')]); assert not seen, seen
    assert not any('external' in l for l in open(os.path.join(ROOT, 'timing', 'register', 'forecasts.jsonl'), encoding='utf-8'))

if __name__ == '__main__':
    for k, f in list(globals().items()):
        if k.startswith('test_'): f(); print('ok', k)
