"""Altis Macro · figures that official sites do not hand over, taken from the news that quotes them.

Used only as a stand-in: every value keeps its outlet, link and publication date, and gives way to the official figure once that is readable.
A number is accepted only when its own sentence says which institution, which definition (monthly, on the year, twelve-month), which month or
season, and the whole country; changes ("واحد درصد", "نسبت به"), groups, deciles, towns, villages and provinces are left out.
Several outlets are compared; the most reported figure is shown and any other reported figure is kept beside it. Nothing is estimated.
"""
import datetime, html, re
from collections import Counter
from collect import MON, get, jdate, norm, per

SEA = ['بهار', 'تابستان', 'پاییز', 'زمستان']
# where new articles are looked for: feeds of the economy desks and the outlets' own tag pages
FEEDS = [('ایسنا', 'https://www.isna.ir/rss/tp/34'), ('ایرنا', 'https://www.irna.ir/rss/tp/20'), ('مهر', 'https://www.mehrnews.com/rss/tp/25'), ('دنیای اقتصاد', 'https://donya-e-eqtesad.com/fa/rss/allnews'),
         ('اقتصادآنلاین', 'https://www.eghtesadonline.com/fa/rss/allnews'), ('تجارت‌نیوز', 'https://tejaratnews.com/feed'), ('عصر ایران', 'https://www.asriran.com/fa/rss/allnews'), ('باشگاه خبرنگاران', 'https://www.yjc.ir/fa/rss/allnews'),
         ('تابناک', 'https://www.tabnak.ir/fa/rss/allnews'), ('خبرگزاری صداوسیما', 'https://www.iribnews.ir/fa/rss/allnews')]
TAGS = [('دنیای اقتصاد', 'https://donya-e-eqtesad.com/tags/%s', ['نرخ_تورم', 'نرخ_بیکاری', 'رشد_اقتصادی', 'نقدینگی', 'شامخ']), ('اکوایران', 'https://ecoiran.com/tags/%s', ['نرخ_تورم', 'نرخ_بیکاری', 'رشد_اقتصادی', 'نقدینگی', 'شامخ']),
        ('تجارت‌نیوز', 'https://tejaratnews.com/tag/%s', ['نرخ-تورم', 'نرخ-بیکاری', 'رشد-اقتصادی', 'نقدینگی', 'شامخ']), ('اقتصادنیوز', 'https://www.eghtesadnews.com/tags/%s', ['نرخ_تورم', 'نرخ_بیکاری', 'رشد_اقتصادی', 'نقدینگی']),
        ('مهر', 'https://www.mehrnews.com/rss?kw=%s', ['نرخ+تورم', 'نرخ+بیکاری', 'نقدینگی'])]
