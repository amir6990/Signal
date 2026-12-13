/* Finance Hub · iPhone web app (installed from Safari: Share → Add to Home Screen).
 *
 * Reads the same published files as the desktop hub and the Telegram bot, from ../data/ on the hub's own site:
 *   actiondesk.json   the Action desk (validated rules only, walk-forward and after cost): items, models, noSig, log
 *   desk-status.json  today's desk job: published, or why not (the previous desk stays)
 *   mobile.json       light market pack for the phone (scripts/mobile/pack.mjs): index, prices, names, dollar/gold/coin
 *   codal.json        optional: Codal letters published by the desktop app (store hub.codal.v1)
 * Private files arrive sealed; ../js/core/seal.js opens them once the passphrase was entered on this phone (asked once).
 * Nothing here invents a signal: a symbol shows a recommendation only if the desk lists it, and otherwise the desk's reason.
 */
(function () {
  'use strict';
  var BASE = new URL('../data/', location.href).href;
  var VERSION = '1';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var view = $('#view'), title = $('#title'), back = $('#back'), tabs = $('#tabs'), sheet = $('#sheet');
  var Seal = window.HubSeal; if (Seal) Seal.ui = false;

  /* ---------- formatting (Persian digits, rials, percentages, Jalali dates) ---------- */
  var FD = '۰۱۲۳۴۵۶۷۸۹';
  function fa(s) { return String(s).replace(/\d/g, function (d) { return FD[d]; }); }
  function num(v, d) { if (typeof v !== 'number' || !isFinite(v)) return '—'; var s = v.toLocaleString('en-US', { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 }); return fa(s.replace(/,/g, '٬').replace('.', '٫')); }
  function pct(v, d, sign) { if (typeof v !== 'number' || !isFinite(v)) return '—'; var x = (v * 100).toFixed(d == null ? 1 : d); return fa(((sign && v > 0) ? '+' : '') + x).replace('.', '٫') + '٪'; }
  function big(v) { if (typeof v !== 'number' || !isFinite(v)) return '—'; var a = Math.abs(v);
    if (a >= 1e12) return num(v / 1e12, 1) + ' هزار میلیارد'; if (a >= 1e9) return num(v / 1e9, a >= 1e10 ? 0 : 1) + ' میلیارد'; if (a >= 1e6) return num(v / 1e6, 1) + ' میلیون'; return num(v); }
  var JAL = (function () { try { return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit' }); } catch (e) { return null; } })();
  function jd(ymd) { if (!ymd) return '—'; var s = String(ymd); if (/[۰-۹]/.test(s) || /^\d{4}\/\d{2}\/\d{2}$/.test(s) && +s.slice(0, 4) < 1500) return fa(s);
    var m = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(s); if (!m) return fa(s); var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12));
    return JAL ? JAL.format(d) : fa(m[1] + '/' + m[2] + '/' + m[3]); }
  function ago(t) { if (!t) return '—'; var ms = Date.now() - (typeof t === 'number' ? t : Date.parse(t)); if (!isFinite(ms)) return '—'; var m = Math.round(ms / 6e4);
    if (m < 1) return 'همین حالا'; if (m < 60) return fa(m) + ' دقیقه پیش'; if (m < 1440) return fa(Math.round(m / 60)) + ' ساعت پیش'; return fa(Math.round(m / 1440)) + ' روز پیش'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function tone(v) { return typeof v === 'number' && isFinite(v) ? (v > 0 ? 'good' : v < 0 ? 'crit' : 'muted') : 'muted'; }
  var KIND = { buy: 'خرید', bq: 'صف خرید', sq: 'صف فروش', alloc: 'سبد' };

  /* ---------- data ---------- */
  var D = { desk: null, status: null, mob: null, codal: null, at: 0, err: {} };
  function getJSON(name) {
    return fetch(BASE + name + '?t=' + Math.floor(Date.now() / 6e4), { cache: 'no-store' }).then(function (r) {
      if (r.status === 404) return null; if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  var loading = null;
  function load(force) {
    if (loading) return loading; if (!force && D.at && Date.now() - D.at < 5 * 6e4) return Promise.resolve(D);
    var one = function (name, set) { return getJSON(name).then(set, function (e) { D.err[name] = e.message || String(e); }); };
    D.err = {};
    loading = Promise.all([
      one('actiondesk.json', function (j) { D.desk = j && j.stores && j.stores['hub.actiondesk.v1'] || null; }),
      one('desk-status.json', function (j) { D.status = j && typeof j.ok === 'boolean' ? j : null; }),
      one('mobile.json', function (j) { D.mob = j && j.version ? j : null; }),
      one('codal.json', function (j) { D.codal = j && j.stores && j.stores['hub.codal.v1'] || null; })
    ]).then(function () { D.at = Date.now(); loading = null; return D; }, function (e) { loading = null; throw e; });
    return loading;
  }
  function items() { return D.desk && D.desk.items || []; }
  function bySym(sym) { return items().filter(function (i) { return i.sym === sym; }); }
  function nameOf(sym) { var n = D.mob && D.mob.names && D.mob.names[sym]; return n ? n[0] : ''; }
  function sectorOf(sym) { var n = D.mob && D.mob.names && D.mob.names[sym]; return n ? n[1] : ''; }
  function quote(sym) { var q = D.mob && D.mob.q && D.mob.q[sym]; return q ? { last: q[0], chg: q[1], val: q[2], live: !!q[3], date: q[4] } : null; }
  function noSigWhy(sym) { var n = D.desk && D.desk.noSig || []; for (var i = 0; i < n.length; i++) if (n[i].sym === sym) return n[i].why; return null; }

  /* ---------- small SVG charts ---------- */
  function spark(c, w, h) {
    c = (c || []).filter(function (v) { return typeof v === 'number' && isFinite(v); }); if (c.length < 2) return '';
    var lo = Math.min.apply(null, c), hi = Math.max.apply(null, c), r = hi - lo || 1, up = c[c.length - 1] >= c[0];
    var pts = c.map(function (v, i) { return (i / (c.length - 1) * w).toFixed(1) + ',' + (h - 2 - (v - lo) / r * (h - 4)).toFixed(1); }).join(' ');
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none"><polyline points="' + pts + '" fill="none" stroke="var(--' + (up ? 'good' : 'crit') + ')" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>';
  }
  function priceChart(c, dates, band) {
    var W = 340, H = 190, L = 8, R = 46, T = 10, B = 22;
    var pts = []; (c || []).forEach(function (v, i) { if (typeof v === 'number' && isFinite(v) && v > 0) pts.push([i, v]); });
    if (pts.length < 2) return '<div class="empty small">نمودار قیمت برای این نماد در بستهٔ داده نیست.</div>';
    var vals = pts.map(function (p) { return p[1]; }); if (band) vals.push(band.lo, band.hi);
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals), pad = (hi - lo) * .06 || hi * .02; lo -= pad; hi += pad;
    var n = c.length - 1 || 1, x = function (i) { return L + i / n * (W - L - R); }, y = function (v) { return T + (hi - v) / (hi - lo) * (H - T - B); };
    var line = pts.map(function (p, k) { return (k ? 'L' : 'M') + x(p[0]).toFixed(1) + ' ' + y(p[1]).toFixed(1); }).join('');
    var area = line + 'L' + x(pts[pts.length - 1][0]).toFixed(1) + ' ' + (H - B) + 'L' + x(pts[0][0]).toFixed(1) + ' ' + (H - B) + 'Z';
    var up = pts[pts.length - 1][1] >= pts[0][1], col = up ? 'var(--good)' : 'var(--crit)', s = '';
    s += '<defs><linearGradient id="g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="' + col + '" stop-opacity=".28"/><stop offset="1" stop-color="' + col + '" stop-opacity="0"/></linearGradient></defs>';
    [0, .5, 1].forEach(function (f) { var v = lo + (hi - lo) * (1 - f), yy = T + f * (H - T - B); s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '" stroke="var(--line)" stroke-width=".6"/><text x="' + (W - R + 4) + '" y="' + (yy + 3) + '">' + num(v) + '</text>'; });
    if (band && band.lo && band.hi) { var y1 = y(band.hi), y2 = y(band.lo); s += '<rect x="' + L + '" width="' + (W - L - R) + '" y="' + y1.toFixed(1) + '" height="' + Math.max(2, y2 - y1).toFixed(1) + '" fill="var(--accent2)" opacity=".16"/><text x="' + (L + 4) + '" y="' + (y1 - 3).toFixed(1) + '" style="fill:var(--accent2)">بازهٔ ورود</text>'; }
    s += '<path d="' + area + '" fill="url(#g)"/><path d="' + line + '" fill="none" stroke="' + col + '" stroke-width="2" stroke-linejoin="round"/>';
    var lp = pts[pts.length - 1]; s += '<circle cx="' + x(lp[0]).toFixed(1) + '" cy="' + y(lp[1]).toFixed(1) + '" r="3.2" fill="' + col + '"/>';
    if (dates && dates.length) { s += '<text x="' + L + '" y="' + (H - 6) + '">' + jd(dates[0]) + '</text><text x="' + (W - R) + '" y="' + (H - 6) + '" text-anchor="end">' + jd(dates[dates.length - 1]) + '</text>'; }
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" direction="ltr">' + s + '</svg>';
  }
  function equityChart(eq) {
    if (!eq || eq.length < 2) return ''; var W = 340, H = 120, v = eq.map(function (e) { return e[1]; }), lo = Math.min.apply(null, v.concat([1])), hi = Math.max.apply(null, v.concat([1]));
    var x = function (i) { return 4 + i / (eq.length - 1) * (W - 8); }, y = function (a) { return 6 + (hi - a) / ((hi - lo) || 1) * (H - 26); };
    var d = eq.map(function (e, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(e[1]).toFixed(1); }).join('');
    return '<svg class="chart" style="height:120px" viewBox="0 0 ' + W + ' ' + H + '"><line x1="4" x2="' + (W - 4) + '" y1="' + y(1) + '" y2="' + y(1) + '" stroke="var(--line)" stroke-dasharray="3 3"/>' +
      '<path d="' + d + '" fill="none" stroke="var(--accent)" stroke-width="1.8"/><text x="4" y="' + (H - 4) + '">' + fa(eq[0][0]) + '</text><text x="' + (W - 4) + '" y="' + (H - 4) + '" text-anchor="end">' + fa(eq[eq.length - 1][0]) + ' · ×' + num(v[v.length - 1], 2) + '</text></svg>';
  }

  /* ---------- pieces ---------- */
  function statusBanner() {
    var s = D.status, m = D.desk && D.desk.meta;
    if (!D.desk) return '<div class="banner"><i class="dot"></i><div><b>میز اقدام در دسترس نیست</b>' + esc(D.err['actiondesk.json'] || 'فایل میز هنوز منتشر نشده است.') + '</div></div>';
    if (s && !s.ok) return '<div class="banner"><i class="dot"></i><div><b>میز امروز منتشر نشد</b>' + esc(s.fa || s.why || '') + '<div class="small muted">بررسی: ' + ago(s.at) + '</div></div></div>';
    return '<div class="banner ok"><i class="dot"></i><div><b>میز اقدام به‌روز است</b>داده تا ' + esc(m && m.dataThrough ? fa(m.dataThrough) : jd(m && m.asOf)) + ' · ' + esc(m && m.forDay || '') + (s ? '<div class="small muted">آخرین اجرا: ' + ago(s.at) + '</div>' : '') + '</div></div>';
  }
  function marketStrip() {
    var M = D.mob; if (!M) return '';
    var t = [];
    if (M.idx && M.idx.last) t.push({ fa: 'شاخص کل', last: M.idx.last, chg: M.idx.chg, c: (M.idx.c || []).slice(-40), unit: '' });
    (M.mkt || []).forEach(function (m) { t.push({ fa: m.fa, last: m.last, chg: m.chg, c: (m.c || []).slice(-40), unit: m.unit }); });
    if (!t.length) return '';
    return '<div class="strip">' + t.map(function (k) {
      return '<div class="tile"><div class="l">' + esc(k.fa) + '</div><div class="v num">' + (k.last >= 1e8 ? big(k.last) : num(k.last)) + '</div><div class="c ' + tone(k.chg) + '">' + pct(k.chg, 2, true) + '</div>' + spark(k.c, 120, 34) + '</div>';
    }).join('') + '</div>';
  }
  function row(i) {
    var q = quote(i.sym), nm = i.kind === 'alloc' ? i.name : (nameOf(i.sym) || i.name || ''), sub = i.actFa || nm;
    var right = i.kind === 'buy' && i.exp ? '<b class="' + tone(i.exp.m) + '">' + pct(i.exp.m, 1, true) + '</b><span>بازده مورد انتظار</span>'
      : typeof i.prob === 'number' ? '<b>' + pct(i.prob, 0) + '</b><span>احتمال · ' + fa(i.horizon || '') + ' جلسه</span>' : '';
    return '<a class="row" href="#/s/' + encodeURIComponent(i.sym) + '"><span class="rank">' + fa(i.rank || '·') + '</span><span class="m"><span class="t">' + esc(i.sym) +
      ' <span class="badge ' + i.kind + '">' + KIND[i.kind] + '</span></span><span class="s">' + esc(sub) + (q && i.kind !== 'alloc' ? ' · ' + num(q.last) : '') + '</span></span><span class="e">' + right + '</span></a>';
  }
  function list(arr, empty) { return arr.length ? '<div class="list">' + arr.map(row).join('') + '</div>' : '<div class="card empty">' + esc(empty) + '</div>'; }
  function allocCard(a) {
    if (!a) return '';
    return '<div class="card"><div class="h3">' + esc(a.sym) + ' <span class="badge alloc">سبد</span></div><div class="muted small">' + esc(a.name || '') + '</div>' +
      '<div class="kv" style="margin-top:10px">' + (a.weights || []).map(function (w) { return '<div><span>' + esc(w[0]) + '</span><b class="num">' + pct(w[1], 0) + '</b></div>'; }).join('') +
      (a.exp ? '<div><span>بازده مورد انتظار ' + fa(a.horizon) + ' جلسه</span><b class="' + tone(a.exp.m) + '">' + pct(a.exp.m, 1, true) + '</b></div>' : '') + '</div>' +
      '<div class="small">' + esc(a.when || '') + '</div><a class="btn ghost" href="#/s/' + encodeURIComponent(a.sym) + '">جزئیات و ریسک‌ها</a></div>';
  }

  /* ---------- pages ---------- */
  function home() {
    var it = items(), buy = it.filter(function (i) { return i.list === 'buy'; }).sort(byRank), strict = it.filter(function (i) { return i.list === 'strict' && i.kind !== 'alloc'; }).sort(byRank);
    var alloc = it.filter(function (i) { return i.kind === 'alloc'; })[0], m = D.desk && D.desk.meta;
    var h = statusBanner() + marketStrip();
    h += '<div class="card"><div class="hero"><div><b class="num">' + fa(buy.length) + '</b><span>معاملهٔ خرید</span></div><div><b class="num">' + fa(strict.length) + '</b><span>هشدار صف</span></div><div><b class="num">' + fa((D.desk && D.desk.noSig || []).length) + '</b><span>بدون سیگنال</span></div></div>' +
      (m ? '<div class="note" style="margin-bottom:0">' + esc(m.forDay || '') + '</div>' : '') + '</div>';
    h += '<div class="sec"><span>اقدام‌های امروز</span><a href="#/desk">همه</a></div>' + list(buy.slice(0, 6), 'امروز هیچ معاملهٔ خرید آزموده‌شده‌ای فعال نیست.');
    if (alloc) h += '<div class="sec"><span>سبد پایه</span></div>' + allocCard(alloc);
    if (strict.length) h += '<div class="sec"><span>هشدارهای صف</span><a href="#/desk?l=strict">همه</a></div>' + list(strict.slice(0, 4), '');
    h += '<p class="note">این فهرست فقط قاعده‌هایی را نشان می‌دهد که در آزمون رو‌به‌جلو و پس از هزینه معتبر ماندند. هیچ‌کدام تضمین سود نیست؛ اندازهٔ هر معامله با شماست.</p>';
    return h;
  }
  function byRank(a, b) { return (a.rank || 999) - (b.rank || 999); }
  var deskState = { l: 'buy', k: 'all' };
  function desk(q) {
    if (q.l) deskState.l = q.l;
    var it = items(), L = deskState.l, m = D.desk && D.desk.meta || {};
    var arr = it.filter(function (i) { return i.list === L; }).sort(byRank);
    var kinds = L === 'strict' ? ['all', 'bq', 'sq', 'alloc'] : [];
    if (L === 'strict' && deskState.k !== 'all') arr = arr.filter(function (i) { return i.kind === deskState.k; });
    var h = statusBanner();
    h += '<div class="seg"><button data-l="buy" class="' + (L === 'buy' ? 'on' : '') + '">معامله‌های خرید</button><button data-l="strict" class="' + (L === 'strict' ? 'on' : '') + '">هشدارها و سبد</button></div>';
    if (kinds.length) h += '<div class="chips">' + kinds.map(function (k) { return '<button class="chip ' + (deskState.k === k ? 'on' : '') + '" data-k="' + k + '">' + (k === 'all' ? 'همه' : KIND[k]) + '</button>'; }).join('') + '</div>';
    h += list(arr, L === 'buy' ? 'امروز هیچ معاملهٔ خرید آزموده‌شده‌ای فعال نیست.' : 'هشداری فعال نیست.');
    h += '<details class="card"><summary class="h3">روش این فهرست</summary><div class="small" style="line-height:1.9">' + esc(L === 'buy' ? m.methodBuy || m.method : m.method) + '</div></details>';
    return h;
  }
  function deskWire() {
    view.querySelectorAll('[data-l]').forEach(function (b) { b.onclick = function () { deskState.l = b.dataset.l; deskState.k = 'all'; route(); }; });
    view.querySelectorAll('[data-k]').forEach(function (b) { b.onclick = function () { deskState.k = b.dataset.k; route(); }; });
  }

  function itemCard(i) {
    var mo = D.desk && D.desk.models && D.desk.models[i.model], h = '<div class="card">';
    h += '<div class="h3">' + esc(i.actFa || KIND[i.kind]) + ' <span class="badge ' + i.kind + '">' + KIND[i.kind] + '</span>' + (i.rank ? ' <span class="muted small">رتبهٔ ' + fa(i.rank) + ' در فهرست ' + (i.list === 'buy' ? 'خرید' : 'هشدار') + '</span>' : '') + '</div>';
    var kv = [];
    if (i.entry) kv.push(['بازهٔ ورود', '<span class="num">' + num(i.entry.lo) + ' – ' + num(i.entry.hi) + '</span>'], ['زمان ورود', esc(i.entry.when || '—'), 'w']);
    if (i.kind === 'buy') kv.push(['حد ضرر', i.stop ? '<span class="num">' + num(i.stop) + '</span>' : 'آزموده نشده؛ خروج زمانی'], ['هدف', i.tgt && i.tgt.length ? i.tgt.map(function (t) { return '<span class="num">' + num(t) + '</span>'; }).join('، ') : 'خروج پس از ' + fa(i.horizon) + ' جلسه']);
    kv.push(['افق', fa(i.horizon || '—') + ' جلسه']);
    if (typeof i.prob === 'number') kv.push(['احتمال (واسنجی‌شده)', pct(i.prob, 0) + (typeof i.prob1 === 'number' ? ' · جلسهٔ بعد ' + pct(i.prob1, 0) : '')]);
    if (i.exp) kv.push(['بازده مورد انتظار', '<span class="' + tone(i.exp.m) + '">' + pct(i.exp.m, 1, true) + '</span> <span class="muted small">(' + pct(i.exp.lo, 0, true) + ' تا ' + pct(i.exp.hi, 0, true) + ')</span>']);
    if (typeof i.rr === 'number') kv.push(['نسبت بازده به ریسک', '<span class="num">' + num(i.rr, 2) + '</span>']);
    if (typeof i.fill === 'number') kv.push(['احتمال اجرای سفارش', pct(i.fill, 0)]);
    if (typeof i.liq === 'number') kv.push(['ارزش معامله (میانگین)', big(i.liq) + ' ریال']);
    if (kv.length % 2) kv[kv.length - 1][2] = 'w';
    h += '<div class="kv">' + kv.map(function (k) { return '<div class="' + (k[2] || '') + '"><span>' + k[0] + '</span><b>' + k[1] + '</b></div>'; }).join('') + '</div>';
    if (i.weights) h += '<div class="kv">' + i.weights.map(function (w) { return '<div><span>' + esc(w[0]) + '</span><b>' + pct(w[1], 0) + '</b></div>'; }).join('') + '</div>' + (i.when ? '<p class="small">' + esc(i.when) + '</p>' : '');
    if (i.why && i.why.length) h += '<div class="h3">چرا</div><ul class="why">' + i.why.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul>';
    if (i.confirm) h += '<div class="h3" style="margin-top:10px">تأیید</div><p class="small" style="margin:0">' + esc(i.confirm) + '</p>';
    if (i.invalid) h += '<div class="h3" style="margin-top:10px">ابطال</div><p class="small" style="margin:0">' + esc(i.invalid) + '</p>';
    if (i.risks && i.risks.length) h += '<div class="h3" style="margin-top:10px">ریسک‌ها</div><ul class="why">' + i.risks.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul>';
    h += '<p class="note" style="margin-bottom:0">اعتبارسنجی: ' + esc(i.validation || '—') + (mo ? '<br>قاعده: <a class="acc" href="#/record?m=' + encodeURIComponent(i.model) + '">' + esc(mo.nameFa) + '</a>' : '') + '</p>';
    return h + '</div>';
  }
  function symbol(sym) {
    var its = bySym(sym).sort(function (a, b) { return a.kind === 'buy' ? -1 : b.kind === 'buy' ? 1 : 0; }), q = quote(sym), M = D.mob;
    var alloc = its.length && its[0].kind === 'alloc';
    var h = '';
    if (!alloc) {
      h += '<div class="muted small">' + esc(nameOf(sym)) + (sectorOf(sym) ? ' · ' + esc(sectorOf(sym)) : '') + '</div>';
      if (q) h += '<div class="px"><b class="num">' + num(q.last) + '</b><span class="' + tone(q.chg) + '">' + pct(q.chg, 2, true) + '</span><span class="muted small">' + (q.live ? 'حین بازار · ' : 'پایانی · ') + jd(q.date) + '</span></div>';
      var buy = its.filter(function (i) { return i.entry; })[0];
      h += '<div class="card" style="padding:8px 6px">' + priceChart(M && M.px && M.px[sym], M && M.cal, buy && buy.entry) + '</div>';
      if (q) h += '<div class="kv"><div><span>ارزش معاملات</span><b>' + big(q.val) + '</b></div><div><span>تاریخ داده</span><b>' + jd(q.date) + '</b></div></div>';
    }
    if (its.length) h += its.map(itemCard).join('');
    else h += '<div class="card"><div class="h3">امروز سیگنال معتبری ندارد</div><p class="small" style="margin:0">' + esc(noSigWhy(sym) || 'این نماد در میز امروز نیامده است.') + '</p></div>';
    if (!alloc) h += '<div class="sec"><span>اطلاعیه‌های کدال</span></div><div class="card" id="codal">' + codalHTML(sym) + '</div>';
    return h;
  }

  function search(q) {
    var term = (q.q || '').trim();
    var h = '<div class="search"><input id="q" type="search" placeholder="نماد یا نام شرکت" autocomplete="off" autocorrect="off" spellcheck="false" value="' + esc(term) + '"></div><div id="res">' + results(term) + '</div>';
    return h;
  }
  function results(term) {
    var syms = {}, it = items(); it.forEach(function (i) { if (i.kind !== 'alloc') syms[i.sym] = 1; });
    if (D.mob && D.mob.names) Object.keys(D.mob.names).forEach(function (s) { syms[s] = 1; });
    (D.desk && D.desk.noSig || []).forEach(function (n) { syms[n.sym] = 1; });
    var t = term.replace(/ي/g, 'ی').replace(/ك/g, 'ک'), all = Object.keys(syms);
    var hits = t ? all.filter(function (s) { return s.indexOf(t) === 0 || (nameOf(s) || '').indexOf(t) >= 0; }).sort(function (a, b) { return (a.indexOf(t) === 0 ? 0 : 1) - (b.indexOf(t) === 0 ? 0 : 1) || a.length - b.length; }).slice(0, 60)
      : it.filter(function (i) { return i.kind !== 'alloc'; }).sort(function (a, b) { return a.list === b.list ? byRank(a, b) : a.list === 'buy' ? -1 : 1; }).map(function (i) { return i.sym; }).filter(function (s, k, a) { return a.indexOf(s) === k; }).slice(0, 30);
    if (!hits.length) return '<div class="empty">نمادی پیدا نشد.</div>';
    return (t ? '' : '<div class="sec"><span>نمادهای میز امروز</span></div>') + '<div class="list">' + hits.map(function (s) {
      var its = bySym(s), q = quote(s), b = its.length ? its.map(function (i) { return '<span class="badge ' + i.kind + '">' + KIND[i.kind] + '</span>'; }).join(' ') : '<span class="badge">بدون سیگنال</span>';
      return '<a class="row" href="#/s/' + encodeURIComponent(s) + '"><span class="m"><span class="t">' + esc(s) + ' ' + b + '</span><span class="s">' + esc(nameOf(s) || (its[0] && its[0].actFa) || noSigWhy(s) || '') + '</span></span>' +
        (q ? '<span class="e"><b class="num">' + num(q.last) + '</b><span class="' + tone(q.chg) + '">' + pct(q.chg, 1, true) + '</span></span>' : '') + '</a>';
    }).join('') + '</div>';
  }
  function searchWire() {
    var inp = $('#q'); if (!inp) return; var t = null;
    inp.oninput = function () { clearTimeout(t); t = setTimeout(function () { $('#res').innerHTML = results(inp.value.trim()); history.replaceState(null, '', '#/search' + (inp.value.trim() ? '?q=' + encodeURIComponent(inp.value.trim()) : '')); }, 120); };
    if (!inp.value) setTimeout(function () { try { inp.focus({ preventScroll: true }); } catch (e) {} }, 250);
  }

  function record(q) {
    var mods = D.desk && D.desk.models || {}, keys = Object.keys(mods), h = '';
    if (!keys.length) return '<div class="empty">سابقهٔ قاعده‌ها در دسترس نیست.</div>';
    h += '<p class="note">هر قاعده روی سه دوره جدا آزموده شده: پیش از ۱۴۰۰، از ۱۴۰۰، و ۱۲ ماه اخیر. همهٔ بازده‌ها خالص پس از هزینه‌اند.</p>';
    var ERA = [['pre', 'پیش از ۱۴۰۰'], ['y1400', 'از ۱۴۰۰'], ['m12', '۱۲ ماه اخیر']];
    keys.forEach(function (k) {
      var m = mods[k]; h += '<div class="card" id="m-' + esc(k) + '"' + (q.m === k ? ' style="border-color:var(--accent)"' : '') + '><div class="h3">' + esc(m.nameFa || k) + '</div><div class="small muted">' + esc(m.what || '') + '</div>';
      if (m.eras) h += '<table class="era"><tr><th>دوره</th><th>تعداد</th><th>موفق</th><th>میانگین</th><th>بیشترین افت</th></tr>' + ERA.map(function (e) { var r = m.eras[e[0]]; if (!r) return '';
        return '<tr><td>' + e[1] + '</td><td>' + num(r.n) + '</td><td>' + pct(r.hit, 0) + '</td><td class="' + tone(r.avg) + '">' + pct(r.avg, 1, true) + '</td><td class="crit">' + pct(r.dd, 0) + '</td></tr>'; }).join('') + '</table>';
      h += equityChart(m.equity);
      if (m.validation) h += '<p class="note" style="margin-bottom:0">' + esc(m.validation) + '</p>';
      h += '</div>';
    });
    var log = (D.desk && D.desk.log || []).slice(-40).reverse();
    if (log.length) {
      var done = (D.desk.log || []).filter(function (l) { return l.outcome != null; });
      h += '<div class="sec"><span>ثبت پیش‌بینی‌ها</span><span class="muted small">' + fa(D.desk.log.length) + ' ردیف · ' + fa(done.length) + ' نتیجه‌دار</span></div><div class="list">' + log.map(function (l) {
        var o = l.outcome, os = o == null ? '<span class="muted">در انتظار</span>' : typeof o === 'number' ? '<span class="' + tone(o) + '">' + pct(o, 1, true) + '</span>' : o === true || o === 1 ? '<span class="good">رخ داد</span>' : o === false || o === 0 ? '<span class="crit">رخ نداد</span>' : esc(o);
        return '<a class="row" href="#/s/' + encodeURIComponent(l.sym) + '"><span class="m"><span class="t">' + esc(l.sym) + ' <span class="badge ' + l.kind + '">' + (KIND[l.kind] || l.kind) + '</span></span><span class="s">' + fa(l.date) + ' · احتمال ' + pct(l.prob, 0) + ' · ' + fa(l.horizon) + ' جلسه</span></span><span class="e"><b>' + os + '</b></span></a>';
      }).join('') + '</div>';
    }
    return h;
  }

  /* ---------- Codal: straight from this phone when its internet reaches Codal (Iranian connection), otherwise what the PC published ---------- */
  var CODAL = { run: {} };
  function codalCache(sym) { try { return JSON.parse(localStorage.getItem('hub.m.codal.' + sym) || 'null'); } catch (e) { return null; } }
  function codalHTML(sym) {
    var pub = D.codal && D.codal.data && D.codal.data[sym], mine = codalCache(sym), st = CODAL.run[sym];
    var letters = (mine && mine.letters) || (pub && pub.letters) || [], src = mine ? 'از همین گوشی، ' + ago(mine.at) : pub ? 'منتشرشده از رایانه، ' + ago(D.codal.at) : '';
    var h = '';
    if (st) h += '<div class="status ' + st.cls + '"><i></i><span>' + esc(st.msg) + '</span></div>';
    if (letters.length) h += letters.slice(0, 12).map(function (l) { return '<a class="letter" href="' + esc(l.url || '#') + '" target="_blank" rel="noopener">' + esc(l.title) + '<span>' + esc(l.t || '') + '</span></a>'; }).join('') + '<p class="note" style="margin-bottom:0">' + esc(src) + '</p>';
    else if (!st) h += '<p class="small muted" style="margin:0 0 4px">اطلاعیه‌ای ذخیره نشده است.</p>';
    h += '<button class="btn ghost" data-codal="' + esc(sym) + '">' + (st && st.busy ? 'در حال گرفتن از کدال…' : 'گرفتن تازه از کدال') + '</button>';
    h += '<a class="btn ghost" href="https://codal.ir/ReportList.aspx?search&Symbol=' + encodeURIComponent(sym) + '" target="_blank" rel="noopener">باز کردن کدال در سافاری</a>';
    return h;
  }
  function withTimeout(p, ms) { return Promise.race([p, new Promise(function (_, rej) { setTimeout(function () { rej(new Error('timeout')); }, ms); })]); }
  function codalFetch(sym) {
    var url = 'https://search.codal.ir/api/search/v2/q?&Audited=true&AuditorRef=-1&Category=-1&Childs=true&CompanyState=-1&CompanyType=-1&Consolidatable=true&IsNotAudited=false&Length=-1&LetterType=-1&Mains=true&NotAudited=true&NotConsolidatable=true&PageNumber=1&Publisher=false&TracingNo=-1&search=true&Symbol=' + encodeURIComponent(sym);
    return withTimeout(fetch(url, { cache: 'no-store', credentials: 'omit' }), 12000).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (j) {
      var L = (j && (j.Letters || j.letters)) || []; if (!Array.isArray(L)) throw new Error('shape');
      return L.slice(0, 20).map(function (x) { var u = x.Url || x.url || ''; return { title: x.Title || x.title || '', t: x.PublishDateTime || x.SentDateTime || '', url: u ? (/^https?:/.test(u) ? u : 'https://codal.ir' + (u[0] === '/' ? '' : '/') + u) : '' }; });
    });
  }
  function codalWhy(e) {   // CORS (the site answers but the browser may not read it) vs. not reachable at all
    if (e && /HTTP|shape/.test(e.message)) return Promise.resolve({ cls: 'mid', msg: 'کدال پاسخ داد ولی پاسخ قابل استفاده نبود (' + e.message + ').' });
    return withTimeout(fetch('https://search.codal.ir/favicon.ico?t=' + Date.now(), { mode: 'no-cors', cache: 'no-store' }), 8000).then(function () {
      return { cls: 'mid', msg: 'کدال از این اینترنت در دسترس است، ولی اجازه نمی‌دهد اپ مستقیم آن را بخواند. دکمهٔ «باز کردن کدال» را بزنید؛ رایانه هم وقتی باز است اطلاعیه‌ها را منتشر می‌کند.' };
    }, function () { return { cls: 'bad', msg: 'کدال از این اینترنت در دسترس نیست (معمولاً بیرون از ایران یا با فیلترشکن). داده‌ها همان آخرین نسخه می‌مانند.' }; });
  }
  function codalRun(sym) {
    if (CODAL.run[sym] && CODAL.run[sym].busy) return; CODAL.run[sym] = { busy: true, cls: 'mid', msg: 'در حال گرفتن از کدال…' }; paintCodal(sym);
    codalFetch(sym).then(function (letters) {
      try { localStorage.setItem('hub.m.codal.' + sym, JSON.stringify({ at: Date.now(), letters: letters })); } catch (e) {}
      CODAL.run[sym] = { cls: 'ok', msg: letters.length ? 'تازه از کدال گرفته شد.' : 'کدال اطلاعیه‌ای برای این نماد برنگرداند.' };
    }, function (e) { return codalWhy(e).then(function (s) { CODAL.run[sym] = s; }); }).then(function () { paintCodal(sym); });
  }
  function paintCodal(sym) { var c = $('#codal'); if (c && c.dataset.sym === sym) { c.innerHTML = codalHTML(sym); wireCodal(); } }
  function wireCodal() { view.querySelectorAll('[data-codal]').forEach(function (b) { b.onclick = function () { codalRun(b.dataset.codal); }; }); }

  /* ---------- lock (the passphrase is the one saved in GitHub as HUB_DATA_PASSPHRASE; it stays on this phone) ---------- */
  var locked = false;
  function lockPage() {
    locked = true; tabs.hidden = true; back.hidden = true; title.textContent = 'فایننس هاب';
    view.innerHTML = '<form class="lock fade" id="lockf"><img src="icons/icon-192.png" alt=""><div class="h3" style="font-size:18px">رمز داده‌ها</div>' +
      '<div class="small muted">داده‌های شما رمزدار منتشر می‌شوند. همان رمزی را وارد کنید که در GitHub با نام HUB_DATA_PASSPHRASE ذخیره کرده‌اید. فقط یک بار روی این گوشی لازم است.</div>' +
      '<input id="pw" type="password" autocomplete="current-password" autocapitalize="off" spellcheck="false"><div id="pwm" class="small" style="min-height:24px;margin-top:6px"></div>' +
      '<button class="btn" id="pwb">باز کردن</button></form>';
    var f = $('#lockf'), inp = $('#pw'), msg = $('#pwm'), b = $('#pwb');
    f.onsubmit = function (ev) { ev.preventDefault(); if (!inp.value) return; b.disabled = true; msg.className = 'small muted'; msg.textContent = 'در حال بررسی…';
      Seal.unlock(inp.value, BASE).then(function (ok) { if (ok) { locked = false; tabs.hidden = false; inp.value = ''; D.at = 0; route(); return; } msg.className = 'small crit'; msg.textContent = 'رمز درست نیست.'; b.disabled = false; inp.select(); },
        function (e) { msg.className = 'small crit'; msg.textContent = 'بررسی ممکن نشد: ' + (e && e.message || e); b.disabled = false; }); };
  }
  window.addEventListener('hubseal:locked', function () { lockPage(); });

  /* ---------- sheet: more ---------- */
  function standalone() { return window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; }
  function openSheet() {
    var s = D.status, m = D.desk && D.desk.meta, h = '<div><div class="grab"></div>';
    if (!standalone()) h += '<div class="card"><div class="h3">نصب روی صفحهٔ اصلی</div><ol class="small" style="margin:0;padding-right:18px;line-height:2"><li>در سافاری دکمهٔ اشتراک‌گذاری (مربع با فلش) را بزنید.</li><li>«Add to Home Screen» را بزنید.</li><li>از آیکون «فایننس هاب» باز کنید؛ تمام‌صفحه و بدون نوار سافاری.</li></ol></div>';
    h += '<div class="card"><div class="h3">داده‌ها</div><div class="kv" style="margin:0">' +
      '<div><span>میز اقدام</span><b>' + esc(m ? jd(m.asOf) : '—') + '</b></div><div><span>اجرای روزانه</span><b>' + (s ? (s.ok ? '<span class="good">موفق</span>' : '<span class="warn">منتشر نشد</span>') + ' · ' + ago(s.at) : '—') + '</b></div>' +
      '<div><span>بستهٔ بازار</span><b>' + (D.mob ? ago(D.mob.builtAt) : 'هنوز منتشر نشده') + '</b></div><div><span>کدال از رایانه</span><b>' + (D.codal ? ago(D.codal.at) : '—') + '</b></div></div>' +
      '<button class="btn" id="rf">تازه‌سازی</button></div>';
    h += '<div class="card"><div class="h3">رمز داده‌ها</div><p class="small muted" style="margin:0">رمز فقط روی همین گوشی نگه داشته می‌شود. اگر رمز را در GitHub عوض کردید، اینجا دوباره وارد کنید.</p><button class="btn ghost" id="fg">قفل کردن و ورود دوباره</button></div>';
    h += '<a class="btn ghost" href="../app.html">باز کردن هاب کامل</a><p class="note" style="text-align:center">نسخهٔ ' + fa(VERSION) + '</p></div>';
    sheet.innerHTML = h; sheet.hidden = false;
    sheet.onclick = function (e) { if (e.target === sheet) closeSheet(); };
    $('#rf', sheet).onclick = function () { closeSheet(); refresh(); };
    $('#fg', sheet).onclick = function () { closeSheet(); Seal && Seal.forget().then(function () { D = { desk: null, status: null, mob: null, codal: null, at: 0, err: {} }; lockPage(); }); };
  }
  function closeSheet() { sheet.hidden = true; sheet.innerHTML = ''; }
  $('#more').onclick = openSheet;
  back.onclick = function () { if (history.length > 1) history.back(); else location.hash = '#/'; };

  /* ---------- router ---------- */
  function parse() { var h = location.hash.replace(/^#/, '') || '/', i = h.indexOf('?'), p = i >= 0 ? h.slice(0, i) : h, q = {};
    if (i >= 0) h.slice(i + 1).split('&').forEach(function (kv) { var a = kv.split('='); if (a[0]) q[decodeURIComponent(a[0])] = decodeURIComponent(a[1] || ''); }); return { p: p, q: q }; }
  var TITLES = { '/': 'امروز', '/desk': 'میز اقدام', '/search': 'جست‌وجو', '/record': 'سابقهٔ قاعده‌ها' };
  function route() {
    if (locked) return; var r = parse(), sm = /^\/s\/(.+)$/.exec(r.p), tab = sm ? '' : r.p === '/' ? 'home' : r.p.slice(1);
    tabs.querySelectorAll('a').forEach(function (a) { a.classList.toggle('on', a.dataset.tab === tab); });
    back.hidden = !sm; title.textContent = sm ? decodeURIComponent(sm[1]) : TITLES[r.p] || 'فایننس هاب';
    if (!D.at) view.innerHTML = '<div class="boot"><div class="spin"></div></div>';
    load().then(function () {
      if (locked) return; var h;
      try {
        if (sm) h = symbol(decodeURIComponent(sm[1])); else if (r.p === '/desk') h = desk(r.q); else if (r.p === '/search') h = search(r.q); else if (r.p === '/record') h = record(r.q); else h = home();
      } catch (e) { h = '<div class="card"><div class="h3">نمایش ممکن نشد</div><p class="small">' + esc(e.message) + '</p></div>'; }
      view.innerHTML = '<div class="fade">' + h + '</div>';
      if (r.p === '/desk') deskWire(); if (r.p === '/search') searchWire(); if (sm) { var c = $('#codal'); if (c) c.dataset.sym = decodeURIComponent(sm[1]); wireCodal(); }
      if (r.q.m) { var el = document.getElementById('m-' + r.q.m); if (el) el.scrollIntoView({ block: 'start' }); } else if (!r.q.keep) window.scrollTo(0, 0);
    }, function (e) { view.innerHTML = '<div class="card"><div class="h3">داده نرسید</div><p class="small">' + esc(e.message || e) + '</p><button class="btn" onclick="location.reload()">دوباره</button></div>'; });
  }
  function refresh() { D.at = 0; route(); }
  window.addEventListener('hashchange', route);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && D.at && Date.now() - D.at > 5 * 6e4 && !locked) refresh(); });

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
  route();
})();
