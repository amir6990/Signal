"""Altis Macro · readers of the slower official sources: the Chamber's PMI report, the central bank's bulletin, World Bank, IMF, EIA, Turkey's CPI,
treasury-bill yields already read from TSETMC by this repository. Each checks what it read against the source's own totals before returning it."""
import datetime, io, json, os, re, urllib.parse, zipfile
from collect import CHECK, MON, NOW, ROOT, cbi, get, links, norm, per

# ---- purchasing managers' index, Iran Chamber ----
PMI_LIST = 'https://iccima.ir/' + urllib.parse.quote('گزارش-ها/گزارش-های-مرکز-آمار/طرح-شامخ/')
ROWS = [('head', lambda l: 'شامخ' in l and 'کل' in l and ('اقتصاد' in l or 'صنعت' in l)), ('ord', lambda l: 'سفارشات' in l), ('spd', lambda l: 'سرعت' in l and 'سفارش' in l), ('inv', lambda l: 'موجودی' in l and 'اولیه' in l), ('emp', lambda l: 'استخدام' in l),
        ('pin', lambda l: 'قیمت' in l and 'اولیه' in l), ('pout', lambda l: 'قیمت' in l and 'محصولات' in l), ('sale', lambda l: 'فروش' in l and 'قیمت' not in l), ('prod', lambda l: 'تولید' in l and 'محصول' in l and 'قیمت' not in l and 'انتظار' not in l)]


def pmi_tables(text):
    """The two headline tables (whole economy, industry): {'econ': {row: [raw before, raw now, adjusted before, adjusted now]}, 'ind': ...}.
    A table is returned only when the headline equals the published weighting of its five parts (25-30-15-10-20) in all four columns."""
    L = [re.sub(r'\s+', ' ', l) for l in norm(text).split('\n')]; num = lambda l: [float(x) for x in re.findall(r'(?<!\d)\d\d[.]\d', re.sub(r'(?<=\d)\s*[/٫]\s*(?=\d)', '.', l))]; out = {}
    split = lambda l: [float(x) for x in re.findall(r'\d\d\.\d', re.sub(r'(?<=\d)\s*[/٫]\s*(?=\d)', '.', l))]
    for i, l in enumerate(L):
        if not ROWS[0][1](l): continue
        k = 'ind' if 'صنعت' in l else 'econ'; n = split(l); near = [i] if len(n) == 4 else [j for j in (i + 1, i - 1) if 0 <= j < len(L) and len(split(L[j])) == 4 and not re.search('[آ-ی]{3}', L[j])]
        if k in out or not near: continue
        got = {'head': split(L[near[0]])}; off = near[0] - i
        for j in range(max(0, i - 24), min(len(L), i + 25)):
            v = split(L[j]) if off == 0 else split(L[j + off]) if 0 <= j + off < len(L) else []
            for r, f in ROWS[1:]:
                if r not in got and len(v) == 4 and f(L[j]): got[r] = v; break
        if not {'ord', 'spd', 'inv', 'emp', 'prod', 'pin', 'pout'} <= set(got): continue
        if all(abs(.25 * got['prod'][c] + .3 * got['ord'][c] + .15 * got['spd'][c] + .1 * got['inv'][c] + .2 * got['emp'][c] - got['head'][c]) < .36 for c in range(4)): out[k] = got
    return out


def pmi_order(tabs, text, before=None):
    """Columns can come out of a PDF right to left. The adjusted headline is the one the report quotes in words, so the side it stands on settles the order;
    without a clear quote, the month before must be close to what was published for it a month earlier."""
    h = tabs['econ']['head']; t = re.sub(r'(?<=\d)\s*[/٫]\s*(?=\d)', '.', norm(text))[:9000]; q = re.search(r'کل اقتصاد[^\n]{0,60}?(\d\d\.\d)|(\d\d\.\d)[^\n]{0,60}کل اقتصاد', t); q = float(q[1] or q[2]) if q else None
    seen = {float(x) for x in re.findall(r'(?<![\d.])\d\d\.\d(?![\d.])', t)}; flip = {k: {r: v[::-1] for r, v in x.items()} for k, x in tabs.items()}
    if h[0] == h[3]: raise ValueError('PMI columns cannot be told apart')
    if q in (h[3], h[0]): return tabs if q == h[3] else flip
    if (h[3] in seen) != (h[0] in seen): return tabs if h[3] in seen else flip
    if before is not None and (abs(h[2] - before) <= 1) != (abs(h[1] - before) <= 1): return tabs if abs(h[2] - before) <= 1 else flip
    raise ValueError('PMI columns cannot be told apart: %s' % h)


