"""Altis Macro · cloud collector. Reads official sources with no key and writes macro/data/latest.json for the page.

    python scripts/macro/collect.py [OUT.json] [--check] [--fail=cbi_cpi,pmi]

Rules: a source that fails keeps its earlier values and says so in "src"; a number is taken from an official file only when it agrees with
the totals or growth rates printed beside it; where an official site gives nothing, the figure is taken from the news that quotes it (news.py)
and marked as such in "meta" until the official one can be read; nothing here is estimated. --check tries every reader and keeps nothing;
--fail makes the named sources fail on purpose, to prove the fallback.
"""
import csv, datetime, hashlib, io, json, os, re, sys, time, unicodedata, urllib.parse, urllib.request, zipfile
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..')
ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]; FAIL = set(next((a[7:].split(',') for a in sys.argv if a.startswith('--fail=')), [])); CHECK = '--check' in sys.argv   # --check: forget the newest index first, so the CPI reader proves itself on the live release
OUT = ARGS[0] if ARGS else os.path.join(ROOT, 'macro', 'data', 'latest.json')
MON = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند']
NOW = datetime.datetime.now(datetime.timezone.utc)


def norm(s):
    s = unicodedata.normalize('NFKC', str(s)).replace('ي', 'ی').replace('ى', 'ی').replace('ك', 'ک').replace('\u200c', '')
    return ''.join(str(unicodedata.digit(c)) if c.isdigit() and not c.isascii() else c for c in s)


def get(url, binary=False, tries=3, wait=60):
    last = None
    for n in range(tries):
        if n: time.sleep(6 * n)
        try:
            r = urllib.request.urlopen(urllib.request.Request(urllib.parse.quote(url, safe="%/:=&?~#+!$,;'@()*[]"), headers={'User-Agent': 'Mozilla/5.0 (macro-data)', 'Accept': '*/*'}), timeout=wait)
            b = r.read(); return b if binary else b.decode('utf-8', 'replace')
        except Exception as e: last = e
    raise last


