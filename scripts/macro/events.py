"""Altis Macro · the event map: tests every line against past prices and says which events hold today. Writes macro/data/events.json (percentages and dates only).

    python scripts/macro/events.py [OUT.json] [--no-news]

The rules below were fixed before any result was seen and are not tuned.
Event day: the first session a condition holds; the next one counts only after the outcome window. Outcome: the asset's change over the window.
Usual: the same change over every window of the sample. p: share of 4,000 circular shifts of the event dates whose middle change is at least as far
in the expected direction. Confidence: 3 = p<0.05 after Holm over all pairs, 10 events or more, on the expected side in both halves; 2 = p<0.10 and 8
events or more; 1 = expected side only; 0 = the data do not show it (events moved the expected way no more often than usual, or by no more than usual).
Prices come from the repository's own files (TGJU, TSETMC, ECB, US Treasury, Coin Metrics). Dates of political events: timing/PROTOCOL.md."""
import concurrent.futures as cf, datetime, json, os, re, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..'); sys.path.insert(0, HERE)
OUT = next((a for a in sys.argv[1:] if not a.startswith('--')), os.path.join(ROOT, 'macro', 'data', 'events.json'))
NEWS = '--no-news' not in sys.argv; sys.argv = sys.argv[:1]
from collect import jdate, nowruz
import news
TENSION = ['2012-07-01', '2018-05-08', '2018-11-05', '2020-01-03', '2025-06-13', '2025-09-28', '2026-02-28']; EASING = ['2013-11-24', '2015-07-14', '2016-01-16']
COIN_G18 = 8.133 * .900 / .750             # an Emami coin in grams of 18-carat gold


