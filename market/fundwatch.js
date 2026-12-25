/* Altis · fund watch (#/fw): what the leveraged funds «اهرم» and «موج» and the managed account «PRXسبد-شرک63048--شرک79403-»
 * hold and every change TSETMC shows in it. Source: ../hub/data/fundwatch.json, published by the Altis data server in Iran or by the Altis Windows app while it is open
 * (iran-server/fundwatch.js) from TSETMC's shareholder lists and the funds' own monthly reports. The page only shows that file.
 * TSETMC lists a holder only where it owns about 1% of a company or more, and some time after the trade; the page says so.
 * Nothing here is a buy or sell call. */
(function () {
  'use strict';
  var M = window.MK; if (!M) return;
  var fa = M.fa, num = M.num, esc = M.esc, b = M.b;
  var el = null, J = null, Jt = 0, loading = null, err = null;
  var KIND = { new: ['خرید · ورود به فهرست', 'good'], add: ['خرید · درصد بالا رفت', 'good'], cut: ['فروش · درصد پایین آمد', 'crit'], exit: ['فروش · خروج از فهرست', 'crit'], report: ['گزارش ماهانه منتشر شد', ''] };
  function pc(v) { return num(Math.round((+v || 0) * 1000) / 1000) + '٪'; }
  var fD = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' });
  var fT = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' });
  function de(d) { d = String(d || ''); if (!/^\d{8}$/.test(d)) return '—'; return fa(fD.format(new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8))))); }
  function tm(iso) { var t = Date.parse(iso); return isFinite(t) ? fa(fT.format(new Date(t))) : '—'; }
  function mil(v) { v = +v || 0; return Math.abs(v) >= 1e6 ? num(Math.round(v / 1e5) / 10) + ' میلیون' : num(v); }
  function card(span, title, sub, body) { return '<section class="card ' + span + '"><div class="hd"><h2>' + title + '</h2>' + (sub ? '<span class="sub">' + sub + '</span>' : '') + '</div>' + body + '</section>'; }
  function label(t) { var x = (J.targets || []).filter(function (y) { return y.id === t; })[0]; return x ? x.label : t; }

  function load() {
    if (loading) return loading;
    loading = fetch('../hub/data/fundwatch.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) { J = j; Jt = Date.now(); err = null; loading = null; return j; }, function (e) { err = e.message || 'خطا'; loading = null; throw e; });
    return loading;
  }
  function events() {
    var L = (J.events || []).slice().reverse().slice(0, 40);
    if (!L.length) return '<div class="empty">هنوز تغییری ثبت نشده است. Altis روی رایانه (وقتی باز است) یا سرور داخل ایران هر ۳۰ دقیقه فهرست سهامداران TSETMC را می‌خواند؛ خواندن اول همهٔ نمادها حدود ۲۰ دقیقه طول می‌کشد و تغییرها از خواندن بعدی ثبت می‌شوند.</div>';
    return '<div class="scroll"><table class="rows"><thead><tr><th>دارنده</th><th>رویداد</th><th>نماد</th><th class="l">درصد سهامداری</th><th class="l">تعداد سهم</th><th class="l">تاریخ TSETMC</th><th class="l">دیده‌شده</th></tr></thead><tbody>' +
      L.map(function (e) {
        var k = KIND[e.kind] || [e.kind, ''], what = e.kind === 'report' ? (e.url ? '<a href="' + esc(e.url) + '" target="_blank" rel="noopener">' + esc(e.n || 'گزارش') + '</a>' : esc(e.n || '')) : '<span class="sym">' + esc(e.s || e.cIsin) + '</span>' + (e.n ? ' <span class="muted">' + esc(e.n) + '</span>' : '');
        var sh = e.kind === 'report' ? '' : e.kind === 'new' ? b(mil(e.shares)) : e.kind === 'exit' ? mil(e.prev) + ' ← ۰' : mil(e.prev) + ' ← ' + b(mil(e.shares));
        var pp = e.kind === 'report' ? '' : e.kind === 'new' ? b(pc(e.pct)) : e.kind === 'exit' ? pc(e.pctPrev) + ' ← زیر ۱٪' : pc(e.pctPrev) + ' ← ' + b(pc(e.pct), k[1]);
        return '<tr><td>' + esc(label(e.t)) + '</td><td>' + b(k[0], k[1]) + '</td><td>' + what + '</td><td class="l">' + pp + '</td><td class="l">' + sh + '</td><td class="l">' + (e.kind === 'report' ? fa(e.date || '—') : de(e.dEven)) + '</td><td class="l muted">' + tm(e.seen) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function holder(t) {
    var H = J.holdings && J.holdings[t.id], Mo = J.monthly && J.monthly[t.id], rp = J.reports && J.reports[t.id], out = '';
    out += '<h3>در فهرست سهامداران TSETMC' + (H && H.asOf ? ' · ' + de(H.asOf) : '') + '</h3>';
    if (!H) out += '<div class="empty">خواندن فهرست سهامداران TSETMC هنوز به این صفحه نرسیده است. فهرست ماهانهٔ زیر از گزارش خود صندوق است، نه از TSETMC.</div>';
    else if (!H.rows.length) out += '<div class="empty">در هیچ شرکتی جزو سهامداران عمده دیده نشد.</div>';
    else out += '<table class="rows"><tbody>' + H.rows.slice(0, 30).map(function (r) { return '<tr><td><span class="sym">' + esc(r.s) + '</span> <span class="muted">' + esc(r.n || '') + '</span></td><td class="l">' + mil(r.shares) + '</td><td class="l">' + b(num(r.pct) + '٪') + '</td></tr>'; }).join('') + '</tbody></table>';
    if (Mo && Mo.rows) {
      out += '<h3>' + (Mo.full ? 'گزارش ماهانه' : 'ده سهم اول گزارش ماهانه') + ' · تا ' + fa(Mo.asOf) + '</h3><table class="rows"><tbody>' +
        Mo.rows.map(function (r) { var mv = r.move ? KIND[r.move] : null; return '<tr><td>' + esc(r.n) + (mv ? ' ' + b(mv[0], mv[1]) : '') + (r.note ? ' <span class="muted">' + esc(r.note) + '</span>' : '') + '</td><td class="l">' + b(num(r.pct) + '٪') + '</td></tr>'; }).join('') + '</tbody></table>' +
        (Mo.topBuys ? '<p class="note">بیشترین خریدهای ماه (' + esc(Mo.unit || '') + '): ' + Mo.topBuys.map(function (x) { return esc(x[0]) + ' ' + num(x[1]); }).join('، ') + '</p>' : '') +
        (Mo.exited && Mo.exited.length ? '<p class="note">کامل فروخته شد: ' + esc(Mo.exited.join('، ')) + (Mo.inAndOut && Mo.inAndOut.length ? ' · در همان ماه خریده و فروخته شد: ' + esc(Mo.inAndOut.join('، ')) : '') + '</p>' : '') +
        '<p class="note">منبع: ' + esc(Mo.src || '') + (Mo.url ? ' · <a href="' + esc(Mo.url) + '" target="_blank" rel="noopener">فایل گزارش</a>' : '') + '</p>';
    }
    if (rp && rp.url) out += '<p class="note">تازه‌ترین گزارش در سایت صندوق: <a href="' + esc(rp.url) + '" target="_blank" rel="noopener">' + esc(rp.title || 'گزارش') + '</a>' + (rp.date ? ' · ' + fa(rp.date) : '') + '</p>';
    return card('span6', esc(t.title), '', out);
  }
  function draw() {
    if (!J) { el.innerHTML = err ? card('span12', 'پیگیری صندوق‌ها', '', '<div class="empty">فایل پیگیری صندوق‌ها خوانده نشد (' + esc(err) + '). <button class="btn sm" data-fw="reload">دوباره بخوان</button></div>') : '<div class="boot"><div class="spin"></div><p>در حال خواندن…</p></div>'; return; }
    var st = J.status || {}, sc = st.scan || {};
    el.innerHTML =
      card('span12', 'پیگیری اهرم، موج و سبد PRX', 'به‌روزرسانی ' + b(tm(J.at)) + (sc.at ? ' · آخرین خواندن کامل TSETMC ' + b(tm(sc.at)) : '') + (J.src === 'altis' ? ' · منبع: Altis روی رایانه (فقط وقتی باز است)' : J.src === 'server' ? ' · منبع: سرور داخل ایران' : ''),
        events() + '<p class="note">' + esc(J.note || '') + ' خرید پشت سر یک صندوق با تأخیر انجام می‌شود و صندوق‌های اهرمی بیشتر سهم‌های بزرگ بازار را نگه می‌دارند؛ این ریسک دارد و سودی را تضمین نمی‌کند. صاحب حساب PRX در دادهٔ عمومی TSETMC معلوم نیست.</p>' +
        (sc.err ? '<p class="note crit">آخرین خواندن کامل کامل نشد: ' + esc(sc.err) + '</p>' : '') + (st.seed ? '<p class="note">' + esc(st.seed) + '</p>' : '')) +
      (J.targets || []).map(holder).join('');
  }
  function render(R, target) {
    el = target; draw();
    if (!J || Date.now() - Jt > 120000) load().then(draw, draw);
  }
  document.addEventListener('click', function (e) { if (el && el.contains(e.target) && e.target.closest('[data-fw="reload"]')) { J = null; render(null, el); } });
  /* ---------- Excel (button: market/export.js): every event, then each holder's TSETMC list and monthly report ---------- */
  function xl() {
    var K = window.MKX; if (!K || !J) return null;
    var pcv = function (v) { return v == null || !isFinite(+v) ? null : +v / 100; }, kd = function (k) { return (KIND[k] || [k || ''])[0]; };
    var S = [K.sheet('خرید و فروش‌ها', [['دارنده', function (e) { return label(e.t); }], ['رویداد', function (e) { return kd(e.kind); }], ['نماد', function (e) { return e.kind === 'report' ? '' : e.s || e.cIsin; }], ['نام', function (e) { return e.n || ''; }], ['درصد پیش از تغییر', function (e) { return pcv(e.pctPrev); }, 'p'], ['درصد پس از تغییر', function (e) { return pcv(e.pct); }, 'p'], ['تعداد پیش از تغییر', function (e) { return e.prev; }], ['تعداد پس از تغییر', function (e) { return e.shares; }], ['تاریخ TSETMC', function (e) { return e.kind === 'report' ? e.date || '' : K.j(e.dEven); }]], (J.events || []).slice().reverse())];
    (J.targets || []).forEach(function (t) {
      var H = J.holdings && J.holdings[t.id], Mo = J.monthly && J.monthly[t.id];
      if (H) S.push(K.sheet(t.label + ' · TSETMC', [['نماد', function (r) { return r.s; }], ['نام', function (r) { return r.n || ''; }], ['تعداد سهم', function (r) { return r.shares; }], ['درصد از شرکت', function (r) { return pcv(r.pct); }, 'p'], ['تاریخ', function () { return K.j(H.asOf); }]], H.rows));
      if (Mo && Mo.rows) S.push(K.sheet(t.label + ' · گزارش ماهانه', [['شرکت', function (r) { return r.n; }], ['درصد از صندوق', function (r) { return pcv(r.pct); }, 'p'], ['تعداد سهم', function (r) { return r.shares; }], ['تغییر در ماه', function (r) { return r.move ? kd(r.move) : ''; }], ['توضیح', function (r) { return r.note || ''; }], ['تا تاریخ', function () { return Mo.asOf; }]], Mo.rows));
    });
    return { name: 'fundwatch', sheets: S, info: [['به‌روزرسانی', tm(J.at)], ['منبع', 'فهرست سهامداران TSETMC و گزارش ماهانهٔ صندوق‌ها'], ['توضیح', J.note || '']] };
  }
  window.MarketFundWatch = { render: render, xl: xl };
})();
