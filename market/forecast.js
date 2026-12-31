/* Altis · پیش‌بینی: the validated forecasts of the Finance Hub engines in one place, with an Excel export.
 * Route #/fc. One file, data/forecast.json (scripts/market/forecast.mjs), built from the hub's own published files:
 *   Action desk (hub/data/actiondesk.json)   buy orders and the allocation rule that passed a walk-forward test after cost in
 *                                            every era, and the calibrated buy-queue / sell-queue warnings
 *   AMMIM (hub/data/ammim.json)              per-asset forecasts of the model cells whose holdout test approved them
 *                                            (stocks, equity funds, gold and coins, currencies, oil and metals, world, index)
 *   FHS ranges (hub/data/fc-latest.json)     80% and 95% ranges, shown only with their measured coverage
 *   Central verdict (hub/data/central.json)  the Finance Hub's verdict for every asset class; only verdicts that passed its
 *                                            validation gate, on fresh data and inside their validity date, are orders here
 *   Model health (hub/data/model-monitor.json) and technical levels (hub/data/symta.json) are shown as context only
 * Nothing is added here: no rule, threshold or probability is made by this page. Codal figures (trailing EPS, P/E, the
 * newest letter) are shown beside an order as context; no model was tested with them, and the page says so.
 *   Gold, currencies, crypto (data/engine/assetsig.json, scripts/market/engine/assets/) timing rules tested walk-forward after cost; an asset is a
 *                                            signal only when its class passed the test and the rule has just switched
 * The central verdicts, technical levels and model health are always used (the switch that turned them off was removed:
 * these models are part of Altis now). When the desk's orders have expired because the market data stopped, the page says
 * so plainly in one line under the orders, with the date the data reached.
 * Main tabs show only what is valid now. Method, validation tables, the no-signal reasons and the history sit under «بیشتر». */
