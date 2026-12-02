/* =====================================================================
 * MARKET INTELLIGENCE — directive 39.  Four tools over ONE layer (Hub.unified):
 *   market-dash    «داشبورد هوش بازار و فرصت‌های معاملاتی»: the first page — market overview, valid opportunities, forecasts, assets near an
 *                  opportunity, model status, alerts. Result first, then reason, then technical detail.
 *   opportunities  «فرصت‌های معاملاتی یکپارچه»: every opportunity of every market in one standard row, with filters.
 *   asset          «تحلیل دارایی»: one page per asset — status, forecast, opportunity, reason, model validity, chart, history.
 *   model-center   «مرکز مدل‌ها»: level 1 final result, level 2 comparison, level 3 specialist lab (links to the lab tools).
 * Nothing here computes a signal or a forecast: it reads Hub.unified, which reads the central record and the frozen forecasts.
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub; if (!root.document || !Hub || !Hub.toolkit || !Hub.unified) return;
  var U = Hub.util, h = U.h, UN = Hub.unified, C = Hub.central, TE = Hub.tradeEngine;
  function isF(x) { return typeof x === 'number' && isFinite(x); }
  var fa = TE && TE.fa ? TE.fa : function (x, d) { return isF(x) ? (+x).toLocaleString('fa-IR', { maximumFractionDigits: d == null ? 2 : d }) : '—'; };
  function px(x) { return isF(x) ? fa(x, x >= 1000 ? 0 : x >= 10 ? 2 : 4) : '—'; }
  function pc(x, d) { return isF(x) ? fa(x * 100, d == null ? 0 : d) + '٪' : '—'; }
  function sh(d) { if (!d) return '—'; if (TE && TE.shamsi) try { return TE.shamsi(d); } catch (e) { /* fall through */ } var s = String(d); return s.slice(0, 4) + '/' + s.slice(4, 6) + '/' + s.slice(6, 8); }
  function when(at) { return at ? new Date(at).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'short', timeStyle: 'short' }) : '—'; }
  function chip(t, c) { return h('span', { class: 'sev ' + (c || 'sev-info'), 'data-notr': '1', text: t }); }
  function P(t, c) { return h('p', { class: c || 'small', 'data-notr': '1', text: t }); }
  // trust states: colour never implies a direction — green = validated, amber = not proven / not current, grey = nothing valid
  var TRUST = { approved: ['تأییدشده', 'sev-good'], trial: ['آزمایشی', 'sev-warn'], none: ['مدل معتبر ندارد', 'sev-info'], stale: ['منقضی', 'sev-warn'], nodata: ['داده ناکافی', 'sev-info'] };
  function trust(m, v) { if (m && m.tier) { var T4 = { 1: 'sev-good', 2: 'sev-warn', 3: 'sev-warn', 4: 'sev-info' }, lab = UN.TIERSH[m.tier]; if (m.tier === 4 && v && v.cov && m.state === 'nodata') lab = COVSH[v.cov.code] || lab; var c = chip(lab, T4[m.tier]); if (m.why) c.title = m.tier === 4 && v && v.cov && m.state === 'nodata' ? v.cov.fa : m.why; return c; } var s = TRUST[m && m.state] || TRUST.none; return chip(s[0], s[1]); }
  var COVSH = { short: 'تاریخچه کوتاه', pending: 'در انتظار انتشار مدل', notmodelled: 'بدون مدل', ref: 'مرجع تحلیلی', unknown: 'بدون سابقه' };
  var OPPC = { confirmed: 'sev-good', progress: 'sev-good', pre: 'sev-warn', watch: 'sev-info', ended: 'sev-info', none: 'sev-info' };
  var DIRFA = { up: 'صعودی', down: 'نزولی', flat: 'خنثی' };
  function dirTxt(f) { return !f || !f.dir ? '—' : DIRFA[f.dir] + (f.st === 'approved' ? '' : ' (آزمایشی)') + (f.state !== 'current' ? ' — ' + (f.state === 'expired' ? 'منقضی' : 'قدیمی') : ''); }
  function table(head, rows, onRow) { return h('div', { class: 'grid-wrap' }, [h('table', { class: 'grid aud se' }, [h('thead', null, [h('tr', null, head.map(function (t) { return h('th', { class: 'lbl', text: t }); }))]),
    h('tbody', null, rows.map(function (r, i) { return h('tr', onRow ? { style: 'cursor:pointer', onclick: function () { onRow(i); } } : null, r.map(function (c) { return h('td', { 'data-notr': '1' }, [c instanceof Node ? c : document.createTextNode(c == null ? '—' : String(c))]); })); }))])]); }
  function sel(S, k, lab, opts, ctx) { var s = h('select', { class: 'f-sel', 'aria-label': lab }, opts.map(function (o) { return h('option', { value: o[0], text: o[1] }); })); s.value = S[k] != null && opts.some(function (o) { return o[0] === String(S[k]); }) ? String(S[k]) : opts[0][0];
    s.addEventListener('change', function () { S[k] = s.value; ctx.rerender(); }); return h('label', { class: 'small', 'data-notr': '1' }, [document.createTextNode(lab + ' '), s]); }

  /* ---------- navigation to one asset (the asset page keeps its pick in its own store) ---------- */
  var AKEY = 'hub.assetUI.v1';
  function openAsset(key) {
    try { var S = U.store.get(AKEY, null) || { version: 1, tool: 'asset' }; S.pick = key; U.store.set(AKEY, S); } catch (e) { /* ignore */ }
    var go = function () { var base = root.HUB_APP || (root.HUB_MODULE === 'desk') ? '' : 'desk.html'; location.href = base + '#asset'; if (!base) try { root.dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { /* ignore */ } };
    var p = U.store && U.store.flush ? U.store.flush() : null; if (p && p.then) p.then(go, go); else go();
  }
  function aLink(v, ctx) { return h('a', { href: '#asset', 'data-notr': '1', text: v.sym, onclick: function (e) { e.preventDefault(); openAsset(v.key); } }); }
  function search(ctx) {
    var list = h('datalist', { id: 'mk-assets' }, UN.all().filter(function (v) { return v.sym; }).slice(0, 2500).map(function (v) { return h('option', { value: v.sym + ' · ' + (UN.MKFA[v.market] || '') }); }));
    var inp = h('input', { class: 'f-text', type: 'search', list: 'mk-assets', placeholder: 'جست‌وجوی نماد یا دارایی…', 'aria-label': 'جست‌وجوی دارایی' });
    inp.addEventListener('change', function () { var t = inp.value.split(' · ')[0].trim(), v = UN.all().filter(function (x) { return x.sym === t; })[0]; if (v) openAsset(v.key); });
    return h('div', { class: 'row-ctl', style: 'gap:.5rem' }, [inp, list]);
  }

  /* ---------- global data-state line: honest, plain, with the cause and the action ---------- */
  var LIVEFA = { Live: 'زنده', Delayed: 'تأخیردار', Stale: 'کهنه', Offline: 'قطع', Closed: 'بازار بسته (آخرین معامله)', Estimated: 'تخمینی' }, BASISFA = { last: 'آخرین معامله', mid: 'میانگین بهترین خرید و فروش', close: 'قیمت پایانی' };
  function liveRows(v) {
    var L = v.live, S = Hub.live && Hub.live.status ? Hub.live.status() : null;
    if (!L) return [['قیمت زنده', S && S.connected ? 'برای این دارایی منبع زنده ندارد (فقط آخرین انتشار)' : 'جمع‌آوری‌کنندهٔ داده زنده وصل نیست؛ قیمت بالا از آخرین انتشار است']];
    return [['قیمت زنده', px(L.px) + ' · ' + (BASISFA[L.basis] || L.basis || '')], ['وضعیت داده', (LIVEFA[L.status] || L.status) + ' · منبع ' + L.source + (L.conflict ? ' · ⚠ اختلاف با ' + L.conflict.source : '')],
      ['زمان آخرین معامله', when(L.ts) + (L.tsApprox ? ' (زمان دریافت؛ منبع زمان معامله نمی‌دهد)' : '')], ['زمان دریافت', when(L.recv)], ['تأخیر', L.delay == null ? 'نامشخص' : fa(Math.round(L.delay / 1000), 0) + ' ثانیه'], ['کیفیت داده', fa(Math.round((L.quality || 0) * 100), 0) + '٪']].concat(L.block ? [['⛔ توقف سیگنال', L.block + ' — فرصت جدید از این دارایی صادر نمی‌شود']] : []);
  }
  function liveLine() { var S = Hub.live && Hub.live.status ? Hub.live.status() : null; if (!S) return ''; if (!S.connected) return ' · داده زنده: وصل نیست'; var m = Hub.live.summary(), b = m.by; return ' · داده زنده: ' + fa(b.Live || 0, 0) + ' زنده، ' + fa(b.Delayed || 0, 0) + ' تأخیردار، ' + fa(b.Closed || 0, 0) + ' بازار بسته، ' + fa((b.Stale || 0) + (b.Offline || 0), 0) + ' کهنه/قطع'; }
  function freshness() {
    var Cc = C.get(), all = UN.all(), n = all.length, st = {}; all.forEach(function (v) { st[v.status.code] = (st[v.status.code] || 0) + 1; });
    var stale = st.stale || 0, tr = all.filter(function (v) { return v.tradable; }).length, at = Cc && Cc.at;
    if (!Cc) return { tone: 'sev-warn', fa: 'هنوز تحلیلی روی این دستگاه نیست', cause: 'موتور تصمیم مرکزی هنوز اجرا نشده یا داده‌ها همگام نشده‌اند.', action: 'در «مدیریت داده» یک بار «به‌روزرسانی همه» را بزنید.', at: null };
    if (stale > tr * 0.3) return { tone: 'sev-warn', fa: 'اطلاعات بازار به‌روز نیست', cause: 'برای ' + fa(stale, 0) + ' دارایی از ' + fa(tr, 0) + ' دارایی، آخرین داده کهنه است؛ با داده کهنه فرصت معاملاتی صادر نمی‌شود.', action: 'به‌روزرسانی داده در «مدیریت داده».', at: at };
    return { tone: 'sev-good', fa: 'اطلاعات به‌روز است', cause: fa(tr, 0) + ' دارایی تحلیل‌پذیر در آخرین اجرا بررسی شد.' + liveLine(), action: '', at: at };
  }
  function fresh(ctx) { var f = freshness(); return h('div', { class: 'panel', style: 'display:flex;gap:.6rem;align-items:center;flex-wrap:wrap' }, [chip(f.fa, f.tone), P(f.cause + (f.action ? ' اقدام: ' + f.action : ''), 'small'), P('آخرین پردازش: ' + when(f.at), 'small muted')]); }

  /* ---------- the standard opportunity row ---------- */
  var OPHEAD = ['دارایی', 'قیمت', 'اقدام', 'محدودهٔ ورود', 'حد ضرر', 'هدف اول', 'اهداف بعدی', 'سود به ریسک', 'افق', 'اطمینان', 'وضعیت', 'دلیل اصلی', 'ابطال'];
  function oppRow(v, ctx) { var o = v.opp, z = o.buy;
    return [aLink(v, ctx), px(o.px), o.a9Fa + (o.side === 'sell' ? ' (خروج)' : ''), z ? px(z[0]) + ' – ' + px(z[1]) : '—', px(o.stop), px(o.tp[0]), o.tp.length > 1 ? o.tp.slice(1).map(px).join(' · ') : '—', isF(o.rr) ? fa(o.rr, 1) : '—',
      o.hzc === 'S' ? 'کوتاه‌مدت' : o.hzc === 'L' ? 'بلندمدت' : 'میان‌مدت', o.conf != null ? (isF(o.conf) && o.conf <= 1 ? pc(o.conf) : fa(o.conf, 0)) : '—', chip(o.statusFa, OPPC[o.stage]), String(o.why || '').slice(0, 140), isF(o.inv) ? 'زیر/بالای ' + px(o.inv) : '—']; }

  /* ================= 1 · the dashboard ================= */
  function dash(ctx) {
    
    var ov = UN.overview(), opps = UN.opps(), near = UN.near(), ms = UN.modelSummary(), al = UN.alerts(), all = UN.all();
    var secs = [];
    secs.push(search(ctx), fresh(ctx));
    // 1 market overview
    secs.push(ctx.panel('۱ · نمای کلی بازارها', [table(['بازار', 'دارایی', 'پیش‌بینی غالب (۲۰ جلسه)', 'فرصت معتبر', 'بدون پیش‌بینی جاری', 'آخرین داده'],
      ov.map(function (g) { return [g.fa, fa(g.n, 0), g.dom ? DIRFA[g.dom] + ' (' + fa(g.up, 0) + ' صعودی · ' + fa(g.down, 0) + ' نزولی · ' + fa(g.flat, 0) + ' خنثی)' : 'پیش‌بینی جاری ندارد', fa(g.nOpp, 0), fa(g.nofc, 0), g.last ? sh(g.last) : '—']; })),
      P('«پیش‌بینی غالب» جهت بیشتر دارایی‌های آن بازار است و دستور معامله نیست. پیش‌بینی منقضی‌شده جاری حساب نمی‌شود.', 'small muted')]));
    // 2 valid opportunities
    var top = opps.slice(0, 10), none;
    if (!top.length) { var f = freshness(); none = [P('در حال حاضر فرصت معاملاتی معتبری وجود ندارد.', 'h5'), P('علت: ' + (f.tone === 'sev-warn' ? f.cause : 'هیچ دارایی همزمان شرایط ورود، حد ضرر و نسبت سود به ریسک را ندارد؛ سیگنال ساختگی تولید نمی‌شود.') + (f.action ? ' اقدام: ' + f.action : ''))]; }
    secs.push(ctx.panel('۲ · برترین فرصت‌های معاملاتی (فقط معتبرها)', top.length ? [table(OPHEAD, top.map(function (v) { return oppRow(v, ctx); })), P('نمایش ' + fa(top.length, 0) + ' از ' + fa(opps.length, 0) + ' · همهٔ فیلترها در «فرصت‌های معاملاتی».', 'small muted')] : none));
    // 3 important forecasts (current, approved model, strongest edge) — with horizon and uncertainty
    var fcs = []; all.forEach(function (v) { if (v.model.M.state === 'approved' && v.fc.M && v.fc.M.state === 'current' && v.fc.M.dir && v.fc.M.dir !== 'flat') fcs.push(v); });
    fcs.sort(function (a, b) { return Math.abs(b.fc.M.pu - b.fc.M.pd) - Math.abs(a.fc.M.pu - a.fc.M.pd); });
    secs.push(ctx.panel('۳ · پیش‌بینی‌های مهم', fcs.length ? [table(['دارایی', 'بازار', 'جهت', 'افق', 'احتمال رشد / افت', 'محدودهٔ محتمل قیمت (۱۰٪–۹۰٪)', 'مدل', 'فرصت معاملاتی؟'],
      fcs.slice(0, 10).map(function (v) { var f = v.fc.M; return [aLink(v, ctx), UN.MKFA[v.market], dirTxt(f), '۲۰ جلسه', pc(f.pu) + ' / ' + pc(f.pd), f.band ? px(f.band[0]) + ' – ' + px(f.band[2]) : '—', trust(v.model.M, v), v.opp && v.opp.active ? 'بله — ' + v.opp.statusFa : 'خیر']; }))] :
      [P('پیش‌بینی جاری با مدل تأییدشده وجود ندارد (پیش‌بینی‌ها منقضی شده‌اند یا مدل تأییدشده‌ای برای آن‌ها نیست).')]));
    // 4 near an opportunity
    secs.push(ctx.panel('۴ · دارایی‌های نزدیک به فرصت', near.length ? [table(['دارایی', 'قیمت', 'وضعیت', 'محدودهٔ ورود', 'دلیل'], near.slice(0, 12).map(function (x) { var v = x.v, o = v.opp; return [aLink(v, ctx), px(o.px), chip(o.statusFa, OPPC[o.stage]), o.buy ? px(o.buy[0]) + ' – ' + px(o.buy[1]) : '—', x.why]; })),
      near.length > 12 ? P('نمایش ۱۲ از ' + fa(near.length, 0) + ' · فهرست کامل در «فرصت‌های معاملاتی» با فیلتر «در انتظار».', 'small muted') : null] : [P('دارایی نزدیک به فرصت وجود ندارد.')]));
    // 5 model status
    secs.push(ctx.panel('۵ · وضعیت مدل‌ها', [table(['شاخص', 'مقدار'], [['دارایی با مدل تأییدشده (۲۰ جلسه)', fa(ms.n.approved, 0)], ['دارایی با مدل آزمایشی', fa(ms.n.trial, 0)], ['دارایی بدون مدل معتبر', fa((ms.n.none || 0) + (ms.n.nodata || 0), 0)], ['پیش‌بینی منقضی‌شده', fa(ms.n.stale || 0, 0)],
      ['بازارهای دارای مدل تأییدشده', ms.with.join('، ') || '—'], ['بازارهای بدون مدل تأییدشده', ms.without.join('، ') || '—'], ['آخرین ارزیابی', ms.lastEval ? when(ms.lastEval) + (ms.lastNote ? ' — ' + ms.lastNote : '') : '—']]),
      P('«تأییدشده» یعنی مدل در آزمون پیش‌ثبت‌شده از نرخ پایه بهتر بود؛ تضمین عملکرد آینده نیست و با احتمال موفقیت یک معامله یکی نیست.', 'small muted')]));
    // 6 alerts
    secs.push(ctx.panel('۶ · هشدارها', al.length ? [table(['نوع', 'دارایی', 'شرح'], al.slice(0, 15).map(function (a) { return [({ new: 'فرصت جدید', near: 'نزدیک ورود', ended: 'خاتمه', model: 'تغییر مدل' })[a.t] || a.t, a.v ? aLink(a.v, ctx) : '—', a.t === 'new' ? 'فرصت معتبر تازه ثبت شد' : a.fa]; }))] : [P('هشدار تازه‌ای نیست.')]));
    return ctx.group(secs);
  }

  /* ================= 2 · unified opportunities ================= */
  function oppsTab(ctx) {
    var S = ctx.S, all = UN.all().filter(function (v) { return v.tradable && v.opp; });
    var q = (S.q || '').trim(), mk = S.mk || 'all', act = S.act || 'all', dir = S.dir || 'all', hz = S.hz || 'all', st = S.st || 'valid', minRR = +S.minRR || 0, minC = +S.minC || 0, nr = S.nr || 'all';
    var rows = all.filter(function (v) { var o = v.opp;
      if (st === 'valid' ? !o.active : st === 'wait' ? !(o.stage === 'pre' || o.stage === 'watch') : st !== 'all' && o.stage !== st) return false;
      if (mk !== 'all' && v.market !== mk) return false; if (act !== 'all' && o.a9 !== act) return false; if (dir !== 'all' && (dir === 'up' ? o.side === 'sell' : o.side !== 'sell')) return false;
      if (hz !== 'all' && o.hzc !== hz) return false; if (minRR && !(o.rr >= minRR)) return false; if (minC && !(isF(o.conf) && (o.conf <= 1 ? o.conf * 100 : o.conf) >= minC)) return false;
      if (nr !== 'all' && o.near !== nr) return false; if (q && String(v.sym).indexOf(q) < 0) return false; return true; }).sort(function (a, b) { return C.cmp(a.opp.p, b.opp.p); });
    var inp = h('input', { class: 'f-text', type: 'search', placeholder: 'نماد…', value: S.q || '', 'aria-label': 'جست‌وجوی نماد' }); inp.addEventListener('change', function () { S.q = inp.value; ctx.rerender(); });
    var num = function (k, lab) { var i = h('input', { class: 'f-text', type: 'number', style: 'width:5.5rem', value: S[k] || '', 'aria-label': lab }); i.addEventListener('change', function () { S[k] = i.value; ctx.rerender(); }); return h('label', { class: 'small' }, [document.createTextNode(lab + ' '), i]); };
    var bar = h('div', { class: 'row-ctl', style: 'flex-wrap:wrap;gap:.5rem;align-items:center' }, [inp,
      sel(S, 'st', 'وضعیت', [['valid', 'معتبر (تأییدشده و فعال)'], ['wait', 'در انتظار'], ['ended', 'منقضی'], ['all', 'همه']], ctx), sel(S, 'mk', 'بازار', [['all', 'همه']].concat(UN.MKT), ctx),
      sel(S, 'act', 'اقدام', [['all', 'همه'], ['buy', 'خرید'], ['scale', 'خرید پله‌ای'], ['hold', 'نگهداری'], ['wait', 'انتظار'], ['reduce', 'کاهش'], ['tp', 'ذخیرهٔ سود'], ['sell', 'فروش'], ['close', 'بستن']], ctx),
      sel(S, 'dir', 'جهت', [['all', 'همه'], ['up', 'صعودی (خرید)'], ['down', 'نزولی (خروج)']], ctx), sel(S, 'hz', 'افق', [['all', 'همه'], ['S', 'کوتاه‌مدت'], ['M', 'میان‌مدت'], ['L', 'بلندمدت']], ctx),
      sel(S, 'nr', 'نزدیکی', [['all', 'همه'], ['floor', 'نزدیک کف احتمالی'], ['ceil', 'نزدیک سقف احتمالی']], ctx), num('minRR', 'حداقل سود به ریسک'), num('minC', 'حداقل اطمینان')]);
    var lim = 150;
    return ctx.group([fresh(ctx), ctx.panel('فرصت‌های معاملاتی یکپارچه', [bar, rows.length ? table(OPHEAD, rows.slice(0, lim).map(function (v) { return oppRow(v, ctx); }), function (i) { openAsset(rows[i].key); }) :
      P(st === 'valid' ? 'با این فیلترها فرصت معتبری وجود ندارد. وضعیت «در انتظار» را ببینید یا ' + freshness().cause : 'موردی با این فیلترها نیست.'),
      rows.length > lim ? P('نمایش ' + fa(lim, 0) + ' از ' + fa(rows.length, 0) + '؛ با فیلتر محدود کنید.', 'small muted') : P(fa(rows.length, 0) + ' مورد · فیلترها فقط نمایش را محدود می‌کنند و در این دستگاه ذخیره می‌شوند.', 'small muted'),
      P('اطمینان مدل با احتمال موفقیت معامله یکی نیست. هر ردیف از همان حکم مرکزی دارایی می‌آید؛ برای جزئیات روی ردیف بزنید.', 'small muted')])]);
  }

  /* ================= 3 · one asset page ================= */
  function chartOf(v) {
    var f = v.fc.M || v.fc.S || v.fc.L, N = Hub.ammimlive.nowRO(), o = N && N.by[v.key], F = o && Hub.ammimlive.family(o.fam), a = F && F.A.filter(function (x) { return x.key === v.key; })[0];
    if (!a || !a.c || !a.c.length) return P('نمودار: تاریخچهٔ قیمت این دارایی روی این دستگاه نیست.', 'small muted');
    var n = Math.min(160, a.c.length), hc = a.c.slice(-n), W = 720, Hh = 220, pad = 8, lo = Math.min.apply(null, hc), hi = Math.max.apply(null, hc);
    (f ? [f.band, f.range] : []).forEach(function (r) { (r || []).forEach(function (x) { if (isF(x)) { lo = Math.min(lo, x); hi = Math.max(hi, x); } }); }); var ext = 40, tot = n + ext;
    var X = function (i) { return pad + (W - 2 * pad) * i / (tot - 1); }, Y = function (x) { return pad + (Hh - 2 * pad) * (1 - (x - lo) / (hi - lo || 1)); };
    var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + Hh); svg.setAttribute('class', 'fc-chart'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'تاریخچهٔ قیمت و محدودهٔ پیش‌بینی');
    var el = function (t, at) { var e = document.createElementNS(NS, t); Object.keys(at).forEach(function (k) { e.setAttribute(k, at[k]); }); svg.appendChild(e); return e; };
    if (f && f.band && f.state === 'current') el('polygon', { points: [X(n - 1) + ',' + Y(hc[n - 1]), X(n - 1 + Math.min(ext, f.h)) + ',' + Y(f.band[2]), X(n - 1 + Math.min(ext, f.h)) + ',' + Y(f.band[0])].join(' '), class: 'fc-band' });
    var d = 'M'; hc.forEach(function (x, i) { d += (i ? 'L' : '') + X(i).toFixed(1) + ',' + Y(x).toFixed(1); }); el('path', { d: d, class: 'fc-hist' });
    var o2 = v.opp; if (o2 && o2.buy) { el('line', { x1: pad, x2: W - pad, y1: Y(o2.buy[0]), y2: Y(o2.buy[0]), class: 'fc-mid' }); el('line', { x1: pad, x2: W - pad, y1: Y(o2.buy[1]), y2: Y(o2.buy[1]), class: 'fc-mid' }); }
    return h('div', { class: 'fc-wrap' }, [svg, P('خط پررنگ: قیمت تاریخی' + (f && f.band && f.state === 'current' ? ' · سایه: محدودهٔ ۱۰٪ تا ۹۰٪ پیش‌بینی' : '') + (o2 && o2.buy ? ' · خط‌های افقی: محدودهٔ ورود' : '') + '.', 'small muted')]);
  }
  function assetTab(ctx) {
    var S = ctx.S, all = UN.all().filter(function (v) { return v.sym; }); if (!all.length) return ctx.panel('تحلیل دارایی', [P('هنوز دارایی‌ای روی این دستگاه نیست؛ در «مدیریت داده» یک بار «به‌روزرسانی همه» را بزنید.')]);
    var v = all.filter(function (x) { return x.key === S.pick; })[0] || all.filter(function (x) { return x.opp && x.opp.active; })[0] || all[0]; S.pick = v.key;
    var pick = sel(S, 'pick', 'دارایی', all.slice().sort(function (a, b) { return String(a.sym).localeCompare(String(b.sym), 'fa'); }).slice(0, 3000).map(function (x) { return [x.key, x.sym + ' · ' + (UN.MKFA[x.market] || '')]; }), ctx);
    var st = v.status, o = v.opp, ev = []; var f = v.fc.M || v.fc.S || v.fc.L;
    var cur = h('div', { class: 'panel' }, [h('h4', { text: '۱ · وضعیت فعلی' }), table(['مورد', 'مقدار'], [['دارایی', v.sym + ' · ' + (UN.MKFA[v.market] || '') + ' · ' + v.aid], ['آخرین قیمت', px(v.px != null ? v.px : f && f.px)]].concat(liveRows(v), [['وضعیت', st.fa], ['علت', st.cause], ['اقدام لازم', st.action || '—'], ['آخرین پردازش', when(st.at)]]))]);
    var Dt = UN.datesInfo(), cv = v.cov, fcNone = !v.fc.S && !v.fc.M && !v.fc.L;
    var cov = h('div', { class: 'panel' }, [h('h4', { text: 'پوشش داده و تاریخ‌ها' }), table(['مورد', 'مقدار'], [['تعداد جلسات معاملاتی', cv.n != null ? fa(cv.n, 0) : '—'], ['از تاریخ تا تاریخ', cv.first ? sh(cv.first) + ' تا ' + sh(cv.last) : (cv.last ? 'تا ' + sh(cv.last) : '—')], ['شکاف‌های بیش از ۱۰ روز', cv.gaps != null ? fa(cv.gaps, 0) : '—'], ['حداقل لازم', fa(UN.NEED.feat, 0) + ' جلسه برای ویژگی‌ها · ' + fa(UN.NEED.ext, 0) + ' برای پیش‌بینی با مدل گروه · ' + fa(UN.NEED.panel, 0) + ' برای عضویت در پنل اعتبارسنجی'], ['وضعیت پوشش', cv.fa || '—'], ['اقدام', cv.action || '—']]),
      Dt ? table(['تاریخ', 'مقدار'], [['آخرین جلسهٔ داده (پیش‌بینی‌ها)', sh(Dt.lastData)], ['پایان دورهٔ آزمون مدل', sh(Dt.testTo)], ['زمان برازش/انتشار مدل', Dt.fitAt ? new Date(Dt.fitAt).toLocaleDateString('fa-IR') : '—'], ['زمان محاسبهٔ پیش‌بینی', Dt.forecastAt ? new Date(Dt.forecastAt).toLocaleString('fa-IR') : '—']]) : null, Dt && Dt.warn ? P(Dt.warn, 'small') : null]);
    var fcp = h('div', { class: 'panel' }, [h('h4', { text: '۲ · پیش‌بینی (جهت و محدودهٔ محتمل — نه دستور معامله)' }), table(['افق', 'جهت', 'رشد / افت', 'نزولی ۱۰٪ · پایه · صعودی ۹۰٪', 'کف – سقف محتمل', 'تا تاریخ', 'مدل'],
      UN.HZ.map(function (z) { var x = v.fc[z[0]]; return x ? [z[2] + ' (' + fa(x.h, 0) + ' جلسه)', dirTxt(x), pc(x.pu) + ' / ' + pc(x.pd), x.band ? px(x.band[0]) + ' · ' + px(x.band[1]) + ' · ' + px(x.band[2]) : '—', x.range ? px(x.range[0]) + ' / ' + px(x.range[1]) : '—', x.end ? sh(x.end) : '—', trust(v.model[z[0]], v)] : [z[2], COVSH[v.cov.code] || 'پیش‌بینی ندارد', '—', '—', '—', '—', trust(v.model[z[0]], v)]; }))]);
    var opp = h('div', { class: 'panel' }, [h('h4', { text: '۳ · فرصت معاملاتی' }), o && o.active ? table(OPHEAD, [oppRow(v, ctx)]) : P(o ? 'فرصت فعالی نیست (وضعیت: ' + o.statusFa + '). ' + (o.why || '') : 'فرصت معاملاتی وجود ندارد — ' + st.cause), P(v.verdict.fa, 'small'), v.src ? P('منبع فرصت: ' + v.src.engine + ' — ' + v.src.backing + '. این فرصت از موتور ساختار قیمت می‌آید و به پیش‌بینی افق‌ها وابسته نیست' + (fcNone ? '؛ پیش‌بینی افق‌ها برای این دارایی ندارد: ' + cv.fa : '') + '.', 'small muted') : null]);
    var why = h('div', { class: 'panel' }, [h('h4', { text: '۴ · دلیل و تحلیل' }), P(o && o.why ? o.why : st.cause), C.trendFa ? P(C.trendFa(C.trend(v.key)) , 'small muted') : null]);
    var m = v.model.M, mv = h('div', { class: 'panel' }, [h('h4', { text: '۵ · اعتبار مدل' }), table(['مورد', 'مقدار'], [['وضعیت مدل (۲۰ جلسه)', TRUST[m.state] ? TRUST[m.state][0] : '—'], ['مدل منتخب', m.sel || (m.state === 'none' ? 'هیچ مدلی از نرخ پایه بهتر نبود' : '—')], ['خطای تاریخی (مهارت نسبت به نرخ پایه)', isF(m.skill) ? pc(m.skill, 1) : '—'], ['دورهٔ آزمون دست‌نخورده', m.oos ? sh(m.oos.from) + ' تا ' + sh(m.oos.to) : '—'], ['مدل جایگزین', m.alt ? m.alt.fa + ' (' + m.alt.st + ')' : '—']]),
      P('عملکرد خوب در گذشته تضمین آینده نیست؛ اطمینان مدل برابر احتمال موفقیت معامله نیست.', 'small muted')]);
    var ch = h('div', { class: 'panel' }, [h('h4', { text: '۶ · نمودار' }), chartOf(v)]);
    var led = C.ledger(v.aid), hist = h('div', { class: 'panel' }, [h('h4', { text: '۷ · تاریخچهٔ تصمیم' }), led && led.length ? table(['نسخه', 'زمان', 'قیمت', 'تغییر'], led.slice(-8).reverse().map(function (x) { return [fa(x.v, 0), when(x.at), px(x.px), x.c && x.c.act || '—']; })) : P('تغییری ثبت نشده است.')]);
    var tech = h('details', { class: 'panel' }, [h('summary', { text: 'جزئیات فنی' }), P('کلید: ' + v.key + ' · شناسه: ' + v.aid + ' · نسخهٔ حکم: ' + (o && o.p && o.p.ver || '—') + ' · نسخهٔ مدل: ' + (f && f.ver || '—') + ' · کلاس: ' + (v.cls || '—'), 'small muted')]);
    return ctx.group([h('div', { class: 'row-ctl', style: 'gap:.5rem;flex-wrap:wrap' }, [pick, search(ctx)]), cur, fcp, cov, opp, why, mv, ch, hist, tech]);
  }

  /* ================= 4 · model center ================= */
  function modelTab1(ctx) {
    var ms = UN.modelSummary(), rows = [];
    UN.MKT.forEach(function (m) { UN.HZ.forEach(function (z) { var vs = UN.all().filter(function (v) { return v.market === m[0] && v.fc[z[0]]; }); if (!vs.length) return; var c = { approved: 0, trial: 0, none: 0, stale: 0 }; vs.forEach(function (v) { c[v.model[z[0]].state] = (c[v.model[z[0]].state] || 0) + 1; });
      var sels = {}; vs.forEach(function (v) { var s = v.model[z[0]].sel; if (s && v.model[z[0]].state === 'approved') sels[s] = (sels[s] || 0) + 1; }); var top = Object.keys(sels).sort(function (a, b) { return sels[b] - sels[a]; })[0];
      var sk = vs.map(function (v) { return v.model[z[0]].skill; }).filter(isF).sort(function (a, b) { return a - b; });
      rows.push([m[1], z[2], c.approved ? chip('مدل تأییدشده', 'sev-good') : c.trial ? chip('فقط آزمایشی', 'sev-warn') : chip('مدل معتبر ندارد', 'sev-info'), top || '—', fa(c.approved, 0) + ' / ' + fa(c.trial, 0) + ' / ' + fa(c.none + (c.stale || 0), 0), sk.length ? pc(sk[Math.floor(sk.length / 2)], 1) : '—']); }); });
    return ctx.group([ctx.panel('سطح ۱ · نتیجهٔ نهایی: کدام مدل برای کدام بازار و افق', [table(['بازار', 'افق', 'وضعیت', 'مدل غالب', 'تأییدشده / آزمایشی / بدون مدل', 'میانهٔ خطای تاریخی (مهارت)'], rows),
      P('قاعده: مدل ساده‌تر و پایدارتر ترجیح دارد؛ هیچ مدلی به‌زور بر نرخ پایه ترجیح داده نمی‌شود. «مدل معتبر ندارد» پاسخ مجاز است. آخرین ارزیابی: ' + (ms.lastEval ? when(ms.lastEval) : '—') + '.', 'small muted')])]);
  }
  function modelTab2(ctx) {
    var S = ctx.S, all = UN.all().filter(function (v) { return v.fc.M || v.fc.S || v.fc.L; }); var q = (S.mq || '').trim();
    var inp = h('input', { class: 'f-text', type: 'search', placeholder: 'نماد…', value: S.mq || '' }); inp.addEventListener('change', function () { S.mq = inp.value; ctx.rerender(); });
    var rows = all.filter(function (v) { return !q || String(v.sym).indexOf(q) >= 0; }).slice(0, 120).map(function (v) { var m = v.model; return [aLink(v, ctx), UN.MKFA[v.market], trust(m.S, v), trust(m.M, v), trust(m.L, v), m.M.sel || '—', m.M.ml && m.M.ml.fa ? m.M.ml.fa + ' (' + m.M.ml.st + ')' : '—']; });
    return ctx.panel('سطح ۲ · مقایسهٔ مدل‌ها برای هر دارایی', [inp, table(['دارایی', 'بازار', 'کوتاه‌مدت', 'میان‌مدت', 'بلندمدت', 'مدل منتخب (۲۰ جلسه)', 'آزمایشگاه مدل‌ها'], rows)]);
  }
  function modelTab3(ctx) {
    var lk = function (id, t, d) { var u = (root.HUB_APP ? '' : 'desk.html') + '#' + id; return h('div', { class: 'panel' }, [h('h4', { text: t }), P(d), h('a', { class: 'btn', href: u, text: 'باز کردن' })]); };
    return ctx.group([lk('model-lab', 'آزمایشگاه مدل‌ها', 'مقایسهٔ walk-forward مدل‌های آماری، قاعده‌ای، یادگیری ماشین و ترکیبی برای هر دارایی و افق.'), lk('ammim', 'AMMIM — مدل اختصاصی هوشمند بازار', 'خانواده‌ها، لایه‌های ویژگی، شش هدف پیش‌بینی، پارامترها و تحلیل خطا.'),
      lk('research', 'موتور تحقیق و انتخاب مدل', 'آزمون‌های H1–H10، درجهٔ شواهد، دفتر پیش‌بینی‌ها، بایاس بازماندگی و اعتبارسنجی آماری.')]);
  }

  /* the pages follow the data: when a snapshot arrives (sync, update, refresh) the visible page re-renders once, debounced */
  var LAST = null, RT = null, LSIG = null;
  try { setInterval(function () { try { if (LAST && document.body.contains(LAST.el || document.body) && !document.hidden) { var g = UN.sig(); if (LSIG !== null && g !== LSIG) { LSIG = g; LAST.rerender(); } } } catch (e) { /* ignore */ } }, 2500); } catch (e) { /* ignore */ }
  try { document.addEventListener('hub:store', function (ev) { var k = ev && ev.detail && ev.detail.k; if (!LAST || !k || !/^hub\.(central|ammimnow|ammim|modellab|research|livepx)\./.test(k)) return;
    clearTimeout(RT); RT = setTimeout(function () { try { if (LAST && document.body.contains(LAST.el || document.body)) LAST.rerender(); } catch (e) { /* ignore */ } }, 1500); }); } catch (e) { /* ignore */ }

  /* ================= 5 · live data monitor (D43) ================= */
  var MON = { d: null, at: 0, err: null, busy: false };
  function liveTab(ctx) {
    var S = Hub.live && Hub.live.status ? Hub.live.status() : { connected: false }, box = h('div', null, []);
    function draw() {
      var m = MON.d, secs = [];
      if (!S.connected || !m) {
        box.replaceChildren(ctx.panel('وضعیت اتصال', [h('p', { class: 'note' }, [S.connected ? 'در حال دریافت وضعیت از جمع‌آوری‌کننده…' : 'جمع‌آوری‌کنندهٔ داده زنده (hub-live) وصل نیست. برنامه مانند قبل با آخرین انتشار کار می‌کند و هیچ قیمتی «زنده» نمایش داده نمی‌شود. برای اجرا: پوشهٔ hub-live → node main.js (راهنما در README). آدرس فعلی: ' + (S.base || '—') + (S.error ? ' · خطا: ' + S.error : '')])])); return;
      }
      var B = m.assets.byStatus || {};
      secs.push(ctx.panel('خلاصهٔ پوشش', [table(['شاخص', 'مقدار'], [['دارایی ردیابی‌شده', fa(m.assets.tracked, 0)], ['زنده', fa(B.Live || 0, 0)], ['تأخیردار', fa(B.Delayed || 0, 0)], ['بازار بسته (آخرین معامله)', fa(B.Closed || 0, 0)], ['کهنه', fa(B.Stale || 0, 0)], ['قطع', fa(B.Offline || 0, 0)], ['بدون داده زنده', fa(m.assets.withoutLive, 0)], ['روی منبع جایگزین', fa((m.assets.onBackup || []).length, 0)], ['اختلاف بین منابع', fa((m.assets.conflicts || []).length, 0)], ['وضعیت بازار ایران', m.market && m.market.state ? String(m.market.state) : 'نامشخص']])]));
      if (m.alerts && m.alerts.length) secs.push(ctx.panel('هشدارهای داده', [table(['نوع', 'شرح'], m.alerts.map(function (a) { return [a.t, a.text]; }))]));
      secs.push(ctx.panel('منابع', [table(['منبع', 'وضعیت', 'آخرین دریافت موفق', 'تأخیر پاسخ', 'خطای پیاپی', 'امتیاز کیفیت', 'رکورد', 'ردشده', 'نوع/تأخیر اسمی', 'راستی‌آزمایی', 'مجوز'], (m.sources || []).map(function (x) { return [x.name, x.state, x.ageSec == null ? '—' : fa(x.ageSec, 0) + ' ثانیه پیش', x.latencyMs == null ? '—' : fa(x.latencyMs, 0) + ' ms', fa(x.fails, 0) + (x.lastErr ? ' · ' + x.lastErr : ''), x.score, fa(x.records, 0), fa(x.rejected, 0), x.nominal, x.verified, x.license]; }))]));
      if ((m.assets.withoutLiveList || []).length) secs.push(ctx.panel('دارایی‌های بدون داده زنده (نمونه)', [h('p', { class: 'note' }, [m.assets.withoutLiveList.join('، ')])]));
      if ((m.assets.conflicts || []).length) secs.push(ctx.panel('اختلاف قیمت بین منابع', [table(['دارایی', 'اختلاف', 'منبع مقابل'], m.assets.conflicts.map(function (c) { return [c.asset, fa((c.diff || 0) * 100, 2) + '٪', c.source]; }))]));
      box.replaceChildren.apply(box, secs.map(function (x) { return x; }));
    }
    function pull() { if (MON.busy || !(Hub.live && Hub.live.monitor)) return; MON.busy = true; Hub.live.monitor().then(function (j) { MON.d = j; MON.at = Date.now(); MON.err = null; }).catch(function (e) { MON.err = String(e && e.message || e); MON.d = null; }).then(function () { MON.busy = false; try { if (document.body.contains(box)) draw(); } catch (e) { /* ignore */ } }); }
    draw(); pull();
    var iv = setInterval(function () { if (!document.body.contains(box)) { clearInterval(iv); return; } S = Hub.live.status(); pull(); }, 5000);
    return box;
  }
  /* ---------- registration ---------- */
  function mk(id, title, heading, summary, tabs, kp) {
    Hub.toolkit.define({ id: id, title: title, sections: ['desk'], priority: 0, version: 1, storeKey: 'hub.' + id.replace(/-/g, '') + 'UI.v1', noFile: true, summary: summary,
      sample: function () { return { version: 1, tool: id }; }, blank: function () { return { version: 1, tool: id }; }, run: function () { return { checks: [] }; }, scenarios: false,
      eyebrow: function () { return 'Market intelligence'; }, heading: function () { return heading; }, filename: function () { return id; }, kpis: kp || function () { return []; },
      tabs: [{ group: heading, items: tabs.map(function (t) { return [t[0], t[1], function (ctx) { LAST = ctx; LSIG = UN.sig(); var r = t[2](ctx); return r && r.el && !r.nodeType ? r : ctx.group([r]); }]; }) }] });
  }
  function kp(ctx) { var o = UN.opps(), f = freshness(); return [['Valid opportunities', function () { return fa(o.length, 0); }, function () { return 'فقط معتبرها'; }], ['Data state', function () { return f.fa; }, function () { return 'آخرین پردازش ' + when(f.at); }]]; }
  mk('market-dash', 'Market Intelligence & Trading Dashboard', 'داشبورد هوش بازار و فرصت‌های معاملاتی', 'The first page: market overview, valid trading opportunities, forecasts, assets near an opportunity, model status and alerts — from one decision layer.', [['dash', 'داشبورد', dash]], kp);
  mk('opportunities', 'Unified Trading Opportunities', 'فرصت‌های معاملاتی یکپارچه', 'Every opportunity of every market in one standard row with filters; click a row for the asset page.', [['opps', 'فرصت‌ها', oppsTab]], kp);
  mk('asset', 'Asset analysis', 'تحلیل دارایی', 'One page per asset: current status, forecast, trading opportunity, reason, model validity, chart and decision history.', [['asset', 'دارایی', assetTab]]);
  mk('live-monitor', 'Live Data Monitoring Center', 'مرکز پایش داده زنده', 'Sources, delay, completeness, assets without live data, backup sources, source disagreements and data alerts of the local live-data collector.', [['live', 'پایش داده', liveTab]], kp);
  mk('model-center', 'Model Intelligence Center', 'مرکز مدل‌ها', 'Three levels: the final result, the comparison, and the specialist lab (walk-forward, parameters, new models, validation).', [['l1', 'نتیجهٔ نهایی', modelTab1], ['l2', 'مقایسه', modelTab2], ['l3', 'آزمایشگاه تخصصی', modelTab3]]);
  Hub.market = { openAsset: openAsset, freshness: freshness };
})(window);
