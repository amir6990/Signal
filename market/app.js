/* Altis · standalone market platform (market/), separate from the Finance Hub app.
 * Reads data/dash.json (scripts/market/build.mjs) and data/day.json (scripts/market/record.mjs) and draws one session of the
 * Tehran market: headline indices with today's line, the most traded shares and the up / down count, the market view, return
 * tables (day, month, best of each industry), individual money in and out, the day's buying and selling lines, the order
 * book line, and the industries.
 * Every number is a published TSETMC figure or plain arithmetic on published figures. Nothing is estimated: what TSETMC does
 * not publish while a session runs (individual money values) is shown for the last finished session, with its date.
 * Descriptive only: no buy or sell call, no forecast. */
(function () {
  'use strict';
  var FD = '۰۱۲۳۴۵۶۷۸۹', D = null, DAY = null, tabs = { ret: 'up', flow: 'set' }, open = {};
  function fa(s) { return String(s).replace(/\d/g, function (d) { return FD[d]; }); }
  function num(v, d) { if (typeof v !== 'number' || !isFinite(v)) return '—'; var s = v.toLocaleString('en-US', { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 }); return fa(s.replace(/,/g, '٬').replace('.', '٫')); }
  function pct(v, d, sign) { if (typeof v !== 'number' || !isFinite(v)) return '—'; var x = (v * 100).toFixed(d == null ? 2 : d); return fa(((sign !== false && v > 0) ? '+' : '') + x).replace('.', '٫').replace('-', '−') + '٪'; }
  function sgn(v, d) { return (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v), d); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function tone(v) { return typeof v === 'number' && isFinite(v) ? (v > 0 ? 'good' : v < 0 ? 'crit' : 'muted') : 'muted'; }
  function b(v, cls) { return '<bdi class="num' + (cls ? ' ' + cls : '') + '">' + v + '</bdi>'; }
  /* money is published in rial; the page speaks toman. همت = هزار میلیارد تومان (1e13 rial) */
  function toman(v, signed) {
    if (typeof v !== 'number' || !isFinite(v)) return '—'; var a = Math.abs(v), f = signed ? sgn : num;
    if (a >= 1e13) return f(v / 1e13, a >= 1e14 ? 1 : 2) + ' همت';
    if (a >= 1e10) return f(v / 1e10, a >= 1e11 ? 0 : 1) + ' میلیارد ت';
    return f(v / 1e7, 0) + ' میلیون ت';
  }
  function cnt(v) { if (typeof v !== 'number' || !isFinite(v)) return '—'; var a = Math.abs(v); return a >= 1e9 ? num(v / 1e9, 2) + ' میلیارد' : a >= 1e6 ? num(v / 1e6, 1) + ' میلیون' : num(v); }
  function hm(t) { var h = Math.floor(t / 100), m = t % 100; return fa((h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m); }

  /* ---------- small line (sparkline) ---------- */
  function spark(c, w, h) {
    c = (c || []).filter(function (v) { return typeof v === 'number' && isFinite(v); }); if (c.length < 2) return '';
    var lo = Math.min.apply(null, c), hi = Math.max.apply(null, c), r = hi - lo || 1, col = c[c.length - 1] >= c[0] ? 'var(--good)' : 'var(--crit)';
    var line = c.map(function (v, i) { return (i ? 'L' : 'M') + (i / (c.length - 1) * w).toFixed(1) + ' ' + (h - 2 - (v - lo) / r * (h - 4)).toFixed(1); }).join('');
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true" style="direction:ltr"><path d="' + line + 'L' + w + ' ' + h + 'L0 ' + h + 'Z" fill="' + col + '" opacity=".10"/><path d="' + line + '" fill="none" stroke="' + col + '" stroke-width="1.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>';
  }
  /* ---------- a line of the day: time 09:00 → 12:30 left to right ---------- */
  function mins(t) { return Math.floor(t / 100) * 60 + t % 100; }
  function dayChart(series, fmt) {
    var W = 640, H = 190, L = 8, R = 64, T = 10, B = 22, t0 = mins(900), t1 = mins(1230);
    var all = []; series.forEach(function (s) { s.pts.forEach(function (p) { if (p[1] != null && isFinite(p[1])) all.push(p[1]); }); });
    if (!all.length) return '';
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all); if (hi === lo) { hi += 1; lo -= 1; } var pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    var x = function (t) { return L + (Math.min(Math.max(mins(t), t0), t1) - t0) / (t1 - t0) * (W - L - R); };
    var y = function (v) { return T + (1 - (v - lo) / (hi - lo)) * (H - T - B); };
    var s = '';
    for (var g = 0; g <= 3; g++) { var v = lo + (hi - lo) * g / 3, yy = y(v); s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '" stroke="var(--line)" stroke-width="1"/><text x="' + (W - R + 6) + '" y="' + (yy + 4).toFixed(1) + '" fill="var(--dim)" font-size="10.5">' + esc(fmt(v)) + '</text>'; }
    [900, 1000, 1100, 1200, 1230].forEach(function (t) { s += '<text x="' + x(t).toFixed(1) + '" y="' + (H - 6) + '" fill="var(--dim)" font-size="10.5" text-anchor="middle">' + hm(t) + '</text>'; });
    series.forEach(function (se) {
      var P = se.pts.filter(function (p) { return p[1] != null && isFinite(p[1]); }); if (!P.length) return;
      var d = P.map(function (p, i) { return (i ? 'L' : 'M') + x(p[0]).toFixed(1) + ' ' + y(p[1]).toFixed(1); }).join('');
      s += '<path d="' + d + '" fill="none" stroke="' + se.col + '" stroke-width="2" stroke-linejoin="round"/>';
      var e = P[P.length - 1]; s += '<circle cx="' + x(e[0]).toFixed(1) + '" cy="' + y(e[1]).toFixed(1) + '" r="3" fill="' + se.col + '"/>';
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img">' + s + '</svg>';
  }
  function legend(items) { return '<div class="legend">' + items.map(function (i) { return '<span><i style="background:' + i[0] + '"></i>' + i[1] + '</span>'; }).join('') + '</div>'; }

  /* ---------- sections ---------- */
  function indexBar(d) {
    var head = (d.idx || []).slice(0, 5), rest = (d.idx || []).slice(5);
    var h = '<section class="ibar">' + head.map(function (i) {
      var line = i.day && i.day.length > 1 ? i.day.map(function (p) { return p[1]; }) : i.spark, k = i.day && i.day.length > 1 ? 'امروز' : '۶۰ جلسه';
      return '<div class="itile"><div class="n">' + esc(i.name) + '</div><div class="v">' + b(num(i.val, 0)) + '</div>' +
        '<div class="c ' + tone(i.chg) + '">' + b(i.chg != null ? sgn(i.chg, 0) : '—') + ' ' + b(pct(i.chgP)) + '</div>' + spark(line, 200, 38) + '<div class="k">نمودار: ' + k + '</div></div>';
    }).join('') + '</section>';
    if (rest.length) h += '<div class="ichips">' + rest.map(function (i) { return '<span class="ichip">' + esc(i.name) + '<b>' + b(num(i.val, 0)) + '</b><span class="' + tone(i.chgP) + '">' + b(pct(i.chgP)) + '</span></span>'; }).join('') + '</div>';
    return h;
  }

  function mostTraded(d) {
    var br = d.breadth || {}, L = ((d.top || {}).trades || []).slice(0, 10), mx = Math.max.apply(null, L.map(function (r) { return r.tr; }).concat([1]));
    var n = br.n || 1;
    return '<section class="card span4"><div class="hd"><h2>پرتراکنش‌ترین نمادهای امروز</h2><span class="sub">تعداد معامله</span></div>' +
      '<div class="counts"><span class="good">مثبت' + b(num(br.up)) + '</span><span class="crit">منفی' + b(num(br.down)) + '</span><span class="muted">بدون تغییر' + b(num(br.flat)) + '</span></div>' +
      '<div class="split"><i style="width:' + (br.up / n * 100).toFixed(1) + '%;background:var(--good)"></i><i style="width:' + (br.flat / n * 100).toFixed(1) + '%;background:var(--line2)"></i><i style="width:' + (br.down / n * 100).toFixed(1) + '%;background:var(--crit)"></i></div>' +
      '<table class="rows"><tbody>' + L.map(function (r) {
        return '<tr><td><span class="sym">' + esc(r.s) + '</span><div class="bar"><i style="width:' + (r.tr / mx * 100).toFixed(1) + '%"></i></div></td><td class="l">' + b(num(r.tr)) + '</td><td class="l ' + tone(r.c) + '">' + b(pct(r.c)) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<p class="note">صف خرید ' + b(num(br.bq)) + ' نماد (' + toman(br.bqv) + ') · صف فروش ' + b(num(br.sq)) + ' نماد (' + toman(br.sqv) + ') · شمارش بین ' + b(num(br.n)) + ' سهمی که امروز معامله شد.</p></section>';
  }

  function dayNo(k) { return Math.round(Date.UTC(Math.floor(k / 1e4), Math.floor(k / 100) % 100 - 1, k % 100) / 864e5); }
  function marketView(d) {
    var m = d.market || {}, mo = d.money, sh = mo && mo.shares, c = d.crowd, s = m.shares || {}, bo = m.bourse || {}, fr = m.fara || {};
    function st(t, v, sub) { return '<div class="stat"><div class="t">' + t + '</div><div class="v">' + v + '</div>' + (sub ? '<div class="s">' + sub + '</div>' : '') + '</div>'; }
    var h = '<section class="card span8"><div class="hd"><h2>نمای بازار</h2><span class="sub">سهام بورس، فرابورس و بازار پایه</span></div>';
    h += '<div class="grp">معاملات امروز</div><div class="stats">' +
      st('ارزش معاملات سهام', b(toman(s.val)), 'بورس ' + toman((m.sharesB || {}).val) + ' · فرابورس و پایه ' + toman((m.sharesF || {}).val)) +
      st('حجم معاملات سهام', b(cnt(s.vol)) + ' سهم', 'همهٔ اوراق بورس: ' + cnt(bo.vol)) +
      st('تعداد معاملات سهام', b(num(s.tr))) +
      st('ارزش بازار', b(toman(m.mcap)), 'رقم رسمی بورس ' + toman(bo.mcap) + ' و فرابورس ' + toman(fr.mcap)) + '</div>';
    if (c) h += '<div class="grp">حقیقی‌ها امروز تا این لحظه</div><div class="stats">' +
      st('خریداران حقیقی', b(num(c.buyers)), 'فروشندگان ' + num(c.sellers)) +
      st('خرید حقیقی (حجم)', b(cnt(c.biv)) + ' سهم', 'فروش حقیقی ' + cnt(c.siv) + ' سهم') +
      st('سهم حقیقی از خرید', b(pct(c.vol ? c.biv / c.vol : null, 1, false)), 'از حجم کل معاملات سهام') +
      st('قدرت خریدار حقیقی، بر پایهٔ حجم', b(num(c.pwv, 2), tone(c.pwv - 1)), 'سرانهٔ حجم خرید به سرانهٔ حجم فروش') + '</div>';
    if (sh) h += '<div class="grp">پول حقیقی در سهام، ' + (mo.est ? '' : 'ارقام قطعی ') + 'جلسهٔ ' + b(fa(mo.jdate)) + '</div><div class="stats">' +
      st('ورود پول حقیقی', b(toman(sh.net, true), tone(sh.net)), 'خرید ' + toman(sh.bi) + ' · فروش ' + toman(sh.si)) +
      st('سرانهٔ خرید حقیقی', b(toman(sh.pcb)), 'سرانهٔ فروش ' + toman(sh.pcs)) +
      st('قدرت خریدار حقیقی', b(num(sh.pw, 2), tone(sh.pw - 1)), 'سرانهٔ خرید به سرانهٔ فروش') +
      st('ارزش معاملات آن جلسه', b(toman(sh.val))) + '</div>' + (mo.est ? '<p class="note">' + moneyNote(mo) + '</p>' : '');
    // a figure that fell behind must say so: more than four days before the page's own session is no weekend
    var late = mo && d.asOf && d.asOf.date ? dayNo(d.asOf.date) - dayNo(mo.date) : 0;
    if (late > 4) h += '<p class="note"><b class="crit">پول حقیقی عقب است:</b> آخرین جلسه‌ای که رسیده ' + b(fa(late)) + ' روز پیش از دادهٔ این صفحه است.</p>';
    h += '<p class="note">' + (mo && mo.est ? 'پول حقیقی پس از پایان هر جلسه خودکار به‌روز می‌شود: حجم خرید و فروش حقیقی هر نماد ضرب در میانگین قیمت همان جلسه. ' : 'ارزش ریالی خرید و فروش حقیقی را TSETMC فقط پس از تسویهٔ هر جلسه منتشر می‌کند؛ ') + 'برای امروز، تا پایان جلسه، حجم و تعداد آمده است.</p></section>';
    return h;
  }

  function rowsTable(L, cols, sp, key, lim) {
    var all = L || [], show = open[key] ? all : all.slice(0, lim || 10);
    var h = '<div class="scroll"><table class="rows"><thead><tr>' + cols.map(function (c) { return '<th' + (c.l ? ' class="l"' : '') + '>' + c.h + '</th>'; }).join('') + '</tr></thead><tbody>' +
      show.map(function (r) { return '<tr>' + cols.map(function (c) { return '<td' + (c.l ? ' class="l"' : '') + '>' + c.f(r, sp) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
    if (all.length > (lim || 10)) h += '<button class="more" data-more="' + key + '">' + (open[key] ? 'نمایش کمتر' : 'نمایش همه (' + num(all.length) + ')') + '</button>';
    if (!all.length) h = '<div class="empty">فهرستی برای نمایش نیست.</div>';
    return h;
  }
  var C = {
    sym: { h: 'نماد', f: function (r) { return '<span class="sym">' + esc(r.s) + '</span><span class="sn">' + esc(r.n) + '</span>'; } },
    symInd: { h: 'نماد', f: function (r) { return '<span class="sym">' + esc(r.s) + '</span><span class="sn">' + esc(r.ind) + '</span>'; } },
    p: { h: 'آخرین قیمت', l: 1, f: function (r) { return b(num(r.p)); } },
    vol: { h: 'حجم', l: 1, f: function (r) { return b(cnt(r.vol)); } },
    c: { h: 'تغییر امروز', l: 1, f: function (r) { return b(pct(r.c), tone(r.c)); } },
    m1: { h: 'تغییر ماه', l: 1, f: function (r) { return b(pct(r.m1), tone(r.m1)); } },
    sp: { h: '۳۰ جلسه', l: 1, f: function (r, sp) { return spark(sp[r.s], 84, 24); } }
  };
  function returns(d) {
    var T = [['up', 'بیشترین بازده روزانه'], ['mUp', 'بیشترین بازده ماهانه'], ['secDay', 'روزانه در هر صنعت'], ['secMonth', 'ماهانه در هر صنعت'], ['down', 'کمترین بازده روزانه'], ['mDown', 'کمترین بازده ماهانه']];
    var k = tabs.ret, L = (d.top || {})[k] || [], ind = k === 'secDay' || k === 'secMonth', mon = k === 'mUp' || k === 'secMonth' || k === 'mDown';
    var cols = [ind ? C.symInd : C.sym, C.p, C.vol, mon ? C.m1 : C.c, C.sp];
    return '<section class="card span8"><div class="hd"><h2>بازده نمادها</h2><span class="sub">' + (ind ? 'بهترین نماد هر صنعت' : mon ? 'بیست جلسهٔ اخیر' : 'آخرین قیمت نسبت به پایانی دیروز') + '</span></div>' +
      '<div class="tabs" data-tabs="ret">' + T.map(function (t) { return '<button data-k="' + t[0] + '" class="' + (t[0] === k ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div>' +
      rowsTable(L, cols, d.sp || {}, 'ret-' + k) +
      '<p class="note">' + (mon ? 'بازده ماه: بیست جلسه، زنجیرهٔ پایانی به پایانی دیروز، تا افزایش سرمایه و سود نقدی افت حساب نشود.' : 'روزانه: فقط نمادهایی که دست‌کم ۱۰۰ میلیون تومان معامله شدند، تا یک معاملهٔ کوچک جابه‌جایی حساب نشود.') + '</p></section>';
  }

  // the same words on the home page and on «پول هوشمند»: what the figure counts, when it was read, and whether it is still the first read of the day
  function moneyNote(o) {
    var t = o && o.readAt ? new Date(Date.parse(o.readAt) + 126e5) : null, h = t && !isNaN(t) ? fa(String(t.getUTCHours()).padStart(2, '0') + ':' + String(t.getUTCMinutes()).padStart(2, '0')) : '';
    return 'فقط سهام بورس، فرابورس و بازار پایه؛ صندوق‌ها جدا حساب می‌شوند. این عدد در «خانه» و «پول هوشمند» یکی است. ' + (o && o.early ? '<b>رقم اولیه' + (h ? '، خوانش ساعت ' + h : '') + ':</b> بلافاصله پس از پایان جلسه سهم حقیقی و حقوقیِ بخشی از معاملات هنوز ثبت نشده است. عصر همان روز دوباره خوانده و کامل می‌شود.' : h ? 'خوانش کامل، ساعت ' + h + '.' : '');
  }
  function moneyFlow(d) {
    var mo = d.money, T = d.top || {}, k = tabs.flow;
    var h = '<section class="card span6"><div class="hd"><h2>بیشترین ورود و خروج پول حقیقی</h2></div><div class="tabs" data-tabs="flow">' +
      '<button data-k="set" class="' + (k === 'set' ? 'on' : '') + '">ارزش، جلسهٔ ' + (mo ? fa(mo.jdate) : '—') + '</button><button data-k="now" class="' + (k === 'now' ? 'on' : '') + '">امروز، سهم خالص از حجم</button></div>';
    function list(L, f) { return '<table class="rows"><tbody>' + (L || []).slice(0, 10).map(function (r) { return '<tr><td><span class="sym">' + esc(r.s) + '</span><span class="sn">' + esc(r.ind) + '</span></td><td class="l">' + f(r) + '</td></tr>'; }).join('') + '</tbody></table>'; }
    if (k === 'set') {
      if (!mo) h += '<div class="empty">ارقام قطعی هیچ جلسه‌ای هنوز کامل نیست.</div>';
      else h += '<div class="duo"><div><h3 class="good">ورود</h3>' + list(T.inflow, function (r) { return b(toman(r.net, true), 'good'); }) + '</div><div><h3 class="crit">خروج</h3>' + list(T.outflow, function (r) { return b(toman(r.net, true), 'crit'); }) + '</div></div>' +
        '<p class="note">خالص خرید حقیقی، ' + (mo.est ? 'حجم ضرب در میانگین قیمت همان جلسه.' : 'رقم قطعی TSETMC پس از تسویهٔ همان جلسه.') + '</p>';
    } else {
      h += '<div class="duo"><div><h3 class="good">خرید حقیقی بیشتر</h3>' + list(T.niIn, function (r) { return b(pct(r.ni, 1), 'good'); }) + '</div><div><h3 class="crit">فروش حقیقی بیشتر</h3>' + list(T.niOut, function (r) { return b(pct(r.ni, 1), 'crit'); }) + '</div></div>' +
        '<p class="note">حجم خرید حقیقی منهای حجم فروش حقیقی، تقسیم بر حجم کل معاملات نماد، تا این لحظه. نمادهای با دست‌کم یک میلیارد تومان معامله.</p>';
    }
    return h + '</section>';
  }

  function dayRows() { return DAY && D && DAY.date === D.asOf.date && Array.isArray(DAY.r) ? DAY.r : []; }
  function col(i) { return dayRows().map(function (r) { return [r[0], r[i]]; }); }
  function waitNote() { return '<div class="empty">این نمودار از دادهٔ همین سامانه ساخته می‌شود: از شروع جلسه هر پنج دقیقه یک نقطه ثبت می‌شود. برای جلسهٔ ' + (D ? fa(D.asOf.jdate) : '') + ' هنوز نقطه‌ای ثبت نشده است؛ ثبت از جلسهٔ بعد آغاز می‌شود.</div>'; }
  function sentiment() {
    var R = dayRows(), h = '<section class="card span6 chart"><div class="hd"><h2>تمایل خرید و فروش حقیقی</h2><span class="sub">در طول جلسه</span></div>';
    if (R.length < 2) return h + waitNote() + '</section>';
    var pw = R.map(function (r) { return [r[0], r[10] && r[11] && r[13] ? (r[12] / r[10]) / (r[13] / r[11]) : null]; });
    h += dayChart([{ pts: col(10), col: 'var(--good)' }, { pts: col(11), col: 'var(--crit)' }], function (v) { return cnt(v); }) +
      legend([['var(--good)', 'تعداد خریداران حقیقی'], ['var(--crit)', 'تعداد فروشندگان حقیقی']]) +
      '<div style="margin-top:10px">' + dayChart([{ pts: pw, col: 'var(--accent)' }], function (v) { return num(v, 2); }) + legend([['var(--accent)', 'قدرت خریدار حقیقی بر پایهٔ حجم (بالای ۱ یعنی سرانهٔ خرید بیشتر)']]) + '</div>';
    return h + '<p class="note">هر نقطه رقم منتشرشدهٔ TSETMC در همان لحظه است، جمع‌شده روی همهٔ سهم‌ها؛ بین دو نقطه چیزی پر نشده است.</p></section>';
  }
  function orderFlow() {
    var R = dayRows(), h = '<section class="card span6 chart"><div class="hd"><h2>جریان سفارش‌ها</h2><span class="sub">در طول جلسه</span></div>';
    if (R.length < 2) return h + waitNote() + '</section>';
    h += dayChart([{ pts: col(14), col: 'var(--good)' }, { pts: col(15), col: 'var(--crit)' }], function (v) { return toman(v); }) +
      legend([['var(--good)', 'ارزش سفارش‌های خرید'], ['var(--crit)', 'ارزش سفارش‌های فروش']]) +
      '<div style="margin-top:10px">' + dayChart([{ pts: col(8), col: 'var(--good)' }, { pts: col(9), col: 'var(--crit)' }], function (v) { return toman(v); }) + legend([['var(--good)', 'ارزش صف‌های خرید'], ['var(--crit)', 'ارزش صف‌های فروش']]) + '</div>';
    return h + '<p class="note">سفارش‌ها: ردیف‌هایی از دفتر سفارش که TSETMC همراه دیده‌بان منتشر می‌کند (تا سه ردیف هر نماد)، قیمت ضرب در حجم. صف: بهترین سفارش در سقف یا کف مجاز بدون طرف مقابل.</p></section>';
  }
  function indexDay(d) {
    var t = (d.idx || [])[0], e = (d.idx || [])[1], R = dayRows(), ln = function (o, i) { return o && o.day && o.day.length > 1 ? o.day : R.length > 1 ? col(i).filter(function (x) { return x[1] != null; }) : []; }, T = ln(t, 1), E = ln(e, 2),
        h = '<section class="card span6 chart"><div class="hd"><h2>شاخص کل در طول روز</h2><span class="sub">هر پنج دقیقه، رقم منتشرشدهٔ TSETMC</span></div>';
    // BrsApi gives no line of the day; then the points this platform kept itself every five minutes are drawn (day.json)
    if (!t || T.length < 2) return h + '<div class="empty">خط امروز شاخص هنوز منتشر نشده است.</div></section>';
    return h + dayChart([{ pts: T, col: 'var(--accent)' }], function (v) { return num(v, 0); }) + legend([['var(--accent)', esc(t.name)]]) +
      (e && E.length > 1 ? '<div style="margin-top:10px">' + dayChart([{ pts: E, col: 'var(--good)' }], function (v) { return num(v, 0); }) + legend([['var(--good)', esc(e.name)]]) + '</div>' : '') + '</section>';
  }
  function industries(d) {
    var L = d.sectors || [], mo = d.money, cols = [
      { h: 'صنعت', f: function (r) { return '<span class="sym">' + esc(r.name) + '</span><span class="sn">' + num(r.n) + ' نماد · ' + '<span class="good">' + num(r.up) + '</span> / <span class="crit">' + num(r.down) + '</span></span>'; } },
      { h: 'میانهٔ تغییر امروز', l: 1, f: function (r) { return b(pct(r.med), tone(r.med)); } },
      { h: 'میانهٔ تغییر ماه', l: 1, f: function (r) { return b(pct(r.m1), tone(r.m1)); } },
      { h: 'ارزش معاملات', l: 1, f: function (r) { return b(toman(r.val)); } },
      { h: 'پول حقیقی' + (mo ? ' (' + fa(mo.jdate) + ')' : ''), l: 1, f: function (r) { return b(toman(r.net, true), tone(r.net)); } }];
    return '<section class="card span12"><div class="hd"><h2>صنعت‌ها</h2><span class="sub">به ترتیب ارزش معاملات امروز</span></div>' + rowsTable(L, cols, {}, 'ind', 12) + '</section>';
  }
  function about(d) {
    return '<section class="card span12"><div class="hd"><h2>منبع داده و آنچه نیامده</h2></div><ul class="notes">' + (d.notes || []).map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>' +
      '<div class="grp">سه بخش ساخته نشد</div><ul class="drop">' +
      '<li>پیام‌های کاربران: محتوای کاربران یک شبکهٔ اجتماعی است و دادهٔ بازار نیست.</li>' +
      '<li>شاخص‌های «تمایلات تکنیکال» و «سرانهٔ هوشمند»: فرمول آن‌ها منتشر نشده است؛ ساختن عددی با همان نام بدون فرمول، حدس می‌شد.</li>' +
      '<li>بنر تبلیغاتی و ورود و ثبت‌نام: این سامانه حساب کاربری ندارد.</li></ul></section>';
  }

  // "open" in the file is TSETMC's state when the file was built; it stays true in a file built mid-session. Show the market
  // as open only if that file is from today (Tehran) and the clock is inside the session (Sat–Wed, 08:45–12:35 Tehran).
  function openNow(a, t) {
    if (!a || !a.open) return false;
    var z = new Date((t == null ? Date.now() : t) + 3.5 * 36e5), wd = z.getUTCDay(), m = z.getUTCHours() * 60 + z.getUTCMinutes();
    var today = z.getUTCFullYear() * 1e4 + (z.getUTCMonth() + 1) * 100 + z.getUTCDate();
    return +a.date === today && wd !== 4 && wd !== 5 && m >= 525 && m <= 755;
  }
  function srcName(a) { return a && a.src === 'BrsApi' ? 'BrsApi' : 'TSETMC'; }
  function render() {
    var d = D, el = document.getElementById('view');
    if (!d) return;
    var a = d.asOf || {}, isOpen = openNow(a);
    document.getElementById('state').textContent = isOpen ? 'بازار باز' : 'بازار بسته';
    document.getElementById('state').className = 'pill' + (isOpen ? ' open' : '');
    document.getElementById('asof').innerHTML = 'دادهٔ ' + b(fa(a.jdate || '')) + ' ساعت ' + b(fa(a.time || '—')) + ' · ' + srcName(a);
    menu();
    var R = route();
    if (R[0] && window.MarketPages) { window.MarketPages.render(R, el); return; }
    el.innerHTML = indexBar(d) + mostTraded(d) + marketView(d) + returns(d) + industriesSmall(d) + moneyFlow(d) + sentiment() + orderFlow() + indexDay(d) + industries(d) + about(d);
    document.getElementById('foot').innerHTML = (a.src === 'BrsApi' ? 'همهٔ ارقام دادهٔ TSETMC است که از BrsApi (brsapi.ir) خوانده شده' + (a.read ? '، ' + b(fa(new Date(a.read).toLocaleTimeString('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' }))) : '') + '، یا جمع و نسبت سادهٔ همان ارقام است.' : 'همهٔ ارقام از TSETMC (cdn.tsetmc.com) یا جمع و نسبت سادهٔ همان ارقام است.') + ' توصیه به خرید یا فروش نیست. ساخت فایل: ' + b(fa(new Date(d.builtAt).toLocaleTimeString('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' }))) + ' به وقت تهران.';
  }
  /* a narrow column beside the returns table: shares in buy and sell queues (exact, from the order book) */
  function industriesSmall(d) {
    var T = d.top || {}, q = function (L) { return '<table class="rows"><tbody>' + (L || []).slice(0, 6).map(function (r) { return '<tr><td><span class="sym">' + esc(r.s) + '</span></td><td class="l">' + b(toman(r.qv)) + '</td></tr>'; }).join('') + '</tbody></table>'; };
    return '<section class="card span4"><div class="hd"><h2>بزرگ‌ترین صف‌ها</h2><span class="sub">ارزش ردیف اول</span></div><div class="duo"><div><h3 class="good">صف خرید</h3>' + q(T.bq) + '</div><div><h3 class="crit">صف فروش</h3>' + q(T.sq) + '</div></div></section>';
  }

  /* ---------- menu and pages: #/watch, #/map, #/tape, #/filters, #/rank, #/sym/<code> (market/pages.js) ---------- */
  var MENU = [['', 'خانه'], ['fc/sig', 'سیگنال'], ['mf', 'پول هوشمند'], ['watch', 'دیده‌بان و پرتفوی'], ['map', 'نقشهٔ بازار'], ['tape', 'تابلوخوانی بازار'], ['filters', 'فیلترهای آماده'], ['rank', 'رتبه‌بندی نمادها'], ['ta', 'تحلیل تکنیکال'], ['fa', 'تحلیل بنیادی'], ['fc', 'پیش‌بینی'], ['bond', 'اوراق و اخزا'], ['opt', 'اختیار معامله'], ['funds', 'صندوق‌ها'], ['fw', 'پیگیری اهرم و موج'], ['com', 'کالا و آتی'], ['sym', 'نماد و سهامداران'], ['relay', 'فرستادن داده']];
  function route() { return (location.hash || '').replace(/^#\/?/, '').split('/').map(function (x) { return decodeURIComponent(x); }); }
  function menu() {
    var R = route(), r = R[0] || '', two = R.slice(0, 2).join('/'), el = document.getElementById('menu'); if (!el) return;
    // «سیگنال» is the forecast page's signal tab (#/fc/sig); the plain «پیش‌بینی» item lights up for its other tabs
    var on = MENU.some(function (m) { return m[0] === two; }) ? two : r;
    el.innerHTML = MENU.map(function (m) { return '<a href="#/' + m[0] + '"' + (m[0] === on ? ' class="on"' : '') + '>' + m[1] + '</a>'; }).join('');
  }
  window.addEventListener('hashchange', function () { window.scrollTo(0, 0); render(); });

  /* ---------- data ---------- */
  function get(f) { return fetch('data/' + f + '?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    // the page's own read of TSETMC, when there is one, goes over the published market files (market/live.js)
    .then(function (j) { return window.AltisLive ? window.AltisLive.patch(f, j) : j; }); }
  function load() {
    return Promise.all([get('dash.json'), get('day.json').catch(function () { return null; })]).then(function (x) { D = x[0]; DAY = x[1]; if (document.activeElement && document.activeElement.closest && document.activeElement.closest('input,select,textarea') && document.activeElement.closest('main')) return; render(); if (window.AltisLive) window.AltisLive.bar(); })
      .catch(function () { if (!D) document.getElementById('view').innerHTML = '<div class="boot"><p>دادهٔ بازار خوانده نشد. اتصال را بررسی کنید و صفحه را دوباره باز کنید.</p></div>'; });
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-tabs] button'); if (t) { tabs[t.parentNode.getAttribute('data-tabs')] = t.getAttribute('data-k'); render(); return; }
    var m = e.target.closest('[data-more]'); if (m) { var k = m.getAttribute('data-more'); open[k] = !open[k]; render(); }
  });
  function tick() { document.getElementById('clock').textContent = fa(new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', second: '2-digit' })); }
  tick(); setInterval(tick, 1000);
  load();
  setInterval(function () { if (!document.hidden) load(); }, 120000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
  /* ---------- Excel of the home page (button: market/export.js) ---------- */
  function xl() {
    var X = window.MKX, d = D; if (!X || !d) return null;
    var T = d.top || {}, m = d.market || {}, s = m.shares || {}, br = d.breadth || {}, mo = d.money, sh = mo && mo.shares, c = d.crowd, a = d.asOf || {}, R = 'ریال';
    var LST = [['up', 'بیشترین بازده روزانه'], ['down', 'کمترین بازده روزانه'], ['mUp', 'بیشترین بازده ماهانه'], ['mDown', 'کمترین بازده ماهانه'], ['secDay', 'بهترین روزانه در هر صنعت'], ['secMonth', 'بهترین ماهانه در هر صنعت']];
    function flat(L, val) { var o = []; L.forEach(function (x) { (T[x[0]] || []).forEach(function (r) { o.push({ l: x[1], r: r, v: val ? r[val] : null }); }); }); return o; }
    var S = [
      X.sheet('شاخص‌ها', [['شاخص', function (i) { return i.name; }], ['مقدار', function (i) { return i.val; }], ['تغییر', function (i) { return i.chg; }], ['درصد تغییر', function (i) { return i.chgP; }, 'p']], d.idx || []),
      X.kv('نمای بازار', [['ارزش معاملات سهام', s.val, R], ['حجم معاملات سهام', s.vol, 'سهم'], ['تعداد معاملات سهام', s.tr, 'معامله'], ['ارزش بازار', m.mcap, R], ['ارزش بازار بورس (رسمی)', (m.bourse || {}).mcap, R], ['ارزش بازار فرابورس (رسمی)', (m.fara || {}).mcap, R],
        ['نمادهای مثبت', br.up, 'نماد'], ['نمادهای منفی', br.down, 'نماد'], ['نمادهای بدون تغییر', br.flat, 'نماد'], ['صف خرید', br.bq, 'نماد'], ['ارزش صف‌های خرید', br.bqv, R], ['صف فروش', br.sq, 'نماد'], ['ارزش صف‌های فروش', br.sqv, R]]
        .concat(c ? [['خریداران حقیقی امروز', c.buyers, 'کد'], ['فروشندگان حقیقی امروز', c.sellers, 'کد'], ['خرید حقیقی امروز', c.biv, 'سهم'], ['فروش حقیقی امروز', c.siv, 'سهم'], ['قدرت خریدار حقیقی بر پایهٔ حجم', c.pwv, 'نسبت']] : [])
        .concat(sh ? [['خرید حقیقی، جلسهٔ ' + mo.jdate, sh.bi, R], ['فروش حقیقی، جلسهٔ ' + mo.jdate, sh.si, R], ['ورود پول حقیقی، جلسهٔ ' + mo.jdate, sh.net, R], ['سرانهٔ خرید حقیقی، جلسهٔ ' + mo.jdate, sh.pcb, R], ['سرانهٔ فروش حقیقی، جلسهٔ ' + mo.jdate, sh.pcs, R], ['قدرت خریدار حقیقی، جلسهٔ ' + mo.jdate, sh.pw, 'نسبت']] : [])),
      X.sheet('پرتراکنش‌ترین‌ها', [['نماد', function (r) { return r.s; }], ['نام', function (r) { return r.n; }], ['صنعت', function (r) { return r.ind; }], ['تعداد معامله', function (r) { return r.tr; }], ['آخرین قیمت', function (r) { return r.p; }], ['تغییر امروز', function (r) { return r.c; }, 'p'], ['ارزش معاملات (ریال)', function (r) { return r.v; }]], T.trades),
      X.sheet('بازده نمادها', [['فهرست', function (o) { return o.l; }], ['نماد', function (o) { return o.r.s; }], ['نام', function (o) { return o.r.n; }], ['صنعت', function (o) { return o.r.ind; }], ['آخرین قیمت', function (o) { return o.r.p; }], ['حجم', function (o) { return o.r.vol; }], ['تغییر امروز', function (o) { return o.r.c; }, 'p'], ['تغییر ماه', function (o) { return o.r.m1; }, 'p']], flat(LST)),
      X.sheet('پول حقیقی نمادها', [['فهرست', function (o) { return o.l; }], ['نماد', function (o) { return o.r.s; }], ['صنعت', function (o) { return o.r.ind; }], ['خالص حقیقی' + (mo ? ' جلسهٔ ' + mo.jdate : '') + ' (ریال)', function (o) { return o.r.net; }], ['خالص حقیقی امروز ÷ حجم', function (o) { return o.r.ni; }, 'p']], flat([['inflow', 'ورود پول حقیقی'], ['outflow', 'خروج پول حقیقی'], ['niIn', 'خرید حقیقی بیشتر امروز'], ['niOut', 'فروش حقیقی بیشتر امروز']])),
      X.sheet('صف‌ها', [['صف', function (o) { return o.l; }], ['نماد', function (o) { return o.r.s; }], ['نام', function (o) { return o.r.n; }], ['ارزش صف (ریال)', function (o) { return o.r.qv; }], ['آخرین قیمت', function (o) { return o.r.p; }]], flat([['bq', 'خرید'], ['sq', 'فروش']])),
      X.sheet('صنعت‌ها', [['صنعت', function (r) { return r.name; }], ['تعداد نماد', function (r) { return r.n; }], ['مثبت', function (r) { return r.up; }], ['منفی', function (r) { return r.down; }], ['میانهٔ تغییر امروز', function (r) { return r.med; }, 'p'], ['میانهٔ تغییر ماه', function (r) { return r.m1; }, 'p'], ['ارزش معاملات (ریال)', function (r) { return r.val; }], ['ارزش بازار (ریال)', function (r) { return r.mcap; }], ['پول حقیقی' + (mo ? ' جلسهٔ ' + mo.jdate : '') + ' (ریال)', function (r) { return r.net; }]], d.sectors)
    ];
    var H = ['ساعت', 'شاخص کل', 'شاخص هم‌وزن', 'ارزش معاملات (ریال)', 'مثبت', 'منفی', 'صف خرید', 'صف فروش', 'ارزش صف خرید (ریال)', 'ارزش صف فروش (ریال)', 'خریداران حقیقی', 'فروشندگان حقیقی', 'حجم خرید حقیقی', 'حجم فروش حقیقی', 'ارزش سفارش‌های خرید (ریال)', 'ارزش سفارش‌های فروش (ریال)'];
    if (dayRows().length) S.push(X.sheet('در طول جلسه', H.map(function (h, i) { return [h, function (r) { return i ? r[i] : String(Math.floor(r[0] / 100)).padStart(2, '0') + ':' + String(r[0] % 100).padStart(2, '0'); }]; }), dayRows()));
    return { name: 'home', sheets: S, info: [['جلسه', a.jdate || ''], ['ساعت داده', a.time || ''], ['منبع', srcName(a)]] };
  }
  window.MarketPlatform = { xl: xl, render: render, set: function (d, day) { D = d; DAY = day; render(); } };
  window.MK = { fa: fa, num: num, pct: pct, sgn: sgn, esc: esc, tone: tone, b: b, toman: toman, cnt: cnt, spark: spark, get: get, render: render, moneyNote: moneyNote, openNow: openNow, reload: function () { var P = window.MarketPages; return (P && P.fresh ? P.fresh() : Promise.resolve()).then(load, load); }, dash: function () { return D; } };
})();
