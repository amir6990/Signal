"""Altis Macro: figures taken from the news. Short made-up sentences in the wording the outlets use; every number here is invented. Offline."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'scripts', 'macro')); sys.argv = ['x']
import collect as c, news as n, readers as r
bad = 0
def ok(name, x, got=None):
    global bad; print('ok  ' if x else 'FAIL', name, '' if x else got); bad += not x
def ex(title, text, day='2026-12-24'): return n.extract(title, text, day)      # 3 Dey 1405
ok('calendar', c.jdate('2026-12-24') == '1405-10-03' and c.jdate('2025-03-20') == '1403-12-30' and c.jdate('2025-03-21') == '1404-01-01')
A = 'مرکز آمار ایران اعلام کرد تورم ماهانه خانوارهای کشور در آذرماه ۱۴۰۵ به ۵.۲ درصد رسید. تورم نقطه‌به‌نقطه خانوارهای کشور در این ماه ۹۴.۱ درصد است که نسبت به ماه قبل ۲.۴ واحد درصد افزایش داشته است. نرخ تورم سالانه خانوارهای کشور در آذرماه به ۸۳.۶ درصد رسید.'
x = ex('تورم آذر اعلام شد', A); ok('three rates of one month kept apart', x == {('ir_sci_m', '1405-09'): 5.2, ('ir_sci_yoy', '1405-09'): 94.1, ('ir_sci_avg', '1405-09'): 83.6}, x)
x = ex('تورم آذر', 'به گزارش مرکز آمار، تورم نقطه‌ای گروه خوراکی‌ها در آذر به ۱۱۷.۳ درصد و تورم سالانه دهک دهم به ۸۰.۴ درصد رسید. تورم نقطه‌ای استان تهران در آذر ۷۱.۲ درصد بود.'); ok('groups, deciles and provinces are left out', x == {}, x)
x = ex('بانک مرکزی: تورم آذر', 'بانک مرکزی اعلام کرد تورم نقطه‌به‌نقطه در آذرماه ۱۴۰۵ به ۸۸.۲ درصد رسید.'); ok('a central bank rate is not taken as the statistical centre\'s', x == {}, x)
x = ex('دو روایت از تورم', 'مرکز آمار ایران تورم نقطه‌به‌نقطه خانوارهای کشور در آذر را ۹۴.۱ درصد اعلام کرد. بانک مرکزی تورم نقطه‌به‌نقطه آذر را ۸۸.۲ درصد گزارش داد.'); ok('both institutions in one article', x == {('ir_sci_yoy', '1405-09'): 94.1}, x)
x = ex('نرخ بیکاری پاییز', 'مرکز آمار ایران نرخ بیکاری جمعیت ۱۵ ساله و بیشتر در پاییز ۱۴۰۵ را ۸.۳ درصد اعلام کرد که ۰.۵ واحد درصد بیشتر از پاییز سال قبل است. نرخ بیکاری جوانان ۱۵ تا ۲۴ ساله در پاییز ۲۱.۱ درصد بود. نرخ بیکاری در پاییز ۱۴۰۵ حدود ۶.۴ درصد رشد داشته است.', '2027-01-20'); ok('unemployment: whole country only, changes ignored', x == {('ir_unemp', '1405-Q3'): 8.3}, x)
x = ex('نرخ بیکاری آذربایجان شرقی', 'به گزارش مرکز آمار نرخ بیکاری در پاییز ۱۴۰۵ به ۶.۶ درصد رسید.', '2027-01-20'); ok('a province in the headline', x == {}, x)
x = ex('رشد اقتصادی پاییز', 'مرکز آمار ایران اعلام کرد رشد اقتصادی کشور در پاییز ۱۴۰۵ با احتساب نفت منفی ۷.۴ درصد و بدون نفت منفی ۲.۹ درصد بوده است.', '2027-02-20'); ok('growth with and without oil', x == {('ir_sci_gdp', '1405-Q3'): -7.4, ('ir_sci_gdp_x', '1405-Q3'): -2.9}, x)
x = ex('رشد نقدینگی', 'بانک مرکزی اعلام کرد رشد نقطه‌به‌نقطه نقدینگی در پایان آذر ۱۴۰۵ به ۴۹.۳ درصد رسید.'); ok('liquidity', x == {('ir_m2_yoy', '1405-09'): 49.3}, x)
x = ex('شامخ آذر', 'شاخص مدیران خرید کل اقتصاد در آذرماه به ۴۶.۲ رسید. شامخ صنعت در آذر ۴۵.۱ واحد شد. شاخص سفارشات جدید ۴۴.۰ بود.'); ok('PMI headline and industry only', x == {('ir_pmi_econ', '1405-09'): 46.2, ('ir_pmi_ind', '1405-09'): 45.1}, x)
x = ex('تورم', A, '2027-08-20'); ok('an old month is not news', x == {}, x)
p = n.pick([('الف', 'u1', '2026-12-24', 94.1), ('ب', 'u2', '2026-12-24', 94.1), ('پ', 'u3', '2026-12-25', 94.7)]); ok('the figure most outlets give leads, the other stays visible', p['v'] == 94.1 and p['n'] == 2 and p['alt'][0][0] == 94.7, p)
p = n.pick([('الف', 'u1', '2026-12-24', 94.1), ('ب', 'u2', '2026-12-24', 94.7)]); ok('a tie is held back', 'hold' in p, p)
x = ex('خودرو در آینه آمار؛ تورم نقطه‌ای به ۱۶۶ درصد رسید', 'به گزارش مرکز آمار ایران، تورم نقطه‌ای در آذر به ۱۶۶.۴ درصد رسید. تورم نقطه‌ای خانوارهای کشور در آذر ۹۴.۹ درصد است.'); ok('the headline figure of one item is not the whole country', x == {('ir_sci_yoy', '1405-09'): 94.9}, x)
x = ex('۹۴.۹ درصد؛ تورم نقطه به نقطه آذرماه/ تورم خوراکی‌ها به مرز ۱۲۰ درصد رسید', 'به گزارش مرکز آمار ایران، تورم نقطه‌ای خانوارهای کشور در آذر ۹۴.۹ درصد است.'); ok('a whole-country figure named before the item stays', x == {('ir_sci_yoy', '1405-09'): 94.9}, x)
R = [('الف', 'u1', '2026-12-30', 166.4), ('ب', 'u2', '2026-12-29', 94.9)]; p = n.untie(R, 91.0, 15); ok('a tie goes to the only believable step', p['v'] == 94.9 and p['alt'] == [[166.4, 'الف', 'u1', '2026-12-30']], p)
ok('two believable figures stay held', n.untie([('الف', 'u1', '2026-12-30', 94.1), ('ب', 'u2', '2026-12-29', 94.9)], 91.0, 15) is None)
import events as ev
Q = lambda t: ev.topic(c.norm(t)); ok('political headlines: another country\'s war and a refused talk are not counted', [Q(t) for t in ('امنیت مردم ایران موضوعی غیرقابل‌مذاکره است', 'دلیل حمله آمریکا به کوبا، نگرانی از ایران بود', 'عراقچی: مذاکره نمی‌کنیم')] == [None] * 3 and Q('حمله اسرائیل به ایران') == 'tension' and Q('مذاکره مستقیم ایران با آمریکا') == 'easing')
ok('links and paragraphs', n.body('<h1> عنوان </h1><nav><li>فهرست بلند بلند بلند بلند بلند</li></nav><p>یک جملهٔ به‌اندازهٔ کافی بلند برای خواندن</p>')[0] == 'عنوان')
# ---- the Chamber's table
v = {'prod': (50, 46, 47, 45), 'ord': (48, 44, 45, 43), 'spd': (52, 50, 49, 48), 'inv': (41, 38, 40, 37), 'emp': (49, 47, 48, 46), 'pin': (90, 88, 90, 88), 'pout': (74, 72, 74, 72)}
w = {'prod': .25, 'ord': .3, 'spd': .15, 'inv': .1, 'emp': .2}; head = [round(sum(v[k][i] * w[k] for k in w), 1) for i in range(4)]; N = {'prod': 'میزان تولید محصول', 'ord': 'میزان سفارشات جدید', 'spd': 'سرعت انجام و تحویل سفارش', 'inv': 'موجودی مواد اولیه', 'emp': 'میزان استخدام', 'pin': 'قیمت مواد اولیه', 'pout': 'قیمت محصولات'}
T = lambda h: 'شاخص مدیران خرید کل اقتصاد در آذر %s شد\n' % h[3] + '\n'.join(['شامخ کل اقتصاد' + ' '.join('%.1f' % z for z in h)] + [N[k] + ' '.join('%.1f' % z for z in v[k]) for k in v])
t = r.pmi_tables(T(head)); ok('PMI table', t.get('econ', {}).get('head') == head and r.pmi_order(t, T(head))['econ']['pin'][3] == 88, t); ok('PMI table whose headline does not fit its parts is refused', r.pmi_tables(T([z + 2 for z in head])) == {})
# ---- the exchange's total index from the closing reports
I = n.index_close
A = 'شاخص کل بورس تهران در پایان معاملات امروز شنبه ۳۰ آذر با افت ۱۲ هزار و ۳۴۵ واحدی به کانال ۹ میلیون و ۸۷۶ هزار واحد عقب نشست.\nشاخص کل با کاهش ۱۲ هزار و ۳۴۵ واحدی معادل ۰.۱۲ درصد در ارتفاع ۹ میلیون و ۸۷۶ هزار و ۵۴۳ واحد ایستاد. شاخص کل هم‌وزن به رقم سه میلیون و ۲۱۰ هزار و ۹۸۷ واحد رسید. شاخص کل فرابورس به ۹۸ هزار و ۷۶۵ واحد رسید.'
x = I('گزارش بورس امروز ۳۰ آذر ۱۴۰۵', A, '2026-12-21'); ok('closing index', x == ('1405-09-30', 9876543), x)
x = I('گزارش بورس امروز ۳۰ آذر ۱۴۰۵', A + '\nشاخص کل بورس تهران تا ساعت ۹:۴۸ به سطح ۹ میلیون و ۷۰۰ هزار و ۱۲۳ واحد رسید.', '2026-12-21'); ok('a reading during the session on the same page is left out', x == ('1405-09-30', 9876543), x)
x = I('ریزش شاخص کل بورس امروز ۳۰ آذر', 'شاخص کل بورس تهران در ساعت ۱۰:۰۳ به رقم ۹ میلیون و ۷۰۰ هزار و ۱۲۳ واحد رسید.', '2026-12-21'); ok('a mid-session report is not a close', x is None, x)
x = I('رشد بورس', 'شاخص کل بورس امروز شنبه ۳۰ آذر به ارتفاع ۹ میلیون و ۷۰۰ هزار و ۱۲۳ واحد رسید.', '2026-12-21'); ok('nor one that does not say the session is over', x is None, x)
x = I('پایان بورس امروز ۳۰ آذر ۱۴۰۵', 'شاخص کل بورس در پایان معاملات به ۹٬۸۷۶٬۵۴۳٫۲۱ واحد رسید، در حالی که شاخص کل هم‌وزن ۱۰٬۲۶۰٫۲۰ واحد افزایش یافت.', '2026-12-21'); ok('figure written with separators', x == ('1405-09-30', 9876543), x)
x = I('پایان بورس امروز', 'شاخص کل در پایان معاملات چهارشنبه ۲۵ آذر به ۹ میلیون و ۸۷۶ هزار و ۵۴۳ واحد رسید.', '2026-12-28'); ok('an old day is not today\'s close', x is None, x)
ok('one outlet is not enough', n.pick_close([('الف', 'u', '2026-12-21', 9876543)]) is None)
p = n.pick_close([('الف', 'u1', '2026-12-21', 9876000), ('ب', 'u2', '2026-12-21', 9876543), ('پ', 'u3', '2026-12-21', 9812000)]); ok('two agree to the thousand; the third stays visible', p and p['v'] == 9876543 and p['n'] == 2 and p['alt'][0][0] == 9812000, p)
import datetime
page = lambda t, day: '<html><head><meta property="article:published_time" content="%sT10:00:00Z"></head><h1>%s</h1><p>%s</p></html>' % (day, 'پایان بورس امروز', t)
def web(L): return lambda u, *a, **k: ('<a href="/news/1000001/a">پایان بورس امروز</a>' if 'tejarat' in u else '<a href="/news/1000002/b">پایان بورس امروز</a>') if '/tag' in u else L[u] if u in L else '<rss></rss>'
T = lambda d, v: 'شاخص کل بورس در پایان معاملات امروز %s به %s واحد رسید.' % (d, v)
def run(now, L, st, off=()):
    c.NOW = datetime.datetime.fromisoformat(now + 'T12:00:00+00:00'); c.get = web(L); return c.read_index({'news': st, 'pts': {}, 'official': {'ir_tse': set(off)}})[0]
E1, E2 = 'https://tejaratnews.com/news/1000001/a', 'https://donya-e-eqtesad.com/news/1000002/b'; st = {}
r = run('2026-12-21', {E1: page(T('۳۰ آذر', '۹ میلیون و ۸۷۶ هزار و ۵۴۳'), '2026-12-21'), E2: page(T('۳۰ آذر', '۹ میلیون و ۸۷۶ هزار'), '2026-12-21')}, st); ok('nothing is entered while the month is running', r == {}, r)
r = run('2026-12-23', {}, st); ok('at the turn of the month its last close becomes the month\'s figure', list(r) == [('ir_tse', '1405-09')] and r[('ir_tse', '1405-09')]['v'] == 9876543, r); ok('only one day is kept', list(st['idx']['days']) == ['1405-09-30'], st)
print(bad, 'failed'); sys.exit(1 if bad else 0)
