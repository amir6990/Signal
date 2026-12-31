# -*- coding: utf-8 -*-
"""Builds data/ipo-detail.js (window.IPO_DETAIL) and data/ipo-detail.json: the full record of each IPO; and data/ipo-path.js, its daily path.

Inputs, all in this folder:
  detail_deck.json  public figures taken from Amir's IPO 1405 report (31 offerings of 1405, data to 1405/09/23):
                    offering terms, valuation price, financial statement lines, major holders and performance.
  adj_events.json   corporate events since each offering, from TSETMC's reference prices (adj_build.py, snap_build.py).
  snap.json         price, date, shares, EPS and P/E of one closed TSETMC session for every offering (snap_build.py).
  detail_src.py     offering facts read by hand from each notice or from a page that reprints it (SRC, V, P, CONFLICTS).
Every value carries the id of its source; nothing is computed except unit changes (million rial -> billion rial) and the offering price on
today's shares: the report's «قیمت عرضه» (its field pAdj) is the price of the offering day itself, not adjusted, although its return is.
So perf.pOff = that price, perf.pAdj = pOff x the factors in adj_events.json, and perf.pEq is put on the same shares through retEq.
Usage: python3 detail_build.py ../data
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from detail_src import SRC, V, P as PARTY, CONFLICTS

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'data')
deck = json.load(open(os.path.join(HERE, 'detail_deck.json'), encoding='utf-8'))
SNAP = json.load(open(os.path.join(HERE, 'snap.json'), encoding='utf-8'))      # one closed TSETMC session for every offering (snap_build.py)
ASOF = SNAP['jd']

rows = {}
def put(sym, key, v, sid, force=False):
    if v is None or v == '':
        return
    f = rows.setdefault(sym, {'f': {}})['f']
    if key in f and not force:
        return
    f[key] = {'v': v, 's': sid}

# 1) hand-read notices first: they are the closest to the official text
for book in (PARTY, V):   # the parties were read later, with their own pages; they come first
    for sym, by in book.items():
        for sid, fields in by.items():
            assert sid in SRC, sid
            for k, v in fields.items():
                put(sym, k, v, sid)

# 2) the IPO 1405 report fills what the notices did not give
mb = lambda x: None if x is None else round(x / 1000.0, 3)   # million rial -> billion rial
for sym, d in deck['rows'].items():
    s = 'deck'
    put(sym, 'act', d.get('desc'), s)
    put(sym, 'indDeck', d.get('ind'), s)
    put(sym, 'board', d.get('board'), s)
    put(sym, 'pct', None if d.get('pct') is None else round(d['pct'] / 100.0, 6), s)
    put(sym, 'valP', d.get('valP'), s)
    put(sym, 'adv', d.get('mgr'), s)
    put(sym, 'uw', d.get('uw'), s)
    put(sym, 'mm', d.get('mm'), s)
    put(sym, 'appr', d.get('appr'), s)
    put(sym, 'offerVal', d.get('offerVal'), s)
    put(sym, 'valMc', d.get('valMc'), s)
    put(sym, 'mcIpo', d.get('mcIpo'), s)
    put(sym, 'codes', d.get('codes'), s)
    put(sym, 'peOff', d.get('peOff'), s)
    put(sym, 'capReg', mb(d.get('capReg')), s)
    put(sym, 'fyEnd', d.get('fyEnd'), s)
    put(sym, 'sales', mb(d.get('sales')), s)
    put(sym, 'salesPrev', mb(d.get('salesPrev')), s)
    put(sym, 'gp', mb(d.get('gp')), s)
    put(sym, 'exp', mb(d.get('exp')), s)
    put(sym, 'fcstSales', mb(d.get('fcstSales')), s)
    if d.get('holders'):
        rows[sym]['holders'] = {'v': d['holders'], 's': s, 'note': 'از TSETMC، سهامداران بالای حدود یک درصد'}
    perf = {k: d[k] for k in ('pAdj', 'pEq', 'pNow', 'ret', 'retEq', 'idxRet', 'mdd', 'qDays', 'sess', 'mcNow', 'peNow', 'peInd', 'psNow', 'realShare', 'netReal', 'adj') if k in d}
    if perf:
        perf['asOf'] = deck['asOf']; perf['s'] = 'deck'
        rows[sym]['perf'] = perf

# 3) corporate events: the adjustment factor of each symbol, and the performance prices on today's shares
ADJ = json.load(open(os.path.join(HERE, 'adj_events.json'), encoding='utf-8'))
DECK_G = 20261214   # deck asOf, 1405/09/23
for sym, a in ADJ.items():
    a = dict(a, s='tsehist'); r = rows.setdefault(sym, {'f': {}}); P = r.get('perf')
    if P:
        k = 1.0
        for e in a['ev']:
            if e['d'] <= deck['asOf']: k *= e['r'] / e['p']
        P['pOff'] = P['pAdj']; P['pAdj'] = round(P['pOff'] * k); ret = round((P['pNow'] / (P['pOff'] * k) - 1) * 100, 1)
        if abs(ret - P['ret']) > 0.15:   # the report counted a step that is not an event; listed under CONFLICTS
            assert any(c[0] == sym and c[1] == 'ret' for c in CONFLICTS), (sym, ret, P['ret'])
            P['retDeck'] = P['ret']; P['ret'] = ret
        if P.get('pEq') and P.get('retEq') is not None and a['ev']:
            P['pEq'] = round(P['pOff'] * k * (1 + P['retEq'] / 100))
        if a['ev']:
            P.pop('adj', None)           # the event list replaces the report's one-line note
        if a['toG'] < DECK_G:            # the report's return agrees with these events, so there was none up to its own date
            a.update(to=deck['asOf'], toG=DECK_G, last=P['pNow'])
    a['sh'] = SNAP['rows'][sym].get('sh') or (round(P['mcNow'] * 1e13 / P['pNow']) if P else None)   # to notice a later capital increase
    r['adj'] = a
for sym, s in SNAP['rows'].items():
    if s.get('p'):
        x = {k: s[k] for k in ('p', 'd', 'g', 'sh', 'eps', 'pe') if s.get(k) is not None}
        if s.get('halted'): x['halted'] = True
        rows.setdefault(sym, {'f': {}})['snap'] = x

conf = {}
for sym, key, text in CONFLICTS:
    conf.setdefault(sym, []).append({'k': key, 't': text})

out = {'asOf': ASOF, 'src': SRC, 'rows': rows, 'conf': conf}
os.makedirs(OUT, exist_ok=True)
with open(os.path.join(OUT, 'ipo-detail.json'), 'w', encoding='utf-8') as fh:
    json.dump(out, fh, ensure_ascii=False, indent=0)
with open(os.path.join(OUT, 'ipo-detail.js'), 'w', encoding='utf-8') as fh:
    fh.write('/* built by source/detail_build.py — full record of each IPO, every value with its source id */\nwindow.IPO_DETAIL=' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
# 4) the daily path of each offering, on its own offering price: 1 = the offering price
base = {r['sym']: r for r in json.load(open(os.path.join(OUT, 'ipo-data.json'), encoding='utf-8'))['rows']}
PATH = json.load(open(os.path.join(HERE, 'path.json'), encoding='utf-8'))
for sym, s in PATH['p'].items():
    c0 = ADJ[sym]['c0']; b = (rows[sym].get('perf') or {}).get('pOff') or base[sym].get('pf') or (rows[sym]['f'].get('pf') or {}).get('v') or c0
    PATH['p'][sym] = [[g, round(m * c0 / b, 4)] for g, m in s]
with open(os.path.join(OUT, 'ipo-path.js'), 'w', encoding='utf-8') as fh:
    fh.write('/* built by source/detail_build.py: closes since each offering ÷ offering price on the same shares (TSETMC), and the total index */\nwindow.IPO_PATH=' + json.dumps(PATH, ensure_ascii=False, separators=(',', ':')) + ';\n')
n = len(rows); nf = sum(len(r['f']) for r in rows.values())
print('ipo-detail: %d symbols, %d sourced fields, %d with performance, %d with holders, %d conflicts' % (
    n, nf, sum(1 for r in rows.values() if 'perf' in r), sum(1 for r in rows.values() if 'holders' in r), len(CONFLICTS)))