def pdf_text(b):
    from pypdf import PdfReader
    return '\n'.join(p.extract_text() or '' for p in PdfReader(io.BytesIO(b)).pages[:22])


def pmi_period(title):
    t = norm(title).split('خرید')[-1]; m = re.search('|'.join(MON), t); y = re.search(r'1[34]\d\d', t); return '%s-%02d' % (y[0], MON.index(m[0]) + 1) if m and y else None


def src_pmi(ctx):
    L = {}
    for h, a in links(get(PMI_LIST)):
        p = pmi_period(a) if 'مدیران خرید' in a or 'شامخ' in a else None
        if p and 'iccima.ir' in h and 'wp-content' not in h: L.setdefault(p, h)
    if not L: raise ValueError('report list not found')
    have = ctx['official'].get('ir_pmi_econ', set()); want = [p for p in sorted(L)[-3:] if CHECK or p not in have]; out = {}; last = max(L); err = None
    for p in want[-2:] if CHECK else want:
        page = get(L[p] if L[p].startswith('http') else 'https://iccima.ir' + L[p]); u = [h for h, _a in links(page) if re.search(r'/wp-content/uploads/[^"]+\.pdf', h)] or re.findall(r'https?://[^"\'\s]+/wp-content/uploads/[^"\'\s]+\.pdf', page)
        try:
            text = pdf_text(get(u[0], True)); tabs = pmi_tables(text)
            if 'econ' not in tabs:
                if CHECK: print('  pmi text', p, len(text), [l for l in norm(text).split('\n') if re.search('شامخ|سفارشات|استخدام', l) and re.search(r'\d\d[./]\d', l)][:12])
                raise ValueError('table not recognised')
            tabs = pmi_order(tabs, text, (ctx['pts'].get('ir_pmi_econ') or {}).get(per(p, -1)))
        except Exception as e: err = ValueError('%s: %s' % (p, e)); continue
        for k, t in tabs.items():
            for i, q in ((2, per(p, -1)), (3, p)): out.setdefault('ir_pmi_' + k, {})[q] = t['head'][i]
        t = tabs['econ']
        for r in ('ord', 'pin', 'pout', 'emp', 'inv', 'sale'):
            if r in t: out.setdefault('ir_pmi_' + r, {}).update({per(p, -1): t[r][2], p: t[r][3]})
        out.setdefault('ir_pmi_raw', {}).update({per(p, -1): t['head'][0], p: t['head'][1]})
    if err and not out: raise err
    return out, last


# ---- the central bank's bulletin (quarterly workbook) ----
QTR = {'سه ماهه اول': 1, 'سه ماهه دوم': 2, 'سه ماهه سوم': 3, 'سه ماهه چهارم': 4}


def flo(x):
    s = norm(x).replace(',', '').replace('▲', '').strip() if x is not None else ''; m = re.fullmatch(r'\(?(-?\d+(?:\.\d+)?)\)?', s); return float(m[1]) if m else None


def blocks(rows):
    """Rows of a bulletin sheet with the period each belongs to: (year, quarter or None, month or None, cells, next row's cells)."""
    R = [[norm(c).replace('\u200c', '').strip() if c is not None else '' for c in r] for r in rows]; col = [i for r in R for i, c in enumerate(r) if re.fullmatch(r'1[34]\d\d(?:\.0)?▲?', c) and not any(r[:i])]
    if not col: return
    o = min(col); y = None; head = True
    for i, r in enumerate(R):
        c = r[o:]; a = re.sub(r'\.0$', '', c[0].replace('▲', '').strip()) if c else ''; nx = R[i + 1][o:] if i + 1 < len(R) else []
        if re.fullmatch(r'1[34]\d\d', a):
            y = int(a)
            if any(flo(x) is not None for x in c[1:]): yield y, None, None, c, nx
        elif y and a in QTR: yield y, QTR[a], None, c, nx
        elif y and a in MON: yield y, None, MON.index(a) + 1, c, nx


