/* =====================================================================
 * ACTION DESK (میز اقدام) — the day's ranked, executable list.
 * Reads the store hub.actiondesk.v1, published by the research pipeline as data/actiondesk.json
 * (signal-research/bench/exec). Only rules that passed walk-forward testing after cost reach this store;
 * every item carries its own plan, forecast with range, and the track record of the rule behind it.
 *   Hub.actionDesk.tab(ctx)      the tab (ladder + detail panel + track record + forecast log + no-signal reasons)
 *   Hub.actionDesk.excel(b)      sheets added to the trading workbook (Hub.xl book)
 *   Hub.actionDesk.data()        the store, or null
 * Not investment advice: the desk proposes, the user decides and executes.
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  var KEY = 'hub.actiondesk.v1';
  var KIND = { buy: ['خرید', 'k-buy'], exit: ['خروج یا کاهش', 'k-exit'], avoid: ['نخرید', 'k-avoid'], bq: ['احتمال صف خرید', 'k-bq'], sq: ['احتمال صف فروش', 'k-sq'], alloc: ['تخصیص دارایی', 'k-alloc'] };
  var FILT = [['all', 'همه'], ['buy', 'خرید'], ['risk', 'خروج و نخرید'], ['bq', 'صف خرید'], ['sq', 'صف فروش'], ['alloc', 'تخصیص']];
  var ERA = [['pre', 'پیش از ۱۴۰۰'], ['y1400', 'از ۱۴۰۰'], ['m12', '۱۲ ماه اخیر']];

  function U() { return Hub.util; }
  function h() { return U().h.apply(null, arguments); }
  function data() { var S = U() && U().store ? U().store.get(KEY, null) : null; return S && Array.isArray(S.items) ? S : null; }
  var nf = function (d) { return new Intl.NumberFormat('fa-IR', { minimumFractionDigits: d, maximumFractionDigits: d }); };
  function num(x, d) { return x == null || !isFinite(x) ? '—' : nf(d == null ? 0 : d).format(x); }
  function pc(x, d, signed) { if (x == null || !isFinite(x)) return '—'; var s = nf(d == null ? 1 : d).format(Math.abs(x) * 100) + '٪'; return signed ? (x > 0 ? '+' : x < 0 ? '−' : '') + s : (x < 0 ? '−' : '') + s; }
  function px(x) { return x == null || !isFinite(x) ? '—' : num(x, Math.abs(x) < 100 ? 2 : 0); }
  function sign(x) { return x > 0 ? 'pos' : x < 0 ? 'neg' : ''; }
  // two lists: the strict list (allocation and queue warnings) is the default; buy-queue trades are their own list
  var VIEWS = [['strict', 'فهرست سخت‌گیرانه', 'اقدام‌های امروز به ترتیب اولویت'], ['buy', 'معامله‌های صف خرید', 'معامله‌های صف خرید به ترتیب امتیاز']];
  function listOf(it) { return it.list || (it.kind === 'buy' ? 'buy' : 'strict'); }
  function kindOf(it) { return KIND[it.kind] || [it.kind, '']; }
  function inFilt(it, f) { return f === 'all' || it.kind === f || (f === 'risk' && (it.kind === 'exit' || it.kind === 'avoid')); }

  // expected net return with its range, drawn on a shared scale: the range is the bar, the mean is the tick, zero is the hairline
  function rangeBar(e, lo, hi) {
    var W = 132, H = 14, sx = function (v) { return Math.max(0, Math.min(W, (v - lo) / (hi - lo) * W)); };
    var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('class', 'rbar'); svg.setAttribute('aria-hidden', 'true');
    function el(n, a) { var x = document.createElementNS(NS, n); Object.keys(a).forEach(function (k) { x.setAttribute(k, a[k]); }); svg.appendChild(x); return x; }
    el('line', { x1: sx(0), x2: sx(0), y1: 0, y2: H, class: 'rb-zero' });
    if (e && isFinite(e.lo) && isFinite(e.hi)) el('rect', { x: Math.min(sx(e.lo), sx(e.hi)), y: 4, width: Math.max(2, Math.abs(sx(e.hi) - sx(e.lo))), height: 6, rx: 1, class: 'rb-band ' + (e.m >= 0 ? 'pos' : 'neg') });
    if (e && isFinite(e.m)) el('rect', { x: sx(e.m) - 1, y: 1, width: 2, height: 12, class: 'rb-mean' });
    return svg;
  }

  function fieldGrid(rows) { return h('dl', { class: 'dk-fields' }, rows.filter(Boolean).map(function (r) { return h('div', { class: 'dk-f' }, [h('dt', { text: r[0] }), h('dd', { class: r[2] || '', text: r[1] })]); })); }
  function list(a, cls) { a = (a || []).filter(Boolean); return a.length ? h('ul', { class: 'dk-list ' + (cls || '') }, a.map(function (x) { return h('li', { text: x }); })) : null; }

  function eraTable(M) {
    var rows = ERA.map(function (e) { var r = (M.eras || {})[e[0]]; if (!r) return null;
      return h('tr', null, [h('th', { text: e[1] }), h('td', { text: num(r.n) }), h('td', { text: pc(r.hit, 0) }), h('td', { class: sign(r.avg), text: pc(r.avg, 2, true) }), h('td', { class: 'neg', text: pc(r.dd, 1) })]); }).filter(Boolean);
    return h('table', { class: 'dk-tbl' }, [h('thead', null, [h('tr', null, ['دوره', 'تعداد سیگنال', 'درصد موفق', 'میانگین خالص', 'بیشترین افت'].map(function (t) { return h('th', { text: t }); }))]), h('tbody', null, rows)]);
  }

  function calibChart(ctx, M) {
    if (!M.calib || !M.calib.length) return null;
    var cv = h('canvas', { height: 150, 'aria-label': 'نمودار واسنجی: احتمال پیش‌بینی‌شده در برابر رخداد واقعی' });
    var box = h('div', { class: 'dk-chart' }, [cv]);
    setTimeout(function () { var ac = ctx.css('--accent-2'), mu = ctx.css('--muted'), ln = ctx.css('--line');
      ctx.chart(cv, { type: 'scatter', data: { datasets: [
        { label: 'رخداد واقعی', data: M.calib.map(function (c) { return { x: c[0] * 100, y: c[1] * 100 }; }), pointRadius: M.calib.map(function (c) { return Math.max(3, Math.min(9, Math.log10(c[2] + 1) * 2)); }), backgroundColor: ac, borderColor: ac },
        { label: 'واسنجی کامل', type: 'line', data: [{ x: 0, y: 0 }, { x: 70, y: 70 }], borderColor: mu, borderDash: [4, 4], pointRadius: 0, borderWidth: 1 }] },
        options: { animation: false, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return 'پیش‌بینی ' + num(c.parsed.x, 0) + '٪ ← واقعی ' + num(c.parsed.y, 0) + '٪'; } } } },
          scales: { x: { min: 0, max: 70, title: { display: true, text: 'احتمال پیش‌بینی‌شده ٪', color: mu }, grid: { color: ln }, ticks: { color: mu } }, y: { min: 0, max: 70, title: { display: true, text: 'رخداد واقعی ٪', color: mu }, grid: { color: ln }, ticks: { color: mu } } } } }); }, 0);
    return box;
  }

  function equityChart(ctx, M) {
    if (!M.equity || M.equity.length < 3) return null;
    var cv = h('canvas', { height: 150, 'aria-label': 'رشد یک ریال با این قاعده، پس از هزینه' }), box = h('div', { class: 'dk-chart' }, [cv]);
    setTimeout(function () { var g = ctx.css('--accent-2'), mu = ctx.css('--muted'), ln = ctx.css('--line');
      ctx.chart(cv, { type: 'line', data: { labels: M.equity.map(function (p) { return p[0]; }), datasets: [{ data: M.equity.map(function (p) { return p[1]; }), borderColor: g, borderWidth: 1.5, pointRadius: 0, fill: false, tension: 0 }] },
        options: { animation: false, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { color: mu, maxTicksLimit: 6 }, grid: { display: false } }, y: { type: 'logarithmic', ticks: { color: mu, maxTicksLimit: 5 }, grid: { color: ln } } } } }); }, 0);
    return box;
  }

  /* ---------- technical analysis of the selected symbol (Hub.symta): descriptive, below the plan, opened on demand ----------
     The published summary (store hub.symta.v1, file data/symta.json) gives Fibonacci, Ichimoku, floor / ceiling, time windows and
     money flow; when the section is opened on this computer, the live order book and TSETMC's P/E are fetched for the one symbol. */
  var TAOPEN = false, LIVE = {};
  function taStore() { var S = U() && U().store ? U().store.get('hub.symta.v1', null) : null; return S && S.by ? S : null; }
  function taBody(box, sym) {
    var TA = Hub.symta, S = taStore(), T = S && S.by[sym], X = LIVE[sym] || {}; U().clear(box);
    if (!TA) { box.appendChild(h('p', { class: 'muted small', text: 'ماژول تحلیل تکنیکال بارگذاری نشده است.' })); return; }
    if (!T) { box.appendChild(h('p', { class: 'muted small', text: S ? 'برای این نماد در بستهٔ تحلیل تکنیکال داده‌ای نیست.' : 'بستهٔ تحلیل تکنیکال هنوز به این دستگاه نرسیده است؛ چند ثانیه پس از باز شدن برنامه از سایت گرفته می‌شود.' })); return; }
    box.appendChild(h('p', { class: 'dk-ta-note', text: TA.NOTE }));
    TA.lines(T, X).forEach(function (sec) { var ch = null;
      if (sec.h === 'قدرت خریدار و ورود پول') { var svg = TA.flowSVG(T); if (svg) { ch = h('figure', { class: 'dk-ta-chart' }, [h('figcaption', { class: 'muted small', text: 'ورود (سبز) و خروج (قرمز) خالص پول حقیقی در ۲۰ جلسهٔ اخیر، میلیارد ریال' })]); ch.insertAdjacentHTML('afterbegin', svg); } }
      box.appendChild(h('section', { class: 'dk-ta-sec' }, [h('h5', { text: sec.h }), sec.rows.length ? fieldGrid(sec.rows) : null, ch, sec.note ? h('p', { class: 'muted small', text: sec.note }) : null])); });
    var CL = X.codal && X.codal.letters;   // the company's latest announcements, read from Codal on this computer
    if (CL && CL.length) box.appendChild(h('section', { class: 'dk-ta-sec' }, [h('h5', { text: 'اطلاعیه‌های اخیر کدال' }),
      h('ul', { class: 'dk-ta-letters' }, CL.slice(0, 6).map(function (L) { return h('li', null, [L.url ? h('a', { href: L.url, target: '_blank', rel: 'noopener', text: L.title }) : document.createTextNode(L.title), h('span', { class: 'muted small', text: ' ' + L.t })]); })),
      h('p', { class: 'muted small', text: 'از کدال روی همین رایانه' + (X.codal.at ? '، ' + new Date(X.codal.at).toLocaleString('fa-IR') : '') + '.' })]));
  }
  function taLive(sym, box) {
    var TS = Hub.data && Hub.data.tse, X = LIVE[sym] = LIVE[sym] || {}; taCodal(sym, box); if (!TS || !TS.session || X.busy || (X.at && Date.now() - X.at < 90000)) return;
    X.busy = 1; X.bookWhy = 'در حال دریافت دفتر سفارش از TSETMC…'; taBody(box, sym);
    TS.session().then(function (s) { var code = null; Object.keys(s.by || {}).some(function (k) { if (s.by[k].sym === sym) { code = k; return true; } return false; });
      if (!code) throw new Error('نماد در دیده‌بان امروز TSETMC پیدا نشد');
      X.book = Hub.symta.book(s.by[code]); X.bookAt = [s.stateFa, s.time].filter(Boolean).join(' · '); X.bookWhy = X.book ? null : 'دفتر سفارش این نماد در پاسخ TSETMC نبود.';
      return TS.quote(code).then(function (q) { X.pe = Hub.symta.pe(q); X.peWhy = X.pe && X.pe.pe ? null : 'TSETMC برای این نماد EPS برآوردی نداد.'; }, function (e) { X.peWhy = 'P/E از TSETMC گرفته نشد: ' + (e && e.message || e) + '.'; }); })
      .catch(function (e) { X.book = null; X.bookWhy = 'TSETMC روی این رایانه در دسترس نبود: ' + (e && e.message || e); })
      .then(function () { X.busy = 0; X.at = Date.now(); if (box.isConnected) taBody(box, sym); });
  }
  // Codal (announcements and trailing-twelve-month EPS) from this computer; cached 12 hours in hub.codal.v1
  function taCodal(sym, box) {
    var C = Hub.codal, X = LIVE[sym]; if (!C || X.codalBusy) return;
    var E = C.cached(sym); if (E) { X.codal = E; X.codalWhy = E.eps ? null : 'P/E چهار فصل اخیر از کدال: ' + (E.why || 'صورت مالی خوانده نشد') + '.'; }
    if (E && Date.now() - E.at < 12 * 36e5) { if (box.isConnected) taBody(box, sym); return; }
    X.codalBusy = 1; if (!E) X.codalWhy = 'در حال گرفتن صورت مالی از کدال…';
    C.get(sym).then(function (r) { X.codal = r; X.codalWhy = r.eps ? null : 'P/E چهار فصل اخیر از کدال: ' + (r.why || 'صورت مالی خوانده نشد') + '.'; },
      function (e) { if (!X.codal) X.codalWhy = 'کدال روی این رایانه در دسترس نبود: ' + (e && e.message || e) + '.'; })
      .then(function () { X.codalBusy = 0; if (box.isConnected) taBody(box, sym); });
  }
  function taSection(it) { if (!it.sym || it.kind === 'alloc') return null;
    var box = h('div', { class: 'dk-ta-body' }), det = h('details', { class: 'dk-ta' }, [h('summary', { text: 'تحلیل تکنیکال' }), box]);
    det.addEventListener('toggle', function () { TAOPEN = det.open; if (det.open) { taBody(box, it.sym); taLive(it.sym, box); } });
    if (TAOPEN) { det.open = true; taBody(box, it.sym); setTimeout(function () { taLive(it.sym, box); }, 0); }
    return det; }

  function detail(ctx, D, it) {
    var M = (D.models || {})[it.model] || {}, k = kindOf(it), e = it.exp || {};
    var plan = it.kind === 'alloc' ? [
      ['سهم هدف', (it.weights || []).map(function (w) { return w[0] + ' ' + pc(w[1], 0); }).join('، ')],
      ['زمان بازتنظیم', it.when || '—'], ['افق', num(it.horizon) + ' جلسه'],
      ['بازده خالص مورد انتظار', pc(e.m, 1, true) + '  (' + pc(e.lo, 1, true) + ' تا ' + pc(e.hi, 1, true) + ')', sign(e.m)]] : [
      it.entry ? ['دامنهٔ ورود', px(it.entry.lo) + ' تا ' + px(it.entry.hi)] : null,
      it.entry && it.entry.when ? ['روز ورود', it.entry.when] : null,
      it.stop != null ? ['حد ضرر', px(it.stop), 'neg'] : it.kind === 'buy' ? ['خروج', 'زمانی، پس از ' + num(it.horizon) + ' جلسه'] : null,
      it.tgt && it.tgt.length ? ['هدف', it.tgt.map(px).join(' · ')] : null,
      ['افق', num(it.horizon) + ' جلسه'], it.rr != null ? ['نسبت بازده به ریسک', num(it.rr, 2)] : null,
      it.prob != null ? ['احتمال واسنجی‌شده', pc(it.prob, 0)] : null,
      e.m != null ? ['بازده خالص مورد انتظار', pc(e.m, 1, true) + '  (' + pc(e.lo, 1, true) + ' تا ' + pc(e.hi, 1, true) + ')', sign(e.m)] : null,
      it.size ? ['اندازهٔ موقعیت', it.size] : null, it.liq != null ? ['ارزش معاملات روزانه', num(it.liq / 1e9, 1) + ' میلیارد ریال'] : null];
    return h('aside', { class: 'dk-detail', 'aria-label': 'جزئیات ' + (it.sym || '') }, [
      h('header', { class: 'dk-dh' }, [h('span', { class: 'dk-rank', text: num(it.rank) }), h('div', null, [h('h3', { text: it.sym || it.name || '' }), it.name && it.sym ? h('p', { class: 'muted', text: it.name }) : null]), h('span', { class: 'dk-kind ' + k[1], text: it.actFa || k[0] })]),
      fieldGrid(plan),
      it.why && it.why.length ? h('section', null, [h('h4', { text: 'دلیل‌ها' }), list(it.why)]) : null,
      it.confirm || it.invalid ? h('div', { class: 'dk-two' }, [it.confirm ? h('section', null, [h('h4', { text: 'تأیید' }), h('p', { text: it.confirm })]) : null, it.invalid ? h('section', null, [h('h4', { text: 'ابطال' }), h('p', { text: it.invalid })]) : null]) : null,
      it.risks && it.risks.length ? h('section', null, [h('h4', { text: 'ریسک‌ها' }), list(it.risks, 'risk')]) : null,
      taSection(it),
      h('section', { class: 'dk-track' }, [h('h4', { text: 'سابقهٔ این قاعده' }), h('p', { class: 'muted small', text: (M.nameFa || it.model || '') + (M.what ? ' · ' + M.what : '') }), eraTable(M), M.calib ? calibChart(ctx, M) : equityChart(ctx, M),
        M.stop ? h('p', { class: 'dk-stopwhen', text: 'نشانهٔ از کار افتادن: ' + M.stop }) : null]),
      h('p', { class: 'dk-valid', text: it.validation || M.validation || '' })]);
  }

  function ladder(D, V, f, sel, pick) {
    var items = V.filter(function (it) { return inFilt(it, f); });
    var all = V.map(function (it) { return it.exp; }).filter(function (e) { return e && isFinite(e.lo) && isFinite(e.hi); });
    var lo = Math.min(-0.05, Math.min.apply(null, all.map(function (e) { return e.lo; }).concat([0]))), hi = Math.max(0.05, Math.max.apply(null, all.map(function (e) { return e.hi; }).concat([0])));
    var head = ['', 'نماد', 'اقدام', 'ورود', 'حد ضرر', 'افق', 'احتمال', 'بازده خالص مورد انتظار', '', 'امتیاز'];
    var body = items.map(function (it) { var k = kindOf(it), e = it.exp || {};
      var tr = h('tr', { class: it === sel ? 'on' : '', tabindex: '0', 'aria-selected': it === sel ? 'true' : 'false', onclick: function () { pick(it); }, onkeydown: function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(it); } } }, [
        h('td', { class: 'dk-rank', text: num(it.rank) }),
        h('td', { class: 'sym' }, [h('strong', { text: it.sym || it.name }), it.sym && it.name ? h('span', { class: 'muted small', text: it.name }) : null]),
        h('td', null, [h('span', { class: 'dk-kind ' + k[1], text: it.actFa || k[0] })]),
        h('td', { class: 'n', text: it.entry ? px(it.entry.lo) + '–' + px(it.entry.hi) : '—' }),
        h('td', { class: 'n neg', text: it.stop != null ? px(it.stop) : '—' }),
        h('td', { class: 'n', text: it.horizon ? num(it.horizon) + ' ج' : '—' }),
        h('td', { class: 'n', text: it.prob != null ? pc(it.prob, 0) : '—' }),
        h('td', { class: 'n ' + sign(e.m), text: e.m != null ? pc(e.m, 1, true) : '—' }),
        h('td', { class: 'rb' }, [e.m != null ? rangeBar(e, lo, hi) : null]),
        h('td', { class: 'n score', text: num(it.score, 0) })]);
      return tr; });
    return h('div', { class: 'grid-wrap dk-ladder-wrap' }, [h('table', { class: 'dk-ladder' }, [h('thead', null, [h('tr', null, head.map(function (t) { return h('th', { text: t }); }))]), h('tbody', null, body)])]);
  }

  function modelsTable(D) {
    var M = D.models || {}, ids = Object.keys(M);
    if (!ids.length) return null;
    var rows = ids.map(function (id) { var m = M[id], a = (m.eras || {}).y1400 || {}, b = (m.eras || {}).pre || {}, c = (m.eras || {}).m12 || {};
      return h('tr', null, [h('th', { text: m.nameFa || id }), h('td', { class: 'n', text: num(m.horizon) + ' ج' }), h('td', { class: 'n', text: num(a.n) }), h('td', { class: 'n', text: pc(a.hit, 0) }), h('td', { class: 'n ' + sign(a.avg), text: pc(a.avg, 2, true) }), h('td', { class: 'n neg', text: pc(a.dd, 1) }),
        h('td', { class: 'n ' + sign(b.avg), text: pc(b.avg, 2, true) }), h('td', { class: 'n ' + sign(c.avg), text: pc(c.avg, 2, true) }), h('td', { class: 'small', text: m.calibNote || '' })]); });
    return h('div', { class: 'grid-wrap' }, [h('table', { class: 'dk-tbl wide' }, [h('thead', null, [h('tr', null, ['قاعده', 'افق', 'سیگنال از ۱۴۰۰', 'درصد موفق', 'میانگین خالص', 'بیشترین افت', 'پیش از ۱۴۰۰', '۱۲ ماه اخیر', 'واسنجی'].map(function (t) { return h('th', { text: t }); }))]), h('tbody', null, rows)])]);
  }

  function logTable(D) {
    var L = (D.log || []).slice(-60).reverse(); if (!L.length) return h('p', { class: 'muted', text: 'دفتر پیش‌بینی از امروز شروع شده است؛ نتیجهٔ هر پیش‌بینی پس از پایان افق آن ثبت می‌شود.' });
    return h('div', { class: 'grid-wrap' }, [h('table', { class: 'dk-tbl wide' }, [h('thead', null, [h('tr', null, ['تاریخ', 'نماد', 'اقدام', 'پیش‌بینی', 'افق', 'نتیجه'].map(function (t) { return h('th', { text: t }); }))]),
      h('tbody', null, L.map(function (r) { return h('tr', null, [h('td', { text: r.date }), h('td', { text: r.sym }), h('td', { text: (KIND[r.kind] || [r.kind])[0] }), h('td', { class: 'n', text: r.prob != null ? pc(r.prob, 0) : pc(r.exp, 1, true) }), h('td', { class: 'n', text: num(r.horizon) + ' ج' }),
        h('td', { class: 'n ' + (r.outcome == null ? 'muted' : sign(r.outcome)), text: r.outcome == null ? 'در انتظار' : typeof r.outcome === 'boolean' ? (r.outcome ? 'رخ داد' : 'رخ نداد') : pc(r.outcome, 1, true) })]); }))])]);
  }

  function noSigTable(D) {
    var L = D.noSig || []; if (!L.length) return null;
    var q = h('input', { type: 'search', class: 'dk-q', placeholder: 'جست‌وجوی نماد', 'aria-label': 'جست‌وجوی نماد در فهرست بدون سیگنال' });
    var tb = h('tbody'); function paint() { U().clear(tb); var s = (q.value || '').trim(); L.filter(function (r) { return !s || (r.sym || '').indexOf(s) >= 0; }).slice(0, 300).forEach(function (r) { tb.appendChild(h('tr', null, [h('th', { text: r.sym }), h('td', { class: 'small', text: r.why })])); }); }
    q.addEventListener('input', paint); paint();
    return h('div', null, [q, h('div', { class: 'grid-wrap dk-scroll' }, [h('table', { class: 'dk-tbl wide' }, [h('thead', null, [h('tr', null, [h('th', { text: 'نماد' }), h('th', { text: 'چرا امروز اقدامی ندارد' })])]), tb])])]);
  }

  function tab(ctx) {
    var D = data(), wrap = h('div', { class: 'desk', dir: 'rtl' });
    if (!D) { wrap.appendChild(h('section', { class: 'panel' }, [h('h2', { text: 'میز اقدام' }), h('p', { text: 'فهرست امروز هنوز به این دستگاه نرسیده است. از «مرکز به‌روزرسانی» داده‌ها را دریافت کنید.' })])); return wrap; }
    var byView = {}; VIEWS.forEach(function (v) { byView[v[0]] = D.items.filter(function (it) { return listOf(it) === v[0]; }); });
    var views = VIEWS.filter(function (v) { return v[0] === 'strict' || byView[v[0]].length; });
    var view = 'strict', f = 'all', sel = byView.strict[0] || null;
    var main = h('div', { class: 'dk-main' }), side = h('div', { class: 'dk-side' }), counts = {};
    var countsBox = h('div', { class: 'dk-counts' }), title = h('h2'), chips = h('div', { class: 'dk-filt', role: 'tablist', 'aria-label': 'نوع اقدام' }), method = h('p', { class: 'dk-method muted small' });
    var strip = h('div', { class: 'dk-strip' }, [
      h('div', null, [h('span', { class: 'muted', text: 'فهرست برای ' }), h('strong', { text: D.meta.forDay || '' })]),
      h('div', null, [h('span', { class: 'muted', text: 'داده تا ' }), h('strong', { text: D.meta.dataThrough || '' })]), countsBox]);
    var switcher = views.length > 1 ? h('div', { class: 'dk-views', role: 'tablist', 'aria-label': 'فهرست' }, views.map(function (v) {
      return h('button', { type: 'button', role: 'tab', class: 'dk-view', dataset: { v: v[0] }, 'aria-selected': v[0] === view ? 'true' : 'false', onclick: function () { if (view === v[0]) return; view = v[0]; f = 'all'; sel = byView[view][0] || null; build(); } },
        [h('span', { text: v[1] }), h('span', { class: 'dk-vn', text: num(byView[v[0]].length) })]); })) : null;
    function pick(it) { sel = it; paint(); }
    function build() {
      var V = byView[view]; counts = {}; V.forEach(function (it) { counts[it.kind] = (counts[it.kind] || 0) + 1; });
      U().clear(countsBox); Object.keys(KIND).filter(function (k) { return counts[k]; }).forEach(function (k) { countsBox.appendChild(h('span', { class: 'dk-kind ' + KIND[k][1], text: KIND[k][0] + ' ' + num(counts[k]) })); });
      title.textContent = view === 'buy' && D.meta.orderDropped ? 'معامله‌های صف خرید، هم‌ارز و بدون رتبه (به ترتیب نماد)' : (VIEWS.filter(function (v) { return v[0] === view; })[0] || VIEWS[0])[2];
      U().clear(chips);
      var kinds = FILT.filter(function (x) { return x[0] === 'all' || (x[0] === 'risk' ? counts.exit || counts.avoid : counts[x[0]]); });
      if (kinds.length > 2) kinds.forEach(function (x) { chips.appendChild(h('button', { type: 'button', role: 'tab', class: 'chip', dataset: { f: x[0] }, 'aria-selected': x[0] === f ? 'true' : 'false', text: x[1], onclick: function () { f = x[0]; paint(); } })); });
      method.textContent = (view === 'buy' ? D.meta.methodBuy : D.meta.method) || '';
      if (switcher) Array.prototype.forEach.call(switcher.children, function (b) { b.setAttribute('aria-selected', b.dataset.v === view ? 'true' : 'false'); });
      paint();
    }
    function paint() {
      U().clear(main); U().clear(side);
      Array.prototype.forEach.call(chips.children, function (b) { b.setAttribute('aria-selected', b.dataset.f === f ? 'true' : 'false'); });
      main.appendChild(ladder(D, byView[view], f, sel, pick));
      if (sel) side.appendChild(detail(ctx, D, sel));
    }
    build();
    wrap.appendChild(strip);
    if (switcher) wrap.appendChild(switcher);
    wrap.appendChild(h('div', { class: 'dk-head' }, [title, chips]));
    wrap.appendChild(h('div', { class: 'dk-grid' }, [main, side]));
    wrap.appendChild(method);
    wrap.appendChild(h('section', { class: 'panel' }, [h('h2', { text: 'سابقهٔ قاعده‌های فعال' }), modelsTable(D)]));
    wrap.appendChild(h('div', { class: 'dk-two' }, [h('section', { class: 'panel' }, [h('h2', { text: 'دفتر پیش‌بینی زنده' }), logTable(D)]), h('section', { class: 'panel' }, [h('h2', { text: 'نمادهای بدون اقدام و دلیل آن' }), noSigTable(D)])]));
    return wrap;
  }

  /* ---------- Excel: the same list with every plan field, the track record, the forecast log and the no-signal reasons ---------- */
  function excel(b) {
    var D = data(); if (!D) return;
    var opt = { rightToLeft: true };
    var s = b.sheet('میز اقدام', [2, 16, 6, 12, 26, 16, 14, 14, 14, 18, 8, 10, 10, 12, 12, 12, 10, 60, 40, 40, 50, 40], opt);
    s.title('میز اقدام — اقدام‌های امروز به ترتیب اولویت', 'فهرست برای ' + (D.meta.forDay || '') + ' · داده تا ' + (D.meta.dataThrough || '') + ' · توصیهٔ سرمایه‌گذاری نیست');
    var H = ['فهرست', 'رتبه', 'نماد', 'نام', 'اقدام', 'ورود از', 'ورود تا', 'حد ضرر', 'اهداف', 'افق (جلسه)', 'R/R', 'احتمال', 'بازده مورد انتظار', 'کران پایین', 'کران بالا', 'امتیاز', 'دلیل‌ها', 'تأیید', 'ابطال', 'ریسک‌ها', 'وضعیت اعتبارسنجی'];
    H.forEach(function (t, i) { s.put(1 + i, 4, t, 'hdr'); });
    var rowsX = D.items.filter(function (it) { return listOf(it) === 'strict'; }).concat(D.items.filter(function (it) { return listOf(it) === 'buy'; }));
    rowsX.forEach(function (it, r) { var e = it.exp || {}, y = 5 + r;
      var v = [listOf(it) === 'buy' ? 'معامله‌های صف خرید' : 'سخت‌گیرانه', it.rank, it.sym || '', it.name || '', it.actFa || kindOf(it)[0], it.entry ? it.entry.lo : null, it.entry ? it.entry.hi : null, it.stop, (it.tgt || []).join(' / '), it.horizon, it.rr, it.prob, e.m, e.lo, e.hi, it.score, (it.why || []).join('؛ '), it.confirm || '', it.invalid || '', (it.risks || []).join('؛ '), it.validation || ''];
      v.forEach(function (x, i) { var fm = i >= 11 && i <= 14 ? 'pct' : i === 10 ? 'dec' : typeof x === 'number' ? 'money' : null; s.put(1 + i, y, x == null ? null : x, typeof x === 'number' ? 'calc' : 'wrap', fm); }); });
    var m = b.sheet('سابقهٔ قاعده‌ها', [2, 34, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 50], opt);
    m.title('سابقهٔ قاعده‌های فعال (آزمون رو‌به‌جلو، پس از هزینه)', 'هر دوره جداگانه: تعداد سیگنال، درصد موفق، میانگین بازده خالص، بیشترین افت');
    var hh = ['قاعده', 'افق'];
    ERA.forEach(function (e) { hh.push(e[1] + ' · تعداد', 'درصد موفق', 'میانگین خالص', 'بیشترین افت'); }); hh.push('نشانهٔ از کار افتادن');
    hh.forEach(function (t, i) { m.put(1 + i, 4, t, 'hdr'); });
    Object.keys(D.models || {}).forEach(function (id, r) { var M = D.models[id], y = 5 + r, c = 1; m.put(c++, y, M.nameFa || id, 'wrap'); m.put(c++, y, M.horizon, 'calc');
      ERA.forEach(function (e) { var q = (M.eras || {})[e[0]] || {}; m.put(c++, y, q.n, 'calc', 'money'); m.put(c++, y, q.hit, 'calc', 'pct'); m.put(c++, y, q.avg, 'calc', 'pct2'); m.put(c++, y, q.dd, 'calc', 'pct'); });
      m.put(c, y, M.stop || '', 'wrap'); });
    var yc = 7 + Object.keys(D.models || {}).length;
    Object.keys(D.models || {}).forEach(function (id) { var M = D.models[id]; if (!M.calib) return; m.put(1, yc, 'واسنجی: ' + (M.nameFa || id), 'sec'); m.band(yc, 1, 5, 'sec'); yc++;
      ['احتمال پیش‌بینی‌شده', 'رخداد واقعی', 'تعداد'].forEach(function (t, i) { m.put(1 + i, yc, t, 'hdr'); }); yc++;
      M.calib.forEach(function (c) { m.put(1, yc, c[0], 'calc', 'pct'); m.put(2, yc, c[1], 'calc', 'pct'); m.put(3, yc, c[2], 'calc', 'money'); yc++; }); yc++; });
    var l = b.sheet('دفتر پیش‌بینی', [2, 12, 12, 16, 12, 12, 10, 12], opt); l.title('دفتر پیش‌بینی زنده', 'هر روز ثبت می‌شود؛ نتیجه پس از پایان افق');
    ['تاریخ', 'نماد', 'اقدام', 'احتمال', 'بازده مورد انتظار', 'افق', 'نتیجه'].forEach(function (t, i) { l.put(1 + i, 4, t, 'hdr'); });
    (D.log || []).forEach(function (r, i) { var y = 5 + i; l.put(1, y, r.date, 'wrap'); l.put(2, y, r.sym, 'wrap'); l.put(3, y, (KIND[r.kind] || [r.kind])[0], 'wrap'); l.put(4, y, r.prob, 'calc', 'pct'); l.put(5, y, r.exp, 'calc', 'pct'); l.put(6, y, r.horizon, 'calc'); l.put(7, y, r.outcome == null ? 'در انتظار' : r.outcome, typeof r.outcome === 'number' ? 'calc' : 'wrap', typeof r.outcome === 'number' ? 'pct' : null); });
    var n = b.sheet('بدون اقدام', [2, 12, 90], opt); n.title('نمادهای بدون اقدام امروز', 'دلیل هر نماد');
    n.put(1, 4, 'نماد', 'hdr'); n.put(2, 4, 'دلیل', 'hdr'); (D.noSig || []).forEach(function (r, i) { n.put(1, 5 + i, r.sym, 'wrap'); n.put(2, 5 + i, r.why, 'wrap'); });
  }

  Hub.actionDesk = { KEY: KEY, data: data, tab: tab, excel: excel };
})(typeof window !== 'undefined' ? window : globalThis);
