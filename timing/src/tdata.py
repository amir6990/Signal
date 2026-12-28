"""Loads every price history the engine uses. Raw prices stay in the Signal checkout; nothing is copied out."""
import json, os, glob
import numpy as np, pandas as pd
_up = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
REPO = os.environ.get('SIGNAL_REPO') or (_up if os.path.isdir(os.path.join(_up, 'hub', 'data')) else '/home/claude/signal')
MACRO = os.environ.get('MACRO_DATA', '/mnt/project-files/macro/data')

def _j(p):
    with open(os.path.join(REPO, p), encoding='utf-8') as f: return json.load(f)

def _ser(rows, scale=1.0):
    s = pd.Series({pd.Timestamp(str(int(r[0]))): float(r[1]) / scale for r in rows if r[1] and r[1] > 0}).sort_index()
    return s[~s.index.duplicated(keep='last')]

def load_all():
    """name -> dict(close, high, low, group, source, licence, unit)"""
    ref = _j('market/data/engine/ref.json')
    st = _j('hub/data/tgju.json')['stores']
    out = {}
    def add(k, fa, close, high=None, low=None, **m):
        out[k] = dict(fa=fa, close=close, high=high, low=low, **m)
    tg = {}
    for s in ('hub.sig-gold.v1', 'hub.sig-fx.v1'):
        for k, rows in st[s]['data'].items(): tg[k] = rows
    def hl(k, scale):
        r = [x for x in tg[k] if x.get('high') and x.get('low')]
        return _ser([(x['date'], x['high']) for x in r], scale), _ser([(x['date'], x['low']) for x in r], scale)
    names = {'usd': ('دلار آزاد تهران', 'price_dollar_rl', 'usd'), 'gold18': ('طلای ۱۸ عیار', 'geram18', 'gold18'),
             'melt': ('طلای آب‌شده (مثقال)', 'mesghal', 'g:mesghal'), 'coin': ('سکهٔ امامی', 'sekee', 'g:sekee'),
             'half': ('نیم‌سکه', 'nim', 'g:nim'), 'quarter': ('ربع‌سکه', 'rob', 'g:rob'),
             'usdt': ('تتر', 'crypto-tether-irr', 'g:crypto-tether-irr'), 'eur': ('یورو', 'price_eur', 'g:price_eur'),
             'aed': ('درهم امارات', 'price_aed', 'g:price_aed')}
    for k, (fa, tk, rk) in names.items():
        h, l = hl(tk, 10)
        add(k, fa, _ser(ref['series'][rk], 10), h, l, group='iran', source='TGJU', unit='تومان',
            licence='public site, no open licence: internal analysis only, raw prices not republished')
    h, l = hl('ons', 1)
    add('xau', 'انس جهانی طلا', _ser(ref['series']['g:ons']), h, l, group='global', source='TGJU', unit='دلار',
        licence='public site, no open licence: internal analysis only')
    tp = _j('hub/data/tse.json')['stores']['hub.sigtemporal.v1']['data']['series']
    h = _ser([(x['date'], x['high']) for x in tp if x.get('high')]); l = _ser([(x['date'], x['low']) for x in tp if x.get('low')])
    add('tedpix', 'شاخص کل بورس', _ser(ref['series']['tedpix']), h, l, group='iran', source='TSETMC (GetIndexB2History)', unit='واحد',
        licence='official exchange data; last rows relayed by BrsApi, whose terms bar republishing')
    g = st['hub.sigglobal.v1']['data']
    def gs(k): return _ser([(x['date'], x['close']) for x in g[k]])
    add('brent', 'نفت برنت', gs('brent'), group='global', source='TGJU', unit='دلار', licence='public site, internal only')
    add('silver', 'نقره', gs('silver'), group='global', source='TGJU/CNBC', unit='دلار', licence='public site, internal only')
    c = _j('market/data/engine/crypto-hist.json')['series']
    for k, fa in (('btc', 'بیت‌کوین'), ('eth', 'اتریوم')):
        a = c[k]; i = pd.date_range(pd.Timestamp(str(a['from'])), periods=len(a['c']))
        s = pd.Series(a['c'], i, dtype=float); s = s[s > 0]
        t = gs(k); s = pd.concat([s, t[t.index > s.index[-1]]])
        add(k, fa, s, group='global', source='Coin Metrics (CC BY-NC 4.0) + CoinGecko tail', unit='دلار', licence='non-commercial')
    ew = _j('hub/data/tse.json')['stores']['hub.longview.v1']['data']['شاخص هم‌وزن بورس']['w']
    add('eqw', 'شاخص هم‌وزن بورس (هفتگی)', _ser([(r[0], r[4]) for r in ew]), group='iran', source='TSETMC', unit='واحد', licence='official exchange data', weekly=True)
    out['usdt']['close'] = out['usdt']['close'][out['usdt']['close'] > 1000]
    for k in out:
        raw = len(out[k]['close'])
        if not out[k].get('weekly'): out[k]['close'] = clean(out[k]['close'])
        out[k]['stale_dropped'] = raw - len(out[k]['close'])
    return out

def clean(s, min_run=5, tol=0.001):
    """Drop carried-forward quotes: inside a run of >= min_run rows that stay within tol of the run's first value,
    only the first row is kept (market shut or quote frozen). Causal use only needs prices, so nothing later is used to alter an earlier price."""
    v = s.values; keep = np.ones(len(v), bool); i = 0
    while i < len(v):
        j = i + 1
        while j < len(v) and abs(v[j] / v[i] - 1) <= tol: j += 1
        if j - i >= min_run: keep[i + 1:j] = False
        i = j if j - i >= min_run else i + 1
    return s[keep]

def load_open():
    d = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'global_open.json')))['series']
    return {k: _ser(v) for k, v in d.items()}

G18_PER_OZ = 31.1034768 / 0.750            # grams of 18k gold in one troy ounce of pure gold
COIN_G18 = 8.133 * 0.900 / 0.750           # Emami coin (8.133 g, 900) in grams of 18k gold

def load_panel():
    """Market internals from the full share panel (listed and delisted), total-return prices, TSETMC."""
    z = np.load(os.environ.get('PANEL', '/tmp/rel/panel.npz')); f = np.load(os.environ.get('FLOWS', '/tmp/rel/medium-flows.npz'))
    assert (z['dates'] == f['dates']).all() and (z['codes'] == f['codes']).all()
    idx = pd.to_datetime(z['dates'].astype(str)); ret = z['ret'].astype(float); val = np.nan_to_num(z['val'].astype(float))
    bi, si = f['buy_I_Value'].astype(float), f['sell_I_Value'].astype(float)
    return idx, z['codes'], z['meta'], ret, val, bi, si

def load_stocks(min_rows=0):
    """symbol -> DataFrame(date index; the packed px columns)"""
    out = {}
    fs = sorted(glob.glob(os.path.join(REPO, 'hub/data/stocks-base-*.json')))
    for f in fs:
        d = json.load(open(f, encoding='utf-8'))['stores']['hub.sigstocks.v1']['data']
        for sym, v in d.items():
            px = v.get('px') or {}
            if not px.get('r'): continue
            df = pd.DataFrame(px['r'], columns=px['k'])
            if len(df) >= min_rows: out[sym] = df
    return out
