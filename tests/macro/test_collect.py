"""Altis Macro: the cloud readers on short made-up extracts in the layout of the real releases. Offline."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'scripts', 'macro')); sys.argv = ['x']
import collect as c
bad = 0
def ok(n, x):
    global bad; print('ok  ' if x else 'FAIL', n); bad += not x
known = {}; v = 100.0
for i in range(24): known[c.per('1403-01', i)] = round(v, 1); v *= 1.03
nxt = '1405-01'; x = round(known['1404-12'] * 1.041, 1); s1 = sum(known[c.per(nxt, -i)] for i in range(1, 12)) + x; s0 = sum(known[c.per(nxt, -i)] for i in range(12, 24))
rate = lambda a, b: '%.1f' % ((a / b - 1) * 100)
flip = lambda t: t.split('.')[0][::-1] + '/' + t.split('.')[1]   # the way the PDF's digits come out
text = lambda f: 'index %s, on the month %s, on the year %s, twelve months %s' % (f('%.1f' % x), f(rate(x, known['1404-12'])), f(rate(x, known['1404-01'])), f(rate(s1, s0)))
ok('CPI, digits in order', c.cpi_index(text(str), known) == (nxt, x)); ok('CPI, digits reversed', c.cpi_index(text(flip), known) == (nxt, x))
ok('CPI, a wrong rate is refused', c.cpi_index(text(str).replace('month ' + rate(x, known['1404-12']), 'month 9.9'), known) is None)
row = lambda l, a, b, d, g: [l[0], l[1], a, b, d, g]
T = [['', '', 'شهريور', 'اسفند', 'شهريور', 'x'], ['', '', 1404, 1404, 1405, 'y'], row(('پايه پولي (1)', 'پايه پولي از سمت منابع'), 100., 120., 150., 50.), row(('نقدينگي', ''), 1000., 1100., 1300., 30.), row(('پول', ''), 200., 210., 220., 10.)]
r = c.money_table(T); ok('money table', r['ir_mb'] == {'1404-06': 10., '1404-12': 12., '1405-06': 15.} and r['ir_m2']['1405-06'] == 130.)
T[2][5] = 40.
try: c.money_table(T); ok('money, a wrong growth is refused', False)
except ValueError: ok('money, a wrong growth is refused', True)
ok('policy rates', c.policy_rows('<tr><td>۱۴۰۵/۱۰/۰۳</td><td>33.20</td><td>32</td><td>34</td><td>26</td></tr>') == [('1405-10-03', [33.2, 32., 34.])])
print(bad, 'failed'); sys.exit(1 if bad else 0)