(function () {
  'use strict';
  var M = window.MK, J = window.MKJ; if (!M) return;
  var fa = M.fa, num = M.num, pct = M.pct, esc = M.esc, tone = M.tone, b = M.b, toman = M.toman;
  var F = null, Fload = null, Ft = 0, api = null, el = null;
  var S = { tab: 'sig', fam: 'stock', h: 5, q: '', lim: 80, qk: 'bq', open: {}, more: 'val', sig: '' };
  var NA = '<span class="muted">—</span>';
  var HUB = true; try { localStorage.removeItem('mk.fc.hub'); } catch (e) {}
  var TABS = [['sig', 'سیگنال'], ['ord', 'دستورهای اجرایی'], ['q', 'صف خرید و فروش'], ['fc', 'پیش‌بینی دارایی‌ها'], ['idx', 'شاخص'], ['more', 'بیشتر']];
  var FAMS = [['stock', 'سهام'], ['eqfund', 'صندوق سهامی و شاخصی'], ['gold', 'طلا و سکه'], ['fx', 'ارز'], ['cmdty', 'نفت و فلزات'], ['world', 'جهانی']];

  /* ---------- data ---------- */
  function load(force) {
    if (F && !force && Date.now() - Ft < 120000) return Promise.resolve(F);
    if (Fload) return Fload;
    // the gold, currency and crypto signals are a file of their own (engine/assetsig.json); without it the rest of the page still opens
    Fload = Promise.all([M.get('forecast.json'), M.get('engine/assetsig.json').catch(function () { return null; })]).then(function (a) { var j = a[0], A = a[1]; if (A && A.cls && A.assets) { Object.keys(A.cls).forEach(function (k) { var c = A.cls[k], v = c.v || {}; c.rec = v.rec; c.rows = v.rows; c.series = v.series; }); j.assets = { at: A.builtAt, gate: A.gate || {}, until: (A.plan || {}).last, rules: A.rules || {}, cls: A.cls, list: A.assets }; } F = j; Ft = Date.now(); Fload = null; return j; }, function (e) { Fload = null; throw e; });
    return Fload;
  }
  /* where the next list stands (market/chain.js): chain.json, written by market-chain.yml at every step, and what the Windows app itself is doing.
   * While a list is due the page asks every 90 seconds (the copy on GitHub first, since the published copy lags a few minutes) and the app every 5,
   * and puts a new list on the page by itself: no reload is needed. */
  var KH = window.AltisChain || null, CH = null, AP = null, CHt = 0, SK = null, RAWA = 'https://api.github.com/repos/amir6990/Signal/contents/market/data/', REF = '?ref=claude/iran-stock-signals-excel-guqwon';
  function rawJ(f) { return fetch(RAWA + f + REF, { cache: 'no-store', headers: { Accept: 'application/vnd.github.raw+json' } }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function stage() {
    if (!KH || !F || !F.src || !F.src.desk || !F.src.desk.asOf) return null; var V = window.AltisLive;
    return KH.view({ now: nowMs(), cal: F.cal, chain: CH, desk: F.src.desk.asOf, app: AP, quiet: V && V.quiet ? V.quiet() : [] });
  }
  function stageHtml(v) {
    if (!v) return '';
    var due = v.eta ? ' آماده شدن: حدود ساعت ' + KH.hm(v.eta) + '.' : '';
    return '<div class="stage ' + (v.bad ? 'bad' : v.ready ? 'ok' : 'run') + '" role="status"><p>' + (v.ready ? '' : '<b>فهرست تازه:</b> ') + esc(v.t) + due + (v.act ? '<br><span class="dim">' + esc(v.act) + '</span>' : '') + '</p>' +
      (v.pct != null ? '<div class="stbar"><i style="width:' + Math.round(100 * v.pct) + '%"></i></div>' : '') + '</div>';
  }
  function stageDraw() { var e = el && el.querySelector('#fcstage'); if (e) { var v = stage(), h = stageHtml(v), a = document.activeElement; if (SK !== null && v && SK !== v.code + v.eta && !(a && a.closest && a.closest('input,select'))) return draw(); if (e._h !== h) { e._h = h; e.innerHTML = h; } } }
  function ymdOf(x) { return KH ? KH.ymd(x) : 0; }
  // the list on the page is older than the one the cloud says it published: read it from GitHub itself, without waiting for the page's copy
  function freshen() {
    if (!CH || !F) return null; var a = ymdOf(F.src.desk.asOf), jobs = [];
    if (CH.desk > a) jobs.push(load(true).catch(function () {}).then(function () { return ymdOf(F.src.desk.asOf) >= CH.desk ? null : rawJ('forecast.json').then(function (j) { if (ymdOf(j.src && j.src.desk && j.src.desk.asOf) >= CH.desk) { j.assets = F.assets; F = j; Ft = Date.now(); } }); }));
    if (LG && CH.opt > (LG.asOf || 0)) jobs.push(rawJ('optledger.json').then(function (j) { if (j && j.asOf >= CH.opt) { LG = j; LGt = Date.now(); } }));
    return jobs.length ? Promise.all(jobs.map(function (p) { return p.catch(function () {}); })).then(function () { if (here() && (!document.activeElement || !document.activeElement.closest('input,select'))) draw(); }) : null;
  }
  function follow(force) {
    if (!KH || !F) return Promise.resolve(); var v = stage(), app = window.mktApp && typeof window.mktApp.relay === 'function' ? window.mktApp : null, jobs = [];
    var idle = v && v.ready && CH && CH.desk <= ymdOf(F.src.desk.asOf) && !(LG && CH.opt > (LG.asOf || 0));
    if (force || Date.now() - CHt > (idle ? 600e3 : 90e3)) { CHt = Date.now(); jobs.push((idle ? M.get('chain.json') : rawJ('chain.json').catch(function () { return M.get('chain.json'); })).then(function (j) { if (j && j.v === 1 && (!CH || j.at >= CH.at)) CH = j; }, function () {}).then(freshen)); }
    if (app && (force || !idle)) jobs.push(Promise.resolve().then(function () { return app.relay(); }).then(function (x) { AP = x && x.v === 1 ? x : null; }, function () { AP = null; }));
    return Promise.all(jobs).then(stageDraw);
  }
  // Codal: what the desktop app in Iran read (published copy, and the app's own reader when the page runs inside it)
  var APP = window.mktApp && typeof window.mktApp.codal === 'function' ? window.mktApp : null;
  var C = null, Cload = null, Ct = 0;
  function nk(s) { return String(s == null ? '' : s).replace(/[۰-۹]/g, function (c) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(c); }).replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[‌‍‎‏ـ\s\-–—_]/g, ''); }
  function getJ(f) { return fetch('../hub/data/' + f + '?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { if (r.status === 404) return null; if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); }
  function loadC() {
    if (C && Date.now() - Ct < 300000) return Promise.resolve(C);
    if (Cload) return Cload;
    Cload = Promise.all([getJ('codal.json').catch(function () { return null; }), APP ? Promise.resolve().then(function () { return APP.codal(); }).catch(function () { return null; }) : null]).then(function (a) {
      var S1 = a[0] && a[0].stores && a[0].stores['hub.codal.v1'], AS = a[1] && a[1].store, by = {};
      if (S1 && S1.data) Object.keys(S1.data).forEach(function (k) { by[nk(k)] = S1.data[k]; });
      if (AS && AS.data) Object.keys(AS.data).forEach(function (k) { var E = AS.data[k], kk = nk(k); if (E && (!by[kk] || (E.at || 0) >= (by[kk].at || 0))) by[kk] = E; });
      C = { by: by, n: Object.keys(by).length }; Ct = Date.now(); Cload = null; return C;
    }, function () { Cload = null; return null; });
    return Cload;
  }
  function codalUrl(u) { u = String(u || ''); return /^https:\/\/(www\.)?codal\.ir\//i.test(u) ? u : ''; }
  // Codal context of one symbol: trailing EPS, P/E at today's price, newest letter, a statement letter in the last 7 days
  function cx(sym, price) {
    var E = C && C.by[nk(sym)]; if (!E) return null;
    var L = (E.letters || []).slice().sort(function (x, y) { return String(y.t || '').localeCompare(String(x.t || '')); }), last = L[0] || null;
    var ttm = E.eps && E.eps.ok !== false && typeof E.eps.ttm === 'number' ? E.eps.ttm : null;
    var now = J ? J.jd(J.toJ(J.gd(today()))) : null, st7 = false;
    if (J && now != null) L.forEach(function (l) { var d = J.jd(String(l.t || '').slice(0, 10)); if (d != null && now - d <= 7 && /صورت|اطلاعات و صورت/.test(l.title || '')) st7 = true; });
    return { ttm: ttm, pe: ttm > 0 && price > 0 ? price / ttm : null, last: last, st7: st7, url: E.eps && codalUrl(E.eps.url) };
  }
  function today() { var d = new Date(nowMs() + 3.5 * 36e5); return d.getUTCFullYear() * 1e4 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); }
  function row(sym) { try { return api && api.bySym(sym); } catch (e) { return null; } }
  function asOf() { try { return api && api.asOf && api.asOf(); } catch (e) { return null; } }
  // the sessions known so far: the published list (F.cal) and what this device has just read from TSETMC (live.js)
  function ses() { var V = window.AltisLive; return J.sessions(F && F.cal, V && V.quiet ? V.quiet() : []); }
  function nowMs() { return S.now || Date.now(); }
  // a list made on session D may be used until the close of the first session that really took place after D (jcal.entry)
  function entryOf(D) { var a = asOf(); return J.entry({ D: D, C: ses(), A: a && a.jdate ? J.jd(a.jdate) : null, open: !!(a && a.open), now: nowMs() }); }
  function deskEntry() { var d = F && F.src && F.src.desk, D = d && J ? J.jd(d.dataThrough) : null; return D == null ? null : entryOf(D); }
  function deskLive() { var e = deskEntry(); return !!(e && e.ok); }
  /* the deadline of a desk buy: the close of the one session it is for, and the session it is sold in. One session only, because a later
   * entry was tested and did not pass (F.win: scripts/market/engine/desk/entrywin.py, docs/ENTRY_WINDOW.md). */
  function isDesk(o) { return o.kind === 'buy' && !o.src; }
  function dl(o) { var E = deskEntry(); return E && { e: E.e, x: J.exit(ses(), E.e, o.horizon), sure: E.sure, left: E.e - J.gd(today()) }; }
  function dayFa(k) { return J.day(k) + ' ' + sessFa(k); }
  function winRows(d) { return ((F && F.win && F.win.rows) || []).filter(function (r) { return r.d === d; }); }
  function winWhy() {
    var a = winRows(1), z = winRows(2), rng = function (R) { var v = R.map(function (r) { return r.exc; }).sort(function (x, y) { return x - y; }); return num(v[0] * 100, 1) + ' تا ' + pct(v[v.length - 1], 1, false); };
    if (!a.length || !z.length || z.some(function (r) { return r.ok; })) return 'قاعده فقط با خرید در همین یک جلسه آزموده و قبول شده است.';
    return 'خرید دیرتر آزموده شد و قبول نشد. از ۱۴۰۰، خرید در همین جلسه به‌طور میانگین ' + rng(a) + ' بهتر از سهم‌های بدون سیگنالِ همان روز بود؛ با یک جلسه تأخیر این برتری به ' + rng(z) + ' رسید که از شانس جدا نمی‌شود.';
  }

  // the weekly medium-term list (medium.js): which lists are open now, and the helpers its section draws with
  function medV() { var K = window.AltisMedium, V = window.AltisLive; return K && F && F.med && J ? K.view(F.med, { now: nowMs(), cal: F.cal, quiet: V && V.quiet ? V.quiet() : [] }) : null; }
  // one verdict per symbol (verdict.js): what may be bought now, what a list held and may not, and the word for the likelier queue
  var VD = window.AltisVerdict;
  // the price of a symbol now, when this device's prices are at least as new as the list; undefined otherwise, and the close of the list's session decides (verdict.js priceOf)
  function pxNow(sym) { var a = asOf(), d = F && F.lock && F.lock.asOf, r = a && a.jdate && d && J.jd(a.jdate) >= J.gd(d) ? row(sym) : null; return r && r.p > 0 ? r.p : undefined; }
  function vx() { var v = medV(); return VD.lists(F, v && !v.stop ? v : null, deskLive(), pxNow); }
  // the desk's sell-queue warning stands beside a one-month buy only while its test allows it (rec.warn, docs/LOCK_RISK.md)
  function warnOf(s) { var R = VD.rec(F), o = F.lock && F.lock.r.filter(function (r) { return r[0] === s; })[0]; return !!(R && R.warn && R.warn.M && R.warn.M.indexOf('SQ') >= 0 && o && o[F.lock.k.indexOf('sq')]); }
  function qCell(s) { var q = VD.queue(F, s); return '<b class="' + (q.c === 'buy' ? 'good' : q.c === 'sell' ? 'crit' : 'muted') + '">' + q.t + '</b>'; }
  function medX() { return { b: b, fa: fa, num: num, pct: pct, esc: esc, tone: tone, tbl: tbl, symCell: symCell, row: row, panel: panel, toman: toman, S: S, F: F, q: qCell, warn: warnOf, px: function (s) { return VD.priceOf(F, s, pxNow); }, vx: vx(), score: scoreP, out: outP }; }
  // keep: the names of each open list whose verdict is «بخر» with that list (a name on two open lists stands in the newest one only)
  function medK() { var v = medV(), X = v && vx(); if (v) v.open.forEach(function (q) { q.keep = q.L.items.filter(function (o) { var y = X.buy[VD.key(o.s)]; return y && y.v && y.v.D === q.D; }); }); return v; }
  function medHtml(part) { var v = medK(); return v ? window.AltisMedium.html(v, medX(), part) : ''; }
  var SHORT = '<p class="fcband"><b>کوتاه‌مدت</b> · خرید فقط در یک جلسه، فروش پس از ۱۰ جلسه</p>';

  /* ---------- small pieces ---------- */
  function boot(t) { return '<div class="boot"><div class="spin"></div><p>' + (t || 'در حال خواندن…') + '</p></div>'; }
  function card(span, title, sub, body, tools) { return '<section class="card ' + span + '"><div class="hd"><h2>' + title + '</h2>' + (sub ? '<span class="sub">' + sub + '</span>' : '') + (tools || '') + '</div>' + body + '</section>'; }
  function jdt(n) { if (!n || !J) return '—'; try { var x = J.gd(n); return x == null ? '—' : fa(J.toJ(x)); } catch (e) { return '—'; } }
  function symCell(sym, ins, name) { var r = row(sym); ins = ins || (r && r.ins); name = name || (r && r.n) || ''; return (ins ? '<a class="symlink" href="#/sym/' + esc(ins) + '">' : '<span>') + '<span class="sym">' + esc(sym) + '</span>' + (name ? '<span class="sn">' + esc(name) + '</span>' : '') + (ins ? '</a>' : '</span>'); }
  function pr(v) { return typeof v === 'number' && isFinite(v) ? b(num(v)) : NA; }
  function p0(v) { return typeof v === 'number' && isFinite(v) ? b(pct(v, 0, false)) : NA; }
  function list(a) { return (a || []).length ? '<ul class="fcl">' + a.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : ''; }
  // rk(r, i): the key of the panel a tap on the row opens (chart and explanation)
  function tbl(cols, rows, extra, rk) {
    return '<div class="scroll"><table class="rows"><thead><tr>' + cols.map(function (c) { return '<th' + (c.l ? ' class="l"' : '') + '>' + c.h + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r, i) { var k = rk ? rk(r, i) : null; return '<tr' + (k ? ' class="clk' + (S.open[k] ? ' on' : '') + '" data-fc="open" data-k="' + esc(k) + '"' : '') + '>' + cols.map(function (c) { return '<td' + (c.l ? ' class="l"' : '') + '>' + c.f(r, i) + '</td>'; }).join('') + '</tr>' + (extra ? extra(r, i, cols.length) : ''); }).join('') + '</tbody></table></div>';
  }
  function famFa(f) { return (F && F.fam && F.fam[f] && F.fam[f].fa) || f; }
  var CLS = { stock: 'سهام', fund: 'صندوق', gold: 'طلا و سکه', commodity: 'کالا', crypto: 'رمزارز', fx: 'ارز', option: 'اختیار معامله', world: 'بازار جهانی' };
  var STF = [['ok', 'تأییدشده'], ['cond', 'مشروط'], ['review', 'بررسی دوباره'], ['rej', 'رد'], ['exp', 'منقضی'], ['nodata', 'بدون داده']];
  // central verdicts that are orders now: built only from status «ok» on fresh data; the page drops them again once their
  // validity date passes or the snapshot is older than three days
  function hubLive() { var H = F && F.hub; return !!(H && H.fresh && H.at && Date.now() - H.at <= 3 * 864e5); }
  function hubOrders() {
    if (!HUB || !hubLive()) return [];
    var t = today();
    return (F.hub.ok || []).filter(function (r) { return !r.until || r.until >= t; }).map(function (r) {
      var L = r.lv || {}, B = r.bt;
      return { src: 'hub', kind: 'buy', key: r.key, sym: r.sym, n: r.name, ins: r.ins, cls: r.cls, act: r.actFa || 'خرید', entry: L.buy ? { lo: L.buy[0], hi: L.buy[1] } : null, stop: L.stop, tgt: L.tp || [], rr: L.rr, fill: r.xo ? r.xo.fp : null,
        hz: r.hz, why: r.why ? [r.why] : [], until: r.until, conf: r.conf,
        validation: 'حکم مرکزی · ' + (r.stFa || '') + (B ? ' · بک‌تست ' + num(B.n) + ' معامله، موفق ' + pct(B.hit, 0, false) + (B.oosN ? '؛ برون‌نمونه ' + num(B.oosN) + ' معامله، PF ' + num(B.pf, 2) + '، میانگین ' + num(B.avgR, 2) + 'R' : '') : '') };
    });
  }
  // descriptive technical levels (Finance Hub symta): context only, never tested as a signal
  function taLine(sym) {
    var t = HUB && F && F.ta && F.ta[sym]; if (!t) return '';
    var ich = t.ich === 1 ? 'بالای ابر' : t.ich === -1 ? 'زیر ابر' : t.ich === 0 ? 'داخل ابر' : null;
    var a = [];
    if (t.sup != null || t.res != null) a.push('فیبوناچی: حمایت ' + (t.sup != null ? b(num(t.sup)) : '—') + '، مقاومت ' + (t.res != null ? b(num(t.res)) : '—'));
    if (t.floor != null || t.ceil != null) a.push('کف ' + (t.floor != null ? b(num(t.floor)) : '—') + '، سقف ' + (t.ceil != null ? b(num(t.ceil)) : '—'));
    if (ich) a.push('ایچیموکو: ' + ich);
    if (t.net5 != null) a.push('ورود پول حقیقی ۵ جلسه ' + b(toman(t.net5), tone(t.net5)));
    return a.length ? '<p><b>سطوح تکنیکال (زمینه؛ به‌عنوان سیگنال آزموده نشده):</b> ' + a.join(' · ') + ' <span class="dim">دادهٔ ' + jdt(t.d) + '</span></p>' : '';
  }

  /* ---------- chart and plain explanation of one asset (opens with a tap on its row) ---------- */
  // history: data/fchist.json (scripts/market/fchist.mjs, the same split-adjusted history the models read). For a share or a
  // fund with a TSETMC code the page also reads the newest daily rows straight from TSETMC (it answers any site), so the chart
  // shows what happened after the forecast's base date. Nothing on the chart is computed here except the drawing itself.
  var HX = null, Hload = null, Ht = 0, LV = {}, TSE = 'https://cdn.tsetmc.com/api/';
  function loadH() {
    if (HX && Date.now() - Ht < 600000) return Promise.resolve(HX);
    if (Hload) return Hload;
    Hload = M.get('fchist.json').then(function (j) { HX = j; Ht = Date.now(); Hload = null; return j; }, function () { Hload = null; HX = HX || { s: {} }; return HX; });
    return Hload;
  }
  // newest daily closes of one TSETMC instrument, adjusted like the models (back-adjusted where the reference price differs
  // from the previous close by more than 0.2%)
  function adjTse(D) {
    var n = D.length, f = 1, c = new Array(n), d = new Array(n);
    for (var i = n - 1; i >= 0; i--) {
      c[i] = D[i].pClosing * f; d[i] = D[i].dEven;
      if (i > 0 && D[i].priceYesterday > 0 && D[i - 1].pClosing > 0 && Math.abs(D[i].priceYesterday / D[i - 1].pClosing - 1) > 0.002) f *= D[i].priceYesterday / D[i - 1].pClosing;
    }
    return { d: d.slice(-130), c: c.slice(-130) };
  }
  function loadLive(ins) {
    var L = LV[ins]; if (L && (L.p || Date.now() - L.t < 300000)) return;
    LV[ins] = { p: true, t: Date.now() };
    var ctl = window.AbortController ? new AbortController() : null; if (ctl) setTimeout(function () { ctl.abort(); }, 25000);
    fetch(TSE + 'ClosingPrice/GetClosingPriceDailyList/' + encodeURIComponent(ins) + '/0', { cache: 'no-store', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { var D = (j.closingPriceDaily || []).filter(function (x) { return x.pClosing > 0 && x.dEven > 19000000; }).sort(function (a, c) { return a.dEven - c.dEven; }); LV[ins] = { t: Date.now(), s: D.length > 1 ? adjTse(D) : null }; },
        function () { LV[ins] = { t: Date.now(), s: null, err: 1 }; })
      .then(function () { if (here()) draw(); });
  }
  // the series to draw: the live TSETMC read when it reached the page and covers the base date, otherwise the stored history
  function seriesOf(key, ins) {
    var h = HX && HX.s && HX.s[key], g = astHist(key); if (g && (!h || g.d[g.d.length - 1] >= h.d[h.d.length - 1])) h = g; ins = ins || (h && h.ins) || '';
    if (ins) loadLive(ins);
    var L = ins && LV[ins] && LV[ins].s;
    if (L && L.d.length > 1 && (!h || L.d[L.d.length - 1] >= h.d[h.d.length - 1])) return { d: L.d, c: L.c, live: 1, ins: ins };
    return h ? { d: h.d, c: h.c, live: 0, ins: ins } : null;
  }
  function svgEsc(s) { return esc(String(s)); }
  /** ov: {base: yyyymmdd, px, h, fan: [{a, b, cls}], mid, lines: [{y, cls, t}], band: {lo, hi, t}} */
  function chartSvg(sr, ov) {
    var W = 720, Ht0 = 260, L = 6, R = 590, T = 12, B = 230;
    var d = sr.d, c = sr.c, n = d.length, bi = n - 1;
    for (var i = 0; i < n; i++) if (d[i] === ov.base) { bi = i; break; } else if (d[i] > ov.base) { bi = Math.max(0, i - 1); break; }
    var from = Math.max(0, bi - 89), after = n - 1 - bi, hz = Math.max(ov.h || 0, after), slots = (bi - from) + hz;
    if (slots < 2) slots = 2;
    var vals = c.slice(from).slice(), add = function (v) { if (typeof v === 'number' && isFinite(v) && v > 0) vals.push(v); };
    (ov.fan || []).forEach(function (f) { add(f.a); add(f.b); }); add(ov.mid); add(ov.px);
    (ov.lines || []).forEach(function (l) { add(l.y); }); if (ov.band) { add(ov.band.lo); add(ov.band.hi); }
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals), pad = (hi - lo) * 0.06 || hi * 0.02; lo -= pad; hi += pad;
    var X = function (k) { return L + (R - L) * (k - from) / slots; }, Y = function (v) { return B - (B - T) * (v - lo) / (hi - lo); };
    var bx = X(bi), ex = X(bi + (ov.h || hz)), by = Y(ov.px || c[bi]), s = '';
    s += '<rect x="' + bx.toFixed(1) + '" y="' + T + '" width="' + Math.max(0, X(from + slots) - bx).toFixed(1) + '" height="' + (B - T) + '" class="fz"/>';
    (ov.fan || []).forEach(function (f) { s += '<polygon class="fan ' + (f.cls || '') + '" points="' + bx.toFixed(1) + ',' + by.toFixed(1) + ' ' + ex.toFixed(1) + ',' + Y(f.b).toFixed(1) + ' ' + ex.toFixed(1) + ',' + Y(f.a).toFixed(1) + '"/>'; });
    if (ov.band) s += '<rect class="band" x="' + bx.toFixed(1) + '" width="' + Math.max(4, ex - bx).toFixed(1) + '" y="' + Y(ov.band.hi).toFixed(1) + '" height="' + Math.max(1.5, Y(ov.band.lo) - Y(ov.band.hi)).toFixed(1) + '"/>';
    var lab = [];
    (ov.lines || []).forEach(function (l) { if (!(l.y > 0)) return; var y = Y(l.y); s += '<line class="ln ' + l.cls + '" x1="' + bx.toFixed(1) + '" x2="' + R + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"/>'; lab.push({ y: y, cls: l.cls, t: l.t + ' ' + num(l.y) }); });
    if (ov.mid > 0) s += '<line class="ln mid" x1="' + bx.toFixed(1) + '" y1="' + by.toFixed(1) + '" x2="' + ex.toFixed(1) + '" y2="' + Y(ov.mid).toFixed(1) + '"/>';
    var p = []; for (var k = from; k <= bi; k++) p.push(X(k).toFixed(1) + ',' + Y(c[k]).toFixed(1));
    s += '<polyline class="hist" points="' + p.join(' ') + '"/>';
    if (after > 0) { var q = []; for (var m = bi; m < n; m++) q.push(X(m).toFixed(1) + ',' + Y(c[m]).toFixed(1)); s += '<polyline class="real" points="' + q.join(' ') + '"/>'; }
    s += '<line class="ln base" x1="' + bx.toFixed(1) + '" x2="' + bx.toFixed(1) + '" y1="' + T + '" y2="' + B + '"/><circle class="dot" cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" r="3.5"/>';
    lab.sort(function (a, z) { return a.y - z.y; }); for (var j = 1; j < lab.length; j++) if (lab[j].y - lab[j - 1].y < 13) lab[j].y = lab[j - 1].y + 13;
    lab.forEach(function (l) { s += '<text class="lt ' + l.cls + '" x="' + (R + 6) + '" y="' + (l.y + 4).toFixed(1) + '">' + svgEsc(l.t) + '</text>'; });
    s += '<text class="ax" x="' + L + '" y="' + (B + 18) + '">' + svgEsc(jdt(d[from])) + '</text><text class="ax" x="' + bx.toFixed(1) + '" y="' + (B + 18) + '" text-anchor="middle">' + svgEsc(jdt(d[bi])) + '</text>' +
      (ov.h ? '<text class="ax" x="' + ex.toFixed(1) + '" y="' + (B + 18) + '" text-anchor="end">+' + svgEsc(fa(ov.h)) + ' جلسه</text>' : '');
    return '<svg class="fcchart" viewBox="0 0 ' + W + ' ' + Ht0 + '" role="img" aria-label="نمودار قیمت و پیش‌بینی">' + s + '</svg>';
  }
  // what the forecast row says, in plain sentences; every number comes from the row itself
  function fcPlain(r) {
    var h = fa(r.h) + ' جلسهٔ معاملاتی بعد', a = [], px = r.px, s = r.s || 0;
    a.push('قیمت پایه ' + b(num(px)) + ' در ' + jdt(r.d) + '. هر عدد زیر برای ' + h + ' از همین تاریخ است.');
    if (r.up != null) a.push('احتمال اینکه قیمت پس از این ' + fa(r.h) + ' جلسه بالاتر باشد ' + b(pct(r.up, 0, false), 'good') + ' و پایین‌تر ' + b(pct(r.dn, 0, false), 'crit') + (r.flat != null ? '؛ تقریباً بدون تغییر ' + pct(r.flat, 0, false) : '') + '.');
    if (r.q) a.push('قیمت پس از ' + fa(r.h) + ' جلسه با احتمال ۸۰٪ بین ' + b(num(r.q[0])) + ' و ' + b(num(r.q[2])) + ' است؛ میانهٔ آن ' + b(num(r.q[1])) + '.');
    if (r.hi != null) a.push('بالاترین قیمت محتمل در این مدت ' + b(num(r.hi)) + ' و پایین‌ترین ' + b(num(r.lo)) + '.');
    if (r.bot != null) a.push('احتمال اینکه امروز کف باشد (در این مدت پایین‌تر از ' + num(px * (1 - 0.25 * s)) + ' نرود و دست‌کم به ' + num(px * (1 + s)) + ' برسد) ' + b(pct(r.bot, 0, false)) + (r.bot0 != null ? '، در برابر نرخ عادی ' + pct(r.bot0, 0, false) : '') +
      '. احتمال سقف بودن (بالاتر از ' + num(px * (1 + 0.25 * s)) + ' نرود و دست‌کم تا ' + num(px * (1 - s)) + ' پایین بیاید) ' + b(pct(r.top, 0, false)) + (r.top0 != null ? '، نرخ عادی ' + pct(r.top0, 0, false) : '') + '.');
    if (r.tp != null) a.push('احتمال رسیدن به هدف ' + b(num(r.tgt), 'good') + ' پیش از حد ضرر ' + b(num(r.stop), 'crit') + ' در این مدت ' + b(pct(r.tp, 0, false)) + (r.tp0 != null ? '، در برابر نرخ عادی ' + pct(r.tp0, 0, false) : '') + '.' +
      (r.ev != null ? ' بازده مورد انتظار همین معامله پس از هزینه، به محاسبهٔ خود مدل: ' + b(pct(r.ev * s, 1), tone(r.ev)) + ' (با معامله آزموده نشده).' : ''));
    if (r.dd != null) a.push('احتمال افت شدید تا زیر ' + b(num(r.ddAt), 'crit') + ' در این مدت ' + b(pct(r.dd, 0, false), r.dd > r.dd0 ? 'crit' : '') + (r.dd0 != null ? '، نرخ عادی ' + pct(r.dd0, 0, false) : '') + '.');
    if (r.p80) a.push('بازهٔ ۸۰٪ تا ' + jdt(r.exp) + ': ' + b(num(r.p80[0])) + ' تا ' + b(num(r.p80[1])) + '؛ بازهٔ ۹۵٪: ' + num(r.p95[0]) + ' تا ' + num(r.p95[1]) + '. در گذشته قیمت در ' + pct(r.cov80, 0, false) + ' موارد داخل بازهٔ ۸۰٪ مانده است (' + fa(r.n) + ' مورد).');
    return a;
  }
  function fcOv(r) {
    var ov = { base: r.d, px: r.px, h: r.h, fan: [], lines: [] };
    if (r.p95) ov.fan.push({ a: r.p95[0], b: r.p95[1], cls: 'w' });
    if (r.p80) ov.fan.push({ a: r.p80[0], b: r.p80[1] });
    if (r.q) { ov.fan.push({ a: r.q[0], b: r.q[2] }); ov.mid = r.q[1]; }
    if (r.hi != null) { ov.lines.push({ y: r.hi, cls: 'hl', t: 'سقف محتمل' }); ov.lines.push({ y: r.lo, cls: 'hl', t: 'کف محتمل' }); }
    if (r.tgt) { ov.lines.push({ y: r.tgt, cls: 'tg', t: 'هدف' }); ov.lines.push({ y: r.stop, cls: 'sl', t: 'حد ضرر' }); }
    if (r.ddAt) ov.lines.push({ y: r.ddAt, cls: 'dd', t: 'مرز افت شدید' });
    return ov;
  }
  function ordOv(o) {
    var ov = { base: null, px: 0, h: o.horizon || 0, fan: [], lines: [] };
    if (o.entry) ov.band = { lo: o.entry.lo, hi: o.entry.hi };
    (o.tgt || []).forEach(function (t, i) { ov.lines.push({ y: t, cls: 'tg', t: 'هدف' + (o.tgt.length > 1 ? ' ' + fa(i + 1) : '') }); });
    if (o.stop) ov.lines.push({ y: o.stop, cls: 'sl', t: 'حد ضرر' });
    if (o.entry) { ov.lines.push({ y: o.entry.hi, cls: 'en', t: 'سقف ورود' }); ov.lines.push({ y: o.entry.lo, cls: 'en', t: 'کف ورود' }); }
    return ov;
  }
  function taOv(ov, sym) {
    var t = F && F.ta && F.ta[sym]; if (!t) return ov;
    if (t.sup != null) ov.lines.push({ y: t.sup, cls: 'ta', t: 'حمایت' }); if (t.res != null) ov.lines.push({ y: t.res, cls: 'ta', t: 'مقاومت' });
    return ov;
  }
  function legend(sr, ov) {
    var a = ['<span class="lg hist">قیمت تا تاریخ پایه</span>'];
    if (sr.d[sr.d.length - 1] > ov.base) a.push('<span class="lg real">قیمت واقعیِ پس از پیش‌بینی</span>');
    if ((ov.fan || []).length) a.push('<span class="lg fan">بازهٔ پیش‌بینی</span>');
    if (ov.band) a.push('<span class="lg band">بازهٔ ورود</span>');
    return '<div class="fclg">' + a.join('') + '</div>';
  }
  /** the panel under a row: chart, the numbers in sentences, the TSETMC source and a link to the full symbol page */
  function panel(key, ins, ov, plain, extra) {
    if (!HX) { loadH().then(function () { if (here()) draw(); }); return '<div class="boot"><div class="spin"></div><p>در حال خواندن سابقهٔ قیمت…</p></div>'; }
    var sr = seriesOf(key, ins), ch;
    if (sr && sr.d.length > 1) {
      if (ov.base == null || !ov.base) ov.base = sr.d[sr.d.length - 1];
      ch = chartSvg(sr, ov) + legend(sr, ov) + '<p class="dim">' + (sr.live ? 'سابقهٔ قیمت همین حالا از TSETMC خوانده شد؛ ' : 'سابقهٔ قیمتی که مدل‌ها خوانده‌اند؛ ') + (/^[gx]:/.test(key) ? '' : 'تعدیل‌شده برای افزایش سرمایه و سود نقدی. ') + 'آخرین داده: ' + jdt(sr.d[sr.d.length - 1]) + '.</p>';
    } else ch = '<p class="dim">' + (ins && LV[ins] && LV[ins].p ? 'در حال خواندن سابقهٔ قیمت از TSETMC…' : 'سابقهٔ قیمت این دارایی در فایل نمودار نیست.') + '</p>';
    var link = sr && sr.ins ? '<p><a class="symlink" href="#/sym/' + esc(sr.ins) + '">صفحهٔ کامل نماد (معاملات، سفارش‌ها، حقیقی و حقوقی)</a></p>' : '';
    return ch + (plain && plain.length ? '<ul class="fcl">' + plain.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>' : '') + (extra || '') + link;
  }

  /* ---------- option orders: only strategies whose walk-forward record passed (scripts/market/optledger.mjs) ---------- */
  var LG = null, LGt = 0, LGload = null;
  function loadL() {
    if (LG && Date.now() - LGt < 600000) return Promise.resolve(LG);
    if (LGload) return LGload;
    LGload = M.get('optledger.json').then(function (j) { LG = j || {}; LGt = Date.now(); LGload = null; return LG; }, function () { LG = LG || {}; LGt = Date.now(); LGload = null; return LG; });
    return LGload;
  }
  function optPassed() { var X = window.OptStrat; return !X || !LG || !LG.stats ? [] : Object.keys(X.META).filter(function (k) { return LG.stats[k] && LG.stats[k].status === 'passed'; }); }
  function optOrders() {
    if (!LG) { loadL().then(function () { if (here()) draw(); }); return []; }
    var ok = optPassed();
    var en = optEntry(); if (!ok.length || !en || !en.ok) return [];
    return (LG.open || []).filter(function (e) { return e.d === LG.asOf && ok.indexOf(e.k) >= 0 && e.o && J.gd(+e.end) > en.e; });   // a contract that expires by the entry session is not an order
  }
  // the session's option orders are for the first session after it only (the same rule as the desk's buy list): once that
  // session has passed, or a later one has started, they are not shown as orders
  function optEntry() { var D = J && LG && LG.asOf ? J.gd(LG.asOf) : null; return D == null ? null : entryOf(D); }
  // one card per underlying and expiry: rows of the same strategy that differ only in strike are the same trade for the reader,
  // so the first (the scanner's best) is the order and the others are listed under it
  function optGroups(OP) {
    var G = [], at = {};
    OP.forEach(function (e) { var g = e.k + '|' + e.ua + '|' + e.end; if (at[g] == null) { at[g] = G.length; G.push({ e: e, alt: [] }); } else G[at[g]].alt.push(e); });
    return G;
  }
  function optCards(OP) { return optGroups(OP).map(function (g) { return optCard(g.e, g.alt); }).join(''); }
  // the order in plain words, for someone who has never traded an option: what each leg means and the two cases at expiry
  function optPlain(e) {
    var sh = e.size || 1000, K = e.K || [], S = e.S, R = function (v) { return b(num(Math.round(v))) + ' ریال'; };
    var leg = function (i) { return (e.o || []).filter(function (x) { return x[0] === i; })[0]; }, p0 = leg(0), prem = p0 ? p0[2] : null;
    var up = function (k) { return S > 0 ? pct(k / S - 1, 1) : '—'; }, end = jdt(+e.end), ua = '<b>' + esc(e.uaS) + '</b>';
    var t = {
      CoveredCall: '<p>شما ' + fa(sh) + ' سهم ' + ua + ' می‌خرید و هم‌زمان به کس دیگری این حق را می‌فروشید که تا ' + end + ' همین سهم‌ها را از شما به قیمت ' + R(K[0]) + ' برای هر سهم بخرد. بابت این حق همین حالا حدود ' + R((prem || 0) * sh) + ' می‌گیرید.</p>' +
        '<ul class="fcl"><li><b>اگر روز سررسید قیمت ' + esc(e.uaS) + ' ' + num(K[0]) + ' یا بیشتر باشد:</b> سهم‌ها به قیمت ' + num(K[0]) + ' از شما خریده می‌شود و به بیشترین سود می‌رسید. برای این حالت قیمت باید ' + up(K[0]) + ' نسبت به ' + num(S) + ' بالا برود.</li>' +
        '<li><b>اگر کمتر باشد:</b> سهم‌ها پیش شما می‌ماند و پولی که برای حق گرفته‌اید هم مال شماست. در آزمون، سهم همان روز سررسید با قیمت پایانی فروخته شده است. اگر قیمت زیر ' + num(e.bep) + ' باشد زیان کرده‌اید.</li></ul>' +
        (S > 0 && prem != null ? '<p class="dim">پولی که از فروش حق می‌گیرید ' + pct(prem / S, 2, false) + ' قیمت سهم است؛ پس نتیجهٔ این دستور بیشتر به حرکت قیمت خود سهم تا سررسید بستگی دارد.</p>' : ''),
      LongCall: '<p>حق خرید ' + fa(sh) + ' سهم ' + ua + ' به قیمت ' + R(K[0]) + ' تا ' + end + ' را می‌خرید. اگر روز سررسید قیمت بالای ' + num(e.bep) + ' باشد سود می‌کنید؛ اگر زیر ' + num(K[0]) + ' باشد همهٔ پولی که داده‌اید از دست می‌رود.</p>',
      LongPut: '<p>حق فروش ' + fa(sh) + ' سهم ' + ua + ' به قیمت ' + R(K[0]) + ' تا ' + end + ' را می‌خرید. اگر روز سررسید قیمت زیر ' + num(e.bep) + ' باشد سود می‌کنید؛ اگر بالای ' + num(K[0]) + ' باشد همهٔ پولی که داده‌اید از دست می‌رود.</p>',
      ProtectivePut: '<p>سهم ' + ua + ' را می‌خرید و حق فروش آن به قیمت ' + R(K[0]) + ' تا ' + end + ' را هم می‌خرید؛ مثل بیمه: اگر قیمت زیر ' + num(K[0]) + ' برود، می‌توانید به همان ' + num(K[0]) + ' بفروشید.</p>',
      BullCallSpread: '<p>حق خرید ' + ua + ' با قیمت اعمال ' + num(K[0]) + ' را می‌خرید و حق خرید با قیمت اعمال ' + num(K[1]) + ' را می‌فروشید. اگر روز سررسید قیمت بالای ' + num(K[1]) + ' باشد به بیشترین سود می‌رسید؛ اگر زیر ' + num(K[0]) + ' باشد همهٔ هزینه از دست می‌رود.</p>',
      BearPutSpread: '<p>حق فروش ' + ua + ' با قیمت اعمال ' + num(K[1]) + ' را می‌خرید و حق فروش با قیمت اعمال ' + num(K[0]) + ' را می‌فروشید. اگر روز سررسید قیمت زیر ' + num(K[0]) + ' باشد به بیشترین سود می‌رسید؛ اگر بالای ' + num(K[1]) + ' باشد همهٔ هزینه از دست می‌رود.</p>',
      LongStraddle: '<p>حق خرید و حق فروش ' + ua + ' را هر دو با قیمت اعمال ' + num(K[0]) + ' می‌خرید. سود وقتی است که قیمت روز سررسید خیلی از ' + num(K[0]) + ' دور شود: زیر ' + num(e.lb) + ' یا بالای ' + num(e.hb) + '.</p>',
      Conversion: '<p>سهم ' + ua + ' را می‌خرید، حق فروش را می‌خرید و حق خرید را می‌فروشید، هر سه با یک قیمت اعمال. نتیجه تقریباً به حرکت قیمت بستگی ندارد و شبیه سودی ثابت تا ' + end + ' است.</p>'
    };
    return t[e.k] ? '<div class="note optplain"><p><b>به زبان ساده</b></p>' + t[e.k] + '</div>' : '';
  }
  // the words used on the cards, once above them
  function optWords() {
    return '<details class="fcwhy"><summary>اختیار معامله را نمی‌شناسید؟ این چند واژه کافی است</summary><ul class="fcl">' +
      '<li><b>اختیار خرید:</b> حقِ خریدن یک سهم با قیمتی مشخص تا تاریخی مشخص. اسمش در بورس با «ض» شروع می‌شود.</li>' +
      '<li><b>اختیار فروش:</b> حقِ فروختن یک سهم با قیمتی مشخص تا تاریخی مشخص. اسمش با «ط» شروع می‌شود.</li>' +
      '<li><b>قیمت اعمال:</b> همان قیمتِ مشخص در قرارداد. <b>سررسید:</b> آخرین روز قرارداد.</li>' +
      '<li><b>قیمت قرارداد:</b> پولی که خریدار حق به فروشنده می‌دهد، برای هر سهم؛ هر قرارداد برای چند سهم است (روی هر کارت نوشته شده).</li>' +
      '<li><b>سفارش محدود:</b> سفارشی که فقط با همان قیمت یا بهتر انجام می‌شود. همهٔ قدم‌ها را با سفارش محدود بگذارید.</li>' +
      '<li>اگر در سامانهٔ معاملاتی کارگزاری‌تان بخش اختیار معامله را نمی‌بینید، از کارگزاری بپرسید چطور فعال می‌شود.</li></ul></details>';
  }
  function optSteps(e) {
    var tn = { C: 'اختیار خرید', P: 'اختیار فروش' };
    return '<ol class="fcl">' + e.o.map(function (x) {
      var buy = x[1] === 'buy', verb = buy ? '<b class="good">بخرید</b>' : '<b class="crit">بفروشید</b>', lim = buy ? 'حداکثر' : 'حداقل';
      if (x[0] === 'base') return '<li>' + verb + ': سهم پایه <b>' + esc(e.uaS) + '</b>، ' + b(fa(e.size)) + ' سهم برای هر قرارداد، با قیمت ' + lim + ' ' + b(num(x[2])) + ' ریال.</li>';
      var i = x[0];
      return '<li>' + verb + ': <b>' + esc(e.s[i] || '') + '</b> (' + (tn[(e.t || [])[i]] || 'قرارداد') + '، اعمال ' + b(num(e.K[Math.min(i, e.K.length - 1)])) + '، سررسید ' + jdt(+e.end) + ')، با سفارش محدود به قیمت ' + lim + ' ' + b(num(x[2])) + ' ریال.</li>';
    }).join('') + '</ol>';
  }
  /* the order as a table, one row per leg (Amir, 2026-12-21: «تعداد خرید و فروش و قیمت و اینها را هم بگو. خیلی شفاف بگو»):
   * side, what to trade, how many for one unit of the strategy, the limit price per share and the money of that leg.
   * One unit = one contract of each option leg (and, for a strategy with the stock, `size` shares of it). Nothing here sizes the
   * position: how many units is the user's choice, and the table says how many the queues held at these prices (e.qty). */
  function optTable(e) {
    var tn = { C: 'اختیار خرید', P: 'اختیار فروش' }, sh = e.size || 1000;
    var rows = (e.o || []).map(function (x) {
      var buy = x[1] === 'buy', base = x[0] === 'base', i = base ? -1 : x[0];
      return { side: buy ? '<b class="good">خرید</b>' : '<b class="crit">فروش</b>',
        what: base ? '<b>' + esc(e.uaS) + '</b> <span class="dim">(سهم پایه)</span>' : '<b>' + esc((e.s || [])[i] || '') + '</b> <span class="dim">(' + (tn[(e.t || [])[i]] || 'قرارداد') + '، اعمال ' + num((e.K || [])[Math.min(i, (e.K || []).length - 1)]) + ')</span>',
        qty: base ? b(fa(sh)) + ' سهم' : b(fa(1)) + ' قرارداد <span class="dim">(' + fa(sh) + ' سهم)</span>',
        px: (buy ? 'حداکثر ' : 'حداقل ') + b(num(x[2])),
        amt: b(num(Math.round(x[2] * sh))) + ' <span class="dim">' + (buy ? 'پرداخت' : 'دریافت') + '</span>' };
    });
    var net = typeof e.cost === 'number' ? Math.round(e.cost * sh) : null;
    return tbl([{ h: 'سمت', f: function (r) { return r.side; } }, { h: 'نماد', f: function (r) { return r.what; } }, { h: 'تعداد', l: 1, f: function (r) { return r.qty; } },
      { h: 'قیمت سفارش محدود (ریال، هر سهم)', l: 1, f: function (r) { return r.px; } }, { h: 'مبلغ (ریال)', l: 1, f: function (r) { return r.amt; } }], rows) +
      '<p>' + (net != null ? '<b>' + (net >= 0 ? 'خالص پرداختی' : 'خالص دریافتی') + ' برای هر واحد، با کارمزد:</b> ' + b(num(Math.abs(net))) + ' ریال · ' : '') +
      '<b>سررسید:</b> ' + jdt(+e.end) + (typeof e.days === 'number' ? ' (' + fa(e.days) + ' روز)' : '') + ' · <b>تعداد واحد:</b> انتخاب شماست' + (typeof e.qty === 'number' ? '؛ با همین قیمت‌ها در صف حداکثر ' + b(fa(e.qty)) + ' واحد بود.' : '.') + '</p>';
  }
  function optCard(e, alt) {
    var X = window.OptStrat, st = LG.stats[e.k], m = X.META[e.k], shares = e.size || 1000;
    var gain = e.mx != null ? b(num(Math.round(e.mx * shares))) + ' ریال (' + pct(e.mp, 1) + ')' : 'بدون سقف';
    var be = e.lb != null ? b(num(e.lb)) + ' و ' + b(num(e.hb)) : e.bep != null ? b(num(e.bep)) : '—';
    return '<div class="fcpanel optord"><h3 class="fch">' + esc(m.fa) + ' · ' + esc(e.uaS) + '</h3>' +
      '<p><b>کی:</b> در اولین جلسهٔ معاملاتی بعد از ' + jdt(e.d) + '، از شروع معاملات. اگر قیمت هر پا بدتر از عدد همان پا بود، وارد نشوید؛ آزمون با همین قیمت‌ها انجام شده است. مهلت: ' + (optEntry() ? 'تا ساعت ۱۲:۳۰ ' + dayFa(optEntry().e) : 'فقط همان یک جلسه') + '.</p>' +
      optPlain(e) +
      '<p><b>سفارش‌ها (برای هر واحد):</b></p>' + optTable(e) +
      '<p><b>چه کار کنید (به همین ترتیب، برای هر یک قرارداد):</b></p>' + optSteps(e) +
      '<p><b>خروج:</b> تا سررسید ' + jdt(+e.end) + ' (' + fa(e.days) + ' روز) نگه دارید؛ در سررسید قراردادهای در سود اعمال می‌شوند و نتیجه با قیمت پایانی روز سررسید حساب می‌شود. نقطهٔ سربه‌سر قیمت پایه: ' + be + '.</p>' +
      '<p><b>بیشترین زیان:</b> ' + b(num(Math.round(Math.abs(e.ml || 0) * shares))) + ' ریال برای هر قرارداد · <b>بیشترین سود:</b> ' + gain + ' · کارمزدها و مالیات فروش در این عددها حساب شده است.</p>' +
      '<p class="dim">' + optSrc(st) + ': ' + fa(st.n) + ' موقعیت بسته‌شده در ' + fa(st.expiries) + ' سررسید، میانگین بازده پس از کارمزد ' + pct(st.mean, 1) + '، سودده ' + pct(st.hit, 0, false) + '. با این قیمت‌ها در صف حداکثر ' + fa(e.qty) + ' قرارداد بود؛ حجم را خودتان انتخاب کنید. وجه تضمین فروش اختیار را کارگزار می‌گیرد و اینجا حساب نشده است. سود تضمینی نیست.</p>' +
      (alt && alt.length ? '<p class="dim">همین دستور با همین سهم و سررسید و قیمت اعمال دیگر هم در فهرست آزمون آمده است: ' + alt.map(function (a) { var p = (a.o || []).filter(function (x) { return x[0] === 0; })[0]; return 'اعمال ' + num(a.K[0]) + (p ? ' (قیمت قرارداد ' + num(p[2]) + ')' : ''); }).join('، ') + '. یکی را انتخاب کنید، نه همه را.</p>' : '') + '</div>';
  }

  // which record gave the verdict: the forward record (optledger.mjs) or the historical test on past TSETMC prices (optback.mjs)
  function optSrc(st) {
    var B = LG.back;
    if (st.by !== 'back' || !B) return 'سابقهٔ آزمون رو‌به‌جلو';
    return 'آزمون پیش‌رونده روی قیمت‌های گذشتهٔ TSETMC (' + jdt(B.from) + ' تا ' + jdt(B.to) + '، با قیمت پایانی هر روز و اختلاف خرید و فروش مدل‌شدهٔ ' + pct(B.spread, 1, false) + ' در هر طرف؛ با دو برابر این اختلاف و در هر دو نیمهٔ دوره هم مثبت بوده است)';
  }
  function optMore() {
    var X = window.OptStrat;
    if (!LG) { loadL().then(function () { if (here()) draw(); }); return '<div class="boot"><div class="spin"></div></div>'; }
    var r = LG.rules || { minN: 30, minExp: 3 }, stf = { passed: '<span class="good">قبول؛ دستور می‌دهد</span>', failed: '<span class="crit">رد</span>', testing: '<span class="muted">در حال آزمون</span>' };
    var head = '<p>دستور اختیار معامله فقط از استراتژی‌ای ساخته می‌شود که آزمون رو‌به‌جلویش قبول شده باشد: هر جلسه پس از پایان معاملات، ' + fa(r.top || 3) + ' ردیف اول هر استراتژی با قیمت قابل اجرای همان لحظه ثبت، تا سررسید نگه داشته و با قیمت پایانی روز سررسید و همهٔ کارمزدها تسویه می‌شود. شرط قبول: دست‌کم ' + fa(r.minN) + ' موقعیت بسته‌شده در ' + fa(r.minExp) + ' سررسید، میانگین بازده مثبت و مثبت در ۶۰٪ سررسیدها. کنار این ثبت، همین کار روی قیمت‌های گذشتهٔ قراردادها هم انجام می‌شود (آزمون تاریخی): برنامهٔ ویندوز Altis در ایران قراردادهای جاری و سررسیدشده را از TSETMC (سایت جدید و قدیم) می‌خواند و همین قاعده روز‌به‌روز و بدون دیدن آینده اجرا می‌شود. چون TSETMC بهترین قیمت خرید و فروش گذشته را نگه نمی‌دارد، قیمت هر روز قیمت پایانی آن روز است و اختلاف خرید و فروش مدل می‌شود؛ برای همین شرط قبول آزمون تاریخی سخت‌تر است: دست‌کم ' + fa((LG.back && LG.back.rules && LG.back.rules.minExp) || 6) + ' سررسید، و مثبت با دو برابر اختلاف و در هر دو نیمهٔ دوره. اگر ثبت رو‌به‌جلو رد شود، استراتژی دستور نمی‌دهد.</p>';
    if (!X || !LG.stats) return head + '<p class="note">ثبت هنوز شروع نشده است. دیده‌بان اختیار را برنامهٔ ویندوز Altis یا صفحهٔ «فرستادن داده» در گوشی، پس از هر جلسه از TSETMC می‌خواند و می‌فرستد؛ با اولین فایل، ثبت شروع می‌شود.</p>';
    var first = (LG.open || []).concat(LG.settled || []).reduce(function (m, e) { return !m || e.d < m ? e.d : m; }, null);
    return head + '<p class="dim">ثبت از ' + jdt(first) + ' · آخرین جلسهٔ ثبت‌شده ' + jdt(LG.asOf) + ' · ' + fa((LG.open || []).length) + ' موقعیت باز</p>' +
      tbl([{ h: 'استراتژی', f: function (k) { return esc(X.META[k].fa); } }, { h: 'وضعیت', f: function (k) { return stf[LG.stats[k].status] || '—'; } },
        { h: 'بسته‌شده', l: 1, f: function (k) { return b(fa(LG.stats[k].n)) + ' <span class="dim">از ' + fa(r.minN) + '</span>'; } },
        { h: 'سررسید', l: 1, f: function (k) { return b(fa(LG.stats[k].expiries)) + ' <span class="dim">از ' + fa(LG.stats[k].by === 'back' && LG.back ? LG.back.rules.minExp : r.minExp) + '</span>'; } },
        { h: 'میانگین بازده', l: 1, f: function (k) { return LG.stats[k].mean != null ? b(pct(LG.stats[k].mean, 1), tone(LG.stats[k].mean)) : NA; } },
        { h: 'سودده', l: 1, f: function (k) { return LG.stats[k].hit != null ? b(pct(LG.stats[k].hit, 0, false)) : NA; } },
        { h: 'آزمون تاریخی', f: function (k) { var bk = LG.stats[k].back; return bk ? (stf[bk.verdict] || '—') + ' <span class="dim">' + fa(bk.n) + ' موقعیت، ' + fa(bk.expiries) + ' سررسید' + (bk.mean != null ? '، ' + pct(bk.mean, 1) : '') + '</span>' : '<span class="dim">هنوز فایلی نرسیده</span>'; } }], Object.keys(X.META).filter(function (k) { return LG.stats[k]; }));
  }

  /* ---------- gold, currencies, crypto: the engine's timing rules (data/engine/assetsig.json) ----------
   * Every class is tested walk-forward after cost each time the engine runs; an asset is a signal only when its class passed
   * every line of the test and the rule has switched on or off in the last closes. The rest carry their reason. */
  var ASTKEY = { 'g:geram18': 1, 'g:sekee': 1, 'g:price_dollar_rl': 1, 'g:crypto-tether-irr': 1, 'x:btc': 1, 'x:eth': 1, 'g:ons': 1 };
  function astList() { return (F && F.assets && F.assets.list) || []; }
  function astHist(key) { var a = astList().filter(function (x) { return x.key === key; })[0]; return a && a.h && a.h.d.length > 1 ? a.h : null; }
  function astCls(a) { return (F.assets && F.assets.cls && F.assets.cls[a.cls]) || {}; }
  function astRule(c) { return (F.assets.rules && F.assets.rules[c.rule]) || c.rule || '—'; }
  function astFresh() { var t = F && F.assets && Date.parse(F.assets.at); return !!t && Date.now() - t <= 4 * 864e5; }
  function astSig(side) { return astFresh() ? astList().filter(function (a) { return a.sig && a.sig.side === side; }) : []; }
  // a line of the test that failed, with its own numbers: short (the table) and full (the panel)
  function astFail(k, c, full) {
    var R = c.rec || {}, G = (F.assets && F.assets.gate) || {}, P = function (v, d) { return pct(v, d == null ? 0 : d, false); };
    var T = {
      p: ['برتری قاعده‌اش بر خرید در روزهای تصادفی ثابت نشد (احتمال شانس ' + P(R.p, 1) + '، حد ' + P(G.p, 1) + ')', 'اگر همان خریدها به روزهای دیگری جابه‌جا می‌شد، در ' + P(R.p, 1) + ' حالت‌ها نتیجه همین‌قدر خوب یا بهتر بود؛ حد قبولی ' + P(G.p, 1) + ' است.'],
      dd: ['افت قاعده‌اش از نگه‌داشتن خود دارایی بیشتر بود (' + P(Math.abs(R.dd), 1) + ' در برابر ' + P(Math.abs(R.holdDd), 1) + ')', 'بیشترین افت قاعده ' + P(Math.abs(R.dd), 1) + ' بود و بیشترین افت نگه‌داشتن خود دارایی ' + P(Math.abs(R.holdDd), 1) + '؛ قاعده باید کم‌افت‌تر باشد.'],
      recent: ['قاعده‌اش در سال جاری و سال قبل میلادی زیان داده است (' + pct(R.last2, 0) + ')', 'نتیجهٔ سال جاری و سال قبل میلادی با هم ' + pct(R.last2, 1) + ' بود؛ قاعده‌ای که تازگی زیان داده سیگنال نمی‌دهد.'],
      years: ['قاعده‌اش فقط در ' + fa(R.ypos) + ' سال از ' + fa(R.yn) + ' سال سود داد', 'در ' + fa(R.ypos) + ' سال از ' + fa(R.yn) + ' سال مثبت بود؛ حد قبولی ' + P(G.years) + ' سال‌هاست.'],
      avg: ['قاعده‌اش پس از هزینه سود نداد', 'میانگین معامله‌ها پس از هزینه مثبت نبود.'], c2: ['قاعده‌اش با هزینهٔ دو برابر سود نداد', 'با هزینهٔ دو برابر، میانگین معامله‌ها مثبت نماند.'],
      pf: ['سودهای قاعده‌اش به‌اندازهٔ کافی از زیان‌ها بیشتر نبود', 'نسبت جمع سودها به جمع زیان‌ها ' + num(R.pf, 2) + ' بود؛ حد قبولی ' + num(G.pf, 1) + ' است.'], n: ['معاملهٔ آزمون کم است', 'فقط ' + fa(R.n) + ' معامله در آزمون بود؛ حد قبولی ' + fa(G.n) + ' است.'], plan: ['دورهٔ پایش این گروه تمام شده و باید تازه شود', 'دورهٔ پایش این گروه تمام شده است؛ تا نوشتن دورهٔ تازه سیگنالی نمی‌آید.'], error: ['آزمون اجرا نشد', 'آزمون این گروه این بار اجرا نشد.'] };
    var x = T[k] || ['آزمون را نگذراند', 'آزمون را نگذراند.']; return x[full ? 1 : 0];
  }
  function astPx(a) { return a.px == null ? '' : b(num(a.px, a.px < 1000 ? 2 : 0)) + ' <span class="dim">' + (/^x:|^g:ons$/.test(a.key) ? 'دلار' : 'ریال') + ' · ' + jdt(a.d) + '</span>'; }
  var ASTORD = ['error', 'plan', 'n', 'avg', 'c2', 'pf', 'p', 'dd', 'recent', 'years'];
  function astWhy(a) {
    var c = astCls(a), n = a.no || [], f = ASTORD.filter(function (k) { return (c.fails || []).indexOf(k) >= 0; });
    if (!astFresh() || n.indexOf('stale') >= 0 || n.indexOf('data') >= 0) return 'دادهٔ تازه نرسیده است';
    if (n.indexOf('gate') >= 0) return astFail(f[0], c);
    if (n.indexOf('own') >= 0) return 'سابقهٔ خود این دارایی کافی یا سودده نیست';
    if (n.indexOf('above') >= 0) return 'قیمت از بازهٔ ورود بالاتر رفته است';
    if (n.indexOf('running') >= 0) return 'روند از ' + jdt(a.since) + ' روشن است؛ خرید تازه نیست';
    return 'قاعده بیرون از بازار است؛ نقطهٔ ورود تازه‌ای نیست';
  }
  function astTest(c) {
    var R = c.rec; if (!R) return '';
    return 'آزمون رو‌به‌جلو از ' + jdt(R.from * 1e4 + 101) + ' تا ' + jdt(R.to) + ' روی ' + fa(c.series) + ' سری قیمت این گروه: ' + b(fa(R.n)) + ' معامله، ' + b(pct(R.hit, 0, false)) + ' سودده، میانهٔ بازده هر معامله پس از هزینه ' + b(pct(R.med, 1), tone(R.med)) + ' و میانگین ' + b(pct(R.avg, 1), tone(R.avg)) + '، نگه‌داری میانگین ' + fa(R.days) + ' روز معاملاتی. هزینهٔ رفت‌وبرگشت ' + pct(c.cost, 1, false) + ' کم شده است.';
  }
  function astPanel(a) {
    var c = astCls(a), f = ASTORD.filter(function (k) { return (c.fails || []).indexOf(k) >= 0; }), L = [];
    if (f.length) L.push('<b>چرا سیگنال ندارد:</b> ' + f.map(function (k) { return astFail(k, c, true); }).join(' ')); else L.push('<b>چرا سیگنال ندارد:</b> ' + esc(astWhy(a)) + '.');
    if (c.rec) L.push(astTest(c));
    if (c.rule && a.since) L.push('<b>وضعیت قاعدهٔ برتر این گروه (' + esc(astRule(c)) + '):</b> ' + (a.on ? 'از ' + jdt(a.since) + ' در روند صعودی، از قیمت ' + b(num(a.sincePx)) + '.' + (a.exit ? ' با ' + (a.exit.days > 1 ? fa(a.exit.days) + ' قیمت پایانی پیاپی' : 'یک قیمت پایانی') + ' در ' + b(num(a.exit.x)) + ' یا پایین‌تر، روند خاموش می‌شود.' : '') : 'از ' + jdt(a.since) + ' بیرون از بازار.') + (f.length ? ' این وضعیت سیگنال نیست، چون آزمون قبول نشده است.' : ''));
if (a.bought) L.push('<b>خرید قبلی:</b> سیگنال خرید ' + jdt(a.bought) + ' هنوز باز است؛ خروج با خاموش شدن همان قاعده است و سیگنال فروش همین‌جا می‌آید، حتی اگر گروه دیگر قبول نباشد.');
    L.push('<b>کی سیگنال می‌آید:</b> گروه با هر قیمت پایانی تازه دوباره سنجیده می‌شود و هر روز ممکن است قبول یا رد شود. وقتی همهٔ شرط‌ها قبول باشد و قاعده تازه روشن شود، دستور با بازهٔ ورود، حد خروج و افق همین‌جا می‌آید.');
    var ov = { base: null, px: 0, h: 0, fan: [], lines: a.on && a.exit && a.exit.x < a.px * 0.999 ? [{ y: a.exit.x, cls: 'sl', t: 'خاموشی روند' }] : [] };
    return panel(a.key, '', ov, L) + astWatch(c);
  }
  // where a class stands now, line by line, with how it got there: every new close is a new reading
  function astLines(c) {
    var R = c.rec || {}, G = F.assets.gate, f = c.fails || [], P = function (v, d) { return pct(v, d || 0, false); }, no = function (k) { return f.indexOf(k) >= 0; };
    return [['احتمال شانسی بودن', P(R.p, 1), 'حداکثر ' + P(c.passed ? G.pKeep : G.p, 1), no('p')], ['بیشترین افت', P(Math.abs(R.dd), 1), 'حداکثر ' + P(Math.abs(R.holdDd), 1) + ' (نگه‌داشتن خود دارایی)', no('dd')],
      ['سال جاری و سال قبل میلادی', pct(R.last2, 1), 'مثبت', no('recent')], ['سال‌های مثبت', fa(R.ypos) + ' از ' + fa(R.yn), 'دست‌کم ' + P(G.years) + ' سال‌ها', no('years')],
      ['جمع سود به جمع زیان', num(R.pf, 1), 'دست‌کم ' + num(G.pf, 1), no('pf')], ['میانگین معامله با هزینهٔ دو برابر', pct(R.c2, 1), 'مثبت', no('c2') || no('avg')], ['تعداد معامله', fa(R.n), 'دست‌کم ' + fa(G.n), no('n')]];
  }
  function astNow(c) { var m = (c.mon || [])[(c.mon || []).length - 1]; return m ? 'سنجش ' + jdt(m[0]) + ': ' + fa(m[2]) + ' شرط از ۷ قبول' : ''; }
  function astChange(x) { return jdt(x.d) + ': ' + (x.to ? '<span class="good">قبول شد</span>' : '<span class="crit">رد شد</span>' + (x.why && x.why.length ? ' (' + x.why.map(function (k) { return { p: 'احتمال شانس', dd: 'افت', recent: 'دو سال اخیر', years: 'سال‌های مثبت', pf: 'سود به زیان', avg: 'میانگین', c2: 'هزینهٔ دو برابر', n: 'تعداد معامله', plan: 'پایان دوره' }[k] || k; }).join('، ') + ')' : '')); }
  function astWatch(c) {
    if (!c.rec || (c.fails || []).indexOf('plan') >= 0) return '';
    var M = c.mon || [], n = M.length, last = M[n - 1], g = c.log || [], back = function (days) { var t = J && last ? J.gd(last[0]) - days : null, i; if (t == null) return null; for (i = n - 1; i >= 0; i--) if (J.gd(M[i][0]) <= t) return M[i]; return null; };
    var tr = [[180, '۶ ماه پیش'], [90, '۳ ماه پیش'], [30, 'یک ماه پیش']].map(function (x) { var m = back(x[0]); return m ? x[1] + ' ' + pct(m[1], 1, false) : ''; }).filter(Boolean);
    return '<h3 class="fch">پایش گروه «' + esc(c.fa) + '» · ' + astNow(c) + '</h3>' +
      tbl([{ h: 'شرط', f: function (r) { return r[0]; } }, { h: 'اکنون', l: 1, f: function (r) { return b(r[1]); } }, { h: 'حد قبولی', f: function (r) { return '<span class="fcw">' + r[2] + '</span>'; } }, { h: '', f: function (r) { return r[3] ? '<span class="crit">رد</span>' : '<span class="good">قبول</span>'; } }], astLines(c)) +
      (tr.length ? '<p class="dim">احتمال شانسی بودن: ' + tr.join(' · ') + ' · اکنون ' + pct(last[1], 1, false) + '</p>' : '') + (g.length ? '<p><b>تغییر وضعیت:</b> ' + g.slice(-5).reverse().map(astChange).join(' · ') + '</p>' : '');
  }
  // valid buys as orders, in the shape the order table and the Excel file read
  function astOrders() {
    return astSig('buy').map(function (a) {
      var c = astCls(a), g = a.sig, R = c.rec || {};
      return { src: 'ast', kind: 'buy', key: a.key, sym: a.sym, cls: a.cls, act: 'خرید', px: a.px, entry: { lo: g.lo, hi: g.hi, when: 'در قیمت پایانی روز بعد از ' + jdt(a.since) + '؛ فقط داخل بازه' }, stop: g.stop, tgt: g.tgt || [], rr: g.rr, exp: g.exp, hz: 'میانگین ' + fa(g.days) + ' روز معاملاتی',
        why: ['قاعدهٔ «' + astRule(c) + '» در ' + jdt(a.since) + ' روشن شد.'], confirm: 'قاعده با قیمت پایانی ' + jdt(a.since) + ' تأیید شده است.', invalid: a.exit ? (a.exit.days > 1 ? fa(a.exit.days) + ' قیمت پایانی پیاپی' : 'یک قیمت پایانی') + ' در ' + num(a.exit.x) + ' یا پایین‌تر؛ آن وقت بفروشید.' : 'خاموش شدن قاعده؛ در این صورت همین‌جا سیگنال فروش می‌آید.',
        risks: ['در آزمون ' + pct(1 - R.hit, 0, false) + ' معامله‌ها زیان داد؛ میانگین زیان ' + pct(R.loss, 1) + '.', 'بیشترین افت قاعده در آزمون ' + pct(R.dd, 0) + ' بود.'].concat(g.tgt && g.tgt.length ? [] : ['قاعده هدف قیمتی ثابت ندارد؛ خروج با خاموش شدن روند است.']),
        validation: 'آزمون رو‌به‌جلو پس از هزینه: ' + fa(R.n) + ' معامله، موفق ' + pct(R.hit, 0, false) + '، میانگین ' + pct(R.avg, 1) + '، ' + fa(R.ypos) + ' سال مثبت از ' + fa(R.yn) };
    });
  }
  function isAst(o) { return o.src === 'ast' || (o.src === 'hub' && /^(gold|fx|crypto|commodity)$/.test(o.cls)); }
  // assets without a signal, one block per class: a reason that is the same for the whole class is written once, over its assets
  function astTable(all) {
    var L = astList().filter(function (a) { return !(a.sig && astFresh()) && (all || ASTKEY[a.key]); }), ids = [], h = '';
    L.forEach(function (a) { if (ids.indexOf(a.cls) < 0) ids.push(a.cls); });
    ids.forEach(function (k) {
      var G = L.filter(function (a) { return a.cls === k; }), w = G.map(astWhy), one = w.every(function (x) { return x === w[0]; });
      h += '<tr class="astg"><td colspan="3"><b>' + esc(astCls(G[0]).fa || '') + '</b>' + (one ? '<br><span class="muted">' + esc(w[0]) + '</span>' : '') + '<br><span class="dim">' + astNow(astCls(G[0])) + ((astCls(G[0]).log || []).length ? ' · ' + astChange(astCls(G[0]).log[astCls(G[0]).log.length - 1]) : '') + '</span></td></tr>';
      G.forEach(function (a, n) {
        var o = S.open['a' + a.key];
        h += '<tr class="clk' + (o ? ' on' : '') + '" data-fc="open" data-k="a' + esc(a.key) + '"><td><span class="sym">' + esc(a.sym) + '</span>' + (one ? '' : '<span class="sn">' + esc(w[n]) + '</span>') + '</td><td>' + astPx(a) + '</td><td><span class="muted">ندارد</span></td></tr>' +
          (o ? '<tr class="fcx"><td colspan="3">' + astPanel(a) + '</td></tr>' : '');
      });
    });
    return h ? '<div class="ast scroll"><table class="rows"><thead><tr><th>دارایی</th><th>آخرین قیمت</th><th>سیگنال</th></tr></thead><tbody>' + h + '</tbody></table></div>' : '';
  }
  function astMore() {
    var A = F.assets; if (!A) return '<div class="empty">این بخش هنوز ساخته نشده است.</div>';
    var ids = Object.keys(A.cls), rows = [];
    ids.forEach(function (k) { (A.cls[k].rows || []).forEach(function (r) { rows.push(Object.assign({ c: A.cls[k] }, r)); }); });
    return '<p>برای هر گروه، اول هر سال قاعده‌ای که تا آن روز بهترین نسبت بازده به نوسان را داشته انتخاب و همان سال با آن معامله شده است؛ پس نتیجهٔ هر سال روی داده‌ای است که قاعده ندیده بود. خرید و فروش در قیمت پایانی روز بعد و پس از هزینه است. فقط خرید و خروج آزموده شده، نه فروش تعهدی.</p>' +
      '<p>هر گروه با هر قیمت پایانی تازه دوباره سنجیده می‌شود؛ هر روز ممکن است قبول شود و گروه قبول‌شده هم با شکستن هر شرط رد می‌شود. چون هر سنجش تازه یک فرصت دیگر برای شانس است، حد شانس برای پایش هرروزه سخت‌تر شده و ' + pct(A.gate.p, 1, false) + ' است.</p>' +
      tbl([{ h: 'گروه', f: function (k) { return esc(A.cls[k].fa); } }, { h: 'نتیجه', f: function (k) { return A.cls[k].passed ? '<span class="good">قبول</span>' : '<span class="crit">رد</span>'; } },
        { h: 'دلیل', f: function (k) { var c = A.cls[k]; return '<span class="fcw">' + (c.fails || []).map(function (x) { return esc(astFail(x, c)); }).join('؛ ') + '</span>'; } },
        { h: 'قاعدهٔ امسال', f: function (k) { return '<span class="fcw">' + esc(astRule(A.cls[k])) + '</span>'; } }, { h: 'معامله', l: 1, f: function (k) { return b(fa((A.cls[k].rec || {}).n)); } },
        { h: 'سودده', l: 1, f: function (k) { return b(pct((A.cls[k].rec || {}).hit, 0, false)); } }, { h: 'سالانهٔ قاعده', l: 1, f: function (k) { return b(pct((A.cls[k].rec || {}).ann, 0)); } }, { h: 'سالانهٔ نگه‌داری', l: 1, f: function (k) { return b(pct((A.cls[k].rec || {}).hold, 0)); } },
        { h: 'افت قاعده', l: 1, f: function (k) { return b(pct((A.cls[k].rec || {}).dd, 0)); } }, { h: 'افت نگه‌داری', l: 1, f: function (k) { return b(pct((A.cls[k].rec || {}).holdDd, 0)); } }], ids) + ids.map(function (k) { return astWatch(A.cls[k]); }).join('') +
      '<h3 class="fch">همهٔ قاعده‌های آزموده‌شده</h3><p class="dim">هر قاعده به‌تنهایی در همان دوره. انتخاب بهترین ردیف این جدول، انتخاب بعد از دیدن جواب است؛ برای همین سیگنال از آن ساخته نمی‌شود.</p>' +
      tbl([{ h: 'گروه', f: function (r) { return esc(r.c.fa); } }, { h: 'قاعده', f: function (r) { return '<span class="fcw">' + esc(A.rules[r.r] || r.r) + '</span>'; } }, { h: 'معامله', l: 1, f: function (r) { return b(fa(r.n)); } }, { h: 'سودده', l: 1, f: function (r) { return p0(r.hit); } },
        { h: 'میانگین خالص', l: 1, f: function (r) { return b(pct(r.avg, 1), tone(r.avg)); } }, { h: 'با هزینهٔ دو برابر', l: 1, f: function (r) { return b(pct(r.c2, 1), tone(r.c2)); } }, { h: 'بیشترین افت', l: 1, f: function (r) { return b(pct(r.dd, 0)); } }, { h: 'احتمال شانسی بودن زمان', l: 1, f: function (r) { return b(pct(r.p, 1, false)); } }], rows) +
      '<p class="dim">دادهٔ طلا، سکه و ارز از TGJU؛ بیت‌کوین و اتریوم از CoinGecko؛ سابقهٔ بلند رمزارزها از Coin Metrics (CC BY-NC 4.0). دوازده رمزارز دیگر فقط در آزمون‌اند، تا ۳ خرداد ۱۴۰۵.</p>';
  }

  /* ---------- tab: signals: every signal valid now, in one place ----------
   * buy: the desk's trades while their session is live, fresh central verdicts and the allocation rule;
   * sell: the time exits of the desk's earlier buy lists (the tested rule sells after its holding period);
   * options: orders of option strategies whose walk-forward record passed. Nothing else is called a signal here:
   * forecasts are ranges and probabilities, and queue warnings are warnings. */
  function sessFa(k) { return J ? fa(J.toJ(k)) : '—'; }
  // positions the desk's earlier buy lists opened that the rule still holds: entered at the close of the session after the
  // list's date, sold at the close of the horizon-th session after that. Holidays that have passed are not counted (ses());
  // one that is still ahead is not known, so an exit date can fall a session or two later in fact.
  function exitsDue() {
    if (!J || !F || !F.opens) return [];
    var t = J.gd(today()), R = [], C = ses(), X = vx();
    F.opens.forEach(function (r) {
      var D = J.jd(r.date); if (D == null || t == null) return;
      var h = r.horizon || 10, e = C.next(D), x = J.exit(C, e, h), k, n = 0;
      if (!(e < t && x >= t)) return;
      for (k = e; k < t; k = C.next(k)) n++;
      // sold and bought at the same close is the same as held, less two costs: a name whose verdict is «بخر» again is kept until its new sale date
      var bu = X.buy[VD.key(r.sym)], kp = !bu ? null : bu.v ? (bu.v.x > x ? bu.v.x : null) : r.date !== F.src.desk.dataThrough && dl(bu.o) ? dl(bu.o).x : null;
      R.push({ sym: r.sym, date: r.date, entry: e, exit: x, h: h, held: Math.min(n, h), due: x === t && !kp, keep: kp, exp: r.exp, ins: r.ins, n: r.n });
    });
    return R.sort(function (a, c) { return a.exit - c.exit || (a.sym < c.sym ? -1 : a.sym > c.sym ? 1 : 0); });
  }
  function modelOf(id) { return (F.models || []).filter(function (m) { return m.id === id; })[0] || null; }
  function ruleRec(o) {
    var m = o.model && modelOf(o.model), e = m && (m.eras || []).filter(function (x) { return x.era === 'm12'; })[0];
    return e ? b(pct(e.hit, 0, false)) + ' موفق · ' + b(pct(e.avg, 1), tone(e.avg)) + '<br><span class="dim">' + fa(e.n) + ' معاملهٔ ۱۲ ماه اخیر</span>' : o.src === 'hub' || o.src === 'ast' ? '<span class="dim">' + esc(o.validation || '').slice(0, 80) + '</span>' : NA;
  }
  // why the desk's list is not valid now, with the session it was for
  function gone(e, thru, what, more) {
    return what + ' بر پایهٔ دادهٔ ' + b(esc(thru || '—')) + ' و فقط برای جلسهٔ ' + b(sessFa(e.e)) + ' بود' + (e.closed ? ' و معاملات آن جلسه تمام شد.' : ' و آن جلسه گذشته است.' + (e.sure ? '' : ' این تاریخ از روی تقویم است؛ اگر آن روز تعطیل رسمی بوده، فهرست برای اولین جلسهٔ پس از آن است.')) + ' فهرست تازه پس از رسیدن دادهٔ جلسهٔ بعدی و اجرای موتور اینجا می‌آید.' + (more || '');
  }
  function deskGone() { var e = deskEntry(); return e ? gone(e, F.src.desk.dataThrough, 'فهرست خرید میز اقدام', ' <b>چرا تمدید نشد:</b> ' + winWhy() + ' نمادی که هنوز شرط قاعده را داشته باشد، در فهرست تازه با مهلت تازه می‌آید.') : ''; }
  // where the prices of the lists came from and when they were read; a refusal of BrsApi is said here too, also on a day when a file from Iran took its place
  function deskSrc() {
    var s = F.src && F.src.deskStatus; if (!s) return ''; var n = { brsapi: 'BrsApi', 'altis-relay': 'خواندن مستقیم TSETMC با Altis', tsetmc: 'TSETMC' }[s.source], t = s.readAt ? new Date(s.readAt).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'short', timeStyle: 'short' }) : '';
    return (n && t ? n + '، ' + esc(t) : '') + (s.brs ? (n && t ? ' · ' : '') + esc(s.brs) : '');
  }
  function sigWhy(B, X, OP) {
    var d = F.src && F.src.desk, st = F.src && F.src.deskStatus, H = F.hub, a = [];
    if (!B) {
      if (d && !deskLive()) a.push('<b>خرید:</b> ' + deskGone() + (st && !st.ok && st.fa ? ' (' + esc(st.fa) + ')' : ''));
      else a.push('<b>خرید:</b> قاعدهٔ آزموده‌شدهٔ «خرید پیش از صف خرید» برای جلسهٔ پیش رو روی هیچ نمادی فعال نشد.');
      if (H && H.cnt) a.push('<b>حکم مرکزی:</b> هیچ دارایی‌ای امروز وضعیت «تأییدشده» ندارد؛ ' + Object.keys(H.cnt).map(function (k) { var c = H.cnt[k]; return esc(CLS[k] || k) + ' ' + fa(Object.keys(c).reduce(function (s, x) { return s + c[x]; }, 0)); }).join('، ') + ' بررسی شدند.');
    }
    if (!X) a.push('<b>فروش:</b> از فهرست‌های خرید ۱۰ جلسهٔ اخیر موقعیتی نمانده که موعد فروشش نرسیده باشد.');
    if (!OP) a.push('<b>اختیار معامله:</b> ' + (!LG ? 'در حال خواندن…' : !LG.stats ? 'ثبت قیمت اختیارها هنوز شروع نشده است؛ دستور اختیار فقط از استراتژی‌ای ساخته می‌شود که آزمون رو‌به‌جلو یا آزمون تاریخی روی قیمت‌های گذشته را قبول کرده باشد.' : optPassed().length ? (optEntry() && !optEntry().ok ? gone(optEntry(), jdt(LG.asOf), 'دستورهای اختیار') : 'استراتژی‌های قبول‌شده امروز موقعیت تازه‌ای ندارند.') : 'هنوز هیچ استراتژی اختیاری آزمون را قبول نکرده است.'));
    a.push('پیش‌بینی‌های بازه و احتمال (تب «پیش‌بینی دارایی‌ها») و هشدارهای صف (تب «صف خرید و فروش») سیگنال معامله نیستند و اینجا نمی‌آیند.');
    return '<details class="fcwhy"><summary>چرا بعضی بخش‌ها امروز خالی‌اند</summary><ul class="fcl">' + a.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul></details>';
  }
  function signals() {
    var O = liveOrders(), B = O.filter(function (o) { return o.kind === 'buy' && !isAst(o); }), AB = O.filter(isAst), AS = astSig('sell'), AL = O.filter(function (o) { return o.kind === 'alloc'; }), X = exitsDue(), OP = optOrders();
    var nb = B.length, nx = X.length, no = optGroups(OP).length, na = AB.length + AS.length, d = F.src && F.src.desk;
    // each count is a button: it leaves only its own list, right under the counts; a second tap brings all of them back
    // a list that is not built yet is never shown as 0: the tile says it is on its way, and a true 0 says what it means
    var V0 = stage(); SK = V0 ? V0.code + V0.eta : null; var wait = !!(V0 && d && !deskLive()), oWait = !!(V0 && LG && optPassed().length && !(optEntry() && optEntry().ok));
    var one = S.sig, nm = vx().month.length, cnt = function (k, t, n, c, w, z, y) { return '<button type="button" data-fcs="' + k + '" aria-pressed="' + (one === k) + '"' + (one === k ? ' class="on"' : '') + '><span class="dim">' + t + '</span>' + (w ? '<b class="wait">' + (V0.bad ? 'نرسیده' : 'در راه') + '</b><span class="cap">' + (V0.eta ? 'حدود ' + KH.hm(V0.eta) : 'فهرست تازه هنوز ساخته نشده') + '</span>' : '<b' + (c ? ' class="' + c + '"' : '') + '>' + fa(n) + '</b>' + (n && !y ? '' : '<span class="cap">' + (n ? y : z) + '</span>')) + '</button>'; };
    var top = '<div id="fcstage">' + stageHtml(V0) + '</div><div class="sigsum">' + cnt('buy', 'بخر', nb + nm, 'good', wait && !nb && !nm, 'بررسی شد؛ نمادی شرط را نداشت', nm ? F.info ? 'نگه‌داری حدود یک ماه' : 'یک‌ماهه ' + fa(nm) + ' · کوتاه‌مدت ' + (wait && !nb ? (V0.bad ? 'نرسیده' : 'در راه') : fa(nb)) : '') + cnt('sell', 'فروش (موعد خروج)', nx, 'crit', false, 'موعد فروشی نمانده') + cnt('opt', 'اختیار معامله', no, '', oWait && !no, 'بررسی شد؛ موقعیتی نبود') + cnt('ast', 'طلا، ارز و رمزارز', na, '', false, 'بررسی شد؛ قاعده‌ای قبول نیست') + '</div>';
    var note = '<p class="dim">فقط سیگنال‌هایی که همین حالا معتبرند و قاعده‌شان در آزمون رو‌به‌جلو، پس از هزینه، قبول شده است. ' + (d ? 'دادهٔ میز اقدام تا ' + b(esc(d.dataThrough || '—')) + '، ' + (deskLive() ? 'معتبر تا پایان جلسهٔ ' + b(sessFa(deskEntry().e)) : 'منقضی') + '. ' : '') + 'روی هر ردیف بزنید تا نمودار و جزئیات باز شود. هیچ‌کدام سود را تضمین نمی‌کند.</p>';
    var bc = [
      { h: 'نماد', f: function (o) { return offTse(o) ? '<span class="sym">' + esc(o.sym) + '</span><span class="sn">' + esc(CLS[o.cls] || o.cls) + '</span>' : o.kind === 'alloc' ? '<span class="sym">' + esc(o.sym) + '</span><span class="sn">' + esc(o.name || '') + '</span>' : symCell(o.sym, o.ins, o.n); } },
      { h: 'سیگنال و مهلت', f: sigCell },
      { h: 'حداکثر قیمت خرید', l: 1, f: maxPx },
      { h: 'قیمت اکنون', l: 1, f: nowPx },
      { h: 'فروش', f: function (o) { return o.kind === 'alloc' ? NA : o.src === 'hub' || o.src === 'ast' ? esc(o.hz || '') + (o.stop ? '<br><span class="dim">حد ضرر ' + num(o.stop) + '</span>' : '') : sellAt(o); } },
      { h: 'بازده خالص مورد انتظار', l: 1, f: function (o) { return o.exp ? b(pct(o.exp.m, 1), tone(o.exp.m)) + ' <span class="dim">(' + pct(o.exp.lo, 0) + ' تا ' + pct(o.exp.hi, 0) + ')</span>' : NA; } },
      { h: 'صف محتمل', f: function (o) { return isDesk(o) ? qCell(o.sym) : NA; } }];
    if (deskSrc()) note += '<p class="dim">منبع قیمت‌های میز: ' + deskSrc() + '</p>';
    var xc = [
      { h: 'نماد', f: function (x) { return symCell(x.sym, x.ins, x.n); } },
      { h: 'حکم', f: function (x) { return x.keep ? '<b class="good">نگه دارید</b><br><span class="dim">حکم آن دوباره «بخر» است؛ فروش ' + dayFa(x.keep) + '</span>' : '<b class="crit">فروش</b>' + (x.due ? ' <b class="crit">امروز</b>' : '') + '<br><span class="dim">خروج زمانی قاعده</span>'; } },
      { h: 'کی', f: function (x) { return 'پایانی ' + b(sessFa(x.exit)) + '<br><span class="dim">جلسهٔ ' + fa(x.h) + ' پس از ورود</span>'; } },
      { h: 'برای چه کسی', f: function (x) { return 'اگر طبق فهرست خرید ' + esc(x.date) + '، در پایانی ' + sessFa(x.entry) + ' خریدید'; } },
      { h: 'جلسه‌های گذشته', l: 1, f: function (x) { return b(fa(x.held)) + ' از ' + fa(x.h); } }];
    var xx = function (x, i, n) {
      if (!S.open['x' + i]) return '';
      var r = row(x.sym);
      return '<tr class="fcx"><td colspan="' + n + '">' + panel('s:' + x.sym, x.ins || (r && r.ins), taOv({ base: null, px: 0, h: 0, fan: [], lines: [] }, x.sym), null) +
        '<p>قاعدهٔ آزموده‌شده بعد از ' + fa(x.h) + ' جلسه، در قیمت پایانی، می‌فروشد؛ حد ضرر یا هدف قیمتی در آزمون نبود و این فروش زمانی است. اگر هنگام فروش صف فروش بود، فروش ممکن است چند جلسه طول بکشد.</p>' +
        '<p class="dim">تعطیلی‌های گذشته حساب شده‌اند، ولی تعطیلی‌های رسمی پیش رو در تقویم صفحه نیست؛ اگر تا آن روز تعطیلی باشد، جلسهٔ ' + fa(x.h) + 'م یک یا چند روز دیرتر است. بازده خالص مورد انتظار هنگام خرید: ' + (x.exp != null ? pct(x.exp, 1) : '—') + '.</p></td></tr>';
    };
    var buy = '', sell = '', opt = '';
    if (F.info) buy = infoP(); else if (!B.length && !AL.length && d && !deskLive()) buy = '<h3 class="fch">خرید · ' + (wait ? 'فهرست تازه در راه' : '۰') + '</h3><p class="note">' + deskGone() + '</p>';
    if (B.length || AL.length) buy = (F.info ? buy : '') + '<h3 class="fch">' + (F.info && !nb ? 'سبد' : 'خرید · ' + (wait && !nb ? 'فهرست تازه در راه' : fa(nb)) + (AL.length ? ' · سبد' : '')) + '</h3>' + (!F.info && !nb && d && !deskLive() ? '<p class="note">' + deskGone() + '</p>' : '') + (B.some(isDesk) ? scoreP('S1') + dlNote() + outP(vx().out.filter(function (o) { return o.frame === 'short'; })) + smNote() : '') + tbl(bc, B.concat(AL), ordExtra('g'), function (o, i) { return 'g' + i; });
    var SW = stuckP() + smWarn(); if (X.length) sell = '<h3 class="fch">فروش · ' + fa(nx) + '</h3>' + tbl(xc, X, xx, function (x, i) { return 'x' + i; }) + SW; else if (SW) sell = '<h3 class="fch">فروش</h3>' + SW;
    if (!OP.length && LG && optPassed().length && optEntry() && !optEntry().ok) opt = '<h3 class="fch">اختیار معامله · فهرست تازه در راه</h3><p class="note">' + gone(optEntry(), jdt(LG.asOf), 'دستورهای اختیار') + '</p>';
    if (OP.length) opt = '<h3 class="fch">اختیار معامله · ' + fa(no) + '</h3>' + optWords() + optCards(OP);
    var ast = '';
    if (F.assets || AB.length) ast = '<h3 class="fch">طلا، ارز و رمزارز' + (na ? ' · ' + fa(na) : '') + '</h3>' + (AB.length ? tbl(bc, AB, ordExtra('b'), function (o, i) { return 'b' + i; }) : '') +
      (AS.length ? tbl([{ h: 'دارایی', f: function (a) { return '<span class="sym">' + esc(a.sym) + '</span><span class="sn">' + astPx(a) + '</span>'; } }, { h: 'سیگنال', f: function () { return '<b class="crit">فروش</b><br><span class="dim">خاموش شدن روند</span>'; } },
        { h: 'برای چه کسی', f: function (a) { return 'اگر این دارایی را با سیگنال همین قاعده خریده‌اید؛ قاعده در ' + jdt(a.since) + ' خاموش شد'; } }], AS) : '') + astTable(one === 'ast');
    var L = { buy: buy, sell: sell, opt: opt, ast: ast }, none = { buy: 'سیگنال خرید', sell: 'سیگنال فروش', opt: 'دستور اختیار معامله', ast: 'سیگنال طلا، ارز و رمزارز' };
    var md = medHtml('');
    var out = vdCard() + top + (one ? '<button type="button" class="more" data-fcs="">نمایش همهٔ فهرست‌ها</button>' + (((one === 'buy' || one === 'sell') && medHtml(one) ? medHtml(one) + (F.info ? '' : SHORT) : '') + (L[one] || '<p class="note">الان ' + none[one] + ' معتبری نیست؛ دلیلش پایین همین صفحه آمده است.</p>')) + note
      : note + (md ? '<p class="fcband"><b>میان‌مدت</b> · خرید در چند جلسه، نگه‌داری حدود یک ماه</p>' + md + (F.info ? '' : SHORT) : '') + buy + sell + opt + ast) + sigWhy(nb + nm, nx, no);
    return card('span12', 'سیگنال‌ها', 'خرید، فروش، اختیار معامله، طلا، ارز و رمزارز؛ فقط معتبرها', out);
  }

  /* ---------- one verdict per symbol ---------- */
  // «بخرم یا نه؟»: the verdict on any symbol, in one word, with its reason, dates, highest price and the likelier queue; also what a holder can do
  function vdHtml(sym) {
    var v = VD.of(F, vx(), sym, pxNow(sym)); if (!v) return '<p class="note">نماد «' + esc(sym) + '» در داده‌های Altis نیست. نام را همان‌طور که در بورس است بنویسید؛ مثلاً فملی.</p>';
    var L = [], b0 = v.b, v0 = b0 && b0.v, D = b0 && !v0 ? dl(b0.o) : null;
    if (v.v === 'buy') {
      L.push('<b>چرا:</b> ' + esc(v.why) + '.');
      L.push('<b>برای:</b> ' + (v0 ? 'حدود یک ماه' : '۱۰ جلسه')); L.push('<b>مهلت خرید:</b> تا ۱۲:۳۰ ' + dayFa(v0 ? v0.w : D.e) + (v0 ? '؛ هر جلسه‌ای تا آن روز' : '')); if (v.cap) L.push('<b>حداکثر قیمت:</b> ' + num(v.cap) + ' ریال');
      L.push('<b>فروش:</b> پایانی ' + dayFa(v0 ? v0.x : D.x)); L.push('در صف خرید نخرید؛ آن روز بگذرد.');
    } else L.push('<b>چرا:</b> ' + esc(v.why) + '.');
    if (v.note) L.push(esc(v.note));
    L.push('<b>صف محتمل:</b> ' + esc(v.q.long)); if (v.h) L.push('<b>اگر آن را دارید:</b> ' + esc(v.h.t) + '. ' + esc(v.h.d));
    return '<div class="vd ' + v.v + '"><div class="vdw">' + (v.v === 'buy' ? 'بخر' : 'نخر') + '</div><div><b class="sym">' + esc(sym) + '</b><ul class="fcl"><li>' + L.join('</li><li>') + '</li></ul></div></div>';
  }
  function vdCard() {
    if (!VD.ready(F)) return ''; var s = S.vd || '';
    return '<div class="vdc"><label for="fcvd"><b>بخرم یا نه؟</b></label><input id="fcvd" type="search" list="fcvdl" autocomplete="off" placeholder="نام نماد" value="' + esc(s) + '"><datalist id="fcvdl">' + F.lock.r.map(function (r) { return '<option value="' + esc(r[0]) + '">'; }).join('') + '</datalist></div><div id="fcvdr">' + (s ? vdHtml(s) : '') + '</div>';
  }
  // what a hundred buys of a list came to, against the other shares of the same days (fills as docs/LOCK_RISK.md, part A)
  function scoreP(k) {
    var a = VD.score(F, k, 'y1400'), z = VD.score(F, k, 'm12'); if (!a || !z) return ''; var p = function (x) { return b(fa(Math.round(x * 100))); }, none = z.adv <= 0 || a.adv <= 0;
    return '<p class="note">' + (none ? '<b class="crit">این فهرست در ۱۲ ماه اخیر از سهم‌های دیگر بهتر نبوده است.</b> ' : '') + 'از هر ۱۰۰ خرید این فهرست از ۱۴۰۰، ' + p(a.hit) + ' خرید پس از هزینه سود داد (سهم‌های دیگر ' + p(a.hit0) + ') و ' + p(a.lock) + ' خرید پیش از فروش به صف فروش یا بسته شدن نماد خورد (سهم‌های دیگر ' + p(a.lock0) + ').</p>';
  }
  // the short rule since VD.OFF: its names of the session, as information
  function infoP() {
    var A = VD.lists(F, medV(), deskLive(), pxNow).info; A = Object.keys(A).map(function (k) { return A[k]; });
    return '<details class="fcwhy"><summary>قاعدهٔ کوتاه‌مدت از ' + VD.OFF.day + ' سیگنال خرید نیست</summary>' + scoreP('S1') + '<p class="dim">برای اطلاع نگه داشته می‌شود و سابقه‌اش همچنان اندازه گرفته می‌شود. خریدهای فهرست‌های قبلی آن تا موعد فروششان در بخش فروش می‌مانند.</p>' +
      (A.length ? '<p>' + fa(A.length) + ' نماد این جلسه: ' + A.map(function (o) { return esc(o.sym); }).join('، ') + '</p>' : '') + '</details>';
  }
  // names a list held and that are not to be bought, each with its reason
  function outP(A) {
    if (!A.length) return ''; var g = {}; A.forEach(function (o) { (g[o.code] = g[o.code] || []).push(o); });
    return '<details class="fcwhy"><summary>' + fa(A.length) + ' نماد از این فهرست حکم «نخر» گرفت</summary>' + tbl([{ h: 'نماد', f: function (o) { return symCell(o.s, null); } }, { h: 'حکم', f: function () { return '<b class="crit">نخر</b>'; } }, { h: 'چرا', f: function (o) { return '<span class="fcw">' + esc(o.why) + (o.note ? '. ' + esc(o.note) : '') + '</span>'; } }],
      ['off', 'gone', 'meet', 'near', 'sellq', 'cap'].reduce(function (R, c) { return R.concat(g[c] || []); }, [])) + '</details>';
  }
  // names of the lists of the last sessions that cannot be sold now: closed, or in a sell queue
  function stuck() {
    var v = medV(), seen = {}, R = [], add = function (s, ins) { var k = VD.key(s); if (seen[k]) return; seen[k] = 1; var h = VD.holder(F, s); if (h) R.push({ s: s, ins: ins, h: h }); };
    (F.opens || []).forEach(function (r) { add(r.sym, r.ins); }); if (v) v.lists.forEach(function (x) { x.L.items.forEach(function (o) { add(o.s, o.c); }); }); return R.sort(function (a, z) { return a.h.c < z.h.c ? -1 : a.h.c > z.h.c ? 1 : 0; });
  }
  function stuckP() {
    var R = stuck(); if (!R.length) return '';
    return '<details class="fcwhy"' + (S.sig === 'sell' ? ' open' : '') + '><summary>اگر یکی از این ' + fa(R.length) + ' نماد را دارید و نمی‌توانید بفروشید</summary><p class="dim">وضع پایان جلسهٔ ' + jdt(VD.asOf(F)) + '، از نمادهای فهرست‌های اخیر.</p>' + tbl([{ h: 'نماد', f: function (x) { return symCell(x.s, x.ins); } }, { h: 'وضع', f: function (x) { return '<b class="crit">' + esc(x.h.t) + '</b>'; } }, { h: 'چه کنید', f: function (x) { return '<span class="fcw">' + esc(x.h.d) + '</span>'; } }], R) + '</details>';
  }

  /* ---------- the deadline, price limit, price check and sale of one order (both order tables) ---------- */
  // on a phone the price limit and the sale date stand in the same cell, since their columns are out of the screen
  function sigCell(o) {
    var D = isDesk(o) && dl(o), src = o.src === 'hub' ? 'حکم مرکزی' : o.src === 'ast' ? 'قاعدهٔ روند' : o.kind === 'alloc' ? 'بازتنظیم دوره‌ای' : 'میز اقدام';
    if (!D) return (o.kind === 'alloc' ? '<b class="accent">سبد</b>' : '<b class="good">خرید</b>') + ' ' + esc((o.entry && o.entry.when) || o.when || o.act || '') + '<br><span class="dim">' + src + (o.until ? ' · اعتبار تا ' + jdt(o.until) : '') + '</span>';
    return '<b class="good">خرید</b> <b>تا ۱۲:۳۰ ' + dayFa(D.e) + '</b><br><span class="dim"><span class="wide">' + src + ' · ' + leftFa(D.left) + '</span><span class="mob">' + (o.entry ? 'حداکثر ' + num(o.entry.hi) + ' ریال<br>' : '') + 'فروش ' + dayFa(D.x) + '</span>' + (o.again ? '<span class="wide"><br>در فهرست ' + esc(o.again) + ' هم بود</span>' : '') + '</span>';
  }
  function leftFa(n) { return n <= 0 ? 'امروز آخرین روز است' : n === 1 ? 'فردا آخرین روز است' : fa(n) + ' روز مانده'; }
  function maxPx(o) { return !o.entry ? NA : isDesk(o) ? b(num(o.entry.hi)) + '<br><span class="dim">بازه از ' + num(o.entry.lo) + '</span>' : b(num(o.entry.lo) + ' تا ' + num(o.entry.hi)); }
  // the prices of the page can be older than the list (the list is built in the cloud, a page opened outside Iran keeps an earlier read): an older price is not «now»
  function oldPx() { var a = M.dash && M.dash() && M.dash().asOf, d = F.src && F.src.desk; try { return !!(a && a.date && d && J.gd(a.date) < J.jd(d.dataThrough)); } catch (e) { return false; } }
  function nowPx(o) { if (!offTse(o) && oldPx()) return NA; var r = offTse(o) ? { p: o.px } : row(o.sym); if (!r || !r.p || !o.entry) return NA; var p = r.p, w = p < o.entry.lo ? '<span class="good"> زیر بازه</span>' : p > o.entry.hi ? '<span class="crit"> بالاتر از سقف؛ نخرید</span>' : '<span class="muted"> در بازه</span>'; return b(num(p)) + w; }
  function sellAt(o) { var D = isDesk(o) && dl(o); return (D ? 'پایانی ' + b(dayFa(D.x)) + '<br><span class="dim">' : '<span>') + 'جلسهٔ ' + fa(o.horizon) + ' پس از ورود</span>'; }
  // the smart-money filter of the short buys: how many it left out, which ones, and the warning for holders (forecast.json smart)
  function smNote() {
    var s = F.smart; if (!s) return ''; var link = '<a class="accent" href="#/mf">پول هوشمند</a>';
    if (!s.on) return '<p class="dim">فیلتر ' + link + ' روی این فهرست اعمال نشد: ' + (s.why === 'off' ? 'اثرش در ۲۵۰ جلسهٔ اخیر مثبت نبوده و خودش خاموش شده است.' : 'دادهٔ حقیقی و حقوقی این جلسه هنوز نرسیده است.') + '</p>';
    if (!s.drop.length) return '<p class="dim">همهٔ نمادهای این فهرست در نیمهٔ بالای ' + link + ' هستند.</p>';
    return '<details class="fcwhy"><summary>' + fa(s.drop.length) + ' نماد از ' + fa(s.n) + ' با فیلتر پول هوشمند کنار رفت</summary><p>قاعدهٔ خرید این نمادها را هم پیدا کرده بود، ولی امتیاز ' + link + ' آن‌ها در نیمهٔ پایین بازار است. در آزمون، کنار گذاشتن چنین نمادهایی بازده خالص فهرست را در هر سه دوره بهتر کرد.</p><p class="fcw">' + s.drop.map(function (o) { return '<a class="symlink" style="display:inline" href="#/mf/' + esc(o.ins || '') + '">' + esc(o.sym) + '</a>'; }).join('، ') + '</p></details>';
  }
  function smWarn() {
    var s = F.smart, X = vx(), L = ((s && s.warn) || []).filter(function (o) { return !X.buy[VD.key(o.sym)]; }); if (!L.length) return '';
    return '<details class="fcwhy"><summary>هشدار برای سهام‌داران: توزیع یا خروج پول هوشمند در ' + fa(L.length) + ' نماد</summary><p>این سهم‌ها امروز در یک‌پنجم پایین امتیاز <a class="accent" href="#/mf">پول هوشمند</a> هستند. در آزمون، چنین سهم‌هایی در ۲۰ جلسهٔ بعد از بقیه عقب ماندند. این هشدار است، نه دستور فروش.</p><p class="fcw">' + L.map(function (o) { return '<a class="symlink" style="display:inline" href="#/mf/' + esc(o.ins || '') + '">' + esc(o.sym) + '</a>'; }).join('، ') + '</p></details>';
  }
  function dlNote() {
    var E = deskEntry(); if (!E) return '';
    return '<p class="note"><b>مهلت این خریدها تا ساعت ۱۲:۳۰ ' + dayFa(E.e) + ' است؛ ' + leftFa(E.e - J.gd(today())) + (E.sure ? '' : ' (از روی تقویم؛ اگر آن روز تعطیل رسمی باشد، اولین جلسهٔ پس از آن)') + '.</b> در قیمت پایانی بخرید و فقط اگر صف خرید نشد. نمادی که بعد از آن هنوز شرط قاعده را داشته باشد، در فهرست بعدی با مهلت تازه می‌آید. هر تعطیلی رسمیِ پیش رو تاریخ فروش را عقب می‌برد.</p>' +
      '<details class="fcwhy"><summary>چرا دیرتر نخریم</summary><p>' + winWhy() + ' جدول کامل: تب «بیشتر»، «اعتبار مدل‌ها».</p></details>';
  }
  function winTable() {
    var W = F.win; if (!W || !W.rows) return '';
    return '<h3 class="fch">مهلت خرید: اگر دیرتر بخریم چه می‌شود</h3><p>خرید در پایانی جلسهٔ دوم تا دهم پس از سیگنال، پس از هزینه و بدون روزهای صف خرید آزموده شد (دادهٔ تا ' + jdt(W.asOf) + '، ' + fa(W.tests) + ' آزمون با دو نوع خروج و چهار سقف قیمت). شرط قبول: میانگین خالص مثبت در هر سه دوره، و از ۱۴۰۰ برتری بر سهم‌های بدون سیگنالِ همان روز با احتمال شانس حداکثر ' + pct(W.alpha, 0, false) + ' (از جلسهٔ دوم به بعد، اصلاح‌شده برای تعداد آزمون‌ها). ردیف‌های زیر مساعدترین حالت‌اند: نگه‌داری کامل ۱۰ جلسه از روز خرید و بدون سقف قیمت، برای نمادهایی که دوباره در فهرست نیامدند.</p>' +
      tbl([{ h: 'احتمال صف خرید', f: function (r) { return r.band === 'hi' ? '۳۰٪ یا بیشتر' : '۲۰ تا ۳۰٪'; } }, { h: 'خرید در', f: function (r) { return r.d === 1 ? 'جلسهٔ اول (قاعدهٔ فعلی)' : 'جلسهٔ ' + fa(r.d); } }, { h: 'معامله از ۱۴۰۰', l: 1, f: function (r) { return b(num(r.n)); } },
        { h: 'میانگین خالص', l: 1, f: function (r) { return b(pct(r.net, 1), tone(r.net)); } }, { h: 'برتری بر سهم‌های بدون سیگنال', l: 1, f: function (r) { return b(pct(r.exc, 1), tone(r.exc)); } }, { h: 'همین برتری در ۱۲ ماه اخیر', l: 1, f: function (r) { return b(pct(r.exc12, 1), tone(r.exc12)); } },
        { h: 'احتمال شانس', l: 1, f: function (r) { return b(pct(r.p, r.p < 0.01 ? 2 : 0, false)); } }, { h: 'نتیجه', f: function (r) { return r.ok ? '<span class="good">قبول</span>' : '<span class="crit">رد</span>'; } }], W.rows.slice().sort(function (x, y) { return (x.band > y.band ? 1 : x.band < y.band ? -1 : 0) || x.d - y.d; })) +
      (winRows(1).every(function (r) { return r.exc12 < 0.01; }) ? '<p class="dim">در ۱۲ ماه اخیر برتری خودِ قاعده هم کمتر از ۱٪ بوده است؛ یعنی بیشتر بازده این مدت از رشد کل بازار بوده، نه از انتخاب نماد.</p>' : '');
  }

  /* ---------- tab: orders ---------- */
  // the orders valid now: the desk's trades only while their session is live, the allocation rule, and fresh central verdicts
  function liveOrders() { var live = deskLive(), k = {}; if (live) vx().short.forEach(function (x) { k[x.s] = 1; }); return (F.orders || []).filter(function (o) { return o.kind === 'alloc' || (live && k[o.sym]); }).concat(hubOrders(), astOrders()); }
  // an asset that is not on the exchange: no TSETMC row, no symbol page, no Codal
  function offTse(o) { return o.src === 'ast' || (o.src === 'hub' && o.cls !== 'stock'); }
  // the panel under an order row: chart with entry band, targets and stop, then the reasons, risks and validation
  function ordExtra(pfx) {
    return function (o, i, n) {
      if (!S.open[pfx + i]) return '';
      var r = o.src === 'ast' ? null : row(o.sym), c = o.kind === 'alloc' || o.src === 'ast' ? null : cx(o.sym, r && r.p);
      var w = o.weights ? '<p><b>وزن‌ها:</b> ' + o.weights.map(function (x) { return esc(x[0]) + ' ' + b(pct(x[1], 0, false)); }).join('، ') + '</p>' : '';
      var cc = c ? '<p><b>کدال (زمینه؛ در مدل آزموده نشده):</b> EPS چهار فصل اخیر ' + (c.ttm != null ? b(num(c.ttm)) : '—') + (c.pe ? '، P/E ' + b(num(c.pe, 1)) : '') + (c.last ? '، آخرین نامه: ' + (codalUrl(c.last.url) ? '<a href="' + esc(codalUrl(c.last.url)) + '" target="_blank" rel="noopener">' + esc(c.last.title) + '</a>' : esc(c.last.title)) + ' <span class="dim">' + esc(fa(String(c.last.t || '').slice(0, 16))) + '</span>' : '') + '</p>' : '';
      var ck = o.kind === 'alloc' ? null : o.src === 'ast' ? o.key : o.src === 'hub' ? (/^[sgxi]:/.test(o.key || '') ? o.key : o.cls === 'stock' || o.cls === 'fund' ? 's:' + o.sym : null) : 's:' + o.sym;
      var ch = ck ? panel(ck, o.ins || (r && r.ins), taOv(ordOv(o), o.sym), null) : '';
      return '<tr class="fcx"><td colspan="' + n + '">' + ch + w +
        (o.why && o.why.length ? '<p><b>چرا:</b></p>' + list(o.why) : '') +
        (isDesk(o) && dl(o) ? '<p><b>مهلت:</b> تا ساعت ۱۲:۳۰ ' + dayFa(dl(o).e) + '، حداکثر با قیمت ' + (o.entry ? num(o.entry.hi) : '—') + '؛ فروش در پایانی ' + dayFa(dl(o).x) + '. ' + winWhy() + (o.again ? ' این نماد در فهرست ' + esc(o.again) + ' هم بود؛ اگر با آن خریده‌اید، تاریخ فروش همان خرید عوض نمی‌شود.' : '') + '</p>' : '') +
        (o.confirm ? '<p><b>تأیید:</b> ' + esc(o.confirm) + '</p>' : '') + (o.invalid ? '<p><b>ابطال:</b> ' + esc(o.invalid) + '</p>' : '') +
        (o.risks && o.risks.length ? '<p><b>ریسک‌ها:</b></p>' + list(o.risks) : '') + cc + (o.kind === 'alloc' ? '' : taLine(o.sym)) +
        (isDesk(o) ? '<p><b>صف محتمل:</b> ' + esc(VD.queue(F, o.sym).long) + (o.prob != null ? ' از ۱۰۰ مورد مشابه از ۱۴۰۰، حدود ' + fa(Math.round(o.prob * 100)) + ' مورد در ۵ جلسهٔ بعد دست‌کم یک روز صف خرید کامل شدند.' : '') + '</p><p><b>سابقهٔ قاعده:</b> ' + ruleRec(o) + '</p>' : '') +
        '<p class="dim">اعتبارسنجی: ' + esc(o.validation || '—') + (o.liq ? ' · نقدشوندگی روزانه ' + toman(o.liq) : '') + (o.smi ? ' · احتمال پول هوشمند ' + pct(o.smi.p, 0, false) : '') + '</p></td></tr>';
    };
  }
  function orders() {
    var live = deskLive(), O = liveOrders();
    var cols = [
      { h: 'نماد', f: function (o) { return offTse(o) ? '<span class="sym">' + esc(o.sym) + '</span><span class="sn">' + esc(CLS[o.cls] || o.cls) + '</span>' : o.kind === 'alloc' ? '<span class="sym">' + esc(o.sym) + '</span><span class="sn">' + esc(o.name || '') + '</span>' : symCell(o.sym, o.ins, o.n); } },
      { h: 'دستور و مهلت', f: sigCell },
      { h: 'حداکثر قیمت خرید', l: 1, f: maxPx },
      { h: 'قیمت اکنون', l: 1, f: nowPx },
      { h: 'خروج', f: function (o) { return o.kind === 'alloc' ? esc(o.when || '') : o.src === 'hub' || o.src === 'ast' ? esc(o.hz || '') + (o.until ? '<br><span class="dim">اعتبار تا ' + jdt(o.until) + '</span>' : '') : sellAt(o); } },
      { h: 'حد ضرر', l: 1, f: function (o) { return o.kind === 'alloc' ? NA : o.stop ? pr(o.stop) : '<span class="muted">زمانی</span>'; } },
      { h: 'هدف', l: 1, f: function (o) { return o.tgt && o.tgt.length ? o.tgt.map(function (t) { return b(num(t)); }).join('، ') : NA; } },
      { h: 'بازده خالص مورد انتظار', l: 1, f: function (o) { return o.exp ? b(pct(o.exp.m, 1), tone(o.exp.m)) + ' <span class="dim">(' + pct(o.exp.lo, 0) + ' تا ' + pct(o.exp.hi, 0) + ')</span>' : NA; } },
      { h: 'نسبت سود به زیان', l: 1, f: function (o) { return typeof o.rr === 'number' ? b(num(o.rr, 2)) : NA; } },
      { h: 'احتمال اجرا', l: 1, f: function (o) { return p0(o.fill); } },
      { h: 'کدال (زمینه)', f: function (o) { if (o.kind === 'alloc' || offTse(o)) return NA; var r = row(o.sym), c = cx(o.sym, r && r.p); if (!c) return '<span class="dim">نرسیده</span>'; return (c.pe ? 'P/E ' + b(num(c.pe, 1)) : 'EPS ' + (c.ttm != null ? b(num(c.ttm)) : '—')) + (c.st7 ? ' <span class="accent">صورت مالی تازه</span>' : ''); } },
      { h: '', f: function (o, i) { return '<button class="btn sm" data-fc="open" data-k="o' + i + '">' + (S.open['o' + i] ? 'بستن' : 'جزئیات') + '</button>'; } }];
    var extra = ordExtra('o');
    var d = F.src && F.src.desk, H = F.hub;
    var sub = [d ? 'میز اقدام · دادهٔ تا ' + b(esc(d.dataThrough || '—')) : '', HUB && H && H.at ? 'حکم مرکزی · ' + b(esc(new Date(H.at).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'short', timeStyle: 'short' }))) : ''].filter(Boolean).join(' · ');
    var st = F.src && F.src.deskStatus, why = '';
    if (!live && d && !F.info) why = deskGone() + (st && st.ok === false && st.fa ? ' ' + esc(st.fa) : '');
    var OP = optOrders(), oc = OP.length ? '<h3 class="fch">اختیار معامله · ' + fa(optGroups(OP).length) + ' دستور</h3>' + optWords() + optCards(OP) : '';
    return card('span12', 'دستورهای اجرایی', sub, (O.length ? tbl(cols, O, extra, function (o, i) { return 'o' + i; }) : '') + oc + (why ? '<p class="note">' + why + '</p>' : ''));
  }

  /* ---------- tab: queues ---------- */
  function queues() {
    var Q = (F.queue && F.queue[S.qk]) || [], up = S.qk === 'bq', X = vx();
    var t = '<div class="tabs" data-fcq>' + [['bq', 'هشدار صف خرید'], ['sq', 'هشدار صف فروش']].map(function (x) { return '<button data-v="' + x[0] + '" class="' + (S.qk === x[0] ? 'on' : '') + '">' + x[1] + ' (' + fa((F.queue[x[0]] || []).length) + ')</button>'; }).join('') + '</div>';
    var cols = [
      { h: 'نماد', f: function (o) { return symCell(o.sym, o.ins, o.n); } },
      { h: 'گروه', f: function (o) { return '<span class="dim">' + esc(o.ind || '') + '</span>'; } },
      { h: 'حکم', f: function (o) { var v = VD.of(F, X, o.sym, pxNow(o.sym)); return v ? v.v === 'buy' ? '<b class="good">بخر</b>' : '<b class="crit">نخر</b>' : NA; } },
      { h: 'صف محتمل', f: function (o) { return qCell(o.sym); } },
      { h: 'نقدشوندگی روزانه', l: 1, f: function (o) { return o.liq ? b(toman(o.liq)) : NA; } },
      { h: 'هشدار', f: function (o) { return '<span class="dim">' + esc((o.risks && o.risks[0]) || (up ? 'هشدار است، دستور خرید نیست' : 'اگر دارید، ممکن است چند جلسه نتوانید بفروشید')) + '</span>'; } }];
    var d = F.src && F.src.desk;
    var qx = function (o, i, n) { var k = 'q' + S.qk + i; if (!S.open[k]) return ''; return '<tr class="fcx"><td colspan="' + n + '">' + panel('s:' + o.sym, o.ins, taOv({ base: null, px: 0, h: o.horizon || 5, fan: [], lines: [] }, o.sym), (o.why || []).map(esc).concat(o.prob != null ? 'یعنی از ۱۰۰ مورد مشابه از ۱۴۰۰، حدود ' + fa(Math.round(o.prob * 100)) + ' مورد در ۵ جلسهٔ بعد دست‌کم یک روز صف ' + (up ? 'خرید' : 'فروش') + ' کامل شدند.' : [], (o.risks || []).map(function (x) { return 'ریسک: ' + esc(x); }))) + taLine(o.sym) + '</td></tr>'; };
    return card('span12', 'صف خرید و فروش', d ? 'احتمال واسنجی‌شده از ۱۴۰۰ · دادهٔ تا ' + b(esc(d.dataThrough || '—')) : '', t + tbl(cols, Q.slice(0, S.lim), qx, function (o, i) { return 'q' + S.qk + i; }) + (Q.length > S.lim ? '<button class="btn more" data-fc="more">نمایش بیشتر</button>' : ''));
  }

  /* ---------- tab: asset forecasts ---------- */
  function fk(r) { return 'f' + r.key + '|' + r.h + '|' + (r.model || ''); }
  function hkey(k) { return k === 'i:tedpix' ? 'i:tot' : k; }
  function fx(r, i, n) {
    if (!S.open[fk(r)]) return '';
    var st = r.fam === 'stock' || r.fam === 'eqfund' || /^s:/.test(r.key), x = row(r.sym), ov = fcOv(r);
    return '<tr class="fcx"><td colspan="' + n + '">' + panel(hkey(r.key), st && x ? x.ins : '', st ? taOv(ov, r.sym) : ov, fcPlain(r)) + (st ? taLine(r.sym) : '') + '</td></tr>';
  }
  function fcRows() {
    var q = nk(S.q);
    return (F.fc || []).filter(function (r) { return r.fam === S.fam && r.h === S.h && (!q || nk(r.sym).indexOf(q) >= 0); });
  }
  function assets() {
    var fams = FAMS.filter(function (x) { return (F.fc || []).some(function (r) { return r.fam === x[0]; }); });
    var tools = '<div class="tools"><div class="chips">' + fams.map(function (x) { return '<button class="chip' + (S.fam === x[0] ? ' on' : '') + '" data-fcf="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div class="tabs" data-fch>' + [5, 20].map(function (h) { return '<button data-v="' + h + '" class="' + (S.h === h ? 'on' : '') + '">' + fa(h) + ' جلسه</button>'; }).join('') + '</div>' +
      '<input id="fcq" type="search" placeholder="نماد یا دارایی" value="' + esc(S.q) + '"></div>';
    var R = fcRows(), am = R.filter(function (r) { return r.model !== 'FHS'; }), fh = R.filter(function (r) { return r.model === 'FHS'; });
    var has = function (k) { return am.some(function (r) { return r[k] != null; }); };
    var cols = [{ h: 'دارایی', f: function (r) { return '<span class="sym">' + esc(r.sym) + '</span><span class="sn tapme">' + (S.open[fk(r)] ? 'بستن نمودار' : 'نمودار و توضیح') + '</span>'; } },
      { h: 'قیمت پایه', l: 1, f: function (r) { return pr(r.px); } }, { h: 'تاریخ داده', f: function (r) { return '<span class="dim">' + jdt(r.d) + '</span>'; } }];
    if (has('up')) cols.push({ h: 'احتمال رشد / افت', l: 1, f: function (r) { return r.up != null ? b(pct(r.up, 0, false), 'good') + ' / ' + b(pct(r.dn, 0, false), 'crit') : NA; } });
    if (has('q')) cols.push({ h: 'قیمت محتمل (۱۰٪ · میانه · ۹۰٪)', l: 1, f: function (r) { return r.q ? b(num(r.q[0]) + ' · ' + num(r.q[1]) + ' · ' + num(r.q[2])) : NA; } });
    if (has('hi')) cols.push({ h: 'سقف و کف محتمل', l: 1, f: function (r) { return r.hi != null ? b(num(r.hi)) + ' / ' + b(num(r.lo)) : NA; } });
    if (has('bot')) cols.push({ h: 'احتمال کف / سقف', l: 1, f: function (r) { return r.bot != null ? b(pct(r.bot, 0, false)) + ' / ' + b(pct(r.top, 0, false)) + ' <span class="dim">(پایه ' + pct(r.bot0, 0, false) + ' / ' + pct(r.top0, 0, false) + ')</span>' : NA; } });
    if (has('tp')) cols.push({ h: 'هدف پیش از حد ضرر', l: 1, f: function (r) { return r.tp != null ? b(pct(r.tp, 0, false)) + ' <span class="dim">(پایه ' + pct(r.tp0, 0, false) + ')</span><br><span class="dim">هدف ' + num(r.tgt) + ' · ضرر ' + num(r.stop) + '</span>' : NA; } });
    if (has('ev')) cols.push({ h: 'ارزش مورد انتظار مدل', l: 1, f: function (r) { return r.ev != null ? b(pct(r.ev * (r.s || 0), 1), tone(r.ev)) : NA; } });
    if (has('dd')) cols.push({ h: 'ریسک افت شدید', l: 1, f: function (r) { return r.dd != null ? b(pct(r.dd, 0, false), r.dd > r.dd0 ? 'crit' : '') + ' <span class="dim">(پایه ' + pct(r.dd0, 0, false) + '، زیر ' + num(r.ddAt) + ')</span>' : NA; } });
    var fcols = [{ h: 'دارایی', f: function (r) { return '<span class="sym">' + esc(r.sym) + '</span><span class="sn tapme">' + (S.open[fk(r)] ? 'بستن نمودار' : 'نمودار و توضیح') + '</span>'; } }, { h: 'قیمت پایه', l: 1, f: function (r) { return pr(r.px); } },
      { h: 'بازهٔ ۸۰٪', l: 1, f: function (r) { return b(num(r.p80[0]) + ' تا ' + num(r.p80[1])); } }, { h: 'بازهٔ ۹۵٪', l: 1, f: function (r) { return b(num(r.p95[0]) + ' تا ' + num(r.p95[1])); } },
      { h: 'پوشش واقعی ۸۰ / ۹۵', l: 1, f: function (r) { return b(pct(r.cov80, 0, false) + ' / ' + pct(r.cov95, 0, false)) + ' <span class="dim">(' + fa(r.n) + ' مورد)</span>'; } },
      { h: 'اعتبار تا', f: function (r) { return '<span class="dim">' + jdt(r.exp) + '</span>'; } }];
    var body = tools + (am.length ? tbl(cols, am.slice(0, S.lim), fx, fk) + (am.length > S.lim ? '<button class="btn more" data-fc="more">نمایش بیشتر</button>' : '') : '') +
      (fh.length ? '<h3 class="fch">بازه‌های قیمت (FHS)</h3>' + tbl(fcols, fh, fx, fk) : '') +
      (!am.length && !fh.length ? '<div class="empty">برای این گروه و این افق، پیش‌بینی تأییدشده‌ای نیست.</div>' : '') +
      '<p class="note">فقط خروجی خانه‌هایی از مدل که آزمون بیرون از نمونه را گذرانده‌اند. «پایه» نرخ عادی همان رویداد است. «ارزش مورد انتظار مدل» عدد خود مدل است و با معامله آزموده نشده؛ دستور نیست.</p>';
    return card('span12', 'پیش‌بینی دارایی‌ها', famFa(S.fam) + ' · افق ' + fa(S.h) + ' جلسه', body);
  }

  /* ---------- tab: index ---------- */
  function index() {
    var X = F.index || [], am = X.filter(function (r) { return r.model === 'AMMIM'; }), fh = X.filter(function (r) { return r.model === 'FHS'; });
    var st = am.map(function (r) { return '<div class="stat clk' + (S.open[fk(r)] ? ' on' : '') + '" data-fc="open" data-k="' + esc(fk(r)) + '"><div class="t">' + esc(r.sym) + ' · ' + fa(r.h) + ' جلسه</div><div class="v">' + b(num(r.lo)) + ' تا ' + b(num(r.hi)) + '</div><div class="s">کف و سقف محتمل · پایه ' + num(r.px) + ' · دادهٔ ' + jdt(r.d) + '</div></div>'; }).join('') +
      fh.map(function (r) { return '<div class="stat clk' + (S.open[fk(r)] ? ' on' : '') + '" data-fc="open" data-k="' + esc(fk(r)) + '"><div class="t">' + esc(r.sym) + ' · بازهٔ ۸۰٪ ' + fa(r.h) + ' جلسه</div><div class="v">' + b(num(r.p80[0])) + ' تا ' + b(num(r.p80[1])) + '</div><div class="s">۹۵٪: ' + num(r.p95[0]) + ' تا ' + num(r.p95[1]) + ' · پوشش واقعی ' + pct(r.cov80, 0, false) + ' · تا ' + jdt(r.exp) + '</div></div>'; }).join('');
    var ip = X.filter(function (r) { return S.open[fk(r)]; }).map(function (r) { return '<div class="fcpanel"><h3 class="fch">' + esc(r.sym) + ' · ' + (r.model === 'FHS' ? 'بازهٔ ۸۰٪ و ۹۵٪' : 'کف و سقف محتمل') + ' · ' + fa(r.h) + ' جلسه</h3>' + panel(hkey(r.key), '', fcOv(r), fcPlain(r)) + '</div>'; }).join('');
    var R = F.risk, rk = R && R.cells ? R.cells.map(function (c) { return '<div class="stat"><div class="t">احتمال افت ' + fa(Math.round(c.x * 100)) + '٪ یا بیشتر ظرف ' + fa(c.h) + ' جلسه</div><div class="v">' + b(pct(c.p, 0, false), c.p > c.base * 1.25 ? 'crit' : '') + '</div><div class="s">میانگین تاریخی ' + pct(c.base, 0, false) + ' · بهتر از میانگین در ' + fa(c.yearsPos) + ' سال از ' + fa(c.years) + ' سال آزمون · از بستهٔ ' + jdt(R.asOf) + '</div></div>'; }).join('') : '';
    var main = X.length ? '<div class="stats">' + st + '</div>' + ip + '<p class="note">برای نمودار و توضیح، روی هر کارت بزنید. کف و سقف محتمل از مدل AMMIM (خانهٔ تأییدشدهٔ شاخص، افق ۵ جلسه). بازه‌های ۸۰ و ۹۵ درصد از مدل FHS با پوشش واقعی‌شان در گذشته. هیچ‌کدام جهت بازار را پیش‌بینی نمی‌کند.</p>' : '<div class="empty">پیش‌بینی معتبری برای شاخص در دسترس نیست.</div>';
    var risk = rk ? card('span12', 'ریسک اصلاح شاخص کل', '', '<div class="stats">' + rk + '</div><p class="note">احتمال اینکه شاخص در هر جلسه‌ای از این بازه دست‌کم به این اندازه زیر بستهٔ امروز برود. مدل در آزمون رو‌به‌جلو، هر بار فقط با دادهٔ گذشته، از میانگین تاریخی دقیق‌تر بوده است. روز دقیق اصلاح را پیش‌بینی نمی‌کند. افت ۱۰ و ۱۵ درصدی آزمون را نگذراند و نمایش داده نمی‌شود. حمایت و مقاومت شاخص هم آزموده شد و از حالت بدون سطح بهتر نبود.</p>') : '';
    return card('span12', 'پیش‌بینی شاخص', '', main) + risk;
  }

  /* ---------- tab: more (method, validation, reasons, history, options) ---------- */
  function more() {
    var t = '<div class="tabs" data-fcm>' + [['val', 'اعتبار مدل‌ها'], ['hub', 'حکم مرکزی و سلامت مدل'], ['no', 'نمادهای بدون سیگنال'], ['log', 'سابقه'], ['opt', 'اختیار معامله'], ['ast', 'طلا، ارز و رمزارز'], ['trend', 'روند ۱۲ ماهه'], ['src', 'منبع و روش']].map(function (x) { return '<button data-v="' + x[0] + '" class="' + (S.more === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>';
    var body = '';
    if (S.more === 'val') {
      var era = { pre: 'پیش از ۱۴۰۰', y1400: 'از ۱۴۰۰', m12: '۱۲ ماه اخیر' };
      body = '<h3 class="fch">قاعده‌های میز اقدام (آزمون رو‌به‌جلو، پس از هزینه)</h3>' + tbl([{ h: 'قاعده', f: function (m) { return esc(m.name); } }, { h: 'دوره', f: function (m) { return (m.eras || []).map(function (e) { return esc(era[e.era] || e.era); }).join('<br>'); } },
        { h: 'تعداد', l: 1, f: function (m) { return (m.eras || []).map(function (e) { return b(num(e.n)); }).join('<br>'); } }, { h: 'موفق', l: 1, f: function (m) { return (m.eras || []).map(function (e) { return b(pct(e.hit, 0, false)); }).join('<br>'); } },
        { h: 'میانگین خالص', l: 1, f: function (m) { return (m.eras || []).map(function (e) { return b(pct(e.avg, 1), tone(e.avg)); }).join('<br>'); } }, { h: 'بیشترین افت', l: 1, f: function (m) { return (m.eras || []).map(function (e) { return b(pct(e.dd, 0)); }).join('<br>'); } },
        { h: 'توقف', f: function (m) { return '<span class="dim fcw">' + esc(m.stop || '') + '</span>'; } }], F.models || []) + winTable() +
        '<h3 class="fch">خانه‌های مدل AMMIM (آزمون بیرون از نمونه)</h3>' + tbl([{ h: 'گروه', f: function (c) { return esc(c.famFa); } }, { h: 'افق', l: 1, f: function (c) { return b(fa(c.h)); } }, { h: 'هدف', f: function (c) { return esc(c.tFa); } },
        { h: 'وضعیت', f: function (c) { return c.st === 'approved' ? '<span class="good">تأیید</span>' : c.st === 'trial' ? '<span class="muted">آزمایشی</span>' : c.st === 'rejected' ? '<span class="crit">رد</span>' : '<span class="dim">بدون مدل</span>'; } },
        { h: 'مهارت بیرون از نمونه', l: 1, f: function (c) { return c.skill != null ? b(num(c.skill, 3), tone(c.skill)) : NA; } }, { h: 'p', l: 1, f: function (c) { return c.p != null ? b(num(c.p, 3)) : NA; } },
        { h: 'نمونه', l: 1, f: function (c) { return c.nH != null ? b(num(c.nH)) : NA; } }], (F.cells || []).filter(function (c) { return c.st !== 'none'; }));
    } else if (S.more === 'hub') {
      body = hubMore();
    } else if (S.more === 'no') {
      body = tbl([{ h: 'نماد', f: function (x) { return symCell(x.sym, x.ins, x.n); } }, { h: 'چرا سیگنال ندارد', f: function (x) { return '<span class="fcw">' + esc(x.why) + '</span>'; } }], F.noSig || []);
    } else if (S.more === 'log') {
      var kind = { buy: 'خرید', bq: 'صف خرید', sq: 'صف فروش', alloc: 'تخصیص' };
      body = tbl([{ h: 'تاریخ', f: function (x) { return b(esc(x.date)); } }, { h: 'نماد', f: function (x) { return esc(x.sym); } }, { h: 'نوع', f: function (x) { return esc(kind[x.kind] || x.kind); } },
        { h: 'احتمال', l: 1, f: function (x) { return p0(x.prob); } }, { h: 'نتیجه', l: 1, f: function (x) { return x.outcome == null ? '<span class="dim">هنوز نرسیده</span>' : typeof x.outcome === 'number' ? b(pct(x.outcome, 1), tone(x.outcome)) : esc(String(x.outcome)); } }], F.log || []);
    } else if (S.more === 'opt') {
      body = optMore();
    } else if (S.more === 'ast') {
      body = astMore();
    } else if (S.more === 'trend') {
      body = window.AltisTrend ? window.AltisTrend.html(F.tsm, medX()) : '';
    } else {
      var d = F.src || {};
      body = '<p><b>میز اقدام:</b> ' + esc((d.desk && d.desk.method) || '—') + '</p>' + (d.desk && d.desk.methodBuy ? '<p>' + esc(d.desk.methodBuy) + '</p>' : '') +
        (d.deskStatus && d.deskStatus.ok === false ? '<p class="crit">' + esc(d.deskStatus.fa || '') + '</p>' : '') +
        (deskSrc() ? '<p><b>منبع قیمت‌ها:</b> ' + deskSrc() + '</p>' : '') +
        '<p><b>AMMIM:</b> نسخهٔ ' + esc((d.ammim && d.ammim.ver) || '—') + '، دادهٔ تا ' + jdt(d.ammim && d.ammim.dataTo) + '. فقط خانه‌های تأییدشده و فقط پیش‌بینی‌های کمتر از یک هفته.</p>' +
        '<p><b>FHS:</b> به‌روزرسانی ' + jdt(d.fhs && d.fhs.updatedAt) + '؛ هر بازه تا تاریخ اعتبارش نشان داده می‌شود.</p>' +
        '<p><b>حکم مرکزی:</b> برای همهٔ دارایی‌ها (سهام، صندوق، طلا، کالا، رمزارز، ارز، اختیار معامله). فقط حکمی که از دروازهٔ اعتبار موتور مرکزی (همان مدل‌های Finance Hub که به Altis منتقل شده‌اند) گذشته (وضعیت «تأییدشده»)، روی دادهٔ تازه و پیش از تاریخ اعتبارش، دستور حساب می‌شود. حکم‌های مشروط با شرطی که هنوز برقرار نیست در «Finance Hub» آمده‌اند و دستور نیستند.</p>' +
        '<p><b>سلامت مدل و سطوح تکنیکال:</b> از پایش مدل و بستهٔ تکنیکال موتور مرکزی؛ فقط زمینه‌اند و هیچ دستوری از آن‌ها ساخته نمی‌شود.</p>' +
        '<p><b>کدال:</b> EPS، P/E و نامه‌ها فقط زمینه‌اند و در هیچ مدلی آزموده نشده‌اند. برای آزمودنشان سابقهٔ صورت‌های مالی کدال لازم است.</p>' +
        '<p class="dim">ساخت فایل: ' + esc(F.builtAt || '—') + '</p>';
    }
    return card('span12', 'بیشتر', '', t + body);
  }

  /* ---------- more → Finance Hub: counts by asset class, conditional verdicts, model health ---------- */
  function hubMore() {
    var H = F.hub, M0 = F.health, out = '';
    if (!H) return '<div class="empty">حکم مرکزی در این فایل نیست.</div>';
    var cls = Object.keys(H.cnt || {});
    out += '<h3 class="fch">حکم مرکزی به تفکیک دارایی</h3>' + tbl([{ h: 'دارایی', f: function (c) { return esc(CLS[c] || c); } }].concat(STF.map(function (s) { return { h: s[1], l: 1, f: function (c) { var n = (H.cnt[c] || {})[s[0]] || 0; return n ? b(num(n), s[0] === 'ok' ? 'good' : '') : '<span class="dim">۰</span>'; } }; })), cls) +
      '<p class="note">به‌روزرسانی ' + esc(H.upd || '—') + (H.fresh ? '' : ' · این برداشت از سه روز قدیمی‌تر است و از آن دستوری ساخته نمی‌شود') + '. فقط «تأییدشده» دستور است.</p>';
    out += '<h3 class="fch">مشروط و بررسی دوباره (دستور نیستند)</h3>' + tbl([
      { h: 'دارایی', f: function (r) { return r.cls === 'stock' ? symCell(r.sym, r.ins, r.name) : '<span class="sym">' + esc(r.sym) + '</span><span class="sn">' + esc(CLS[r.cls] || r.cls) + '</span>'; } },
      { h: 'وضعیت', f: function (r) { return esc(r.stFa) + '<br><span class="dim">' + esc(r.tierFa || r.actFa) + '</span>'; } },
      { h: 'قیمت', l: 1, f: function (r) { return pr(r.px); } },
      { h: 'بازهٔ ورود', l: 1, f: function (r) { return r.lv && r.lv.buy ? b(num(r.lv.buy[0]) + ' تا ' + num(r.lv.buy[1])) : NA; } },
      { h: 'حد ضرر / هدف', l: 1, f: function (r) { return r.lv && r.lv.stop != null ? b(num(r.lv.stop)) + ' / ' + (r.lv.tp || []).map(function (t) { return num(t); }).join('، ') : NA; } },
      { h: 'بک‌تست', l: 1, f: function (r) { var B = r.bt; return B ? fa(num(B.n)) + ' معامله، موفق ' + b(pct(B.hit, 0, false)) + (B.oosN ? '<br><span class="dim">برون‌نمونه ' + num(B.oosN) + '، PF ' + num(B.pf, 2) + '</span>' : '') : NA; } },
      { h: 'شرطی که هنوز برقرار نیست', f: function (r) { return '<span class="fcw">' + esc(r.why) + '</span>'; } }], H.cond || []);
    if (M0) {
      var aw = function (x) { return x ? b(num(x.recent, 3), x.recent < x.low ? 'crit' : 'good') + ' <span class="dim">(کف عادی ' + num(x.low, 3) + '، میانه ' + num(x.med, 3) + ')</span>' : NA; };
      var cw = function (x) { return x ? 'پیش‌بینی ' + b(pct(x.pred, 1, false)) + '، رخ‌داده ' + b(pct(x.obs, 1, false), Math.abs(x.z) >= 3 ? 'crit' : '') + ' <span class="dim">(z ' + num(x.z, 2) + '، ' + num(x.n) + ' مورد)</span>' : NA; };
      var TRG = { 'auc-up5': 'دقت رتبه‌بندی رشد ۵ جلسه زیر کف عادی است', 'auc-dn5': 'دقت رتبه‌بندی افت ۵ جلسه زیر کف عادی است', 'cal-up5': 'احتمال رشد ۵ جلسه واسنجی نیست', 'cal-dn5': 'احتمال افت ۵ جلسه واسنجی نیست' };
      out += '<h3 class="fch">سلامت مدل رتبه‌بندی</h3>' + tbl([{ h: 'سنجه', f: function (x) { return esc(x[0]); } }, { h: 'مقدار', l: 1, f: function (x) { return x[1]; } }], [
        ['تاریخ پایش', jdt(M0.asOf) + (M0.win ? ' <span class="dim">(' + num(M0.win.sessions) + ' جلسهٔ اخیر)</span>' : '')],
        ['AUC رشد ۵ جلسه', aw(M0.aucUp)], ['AUC افت ۵ جلسه', aw(M0.aucDn)],
        ['واسنجی رشد ۵ جلسه', cw(M0.calUp)], ['واسنجی افت ۵ جلسه', cw(M0.calDn)],
        ['هشت مورد اول بهتر از کل فهرست؟', M0.edge ? 'احتمال بهتر بودن ' + b(pct(M0.edge.pBetter, 0, false)) + '، بدتر بودن ' + b(pct(M0.edge.pWorse, 0, false)) + ' <span class="dim">(' + num(M0.edge.days) + ' روز)</span>' : NA],
        ['هشدارهای بازآزمایی', (M0.trig || []).length ? (M0.trig || []).map(function (c) { return esc(TRG[c] || c); }).join('<br>') + (M0.retest ? '<br><span class="dim">بازآزمایی خودکار آغاز شده' + (M0.lastRetest ? ' (' + jdt(M0.lastRetest) + ')' : '') + '</span>' : '') : '<span class="good">هیچ</span>']]) +
        '<p class="note">این پایش از خود موتور مرکزی است و در ساخت دستورهای این صفحه دخالت نمی‌دهد؛ فقط نشان می‌دهد مدل الان نسبت به گذشتهٔ خودش چقدر دقیق است.</p>';
    }
    return out;
  }

  /* ---------- Excel ---------- */
  function sheets() {
    var r = function (v) { return typeof v === 'number' && isFinite(v) ? v : null; };
    var O = liveOrders();
    var c = function (sym) { var x = row(sym); return cx(sym, x && x.p) || {}; };
    var VX = vx(), vs = !VD.ready(F) ? null : ['حکم نمادها', ['نماد', 'حکم', 'برای', 'چرا', 'صف محتمل', 'مهلت خرید تا', 'حداکثر قیمت خرید', 'فروش در پایانی', 'اگر آن را دارید'],
      F.lock.r.map(function (x) { var v = VD.of(F, VX, x[0], pxNow(x[0])), y = v.b, w = y && y.v, D = y && !w ? dl(y.o) : null, buy = v.v === 'buy';
        return [x[0], buy ? 'بخر' : 'نخر', buy ? (w ? 'حدود یک ماه' : '۱۰ جلسه') : '', v.why + (v.c === 'off' && v.note ? '. ' + v.note : ''), v.q.t, buy ? sessFa(w ? w.w : D.e) + ' ۱۲:۳۰' : '', buy ? r(v.cap) : null, buy ? sessFa(w ? w.x : D.x) : '', v.h ? v.h.t + '. ' + v.h.d : '']; }).sort(function (a, c) { return a[1] === c[1] ? (a[0] < c[0] ? -1 : 1) : a[1] === 'بخر' ? -1 : 1; }), []];
    return [vs,
      ['دستورها', ['نماد', 'نام', 'دستور', 'ورود از', 'حداکثر قیمت خرید', 'زمان ورود', 'مهلت خرید تا', 'فروش در پایانی', 'قیمت اکنون', 'افق (جلسه)', 'حد ضرر', 'هدف', 'بازده خالص مورد انتظار', 'بازده ۱۰٪ بد', 'بازده ۱۰٪ خوب', 'نسبت سود به زیان', 'احتمال اجرا', 'چرا', 'تأیید', 'ابطال', 'چرا همین مهلت', 'ریسک‌ها', 'اعتبارسنجی', 'EPS چهار فصل (کدال، زمینه)', 'P/E (زمینه)'],
        O.map(function (o) { var x = offTse(o) ? (o.px ? { p: o.px } : null) : row(o.sym), k = o.kind === 'alloc' || offTse(o) ? {} : c(o.sym), D = isDesk(o) ? dl(o) : null; return [o.sym, o.n || o.name || '', (o.act || '') + (o.src === 'hub' ? ' (حکم مرکزی)' : o.src === 'ast' ? ' (قاعدهٔ روند)' : o.kind === 'alloc' ? '' : ' (میز اقدام)'), o.entry ? o.entry.lo : null, o.entry ? o.entry.hi : null, o.entry ? o.entry.when : (o.when || ''), D ? sessFa(D.e) + ' ۱۲:۳۰' : o.until ? jdt(o.until) : '', D ? sessFa(D.x) : '', x ? r(x.p) : null, o.src === 'hub' || o.src === 'ast' ? o.hz || '' : o.horizon, o.stop || null, (o.tgt || []).join('، '),
          o.exp ? r(o.exp.m) : null, o.exp ? r(o.exp.lo) : null, o.exp ? r(o.exp.hi) : null, r(o.rr), r(o.fill), (o.why || []).join(' | '), o.confirm || '', o.invalid || '', D ? winWhy() : '', (o.risks || []).join(' | '), o.validation || '', r(k.ttm), r(k.pe)]; }), [13, 14, 15, 17]],
      ].concat(medV() ? window.AltisMedium.sheets(medK(), medX()) : [], [
      F.info ? ['کوتاه‌مدت (فقط اطلاع)', ['نماد', 'نام', 'حکم', 'صف محتمل', 'چرا'], F.info.short.map(function (o) { var v = VD.of(F, VX, o.sym, pxNow(o.sym)); return [o.sym, o.n || '', v && v.v === 'buy' ? 'بخر' : 'نخر', VD.queue(F, o.sym).t, v ? v.why : '']; }), []] : null,
      F.win ? ['آزمون مهلت خرید', ['احتمال صف خرید', 'خرید در جلسهٔ', 'معامله از ۱۴۰۰', 'میانگین خالص', 'برتری بر سهم‌های بدون سیگنال', 'همین برتری در ۱۲ ماه اخیر', 'احتمال شانس', 'نتیجه'],
        F.win.rows.map(function (x) { return [x.band === 'hi' ? '۳۰٪ یا بیشتر' : '۲۰ تا ۳۰٪', x.d, r(x.n), r(x.net), r(x.exc), r(x.exc12), r(x.p), x.ok ? 'قبول' : 'رد']; }), [4, 5, 6, 7]] : null,
      ['فروش (موعد خروج)', ['نماد', 'نام', 'حکم', 'فروش در پایانی (تقریبی)', 'از فهرست خرید', 'ورود در پایانی', 'جلسه‌های گذشته', 'افق (جلسه)', 'بازده خالص مورد انتظار هنگام خرید'],
        exitsDue().map(function (x) { return [x.sym, x.n || '', x.keep ? 'نگه دارید' : x.due ? 'فروش امروز' : 'فروش', sessFa(x.keep || x.exit), x.date, sessFa(x.entry), x.held, x.h, r(x.exp)]; }), [9]],
      ['اختیار معامله', ['دارایی پایه', 'استراتژی', 'پاها (خرید یا فروش، قرارداد، قیمت حدی)', 'ورود', 'سررسید', 'بیشترین زیان هر قرارداد (ریال)', 'بیشترین سود هر قرارداد (ریال)'],
        (LG && LG.stats ? optOrders() : []).map(function (e) { var X = window.OptStrat, m = X && X.META[e.k], sh = e.size || 1000;
          return [e.uaS, m ? m.fa : e.k, e.o.map(function (x) { return (x[1] === 'buy' ? 'خرید ' : 'فروش ') + (x[0] === 'base' ? 'سهم پایه' : (e.s[x[0]] || '')) + ' ' + x[2]; }).join(' | '), 'اولین جلسهٔ پس از ' + jdt(e.d), jdt(+e.end), e.ml != null ? Math.round(Math.abs(e.ml) * sh) : null, e.mx != null ? Math.round(e.mx * sh) : null]; }), []],
      F.assets ? ['طلا، ارز و رمزارز', ['دارایی', 'گروه', 'تاریخ داده', 'قیمت', 'سیگنال', 'ورود از', 'ورود تا', 'حد خروج', 'چرا', 'قاعدهٔ گروه', 'قاعده الان', 'از تاریخ', 'معامله‌های آزمون خود دارایی', 'سودده', 'میانگین خالص'],
        astList().map(function (a) { var g = astFresh() ? a.sig : null, w = a.own || {}; return [a.sym, astCls(a).fa || '', jdt(a.d), r(a.px), g ? (g.side === 'buy' ? 'خرید' : 'فروش') : 'ندارد', g ? r(g.lo) : null, g ? r(g.hi) : null, g ? r(g.stop) : null, g ? '' : astWhy(a), astRule(astCls(a)), a.on ? 'روشن' : 'خاموش', jdt(a.since), r(w.n), r(w.hit), r(w.avg)]; }), [14, 15]] : null,
      F.assets ? ['آزمون قاعده‌های طلا و ارز', ['گروه', 'قاعده', 'معامله', 'سودده', 'میانگین خالص', 'با هزینهٔ دو برابر', 'بیشترین افت', 'احتمال شانسی بودن زمان'],
        Object.keys(F.assets.cls).reduce(function (o, k) { var g = F.assets.cls[k]; return o.concat((g.rows || []).map(function (x) { return [g.fa, F.assets.rules[x.r] || x.r, r(x.n), r(x.hit), r(x.avg), r(x.c2), r(x.dd), r(x.p)]; })); }, []), [4, 5, 6, 7, 8]] : null,
      F.assets ? ['پایش طلا، ارز و رمزارز', ['گروه', 'تاریخ', 'احتمال شانسی بودن', 'شرط‌های قبول از ۷', 'وضعیت'],
        Object.keys(F.assets.cls).reduce(function (o, k) { var g = F.assets.cls[k]; return o.concat((g.mon || []).slice().reverse().map(function (m) { return [g.fa, jdt(m[0]), r(m[1]), r(m[2]), m[3] == null ? 'پیش از شروع پایش' : m[3] ? 'قبول' : 'رد']; })); }, []), [2]] : null,
      ]).concat(window.AltisTrend ? window.AltisTrend.sheets(F.tsm, medX()) : [], [
      ['صف خرید', ['نماد', 'نام', 'گروه', 'احتمال ۵ جلسه', 'احتمال جلسهٔ بعد', 'نقدشوندگی روزانه (ریال)'], (F.queue.bq || []).map(function (o) { return [o.sym, o.n || '', o.ind || '', r(o.prob), r(o.prob1), r(o.liq)]; }), [4, 5]],
      ['صف فروش', ['نماد', 'نام', 'گروه', 'احتمال ۵ جلسه', 'احتمال جلسهٔ بعد', 'نقدشوندگی روزانه (ریال)'], (F.queue.sq || []).map(function (o) { return [o.sym, o.n || '', o.ind || '', r(o.prob), r(o.prob1), r(o.liq)]; }), [4, 5]],
      ['پیش‌بینی‌ها', ['دارایی', 'گروه', 'افق (جلسه)', 'تاریخ داده', 'قیمت پایه', 'احتمال رشد', 'احتمال افت', 'قیمت ۱۰٪', 'قیمت میانه', 'قیمت ۹۰٪', 'سقف محتمل', 'کف محتمل', 'احتمال کف', 'احتمال سقف', 'احتمال هدف پیش از ضرر', 'پایهٔ همین احتمال', 'هدف', 'حد ضرر', 'ارزش مورد انتظار مدل (آزموده نشده)', 'احتمال افت شدید', 'پایهٔ افت شدید'],
        (F.fc || []).filter(function (x) { return x.model !== 'FHS'; }).map(function (x) { return [x.sym, famFa(x.fam), x.h, jdt(x.d), r(x.px), r(x.up), r(x.dn), x.q ? x.q[0] : null, x.q ? x.q[1] : null, x.q ? x.q[2] : null, r(x.hi), r(x.lo), r(x.bot), r(x.top), r(x.tp), r(x.tp0), r(x.tgt), r(x.stop), x.ev != null ? x.ev * (x.s || 0) : null, r(x.dd), r(x.dd0)]; }), [6, 7, 13, 14, 15, 16, 19, 20, 21]],
      ['بازه‌ها و شاخص', ['دارایی', 'مدل', 'افق (جلسه)', 'تاریخ داده', 'قیمت پایه', 'کف', 'سقف', 'بازهٔ ۹۵٪ از', 'بازهٔ ۹۵٪ تا', 'پوشش واقعی ۸۰٪', 'پوشش واقعی ۹۵٪', 'اعتبار تا'],
        (F.index || []).concat((F.fc || []).filter(function (x) { return x.model === 'FHS'; })).map(function (x) { return x.model === 'FHS' ? [x.sym, 'FHS بازهٔ ۸۰٪', x.h, jdt(x.d), r(x.px), x.p80[0], x.p80[1], x.p95[0], x.p95[1], r(x.cov80), r(x.cov95), jdt(x.exp)] : [x.sym, 'AMMIM کف و سقف محتمل', x.h, jdt(x.d), r(x.px), r(x.lo), r(x.hi), null, null, null, null, '']; }), [10, 11]],
      F.risk ? ['ریسک اصلاح شاخص', ['افق (جلسه)', 'اندازهٔ افت', 'احتمال', 'میانگین تاریخی', 'مهارت بریر بیرون از نمونه', 'سال‌های بهتر از میانگین', 'سال‌های آزمون', 'تاریخ داده'],
        F.risk.cells.map(function (c) { return [c.h, r(c.x), r(c.p), r(c.base), r(c.skill), c.yearsPos, c.years, jdt(F.risk.asOf)]; }), [2, 3, 4]] : null,
      ['اعتبار مدل‌ها', ['گروه', 'افق', 'هدف', 'وضعیت', 'مهارت بیرون از نمونه', 'p', 'نمونه'], (F.cells || []).filter(function (x) { return x.st !== 'none'; }).map(function (x) { return [x.famFa, x.h, x.tFa, { approved: 'تأیید', trial: 'آزمایشی', rejected: 'رد' }[x.st] || x.st, r(x.skill), r(x.p), r(x.nH)]; }), []],
      ['بدون سیگنال', ['نماد', 'نام', 'چرا'], (F.noSig || []).map(function (x) { return [x.sym, x.n || '', x.why]; }), []],
      HUB ? ['حکم مرکزی مشروط', ['دارایی', 'نام', 'نوع', 'وضعیت', 'مرحله', 'قیمت', 'ورود از', 'ورود تا', 'حد ضرر', 'هدف‌ها', 'نسبت سود به زیان', 'بک‌تست (تعداد)', 'بک‌تست (موفق)', 'برون‌نمونه (تعداد)', 'PF برون‌نمونه', 'شرطی که هنوز برقرار نیست'],
        ((F.hub && F.hub.cond) || []).map(function (x) { var L = x.lv || {}, B = x.bt || {}; return [x.sym, x.name || '', CLS[x.cls] || x.cls, x.stFa, x.tierFa || x.actFa || '', r(x.px), L.buy ? L.buy[0] : null, L.buy ? L.buy[1] : null, r(L.stop), (L.tp || []).join('، '), r(L.rr), r(B.n), r(B.hit), r(B.oosN), r(B.pf), x.why]; }), [13]] : null]).filter(Boolean);
  }
  function exportXlsx(btn) {
    if (!window.MKX) return;
    window.MKX.exportBtn(btn, function () {
      var d = F.src && F.src.desk;
      return { sheets: sheets(), name: 'forecast-' + (J ? J.toJ(J.gd(today())).replace(/\//g, '') : today()) + '.xlsx',
        info: [['ساخت فایل پیش‌بینی', F.builtAt || ''], ['دادهٔ میز اقدام تا', (d && d.dataThrough) || ''], ['دستورهای میز اقدام معتبرند؟', F.info ? 'سیگنال خرید ندارد؛ قاعدهٔ کوتاه‌مدت از ' + VD.OFF.day + ' فقط برای اطلاع است' : deskLive() ? 'بله؛ تا ۱۲:۳۰ ' + dayFa(deskEntry().e) : 'نه؛ جلسهٔ هدفشان گذشته است'],
          ['کدال', 'EPS و P/E فقط زمینه‌اند و در مدل آزموده نشده‌اند'], ['حکم مرکزی', F.hub ? (F.hub.upd || '') + (hubLive() ? '' : ' (قدیمی؛ دستوری از آن ساخته نشد)') : 'در فایل نیست'], ['ارزش مورد انتظار مدل', 'عدد خود مدل AMMIM است و با معامله آزموده نشده؛ دستور نیست']] };
    });
  }

  /* ---------- page ---------- */
  function draw() {
    if (!el || !F) return;
    var head = '<div class="tools fctop"><div class="tabs" data-fct>' + TABS.map(function (x) { return '<button data-v="' + x[0] + '" class="' + (S.tab === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<button class="btn sm" data-fc="xlsx">خروجی اکسل</button></div>';
    var k = S.tab, body = k === 'sig' ? signals() : k === 'ord' ? orders() : k === 'q' ? queues() : k === 'fc' ? assets() : k === 'idx' ? index() : more();
    el.innerHTML = '<section class="card span12 fchead">' + head + '</section>' + body;
  }
  function render(R, target, A) {
    api = A; el = target;
    if (R[1] && TABS.some(function (x) { return x[0] === R[1]; })) S.tab = R[1];
    if (!F) el.innerHTML = boot('در حال خواندن پیش‌بینی‌ها…'); else draw();
    load(false).then(function () { if (!document.activeElement || !document.activeElement.closest('input,select')) draw(); }, function () { if (!F) el.innerHTML = '<section class="card span12"><div class="empty">فایل پیش‌بینی خوانده نشد. اتصال را بررسی کنید. <button class="btn sm" data-fc="reload">دوباره بخوان</button></div></section>'; });
    load(false).then(function () { return follow(!CH); }).then(function () { if (here() && CH && !document.activeElement.closest('input,select')) draw(); }, function () {});
    loadC().then(function () { if (F && location.hash.indexOf('#/fc') === 0 && (!document.activeElement || !document.activeElement.closest('input,select'))) draw(); });
  }
  function here() { return el && location.hash.indexOf('#/fc') === 0; }
  document.addEventListener('click', function (e) {
    if (!here() || !el.contains(e.target)) return;
    var t;
    if ((t = e.target.closest('[data-fct] button'))) { S.tab = t.getAttribute('data-v'); S.lim = 80; draw(); return; }
    if ((t = e.target.closest('[data-fcq] button'))) { S.qk = t.getAttribute('data-v'); S.lim = 80; draw(); return; }
    if ((t = e.target.closest('[data-fch] button'))) { S.h = +t.getAttribute('data-v'); S.lim = 80; draw(); return; }
    if ((t = e.target.closest('[data-fcm] button'))) { S.more = t.getAttribute('data-v'); draw(); return; }
    if ((t = e.target.closest('[data-fcs]'))) { var sg = t.getAttribute('data-fcs'); S.sig = S.sig === sg ? '' : sg; draw(); return; }
    if ((t = e.target.closest('[data-fcf]'))) { S.fam = t.getAttribute('data-fcf'); S.lim = 80; draw(); return; }
    if (e.target.closest('a')) return;
    if ((t = e.target.closest('[data-fc="open"]'))) { var k = t.getAttribute('data-k'); S.open[k] = !S.open[k]; draw(); return; }
    if ((t = e.target.closest('[data-fc="more"]'))) { S.lim += 150; draw(); return; }
    if ((t = e.target.closest('[data-fc="xlsx"]'))) { exportXlsx(t); return; }
    if ((t = e.target.closest('[data-fc="reload"]'))) { F = null; render(['fc'], el, api); }
  });
  document.addEventListener('change', function (e) { if (here() && e.target.id === 'fcvd') { S.vd = e.target.value.trim(); var vr = document.getElementById('fcvdr'); if (vr) vr.innerHTML = S.vd ? vdHtml(S.vd) : ''; } });
  document.addEventListener('input', function (e) {
    if (here() && e.target.id === 'fcvd') { S.vd = e.target.value.trim(); var vr = document.getElementById('fcvdr'), hit = S.vd && F.lock && F.lock.r.some(function (r) { return VD.key(r[0]) === VD.key(S.vd); }); if (vr) vr.innerHTML = hit ? vdHtml(S.vd) : ''; return; }
    if (!here() || e.target.id !== 'fcq') return;
    S.q = e.target.value.trim(); S.lim = 80; var pos = e.target.selectionStart; draw(); var i = document.getElementById('fcq'); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch (x) {} }
  });
  if (APP && typeof APP.onCodal === 'function') APP.onCodal(function () { Ct = 0; loadC().then(function () { if (here() && F) draw(); }); });
  setInterval(function () { if (here() && !document.hidden) follow(false); }, 5000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && here()) follow(true); });
  // the file is rebuilt every five minutes during the session
  setInterval(function () { if (here() && !document.hidden) load(true).then(function () { if (!document.activeElement || !document.activeElement.closest('input,select')) draw(); }, function () {}); }, 300000);
  window.MarketForecast = { render: render, _s: S, _stage: stage, _follow: follow, _sheets: function () { return sheets(); }, _live: deskLive };
})();