TITLE = re.compile('تورم|بیکاری|رشد اقتصاد|نقدینگی|شامخ|مدیران خرید|ناخالص داخلی')
NOT_TITLE = re.compile('تولیدکننده|تولید کننده|وارداتی|ترکیه|آمریکا|امریکا|اروپا|جهانی|چین|ژاپن|آرژانتین|انگلیس|روسیه|عراق|افغانستان|یورو|فدرال')
PROV = 'تهران|ایلام|کردستان|لرستان|هرمزگان|گلستان|بوشهر|زنجان|خوزستان|کهگیلویه|چهارمحال|خراسان|سمنان|اصفهان|(?<![آ-ی])قم(?![آ-ی])|قزوین|کرمان|(?<![آ-ی])یزد|فارس(?! )|گیلان|مازندران|مرکزی(?! ایران)(?<!بانک مرکزی)|همدان|اردبیل|سیستان|البرز'
OTHER = re.compile('خوراک|غیرخوراک|گروه|دهک|استان|روستا|شهر(?!یور)|کالاها|خدمات|دخانیات|اجاره|مسکن|حمل|گوشت|لبنیات|نان |تولیدکننده|تولید کننده|وارداتی|صادراتی|ترکیه|آمریکا|اروپا|پیش ?بینی|برآورد|انتظار|هدف|صندوق|بانک جهانی|پژوهشکده|مستاجر|' + PROV)
ITEM = re.compile('خودرو|موتورسیکلت|روغن|برنج|مرغ|ماهی|سبزی|میوه|قند|شکر|چای|پوشاک|کفش|دارو|درمان|بهداشت|آموزش|هتل|رستوران|ارتباطات|تفریح|مبلمان|لوازم|سوخت|بنزین|طلا|مصالح|' + OTHER.pattern)
YOUNG = re.compile('شهر(?!یور)|روستا|جوان|گروه|رده|زنان|مردان|استان|فارغ|دانش|15 تا|18 تا|این سن|پیش ?بینی|برآورد')
SECTOR = re.compile('بخش (?!نفت)|گروه|کشاورز|صنایع|صنعت|معدن|خدمات|مصرف|سرمایه|صادرات|واردات|پژوهشکده|بانک مرکزی|صندوق|بانک جهانی|برآورد|پیش ?بینی|ماهه|نیمه|سال (?=14\\d\\d)|سالانه|ساختمان')
BAND = {'ir_sci_yoy': (3, 300), 'ir_sci_m': (-6, 30), 'ir_sci_avg': (3, 300), 'ir_unemp': (3, 25), 'ir_sci_gdp': (-35, 35), 'ir_sci_gdp_x': (-35, 35), 'ir_m2_yoy': (5, 120), 'ir_pmi_econ': (15, 85), 'ir_pmi_ind': (15, 85)}
WORDS = dict(zip('یک دو سه چهار پنج شش هفت هشت نه ده'.split(), range(1, 11)))


def clean(t):
    """One spelling for digits, decimal signs and the compound words the outlets write in many ways."""
    t = norm(html.unescape(t)).replace('\u200d', '').replace('\u200e', '').replace('\u200f', '').replace('\xad', '')
    t = re.sub(r'(?<=\d)\s?[٫/](?=\d{1,2}(?!\d))', '.', t); t = re.sub('٪|%', ' درصد ', t); t = re.sub('ماه ?های', 'ماههای', t)
    t = re.sub('نقطه ?(?:به|ی) ?نقطه(?: ?ای)?|نقطه ?ای(?![آ-ی])', 'نقطه‌ای', t).replace('\u200c', '')
    t = re.sub('(%s) ?ماه(?![آ-ی])' % '|'.join(MON), r'\1', t); t = re.sub('دوازده ?ماهه|12 ?ماهه', '12ماهه', t); t = re.sub('مهرماهی|شهریورماهی', ' ', t.replace('آذربایجان', 'استان'))
    t = re.sub('(?<![آ-ی])(%s) درصد' % '|'.join(WORDS), lambda m: '%d درصد' % WORDS[m[1]], t); t = re.sub(r'درصد(?=\d)', 'درصد ', re.sub(r'(?<=\d)درصد', ' درصد', t))
    return re.sub(r'[ \t\xa0]+', ' ', t)


def body(page):
    """Title, description and paragraphs of an article page, without menus, scripts and link lists."""
    page = re.sub(r'(?is)<(script|style|noscript|svg|nav|footer|header|aside|form|iframe)\b.*?</\1>', ' ', page)
    t = re.search(r'(?is)<h1[^>]*>(.*?)</h1>', page) or re.search(r'(?is)<title[^>]*>(.*?)</title>', page)
    title = re.sub(r'<[^>]+>', ' ', t[1]).strip() if t else ''; d = re.search(r'(?is)<meta[^>]+(?:name|property)=["\'](?:og:)?description["\'][^>]*?content=["\']([^"\']{20,})', page)
    ps = [re.sub(r'<[^>]+>', ' ', x) for _k, x in re.findall(r'(?is)<(p|li|h2|h3|td)\b[^>]*>(.*?)</\1>', page) if len(re.sub(r'<a\b.*?</a>', '', x, flags=re.S | re.I)) > 25]
    return title, '\n'.join(([d[1]] if d else []) + ps)


