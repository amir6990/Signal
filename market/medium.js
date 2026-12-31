/* Altis · the weekly medium-term buy list (docs/MEDIUM_TERM.md, scripts/market/engine/desk/medlist.py): bought at the close of any of the 7
 * sessions after the list, sold at the close of the 21st session after it. This file decides only which lists are open now and words
 * them; the page (forecast.js), its Excel file and the Telegram bot (hub-telegram/altis.js) read the same answer from it.
 * Loaded by the page (window.AltisMedium) and by the bot and the tests (module.exports). */
(function (root) {
  'use strict';
  var node = typeof module === 'object' && module.exports, J = node ? require('./jcal.js') : root.MKJ;
  var CLOSE = 750;                                      // the exchange closes at 12:30 Tehran
  function teh(now) { var d = new Date(now + 210 * 6e4); return { t: J.gd(d.getUTCFullYear() * 1e4 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate()), m: d.getUTCHours() * 60 + d.getUTCMinutes() }; }
  function steps(C, a, z) { var n = 0; for (var k = a; k < z && n < 400; k = C.next(k)) n++; return n; }
  /* med: forecast.json's med. o = {now, cal, quiet}. Each list that is still of use, newest first:
   * D list day, e first and w last buying session, x sale session; buy: may still be bought; left: buying sessions still open, counting
   * today's until its close; sell: today is the sale session. A list whose sale session has closed is gone. */
  function view(med, o) {
    if (!med || !med.rule || !Array.isArray(med.lists)) return null;
    var R = med.rule, C = J.sessions(o.cal, o.quiet || []), N = teh(o.now), out = [];
    med.lists.forEach(function (L) {
      var D = J.gd(L.d); if (D == null) return;
      var e = C.next(D), w = J.exit(C, e, R.win - 1), x = J.exit(C, D, 1 + R.H), done = N.m >= CLOSE;
      if (N.t > x) return;
      var from = N.t < e ? e : C.is(N.t) && !(done) ? N.t : C.next(N.t), buy = N.t < w || (N.t === w && !done);
      out.push({ L: L, D: D, e: e, w: w, x: x, buy: buy, left: buy ? steps(C, from, w) + 1 : 0, sell: N.t === x, hold: N.t >= e, toSale: N.t < x ? steps(C, C.is(N.t) ? N.t : C.next(N.t), x) : 0 });
    });
    out.sort(function (a, b) { return b.D - a.D; });
    return { rule: R, rec: med.rec || null, stop: med.stop || null, gap: med.gap || [], lists: out, open: out.filter(function (v) { return v.buy; }), ends: (med.lists || []).filter(function (L) { return L.end; }), next: nextDay(C, N) };
  }
  // the next list comes after the close of the first session of the next week
  function nextDay(C, N) { var k = C.next(N.t), w = function (x) { return Math.floor((x - J.dow(x)) / 7); }, i = 0; while (w(k) === w(N.t) && i++ < 12) k = C.next(k); return k; }
  var OK = { inst60: 'خرید خالص حقوقی در ۶۰ جلسه', pow60: 'سرانهٔ خرید حقیقی به فروش در ۶۰ جلسه', rev250: 'سهم‌های عقب‌مانده در یک سال', slow: 'روند بالای میانگین ۲۰۰ روزه', rank20: 'رتبه‌بندی فعلی میز اقدام', ridgeP: 'مدل خطی با قیمت', ridgePF: 'مدل خطی با قیمت و حقیقی و حقوقی', gbmPF: 'مدل درختی با قیمت و حقیقی و حقوقی' };
  function avgEnd(v) { var a = []; v.forEach(function (L) { L.end.forEach(function (r) { if (typeof r[2] === 'number') a.push([r[1], r[2]]); }); }); return a.length ? { n: v.length, net: a.reduce(function (s, r) { return s + r[0]; }, 0) / a.length, adv: a.reduce(function (s, r) { return s + r[1]; }, 0) / a.length } : null; }

  /* ---------- the page's section ---------- */
  // X: the page's own helpers {b, fa, num, pct, esc, tone, tbl, symCell, row, panel, toman, S}; part: 'buy' | 'sell' | '' (both)
  function html(V, X, part) {
    if (!V) return '';
    var b = X.b, fa = X.fa, pct = X.pct, day = function (k) { return J.day(k) + ' ' + fa(J.toJ(k)); }, R = V.rule, r = V.rec, out = '';
    var P = function (d) { return r && r.rows ? r.rows.filter(function (q) { return q.d === d; })[0] : null; }, a = P(1), z = P(R.win);
    if (part !== 'sell') {
      out += '<h3 class="fch">خرید میان‌مدت · نگه‌داری حدود یک ماه · ' + (V.open.length ? fa((V.open[0].keep || V.open[0].L.items).length) + ' نماد' : 'الان بازهٔ خریدی باز نیست') + '</h3>';
      if (V.stop) out += '<p class="note"><b class="crit">این سیگنال متوقف شد.</b> ' + fa(V.stop.n) + ' فهرست آخرِ تمام‌شده به‌طور میانگین ' + pct(V.stop.adv, 1) + ' نسبت به سهم‌های دیگر بازده داشتند، پس فهرست تازه ساخته نمی‌شود.</p>';
      else if (!V.open.length) out += '<p class="note">فهرست بعدی پس از پایان معاملات ' + b(day(V.next)) + ' ساخته می‌شود؛ هر هفته یک فهرست.</p>';
      if (V.open.length && X.score) out += X.score('M');
      V.open.forEach(function (v, i) { out += i ? '<details class="fcwhy"' + (Object.keys(X.S.open).some(function (q) { return X.S.open[q] && q.indexOf('m' + i) === 0; }) ? ' open' : '') + '><summary>فهرست هفتهٔ قبل (' + day(v.D) + ')؛ خرید تا ' + day(v.w) + ' · ' + fa((v.keep || v.L.items).length) + ' نماد</summary>' + list(v, X, 'm' + i, V) + '</details>' : list(v, X, 'm0', V); });
      if (V.open.length && X.vx) out += X.out(X.vx.out.filter(function (o) { return o.frame === 'month'; }));
      // sessions whose individual / institutional figures reached neither store (medlist.py names them)
      if (V.gap && V.gap.length) out += '<p class="note"><b class="crit">دادهٔ ناقص:</b> خرید و فروش حقیقی و حقوقی جلسهٔ ' + V.gap.map(function (d) { return fa(J.toJ(J.gd(d))); }).join('، ') + ' هنوز نرسیده است و خودکار دوباره خوانده می‌شود.</p>';
      if (r) out += record(V, X, a, z);
    }
    var S = V.lists.filter(function (v) { return v.hold && !v.buy || v.sell; });
    if (part !== 'buy' && S.length) out += '<h3 class="fch">فروش میان‌مدت</h3>' + X.tbl([
      { h: 'فهرست خرید', f: function (v) { return day(v.D); } }, { h: 'فروش در پایانی', f: function (v) { return b(day(v.x)) + (v.sell ? ' <b class="crit">امروز</b>' : '<br><span class="dim">' + fa(v.toSale) + ' جلسه مانده</span>'); } },
      { h: 'نمادها', f: function (v) { return '<span class="fcw">' + v.L.items.map(function (o) { return X.esc(o.s); }).join('، ') + '</span>'; } }], S) + '<p class="dim">فقط برای کسی که از همان فهرست خریده است. اگر آن روز صف فروش یا نماد بسته بود، اولین جلسه‌ای که فروش شد.</p>';
    return out;
  }
  function list(v, X, k, V) {
    var b = X.b, fa = X.fa, S = X.S, day = function (d) { return J.day(d) + ' ' + fa(J.toJ(d)); }, all = S.open[k + 'all'], A = v.keep || v.L.items, rows = all ? A : A.slice(0, 20), cap = V.rule.cap;
    var chg = function (o) { var q = X.row(o.s), p = X.px ? X.px(o.s) : q && q.p; return p > 0 ? { p: p, c: p / o.p - 1 } : null; };
    var h = '<p><b>از ' + day(v.e) + ' تا ۱۲:۳۰ ' + day(v.w) + '</b> در قیمت پایانیِ هر جلسه‌ای که خواستید بخرید؛ ' + (v.left === 1 ? 'یک جلسه مانده' : fa(v.left) + ' جلسه مانده') + '. همه را در پایانی <b>' + day(v.x) + '</b> بفروشید، هر روزی که خریده باشید. در صف خرید نخرید' + (cap ? ' و از سقف قیمت بالاتر نروید' : '') + '. تعطیلی رسمیِ پیش رو این تاریخ‌ها را عقب می‌برد.</p>';
    if (v.L.off) h += '<p class="note"><b>' + fa(v.L.off.s.length) + ' نماد این فهرست تا پایان بازهٔ خرید «نخر» می‌مانند، هر قیمتی که داشته باشند</b> (' + (v.L.off.on || [[v.L.off.d, v.L.off.s.length]]).map(function (q) { return fa(q[1]) + ' نماد از ' + fa(J.toJ(J.gd(q[0]))); }).join(' و ') + '): ' + v.L.off.s.map(X.esc).join('، ') + '. هنگام ساخت فهرست، خرید و فروش حقیقی و حقوقیِ ' + fa(v.L.off.miss.length) + ' جلسه نرسیده بود و با دادهٔ کامل، این نمادها در آن نمی‌مانند. یعنی خرید تازه نکنید؛ دستور فروش نیست و اگر خریده‌اید، روز فروش همان ' + fa(J.toJ(v.x)) + ' است.</p>';
    h += X.tbl([{ h: 'نماد', f: function (o) { return X.symCell(o.s, o.c); } },
      { h: 'بازهٔ خرید', f: function () { return '<b class="good">بخر</b> ' + fa(J.toJ(v.e)) + ' تا <b>' + fa(J.toJ(v.w)) + '</b><span class="mob"><br><span class="dim">فروش ' + fa(J.toJ(v.x)) + '</span></span>'; } },
      cap ? { h: 'حداکثر قیمت خرید', l: 1, f: function (o) { return b(X.num(Math.floor(o.p * (1 + cap)))) + '<br><span class="dim">روز فهرست ' + X.num(o.p) + '</span>'; } } : { h: 'قیمت روز فهرست', l: 1, f: function (o) { return b(X.num(o.p)); } },
      { h: 'قیمت اکنون', l: 1, f: function (o) { var q = chg(o); return q ? b(X.num(q.p)) + (cap && q.c > cap ? ' <span class="crit">بالاتر از سقف؛ نخرید</span>' : '') + ' <span class="' + (q.c >= 0 ? 'good' : 'crit') + '">' + X.pct(q.c, 1) + '</span>' : '<span class="muted">—</span>'; } },
      { h: 'فروش', f: function () { return 'پایانی <b>' + day(v.x) + '</b>'; } },
      X.q ? { h: 'صف محتمل', f: function (o) { return X.q(o.s) + (X.warn && X.warn(o.s) ? '<br><span class="crit">خطر صف فروش بیشتر از معمول</span>' : ''); } } : null,
      { h: 'ارزش معاملهٔ روزانه', l: 1, f: function (o) { return b(X.toman(o.v)); } }].filter(Boolean), rows,
      function (o, i, n) { return S.open[k + i] ? '<tr class="fcx"><td colspan="' + n + '">' + X.panel('s:' + o.s, o.c, { base: v.L.d, px: o.p, h: 0, fan: [], lines: [{ y: o.p, cls: 'en', t: 'قیمت روز فهرست' }] }, null) + '</td></tr>' : ''; }, function (o, i) { return k + i; });
    if (A.length > 20) h += '<button type="button" class="more" data-fc="open" data-k="' + k + 'all">' + (all ? 'فقط ۲۰ نماد پرمعامله‌تر' : 'همهٔ ' + fa(A.length) + ' نماد') + '</button>';
    return h + '<p class="dim">ترتیب جدول ارزش معاملات است، نه کیفیت سیگنال. درصد کنار قیمت از روز فهرست حساب شده و اگر سهم در این فاصله مجمع یا افزایش سرمایه داشته باشد گویا نیست. خط تیره یعنی قیمت اکنون آن نماد در دیدهٔ بازار Altis نیست. صندوق‌های سهامی، بخشی و املاک هم در آزمون بودند و می‌توانند در فهرست باشند؛ صندوق‌های درآمد ثابت و اوراق نیستند.' + (v.L.cut ? ' ' + fa(v.L.cut.s.length) + ' صندوق درآمد ثابت از این فهرست برداشته شد: ' + v.L.cut.s.map(X.esc).join('، ') + '.' : '') + '' + (v.L.miss ? ' خرید و فروش حقیقی و حقوقیِ ' + fa(v.L.miss) + ' جلسه از ۲۰ جلسهٔ پیش از این فهرست به سامانه نرسیده بود؛ در آزمون، نبود ۸ جلسه برتری را از ۱٫۱ تا ۱٫۹ به ۱٫۰ تا ۱٫۶ واحد درصد رساند.' : '') + '</p>';
  }
  function record(V, X, a, z) {
    var b = X.b, fa = X.fa, pct = X.pct, num = X.num, r = V.rec, t = r.trade, R = V.rule, E = avgEnd(V.ends);
    var c = function (e, k) { return function (q) { return b(pct(q[e][k], 1), X.tone(q[e][k])); }; };
    return '<p class="note">برتری این فهرست کوچک است: از ۱۴۰۰ پس از هزینه، بسته به روز خرید ' + b(num(z.y1400.exc * 100, 1) + ' تا ' + num(a.y1400.exc * 100, 1)) + ' واحد درصد در هر دوره بهتر از سهم‌های دیگرِ همان روز، و در ۱۲ ماه اخیر ' + b(num(z.m12.exc * 100, 1) + ' تا ' + num(a.m12.exc * 100, 1)) + '. هرچه زودتر در بازه بخرید، بهتر بوده است.</p>' +
      '<details class="fcwhy"><summary>سابقه، شرط لغو و چیزهایی که آزموده نشد</summary>' +
      '<p>آزمون رو‌به‌جلو با ' + fa(r.lists) + ' فهرست هفتگی از ' + fa(J.toJ(J.gd(r.from_))) + ' تا ' + fa(J.toJ(J.gd(r.asOf))) + '، پس از هزینهٔ ' + pct(r.cost, 2, false) + ' و بدون روزهای صف خرید.' + (r.nofix ? ' صندوق‌های درآمد ثابت و اوراق در آزمون نبودند.' : '') + ' «برتری» یعنی فاصله با سهم‌های نقدشوندهٔ همان روز که در فهرست نبودند.</p>' +
      X.tbl([{ h: 'خرید در', f: function (q) { return 'جلسهٔ ' + fa(q.d); } }, { h: 'خالص از ۱۴۰۰', l: 1, f: c('y1400', 'net') }, { h: 'برتری از ۱۴۰۰', l: 1, f: c('y1400', 'exc') }, { h: 'خالص ۱۲ ماه', l: 1, f: c('m12', 'net') }, { h: 'برتری ۱۲ ماه', l: 1, f: c('m12', 'exc') }, { h: 'احتمال شانس', l: 1, f: function (q) { return b(pct(q.p, 1, false)); } }], r.rows) +
      '<ul class="fcl"><li>از ۱۴۰۰، ' + pct(t.hit, 0, false) + ' خریدها سود داد (سهم‌های دیگر ' + pct(t.hit0, 0, false) + ')؛ میانگین ' + pct(t.avg, 1) + ' در برابر ' + pct(t.avg0, 1) + '. در ۱۰٪ بدترین خریدها زیان ' + pct(-t.p10, 0, false) + ' یا بیشتر بود.</li>' +
      '<li>' + pct(t.lose, 0, false) + ' فهرست‌ها در کل زیان دادند و بدترین فهرست ' + pct(t.worst, 0) + ' بود. نتیجه مال کل فهرست است، نه تک‌تک نمادها.</li>' +
      '<li><b>سقف قیمت:</b> ' + (R.cap ? pct(R.cap, 0, false) + ' بالاتر از قیمت روز فهرست. ' : 'ندارد. ') + 'سقف ۱۰٪ بالاتر از قیمت روز فهرست آزموده شد و ' + (capOf(r) < R.win ? 'بازهٔ خرید را به ' + fa(capOf(r)) + ' جلسه کوتاه کرد' : 'نتیجه فرق محسوسی نکرد') + '.</li>' +
      '<li><b>لغو و حد ضرر:</b> هیچ شرط لغو یا حد ضرری آزموده نشده؛ در آزمون هر خرید تا روز فروش نگه داشته شد. اگر روز خرید صف خرید یا نماد بسته بود، آن روز خریدی نیست.</li>' +
      '<li><b>نگه‌داری ۲، ۳ و ۶ ماه:</b> از ' + fa(r.cases) + ' حالت، نگه‌داری ۲ و ۳ ماه بازهٔ خرید قابل قبولی نداد. حالت ۶ ماه آزمون را گذراند، ولی همهٔ فهرست‌های آن از بازگشایی بازار در اردیبهشت ۱۴۰۵ به بعد از سهم‌های دیگر عقب مانده‌اند؛ کنار گذاشته شد.</li>' +
      (E ? '<li><b>نتیجهٔ واقعی فهرست‌های منتشرشده:</b> ' + fa(E.n) + ' فهرست تمام شده، میانگین خالص ' + pct(E.net, 1) + ' و برتری ' + pct(E.adv, 1) + '.</li>' : '<li>هنوز هیچ فهرست منتشرشده‌ای به روز فروش نرسیده است؛ نتیجهٔ واقعی همین‌جا می‌آید.</li>') +
      '<li><b>توقف خودکار:</b> اگر ۱۳ فهرست آخر به‌طور میانگین ۱ واحد درصد، یا ۲۶ فهرست آخر نیم واحد درصد از سهم‌های دیگر عقب بماند، فهرست تازه ساخته نمی‌شود.</li></ul></details>';
  }
  function capOf(r) { var q = (r.methods || []).filter(function (x) { return x.sig === 'gbmPF' && x.H === r.H; })[0]; return q ? q.cap : 0; }

  /* ---------- Excel ---------- */
  function sheets(V, X) {
    if (!V) return []; var j = function (k) { return X.fa(J.toJ(k)); }, r = V.rec, o = [], v0 = function (v) { return typeof v === 'number' && isFinite(v) ? v : null; };
    var rows = []; V.lists.forEach(function (v) { v.L.items.forEach(function (q) { var p = X.row(q.s); rows.push([q.s, (p && p.n) || '', v.buy ? (v.keep && v.keep.indexOf(q) < 0 ? 'نخر' : 'بخر') : v.sell ? 'فروش امروز' : 'نگه‌داری', j(v.D), j(v.e), j(v.w) + ' ۱۲:۳۰', j(v.x), v0(q.p), V.rule.cap ? Math.floor(q.p * (1 + V.rule.cap)) : null, p ? v0(p.p) : null, V.rule.H, 'ندارد؛ آزموده نشده', v0(q.v)]); }); });
    o.push(['خرید میان‌مدت', ['نماد', 'نام', 'حکم', 'روز فهرست', 'خرید از', 'خرید تا', 'فروش در پایانی', 'قیمت روز فهرست', 'حداکثر قیمت خرید', 'قیمت اکنون', 'نگه‌داری (جلسه)', 'حد ضرر و شرط لغو', 'ارزش معاملهٔ روزانه (ریال)'], rows, []]);
    if (r) {
      o.push(['آزمون میان‌مدت', ['خرید در جلسهٔ', 'فهرست از ۱۴۰۰', 'خالص از ۱۴۰۰', 'برتری از ۱۴۰۰', 'خالص پیش از ۱۴۰۰', 'برتری پیش از ۱۴۰۰', 'خالص ۱۲ ماه', 'برتری ۱۲ ماه', 'احتمال شانس'], r.rows.map(function (q) { return [q.d, q.y1400.n, q.y1400.net, q.y1400.exc, q.pre.net, q.pre.exc, q.m12.net, q.m12.exc, q.p]; }), [3, 4, 5, 6, 7, 8, 9]]);
      o.push(['روش‌های آزموده‌شده', ['روش', 'نگه‌داری (جلسه)', 'بازهٔ خرید قبول‌شده (جلسه)', 'با سقف قیمت ۱۰٪', 'نتیجه'], r.methods.map(function (q) { return [OK[q.sig] || q.sig, q.H, q.win, q.cap, q.sig === 'gbmPF' && q.H === r.H ? 'قبول' : q.sig === 'gbmPF' && q.H === 120 ? 'کنار گذاشته شد: از بازگشایی بازار عقب مانده' : q.win >= 5 ? 'قبول، ولی برتری از روش انتخاب‌شده کمتر است' : 'رد: بازهٔ خرید کمتر از ۵ جلسه']; }), []]);
    }
    return o;
  }

  var M = { view: view, html: html, sheets: sheets, avgEnd: avgEnd, methods: OK };
  if (node) module.exports = M; else root.AltisMedium = M;
})(typeof window !== 'undefined' ? window : this);
