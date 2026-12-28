"""Builds data/global_open.json from saved ECB and US Treasury CSV texts. Usage: build_global_open.py text1.json ..."""
import json, csv, io, sys, re
fx, u10, u2 = {}, [], []
for f in sys.argv[1:]:
    t = open(f).read(); j = json.loads(t[t.index('{'):t.rindex('}') + 1])
    for x in j['results']:
        for r in csv.DictReader(io.StringIO(x['text'])):
            try:
                if 'CURRENCY' in r: fx.setdefault(r['TIME_PERIOD'], {})[r['CURRENCY']] = float(r['OBS_VALUE'])
                else:
                    m, d, y = r['Date'].split('/')
                    for c, o in (('10 Yr', u10), ('2 Yr', u2)):
                        if r.get(c): o.append([int(y + m + d), float(r[c])])
            except (TypeError, ValueError, KeyError): pass
dxy = []
for k in sorted(fx):
    x = fx[k]
    if len(x) < 6: continue
    e = x['USD']; dxy.append([int(k.replace('-', '')), round(50.14348112 * e ** -.576 * (x['JPY'] / e) ** .136 * (e / x['GBP']) ** -.119 * (x['CAD'] / e) ** .091 * (x['SEK'] / e) ** .042 * (x['CHF'] / e) ** .036, 4)])
u10 = sorted({a: b for a, b in u10}.items()); u2 = sorted({a: b for a, b in u2}.items())
json.dump({'note': 'dxy = US dollar index rebuilt from ECB euro reference rates with the published ICE weights (not the ICE index itself). ust = US Treasury par yield curve.',
           'source': {'dxy': 'ECB data portal EXR (free reuse with attribution)', 'ust10': 'US Treasury, public domain', 'ust2': 'US Treasury, public domain'},
           'retrieved': '2026-12-28', 'series': {'dxy': dxy, 'ust10': u10, 'ust2': u2}}, open('data/global_open.json', 'w'))
print(len(dxy), dxy[0], dxy[-1], len(u10), u10[0], u10[-1], len(u2))
