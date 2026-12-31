"""entrywin.py: for how many sessions after the signal can a BQ10 buy still be entered? The plan (docs/ENTRY_WINDOW.md) was fixed before
the first result. Reads the panel, scores and calibrated odds the desk itself uses; changes nothing in them.
Result of 2026-12-26 (panel through 2026-12-21): no window beyond the present one session passes; market/data/engine/entry-window.json.
Usage: python3 -I entrywin.py panel.npz scores.npz calib.npz out-full.json [out-summary.json]"""
import sys, json, numpy as np
H, COST, ENTRY, HI, DMAX, BLOCK, REPS, ALPHA = 10, 0.0125, 0.2, 0.3, 10, 20, 4000, 0.05
ERAS = (('pre', 20100101, 20210321), ('y1400', 20210321, 99999999), ('m12', None, 99999999))
BANDS = ('hi', 'lo'); EXITS = ('A', 'B'); LIMITS = ('none', 'top', 'range', 'close'); SETS = ('dropped', 'all')


def next_exit(tr, DQ):
    """nxt[k, j]: the first session >= k at which j trades and is not a full sell queue (the last session if none), as in deskbuild.py."""
    T, N = tr.shape; o = np.empty((T, N), np.int32); o[T - 1] = T - 1
    for k in range(T - 2, -1, -1): o[k] = np.where(tr[k] & ~DQ[k], k, o[k + 1])
    return o


def per_day(P, tr, UQ, DQ, TR, liq, limU, delays):
    """{(set, band, exit, limit, d): (net, excess, n)}: per-signal-day means over sessions t (NaN = no trade), and filled counts."""
    T, N = tr.shape; nxt = next_exit(tr, DQ); sig = np.isfinite(P) & (P >= ENTRY) & liq; ix = np.arange(N)
    # sessions since the name's last signal, looking back from the close of t (0 = signal today); > DMAX+H = none lately
    c = np.cumsum(sig, 0)
    recent = (c - np.vstack([np.zeros((H, N), int), c[:-H]])) > 0
    out = {}
    for d in delays:
        for ex in EXITS:
            net = np.full((T, N), np.nan); bench = np.full(T, np.nan)
            for t in range(260, T - 1):
                e = t + d; k = t + 1 + H if ex == 'A' else e + H
                if k > T - 1: break
                ok = tr[e] & ~UQ[e]; r = TR[nxt[k], ix] / TR[e] - 1 - COST
                net[t] = np.where(sig[t] & ok, r, np.nan)
                b = ok & liq[e - 1] & ~recent[e - 1]
                if b.sum() >= 20: bench[t] = r[b].mean()
            mv = np.full((T, N), np.nan); mv[:T - d] = TR[d:] / TR[:T - d] - 1; lim = np.where(np.isfinite(limU), limU, 0.05)
            again = np.zeros((T, N), bool)
            for i in range(1, d): again[:T - i] |= sig[i:]
            for li in LIMITS:
                tol = 1e-9; pl = {'none': np.ones((T, N), bool), 'top': mv <= lim + tol, 'range': np.abs(mv) <= lim + tol, 'close': mv <= tol}[li]
                for se in SETS:
                    for ba in BANDS:
                        m = np.isfinite(net) & pl & ((P >= HI) if ba == 'hi' else (P < HI)) & (~again if se == 'dropped' else True)
                        n = m.sum(1); a = np.where(n > 0, np.where(m, net, 0).sum(1) / np.maximum(n, 1), np.nan)
                        out[se, ba, ex, li, d] = (a, a - bench, n, net[m], np.where(m)[0])
    return out


def boot_t(X, reps=REPS, block=BLOCK, seed=17):
    """Joint block bootstrap of the means of the columns of X (rows = sessions, NaN = no trade). Returns mean, sd and the centred studentised draws."""
    n, K = X.shape; F = np.isfinite(X); V = np.where(F, X, 0.0)
    cv = np.vstack([np.zeros(K), np.cumsum(V, 0)]); cf = np.vstack([np.zeros(K), np.cumsum(F, 0)])
    starts = np.arange(n - block + 1); bv = cv[starts + block] - cv[starts]; bf = cf[starts + block] - cf[starts]
    rng = np.random.default_rng(seed); nb = int(np.ceil(n / block)); m = V.sum(0) / np.maximum(F.sum(0), 1); D = np.empty((reps, K))
    for i in range(reps):
        s = rng.integers(0, len(starts), nb); D[i] = bv[s].sum(0) / np.maximum(bf[s].sum(0), 1)
    sd = D.std(0); return m, sd, (D - D.mean(0)) / np.where(sd > 0, sd, np.inf)