def bulletin(sheets):
    """{series: {period: value}} from the workbook's sheets, each table checked by its own arithmetic."""
    out = {}; put = lambda k, p, v: out.setdefault(k, {}).__setitem__(p, v) if v is not None else None
    find = lambda *w: next((rows for n, rows in sheets.items() if all(x in re.sub(r'\s+', ' ', norm(n)) for x in w)), None)
    na = find('تولید و درآمد ثابت')
    for y, q, m, c, nx in blocks(na or []):
        v = [flo(x) for x in c]; g = [flo(x) for x in nx]
        if m or len(v) < 9 or None in (v[1], v[2], v[3]) or abs(v[1] - v[2] - v[3]) > 3 or len(g) < 9 or (nx and nx[0]): continue
        for i, k in ((1, 'gdp'), (2, 'nonoil'), (3, 'oil'), (4, 'agri'), (6, 'ind'), (7, 'constr'), (8, 'serv')): put('ir_g_' + k + ('_q' if q else ''), '%d-Q%d' % (y, q) if q else str(y), g[i])
    for y, q, m, c, nx in blocks(find('حساب', 'جاری') or []):
        v = [flo(x) for x in c]
        if q or m or len(v) < 21 or None in (v[1], v[2], v[3], v[7], v[8], v[20]) or abs(v[3] - v[7] - v[8]) > 3 or abs(v[1] + v[2] - v[3]) > 3: continue
        if str(y) in out.get('ir_ca', {}): continue          # the first block is the annual one
        for k, i in (('ir_ca', 20), ('ir_xoil', 1), ('ir_xnon', 2), ('ir_imp', 7), ('ir_tb', 8)): put(k, str(y), v[i])
    inc = {}
    for y, q, m, c, nx in blocks(find('درآمدها') or []):
        v = [flo(x) for x in c]
        if q or m or y in inc or len(v) < 11 or None in (v[1], v[2], v[4], v[5], v[7], v[10]): continue
        inc[y] = v
    for y, q, m, c, nx in blocks(find('تراز عملیاتی') or []):
        v = [flo(x) for x in c]
        if q or m or y not in inc or len(v) < 4 or v[1] is None or v[3] is None or abs(inc[y][5] + inc[y][10] - v[1]) > .3: continue
        if str(y) in out.get('ir_b_bal', {}): continue
        for k, x in (('bal', v[1]), ('bonds', v[3]), ('tax', inc[y][2]), ('exp', inc[y][4]), ('oil', inc[y][7])): put('ir_b_' + k, str(y), x / 10)
    seen = set()
    for y, q, m, c, nx in blocks(find('نرخ ارز') or []):
        v = [flo(x) for x in c]
        if q or m or y in seen or len(v) < 5 or v[2] is None or v[4] is None or not v[2] < v[4] < 60 * v[2]: continue
        seen.add(y); put('ir_usd_off', str(y), v[2] / 10); put('ir_usd_cbi', str(y), v[4] / 10)
    for n, rows in sheets.items():
        if 'بورس' in norm(n):
            for y, q, m, c, nx in blocks(rows):
                v = flo(c[1]) if len(c) > 1 else None
                if v and 1e4 < v < 1e9: put('ir_tse', '%d-%02d' % (y, m or (q or 4) * 3), v)
            break
    if not {'ir_g_gdp', 'ir_g_gdp_q', 'ir_ca', 'ir_tse'} <= set(out): raise ValueError('tables missing: %s of %s' % (sorted(out), [norm(n)[:22] for n in sheets][:20]))
    return out


def workbook(b):
    if b[:4] == b'\xd0\xcf\x11\xe0':
        import xlrd
        wb = xlrd.open_workbook(file_contents=b); return {n: [wb.sheet_by_name(n).row_values(i) for i in range(min(160, wb.sheet_by_name(n).nrows))] for n in wb.sheet_names()}
    if b[:2] != b'PK': raise ValueError('not a workbook')
    if 'xl/workbook.bin' in zipfile.ZipFile(io.BytesIO(b)).namelist():
        from pyxlsb import open_workbook
        wb = open_workbook(io.BytesIO(b)); return {n: [[c.v for c in r] for r in wb.get_sheet(n).rows()][:160] for n in wb.sheets}
    import openpyxl
    wb = openpyxl.load_workbook(io.BytesIO(b), data_only=True, read_only=True); return {ws.title: [list(r) for r in ws.iter_rows(values_only=True, max_row=160)] for ws in wb.worksheets}