def J(p): return json.load(open(os.path.join(ROOT, p), encoding='utf8'))
def day(n): n = int(n); return datetime.date(n // 10000, n // 100 % 100, n % 100).toordinal()


def series(rows, clean=True):
    """rows [(yyyymmdd, price)] -> (day numbers, prices); a quote carried forward for 5 rows or more keeps only its first row"""
    m = {day(d): float(v) for d, v in rows if v and v > 0}; d = np.array(sorted(m)); v = np.array([m[x] for x in d]); keep = np.ones(len(v), bool); i = 0
    while clean and i < len(v):
        j = i + 1
        while j < len(v) and abs(v[j] / v[i] - 1) <= .001: j += 1
        if j - i >= 5: keep[i + 1:j] = False; i = j
        else: i += 1
    return d[keep], v[keep]


def load():
    r = J('market/data/engine/ref.json')['series']; g = J('hub/data/tgju.json')['stores']['hub.sigglobal.v1']['data']; o = J('timing/data/global_open.json')['series']; b = J('market/data/engine/crypto-hist.json')['series']['btc']
    S = {k: series(r[q]) for k, q in (('usd', 'usd'), ('gold18', 'gold18'), ('coin', 'g:sekee'), ('tse', 'tedpix'), ('xau', 'g:ons'))}; S['brent'] = series([(x['date'], x['close']) for x in g['brent']])
    a = datetime.date.fromisoformat(str(b['from'])[:10] if '-' in str(b['from']) else '%s-%s-%s' % (str(b['from'])[:4], str(b['from'])[4:6], str(b['from'])[6:])); h = [(int((a + datetime.timedelta(days=i)).strftime('%Y%m%d')), v) for i, v in enumerate(b['c']) if v]
    S['btc'] = series(h + [(x['date'], x['close']) for x in g['btc'] if int(x['date']) > h[-1][0]])
    for k in ('dxy', 'ust2'): S[k] = series(o[k], False)
    return S


def change(v, h): r = np.full(len(v), np.nan); r[h:] = np.log(v[h:] / v[:-h]); return r
def first(cond, gap):
    o = []; last = -10 ** 9
    for i in np.where(cond)[0]:
        if i - last >= gap: o.append(i); last = i
    return np.array(o, int)


def inflation():
    """Whole-country monthly inflation of the Statistical Centre from the page's own series."""
    t = open(os.path.join(ROOT, 'macro', 'data.js'), encoding='utf8').read(); ix = dict(map(tuple, json.loads(t[t.index('{'):t.rindex('}') + 1])['series']['ir_sci_idx']['data']))
    try: Y = json.load(open(os.path.join(ROOT, 'macro', 'data', 'latest.json'), encoding='utf8'))['pts'].get('ir_sci_yoy', {})
    except (OSError, ValueError, KeyError): Y = {}
    for p in sorted(Y):          # months newer than the page: last year's level times the published yearly rate
        q = '%d%s' % (int(p[:4]) - 1, p[4:])
        if p > max(ix) and q in ix: ix[p] = ix[q] * (1 + Y[p] / 100)
    k = sorted(ix); return {b: (ix[b] / ix[a] - 1) * 100 for a, b in zip(k, k[1:])}


def tests(S):
    rng = np.random.default_rng(1405); T = []
    def test(ev, a, ds, h, sign, back=0, tag=''):
        d, v = S[a]; ds = [x for x in ds if d[0] < x <= d[-1]]; i = np.array([np.searchsorted(d, x, 'right') - 1 for x in ds], int) - back; f = np.full(len(v), np.nan); f[:-h] = np.log(v[h:] / v[:-h])
        i = i[(i >= 0) & (i + h < len(v))]; y = f[i]; n = len(y); base = f[:-h]; L = len(base)
        if n < 2: return
        m = float(np.median(y)); mb = float(np.median(base)); z = np.median(base[(i[None, :] + rng.integers(20, L - 20, 4000)[:, None]) % L], 1); p = (int((z * sign >= m * sign).sum()) + 1) / 4001; H = n // 2; pc = lambda x: round((float(np.exp(x)) - 1) * 100, 1)
        T.append(dict(ev=ev, a=a, tag=tag, n=n, k=int((np.sign(y) == sign).sum()), usual_hit=round(float((np.sign(base) == sign).mean()), 3), med=pc(m), usual=pc(mb), lo=pc(np.quantile(y, .25)), hi=pc(np.quantile(y, .75)), p=round(p, 4), half=bool(n >= 6 and all((np.median(q) - mb) * sign > 0 for q in (y[:H], y[H:]))), sign=sign, h=h, aft=not back, frm=datetime.date.fromordinal(int(d[i[0] + back])).isoformat(), to=datetime.date.fromordinal(int(d[i[-1] + back])).isoformat()))
    def jump(k, w, thr, gap, up):
        c = change(S[k][1], w); x = np.log(1 + thr); return S[k][0][first(np.nan_to_num(c) >= x if up else np.nan_to_num(c) <= x, gap)]
    for nm, thr, up, sg in (('usd_up', .10, True, 1), ('usd_down', -.07, False, -1)):
        d = jump('usd', 20, thr, 60, up); test(nm, 'gold18', d, 20, sg, 20); test(nm, 'coin', d, 20, sg, 20); test(nm, 'tse', d, 20, sg, 20, 'same'); test(nm, 'tse', d, 60, sg, 0, 'after'); test(nm, 'usd', d, 60, sg, 0, 'after')
    mm = inflation(); K = sorted(mm); ds = []; last = -9
    for i in range(12, len(K)):
        if mm[K[i]] - np.mean([mm[q] for q in K[i - 12:i]]) >= 1 and K[i] >= '1390-06' and i - last >= 3: y, m = int(K[i][:4]), int(K[i][5:]); ds.append(nowruz(y).toordinal() + (m * 31 if m <= 6 else 186 + (m - 6) * 30)); last = i
    for a in ('usd', 'gold18', 'tse'): test('cpi_high', a, ds, 60, 1)
    for nm, D, sg in (('tension', TENSION, 1), ('easing', EASING, -1)):
        d = [datetime.date.fromisoformat(x).toordinal() - 1 for x in D]
        for a, s in (('usd', sg), ('gold18', sg), ('tse', -sg), ('brent', sg)): test(nm, a, d, 20, s)
    v = S['ust2'][1]; r = np.zeros(len(v)); r[20:] = v[20:] - v[:-20]
    for nm, c, sg in (('fed_up', r >= .35, 1), ('fed_down', r <= -.35, -1)):
        for a in ('xau', 'btc', 'brent'): test(nm, a, S['ust2'][0][first(c, 40)], 20, -sg, 20)
    for nm, thr, up, sg in (('dxy_up', .03, True, 1), ('dxy_down', -.03, False, -1)):
        for a in ('xau', 'brent', 'btc'): test(nm, a, jump('dxy', 20, thr, 40, up), 20, -sg, 20)
    for nm, thr, up, sg in (('oil_up', .20, True, 1), ('oil_down', -.20, False, -1)): d = jump('brent', 60, thr, 60, up); test(nm, 'tse', d, 60, sg); test(nm, 'usd', d, 60, -sg)
    for nm, thr, up, sg in (('xau_up', .06, True, 1), ('xau_down', -.06, False, -1)): d = jump('xau', 20, thr, 40, up); test(nm, 'gold18', d, 20, sg, 20); test(nm, 'coin', d, 20, sg, 20); test(nm, 'tse', d, 60, sg)
    D, pr, hi = premium(S); S['coin_vs_gold'] = (D, pr); test('coin_premium', 'coin_vs_gold', D[first(pr >= hi, 60)], 60, -1)
    run = 0
    for i, x in enumerate(sorted(T, key=lambda x: x['p'])): run = max(run, min(1, x['p'] * (len(T) - i))); x['holm'] = round(run, 4)
    for x in T: good = x['k'] / x['n'] > max(.5, x['usual_hit'] + .05) and x['med'] * x['sign'] > 0 and (x['med'] - x['usual']) * x['sign'] > 0; x['conf'] = 0 if not good else 3 if x['holm'] < .05 and x['n'] >= 10 and x['half'] else 2 if x['p'] < .10 and x['n'] >= 8 else 1
    return T


def premium(S):
    """Coin price over the price of its gold, and the level that only a tenth of the last 500 sessions passed."""
    c, g = dict(zip(*S['coin'])), dict(zip(*S['gold18'])); D = np.array(sorted(set(c) & set(g))); p = np.array([c[x] / (g[x] * COIN_G18) for x in D]); hi = np.array([np.quantile(p[max(0, i - 499):i + 1], .9) if i >= 249 else np.inf for i in range(len(p))]); return D, p, hi


def now(S):
    """Where each measured condition stands today: value, limit, date, and since when it has held."""
    R = {}; iso = lambda n: datetime.date.fromordinal(int(n)).isoformat()
    def put(k, d, x, lim, up, u):
        on = x >= lim if up else x <= lim; s = None
        if on[-1]:
            j = len(on) - 1
            while j > 0 and on[j - 1]: j -= 1
            s = iso(d[j])
        R[k] = dict(on=bool(on[-1]), v=round(float(x[-1]), 2), lim=round(float(lim if np.isscalar(lim) else lim[-1]), 2), at=iso(d[-1]), since=s, u=u)
    pc = lambda k, w: (np.exp(np.nan_to_num(change(S[k][1], w))) - 1) * 100
    for k, a, w, up, dn in (('usd', 'usd', 20, 10, -7), ('xau', 'xau', 20, 6, -6), ('dxy', 'dxy', 20, 3, -3), ('oil', 'brent', 60, 20, -20)): x = pc(a, w); put(k + '_up', S[a][0], x, up, True, 'pct'); put(k + '_down', S[a][0], x, dn, False, 'pct')
    v = S['ust2'][1]; r = np.zeros(len(v)); r[20:] = v[20:] - v[:-20]; put('fed_up', S['ust2'][0], r, .35, True, 'pp'); put('fed_down', S['ust2'][0], r, -.35, False, 'pp')
    D, p, hi = premium(S); put('coin_premium', D, (p - 1) * 100, (hi - 1) * 100, True, 'pct'); return R


def level(S, k):
    """The newest close against the mean of each of the last three full months (percent only): the page's stock estimate starts from a month's mean."""
    d, v = S[k]; m = {}
    for a, x in zip(d, v): m.setdefault(jdate(datetime.date.fromordinal(int(a)).isoformat())[:7], []).append(x)
    P = sorted(m)[-4:-1]; return dict(at=datetime.date.fromordinal(int(d[-1])).isoformat(), m={p: round((float(v[-1]) / float(np.mean(m[p])) - 1) * 100, 1) for p in P})


# headlines on war, sanctions and talks. The page shows them with outlet and date and does not judge them.
FEEDS = news.FEEDS + [('ایسنا', 'https://www.isna.ir/rss'), ('ایرنا', 'https://www.irna.ir/rss'), ('مهر', 'https://www.mehrnews.com/rss'), ('خبرآنلاین', 'https://www.khabaronline.ir/rss')]
SUBJ = re.compile('ایران|تهران|هرمز|عراقچی|بقائی|برجام|هسته ?ای')
TOPIC = {'tension': re.compile('تحریم ?(?:های|ها)? ?(?:تازه|جدید|علیه|نفتی)|تحریم کرد|اسنپ ?بک|حمله|موشک|پهپاد|محاصره|درگیری|آتش بس .{0,20}(?:نقض|شکست)|(?:بستن|بسته شدن|انسداد|مسدود).{0,15}هرمز|هرمز (?:بسته|مسدود|باز نمی)|تهدید نظامی'), 'easing': re.compile('مذاکر|توافق (?!نامه همکاری)|رفع تحریم|لغو تحریم|آتش بس|گفت ?و ?گو(?:های|ی)? .{0,25}(?:آمریکا|هسته|عمان|ژنو|وین)')}
AWAY = re.compile('(?:حمله|درگیری|جنگ|تحریم).{0,25}?(?:به|در|با|علیه) (?:کوبا|اوکراین|روسیه|لبنان|غزه|سوریه|یمن|عراق|ونزوئلا|افغانستان|پاکستان)')          # another country's war
NOTALK = re.compile('غیر ?قابل ?مذاکره|قابل مذاکره (?:نیست|نمی)|مذاکره (?:نمی ?کنیم|نخواهیم کرد|نداریم)|(?:بن ?بست|شکست|توقف|لغو|پایان) (?:مذاکر|توافق|آتش بس)')      # the word is there, the thaw is not
NOT = re.compile('فوتبال|لیگ|تیم ملی|ورزش|سینما|فیلم|قیمت خودرو|سالگرد|تاریخ|کتاب|یادبود')


def topic(n):
    """Which of the two political topics a headline is about, or None."""
    return 'easing' if TOPIC['easing'].search(n) and not NOTALK.search(n) else 'tension' if TOPIC['tension'].search(n) and not AWAY.search(n) else None


def headlines():
    """Up to three fresh headlines (72 hours) for each topic, when at least two outlets carry the topic."""
    import email.utils; from collect import get, norm
    now_ = datetime.datetime.now(datetime.timezone.utc); H = {k: {} for k in TOPIC}; ok = 0
    def one(j):
        try: return j[0], re.findall(r'(?is)<item\b.*?</item>', get(j[1], tries=2, wait=25))
        except Exception: return j[0], None
    with cf.ThreadPoolExecutor(8) as ex:
        for o, L in ex.map(one, FEEDS):
            ok += L is not None
            for x in L or []:
                tx = lambda t: re.sub(r'<!\[CDATA\[|\]\]>|<[^>]+>', '', (re.search(r'(?is)<%s>(.*?)</%s>' % (t, t), x) or [0, ''])[1]).strip(); t, u = re.sub(r'\s+', ' ', __import__('html').unescape(tx('title'))), tx('link'); n = norm(t)
                try: d = email.utils.parsedate_to_datetime(tx('pubDate')); d = d if d.tzinfo else d.replace(tzinfo=datetime.timezone.utc)
                except (TypeError, ValueError): continue
                if not u.startswith('https://') or len(t) > 160 or not (0 <= (now_ - d).total_seconds() < 72 * 3600) or not SUBJ.search(n) or NOT.search(n): continue
                k = topic(n)
                if k: H[k].setdefault(o, []).append((d.isoformat(), t, u))
    if ok < 3: raise ValueError('only %d feeds answered' % ok)
    out = {}
    for k, m in H.items():
        a = sorted(((max(v)[0], o, max(v)[1], max(v)[2]) for o, v in m.items()), reverse=True); out[k] = dict(outlets=len(m), items=[dict(t=t, o=o, u=u, d=d[:10]) for d, o, t, u in a[:3]] if len(m) >= 2 else [])
    return out


def main():
    S = load(); T = tests(S); R = now(S); at = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'); old = {}
    try: old = json.load(open(OUT, encoding='utf8'))
    except (OSError, ValueError): pass
    o = dict(v=1, at=at, to=max(x['at'] for x in R.values()), tests=T, now=R, lvl=dict(tse=level(S, 'tse')), news=old.get('news'), news_at=old.get('news_at'))
    if NEWS:
        try: o['news'] = headlines(); o['news_at'] = at
        except Exception as e: print('::warning::headlines kept from', old.get('news_at'), e)
    json.dump(o, open(OUT, 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':')); print('events:', len(T), 'pairs;', {c: sum(x['conf'] == c for x in T) for c in range(4)}, '| on now:', [k for k, x in R.items() if x['on']], '| headlines:', {k: v['outlets'] for k, v in (o['news'] or {}).items()})


if __name__ == '__main__': main()
