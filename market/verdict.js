/* Altis · one verdict per symbol: «بخر» or «نخر» (docs/LOCK_RISK.md, parts B and C). The page (forecast.js, medium.js), its Excel file, the bot
 * (hub-telegram/altis.js) and forecast.mjs ask this file, so no two of them can say different things about one symbol.
 *   F.lock   engine/lock.json (desk/lockday.py): closed or in a sell queue at the last close, the 50% rule, the word for the likelier queue
 *   F.meet   the open assembly invitations (engine/meet.json, scripts/codal/meetings.mjs flags): {sym: [kind, 'yyyy/mm/dd']}
 * «بخر»: the symbol is on a list that is still open and nothing below blocks it. Everything else is «نخر», with the first reason that holds. */
(function (root) {
  'use strict';
  var node = typeof module === 'object' && module.exports, J = node ? require('./jcal.js') : root.MKJ, FA = '۰۱۲۳۴۵۶۷۸۹';
  function fa(x) { return String(x).replace(/\d/g, function (c) { return FA[c]; }); }
  function norm(s) { return String(s == null ? '' : s).replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\s]+/g, ' ').trim(); }
  function key(s) { return norm(s).replace(/ /g, ''); }
  /* The short list (bought at the next close, sold ten sessions later) is not a buy signal from the list of this session on (Amir, 2026-12-30): with fills a queue would
   * allow it had no advantage over the other shares in the last 12 months. forecast.mjs moves it from `orders` to `info`; it is kept and measured, and shown as information. */
  var OFF = { since: 20261230, day: '۱۴۰۵/۱۰/۰۹', why: 'قاعدهٔ کوتاه‌مدت آن را پیدا کرده، ولی از ۱۴۰۵/۱۰/۰۹ این قاعده سیگنال خرید نیست؛ چون در ۱۲ ماه اخیر از سهم‌های دیگر بهتر نبوده است' };
  var MEMO = null;
  function base(F) {
    if (MEMO && MEMO.F === F) return MEMO;
    var L = F && F.lock, by = {}, meet = {}, why = {}; if (L && L.k) L.r.forEach(function (r) { var o = {}; L.k.forEach(function (k, i) { o[k] = r[i]; }); o.last = L.last && L.last[o.s]; by[key(o.s)] = o; });
    var m = (F && F.meet && F.meet.o) || {}; Object.keys(m).forEach(function (s) { meet[key(s)] = m[s]; });
    var c = (F && F.meet && F.meet.c) || {}; Object.keys(c).forEach(function (s) { why[key(s)] = c[s]; });
    return (MEMO = { F: F, ok: !!(L && L.k), asOf: L && L.asOf, by: by, meet: meet, why: why, whyOf: F && F.meet && F.meet.cOf, rec: (L && L.rec) || null });
  }
  var KIND = { i: 'مجمع عمومی', e: 'مجمع فوق‌العاده', w: 'ثبت تصمیم مجمع فوق‌العاده' };
  /* what stands in the way of a purchase now, or null: {c, t: the reason in one short sentence}. warn: the list's own passed warnings (record) */
  function block(F, sym) {
    var B = base(F), o = B.by[key(sym)], m = B.meet[key(sym)], open = m && (m[0] === 'i' || m[0] === 'e');
    if (o && o.gone > 0) return { c: 'gone', t: 'نماد بسته است' + (o.last ? '؛ آخرین معامله ' + fa(J.toJ(J.gd(o.last))) : '') };
    if (open) return { c: 'meet', t: KIND[m[0]] + ' در راه است (دعوت ' + fa(m[1]) + ')؛ نماد پیش از آن بسته می‌شود' };
    if (o && o.near === 1) return { c: 'near', t: 'در ۱۵ جلسه ' + fa(Math.round(o.rise * 100)) + '٪ رشد کرده؛ ' + (o.rise > 0.5 ? 'از مرز ۵۰٪ گذشته و طبق قاعدهٔ بورس بسته می‌شود' : 'با دو جلسه رشد تا سقف از ۵۰٪ می‌گذرد و طبق قاعدهٔ بورس بسته می‌شود') };
    if (o && o.near === -1) return { c: 'near', t: 'در ۱۵ جلسه ' + fa(Math.round(-o.rise * 100)) + '٪ افت کرده؛ با دو جلسه افت تا کف از ۳۰٪ می‌گذرد و طبق قاعدهٔ بورس بسته می‌شود' };
    if (o && o.q === -1) return { c: 'sellq', t: 'آخرین جلسه را در صف فروش تمام کرد' };
    return null;
  }
  /* the likelier queue in words. A word that did not hold in the test is replaced by the weaker one it is allowed (rec.words) */
  function queue(F, sym) {
    var B = base(F), o = B.by[key(sym)]; if (!o) return { c: 'na', t: 'نامشخص', long: 'برای این نماد برآوردی نداریم.' };
    if (o.gone > 0) return { c: 'na', t: 'بسته', long: 'نماد بسته است.' };
    var now = o.q === 1 ? 'آخرین جلسه را در صف خرید تمام کرد. ' : o.q === -1 ? 'آخرین جلسه را در صف فروش تمام کرد. ' : '', w = o.w && B.rec && B.rec.words ? B.rec.words[o.w] : o.w && o.w.toLowerCase() === 'buy' ? 'buy' : null;
    if (w === 'buy' || w === 'BUY') return { c: 'buy', t: 'صف خرید', long: now + 'در ۵ جلسهٔ آینده صف خرید محتمل‌تر از صف فروش است.' };
    if (w === 'sell' || w === 'SELL') return { c: 'sell', t: 'صف فروش', long: now + 'در ۵ جلسهٔ آینده صف فروش محتمل‌تر از صف خرید است.' };
    return { c: 'none', t: 'نامشخص', long: now + 'مدل برای این نماد نمی‌تواند بگوید کدام صف محتمل‌تر است.' };
  }
  /* the rise before an assembly, tested on 1400 to 1405 (docs/ASSEMBLY_RUNUP.md): it did not hold, so it gives no buy. Said on every symbol with an assembly ahead */
  var RUNUP = 'رشد پیش از مجمع آزموده شد و سیگنال خرید نشد: از ۱۴۰۰، خرید سه جلسه پیش از بسته شدن نماد و فروش در آخرین جلسه، پس از کارمزد به‌طور متوسط زیان داده و فقط از هر ۱۰۰ خرید ۳۴ تا سود کرده است.';
  // for someone who already holds it and cannot sell: what is happening and what can be done
  function holder(F, sym) {
    var B = base(F), o = B.by[key(sym)], m = B.meet[key(sym)]; if (!o) return null;
    if (o.gone > 0) {
      // why it is closed: the letter behind this very closure (scripts/codal/meetings.mjs closed), never an invitation alone. x: [code, day of the letter, day of the last trade, late]
      var x = B.why[key(sym)], day = x ? J.jd(x[1]) : 0, wd = x ? fa(x[1]) : '', tail = '', gone = function (t, d) { return { c: 'gone', w: x ? x[0] : null, t: t, d: d + tail }; }; if (x && x[2] !== o.last) x = null;
      var over = x && J.gd(B.asOf) - day > 5, more = ' حالا از این مهلت گذشته است و زمان بازگشایی را ناظر بازار اعلام می‌کند.';
      if (m && (m[0] === 'i' || m[0] === 'e') && !(x && (x[0] === 'i' || x[0] === 'e'))) tail += ' جدا از این، دعوت به ' + KIND[m[0]] + ' در ' + fa(m[1]) + ' منتشر شده است؛ نماد یک روز کاری پیش از آن مجمع هم بسته می‌شود.';
      // a letter that came in the middle of a closure does not say why it began, so no deadline is given
      if (x && x[3]) return gone('بسته؛ ' + fa(o.gone) + ' جلسه بدون معامله', 'علت شروع توقف در داده‌های Altis نیست. آخرین نامهٔ مؤثر: ' + { q: 'ابهام در اطلاعیهٔ شرکت', c: 'کنفرانس اطلاع‌رسانی', A: 'اطلاعیهٔ بااهمیت گروه الف', B: 'اطلاعیهٔ بااهمیت گروه ب' }[x[0]] + '، ' + wd + '. مهلت بازگشایی معلوم نیست؛ پیام ناظر بازار در صفحهٔ نماد در TSETMC را ببینید.');
      if (x) switch (x[0]) {
        case 's': return gone('نماد تعلیق شده است', 'نامهٔ تعلیق در ' + wd + ' در کدال آمده است. تا رفع آن فروش ممکن نیست و مهلت بازگشایی در داده‌های Altis نیست؛ متن نامه را در کدال ببینید.');
        case 'q': return gone('بسته به دلیل ابهام در اطلاعیهٔ شرکت', 'بورس در ' + wd + ' نماد را برای رفع ابهام یا اصلاح اطلاعات بااهمیتِ منتشرشدهٔ شرکت بست، حداکثر برای ۲ روز کاری.' + (over ? more : ''));
        case 'c': return gone('بسته برای کنفرانس اطلاع‌رسانی', 'قاعدهٔ بورس پس از رشد بیش از ۵۰٪ یا افت بیش از ۳۰٪ در ۱۵ جلسه (نامهٔ ' + wd + '). نماد حداکثر ۲ روز کاری پس از توقف باز می‌شود، با محدودیت دامنهٔ نوسان.' + (over ? more : ''));
        case 'A': return gone('بسته پس از اطلاعیهٔ بااهمیت گروه الف', 'اطلاعیهٔ ' + wd + '. نماد جلسهٔ بعد یا حداکثر ۲ روز کاری پس از توقف باز می‌شود، بدون محدودیت دامنهٔ نوسان: قیمت می‌تواند همان لحظه خیلی بالاتر یا پایین‌تر باشد. اطلاعیه را پیش از بازگشایی در کدال بخوانید.' + (over ? more : ''));
        case 'B': return gone('بسته پس از اطلاعیهٔ بااهمیت گروه ب', 'اطلاعیهٔ ' + wd + '. نماد همان روز یا حداکثر ۲ روز کاری پس از توقف باز می‌شود، با محدودیت دامنهٔ نوسان.' + (over ? more : ''));
        case 'r': return gone('بسته؛ افزایش سرمایه ثبت شد', 'آگهی ثبت در ' + wd + ' منتشر شده است. از ۴۹ مورد مشابه از ۱۴۰۰، ۳۷ نماد تا جلسهٔ سوم و ۴۷ نماد تا جلسهٔ پنجم پس از این آگهی باز شد. تا آن روز فروش ممکن نیست و کاری لازم نیست.');
        case 'w': return gone('بسته پس از مجمع فوق‌العاده', 'تصمیم مجمع در ' + wd + ' منتشر شده و آگهی ثبت آن هنوز در کدال نیامده است. اگر تصمیم افزایش سرمایه بوده، نماد معمولاً پس از ثبت آن باز می‌شود. تا آن روز فروش ممکن نیست و کاری لازم نیست.');
        case 'h': return gone('بسته پس از مجمع', 'تصمیم‌های مجمع در ' + wd + ' منتشر شده است؛ نماد حداکثر ۲ روز کاری پس از آن باز می‌شود.' + (over ? more : ' تا آن روز کاری لازم نیست.'));
        case 'i': case 'e': return gone('بسته برای ' + KIND[x[0]], 'دعوت ' + wd + '. نماد حداکثر ۲ روز کاری پس از انتشار تصمیم‌های مجمع باز می‌شود؛ اگر افزایش سرمایهٔ ۲۰۰٪ یا بیشتر از سهام جایزه باشد، پس از ثبت آن. تا آن روز کاری لازم نیست.');
      }
      if (B.whyOf !== B.asOf) return gone('بسته؛ علت هنوز خوانده نشده است', 'نامه‌های کدال هر ساعت خوانده می‌شود؛ علت توقف پس از آن همین‌جا می‌آید.');
      if (o.rise != null && o.rise > 0.5) return gone('بسته؛ احتمالاً برای رشد زیاد', 'رشد ۱۵ جلسه ' + fa(Math.round(o.rise * 100)) + '٪ بود و به قاعدهٔ بورس نماد پس از رشد بیش از ۵۰٪ بسته می‌شود، حداکثر ۲ روز کاری. نامهٔ آن در داده‌های Altis دیده نشد.');
      return gone('بسته؛ ' + fa(o.gone) + ' جلسه بدون معامله', 'علت آن در داده‌های Altis نیست؛ پیام ناظر بازار در صفحهٔ نماد در TSETMC را ببینید.');
    }
    if (o.q === -1) { var s = B.rec && B.rec.open; return { c: 'sellq', t: 'در صف فروش' + (o.run > 1 ? '، ' + fa(o.run) + ' جلسه پشت سر هم' : ''), d: 'اگر می‌خواهید بفروشید، سفارش را با کف قیمت روز و از ابتدای سفارش‌گیری بگذارید؛ صف به ترتیب زمان اجرا می‌شود.' + (s ? ' از ۱۴۰۰، ' + fa(Math.round(s.next * 100)) + '٪ چنین صف‌هایی جلسهٔ بعد باز شدند.' : '') }; }
    return null;
  }
  /* the newest price of a symbol: px(sym), when the caller has prices at least as new as the list, or the close of the list's session (engine/lock.json px) */
  function priceOf(F, sym, px) { var p = px && px(sym); if (p > 0) return p; var P = F && F.lock && F.lock.px; return (P && P[sym]) || null; }
  function overCap(F, b, price) { var cap = capOf(F, b); return cap && price > cap ? { c: 'cap', t: 'آخرین قیمت از سقف خرید (' + fa(cap.toLocaleString('en-US')) + ' ریال) گذشته است' } : null; }
  /* names taken off «بخر» of one published list after it came out (docs/MEDIUM_TERM.md): L.off = {d: the day, miss: [sessions whose individual / institutional figures
   * were missing when the list was drawn], c: [codes], s: [names], on: [[day, how many that day]]}. The list itself and its record keep them; no new purchase, and a holder keeps the list's own sale date.
   * It holds at any price until the list ends, and is said also of a name that is closed or blocked now, beside that reason.
   * It is about that list only: a later list drawn on complete data may hold the same name. */
  function offOf(v, o) {
    var f = v && v.L && v.L.off; if (!f || (f.c || []).indexOf(String(o.c)) < 0) return null; var d = f.miss.map(function (x) { return fa(J.toJ(J.gd(x))); });
    return { c: 'off', t: 'هنگام ساخت این فهرست، خرید و فروش حقیقی و حقوقیِ ' + fa(d.length) + ' جلسه (' + d[0] + ' تا ' + d[d.length - 1] + ') نرسیده بود؛ با دادهٔ کامل، این نماد در فهرست نمی‌ماند', note: HOLD + (v.x ? ' اگر از همین فهرست خریده‌اید، روز فروش همان پایانیِ ' + fa(J.toJ(v.x)) + ' است.' : '') };
  }
  function also(t, a) { return t + (a ? '. جدا از این، ' + a.t : ''); }
  var HOLD = 'یعنی خرید تازه نکنید؛ دستور فروش نیست.';
  /* the lists as they may be bought now. px: see priceOf; a name above the highest price of its list is not a buy until it comes back below it. V: medium.js view(F.med) or null; live: the desk's short list is still valid.
   * month / short: what may be bought; out: what a list held and is not to be bought, with the reason. A symbol stands in one place only: the newest one-month
   * list first (it has a buying period), then the short list. */
  function lists(F, V, live, px) {
    var seen = {}, out = [], month = [], short = [], put = function (s, o, v, to) { var k = key(s); if (seen[k]) return; seen[k] = 1; var a = block(F, s), z = offOf(v, o), x = z ? { c: z.c, t: also(z.t, a), base: z.t, note: z.note } : a || (v ? overCap(F, { frame: 'month', o: o, v: v }, priceOf(F, s, px)) : null); if (x) out.push({ s: s, c: o.c || o.ins || null, why: x.t, code: x.c, frame: v ? 'month' : 'short', base: x.base || x.t, note: x.note || '' }); else to.push(v ? { s: s, o: o, v: v } : { s: s, o: o }); };
    ((V && V.open) || []).forEach(function (v) { v.L.items.forEach(function (o) { put(o.s, o, v, month); }); });
    if (live) ((F && F.orders) || []).forEach(function (o) { if (o.kind === 'buy' && !o.src) put(o.sym, o, null, short); });
    if (live && F && F.lock && F.lock.drop) F.lock.drop.forEach(function (d) { var k = key(d.sym); if (!seen[k]) { seen[k] = 1; out.push({ s: d.sym, c: d.ins || null, why: d.why, code: d.c, frame: 'short' }); } });
    var buy = {}; month.forEach(function (x) { buy[key(x.s)] = { frame: 'month', o: x.o, v: x.v }; }); short.forEach(function (x) { buy[key(x.s)] = { frame: 'short', o: x.o }; });
    var info = {}; if (live && F && F.info) F.info.short.forEach(function (o) { if (!buy[key(o.sym)]) info[key(o.sym)] = o; });
    return { month: month, short: short, out: out, buy: buy, info: info };
  }
  /* the verdict on one symbol. now: its price now, if known. cap: the highest price of its list */
  function of(F, X, sym, price) {
    var k = key(sym), b = X.buy[k], B = base(F), known = !!(B.by[k] || b); if (!known) return null;
    var x = block(F, sym), q = queue(F, sym), h = holder(F, sym);
    if (b && !x) { var cap = capOf(F, b), o2 = overCap(F, b, price); if (o2) return { v: 'no', c: o2.c, why: o2.t, q: q, h: h }; return { v: 'buy', frame: b.frame, b: b, cap: cap, why: whyBuy(F, b, B.by[k]), q: q, h: h }; }
    var d = X.out.filter(function (o) { return key(o.s) === k; })[0], o = B.by[k];
    if (d && d.code === 'off') return { v: 'no', c: 'off', why: d.why, q: q, h: h, note: d.note + (x && x.c === 'meet' ? ' ' + RUNUP : '') };
    return { v: 'no', c: x ? x.c : d ? d.code : X.info && X.info[k] ? 'short' : 'none', why: x ? x.t : d ? d.why : X.info && X.info[k] ? OFF.why : o && !o.n ? 'نقدشوندگی آن کمتر از حد آزمون است' : 'در هیچ فهرست خریدِ آزموده‌ای نیست', q: q, h: h, note: x ? (x.c === 'meet' ? RUNUP : '') : (d && d.note) || '' };
  }
  // why «بخر», in one line, with the sell-queue warning where the list's test allows it
  function whyBuy(F, b, o) {
    var r = base(F).rec, w = b.frame === 'month' && o && o.sq && r && r.warn && r.warn.M && r.warn.M.indexOf('SQ') >= 0;
    return (b.frame === 'month' ? 'در فهرست یک‌ماههٔ ' + fa(b.v.L.d ? J.toJ(J.gd(b.v.L.d)) : '') + ' است' : 'در فهرست کوتاه‌مدت امروز است') + ' و مانعی ندارد: نه بسته است، نه مجمع اعلام‌شده دارد، نه نزدیک مرز ۵۰٪ است، نه در صف فروش' + (w ? '. مدل خطر صف فروش را بیشتر از معمول می‌بیند؛ در آزمون، کنار گذاشتن چنین نمادهایی بازده فهرست را کم کرد' : '');
  }
  function capOf(F, b) { if (b.frame === 'short') return b.o.entry ? b.o.entry.hi : null; var r = F.med && F.med.rule; return r && r.cap && b.o.p ? Math.floor(b.o.p * (1 + r.cap)) : null; }
  // of 100 buys of a list: how many ended with a profit after costs, how many met a sell queue or a closed symbol on the way (era: 'y1400' | 'm12')
  function score(F, list, era) { var r = base(F).rec, x = r && r.lists && r.lists[list] && r.lists[list][era]; return x || null; }
  var api = { OFF: OFF, RUNUP: RUNUP, HOLD: HOLD, block: block, queue: queue, holder: holder, priceOf: priceOf, lists: lists, of: of, capOf: capOf, score: score, key: key, norm: norm, ready: function (F) { return base(F).ok; }, asOf: function (F) { return base(F).asOf; }, rec: function (F) { return base(F).rec; } };
  if (node) module.exports = api; else root.AltisVerdict = api;
})(typeof window !== 'undefined' ? window : globalThis);
