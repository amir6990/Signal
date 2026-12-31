/* Altis · Money Flow & Smart Money (#/mf): who put money in and who took it out, how strongly, and whether the pattern said something about
 * later returns in the test (docs/SMART_MONEY.md). Reads data/engine/smart.json and smart-hist.json, written after every session by
 * scripts/market/engine/desk/smartday.py. Nothing is computed here that changes a score; the page words, sorts and filters.
 * Money flow, flow strength and smart money are kept apart. An indicator that failed the test has weight zero and is marked «فقط اطلاع». */
(function () {
  'use strict';
  var M = window.MK, J = window.MKJ; if (!M) return;
  var fa = M.fa, num = M.num, pct = M.pct, esc = M.esc, tone = M.tone, b = M.b, toman = M.toman, NA = '<span class="muted">—</span>';
  var D = null, Dt = 0, run = null, H = null, Hrun = null, el = null, api = null, R = [];
  var S = { tab: 'sum', w: 5, q: '', ind: '', mk: '', lab: '', sort: 'p', dir: -1, lim: 60, open: '' };
  var LAB = [
    ['انباشت', 'Accumulation', 'good', 'الگوی خرید شبیه مواردی است که در آزمون بعداً بهتر از بقیه رشد کرده‌اند و قیمت هنوز خیلی بالا نرفته است.'],
    ['ورود پول هوشمند', 'Smart Money Inflow', 'good', 'همان الگوی خوبِ خرید، ولی قیمت در ۲۰ جلسهٔ اخیر جزو پررشدترین‌ها بوده است.'],
    ['توزیع', 'Distribution', 'crit', 'الگو شبیه مواردی است که بعداً از بقیه عقب مانده‌اند و قیمت هنوز پایین نیامده است؛ یعنی احتمالاً دارند می‌فروشند.'],
    ['خروج پول هوشمند', 'Smart Money Outflow', 'crit', 'همان الگوی بدِ فروش، و قیمت هم در ۲۰ جلسهٔ اخیر جزو ضعیف‌ترین‌ها بوده است.'],
    ['خنثی', 'Neutral', 'muted', 'نشانهٔ روشنی به هیچ طرف نیست.']];
  // name, group, what it measures, a high value, a low value
  var IND = {
    nf5: ['خالص پول حقیقی، ۵ جلسه', 'جریان پول', 'خرید حقیقی‌ها منهای فروششان، نسبت به کل معاملهٔ سهم.', 'حقیقی‌ها از حقوقی‌ها خریده‌اند.', 'حقیقی‌ها به حقوقی‌ها فروخته‌اند.'],
    nf20: ['خالص پول حقیقی، ۲۰ جلسه', 'جریان پول', 'همان عدد برای حدود یک ماه.', 'یک ماه خرید خالص حقیقی.', 'یک ماه خرید خالص حقوقی.'],
    nf60: ['خالص پول حقیقی، ۶۰ جلسه', 'جریان پول', 'همان عدد برای حدود سه ماه.', 'سه ماه خرید خالص حقیقی.', 'سه ماه خرید خالص حقوقی.'],
    nfmc20: ['خالص پول نسبت به ارزش بازار', 'جریان پول', 'پول حقیقیِ واردشده در ۲۰ جلسه، تقسیم بر ارزش کل شرکت.', 'پول واردشده برای اندازهٔ شرکت زیاد است.', 'پول خارج‌شده برای اندازهٔ شرکت زیاد است.'],
    nfz5: ['غیرعادی بودن جریان پول', 'جریان پول', 'جریان ۵ جلسهٔ اخیر در مقایسه با یک سال گذشتهٔ همین سهم.', 'ورود پول برای این سهم غیرعادی است (بالای ۲ یعنی کم‌سابقه).', 'خروج پول برای این سهم غیرعادی است.'],
    pw5: ['قدرت خریدار حقیقی، ۵ جلسه', 'قدرت', 'هر خریدار حقیقی به‌طور میانگین چند برابرِ هر فروشندهٔ حقیقی پول گذاشته است.', 'بالای ۱: خریدارها درشت‌ترند.', 'زیر ۱: فروشنده‌ها درشت‌ترند.'],
    pw20: ['قدرت خریدار حقیقی، ۲۰ جلسه', 'قدرت', 'همان نسبت برای حدود یک ماه.', 'یک ماه خریدار درشت‌تر.', 'یک ماه فروشندهٔ درشت‌تر.'],
    pw60: ['قدرت خریدار حقیقی، ۶۰ جلسه', 'قدرت', 'همان نسبت برای حدود سه ماه.', 'سه ماه خریدار درشت‌تر.', 'سه ماه فروشندهٔ درشت‌تر.'],
    pwz5: ['غیرعادی بودن قدرت خریدار', 'قدرت', 'قدرت خریدار این هفته در مقایسه با یک سال گذشتهٔ همین سهم.', 'خریدارها از همیشه درشت‌ترند.', 'فروشنده‌ها از همیشه درشت‌ترند.'],
    tk5: ['اندازهٔ خرید هر حقیقی', 'قدرت', 'پول هر خریدار حقیقی در ۵ جلسه، نسبت به ۱۲۰ جلسهٔ خودش.', 'کدهای پولدارتر آمده‌اند.', 'خریدها خردتر شده است.'],
    pwN20: ['قدرت خریدار حقوقی', 'قدرت', 'پول هر خریدار حقوقی نسبت به هر فروشندهٔ حقوقی، ۲۰ جلسه.', 'حقوقی‌های خریدار درشت‌ترند.', 'حقوقی‌های فروشنده درشت‌ترند.'],
    cnN20: ['تعداد حقوقی‌های خریدار', 'رفتار حقوقی', 'در ۲۰ جلسه چند حقوقی خریدند در برابر چند حقوقی که فروختند.', 'حقوقی‌های بیشتری خریدار بوده‌اند؛ فقط کار یک بازارگردان نیست.', 'حقوقی‌های بیشتری فروشنده بوده‌اند.'],
    vs5: ['رونق معامله', 'فعالیت', 'ارزش معاملهٔ ۵ جلسه نسبت به ۱۲۰ جلسه.', 'سهم شلوغ‌تر از عادت خودش است.', 'سهم خلوت‌تر از عادت خودش است.'],
    ip20: ['سهم حقوقی‌ها از معامله', 'رفتار حقوقی', 'چند درصد خرید و فروش ۲۰ جلسه با حقوقی‌ها بوده است.', 'حقوقی‌ها فعال‌اند.', 'معامله بیشتر میان حقیقی‌هاست.'],
    per20: ['پایداری قدرت خریدار', 'تداوم', 'در چند درصد از ۲۰ جلسه، خریدار حقیقی درشت‌تر از فروشنده بوده است.', 'خرید درشت ادامه‌دار است، نه یک‌روزه.', 'بیشتر روزها فروشنده درشت‌تر بوده است.'],
    perN20: ['پایداری خرید حقوقی', 'تداوم', 'در چند درصد از ۲۰ جلسه، حقوقی خالص خریدار بوده است.', 'خرید حقوقی ادامه‌دار است.', 'فروش حقوقی ادامه‌دار است.'],
    abI20: ['جذب عرضه: خریدار قوی، قیمت عقب', 'جذب عرضه', 'قدرت خریداری که قیمت هنوز به آن جواب نداده است.', 'خریدار درشت هست ولی قیمت به همان اندازه بالا نرفته است.', 'قیمت بالا رفته ولی خریدار درشت پشت آن نیست.'],
    abN20: ['جذب عرضهٔ حقوقی', 'جذب عرضه', 'خرید خالص حقوقی که قیمت به آن جواب نداده است.', 'حقوقی می‌خرد ولی قیمت بالا نرفته است.', 'حقوقی می‌فروشد ولی قیمت پایین نیامده است.'],
    cmf20: ['پایان روز نزدیک سقف یا کف', 'قیمت و حجم', 'معامله‌های ۲۰ جلسه بیشتر در روزهایی بوده که قیمت پایانی نزدیک سقف روز بسته شده یا نزدیک کف.', 'نزدیک سقف روز بسته شده؛ در بازار ایران این سهم‌ها بعداً ضعیف‌تر بوده‌اند.', 'نزدیک کف روز بسته شده؛ بعداً بهتر بوده‌اند.'],
    px20: ['قیمت خرید حقیقی نسبت به میانگین روز', 'قیمت و حجم', 'حقیقی‌ها گران‌تر از میانگین روز خریده‌اند یا ارزان‌تر.', 'با عجله و گران‌تر خریده‌اند.', 'ارزان‌تر خریده‌اند.'] };
  var DIV = {
    lowStrong: ['قیمت عقب مانده، خریدار قوی', 'good', 'رشد قیمت در ۲۰ جلسه جزو یک‌سوم پایین بازار است، ولی قدرت خریدار حقیقی جزو یک‌سوم بالاست.'],
    outStrong: ['خروج خالص حقیقی، ولی خریدار درشت', 'good', 'حقیقی‌ها در مجموع فروشنده بوده‌اند، ولی قدرت خریدارشان جزو یک‌سوم بالای بازار است: فروش‌ها خرد و خریدها درشت‌تر بوده است.'],
    highWeak: ['قیمت جلو افتاده، خریدار ضعیف', 'crit', 'رشد قیمت در ۲۰ جلسه جزو یک‌سوم بالای بازار است، ولی قدرت خریدار حقیقی جزو یک‌سوم پایین است.'],
    inWeak: ['ورود خالص حقیقی، ولی خریدار خرد', 'crit', 'حقیقی‌ها در مجموع خریدار بوده‌اند، ولی قدرت خریدارشان جزو یک‌سوم پایین بازار است: خریدها خرد و فروش‌ها درشت‌تر بوده است.'] };
  function get(f) { return M.get('engine/' + f); }
  function load(force) {
    if (D && !force && Date.now() - Dt < 12e4) return Promise.resolve(D); if (run) return run;
    run = get('smart.json').then(function (j) {
      run = null; if (!j || j.v !== 1 || !Array.isArray(j.r)) throw new Error('شکل فایل درست نبود');
      j.by = {}; j.L = j.r.map(function (r) { var o = {}; j.k.forEach(function (k, i) { o[k] = r[i]; }); j.by[o.ins] = o; return o; }); if (D && D.asOf !== j.asOf) H = null; D = j; Dt = Date.now(); return D;
    }, function (e) { run = null; if (D) return D; throw e; }); return run;
  }
  function loadH() { if (H || Hrun) return; Hrun = get('smart-hist.json').then(function (j) { H = j; Hrun = null; if (here()) draw(); }, function () { H = { d: [], s: {} }; Hrun = null; if (here()) draw(); }); }
  function here() { return el && location.hash.indexOf('#/mf') === 0; }
  function jd(n) { try { return fa(J.toJ(J.gd(n))); } catch (e) { return '—'; } }
  function wk(n) { try { return J.day(J.gd(n)) + ' ' + jd(n); } catch (e) { return jd(n); } }
  function rowOf(o) { return (api && api.by && api.by(o.ins)) || null; }
  function ind(o) { var r = rowOf(o); return (r && r.ind) || ''; }
  function mkt(o) { var r = rowOf(o); return (r && r.mk) || ''; }
  function m(v, s) { return typeof v === 'number' ? b(toman(v * 1e7, s !== false), tone(v)) : NA; }      // the file is in million toman
  function x(v) { return typeof v === 'number' ? b(num(v, 2) + '×', v > 1 ? 'good' : v < 1 ? 'crit' : '') : NA; }
  function p0(v) { return typeof v === 'number' ? b(pct(v, 0, false)) : NA; }
  function lab(o) { var l = LAB[o.lab]; return l ? '<b class="' + l[2] + '">' + l[0] + '</b>' : '<span class="dim">بدون امتیاز</span>'; }
  function cell(o) { var r = rowOf(o); return '<a class="symlink" href="#/sym/' + esc(o.ins) + '"><span class="sym">' + esc(o.s) + '</span><span class="sn">' + esc((r && r.n) || (D.fund && D.fund[o.ins] ? 'صندوق یا ورقهٔ دیگر' : '')) + '</span></a>'; }
  function card(t, sub, body, cls) { return '<section class="card ' + (cls || 'span12') + '"><div class="hd"><h2>' + t + '</h2>' + (sub ? '<span class="sub">' + sub + '</span>' : '') + '</div>' + body + '</section>'; }
  function tbl(cols, rows, key) {
    return '<div class="scroll"><table class="rows"><thead><tr>' + cols.map(function (c) { return '<th' + (c.l ? ' class="l"' : '') + '>' + (c.s ? '<button class="th' + (S.sort === c.s ? ' on' : '') + '" data-ms="' + c.s + '">' + c.h + (S.sort === c.s ? (S.dir < 0 ? ' ↓' : ' ↑') : '') + '</button>' : c.h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r, i) { var k = key ? key(r) : ''; return '<tr' + (k ? ' class="clk' + (S.open === k ? ' on' : '') + '" data-mo="' + esc(k) + '"' : '') + '>' + cols.map(function (c) { return '<td' + (c.l ? ' class="l"' : '') + '>' + c.f(r, i) + '</td>'; }).join('') + '</tr>' + (k && S.open === k ? '<tr class="fcx"><td colspan="' + cols.length + '">' + panel(r) + '</td></tr>' : ''); }).join('') + '</tbody></table></div>';
  }
  function wIn(k) { return (D.weights[k] || {}).w || {}; }
  function share(k) { var w = wIn('SMI'), t = 0; Object.keys(w).forEach(function (q) { t += Math.abs(w[q]); }); return w[k] != null && t ? Math.abs(w[k]) / t : 0; }
  // a fund or a paper is scored as in the test, but its price follows its assets: it is marked and left out of the lists of shares
  function other(o) { return !!(D.fund && D.fund[o.ins]); }
  function side(s) { return D.L.filter(function (o) { return !other(o) && (s > 0 ? o.lab === 0 || o.lab === 1 : o.lab === 2 || o.lab === 3); }).sort(function (a, c) { return s * (c.q - a.q) || c.v20 - a.v20; }); }
  function rec(h, sd, sc) { return ((D.rec && D.rec.index) || []).filter(function (r) { return r.score === (sc || 'SMI') && r.H === h && r.side === sd; })[0]; }
  function bars(v, d, w, h, fmt) {   // money in above the line, out below it
    var X = v.filter(function (q) { return typeof q === 'number'; }); if (!X.length) return '<div class="empty">هنوز داده‌ای نیست.</div>';
    var mx = Math.max.apply(null, X.map(Math.abs)) || 1, n = v.length, L = 4, Rr = 74, y0 = h / 2 - 6, s = (w - L - Rr) / n, o = '<line x1="' + L + '" x2="' + (w - Rr) + '" y1="' + y0 + '" y2="' + y0 + '" stroke="var(--line2)"/>';
    v.forEach(function (q, i) { if (typeof q !== 'number') return; var z = Math.max(1, Math.abs(q) / mx * (h / 2 - 16)); o += '<rect x="' + (L + i * s).toFixed(1) + '" width="' + Math.max(1, s * 0.74).toFixed(1) + '" y="' + (q > 0 ? y0 - z : y0).toFixed(1) + '" height="' + z.toFixed(1) + '" fill="var(--' + (q > 0 ? 'good' : 'crit') + ')"><title>' + jd(d[i]) + ' · ' + fmt(q).replace(/<[^>]+>/g, '') + '</title></rect>'; });
    o += '<text x="' + (w - Rr + 6) + '" y="16" fill="var(--dim)" font-size="10.5">' + fmt(mx) + '</text><text x="' + (w - Rr + 6) + '" y="' + (h - 24) + '" fill="var(--dim)" font-size="10.5">' + fmt(-mx) + '</text>';
    (w < 420 ? [0, n - 1] : [0, Math.floor(n / 2), n - 1]).forEach(function (i, k) { o += '<text x="' + (L + (i + .5) * s).toFixed(1) + '" y="' + (h - 4) + '" fill="var(--dim)" font-size="10.5" text-anchor="' + (i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle') + '">' + jd(d[i]) + '</text>'; });
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" preserveAspectRatio="none">' + o + '</svg>';
  }
  function line(v, d, w, h, lo, hi, mid, fmt, col) {
    var L = 4, Rr = 74, n = v.length, X = function (i) { return L + i / Math.max(1, n - 1) * (w - L - Rr); }, Y = function (q) { return 8 + (1 - (Math.min(hi, Math.max(lo, q)) - lo) / (hi - lo)) * (h - 30); }, o = '', p = '', on = false;
    [lo, mid, hi].forEach(function (g) { o += '<line x1="' + L + '" x2="' + (w - Rr) + '" y1="' + Y(g).toFixed(1) + '" y2="' + Y(g).toFixed(1) + '" stroke="var(--' + (g === mid ? 'line2' : 'line') + ')"/><text x="' + (w - Rr + 6) + '" y="' + (Y(g) + 4).toFixed(1) + '" fill="var(--dim)" font-size="10.5">' + fmt(g) + '</text>'; });
    v.forEach(function (q, i) { if (typeof q !== 'number') { on = false; return; } p += (on ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(q).toFixed(1); on = true; });
    if (!p) return '<div class="empty">برای این نماد هنوز امتیازی نیست.</div>';
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" preserveAspectRatio="none">' + o + '<path d="' + p + '" fill="none" stroke="' + col + '" stroke-width="2" stroke-linejoin="round"/><text x="' + L + '" y="' + (h - 4) + '" fill="var(--dim)" font-size="10.5">' + jd(d[0]) + '</text><text x="' + (w - Rr) + '" y="' + (h - 4) + '" fill="var(--dim)" font-size="10.5" text-anchor="end">' + jd(d[n - 1]) + '</text></svg>';
  }
  function wide(w) { return Math.min(w, Math.max(280, window.innerWidth - 80)); }   // drawn for the screen's own width, so the letters keep their shape
  function fmtM(v) { return toman(v * 1e7, true); }

  /* ---------- one share, in words ---------- */
  function say(o) {
    var a = [], n = o['nf' + 20], who = n > 0 ? 'حقیقی‌ها' : 'حقوقی‌ها';
    if (typeof n === 'number') a.push('در ۲۰ جلسه، ' + who + ' در مجموع ' + b(toman(Math.abs(n) * 1e7)) + ' خریدار خالص بوده‌اند (' + pct(Math.abs(o.nr20), 0, false) + ' معامله‌های سهم).');
    if (o.pw20) a.push(o.pw20 >= 1 ? 'هر خریدار حقیقی ' + b(num(o.pw20, 2)) + ' برابرِ هر فروشندهٔ حقیقی پول گذاشته است؛ خریدارها درشت‌ترند.' : 'هر فروشندهٔ حقیقی ' + b(num(1 / o.pw20, 2)) + ' برابرِ هر خریدار حقیقی پول جابه‌جا کرده است؛ فروشنده‌ها درشت‌ترند.');
    if (typeof o.up20 === 'number') a.push('این برتری در ' + pct(o.up20, 0, false) + ' روزها با خریدار بوده است.');
    if (typeof o.p === 'number') a.push('در آزمون، سهم‌هایی با این الگو با احتمال ' + b(pct(o.p, 0, false)) + ' در ۲۰ جلسهٔ بعد از نیمی از سهم‌ها بهتر بودند (۵۰٪ یعنی بی‌خبر).');
    return a;
  }
  function panel(o) {
    loadH(); var l = LAB[o.lab], h = H && H.s && H.s[o.ins], dv = (o.div || []).filter(function (k) { return DIV[k]; }), v = function (k, f) { return typeof o[k] === 'number' ? f(o[k]) : NA; };
    var out = (other(o) ? '<p class="note">این نماد سهم شرکت نیست (صندوق یا ورقهٔ دیگر)؛ قیمتش از دارایی‌هایش می‌آید و معاملهٔ حقوقی‌اش بیشتر بازارگردانی است، پس امتیاز پول هوشمند برایش ساخته نمی‌شود.</p>' : '') + '<p><b class="' + (l ? l[2] : 'muted') + '">' + (l ? l[0] + ' (' + l[1] + ')' : 'بدون امتیاز') + '</b> · ' + (l ? l[3] : 'امتیاز فقط برای سهم‌های پرمعامله ساخته می‌شود؛ این سهم جزو آن‌ها نیست.') + '</p><ul class="fcl">' + say(o).map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul>';
    if (dv.length) out += dv.map(function (k) { return '<p><b class="' + DIV[k][1] + '">' + DIV[k][0] + ':</b> ' + DIV[k][2] + '</p>'; }).join('');
    out += !H ? '<div class="boot"><div class="spin"></div></div>' : h ? '<div class="chart"><h3 class="grp">پول خالص حقیقی، هر جلسه</h3>' + bars(h.n, H.d, wide(640), 150, fmtM) + '<h3 class="grp">احتمال پول هوشمند</h3>' + line(h.p.map(function (q) { return q == null ? null : q / 1000; }), H.d, wide(640), 130, .4, .6, .5, function (g) { return pct(g, 0, false); }, 'var(--accent)') + '</div>' : '';
    var G = [['جریان پول', [['حقیقی، امروز', m(o.nf1)], ['حقیقی، ۵ جلسه', m(o.nf5)], ['حقیقی، ۲۰ جلسه', m(o.nf20)], ['حقیقی، ۶۰ جلسه', m(o.nf60)], ['نسبت به ارزش بازار، ۲۰ جلسه', v('mc20', function (z) { return b(pct(z, 2), tone(z)); })], ['غیرعادی بودن', v('z5', function (z) { return b(num(z, 1)); })]]],
      ['قدرت', [['خریدار حقیقی، امروز', x(o.pw1)], ['خریدار حقیقی، ۵ جلسه', x(o.pw5)], ['خریدار حقیقی، ۲۰ جلسه', x(o.pw20)], ['خریدار حقوقی، ۵ جلسه', x(o.pn5)], ['خریدار حقوقی، ۲۰ جلسه', x(o.pn20)], ['رونق معامله', x(o.vs5)]]],
      ['پول هوشمند', [['احتمال، ترکیبی', p0(o.p)], ['احتمال، حقیقی', p0(o.pI)], ['احتمال، حقوقی', p0(o.pN)], ['۵ جلسه پیش', p0(o.p5)], ['سهم حقوقی‌ها از معامله', p0(o.ip20)], ['روزهای خرید خالص حقوقی', p0(o.upN20)]]]];
    out += G.map(function (g) { return '<div class="grp">' + g[0] + '</div><div class="stats">' + g[1].map(function (q) { return '<div class="stat"><div class="t">' + q[0] + '</div><div class="v">' + q[1] + '</div></div>'; }).join('') + '</div>'; }).join('');
    return out + '<p class="note">خالص حقوقی همیشه قرینهٔ خالص حقیقی است: هر سهمی که یکی خرید، دیگری فروخت. معنی هر عدد در برگهٔ «راهنما و آزمون» آمده است.</p>';
  }

  /* ---------- tabs ---------- */
  function sum() {
    var K = D.mk, last = K[K.length - 1], A = side(1), Z = side(-1), s = function (n) { var t = 0; K.slice(-n).forEach(function (r) { if (r[1] != null) t += r[1]; }); return t; }, hi = rec(20, 'hi'), lo = rec(20, 'lo');
    var st = function (t, v, d) { return '<div class="stat"><div class="t">' + t + '</div><div class="v">' + v + '</div><div class="s">' + d + '</div></div>'; };
    var h = card('در یک نگاه', 'جلسهٔ ' + b(wk(D.asOf)), '<div class="stats">' + st('پول حقیقی امروز', m(last[1]), last[1] > 0 ? 'حقیقی‌ها در کل سهام خریدار بودند' : 'حقیقی‌ها در کل سهام فروشنده بودند') + st('پول حقیقی، ۵ جلسه', m(s(5)), 'جمع همهٔ سهام') + st('پول حقیقی، ۲۰ جلسه', m(s(20)), 'جمع همهٔ سهام') +
      st('انباشت و ورود', b(fa(A.length), 'good') + ' نماد', 'یک‌پنجم بالای امتیاز پول هوشمند') + st('توزیع و خروج', b(fa(Z.length), 'crit') + ' نماد', 'یک‌پنجم پایین امتیاز پول هوشمند') + '</div><p class="note">' + M.moneyNote(D) + '</p>' +
      '<div class="formula" style="margin-top:12px"><p><b>سه چیز را قاطی نکنید:</b></p><ul class="notes"><li><b>جریان پول (Money Flow):</b> چقدر پول بین حقیقی و حقوقی جابه‌جا شد.</li><li><b>قدرت (Strength):</b> خریدارها درشت‌ترند یا فروشنده‌ها.</li><li><b>پول هوشمند (Smart Money):</b> آیا این الگو در گذشته، بعدش بازده بهتری داشته است؟ این یک احتمال است، نه نام یک گروه.</li></ul></div>' +
      (D.miss && D.miss.length ? '<p class="note">برای ' + D.miss.map(jd).join('، ') + ' دادهٔ حقیقی و حقوقی نرسیده و جای آن خالی مانده است.</p>' : ''));
    var li = function (L) { return tbl([{ h: 'نماد', f: cell }, { h: 'وضعیت', f: lab }, { h: 'احتمال', l: 1, f: function (o) { return p0(o.p); } }, { h: 'قدرت خریدار', l: 1, f: function (o) { return x(o.pw20); } }], L.slice(0, 12), function (o) { return o.ins; }); };
    h += card('احتمال بهتر از بازار', 'مرتب با احتمال', li(A) + '<p class="note">در آزمون از ۱۴۰۰، این گروه در ۲۰ جلسه ' + (hi ? pct(hi.y1400.adv, 1) + ' نسبت به بقیه جلوتر بود و در ۱۲ ماه اخیر ' + pct(hi.m12.adv, 1) : '—') + '.</p>', 'span6') +
      card('احتمال ضعیف‌تر از بازار', 'مرتب با احتمال', li(Z) + '<p class="note">در آزمون از ۱۴۰۰، این گروه در ۲۰ جلسه ' + (lo ? pct(lo.y1400.adv, 1) + ' نسبت به بقیه عقب ماند و در ۱۲ ماه اخیر ' + pct(lo.m12.adv, 1) : '—') + '.</p>', 'span6');
    var T = K.slice(-120), d = T.map(function (r) { return r[0]; });
    h += '<section class="card span12 chart"><div class="hd"><h2>پول حقیقی در کل سهام</h2><span class="sub">بدون صندوق‌ها، ۱۲۰ جلسهٔ اخیر، هر ستون یک جلسه</span></div>' + bars(T.map(function (r) { return r[1]; }), d, wide(1100), 190, fmtM) + '<div class="legend"><span><i style="background:var(--good)"></i>حقیقی خریدار خالص</span><span><i style="background:var(--crit)"></i>حقیقی فروشندهٔ خالص</span></div></section>';
    return h;
  }
  var COLS = {
    s: function (o) { return o.s; }, p: function (o) { return o.q; }, nf: function (o) { return o['nf' + S.w]; }, nr: function (o) { return o['nr' + S.w]; }, pw: function (o) { return S.w === 1 ? o.pw1 : S.w === 5 ? o.pw5 : o.pw20; }, pn: function (o) { return S.w <= 5 ? o.pn5 : o.pn20; }, pI: function (o) { return o.pI; }, pN: function (o) { return o.pN; }, r: function (o) { return S.w === 1 ? o.r1 : S.w === 5 ? o.r5 : o.r20; }, v: function (o) { return o.v20; } };
  function rows() {
    var q = S.q.replace(/ي/g, 'ی').replace(/ك/g, 'ک'), f = COLS[S.sort] || COLS.p;
    return D.L.filter(function (o) { return (!q || o.s.indexOf(q) >= 0 || String((rowOf(o) || {}).n || '').indexOf(q) >= 0) && (!S.ind || ind(o) === S.ind) && (!S.mk || mkt(o) === S.mk) && (S.lab === '' || o.lab === +S.lab); })
      .sort(function (a, c) { var u = f(a), w = f(c); if (typeof u === 'string') return S.dir * (u < w ? -1 : u > w ? 1 : 0); if (u == null) return w == null ? 0 : 1; if (w == null) return -1; return S.dir * (u - w); });
  }
  function sel(id, v, first, L) { return '<select id="' + id + '" aria-label="' + first + '"><option value="">' + first + '</option>' + L.map(function (q) { return '<option value="' + esc(q[0]) + '"' + (String(v) === String(q[0]) ? ' selected' : '') + '>' + esc(q[1]) + '</option>'; }).join('') + '</select>'; }
  function uniq(f) { var o = {}; D.L.forEach(function (r) { var k = f(r); if (k) o[k] = 1; }); return Object.keys(o).sort().map(function (k) { return [k, k]; }); }
  function names() {
    var L = rows(), W = [[1, 'امروز'], [5, '۵ جلسه'], [20, '۲۰ جلسه'], [60, '۶۰ جلسه']], wn = W.filter(function (w) { return w[0] === S.w; })[0][1], pwn = S.w === 1 ? 'امروز' : S.w === 5 ? '۵ جلسه' : '۲۰ جلسه';
    var tools = '<div class="tools"><input type="search" id="mfq" placeholder="نماد یا نام شرکت" value="' + esc(S.q) + '">' + sel('mfm', S.mk, 'همهٔ بازارها', uniq(mkt)) + sel('mfi', S.ind, 'همهٔ صنعت‌ها', uniq(ind)) + sel('mfl', S.lab, 'همهٔ وضعیت‌ها', LAB.map(function (l, i) { return [i, l[0] + ' · ' + l[1]]; })) + '</div>' +
      '<div class="tabs">' + W.map(function (w) { return '<button data-mw="' + w[0] + '" class="' + (S.w === w[0] ? 'on' : '') + '">' + w[1] + '</button>'; }).join('') + '</div>' +
      '<div class="chips"><button class="chip' + (S.sort === 'nf' && S.dir < 0 ? ' on' : '') + '" data-mq="nf,-1">بیشترین ورود پول حقیقی</button><button class="chip' + (S.sort === 'nf' && S.dir > 0 ? ' on' : '') + '" data-mq="nf,1">بیشترین ورود پول حقوقی</button><button class="chip' + (S.sort === 'p' && S.dir < 0 ? ' on' : '') + '" data-mq="p,-1">بالاترین احتمال</button><button class="chip' + (S.sort === 'p' && S.dir > 0 ? ' on' : '') + '" data-mq="p,1">پایین‌ترین احتمال</button><button class="chip' + (S.sort === 'pw' && S.dir < 0 ? ' on' : '') + '" data-mq="pw,-1">قوی‌ترین خریدار</button></div>';
    var c = [{ h: 'نماد', s: 's', f: cell }, { h: 'وضعیت', f: lab }, { h: 'احتمال', l: 1, s: 'p', f: function (o) { return p0(o.p); } }, { h: 'پول حقیقی، ' + wn, l: 1, s: 'nf', f: function (o) { return m(COLS.nf(o)); } }, { h: 'از کل معامله', l: 1, s: 'nr', f: function (o) { var v = COLS.nr(o); return typeof v === 'number' ? b(pct(v, 0), tone(v)) : NA; } },
      { h: 'قدرت حقیقی، ' + pwn, l: 1, s: 'pw', f: function (o) { return x(COLS.pw(o)); } }, { h: 'قدرت حقوقی، ' + (S.w <= 5 ? '۵ جلسه' : '۲۰ جلسه'), l: 1, s: 'pn', f: function (o) { return x(COLS.pn(o)); } }, { h: 'هوشمند حقیقی', l: 1, s: 'pI', f: function (o) { return p0(o.pI); } }, { h: 'هوشمند حقوقی', l: 1, s: 'pN', f: function (o) { return p0(o.pN); } }, { h: 'بازده، ' + pwn, l: 1, s: 'r', f: function (o) { var v = COLS.r(o); return typeof v === 'number' ? b(pct(v, 1), tone(v)) : NA; } }, { h: 'معاملهٔ روزانه', l: 1, s: 'v', f: function (o) { return o.v20 ? b(toman(o.v20 * 1e7)) : NA; } }];
    return card('نمادها', fa(L.length) + ' نماد · روی هر ردیف بزنید تا توضیح و نمودار باز شود', tools + (L.length ? tbl(c, L.slice(0, S.lim), function (o) { return o.ins; }) : '<div class="empty">نمادی با این شرط‌ها نیست.</div>') + (L.length > S.lim ? '<button class="more" data-mm>نمایش ۶۰ نماد دیگر از ' + fa(L.length) + '</button>' : '') +
      '<p class="note">پول حقیقی: مثبت یعنی حقیقی‌ها از حقوقی‌ها خریده‌اند؛ منفی یعنی به آن‌ها فروخته‌اند. قدرت بالای ۱ یعنی خریدارها درشت‌ترند. احتمال: ۵۰٪ یعنی بی‌خبر؛ امتیاز فقط برای سهم‌های پرمعامله ساخته می‌شود.</p>');
  }
  function divs() {
    var P = (D.rec && D.rec.pairs) || {};
    return card('واگرایی‌های مهم', 'وقتی قیمت و خریدار هم‌جهت نیستند', '<p>خالص حقیقی و خالص حقوقی همیشه قرینه‌اند، پس اختلاف آن دو خبر تازه‌ای نیست. چیزی که خبر دارد، اختلاف قیمت با اندازهٔ خریدار است.</p>') +
      Object.keys(DIV).map(function (k) {
        var L = D.L.filter(function (o) { return !other(o) && (o.div || []).indexOf(k) >= 0; }).sort(function (a, c) { return c.v20 - a.v20; }), r = P[k];
        return card('<span class="' + DIV[k][1] + '">' + DIV[k][0] + '</span>', fa(L.length) + ' نماد', '<p>' + DIV[k][2] + '</p>' + (r ? '<p class="dim">۲۰ جلسه بعد، نسبت به بقیهٔ سهم‌ها: از ۱۴۰۰ ' + b(pct(r.adv.y1400, 1), tone(r.adv.y1400)) + '، ۱۲ ماه اخیر ' + b(pct(r.adv.m12, 1), tone(r.adv.m12)) + (r.p1400 <= .05 ? '' : ' (از ۱۴۰۰ هنوز نمی‌شود شانس را رد کرد)') + '.</p>' : '') +
          (L.length ? tbl([{ h: 'نماد', f: cell }, { h: 'بازده ۲۰ جلسه', l: 1, f: function (o) { return b(pct(o.r20, 1), tone(o.r20)); } }, { h: 'قدرت خریدار', l: 1, f: function (o) { return x(o.pw20); } }, { h: 'پول حقیقی', l: 1, f: function (o) { return m(o.nf20); } }], L.slice(0, 15), function (o) { return o.ins; }) : '<div class="empty">امروز نمادی این حالت را ندارد.</div>'), 'span6');
      }).join('');
  }
  var TXT = { v5: 'از ۱۴۰۰', m12: '۱۲ ماه اخیر' };
  function guide() {
    var I = (D.rec && D.rec.ind) || {}, ks = D.ind.slice().sort(function (a, c) { return share(c) - share(a); });
    var dirc = function (k) { var i = I[k] && I[k].ic; return !i ? NA : i.m > 0 ? '<span class="good">بالا بهتر</span>' : '<span class="crit">بالا بدتر</span>'; };
    var t = '<p>هر شاخص سه خط دارد: چه چیزی را می‌سنجد، مقدار بالا یعنی چه و مقدار پایین یعنی چه. شاخصی که در آزمون چیزی بیشتر از خودِ قیمت نگفته باشد، وزنش صفر است و فقط برای اطلاع نشان داده می‌شود. این انتخاب هر ۱۲۰ جلسه، فقط با دادهٔ همان روز به قبل، دوباره انجام می‌شود. شاخص‌های هم‌خانواده بخشی از کار هم را انجام می‌دهند، پس وزن‌ها را کنار هم بخوانید.</p>' +
      '<div class="mfg">' + ks.map(function (k) {
        var i = IND[k], w = share(k), q = I[k] || {}; if (!i) return '';
        return '<div class="stat"><div class="t">' + i[1] + '</div><div class="v" style="font-size:14px">' + i[0] + '</div><p><b>چیست:</b> ' + i[2] + '</p><p><b>بالا:</b> ' + i[3] + '</p><p><b>پایین:</b> ' + i[4] + '</p><p>' + (w ? '<b class="good">در امتیاز اثر دارد</b> · ' + pct(w, 0, false) + ' وزن' : '<b class="muted">فقط اطلاع · وزن صفر</b>') + '<br><span class="dim">در آزمون: ' + dirc(k) + (q.ic ? ' · ارتباط با بازده بعدی: ' + num(q.ic.y1400 * 100, 1) + ' از ۱۴۰۰ و ' + num(q.ic.m12 * 100, 1) + ' در ۱۲ ماه اخیر (صفر یعنی بی‌ارتباط، ۱۰۰ یعنی کامل)' : '') + '</span>' + (w && q.beta && q.beta.y1400 * q.beta.m12 < 0 ? '<br><span class="crit">در ۱۲ ماه اخیر اثر مستقلش برعکس شده است.</span>' : '') + '</p></div>';
      }).join('') + '</div>';
    var h = card('هر شاخص یعنی چه', fa(Object.keys(wIn('SMI')).length) + ' شاخص از ' + fa(ks.length) + ' در امتیاز اثر دارند', t);
    h += card('پنج وضعیت', '', '<ul class="notes">' + LAB.map(function (l) { return '<li><b class="' + l[2] + '">' + l[0] + ' (' + l[1] + '):</b> ' + l[3] + '</li>'; }).join('') + '</ul><p class="note">وضعیت از رتبهٔ امتیاز میان سهم‌های پرمعاملهٔ همان روز می‌آید: یک‌پنجم بالا، یک‌پنجم پایین، بقیه خنثی.</p>');
    var X = ((D.rec && D.rec.index) || []).filter(function (r) { return r.H !== 60 || r.score === 'SMI'; }), nm = { SMI: 'ترکیبی', SMI_I: 'حقیقی', SMI_N: 'حقوقی' }, V = function (e, k) { return function (r) { return b(pct(r[e][k], 1), tone(r[e][k])); }; };
    h += card('آیا کار می‌کند؟ نتیجهٔ آزمون', 'از ۱۳۹۰ تا امروز، هر روز فقط با دادهٔ همان روز، پس از ' + pct(D.rec.cost, 2, false) + ' هزینه',
      '<p>هر روز، یک‌پنجم بالا و یک‌پنجم پایین با بقیهٔ سهم‌ها مقایسه شد. «برتری» یعنی چند درصد بهتر یا بدتر از بقیه.</p>' +
      tbl([{ h: 'امتیاز', f: function (r) { return nm[r.score] || r.score; } }, { h: 'گروه', f: function (r) { return r.side === 'hi' ? 'یک‌پنجم بالا' : 'یک‌پنجم پایین'; } }, { h: 'نگه‌داری', f: function (r) { return fa(r.H) + ' جلسه'; } }, { h: 'برتری ۱۳۹۰ تا ۱۳۹۹', l: 1, f: V('pre', 'adv') }, { h: 'از ۱۴۰۰', l: 1, f: V('y1400', 'adv') }, { h: '۱۲ ماه اخیر', l: 1, f: V('m12', 'adv') }, { h: 'نتیجه', f: function (r) { return r.ok ? '<span class="good">قبول</span>' : '<span class="crit">رد</span>'; } }], X) +
      '<p><b>ضعفش را هم بدانید:</b> برتری کوچک است و حدود ' + pct(((D.rec.when || [])[0] || { hi: {} }).hi.lose, 0, false) + ' از خریدهای گروه بالا هم زیان داد. در سال ۱۴۰۵ تا اینجا گروه بالا ' + (D.rec.years['1405'] ? pct(D.rec.years['1405'][0], 1) : '—') + ' نسبت به بقیه بوده است. صندوق‌ها و اوراق بعد از اولین دور آزمون کنار گذاشته شدند؛ با آن‌ها برتری گروه بالا در ۲۰ جلسه از ۱۴۰۰ +۱٫۶٪ و در ۱۲ ماه اخیر فقط +۰٫۶٪ بود.</p>');
    h += card('کجا بهتر جواب داده و کجا نه', '۲۰ جلسه بعد، نسبت به بقیه، از ۱۴۰۰', tbl([{ h: 'شرایط', f: function (r) { return WHEN[r.when] || esc(r.when); } }, { h: 'گروه بالا', l: 1, f: function (r) { return b(pct(r.hi.y1400, 1), tone(r.hi.y1400)); } }, { h: 'گروه بالا، ۱۲ ماه اخیر', l: 1, f: function (r) { return b(pct(r.hi.m12, 1), tone(r.hi.m12)); } }, { h: 'گروه پایین', l: 1, f: function (r) { return b(pct(r.lo.y1400, 1), tone(r.lo.y1400)); } }, { h: 'خرید زیان‌ده', l: 1, f: function (r) { return b(pct(r.hi.lose, 0, false)); } }], D.rec.when || []));
    var g = D.gate, sh = D.rec.short;
    h += card('اثر روی سیگنال‌ها', '', '<ul class="notes">' + (sh ? '<li><b>خرید کوتاه‌مدت:</b> ' + (window.AltisVerdict ? 'از ' + window.AltisVerdict.OFF.day + ' سیگنال خرید نیست و فقط برای اطلاع اندازه گرفته می‌شود. تا پیش از آن ' : '') + 'فقط نمادهایی می‌مانند که امتیاز پول هوشمندشان در نیمهٔ بالا باشد. در آزمون، بازده خالص هر خرید از ۱۴۰۰ از ' + pct(sh.now.net.y1400, 1) + ' به ' + pct(sh.cases[2].net.y1400, 1) + ' رسید و در ۱۲ ماه اخیر از ' + pct(sh.now.net.m12, 1) + ' به ' + pct(sh.cases[2].net.m12, 1) + '. ولی در این ۱۲ ماه خودِ فهرست از بقیهٔ سهم‌ها جلوتر نبوده است (' + pct(sh.cases[2].adv.m12, 1) + ').' + (g && g.gain != null ? ' در ' + fa(g.n) + ' روز سیگنال اخیر اثرش ' + pct(g.gain, 1) + ' بوده و الان ' + (g.on ? 'روشن' : 'خاموش') + ' است؛ اگر اثرش منفی شود، خودش خاموش می‌شود.' : '') + '</li>' : '') +
      '<li><b>خرید میان‌مدت:</b> بدون تغییر. مدل آن از قبل دادهٔ حقیقی و حقوقی را می‌خواند و اضافه کردن شاخص‌های تازه از ۱۴۰۰ بهبود قابل‌اثباتی نداد.</li><li><b>هشدار فروش:</b> سهم‌های یک‌پنجم پایین در ۲۰ جلسه ' + pct(((D.rec.sell || [])[2] || { gap: {} }).gap.y1400, 1) + ' نسبت به سهم‌های مشابه عقب ماندند. این هشدار است، نه دستور فروش.</li></ul>');
    h += card('چه چیزهایی را نمی‌شود فهمید', '', '<ul class="notes"><li><b>هویت خریدار:</b> داده فقط می‌گوید حقیقی یا حقوقی. خرید حقوقی می‌تواند بازارگردانی، حمایت از سهم یا جابه‌جایی داخل یک گروه باشد؛ و یک حقیقی می‌تواند سرمایه‌گذار بزرگ و مطلع باشد.</li><li><b>خالص حقیقی و حقوقی یک عدد است:</b> هر خرید یک فروش است، پس ورود پول حقیقی همیشه یعنی خروج همان‌قدر پول حقوقی.</li><li><b>صندوق‌ها:</b> برای صندوق‌ها و اوراق امتیاز ساخته نمی‌شود، چون قیمتشان از دارایی‌هایشان می‌آید و حقوقیِ آن‌ها بیشتر بازارگردان است.</li><li><b>سفارش‌ها:</b> تاریخچهٔ صف و سفارش‌ها در دسترس نیست، پس شاخص‌هایی که به آن نیاز دارند ساخته نشده‌اند.</li><li><b>آینده تضمین نیست:</b> این‌ها احتمال‌اند.</li></ul><p class="note">روش کامل، منابع و همهٔ عددها: <a class="accent" href="https://github.com/amir6990/Signal/blob/HEAD/docs/SMART_MONEY.md" target="_blank" rel="noopener">سند آزمون</a></p>');
    return h;
  }
  var WHEN = { 'market up over 60 sessions': 'بازار در ۶۰ جلسه صعودی', 'market down over 60 sessions': 'بازار در ۶۰ جلسه نزولی', 'most traded third': 'پرمعامله‌ترین سهم‌ها', 'least traded third': 'کم‌معامله‌ترین سهم‌های فهرست', 'price in the top third (20 sessions)': 'قیمت تازه بالا رفته', 'price in the middle third': 'قیمت در میانه', 'price in the bottom third': 'قیمت تازه پایین آمده', 'a full buy queue in the last 5 sessions': 'در ۵ جلسهٔ اخیر صف خرید شده', 'about one legal buyer a day': 'فقط یک حقوقی خریدار در روز' };
  function head() {
    return '<section class="card span12"><div class="pagehd"><h1>Money Flow &amp; Smart Money</h1><span class="sub">جریان پول و پول هوشمند · دادهٔ جلسهٔ ' + b(wk(D.asOf)) + '</span></div><div class="tabs" style="margin-top:10px">' + [['sum', 'خلاصه'], ['all', 'نمادها'], ['div', 'واگرایی‌ها'], ['how', 'راهنما و آزمون']].map(function (t) { return '<button data-mt="' + t[0] + '" class="' + (S.tab === t[0] ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div></section>';
  }
  function draw() { if (!here() || !D) return; D.fund = {}; if (D.L.some(rowOf)) D.L.forEach(function (o) { if (!rowOf(o)) D.fund[o.ins] = 1; }); el.innerHTML = head() + (S.tab === 'all' ? names() : S.tab === 'div' ? divs() : S.tab === 'how' ? guide() : sum()) + '<p class="note">این بخش دستور خرید یا فروش نیست و سودی را تضمین نمی‌کند.</p>'; }
  function render(r, target, A) {
    api = A; el = target; R = r; if (r[1] && /^\d+$/.test(r[1]) && S.from !== r[1]) { S.from = S.open = r[1]; S.tab = 'all'; S.q = ''; }
    if (!D) el.innerHTML = '<div class="boot"><div class="spin"></div><p>در حال خواندن جریان پول…</p></div>'; else draw();
    load().then(function () { if (S.from === r[1] && D.by[r[1]] && !S.q) S.q = D.by[r[1]].s; if (!document.activeElement || !document.activeElement.closest('main input,main select')) draw(); }, function (e) { if (here()) el.innerHTML = '<section class="card span12"><div class="pagehd"><h1>Money Flow &amp; Smart Money</h1></div><div class="empty">فایل این بخش خوانده نشد (' + esc(e && e.message || '') + '). <button class="btn sm" data-mr>دوباره بخوان</button></div></section>'; });
  }
  document.addEventListener('click', function (e) {
    if (!here() || !el.contains(e.target)) return; var t, g = function (a) { t = e.target.closest('[' + a + ']'); return t ? t.getAttribute(a) : null; }, v;
    if (g('data-mr') != null) { render(R, el, api); return; } if (e.target.closest('a')) return;
    if ((v = g('data-mt'))) { S.tab = v; S.open = ''; } else if ((v = g('data-mw'))) S.w = +v; else if ((v = g('data-ms'))) { if (S.sort === v) S.dir = -S.dir; else { S.sort = v; S.dir = v === 's' ? 1 : -1; } } else if ((v = g('data-mq'))) { v = v.split(','); S.sort = v[0]; S.dir = +v[1]; S.lim = 60; } else if (g('data-mm') != null) S.lim += 60; else if ((v = g('data-mo'))) S.open = S.open === v ? '' : v; else return;
    draw();
  });
  document.addEventListener('change', function (e) { if (!here() || !el.contains(e.target)) return; var k = { mfm: 'mk', mfi: 'ind', mfl: 'lab' }[e.target.id]; if (!k) return; S[k] = e.target.value; S.lim = 60; draw(); });
  document.addEventListener('input', function (e) { if (!here() || e.target.id !== 'mfq') return; S.q = e.target.value.trim(); S.lim = 60; var p = e.target.selectionStart; draw(); var i = document.getElementById('mfq'); if (i) { i.focus(); try { i.setSelectionRange(p, p); } catch (x) {} } });
  /* ---------- Excel (market/export.js) ---------- */
  function xl() {
    var K = window.MKX; if (!K || !D) return null; var g = function (k) { return function (o) { return o[k]; }; }, mm = function (k) { return function (o) { return typeof o[k] === 'number' ? o[k] : null; }; };
    var C = [['نماد', g('s')], ['نام', function (o) { return (rowOf(o) || {}).n || ''; }], ['بازار', mkt], ['صنعت', ind], ['وضعیت', function (o) { return LAB[o.lab] ? LAB[o.lab][0] : 'بدون امتیاز'; }], ['Label', function (o) { return LAB[o.lab] ? LAB[o.lab][1] : ''; }], ['احتمال پول هوشمند', g('p'), 'p'], ['احتمال، حقیقی', g('pI'), 'p'], ['احتمال، حقوقی', g('pN'), 'p'],
      ['پول حقیقی امروز (میلیون تومان)', mm('nf1')], ['۵ جلسه', mm('nf5')], ['۲۰ جلسه', mm('nf20')], ['۶۰ جلسه', mm('nf60')], ['نسبت به معامله، ۲۰ جلسه', g('nr20'), 'p'], ['نسبت به ارزش بازار، ۲۰ جلسه', g('mc20'), 'p'], ['قدرت حقیقی امروز', g('pw1')], ['قدرت حقیقی ۵ جلسه', g('pw5')], ['قدرت حقیقی ۲۰ جلسه', g('pw20')], ['قدرت حقوقی ۵ جلسه', g('pn5')], ['قدرت حقوقی ۲۰ جلسه', g('pn20')],
      ['سهم حقوقی از معامله', g('ip20'), 'p'], ['پایداری قدرت خریدار', g('up20'), 'p'], ['پایداری خرید حقوقی', g('upN20'), 'p'], ['رونق معامله', g('vs5')], ['بازده ۲۰ جلسه', g('r20'), 'p'], ['واگرایی', function (o) { return (o.div || []).map(function (k) { return DIV[k] ? DIV[k][0] : ''; }).join('، '); }], ['معاملهٔ روزانه (میلیون تومان)', g('v20')]];
    var I = (D.rec && D.rec.ind) || {};
    return { name: 'money-flow', sheets: [K.sheet('جریان پول و پول هوشمند', C, S.tab === 'all' ? rows() : D.L), K.sheet('کل بازار', [['تاریخ', function (r) { return K.j(r[0]); }], ['پول حقیقی (میلیون تومان)', function (r) { return r[1]; }], ['نسبت به معامله', function (r) { return r[2]; }, 'p'], ['انباشت و ورود (نماد)', function (r) { return r[3]; }], ['توزیع و خروج (نماد)', function (r) { return r[4]; }]], D.mk),
      K.sheet('شاخص‌ها', [['شاخص', function (k) { return IND[k][0]; }], ['چیست', function (k) { return IND[k][2]; }], ['مقدار بالا', function (k) { return IND[k][3]; }], ['مقدار پایین', function (k) { return IND[k][4]; }], ['وزن در امتیاز', share, 'p'], ['همبستگی با بازده بعدی، از ۱۴۰۰', function (k) { return I[k] && I[k].ic ? I[k].ic.y1400 : null; }], ['۱۲ ماه اخیر', function (k) { return I[k] && I[k].ic ? I[k].ic.m12 : null; }]], D.ind)], info: [['جلسه', K.j(D.asOf)], ['منبع', 'محاسبه از خرید و فروش حقیقی و حقوقی TSETMC']] };
  }
  window.AltisFlow = { render: render, xl: xl, IND: IND, LAB: LAB, DIV: DIV };
})();