def LR():
    import os, importlib.util as u   # by path: this folder holds a queue.py
    s = u.spec_from_file_location('lockrisk', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lockrisk.py')); m = u.module_from_spec(s); s.loader.exec_module(m); return m


def run(panel, scores, calib, delays=tuple(range(1, DMAX + 1))):
    Z = np.load(panel, allow_pickle=True); S = LR().strict(Z, np.load(scores)); C = np.load(calib); d = Z['dates']; ret = Z['ret'].astype(float); tr = np.isfinite(ret)
    TR = np.cumprod(1 + np.nan_to_num(ret), 0); last = int(d[-1]); m12 = last - 10000
    R = per_day(C['cup5'], tr, S['UQ'], S['DQ'], TR, S['liq'], S['limU'].astype(float), delays)
    eras = [(n, lo if lo else m12, hi) for n, lo, hi in ERAS]; rows = []; keys = list(R)
    y = d >= 20210321; late = [k for k in keys if k[4] > 1]
    X = np.column_stack([R[k][0][y] for k in keys] + [R[k][1][y] for k in keys]); m, sd, B = boot_t(X)
    q = len(keys); fam = np.array([k[4] > 1 for k in keys] * 2); mx = B[:, fam].max(1); t = m / np.where(sd > 0, sd, np.inf)
    p1 = [(1 + (B[:, i] >= t[i]).sum()) / (len(B) + 1) for i in range(2 * q)]
    pf = [(1 + (mx >= t[i]).sum()) / (len(B) + 1) for i in range(2 * q)]
    for i, k in enumerate(keys):
        a, x, n, tn, tt = R[k]; row = dict(set=k[0], band=k[1], exit=k[2], limit=k[3], d=k[4])
        for nm, lo, hi in eras:
            w = (d >= lo) & (d < hi); f = w & np.isfinite(a); u = w[tt]
            row[nm] = dict(days=int(f.sum()), n=int(n[w].sum()), day=float(a[f].mean()) if f.any() else None, exc=float(np.nanmean(x[f])) if f.any() else None,
                           trade=float(tn[u].mean()) if u.any() else None, hit=float((tn[u] > 0).mean()) if u.any() else None, p10=float(np.percentile(tn[u], 10)) if u.any() else None, p90=float(np.percentile(tn[u], 90)) if u.any() else None)
        row.update(p=p1[i], pExc=p1[q + i], pFam=pf[i], pExcFam=pf[q + i])
        row['g1'] = all(row[e]['day'] is not None and row[e]['day'] > 0 and row[e]['trade'] > 0 for e, _, _ in eras)
        one = k[4] == 1; row['g2'] = (p1[i] if one else pf[i]) <= ALPHA; row['g3'] = (p1[q + i] if one else pf[q + i]) <= ALPHA; row['ok'] = row['g1'] and row['g2'] and row['g3']
        rows.append(row)
    by = {(r['set'], r['band'], r['exit'], r['limit'], r['d']): r for r in rows}; win = {}
    for ba in BANDS:
        for ex in EXITS:
            for li in LIMITS:
                n = 1
                while n + 1 in delays and all(by[s, ba, ex, li, n + 1]['ok'] for s in SETS): n += 1
                win[f'{ba}|{ex}|{li}'] = n
    return dict(v=1, asOf=last, H=H, cost=COST, alpha=ALPHA, block=BLOCK, reps=REPS, tests=int(fam.sum()), window=win, rows=rows)


def summary(o, dmax=6):
    """What the page and the bot show: names not listed again, no price limit, a full ten sessions from the late entry (the kindest of the tested exits)."""
    r4 = lambda v: None if v is None else round(float(v), 4); w = min(o['window'].values()); R = []
    for r in o['rows']:
        if r['set'] == 'dropped' and r['limit'] == 'none' and r['exit'] == 'B' and r['d'] <= dmax:
            y, m = r['y1400'], r['m12']
            R.append(dict(band=r['band'], d=r['d'], n=y['n'], net=r4(y['day']), exc=r4(y['exc']), hit=r4(y['hit']), exc12=r4(m['exc']), p=r4(r['pExc'] if r['d'] == 1 else r['pExcFam']), ok=bool(r['ok'])))
    return dict(v=1, asOf=o['asOf'], window=w, tests=o['tests'], cost=o['cost'], alpha=o['alpha'], rows=R)


if __name__ == '__main__':
    o = run(*sys.argv[1:4]); json.dump(o, open(sys.argv[4], 'w'), default=lambda v: v.item()); print(json.dumps(o['window'])); print(o['asOf'], o['tests'])
    if len(sys.argv) > 5: json.dump(summary(o), open(sys.argv[5], 'w'), separators=(',', ':'))