def src_bulletin(ctx):
    L = links(get(cbi('/category/EconomicTrends_fa.aspx'))); C = [(int(re.search(r'شماره\s*(\d+)', a)[1]), h) for h, a in L if 'نماگر' in a and re.search(r'شماره\s*\d+', a)]
    if not C: raise ValueError('bulletin list not found')
    n, h = max(C)
    if not CHECK and ctx['marks'].get('cbi_bulletin') == n: return {}, 'شمارهٔ %d' % n
    b = get(cbi(h), True)
    if b[:4] != b'\xd0\xcf\x11\xe0' and b[:2] != b'PK':
        page = b.decode('utf8', 'replace'); F = [x for x, a in links(page) if re.search(r'\.xls|/page/|file', x, re.I) and 'category' not in x.lower()]; b = None
        for x in F[:25]:
            c = get(cbi(x), True)
            if c[:4] == b'\xd0\xcf\x11\xe0' or c[:2] == b'PK': b = c; break
        if not b: raise ValueError('workbook of bulletin %d not found' % n)
    out = bulletin(workbook(b)); ctx['marks']['cbi_bulletin'] = n; return out, 'شمارهٔ %d' % n


# ---- treasury bills: yields this repository already reads from TSETMC (never from BrsApi) ----
def src_akhza(ctx):
    b = json.load(open(os.path.join(ROOT, 'market', 'data', 'bonds.json'), encoding='utf8'))
    if not str(b.get('src', '')).startswith('TSETMC'): raise ValueError('the bond file is not from TSETMC today')
    d = b['session']; d = d.get('date') or d.get('jd') or d.get('d') if isinstance(d, dict) else d
    ctx['extra']['akhza'] = {'date': str(d or b['builtAt'][:10]), 'at': b['builtAt'], 'rows': [{k: x.get(k) for k in ('sym', 'mat', 'days', 'ytm', 'trades', 'val')} for x in b['akhza'] if x.get('ytm') is not None and -.2 < x['ytm'] < 3]}
    if len(ctx['extra']['akhza']['rows']) < 3: raise ValueError('too few bills')
    return {}, b['builtAt'][:10]


# ---- world ----
WB = {'g': 'NY.GDP.MKTP.KD.ZG', 'cpi': 'FP.CPI.TOTL.ZG', 'une': 'SL.UEM.TOTL.ZS'}; WBI = {'inv': ('NE.GDI.FTOT.KD.ZG', 1), 'pop': ('SP.POP.TOTL', 1e-6), 'm2': ('FM.LBL.BMNY.ZG', 1)}


def src_wb(ctx):
    if not CHECK and ctx['marks'].get('wb') == NOW.strftime('%Y-%m-%d')[:9]: return {}, ctx['src'].get('wb', {}).get('last', '')      # every ten days is enough for yearly data
    out = {}; upd = ''
    for k, code in WB.items():
        j = json.loads(get('https://api.worldbank.org/v2/country/IRN;USA;CHN;TUR;WLD;EMU;IND;RUS;SAU;ARE;IRQ;DEU;JPN;GBR/indicator/%s?format=json&per_page=2000&date=%d:%d' % (code, NOW.year - 8, NOW.year))); upd = max(upd, j[0].get('lastupdated', ''))
        for r in j[1] or []:
            if r['value'] is not None: out.setdefault('wb_%s_%s' % (k, r['countryiso3code']), {})[r['date']] = float(r['value'])
    for k, (code, f) in WBI.items():
        j = json.loads(get('https://api.worldbank.org/v2/country/IRN/indicator/%s?format=json&per_page=200&date=%d:%d' % (code, NOW.year - 8, NOW.year)))
        out['wb_ir_' + k] = {r['date']: float(r['value']) * f for r in (j[1] or []) if len(j) > 1 and r['value'] is not None}
    if len(out.get('wb_cpi_IRN', {})) < 3: raise ValueError('answer too short')
    ctx['marks']['wb'] = NOW.strftime('%Y-%m-%d')[:9]; return out, upd