def per(p, i):
    t = int(p[:4]) * 12 + int(p[5:7]) - 1 + i; return '%d-%02d' % (t // 12, t % 12 + 1)


def nowruz(jy):
    """First day of an Iranian year (the arithmetic of the jalaali calendar)."""
    br = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178]; gy = jy + 621; lj = -14; jp = br[0]
    for jm in br[1:]:
        jump = jm - jp
        if jy < jm: break
        lj += jump // 33 * 8 + (jump % 33) // 4; jp = jm
    n = jy - jp; lj += n // 33 * 8 + (n % 33 + 3) // 4
    if jump % 33 == 4 and jump - n == 4: lj += 1
    return datetime.date(gy, 3, 20 + lj - (gy // 4 - (gy // 100 + 1) * 3 // 4 - 150))


def jdate(iso):
    """Gregorian ISO day -> Iranian ISO day."""
    t = datetime.date.fromisoformat(iso[:10]); jy = t.year - 621
    if t < nowruz(jy): jy -= 1
    k = (t - nowruz(jy)).days
    return '%d-%02d-%02d' % ((jy, k // 31 + 1, k % 31 + 1) if k < 186 else (jy, (k - 186) // 30 + 7, (k - 186) % 30 + 1))


def mean_by(rows):
    m = {}
    for k, v in rows: m.setdefault(k, []).append(v)
    return {k: sum(v) / len(v) for k, v in m.items()}


# ---- central bank of Iran ----
def links(html):
    return [(h, norm(re.sub(r'<[^>]+>', ' ', a)).strip()) for h, a in re.findall(r'<a\b[^>]*?href\s*=\s*["\']?([^"\'\s>]+)[^>]*>(.*?)</a>', html, re.S | re.I)]


def cbi(u): return 'https://www.cbi.ir' + u if u.startswith('/') else u


def numbers(t):
    out = set()
    for a, b in re.findall(r'(\d+)(?:\s?[./٫,]\s?(\d+))?', t):
        for i, d in ((a, b), (a[::-1], b), (a[::-1], b[::-1]), (b[::-1], a[::-1]), (b, a)):
            if i: out.add(float(i + '.' + (d or '0')))
    return out


def cpi_index(text, known, step=200, win=900):
    """The newest index in the CPI release. PDF digits can come out reversed, so a number is taken only when it reproduces, to the printed
    decimal, all three growth rates of the same paragraph: on the month, on the year, and the twelve-month average."""
    t = norm(text); last = max(known); nxt = per(last, 1); base = known[last]; ks = [per(nxt, -i) for i in range(1, 24)]
    if any(k not in known for k in ks): return None
    s1 = sum(known[k] for k in ks[:11]); s0 = sum(known[k] for k in ks[11:]); yr = known[per(nxt, -12)]
    for a in range(0, max(1, min(len(t), 6000)), step):
        toks = numbers(t[a:a + win]); near = lambda v: any(abs(z - abs(v)) < 1e-6 for z in toks)
        good = [x for x in toks if base * .9 < x < base * 1.6 and near(round((x / base - 1) * 100, 1)) and near(round((x / yr - 1) * 100, 1)) and near(round(((s1 + x) / s0 - 1) * 100, 1))]
        if len(good) == 1: return nxt, good[0]
    return None


def src_cpi(known):
    from pypdf import PdfReader
    raw = get(cbi('/simplelist/1611.aspx')); top = links(raw); years = sorted((int(a), h) for h, a in top if re.fullmatch(r'14\d\d', a) and 'simplelist' in h)
    nxt = per(max(known), 1); out = {}
    if CHECK: print('  years', years[-3:], [raw[max(0, m.start() - 160):m.end() + 60] for m in re.finditer(r'35118|>\s*(?:1405|۱۴۰۵)\s*<', raw)][:3], len(raw))
    for y, h in years[-2:]:
        L = links(get(cbi(h)))
        if CHECK: print('  months', y, [x for x in L if 'page/' in x[0].lower()][-14:])
        for hh, a in L:
            if '/page/' in hh and a in MON:
                p = '%d-%02d' % (y, MON.index(a) + 1)
                if p == nxt:
                    r = cpi_index('\n'.join(q.extract_text() or '' for q in PdfReader(io.BytesIO(get(cbi(hh), True))).pages[:6]), known)
                    if not r: raise ValueError('new release for %s could not be read safely' % p)
                    known[r[0]] = out[r[0]] = r[1]; nxt = per(nxt, 1)
    return {'ir_cpi_idx': out}, max(known)


def money_table(rows):
    """Base money, money and liquidity from the central bank's main-variables sheet; checked against its printed yearly growth. Unit: hemat."""
    R = [[norm(c).strip() if c is not None else '' for c in r] for r in rows]; per_ = None
    for i, r in enumerate(R):
        c = [x for x in r if x in MON]
        if len(c) >= 3 and i + 1 < len(R):
            y = [x for x in (re.sub(r'\.0$', '', v) for v in R[i + 1]) if re.fullmatch(r'14\d\d', x)]
            if len(y) >= 3: per_ = ['%s-%02d' % (y[k], MON.index(c[k]) + 1) for k in range(3)]; break
    if not per_: raise ValueError('header not found')
    out = {}
    for r in R:
        lab = ' '.join(x for x in r if x and not re.fullmatch(r'-?[\d.,]+', x)).strip(); num = []
        for x in r:
            try: num.append(float(x.replace(',', '')))
            except ValueError: pass
        k = 'ir_mb' if 'پایه پولی از سمت منابع' in lab else 'ir_m2' if lab.startswith('نقدینگی') else 'ir_m1' if re.fullmatch(r'پول( ?\(\d\))?', lab) else None
        if k and k not in out and len(num) >= 4:
            a, b, c, g = num[:4]
            if abs((c / a - 1) * 100 - g) > .11: raise ValueError('%s does not match its printed growth' % k)
            out[k] = {per_[0]: a / 10, per_[1]: b / 10, per_[2]: c / 10}
    if not {'ir_mb', 'ir_m2'} <= set(out): raise ValueError('rows missing: %s' % sorted(out))
    return out


def src_money(_):
    import openpyxl
    A = links(get(cbi('/category/2692.aspx'))); L = [h for h, a in A if 'simplelist' in h and a in MON]; err = None
    if CHECK: print('  money', L)
    nav = {h.lower() for h, _a in A}           # menu links repeat on every page
    for u in L[:-4:-1]:                       # newest month first; a month may be listed before its table is out
        C_ = [x for x in links(get(cbi(u))) if x[0].lower() not in nav and re.match(r'/(page|file|showitem|userfiles|uploads)', x[0], re.I)][:12]
        if CHECK: print('  list', u, C_)
        for h, _a in C_:
            try:
                b = get(cbi(h), True)
                if CHECK: print('  file', u, h, _a[:60], b[:4], len(b))
                if b[:4] == b'\xd0\xcf\x11\xe0':
                    import xlrd
                    wb = xlrd.open_workbook(file_contents=b); tabs = [[wb.sheet_by_name(n).row_values(i) for i in range(min(80, wb.sheet_by_name(n).nrows))] for n in wb.sheet_names()]
                elif b[:2] == b'PK':
                    z = zipfile.ZipFile(io.BytesIO(b)).namelist()
                    if CHECK: print('  file parts', z[:6])
                    if 'xl/workbook.bin' in z:
                        from pyxlsb import open_workbook
                        wb = open_workbook(io.BytesIO(b)); tabs = [[[c.v for c in r] for r in wb.get_sheet(n).rows()][:80] for n in wb.sheets]
                    elif 'xl/workbook.xml' in z: tabs = [[list(r) for r in ws.iter_rows(values_only=True, max_row=80)] for ws in openpyxl.load_workbook(io.BytesIO(b), data_only=True, read_only=True).worksheets]
                    else: continue
                else: continue
                if CHECK and u == L[-1]:
                    for r in tabs[0]:
                        if re.search('نقدینگی|پول', ' '.join(norm(c) for c in r if c)): print('  row', [norm(c)[:34] for c in r if str(c or '').strip()][:7])
                for t in tabs:
                    try: o = money_table(t); return o, max(o['ir_m2'])
                    except ValueError as e:
                        err = err or e
                        if CHECK: print('  sheet:', e)
            except Exception as e: err = e
    raise ValueError(str(err or 'no table found'))


def policy_rows(html):
    t = norm(re.sub(r'<[^>]+>', ' | ', html)); t = re.sub(r'(\|\s*)+', '| ', t)
    return [('-'.join(m[:3]), [float(x) for x in m[3:6]]) for m in re.findall(r'(14\d\d)/(\d\d)/(\d\d)\s*\|\s*(\d+(?:\.\d+)?)\s*\|\s*(\d+(?:\.\d+)?)\s*\|\s*(\d+(?:\.\d+)?)', t)]


def src_policy(_):
    r = policy_rows(get(cbi('/PolicyRates/policyrates_fa.aspx')))
    if not r: raise ValueError('table not found')
    return {k: {p: v[i] for p, v in r} for i, k in enumerate(('ir_ib', 'ir_repo', 'ir_ceil'))}, max(p for p, _v in r)


# ---- world ----
CURVE = {}                                # the newest US yield curve, for the World page


def src_ust(_):
    out = {'ust10': {}, 'ust2': {}, 'ust3m': {}}; last = ''
    y = NOW.year; txt = get('https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/%d/all?type=daily_treasury_yield_curve&field_tdr_date_value=%d&page&_format=csv' % (y, y))
    R = list(csv.DictReader(io.StringIO(txt)))
    if not R: return {}, ''
    for c, k in (('10 Yr', 'ust10'), ('2 Yr', 'ust2'), ('3 Mo', 'ust3m')): out[k] = mean_by([(r['Date'][6:] + '-' + r['Date'][:2], float(r[c])) for r in R if r.get(c)])
    d = R[0]['Date']; CURVE.update(date='%s-%s-%s' % (d[6:], d[:2], d[3:5]), curve=[[c, float(R[0][c])] for c in R[0] if c != 'Date' and R[0][c]]); return out, '%s-%s-%s' % (d[6:], d[:2], d[3:5])


def src_effr(_):
    j = json.loads(get('https://markets.newyorkfed.org/api/rates/unsecured/effr/last/90.json')); r = [(x['effectiveDate'], float(x['percentRate'])) for x in j['refRates'] if x.get('percentRate') is not None]
    m = mean_by([(d[:7], v) for d, v in r]); m.pop(min(m)); return {'effr': m}, max(d for d, _v in r)


def src_hicp(_):
    j = json.loads(get('https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_hicp_minr?format=JSON&geo=EA&coicop18=TOTAL&unit=RCH_A&sinceTimePeriod=%d-01' % (NOW.year - 1)))
    v = {k: j['value'][str(i)] for k, i in j['dimension']['time']['category']['index'].items() if str(i) in j['value']}; return {'ecb_hicp': v}, max(v)


def src_oecd(_):
    t = get('https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,DSD_PRICES@DF_PRICES_ALL,1.0/USA+GBR+DEU+CHN+TUR+IND+G20+OECD.M.N.CPI.PA._T.N.GY?startPeriod=%d-01&dimensionAtObservation=AllDimensions&format=csvfile' % (NOW.year - 1))
    out = {}
    for r in csv.DictReader(io.StringIO(t)):
        if r['OBS_VALUE']: out.setdefault('oe_' + r['REF_AREA'], {})[r['TIME_PERIOD']] = float(r['OBS_VALUE'])
    return out, max(p for v in out.values() for p in v)


def src_ecb(_):
    r = list(csv.DictReader(io.StringIO(get('https://data-api.ecb.europa.eu/service/data/EXR/M.USD.EUR.SP00.A?format=csvdata&startPeriod=%d-01' % (NOW.year - 1)))))
    v = {x['TIME_PERIOD']: float(x['OBS_VALUE']) for x in r if x['OBS_VALUE'] and x['TIME_PERIOD'] < NOW.strftime('%Y-%m')}; return {'ecb_eurusd': v}, max(v)


PINK = {'Crude oil, Brent': 'w_brent', 'Gold': 'w_gold', 'Copper': 'w_copper', 'Iron ore, cfr spot': 'w_iron', 'Aluminum': 'w_alu', 'Zinc': 'w_zinc', 'Urea': 'w_urea', 'Natural gas, Europe': 'w_gaseu', 'Silver': 'w_silver', 'Wheat, US HRW': 'w_wheat'}


def src_pink(_):
    import openpyxl
    u = re.search(r'https://thedocs\.worldbank\.org/[^"\']*CMO-Historical-Data-Monthly\.xlsx', get('https://www.worldbank.org/en/research/commodity-markets')).group(0)
    ws = openpyxl.load_workbook(io.BytesIO(get(u, True)), data_only=True, read_only=True)['Monthly Prices']; H = None; out = {k: {} for k in PINK.values()}
    for r in ws.iter_rows(values_only=True):
        if H is None and r and any(isinstance(c, str) and c.strip().startswith('Crude oil, Brent') for c in r): H = [re.sub(r'\s*\*+$', '', c.strip()) if isinstance(c, str) else c for c in r]
        m = re.fullmatch(r'(\d{4})M(\d\d)', str(r[0] or ''))
        if H and m and int(m[1]) >= NOW.year - 1:
            for i, h in enumerate(H):
                if h in PINK and isinstance(r[i], (int, float)): out[PINK[h]]['%s-%s' % m.groups()] = float(r[i])
    if not all(out.values()): raise ValueError('columns missing: %s' % [k for k, v in out.items() if not v])
    return out, max(out['w_brent'])


def src_tgju(_):
    out = {}; last = ''; cur = None
    for sym, k in (('price_dollar_rl', 'ir_usd'), ('geram18', 'ir_gold18'), ('sekee', 'ir_coin')):   # monthly means only: the daily quotes are not republished
        j = json.loads(get('https://api.tgju.org/v1/market/indicator/summary-table-data/' + sym)); mon = {}; day = {}
        for r in j['data'][:120]:
            c = float(re.sub(r'<[^>]*>|,', '', str(r[3]))) / 10; g = re.sub(r'<[^>]*>', '', str(r[6])).strip().replace('/', '-'); f = re.sub(r'<[^>]*>', '', str(r[7])).strip()
            day[g] = c; mon.setdefault(f[:4] + '-' + f[5:7], []).append(c)
        cur = max(mon); first = min(mon); out[k] = {p: sum(v) / len(v) for p, v in mon.items() if p not in (cur, first) and len(v) >= 8}; last = max(day)
    return out, last


SRC = [('cbi_cpi', 'بانک مرکزی، شاخص قیمت', src_cpi), ('cbi_money', 'بانک مرکزی، پول و نقدینگی', src_money), ('cbi_rate', 'بانک مرکزی، نرخ سیاستی', src_policy), ('tgju', 'TGJU، ارز و طلا', src_tgju), ('pink', 'بانک جهانی، کالاها', src_pink),
       ('ust', 'خزانه‌داری آمریکا', src_ust), ('effr', 'فدرال‌رزرو نیویورک', src_effr), ('hicp', 'یورواستات', src_hicp), ('oecd', 'OECD', src_oecd), ('ecb', 'بانک مرکزی اروپا، یورو', src_ecb)]


def src_sci(ctx):
    """The statistical centre's own site, asked first on every run. When it answers, its releases are read with the same rules as the news."""
    import news
    base = 'https://amar.org.ir'; L = [(h if h.startswith('http') else base + '/' + h.lstrip('/'), a) for h, a in links(get(base, tries=1, wait=25)) if news.TITLE.search(a) and not news.NOT_TITLE.search(a)]; out = {}
    for u, a in L[:8]:
        pg = get(u, tries=1, wait=25); t, b = news.body(pg)
        for (k, p), v in news.extract(t or a, b, news.published(pg) or NOW.strftime('%Y-%m-%d')).items(): out.setdefault(k, {})[p] = v
    if not out: raise ValueError('no figure on the front page')
    return out, max(p for v in out.values() for p in v)


JUMP = {'ir_sci_yoy': 15, 'ir_sci_avg': 7, 'ir_sci_m': 9, 'ir_unemp': 4, 'ir_m2_yoy': 8, 'ir_pmi_econ': 20, 'ir_pmi_ind': 25}      # a larger step than this needs a second outlet


def read_news(ctx, budget=240):
    """Look through the feeds and tag pages for new articles on the followed figures and keep what they state."""
    import concurrent.futures as cf, news
    st = ctx['news']; seen = st.setdefault('seen', {}); cand = st.setdefault('cand', {}); t0 = time.time(); found = {}; health = {}; count = {}; day = NOW.strftime('%Y-%m-%d')
    jobs = [(o, u, 0) for o, u in news.FEEDS] + [(o, u % urllib.parse.quote(t, safe='+'), 'rss' not in u) for o, u, T in news.TAGS for t in T]; old = (NOW - datetime.timedelta(days=130)).strftime('%Y-%m-%d')
    def listing(j):
        o, u, tag = j
        try:
            pg = get(u, tries=2, wait=25)
            if tag: host = '/'.join(u.split('/')[:3]); L = [(h if h.startswith('http') else host + h, a, None) for h, a in links(pg) if re.search(r'\d{4,}', h) and (h.startswith('/') or host.split('//')[1].replace('www.', '') in h)]
            else: L = [(re.sub(r'<!\[CDATA\[|\]\]>', '', (re.search(r'(?is)<link>(.*?)</link>', x) or [0, ''])[1]).strip(), norm(re.sub(r'<!\[CDATA\[|\]\]>|<[^>]+>', '', (re.search(r'(?is)<title>(.*?)</title>', x) or [0, ''])[1])), (re.search(r'(?is)<pubDate>(.*?)</pubDate>', x) or [0, None])[1]) for x in re.findall(r'(?is)<item\b.*?</item>', pg)]
            return o, True, [(h, a, d) for h, a, d in L if h.startswith('http') and news.TITLE.search(a) and not news.NOT_TITLE.search(a)]
        except Exception as e:
            if CHECK: print('  news list', o, u[:70], type(e).__name__, str(e)[:60])
            return o, False, []
    with cf.ThreadPoolExecutor(8) as ex:
        for o, ok, L in ex.map(listing, jobs):
            health[o] = health.get(o, False) or ok
            for i, (h, a, d) in enumerate(L):              # every list is newest first: the newest of each list are read before the rest
                k = re.sub(r'[?#].*', '', h); found[k] = (o, a, d, min(i, found[k][3] if k in found else i))
            count[o] = count.get(o, 0) + len(L)
    todo = [(u, x) for u, x in sorted(found.items(), key=lambda z: z[1][3]) if CHECK or seen.get(key_of(u), 0) != 1 and (not isinstance(seen.get(key_of(u)), list) or seen[key_of(u)][0] < 3)][:110]; known = ctx['known']
    if CHECK: print('  news lists', count, len(found), 'articles')
    def article(j):
        u, (o, a, d, _i) = j
        if time.time() - t0 > budget: return u, o, None, None, None
        try:
            pg = get(u, tries=1, wait=25); t, b = news.body(pg); d_ = news.published(pg)
            if not d_ and d:
                import email.utils
                d_ = email.utils.parsedate_to_datetime(d).strftime('%Y-%m-%d')
            if not d_: return u, o, 'no date', None, None
            if d_ < old: return u, o, {}, d_, t or a
            r = news.extract(t or a, b, d_); ix = cpi_index(news.clean(b), known) if 'بانک مرکزی' in norm(b) and '1400' in norm(b) else None
            if ix: r[('ir_cpi_idx', ix[0])] = ix[1]
            return u, o, r, d_, t or a
        except Exception as e: return u, o, '%s %s' % (type(e).__name__, str(e)[:50]), None, None
    n = 0
    with cf.ThreadPoolExecutor(6) as ex:
        for u, o, r, d, t in ex.map(article, todo):
            k = key_of(u)
            if r is None: continue
            if isinstance(r, str): seen[k] = [seen[k][0] + 1 if isinstance(seen.get(k), list) else 1, day]; (print('  news page', o, u[-60:], r) if CHECK else None); continue
            seen[k] = 1; n += 1
            for (s, p), v in r.items():
                C = cand.setdefault(s + '|' + p, [])
                if not any(c[1] == u for c in C): C.append([o, u, d, v])
            if CHECK and r: print('  news', o, d, {'%s %s' % x: v for x, v in r.items()}, norm(t)[:60])
    keep = sorted(cand, key=lambda x: x.split('|')[1])[-60:]; st['cand'] = {k: v[-12:] for k, v in cand.items() if k in keep}
    st['seen'] = dict(list(seen.items())[-1500:]); st['health'] = health
    if not any(health.values()): raise ValueError('no outlet answered')
    out = {}; built = baked()
    for k, rows in st['cand'].items():
        s, p = k.split('|'); r = news.pick([tuple(x) for x in rows]); off = ctx['official'].get(s, set())
        if not r or p in off or (s == 'ir_m2_yoy' and p in ctx['official'].get('ir_m2', set())): continue
        q = (ctx['pts'].get(s) or {}).get(per(p, -1)) if '-Q' not in p else None
        if 'hold' in r and s in JUMP and q is not None: r = news.untie(rows, q, JUMP[s]) or r
        if 'hold' not in r and r['n'] < 2 and s in JUMP:
            if q is not None and abs(q - r['v']) > JUMP[s]: r = {'hold': [[r['v'], 1]], 'why': 'jump'}
        b = built.get(s, {}).get(p)               # already in the page's checked data: only two outlets that agree on another figure change it, and the difference stays visible
        if b is not None and not CHECK:
            if 'hold' in r or r['n'] < 2 or abs(r['v'] - b) < .051: continue
            r['alt'] = [[b, 'رقم پیشین برنامه', '', '']] + r['alt']
        out[(s, p)] = r
    return out, n, health


def read_index(ctx, budget=150):
    """The total index at the end of each month, from the closing reports of the news outlets. Only the last trading day read is kept; at the turn of the month it becomes that month's figure."""
    import concurrent.futures as cf, email.utils, news
    st = ctx['news']; I = st.setdefault('idx', {}); seen = I.setdefault('seen', []); t0 = time.time(); today = jdate(NOW.strftime('%Y-%m-%d')); found = {}; alive = 0
    def listing(j):
        o, u = j; tag = '/tag' in u
        try: pg = get(urllib.parse.quote(u, safe=':/?=&+%'), tries=2, wait=25)
        except Exception as e:
            if CHECK: print('  index list', o, u[:60], type(e).__name__, str(e)[:60])
            return o, None
        host = '/'.join(u.split('/')[:3])
        if tag: L = [(h if h.startswith('http') else host + h, a) for h, a in links(pg) if re.search(r'\d{4,}', h) and (h.startswith('/') or host.split('//')[1].replace('www.', '') in h)]
        else: L = [(re.sub(r'<!\[CDATA\[|\]\]>', '', (re.search(r'(?is)<link>(.*?)</link>', x) or [0, ''])[1]).strip(), norm(re.sub(r'<!\[CDATA\[|\]\]>|<[^>]+>', '', (re.search(r'(?is)<title>(.*?)</title>', x) or [0, ''])[1]))) for x in re.findall(r'(?is)<item\b.*?</item>', pg)]
        return o, [(h, a) for h, a in L if h.startswith('http') and news.MKT.search(a) and not news.MKT_NOT.search(a)]
    with cf.ThreadPoolExecutor(8) as ex:
        for o, L in ex.map(listing, news.MKT_FEEDS):
            alive += L is not None
            for i, (h, a) in enumerate((L or [])[:8]): found.setdefault(re.sub(r'[?#].*', '', h), (o, a, i))
    if not alive: raise ValueError('no outlet answered')
    todo = [(u, x) for u, x in sorted(found.items(), key=lambda z: z[1][2]) if CHECK or key_of(u) not in seen][:36]
    def article(j):
        u, (o, a, _i) = j
        if time.time() - t0 > budget: return u, o, None, ''
        try: pg = get(u, tries=1, wait=25); t, b = news.body(pg); d = news.published(pg); return u, o, (news.index_close(t or a, b, d) if d else False), d
        except Exception: return u, o, None, ''
    days = {d: R for d, R in I.get('days', {}).items()}
    with cf.ThreadPoolExecutor(6) as ex:
        for u, o, r, d in ex.map(article, todo):
            if r is None: continue
            seen.append(key_of(u))
            if r:
                if not any(x[1] == u for x in days.setdefault(r[0], [])): days[r[0]].append([o, u, d, r[1]])
                if CHECK: print('  index', o, r, norm(found[u][1])[:60])
    I['seen'] = seen[-400:]; out = {}; best = {}
    for d in sorted(days):
        r = news.pick_close([tuple(x) for x in days[d]]); m = d[:7]
        if CHECK: print('  index day', d, r and (r['v'], r['n'], r['by']), len(days[d]))
        if r: best[m] = (d, r)
    for m, (d, r) in best.items():
        end = (6 * 31 + (int(m[5:]) - 6) * 30 if int(m[5:]) > 6 else int(m[5:]) * 31) - ((int(d[5:7]) - 1) * 31 if int(m[5:]) <= 7 else 186 + (int(m[5:]) - 7) * 30)       # days in that month
        last = max(x for x in days if x[:7] == m)
        if m < today[:7] and end - int(d[8:]) <= 8 and last == d: out[('ir_tse', m)] = r             # the month is over and its last trading day was read by two outlets
    keep = sorted(d for d in days if d[:7] >= today[:7])[-1:] + sorted(d for d in days if d[:7] < today[:7])[-1:]
    I['days'] = {d: days[d][-10:] for d in keep if d[:7] >= per(today[:7], -1)}
    L = sorted((d, r['v'], r['n']) for d, r in best.values()); return out, (L[-1] if L else None)


def baked():
    t = open(os.path.join(ROOT, 'macro', 'data.js'), encoding='utf8').read(); return {k: dict(map(tuple, s['data'])) for k, s in json.loads(t[t.index('{'):t.rindex('}') + 1])['series'].items()}


def key_of(u):
    m = re.findall(r'\d{5,}', urllib.parse.unquote(u)); return u.split('/')[2].replace('www.', '') + ':' + (m[0] if m else hashlib.md5(u.encode()).hexdigest()[:10])


def load(p, d):
    try: return json.load(open(p, encoding='utf8'))
    except (OSError, ValueError): return d


def save(p, x):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf8') as f: json.dump(x, f, ensure_ascii=False, separators=(',', ':'))


def main():
    import readers
    D = os.path.dirname(os.path.abspath(OUT)); old = load(OUT, {}); pts = old.get('pts') or {}; src = old.get('src') or {}; meta = old.get('meta') or {}
    known = dict(json.load(open(os.path.join(HERE, 'cpi_index.json'), encoding='utf8'))); known.update({p: v for p, v in (pts.get('ir_cpi_idx') or {}).items()}); drop = max(known); want = known[drop]
    at = NOW.strftime('%Y-%m-%dT%H:%MZ'); before = json.dumps([pts, meta], sort_keys=True)
    if CHECK:
        known.pop(drop); meta = {}
        for s in ('ir_pmi_econ', 'ir_pmi_ind', 'ir_cpi_idx'): pts.pop(s, None)
    ctx = {'known': known, 'pts': pts, 'src': src, 'marks': old.get('marks') or {}, 'extra': {}, 'side': {'imf': load(os.path.join(D, 'imf.json'), {}), 'ext': old.get('ext') or {}}, 'news': load(os.path.join(D, 'news.json'), {}),
           'official': {s: set(v) - set(meta.get(s) or {}) for s, v in pts.items()}}
    imf0 = json.dumps(ctx['side']['imf'], sort_keys=True); first = old.get('first') or {}
    for k, name, f in SRC + [('sci', 'مرکز آمار ایران، سایت رسمی', src_sci)] + readers.READERS:
        try:
            if k in FAIL: raise RuntimeError('made to fail for the test')
            got, last = f(known if (k, name, f) in SRC else ctx)
            for s, v in got.items():
                if v:
                    pts.setdefault(s, {}).update({p: round(x, 6) for p, x in v.items()}); ctx['official'].setdefault(s, set()).update(v)
                    for p in list(meta.get(s) or {}):
                        if p in v: meta[s].pop(p)          # the official figure replaces the reported one
            src[k] = {'n': name, 'ok': True, 'last': last, 'at': at}
        except Exception as e: src[k] = {x: y for x, y in dict(src.get(k) or {}, n=name, ok=False, err=('%s: %s' % (type(e).__name__, e))[:140], tried=at).items()}
        print(k, src[k])
    try:
        if 'news' in FAIL: raise RuntimeError('made to fail for the test')
        got, n, health = read_news(ctx)
        for (s, p), r in got.items():
            if 'hold' in r: meta.setdefault(s, {})[p] = {'t': 'hold', 'alt': r['hold']}; (pts.get(s) or {}).pop(p, None); continue
            pts.setdefault(s, {})[p] = r['v']; meta.setdefault(s, {})[p] = {'t': 'news', 'o': r['o'], 'u': r['u'], 'd': r['d'], 'n': r['n'], 'by': r['by'], **({'alt': r['alt']} if r['alt'] else {})}
        src['news'] = {'n': 'خبرگزاری‌ها و رسانه‌های اقتصادی', 'ok': True, 'last': max([m['d'] for v in meta.values() for m in v.values() if m.get('d')] or ['']), 'at': at, 'out': health}
    except Exception as e: src['news'] = dict(src.get('news') or {}, n='خبرگزاری‌ها و رسانه‌های اقتصادی', ok=False, err=('%s: %s' % (type(e).__name__, e))[:140], tried=at)
    try:                                       # the exchange's own site does not answer the cloud either: the closing reports stand in for it
        if 'index' in FAIL: raise RuntimeError('made to fail for the test')
        got, top = read_index(ctx); have = baked().get('ir_tse', {})
        for (s, p), r in got.items():
            if p in ctx['official'].get(s, set()): continue
            q = {**have, **(pts.get(s) or {})}.get(per(p, -1))
            if q and not .6 < r['v'] / q < 1.7: print('index step too large', p, q, r['v']); continue
            if have.get(p) and abs(have[p] / r['v'] - 1) < 1e-4: continue
            pts.setdefault(s, {})[p] = r['v']; meta.setdefault(s, {})[p] = {'t': 'news', 'o': r['o'], 'u': r['u'], 'd': r['d'], 'n': r['n'], 'by': r['by'], **({'alt': r['alt']} if r['alt'] else {})}
        if CHECK: print('index newest close:', top)
        src['index'] = {'n': 'خبرگزاری‌ها، پایان معاملات بورس', 'ok': True, 'last': top[0] if top else (src.get('index') or {}).get('last', ''), 'at': at}
    except Exception as e: src['index'] = dict(src.get('index') or {}, n='خبرگزاری‌ها، پایان معاملات بورس', ok=False, err=('%s: %s' % (type(e).__name__, e))[:140], tried=at)
    print('index', src['index'])
    print('news', src['news']); print('from the news:', {'%s %s' % (s, p): (pts.get(s, {}).get(p), m.get('n'), m.get('o'), len(m.get('alt') or [])) for s, v in meta.items() for p, m in v.items()})
    # keep only what adds to the page's built-in data: 30 months per monthly series, 60 days per daily one
    pts = {s: dict(sorted(v.items())[-(60 if s.endswith('_d') else 30):]) for s, v in sorted(pts.items())}; meta = {s: {p: m for p, m in sorted(v.items()) if p in pts.get(s, {}) or m['t'] == 'hold'} for s, v in sorted(meta.items()) if v}
    for s, v in pts.items():               # the day each series' newest figure was first read here
        if v and (first.get(s) or [''])[0] != max(v): first[s] = [max(v), at]
    save(OUT, {'at': at, 'pts': pts, 'meta': {s: v for s, v in meta.items() if v}, 'first': first, 'src': src, 'marks': ctx['marks'], 'ext': ctx['side']['ext'], 'akhza': ctx['extra'].get('akhza') or old.get('akhza'), 'curve': ctx['extra'].get('curve') or CURVE or old.get('curve')})
    if json.dumps(ctx['side']['imf'], sort_keys=True) != imf0: save(os.path.join(D, 'imf.json'), ctx['side']['imf'])
    save(os.path.join(D, 'news.json'), ctx['news'])
    print('changed' if json.dumps([pts, meta], sort_keys=True) != before else 'no new numbers', sum(1 for x in src.values() if x['ok']), 'of', len(src), 'sources')
    if CHECK:
        print('CPI reader check:', 'PASS' if known.get(drop) == want else 'made to fail' if 'cbi_cpi' in FAIL else 'FAIL', drop, want, known.get(drop)); 
        m = (meta.get('ir_cpi_idx') or {}).get(drop); print('CPI from the news:', 'not needed, the official release was read' if known.get(drop) == want else 'PASS' if m and pts['ir_cpi_idx'].get(drop) == want else 'FAIL', m)
    return 0 if any(x['ok'] for x in src.values()) else 1


if __name__ == '__main__':
    sys.modules['collect'] = sys.modules['__main__']; sys.exit(main())
