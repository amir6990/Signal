/* Altis · commodity and energy exchange instruments that trade through TSETMC, and the futures watch (phase 6).
 * Route: #/com  (tabs: کالا, انرژی, آتی)
 * Sources, read live by the browser:
 *   ClosingPrice/GetMarketWatch            every listed instrument; flow 7 is the commodity exchange, flow 6 the energy exchange
 *   Instrument/GetInstrumentFutureMarketWatch/0   futures contracts with their underlying
 * The commodity exchange's own physical-market data (ime.co.ir) does not answer from outside Iran, so it is not here;
 * the page says so. Groups are taken from each instrument's own name (سلف، صندوق، گواهی). Nothing is estimated: the
 * basis and its yearly rate are plain arithmetic on the two prices shown next to them. Nothing here is a trade call. */
(function () {
  'use strict';
  var M = window.MK; if (!M) return;
  var fa = M.fa, num = M.num, pct = M.pct, esc = M.esc, tone = M.tone, b = M.b, toman = M.toman;
  var api = null, el = null, W = null, Wload = null, Wt = 0, Fu = null, Fload = null, Ft = 0;
  var S = { tab: '7', grp: '', q: '', traded: true, sort: 'val', dir: -1, lim: 80 };
  var MW = 'ClosingPrice/GetMarketWatch?market=0&industrialGroup=&showTraded=false&withBestLimits=false&hEven=0&RefID=0';
  function z(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
  function nz(s) { return String(s == null ? '' : s).replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').trim(); }
  function grp(n) { return /^سلف/.test(n) ? 'سلف موازی' : /^صندوق/.test(n) ? 'صندوق کالایی' : /^گواهی/.test(n) ? 'گواهی سپرده' : /^(اختیار|آتی)/.test(n) ? 'اختیار و آتی' : /^بار[ ‌]?(پایه|زمستان|میان|اوج|کم)/.test(n) ? 'برق (بار)' : 'سایر'; }
  function hm(d) { return fa(d.toLocaleTimeString('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' })); }
  var fD = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' });
  function jd(g) { var s = String(g); return s.length === 8 ? fa(fD.format(new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8))))) : '—'; }

  function loadW(force) {
    if (W && !force && Date.now() - Wt < 60000) return Promise.resolve(W);
    if (Wload) return Wload;
    Wload = api.tse(MW, 90000).catch(function () { return new Promise(function (r) { setTimeout(r, 3000); }).then(function () { return api.tse(MW, 90000); }); }).then(function (j) {
      var rows = (j && (j.marketwatch || j.marketWatch)) || [], L = [];
      rows.forEach(function (r) {
        var f = String(r.flow); if (f !== '6' && f !== '7') return;
        var n = nz(r.lvc), close = z(r.pcl), py = z(r.py), last = z(r.pdv);
        // a price of 1 rial against a real price yesterday is TSETMC's placeholder, not a trade: no change is shown for it
        var real = close > 1 && py > 1;
        L.push({ ins: String(r.insCode), s: nz(r.lva), n: n, flow: f, g: grp(n), last: last > 1 ? last : null, close: close > 1 ? close : null, py: py > 1 ? py : null, ch: real ? close / py - 1 : null,
          lo: z(r.pmn) > 1 ? r.pmn : null, hi: z(r.pmx) > 1 ? r.pmx : null, vol: z(r.qtj) || 0, val: z(r.qtc) || 0, tr: z(r.ztt) || 0, bid: z(r.pmd) || null, ask: z(r.pmo) || null });
      });
      W = { L: L, at: new Date(), all: rows.length }; Wt = Date.now(); Wload = null; return W;
    }).catch(function (e) { Wload = null; throw e; });
    return Wload;
  }
  function loadF(force) {
    if (Fu && !force && Date.now() - Ft < 60000) return Promise.resolve(Fu);
    if (Fload) return Fload;
    var FU = 'Instrument/GetInstrumentFutureMarketWatch/0';
    Fload = api.tse(FU, 60000).catch(function () { return new Promise(function (r) { setTimeout(r, 3000); }).then(function () { return api.tse(FU, 60000); }); }).then(function (j) {
      var L = ((j && j.instrumentFtMarketWatch) || []).map(function (x) {
        var p = z(x.pDrCotVal) > 0 && x.zTotTran > 0 ? x.pDrCotVal : z(x.pClosing) > 0 ? x.pClosing : null, S0 = z(x.pClosing_UA) > 0 ? x.pClosing_UA : null, days = z(x.remainedDay);
        var basis = p && S0 ? p / S0 - 1 : null;
        return { ins: String(x.insCode), s: nz(x.lVal18AFC), n: nz(x.lVal30), ua: nz(x.lVal30_UA), p: p, py: z(x.priceYesterday) || null, ch: p && x.priceYesterday > 0 ? p / x.priceYesterday - 1 : null,
          S: S0, basis: basis, carry: basis != null && days > 0 ? basis * 365 / days : null, days: days, end: String(x.endDate || ''), size: z(x.contractSize), oi: z(x.mop), yoi: z(x.yesterdayMOP),
          doi: z(x.mop) != null && z(x.yesterdayMOP) != null ? x.mop - x.yesterdayMOP : null, vol: z(x.qTotTran5J) || 0, val: z(x.qTotCap) || 0, tr: z(x.zTotTran) || 0, bid: z(x.pMeDem) || null, ask: z(x.pMeOf) || null };
      });
      Fu = { L: L, at: new Date() }; Ft = Date.now(); Fload = null; return Fu;
    }).catch(function (e) { Fload = null; throw e; });
    return Fload;
  }

  function card(span, title, sub, body) { return '<section class="card ' + span + '"><div class="hd"><h2>' + title + '</h2>' + (sub ? '<span class="sub">' + sub + '</span>' : '') + '</div>' + body + '</section>'; }
  function nav() {
    return '<div class="tabs optnav">' + [['7', 'بورس کالا'], ['6', 'بورس انرژی'], ['fut', 'قراردادهای آتی']].map(function (t) { return '<a class="' + (S.tab === t[0] ? 'on' : '') + '" href="#/com/' + t[0] + '">' + t[1] + '</a>'; }).join('') + '</div>';
  }
  function sortL(L) { var k = S.sort, d = S.dir; return L.sort(function (a, c) { var x = a[k], y = c[k]; if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return typeof x === 'string' ? d * x.localeCompare(y, 'fa') : d * (x - y); }); }
  function th(cols) { return cols.map(function (c) { return '<th class="' + (c[2] ? 'l ' : '') + 'srt' + (S.sort === c[0] ? ' on' : '') + '" data-csort="' + c[0] + '">' + c[1] + (S.sort === c[0] ? (S.dir < 0 ? ' ▾' : ' ▴') : '') + '</th>'; }).join(''); }
  function src(ins, s) { return '<a class="sym" href="https://www.tsetmc.com/instInfo/' + esc(ins) + '" target="_blank" rel="noopener">' + esc(s) + '</a>'; }

  var XC = [['s', 'نماد', 0], ['n', 'نام', 0], ['g', 'گروه', 0], ['close', 'قیمت پایانی', 1], ['ch', 'تغییر', 1], ['last', 'آخرین معامله', 1], ['lo', 'کمترین', 1], ['hi', 'بیشترین', 1], ['tr', 'تعداد معامله', 1], ['vol', 'حجم', 1], ['val', 'ارزش', 1], ['bid', 'بهترین خرید', 1], ['ask', 'بهترین فروش', 1]];
  function xcell(r, k) {
    if (k === 's') return src(r.ins, r.s); if (k === 'n') return '<span class="muted">' + esc(r.n) + '</span>'; if (k === 'g') return esc(r.g);
    if (k === 'ch') return r.ch == null ? '<span class="muted">—</span>' : b(pct(r.ch, 1), tone(r.ch)); if (k === 'val') return r.val > 0 ? b(toman(r.val)) : '<span class="muted">—</span>';
    return r[k] == null ? '<span class="muted">—</span>' : b(num(r[k]));
  }
  var XL = null;        // the filtered list as last drawn, for the Excel file
  function exch() {
    var all = W.L.filter(function (r) { return r.flow === S.tab; });
    var G = {}; all.forEach(function (r) { var g = G[r.g] || (G[r.g] = { n: 0, t: 0, val: 0 }); g.n++; if (r.tr > 0) g.t++; g.val += r.val; });
    var L = sortL(all.filter(function (r) { return (!S.grp || r.g === S.grp) && (!S.traded || r.tr > 0) && (!S.q || r.s.indexOf(S.q) >= 0 || r.n.indexOf(S.q) >= 0); }));
    XL = L;
    var stats = Object.keys(G).sort(function (a, c) { return G[c].val - G[a].val; }).map(function (k) { var g = G[k]; return '<button class="stat fk' + (S.grp === k ? ' on' : '') + '" data-cg="' + esc(k) + '"><div class="t">' + esc(k) + ' · ' + num(g.n) + ' نماد</div><div class="v sm">' + (g.val > 0 ? b(toman(g.val)) : '<span class="muted">—</span>') + '</div><div class="s">' + num(g.t) + ' نماد معامله شد</div></button>'; }).join('');
    var tools = '<div class="tools"><input id="cq" type="search" placeholder="نماد یا نام" value="' + esc(S.q) + '"><label class="chk"><input type="checkbox" id="ctr"' + (S.traded ? ' checked' : '') + '> فقط معامله‌شده‌های امروز</label>' + (S.grp ? '<button class="btn sm" data-cg="">همهٔ گروه‌ها</button>' : '') + '</div>';
    var body = L.slice(0, S.lim).map(function (r) { return '<tr>' + XC.map(function (c) { return '<td' + (c[2] ? ' class="l"' : '') + '>' + xcell(r, c[0]) + '</td>'; }).join('') + '</tr>'; }).join('');
    var tot = all.reduce(function (s, r) { return s + r.val; }, 0);
    el.innerHTML = card('span12', 'بورس کالا و انرژی در TSETMC', num(all.length) + ' نماد · ارزش معاملات امروز ' + b(toman(tot)) + ' · TSETMC ساعت ' + b(hm(W.at)), nav() + '<div class="stats">' + stats + '</div>') +
      card('span12', S.tab === '7' ? 'نمادهای بورس کالا' : 'نمادهای بورس انرژی', num(L.length) + ' نماد' + (S.grp ? ' · ' + esc(S.grp) : ''), tools +
        '<div class="scroll"><table class="rows"><thead><tr>' + th(XC) + '</tr></thead><tbody>' + (body || '<tr><td colspan="13" class="muted">نمادی با این شرط نیست. ' + (S.traded ? 'برای دیدن نمادهای بدون معامله، تیک «فقط معامله‌شده‌ها» را بردارید.' : '') + '</td></tr>') + '</tbody></table></div>' +
        (L.length > S.lim ? '<button class="btn more" data-c="more">' + num(L.length - S.lim) + ' نماد دیگر</button>' : '') +
        '<p class="note">این فهرست فقط نمادهایی از بورس کالا و انرژی است که از راه TSETMC معامله می‌شوند (سلف موازی، صندوق‌های کالایی، گواهی سپرده و مانند آن). معاملات بازار فیزیکی و آمار سایت بورس کالا (ime.co.ir) و بورس انرژی از بیرون ایران پاسخ نمی‌دهند و این‌جا نیستند. گروه هر نماد از نام خود آن گرفته شده است. قیمت‌ها به ریال و ارزش به تومان است. تغییر: قیمت پایانی امروز ÷ قیمت پایانی دیروز − ۱. جایی که TSETMC قیمت ۱ ریال گذاشته است عدد واقعی معامله نیست و تغییری برایش نشان داده نمی‌شود. نام نماد به صفحهٔ همان نماد در TSETMC می‌رود.</p>');
  }

  var FC = [['s', 'نماد', 0], ['ua', 'دارایی پایه', 0], ['days', 'روز تا سررسید', 1], ['p', 'قیمت', 1], ['ch', 'تغییر', 1], ['S', 'قیمت پایه', 1], ['basis', 'فاصله با پایه', 1], ['carry', 'فاصلهٔ سالانه', 1], ['oi', 'موقعیت باز', 1], ['doi', 'تغییر موقعیت', 1], ['tr', 'تعداد معامله', 1], ['val', 'ارزش', 1], ['bid', 'بهترین خرید', 1], ['ask', 'بهترین فروش', 1]];
  function fcell(r, k) {
    if (k === 's') return src(r.ins, r.s) + '<div class="muted sm">' + esc(r.n) + '</div>'; if (k === 'ua') return esc(r.ua || '—'); if (k === 'days') return b(num(r.days)) + '<div class="muted sm">' + jd(r.end) + '</div>';
    if (k === 'ch' || k === 'basis') return r[k] == null ? '<span class="muted">—</span>' : b(pct(r[k], 1), tone(r[k]));
    if (k === 'carry') return r.carry == null ? '<span class="muted">—</span>' : b(pct(r.carry, 0), tone(r.carry));
    if (k === 'doi') return r.doi == null ? '<span class="muted">—</span>' : b((r.doi > 0 ? '+' : r.doi < 0 ? '−' : '') + num(Math.abs(r.doi)), tone(r.doi));
    if (k === 'val') return r.val > 0 ? b(toman(r.val)) : '<span class="muted">—</span>'; return r[k] == null ? '<span class="muted">—</span>' : b(num(r[k]));
  }
  function fut() {
    var L = sortL(Fu.L.slice()), body = L.map(function (r) { return '<tr>' + FC.map(function (c) { return '<td' + (c[2] ? ' class="l"' : '') + '>' + fcell(r, c[0]) + '</td>'; }).join('') + '</tr>'; }).join('');
    el.innerHTML = card('span12', 'بورس کالا و انرژی در TSETMC', num(Fu.L.length) + ' قرارداد آتی · TSETMC ساعت ' + b(hm(Fu.at)), nav()) +
      card('span12', 'دیده‌بان قراردادهای آتی', num(L.filter(function (r) { return r.tr > 0; }).length) + ' قرارداد امروز معامله شد',
        '<div class="scroll"><table class="rows"><thead><tr>' + th(FC) + '</tr></thead><tbody>' + (body || '<tr><td colspan="14" class="muted">TSETMC امروز قرارداد آتی فهرست نکرده است.</td></tr>') + '</tbody></table></div>' +
        '<p class="note">قیمت: آخرین معاملهٔ امروز، اگر معامله نشده قیمت پایانی. فاصله با پایه: قیمت آتی ÷ قیمت پایانی دارایی پایه − ۱. فاصلهٔ سالانه: همان فاصله × ۳۶۵ ÷ روز تا سررسید، ساده و بدون کارمزد و هزینهٔ نگهداری؛ این عدد پیش‌بینی نیست و فقط فاصلهٔ دو قیمت امروز را سالانه نشان می‌دهد. موقعیت باز و تغییر آن نسبت به دیروز از TSETMC است. این جدول پیشنهاد معامله نیست.</p>');
  }

  function route() { return (location.hash || '').replace(/^#\/?/, '').split('/').map(decodeURIComponent); }
  function go() { if (location.hash.indexOf('#/com') !== 0) return; if (S.tab === 'fut') fut(); else exch(); }
  function fail(e, what) { el.innerHTML = '<section class="card span12">' + nav() + '<div class="empty">' + what + ' از TSETMC نرسید (' + esc(e && e.message || '') + '). <button class="btn sm" data-c="reload">دوباره بخوان</button></div></section>'; }
  function render(R, target, A) {
    api = A; el = target; var t = R[1] || '7'; if (t !== S.tab) { S.tab = t; S.sort = 'val'; S.dir = -1; S.grp = ''; S.lim = 80; }
    var fu = S.tab === 'fut', have = fu ? Fu : W;
    if (!have) el.innerHTML = '<div class="boot"><div class="spin"></div><p>' + (fu ? 'در حال خواندن قراردادهای آتی از TSETMC…' : 'در حال خواندن دیده‌بان بازار از TSETMC…') + '</p></div>'; else go();
    var p = fu ? loadF(!!Fu) : loadW(!!W);
    p.then(function () { if (!document.activeElement || !document.activeElement.closest('input,select')) go(); }).catch(function (e) { if (!(fu ? Fu : W)) fail(e, fu ? 'دیده‌بان آتی' : 'دیده‌بان بازار'); });
  }
  document.addEventListener('click', function (e) {
    if (!el || !el.contains(e.target) || location.hash.indexOf('#/com') !== 0) return;
    var t;
    if ((t = e.target.closest('[data-c="reload"]'))) { if (S.tab === 'fut') Fu = null; else W = null; render(route(), el, api); return; }
    if ((t = e.target.closest('[data-cg]'))) { var g = t.getAttribute('data-cg'); S.grp = S.grp === g ? '' : g; S.lim = 80; exch(); return; }
    if ((t = e.target.closest('[data-csort]'))) { var k = t.getAttribute('data-csort'); if (S.sort === k) S.dir = -S.dir; else { S.sort = k; S.dir = k === 's' || k === 'n' || k === 'g' || k === 'ua' ? 1 : -1; } go(); return; }
    if ((t = e.target.closest('[data-c="more"]'))) { S.lim += 150; exch(); }
  });
  document.addEventListener('change', function (e) { if (el && el.contains(e.target) && W && e.target.id === 'ctr') { S.traded = e.target.checked; S.lim = 80; exch(); } });
  document.addEventListener('input', function (e) {
    if (!el || !el.contains(e.target) || !W || e.target.id !== 'cq') return;
    S.q = e.target.value.trim(); var pos = e.target.selectionStart; exch(); var i = document.getElementById('cq'); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch (x) {} }
  });
  /* ---------- Excel of the open tab (button: market/export.js) ---------- */
  function xl() {
    var K = window.MKX, u = S.tab === 'fut', D = u ? Fu : W; if (!K || !D || (!u && !XL)) return null;
    var cols = (u ? FC : XC).map(function (c) { var k = c[0]; return [c[1] + (k === 'val' ? ' (ریال)' : ''), function (r) { return r[k]; }, k === 'ch' || k === 'basis' || k === 'carry' ? 'p' : '']; });
    if (u) { cols.splice(1, 0, ['نام', function (r) { return r.n; }]); cols.splice(4, 0, ['سررسید', function (r) { return K.j(+r.end); }]); cols.push(['اندازهٔ قرارداد', function (r) { return r.size; }]); }
    var info = [['زمان خواندن از TSETMC', D.at.toLocaleTimeString('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' })], ['قیمت‌ها', 'ریال']];
    if (!u) { info.push(['فقط معامله‌شده‌های امروز', S.traded ? 'بله' : 'نه']); if (S.grp) info.push(['گروه', S.grp]); if (S.q) info.push(['جست‌وجو', S.q]); }
    return { name: u ? 'futures' : S.tab === '7' ? 'commodity' : 'energy', sheets: [K.sheet(u ? 'قراردادهای آتی' : S.tab === '7' ? 'بورس کالا' : 'بورس انرژی', cols, u ? sortL(Fu.L.slice()) : XL)], info: info };
  }
  window.MarketCommodity = { render: render, xl: xl };
})();