def published(page, url=''):
    """Publication day (Gregorian ISO), from the page's own metadata."""
    for p in (r'(?:article:published_time|datePublished|publishdate|dc\.date|og:pubdate)["\']?[^>]{0,60}?(20\d\d-\d\d-\d\d)', r'(20\d\d-\d\d-\d\d)T\d\d:\d\d[^<>]{0,120}?(?:article:published_time|datePublished)', r'"datePublished"\s*:\s*"(20\d\d-\d\d-\d\d)', r'<time[^>]+datetime=["\'](20\d\d-\d\d-\d\d)'):
        m = re.search(p, page, re.I)
        if m: return m[1]
    return None


def sentences(t): return [s.strip() for s in re.split(r'(?<!\d)[.](?!\d)|(?<=\d)[.](?=\s|$)|(?<=\D)[.](?=\D)|[!؟?؛\n]|(?<=[آ-ی])\.(?=\d{2}\D)', t) if s.strip()]


def month_of(left, pub):
    """The month a figure is about: the last one named before it, leaving out the month it is compared with."""
    x = re.sub(r'(?:نسبت به|در مقایسه با|بیشتر از|بالاتر از|پایینتر از|کمتر از|برابر|از)\s(?:\S+ ){0,3}?(?:%s)(?: (?:سال )?(?:گذشته|قبل|پیش|امسال|14\d\d))?' % '|'.join(MON), ' ', left)
    m = list(re.finditer(r'(?<![آ-ی])(%s)(?![آ-ی])(?: ?(?:سال )?(14\d\d|امسال|جاری|گذشته|قبل|پارسال))?' % '|'.join(MON), x))
    if not m: return None
    m = m[-1]; k = MON.index(m[1]) + 1; y = int(pub[:4])
    if m[2] and m[2].isdigit(): y = int(m[2])
    elif m[2] in ('گذشته', 'قبل', 'پارسال'): y -= 1
    elif k > int(pub[5:7]): y -= 1
    return '%d-%02d' % (y, k)


def season_of(left, pub):
    x = re.sub(r'(?:نسبت به|در مقایسه با|از)\s(?:\S+ ){0,3}?(?:%s)(?: (?:سال )?(?:گذشته|قبل|پیش|14\d\d))?' % '|'.join(SEA), ' ', left)
    m = list(re.finditer(r'(?<![آ-ی])(%s)(?![آ-ی])(?: ?(?:سال )?(14\d\d|امسال|جاری|گذشته|قبل|پارسال))?' % '|'.join(SEA), x))
    if not m: return None
    m = m[-1]; k = SEA.index(m[1]) + 1; y = int(pub[:4])
    if m[2] and m[2].isdigit(): y = int(m[2])
    elif m[2] in ('گذشته', 'قبل', 'پارسال'): y -= 1
    elif k * 3 > int(pub[5:7]): y -= 1
    return '%d-Q%d' % (y, k)


def fresh(p, pub):
    """Only the newest releases: a month reported within about three months of its end, a season within about seven."""
    t = int(pub[:4]) * 12 + int(pub[5:7])
    if '-Q' in p: return 0 < t - (int(p[:4]) * 12 + int(p[-1]) * 3) <= 7
    return 0 < t - (int(p[:4]) * 12 + int(p[5:7])) <= 3


NUM = r'(?<![\d.])(\d{1,3}(?:\.\d{1,2})?)(?![\d.]*\d)'


