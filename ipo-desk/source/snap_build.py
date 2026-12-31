# -*- coding: utf-8 -*-
"""One closed TSETMC session for every offering, and the daily path since each offering.

Inputs
  - the daily TSETMC history the repo publishes (read by adj_build.load_history)
  - one relay file of Altis (release altis-relay, relay-<session>-*.json.gz): TSETMC's own answers, read in Iran. It carries the last daily
    rows of every share (with the reference price) and the market watch of the closed session. Where both have a day, the relay's row wins:
    the repo's last day was read while the market was open.
Outputs, in source/
  adj_events.json   the corporate events since each offering (same layout as adj_build.py), now up to the relay's session
  snap.json         price, date, number of shares, EPS, P/E of that session; a halted symbol keeps its own last session
  path.json         growth since the offering, day by day: close / (offering price x factors up to that day). 1 = the offering price
Usage, from the repo root: python3 ipo-desk/source/snap_build.py . ipo-desk <relay.json.gz>
"""
import gzip, json, os, sys
import adj_build as AB

ROOT, APP, RELAY = sys.argv[1:4]
nz = lambda s: str(s or '').replace('ي', 'ی').replace('ك', 'ک').replace('\u200c', '').replace(' ', '').strip()
rows = json.load(open(os.path.join(APP, 'data', 'ipo-data.json'), encoding='utf-8'))['rows']
R = json.load(gzip.open(RELAY))
SES = R['session']
watch = {}
for x in R['live']['mw']['marketwatch']:
    watch.setdefault(nz(x['lva']), x)
allj = json.load(open(os.path.join(ROOT, 'market', 'data', 'all.json'), encoding='utf-8'))
codes = {nz(dict(zip(allj['k'], r))['s']): str(dict(zip(allj['k'], r))['ins']) for r in allj['r']}
hist0 = AB.load_history(ROOT)
hist = {}
for k, v in hist0.items():
    hist.setdefault(nz(k), {}).update(v)
idx = dict((a, b) for a, b in R['index'])
ov = R['live']['o1']['marketOverview']
assert ov['marketActivityDEven'] == SES
idx[SES] = ov['indexLastValue']
idays = sorted(idx)

adj, snap, path = {}, {}, {}
det = json.load(open(os.path.join(APP, 'data', 'ipo-detail.json'), encoding='utf-8'))['rows']
for r in rows:
    s = r['sym']; k = nz(s); H = dict(hist.get(k, {})); w = watch.get(k); ins = str(w['insCode']) if w else codes.get(k)
    for x in R['px'].get(ins, []):
        y = dict(zip(R['k'], x)); H[y['date']] = y
    if w and w['ztt'] and w['pcl']:
        H[SES] = {'date': SES, 'close': w['pcl'], 'yclose': w['py'], 'trades': w['ztt']}
    H = {d: x for d, x in H.items() if d <= SES}
    sn = {'ins': ins}
    if w:
        eps = w.get('eps'); sn.update(sh=w['ztd'], eps=eps, pe=round(w['pcl'] / eps, 2) if eps and eps > 0 else None)
    a = AB.events(H, r['d'])
    if a:
        adj[s] = a; sn.update(p=a['last'], d=a['to'], g=a['toG'], halted=a['toG'] < SES)
        path[s] = AB.growth(H, r['d'], a['ev'])
    elif w:                                   # no history from the offering day: the session's price only
        sn.update(p=w['pcl'], d=AB.jal(SES), g=SES, halted=False)
    if not sn.get('sh'):                      # a halted symbol is not in the watch: the total number of shares its offering notice gives
        t0 = det.get(s, {}).get('f', {}).get('shTot', {}).get('v') or (None if r.get('totD') else r.get('tot'))
        if t0: sn['sh'] = int(t0)
    snap[s] = sn
    g0 = [d for d in idays if AB.jal(d) <= r['d']][-1]
    sn['ix0'] = idx[g0]
path = {'idx': [[d, idx[d]] for d in idays if d >= 20250320], 'p': path}      # the total index from 1404/01 on, for the comparison
out = {'session': SES, 'jd': AB.jal(SES), 'src': 'TSETMC', 'index': idx[SES], 'rows': snap}
for name, o in (('adj_events', adj), ('snap', out), ('path', path)):
    json.dump(o, open(os.path.join(APP, 'source', name + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':') if name == 'path' else (',', ': '), indent=None if name == 'path' else 0)
print('session', SES, AB.jal(SES), '|', len(adj), 'with history,', sum(1 for x in adj.values() if x['ev']), 'with events')
print('halted:', ', '.join('%s (%s)' % (s, x['d']) for s, x in snap.items() if x.get('halted')))
print('no price:', ', '.join(s for s, x in snap.items() if not x.get('p')), '| no history:', ', '.join(s for s in snap if s not in adj))
