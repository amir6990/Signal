/* =====================================================================
 * PORTFOLIO — «سرمایه‌گذاری‌های من»: positions, guidance, risk, ledger and alert settings (2026-12-08).
 * Draws what core/portfolio.js (ledger), core/posreview.js (graded guidance) and core/palerts.js (alerts) compute; computes nothing itself.
 * Tabs of the tool «my-invest»: positions · ledger · alerts (market.js registers them). Also provides the Portfolio area of the shell.
 * Costs, fees and taxes are not considered anywhere (owner's decision).
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub; if (!root.document || !Hub || !Hub.util || !Hub.portfolio || !Hub.posreview) return;
  var U = Hub.util, h = U.h, PF = Hub.portfolio, PR = Hub.posreview, PA = Hub.palerts, UN = Hub.unified;
  function isF(x) { return typeof x === 'number' && isFinite(x); }
  var fa = function (x, d) { return isF(x) ? (+x).toLocaleString('fa-IR', { maximumFractionDigits: d == null ? 2 : d }) : '—'; };
  function px(x) { return isF(x) ? fa(x, x >= 1000 ? 0 : x >= 10 ? 2 : 4) : '—'; }
  function pc(x, d) { return isF(x) ? fa(x * 100, d == null ? 1 : d) + '٪' : '—'; }
  function when(at) { return at ? new Date(at).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'short', timeStyle: 'short' }) : '—'; }
  function chip(t, c) { return h('span', { class: 'sev ' + (c || 'sev-info'), 'data-notr': '1', text: t }); }
  function P(t, c) { return h('p', { class: c || 'small', 'data-notr': '1', text: t }); }
  function table(head, rows) { return h('div', { class: 'grid-wrap' }, [h('table', { class: 'grid aud se' }, [h('thead', null, [h('tr', null, head.map(function (t) { return h('th', { class: 'lbl', text: t }); }))]),
    h('tbody', null, rows.map(function (r) { return h('tr', null, r.map(function (c) { return h('td', { 'data-notr': '1' }, [c instanceof Node ? c : document.createTextNode(c == null ? '—' : String(c))]); })); }))])]); }
  function empty(t, w) { return h('div', { class: 'empty' }, [h('b', { text: t }), h('span', { text: w || '' })]); }
  var RECC = { BUY_ADD: 'sev-good', HOLD: 'sev-info', REDUCE: 'sev-warn', SELL: 'sev-crit', MONITOR: 'sev-warn' };
  var GRC = { A: 'sev-info', B: 'sev-good', C: 'sev-warn' };
  var DRAFT = {}, SEL = null;   /* typed, not yet saved values survive any redraw; only a successful save clears them */
  function num(id) { var v = U.parseNum(DRAFT[id] != null ? DRAFT[id] : (document.getElementById(id) || {}).value); return isFinite(v) ? v : NaN; }
  function keep(el) { el.value = DRAFT[el.id] || ''; el.addEventListener('input', function () { DRAFT[el.id] = el.value; }); return el; }
  function live(box, draw, key) { var iv = setInterval(function () { if (!document.body.contains(box)) { clearInterval(iv); return; } U.whenIdle(key, draw); }, 30000); }
  function field(id, label, ph, w, mode) { return h('label', { class: 'small', style: 'display:flex;flex-direction:column;gap:2px' }, [label, keep(h('input', { id: id, class: 'fld', placeholder: ph || '', style: 'width:' + (w || 120) + 'px', autocomplete: 'off', inputmode: mode || 'decimal' }))]); }

  /* ---------- tab 1 · positions and guidance ---------- */
  function positionsTab(ctx) {
    var box = h('div', { class: 'stack' });
    function form(say) {
      var all = UN.all().filter(function (x) { return x.tradable; }), dl = h('datalist', { id: 'mi-dl' }, all.slice(0, 3000).map(function (x) { return h('option', { value: x.sym, label: x.name }); }));
      var sym = keep(h('input', { id: 'mi-s', class: 'fld', list: 'mi-dl', placeholder: 'نماد', style: 'width:140px', autocomplete: 'off' })), jn = PF.jnow();
      function trade(side) { var s = String(DRAFT['mi-s'] != null ? DRAFT['mi-s'] : sym.value).trim(), v = UN.all().filter(function (x) { return x.sym === s || x.name === s; })[0], p = num('mi-p'), q = num('mi-q');
        if (!v) { say('نماد در سامانه پیدا نشد', true); return; } if (!(p > 0)) { say('قیمت لازم است', true); return; } if (side === 'sell' && !(q > 0)) { say('برای فروش، تعداد لازم است', true); return; }
        var Cn = Hub.central && Hub.central.get && Hub.central.get(), r = Cn && Cn.by ? Cn.by[v.key] : null, L = r && r.lv || {}, plan = null;
        if (side === 'buy' && !PF.latestPlan(v.sym)) plan = { stop: isF(L.stop) ? Math.round(L.stop) : null, tp1: L.tp && isF(L.tp[0]) ? Math.round(L.tp[0]) : null };   // first purchase: the central plan is the starting point (editable)
        var res = PF.addTrade({ sym: v.sym, key: v.key, side: side, qty: isFinite(q) && q > 0 ? q : null, px: p, date: String(DRAFT['mi-d'] || '').trim() || jn, plan: plan });
        if (!res.ok) { say(res.error, true); return; } DRAFT = {}; say(side === 'buy' ? 'خرید ثبت شد' : 'فروش ثبت شد', false); draw(); }
      return h('div', { class: 'row', style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end' }, [dl, h('label', { class: 'small', style: 'display:flex;flex-direction:column;gap:2px' }, ['نماد', sym]), field('mi-d', 'تاریخ (' + jn + ')', jn, 120, 'text'), field('mi-p', 'قیمت', '', 110), field('mi-q', 'تعداد', '', 90),
        h('button', { class: 'btn', type: 'button', text: 'ثبت موقعیت', onclick: function () { trade('buy'); } }), h('button', { class: 'btn ghost', type: 'button', text: 'ثبت فروش', onclick: function () { trade('sell'); } })]); }
    function detail(r, say) {
      var s = r.h, pl = s.plan || {}, set = function (id) { return (document.getElementById(id) || {}).value; };
      var f = function (id, label, val, w, mode) { var e = h('input', { id: id, class: 'fld', value: val == null ? '' : String(val), style: 'width:' + (w || 110) + 'px', inputmode: mode || 'decimal', autocomplete: 'off' }); return h('label', { class: 'small', style: 'display:flex;flex-direction:column;gap:2px' }, [label, e]); };
      var th = h('textarea', { id: 'pp-thesis', class: 'fld', rows: 3, style: 'width:100%', placeholder: 'چرا این دارایی را نگه می‌دارید؟ چه چیزی فرضیه را باطل می‌کند؟' }); th.value = pl.thesis || '';
      var part = h('input', { id: 'pp-partial', type: 'checkbox' }); part.checked = !!pl.partial;
      var save = h('button', { class: 'btn', type: 'button', text: 'ذخیرهٔ برنامهٔ موقعیت (نسخهٔ جدید)', onclick: function () { var cp = U.parseNum(set('pp-cap'));
        var ok = PF.setPlan(s.sym, { stop: set('pp-stop'), tp1: set('pp-tp1'), tp2: set('pp-tp2'), invalid: set('pp-inv'), cap: isFinite(cp) && cp > 0 ? cp / 100 : '', review: set('pp-rev'), horizon: set('pp-hz'), thesis: th.value, partial: part.checked });
        say(ok ? 'برنامهٔ موقعیت ذخیره شد' : 'ذخیره نشد؛ فهرست خطاها را ببینید', !ok); if (ok) draw(); } });
      var parts = [h('div', { class: 'row', style: 'display:flex;gap:8px;flex-wrap:wrap' }, [f('pp-stop', 'حد ضرر', pl.stop), f('pp-tp1', 'هدف ۱', pl.tp1), f('pp-tp2', 'هدف ۲', pl.tp2), f('pp-inv', 'سطح ابطال فرضیه', pl.invalid), f('pp-cap', 'سقف وزن (٪)', isF(pl.cap) ? pl.cap * 100 : '', 90), f('pp-rev', 'بازنگری بعدی', pl.review, 110, 'text'), f('pp-hz', 'افق', pl.horizon, 110, 'text'),
        h('label', { class: 'small', style: 'display:flex;gap:6px;align-items:center' }, [part, 'هدف ۱ گرفته شد'])]), h('label', { class: 'small' }, ['فرضیهٔ سرمایه‌گذاری فعلی', th]), save];
      if (s.unknown) parts.unshift(h('div', { class: 'row', style: 'display:flex;gap:8px;align-items:flex-end' }, [P('تعداد این موقعیت ثبت نشده است؛ تا ثبت تعداد، وزن و سود/زیان ریالی محاسبه نمی‌شود.', 'small warn-t'), f('pp-qty', 'تعداد', '', 100), h('button', { class: 'btn', type: 'button', text: 'ثبت تعداد', onclick: function () { var q = U.parseNum(set('pp-qty')), res = PF.addTrade({ sym: s.sym, side: 'qtyset', qty: q }); say(res.ok ? 'تعداد ثبت شد' : res.error, !res.ok); if (res.ok) draw(); } })]));
      var ev = (r.ev || []).concat(r.d && r.d.ev || []).filter(function (x, i, a) { return a.indexOf(x) === i; });
      var dif = (r.diff || []).filter(function (d) { return d.k !== 'px'; }).map(function (d) { return [d.label, d.from == null ? '—' : String(d.from), d.to == null ? '—' : String(d.to)]; });
      var pxd = (r.diff || []).filter(function (d) { return d.k === 'px'; })[0];
      var mylog = PR.log().filter(function (l) { return l.sym === s.sym; }).slice(0, 12).map(function (l) { return [when(l.at), l.from ? PR.REC[l.from] || l.from : 'ثبت اولیه', PR.REC[l.to] || l.to, l.grade, String(l.why && l.why[0] || '').slice(0, 140)]; });
      return ctx.panel('«' + s.sym + '» — برنامه، فرضیه و شواهد', parts.concat([
        ctx.panel('چرا این توصیه؟', [P((r.why || []).join(' ')), r.pending ? P('در انتظار تأیید: ' + PR.REC[r.pending] + ' (باید در دو وضعیت متفاوت داده تکرار شود؛ ' + fa(r.n, 0) + ' از ' + fa(PR.NEED, 0) + ')', 'small warn-t') : null, ev.length ? h('ul', { class: 'studio-l' }, ev.map(function (e) { return h('li', { 'data-notr': '1', text: '[' + e.g + '] ' + e.t }); })) : null].filter(Boolean)),
        ctx.panel('تغییر شواهد از زمان خرید تا امروز', [dif.length || pxd ? table(['شاخص', 'هنگام ثبت/اولین بررسی', 'اکنون'], dif.concat(pxd ? [['قیمت', px(pxd.from), px(pxd.to) + ' (' + pc(pxd.pct, 1) + ')']] : [])) : P('تغییری در شواهد ثبت نشده است.')]),
        ctx.panel('سابقهٔ تغییر توصیه برای این دارایی', [mylog.length ? table(['زمان', 'از', 'به', 'درجه', 'دلیل'], mylog) : P('هنوز تغییری ثبت نشده است.')])]));
    }
    function draw() {
      var R = PR.evaluateAll(), Hd = R.Hd, msg = h('span', { class: 'small', role: 'status', 'aria-live': 'polite' }), say = function (t, bad) { msg.textContent = t; msg.className = 'small ' + (bad ? 'crit-t' : 'good-t'); };
      var cash = keep(h('input', { id: 'pf-cash', class: 'fld', style: 'width:150px', inputmode: 'decimal', placeholder: 'نقد (ریال)' })); if (!DRAFT['pf-cash'] && isF(Hd.cash)) cash.value = String(Hd.cash);
      var cap = keep(h('input', { id: 'pf-cap', class: 'fld', style: 'width:90px', inputmode: 'decimal', placeholder: 'سقف وزن ٪' })); if (!DRAFT['pf-cap'] && isF(Hd.cap)) cap.value = String(Hd.cap * 100);
      var kpi = h('div', { class: 'row', style: 'display:flex;gap:18px;flex-wrap:wrap' }, [['ارزش دارایی‌ها (ریال)', px(Hd.value)], ['نقد', px(Hd.cash)], ['سود/زیان تحقق‌نیافته', px(Hd.unrealized)], ['سود/زیان تحقق‌یافته', px(Hd.realized)], ['تعداد موقعیت', fa(R.rows.length, 0)]].map(function (k) { return h('div', null, [h('small', { text: k[0] }), h('b', { 'data-notr': '1', style: 'display:block', text: k[1] })]); }));
      var rows = R.rows.map(function (r, i) { var s = r.h, pl = s.plan || {}, sel = SEL === s.sym;
        return [h('a', { href: '#my-invest', 'data-notr': '1', text: (sel ? '▾ ' : '▸ ') + s.sym, onclick: function (e) { e.preventDefault(); SEL = sel ? null : s.sym; draw(); } }), s.unknown ? 'نامعلوم' : px(s.qty), px(s.avg), px(s.px), px(s.value), pc(s.weight, 1), isF(s.unreal) ? px(s.unreal) + ' (' + pc(s.unrealPct, 1) + ')' : pc(s.unrealPct, 1), px(s.realized), px(pl.stop), px(pl.tp1),
          h('span', null, [chip(PR.REC[r.rec] || r.rec, RECC[r.rec]), document.createTextNode(' '), chip('درجه ' + r.grade, GRC[r.grade])]), h('span', { class: 'small', style: 'display:block;min-width:220px', text: String((r.why || [])[0] || '').slice(0, 150) })]; });
      var det = R.rows.filter(function (r) { return r.h.sym === SEL; })[0];
      var kids = [ctx.panel('وضع سبد', [kpi, h('div', { class: 'row', style: 'display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap' }, [cash, h('button', { class: 'btn ghost', type: 'button', text: 'ثبت نقد', onclick: function () { var v = num('pf-cash'); say(PF.setCash(isFinite(v) ? v : '') ? 'نقد ذخیره شد' : 'مقدار نقد نامعتبر است', false); delete DRAFT['pf-cash']; draw(); } }), cap,
        h('button', { class: 'btn ghost', type: 'button', text: 'ثبت سقف وزن هر موقعیت', onclick: function () { var v = num('pf-cap'); var ok = PF.setCap(isFinite(v) && v > 0 ? v / 100 : null); say(ok ? 'سقف ذخیره شد' : 'سقف باید بین ۰ و ۱۰۰ باشد', !ok); delete DRAFT['pf-cap']; draw(); } })]),
        P('وزن = ارزش موقعیت ÷ (ارزش همهٔ موقعیت‌ها + نقد). هزینه، کارمزد و مالیات در هیچ محاسبه‌ای لحاظ نمی‌شود. روش بهای تمام‌شده: میانگین موزون.'),
        P('صداقت: هنوز هیچ مدل معاملاتی به‌طور کامل تأیید نشده؛ پس «خرید/افزودن» نادر است و بیشتر توصیه‌ها «نگهداری» یا «پایش» خواهند بود. درجهٔ A یعنی قاعدهٔ شخصی خودتان (حد ضرر، هدف…)، B مدل تأییدشده، C شواهد تأییدنشده که فقط به «پایش» می‌انجامد.', 'small warn-t'),
        Hd.migrated && Hd.migrated.n ? P('فهرست قبلی موقعیت‌ها (' + fa(Hd.migrated.n, 0) + ' مورد) بدون حذف به دفتر معاملات منتقل شد' + (Hd.migrated.verified ? ' و صحت آن بازخوانی و تأیید شد.' : '؛ هنوز تأیید نشده است و فهرست قدیمی دست‌نخورده مانده.'), 'small') : null].filter(Boolean)),
        ctx.panel('ثبت معامله', [P('خرید اول، حد ضرر و هدف را از تصمیم مرکزی می‌گیرد (قابل ویرایش). فروش، سود/زیان تحقق‌یافته را حساب می‌کند و سابقه هرگز پاک نمی‌شود.'), form(say), msg]),
        ctx.panel('موقعیت‌های من (روی نماد بزنید: برنامه، فرضیه و شواهد)', [rows.length ? table(['نماد', 'تعداد', 'میانگین خرید', 'قیمت فعلی', 'ارزش', 'وزن', 'سود/زیان تحقق‌نیافته', 'تحقق‌یافته', 'حد ضرر', 'هدف ۱', 'توصیه و درجهٔ شواهد', 'دلیل'], rows) : empty('موقعیتی ثبت نشده', 'نماد، تاریخ، قیمت و تعداد را وارد کنید. موقعیت‌ها تنها در دفتر معاملات نگه‌داری می‌شوند.')]),
        det ? detail(det, say) : null, riskPanel(), logPanel(), recordPanel()].filter(Boolean);
      box.replaceChildren.apply(box, kids);
    }
    function recordPanel() {
      var C = Hub.scorecard && Hub.scorecard.calls ? Hub.scorecard.calls() : null; if (!C) return null;
      var f1 = function (x) { return isF(x) ? fa(x * 100, 0) + '٪' : '—'; }, rows = C.groups.filter(function (g) { return g.h === 'all' || g.n; }).map(function (g) { return [g.callFa, g.grade === 'B' ? 'B (تأییدشده)' : 'C (فقط دید موتور)', g.hFa, fa(g.n, 0), g.n ? f1(g.hit) : '—', g.n && g.ci ? f1(g.ci[0]) + ' تا ' + f1(g.ci[1]) : '—', f1(g.base), g.n ? fa(g.avg * 100, 1) + '٪' : '—', g.verdict]; });
      return ctx.panel('کارنامهٔ توصیه‌ها: چه شد؟ (خودکار)', [P('هر بار که موتور مرکزی دید «صعودی» (توصیهٔ نگه‌داری/افزایش) یا «نزولی» (فروش/کاهش) می‌دهد ثبت می‌شود و پس از گذشت افق (۱۰، ۴۰ یا ۱۲۰ جلسه) با قیمت واقعی سنجیده می‌شود. نیازی به ورود دستی یا داشتن موقعیت نیست؛ هزینه‌ها لحاظ نمی‌شود.'),
        P('ثبت‌شده: ' + fa(C.rows, 0) + ' · سنجیده‌شده: ' + fa(C.scored, 0) + ' · در انتظار پایان افق: ' + fa(C.pending, 0) + ' · نرخ پایهٔ صعود قیمت در همهٔ موارد سنجیده‌شده: ' + f1(C.base) + (C.at ? ' · آخرین به‌روزرسانی: ' + when(C.at) : '')),
        rows.length ? table(['توصیه', 'درجهٔ شواهد', 'افق', 'تعداد', 'درست', 'بازهٔ ۹۵٪', 'نرخ پایه', 'میانگین بازده', 'نتیجه'], rows) : P('هنوز مورد سنجیده‌شده‌ای نیست.'),
        P('صداقت: «درست» یعنی بازده افق در جهت توصیه بود. در بازار صعودی، توصیهٔ «نگه‌داری» به‌طور اتفاقی هم درست درمی‌آید؛ پس با نرخ پایه مقایسه کنید. نمونه‌های درجهٔ B (دروازهٔ اعتبار) فعلاً بسیار کم‌اند و هیچ نتیجه‌ای از درجهٔ C دستور معامله نیست.', 'small warn-t')]); }
    function riskPanel() {
      var out = h('div', { class: 'stack' }); function show() { var k, rk; try { rk = PF.riskNow(); } catch (e) { out.replaceChildren(P('محاسبهٔ ریسک ممکن نشد: ' + e.message, 'small crit-t')); return; }
        if (!rk.n) { out.replaceChildren(P('موقعیتی با تعداد و قیمت معلوم نیست.')); return; }
        var cls = Object.keys(rk.byClass).map(function (c) { return [c, pc(rk.byClass[c], 1)]; });
        out.replaceChildren(table(['شاخص', 'مقدار'], [['بزرگ‌ترین موقعیت', pc(rk.top1, 1)], ['سه موقعیت برتر', pc(rk.top3, 1)], ['شاخص تمرکز (HHI)', fa(rk.hhi, 3)], ['ریسک تا حد ضرر (heat)', pc(rk.heat, 2) + ' — ' + px(rk.atRisk) + ' ریال'], ['موقعیت‌های بدون حد ضرر', rk.noStop.join('، ') || 'ندارد'],
          ['VaR تاریخی ۹۵٪ / ۹۹٪ (یک روز)', rk.var95 != null ? px(rk.var95) + ' / ' + px(rk.var99) : 'سابقهٔ کافی نیست'], ['ES ۹۵٪', rk.es95 != null ? px(rk.es95) : '—'], ['حداکثر افت مسیر سبد (تعداد فعلی)', rk.maxDD != null ? pc(rk.maxDD, 1) : '—'], ['بیشترین همبستگی دو موقعیت', rk.corrPairs && rk.corrPairs.length ? rk.corrPairs[0].a + '–' + rk.corrPairs[0].b + ': ' + fa(rk.corrPairs[0].r, 2) : '—']].concat(cls.map(function (c) { return ['سهم ' + c[0], c[1]]; }))),
          P(rk.sessions ? 'بر پایهٔ ' + fa(rk.sessions, 0) + ' جلسهٔ مشترک.' : 'سابقهٔ قیمت مشترک کافی نیست؛ فقط تمرکز و ریسک تا حد ضرر نمایش داده شد.')); }
      return ctx.panel('ریسک سبد واقعی شما', [h('button', { class: 'btn ghost', type: 'button', text: 'محاسبهٔ ریسک سبد (VaR، همبستگی، تمرکز)', onclick: show }), out]); }
    function logPanel() { var lg = PR.log().slice(0, 40).map(function (l) { return [when(l.at), l.sym, l.from ? PR.REC[l.from] || l.from : 'ثبت اولیه', PR.REC[l.to] || l.to, l.grade, String(l.why && l.why[0] || '').slice(0, 160)]; });
      return ctx.panel('سابقهٔ تغییر توصیه‌ها', [lg.length ? table(['زمان', 'نماد', 'از', 'به', 'درجه', 'دلیل'], lg) : P('هنوز تغییری ثبت نشده است.')]); }
    draw(); live(box, draw, 'portfolio-ui');
    if (!PF.isReady()) { var rd = function () { document.removeEventListener('hub:portfolio-ready', rd); if (document.body.contains(box)) U.whenIdle('portfolio-ui', draw); }; document.addEventListener('hub:portfolio-ready', rd); }
    return box;
  }

  /* ---------- tab 2 · the ledger (append-only) ---------- */
  function ledgerTab(ctx) {
    var Pn = PF.state(), cp = PF.compute(Pn.trades), SD = { buy: 'خرید', sell: 'فروش', qtyset: 'ثبت تعداد' };
    var tr = Pn.trades.slice().sort(function (a, b) { return b.at - a.at; }).map(function (t) { return [t.date || when(t.at), t.sym, SD[t.side] || t.side, t.qty == null ? '—' : px(t.qty), t.px == null ? '—' : px(t.px), t.src === 'migration' ? 'انتقال از فهرست قبلی' : (t.note || '')]; });
    var cl = cp.filter(function (s) { return !s.open && s.n; }).map(function (s) { return [s.sym, px(s.realized), fa(s.sold, 0)]; });
    return ctx.group([ctx.panel('دفتر معاملات (فقط افزوده می‌شود)', [P('هر خرید و فروش یک ردیف دائمی است؛ اشتباه با ثبت معامله‌ٔ اصلاحی جبران می‌شود، نه با ویرایش. موقعیت‌ها، میانگین خرید و سود/زیان تحقق‌یافته از همین ردیف‌ها محاسبه می‌شوند.'), tr.length ? table(['تاریخ', 'نماد', 'نوع', 'تعداد', 'قیمت', 'یادداشت'], tr) : empty('هنوز معامله‌ای ثبت نشده')]),
      ctx.panel('موقعیت‌های بسته‌شده و سود/زیان تحقق‌یافته', [cl.length ? table(['نماد', 'سود/زیان تحقق‌یافته (ریال)', 'مجموع فروش'], cl) : P('موقعیت بسته‌شده‌ای نیست.')]),
      ctx.panel('نسخهٔ قدیمی فهرست (برای اطمینان از انتقال)', [P(Pn.legacy ? fa(Pn.legacy.length, 0) + ' ردیف از فهرست قبلی در کنار دفتر نگه‌داری شده است.' : 'فهرست قبلی خالی بود.')])]);
  }

  /* ---------- tab 3 · alerts: settings, log, Telegram hand-over ---------- */
  function alertsTab(ctx) {
    var box = h('div', { class: 'stack' });
    function draw() {
      var S = PA.state(), set = S.set, say = h('span', { class: 'small', role: 'status', 'aria-live': 'polite' }), tell = function (t, bad) { say.textContent = t; say.className = 'small ' + (bad ? 'crit-t' : 'good-t'); };
      var chk = function (label, val, on) { var c = h('input', { type: 'checkbox' }); c.checked = !!val; c.addEventListener('change', function () { on(c.checked); }); return h('label', { class: 'small', style: 'display:flex;gap:6px;align-items:center' }, [c, label]); };
      var nin = function (label, val, on, w) { var e = h('input', { class: 'fld', value: String(val), style: 'width:' + (w || 70) + 'px', inputmode: 'numeric' }); e.addEventListener('change', function () { var v = U.parseNum(e.value); if (isFinite(v)) on(v); }); return h('label', { class: 'small', style: 'display:flex;flex-direction:column;gap:2px' }, [label, e]); };
      var T = Object.keys(PA.TYPES).map(function (k) { var t = PA.TYPES[k]; return h('div', { class: 'row', style: 'display:flex;gap:8px;align-items:center' }, [chip(t.pri === 1 ? 'P1' : t.pri === 2 ? 'P2' : 'P3', t.pri === 1 ? 'sev-crit' : t.pri === 2 ? 'sev-warn' : 'sev-info'), chk(t.fa, set.types[k] !== false, function (v) { var o = {}; o[k] = v; PA.setSet({ types: o }); })]); });
      var chanBox = h('div', { class: 'stack', role: 'status', 'aria-live': 'polite' });
      function drawChan() { var c = PA.channel(), f = c.f, say = function (t) { return P(t); }, rows = [];
        var head = c.state === 'ready' ? 'تلگرام آماده است و هشدارها می‌رسند.' : !c.loaded ? 'در حال خواندن وضعیت…' : c.state === 'none' ? 'تلگرام راه‌اندازی نشده است.' : c.state === 'stale' ? 'تلگرام تنظیم شده ولی ربات اخیراً اجرا نشده.' : 'راه‌اندازی تلگرام ناقص است.';
        rows.push(h('div', { class: 'row', style: 'display:flex;gap:8px;align-items:center' }, [chip(c.state === 'ready' ? 'آماده' : 'نیاز به اقدام', c.state === 'ready' ? 'sev-info' : 'sev-crit'), h('b', { 'data-notr': '1', text: head })]));
        c.problems.forEach(function (t) { rows.push(P('• ' + t, 'small crit-t')); });
        if (f) { rows.push(P('ارسال‌شده ۲۴ ساعت: ' + fa(f.sent24h, 0) + ' · تأییدشده: ' + fa(f.acked24h, 0) + ' — ۷ روز: ' + fa(f.sent7d, 0) + ' ارسال، ' + fa(f.acked7d, 0) + ' تأیید' + (f.lastSentAt ? ' · آخرین ارسال: ' + when(f.lastSentAt) : ' · هنوز هشداری ارسال نشده')));
          if ((f.recent || []).length) rows.push(table(['زمان ارسال', 'نوع', 'اولویت', 'تأیید دریافت'], f.recent.slice(0, 15).map(function (e) { return [when(e.sentAt), e.type, e.kind, e.ackAt ? when(e.ackAt) : (e.kind === 'P1' || e.kind === 'P2' || e.kind === 'digest') ? 'تأیید نشده' : '—']; })));
          rows.push(P('«ارسال‌شده» یعنی تلگرام پیام را پذیرفته. «تأییدشده» فقط وقتی ثبت می‌شود که زیر پیام دکمهٔ «✓ دریافت شد» را بزنید؛ هشدار مهم بدون تأیید پس از ۳ ساعت (P1) یا ۱۲ ساعت (P2) «از دست رفته» حساب می‌شود.')); }
        var rf = h('button', { class: 'btn', type: 'button', text: 'خواندن دوبارهٔ وضعیت', onclick: function () { PA.loadChannel(true).then(drawChan); } }); rows.push(rf); chanBox.replaceChildren.apply(chanBox, rows); }
      drawChan(); PA.loadChannel(false).then(drawChan);
      var lg = PA.log().slice(0, 60).map(function (e) { return [when(e.at), e.type === 'digest' ? '—' : 'P' + e.pri, e.title ? (e.title.fa || e.title.en) : e.type, e.how === 'now' ? 'فوری' : 'خلاصهٔ روزانه', e.type === 'digest' ? fa(e.items, 0) + ' مورد' : String(e.body && e.body.fa || '').slice(0, 120)]; });
      box.replaceChildren(
        ctx.panel('تنظیم هشدارها', [h('div', { class: 'row', style: 'display:flex;gap:18px;flex-wrap:wrap;align-items:flex-end' }, [chk('هشدارها روشن', set.on, function (v) { PA.setSet({ on: v }); }), chk('اعلان در برنامه', set.app, function (v) { PA.setSet({ app: v }); }), chk('اعلان سیستم‌عامل (وقتی برنامه باز است)', set.sys, function (v) { PA.setSet({ sys: v }); if (v && root.Notification && Notification.permission === 'default') Notification.requestPermission(); }), chk('ارسال به تلگرام', set.telegram, function (v) { PA.setSet({ telegram: v }); }),
          nin('سقف هشدار مهم (P2) در روز', set.p2cap, function (v) { PA.setSet({ p2cap: Math.max(0, Math.min(50, v)) }); }), nin('ساعت سکوت از', set.quietFrom, function (v) { PA.setSet({ quietFrom: v }); }), nin('تا', set.quietTo, function (v) { PA.setSet({ quietTo: v }); }), nin('ساعت خلاصهٔ روزانه (تهران)', set.digestHour, function (v) { PA.setSet({ digestHour: v }); }), nin('دقیقه', set.digestMin, function (v) { PA.setSet({ digestMin: v }); }), nin('فاصلهٔ تکرار هشدار یکسان (ساعت)', set.cooldownH, function (v) { PA.setSet({ cooldownH: v }); }, 90)]),
          P('P1 همیشه فوری است (حتی در ساعت سکوت): حد ضرر، سطح ابطال، فروش مدل تأییدشده، داده کهنهٔ دارایی شما، خطای ذخیره. P2 در روز، تا سقف بالا و خارج از ساعت سکوت فوری است و بقیه به خلاصهٔ روزانه می‌رود. P3 فقط در خلاصهٔ روزانه است. هیچ هشداری برای حرکت قیمت به‌تنهایی صادر نمی‌شود.'), ctx.panel('نوع هشدارها', T)]),
        ctx.panel('وضعیت واقعی تلگرام (ارسال و تأیید دریافت)', [chanBox]),
        ctx.panel('تلگرام: سیگنال‌ها وقتی برنامه بسته است', [P('ربات تلگرام سیگنال‌های خود Finance Hub را می‌فرستد: سیگنال جدید، تغییر یا ابطال سیگنال و برنامهٔ معامله، رسیدن به حد ضرر یا هدف، و هر روز ساعت ۱۳:۳۰ (تهران) یک خلاصه. چیزی از سبد شما به ربات داده نمی‌شود. حد ضرر و هشدارهای سبد شما فقط داخل همین برنامه کار می‌کنند.'),
          P('اولویت: شکست حد ضرر یا سطح ابطال همیشه فوری است؛ سیگنال جدید و تغییرها در روز فوری هستند و در ساعت سکوت (۲۳ تا ۷) به خلاصهٔ روزانه می‌روند؛ بقیه فقط در خلاصه. هر پیام دکمهٔ «✓ دریافت شد» دارد. محدودیت صادقانه: GitHub اجرای ربات را بارها رد می‌کند؛ ربات پس از هر به‌روزرسانی داده نیز اجرا می‌شود، ولی پیام ممکن است ساعت‌ها دیر برسد.', 'small warn-t')]),
        ctx.panel('هشدارهای اخیر', [lg.length ? table(['زمان', 'اولویت', 'عنوان', 'نحوهٔ ارسال', 'شرح'], lg) : P('هنوز هشداری ثبت نشده است.')]));
    }
    draw(); return box;
  }

  PF.ui = { positions: positionsTab, ledger: ledgerTab, alerts: alertsTab };
  Hub.portfolioUI = PF.ui;

  /* the Portfolio area of the shell (Hub.area.provide) and the Overview's «What matters now» */
  function provide() {
    var prov = { area: 'portfolio', id: 'portfolio-main', title: { en: 'Positions and guidance', fa: 'موقعیت‌ها و توصیه‌ها' }, order: 10, attention: function () { try { return PA.attention(); } catch (e) { return []; } },
      render: function (el) { var R = PR.last() || PR.evaluateAll(), rows = R.rows.map(function (r) { return [r.h.sym, px(r.h.px), pc(r.h.weight, 1), isF(r.h.unreal) ? px(r.h.unreal) + ' (' + pc(r.h.unrealPct, 1) + ')' : pc(r.h.unrealPct, 1), chip(PR.REC[r.rec], RECC[r.rec]), 'درجه ' + r.grade]; });
        el.appendChild(rows.length ? table(['نماد', 'قیمت', 'وزن', 'سود/زیان', 'توصیه', 'شواهد'], rows) : empty('موقعیتی ثبت نشده', 'از «موقعیت‌های من» ثبت کنید.')); return function () { /* nothing to dispose */ }; } };
    if (Hub.area && Hub.area.provide) Hub.area.provide('portfolio', prov); else Hub.portfolio.area = prov;
  }
  provide();
})(window);