def extract(title, text, pubday):
    """{(series, period): value} the article states, each decided by the majority inside the article."""
    pub = jdate(pubday); votes = Counter(); T = clean(title); inst = 'sci' if 'مرکز آمار' in T else 'cbi' if 'بانک مرکزی' in T else None; full = T + '\n' + clean(text); headm = month_of(T, pub); heads = season_of(T, pub)
    if not headm:
        for s in sentences(full)[:4]: headm = headm or month_of(s, pub)
    part = [float(m[1]) for m in re.finditer(NUM + r' درصد', T) if ITEM.search(T[:m.start()])]      # the headline's own figure for one item ("cars: ... 166 percent") is never the whole country's
    cbi = set(); lastq = (None, 9)            # figures the same article gives to the central bank; the season of the running paragraph
    def vote(k, p, v, w=1):
        lo, hi = BAND[k]
        if p and fresh(p, pub) and lo <= v <= hi: votes[(k, p, v)] += w
    for s in sentences(full):
        q_ = season_of(s, pub); lastq = (q_, 0) if q_ else (lastq[0], lastq[1] + 1); near_q = lastq[0] if lastq[1] <= 2 else None
        if inst is None or re.search('مرکز آمار|بانک مرکزی', s):
            a, b = s.rfind('مرکز آمار'), s.rfind('بانک مرکزی'); inst = 'sci' if a > b else 'cbi' if b > a else inst
        # ---- percentages
        prev = 0
        for m in re.finditer(NUM + r' درصدی?', s):
            L, seg, R = s[:m.start()], s[prev:m.start()], s[m.end():m.end() + 45]; v = float(m[1]); st = prev; prev = m.end()
            if re.match(r'\s*واحد', R) or re.search(r'واحد\s*$|(?<![آ-ی])از\s*(?:رقم |نرخ |حدود )?$|تا\s*$', seg): continue
            i_, a, b = inst, L.rfind('مرکز آمار'), L.rfind('بانک مرکزی')
            if max(a, b) >= 0: i_ = 'sci' if a > b else 'cbi'
            after = re.match(r'\s*(?:برای|در|مربوط به)\s([^،؛.]{3,40})', R); aft = after[1] if after else ''
            # consumer prices, statistical centre, whole country
            lab = max([(x.end(), k) for k, q in (('ir_sci_yoy', 'نقطهای|نسبت به (?:ماه|مدت|زمان) مشابه سال|نسبت به (?:%s) (?:سال )?(?:گذشته|قبل|پارسال)' % '|'.join(MON)), ('ir_sci_m', 'ماهانه|نسبت به ماه (?:قبل|گذشته|پیش)|نسبت به (?:%s)(?: امسال| 14\\d\\d)?(?! (?:سال )?(?:گذشته|قبل))' % '|'.join(MON)), ('ir_sci_avg', 'سالانه|12ماهه|12 ماه منتهی')) for x in re.finditer(q, seg)] or [(0, None)])[1]
            if lab and any(abs(v - x) < 1 if x == int(x) else v == x for x in part): continue
            if lab and re.search('تورم|شاخص قیمت', L if 'تورم' in L else L + T) and i_ == 'sci' and not re.search('بیکاری|نقدینگی|رشد اقتصادی|ناخالص|مشارکت|مزد', seg):
                if not (OTHER.search(re.sub('کالاها و خدمات(?: مصرفی)?|(?:مناطق|نقاط) مختلف|شاخص قیمت کالا', '', L[max(0, L.rfind('خانوارهای کشور')):])) or OTHER.search(aft)) and not re.search('فاصله|اختلاف|تفاوت', seg) and not re.match(r'\s*(?:بیشتر|کمتر|بالاتر|پایینتر) (?:از|نسبت) (?:گروه|تورم)', R):
                    if lab == 'ir_sci_yoy' or not re.search(r'نسبت به (?:سال|دوره|مدت|تورم|نرخ|ماه)[^،]{0,30}$', seg) or lab == 'ir_sci_m' and re.search(r'نسبت به (?:ماه|%s)' % '|'.join(MON), seg) or '12ماهه' in seg or '12 ماه' in seg: vote(lab, month_of(L, pub) or headm, v)
            if lab and i_ == 'cbi': cbi.add((lab, v))
            # unemployment, whole country, 15 and over
            u = max((L.rfind(w), w) for w in ('بیکاری', 'مشارکت', 'اشتغال', 'تورم', 'جمعیت فعال'))
            if u[1] == 'بیکاری' and u[0] >= 0 and not YOUNG.search(re.sub('15 ساله و بیشتر|15 سال و بیشتر|به تفکیک .{3,45}?روستایی', '', L)) and not re.search('شهری|جوانان', aft) and not re.search(r'نسبت به[^،]*$', seg) and not re.search('واحد', R[:8]) and not re.match('\\s*(?:رشد|افزایش|کاهش|افت|بیشتر|کمتر)(?![آ-ی])', R):
                if not re.search('سال جاری|سال گذشته به|در سال ', seg) and not re.search('استان|' + PROV, T): vote('ir_unemp', season_of(L, pub) or near_q or (heads if 'بیکاری' in T else None), v)
            # quarterly output, statistical centre
            if re.search('رشد اقتصاد|ناخالص داخلی', L + seg if 'بدون نفت' not in seg else L + 'رشد اقتصاد') and i_ == 'sci' and '.' in m[1]:
                xoil = 'بدون (?:احتساب |در نظر گرفتن )?(?:بخش )?نفت|کنار (?:گذاشتن|بگذاریم)|گرفتن بخش نفت|غیرنفتی'
                scope = re.sub('برآورد(?:های|ها)? ?(?=مرکز آمار)', '', re.sub(xoil, '', L)); p = season_of(L, pub) or near_q
                near = seg + ' ' + R[:28]; neg = re.search(r'منفی\s*$', L) or re.search(r'\b(?:کاهش|افت|انقباض|کوچک)', near)
                pos = re.search(r'مثبت\s*$|رشد\s*$', L) or re.search('افزایش', near)
                if not SECTOR.search(scope) and p and (neg or pos):
                    e = re.search(xoil, seg) or re.match(r'\s*(?!و\s)(?:\S+\s){0,1}(?:%s)' % xoil, R)
                    vote('ir_sci_gdp_x' if e else 'ir_sci_gdp', p, -v if neg else v)
            # liquidity on the year, central bank
            if re.search('رشد[^،]{0,25}نقدینگی|نقدینگی[^،]{0,25}رشد', L) and 'واحد' not in R[:8] and not re.search('پایه پولی|حجم پول|تورم|شبه ?پول|پایان سال|ابتدای سال|اسفند|از آغاز|ماهانه|هدف|کانال', seg) and '.' in m[1]:
                vote('ir_m2_yoy', month_of(L, pub) or month_of(R, pub), v)
        # ---- purchasing managers' index (no percent sign)
        for m in re.finditer(r'(?:شامخ|مدیران خرید)[^،؛]{0,70}?' + r'(?<![\d.])(\d\d\.\d)(?!\d)' + r'(?! ?(?:درصد|ماه|واحد (?:کاهش|افزایش)))', s):
            w = m[0]; k = 'ir_pmi_ind' if 'صنعت' in w else 'ir_pmi_econ' if 'اقتصاد' in w else None
            if k and '.' in m[1] and not re.search('خدمات|کشاورز|ساختمان|سفارش|تولید|استخدام|موجودی|قیمت|فروش|نسبت به|(?<![آ-ی])از\\s*$', w[:-len(m[1])]): vote(k, month_of(s[:m.end()], pub) or headm, float(m[1]))
    out = {}
    for k, p in {(k, p) for k, p, _v in votes}:
        c = sorted(((n, v) for (kk, pp, v), n in votes.items() if (kk, pp) == (k, p)), reverse=True)
        if len(c) == 1 or c[0][0] > c[1][0]: out[(k, p)] = c[0][1]
    return {k: v for k, v in out.items() if (k[0], v) not in cbi}


