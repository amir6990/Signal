/* =====================================================================
 * AMMIM — directive 34. «مدل اختصاصی هوشمند بازار»: family models (assets pooled by behaviour), six targets per horizon, pre-registered
 * walk-forward test against the asset's own base rate, today's forecasts with the frozen models, live register, demotion, versions.
 * Views (12): summary and status · today's forecasts · economic value · live register and H-ECM · diagnosis of the previous lab ·
 *             candidates · regimes · assets · calibration · architecture · versions · method, pre-registration and limits.
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub; if (!root.document || !Hub || !Hub.toolkit || !Hub.ammim || !Hub.ammimlive) return;
  var U = Hub.util, h = U.h, TK = Hub.toolkit, AM = Hub.ammim, AV = Hub.ammimlive, AL = Hub.ammimlab, TE = Hub.tradeEngine, KEY = 'hub.ammimUI.v1';
  function isF(x) { return typeof x === 'number' && isFinite(x); }
  var fa = TE ? TE.fa : function (x, d) { return isF(x) ? (+x).toLocaleString('fa-IR', { maximumFractionDigits: d == null ? 2 : d }) : '—'; }, pct = TE ? TE.pct : function (x, d) { return fa(x * 100, d) + '٪'; };
  function f3(x) { return isF(x) ? fa(x, 3) : '—'; } function pc(x, d) { return isF(x) ? pct(x, d == null ? 1 : d) : '—'; } function px(x) { return isF(x) ? fa(x, x >= 1000 ? 0 : x >= 10 ? 2 : 4) : '—'; }
  var ST = { approved: ['تأییدشده', 'sev-good'], trial: ['آزمایشی — بی‌اثر در تصمیم', 'sev-warn'], rejected: ['ردشده در دادهٔ نگه‌داشته', 'sev-bad'], none: ['بدون برتری بر نرخ پایه', 'sev-info'] };
  var HFA = { 5: '۵ جلسه', 20: '۲۰ جلسه', 60: '۶۰ جلسه' }, TGFA = {}; AM.TG.forEach(function (t) { TGFA[t.id] = t.fa; }); var CFA = {}; AM.CAND.forEach(function (c) { CFA[c.id] = c.fa; });
  var LFA = { L1: 'لایهٔ ۱ — ساختار و رفتار قیمت', L2: 'لایهٔ ۲ — حجم، نقدشوندگی و صف', L3: 'لایهٔ ۳ — نوسان و رژیم', L4: 'لایهٔ ۴ — چرخه و نقطهٔ عطف', L5: 'لایهٔ ۵ — بین‌بازاری و کلان (ویژهٔ هر خانواده)', RK: 'رتبهٔ مقطعی روزانه (خانواده‌های چنددارایی)' };
  function P(t, cls) { return h('p', { class: cls || 'small', 'data-notr': '1', text: t }); }
  function chip(t, cls) { return h('span', { class: 'sev ' + (cls || 'sev-info'), 'data-notr': '1', text: t }); }
  function stc(st) { var s = ST[st] || ST.none; return chip(s[0], s[1]); }
  function table(head, rows) { return h('div', { class: 'grid-wrap' }, [h('table', { class: 'grid aud se' }, [h('thead', null, [h('tr', null, head.map(function (t) { return h('th', { class: 'lbl', text: t }); }))]),
    h('tbody', null, rows.map(function (r) { return h('tr', null, r.map(function (c) { return h('td', { 'data-notr': '1' }, [c instanceof Node ? c : document.createTextNode(c == null ? '—' : String(c))]); })); }))])]); }
  function sel(S, k, lab, opts, ctx) { var s = h('select', { class: 'f-sel', 'aria-label': lab }, opts.map(function (o) { return h('option', { value: o[0], text: o[1] }); })); s.value = S[k] != null && opts.some(function (o) { return o[0] === String(S[k]); }) ? String(S[k]) : opts[0][0];
    s.addEventListener('change', function () { S[k] = s.value; ctx.rerender(); }); return h('label', { class: 'small', 'data-notr': '1' }, [document.createTextNode(lab + ' '), s]); }
  function sh(d) { if (!d) return '—'; if (TE && TE.shamsi) try { return TE.shamsi(d); } catch (e) { /* fall through */ } var s = String(d); return s.slice(0, 4) + '/' + s.slice(4, 6) + '/' + s.slice(6, 8); }
  function famOpts(L) { return Object.keys(L.fam).map(function (f) { return [f, (AM.FAM[f] || {}).fa || f]; }); }
  function hOpts() { return AM.HS.map(function (x) { return [String(x), HFA[x]]; }); }
  function all(L) { var o = []; if (!L) return o; Object.keys(L.fam).forEach(function (f) { Object.keys(L.fam[f].h).forEach(function (hz) { var T = L.fam[f].h[hz].t; Object.keys(T).forEach(function (tg) { o.push({ f: f, h: +hz, tg: tg, x: T[tg] }); }); }); }); return o; }
  function counts(L) { var c = { approved: 0, trial: 0, rejected: 0, none: 0, n: 0 }; all(L).forEach(function (o) { c[o.x.st]++; c.n++; }); return c; }
  function empty(ctx, t) { return ctx.panel(t, [bar(ctx), P('نتیجهٔ آزمون AMMIM هنوز روی این دستگاه نیست؛ با «همگام‌سازی» از رایانه دریافت می‌شود.')]); }

  /* ---------- run and background jobs ---------- */
  var JOB = { busy: false, msg: '' };
  function sample() { return { version: 1, tool: 'ammim', fam: 'gold', hz: '20', tg: 'T5', cls: 'all', lim: 150 }; }
  function run(S) { var L = AV.loadRO(), N = AV.nowRO(), ch = []; if (!L) ch.push({ level: 'info', msg: 'نتیجهٔ AMMIM هنوز دریافت نشده است.' });
    var g = 0; try { g = AV.grade(); } catch (e) { /* ignore */ }
    var latest = 0; try { var m = Hub.cycles.seriesList(); m.forEach(function (x) { for (var i = x.rows.length - 1; i >= 0; i--) { var r = x.rows[i]; if (r && !r.live && r.close > 0) { if (r.date > latest && /^[gx]:/.test(x.key)) latest = r.date; break; } } }); } catch (e2) { /* ignore */ }
    var stale = L && (!N || N.ver !== L.ver || Object.keys(N.by).some(function (k) { var o = N.by[k]; return Object.keys(o.h).some(function (hz) { return /^[gx]:/.test(k) && o.h[hz].d < latest; }); }));
    return { L: L, N: N, graded: g, stale: !!stale, latest: latest, checks: ch }; }
  function rescore(ctx) { if (JOB.busy) return; JOB.busy = true; JOB.msg = 'در حال محاسبهٔ پیش‌بینی امروز…'; ctx.rerender();
    AV.rescore({ progress: function (i, n) { var el = document.getElementById('am-prog'); if (el) el.textContent = 'محاسبهٔ پیش‌بینی امروز: خانوادهٔ ' + fa(i, 0) + ' از ' + fa(n, 0); } }).then(function (r) { JOB.busy = false; JOB.msg = r ? 'پیش‌بینی امروز برای ' + fa(r.n, 0) + ' دارایی در ' + fa(r.ms / 1000, 1) + ' ثانیه محاسبه و ثبت شد.' : 'مدلی برای محاسبه نیست.';
      if (Hub.central && Hub.central.refresh) try { Hub.central.refresh({ quiet: false }); } catch (e) { /* ignore */ } ctx.rerender(); }); }
  function bar(ctx) { var R = ctx.R; return h('div', { class: 'row-ctl', style: 'flex-wrap:wrap;gap:.5rem;align-items:center' }, [
    h('button', { class: 'btn', type: 'button', text: 'محاسبهٔ پیش‌بینی امروز با دادهٔ تازه', disabled: JOB.busy || !R.L, onclick: function () { rescore(ctx); } }),
    h('span', { id: 'am-prog', class: 'small muted', 'data-notr': '1', text: JOB.msg || (R.L ? 'آزمون تاریخی تا ' + sh(R.L.dataTo) + ' · نسخهٔ ' + fa(R.L.ver, 0) + (R.N ? ' · پیش‌بینی امروز: ' + new Date(R.N.at).toLocaleString('fa-IR') : '') + (R.stale ? ' · دادهٔ تازه‌تر رسیده؛ پیش‌بینی امروز را دوباره محاسبه کنید' : '') + (R.graded ? ' · ' + fa(R.graded, 0) + ' نتیجهٔ تازه نمره خورد' : '') : '') })]); }

  /* ---------- 1 · summary ---------- */
  function sumTab(ctx) { var L = ctx.R.L; if (!L) return empty(ctx, 'خلاصه و وضعیت'); var c = counts(L);
    var rows = []; Object.keys(L.fam).forEach(function (f) { Object.keys(L.fam[f].h).forEach(function (hz) { var T = L.fam[f].h[hz].t; rows.push([(AM.FAM[f] || {}).fa || f, fa(L.fam[f].n, 0), HFA[hz]].concat(AM.TG.map(function (t) { var x = T[t.id]; if (!x) return '—'; var k = x.cand[x.sel]; return h('span', null, [stc(x.st), document.createTextNode(' ' + (x.sel === 'B0' ? '' : x.sel + ' ' + f3(k ? k.h : null)))]); }))); }); });
    return ctx.group([ctx.panel('وضعیت خروجی‌ها (خانواده × افق × هدف)', [bar(ctx),
      P('تأییدشده ' + fa(c.approved, 0) + ' · آزمایشی ' + fa(c.trial, 0) + ' · ردشده ' + fa(c.rejected, 0) + ' · بدون برتری ' + fa(c.none, 0) + ' (از ' + fa(c.n, 0) + ' آزمون پیش‌ثبت‌شده، اصلاح BH روی همه).'),
      table(['خانواده', 'دارایی', 'افق'].concat(AM.TG.map(function (t) { return t.fa; })), rows),
      P('عدد کنار هر وضعیت: نام نامزد منتخب و مهارت آن در دادهٔ نگه‌داشته (۱ − زیان مدل ÷ زیان نرخ پایهٔ خود دارایی). فقط خروجی تأییدشدهٔ «جهت سه‌حالته» (احتمال افت دست‌کم ۱۰ واحد بیشتر از رشد) و «فرصت معاملاتی» (احتمال هدف دست‌کم ۵ واحد کمتر از نرخ معمول همان دارایی) در تصمیم مرکزی اثر دارند، و آن هم فقط به‌صورت ترمز ورود.', 'small muted')])]); }

  /* ---------- 2 · today's forecasts ---------- */
  function todayTab(ctx) { var S = ctx.S, L = ctx.R.L, N = ctx.R.N; if (!L) return empty(ctx, 'پیش‌بینی امروز'); if (!N) return ctx.panel('پیش‌بینی امروز', [bar(ctx), P('پیش‌بینی امروز محاسبه نشده است.')]);
    var hz = S.hz || '20', rows = []; Object.keys(N.by).forEach(function (k) { var o = N.by[k]; if (S.fam && S.fam !== 'all' && o.fam !== S.fam) return; var e = o.h[hz]; if (!e || !Object.keys(e.p).length) return; var T = L.fam[o.fam].h[hz].t, st = function (tg) { return T[tg] ? (ST[T[tg].st] || ST.none)[0] : ''; };
      var q = e.p.T2 ? e.p.T2.map(function (z) { return e.px * Math.exp(z * e.s); }) : null, rg = e.p.T3 ? [e.px * Math.exp(-e.p.T3[1] * e.s), e.px * Math.exp(e.p.T3[0] * e.s)] : null, c = AM.FAM[o.fam] || {}, ev = e.p.T5 ? e.p.T5[0] - (1 - e.p.T5[0]) * 0.5 - (c.cost + 2 * c.slip) / e.s : null;
      rows.push({ k: k, ev: ev, r: [o.sym, (AM.FAM[o.fam] || {}).fa, sh(e.d), px(e.px), q ? px(q[0]) + ' · ' + px(q[1]) + ' · ' + px(q[2]) : '—', rg ? px(rg[0]) + ' – ' + px(rg[1]) : '—', e.p.T1 ? pc(e.p.T1[0], 0) + ' / ' + pc(1 - e.p.T1[0] - e.p.T1[1], 0) + ' / ' + pc(e.p.T1[1], 0) : '—',
        (function () { var x = AV.forKey(k, { 5: 'S', 20: 'M', 60: 'L' }[hz]); return x && isF(x.rank) ? pc(x.rank, 0) + (x.top20 ? ' · ۲۰٪ برتر' : '') : '—'; })(),
        e.p.T4 ? pc(e.p.T4[0], 0) + ' / ' + pc(e.p.T4[1], 0) : '—', e.p.T5 ? pc(e.p.T5[0], 0) + ' (پایه ' + pc(e.b0.T5[0], 0) + ')' : '—', isF(ev) ? fa(ev, 2) : '—', e.p.T6 ? pc(e.p.T6[0], 0) + ' (پایه ' + pc(e.b0.T6[0], 0) + ')' : '—',
        AM.TG.filter(function (t) { return e.p[t.id]; }).map(function (t) { return t.id + ': ' + st(t.id); }).join(' · ')] }); });
    rows.sort(function (a, b) { return (isF(b.ev) ? b.ev : -9) - (isF(a.ev) ? a.ev : -9); });
    return ctx.panel('پیش‌بینی امروز — ' + HFA[hz], [bar(ctx), h('div', { class: 'row-ctl', style: 'flex-wrap:wrap;gap:.5rem' }, [sel(S, 'fam', 'خانواده', [['all', 'همه']].concat(famOpts(L)), ctx), sel(S, 'hz', 'افق', hOpts(), ctx)]),
      rows.length ? table(['دارایی', 'خانواده', 'تاریخ داده', 'قیمت', 'بازهٔ بازده: ۱۰٪ · میانه · ۹۰٪ (قیمت)', 'کف تا سقف محتمل', 'رشد / خنثی / افت', 'رتبهٔ امتیاز جهت در خانواده', 'کف / سقف (عطف)', 'رسیدن به هدف پیش از حد ضرر', 'ارزش انتظاری (واحد s)', 'افت شدید', 'وضعیت خروجی‌ها'], rows.slice(0, +S.lim || 150).map(function (x) { return x.r; })) : P('برای این فیلتر خروجی تأییدشده یا آزمایشی نیست.'),
      P('فقط خروجی‌هایی نشان داده می‌شوند که تأیید یا آزمایشی شده‌اند؛ برچسب هر هدف کنار ردیف است. s = نوسان ۲۰ جلسه × √افق. معاملهٔ استاندارد: هدف +s، حد ضرر −۰٫۵s؛ ارزش انتظاری = احتمال هدف × ۱ − (۱ − احتمال) × ۰٫۵ − هزینه ÷ s. مرتب‌سازی بر پایهٔ ارزش انتظاری.', 'small muted')]); }

  /* ---------- 3 · economic value ---------- */
  var VFA = ['قاعده (احتمال رشد − افت ≥ ۰٫۴)، خرید با قیمت پایانی همان روز', 'همان قاعده، خرید با قیمت بازگشایی روز بعد، بدون خرید در صف خرید', 'آستانهٔ ۰، بازگشایی روز بعد', 'آستانهٔ ۰٫۱', 'آستانهٔ ۰٫۲', 'آستانهٔ ۰٫۳', 'آستانهٔ ۰٫۵', '۲۰٪ بالای امتیاز مدل', 'مقایسه: مومنتوم سادهٔ ۲۰ جلسه (۲۰٪ بالا)'];
  function hist20(L) { var X = L.diag && L.diag.hist20; if (!X) return null; var f = function (z) { return z ? pc(z.sel, 2) + ' / ' + pc(z.all, 2) : '—'; }, e = function (z) { return z ? pc(z.ex, 2) + ' (p ' + f3(z.p) + ')' : '—'; };
    var rows = X.v.map(function (v, i) { return [VFA[i] || v.name, f(v.all), e(v.all), v.all ? v.all.posBlocks : '—', e(v.val), e(v.hold), v.all ? fa(v.all.nTrades, 0) : '—']; }), hk = Object.keys(X.v[1].half), half = X.v[1].half;
    return ctx0.panel('پایش تاریخی قاعدهٔ جهت سهام (افق ۲۰ جلسه) روی کل دورهٔ پیش‌رونده ' + sh(X.oos[0]) + ' تا ' + sh(X.oos[2]), [table(['قاعده', 'بازده خالص هر معامله / ورود بی‌انتخاب', 'برتری (p بوت‌استرپ)', 'بلوک‌های ۲۰ جلسه‌ای مثبت', 'برتری در اعتبارسنجی', 'برتری در نگه‌داشته', 'معامله‌ها'], rows),
      table(['نیم‌سال'].concat(hk), [['برتری قاعدهٔ اجرایی (بازگشایی روز بعد)'].concat(hk.map(function (k) { return pc(half[k].ex, 2); })), ['تعداد معامله'].concat(hk.map(function (k) { return fa(half[k].n, 0); }))]),
      P('هر روز دورهٔ پیش‌رونده یک ورود ممکن است (۲۰ «لایه» هم‌زمان)، پس نتیجه به انتخاب روزهای ورود وابسته نیست. برتری = میانگین بازده خالص سهم‌های انتخاب‌شده منهای میانگین همهٔ ورودهای قابل اجرا در همان روز؛ معناداری با bootstrap بلوکی ۲۰ جلسه‌ای روی تاریخ‌ها. هزینهٔ رفت‌وبرگشت ۲٫۲٪. سوگیری بقا (نبود نمادهای حذف‌شده) کنترل‌نشده است.', 'small muted')]); }
  var ctx0 = null;
  function econTab(ctx) { ctx0 = ctx; var L = ctx.R.L; if (!L) return empty(ctx, 'ارزش اقتصادی'); var rows = [];
    all(L).forEach(function (o) { var e = o.x.econ; if (!e) return; rows.push([(AM.FAM[o.f] || {}).fa, HFA[o.h], o.tg === 'T5' ? 'معاملهٔ استاندارد (هدف/حد ضرر)' : 'جهت سه‌حالته', o.x.sel, stc(o.x.st), o.tg === 'T5' ? pc(e.thr, 0) : fa(e.thr, 2), fa(e.val.n, 0) + ' · ' + pc(e.val.mean, 2), fa(e.hold.n, 0), pc(e.hold.mean, 2), pc(e.hold.win, 0), pc(e.hold.all, 2), pc(e.cost, 2)]); });
    var hp = hist20(L); return ctx.group([hp, ctx.panel('ارزش اقتصادی پس از هزینه (جدا از تأیید آماری)', [table(['خانواده', 'افق', 'قاعده', 'نامزد', 'وضعیت آماری', 'آستانهٔ انتخاب‌شده در اعتبارسنجی', 'اعتبارسنجی: تعداد · میانگین خالص', 'نگه‌داشته: تعداد', 'میانگین خالص هر معامله', 'نرخ برد', 'میانگین همهٔ ورودهای قابل اجرا', 'هزینهٔ رفت‌وبرگشت'], rows),
      P('ورود روی شبکهٔ هر h جلسه؛ در روز قفل صف خرید ورود ممکن فرض نمی‌شود. «همهٔ ورودهای قابل اجرا» یعنی ورود بی‌انتخاب در همان روزها — معیار مقایسه. ارزش اقتصادی در تأیید آماری نقشی ندارد و جدا گزارش می‌شود؛ بازده‌ها ریالی و پیش از تورم‌اند.', 'small muted')])].filter(Boolean)); }

  /* ---------- 4 · live register and H-ECM ---------- */
  function liveTab(ctx) { var L = ctx.R.L, G = U.store.get(AM.LOGK, null), Sx = AV.liveStats(G), rows = Object.keys(Sx).map(function (k) { var p = k.split('|'), x = Sx[k], t = L && L.fam[p[0]] && L.fam[p[0]].h[p[1]] && L.fam[p[0]].h[p[1]].t[p[2]]; return [(AM.FAM[p[0]] || {}).fa, HFA[p[1]], TGFA[p[2]], t ? stc(t.st) : '—', fa(x.n, 0), fa(x.indep, 0), f3(x.skill)]; });
    var E = (G && G.e) || [], ed = E.filter(function (e) { return e.res; }), el = 0, eb = 0; ed.forEach(function (e) { el += e.res.l; eb += e.res.b; });
    return ctx.group([ctx.panel('پایش زنده', [P('ثبت‌شده: ' + fa(G ? G.f.length : 0, 0) + ' · نمره‌خورده: ' + fa(G ? G.f.filter(function (e) { return e.res; }).length : 0, 0) + '. سهام: نمونهٔ ثابت ۱۰٪ (محدودیت حافظهٔ مرورگر).'),
        rows.length ? table(['خانواده', 'افق', 'هدف', 'وضعیت', 'نتیجهٔ نمره‌خورده', 'نتیجهٔ مستقل', 'مهارت زنده در برابر نرخ پایه'], rows) : P('هنوز پیش‌بینی‌ای به موعد نرسیده است.'),
        P('قاعدهٔ تنزل: خروجی تأییدشده‌ای که پس از دست‌کم ۱۰ نتیجهٔ مستقل مهارت زندهٔ منفی داشته باشد، خودکار «آزمایشی» می‌شود (نسخهٔ تازه، قابل بازگشت). ارتقای خودکار وجود ندارد؛ فقط آزمون پیش‌رونده‌ی تازه می‌تواند تأیید بدهد.', 'small muted')]),
      ctx.panel('آزمون آیندهٔ لبهٔ رتبه‌ای سهام (H-RANK)', (function () { var X = AV.rankStats ? AV.rankStats() : null; if (!X || !X.logged) return [P('هنوز چیزی ثبت نشده است. هر بار که پیش‌بینی امروز بازمحاسبه شود، امتیاز همهٔ سهم‌ها پیش از معلوم‌شدن نتیجه ثبت می‌شود.')];
        var out = [], vt = { collect: 'در حال جمع‌آوری؛ تا ۱۰ بلوک ۲۰ جلسه‌ای هیچ نتیجه‌ای گرفته نمی‌شود', confirmed: 'تأییدشده در آزمون آینده‌نگر', 'not-confirmed': 'تأیید نشد (به معنای نبودن لبه نیست)' };
        out.push(P('فرضیه: ۲۰٪ برتر سهم‌ها بر پایهٔ امتیاز مدل، در ۲۰ جلسه بعد بازدهٔ خالص بیشتری از میانگین سهم‌های قابل‌معامله در همان روز دارند. ثبت‌شده از ' + (X.from ? sh(X.from) : '—') + ': ' + fa(X.logged, 0) + ' روز، نمره‌خورده: ' + fa(X.dates, 0) + ' روز، بلوک مستقل ۲۰ روزه: ' + fa(X.blocks, 0) + ' از ۱۰ (نگاه اول) و ۲۳ (نگاه دوم).'));
        out.push(P('وضعیت: ' + vt[X.verdict], X.verdict === 'confirmed' ? '' : 'muted'));
        var rows = Object.keys(X.rules).map(function (k) { var r = X.rules[k]; return r.n ? [r.fa, fa(r.n, 0), pc(r.mean, 2), r.p == null ? '—' : f3(r.p), fa(r.posBlocks, 0) + '/' + fa(r.blocks, 0)] : [r.fa, '0', '—', '—', '—']; });
        out.push(table(['قاعده', 'روز نمره‌خورده', 'لبه در هر معامله (پس از هزینهٔ ۲٫۲٪)', 'p (bootstrap بلوکی)', 'بلوک‌های مثبت'], rows));
        out.push(P('توان آماری: اگر لبهٔ واقعی برابر لبهٔ تاریخی (۱٫۲۸٪) باشد حدود ۶ بلوک (حدود ۶ ماه پس از شروع) کافی است؛ اگر نصف آن باشد حدود ۲۳ بلوک (حدود ۲ سال). پیش‌ثبت: claude/directive-37-edge-preregistration.md. هیچ آستانهٔ زنده‌ای بر پایهٔ این ثبت تغییر نمی‌کند.', 'small muted')); return out; })()),
      ctx.panel('مدل تصحیح خطای طلا (H-ECM، افق ۶۰ جلسه)', (function () { var H = L && L.hecm, X = H && H.hist, out = []; if (!H) return [P('—')];
        out.push(P('وضعیت: ' + (ST[H.st] || ST.none)[0] + '. مدل: لجستیک تجمیعی جهت ۶۰ جلسه بر انحراف قیمت داخلی از انس × دلار (z دویست‌وپنجاه جلسه)، هشت دارایی طلا و سکه. اثر در تصمیم: برای طرح‌های بلندمدت طلا، اگر احتمال رشد دست‌کم ۱۰ واحد زیر نرخ پایه باشد، ورود متوقف می‌شود.'));
        if (X) { var row = function (lab, z) { return z ? [lab, sh(z.from) + ' – ' + sh(z.to), pc(z.skill, 1), f3(z.p), fa(z.indep, 0), z.inMean != null ? pc(z.inMean, 1) + ' (' + fa(z.inTrades, 0) + ')' : '—', pc(z.allMean, 1)] : [lab, '—', '—', '—', '—', '—', '—']; };
          out.push(table(['آزمون تاریخی (پیش‌رونده)', 'دوره', 'مهارت در برابر نرخ پایه', 'p (bootstrap بلوکی)', 'نتیجهٔ مستقل', 'نگهداری فقط با سیگنال: بازده ۶۰ جلسه', 'نگهداری همیشگی'], [row('کل دوره', X.primary.all), row('پیش از دوره‌ای که فرضیه از آن آمد (آزمون پاک‌تر)', X.primary.pre), row('دوره‌ای که فرضیه از آن آمد', X.primary.post)].concat(X.robust.map(function (r) { return row('پایداری: ' + r.label.replace('robustness: ', ''), r.all); }))));
          out.push(P('مهارت در سه دورهٔ پیاپی: ' + X.primary.thirds.map(function (t) { return pc(t.skill, 1); }).join(' | ') + '. ضریب منفی انحراف یعنی وقتی طلای داخلی از برابری انس × دلار گران‌تر است، احتمال رشد ۶۰ جلسهٔ بعد کمتر است.', 'small muted')); }
        var E = (G && G.e) || [], ed = E.filter(function (e) { return e.res; }); out.push(P('ثبت زندهٔ پیش‌بینی‌ها از ۱۴۰۵/۰۸/۳۰: ' + fa(E.length, 0) + ' ثبت، ' + fa(ed.length, 0) + ' نمره‌خورده.', 'small muted')); return out; })())]); }

  /* ---------- 5 · diagnosis of the previous lab ---------- */
  function diagTab(ctx) { var L = ctx.R.L; if (!L || !L.diag) return empty(ctx, 'علت‌یابی'); var D = L.diag.d33, R = L.diag.raw;
    return ctx.group([ctx.panel('چرا آزمایشگاه قبلی تقریباً چیزی تأیید نکرد', [table(['افق', 'نتیجهٔ مستقل هر دارایی (میانه)', 'کمترین مهارت قابل‌کشف با توان ۸۰٪ (میانه)', 'سهام', 'بازارها', 'مهارت اعتبارسنجی مدل منتخب', 'همان مدل در دادهٔ نگه‌داشته', 'خطای کالیبراسیون (ECE)'],
        ['S', 'M', 'L'].map(function (z, i) { var p = D.power[z], o = D.optimism[z]; return [HFA[[5, 20, 60][i]], fa(p.medInd, 0), pc(p.medMDE, 0), pc(p.mdeStock, 0), pc(p.mdeMkt, 0), f3(o.val), f3(o.hold), f3(D.ece[z])]; })),
      P('علت اصلی، طراحی آزمون بود، نه نبود الگو: با ۲ تا ۳۰ نتیجهٔ مستقل برای هر دارایی، فقط مهارت‌های ۸ تا ۳۸ درصدی قابل‌کشف بودند، در حالی که برتری واقعی در بازار معمولاً چند درصد است. انتخاب مدل در اعتبارسنجی هم خوش‌بینانه بود (مهارت منتخب در دادهٔ نگه‌داشته سقوط کرد) و احتمال‌ها کالیبره نبودند.')]),
      ctx.panel('بررسی جزءبه‌جزء', [table(['بخش', 'یافته', 'پیامد در AMMIM'], [
        ['تعداد مشاهدات مستقل', 'هم‌پوشانی بازده‌های h جلسه‌ای: در افق ۶۰، سهم هر سهم ۲ نتیجهٔ مستقل در دادهٔ نگه‌داشته', 'یادگیری و آزمون تجمیعی در سطح خانواده؛ معناداری با bootstrap بلوکی روی تاریخ‌ها'],
        ['نرخ پایه', 'Brier نرخ پایهٔ انباشتی: بازارها ' + [5, 20, 60].map(function (x) { return f3(R.base[x].clim.mkt); }).join(' / ') + '، سهام ' + [5, 20, 60].map(function (x) { return f3(R.base[x].clim.stock); }).join(' / ') + '؛ پایهٔ شرطی بر رژیم بهتر نبود', 'نرخ پایهٔ خود دارایی معیار اصلی ماند؛ پایهٔ شرطی بر رژیم به‌عنوان نامزد مستقل آزموده شد'],
        ['تعریف هدف', 'فقط ' + pc(R.path[5], 0) + '–' + pc(R.path[60], 0) + ' پنجره‌ها ابتدا به‌اندازهٔ s بالا رفتند و منفی بسته شدند', 'شش هدف مستقل: جهت سه‌حالته، چندک بازده، سقف و کف، نقطهٔ عطف، هدف پیش از حد ضرر، افت شدید'],
        ['اطلاعات مقطعی', 'همبستگی رتبه‌ای بازگشت ۲۰ روزه با بازده ۵ روز بعدی در سهام: ' + f3(R.icStocksMR_5.meanIC) + ' (t = ' + fa(R.icStocksMR_5.t, 1) + ' روی ' + fa(R.icStocksMR_5.indepBlocks, 0) + ' بلوک مستقل)', 'رتبهٔ مقطعی روزانهٔ ویژگی‌ها در خانواده‌های چنددارایی'],
        ['قابلیت اجرا', 'روزهای قفل صف در سهام: خرید ' + pc(R.locked.up, 1) + '، فروش ' + pc(R.locked.down, 1), 'ورود در روز قفل صف خرید ممکن فرض نمی‌شود؛ تعادل قفل‌ها ویژگی لایهٔ ۲'],
        ['سوگیری بقا', 'از ۱٬۲۲۹ سهم داده، فقط ۱ نماد بیش از ۳۰ روز معامله نشده؛ یعنی نمادهای حذف‌شده در داده نیستند', 'کنترل‌نشدنی با دادهٔ فعلی؛ نتیجهٔ سهام خوش‌بینانه فرض می‌شود'],
        ['دادهٔ جریان پول', 'دادهٔ حقیقی/حقوقی فقط حدود ۴۸ روز تاریخچه دارد', 'وارد مدل نشد؛ پس از انباشت دست‌کم دو سال قابل آزمون است'],
        ['بنیادی سهام', 'سود، ارزش‌گذاری و جریان نقد در دادهٔ برنامه نیست', 'لایهٔ ۵ سهام فقط بازار، صنعت و دلار است']])]),
      L.diag.stk ? ctx.panel('سهام، افق ۵ جلسه: مهارت از کجا می‌آید (نمونهٔ ' + fa(L.diag.stk.n, 0) + ' سهم، دادهٔ نگه‌داشته)', [table(['هدف', 'AMMIM خطی', 'AMMIM درختی', 'نرخ پایهٔ شرطی بر رژیم', 'خطی، فقط روزهای بدون قفل صف', 'خطی، بدون ویژگی‌های قفل صف'], ['T1', 'T3', 'T4', 'T5', 'T6'].map(function (k) { var a = L.diag.stk.all[k], b = L.diag.stk.nolock[k]; return [TGFA[k], f3(a.lin), f3(a.gbm), f3(a.b1), f3(a.linUnlocked), f3(b.lin)]; })),
        P('بخش بزرگی از مهارت سهام در روزهای قفل صف است (پیش‌بینی ادامهٔ صف یا نرسیدن به هدف وقتی سهم در صف فروش است). در روزهای بدون قفل، مهارت کوچک‌تر ولی همچنان مثبت است؛ با حذف ویژگی‌های قفل، حدود یک‌چهارم مهارت از میان می‌رود. در ارزش اقتصادی، ورود در روز قفل صف خرید ممکن فرض نشده است.', 'small muted')]) : null,
      ctx.panel('صندوق‌های درآمد ثابت: حذف‌شده', [P('به تصمیم شما (۱۴۰۵/۰۹/۱۰) این خانواده از AMMIM حذف شد: قیمت این صندوق‌ها تقریباً قطعی است (انباشت روزانهٔ سود و افت در روز تقسیم؛ نوسان روزانهٔ میانه ۰٫۰۵٪، ۸۸٪ روزها مثبت)، پس «مهارت» مدل در آن‌ها سازوکاری بود، نه فرصت معاملاتی. نه مدل می‌شوند، نه پیش‌بینی، نه در تصمیم اثر دارند. اصلاح آزمون چندگانه همچنان روی همهٔ ۱۸۰ آزمون پیش‌ثبت‌شده حساب شده است تا حذف پس از دیدن نتیجه، آستانهٔ دیگر آزمون‌ها را سهل‌تر نکند.')])]); }

  /* ---------- 6–9 · candidates, regimes, assets, calibration (per family × horizon) ---------- */
  function pickFH(ctx) { var S = ctx.S, L = ctx.R.L, f = L.fam[S.fam] ? S.fam : Object.keys(L.fam)[0], hz = L.fam[f].h[S.hz] ? S.hz : Object.keys(L.fam[f].h)[0]; return { f: f, hz: hz, H: L.fam[f].h[hz],
    bar: h('div', { class: 'row-ctl', style: 'flex-wrap:wrap;gap:.5rem' }, [sel(S, 'fam', 'خانواده', famOpts(L), ctx), sel(S, 'hz', 'افق', hOpts(), ctx)]) }; }
  function candTab(ctx) { var L = ctx.R.L; if (!L) return empty(ctx, 'مقایسهٔ نامزدها'); var X = pickFH(ctx); if (!X.H) return ctx.panel('مقایسهٔ نامزدها', [X.bar, P('نتیجه‌ای نیست.')]);
    var out = [X.bar, P('دورهٔ خروج از نمونه: ' + sh(X.H.oos.from) + ' تا ' + sh(X.H.oos.to) + '؛ دادهٔ نگه‌داشته از ' + sh(X.H.oos.split) + ' · ' + fa(X.H.oos.rows, 0) + ' پیش‌بینی (دارایی × روز).')];
    AM.TG.forEach(function (t) { var T = X.H.t[t.id]; if (!T) return; out.push(h('h4', { text: t.fa + ' — منتخب: ' + (CFA[T.sel] || T.sel) + (T.alt ? ' · جایگزین: ' + T.alt : '') }));
      out.push(table(['نامزد', 'مهارت · اعتبارسنجی', 'مهارت · نگه‌داشته', 'زیان نگه‌داشته', 'وضعیت'], AM.CAND.map(function (c) { var k = T.cand[c.id] || {}; return [(c.id === T.sel ? '★ ' : '') + c.fa, f3(k.v), f3(k.h), isF(k.lossH) ? fa(k.lossH, 4) : '—', c.id === T.sel ? stc(T.st) : '']; })));
      out.push(P('p (bootstrap بلوکی) = ' + f3(T.p) + ' · q (BH) = ' + f3(T.q) + ' · نتیجهٔ مستقل نگه‌داشته = ' + fa(T.indep, 0) + ' · مهارت در سه دورهٔ پیاپی: ' + (T.thirds || []).map(f3).join(' | ') + (T.ece != null ? ' · ECE = ' + f3(T.ece) : '') + (T.cov80 != null ? ' · پوشش بازهٔ ۸۰٪ = ' + pc(T.cov80, 0) : '') + ' · ' + (T.why || ''), 'small muted')); });
    return ctx.panel('مقایسهٔ نامزدها — ' + AM.FAM[X.f].fa + ' · ' + HFA[X.hz], out); }
  function regTab(ctx) { var L = ctx.R.L; if (!L) return empty(ctx, 'رژیم‌ها'); var X = pickFH(ctx); if (!X.H) return ctx.panel('رژیم‌ها', [X.bar]);
    var rows = []; AM.TG.forEach(function (t) { var T = X.H.t[t.id]; if (!T) return; Object.keys(T.reg || {}).forEach(function (g) { var r = T.reg[g]; rows.push([t.fa, AL.RGFA[g], fa(r[0], 0), T.sel + ' ' + f3(r[1]), f3(r[2]), f3(r[3]), X.H.adp && X.H.adp[t.id] ? X.H.adp[t.id][g] || 'B0' : '—']); }); });
    return ctx.panel('عملکرد در رژیم‌های بازار — ' + AM.FAM[X.f].fa + ' · ' + HFA[X.hz], [X.bar, table(['هدف', 'رژیم', 'پیش‌بینی‌ها', 'منتخب', 'AMMIM خطی', 'AMMIM درختی', 'انتخاب مدل تطبیقی در این رژیم'], rows),
      P('مهارت نسبت به نرخ پایه در کل دورهٔ خروج از نمونه، فقط رژیم‌های دارای ۱۰۰ پیش‌بینی یا بیشتر. رژیم روند: بازده ۱۲۰ جلسه به واحد نوسان (بالای ۱ صعودی، زیر −۱ نزولی)؛ نوسان: نسبت نوسان ۲۰ به ۲۵۰ جلسه (بالای ۱٫۲۵ پرنوسان، زیر ۰٫۸ کم‌نوسان).', 'small muted')]); }
  function assetTab(ctx) { var S = ctx.S, L = ctx.R.L; if (!L) return empty(ctx, 'دارایی‌ها'); var X = pickFH(ctx); if (!X.H) return ctx.panel('دارایی‌ها', [X.bar]); var tg = X.H.t[S.tg] ? S.tg : 'T5', T = X.H.t[tg], nm = {}; (L.fam[X.f].keys || []).forEach(function (k) { nm[k[0]] = k[1]; });
    var A = (T && T.asset || []).slice().sort(function (a, b) { return b[2] - a[2]; }), pos = A.filter(function (a) { return a[2] > 0; }).length, show = A.length > 40 ? A.slice(0, 20).concat(A.slice(-20)) : A;
    return ctx.panel('مهارت هر دارایی — ' + AM.FAM[X.f].fa + ' · ' + HFA[X.hz], [X.bar, sel(S, 'tg', 'هدف', AM.TG.map(function (t) { return [t.id, t.fa]; }), ctx),
      T && T.sel !== 'B0' ? P('نامزد منتخب: ' + (CFA[T.sel] || T.sel) + ' · در ' + fa(pos, 0) + ' از ' + fa(A.length, 0) + ' دارایی بهتر از نرخ پایهٔ خود دارایی (کل دورهٔ خروج از نمونه).') : P('برای این هدف نامزدی بهتر از نرخ پایه انتخاب نشد.'),
      show.length ? table(['دارایی', 'پیش‌بینی‌ها', 'مهارت'], show.map(function (a) { return [nm[a[0]] || a[0], fa(a[1], 0), f3(a[2])]; })) : null, A.length > 40 ? P('۲۰ دارایی بالا و ۲۰ دارایی پایین نشان داده شده‌اند.', 'small muted') : null,
      P('مهارت تک‌دارایی نویزی است (به همین دلیل مدل‌ها تجمیعی‌اند)؛ این جدول برای دیدن پراکندگی است، نه انتخاب دارایی.', 'small muted')]); }
  function calTab(ctx) { var L = ctx.R.L; if (!L) return empty(ctx, 'کالیبراسیون'); var X = pickFH(ctx); if (!X.H) return ctx.panel('کالیبراسیون', [X.bar]); var out = [X.bar];
    AM.TG.forEach(function (t) { var T = X.H.t[t.id]; if (!T || !T.rel) return; out.push(h('h4', { text: t.fa + ' — ' + (CFA[T.sel] || T.sel) + ' · ECE ' + f3(T.ece) }));
      out.push(table(['بازهٔ احتمال پیش‌بینی', 'تعداد', 'میانگین احتمال', 'فراوانی واقعی'], T.rel.map(function (b, i) { return b ? [fa(i * 10, 0) + '–' + fa(i * 10 + 10, 0) + '٪', fa(b[0], 0), pc(b[1], 0), pc(b[2], 0)] : null; }).filter(Boolean))); });
    var T2 = X.H.t.T2; if (T2 && T2.cov80 != null) out.push(P('پوشش بازهٔ ۱۰ تا ۹۰٪ بازده در دادهٔ نگه‌داشته: ' + pc(T2.cov80, 0) + ' (هدف ۸۰٪).'));
    return ctx.panel('کالیبراسیون احتمال‌ها (دادهٔ نگه‌داشته) — ' + AM.FAM[X.f].fa + ' · ' + HFA[X.hz], out); }

  /* ---------- 10–12 · architecture, versions, method ---------- */
  function archTab(ctx) { var L = ctx.R.L; if (!L) return empty(ctx, 'معماری'); var rows = Object.keys(L.fam).map(function (f) { var F = L.fam[f], g = {}; F.names.forEach(function (k) { var l = /^rk_/.test(k) ? 'RK' : AM.LAYER.L1.indexOf(k) >= 0 ? 'L1' : AM.LAYER.L2.indexOf(k) >= 0 ? 'L2' : AM.LAYER.L3.indexOf(k) >= 0 ? 'L3' : AM.LAYER.L4.indexOf(k) >= 0 ? 'L4' : 'L5'; (g[l] = g[l] || []).push(k); });
      return [AM.FAM[f].fa, fa(F.n, 0), sh(F.from) + ' – ' + sh(F.to), fa(F.names.length, 0)].concat(['L1', 'L2', 'L3', 'L4', 'L5', 'RK'].map(function (l) { return (g[l] || []).join('، ') || '—'; })); });
    return ctx.group([ctx.panel('خانواده‌ها و ویژگی‌ها', [table(['خانواده', 'دارایی', 'داده', 'تعداد ویژگی', LFA.L1, LFA.L2, LFA.L3, LFA.L4, LFA.L5, LFA.RK], rows)]),
      ctx.panel('یادگیرنده‌ها و نامزدها', [table(['نامزد', 'شرح'], AM.CAND.map(function (c) { return [c.id, c.fa]; })),
        P('همه با یک زیرساخت؛ هر خانواده ویژگی‌ها و پارامترهای خودش را دارد. Ridge (λ = ۱۰ روی ویژگی‌های استانداردشده)، گرادیان‌بوستینگ هیستوگرامی (۶۰ درخت، عمق ۳، نرخ ۰٫۰۸، زیرنمونه ۵۰٪). مدل تطبیقی برای هر رژیم نامزدی از نرخ پایه/خطی/درختی را برمی‌گزیند که در نتایج معلوم‌شدهٔ همان رژیم زیان کمتری داشت. Stacking وزن‌های غیرمنفی روی خطی/درختی/پایه را در هر بازبرازش از ۳٬۰۰۰ نتیجهٔ معلوم‌شدهٔ اخیر برمی‌گزیند؛ مدل‌هایی که خطای هم‌جهت دارند وزن را تقسیم می‌کنند، نه جمع.', 'small muted')])]); }
  function verTab(ctx) { var L = ctx.R.L; if (!L) return empty(ctx, 'نسخه‌ها'); var rows = (L.hist || []).slice().reverse().map(function (x) { return [fa(x.ver, 0), new Date(x.at).toLocaleString('fa-IR'), x.note || '']; });
    var bt = (L.snaps || []).map(function (s) { return h('button', { class: 'btn ghost', type: 'button', text: 'بازگشت به نسخهٔ ' + fa(s.ver, 0), onclick: function () { if (!root.confirm('وضعیت خروجی‌ها به نسخهٔ ' + s.ver + ' برگردد؟')) return; AV.rollback(s.ver); if (Hub.central && Hub.central.refresh) try { Hub.central.refresh({}); } catch (e) { /* ignore */ } ctx.rerender(); } }); });
    return ctx.panel('نسخه‌ها و بازگشت', [P('نسخهٔ فعلی: ' + fa(L.ver, 0) + '. هر تغییر وضعیت (تنزل خودکار یا بازگشت) نسخهٔ تازه می‌سازد؛ پنج وضعیت آخر برای بازگشت نگه داشته می‌شود. مدل‌ها منجمدند و فقط با آزمون پیش‌روندهٔ تازه عوض می‌شوند.'), h('div', { class: 'row-ctl', style: 'flex-wrap:wrap;gap:.5rem' }, bt), rows.length ? table(['نسخه', 'زمان', 'شرح'], rows) : null]); }
  function methTab(ctx) { return ctx.group([ctx.panel('روش (پیش‌ثبت‌شده پیش از دیدن نتیجه)', [table(['گام', 'شرح'], [
      ['هدف‌ها', 'برای هر افق ۵، ۲۰ و ۶۰ جلسه، با s = نوسان ۲۰ جلسه × √افق: جهت سه‌حالته (±۰٫۵s)، چندک‌های ۱۰/۵۰/۹۰٪ بازده بر حسب s، بیشینهٔ بالا و پایین بر حسب s، کف و سقف (حرکت ≥ s در یک جهت بی‌آنکه بیش از ۰٫۲۵s خلاف آن برود)، هدف +s پیش از حد ضرر −۰٫۵s، افت ≥ ۱٫۵s.'],
      ['امتیاز', 'جهت: RPS؛ چندک: زیان pinball؛ سقف/کف: میانگین خطای مطلق؛ سایر: Brier. مهارت = ۱ − زیان مدل ÷ زیان نرخ پایهٔ خود دارایی.'],
      ['پیش‌روی زمانی', 'بازبرازش هر ۱۲۰ جلسه (بازارهای تک‌سری هر ۶۰)، برچسب آموزشی تا تاریخ بازبرازش − h − ۵ (حذف هم‌پوشانی + فاصلهٔ ایمنی). استانداردسازی فقط با دادهٔ آموزشی.'],
      ['تقسیم', '۶۰٪ اول تاریخ‌های خروج از نمونه برای انتخاب، ۴۰٪ آخر دست‌نخورده برای داوری.'],
      ['معناداری', 'تفاوت زیان روزانه (میانگین روی دارایی‌ها) و bootstrap بلوکی متحرک روی تاریخ‌ها (بلوک = بیشینهٔ h و ۱۰، ۲٬۰۰۰ بار) — وابستگی میان دارایی‌ها و هم‌پوشانی افق‌ها رعایت می‌شود. سپس Benjamini–Hochberg روی همهٔ آزمون‌ها.'],
      ['تأیید', 'مهارت مثبت در نگه‌داشته + q < ۰٫۰۵ + مثبت در ۲ از ۳ دورهٔ پیاپی + دست‌کم ۱۰ نتیجهٔ مستقل در نگه‌داشته. هیچ آستانه‌ای پس از دیدن نتیجه تغییر نکرده است.'],
      ['ارزش اقتصادی', 'جدا گزارش می‌شود و در تأیید نقشی ندارد.']]), P('سند پیش‌ثبت: claude/directive-34-preregistration.md', 'small muted')]),
    ctx.panel('محدودیت‌ها', [table(['موضوع', 'وضعیت'], [['سوگیری بقا', 'فقط نمادهای فعال امروز در داده‌اند؛ نتایج سهام و صندوق‌ها خوش‌بینانه‌اند.'], ['تاریخچهٔ کوتاه', 'سهام از ۱۴۰۰؛ افق ۶۰ جلسه در خانواده‌های تاریخچه‌کوتاه کمتر از ۱۰ نتیجهٔ مستقل دارد و قابل تأیید نیست.'],
      ['تورم', 'بازده‌ها ریالی‌اند؛ نرخ پایه رانش تورمی را جذب می‌کند ولی ارزش اقتصادی واقعی کمتر است.'], ['دادهٔ بنیادی و جریان پول', 'در دسترس نبود یا تاریخچهٔ کافی نداشت.'], ['نقره و شاخص‌های جهانی', 'کمتر از ۷۵۰ جلسه؛ آزموده نشدند.'], ['اجرا', 'قفل صف خرید لحاظ شده؛ عمق دفتر سفارش و اثر قیمتی سفارش بزرگ لحاظ نشده است.']])])]); }

  function W(fn) { return function (ctx) { var r = fn(ctx); return r && r.el && !r.nodeType ? r : ctx.group([r]); }; }
  TK.define({
    id: 'ammim', title: 'AMMIM — adaptive multi-factor market intelligence model', sections: ['desk'], priority: 4, version: 1, storeKey: KEY, noFile: true,
    summary: 'Family models (assets pooled by behaviour) with five feature layers, six forecasting targets per horizon (three-way direction, return quantiles, high/low range, turning points, take-profit-before-stop, drawdown risk), pre-registered walk-forward test with date-block bootstrap and BH; today’s forecasts, live register, automatic demotion, versions; approved outputs brake entries in the central decision.',
    sample: sample, blank: sample, run: run, scenarios: false,
    eyebrow: function () { return 'Analysis · AMMIM'; }, heading: function () { return 'مدل اختصاصی هوشمند بازار (AMMIM)'; }, filename: function () { return 'AMMIM'; },
    kpis: function (ctx) { var c = function () { return counts(ctx.R.L); }; return [
      ['Approved outputs', function () { return fa(c().approved, 0); }, function () { return 'از ' + fa(c().n, 0) + ' آزمون پیش‌ثبت‌شده'; }],
      ['Trial', function () { return fa(c().trial, 0); }, function () { return 'بی‌اثر در تصمیم'; }],
      ['No edge', function () { var o = c(); return fa(o.none + o.rejected, 0); }, function () { return 'نرخ پایه بهتر یا برابر'; }],
      ['Version', function () { return ctx.R.L ? fa(ctx.R.L.ver, 0) : '—'; }, function () { return ctx.R.L ? 'داده تا ' + sh(ctx.R.L.dataTo) : ''; }]]; },
    tabs: [{ group: 'نتیجه', items: [['sum', 'خلاصه و وضعیت', W(sumTab)], ['today', 'پیش‌بینی امروز', W(todayTab)], ['econ', 'ارزش اقتصادی', W(econTab)], ['live', 'پایش زنده و H-ECM', W(liveTab)]] },
      { group: 'تحلیل', items: [['diag', 'علت‌یابی آزمایشگاه قبلی', W(diagTab)], ['cand', 'مقایسهٔ نامزدها', W(candTab)], ['reg', 'رژیم‌ها', W(regTab)], ['asset', 'دارایی‌ها', W(assetTab)], ['cal', 'کالیبراسیون', W(calTab)]] },
      { group: 'مدل و روش', items: [['arch', 'معماری و ویژگی‌ها', W(archTab)], ['ver', 'نسخه‌ها و بازگشت', W(verTab)], ['meth', 'روش، پیش‌ثبت و محدودیت‌ها', W(methTab)]] }]
  });
})(window);
