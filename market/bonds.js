/* Altis · اوراق و اخزا: yields of the treasury bills and the fixed-income papers traded on the exchange.
 * Route #/bond. The page reads TSETMC itself (market overview and market watch, from a device in Iran), which gives the
 * last session at any hour, and also the published data/bonds.json (scripts/market/bonds.mjs); the newer session wins.
 * The tab «روند بازده» reads each bill's whole daily history from TSETMC and gives its yield on every day it traded, and the
 * median yield of the bills per day. The arithmetic is market/bondcore.js (window.MKBond), shared with the builder.
 * Treasury bills (اخزا) pay 1,000,000 rial at maturity and nothing before, so their yield follows from the price and the days
 * left: (1,000,000 / price) ^ (365 / days) − 1. It is shown at the closing price, at the best ask (what a buyer pays now) and
 * at the best bid (what a seller gets now). Papers with coupons need their coupon rate and dates, which the market watch does
 * not publish, so they are listed with their market figures only. */
(function () {
  'use strict';
  var M = window.MK; if (!M) return;
  var fa = M.fa, num = M.num, pct = M.pct, esc = M.esc, tone = M.tone, b = M.b, toman = M.toman;
  var D = null, Dload = null, Dt = 0, el = null;
  var S = { tab: 'akhza', kind: '', q: '', sort: 'days', hsel: '' };
  var NA = '<span class="muted">—</span>';

  var api = null, LIVE = { err: null }, H = null, Hrun = null, Hprog = null, Ht = 0;
  var BC = window.MKBond;
  // the newer of: TSETMC read from this device now, and the published file
  function load(force) {
    if (D && !force && Date.now() - Dt < 120000) return Promise.resolve(D);
    if (Dload) return Dload;
    var file = M.get('bonds.json').then(function (j) { return j; }, function () { return null; });
    var live = api && BC ? Promise.all([api.tse(BC.OV, 20000), api.tse(BC.MW, 60000)]).then(function (a) {
      var o = BC.fromTse(a[0], a[1]); LIVE.err = null;
      if (!o.akhza.length && !o.other.length) throw new Error('هیچ ورقهٔ قیمت‌داری در پاسخ نبود');
      return o;
    }).catch(function (e) { LIVE.err = (e && e.message) || 'خطا'; return null; }) : Promise.resolve(null);
    Dload = Promise.all([file, live]).then(function (a) {
      var f = a[0], l = a[1], x = l && (!f || !f.session || l.session.date >= f.session.date) ? l : f;
      Dload = null;
      if (!x) throw new Error('none');
      x.fromLive = x === l; D = x; Dt = Date.now(); return x;
    });
    return Dload;
  }
  function nk(s) { return String(s == null ? '' : s).replace(/[۰-۹]/g, function (c) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(c); }).replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[‌‍\s]/g, ''); }
  function p1(v) { return v == null ? NA : b(pct(v, 1, false)); }
  function card(title, sub, body) { return '<section class="card span12"><div class="hd"><h2>' + title + '</h2>' + (sub ? '<span class="sub">' + sub + '</span>' : '') + '</div>' + body + '</section>'; }
  function tbl(cols, rows) {
    return '<div class="scroll"><table class="rows"><thead><tr>' + cols.map(function (c) { return '<th' + (c.l ? ' class="l"' : '') + (c.k ? ' data-bs="' + c.k + '" style="cursor:pointer"' : '') + '>' + c.h + (c.k && S.sort === c.k ? ' ▾' : '') + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return '<tr>' + cols.map(function (c) { return '<td' + (c.l ? ' class="l"' : '') + '>' + c.f(r) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  }
  function sym(r) { return (r.ins ? '<a class="symlink" href="#/sym/' + esc(r.ins) + '">' : '<span>') + '<span class="sym">' + esc(r.sym) + '</span><span class="sn">' + esc(r.name || '') + '</span>' + (r.ins ? '</a>' : '</span>'); }
  function median(a) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

  // the yield curve: one dot per bill, days to maturity across, yield up
  function curve(A) {
    if (A.length < 2) return '';
    var W = 760, H = 220, L = 46, R = 12, T = 12, B = 30;
    var xs = A.map(function (r) { return r.days; }), ys = A.map(function (r) { return r.ytm; });
    var x0 = 0, x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    if (y1 - y0 < 0.01) { y0 -= 0.005; y1 += 0.005; }
    var pad = (y1 - y0) * 0.1; y0 -= pad; y1 += pad;
    var X = function (v) { return L + (W - L - R) * (v - x0) / (x1 - x0 || 1); }, Y = function (v) { return T + (H - T - B) * (1 - (v - y0) / (y1 - y0)); };
    var g = '', i, t;
    for (i = 0; i <= 4; i++) { t = y0 + (y1 - y0) * i / 4; g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(t).toFixed(1) + '" y2="' + Y(t).toFixed(1) + '" stroke="var(--line, rgba(127,127,127,.18))"/><text x="' + (L - 6) + '" y="' + (Y(t) + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="currentColor" opacity=".6">' + pct(t, 0, false) + '</text>'; }
    for (i = 0; i <= 4; i++) { t = x1 * i / 4; g += '<text x="' + X(t).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="11" fill="currentColor" opacity=".6">' + fa(Math.round(t)) + '</text>'; }
    var pts = A.slice().sort(function (p, q) { return p.days - q.days; });
    var path = pts.map(function (r, k) { return (k ? 'L' : 'M') + X(r.days).toFixed(1) + ' ' + Y(r.ytm).toFixed(1); }).join(' ');
    var dots = pts.map(function (r) { return '<circle cx="' + X(r.days).toFixed(1) + '" cy="' + Y(r.ytm).toFixed(1) + '" r="3.5" fill="var(--accent, #5b8def)"><title>' + esc(r.sym) + ' · ' + fa(r.days) + ' روز · ' + pct(r.ytm, 1, false) + '</title></circle>'; }).join('');
    return '<div class="scroll"><svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" style="max-width:' + W + 'px;direction:ltr" role="img" aria-label="منحنی بازده اسناد خزانه">' + g +
      '<path d="' + path + '" fill="none" stroke="var(--accent, #5b8def)" stroke-width="1.5" opacity=".5"/>' + dots + '</svg><p class="note">محور افقی: روز تا سررسید · محور عمودی: بازده تا سررسید (سالانهٔ مؤثر) به قیمت پایانی</p></div>';
  }

  function srcLine() {
    if (!D) return '';
    var s = 'جلسهٔ ' + b(fa(D.session.jdate)) + (D.session.state ? ' · ' + esc(D.session.state) : '');
    return s + ' · ' + (D.fromLive ? 'خوانده از TSETMC در همین دستگاه' : 'فایل منتشرشده' + (LIVE.err ? ' (TSETMC از این دستگاه جواب نداد)' : ''));
  }

  /* ---------- yield history: each bill's daily list from TSETMC ---------- */
  function bills() { return (D && D.akhza) || []; }
  function loadHist() {
    if (H && Date.now() - Ht < 30 * 6e4) return Promise.resolve(H);
    if (Hrun) return Hrun;
    var L = bills().filter(function (r) { return r.ins; }), out = {}, i = 0, done = 0;
    Hprog = { done: 0, of: L.length, fail: 0 };
    function one() {
      if (i >= L.length) return Promise.resolve();
      var r = L[i++];
      return api.tse('ClosingPrice/GetClosingPriceDailyList/' + r.ins + '/0', 40000).then(function (j) { out[r.ins] = BC.history(j, r.mat); }, function () { Hprog.fail++; })
        .then(function () { Hprog.done = ++done; if (here() && S.tab === 'hist') { var p = document.getElementById('bhp'); if (p) p.textContent = fa(done) + ' از ' + fa(L.length); } return new Promise(function (ok) { setTimeout(ok, 120); }); }).then(one);
    }
    Hrun = Promise.all([one(), one(), one()]).then(function () { Hrun = null; H = out; Ht = Date.now(); return H; });
    return Hrun;
  }
  function jds(d) { return fa(window.MKJ.toJ(window.MKJ.gd(d))); }
  // one or more yield lines over time; x = days, y = yield
  function chart(lines, label) {
    var P = []; lines.forEach(function (l) { l.s.forEach(function (p) { P.push(p); }); });
    if (P.length < 2) return '<div class="empty">برای رسم نمودار دادهٔ کافی نیست.</div>';
    var Jc = window.MKJ, W = 760, Hh = 240, L = 46, R = 12, T = 12, B2 = 30;
    var xs = P.map(function (p) { return Jc.gd(p[0]); }), ys = P.map(function (p) { return p[1]; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    if (y1 - y0 < 0.01) { y0 -= 0.005; y1 += 0.005; }
    var pad = (y1 - y0) * 0.08; y0 -= pad; y1 += pad;
    var X = function (v) { return L + (W - L - R) * (v - x0) / (x1 - x0 || 1); }, Y = function (v) { return T + (Hh - T - B2) * (1 - (v - y0) / (y1 - y0)); };
    var g = '', i, t;
    for (i = 0; i <= 4; i++) { t = y0 + (y1 - y0) * i / 4; g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(t).toFixed(1) + '" y2="' + Y(t).toFixed(1) + '" stroke="var(--line, rgba(127,127,127,.18))"/><text x="' + (L - 6) + '" y="' + (Y(t) + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="currentColor" opacity=".6">' + pct(t, 0, false) + '</text>'; }
    for (i = 0; i <= 4; i++) { t = Math.round(x0 + (x1 - x0) * i / 4); g += '<text x="' + X(t).toFixed(1) + '" y="' + (Hh - 10) + '" text-anchor="middle" font-size="11" fill="currentColor" opacity=".6">' + fa(Jc.toJ(t).slice(0, 7)) + '</text>'; }
    var paths = lines.map(function (l) {
      return '<path d="' + l.s.map(function (p, k) { return (k ? 'L' : 'M') + X(Jc.gd(p[0])).toFixed(1) + ' ' + Y(p[1]).toFixed(1); }).join(' ') + '" fill="none" stroke="' + l.c + '" stroke-width="1.6"/>';
    }).join('');
    return '<div class="scroll"><svg viewBox="0 0 ' + W + ' ' + Hh + '" width="100%" style="max-width:' + W + 'px;direction:ltr" role="img" aria-label="' + esc(label) + '">' + g + paths + '</svg></div>';
  }
  function hist() {
    if (!api) return card('روند بازده', '', '<div class="empty">این بخش TSETMC را از همین دستگاه می‌خواند و اینجا در دسترس نیست.</div>');
    if (!H) {
      loadHist().then(function () { if (here() && S.tab === 'hist') draw(); });
      return card('روند بازده اسناد خزانه', srcLine(), '<div class="boot"><div class="spin"></div><p>در حال خواندن سابقهٔ روزانهٔ هر ورقه از TSETMC: <span id="bhp">' + fa((Hprog && Hprog.done) || 0) + ' از ' + fa(bills().length) + '</span></p></div>');
    }
    var med = BC.medianSeries(H, 3), Ms = med.map(function (p) { return [p[0], p[1]]; });
    var now = med.length ? med[med.length - 1] : null;
    var st = function (t, back) { var v = BC.ago(Ms, back); return '<div class="stat"><div class="t">' + t + '</div><div class="v">' + (v ? p1(v[1]) : NA) + '</div><div class="s">' + (v ? jds(v[0]) : 'داده نیست') + '</div></div>'; };
    var stats = '<div class="stats"><div class="stat"><div class="t">میانهٔ بازده، آخرین روز معامله</div><div class="v">' + (now ? p1(now[1]) : NA) + '</div><div class="s">' + (now ? jds(now[0]) + ' · ' + fa(now[2]) + ' ورقه' : '') + '</div></div>' +
      st('یک هفته پیش', 7) + st('یک ماه پیش', 30) + st('سه ماه پیش', 91) + st('یک سال پیش', 365) + '</div>';
    var rows = bills().filter(function (r) { return H[r.ins] && H[r.ins].length; }).map(function (r) {
      var s = H[r.ins].map(function (p) { return [p[0], p[2]]; }), last = s[s.length - 1];
      return { r: r, s: s, last: last, m1: BC.ago(s, 30), m3: BC.ago(s, 91), n: s.length, first: s[0] };
    });
    var sel = rows.filter(function (x) { return x.r.ins === S.hsel; })[0];
    var cols = [{ h: 'نماد', f: function (x) { return sym(x.r); } }, { h: 'سررسید', f: function (x) { return b(fa(x.r.mat)); } },
      { h: 'آخرین روز معامله', f: function (x) { return b(jds(x.last[0])); } }, { h: 'بازده در آن روز', l: 1, f: function (x) { return p1(x.last[1]); } },
      { h: 'یک ماه پیش', l: 1, f: function (x) { return x.m1 ? p1(x.m1[1]) : NA; } }, { h: 'سه ماه پیش', l: 1, f: function (x) { return x.m3 ? p1(x.m3[1]) : NA; } },
      { h: 'تغییر سه‌ماهه', l: 1, f: function (x) { if (!x.m3) return NA; var d = x.last[1] - x.m3[1]; return b(fa((d * 100).toFixed(1)).replace('.', '٫') + ' واحد درصد', tone(d)); } },
      { h: 'روزهای معامله', l: 1, f: function (x) { return b(fa(x.n)) + ' <span class="dim">از ' + jds(x.first[0]) + '</span>'; } },
      { h: '', f: function (x) { return '<button class="btn sm" data-bh="' + esc(x.r.ins) + '">' + (S.hsel === x.r.ins ? 'بستن' : 'نمودار') + '</button>'; } }];
    var one = sel ? '<h3 class="grp">' + esc(sel.r.sym) + ' · بازده تا سررسید در هر روز معامله</h3>' + chart([{ s: sel.s, c: 'var(--accent, #5b8def)' }, { s: Ms.filter(function (p) { return p[0] >= sel.first[0]; }), c: 'var(--muted, #8892a6)' }], 'بازده ' + sel.r.sym) +
      '<p class="note">خط رنگی: ' + esc(sel.r.sym) + '؛ خط خاکستری: میانهٔ همهٔ اخزاهای امروز در همان روزها.</p>' : '';
    var fails = Hprog && Hprog.fail ? '<p class="note">سابقهٔ ' + fa(Hprog.fail) + ' ورقه از TSETMC نرسید. <button class="btn sm" data-b="hreload">دوباره بخوان</button></p>' : '';
    return card('روند بازده اسناد خزانه', srcLine(), stats + chart([{ s: Ms, c: 'var(--accent, #5b8def)' }], 'میانهٔ بازده اخزا') +
      '<p class="note">میانهٔ بازده تا سررسید اخزاهایی که در هر روز معامله شده‌اند (دست‌کم سه ورقه). فقط اوراقی که امروز در بازارند حساب شده‌اند؛ اوراقِ سررسیدشده در این سابقه نیستند، پس روزهای دورتر فقط اوراقِ بلندمدت‌تر را دارند. بازدهٔ هر روز با قیمت پایانی همان روز و روزهای مانده از همان روز حساب شده و کارمزد کم نشده است.</p>' +
      fails + one + tbl(cols, rows));
  }
  function sorted(A) {
    var k = S.sort, A2 = A.slice();
    A2.sort(function (x, y) { if (k === 'days') return x.days - y.days; if (k === 'val') return (y.val || 0) - (x.val || 0); return (y[k] == null ? -1 : y[k]) - (x[k] == null ? -1 : x[k]); });
    return A2;
  }
  function akhza() {
    var q = nk(S.q), A = (D.akhza || []).filter(function (r) { return !q || nk(r.sym + r.name).indexOf(q) >= 0; });
    var all = D.akhza || [], traded = all.filter(function (r) { return r.val > 0; });
    var st = '<div class="stats">' +
      '<div class="stat"><div class="t">میانهٔ بازده تا سررسید</div><div class="v">' + p1(median(all.map(function (r) { return r.ytm; }))) + '</div><div class="s">' + fa(all.length) + ' ورقه</div></div>' +
      '<div class="stat"><div class="t">کمترین و بیشترین</div><div class="v">' + p1(Math.min.apply(null, all.map(function (r) { return r.ytm; }))) + ' تا ' + p1(Math.max.apply(null, all.map(function (r) { return r.ytm; }))) + '</div><div class="s">به قیمت پایانی</div></div>' +
      '<div class="stat"><div class="t">ارزش معاملات اخزا</div><div class="v">' + b(toman(traded.reduce(function (s, r) { return s + (r.val || 0); }, 0))) + '</div><div class="s">' + fa(traded.length) + ' ورقهٔ معامله‌شده</div></div></div>';
    var cols = [{ h: 'نماد', f: sym }, { h: 'سررسید', k: 'days', f: function (r) { return b(fa(r.mat)); } }, { h: 'روز مانده', l: 1, f: function (r) { return b(fa(r.days)); } },
      { h: 'قیمت پایانی', l: 1, f: function (r) { return b(num(r.close)) + (r.chg != null ? ' <span class="' + tone(r.chg) + '">' + pct(r.chg, 2) + '</span>' : ''); } },
      { h: 'بازده تا سررسید', l: 1, k: 'ytm', f: function (r) { return b(pct(r.ytm, 1, false), 'accent'); } },
      { h: 'نرخ سادهٔ سالانه', l: 1, k: 'simple', f: function (r) { return p1(r.simple); } },
      { h: 'بازده برای خریدار اکنون', l: 1, k: 'ytmAsk', f: function (r) { return r.ytmAsk != null ? p1(r.ytmAsk) + ' <span class="dim">(' + num(r.ap) + ')</span>' : NA; } },
      { h: 'بازده برای فروشنده اکنون', l: 1, k: 'ytmBid', f: function (r) { return r.ytmBid != null ? p1(r.ytmBid) + ' <span class="dim">(' + num(r.bp) + ')</span>' : NA; } },
      { h: 'ارزش معامله', l: 1, k: 'val', f: function (r) { return r.val ? b(toman(r.val)) : NA; } }];
    return card('اسناد خزانهٔ اسلامی (اخزا)', srcLine(), st + curve(all) +
      '<div class="tools"><input id="bq" type="search" placeholder="نماد" value="' + esc(S.q) + '"></div>' + tbl(cols, sorted(A)) +
      '<p class="note">اخزا تا سررسید سودی نمی‌دهد و در سررسید ۱٬۰۰۰٬۰۰۰ ریال می‌پردازد. بازده تا سررسید = (۱٬۰۰۰٬۰۰۰ ÷ قیمت) به توان (۳۶۵ ÷ روز مانده) منهای یک. «برای خریدار اکنون» با بهترین قیمت فروش در تابلو و «برای فروشنده اکنون» با بهترین قیمت خرید حساب شده است. کارمزد معامله کم نشده است.</p>');
  }
  function others() {
    var O = D.other || [], kinds = {};
    O.forEach(function (r) { kinds[r.kind] = (kinds[r.kind] || 0) + 1; });
    var q = nk(S.q), R = O.filter(function (r) { return (!S.kind || r.kind === S.kind) && (!q || nk(r.sym + r.name).indexOf(q) >= 0); });
    var chips = '<div class="chips"><button class="chip' + (!S.kind ? ' on' : '') + '" data-bk="">همه (' + fa(O.length) + ')</button>' + Object.keys(kinds).sort(function (x, y) { return kinds[y] - kinds[x]; }).map(function (k) { return '<button class="chip' + (S.kind === k ? ' on' : '') + '" data-bk="' + esc(k) + '">' + esc(k) + ' (' + fa(kinds[k]) + ')</button>'; }).join('') + '</div>';
    var cols = [{ h: 'نماد', f: sym }, { h: 'نوع', f: function (r) { return esc(r.kind); } },
      { h: 'قیمت پایانی', l: 1, f: function (r) { return b(num(r.close)); } }, { h: 'تغییر', l: 1, f: function (r) { return r.chg != null ? b(pct(r.chg, 2), tone(r.chg)) : NA; } },
      { h: 'آخرین', l: 1, f: function (r) { return r.last ? b(num(r.last)) : NA; } }, { h: 'بهترین خرید / فروش', l: 1, f: function (r) { return (r.bp ? b(num(r.bp)) : '—') + ' / ' + (r.ap ? b(num(r.ap)) : '—'); } },
      { h: 'ارزش معامله', l: 1, f: function (r) { return r.val ? b(toman(r.val)) : NA; } }, { h: 'تعداد معامله', l: 1, f: function (r) { return r.trades ? b(num(r.trades)) : NA; } }];
    return card('سایر اوراق بدهی', srcLine(), '<div class="tools">' + chips + '<input id="bq" type="search" placeholder="نماد" value="' + esc(S.q) + '"></div>' + tbl(cols, R) +
      '<p class="note">بازده این اوراق به نرخ کوپن و تاریخ‌های پرداخت سود بستگی دارد که در دیده‌بان بورس منتشر نمی‌شود؛ برای همین فقط قیمت و معاملاتشان آمده است.</p>');
  }
  function sheets() {
    var r = function (v) { return typeof v === 'number' && isFinite(v) ? v : null; };
    return [['اخزا', ['نماد', 'نام کامل', 'سررسید', 'روز مانده', 'قیمت پایانی', 'تغییر', 'بازده تا سررسید', 'نرخ ساده سالانه', 'بهترین فروش', 'بازده برای خریدار', 'بهترین خرید', 'بازده برای فروشنده', 'ارزش معامله (ریال)', 'تعداد معامله'],
      (D.akhza || []).map(function (x) { return [x.sym, x.name, x.mat, x.days, r(x.close), r(x.chg), r(x.ytm), r(x.simple), r(x.ap), r(x.ytmAsk), r(x.bp), r(x.ytmBid), r(x.val), r(x.trades)]; }), [6, 7, 8, 10, 12]],
      ['سایر اوراق', ['نماد', 'نام کامل', 'نوع', 'قیمت پایانی', 'تغییر', 'آخرین', 'بهترین خرید', 'بهترین فروش', 'ارزش معامله (ریال)', 'تعداد معامله'],
      (D.other || []).map(function (x) { return [x.sym, x.name, x.kind, r(x.close), r(x.chg), r(x.last), r(x.bp), r(x.ap), r(x.val), r(x.trades)]; }), [5]]].concat(H ? [
      ['روند بازده (میانه)', ['تاریخ', 'میانهٔ بازده تا سررسید', 'تعداد ورقه'], BC.medianSeries(H, 3).map(function (p) { return [window.MKJ.toJ(window.MKJ.gd(p[0])), r(p[1]), p[2]]; }), [2]],
      ['روند بازده (هر ورقه)', ['نماد', 'سررسید', 'تاریخ', 'قیمت پایانی', 'بازده تا سررسید'], [].concat.apply([], bills().filter(function (x) { return H[x.ins]; }).map(function (x) { return H[x.ins].map(function (p) { return [x.sym, x.mat, window.MKJ.toJ(window.MKJ.gd(p[0])), r(p[1]), r(p[2])]; }); })), [5]]] : []);
  }
  function draw() {
    if (!el || !D) return;
    var head = '<section class="card span12"><div class="tools"><div class="tabs" data-bt>' + [['akhza', 'اسناد خزانه (اخزا)'], ['hist', 'روند بازده'], ['other', 'سایر اوراق']].map(function (x) { return '<button data-v="' + x[0] + '" class="' + (S.tab === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') +
      '</div><button class="btn sm" data-b="xlsx">خروجی اکسل</button></div></section>';
    el.innerHTML = head + (S.tab === 'akhza' ? akhza() : S.tab === 'hist' ? hist() : others());
  }
  function render(R, target, taapi) {
    el = target; if (taapi) api = taapi;
    if (R[1] === 'other' || R[1] === 'akhza' || R[1] === 'hist') S.tab = R[1];
    if (!D) el.innerHTML = '<div class="boot"><div class="spin"></div><p>در حال خواندن اوراق از TSETMC…</p></div>'; else draw();
    load(false).then(function () { if (!document.activeElement || !document.activeElement.closest('input,select')) draw(); }, function () {
      if (!D) el.innerHTML = '<section class="card span12"><div class="empty">اوراق و اخزا خوانده نشد: TSETMC از این دستگاه جواب نداد' + (LIVE.err ? ' (' + esc(LIVE.err) + ')' : '') + ' و فایل منتشرشده هم نرسید. TSETMC فقط به اینترنت داخل ایران جواب می‌دهد؛ اگر VPN روشن است، خاموشش کنید و دوباره بخوانید. <button class="btn sm" data-b="reload">دوباره بخوان</button></div></section>';
    });
  }
  function here() { return el && location.hash.indexOf('#/bond') === 0; }
  document.addEventListener('click', function (e) {
    if (!here() || !el.contains(e.target)) return;
    var t;
    if ((t = e.target.closest('[data-bt] button'))) { S.tab = t.getAttribute('data-v'); S.q = ''; draw(); return; }
    if ((t = e.target.closest('[data-bk]'))) { S.kind = t.getAttribute('data-bk'); draw(); return; }
    if ((t = e.target.closest('[data-bs]'))) { S.sort = t.getAttribute('data-bs'); draw(); return; }
    if ((t = e.target.closest('[data-b="xlsx"]'))) { if (window.MKX) window.MKX.exportBtn(t, function () { return { sheets: sheets(), name: 'bonds-' + String(D.session.jdate).replace(/\//g, '') + '.xlsx', info: [['جلسه', D.session.jdate], ['منبع', D.src + (D.fromLive ? ' (همین دستگاه)' : '')], ['ساخت فایل', D.builtAt], ['روش', 'بازده تا سررسید اخزا = (۱٬۰۰۰٬۰۰۰ ÷ قیمت) ^ (۳۶۵ ÷ روز مانده) − ۱؛ کارمزد کم نشده است']] }; }); return; }
    if ((t = e.target.closest('[data-bh]'))) { var k = t.getAttribute('data-bh'); S.hsel = S.hsel === k ? '' : k; draw(); return; }
    if ((t = e.target.closest('[data-b="hreload"]'))) { H = null; Ht = 0; draw(); return; }
    if ((t = e.target.closest('[data-b="reload"]'))) { D = null; render(['bond', S.tab], el); }
  });
  document.addEventListener('input', function (e) {
    if (!here() || e.target.id !== 'bq') return;
    S.q = e.target.value.trim(); var pos = e.target.selectionStart; draw(); var i = document.getElementById('bq'); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch (x) {} }
  });
  setInterval(function () { if (here() && !document.hidden) load(true).then(function () { if (!document.activeElement || !document.activeElement.closest('input,select')) draw(); }, function () {}); }, 300000);
  window.MarketBonds = { render: render, _s: S, _sheets: function () { return sheets(); } };
})();