def pick(rows):
    """One reported figure from many: rows [(outlet, url, day, value)] -> {v, n, o, u, d, alt} or None when no figure leads."""
    seen = {}
    for o, u, d, v in sorted(rows, key=lambda r: r[2]): seen.setdefault((o, v), (o, u, d, v))
    c = Counter(v for (_o, v) in seen)
    if not c: return None
    top = c.most_common(); lead = top[0]
    if len(top) > 1 and top[1][1] == lead[1]: return {'hold': [[v, n] for v, n in top]}
    f = [r for r in sorted(seen.values(), key=lambda r: r[2]) if r[3] == lead[0]]
    return {'v': lead[0], 'n': lead[1], 'o': f[0][0], 'u': f[0][1], 'd': f[0][2], 'by': sorted({r[0] for r in f}), 'alt': [[r[3], r[0], r[1], r[2]] for r in seen.values() if r[3] != lead[0]][:4]}


def untie(rows, before, jump):
    """As many outlets on one figure as on another: when only one of the two is a believable step from last month, that one leads and the other stays visible."""
    p = pick([tuple(r) for r in rows if abs(r[3] - before) <= jump])
    if not p or 'hold' in p: return None
    p['alt'] = [[r[3], r[0], r[1], r[2]] for r in rows if r[3] != p['v']][:4]; return p


