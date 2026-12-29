"""Refreshes data/global_open.json from the ECB, the US Treasury and the BLS. A source that does not answer leaves its series as it was."""
import csv, datetime as dt, io, json, os, sys, urllib.request
P = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'global_open.json'); D = json.load(open(P)); S = D['series']
def get(u): return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'timing-engine'}), timeout=60).read().decode()
def merge(k, new):
    m = {int(a): b for a, b in S[k]}; n = len(m); m.update(new); S[k] = sorted([a, b] for a, b in m.items()); print(k, len(m) - n, 'new, last', S[k][-1])
def ecb():
    since = (dt.date.today() - dt.timedelta(days=90)).isoformat(); fx = {}
    for r in csv.DictReader(io.StringIO(get(f'https://data-api.ecb.europa.eu/service/data/EXR/D.USD+JPY+GBP+CAD+SEK+CHF.EUR.SP00.A?format=csvdata&detail=dataonly&startPeriod={since}'))):
        try: fx.setdefault(r['TIME_PERIOD'], {})[r['CURRENCY']] = float(r['OBS_VALUE'])
        except ValueError: pass
    o = {}
    for k, x in fx.items():
        if len(x) == 6: e = x['USD']; o[int(k.replace('-', ''))] = round(50.14348112 * e ** -.576 * (x['JPY'] / e) ** .136 * (e / x['GBP']) ** -.119 * (x['CAD'] / e) ** .091 * (x['SEK'] / e) ** .042 * (x['CHF'] / e) ** .036, 4)
    merge('dxy', o)
def ust():
    y = dt.date.today().year; a, b = {}, {}
    for q in (y - 1, y) if dt.date.today().month == 1 else (y,):
        for r in csv.DictReader(io.StringIO(get(f'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/{q}/all?type=daily_treasury_yield_curve&field_tdr_date_value={q}&page&_format=csv'))):
            m, d, yy = r['Date'].split('/'); k = int(yy + m + d)
            if r.get('10 Yr'): a[k] = float(r['10 Yr'])
            if r.get('2 Yr'): b[k] = float(r['2 Yr'])
    merge('ust10', a); merge('ust2', b)
def cpi():
    d = json.loads(get('https://api.bls.gov/publicAPI/v1/timeseries/data/CUUR0000SA0'))['Results']['series'][0]['data']; v = {(int(x['year']), int(x['period'][1:])): float(x['value']) for x in d if x['period'] != 'M13' and x['value'] not in ('', '-')}
    merge('uscpi', {y * 10000 + m * 100 + 1: round((c / v[(y - 1, m)] - 1) * 100, 6) for (y, m), c in v.items() if (y - 1, m) in v and y * 10000 + m * 100 + 1 > S['uscpi'][-1][0]})
for f in (ecb, ust, cpi):
    try: f()
    except Exception as e: print(f'::warning::{f.__name__} not refreshed: {e}')
D['retrieved'] = dt.date.today().isoformat(); json.dump(D, open(P, 'w'))
