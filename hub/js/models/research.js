/* =====================================================================
 * Research engine dashboard — directive 38. One management view over the stores that already exist (AMMIM, live register, trainer queue):
 * executive overview · selection matrix · walk-forward windows · ranking per task · regimes · forecast accuracy · selection monitor · experiment centre · history · method.
 * It reads; it never recomputes (Hub.research). Nothing here changes the central decision.
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub; if (!root.document || !Hub || !Hub.toolkit || !Hub.ammim || !Hub.research) return;
  var U = Hub.util, h = U.h, TK = Hub.toolkit, AM = Hub.ammim, AL = Hub.ammimlab, RS = Hub.research, TE = Hub.tradeEngine, KEY = 'hub.researchUI.v1';
  function isF(x) { return typeof x === 'number' && isFinite(x); }
  var fa = TE ? TE.fa : function (x, d) { return isF(x) ? (+x).toLocaleString('fa-IR', { maximumFractionDigits: d == null ? 2 : d }) : '—'; };
  function f3(x) { return isF(x) ? fa(x, 3) : '—'; }
  var ST = { approved: ['تأییدشده', 'sev-good'], trial: ['آزمایشی', 'sev-warn'], rejected: ['ردشده', 'sev-bad'], none: ['بدون برتری', 'sev-info'] };
  var HFA = { 1: '۱ جلسه', 5: '۵ جلسه', 10: '۱۰ جلسه', 20: '۲۰ جلسه', 60: '۶۰ جلسه', 120: '۱۲۰ جلسه' }, TGFA = {}; AM.TG.forEach(function (t) { TGFA[t.id] = t.fa; });
  var FA = function (f) { return (AM.FAM[f] || {}).fa || f; };
  function P(t, cls) { return h('p', { class: cls || 'small', 'data-notr': '1', text: t }); }
  function chip(t, cls) { return h('span', { class: 'sev ' + (cls || 'sev-info'), 'data-notr': '1', text: t }); }
  function stc(st) { var s = ST[st] || ST.none; return chip(s[0], s[1]); }
  function table(head, rows) { return h('div', { class: 'grid-wrap' }, [h('table', { class: 'grid aud se' }, [h('thead', null, [h('tr', null, head.map(function (t) { return h('th', { class: 'lbl', text: t }); }))]),
    h('tbody', null, rows.map(function (r) { return h('tr', null, r.map(function (c) { return h('td', { 'data-notr': '1' }, [c instanceof Node ? c : document.createTextNode(c == null ? '—' : String(c))]); })); }))])]); }
  function sel(S, k, lab, opts, ctx) { var s = h('select', { class: 'f-sel', 'aria-label': lab }, opts.map(function (o) { return h('option', { value: o[0], text: o[1] }); })); s.value = S[k] != null && opts.some(function (o) { return o[0] === String(S[k]); }) ? String(S[k]) : opts[0][0];
    s.addEventListener('change', function () { S[k] = s.value; ctx.rerender(); }); return h('label', { class: 'small', 'data-notr': '1' }, [document.createTextNode(lab + ' '), s]); }
  function sh(d) { if (!d) return '—'; if (TE && TE.shamsi) try { return TE.shamsi(d); } catch (e) { /* fall through */ } var s = String(d); return s.slice(0, 4) + '/' + s.slice(4, 6) + '/' + s.slice(6, 8); }
  function empty(ctx, t) { return ctx.panel(t, [P('نتیجهٔ AMMIM هنوز روی این دستگاه نیست؛ با «همگام‌سازی» از رایانه دریافت می‌شود. موتور تحقیق فقط می‌خواند و خودش چیزی محاسبه نمی‌کند.')]); }
  function famOpts(M) { var s = {}; M.forEach(function (m) { s[m.f] = 1; }); return [['all', 'همهٔ کلاس‌ها']].concat(Object.keys(s).map(function (f) { return [f, FA(f)]; })); }
  var HZ_ALL = [['all', 'همهٔ افق‌ها'], ['5', HFA[5]], ['20', HFA[20]], ['60', HFA[60]]], TG_ALL = [['all', 'همهٔ وظایف']].concat(AM.TG.map(function (t) { return [t.id, t.fa]; }));
  function filt(S, M) { return M.filter(function (m) { return (S.fam === 'all' || S.fam == null || m.f === S.fam) && (S.hz === 'all' || S.hz == null || String(m.h) === String(S.hz)); }); }

  /* result levels, never merged: 1 historical (validation), 2 out-of-sample (holdout, BH), 3 live (graded forecasts ≥ 10 independent, skill > 0) */
  function level(r, LV) { var lv = LV[r.f + '|' + r.h + '|' + r.tg]; if (r.st === 'approved' && lv && lv.indep >= 10 && lv.skill > 0) return ['۳ — تأییدشدهٔ زنده', 'sev-good']; if (r.st === 'approved') return ['۲ — خارج از نمونه', 'sev-good']; if (r.st === 'trial') return ['۱ — تاریخی/آزمایشی', 'sev-warn']; return ['—', 'sev-info']; }

  /* 1 · executive overview */
  function sumTab(ctx) { var R = ctx.R; if (!R.L) return empty(ctx, 'نمای اجرایی'); var rows = R.rows, c = { approved: 0, trial: 0, rejected: 0, none: 0 }; rows.forEach(function (r) { c[r.st]++; });
    var fams = {}; rows.forEach(function (r) { fams[r.f] = 1; }); var models = {}; rows.forEach(function (r) { models[r.model] = 1; }); var hl = R.health, lv = Object.keys(R.live).filter(function (k) { return R.live[k].indep >= 10; }).length;
    var kp = [['کلاس‌های دارایی', Object.keys(fams).length], ['آزمایش‌های ثبت‌شده', rows.length], ['تأییدشده', c.approved], ['آزمایشی', c.trial], ['ردشده', c.rejected], ['بدون برتری', c.none], ['مدل‌های منتخب متمایز', Object.keys(models).length], ['مدل با تأیید زنده', lv]];
    return ctx.group([ctx.panel('نمای اجرایی', [h('div', { class: 'row-ctl', style: 'flex-wrap:wrap;gap:.6rem' }, kp.map(function (k) { return h('div', { class: 'kpi', 'data-notr': '1' }, [h('div', { class: 'small muted', text: k[0] }), h('div', { style: 'font-size:1.4rem;font-weight:600', text: fa(k[1], 0) })]); })),
      P('آخرین بازآموزی: ' + new Date(R.L.at).toLocaleDateString('fa-IR') + ' · داده تا ' + sh(R.L.dataTo) + ' · نسخهٔ ' + fa(R.L.ver, 0) + '. «تأییدشده» یعنی مهارت مثبت در دادهٔ نگه‌داشته با اصلاح BH؛ این هنوز تأیید عملیاتی نیست.'),
      h('div', null, hl.items.map(function (i) { return h('div', null, [chip(i.level === 'ok' ? 'سالم' : i.level === 'bad' ? 'خطا' : i.level === 'warn' ? 'هشدار' : 'اطلاع', i.level === 'ok' ? 'sev-good' : i.level === 'bad' ? 'sev-bad' : i.level === 'warn' ? 'sev-warn' : 'sev-info'), document.createTextNode(' ' + i.msg)]); }))]),
      ctx.panel('وضعیت هر کلاس در یک نگاه', [table(['کلاس', 'افق', 'تأییدشده', 'آزمایشی', 'ردشده', 'بدون برتری', 'بهترین خروجی تأییدشده'], R.M.map(function (m) { var b = m.best; return [FA(m.f), HFA[m.h], m.counts.approved, m.counts.trial, m.counts.rejected, m.counts.none, b ? TGFA[b.tg] + ' · ' + b.model + ' · ' + f3(b.skillH) : 'بدون مدل تأییدشده']; }))])]); }

  /* 2 · selection matrix */
  function matTab(ctx) { var R = ctx.R, S = ctx.S; if (!R.L) return empty(ctx, 'ماتریس انتخاب'); var M = filt(S, R.M), rows = [];
    M.forEach(function (m) { AM.TG.forEach(function (t) { var r = m.t[t.id]; if (!r || (S.tg && S.tg !== 'all' && S.tg !== t.id)) return; var lv = level(r, R.live), L2 = R.live[r.f + '|' + r.h + '|' + r.tg];
      rows.push([FA(m.f), HFA[m.h], t.fa, r.st === 'none' ? 'بدون مدل تأییدشده' : r.model, r.alt || '—', f3(r.skillV), f3(r.skillH), r.p != null ? fa(r.p, 3) : '—', r.nPos + '/' + (r.thirds.length || 3), fa(r.indep, 0), stc(r.st), chip(lv[0], lv[1]), L2 ? f3(L2.skill) + ' (' + fa(L2.indep, 0) + ')' : '—']); }); });
    return ctx.panel('ماتریس انتخاب مدل (کلاس × افق × وظیفه)', [h('div', { class: 'row-ctl', style: 'flex-wrap:wrap;gap:.6rem' }, [sel(S, 'fam', 'کلاس', famOpts(R.M), ctx), sel(S, 'hz', 'افق', HZ_ALL, ctx), sel(S, 'tg', 'وظیفه', TG_ALL, ctx)]),
      table(['کلاس', 'افق', 'وظیفه', 'مدل منتخب', 'جایگزین', 'مهارت اعتبارسنجی', 'مهارت خارج از نمونه', 'p', 'ثبات (ثلث‌ها)', 'نتایج مستقل', 'وضعیت', 'سطح', 'مهارت زنده (مستقل)'], rows),
      P('مهارت = ۱ − زیان مدل ÷ زیان نرخ پایهٔ همان دارایی؛ «بدون مدل تأییدشده» یعنی هیچ نامزدی از نرخ پایه بهتر نبوده. سه سطح با هم قاطی نمی‌شوند: ۱ تاریخی، ۲ خارج از نمونه (اصلاح BH)، ۳ زنده (دست‌کم ۱۰ نتیجهٔ مستقل نمره‌خورده و مهارت مثبت).', 'small muted')]); }

  /* 3 · walk-forward windows (structure and skill by third; the per-row path is kept in the trainer output, not in the store) */
  function d2n(d) { var s = String(d); return Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)); }
  function wfTab(ctx) { var R = ctx.R, S = ctx.S; if (!R.L) return empty(ctx, 'پنجره‌های Walk-Forward'); var M = filt(S, R.M).filter(function (m) { return m.f && R.L.fam[m.f].h[m.h].oos && R.L.fam[m.f].h[m.h].oos.from; }), W = 640, ht = 22, y = 0, parts = [];
    M.forEach(function (m) { var F = R.L.fam[m.f], o = F.h[m.h].oos, a = d2n(F.from), b = d2n(o.from), c = d2n(o.split), e = d2n(o.to), sc = function (v) { return 90 + (v - a) / (e - a) * (W - 100); }; var Y = 18 + y * (ht + 26);
      parts.push('<text x="0" y="' + (Y + 14) + '" font-size="11" fill="currentColor" text-anchor="start">' + FA(m.f) + ' · h' + m.h + '</text>',
        '<rect x="' + sc(a) + '" y="' + Y + '" width="' + (sc(b) - sc(a)) + '" height="' + ht + '" fill="#64748b" opacity=".55"><title>آموزش اولیه</title></rect>',
        '<rect x="' + sc(b) + '" y="' + Y + '" width="' + (sc(c) - sc(b)) + '" height="' + ht + '" fill="#3b82f6" opacity=".8"><title>اعتبارسنجی (انتخاب)</title></rect>',
        '<rect x="' + sc(c) + '" y="' + Y + '" width="' + (sc(e) - sc(c)) + '" height="' + ht + '" fill="#10b981" opacity=".85"><title>نگه‌داشته (قضاوت)</title></rect>');
      var best = m.best || m.t.T1 || m.t.T5; if (best && best.thirds && best.thirds.length) { var wd = (sc(e) - sc(b)) / best.thirds.length; best.thirds.forEach(function (v, i) { parts.push('<text x="' + (sc(b) + wd * i + 4) + '" y="' + (Y + ht + 12) + '" font-size="10" fill="' + (v > 0 ? '#10b981' : '#ef4444') + '">' + (v > 0 ? '+' : '') + v.toFixed(3) + '</text>'); }); } y++; });
    var svg = h('div', { 'data-notr': '1' }); svg.innerHTML = '<svg style="direction:ltr" viewBox="0 0 ' + W + ' ' + (30 + y * (ht + 26)) + '" width="100%" role="img" aria-label="پنجره‌های آموزش، اعتبارسنجی و نگه‌داشته">' + parts.join('') + '</svg>';
    return ctx.panel('پنجره‌های آموزش ← اعتبارسنجی ← نگه‌داشته', [h('div', { class: 'row-ctl', style: 'gap:.6rem' }, [sel(S, 'fam', 'کلاس', famOpts(R.M), ctx), sel(S, 'hz', 'افق', HZ_ALL, ctx)]), svg,
      P('خاکستری: آموزش اولیه (پنجره با هر بازبرازش ۲۰ جلسه‌ای گسترش می‌یابد، مدل‌های سنگین ۶۰ جلسه‌ای)؛ آبی ۷۰٪ نخست خارج از نمونه برای انتخاب؛ سبز ۳۰٪ پایانی که فقط برای قضاوت است. اعداد زیر نوار: مهارت بهترین خروجی در ثلث‌های دورهٔ خارج از نمونه. مسیر پیش‌بینی ردیف‌به‌ردیف در خروجی مربی می‌ماند، نه در ذخیره‌گاه برنامه.', 'small muted')]); }

  /* 4 · ranking per task */
  function rankTab(ctx) { var R = ctx.R, S = ctx.S; if (!R.L) return empty(ctx, 'رتبه‌بندی'); var tg = S.tg && S.tg !== 'all' ? S.tg : 'T1', hz = S.hz && S.hz !== 'all' ? S.hz : '20';
    var rows = R.rows.filter(function (r) { return r.tg === tg && String(r.h) === String(hz); }).sort(function (a, b) { return (b.skillH == null ? -9 : b.skillH) - (a.skillH == null ? -9 : a.skillH); });
    var det = null, pick = S.fam && S.fam !== 'all' ? S.fam : (rows[0] && rows[0].f); if (pick) { var H = R.L.fam[pick] && R.L.fam[pick].h[hz], T = H && H.t[tg]; if (T) det = table(['نامزد', 'پیچیدگی', 'مهارت اعتبارسنجی', 'مهارت نگه‌داشته', 'زیان اعتبارسنجی', 'زیان نگه‌داشته', 'منتخب'], Object.keys(T.cand).map(function (cd) { var k = T.cand[cd], ci = AM.CAND[AM.CI[cd]]; return [cd + ' — ' + (ci ? ci.fa : ''), ci ? ci.cx : '—', f3(k.v), f3(k.h), k.lossV, k.lossH, cd === T.sel ? '✓' : (cd === T.alt ? 'جایگزین' : '')]; })); }
    return ctx.panel('رتبه‌بندی بر حسب وظیفه — امتیاز ترکیبی واحد ساخته نمی‌شود', [h('div', { class: 'row-ctl', style: 'flex-wrap:wrap;gap:.6rem' }, [sel(S, 'tg', 'وظیفه', TG_ALL.slice(1), ctx), sel(S, 'hz', 'افق', HZ_ALL.slice(1), ctx), sel(S, 'fam', 'کلاس برای جزئیات', famOpts(R.M), ctx)]),
      table(['رتبه', 'کلاس', 'منتخب', 'مهارت نگه‌داشته', 'ثبات', 'نتایج مستقل', 'وضعیت'], rows.map(function (r, i) { return [fa(i + 1, 0), FA(r.f), r.model, f3(r.skillH), r.nPos + '/' + (r.thirds.length || 3), fa(r.indep, 0), stc(r.st)]; })),
      det ? h('div', null, [P('مقایسهٔ نامزدها — ' + FA(pick) + ' · ' + TGFA[tg] + ' · ' + HFA[hz], 'small'), det]) : P('')]); }

  /* 5 · regimes */
  function regTab(ctx) { var R = ctx.R, S = ctx.S; if (!R.L) return empty(ctx, 'رژیم‌ها'); var f = S.fam && S.fam !== 'all' ? S.fam : Object.keys(R.L.fam)[0], hz = S.hz && S.hz !== 'all' ? S.hz : '20', H = R.L.fam[f] && R.L.fam[f].h[hz], rows = [];
    if (H) AM.TG.forEach(function (t) { var T = H.t[t.id]; if (!T) return; Object.keys(T.reg || {}).forEach(function (g) { var r = T.reg[g]; rows.push([t.fa, AL && AL.RGFA ? AL.RGFA[g] : g, fa(r[0], 0), T.sel + ' ' + f3(r[1]), f3(r[2]), f3(r[3]), H.adp && H.adp[t.id] ? H.adp[t.id][g] || 'B0' : '—']); }); });
    return ctx.panel('عملکرد در رژیم‌های بازار (توصیفی، نه آزمون تأیید)', [h('div', { class: 'row-ctl', style: 'gap:.6rem' }, [sel(S, 'fam', 'کلاس', famOpts(R.M).slice(1), ctx), sel(S, 'hz', 'افق', HZ_ALL.slice(1), ctx)]),
      table(['هدف', 'رژیم', 'پیش‌بینی‌ها', 'منتخب', 'خطی', 'درختی', 'انتخاب تطبیقی'], rows),
      P('رژیم فقط با اطلاعات تا همان روز برچسب می‌خورد (روند: بازده ۱۲۰ جلسه ÷ نوسان؛ نوسان: ۶۰ به ۲۵۰ جلسه؛ شوک: حرکت یک‌روزه بیش از ۴ برابر نوسان ۶۰ جلسه در ۱۰ جلسهٔ اخیر — آزمون علیت در پیش‌ثبت). بریدن برش‌های رژیم تعداد آزمون‌ها را بالا می‌برد، پس هیچ مدلی بر پایهٔ آن‌ها تأیید نمی‌شود. تورم و بحران سیاسی داده‌ٔ سازمان‌یافته ندارند و ادعا نشده‌اند.', 'small muted')]); }

  /* 6 · forecast accuracy (live register) */
  function accTab(ctx) { var R = ctx.R; if (!R.L) return empty(ctx, 'دقت پیش‌بینی‌های ثبت‌شده'); var G = U.store.get(AM.LOGK, null), tot = G && G.f ? G.f.length : 0, graded = G && G.f ? G.f.filter(function (e) { return e.res; }).length : 0;
    var rows = Object.keys(R.live).sort().map(function (k) { var p = k.split('|'), x = R.live[k]; return [FA(p[0]), HFA[p[1]], TGFA[p[2]] || p[2], fa(x.n, 0), fa(x.indep, 0), f3(x.skill), x.indep >= 10 ? (x.skill > 0 ? chip('مثبت', 'sev-good') : chip('منفی — تنزل', 'sev-bad')) : chip('هنوز زود', 'sev-info')]; });
    return ctx.panel('عملکرد پیش‌بینی‌های ثبت‌شده پیش از وقوع', [P('ثبت‌شده: ' + fa(tot, 0) + ' · نمره‌خورده: ' + fa(graded, 0) + '. هر پیش‌بینی با زمان و نسخهٔ مدل پیش از رویداد ثبت می‌شود و پس از افق نمره می‌خورد؛ این تنها شاهد سطح ۳ است.'),
      rows.length ? table(['کلاس', 'افق', 'وظیفه', 'نمره‌خورده', 'مستقل', 'مهارت زنده', 'وضعیت'], rows) : P('هنوز پیش‌بینی نمره‌خورده‌ای نیست (حداقل یک افق باید بگذرد).')]); }

  /* 7 · selection monitor */
  function monTab(ctx) { var R = ctx.R, S = ctx.S; if (!R.L) return empty(ctx, 'پایش انتخاب'); var age = (Date.now() - (R.L.at || 0)) / 864e5, rows = [];
    filt(S, R.M).forEach(function (m) { var r = m.best || m.t.T1; if (!r) return; var lv = R.live[r.f + '|' + r.h + '|' + r.tg], why = r.st === 'approved' ? 'مهارت نگه‌داشته ' + f3(r.skillH) + '، ' + r.nPos + ' از ' + (r.thirds.length || 3) + ' ثلث مثبت، ' + fa(r.indep, 0) + ' نتیجهٔ مستقل' : r.st === 'none' ? 'هیچ نامزدی از نرخ پایه بهتر نبود' : 'نامزد دارای مهارت ولی تأیید نشده';
      var need = r.demoted ? 'بله — تنزل خودکار' : age > 45 ? 'بله — بازآموزی قدیمی' : lv && lv.indep >= 10 && lv.skill < 0 ? 'بله — مهارت زنده منفی' : 'خیر';
      rows.push([FA(m.f), HFA[m.h], TGFA[r.tg], r.model, why, r.alt || '—', f3(r.skillH) + ' / ' + (lv ? f3(lv.skill) : '—'), stc(r.st), need]); });
    return ctx.panel('پایش انتخاب مدل', [h('div', { class: 'row-ctl', style: 'gap:.6rem' }, [sel(S, 'fam', 'کلاس', famOpts(R.M), ctx), sel(S, 'hz', 'افق', HZ_ALL, ctx)]),
      table(['کلاس', 'افق', 'وظیفه', 'مدل منتخب', 'دلیل', 'جایگزین', 'بلندمدت / زنده', 'وضعیت', 'نیاز به ارزیابی مجدد'], rows),
      P('مدل منتخب قبلی در نسخه‌ها و اسنپ‌شات‌های AMMIM می‌ماند و بازگشت ممکن است. تغییر مدل فقط با بازآموزی پیش‌ثبت‌شده انجام می‌شود، نه به‌خاطر چند مشاهدهٔ اخیر.', 'small muted')]); }

  /* 8 · experiment centre (trainer queue) */
  function expTab(ctx) { var R = ctx.R, Q = R.Q, jobs = (Q && Q.jobs) || [];
    return ctx.panel('مرکز آزمایش — مربی پس‌زمینه', [P(Q ? 'آخرین به‌روزرسانی مربی: ' + new Date(Q.at).toLocaleString('fa-IR') + ' · نسخهٔ داده: ' + (Q.dataset || '—') : 'مربی هنوز نتیجه‌ای منتشر نکرده است.'),
      jobs.length ? table(['شناسهٔ آزمایش', 'کلاس', 'افق', 'مجموعهٔ مدل', 'وضعیت', 'زمان اجرا (ثانیه)', 'پیام'], jobs.map(function (j) { return [j.id, FA(j.fam), HFA[j.h] || j.h, j.set, j.status === 'done' ? chip('انجام‌شده', 'sev-good') : j.status === 'error' ? chip('خطا', 'sev-bad') : chip(j.status === 'running' ? 'در حال اجرا' : 'در صف', 'sev-info'), j.ms ? fa(j.ms / 1000, 0) : '—', j.msg || '']; })) : P('صفی نیست.'),
      Q && Q.res && Q.res.length ? ctx.panel('نتایج نامزد d38 (آزمون A: نامزدهای تازه Lasso / ElasticNet / چندکی) — موقت و بدون اثر در تصمیم', [P('خانوادهٔ BH جدا با مخرج ' + fa(Q.bh.total, 0) + ' آزمون پیش‌ثبت‌شده؛ تاکنون ' + fa(Q.bh.run, 0) + ' اجرا شده و بقیه با p = ۱ در مخرج می‌مانند، پس وضعیت‌ها تا اجرای کامل محافظه‌کارانه‌اند و موقت. هیچ‌کدام خودکار به موتور مرکزی وصل نمی‌شود.', 'small muted'),
        table(['کلاس', 'افق', 'وظیفه', 'منتخب', 'مهارت اعتبارسنجی', 'مهارت نگه‌داشته', 'p', 'q', 'مستقل', 'وضعیت', 'نامزد تازه منتخب؟'], Q.res.map(function (r) { return [FA(r.f), HFA[r.h] || r.h, TGFA[r.tg] || r.tg, r.sel, f3(r.skillV), f3(r.skillH), r.p != null ? fa(r.p, 3) : '—', r.q != null ? fa(r.q, 3) : '—', fa(r.indep, 0), stc(r.st), r.ext ? 'بله' : 'خیر']; }))]) : P(''),
      P('اجرای سنگین بیرون از رابط انجام می‌شود (hub-research/trainer.js با Node): صف، توقف و ادامه با فایل‌های نقطه‌ایست؛ آزمایش با شناسهٔ یکسان دوباره اجرا نمی‌شود؛ تغییر داده یا کد شناسهٔ جدید می‌سازد و فقط وابسته‌ها دوباره اجرا می‌شوند. اتصال این نتایج به موتور مرکزی خودکار نیست.', 'small muted')]); }


  /* 8b · final tiers, drift control, agreement, phase 2 */
  var TIERFA = { 'robust': ['پایدار و برتر از مبنای اخیر', 'sev-good'], 'stable (drift control n/a)': ['پایدار (کنترل رانش قابل‌اجرا نیست)', 'sev-info'], 'beats baseline, regime-unstable': ['برتر از مبنا ولی ناپایدار در رژیم', 'sev-warn'], 'drift-like': ['شبیه رانش', 'sev-bad'], 'unchecked': ['کنترل‌نشده', 'sev-info'], 'mechanical (index autocorrelation)': ['مکانیکی (خودهمبستگی شاخص)', 'sev-bad'] }, AGFA = { agree_up: 'توافق صعودی', agree_down: 'توافق نزولی', split: 'اختلاف', weak: 'ضعیف' };
  function finTab(ctx) { var R = ctx.R, Q = R.Q; if (!Q || !Q.fin) return ctx.panel('ردهٔ نهایی، توافق و کنترل‌ها', [P('نتیجهٔ کنترل رانش هنوز منتشر نشده است (hub-research: judge38.js، final38.js، publish38.js).')]);
    var F = Q.fin, S = ctx.S, fam = S.fam && S.fam !== 'all' ? S.fam : null, cells = F.cells.filter(function (c) { return !fam || c.f === fam; }), T = F.tiers || {};
    var out = [ctx.panel('خلاصهٔ رده‌ها', [P('همهٔ این ردیف‌ها «تأییدشدهٔ تاریخی» (holdout) هستند؛ هیچ‌کدام زنده تأیید نشده و هیچ‌کدام به موتور مرکزی وصل نیست. مبنای مقایسه: نرخ پایهٔ ۲۵۰ مشاهدهٔ اخیر همان دارایی (کنترل رانش اسمی) و پایداری در گروه‌های روند و نوسان.', 'small muted'),
      table(['رده', 'تعداد'], Object.keys(TIERFA).filter(function (k) { return T[k]; }).map(function (k) { return [chip(TIERFA[k][0], TIERFA[k][1]), fa(T[k], 0)]; }))]),
      ctx.panel('سلول‌های تأییدشدهٔ AMMIM پس از کنترل', [table(['کلاس', 'افق', 'وظیفه', 'منتخب', 'مهارت نگه‌داشته', 'p برابر مبنای اخیر', 'q', 'پایدار در رژیم', 'p بدون ردیف‌های قفل نوسان', 'رده'], cells.map(function (c) { var t = TIERFA[c.tier] || [c.tier, 'sev-info']; return [FA(c.f), HFA[c.h] || c.h, TGFA[c.tg] || c.tg, c.sel + (c.ext ? ' *' : ''), f3(c.skillH), c.trdP != null ? fa(c.trdP, 3) : '—', c.trdQ != null ? fa(c.trdQ, 3) : '—', c.stable == null ? '—' : c.stable ? 'بله' : 'خیر', c.nolockP != null ? fa(c.nolockP, 3) : '—', chip(t[0], t[1])]; })), P('* = مدل جدید (Lasso / ElasticNet / چندکی). مخرج BH برای این کنترل تعداد آزمون‌های اجراشده (' + fa(F.trdTests, 0) + ') است، نه ۳۷۵؛ دلیل در ضمیمهٔ E پیش‌ثبت.', 'small muted')])];
    if (Q.nom && Q.nom.cells && Q.nom.cells.length) out.push(ctx.panel('نامزدهای ثبت زنده (پیش‌ثبت — وصل نشده)', [P('فقط سلول‌های robust. این فهرست تعهد پیش‌ثبت است، نه سیگنال: هیچ‌کدام به موتور تصمیم وصل نیست. هر نامزد پس از ≥۱۰ نتیجهٔ مستقل زنده و مهارت مثبت در برابر مبنا بررسی می‌شود؛ مهارت منفی = تنزل. وضعیت «انجماد مدل» یعنی ثبت پیش‌بینی زنده هنوز آغاز نشده.'), table(['کلاس', 'افق', 'وظیفه', 'منتخب', 'مهارت نگه‌داشته', 'p برابر مبنای اخیر', 'وضعیت'], Q.nom.cells.filter(function (c) { return !fam || c.f === fam; }).map(function (c) { return [FA(c.f), HFA[c.h] || c.h, TGFA[c.tg] || c.tg, c.sel, f3(c.skillH), c.trdP == null ? '—' : f3(c.trdP), c.freeze === 'd34-register' ? chip('در ثبت زندهٔ d34 (مدل منجمد)', 'sev-good') : c.freeze === 'shadow' ? chip('ثبت سایه (trainer): ' + fa(c.live.logged, 0) + ' ثبت، ' + fa(c.live.indep, 0) + ' مستقل', 'sev-info') : chip('انجماد مدل: منتظر', 'sev-info')]; }))]));
    if (Q.agree && Q.agree.length) out.push(ctx.panel('توافق گروه‌های مدل بر جهت (آخرین پیش‌بینی)', [P('سه گروه: پایه، خطی، درختی. «اختلاف» یعنی دست‌کم دو گروه در جهت مخالف‌اند و عدم‌قطعیت بالاست. غلبهٔ توافق صعودی در همه‌جا نشانهٔ سایهٔ رانش اسمی است.', 'small muted'),
      table(['کلاس', 'افق', 'دارایی', 'میانگین پراکندگی', 'توافق صعودی', 'توافق نزولی', 'اختلاف', 'ضعیف'], Q.agree.filter(function (a) { return !fam || a.f === fam; }).sort(function (a, b) { return a.f < b.f ? -1 : a.f > b.f ? 1 : a.h - b.h; }).map(function (a) { return [FA(a.f), HFA[a.h] || a.h, fa(a.n, 0), a.spread != null ? fa(a.spread, 3) : '—', fa(a.states.agree_up, 0), fa(a.states.agree_down, 0), fa(a.states.split, 0), fa(a.states.weak, 0)]; }))]));
    if (Q.p2 && Q.p2.length) { var P2 = Q.p2.filter(function (r) { return (!fam || r.f === fam) && (r.st === 'approved' || r.st === 'trial'); });
      out.push(ctx.panel('فاز ۲ — مدل‌های هر دارایی (Theta، SARIMA، HAR-RV، GJR، EGARCH)', [P('فقط approved و trial. برای مدل‌های جهت، رانش تنها محک است و هیچ مدلی بر آن نیفزود؛ مدل‌های نوسان از EWMA بهتر نشدند.', 'small muted'), P2.length ? table(['کلاس', 'افق', 'مدل', 'وضعیت', 'مهارت نگه‌داشته', 'p', 'q', 'مستقل'], P2.map(function (r) { return [FA(r.f), HFA[r.h] || r.h, r.m, stc(r.st), f3(r.hold), fa(r.p, 3), r.q != null ? fa(r.q, 3) : '—', fa(r.indep, 0)]; })) : P('موردی نیست.')])); }
    if (Q.cov && Q.cov.length) out.push(ctx.panel('پوشش بازهٔ ۸۰٪ پیش‌بینی نوسان', [P('درصد دفعاتی که بازده افق در بازهٔ ۸۰٪ ناشی از پیش‌بینی واریانس قرار گرفت؛ مقدار ایده‌آل ۸۰٪.', 'small muted'),
      table(['کلاس', 'افق', 'EWMA', 'HAR', 'GJR', 'EGARCH'], Q.cov.filter(function (c) { return !fam || c.fam === fam; }).map(function (c) { var g = function (k) { return c.cov[k] && c.cov[k].cov != null ? fa(100 * c.cov[k].cov, 1) + '٪' : '—'; }; return [FA(c.fam), HFA[c.h] || c.h, g('ewma'), g('har'), g('gjr'), g('egarch')]; }))]));
    if (Q.vr) { var rows = []; Object.keys(Q.vr).forEach(function (f) { Object.keys(Q.vr[f]).forEach(function (h) { Object.keys(Q.vr[f][h]).forEach(function (m) { var r = Q.vr[f][h][m]; rows.push([FA(f), HFA[h] || h, m, f3(r.holdMean), fa(r.p, 3), fa(r.nPos, 0), fa(r.indep, 0)]); }); }); });
      out.push(ctx.panel('آزمون D — VAR / VECM (طلا و ارز)', [P('«|DRIFT» یعنی افزودهٔ مدل بر رانش تنها. VAR/VECM در برابر نرخ پایه برای طلا معنادار است ولی بر رانش نمی‌افزاید.', 'small muted'), table(['کلاس', 'افق', 'مدل', 'مهارت نگه‌داشته', 'p', 'سوم‌های مثبت', 'مستقل'], rows)])); }
    return ctx.panel('ردهٔ نهایی، توافق مدل‌ها و کنترل‌ها', out); }

  /* 9 · history */
  function histTab(ctx) { var R = ctx.R, S = ctx.S; var hs = R.hist.slice().reverse(), fam = S.fam && S.fam !== 'all' ? S.fam : null; if (fam) hs = hs.filter(function (x) { return x.f === fam; });
    return ctx.panel('تاریخچهٔ آزمایش‌ها (ثبت فقط‌افزودنی)', [h('div', { class: 'row-ctl', style: 'gap:.6rem;align-items:center' }, [sel(S, 'fam', 'کلاس', famOpts(R.M), ctx), h('button', { class: 'btn', type: 'button', text: 'ثبت وضعیت فعلی در تاریخچه', onclick: function () { var n = RS.snapshot(); ctx.rerender(); if (U.toast) U.toast(fa(n, 0) + ' شناسهٔ جدید ثبت شد'); } })]),
      P('هر ردیف = شناسه (هش مدل، کلاس، افق، وظیفه، نسخهٔ داده، نسخهٔ موتور). همان شناسه یعنی همان آزمایش قابل‌بازتولید با همان داده.'),
      table(['شناسه', 'کلاس', 'افق', 'وظیفه', 'مدل', 'وضعیت', 'مهارت', 'نسخهٔ داده', 'نسخه', 'ثبت'], hs.slice(0, 400).map(function (x) { return [x.id, FA(x.f), HFA[x.h], TGFA[x.tg] || x.tg, x.model, stc(x.st), f3(x.skill), x.dataset, fa(x.ver, 0), new Date(x.at).toLocaleDateString('fa-IR')]; }))]); }

  /* 10 · method */
  function methTab(ctx) { return ctx.panel('روش، پیش‌ثبت و محدودیت‌ها', [
    P('پیش‌ثبت d38 پیش از هر محاسبه نوشته شده (claude/directive-38-preregistration.md): خانوادهٔ BH جدا با سقف ۳۷۵ آزمون، افق ۱۲۰ و ۶۰ با تاریخچهٔ کوتاه تأییدنشدنی، سه سطح نتیجه، و اینکه هیچ نتیجه‌ای خودکار به موتور مرکزی وصل نمی‌شود.'),
    P('آنچه هست: Walk-Forward پاک‌شده و فاصله‌دار، انتخاب روی ۷۰٪ نخست و قضاوت روی ۳۰٪ پایانی، بوت‌استرپ بلوکی تاریخی، BH، آزمون نشت (۰ تفاوت)، ثبت زندهٔ پیش از رویداد.'),
    P('آنچه نیست یا ناقص است: سوگیری بقا (سهم‌های حذف‌شده در داده نیستند)؛ بدون داده‌ی بنیادی؛ داده‌ی جریان حقیقی/حقوقی فقط ~۴۸ روز؛ بدون داده‌ی درون‌روزی (نوسان واقعی بازه‌ای است)؛ شبکه‌های عمیق در این دور نیستند (LSTM/GRU در d33 معنادار نبود)؛ مسیر پیش‌بینی ردیف‌به‌ردیف فقط در خروجی مربی می‌ماند.'),
    P('کنترل‌های اجراشده (به‌روزرسانی ۲۰۲۶-۱۲-۰۲): مقایسه با نرخ پایهٔ ۲۵۰ مشاهدهٔ اخیر (کنترل رانش اسمی)، پایداری در گروه‌های روند و نوسان، حذف ردیف‌های قفل نوسان در سهام (مهارت سهام در این حالت حدود یک‌سوم می‌شود ولی معنادار می‌ماند، به‌جز چند سلول)، خودهمبستگی شاخص‌ها (AC1≈۰٫۴۱: ساختاری، پس تأییدهای شاخص مکانیکی‌اند)، VAR/VECM، پوشش ۸۰٪ نوسان. کنترل‌نشده می‌ماند: سوگیری بقا و داده‌ی غیرهمزمان اوراق. سطح زنده خالی است؛ «پایدار» یعنی تاریخی، نه تأییدشدهٔ زنده.', 'small muted'),
    P('انتظار از پیش اعلام‌شده: انتخاب تطبیقی در برابر انتخاب ثابت برتری نشان ندهد (d33، d37).')]); }

  function W(fn) { return function (ctx) { var r = fn(ctx); return r && r.el && !r.nodeType ? r : ctx.group([r]); }; }
  function sample() { return { version: 1, tool: 'research', fam: 'all', hz: 'all', tg: 'all' }; }
  function run(S) { var L = RS.ammim(), rows = RS.rows(L), M = RS.matrix(L), live = {}, hist = []; try { live = RS.live(); hist = RS.history(); } catch (e) { /* ignore */ }
    return { L: L, rows: rows, M: M, live: live, hist: hist, Q: RS.queue(), health: RS.health(), checks: L ? [] : [{ level: 'info', msg: 'نتیجهٔ AMMIM هنوز دریافت نشده است.' }] }; }
  TK.define({
    id: 'research', title: 'Adaptive historical model research & selection engine', sections: ['desk'], priority: 3, version: 1, storeKey: KEY, noFile: true,
    intro: 'یک نمای مدیریتی واحد: کدام مدل برای کدام کلاس دارایی، افق و وظیفه، با چه شواهدی، و کجا هیچ مدلی تأیید نشده. فقط می‌خواند؛ هیچ عددی را دوباره حساب نمی‌کند.',
    sample: sample, blank: sample, run: run, scenarios: false,
    eyebrow: function () { return 'Research · model selection'; }, heading: function () { return 'موتور تحقیق و انتخاب مدل'; }, filename: function () { return 'Research-Engine'; },
    kpis: function (ctx) { var c = function () { var o = { a: 0, t: 0, n: 0 }; (ctx.R.rows || []).forEach(function (r) { if (r.st === 'approved') o.a++; else if (r.st === 'trial') o.t++; o.n++; }); return o; }; return [
      ['Approved', function () { return fa(c().a, 0); }, function () { return 'از ' + fa(c().n, 0) + ' آزمون'; }], ['Trial', function () { return fa(c().t, 0); }, function () { return 'بی‌اثر در تصمیم'; }],
      ['Matrix cells', function () { return fa((ctx.R.M || []).length, 0); }, function () { return 'کلاس × افق'; }], ['Data to', function () { return ctx.R.L ? sh(ctx.R.L.dataTo) : '—'; }, function () { return ctx.R.L ? 'نسخهٔ ' + fa(ctx.R.L.ver, 0) : ''; }]]; },
    tabs: [{ group: 'نتیجه', items: [['sum', 'نمای اجرایی', W(sumTab)], ['mat', 'ماتریس انتخاب', W(matTab)], ['rank', 'رتبه‌بندی بر حسب وظیفه', W(rankTab)], ['fin', 'ردهٔ نهایی و توافق', W(finTab)]] },
      { group: 'اعتبار', items: [['wf', 'پنجره‌های Walk-Forward', W(wfTab)], ['reg', 'رژیم‌ها', W(regTab)], ['acc', 'دقت پیش‌بینی‌های ثبت‌شده', W(accTab)], ['mon', 'پایش انتخاب مدل', W(monTab)]] },
      { group: 'عملیات', items: [['exp', 'مرکز آزمایش', W(expTab)], ['hist', 'تاریخچهٔ آزمایش‌ها', W(histTab)], ['meth', 'روش و محدودیت‌ها', W(methTab)]] }]
  });
})(window);
