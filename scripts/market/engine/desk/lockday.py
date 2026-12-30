"""lockday.py: the daily part of docs/LOCK_RISK.md. For every share of the last sessions: is it closed or in a full queue now, how far is it from the exchange's
50% rule, does the desk warn of a sell queue, and which queue is the likelier one, in a word. Percentages and flags only; the one price is the close of the names on the open weekly lists
(px), because a list has a highest price and the page's own prices can be older than the list.
Usage: python3 -I lockday.py panel.npz scores.npz calib.npz lock.json [medium.json]"""
import sys, os, json, datetime as dt, importlib.util as u, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); s_ = u.spec_from_file_location('lockrisk', os.path.join(HERE, 'lockrisk.py')); L = u.module_from_spec(s_); s_.loader.exec_module(L)
K = ('s', 'n', 'gone', 'q', 'run', 'rise', 'near', 'w', 'sq', 'u', 'v'); BACK = 60


def build(Z, S, C, at=None, med=None):
    """Rows by K. n: 1 in the desk's liquid list · gone: sessions without a trade up to the last one (0 = traded) and, in `last`, the day of its last trade · q: 1 / -1 its last close lies at the
    upper / lower limit, run: for how many sessions in a row · rise: the rise within the window of the 50% rule · near: 1 two closes at the upper limit in a row would close the
    symbol, -1 the same for 30% down · w: the word of lockrisk.words · sq: the desk's sell-queue warning · u, v: the odds behind the word"""
    T = len(S['UQ']); d = Z['dates'][:T]; ret = Z['ret'][:T].astype(float); tr = np.isfinite(ret); TR = np.cumprod(1 + np.nan_to_num(ret), 0); mk = L.sessions(tr); t = int(np.where(mk)[0][-1]); days = np.where(mk)[0]
    NB, NS = L.fills(Z, S); up, dn, g = L.r50(TR, tr, mk, S['limU'], S['limD']); f = lambda k: np.nan_to_num(C[k][t].astype(float)); p, v, v1 = f('cup5'), f('cdn5'), f('cdn1'); W = L.words(p, v); rows = []
    lately = tr[days[-BACK:]].sum(0) >= BACK // 3
    def run(A, j):
        n = 0
        for x in days[::-1]:
            if not A[x, j]: break
            n += 1
        return n
    for j in np.where(lately)[0]:
        sym = str(Z['meta'][j, 0]); gone = run(~tr, j); q = 0 if gone else 1 if NB[t, j] else -1 if NS[t, j] else 0
        gl = g[t if not gone else np.where(tr[:, j])[0][-1], j]   # of a closed symbol: the rise when it was closed
        k = np.isfinite(C['cup5'][t, j]) and bool(S['liq'][t, j]); near = 0 if gone else 1 if up[t, j] else -1 if dn[t, j] else 0
        rows.append([sym, int(S['liq'][t, j]), gone, q, run(NB if q > 0 else NS, j) if q else 0, None if not np.isfinite(gl) else round(float(gl), 3), near, str(W[j]) if k else None,
                     int(k and (v[j] >= L.SQ5 or v1[j] >= L.SQ1)), round(float(p[j]), 3) if k else None, round(float(v[j]), 3) if k else None])
    names = {i['s'] for l in (med or {}).get('lists', [])[-2:] for i in l['items']}; px = {}
    for j in np.where(tr[t])[0]:
        if str(Z['meta'][j, 0]) in names and Z['close'][t, j] > 0: px[str(Z['meta'][j, 0])] = int(round(float(Z['close'][t, j])))
    # two instruments can carry one name (an old code beside the one that trades now, 2026-12-30: کاریز, شکبیر): the page knows names only, so the one that traded last stays
    seen = {}
    for r in rows:
        if r[0] not in seen or r[2] < seen[r[0]][2]: seen[r[0]] = r
    rows = list(seen.values()); last = {r[0]: int(d[days[-1 - r[2]]]) for r in rows if r[2]}
    rows.sort(key=lambda r: r[0]); rec = os.path.join(HERE, 'lock-record.json')
    return dict(v=1, asOf=int(d[t]), at=at or dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'), k=list(K), r=rows, last=last, px=px, rec=json.load(open(rec)) if os.path.exists(rec) else None)


if __name__ == '__main__':
    load = lambda f: (lambda a: {k: a[k] for k in a.files})(np.load(f, allow_pickle=True)); J = build(*(load(x) for x in sys.argv[1:4]), med=json.load(open(sys.argv[5])) if len(sys.argv) > 5 and os.path.exists(sys.argv[5]) else None)
    if len(J['r']) < 200: raise SystemExit('fewer than 200 shares: not written')
    json.dump(J, open(sys.argv[4] + '.tmp', 'w'), ensure_ascii=False, separators=(',', ':'), allow_nan=False); os.replace(sys.argv[4] + '.tmp', sys.argv[4])
    c = lambda i, x: sum(r[i] == x for r in J['r']); print(J['asOf'], len(J['r']), 'shares; closed', sum(r[2] > 0 for r in J['r']), 'at the upper limit', c(3, 1), 'lower', c(3, -1), 'near the 50% rule', c(6, 1), c(6, -1), 'sell-queue warning', c(8, 1), {w: c(7, w) for w in L.WORDS})
