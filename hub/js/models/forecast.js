/* =====================================================================
 * MARKET FORECASTING CENTER — directive 36. «مرکز پیش‌بینی بازار»: one page that answers, per asset and horizon, where the price is
 * likely to go, the probable range, the odds of a rise or a fall, the probable floor and ceiling, the time window, which model said so
 * and how good that model has been — in plain language. It READS the frozen AMMIM forecasts (Hub.ammimlive) and the historically tested
 * gold ECM model; it never computes a model and never issues a trade signal (signals live in the opportunities centre).
 * Every output shows its validation status: approved (passed the pre-registered holdout test), trial (positive but not proven), or none.
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub; if (!root.document || !Hub || !Hub.toolkit || !Hub.ammim || !Hub.ammimlive) return;
  var U = Hub.util, h = U.h, AM = Hub.ammim, AV = Hub.ammimlive, TE = Hub.tradeEngine, KEY = 'hub.forecastUI.v1';
  function isF(x) { return typeof x === 'number' && isFinite(x); }
  var fa = TE ? TE.fa : function (x, d) { return isF(x) ? (+x).toLocaleString('fa-IR', { maximumFractionDigits: d == null ? 2 : d }) : '—'; };
  function pc(x, d) { return isF(x) ? fa(x * 100, d == null ? 0 : d) + '٪' : '—'; }
  function px(x) { return isF(x) ? fa(x, x >= 1000 ? 0 : x >= 10 ? 2 : 4) : '—'; }
  function sh(d) { if (!d) return '—'; if (TE && TE.shamsi) try { return TE.shamsi(d); } catch (e) { /* fall through */ } var s = String(d); return s.slice(0, 4) + '/' + s.slice(4, 6) + '/' + s.slice(6, 8); }
  var HZ = [['S', 5, 'کوتاه‌مدت', '۵ جلسه ≈ ۱ هفته'], ['M', 20, 'میان‌مدت', '۲۰ جلسه ≈ ۱ ماه'], ['L', 60, 'بلندمدت', '۶۰ جلسه ≈ ۳ ماه']];
  var STF = { approved: ['تأییدشده', 'sev-good'], trial: ['آزمایشی', 'sev-warn'], rejected: ['ردشده', 'sev-bad'], none: ['بی‌برتری', 'sev-info'] };
  var GROUPS = [['index', 'بورس ایران — شاخص‌ها'], ['stock', 'بورس ایران — سهام'], ['eqfund', 'صندوق‌های سهامی و مختلط'], ['cfund', 'صندوق‌های کالایی (طلا)'], ['gold', 'طلا و سکه'], ['fx', 'دلار و ارز'], ['crypto', 'بیت‌کوین و رمزارزها'], ['cmdty', 'نفت و کالاها'], ['world', 'انس و نرخ بهرهٔ جهانی']];
  var GFA = {}; GROUPS.forEach(function (g) { GFA[g[0]] = g[1]; });
  // trading days per calendar week, for an approximate calendar date of the horizon end (TSE Sat–Wed, tgju Sat–Thu, crypto every day)
  var WK = { stock: 5, eqfund: 5, cfund: 5, index: 5, gold: 6, fx: 6, crypto: 7, cmdty: 5, world: 5 };
  function chip(t, c) { return h('span', { class: 'sev ' + (c || 'sev-info'), 'data-notr': '1', text: t }); }
  function stc(st) { var s = STF[st] || STF.none; return chip(s[0], s[1]); }
  function P(t, c) { return h('p', { class: c || 'small', 'data-notr': '1', text: t }); }
  function table(head, rows, onRow) { return h('div', { class: 'grid-wrap' }, [h('table', { class: 'grid aud se' }, [h('thead', null, [h('tr', null, head.map(function (t) { return h('th', { class: 'lbl', text: t }); }))]),
    h('tbody', null, rows.map(function (r, i) { var tr = h('tr', onRow ? { style: 'cursor:pointer', onclick: function () { onRow(i); } } : null, r.map(function (c) { return h('td', { 'data-notr': '1' }, [c instanceof Node ? c : document.createTextNode(c == null ? '—' : String(c))]); })); return tr; }))])]); }
  function sel(S, k, lab, opts, ctx) { var s = h('select', { class: 'f-sel', 'aria-label': lab }, opts.map(function (o) { return h('option', { value: o[0], text: o[1] }); })); s.value = S[k] != null && opts.some(function (o) { return o[0] === String(S[k]); }) ? String(S[k]) : opts[0][0];
    s.addEventListener('change', function () { S[k] = s.value; ctx.rerender(); }); return h('label', { class: 'small', 'data-notr': '1' }, [document.createTextNode(lab + ' '), s]); }
  function addDays(d, n) { var s = String(d), t = new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8))); t.setUTCDate(t.getUTCDate() + n); return t.getUTCFullYear() * 10000 + (t.getUTCMonth() + 1) * 100 + t.getUTCDate(); }

  /* ---------- one forecast object per asset and horizon (everything the page shows comes from here) ---------- */
  function fc(key, hz) { var a = AV.forKey(key, hz); if (!a || !a.p) return null; var L = AV.loadRO(), fam = a.fam, T = L && L.fam[fam] && L.fam[fam].h[String(a.h)], t = T ? T.t : {}, e = a.p, st = a.st || {};
    var pu = e.T1 ? e.T1[0] : null, pd = e.T1 ? e.T1[1] : null, gap = isF(pu) && isF(pd) ? pu - pd : null;
    var dir = gap == null ? null : gap > 0.05 ? 'up' : gap < -0.05 ? 'down' : 'flat', bt = a.b0 && a.b0.T1 ? a.b0.T1[0] - a.b0.T1[1] : null, tilt = gap != null && bt != null ? gap - bt : null;
    var band = a.band || null, range = a.range || null;                       // band: 10/50/90 % return quantiles; range: probable floor / ceiling
    var endDate = a.d ? addDays(a.d, Math.round(a.h * 7 / (WK[fam] || 5))) : null;
    // the plain-language «why trust it»: the selected model of the direction output, its holdout skill, calibration, test period
    var x = t.T1 || {}, perf = { st: st.T1 || 'none', sel: x.sel, skill: x.skillH, q: x.q, ece: x.ece, indep: x.indep, thirds: x.thirds, oos: T ? T.oos : null, reg: x.reg || null };
    var inval = dir === 'up' && range ? range[0] : dir === 'down' && range ? range[1] : null;
    return { key: key, fam: fam, h: a.h, hz: hz, d: a.d, px: a.px, s: a.s, pu: pu, pd: pd, dir: dir, band: band, range: range, st: st, e: e, b0: a.b0, rank: a.rank, top20: a.top20, end: endDate, inval: inval, perf: perf, hecm: a.hecm, ver: a.ver, tilt: tilt }; }
  function name(key) { var N = AV.nowRO(), o = N && N.by[key]; return o ? o.sym : key.replace(/^[a-z]:/, ''); }
  var DIRFA = { up: ['صعودی', 'sev-good'], down: ['نزولی', 'sev-bad'], flat: ['خنثی', 'sev-info'] };
  function tiltTxt(f) { return !f || !isF(f.tilt) ? '—' : f.tilt > 0.05 ? 'بیشتر از معمول (' + (f.tilt > 0 ? '+' : '') + fa(f.tilt * 100, 0) + ')' : f.tilt < -0.05 ? 'کمتر از معمول (' + fa(f.tilt * 100, 0) + ')' : 'نزدیک معمول'; }
  function dirChip(f) { if (!f || !f.dir) return chip('بدون پیش‌بینی جهت', 'sev-info'); var d = DIRFA[f.dir]; return chip(d[0] + (f.st.T1 === 'approved' ? '' : ' (آزمایشی)'), f.st.T1 === 'approved' ? d[1] : 'sev-warn'); }

  /* ---------- the scenario chart: history + the probable range of the next h sessions (three horizons) ---------- */
  function histOf(key) { try { if (/^s:/.test(key)) { var STK = U.store.get('hub.sigstocks.v1', null), d = STK && STK.data[key.slice(2)]; if (!d || !d.px || !TE || !TE.prep) return null; var X = TE.prep(d.px.filter(function (r) { return r && !r.live && r.close > 0; })); return { d: X.d, c: X.c }; }
      var N = AV.nowRO(), o = N && N.by[key]; if (!o) return null; var F = AV.family(o.fam), a = F && F.A.filter(function (x) { return x.key === key; })[0]; return a ? { d: a.d, c: a.c } : null; } catch (e) { return null; } }
  function chart(key) { var H = histOf(key), F = HZ.map(function (z) { return fc(key, z[0]); }).filter(Boolean); if (!H || !H.c.length || !F.length) return P('نمودار: تاریخچهٔ قیمت این دارایی روی این دستگاه نیست.', 'small muted');
    var n = Math.min(160, H.c.length), hc = H.c.slice(-n), W = 760, Hh = 300, padL = 8, padR = 8, padT = 14, padB = 22, last = isF(F[0].px) ? F[0].px : hc[hc.length - 1], maxH = 60, totalX = n + maxH;
    var vals = hc.slice(); F.forEach(function (f) { (f.band || []).forEach(function (v) { vals.push(v); }); (f.range || []).forEach(function (v) { vals.push(v); }); }); var lo = Math.min.apply(null, vals.filter(isF)), hi = Math.max.apply(null, vals.filter(isF)); if (!(hi > lo)) { hi = lo * 1.01 + 1; }
    var X = function (i) { return padL + (W - padL - padR) * i / (totalX - 1); }, Y = function (v) { return padT + (Hh - padT - padB) * (1 - (Math.log(v) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))); };
    var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + Hh); svg.setAttribute('class', 'fc-chart'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'تاریخچه و محدودهٔ احتمالی قیمت');
    var el = function (tag, at) { var e = document.createElementNS(NS, tag); Object.keys(at).forEach(function (k) { e.setAttribute(k, at[k]); }); svg.appendChild(e); return e; };
    var t0 = n - 1; el('line', { x1: X(t0), x2: X(t0), y1: padT, y2: Hh - padB, class: 'fc-now' });
    // probable floor–ceiling (T3) as a shaded wedge per horizon, the 10–90 % band (T2) as a lighter wedge, the median as a dashed line
    F.slice().reverse().forEach(function (f) { var x1 = X(t0 + f.h); if (f.range) el('polygon', { points: [X(t0) + ',' + Y(last), x1 + ',' + Y(f.range[1]), x1 + ',' + Y(f.range[0])].join(' '), class: 'fc-range' + (f.st.T3 === 'approved' ? '' : ' trial') });
      if (f.band) { el('polygon', { points: [X(t0) + ',' + Y(last), x1 + ',' + Y(f.band[2]), x1 + ',' + Y(f.band[0])].join(' '), class: 'fc-band' }); el('line', { x1: X(t0), y1: Y(last), x2: x1, y2: Y(f.band[1]), class: 'fc-mid' }); }
      var tx = el('text', { x: Math.min(W - 40, x1 - 2), y: Hh - 6, class: 'fc-lab', 'text-anchor': 'end' }); tx.textContent = f.h + ' جلسه'; });
    var d = 'M'; hc.forEach(function (v, i) { d += (i ? 'L' : '') + X(i).toFixed(1) + ',' + Y(v).toFixed(1); }); el('path', { d: d, class: 'fc-hist' });
    return h('div', { class: 'fc-wrap' }, [svg, P('خط پررنگ: قیمت تاریخی. سایهٔ پررنگ: محدودهٔ کف و سقف محتمل در هر افق (بیشینهٔ بالا و پایینِ پیش‌بینی‌شده). سایهٔ کم‌رنگ و خط‌چین: سناریوی نزولی (۱۰٪)، پایه (میانه) و صعودی (۹۰٪) بازده. سایهٔ کم‌رنگ‌تر یعنی آن خروجی هنوز تأیید نشده است. محور قیمت لگاریتمی است.', 'small muted')]); }

  /* ---------- views ---------- */
  function sample() { return { version: 1, tool: 'forecast', grp: 'all', hz: 'M', st: 'approved', q: '', sort: 'tilt', lim: 300, pick: '' }; }
  function run() { var L = AV.loadRO(), N = AV.nowRO(), ch = []; if (!L || !N) ch.push({ level: 'info', msg: 'پیش‌بینی‌ها هنوز روی این دستگاه نیست: یک بار «به‌روزرسانی همه» یا همگام‌سازی.' }); return { L: L, N: N, checks: ch }; }
  function empty(ctx, t) { return ctx.panel(t, [P('پیش‌بینی‌ها هنوز روی این دستگاه نیست. در «مرکز به‌روزرسانی داده‌ها» یک بار «به‌روزرسانی همه» را بزنید (در برنامهٔ دسکتاپ در پس‌زمینه اجرا می‌شود).')]); }
  function rows(ctx, hz) { var N = ctx.R.N, S = ctx.S, out = []; if (!N) return out; var q = (S.q || '').trim();
    Object.keys(N.by).forEach(function (k) { var o = N.by[k]; if (S.grp && S.grp !== 'all' && o.fam !== S.grp) return; if (q && String(o.sym).indexOf(q) < 0) return; var f = fc(k, hz); if (!f) return; var ps = f.perf && f.perf.st; var stl = false; if (ps === 'approved') { var uv = Hub.unified && Hub.unified.view ? Hub.unified.view(k) : null, uf = uv && uv.fc && uv.fc[hz]; stl = !!(uf && (uf.state === 'stale' || uf.state === 'expired')); } if ((S.st || 'approved') === 'approved' && (ps !== 'approved' || stl)) return; if (S.st === 'awaiting' && !(ps === 'approved' && stl)) return; out.push(f); });
    var srt = { tilt: function (a, b) { return (isF(b.tilt) ? b.tilt : -9) - (isF(a.tilt) ? a.tilt : -9); }, rank: function (a, b) { return (isF(b.pu) ? b.pu - b.pd : -9) - (isF(a.pu) ? a.pu - a.pd : -9); }, down: function (a, b) { return (isF(b.pd) ? b.pd - b.pu : -9) - (isF(a.pd) ? a.pd - a.pu : -9); }, name: function (a, b) { return String(name(a.key)).localeCompare(String(name(b.key)), 'fa'); } };
    var by = srt[S.sort] || srt.rank, rk = function (f) { return f.perf && f.perf.st === 'approved' ? 0 : f.perf && f.perf.st === 'trial' ? 1 : 2; }; return out.sort(function (a, b) { return rk(a) - rk(b) || by(a, b); }); }
  /* approved + fresh forecasts first: assets with a valid trading opportunity, then by edge over the asset's own usual */
  function prioList(ctx) { var N = ctx.R.N, UNf = Hub.unified, ok = {}, out = []; try { UNf.opps().forEach(function (o) { ok[o.key] = o; }); } catch (e) { /* none */ }
    Object.keys(N.by).forEach(function (k) { HZ.forEach(function (z) { var f = fc(k, z[0]); if (!f || !f.dir || !(f.perf && f.perf.st === 'approved')) return; var uv = UNf && UNf.view ? UNf.view(k) : null, uf = uv && uv.fc && uv.fc[z[0]], mo = uv && uv.model && uv.model[z[0]]; if (uf && (uf.state === 'stale' || uf.state === 'expired')) return; if (mo && mo.tier !== 1) return; out.push({ k: k, z: z, f: f, opp: ok[k] || null }); }); });
    out.sort(function (a, b) { return (b.opp ? 1 : 0) - (a.opp ? 1 : 0) || (isF(b.f.tilt) ? b.f.tilt : -9) - (isF(a.f.tilt) ? a.f.tilt : -9); }); return out; }
  function prioPanel(ctx) { var L = prioList(ctx), lim = 15; if (!L.length) return ctx.panel('اولویت‌دارهای تأییدشده', [P('اکنون هیچ پیش‌بینی تأییدشدهٔ تازه‌ای نیست (تأییدشده‌ها یا کهنه‌اند یا مدل آنها را تأیید نکرده است). علت و تعداد در «راهنما و واژه‌نامه» آمده است.', 'small muted')]);
    var t = h('table', { class: 'grid', 'data-nofind': '1' }), tb = h('tbody'); t.appendChild(h('thead', null, [h('tr', null, ['دارایی', 'گروه', 'افق', 'جهت', 'نسبت به معمول', 'فرصت معاملاتی'].map(function (x) { return h('th', { text: x }); }))]));
    L.slice(0, lim).forEach(function (r) { var d = DIRFA[r.f.dir] || DIRFA.flat, gl = (GROUPS.filter(function (g) { return g[0] === (ctx.R.N.by[r.k] || {}).fam; })[0] || [])[1] || '';
      tb.appendChild(h('tr', null, [h('td', { 'data-notr': '1', text: name(r.k) }), h('td', { text: gl }), h('td', { text: r.z[2] }), h('td', null, [chip(d[0], d[1])]), h('td', { 'data-notr': '1', text: tiltTxt(r.f) }), h('td', { text: r.opp ? '✔ معتبر' : '—' })])); });
    t.appendChild(tb); return ctx.panel('اولویت‌دارهای تأییدشده و تازه — ' + fa(L.length, 0) + ' مورد (دارایی × افق)' + HZ.map(function (z) { return ' · ' + z[2] + ' ' + fa(L.filter(function (r) { return r.z[0] === z[0]; }).length, 0); }).join('') + (L.length > lim ? ' — ۱۵ مورد اول؛ بقیه در «جدول جامع»' : ''), [P('فقط پیش‌بینی‌هایی که مدل تأیید کرده، دادهٔ آنها کهنه نیست و پس از هزینهٔ معامله هم بازدهٔ موردانتظارشان مثبت است (تأییدشده‌های ناکارآمد پس از هزینه در «جدول جامع» می‌مانند). اول دارایی‌هایی که فرصت معاملاتی معتبر دارند، بعد بر پایهٔ برتری نسبت به معمولِ خود دارایی.', 'small muted'), t]); }
  function overview(ctx) { var N = ctx.R.N, L = ctx.R.L; if (!N || !L) return empty(ctx, 'نمای کلی پیش‌بینی بازارها');
    var pri = {}; try { prioList(ctx).forEach(function (r) { var fm = (N.by[r.k] || {}).fam; pri[fm] = pri[fm] || { n: 0, o: 0 }; pri[fm].n++; if (r.opp) pri[fm].o++; }); } catch (e) { /* none */ }
    var gs = GROUPS.slice().sort(function (a, b) { var x = pri[a[0]] || { n: 0, o: 0 }, y = pri[b[0]] || { n: 0, o: 0 }; return (y.o - x.o) || (y.n - x.n); });
    var cards = gs.map(function (g) { var ks = Object.keys(N.by).filter(function (k) { return N.by[k].fam === g[0]; }); if (!ks.length) return null;
      var line = HZ.map(function (z) { var F = ks.map(function (k) { return fc(k, z[0]); }).filter(function (f) { return f && f.dir; }); if (!F.length) return null; var up = F.filter(function (f) { return f.dir === 'up'; }).length, dn = F.filter(function (f) { return f.dir === 'down'; }).length, st = F[0].st.T1, ab = F.filter(function (f) { return f.tilt > 0.05; }).length, be = F.filter(function (f) { return f.tilt < -0.05; }).length;
        return h('div', { class: 'fc-hz' }, [h('span', { class: 'small', text: z[2] + ': ' }), chip(F.length === 1 ? (DIRFA[F[0].dir] || DIRFA.flat)[0] : 'صعودی ' + fa(up, 0) + ' · نزولی ' + fa(dn, 0) + ' · خنثی ' + fa(F.length - up - dn, 0), F.length === 1 ? (DIRFA[F[0].dir] || DIRFA.flat)[1] : 'sev-info'), document.createTextNode(' '), stc(st), h('div', { class: 'small muted', 'data-notr': '1', text: F.length === 1 ? 'نسبت به معمولِ خود دارایی: ' + tiltTxt(F[0]) : 'نسبت به معمولِ خود دارایی: ' + fa(ab, 0) + ' بیشتر · ' + fa(be, 0) + ' کمتر' })]); }).filter(Boolean);
      var head = ks.length <= 8 ? ks.map(function (k) { return name(k); }).join('، ') : fa(ks.length, 0) + ' دارایی';
      var pg = pri[g[0]]; return h('div', { class: 'panel fc-card' }, [h('h4', { text: g[1] }), pg ? P('✔ ' + fa(pg.n, 0) + ' پیش‌بینی تأییدشده و تازه' + (pg.o ? ' · ' + fa(pg.o, 0) + ' دارایی با فرصت معتبر' : ''), 'small') : P('بدون پیش‌بینی تأییدشدهٔ تازه', 'small muted'), P(head, 'small muted')].concat(line.length ? line.sort(function (a, b) { return 0; }) : [P('برای این گروه خروجی تأییدشده یا آزمایشیِ جهت وجود ندارد؛ فقط سقف/کف یا ریسک (در جدول).', 'small muted')]).concat([h('button', { class: 'btn ghost btn-sm', type: 'button', text: 'جدول این گروه', onclick: function () { ctx.S.grp = g[0]; location.hash = '#forecast/table'; } })])); }).filter(Boolean);
    return ctx.group([ctx.panel('نمای کلی پیش‌بینی بازارها', [P('پیش‌بینی = مسیر و محدودهٔ احتمالی قیمت، نه دستور معامله. حکم خرید و فروش (با محدودهٔ ورود، حد ضرر و هدف) فقط در «مرکز جامع فرصت‌های معاملاتی» است و ممکن است برای دارایی صعودی هنوز «انتظار» باشد.'),
      (function () { var D = Hub.unified && Hub.unified.datesInfo(); return h('div', {}, [P('مدل نسخهٔ ' + fa(L.ver, 0) + ' · ' + (D ? D.fa : ''), 'small muted'), D && D.warn ? P(D.warn, 'small') : null]); })()]), prioPanel(ctx), ctx.panel('به تفکیک گروه بازار (گروه‌های دارای تأییدشده اول)', [h('div', { class: 'fc-grid' }, cards)])]); }
  function tableTab(ctx) { var S = ctx.S, L = ctx.R.L; if (!L) return empty(ctx, 'جدول جامع پیش‌بینی'); var hz = S.hz || 'M', ALLH = hz === 'all', R = ALLH ? [].concat.apply([], HZ.map(function (z) { return rows(ctx, z[0]).slice(0, +S.lim || 300).map(function (f) { var c = Object.assign({}, f); c._hz = z[2]; return c; }); })) : rows(ctx, hz), lim = (+S.lim || 300) * (ALLH ? 3 : 1);
    var bar = h('div', { class: 'row-ctl', style: 'flex-wrap:wrap;gap:.5rem;align-items:center' }, [sel(S, 'grp', 'گروه', [['all', 'همه']].concat(GROUPS.filter(function (g) { return L.fam[g[0]]; }).map(function (g) { return [g[0], g[1]]; })), ctx), sel(S, 'hz', 'افق', [['all', 'همه افق‌ها (ستون افق)']].concat(HZ.map(function (z) { return [z[0], z[2] + ' (' + z[3] + ')']; })), ctx),
      sel(S, 'st', 'اعتبار', [['approved', 'فقط تأییدشده و تازه (پیش‌فرض)'], ['awaiting', 'تأییدشده ولی پیش‌بینی کهنه (در انتظار داده/آزمون مجدد)'], ['all', 'همه (آزمایشی، بی‌برتری و ردشده هم)']], ctx), sel(S, 'sort', 'مرتب‌سازی', [['tilt', 'بیشترین برتری نسبت به معمول'], ['rank', 'بیشترین احتمال رشد منهای افت'], ['down', 'بیشترین برتری افت'], ['name', 'نام']], ctx), (function () { var i = h('input', { class: 'f-text', type: 'search', placeholder: 'جست‌وجوی نماد', value: S.q || '', 'aria-label': 'جست‌وجوی نماد' }); i.addEventListener('change', function () { S.q = i.value; ctx.rerender(); }); return i; })()]);
    var body = R.slice(0, lim).map(function (f) { var mod = f.perf.sel ? f.perf.sel : '—';
      return [name(f.key)].concat(ALLH ? [f._hz] : []).concat([GFA[f.fam] || f.fam, px(f.px) + ' · ' + sh(f.d), dirChip(f), isF(f.pu) ? pc(f.pu) + ' / ' + pc(f.pd) : '—', tiltTxt(f), f.band ? px(f.band[0]) + ' – ' + px(f.band[2]) + (f.st.T2 === 'approved' ? '' : ' (تأییدنشده)') : '—', f.band ? px(f.band[1]) : '—',
        f.range ? px(f.range[0]) + ' / ' + px(f.range[1]) + (f.st.T3 === 'approved' ? '' : ' (آزمایشی)') : '—', f.end ? 'تا حدود ' + sh(f.end) : '—', isF(f.inval) ? (f.dir === 'up' ? 'بسته شدن زیر ' : 'بسته شدن بالای ') + px(f.inval) : '—',
        mod, isF(f.perf.skill) ? pc(f.perf.skill, 1) : '—', stc(f.perf.st), isF(f.rank) ? pc(f.rank) + (f.top20 ? ' · ۲۰٪ برتر' : '') : '—']); });
    return ctx.panel('جدول جامع پیش‌بینی — ' + (ALLH ? 'همه افق‌ها' : HZ.filter(function (z) { return z[0] === hz; })[0][2]), [bar, R.length ? table(['دارایی'].concat(ALLH ? ['افق'] : []).concat(['گروه', 'آخرین قیمت · تاریخ', 'جهت', 'احتمال رشد / افت', 'برتری نسبت به معمول دارایی', 'محدودهٔ قیمت ۱۰ تا ۹۰٪', 'هدف میانه', 'کف / سقف محتمل', 'پنجرهٔ زمانی', 'شرط ابطال', 'مدل جهت', 'مهارت تاریخی جهت', 'اعتبار', 'رتبه در گروه']), body, function (i) { S.pick = R[i].key; location.hash = '#forecast/asset'; }) : P((S.st || 'approved') === 'approved' ? 'پیش‌بینی تأییدشدهٔ تازه‌ای برای این افق نیست: یا مدلی در آزمون این افق تأیید نشده (افق‌های دیگر را ببینید؛ تب «راهنما» شمار هر افق را نشان می‌دهد) یا پیش‌بینی‌های تأییدشده کهنه شده‌اند («اعتبار» را روی «تأییدشده ولی پیش‌بینی کهنه» بگذارید). آزمایشی و بی‌برتری برای تصمیم قابل استفاده نیستند.' : 'برای این فیلتر پیش‌بینی‌ای نیست.'),
      (S.st || 'approved') === 'approved' && R.length ? (function () { var pr = 0; try { pr = prioList(ctx).filter(function (r) { return ALLH || r.z[0] === hz; }).length; } catch (e) { /* none */ }
        return P('این جدول ' + fa(R.length, 0) + ' پیش‌بینی تأییدشده و تازه را نشان می‌دهد؛ ' + fa(pr, 0) + ' مورد از آن‌ها در «اولویت‌دارهای تأییدشده» (نمای کلی) هم هست. بقیه تأییدشده‌اند ولی پس از هزینه و لغزش بازدهٔ موردانتظارشان مثبت نیست یا پس از دورهٔ آزمون داده‌ٔ جدید آمده و آزمون مجدد نشده؛ نمای کلی همهٔ افق‌ها را با هم می‌شمارد ولی این جدول فقط افق انتخاب‌شده را.', 'small muted'); })() : null,
      R.length > lim ? P('نمایش ' + fa(lim, 0) + ' از ' + fa(R.length, 0) + '؛ با گروه یا جست‌وجو محدود کنید.', 'small muted') : null,
      P('جهت: رشد اگر احتمال رشد دست‌کم ۵ واحد از احتمال افت بیشتر باشد (رشد یعنی بیش از نیم انحراف معیار افق؛ کمتر از آن «خنثی» است). چون در بازار تورمی بیشتر دارایی‌ها به‌طور معمول بیشتر رشد می‌کنند، ستون «برتری نسبت به معمول» نشان می‌دهد پیش‌بینی امروز چقدر از فراوانی تاریخی خود دارایی بهتر یا بدتر است — یعنی همان چیزی که مدل به نرخ پایه اضافه می‌کند. «آزمایشی» یعنی مدل در آزمون تاریخی مثبت بوده ولی معناداری‌اش ثابت نشده؛ چنین خروجی‌ای در تصمیم معاملاتی اثری ندارد. مهارت تاریخی: بهبود خطای پیش‌بینی نسبت به نرخ پایهٔ خود دارایی در دورهٔ آزمون دست‌نخورده. شرط ابطال: بسته شدن قیمت فراتر از کف (یا سقف) محتمل. روی هر ردیف بزنید تا جزئیات و نمودار باز شود.', 'small muted')]); }
  function assetTab(ctx) { var S = ctx.S, N = ctx.R.N, L = ctx.R.L; if (!N || !L) return empty(ctx, 'جزئیات پیش‌بینی'); var ks = Object.keys(N.by); if (!ks.length) return empty(ctx, 'جزئیات پیش‌بینی');
    var k = ks.indexOf(S.pick) >= 0 ? S.pick : (ks.filter(function (x) { return /mesghal/.test(x); })[0] || ks[0]); S.pick = k; var F = HZ.map(function (z) { return fc(k, z[0]); });
    var pick = sel(S, 'pick', 'دارایی', ks.map(function (x) { return [x, name(x) + ' · ' + (GFA[N.by[x].fam] || '')]; }).sort(function (a, b) { return a[1].localeCompare(b[1], 'fa'); }), ctx);
    var hzRows = F.map(function (f, i) { var z = HZ[i]; if (!f) return [z[2], '—', '—', '—', '—', '—', '—']; return [z[2] + ' (' + z[3] + ')', dirChip(f), isF(f.pu) ? pc(f.pu) + ' / ' + pc(1 - f.pu - f.pd) + ' / ' + pc(f.pd) : '—', f.band ? px(f.band[0]) + ' · ' + px(f.band[1]) + ' · ' + px(f.band[2]) : '—', f.range ? px(f.range[0]) + ' – ' + px(f.range[1]) : '—', f.e.T6 ? pc(f.e.T6[0]) + ' (معمول ' + pc(f.b0.T6[0]) + ')' : '—', f.end ? 'تا حدود ' + sh(f.end) : '—']; });
    var f0 = F[1] || F[0] || F[2], RG = Hub.ammimlab ? Hub.ammimlab.RGFA : [];
    /* one column per horizon: the validity status is a property of the asset+horizon, never of "the asset" (a short horizon can be approved while the medium one is rejected) */
    var PF = F.map(function (f) { return f ? f.perf : null; }), cl = function (fn) { return PF.map(function (pf) { try { return pf ? fn(pf) : '—'; } catch (e) { return '—'; } }); };
    var why = PF.some(Boolean) ? [
      ['وضعیت اعتبار'].concat(cl(function (pf) { return (STF[pf.st] || STF.none)[0]; })),
      ['مدل جهت'].concat(cl(function (pf) { return (AM.CAND.filter(function (c) { return c.id === pf.sel; })[0] || {}).fa || pf.sel || '—'; })),
      ['چرا این وضعیت'].concat(cl(function (pf) { var sk = isF(pf.skill) ? pc(Math.abs(pf.skill), 1) : null;
        if (pf.st === 'approved') return 'مدل در دورهٔ دست‌نخورده از نرخ پایهٔ خود دارایی بهتر بود' + (sk ? ' (' + sk + ' خطای کمتر)' : '') + ' و پس از اصلاح آزمون چندگانه هم معنادار ماند.';
        if (pf.st === 'trial') return 'برتری مثبت دیده شد ولی برای تأیید کافی نیست.';
        if (pf.st === 'rejected') return 'برتری معناداری نسبت به نرخ پایه نشان نداد' + (isF(pf.q) ? ' (q = ' + fa(pf.q, 3) + ' پس از اصلاح آزمون چندگانه)' : '') + (sk ? '؛ تفاوت خطا فقط ' + sk + (pf.skill > 0 ? ' کمتر' : ' بیشتر') + ' بود' : '') + ' — پس جهت این افق نمایش داده نمی‌شود.';
        return 'برتری نسبت به نرخ پایه ثابت نشد.'; })),
      ['دورهٔ آزمون'].concat(cl(function (pf) { return pf.oos ? sh(pf.oos.from) + ' تا ' + sh(pf.oos.to) + ' (دست‌نخورده از ' + sh(pf.oos.split) + ')' : '—'; })),
      ['خطا نسبت به نرخ پایه'].concat(cl(function (pf) { return isF(pf.skill) ? pc(Math.abs(pf.skill), 1) + (pf.skill > 0 ? ' کمتر' : ' بیشتر') : '—'; })),
      ['معناداری'].concat(cl(function (pf) { return isF(pf.q) ? 'q = ' + fa(pf.q, 3) + '؛ ' + fa(pf.indep, 0) + ' نتیجهٔ مستقل' : '—'; })),
      ['کالیبراسیون'].concat(cl(function (pf) { return isF(pf.ece) ? 'فاصلهٔ احتمال با فراوانی واقعی: ' + pc(pf.ece, 1) : '—'; })),
      ['پایداری (سه دورهٔ پیاپی)'].concat(cl(function (pf) { return pf.thirds ? pf.thirds.map(function (v) { return pc(v, 1); }).join(' | ') : '—'; })),
      ['بهترین و بدترین شرایط'].concat(cl(function (pf) { var g = pf.reg || {}, ks2 = Object.keys(g).filter(function (x) { return g[x] && isF(g[x][1]); }).sort(function (a, b) { return g[b][1] - g[a][1]; }); return ks2.length ? 'بهتر: ' + RG[ks2[0]] + ' (' + pc(g[ks2[0]][1], 1) + ')؛ ضعیف‌تر: ' + RG[ks2[ks2.length - 1]] + ' (' + pc(g[ks2[ks2.length - 1]][1], 1) + ')' : '—'; }))] : [];
    var hecm = f0 && f0.hecm ? P('مدل تصحیح خطای طلا (افق ۶۰ جلسه، ' + (STF[f0.hecm.st] || STF.none)[0] + ' در آزمون تاریخی): احتمال رشد ' + pc(f0.hecm.p) + ' در برابر نرخ پایهٔ ' + pc(f0.hecm.base) + ' — انحراف قیمت داخلی از برابری انس × دلار: z = ' + fa(f0.hecm.z, 2) + '.') : null;
    return ctx.group([ctx.panel('پیش‌بینی ' + name(k), [pick, P('آخرین قیمت معتبر: ' + (f0 ? px(f0.px) + ' (' + sh(f0.d) + ')' : '—') + ' · گروه: ' + (GFA[N.by[k].fam] || '')), chart(k),
        table(['افق', 'جهت', 'رشد / خنثی / افت', 'نزولی ۱۰٪ · پایه · صعودی ۹۰٪', 'کف – سقف محتمل', 'احتمال افت شدید', 'پنجرهٔ زمانی'], hzRows), hecm,
        P('پنجرهٔ زمانی هر افق، پایان همان تعداد جلسهٔ معاملاتی است (تاریخ تقریبی). پنجره‌های زمانی چرخه‌ای و فیبوناچی در آزمون تاریخی برتری نداشتند (رهنمودهای ۳۰ و ۳۲)، پس این‌جا به‌عنوان پیش‌بینی زمان نمایش داده نمی‌شوند.', 'small muted')]),
      ctx.panel('عملکرد مدل (به زبان ساده)', [why.length ? table(['پرسش'].concat(HZ.map(function (z) { return z[2]; })), why) : P('—'), P('این پیش‌بینی سیگنال نیست؛ حکم معاملاتی همین دارایی در «مرکز جامع فرصت‌های معاملاتی» است.', 'small muted')])]); }
  function perfTab(ctx) { var L = ctx.R.L; if (!L) return empty(ctx, 'کیفیت پیش‌بینی‌ها'); var rows2 = [];
    GROUPS.forEach(function (g) { var F = L.fam[g[0]]; if (!F) return; HZ.forEach(function (z) { var T = F.h[String(z[1])]; if (!T) return; var x = T.t.T1 || {}, y = T.t.T3 || {}, w = T.t.T6 || {};
      rows2.push([g[1], z[2], stc(x.st), isF(x.skillH) ? pc(x.skillH, 1) : '—', stc(y.st), isF(y.skillH) ? pc(y.skillH, 1) : '—', stc(w.st), isF(w.skillH) ? pc(w.skillH, 1) : '—', T.oos ? sh(T.oos.split) + ' تا ' + sh(T.oos.to) : '—']); }); });
    return ctx.panel('کیفیت پیش‌بینی‌ها در آزمون تاریخی', [table(['گروه', 'افق', 'جهت', 'مهارت جهت', 'کف و سقف', 'مهارت کف و سقف', 'ریسک افت شدید', 'مهارت ریسک', 'دورهٔ دست‌نخورده'], rows2),
      P('مهارت = چند درصد خطای پیش‌بینی کمتر از «نرخ پایهٔ خود دارایی» (فراوانی تاریخی) در دوره‌ای که در ساخت و انتخاب مدل استفاده نشده است. جزئیات فنی در «مدل اختصاصی هوشمند بازار (AMMIM)» و «آزمایشگاه مدل‌ها».', 'small muted')]); }


  function guideTab(ctx) {
    var Uf = Hub.unified, tot = Uf && Uf.all ? Uf.all() : [], N = ctx.R.N, nf = N ? Object.keys(N.by).length : 0, cov = {}, nTr = 0;
    tot.forEach(function (v) { if (v.tradable) nTr++; if (v.fc && (v.fc.S || v.fc.M || v.fc.L)) return; var c = (v.cov && v.cov.code) || 'none'; cov[c] = (cov[c] || 0) + 1; });
    var CF = { short: 'تاریخچه کوتاه‌تر از حداقل مدل (۲۶۰ تا ۳۰۰ جلسه)', ok: 'پیش‌بینی ندارد (دلیل در جزئیات دارایی)', ext: 'پیش‌بینی با مدل گروه', none: 'پیش‌بینی محاسبه نشده', nodata: 'داده کافی یا تازه ندارد', stale: 'داده کهنه' };
    var cr = Object.keys(cov).sort(function (a, b) { return cov[b] - cov[a]; }).map(function (k) { return [CF[k] || k, fa(cov[k], 0)]; });
    var rr = ['سود به ریسک (R:R) = فاصلهٔ هدف از ورود ÷ فاصلهٔ حد ضرر از ورود. مثال: ورود ۱۰۰٬۰۰۰، حد ضرر ۹۵٬۰۰۰ (ریسک ۵٬۰۰۰)، هدف دوم ۱۱۷٬۰۰۰ (سود ۱۷٬۰۰۰) ← R:R = ۱۷ ÷ ۵ = ۳٫۴ (در جدول ۱:۳٫۴). یعنی اگر معامله به هدف دوم برسد سودش ۳٫۴ برابر زیانی است که با خوردن حد ضرر می‌کردید.',
      'R:R احتمال برد نیست و تضمین نمی‌کند. با R:R برابر ۳٫۴ حتی اگر فقط حدود ۲۳٪ معاملات به هدف برسند، میانگین به سر‌به‌سر می‌رسد (۱ ÷ (۱ + ۳٫۴))، بدون هزینهٔ معامله و لغزش. احتمال واقعی برخورد به هدف را از «نرخ برخورد» در بک‌تست ببینید.'];
    var FN = Uf && Uf.funnel ? Uf.funnel() : null, fnPanel = !FN ? null : ctx.panel('قیف تحلیل: از «ردیابی‌شده» تا «فرصت معتبر» (محاسبه: ' + new Date(FN.at).toLocaleString('fa-IR') + ')', [table(['مرحله', 'تعداد', 'توضیح'], [
      ['۱. دارایی ردیابی‌شده', fa(FN.tracked, 0), 'همهٔ دارایی‌های دارای قیمت در این دستگاه (بخشی از «۱٬۷۷۶» داشبورد شامل مواردی است که اینجا قیمت یا نماد قابل‌اتصال ندارند)'],
      ['۲. تاریخچهٔ کافی برای مدل', fa(FN.enoughHistory, 0), 'حداقل جلسه‌های لازم برای مدل (دارایی‌های کوتاه‌تر: ' + fa(FN.excluded.short, 0) + ')'],
      ['۳. پیش‌بینی معتبر منتشرشده', fa(FN.validForecast, 0), 'خروجی موتور جهت‌دهی؛ ' + fa(FN.excluded.pending, 0) + ' دارایی تاریخچهٔ کافی دارند اما هنوز در خروجی مدل نیستند و ' + fa(FN.excluded.notmodelled, 0) + ' دارایی در دستهٔ مدل‌نشده‌اند'],
      ['۴. جهت تأییدشدهٔ قابل‌استفاده', fa(FN.approved, 0), 'تأییدشده + آزمون تازه + داده تازه + بازده موردانتظار مثبت'],
      ['   جهت تأییدشده اما بازده موردانتظار پس از هزینه و لغزش ≤ ۰', fa(FN.approvedCostBlocked || 0, 0), 'جهت از نظر آماری معتبر است ولی برای معامله استاندارد پس از هزینه سود مثبت نمی‌دهد؛ فرصت معاملاتی محسوب نمی‌شود'],
      ['   مدل تأییدشده اما پیش‌بینی کهنه / نیازمند آزمون مجدد', fa(FN.approvedAwaitingRetest, 0), 'داده یا آزمون از پیش‌بینی جلوتر رفته است'],
      ['۵. آزمایشی (بدون تأیید کامل)', fa(FN.trial, 0), 'برای معامله کافی نیست'],
      ['۶. بدون برتری نسبت به نرخ پایه', fa(FN.noEdge, 0), 'مدل از نرخ پایه بهتر نبود یا افق کهنه شده'],
      ['۷. فرصت معاملاتی معتبر', fa(FN.opportunities, 0), 'ورود + حد ضرر + اهداف + R:R کافی؛ نزدیک به ورود: ' + fa(FN.near, 0)]]),
      table(['افق', 'تأییدشدهٔ تازه', 'مهارت میانه', 'بازده موردانتظار میانه (پس از هزینه)', 'کالیبراسیون (ECE) میانه', 'ردیف آزمون خارج‌نمونه'], ['S', 'M', 'L'].map(function (h) { var B = FN.byHorizon[h]; return [{ S: 'کوتاه‌مدت (۵ جلسه)', M: 'میان‌مدت (۲۰ جلسه)', L: 'بلندمدت (۶۰ جلسه)' }[h], fa(B.approved, 0), B.skillMed != null ? pc(B.skillMed, 1) : '—', B.evMed != null ? pc(B.evMed, 2) : '—', B.eceMed != null ? pc(B.eceMed, 1) : '—', B.oosRows ? fa(B.oosRows, 0) : '—']; })),
      P('آمارهٔ نرخ برد، فاکتور سود، بازده خالص معامله‌محور و افت سرمایه خروجی این موتور نیست و جعل نمی‌شود؛ آنچه آزمون می‌کند مهارت احتمالی نسبت به نرخ پایه، کالیبراسیون و بازده موردانتظار یک معامله استاندارد پس از هزینه است.'),
      P('سه مفهوم جدا هستند: (الف) پیش‌بینی جهت = نتیجهٔ آماری مدل؛ (ب) فرصت معاملاتی = ورود، حد ضرر، اهداف و R:R؛ (ج) سیگنال اجرایی = فرصت + شرایط فعلی بازار و نقدشوندگی. جهت تأییدشده به‌تنهایی «سیگنال خرید/فروش» نیست.')]);
    return ctx.group([fnPanel,
      ctx.panel('افق‌ها دقیقاً چند روزند؟', [table(['افق', 'تعداد جلسهٔ معاملاتی', 'تقریب تقویمی', 'یعنی'], [
        ['کوتاه‌مدت', '۵ جلسه', 'حدود ۱ هفته (بورس شنبه تا چهارشنبه)', 'پیش‌بینی برای پایان همین یک هفتهٔ معاملاتی'], ['میان‌مدت', '۲۰ جلسه', 'حدود ۱ ماه (۴ هفته)', 'پیش‌بینی برای حدود یک ماه بعد'], ['بلندمدت', '۶۰ جلسه', 'حدود ۳ ماه', 'پیش‌بینی برای حدود سه ماه بعد']]),
        P('«جلسه» یعنی روز معاملاتی؛ تعطیلی‌ها حساب نمی‌شوند، پس تاریخ تقویمی تقریبی است (ستون «پنجرهٔ زمانی»). در موتور معاملاتی (سیگنال‌ها) افق معنای دیگری دارد: مدت نگهداری طرح معامله؛ کوتاه تا ۱۰ جلسه، میان ۱۰ تا ۴۰، بلند بیش از ۴۰.')]),
      ctx.panel('اگر دارایی را بخرم، تا کی باید بمانم؟', [
        P('عدد قطعی وجود ندارد و تصمیم با شماست. چیزی که اپ می‌دهد این است: افق پیش‌بینی (۵، ۲۰ یا ۶۰ جلسه) همان بازه‌ای است که آماری که مدل با آن آزموده شده، روی آن سنجیده شده است. خروج را قواعد طرح معامله تعیین می‌کند، نه عبور زمان: (۱) برخورد قیمت به حد ضرر، (۲) رسیدن به هدف‌ها، (۳) شرط ابطال (مثلاً بسته شدن زیر سطح مشخص)، (۴) پایان اعتبار سیگنال («معتبر تا»).'),
        P('قاعدهٔ عملی: افقی را انتخاب کنید که برای آن دارایی در جدول «تأییدشده» است؛ اگر فقط افق میان‌مدت تأیید دارد، انتظار منطقی حدود یک ماه معاملاتی است و پیش از آن باید با حد ضرر و شرط ابطال مدیریت شود. اگر افقی تأییدشده نیست، پیش‌بینی آن افق برای تصمیم قابل استفاده نیست.', 'small muted')]),
      ctx.panel('سود به ریسک (مثلاً ۳٫۴) یعنی چه؟', rr.map(function (t) { return P(t); })),
      ctx.panel('واژه‌نامهٔ ساده', [table(['اصطلاح', 'معنی'], [
        ['مهارت', 'مدل چقدر از یک «حدس ساده» بهتر است. حدس ساده = فراوانی تاریخی خود همان دارایی (مثلاً اگر در گذشته ۶۰٪ ماه‌ها رشد داشته، همیشه ۶۰٪ می‌گوید). مهارت ۱۲٪ یعنی خطای مدل ۱۲٪ کمتر از آن حدس. صفر یا منفی یعنی برتری ندارد.'],
        ['دورهٔ دست‌نخورده', 'آخرین ۴۰٪ دورهٔ آزمون. مدل هرگز با آن ساخته یا تنظیم نشده و فقط برای داوری نهایی به‌کار رفته است؛ ۶۰٪ اول برای انتخاب مدل بود. چون سنجش روی داده‌ای است که مدل ندیده، شبیه کارکرد واقعی آینده است.'],
        ['تأییدشده', 'مهارت در دورهٔ دست‌نخورده مثبت، معنادار پس از اصلاح آزمون چندگانه (q < ۰٫۰۵)، مثبت در دست‌کم ۲ از ۳ دورهٔ پیاپی و دست‌کم ۱۰ نتیجهٔ مستقل. فقط این وضعیت برای تصمیم استفاده می‌شود.'],
        ['آزمایشی', 'نتیجه مثبت بوده اما همهٔ شرط‌های تأیید را پاس نکرده؛ ثابت‌نشده است. با برچسب نمایش داده می‌شود و در تصمیم و اولویت‌ها نمی‌آید.'],
        ['بی‌برتری', 'هیچ مدلی از حدس ساده بهتر نبود. «نه» یک پاسخ معتبر است؛ یعنی برای این دارایی و افق، پیش‌بینی معنادار نداریم.'],
        ['ردشده', 'در آزمون از حدس ساده بدتر بود، یا پس از تأیید، در نتایج مستقل بعدی مهارت منفی شد و خودکار تنزل یافت.']])]),
      ctx.panel('چرا ' + fa(nf, 0) + ' دارایی در این صفحه است ولی داشبورد ' + fa(tot.length, 0) + ' دارایی دارد؟', [
        P('این دو عدد عمداً متفاوت‌اند و خطا نیستند. داشبورد همهٔ دارایی‌های ردیابی‌شده را می‌شمارد (' + fa(tot.length, 0) + '، که ' + fa(nTr, 0) + ' تای آن قابل معامله است). مرکز پیش‌بینی فقط داراییِ دارای پیش‌بینی مدل را دارد (' + fa(nf, 0) + ')؛ مدل برای ویژگی‌هایش پنجرهٔ ۲۵۰ جلسه‌ای می‌خواهد، پس دارایی‌های تازه‌وارد یا دارای داده ناقص پیش‌بینی ندارند و حدس زده نمی‌شوند.'),
        cr.length ? table(['علت نداشتن پیش‌بینی', 'تعداد دارایی'], cr) : null,
        P('نکته: ستون «جهت» در جدول جامع به‌طور پیش‌فرض فقط ردیف‌های «تأییدشده» را نشان می‌دهد؛ برای دیدن بقیه، فیلتر «اعتبار» را روی «همه» بگذارید.', 'small muted')])]); }

  function W(fn) { return function (ctx) { var r = fn(ctx); return r && r.el && !r.nodeType ? r : ctx.group([r]); }; }
  Hub.forecast = { fc: fc, name: name };
  Hub.toolkit.define({
    id: 'forecast', title: 'Market Forecasting Center', sections: ['desk'], priority: 1, version: 1, storeKey: KEY, noFile: true,
    summary: 'Where each asset is likely to go over 5, 20 and 60 sessions: direction and odds, probable price range, floor and ceiling, drawdown risk, time window, invalidation, and how well the model behind it did in the untouched test period — forecasts only, never a trade signal.',
    sample: sample, blank: sample, run: run, scenarios: false,
    eyebrow: function () { return 'Forecasting'; }, heading: function () { return 'مرکز پیش‌بینی بازار'; }, filename: function () { return 'Market_forecasts'; },
    kpis: function (ctx) { var N = ctx.R.N, L = ctx.R.L, c = function (st) { var n = 0; if (L) Object.keys(L.fam).forEach(function (f) { Object.keys(L.fam[f].h).forEach(function (hz) { Object.keys(L.fam[f].h[hz].t).forEach(function (tg) { if (L.fam[f].h[hz].t[tg].st === st) n++; }); }); }); return n; }; return [
      ['Assets forecast', function () { return N ? fa(Object.keys(N.by).length, 0) : '—'; }, function () { return N ? 'از ' + fa(Hub.unified && Hub.unified.all ? Hub.unified.all().length : 0, 0) + ' دارایی ردیابی‌شده (بقیه تاریخچهٔ کافی ندارند) · محاسبه ' + new Date(N.at).toLocaleDateString('fa-IR') : ''; }],
      ['Approved outputs', function () { return fa(c('approved'), 0); }, function () { return 'در آزمون پیش‌ثبت‌شده'; }],
      ['Trial outputs', function () { return fa(c('trial'), 0); }, function () { return 'نمایش با برچسب، بی‌اثر در تصمیم'; }],
      ['Model version', function () { return L ? fa(L.ver, 0) : '—'; }, function () { return L ? 'آزمون تا ' + sh(L.dataTo) : ''; }]]; },
    tabs: [{ group: 'پیش‌بینی', items: [['overview', 'نمای کلی بازارها', W(overview)], ['table', 'جدول جامع', W(tableTab)], ['asset', 'جزئیات و نمودار', W(assetTab)], ['perf', 'کیفیت پیش‌بینی‌ها', W(perfTab)], ['guide', 'راهنما و واژه‌نامه', W(guideTab)]] }]
  });
})(window);
