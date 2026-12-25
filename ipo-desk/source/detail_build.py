# -*- coding: utf-8 -*-
"""Builds data/ipo-detail.js (window.IPO_DETAIL) and data/ipo-detail.json: the full record of each IPO.

Inputs, all in this folder:
  detail_deck.json  public figures taken from Amir's IPO 1405 report (31 offerings of 1405, data to 1405/09/23):
                    offering terms, valuation price, financial statement lines, major holders and performance.
  detail_src.py     offering facts read by hand from each notice or from a page that reprints it (SRC, V, CONFLICTS).
Every value carries the id of its source; nothing is computed except unit changes (million rial -> billion rial).
Usage: python3 detail_build.py ../data
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from detail_src import SRC, V, CONFLICTS

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'data')
deck = json.load(open(os.path.join(HERE, 'detail_deck.json'), encoding='utf-8'))
ASOF = '1405/10/04'

rows = {}
def put(sym, key, v, sid, force=False):
    if v is None or v == '':
        return
    f = rows.setdefault(sym, {'f': {}})['f']
    if key in f and not force:
        return
    f[key] = {'v': v, 's': sid}

# 1) hand-read notices first: they are the closest to the official text
for sym, by in V.items():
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

conf = {}
for sym, key, text in CONFLICTS:
    conf.setdefault(sym, []).append({'k': key, 't': text})

out = {'asOf': ASOF, 'src': SRC, 'rows': rows, 'conf': conf}
os.makedirs(OUT, exist_ok=True)
with open(os.path.join(OUT, 'ipo-detail.json'), 'w', encoding='utf-8') as fh:
    json.dump(out, fh, ensure_ascii=False, indent=0)
with open(os.path.join(OUT, 'ipo-detail.js'), 'w', encoding='utf-8') as fh:
    fh.write('/* built by source/detail_build.py — full record of each IPO, every value with its source id */\nwindow.IPO_DETAIL=' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
n = len(rows); nf = sum(len(r['f']) for r in rows.values())
print('ipo-detail: %d symbols, %d sourced fields, %d with performance, %d with holders, %d conflicts' % (
    n, nf, sum(1 for r in rows.values() if 'perf' in r), sum(1 for r in rows.values() if 'holders' in r), len(CONFLICTS)))