def consistent(series, p, v, yoy_prev, m_year_ago, m=None):
    """The three published rates must fit: yoy now = yoy before × this month / same month last year. None when it can't be tested."""
    if None in (yoy_prev, m_year_ago, m): return None
    return abs(((1 + yoy_prev / 100) * (1 + m / 100) / (1 + m_year_ago / 100) - 1) * 100 - v) < 1.2


# ---- the total index of the Tehran exchange, from the closing reports ----
MKT_FEEDS = FEEDS + [('دنیای اقتصاد', 'https://donya-e-eqtesad.com/tags/شاخص_کل_بورس'), ('تجارت‌نیوز', 'https://tejaratnews.com/tag/شاخص-کل-بورس'), ('اقتصادنیوز', 'https://www.eghtesadnews.com/tags/شاخص_کل_بورس'), ('مهر', 'https://www.mehrnews.com/rss?kw=بورس')]
MKT = re.compile('بورس|بازار سرمایه|بازار سهام|شاخص کل')
MKT_NOT = re.compile('پیش ?بینی|فردا|بورس کالا|بورس انرژی|هفته|هفتگی|آغاز|ابتدا|دقایق|شروع|نیمه|جهانی|آمریکا|امریکا|وال ?استریت|آسیا|اروپا|لندن|دبی|عربستان|صندوق|عرضه اولیه|مجمع')
MILL = dict(zip('یک دو سه چهار پنج شش هفت هشت نه ده یازده دوازده سیزده چهارده پانزده شانزده هفده هجده نوزده بیست'.split(), range(1, 21)))
LEVEL = re.compile(r'(?<![\d.])(?:(\d{1,3}|%s) میلیون(?: و (\d{1,3}) هزار(?: و (\d{1,3}))?)?|(\d{1,3}(?:[,،٬]\d{3}){2}|\d{7,8}))(?:[.]\d+)? ?واحد(?!ی(?! ?(?:نشست|ایستاد|رسید|قرار گرفت|دست یافت)))(?! ?(?:کاهش|افزایش|افت|رشد|ریزش))' % '|'.join(sorted(MILL, key=len, reverse=True)))


