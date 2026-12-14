/* Finance Hub · iPhone web app · market dashboard (#/market).
 * Reads hub/data/marketdash.json (scripts/mobile/marketdash.mjs) and draws the whole market for one session:
 * headline indices, breadth and queues, money (shares and funds), industries, ranked lists, and what is estimated or missing.
 * Descriptive only: no buy or sell call, no forecast. Every list is a count or a ranking of published numbers.
 * window.HubMarket = { render(md), wire(root) }; app.js loads the file and calls both. */
(function () {
  'use strict';
  var FD = '۰۱۲۳۴۵۶۷۸۹';
  function fa(s) { return String(s).replace(/\d/g, function (d) { return FD[d]; }); }
  function num(v, d) { if (typeof v !== 'number' || !isFinite(v)) return '—'; var s = v.toLocaleString('en-US', { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 }); return fa(s.replace(/,/g, '٬').replace('.', '٫')); }
  function pct(v, d, sign) { if (typeof v !== 'number' || !isFinite(v)) return '—'; var x = (v * 100).toFixed(d == null ? 1 : d); return fa(((sign && v > 0) ? '+' : '') + x).replace('.', '٫').replace('-', '−') + '٪'; }
  function sgn(v, d) { return (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v), d); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function tone(v) { return typeof v === 'number' && isFinite(v) ? (v > 0 ? 'good' : v < 0 ? 'crit' : 'muted') : 'muted'; }
  /* money: the published values are in rial; the page speaks toman, the way the market talks.
   * همت = هزار میلیارد تومان (1e13 rial), میلیارد تومان = 1e10 rial, میلیون تومان = 1e7 rial */
  function toman(v, signed) {
    if (typeof v !== 'number' || !isFinite(v)) return '—'; var a = Math.abs(v), f = signed ? sgn : num, s;
    if (a >= 1e13) s = f(v / 1e13, a >= 1e14 ? 1 : 2) + ' همت'; else if (a >= 1e10) s = f(v / 1e10, a >= 1e11 ? 0 : 1) + ' میلیارد ت'; else s = f(v / 1e7, 0) + ' میلیون ت';
    return s;
  }
  function cnt(v) { if (typeof v !== 'number' || !isFinite(v)) return '—'; var a = Math.abs(v); return a >= 1e9 ? num(v / 1e9, 1) + ' میلیارد' : a >= 1e6 ? num(v / 1e6, 1) + ' میلیون' : num(v); }
  function b(v, cls) { return '<bdi class="num' + (cls ? ' ' + cls : '') + '">' + v + '</bdi>'; }

  /* ---------- charts ---------- */
  function spark(c, w, h) {
    c = (c || []).filter(function (v) { return typeof v === 'number' && isFinite(v); }); if (c.length < 2) return '';
    var lo = Math.min.apply(null, c), hi = Math.max.apply(null, c), r = hi - lo || 1, up = c[c.length - 1] >= c[0], col = up ? 'var(--good)' : 'var(--crit)';
    var pts = c.map(function (v, i) { return [(i / (c.length - 1) * w), (h - 2 - (v - lo) / r * (h - 4))]; });
    var line = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('');
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true"><path d="' + line + 'L' + w + ' ' + h + 'L0 ' + h + 'Z" fill="' + col + '" opacity=".10"/><path d="' + line + '" fill="none" stroke="' + col + '" stroke-width="1.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>';
  }
  /* diverging bars around zero, oldest on the left (time runs left to right like every chart here) */
  function bars(vals, labels, fmt) {
    var W = 340, H = 92, T = 6, B = 16, n = vals.length; if (!n) return '';
    var m = Math.max.apply(null, vals.map(function (v) { return Math.abs(v || 0); })) || 1, mid = T + (H - T - B) / 2, half = (H - T - B) / 2, bw = (W - 4) / n;
    var s = '<line x1="0" x2="' + W + '" y1="' + mid + '" y2="' + mid + '" stroke="var(--line2)" stroke-width=".8"/>';
    vals.forEach(function (v, i) {
      var hgt = Math.max(1, Math.abs(v || 0) / m * half), x = 2 + i * bw + bw * .18, y = v >= 0 ? mid - hgt : mid;
      s += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + (bw * .64).toFixed(1) + '" height="' + hgt.toFixed(1) + '" fill="var(--' + (v >= 0 ? 'good' : 'crit') + ')" opacity="' + (i === n - 1 ? 1 : .62) + '"/>';
    });
    if (labels) s += '<text x="2" y="' + (H - 3) + '">' + esc(labels[0]) + '</text><text x="' + (W - 2) + '" y="' + (H - 3) + '" text-anchor="end">' + esc(labels[1]) + '</text>';
    return '<svg class="mk-bars" viewBox="0 0 ' + W + ' ' + H + '" direction="ltr" aria-hidden="true">' + s + '</svg>';
  }
  function jshort(ymd) { try { return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { month: 'numeric', day: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(Math.floor(ymd / 1e4), Math.floor(ymd / 100) % 100 - 1, ymd % 100, 12))); } catch (e) { return fa(ymd); } }

  /* ---------- state kept while the page is open ---------- */
  var ST = { list: 'up', sec: 'd', open: null };
  var LISTS = [
    ['up', 'بیشترین رشد امروز', 'c'], ['down', 'بیشترین افت امروز', 'c'], ['mUp', 'بیشترین رشد یک‌ماهه', 'm1'], ['mDown', 'بیشترین افت یک‌ماهه', 'm1'],
    ['inflow', 'ورود پول حقیقی', 'net'], ['outflow', 'خروج پول حقیقی', 'net'], ['val', 'بیشترین ارزش معاملات', 'v'], ['trades', 'بیشترین تعداد معامله', 'tr'],
    ['power', 'قدرت خریدار حقیقی', 'pw'], ['bq', 'صف‌های خرید', 'qv'], ['sq', 'صف‌های فروش', 'qv']
  ];
  var LIST_NOTE = {
    up: 'فقط نمادهایی که دست‌کم ۱۰۰ میلیون تومان معامله داشته‌اند.', down: 'فقط نمادهایی که دست‌کم ۱۰۰ میلیون تومان معامله داشته‌اند.',
    mUp: 'بازده ۲۰ جلسهٔ اخیر، با احتساب افزایش سرمایه و سود نقدی.', mDown: 'بازده ۲۰ جلسهٔ اخیر، با احتساب افزایش سرمایه و سود نقدی.',
    power: 'سرانهٔ خرید حقیقی تقسیم بر سرانهٔ فروش حقیقی؛ فقط نمادهای با دست‌کم ۱ میلیارد تومان معامله و ۲۰ خریدار و ۲۰ فروشنده، بدون نمادهای صف‌شده.',
    bq: 'ارزش سفارش‌های ردیف اول صف خرید، از دفتر سفارش لحظهٔ عکس. تخمینی است.', sq: 'ارزش سفارش‌های ردیف اول صف فروش، از دفتر سفارش لحظهٔ عکس. تخمینی است.'
  };

  /* ---------- sections ---------- */
  function head(md) {
    var a = md.asOf || {}, c = md.coverage || {};
    var state = a.open ? '<span class="mk-live"><i></i>حین بازار · ساعت ' + b(fa(a.time || '')) + '</span>' : '<span class="mk-closed">پایانی جلسه</span>';
    return '<div class="mk-head"><div><b>جلسهٔ ' + b(fa(a.jdate || '')) + '</b>' + state + '</div><div class="small muted">' + b(num(c.traded)) + ' سهم از ' + b(num(c.shares)) + ' معامله شد · ' + b(num(c.fundsTraded)) + ' صندوق</div></div>';
  }
  function indices(md) {
    var I = md.idx || []; if (!I.length) return '';
    return '<div class="sec"><span>شاخص‌ها</span></div><div class="strip mk-idx">' + I.map(function (i) {
      var per = [['هفته', i.w1], ['ماه', i.m1], ['۳ ماه', i.m3], ['امسال', i.ytd]].map(function (p) { return '<span><i>' + p[0] + '</i>' + b(pct(p[1], 1, true), tone(p[1])) + '</span>'; }).join('');
      return '<div class="tile"><div class="l">' + esc(i.name) + '</div><div class="v">' + b(num(i.val, i.val < 1e6 ? 1 : 0)) + '</div>' +
        '<div class="c ' + tone(i.chgP) + '">' + b(sgn(i.chg, i.val < 1e6 ? 1 : 0)) + ' · ' + b(pct(i.chgP, 2, true)) + '</div>' + spark(i.spark, 140, 40) + '<div class="mk-per">' + per + '</div></div>';
    }).join('') + '</div>';
  }
  function breadth(md) {
    var B = md.breadth; if (!B) return '';
    var n = B.n || 1, w = function (k) { return (B[k] / n * 100).toFixed(2) + '%'; };
    var h = '<div class="sec"><span>وضع سهم‌ها</span></div><div class="card mk-br">' +
      '<div class="mk-split"><i class="u" style="width:' + w('up') + '"></i><i class="f" style="width:' + w('flat') + '"></i><i class="d" style="width:' + w('down') + '"></i></div>' +
      '<div class="mk-tri"><span class="good">' + b(num(B.up)) + '<em>مثبت</em></span><span class="muted">' + b(num(B.flat)) + '<em>بدون تغییر</em></span><span class="crit">' + b(num(B.down)) + '<em>منفی</em></span></div>' +
      '<div class="mk-g4">' +
      '<div><span>صف خرید</span><b class="good">' + b(num(B.bq)) + '</b><em>' + toman(B.bqv) + '</em></div>' +
      '<div><span>صف فروش</span><b class="crit">' + b(num(B.sq)) + '</b><em>' + toman(B.sqv) + '</em></div>' +
      '<div><span>بالای میانگین ۲۰ روزه</span><b>' + b(pct(B.ma20, 0)) + '</b><em>از ' + b(num(B.ma20n)) + ' سهم</em></div>' +
      '<div><span>بالای میانگین ۵۰ روزه</span><b>' + b(pct(B.ma50, 0)) + '</b><em>از ' + b(num(B.ma50n)) + ' سهم</em></div></div>';
    var hs = B.hist || [];
    if (hs.length > 2) {
      h += '<div class="mk-sub">مثبت منهای منفی، ۲۰ جلسهٔ اخیر</div>' + bars(hs.map(function (r) { return r[3] ? (r[1] - r[2]) / r[3] : 0; }), [jshort(hs[0][0]), jshort(hs[hs.length - 1][0])]);
    }
    return h + '</div>';
  }
  function money(md) {
    var M = md.money, S = M && M.shares; if (!S) return '';
    var h = '<div class="sec"><span>پول در سهام</span></div><div class="card">' +
      '<div class="mk-g3">' +
      '<div><span>ارزش معاملات</span><b>' + toman(S.val) + '</b></div><div><span>حجم</span><b>' + b(cnt(S.vol)) + '</b></div><div><span>تعداد معامله</span><b>' + b(cnt(S.tr)) + '</b></div>' +
      '<div><span>پول حقیقی</span><b class="' + tone(S.net) + '">' + toman(S.net, true) + '</b></div><div><span>سرانهٔ خرید حقیقی</span><b>' + toman(S.pcb) + '</b></div><div><span>سرانهٔ فروش حقیقی</span><b>' + toman(S.pcs) + '</b></div>' +
      '<div class="w"><span>قدرت خریدار حقیقی (سرانهٔ خرید ÷ سرانهٔ فروش)</span><b class="' + tone((S.pw || 1) - 1) + '">' + b(num(S.pw, 2)) + '</b></div></div>';
    var hs = M.hist || [];
    if (hs.length > 2) {
      h += '<div class="mk-sub">ورود و خروج پول حقیقی به سهام، ۲۰ جلسهٔ اخیر</div>' + bars(hs.map(function (r) { return r[2]; }), [jshort(hs[0][0]), jshort(hs[hs.length - 1][0])]) +
        '<div class="mk-legend">مجموع ۲۰ جلسه: ' + '<b class="' + tone(sum(hs, 2)) + '">' + toman(sum(hs, 2), true) + '</b> · ۵ جلسهٔ آخر: <b class="' + tone(sum(hs.slice(-5), 2)) + '">' + toman(sum(hs.slice(-5), 2), true) + '</b></div>';
    }
    h += '</div>';
    var F = M.funds || [];
    if (F.length) {
      var mx = Math.max.apply(null, F.map(function (f) { return Math.abs(f.net); })) || 1;
      h += '<div class="sec"><span>صندوق‌ها</span></div><div class="card mk-funds"><div class="mk-sub" style="margin-top:0">پول حقیقی امروز به تفکیک نوع صندوق</div>' + F.map(function (f) {
        var pctw = (Math.abs(f.net) / mx * 50).toFixed(1);
        return '<div class="mk-frow"><span class="n">' + esc(f.name) + '<em>' + b(num(f.n)) + ' صندوق · ' + toman(f.val) + '</em></span><span class="bar"><i class="' + (f.net >= 0 ? 'p' : 'm') + '" style="width:' + pctw + '%"></i></span><b class="' + tone(f.net) + '">' + toman(f.net, true) + '</b></div>';
      }).join('');
      var fx = hs.length ? sum(hs.slice(-5), 4) : null, gd = hs.length ? sum(hs.slice(-5), 5) : null, eq = hs.length ? sum(hs.slice(-5), 6) : null;
      if (fx != null) h += '<div class="mk-legend">۵ جلسهٔ آخر · درآمد ثابت <b class="' + tone(fx) + '">' + toman(fx, true) + '</b> · طلا و نقره <b class="' + tone(gd) + '">' + toman(gd, true) + '</b> · سهامی، اهرمی و بخشی <b class="' + tone(eq) + '">' + toman(eq, true) + '</b></div>';
      h += '</div>';
    }
    return h;
  }
  function sum(rows, k) { return rows.reduce(function (s, r) { return s + (r[k] || 0); }, 0); }
  function heat(v, scale) {
    if (typeof v !== 'number' || !isFinite(v)) return 'background:var(--panel2)';
    var a = Math.min(1, Math.abs(v) / scale), al = (0.14 + a * 0.72).toFixed(2);
    return 'background:' + (v >= 0 ? 'rgba(35,168,111,' : 'rgba(194,72,77,') + al + ')';
  }
  function sectors(md) {
    var S = md.sectors || []; if (!S.length) return '';
    var k = ST.sec, key = k === 'm' ? 'm1' : k === 'f' ? 'net' : 'med';
    var vals = S.map(function (s) { return s[key]; }).filter(function (v) { return typeof v === 'number'; });
    var scale = k === 'f' ? Math.max.apply(null, vals.map(Math.abs)) || 1 : k === 'm' ? 0.4 : 0.03;
    var segs = [['d', 'امروز'], ['m', 'یک ماه'], ['f', 'پول حقیقی']];
    return '<div class="sec"><span>صنعت‌ها</span><span class="small muted">به ترتیب ارزش معاملات</span></div>' +
      '<div class="seg seg3 mk-secseg">' + segs.map(function (x) { return '<button data-mk-sec="' + x[0] + '" class="' + (k === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div class="mk-heat">' + S.slice(0, 30).map(function (s) {
        var v = s[key], best = k === 'm' ? s.bm : s.bd;
        var main = k === 'f' ? toman(v, true) : b(pct(v, 1, true));
        return '<div class="mk-cell" style="' + heat(v, scale) + '"><span class="n">' + esc(s.name) + '</span><b>' + main + '</b><em>' + b(fa(s.up)) + '↑ ' + b(fa(s.down)) + '↓' + (best && k !== 'f' ? ' · ' + esc(best[0]) : '') + '</em></div>';
      }).join('') + '</div><div class="note">رنگ و عدد هر خانه: ' + (k === 'd' ? 'میانهٔ تغییر قیمت سهم‌های آن صنعت امروز' : k === 'm' ? 'میانهٔ بازده ۲۰ جلسهٔ اخیر سهم‌های آن صنعت' : 'جمع پول حقیقی امروز در سهم‌های آن صنعت') + '. نماد کنار شمارش‌ها، بهترین سهم صنعت در همان بازه است.</div>';
  }
  function lists(md) {
    var T = md.top || {}, L = LISTS.filter(function (x) { return T[x[0]] && T[x[0]].length; }); if (!L.length) return '';
    if (!T[ST.list] || !T[ST.list].length) ST.list = L[0][0];
    var cur = L.filter(function (x) { return x[0] === ST.list; })[0], rows = T[ST.list], sp = md.sp || {};
    var h = '<div class="sec" id="mk-lists"><span>فهرست‌ها</span></div><div class="chips">' + L.map(function (x) { return '<button class="chip' + (x[0] === ST.list ? ' on' : '') + '" data-mk-list="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>';
    if (LIST_NOTE[ST.list]) h += '<div class="note" style="margin-top:-4px">' + LIST_NOTE[ST.list] + '</div>';
    h += '<div class="list">' + rows.map(function (r, i) {
      var main;
      if (cur[2] === 'c') main = b(pct(r.c, 2, true), tone(r.c));
      else if (cur[2] === 'm1') main = b(pct(r.m1, 1, true), tone(r.m1));
      else if (cur[2] === 'net') main = '<span class="' + tone(r.net) + '">' + toman(r.net, true) + '</span>';
      else if (cur[2] === 'v') main = toman(r.v);
      else if (cur[2] === 'tr') main = b(num(r.tr));
      else if (cur[2] === 'pw') main = b(num(r.pw, 2));
      else main = toman(r.qv);
      var second = cur[2] === 'c' ? toman(r.v) : b(pct(r.c, 2, true), tone(r.c)), open = ST.open === ST.list + ':' + r.s;
      var det = open ? '<div class="mk-det">' + (sp[r.s] ? spark(sp[r.s], 300, 46) : '') + '<div class="mk-g3">' +
        '<div><span>آخرین قیمت</span><b>' + b(num(r.p)) + '</b></div><div><span>امروز</span><b>' + b(pct(r.c, 2, true), tone(r.c)) + '</b></div><div><span>یک ماه</span><b>' + b(pct(r.m1, 1, true), tone(r.m1)) + '</b></div>' +
        '<div><span>ارزش معاملات</span><b>' + toman(r.v) + '</b></div><div><span>پول حقیقی</span><b class="' + tone(r.net) + '">' + toman(r.net, true) + '</b></div><div><span>قدرت خریدار</span><b>' + b(num(r.pw, 2)) + '</b></div></div>' +
        (sp[r.s] ? '<div class="small muted">نمودار: قیمت پایانی ۳۰ جلسهٔ اخیر</div>' : '') + '</div>' : '';
      return '<div class="mk-item' + (open ? ' on' : '') + '"><button class="row mk-row" data-mk-open="' + esc(ST.list + ':' + r.s) + '"><span class="rank">' + fa(i + 1) + '</span><span class="m"><span class="t"><bdi>' + esc(r.s) + '</bdi></span><span class="s">' + esc(r.n) + (r.ind ? ' · ' + esc(r.ind) : '') + '</span></span><span class="e"><b>' + main + '</b><span>' + second + '</span></span></button>' + det + '</div>';
    }).join('') + '</div>';
    return h;
  }
  function notes(md) {
    var N = md.notes || []; if (!N.length) return '';
    return '<details class="card"><summary class="h3">تعریف‌ها و محدودیت‌های داده</summary><ul class="why small">' + N.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') +
      '<li>تغییر روزانه: آخرین قیمت در برابر قیمت پایانی جلسهٔ قبل. بازده یک‌ماهه: ۲۰ جلسه، با احتساب افزایش سرمایه و سود نقدی.</li>' +
      '<li>این صفحه فقط وضع بازار را نشان می‌دهد؛ هیچ عددی در آن توصیهٔ خرید یا فروش نیست.</li></ul></details>';
  }

  function render(md) {
    if (!md || !md.asOf) return '<div class="card empty">فایل داشبورد بازار هنوز منتشر نشده است.</div>';
    return '<div class="mk">' + head(md) + indices(md) + breadth(md) + money(md) + sectors(md) + lists(md) + notes(md) + '</div>';
  }
  var cur = null;
  function wire(root, md) {
    cur = md;
    root.onclick = function (e) {
      var t = e.target.closest('[data-mk-list],[data-mk-sec],[data-mk-open]'); if (!t) return;
      if (t.dataset.mkList) { ST.list = t.dataset.mkList; ST.open = null; paint(root, '#mk-lists'); }
      else if (t.dataset.mkSec) { ST.sec = t.dataset.mkSec; paint(root); }
      else if (t.dataset.mkOpen) { ST.open = ST.open === t.dataset.mkOpen ? null : t.dataset.mkOpen; paint(root); }
    };
  }
  function paint(root, anchor) {
    var y = window.scrollY, box = root.querySelector('.mk'); if (!box || !cur) return;
    box.outerHTML = render(cur); window.scrollTo(0, y);
  }
  window.HubMarket = { render: render, wire: wire };
})();
