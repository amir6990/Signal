/* =====================================================================
 * MODEL LAB — directive 33. «آزمایشگاه مقایسه و انتخاب مدل‌ها»: which forecasting model (or combination) is best for each asset and horizon,
 * decided by a walk-forward experiment with a validation segment (selection) and an untouched holdout (the honest test).
 * Reads Hub.modellab. The only output that reaches trading is the central decision's brake from an APPROVED model; everything else is evidence.
 * Views (12): selection matrix · model catalogue and screening · per-asset results · by regime · by horizon · by market · ensembles ·
 *             volatility and range · trading after costs · live register · versions and rollback · method, leakage and limits.
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub; if (!root.document || !Hub || !Hub.toolkit || !Hub.modellab || !Hub.cycles) return;
  var U = Hub.util, h = U.h, TK = Hub.toolkit, ML = Hub.modellab, CY = Hub.cycles, TE = Hub.tradeEngine, KEY = 'hub.modellabUI.v1';
  function isF(x) { return typeof x === 'number' && isFinite(x); }
  var fa = TE ? TE.fa : function (x, d) { return isF(x) ? (+x).toLocaleString('fa-IR', { maximumFractionDigits: d == null ? 2 : d }) : '—'; }, pct = TE ? TE.pct : function (x, d) { return fa(x * 100, d) + '٪'; };
  function f3(x) { return isF(x) ? fa(x, 3) : '—'; } function pc(x, d) { return isF(x) ? pct(x, d == null ? 1 : d) : '—'; }
  var CLS = { stock: 'سهام', fund: 'صندوق', index: 'شاخص', gold: 'طلا و سکه', fx: 'ارز', crypto: 'رمزارز', commodity: 'کالا و انرژی', intl: 'بازار جهانی' };
  var ST = { approved: ['تأییدشده', 'sev-good'], trial: ['آزمایشی — بی‌اثر در تصمیم', 'sev-warn'], rejected: ['ردشده در دادهٔ نگه‌داشته', 'sev-bad'], none: ['بدون مدل تأییدشده', 'sev-info'] };
  var RGFA = { bull: 'صعودی', bear: 'نزولی', flat: 'خنثی', hiVol: 'پرنوسان', midVol: 'نوسان عادی', loVol: 'کم‌نوسان' };
  // the offline deep-learning experiment (LSTM / GRU, tfjs, h = 20, same walk-forward and holdout): filled from scratch/d33/dl.json
  var DL = [{"key":"مثقال طلا","lstm":{"v":{"bss":-0.0483,"p":0.8975},"h":{"bss":-0.022,"p":0.6325}},"gru":{"v":{"bss":-0.0075,"p":0.5768},"h":{"bss":-0.0071,"p":0.546}}},{"key":"دلار آزاد","lstm":{"v":{"bss":0.0143,"p":0.3972},"h":{"bss":-0.0869,"p":0.8934}},"gru":{"v":{"bss":-0.0178,"p":0.631},"h":{"bss":-0.0526,"p":0.7411}}},{"key":"انس جهانی طلا","lstm":{"v":{"bss":-0.0272,"p":0.9743},"h":{"bss":-0.0191,"p":0.6983}},"gru":{"v":{"bss":-0.0128,"p":0.8264},"h":{"bss":-0.0359,"p":0.8657}}},{"key":"بیت‌کوین","lstm":{"v":{"bss":-0.044,"p":0.8701},"h":{"bss":-0.0306,"p":0.8401}},"gru":{"v":{"bss":-0.0706,"p":0.9097},"h":{"bss":0.0015,"p":0.4817}}},{"key":"نفت برنت","lstm":{"v":{"bss":-0.0215,"p":0.7849},"h":{"bss":-0.0108,"p":0.6063}},"gru":{"v":{"bss":-0.0382,"p":0.9396},"h":{"bss":-0.0523,"p":0.857}}},{"key":"فملی","lstm":{"v":{"bss":0.0644,"p":0.1512},"h":{"bss":-0.0208,"p":0.6275}},"gru":{"v":{"bss":0.0868,"p":0.1506},"h":{"bss":0.0372,"p":0.2948}}},{"key":"وبملت","lstm":{"v":{"bss":0.0452,"p":0.1137},"h":{"bss":0.0832,"p":0.0907}},"gru":{"v":{"bss":0.0523,"p":0.1497},"h":{"bss":0.1052,"p":0.069}}},{"key":"شپنا","lstm":{"v":{"bss":0.0024,"p":0.4789},"h":{"bss":0.2135,"p":0.0561}},"gru":{"v":{"bss":0.0425,"p":0.2287},"h":{"bss":0.0554,"p":0.2945}}}];
  function P(t, cls) { return h('p', { class: cls || 'small', 'data-notr': '1', text: t }); }
  function chip(t, cls) { return h('span', { class: 'sev ' + (cls || 'sev-info'), 'data-notr': '1', text: t }); }
  function table(head, rows) { return h('div', { class: 'grid-wrap' }, [h('table', { class: 'grid aud se' }, [h('thead', null, [h('tr', null, head.map(function (t) { return h('th', { class: 'lbl', text: t }); }))]),
    h('tbody', null, rows.map(function (r) { return h('tr', null, r.map(function (c) { return h('td', { 'data-notr': '1' }, [c instanceof Node ? c : document.createTextNode(c == null ? '—' : String(c))]); })); }))])]); }
  function sel(S, k, lab, opts, ctx) { var s = h('select', { class: 'f-sel', 'aria-label': lab }, opts.map(function (o) { return h('option', { value: o[0], text: o[1] }); })); s.value = S[k] != null ? String(S[k]) : opts[0][0];
    s.addEventListener('change', function () { S[k] = s.value; ctx.rerender(); }); return h('label', { class: 'small', 'data-notr': '1' }, [document.createTextNode(lab + ' '), s]); }
  function mfa(id) { return id && ML.MI[id] ? ML.MI[id].fa : '—'; }
  function sh(d) { return d && TE && TE.shamsi ? TE.shamsi(d) : d ? String(d) : '—'; }
  var med = function (a) { var b = a.filter(isF).sort(function (x, y) { return x - y; }); return b.length ? b[b.length >> 1] : null; };
  var mean = function (a) { var s = 0, n = 0; a.forEach(function (x) { if (isF(x)) { s += x; n++; } }); return n ? s / n : null; };

  /* ---------- the assets the lab can test (keys = the central record's keys) ---------- */
  function assetList() { var L = [], m = {}; try { CY.seriesList().forEach(function (x) { if (x.cls === 'index') return; m[x.key] = x; }); } catch (e) { /* no data */ }
    var ser = function (k) { var x = m[k]; return x ? CY.ser(x.rows.filter(function (r) { return r && r.close > 0 && !r.live; })) : null; }, usd = ser('g:price_dollar_rl'), ons = ser('g:ons'), g = null;
    if (usd && ons) { g = { d: [], c: [] }; var k = 0; for (var i = 0; i < usd.n; i++) { while (k + 1 < ons.n && ons.d[k + 1] <= usd.d[i]) k++; if (ons.d[k] <= usd.d[i]) { g.d.push(usd.d[i]); g.c.push(ons.c[k] * usd.c[i]); } } g.n = g.d.length; }
    Object.keys(m).forEach(function (k) { var x = m[k], ir = /^g:/.test(k), ext = null; if (ir) { ext = k === 'g:price_dollar_rl' ? { ons: ons } : k === 'g:ons' ? null : { usd: usd, ons: ons }; if (ext && x.cls === 'gold' && g) ext.gold = g; }
      L.push({ key: k, sym: x.sym, cls: x.cls, rows: x.rows, ext: ext, cost: ir ? 0.01 : 0.002, slip: ir ? 0.005 : 0.001 }); });
    var STK = U.store.get('hub.sigstocks.v1', null), S2 = [];
    if (STK && STK.watch) STK.watch.forEach(function (w) { var d = STK.data[w.symbol], px = d && d.px; if (w.active === false || !px || px.length < 1100 || w.ftype) return; S2.push({ w: w, px: px, liq: px.slice(-120).reduce(function (s, r) { return s + (r.val || 0); }, 0) }); });
    S2.sort(function (a, b) { return b.liq - a.liq; }).slice(0, 40).forEach(function (o) { L.push({ key: 's:' + o.w.symbol, sym: o.w.symbol, cls: 'stock', px: o.px, ext: usd ? { usd: usd } : null, cost: 0.012, slip: 0.005 }); });
    return L; }
  function rowsOf(a) { if (a.rows) return a.rows; var R = a.px.filter(function (r) { return !r.live && r.close > 0; }); if (!TE || !TE.prep) return R; var X = TE.prep(R), o = []; for (var i = 0; i < X.n; i++) o.push({ date: X.d[i], close: X.c[i], high: X.h[i], low: X.l[i], vol: R[i] && R[i].vol }); return o; }

  /* ---------- state, run, background re-test ---------- */
  var JOB = null;   // the running background re-test (one per page)
  function sample() { return { version: 1, tool: 'model-lab', cls: 'all', hz: 'all', st: 'all', asset: '', ahz: 'M', lim: 120 }; }
  function run(S) { var L = ML.load(), ch = [], logged = 0, graded = 0;
    if (!L || !L.mat) ch.push({ level: 'info', msg: 'نتیجهٔ آزمایشگاه هنوز روی این دستگاه نیست؛ از «همگام‌سازی» دریافت می‌شود یا با دکمهٔ «آزمون دوباره» همین‌جا ساخته می‌شود.' });
    // the live register: today's forecast of every approved / trial selection is recorded once per data day and graded when its horizon has passed
    if (L && L.mat) { var M = L.mat.mat; Object.keys(M).forEach(function (k) { var A = L.by[k]; Object.keys(M[k].hz).forEach(function (z) { var e = M[k].hz[z]; if ((e.st === 'approved' || e.st === 'trial') && A && A.to) { ML.logNow(k, M[k].sym, z, e, A.to, null); logged++; } }); });
      var G = U.store.get(ML.LOGK, null), open = {}; (G ? G.f : []).forEach(function (e) { if (!e.res) open[e.key] = 1; });
      if (Object.keys(open).length) { var by = {}; assetList().forEach(function (a) { by[a.key] = a; }); Object.keys(open).forEach(function (k) { if (by[k]) graded += ML.gradeLog(k, rowsOf(by[k])); }); } }
    return { L: L, logged: logged, graded: graded, job: JOB, checks: ch }; }
  function startJob(ctx, force) { if (JOB && !JOB.done) return; var A = assetList(); if (!A.length) { JOB = { done: true, err: 'دادهٔ بازار بارگذاری نشده است.' }; ctx.rerender(); return; }
    A = A.map(function (a) { return a.rows ? a : Object.assign({}, a, { rows: rowsOf(a) }); });
    JOB = { done: false, n: 0, of: A.length, t0: Date.now(), stop: false };
    ML.runAsync(A, { force: force, slice: 35, stop: function () { return JOB.stop; }, progress: function (d, of) { JOB.n = d; JOB.of = of; var el = document.getElementById('ml-prog'); if (el) el.textContent = 'در حال آزمون: ' + fa(d, 0) + ' از ' + fa(of, 0) + ' دارایی · ' + fa((Date.now() - JOB.t0) / 60000, 1) + ' دقیقه'; } })
      .then(function (r) { JOB.done = true; JOB.r = r; if (Hub.central && Hub.central.refresh) try { Hub.central.refresh({ quiet: false }); } catch (e) { Hub.util && Hub.util.errors && Hub.util.errors.log('central refresh after model lab run', e); } ctx.rerender(); }); ctx.rerender(); }
  function jobBar(ctx) { var lite = !!(U.lite && U.lite()), L = ML.load();
    var btn = h('button', { class: 'btn', type: 'button', text: JOB && !JOB.done ? 'توقف آزمون' : 'آزمون دوباره (دارایی‌های قدیمی‌تر از ۱۴ روز)', onclick: function () { if (JOB && !JOB.done) { JOB.stop = true; return; } if (lite && !root.confirm('آزمون کامل روی گوشی کند و پرمصرف است (ده‌ها دقیقه). نتیجهٔ رایانه با همگام‌سازی می‌رسد. ادامه می‌دهید؟')) return; startJob(ctx, false); } });
    var all = h('button', { class: 'btn ghost', type: 'button', text: 'آزمون کامل همهٔ دارایی‌ها', disabled: !!(JOB && !JOB.done), onclick: function () { if (!root.confirm('همهٔ دارایی‌ها از نو آزموده می‌شوند (حدود ۲۵ ثانیه برای هر دارایی روی رایانه). ادامه؟')) return; startJob(ctx, true); } });
    return h('div', { class: 'row-ctl', style: 'flex-wrap:wrap;gap:.5rem;align-items:center' }, [btn, all, h('span', { id: 'ml-prog', class: 'small muted', 'data-notr': '1', text: JOB && !JOB.done ? 'در حال آزمون…' : JOB && JOB.done ? (JOB.err || 'آزمون تمام شد: نسخهٔ ' + fa(JOB.r.ver, 0) + ' · ' + fa(JOB.r.ch, 0) + ' تغییر در وضعیت یا انتخاب') : L ? 'آخرین ساخت جدول: ' + new Date(L.at).toLocaleString('fa-IR') + (L.pending ? ' · ' + fa(L.pending, 0) + ' دارایی در صف' : '') : 'هنوز آزمونی اجرا نشده است' })]); }

  /* ---------- helpers over the stored results ---------- */
  function entries(L, S) { var o = []; if (!L || !L.mat) return o; var M = L.mat.mat; Object.keys(M).forEach(function (k) { var A = L.by[k]; Object.keys(M[k].hz).forEach(function (z) { var e = M[k].hz[z];
      if (S && S.cls && S.cls !== 'all' && M[k].cls !== S.cls) return; if (S && S.hz && S.hz !== 'all' && z !== S.hz) return; if (S && S.st && S.st !== 'all' && e.st !== S.st) return; o.push({ key: k, sym: M[k].sym, cls: M[k].cls, hz: z, e: e, A: A, H: A && A.hz ? A.hz[z] : null }); }); }); return o; }
  function hzFa(z) { var x = ML.HZS.filter(function (q) { return q.id === z; })[0]; return x ? x.fa : z; }
  function filt(S, ctx, L) { var cls = {}; if (L && L.mat) Object.keys(L.mat.mat).forEach(function (k) { cls[L.mat.mat[k].cls] = 1; });
    return h('div', { class: 'row-ctl', style: 'flex-wrap:wrap;gap:.5rem' }, [sel(S, 'cls', 'بازار', [['all', 'همه']].concat(Object.keys(cls).map(function (c) { return [c, CLS[c] || c]; })), ctx),
      sel(S, 'hz', 'افق', [['all', 'همه']].concat(ML.HZS.map(function (z) { return [z.id, z.fa]; })), ctx), sel(S, 'st', 'وضعیت', [['all', 'همه'], ['approved', ST.approved[0]], ['trial', 'آزمایشی'], ['rejected', 'ردشده'], ['none', ST.none[0]]], ctx)]); }
  function empty(ctx, t) { return ctx.panel(t, [jobBar(ctx), P('هنوز نتیجه‌ای نیست. نتیجهٔ آزمون رایانه با همگام‌سازی می‌رسد، یا «آزمون دوباره» را بزنید.')]); }

  /* ---------- 1 · the selection matrix (the main output) ---------- */
  function matTab(ctx) { var S = ctx.S, L = ctx.R.L; if (!L || !L.mat) return empty(ctx, 'جدول انتخاب مدل');
    var E = entries(L, S), cnt = { approved: 0, trial: 0, rejected: 0, none: 0 }; entries(L, null).forEach(function (x) { cnt[x.e.st]++; });
    var o = { approved: 0, trial: 1, rejected: 2, none: 3 }; E.sort(function (a, b) { return o[a.e.st] - o[b.e.st] || (b.e.bssH || -9) - (a.e.bssH || -9) || String(a.sym).localeCompare(String(b.sym), 'fa'); });
    var rows = E.slice(0, +S.lim || 120).map(function (x) { var e = x.e, t = e.tr; return [x.sym, CLS[x.cls] || x.cls, hzFa(x.hz), chip(ST[e.st][0], ST[e.st][1]), mfa(e.sel), mfa(e.alt), f3(e.bssV), f3(e.bssH), f3(e.aucH), isF(e.q) ? f3(e.q) : '—', isF(e.stable) ? fa(e.stable, 0) + ' از ۳' : '—',
      e.now && isF(e.now.p) ? pc(e.now.p, 0) : '—', t ? pc(t.net, 0) + ' / ' + pc(t.bh, 0) : '—', e.why || ''] ; });
    return ctx.group([ctx.panel('جدول انتخاب مدل (دارایی × افق)', [jobBar(ctx),
      P('تأییدشده ' + fa(cnt.approved, 0) + ' · آزمایشی ' + fa(cnt.trial, 0) + ' · ردشده در دادهٔ نگه‌داشته ' + fa(cnt.rejected, 0) + ' · بدون مدل تأییدشده ' + fa(cnt.none, 0) + ' (از ' + fa(cnt.approved + cnt.trial + cnt.rejected + cnt.none, 0) + ' ترکیب دارایی × افق). نسخهٔ جدول: ' + fa(L.ver, 0) + (L.mat.rolled ? ' (بازگشت به نسخهٔ ' + fa(L.mat.rolled, 0) + ')' : '') + '.'),
      filt(S, ctx, L), table(['دارایی', 'بازار', 'افق', 'وضعیت', 'مدل اصلی', 'مدل جایگزین', 'مهارت Brier · اعتبارسنجی', 'مهارت Brier · نگه‌داشته', 'AUC نگه‌داشته', 'q (پس از BH)', 'پایداری', 'احتمال رشد اکنون', 'قاعدهٔ خرید/نقد پس از هزینه / خرید و نگهداری', 'دلیل'], rows),
      E.length > rows.length ? P('نمایش ' + fa(rows.length, 0) + ' از ' + fa(E.length, 0) + ' ردیف؛ فیلتر را تنگ‌تر کنید.', 'small muted') : null,
      P('مهارت Brier = ۱ − Brier مدل ÷ Brier معیار اقلیمی (فراوانی تاریخی رشد تا همان روز). مثبت یعنی بهتر از «حدس با نرخ پایه». انتخاب فقط در دورهٔ اعتبارسنجی (۷۰٪ اول خروج از نمونه) انجام می‌شود و دادهٔ نگه‌داشته (۳۰٪ آخر) هیچ نقشی در انتخاب ندارد. فقط «تأییدشده» در تصمیم مرکزی اثر دارد و آن هم فقط به‌صورت ترمز ورود.', 'small muted')])]); }

  /* ---------- 2 · catalogue and screening ---------- */
  function catTab(ctx) { var L = ctx.R.L, use = {}, appr = {}; entries(L, null).forEach(function (x) { if (x.e.sel) { use[x.e.sel] = (use[x.e.sel] || 0) + 1; if (x.e.st === 'approved') appr[x.e.sel] = (appr[x.e.sel] || 0) + 1; } });
    var rows = ML.M.concat(ML.EN).map(function (m) { return [m.fa, m.fam, fa(m.cx, 0), m.need === 'vol' ? 'فقط دارایی‌های دارای حجم' : m.need === 'ext' ? 'دارایی‌های داخلی (با دلار/انس)' : m.need === 'ecm' ? 'طلا و سکهٔ داخلی' : 'همه', fa(use[m.id] || 0, 0), fa(appr[m.id] || 0, 0)]; });
    return ctx.group([ctx.panel('مدل‌های اجراشده', [table(['مدل', 'خانواده', 'پیچیدگی (برای ترجیح مدل ساده‌تر)', 'دامنه', 'دفعات انتخاب در اعتبارسنجی', 'دفعات تأیید'], rows),
      P('ویژگی‌ها همه علّی‌اند (فقط از داده تا همان روز): بازده ۱، ۵، ۲۰، ۶۰ و ۱۲۰ جلسه، نوسان ۲۰ و ۶۰، نسبت نوسان، z-score بیستم، RSI۱۴، فاصله از سقف و کف ۲۵۰ روزه، شیب میانگین ۲۰/۶۰، جایگاه در کانال دانچیان، نسبت روزهای مثبت، z حجم. وظایف نوسان و محدوده با تاریخی، EWMA و GARCH(1,1) جداگانه سنجیده می‌شوند.', 'small muted')]),
      ctx.panel('روش‌هایی که این‌جا اجرا نمی‌شوند (غربال پیش از آزمون)', [table(['روش', 'دلیل'], ML.SCREEN)])]); }

  /* ---------- 3 · per-asset results ---------- */
  function assetTab(ctx) { var S = ctx.S, L = ctx.R.L; if (!L || !L.by) return empty(ctx, 'نتایج بک‌تست هر دارایی'); var keys = Object.keys(L.by).filter(function (k) { return L.by[k].ok; });
    if (!keys.length) return empty(ctx, 'نتایج بک‌تست هر دارایی'); var k = keys.indexOf(S.asset) >= 0 ? S.asset : keys[0], A = L.by[k], H = A.hz[S.ahz] || A.hz.M || A.hz[Object.keys(A.hz)[0]];
    var bar = h('div', { class: 'row-ctl', style: 'flex-wrap:wrap;gap:.5rem' }, [sel(S, 'asset', 'دارایی', keys.map(function (x) { return [x, L.by[x].sym + ' · ' + (CLS[L.by[x].cls] || L.by[x].cls)]; }), ctx), sel(S, 'ahz', 'افق', ML.HZS.map(function (z) { return [z.id, z.fa]; }), ctx)]);
    if (!H) return ctx.panel('نتایج بک‌تست — ' + A.sym, [bar, P('برای این افق نتیجه‌ای نیست.')]);
    var ids = Object.keys(H.rows).sort(function (a, b) { var x = H.rows[a].v, y = H.rows[b].v; return (y ? y.bss : -9) - (x ? x.bss : -9); });
    var rows = ids.map(function (id) { var r = H.rows[id], v = r.v || {}, o = r.h || {}; return [(id === H.sel ? '★ ' : id === H.alt ? '☆ ' : '') + mfa(id), (ML.MI[id] || {}).fam, f3(v.bss), r.dmV ? f3(r.dmV.p) : '—', f3(o.bss), r.dmH ? f3(r.dmH.p) : '—', f3(o.auc), f3(o.ll), f3(o.ece), pc(o.acc, 0), f3(o.maeR), f3(o.r2), (r.th || []).map(f3).join(' | ')]; });
    return ctx.group([ctx.panel('نتایج بک‌تست — ' + A.sym + ' · ' + hzFa(S.ahz), [bar,
      P('دادهٔ ' + sh(A.from) + ' تا ' + sh(A.to) + ' (' + fa(A.n, 0) + ' جلسه). خروج از نمونه: ' + fa(H.nOOS, 0) + ' پیش‌بینی از ' + sh(H.valFrom) + '؛ اعتبارسنجی ' + fa(H.nVal, 0) + '، نگه‌داشته ' + fa(H.nHold, 0) + ' از ' + sh(H.holdFrom) + ' تا ' + sh(H.to) + '. مدل‌ها هر ۲۰ جلسه (درختی و عصبی هر ۶۰ جلسه) فقط با دادهٔ گذشته دوباره برازش شده‌اند.'),
      table(['مدل (★ اصلی، ☆ جایگزین)', 'خانواده', 'مهارت Brier · اعتبارسنجی', 'p آزمون DM (اعتبارسنجی)', 'مهارت Brier · نگه‌داشته', 'p آزمون DM (نگه‌داشته)', 'AUC', 'Log loss', 'خطای کالیبراسیون (ECE)', 'دقت جهت', 'MAE ÷ گام تصادفی', 'R² بازده', 'مهارت در سه دورهٔ پیاپی'], rows),
      P('p آزمون Diebold–Mariano یک‌طرفه با واریانس Newey–West (تأخیر h−1 به‌خاطر هم‌پوشانی بازده‌های h جلسه‌ای). MAE ÷ گام تصادفی زیر ۱ یعنی پیش‌بینی اندازهٔ بازده بهتر از «صفر» بوده است.', 'small muted')])]); }

  /* ---------- 4 · by regime ---------- */
  function regTab(ctx) { var S = ctx.S, L = ctx.R.L; if (!L || !L.by) return empty(ctx, 'مقایسه در رژیم‌های بازار'); var agg = {}, KR = ['bull', 'bear', 'flat', 'hiVol', 'midVol', 'loVol'];
    Object.keys(L.by).forEach(function (k) { var A = L.by[k]; if (!A.ok || (S.cls !== 'all' && A.cls !== S.cls)) return; Object.keys(A.hz).forEach(function (z) { if (S.hz !== 'all' && z !== S.hz) return; var H = A.hz[z]; Object.keys(H.rows).forEach(function (id) { var r = H.rows[id]; KR.forEach(function (g) { var x = r.rg && r.rg[g]; if (!x) return; var o = ((agg[id] = agg[id] || {})[g] = (agg[id] || {})[g] || []); o.push(x[1]); }); }); }); });
    var rows = Object.keys(agg).filter(function (id) { return id !== 'clim'; }).map(function (id) { return [mfa(id)].concat(KR.map(function (g) { var a = agg[id][g]; if (!a || !a.length) return '—'; var m = mean(a), w = a.filter(function (v) { return v > 0; }).length / a.length; return f3(m) + ' · ' + pct(w, 0) + ' مثبت'; })); });
    return ctx.group([ctx.panel('عملکرد مدل‌ها در رژیم‌های مختلف بازار', [filt(S, ctx, L), table(['مدل'].concat(KR.map(function (g) { return RGFA[g]; })), rows),
      P('هر خانه: میانگین مهارت Brier مدل در روزهایی از کل دورهٔ خروج از نمونه که بازار در آن رژیم بود (فقط خانه‌های با ۴۰ پیش‌بینی یا بیشتر) و سهم دارایی‌هایی که در آن رژیم از معیار بهتر بوده‌اند. رژیم روند: بازده ۱۲۰ جلسه به واحد نوسان خودش (بالای ۱ صعودی، زیر −۱ نزولی)؛ رژیم نوسان: نسبت نوسان ۶۰ به ۲۵۰ جلسه (بالای ۱٫۲۵ پرنوسان، زیر ۰٫۸ کم‌نوسان). هر دو فقط از دادهٔ تا همان روز.', 'small muted')])]); }

  /* ---------- 5 · by horizon, 6 · by market ---------- */
  function groupStats(L, keyOf) { var G = {}; entries(L, null).forEach(function (x) { var g = keyOf(x), o = G[g] = G[g] || { n: 0, st: { approved: 0, trial: 0, rejected: 0, none: 0 }, sel: {}, bh: [], best: [] }; o.n++; o.st[x.e.st]++; if (x.e.sel) { o.sel[x.e.sel] = (o.sel[x.e.sel] || 0) + 1; o.bh.push(x.e.bssH); }
      if (x.H) { var b = null; Object.keys(x.H.rows).forEach(function (id) { var r = x.H.rows[id]; if (id !== 'clim' && r.h && (!b || r.h.bss > b.bss)) b = { id: id, bss: r.h.bss }; }); if (b) o.best.push(b); } }); return G; }
  function grpRows(G, lab) { return Object.keys(G).map(function (g) { var o = G[g], top = Object.keys(o.sel).sort(function (a, b) { return o.sel[b] - o.sel[a]; }).slice(0, 3).map(function (id) { return mfa(id) + ' (' + fa(o.sel[id], 0) + ')'; }).join('، '), bc = {};
      o.best.forEach(function (b) { bc[b.id] = (bc[b.id] || 0) + 1; }); var bt = Object.keys(bc).sort(function (a, b) { return bc[b] - bc[a]; }).slice(0, 2).map(function (id) { return mfa(id) + ' (' + fa(bc[id], 0) + ')'; }).join('، ');
      return [lab(g), fa(o.n, 0), fa(o.st.approved, 0), fa(o.st.trial, 0), fa(o.st.rejected, 0), fa(o.st.none, 0), top || '—', f3(mean(o.bh)), bt || '—']; }); }
  var GHEAD = ['گروه', 'ترکیب‌ها', 'تأییدشده', 'آزمایشی', 'ردشده', 'بدون مدل', 'پرتکرارترین انتخاب اعتبارسنجی', 'میانگین مهارت نگه‌داشتهٔ مدل انتخابی', 'بهترین در نگه‌داشته (پس از دیدن نتیجه — فقط برای مقایسه)'];
  function hzTab(ctx) { var L = ctx.R.L; if (!L || !L.mat) return empty(ctx, 'مقایسه بر اساس افق'); return ctx.panel('مقایسه بر اساس افق زمانی', [table(GHEAD, grpRows(groupStats(L, function (x) { return x.hz; }), hzFa)),
    P('ستون آخر عمداً «پس از دیدن نتیجه» است: نشان می‌دهد اگر کسی مدل را با دادهٔ نگه‌داشته انتخاب می‌کرد، چه مدلی برنده به نظر می‌رسید. این عدد برای تصمیم استفاده نمی‌شود، چون همان سوگیری انتخاب است.', 'small muted')]); }
  function mkTab(ctx) { var L = ctx.R.L; if (!L || !L.mat) return empty(ctx, 'مقایسه بر اساس بازار'); return ctx.panel('مقایسه بر اساس بازار و نوع دارایی', [table(GHEAD, grpRows(groupStats(L, function (x) { return x.cls; }), function (c) { return CLS[c] || c; }))]); }

  /* ---------- 7 · ensembles ---------- */
  function enTab(ctx) { var L = ctx.R.L; if (!L || !L.mat) return empty(ctx, 'مدل‌های ترکیبی'); var rows = [];
    ML.HZS.forEach(function (z) { var E = entries(L, { hz: z.id }), sv = []; E.forEach(function (x) { if (x.H && x.e.sel && x.H.rows[x.e.sel].h) sv.push(x.H.rows[x.e.sel].h.bss); });
      ML.EN.forEach(function (en) { var a = [], beat = 0, nb = 0; E.forEach(function (x) { var r = x.H && x.H.rows[en.id]; if (!r || !r.h) return; a.push(r.h.bss); var s = x.e.sel && x.H.rows[x.e.sel].h; if (s) { nb++; if (r.h.bss > s.bss) beat++; } });
        rows.push([z.fa, en.fa, f3(mean(a)), pct(a.filter(function (v) { return v > 0; }).length / Math.max(1, a.length), 0), nb ? pct(beat / nb, 0) + ' (' + fa(nb, 0) + ')' : '—']); });
      rows.push([z.fa, 'مدل انتخاب‌شده در اعتبارسنجی (برای مقایسه)', f3(mean(sv)), pct(sv.filter(function (v) { return v > 0; }).length / Math.max(1, sv.length), 0), '—']); });
    return ctx.panel('عملکرد مدل‌های ترکیبی در دادهٔ نگه‌داشته', [table(['افق', 'ترکیب', 'میانگین مهارت Brier', 'سهم دارایی‌های بهتر از معیار', 'بهتر از مدل تکیِ انتخاب‌شده'], rows),
      P('وزن‌های ترکیب فقط از پیش‌بینی‌هایی ساخته می‌شوند که نتیجه‌شان تا همان روز معلوم شده بود (پیش‌بینی‌های h جلسه قبل): هم‌وزن، وزن عکس Brier، Stacking لجستیک (بازبرازش هر ۲۰ جلسه روی ۱۰۰۰ نتیجهٔ آخر)، DMA با فراموشی ۰٫۹۹، ترکیب متخصصان بر پایهٔ رژیم و انتخاب تطبیقی بهترین مدل ۲۵۰ نتیجهٔ اخیر.', 'small muted')]); }

  /* ---------- 8 · volatility and range ---------- */
  function volTab(ctx) { var L = ctx.R.L; if (!L || !L.by) return empty(ctx, 'نوسان و محدوده'); var rows = [];
    ML.HZS.forEach(function (z) { var acc = { hist: [], ewma: [], garch: [] }, cov = { hist: [], ewma: [], garch: [] }, win = { hist: 0, ewma: 0, garch: 0 };
      Object.keys(L.by).forEach(function (k) { var H = L.by[k].ok && L.by[k].hz[z.id], v = H && H.vol; if (!v) return; var b = null; Object.keys(acc).forEach(function (m) { if (v[m]) { acc[m].push(v[m].qlike); cov[m].push(v[m].cov80); if (!b || v[m].qlike < v[b].qlike) b = m; } }); if (b) win[b]++; });
      [['hist', 'نوسان تاریخی ۶۰ جلسه'], ['ewma', 'EWMA (λ = ۰٫۹۴، RiskMetrics)'], ['garch', 'GARCH(1,1) با درست‌نمایی بیشینه']].forEach(function (m) { rows.push([z.fa, m[1], f3(med(acc[m[0]])), pc(med(cov[m[0]]), 0), fa(win[m[0]], 0)]); }); });
    return ctx.panel('پیش‌بینی نوسان و محدودهٔ قیمت (دادهٔ نگه‌داشته)', [table(['افق', 'روش', 'میانهٔ QLIKE (کمتر بهتر)', 'میانهٔ پوشش بازهٔ ۸۰٪ (هدف ۸۰٪)', 'دفعات بهترین'], rows),
      P('QLIKE معیار استاندارد مقایسهٔ پیش‌بینی واریانس است و در برابر خطای اندازه‌گیری نوسان واقعی مقاوم است (Patton، Journal of Econometrics، ۲۰۱۱). پوشش زیر ۸۰٪ یعنی بازه‌ها تنگ‌تر از واقعیت‌اند؛ دنبالهٔ پهن بازده‌ها معمولاً همین را ایجاد می‌کند.', 'small muted')]); }

  /* ---------- 9 · trading after costs ---------- */
  function trTab(ctx) { var S = ctx.S, L = ctx.R.L; if (!L || !L.mat) return empty(ctx, 'معامله پس از هزینه'); var E = entries(L, S).filter(function (x) { return x.e.sel && x.e.tr; });
    E.sort(function (a, b) { return (b.e.tr.net - b.e.tr.bh) - (a.e.tr.net - a.e.tr.bh); });
    var rows = E.slice(0, +S.lim || 120).map(function (x) { var t = x.e.tr; return [x.sym, hzFa(x.hz), chip(ST[x.e.st][0], ST[x.e.st][1]), mfa(x.e.sel), pc(t.net, 0), pc(t.bh, 0), f3(t.sharpe), f3(t.sortino), pc(t.mdd, 0), f3(t.pf), pc(t.win, 0), fa(t.trades, 0), pc(t.expo, 0)]; });
    var better = E.filter(function (x) { return x.e.tr.net > x.e.tr.bh; }).length;
    return ctx.panel('قاعدهٔ معاملاتی ساده روی دادهٔ نگه‌داشته، پس از هزینه', [filt(S, ctx, L), P('از ' + fa(E.length, 0) + ' ترکیب دارای مدل انتخابی، در ' + fa(better, 0) + ' مورد قاعده از خرید و نگهداری بهتر بوده است.'),
      table(['دارایی', 'افق', 'وضعیت', 'مدل', 'بازده خالص قاعده', 'خرید و نگهداری', 'شارپ', 'سورتینو', 'بیشینهٔ افت', 'ضریب سود', 'نرخ برد', 'تعداد معامله', 'زمان در بازار'], rows),
      P('قاعده: هر h جلسه، اگر احتمال رشد بالای ۵۵٪ باشد خرید (یا نگهداری)، وگرنه نقد. هزینهٔ رفت‌وبرگشت: سهام ۱٫۲٪ کارمزد + ۲ × ۰٫۵٪ لغزش؛ طلا و ارز داخلی ۱٪ + ۲ × ۰٫۵٪؛ بازارهای جهانی و رمزارز ۰٫۲٪ + ۲ × ۰٫۱٪ (فرض این آزمون). اثر صف و حد نوسان روزانه جدا مدل نشده است. این قاعده برای مقایسهٔ مدل‌هاست، نه طرح معاملاتی.', 'small muted')]); }

  /* ---------- 10 · the live register ---------- */
  function liveTab(ctx) { var G = U.store.get(ML.LOGK, null), F = G ? G.f : [], done = F.filter(function (e) { return e.res; }), R = ctx.R;
    var st = function (a) { var b = mean(a.map(function (e) { return e.res.brier; })), c = mean(a.map(function (e) { return Math.pow(0.5 - e.res.up, 2); })), hit = a.filter(function (e) { return (e.p > 0.5) === (e.res.up === 1); }).length; return [fa(a.length, 0), f3(b), f3(c), a.length ? pct(hit / a.length, 0) : '—']; };
    var rows = [['همه'].concat(st(done)), ['فقط تأییدشده'].concat(st(done.filter(function (e) { return e.st === 'approved'; }))), ['فقط آزمایشی'].concat(st(done.filter(function (e) { return e.st === 'trial'; })))];
    var last = F.slice(-40).reverse().map(function (e) { return [e.sym, hzFa(e.hz), sh(e.d), mfa(e.sel), ST[e.st] ? ST[e.st][0] : e.st, pc(e.p, 0), e.res ? (e.res.up ? 'رشد' : 'افت') + ' · Brier ' + f3(e.res.brier) : 'در انتظار ' + fa(e.h, 0) + ' جلسه']; });
    return ctx.group([ctx.panel('پایش زنده (ثبت پیش از وقوع)', [P('ثبت‌شده: ' + fa(F.length, 0) + ' · نمره‌خورده: ' + fa(done.length, 0) + (R.logged ? ' · این اجرا ' + fa(R.logged, 0) + ' پیش‌بینی بررسی شد' : '') + (R.graded ? ' · ' + fa(R.graded, 0) + ' نتیجهٔ تازه' : '')),
      table(['گروه', 'نمره‌خورده', 'Brier مدل', 'Brier «۵۰٪»', 'دقت جهت'], rows), P('هر پیش‌بینی مدل تأییدشده یا آزمایشی، یک بار برای هر روز داده و پیش از معلوم‌شدن نتیجه ثبت می‌شود و پس از h جلسه نمره می‌گیرد. این همان آزمون بیرون از نمونهٔ واقعی است؛ اگر Brier زنده از معیار بدتر شود، آزمون دوبارهٔ بعدی وضعیت را پایین می‌آورد.', 'small muted')]),
      ctx.panel('آخرین ثبت‌ها', [last.length ? table(['دارایی', 'افق', 'تاریخ داده', 'مدل', 'وضعیت', 'احتمال رشد', 'نتیجه'], last) : P('هنوز ثبتی نیست.')])]); }

  /* ---------- 11 · versions and rollback ---------- */
  function verTab(ctx) { var L = ctx.R.L; if (!L) return empty(ctx, 'نسخه‌ها و بازگشت');
    var rows = (L.hist || []).slice().reverse().map(function (x) { return [fa(x.ver, 0), new Date(x.at).toLocaleString('fa-IR'), x.rb ? 'بازگشت به نسخهٔ ' + fa(x.rb, 0) : fa(x.n, 0) + ' تغییر', (x.ch || []).slice(0, 6).map(function (c) { return c.sym + ' ' + c.hz + ': ' + (c.a || '—') + ' ← ' + c.b; }).join(' · ')]; });
    var snaps = (L.snaps || []).map(function (s) { return h('button', { class: 'btn ghost', type: 'button', text: 'بازگشت به نسخهٔ ' + fa(s.ver, 0) + ' (' + new Date(s.at).toLocaleDateString('fa-IR') + ')', onclick: function () { if (!root.confirm('جدول انتخاب به نسخهٔ ' + s.ver + ' برگردد؟ تصمیم مرکزی با همان نسخه دوباره محاسبه می‌شود.')) return; ML.rollback(s.ver); if (Hub.central && Hub.central.refresh) try { Hub.central.refresh({}); } catch (e) { /* ignore */ } ctx.rerender(); } }); });
    return ctx.panel('نسخه‌ها، تغییرات و بازگشت', [P('نسخهٔ فعلی: ' + fa(L.ver, 0) + (L.mat && L.mat.rolled ? ' (فعلاً روی نسخهٔ ' + fa(L.mat.rolled, 0) + ')' : '') + '. نسخهٔ تازه فقط وقتی ساخته می‌شود که وضعیت یا انتخاب دست‌کم یک ترکیب عوض شود. سه نسخهٔ آخر برای بازگشت نگه داشته می‌شوند.'),
      h('div', { class: 'row-ctl', style: 'flex-wrap:wrap;gap:.5rem' }, snaps), rows.length ? table(['نسخه', 'زمان', 'تغییرات', 'نمونه'], rows) : P('تاریخچه‌ای نیست.')]); }

  /* ---------- 12 · method, leakage, limits ---------- */
  function methTab(ctx) { var dl = DL.length ? table(['دارایی', 'LSTM اعتبارسنجی (p)', 'LSTM نگه‌داشته (p)', 'GRU اعتبارسنجی (p)', 'GRU نگه‌داشته (p)'], DL.map(function (r) { var c = function (x) { return f3(x.bss) + ' (' + f3(x.p) + ')'; }; return [r.key, c(r.lstm.v), c(r.lstm.h), c(r.gru.v), c(r.gru.h)]; })) : P('نتیجه‌ای ثبت نشده است.');
    return ctx.group([ctx.panel('روش آزمون', [table(['گام', 'شرح'], [
        ['وظیفه', 'پیش‌بینی احتمال رشد قیمت در ۵، ۲۰ و ۶۰ جلسهٔ بعد (جهت)، اندازهٔ بازده (MAE و R²)، نوسان و بازهٔ قیمت (QLIKE و پوشش)، و قاعدهٔ معاملاتی پس از هزینه.'],
        ['Walk-forward', 'شروع خروج از نمونه از ۳۵٪ تاریخچه (دست‌کم ۶۰۰ جلسه). هر مدل هر ۲۰ جلسه فقط با داده‌ای برازش می‌شود که برچسبش پیش از آن روز کامل شده بود (برچسب آموزشی تا t−h)، بنابراین هیچ هم‌پوشانی با آینده ندارد.'],
        ['اعتبارسنجی و نگه‌داشته', '۷۰٪ اول پیش‌بینی‌های خروج از نمونه برای انتخاب مدل و ترکیب؛ ۳۰٪ آخر دست‌نخورده برای قضاوت نهایی. این دوره‌ها پیش از دیدن نتیجه ثابت شده‌اند.'],
        ['معیار پایه', 'اقلیمی: فراوانی تاریخی رشد تا همان روز. مدلی که از این بهتر نباشد، چیزی بیش از نرخ پایه نمی‌داند.'],
        ['معناداری', 'آزمون Diebold–Mariano با واریانس Newey–West؛ سپس اصلاح Benjamini–Hochberg روی همهٔ ترکیب‌های دارایی × افق به‌عنوان یک خانواده (کنترل آزمون چندگانه).'],
        ['ترجیح سادگی', 'اگر مدل ساده‌تری در اعتبارسنجی هم نامزد باشد و برتری مدل پیچیده‌تر بر آن معنادار نباشد (p ≥ ۰٫۱)، مدل ساده‌تر انتخاب می‌شود.'],
        ['تأیید', 'مهارت مثبت در دادهٔ نگه‌داشته + q < ۰٫۰۵ پس از BH + مهارت مثبت در دست‌کم ۲ دوره از ۳ دورهٔ پیاپی + دست‌کم ۱۰ نتیجهٔ مستقل (بدون هم‌پوشانی) در دادهٔ نگه‌داشته. «آزمایشی»: مهارت مثبت بدون معناداری یا ناپایدار. هیچ‌کدام: «بدون مدل تأییدشده».'],
        ['اثر در تصمیم', 'فقط مدل تأییدشده و فقط به‌صورت ترمز: اگر احتمال رشد افق طرح زیر ۴۵٪ باشد، ورود جدید به «انتظار» تبدیل می‌شود. مدل آزمایشی یا ردشده فقط برچسب است.'],
        ['بازآزمون', 'هر دارایی پس از ۱۴ روز دوباره آزموده می‌شود (روی رایانه، در پس‌زمینه و تکه‌تکه). پیش‌بینی‌های زنده ثبت و نمره می‌شوند.']])]),
      ctx.panel('نشت داده، سوگیری بقا و محدودیت‌ها', [table(['موضوع', 'وضعیت'], [
        ['نشت آینده', 'ویژگی‌ها فقط از داده تا روز t؛ استانداردسازی با میانگین و انحراف همان دادهٔ آموزشی؛ وزن ترکیب‌ها فقط از نتایج معلوم‌شده تا t.'],
        ['سوگیری بقا', 'کنترل‌نشده برای سهام: آزمون روی ۴۰ سهم نقدشوندهٔ امروز است و نمادهای حذف‌شده در دادهٔ برنامه نیستند. نتیجهٔ سهام را باید خوش‌بینانه فرض کرد.'],
        ['توقف و حد نوسان', 'روزهای بدون معامله در دادهٔ روزانه نیستند؛ قفل صف خرید/فروش و حد نوسان روزانه جدا مدل نشده‌اند.'],
        ['هم‌پوشانی برچسب‌ها', 'بازده‌های h جلسه‌ای هم‌پوشانند؛ برای همین آزمون DM با تأخیر h−1 و تعداد مؤثر نمونه در افق ۶۰ جلسه کم است (معناداری در افق بلند سخت‌تر است).'],
        ['بازارهای جهانی', 'شاخص‌های جهانی با کمتر از ۹۰۰ جلسه تاریخچه در این برنامه آزموده نمی‌شوند.']])]),
      ctx.panel('آزمایش یادگیری عمیق (LSTM و GRU، خارج از برنامه)', [P('در Node با TensorFlow.js روی زیرمجموعه‌ای از بازارها، با همان walk-forward و همان تقسیم اعتبارسنجی/نگه‌داشته، افق ۲۰ جلسه، پنجرهٔ ۳۰ جلسه‌ای از ۸ ویژگی، ۱۶ واحد، بازبرازش هر ۲۵۰ جلسه. عدد: مهارت Brier در برابر معیار اقلیمی و p آزمون DM. نتیجه: در هیچ‌یک از ۸ دارایی، هیچ‌کدام در دورهٔ اعتبارسنجی به‌طور معنادار از معیار بهتر نبود (کمترین p = ۰٫۱۱)، پس طبق همان قاعدهٔ انتخاب وارد برنامه نشدند. چند عدد مثبت در دادهٔ نگه‌داشتهٔ سهام (مثلاً GRU در وبملت) بدون معناداری و پس از دیدن نتیجه است و دلیل انتخاب نیست.'), dl]),
      ctx.panel('روش‌های زمان‌محور که در آزمایشگاه خودشان آزموده شده‌اند', [table(['روش', 'نتیجه'], [
        ['چرخه‌های زمانی (کتابخانهٔ چرخه)', 'رهنمود ۳۰: ۴۵۸ آزمون اصلاح‌شده، هیچ‌کدام پس از Holm یا FDR معتبر نماند؛ برای هیچ دارایی × افقی مدل چرخه‌ای تأییدشده نیست. در سطح تجمیعی (کلاس × افق) مهارت مثبت در دادهٔ نگه‌داشته دیده شد (مثلاً بازارها، کوتاه‌مدت ۷٫۶ واحد درصد)، ولی برای تک‌دارایی اثبات‌پذیر نبود.'],
        ['فیبوناچی زمان و قیمت', 'رهنمود ۳۲: نگه‌داشتن قیمت در خطوط بادبزن فیبوناچی با سطح دلخواه فرقی نداشت (۴۴٫۹٪ در برابر ۴۴٫۵٪، p = ۰٫۶۳)؛ پنجره‌های زمانی فیبوناچی از کنترل غیرفیبوناچی بهتر نبودند.'],
        ['اخترشناسی مالی (به‌عنوان فرضیه)', 'رهنمود ۲۴: ۱۶ فرضیهٔ پیش‌ثبت‌شده، ۱۲٬۶۴۲ آزمون روی ۷۹۷ سری؛ پس از FDR صفر مورد معتبر. افزودن ویژگی‌های نجومی در هیچ‌یک از ۸۸ بازار Brier خارج از نمونه را به‌طور معنادار بهتر نکرد.']])])]); }

  function W(fn) { return function (ctx) { var r = fn(ctx); return r && r.el && !r.nodeType ? r : ctx.group([r]); }; }
  TK.define({
    id: 'model-lab', title: 'Model lab (compare and select forecasting models per asset and horizon)', sections: ['desk'], priority: 4, version: 1, storeKey: KEY, noFile: true,
    summary: 'Walk-forward comparison of statistical, market-rule, machine-learning and ensemble forecasters per asset and horizon, selection on a validation segment and the honest test on an untouched holdout with Diebold–Mariano and Benjamini–Hochberg; the selection matrix with primary and alternative model, results and validity; only an approved model can brake an entry in the central decision.',
    sample: sample, blank: sample, run: run, scenarios: false,
    eyebrow: function () { return 'Analysis · Model lab'; }, heading: function () { return 'آزمایشگاه مقایسه و انتخاب مدل‌ها'; }, filename: function () { return 'Model_lab'; },
    kpis: function (ctx) { var c = function () { var o = { approved: 0, trial: 0, rejected: 0, none: 0, n: 0 }; entries(ctx.R.L, null).forEach(function (x) { o[x.e.st]++; o.n++; }); return o; }; return [
      ['Approved', function () { return fa(c().approved, 0); }, function () { return 'از ' + fa(c().n, 0) + ' ترکیب دارایی × افق'; }],
      ['Trial', function () { return fa(c().trial, 0); }, function () { return 'بی‌اثر در تصمیم'; }],
      ['No approved model', function () { var o = c(); return o.n ? pct((o.none + o.rejected) / o.n, 0) : '—'; }, function () { return 'نرخ پایه بهتر یا برابر بود'; }],
      ['Table version', function () { var L = ctx.R.L; return L ? fa(L.ver, 0) : '—'; }, function () { var L = ctx.R.L; return L ? new Date(L.at).toLocaleDateString('fa-IR') : ''; }]]; },
    tabs: [{ group: 'نتیجه', items: [['mat', 'جدول انتخاب مدل', W(matTab)], ['asset', 'نتایج هر دارایی', W(assetTab)], ['tr', 'معامله پس از هزینه', W(trTab)], ['live', 'پایش زنده', W(liveTab)]] },
      { group: 'مقایسه', items: [['reg', 'بر اساس رژیم بازار', W(regTab)], ['hz', 'بر اساس افق', W(hzTab)], ['mk', 'بر اساس بازار', W(mkTab)], ['en', 'مدل‌های ترکیبی', W(enTab)], ['vol', 'نوسان و محدوده', W(volTab)]] },
      { group: 'مدل‌ها و روش', items: [['cat', 'فهرست و غربال مدل‌ها', W(catTab)], ['ver', 'نسخه‌ها و بازگشت', W(verTab)], ['meth', 'روش، نشت و محدودیت‌ها', W(methTab)]] }]
  });
})(window);
