"""lockrisk.py: can the money of a buy get stuck? (docs/LOCK_RISK.md). Library of the test (locktest.py) and of the daily step (lockday.py), so that what
was tested is what runs. Every value at session t uses nothing later than the evening of t."""
import datetime as dt, numpy as np
WIN, UP, DOWN, OLD, DAYS = 15, 0.5, 0.3, 45, 2      # the exchange's rule: +50% / -30% within 15 sessions; an invitation older than 45 days is void
SQ5, SQ1 = 0.12, 0.06                               # the desk's own sell-queue warning (deskbuild.py)


def norm(s): return ' '.join(str(s).replace('ي', 'ی').replace('ك', 'ک').replace('\u200c', ' ').split())


def fills(Z, S):
    """(noBuy, noSell): a full one-price queue, or a closing (volume-weighted) price at the day's limit: nobody can count on a fill at that close."""
    n = len(S['UQ']); tr = np.isfinite(Z['ret'][:n].astype(float)); c, hi, lo = (Z[k][:n].astype(float) for k in ('close', 'hi', 'lo')); r = Z['ret'][:n].astype(float)
    with np.errstate(all='ignore'):
        up = tr & (r >= S['limU'] - 0.003) & (c >= hi * 0.999); dn = tr & (r <= -S['limD'] + 0.003) & (c <= lo * 1.001)
    return S['UQ'] | np.nan_to_num(up).astype(bool), S['DQ'] | np.nan_to_num(dn).astype(bool)


def strict(Z, S):
    """The scores with the queues a trade is settled by (docs/LOCK_RISK.md, part A) in place of the model's own label of a full one-price queue. Only for measuring trades."""
    S = {k: S[k] for k in (S.files if hasattr(S, 'files') else S)}; S['UQ'], S['DQ'] = fills(Z, S); return S


def sessions(tr):
    """Sessions of the share market: a day on which only a few funds traded is not one."""
    c = tr.sum(1); return np.array([c[t] >= max(20, np.median(c[max(0, t - 250):t + 1]) / 3) for t in range(len(c))])


def rise(TR, tr, mk):
    """base[t, k-1] rows for k = 1..3: the rise of the close needed at session t+k stays below 50% only while TR[t+k] <= 1.5 * TR[base]. Returns, per session of the
    market, the index of the row the window of session t+k starts from (the close 15 sessions earlier, or the first close after the symbol's last halt)."""
    days = np.where(mk)[0]; T, N = tr.shape; pos = np.full(T, -1); pos[days] = np.arange(len(days)); first = np.full((T, N), -1, np.int32); cur = np.full(N, -1, np.int64)
    for t in days:
        cur = np.where(tr[t], np.where(cur < 0, t, cur), -1); first[t] = cur
    return days, pos, first


def r50(TR, tr, mk, limU, limD, k=DAYS):
    """(up, down, gain): would k closes in a row at the limit bring the exchange's halt? gain: the rise so far within the window that ends at t."""
    days, pos, first = rise(TR, tr, mk); T, N = tr.shape; up = np.zeros((T, N), bool); dn = np.zeros((T, N), bool); g = np.full((T, N), np.nan); ix = np.arange(N)
    L = np.where(np.isfinite(limU) & (limU > 0), limU, 0.03); M = np.where(np.isfinite(limD) & (limD > 0), limD, 0.03)
    for t in days:
        a = first[t]; ok = a >= 0
        if not ok.any(): continue
        for i in range(0, k + 1):
            s = pos[t] + i - WIN; b = np.maximum(a, days[max(s, 0)]); b = np.where(ok, np.minimum(b, t), t); x = TR[t] / TR[b, ix]
            if i == 0: g[t] = np.where(ok, x - 1, np.nan)
            else: up[t] |= ok & (x * (1 + L[t]) ** i > 1 + UP); dn[t] |= ok & (x * (1 - M[t]) ** i < 1 - DOWN)
    return up, dn, g


def day(s): y, m, d = (int(x) for x in s[:10].split('/')); return y, m, d


def j2g(jy, jm, jd):
    jy += 1595; days = -355668 + 365 * jy + jy // 33 * 8 + (jy % 33 + 3) // 4 + jd + ((jm - 1) * 31 if jm < 7 else (jm - 7) * 30 + 186); gy = 400 * (days // 146097); days %= 146097
    if days > 36524:
        days -= 1; gy += 100 * (days // 36524); days %= 36524
        if days >= 365: days += 1
    gy += 4 * (days // 1461); days %= 1461
    if days > 365: gy += (days - 1) // 365; days = (days - 1) % 365
    return dt.date(gy, 1, 1) + dt.timedelta(days)


def meetings(rows, dates, sym, old=OLD, until='13:00'):
    """Open invitations: (flag[t, j], days since the invitation, 'e' for an extraordinary assembly). A letter counts from the session on whose day it was out before
    `until` (the list is built then); it is closed by published decisions, a withdrawal, or age."""
    T, N = len(dates), len(sym); f = np.zeros((T, N), bool); kind = np.full((T, N), '', 'U1'); by = {}
    D = [dt.date(int(x) // 10000, int(x) // 100 % 100, int(x) % 100) for x in dates]; o = np.array([x.toordinal() for x in D]); names = {}
    for j, s in enumerate(sym): names.setdefault(norm(s), []).append(j)
    for s, k, at, _ in rows:
        if k in 'iexd' and norm(s) in names: g = j2g(*day(at)).toordinal() + (0 if at[11:16] < until else 1); by.setdefault(norm(s), []).append((g, k))
    for s, L in by.items():
        op = None
        ev = sorted(L, key=lambda x: x[0])
        for i, (g, k) in enumerate(ev):
            nxt = ev[i + 1][0] if i + 1 < len(ev) else 10 ** 9
            if k in 'ie': op = (g, k)
            else: op = None
            if op:
                a, b = np.searchsorted(o, g), np.searchsorted(o, min(nxt, op[0] + old + 1))
                for j in names[s]: f[a:b, j] = True; kind[a:b, j] = op[1]
    return f, kind


WORDS = ('BUY', 'SELL', 'buy', 'sell', 'none')


def words(u, v):
    """The likely queue within 5 sessions, from the odds of a buy queue (u) and a sell queue (v): capitals = likely, small = the likelier side if there is one at all."""
    u, v = np.nan_to_num(np.asarray(u, float)), np.nan_to_num(np.asarray(v, float))
    return np.select([(u >= .5) & (u >= v), v >= .5, (u >= .1) & (u >= 2 * v), (v >= .1) & (v >= 2 * u)], WORDS[:4], 'none')
