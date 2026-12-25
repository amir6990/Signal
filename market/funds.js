/* Altis · investment funds (phase 5). Routes:
 *   #/funds            every fund TSETMC lists, by kind: size, unit price, period returns, asset mix, manager
 *   #/funds/<regNo>    one fund in full
 * Source: TSETMC Fund/GetFunds/{kind}, read live by the browser. TSETMC names each kind only by a number; the kind names
 * below are ours, taken from the funds' own names and holdings, and the page says so. Returns are TSETMC's own period
 * figures (simple, in percent); nothing is estimated here. A fund whose figures are more than 7 days older than the
 * newest date is marked as out of date. Nothing here is a buy or sell call. */
(function () {
  'use strict';
  var M = window.MK; if (!M) return;
  var fa = M.fa, num = M.num, pct = M.pct, esc = M.esc, tone = M.tone, b = M.b, toman = M.toman;
  var KINDS = [[6, 'سهامی'], [7, 'مختلط'], [4, 'درآمد ثابت'], [5, 'کالایی'], [12, 'جسورانه'], [13, 'پروژه'], [16, 'خصوصی'], [11, 'بازارگردانی'], [3, 'سرمایه‌گذاری']];
  var KN = {}; KINDS.forEach(function (k) { KN[k[0]] = k[1]; });
  var api = null, el = null, F = null, Fload = null, Ft = 0, RAW = {}, retried = 0;
  var S = { kind: 6, q: '', sort: 'netAsset', dir: -1, lim: 60, stale: false };

  var fD = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' });
  function jd(iso) { var t = Date.parse(String(iso).slice(0, 10) + 'T00:00:00Z'); return isFinite(t) && t > Date.UTC(1950, 0, 1) ? fa(fD.format(new Date(t))) : '—'; }
  function z(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
  function zp(v) { return typeof v === 'number' && isFinite(v) && v !== 0 ? v / 100 : null; }   // TSETMC sends 0 where it has no figure
  function nm(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function who(s) { s = nm(s); return !s || /^-+$/.test(s) || s === 'نامشخص' || s === 'نامشخص نامشخص' ? '' : s; }

  function load(force) {
    if (F && !force && Date.now() - Ft < 300000) return Promise.resolve(F);
    if (Fload) return Fload;
    // TSETMC answers this endpoint slowly when asked for all kinds at once, so read three kinds at a time and try each kind twice.
    function one(k, n) {
      return api.tse('Fund/GetFunds/' + k, 40000).then(function (j) { return { k: k, f: (j && j.funds) || [] }; },
        function (e) { return n > 1 ? one(k, n - 1) : { k: k, f: [], err: e.message || 'خطا' }; });
    }
    function pool(list, size) {
      var out = new Array(list.length), i = 0;
      function next() { if (i >= list.length) return Promise.resolve(); var j = i++; return one(list[j][0], 2).then(function (r) { out[j] = r; return next(); }); }
      var w = []; for (var c = 0; c < size; c++) w.push(next());
      return Promise.all(w).then(function () { return out; });
    }
    // kinds already read stay as they are; a later read asks only for the kinds TSETMC did not answer
    var want = KINDS.filter(function (k) { return force === 'bad' ? !(k[0] in RAW) : true; });
    Fload = pool(want, 3).then(function (got) {
      got.forEach(function (p) { if (!p.err) RAW[p.k] = p.f; });
      var parts = KINDS.map(function (k) { var g = got.filter(function (p) { return p.k === k[0]; })[0]; return k[0] in RAW ? { k: k[0], f: RAW[k[0]] } : (g || { k: k[0], f: [], err: 'خطا' }); });
      var L = [], by = {}, bad = [];
      parts.forEach(function (p) {
        if (p.err) bad.push(KN[p.k]);
        p.f.forEach(function (x) {
          var f = {
            reg: String(x.regNo), kind: p.k, name: nm(x.mfName) || nm(x.name) || ('ثبت ' + x.regNo), date: String(x.recordDate || '').slice(0, 10), start: String(x.initiationDate || '').slice(0, 10),
            netAsset: z(x.netAsset) || null, units: z(x.units) || null, navRed: z(x.navRed) || null, navSub: z(x.navSub) || null, navStat: z(x.navStat) || null,
            d1: zp(x.day1Return), d7: zp(x.day7Return), d30: zp(x.day30Return), d90: zp(x.day90Return), d180: zp(x.day180Return), d365: zp(x.day365Return), d0: zp(x.dayFirstReturn),
            stock: z(x.portfolioStock), bond: z(x.portfolioBond), dep: z(x.portfolioDeposit), cash: z(x.portfolioCash), other: z(x.portfolioOther), top5: z(x.portfolioFiveBest),
            manager: who(x.manager), invMgr: who(x.investmentManager), custodian: who(x.custodian), guarantor: who(x.guarantor), maker: who(x.marketMaker), auditor: who(x.auditor), web: nm(x.webSite),
            guar: zp(x.guaranteedEarningRate), est: zp(x.estimatedEarningRate)
          };
          f.ts = Date.parse(f.date + 'T00:00:00Z') || 0; L.push(f); by[f.reg] = f;
        });
      });
      var newest = L.reduce(function (m, f) { return Math.max(m, f.ts); }, 0);
      L.forEach(function (f) { f.old = !f.ts || newest - f.ts > 7 * 864e5; });
      F = { L: L, by: by, bad: bad, at: new Date(), newest: newest }; Ft = Date.now(); Fload = null; return F;
    }).catch(function (e) { Fload = null; throw e; });
    return Fload;
  }

  function card(span, title, sub, body) { return '<section class="card ' + span + '"><div class="hd"><h2>' + title + '</h2>' + (sub ? '<span class="sub">' + sub + '</span>' : '') + '</div>' + body + '</section>'; }
  function sum(L, k) { return L.reduce(function (s, f) { return s + (f[k] || 0); }, 0); }
  // asset-weighted average of the funds that report the figure (a plain mean would let a tiny fund count as much as a large one)
  function wavg(L, k) { var w = 0, s = 0; L.forEach(function (f) { if (f[k] != null && f.netAsset > 0 && !f.old) { w += f.netAsset; s += f.netAsset * f[k]; } }); return w > 0 ? s / w : null; }
  function mix(f) {
    var parts = [['stock', 'سهام', 'var(--accent)'], ['bond', 'اوراق', 'var(--good)'], ['dep', 'سپرده و نقد', 'var(--muted)'], ['other', 'سایر', 'var(--dim)']].filter(function (p) { return f[p[0]] > 0; });
    if (!parts.length) return '<span class="muted">—</span>';
    return '<div class="fmix" title="' + esc(parts.map(function (p) { return p[1] + ' ' + f[p[0]] + '٪'; }).join('، ')) + '">' + parts.map(function (p) { return '<i style="width:' + Math.min(100, f[p[0]]) + '%;background:' + p[2] + '"></i>'; }).join('') + '</div>';
  }

  function head() {
    var stats = KINDS.map(function (k) {
      var L = F.L.filter(function (f) { return f.kind === k[0]; }); if (!L.length) return '';
      return '<button class="stat fk' + (S.kind === k[0] ? ' on' : '') + '" data-fk="' + k[0] + '"><div class="t">' + k[1] + ' · ' + num(L.length) + ' صندوق</div><div class="v sm">' + b(toman(sum(L, 'netAsset'))) + '</div>' +
        '<div class="s">بازده ۳۰ روز (میانگین وزنی): ' + b(pct(wavg(L, 'd30'), 1), tone(wavg(L, 'd30'))) + '</div></button>';
    }).join('');
    return card('span12', 'صندوق‌های سرمایه‌گذاری', num(F.L.length) + ' صندوق · خالص دارایی کل ' + b(toman(sum(F.L, 'netAsset'))) + ' · TSETMC ساعت ' + b(fa(F.at.toLocaleTimeString('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' }))),
      '<div class="stats">' + stats + '</div>' + (F.bad.length ? '<p class="note crit">این گروه‌ها از TSETMC نرسید: ' + esc(F.bad.join('، ')) + '. <button class="btn sm" data-f="reload">دوباره بخوان</button></p>' : ''));
  }

  var COLS = [['name', 'صندوق', 0], ['netAsset', 'خالص دارایی', 1], ['navRed', 'قیمت ابطال', 1], ['d1', 'یک روز', 1], ['d7', 'هفت روز', 1], ['d30', '۳۰ روز', 1], ['d90', '۹۰ روز', 1], ['d180', '۱۸۰ روز', 1], ['d365', 'یک سال', 1], ['d0', 'از آغاز', 1], ['mix', 'ترکیب دارایی', 0], ['manager', 'مدیر', 0], ['ts', 'تاریخ آمار', 1]];
  function cell(f, k) {
    switch (k) {
      case 'name': return '<a class="sym" href="#/funds/' + esc(f.reg) + '">' + esc(f.name) + '</a>';
      case 'netAsset': return b(toman(f.netAsset)); case 'navRed': return b(num(f.navRed));
      case 'mix': return mix(f); case 'manager': return '<span class="muted">' + esc(f.manager || '—') + '</span>';
      case 'ts': return f.old ? b(jd(f.date), 'crit') + ' <span class="muted">کهنه</span>' : b(jd(f.date));
    }
    return f[k] == null ? '<span class="muted">—</span>' : b(pct(f[k], 1), tone(f[k]));
  }
  var XL = null;        // the filtered list as last drawn, for the Excel file
  function list() {
    var q = S.q, L = F.L.filter(function (f) { return f.kind === S.kind && (!q || f.name.indexOf(q) >= 0 || (f.manager || '').indexOf(q) >= 0) && (S.stale || !f.old); });
    var hidden = F.L.filter(function (f) { return f.kind === S.kind && f.old; }).length;
    var k = S.sort === 'mix' ? 'stock' : S.sort, d = S.dir;
    L.sort(function (a, c) { var x = a[k], y = c[k]; if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return typeof x === 'string' ? d * x.localeCompare(y, 'fa') : d * (x - y); });
    XL = L;
    var th = COLS.map(function (c) { return '<th class="' + (c[2] ? 'l ' : '') + 'srt' + (S.sort === c[0] ? ' on' : '') + '" data-fsort="' + c[0] + '">' + c[1] + (S.sort === c[0] ? (S.dir < 0 ? ' ▾' : ' ▴') : '') + '</th>'; }).join('');
    var body = L.slice(0, S.lim).map(function (f) { return '<tr' + (f.old ? ' class="dim"' : '') + '>' + COLS.map(function (x) { return '<td' + (x[2] ? ' class="l"' : '') + '>' + cell(f, x[0]) + '</td>'; }).join('') + '</tr>'; }).join('');
    var tools = '<div class="tools"><input id="fq" type="search" placeholder="نام صندوق یا مدیر" value="' + esc(S.q) + '">' +
      (hidden ? '<label class="chk"><input type="checkbox" id="fstale"' + (S.stale ? ' checked' : '') + '> نشان دادن ' + num(hidden) + ' صندوق با آمار کهنه</label>' : '') + '</div>';
    el.innerHTML = head() + card('span12', 'صندوق‌های ' + esc(KN[S.kind]), num(L.length) + ' صندوق', tools +
      '<div class="scroll"><table class="rows funds"><thead><tr>' + th + '</tr></thead><tbody>' + (body || '<tr><td colspan="13" class="muted">صندوقی با این شرط نیست.</td></tr>') + '</tbody></table></div>' +
      (L.length > S.lim ? '<button class="btn more" data-f="more">' + num(L.length - S.lim) + ' صندوق دیگر</button>' : '') +
      '<p class="note">همهٔ اعداد از TSETMC است. بازده‌ها بازدهٔ سادهٔ دوره به درصد است، همان‌گونه که TSETMC منتشر می‌کند؛ خانهٔ خالی یعنی TSETMC برای آن دوره عددی نداده است. خالص دارایی به تومان است و قیمت ابطال به ریال. ترکیب دارایی: آبی سهام، سبز اوراق، خاکستری سپرده و نقد، تیره سایر؛ جمع آن‌ها همیشه صد نیست چون TSETMC همهٔ اقلام را نمی‌دهد. صندوقی که تاریخ آمارش بیش از ۷ روز از تازه‌ترین تاریخ عقب‌تر است «کهنه» است و در میانگین‌ها حساب نمی‌شود. TSETMC گروه صندوق را فقط با یک شماره می‌دهد؛ نام گروه‌ها را ما از نام صندوق‌ها و ترکیب دارایی‌شان گذاشته‌ایم. میانگین وزنی بالای صفحه: میانگین بازدهٔ صندوق‌های گروه با وزن خالص دارایی. این صفحه پیشنهاد خرید یا فروش نیست و بازده گذشته چیزی دربارهٔ آینده تضمین نمی‌کند.</p>');
  }

  function one(reg) {
    var f = F.by[reg];
    if (!f) { el.innerHTML = head() + card('span12', 'صندوق', '', '<div class="empty">' + (F.bad.length ? 'این صندوق در گروه‌هایی که رسید نیست؛ گروه‌های ' + esc(F.bad.join('، ')) + ' هنوز از TSETMC نرسیده و صفحه چند ثانیهٔ دیگر دوباره می‌پرسد.' : 'این صندوق در فهرست امروز TSETMC نیست.') + '</div>'); return; }
    var st = function (t, v, s) { return '<div class="stat"><div class="t">' + t + '</div><div class="v sm">' + v + '</div>' + (s ? '<div class="s">' + s + '</div>' : '') + '</div>'; };
    var ret = [['d1', 'یک روز'], ['d7', 'هفت روز'], ['d30', '۳۰ روز'], ['d90', '۹۰ روز'], ['d180', '۱۸۰ روز'], ['d365', 'یک سال'], ['d0', 'از آغاز']];
    var peers = F.L.filter(function (x) { return x.kind === f.kind && !x.old; });
    var rank = function (k) { if (f[k] == null || f.old) return ''; var P = peers.filter(function (x) { return x[k] != null; }); var r = 1 + P.filter(function (x) { return x[k] > f[k]; }).length; return 'رتبهٔ ' + num(r) + ' از ' + num(P.length) + ' در گروه'; };
    var roles = [['مدیر', f.manager], ['مدیر سرمایه‌گذاری', f.invMgr], ['متولی', f.custodian], ['ضامن', f.guarantor], ['بازارگردان', f.maker], ['حسابرس', f.auditor]].filter(function (r) { return r[1]; });
    var m = [['سهام', f.stock], ['اوراق', f.bond], ['سپرده و نقد', f.dep], ['سایر', f.other], ['پنج سهم بزرگ', f.top5]].filter(function (x) { return x[1] != null; });
    if (!m.some(function (x) { return x[1]; })) m = []; // all zero: TSETMC gave no mix (often for commodity funds)
    el.innerHTML =
      card('span12', esc(f.name), esc(KN[f.kind]) + ' · شمارهٔ ثبت ' + b(fa(f.reg)) + ' · آمار ' + (f.old ? b(jd(f.date), 'crit') + ' (کهنه)' : b(jd(f.date))) + ' · <a href="#/funds">همهٔ صندوق‌ها</a>',
        '<div class="stats">' + st('خالص دارایی', b(toman(f.netAsset))) + st('قیمت ابطال (ریال)', b(num(f.navRed))) + st('قیمت صدور (ریال)', b(num(f.navSub))) + st('قیمت آماری (ریال)', b(num(f.navStat))) +
        st('تعداد واحد', b(num(f.units))) + st('تاریخ آغاز', b(jd(f.start))) + (f.guar != null ? st('سود تضمین‌شده', b(pct(f.guar, 1, false))) : '') + (f.est != null ? st('سود پیش‌بینی‌شدهٔ صندوق', b(pct(f.est, 1, false))) : '') + '</div>') +
      card('span6', 'بازده دوره‌ها', 'طبق TSETMC', '<table class="rows"><tbody>' + ret.map(function (r) { return '<tr><td>' + r[1] + '</td><td class="l">' + (f[r[0]] == null ? '<span class="muted">—</span>' : b(pct(f[r[0]], 2), tone(f[r[0]]))) + '</td><td class="l muted">' + rank(r[0]) + '</td></tr>'; }).join('') + '</tbody></table>') +
      card('span6', 'ترکیب دارایی', 'درصد از کل', m.length ? mix(f) + '<table class="rows"><tbody>' + m.map(function (x) { return '<tr><td>' + x[0] + '</td><td class="l">' + b(num(x[1], 2) + '٪') + '</td></tr>'; }).join('') + '</tbody></table>' : '<div class="empty">TSETMC برای این صندوق ترکیب دارایی منتشر نکرده است (همهٔ اقلام صفر آمده). ترکیب صندوق‌های کالایی را باید از گزارش ماهانهٔ خود صندوق دید.</div>') +
      card('span12', 'ارکان صندوق', '', roles.length ? '<table class="rows"><tbody>' + roles.map(function (r) { return '<tr><td>' + r[0] + '</td><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</tbody></table>' : '<div class="empty">TSETMC ارکان این صندوق را نداده است.</div>') +
      '<p class="note">رتبه در گروه فقط میان صندوق‌های همان گروه با آمار تازه است. بازده گذشته چیزی دربارهٔ آینده تضمین نمی‌کند و این صفحه پیشنهاد خرید یا فروش نیست.</p>';
  }

  function route() { return (location.hash || '').replace(/^#\/?/, '').split('/').map(decodeURIComponent); }
  function go() { if (location.hash.indexOf('#/funds') !== 0) return; var R = route(); if (R[1]) one(R[1]); else list(); }
  // show a kind that has funds when the chosen one did not answer
  function pickKind() { if (F && !F.L.some(function (f) { return f.kind === S.kind; })) { var f0 = KINDS.filter(function (k) { return F.L.some(function (f) { return f.kind === k[0]; }); })[0]; if (f0) S.kind = f0[0]; } }
  // one quiet second try, a few seconds later, for the kinds TSETMC did not answer
  function again() {
    if (!F || !F.bad.length || retried >= 1) return; retried++;
    setTimeout(function () { load('bad').then(function () { if (location.hash.indexOf('#/funds') === 0 && (!document.activeElement || !document.activeElement.closest('input,select'))) go(); }).catch(function () {}); }, 4000);
  }
  function render(R, target, A) {
    api = A; el = target;
    if (!F) el.innerHTML = '<div class="boot"><div class="spin"></div><p>در حال خواندن فهرست صندوق‌ها از TSETMC…</p></div>'; else go();
    if (!F || Date.now() - Ft > 300000) load(!!F).then(function () { if (!F.L.length) throw new Error('فهرست خالی'); pickKind(); if (!document.activeElement || !document.activeElement.closest('input,select')) go(); again(); })
      .catch(function (e) { if (!F || !F.L.length) el.innerHTML = '<section class="card span12"><div class="empty">فهرست صندوق‌ها از TSETMC نرسید (' + esc(e.message || '') + '). <button class="btn sm" data-f="reload">دوباره بخوان</button></div></section>'; });
  }
  document.addEventListener('click', function (e) {
    if (!el || !el.contains(e.target) || location.hash.indexOf('#/funds') !== 0) return;
    var t;
    if ((t = e.target.closest('[data-f="reload"]'))) { F = null; Ft = 0; RAW = {}; retried = 0; render(route(), el, api); return; }
    if (!F) return;
    if ((t = e.target.closest('[data-fk]'))) { S.kind = +t.getAttribute('data-fk'); S.lim = 60; if (route()[1]) location.hash = '#/funds'; else list(); return; }
    if ((t = e.target.closest('[data-fsort]'))) { var k = t.getAttribute('data-fsort'); if (S.sort === k) S.dir = -S.dir; else { S.sort = k; S.dir = k === 'name' || k === 'manager' ? 1 : -1; } list(); return; }
    if ((t = e.target.closest('[data-f="more"]'))) { S.lim += 100; list(); }
  });
  document.addEventListener('change', function (e) { if (el && el.contains(e.target) && F && e.target.id === 'fstale') { S.stale = e.target.checked; list(); } });
  document.addEventListener('input', function (e) {
    if (!el || !el.contains(e.target) || !F || e.target.id !== 'fq') return;
    S.q = e.target.value.trim(); var pos = e.target.selectionStart; list(); var i = document.getElementById('fq'); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch (x) {} }
  });
  /* ---------- Excel (button: market/export.js): the chosen kind as filtered, then every fund; or one fund ---------- */
  function xl(R) {
    var K = window.MKX; if (!K || !F) return null;
    var g = function (k) { return function (f) { return f[k]; }; }, w = function (k) { return function (f) { return f[k] == null ? null : f[k] / 100; }; };
    var C = [['صندوق', g('name')], ['گروه', function (f) { return KN[f.kind]; }], ['شمارهٔ ثبت', g('reg')], ['تاریخ آمار', function (f) { return K.j(f.date); }], ['آمار کهنه', function (f) { return f.old ? 'بله' : ''; }], ['خالص دارایی (ریال)', g('netAsset')], ['تعداد واحد', g('units')], ['قیمت ابطال', g('navRed')], ['قیمت صدور', g('navSub')], ['قیمت آماری', g('navStat')],
      ['بازده یک روز', g('d1'), 'p'], ['بازده ۷ روز', g('d7'), 'p'], ['بازده ۳۰ روز', g('d30'), 'p'], ['بازده ۹۰ روز', g('d90'), 'p'], ['بازده ۱۸۰ روز', g('d180'), 'p'], ['بازده یک سال', g('d365'), 'p'], ['بازده از آغاز', g('d0'), 'p'], ['سهام', w('stock'), 'p'], ['اوراق', w('bond'), 'p'], ['سپرده و نقد', w('dep'), 'p'], ['سایر', w('other'), 'p'], ['پنج سهم بزرگ', w('top5'), 'p'],
      ['مدیر', g('manager')], ['متولی', g('custodian')], ['ضامن', g('guarantor')], ['بازارگردان', g('maker')], ['حسابرس', g('auditor')], ['تاریخ آغاز', function (f) { return K.j(f.start); }], ['سایت', g('web')]];
    var info = [['زمان خواندن از TSETMC', F.at.toLocaleTimeString('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' })], ['بازده', 'بازده سادهٔ دوره، همان عدد TSETMC']], S1;
    if (F.bad.length) info.push(['گروه‌های نرسیده', F.bad.join('، ')]);
    if (R[1]) { var f = F.by[R[1]]; if (!f) return null; S1 = [[f.name, ['شرح', 'مقدار', 'واحد'], K.sheet('', C, [f])[2][0].map(function (v, i) { return [C[i][0], v, /قیمت/.test(C[i][0]) ? 'ریال' : '']; }), []]]; }
    else { if (!XL) return null; S1 = [K.sheet('صندوق‌های ' + KN[S.kind], C, XL), K.sheet('همهٔ صندوق‌ها', C, F.L)]; if (S.q) info.push(['جست‌وجو', S.q]); }
    return { name: 'funds', sheets: S1, info: info };
  }
  window.MarketFunds = { render: render, xl: xl };
})();