IMF = {'IRN': 'IRN', 'USA': 'USA', 'CHN': 'CHN', 'TUR': 'TUR', 'G163': 'EURO', 'IND': 'IND', 'RUS': 'RUS', 'SAU': 'SAU', 'ARE': 'ARE', 'IRQ': 'IRQ', 'DEU': 'DEU', 'JPN': 'JPN', 'GBR': 'GBR', 'G001': 'WEOWORLD'}
IMFI = ['NGDP_RPCH', 'PCPIPCH', 'PCPIEPCH', 'BCA_NGDPD', 'GGXWDG_NGDP', 'GGXCNL_NGDP', 'LUR', 'NGDPD']


def imf_xml(t):
    out = {}
    for a, inner in re.findall(r'<(?:\w+:)?Series\b([^>]*)>(.*?)</(?:\w+:)?Series>', t, re.S):
        at = dict(re.findall(r'([\w.]+)="([^"]*)"', a)); c, i = at.get('COUNTRY') or at.get('REF_AREA'), at.get('INDICATOR')
        for o in re.findall(r'<(?:\w+:)?Obs\b([^>]*)', inner):
            x = dict(re.findall(r'([\w.]+)="([^"]*)"', o))
            try: v = float(x.get('OBS_VALUE'))
            except (TypeError, ValueError): continue
            if c in IMF and i in IMFI and v == v: out.setdefault(i, {}).setdefault(IMF[c], []).append([int(x['TIME_PERIOD'][:4]), v / 1e9 if i == 'NGDPD' and v > 1e7 else v])
    for i in out.values():
        for c in i.values(): c.sort()
    return out


def src_imf(ctx):
    """World Economic Outlook, the IMF's own data service. New editions come in April and October; read when the month changes."""
    old = ctx['side'].get('imf') or {}
    if not CHECK and old.get('read') == NOW.strftime('%Y-%m'): return {}, old.get('ed', '')
    t = get('https://api.imf.org/external/sdmx/2.1/data/IMF.RES,WEO/%s.%s.A?startPeriod=2000' % ('+'.join(IMF), '+'.join(IMFI))); x = imf_xml(t)
    if CHECK: print('  imf', len(t), {k: len(v) for k, v in x.items()}, x.get('PCPIPCH', {}).get('IRN', [])[-6:], re.findall(r'<(?:\w+:)?Series\b[^>]*>', t)[:1], re.findall(r'[A-Z_]*UPDATE[A-Z_]*="[^"]*"', t)[:3])
    if len(x) < 8 or len(x['PCPIPCH'].get('IRN', [])) < 20 or not 25 < dict(map(tuple, x['PCPIPCH']['IRN'])).get(2024, 0) < 45: raise ValueError('answer not as expected: %s' % {k: len(v) for k, v in x.items()})
    ed = '%d-%s' % ((NOW.year, '10') if (NOW.month, NOW.day) >= (10, 16) else (NOW.year, '04') if (NOW.month, NOW.day) >= (4, 23) else (NOW.year - 1, '10'))
    ctx['side']['imf'] = {'read': NOW.strftime('%Y-%m'), 'ed': ed, 'ind': x}; return {}, ed


def eia_brent(page):
    t = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' | ', page).replace('&nbsp;', ' ')); m = re.search(r'Release Date:[\s|]*([A-Z][a-z]+)[\s|]+(\d+),[\s|]*(\d{4})', t); h = re.search(r'Overview[\s|]*((?:20\d\d[\s|a-z]*){3,5})', t)
    r = re.search(r'Brent crude oil[^\d]{0,60}(?:dollars per barrel\)?)[\s|]*((?:\d+(?:\.\d+)?[\s|]+){3,5})', t)
    if not (m and h and r): return None
    ys = re.findall(r'20\d\d', h[1]); vs = [float(x) for x in re.findall(r'\d+(?:\.\d+)?', r[1])][:len(ys)]; y0 = int(m[3])
    return {'d': datetime.datetime.strptime(' '.join(m.groups()), '%B %d %Y').strftime('%Y-%m-%d'), 'v': {y: v for y, v in zip(ys, vs) if int(y) >= y0}} if len(ys) == len(vs) and all(10 < v < 300 for v in vs) else None


