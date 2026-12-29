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
ok('links and paragraphs', n.body('<h1> عنوان </h1><nav><li>فهرست بلند بلند بلند بلند بلند</li></nav><p>یک جملهٔ به‌اندازهٔ کافی بلند برای خواندن</p>')[0] == 'عنوان')
# ---- the Chamber's table
v = {'prod': (50, 46, 47, 45), 'ord': (48, 44, 45, 43), 'spd': (52, 50, 49, 48), 'inv': (41, 38, 40, 37), 'emp': (49, 47, 48, 46), 'pin': (90, 88, 90, 88), 'pout': (74, 72, 74, 72)}
w = {'prod': .25, 'ord': .3, 'spd': .15, 'inv': .1, 'emp': .2}; head = [round(sum(v[k][i] * w[k] for k in w), 1) for i in range(4)]; N = {'prod': 'میزان تولید محصول', 'ord': 'میزان سفارشات جدید', 'spd': 'سرعت انجام و تحویل سفارش', 'inv': 'موجودی مواد اولیه', 'emp': 'میزان استخدام', 'pin': 'قیمت مواد اولیه', 'pout': 'قیمت محصولات'}
T = lambda h: 'شاخص مدیران خرید کل اقتصاد در آذر %s شد\n' % h[3] + '\n'.join(['شامخ کل اقتصاد' + ' '.join('%.1f' % z for z in h)] + [N[k] + ' '.join('%.1f' % z for z in v[k]) for k in v])
t = r.pmi_tables(T(head)); ok('PMI table', t.get('econ', {}).get('head') == head and r.pmi_order(t, T(head))['econ']['pin'][3] == 88, t); ok('PMI table whose headline does not fit its parts is refused', r.pmi_tables(T([z + 2 for z in head])) == {})
print(bad, 'failed'); sys.exit(1 if bad else 0)