def index_close(title, text, pubday):
    """(day, closing value) of the total index as one closing report states it, or None. Readings during the session, the equal-weighted index and the other market are left out."""
    pub = jdate(pubday); T = clean(title); full = T + '\n' + clean(text); day = None; end = r'پایان (?:معاملات|دادوستد|داد و ستد|کار|بازار|بورس|جلسه)|به پایان|پایان (?:داد|رساند|رسید)|ایستاد|بسته شد|آرام گرفت'
    for s in sentences(full)[:6]:                                            # the trading day the report names
        m = re.search(r'(?<!\d)(\d{1,2}) (%s)(?![آ-ی])' % '|'.join(MON), s)
        if m:
            k = MON.index(m[2]) + 1; day = '%d-%02d-%02d' % (int(pub[:4]) - (k > int(pub[5:7])), k, int(m[1])); break
    if not day and re.search('امروز', full[:900]): day = pub
    if not day or not (day <= pub): return None
    gap = (datetime.date.fromisoformat(pubday) - next((d for d in (datetime.date.fromisoformat(pubday) - datetime.timedelta(i) for i in range(5)) if jdate(d.isoformat()) == day), datetime.date(1900, 1, 1))).days
    if gap > 4: return None
    votes = Counter(); closed = re.search(end, ' '.join([T] + sentences(clean(text))[:4]))
    for s in sentences(full):
        if not re.search('شاخص|نماگر', s): continue
        for m in LEVEL.finditer(s):
            L = s[:m.start()]; i = max(L.rfind('شاخص کل'), L.rfind('شاخص بورس'), L.rfind('نماگر اصلی'), L.rfind('نماگر تالار'))
            if i < 0: continue
            near = L[i:]
            if re.search(r'هم ?وزن|فرابورس|آیفکس|کانال|مرز|محدوده|حدود|حمایت|مقاومت|سقف|ساعت|دقایق|تاریخی|دیروز|روز قبل|روز گذشته|هفته|از (?:سطح|ارتفاع|رقم)?\s*$', near) or re.search(r'ساعت \d|دقایق|ابتدا|تا این لحظه|در جریان معاملات', s): continue
            if not (closed or re.search(end, s)): continue
            v = int(re.sub(r'\D', '', m[4])) if m[4] else ((MILL.get(m[1]) or int(m[1])) * 1000000 + int(m[2] or 0) * 1000 + int(m[3] or 0))
            if 1e6 <= v < 1e8: votes[v] += 1
    if not votes: return None
    k = Counter()
    for v, n in votes.items(): k[v // 1000] += n
    top = k.most_common(2)
    if len(top) > 1 and top[0][1] == top[1][1]: return None                    # two levels in one report: neither is taken
    return day, max(v for v in votes if v // 1000 == top[0][0])


def pick_close(rows):
    """One closing value from the reports of a day: at least two outlets must agree to the thousand. rows [(outlet, url, day, value)]"""
    g = {}
    for o, u, d, v in sorted(rows, key=lambda r: r[2]): g.setdefault(int(v) // 1000, {}).setdefault(o, (u, d, v))
    G = sorted(g.items(), key=lambda x: -len(x[1]))
    if not G or len(G[0][1]) < 2 or len(G) > 1 and len(G[1][1]) == len(G[0][1]): return None
    A = G[0][1]; full = {o: r for o, r in A.items() if r[2] % 1000}; v = Counter(r[2] for r in (full or A).values()).most_common(1)[0][0]; o = next(o for o, r in A.items() if r[2] == v)
    return {'v': v, 'o': o, 'u': A[o][0], 'd': A[o][1], 'n': len(A), 'by': list(A)[:6], 'alt': [[r[2], oo, r[0], r[1]] for _k, B in G[1:3] for oo, r in list(B.items())[:1]]}


# ---- political headlines for the event map: which of two topics a headline is about
SUBJ = re.compile('ایران|تهران|هرمز|عراقچی|بقائی|برجام|هسته ?ای')
TOPIC = {'tension': re.compile('تحریم ?(?:های|ها)? ?(?:تازه|جدید|علیه|نفتی)|تحریم کرد|اسنپ ?بک|حمله|موشک|پهپاد|محاصره|درگیری|آتش بس .{0,20}(?:نقض|شکست)|(?:بستن|بسته شدن|انسداد|مسدود).{0,15}هرمز|هرمز (?:بسته|مسدود|باز نمی)|تهدید نظامی'), 'easing': re.compile('مذاکر|توافق (?!نامه همکاری)|رفع تحریم|لغو تحریم|آتش بس|گفت ?و ?گو(?:های|ی)? .{0,25}(?:آمریکا|هسته|عمان|ژنو|وین)')}
AWAY = re.compile('(?:حمله|درگیری|جنگ|تحریم).{0,25}?(?:به|در|با|علیه) (?:کوبا|اوکراین|روسیه|لبنان|غزه|سوریه|یمن|عراق(?!چی)|ونزوئلا|افغانستان|پاکستان)')          # another country's war
NOTALK = re.compile('غیر ?قابل ?مذاکره|قابل مذاکره (?:نیست|نمی)|مذاکره (?:نمی ?کنیم|نخواهیم کرد|نداریم)|(?:بن ?بست|شکست|توقف|لغو|پایان) (?:مذاکر|توافق|آتش بس)')      # the word is there, the thaw is not
NOT_POLITICS = re.compile('فوتبال|لیگ|تیم ملی|ورزش|سینما|فیلم|قیمت خودرو|سالگرد|تاریخ|کتاب|یادبود')


def topic(n):
    """Which of the two political topics a headline is about, or None."""
    return 'easing' if TOPIC['easing'].search(n) and not NOTALK.search(n) else 'tension' if TOPIC['tension'].search(n) and not AWAY.search(n) else None