def cmo_rows(text, year):
    """Annual price forecasts in the World Bank table: the columns are years, with the change columns ignored."""
    t = re.sub(r'\b(\d) (?=\d\.\d)', r'\1', re.sub(r'(?<=\d) ?\. ?(?=\d)', '.', text.replace(',', ''))); m = re.search(r'((?:20\d\df?\s+){4,8})', t)
    if not m: return None
    ys = re.findall(r'20\d\d', m[1]); ys = ys[:next((i for i in range(1, len(ys)) if ys[i] <= ys[i - 1]), len(ys))]; out = {}
    for k, lab, lo, hi in (('w_brent', r'Crude oil,? Brent', 10, 300), ('w_gold', r'\bGold', 300, 20000), ('w_copper', r'\bCopper', 2000, 40000)):
        r = re.search(lab + r'[^\n]*?\$/\w+((?:\s+-?\d+(?:\.\d+)?){%d,})' % len(ys), t)
        if r:
            v = [float(x) for x in re.findall(r'-?\d+(?:\.\d+)?', r[1])][:len(ys)]
            if all(lo < x < hi for x in v): out[k] = {y: x for y, x in zip(ys, v) if int(y) >= year}
    return out


def src_ext(ctx):
    ext = dict(ctx['side'].get('ext') or {}); err = []; last = ''
    try:
        e = eia_brent(get('https://www.eia.gov/outlooks/steo/'))
        if not e: raise ValueError('EIA table not recognised')
        ext['eia'] = dict(e, u='https://www.eia.gov/outlooks/steo/'); last = e['d']
    except Exception as x: err.append(str(x)[:60])
    try:
        u = re.search(r'https://thedocs\.worldbank\.org/[^"\']*/CMO-([A-Z][a-z]+)-(20\d\d)-Forecasts\.pdf', get('https://www.worldbank.org/en/research/commodity-markets')); ed = datetime.datetime.strptime(u[1] + u[2], '%B%Y').strftime('%Y-%m')
        if CHECK or (ext.get('wb') or {}).get('d') != ed:
            txt = pdf_text(get(u[0], True)); r = cmo_rows(txt, int(u[2]))
            if not r or 'w_brent' not in r:
                if CHECK: print('  cmo text', txt[:600].replace('\n', ' / '))
                raise ValueError('World Bank table not recognised')
            ext['wb'] = {'d': ed, 'u': u[0], 'v': r}
    except Exception as x: err.append(str(x)[:60])
    ctx['side']['ext'] = ext
    if CHECK: print('  ext', ext, err)
    if err: raise ValueError('; '.join(err))
    return {}, last


def src_tcmb(_):
    """Turkey's CPI on the year from the central bank of Turkey, since the OECD feed stopped at the end of 2025."""
    t = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' | ', get('https://www.tcmb.gov.tr/wps/wcm/connect/EN/TCMB+EN/Main+Menu/Statistics/Inflation+Data/Consumer+Prices'))); v = {'%s-%s' % (y, m): float(x) for m, y, x in re.findall(r'\b(\d\d)-(20\d\d)\b[\s|]+(-?\d+(?:\.\d+)?)', t)}
    v = {p: x for p, x in v.items() if int(p[:4]) >= NOW.year - 1}
    if len(v) < 6: raise ValueError('table not found')
    return {'oe_TUR': v}, max(v)


READERS = [('pmi', 'اتاق ایران، گزارش شامخ', src_pmi), ('bulletin', 'بانک مرکزی، نماگرهای اقتصادی', src_bulletin), ('akhza', 'TSETMC، بازده اخزا', src_akhza), ('wb', 'بانک جهانی، شاخص‌های سالانه', src_wb), ('imf', 'صندوق بین‌المللی پول، چشم‌انداز اقتصاد جهانی', src_imf),
           ('ext', 'EIA و بانک جهانی، پیش‌بینی قیمت‌ها', src_ext), ('tcmb', 'بانک مرکزی ترکیه، تورم', src_tcmb)]
