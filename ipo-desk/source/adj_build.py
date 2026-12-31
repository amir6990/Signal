# -*- coding: utf-8 -*-
"""Builds adj_events.json: every corporate event since each offering, as TSETMC's own reference price shows it.

TSETMC gives each session the previous close (pClosing) and the session's reference price (priceYesterday). After a capital increase or a
cash dividend the symbol is halted, and it reopens on a reference price that already allows for the event. reference / last close is
therefore the adjustment factor, for bonus shares, rights and dividends alike (a plain share-count ratio is wrong when new shares are sold
for cash, as with رهیاب). A step with no halted session before it is not an event: it is a reading fault in the history (لبن, 1405/08/24)
or the rounding of the offering price on the second day.

Input: the daily TSETMC history the Signal repo publishes (hub/data/stocks-base-*.json and stocks-N.json; field yclose = priceYesterday).
Usage, from the repo root: python3 ipo-desk/source/adj_build.py . ipo-desk
"""
import datetime, glob, json, os, sys


def jal(n):
    y, m, d = n // 10000, n // 100 % 100, n % 100
    g = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
    y2 = y + 1 if m > 2 else y
    n = 355666 + 365 * y + (y2 + 3) // 4 - (y2 + 99) // 100 + (y2 + 399) // 400 + d + g[m - 1]
    j = -1595 + 33 * (n // 12053); n %= 12053; j += 4 * (n // 1461); n %= 1461
    if n > 365: j += (n - 1) // 365; n = (n - 1) % 365
    a, b = (1 + n // 31, 1 + n % 31) if n < 186 else (7 + (n - 186) // 30, 1 + (n - 186) % 30)
    return '%04d/%02d/%02d' % (j, a, b)


def halted(a, b):
    """Working days (not Thursday or Friday) strictly between two sessions."""
    dt = lambda n: datetime.date(n // 10000, n // 100 % 100, n % 100)
    x, e, c = dt(a) + datetime.timedelta(1), dt(b), 0
    while x < e:
        c += x.weekday() not in (3, 4); x += datetime.timedelta(1)
    return c


def load_history(root):
    """symbol -> {yyyymmdd: row} from the repo's published TSETMC history"""
    hist = {}
    num = lambda p: int(os.path.basename(p)[:-5].split('-')[-1])
    data = os.path.join(root, 'hub', 'data')
    tail = [p for p in glob.glob(os.path.join(data, 'stocks-*.json')) if '-base' not in p]
    for p in sorted(glob.glob(os.path.join(data, 'stocks-base-*.json')), key=num) + sorted(tail, key=num):
        for sym, v in json.load(open(p, encoding='utf-8'))['stores']['hub.sigstocks.v1']['data'].items():
            if v.get('px'):
                for r in v['px']['r']:
                    x = dict(zip(v['px']['k'], r)); hist.setdefault(sym, {})[x['date']] = x
    return hist


def sessions(rows, jd):
    """the traded sessions since the offering, or None when the history does not start on the offering day"""
    H = [x for _, x in sorted(rows.items()) if jal(x['date']) >= jd and x['close'] and x['trades']]
    return H if H and jal(H[0]['date']) == jd else None


def events(rows, jd):
    H = sessions(rows, jd)
    if not H:
        return None
    ev = [{'d': jal(b['date']), 'p': a['close'], 'r': b['yclose']} for a, b in zip(H, H[1:])
          if b['yclose'] and abs(b['yclose'] / a['close'] - 1) >= 0.0005 and halted(a['date'], b['date'])]
    return {'c0': H[0]['close'], 'to': jal(H[-1]['date']), 'toG': H[-1]['date'], 'last': H[-1]['close'], 'ev': ev}


def growth(rows, jd, ev):
    """[[yyyymmdd, close / close of the offering day, on the same shares]]"""
    H = sessions(rows, jd); out = []
    for x in H:
        k = 1.0
        for e in ev:
            if e['d'] <= jal(x['date']):
                k *= e['r'] / e['p']
        out.append([x['date'], round(x['close'] / (H[0]['close'] * k), 4)])
    return out


if __name__ == '__main__':
    ROOT, APP = sys.argv[1:3]
    rows = json.load(open(os.path.join(APP, 'data', 'ipo-data.json'), encoding='utf-8'))['rows']
    hist, out = load_history(ROOT), {}
    for r in rows:
        a = events(hist.get(r['sym'], {}), r['d'])
        if a: out[r['sym']] = a
        else: print('no history from the offering day:', r['sym'])
    json.dump(out, open(os.path.join(APP, 'source', 'adj_events.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    print('%d symbols, %d with events, %d events' % (len(out), sum(1 for x in out.values() if x['ev']), sum(len(x['ev']) for x in out.values())))
