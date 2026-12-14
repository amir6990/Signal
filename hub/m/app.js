/* Finance Hub · iPhone web app (installed from Safari: Share → Add to Home Screen).
 *
 * Reads the same published files as the desktop hub and the Telegram bot, from ../data/ on the hub's own site:
 *   actiondesk.json   the Action desk (validated rules only, walk-forward and after cost): items, models, noSig, log
 *   desk-status.json  today's desk job: published, or why not (the previous desk stays)
 *   mobile.json       light market pack for the phone (scripts/mobile/pack.mjs): index, prices, names, dollar/gold/coin
 *   codal.json        optional: Codal letters published by the desktop app (store hub.codal.v1)
 * Nothing here invents a signal: a symbol shows a recommendation only if the desk lists it, and otherwise the desk's reason.
 */
(function () {
  'use strict';
  var BASE = new URL('../data/', location.href).href;
  var VERSION = '8';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var view = $('#view'), title = $('#title'), back = $('#back'), tabs = $('#tabs'), sheet = $('#sheet');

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
  function rng(lo, hi) { return '<bdi class="num">' + num(lo) + '</bdi> تا <bdi class="num">' + num(hi) + '</bdi>'; }   // each number isolated, the words stay right-to-left
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function tone(v) { return typeof v === 'number' && isFinite(v) ? (v > 0 ? 'good' : v < 0 ? 'crit' : 'muted') : 'muted'; }
  var KIND = { buy: 'خرید', bq: 'صف خرید', sq: 'صف فروش', alloc: 'سبد', ta: 'تکنیکال', cmb: 'ترکیبی' };

  /* ---------- when the desk's "next session" is, as a real date, and whether it has passed ----------
   * The desk is built from data through meta.asOf and its buy rules enter at the close of the next trading session.
   * That session is the first trading day after asOf in the market calendar (mobile.json cal); when the calendar
   * doesn't reach it yet, it is the next Saturday to Wednesday (holidays unknown, so it is marked as an estimate).
   * The Tehran market closes at 12:30, so after that on the entry day the entry has passed. */
  var DAYF = (function () { try { return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }); } catch (e) { return null; } })();
  function ymdNum(s) { var m = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(String(s || '')); return m ? +(m[1] + m[2] + m[3]) : 0; }
  function ymdDate(n) { n = String(n); return new Date(Date.UTC(+n.slice(0, 4), +n.slice(4, 6) - 1, +n.slice(6, 8), 12)); }
  function dayName(n) { return n ? (DAYF ? DAYF.format(ymdDate(n)) : jd(n)) : ''; }
  function tehranNow() {
    try { var p = {}; new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; }); return { day: +(p.year + p.month + p.day), min: (+p.hour % 24) * 60 + +p.minute };
    } catch (e) { var d = new Date(Date.now() + 3.5 * 36e5); return { day: +(d.toISOString().slice(0, 10).replace(/-/g, '')), min: d.getUTCHours() * 60 + d.getUTCMinutes() }; }
  }
  function timing() {
    var m = D.desk && D.desk.meta, from = ymdNum(m && m.asOf); if (!from) return null;
    var cal = (D.mob && D.mob.cal || []).filter(function (x) { return x > from; }).sort(), day = cal[0] || 0, est = false;
    if (!day) { var d = ymdDate(from); do { d = new Date(d.getTime() + 864e5); } while ([4, 5].indexOf(d.getUTCDay()) >= 0); day = +d.toISOString().slice(0, 10).replace(/-/g, ''); est = true; }
    var now = tehranNow(), passed = day < now.day || (day === now.day && now.min >= 12 * 60 + 30);
    return { from: from, day: day, est: est, label: dayName(day), passed: passed, today: day === now.day };
  }
  /* the desk's own wording says "the next session"; put the real day in its place */
  function when(s) {
    var t = timing(); s = String(s == null ? '' : s); if (!t || !s) return s;
    var L = t.label + (t.est ? ' (اگر تعطیل نباشد)' : '');
    return s.replace(/پایانی\s+جلسه\S*\s+بعد/g, 'قیمت پایانی ' + L).replace(/جلسه\S*\s+بعد/g, L).replace(/جلسه\S*\s+پس\s+از\s+\S+/g, 'جلسهٔ ' + L);
  }
  function deskDayLine() {
    var t = timing(); if (!t) return '';
    return 'داده تا ' + dayName(t.from) + ' · ورود با قیمت پایانی ' + t.label + (t.est ? ' (اگر تعطیل نباشد)' : '');
  }

  /* the trading sessions after a day: the market calendar first, then Saturday to Wednesday as an estimate */
  function sessionsAfter(from, n) {
    var cal = (D.mob && D.mob.cal || []).filter(function (x) { return x > from; }).sort(), out = [], k;
    for (k = 0; k < cal.length && out.length < n; k++) out.push({ d: cal[k], est: false });
    var d = ymdDate(out.length ? out[out.length - 1].d : from);
    while (out.length < n) { d = new Date(d.getTime() + 864e5); if ([4, 5].indexOf(d.getUTCDay()) < 0) out.push({ d: +d.toISOString().slice(0, 10).replace(/-/g, ''), est: true }); }
    return out;
  }
  function dayLbl(x) { return x ? dayName(x.d) + (x.est ? ' (اگر تعطیل نباشد)' : '') : ''; }
  function snap() { return D.mob && D.mob.snap || {}; }
  /* a price taken while the market was open, when the session is already over: not the close */
  function oldLive(date) { var n = tehranNow(); return date < n.day || n.min >= 12 * 60 + 30; }

  /* ---------- the entry day, checked with its own prices ----------
   * The buy rule enters at the entry day's close only if the share is not in a full buy queue that day.
   * A full buy queue = one price all day (high == low) at the upper daily limit, the research's own test (scripts/desk/queue.py).
   * The limit is read from the desk's entry band (close x (1 +- limit)). A snapshot taken during the session is only
   * "so far": it says what was seen at that hour, never the close. */
  function entryCheck(i) {
    var t = timing(); if (!t || i.kind !== 'buy' || !i.entry) return null;
    var H = i.horizon || 10, rows = D.mob && D.mob.ent && D.mob.ent[i.sym] || [], r = null, last = null, k, sn = snap();
    for (k = 0; k < rows.length; k++) { if (rows[k][0] === t.day) r = rows[k]; if (rows[k][0] >= t.day && !rows[k][5]) last = rows[k]; }
    var c = { day: t.day, label: t.label, exit: sessionsAfter(t.day, H)[H - 1], H: H, time: sn.time || '' };
    if (!r) { c.st = !t.passed ? 'wait' : sn.date && sn.date >= t.day ? 'notraded' : 'nodata'; return c; }
    var hi = r[1], lo = r[2], yc = r[3], lim = yc > 0 ? i.entry.hi / yc - 1 : 0.03;
    var lock = hi > 0 && hi === lo && yc > 0 && hi / yc - 1 >= lim - 0.003;
    c.live = !!r[5]; c.hi = hi;
    if (c.live) c.st = lock ? 'lockLive' : 'tradeLive';
    else if (lock) c.st = 'locked';
    else { c.st = 'entered'; c.px = r[4]; if (last && last[0] > t.day && last[4] > 0 && c.px > 0) { c.ret = last[4] / c.px - 1; c.retDay = last[0]; } }
    return c;
  }
  var ENTRY = {   // [short label, badge class, group]
    wait: ['هنوز وقت ورود است', 'buy', 'na'], nodata: ['دادهٔ روز ورود نرسیده', 'old', 'na'], notraded: ['معامله نداشت', '', 'na'],
    lockLive: ['در صف خرید بود', '', 'out'], tradeLive: ['معامله می‌شد', 'buy', 'in'], locked: ['صف خرید ماند؛ ورود نشد', '', 'out'], entered: ['ورود انجام شد', 'buy', 'in'] };
  function entryLong(c) {
    if (!c) return '';
    var L = esc(c.label), T = c.time ? 'تا ساعت <bdi class="num">' + fa(c.time) + '</bdi> ' + L + ' (آخرین دادهٔ رسیده)' : L;
    switch (c.st) {
      case 'wait': return 'ورود با قیمت پایانی ' + L + ' است، فقط اگر تا پایان بازار صف خرید نشود.';
      case 'nodata': return 'دادهٔ ' + L + ' هنوز نرسیده است؛ هنوز نمی‌دانم این سهم صف خرید شد یا نه.';
      case 'notraded': return (c.time ? 'تا ساعت <bdi class="num">' + fa(c.time) + '</bdi> ' : '') + 'این سهم ' + L + ' معامله‌ای نداشت (شاید نمادش بسته بود)، پس ورودی انجام نشده است.';
      case 'lockLive': return T + ' این سهم یک‌قیمتی در سقف مجاز (<bdi class="num">' + num(c.hi) + '</bdi>) بود، یعنی صف خرید. اگر تا پایان بازار همین‌طور مانده باشد، طبق قاعده ورود انجام نشده است. قیمت پایانی این روز هنوز نرسیده.';
      case 'tradeLive': return T + ' این سهم صف خرید نبود و معامله می‌شد، پس ورود ممکن بوده است. قیمت پایانی این روز هنوز نرسیده، پس قیمت ورود و نتیجه هنوز معلوم نیست.';
      case 'locked': return 'این سهم ' + L + ' تا پایان بازار صف خرید ماند؛ طبق قاعده ورود انجام نشده است.';
      case 'entered': return 'ورود با قیمت پایانی ' + L + ': <bdi class="num">' + num(c.px) + '</bdi>.' + (typeof c.ret === 'number' ? ' تا پایان ' + esc(dayName(c.retDay)) + ' بازده پیش از هزینه: <bdi class="num ' + tone(c.ret) + '">' + pct(c.ret, 1, true) + '</bdi>.' : ' هنوز جلسه‌ای پس از ورود ثبت نشده است.');
    }
    return '';
  }
  /* sell-queue warning for a buy: the desk's calibrated sell-queue model (QW_dn, 5 sessions). The desk lists a symbol
   * only when it crosses the model's tested warning level; a buy without that warning is below it. */
  function sqOf(sym) { var a = items(); for (var k = 0; k < a.length; k++) if (a[k].sym === sym && a[k].kind === 'sq') return a[k]; return null; }
  function sqWindow() { var t = timing(); if (!t) return null; var e = sessionsAfter(t.from, 5)[4], n = tehranNow(); return { end: e, open: n.day < e.d || (n.day === e.d && n.min < 12 * 60 + 30) }; }
  function sqText(sym) {
    var s = sqOf(sym), w = sqWindow(), till = w ? ' تا ' + esc(dayName(w.end.d)) : '';
    if (!s) return { hot: false, html: 'احتمال صف فروش' + till + ' زیر آستانهٔ هشدار است.' };
    return { hot: true, p: s.prob, html: '<b class="crit">احتمال صف فروش در ۵ جلسه <bdi class="num">' + pct(s.prob, 0) + '</bdi></b>' + (typeof s.prob1 === 'number' ? '، در جلسهٔ اول <bdi class="num">' + pct(s.prob1, 0) + '</bdi>' : '') + (till ? '؛' + till : '') +
      '؛ بالای آستانهٔ هشدار. اگر این سهم را دارید، ممکن است چند جلسه نتوانید بفروشید. خروج زودتر از موعد در آزمون سنجیده نشده است؛ تصمیمش با شماست.' };
  }
  function riskLine() {
    var b = items().filter(function (i) { return i.kind === 'buy'; })[0], mo = b && D.desk.models && D.desk.models[b.model], e = mo && mo.eras && mo.eras.y1400;
    return '<p class="note">این فهرست سود را تضمین نمی‌کند' + (e ? '؛ از ۱۴۰۰، <bdi class="num">' + pct(1 - e.hit, 0) + '</bdi> معامله‌های این قاعده زیان داده‌اند' : '') + '.</p>';
  }
  function tiles(prevMode) {
    var it = items(), nb = it.filter(function (i) { return i.kind === 'buy'; }).length, ns = it.filter(function (i) { return i.list === 'strict' && i.kind !== 'alloc'; }).length, nn = (D.desk && D.desk.noSig || []).length;
    return '<div class="hero"><a href="' + (prevMode ? '#/prev' : '#/desk?l=buy') + '"><b>' + fa(nb) + '</b><span>معاملهٔ خرید</span></a><a href="#/desk?l=strict"><b>' + fa(ns) + '</b><span>هشدار صف</span></a><a href="#/nosig"><b>' + fa(nn) + '</b><span>بدون سیگنال</span></a></div>';
  }

  /* ---------- data ---------- */
  var D = { desk: null, status: null, mob: null, codal: null, ta: null, at: 0, err: {} };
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
      one('codal.json', function (j) { D.codal = j && j.stores && j.stores['hub.codal.v1'] || null; }),
      one('symta.json', function (j) { D.ta = j && j.stores && j.stores['hub.symta.v1'] || null; }),
      one('tarank.json', function (j) { D.rank = j && j.stores && j.stores['hub.tarank.v1'] || null; }),
      one('marketdash.json', function (j) { D.md = j || null; })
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
    return '<svg class="chart" style="height:120px" viewBox="0 0 ' + W + ' ' + H + '" direction="ltr"><line x1="4" x2="' + (W - 4) + '" y1="' + y(1) + '" y2="' + y(1) + '" stroke="var(--line)" stroke-dasharray="3 3"/>' +
      '<path d="' + d + '" fill="none" stroke="var(--accent2)" stroke-width="1.8"/><text x="4" y="' + (H - 4) + '">' + fa(eq[0][0]) + '</text><text x="' + (W - 4) + '" y="' + (H - 4) + '" text-anchor="end">' + fa(eq[eq.length - 1][0]) + ' · ×' + num(v[v.length - 1], 2) + '</text></svg>';
  }

  /* ---------- pieces ---------- */
  function failWhy(s) {   // the job's own Persian reason, without the repeated "not published" and the raw Gregorian date
    return String(s && (s.fa || s.why) || '').replace(/^میز اقدام امروز منتشر نشد:\s*/, '').replace(/میز قبلی \(\d{4}-\d{2}-\d{2}\) سر جایش است\.?/, '').trim();
  }
  function builtAt() {   // when the last valid desk was built, Tehran time
    var ts = D.desk && D.desk.meta && D.desk.meta.asOfTs; if (!ts) return '';
    try { return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ts)); } catch (e) { return ''; }
  }
  function statusBanner() {
    var s = D.status, t = timing();
    if (!D.desk) return '<div class="banner"><i class="dot"></i><div><b>میز اقدام در دسترس نیست</b>' + esc(D.err['actiondesk.json'] || 'فایل میز هنوز منتشر نشده است.') + '</div></div>';
    var fail = s && !s.ok ? '<div class="small muted">آخرین اجرای روزانه منتشر نشد' + (failWhy(s) ? ': ' + esc(failWhy(s)) : '') + ' (' + ago(s.at) + ')</div>' : '';
    if (t && t.passed) return '';   // nothing invalid is shown, only when the data was last updated
    if (s && !s.ok) return '<div class="banner"><i class="dot"></i><div><b>فهرست تازه منتشر نشد؛ فهرست قبلی هنوز معتبر است</b>' + esc(deskDayLine()) + fail + '</div></div>';
    return '<div class="banner ok"><i class="dot"></i><div><b>' + (t && t.today ? 'فهرست امروز' : 'فهرست جلسهٔ ' + esc(t ? t.label : '')) + '</b>' + esc(deskDayLine()) + (s ? '<div class="small muted">آخرین اجرا: ' + ago(s.at) + '</div>' : '') + '</div></div>';
  }
  function marketStrip() {
    var M = D.mob; if (!M) return '';
    var t = [];
    if (M.idx && M.idx.last) t.push({ fa: 'شاخص کل', last: M.idx.last, chg: M.idx.chg, c: (M.idx.c || []).slice(-40), unit: '' });
    (M.mkt || []).forEach(function (m) { t.push({ fa: m.fa, last: m.last, chg: m.chg, c: (m.c || []).slice(-40), unit: m.unit }); });
    if (!t.length) return '';
    return '<div class="strip">' + t.map(function (k) {
      return '<div class="tile"><div class="l">' + esc(k.fa) + '</div><div class="v"><bdi class="num">' + (k.last >= 1e8 ? big(k.last) : num(k.last)) + '</bdi></div><div class="c ' + tone(k.chg) + '"><bdi class="num">' + pct(k.chg, 2, true) + '</bdi></div>' + spark(k.c, 120, 34) + '</div>';
    }).join('') + '</div>';
  }
  /* One row per desk item. Every figure here is the symbol's own (its entry range, its last price, its probability);
   * the rule's historical average is shared by every row of that rule, so it is shown once above the list, not per row. */
  function row(i) {
    var q = quote(i.sym), sub, hot = i.kind === 'buy' && sqOf(i.sym);
    if ((i.kind === 'buy' || i.kind === 'ta' || i.kind === 'cmb') && i.entry) sub = 'ورود ' + rng(i.entry.lo, i.entry.hi) + ' · فروش ' + fa(i.horizon || '') + ' جلسه بعد';
    else if (i.kind === 'alloc') sub = esc(i.name || '');
    else sub = esc(nameOf(i.sym) || when(i.actFa) || '');
    var right = '';
    if (i.kind === 'buy' || i.kind === 'ta' || i.kind === 'cmb') { if (q) right = '<b><bdi class="num">' + num(q.last) + '</bdi></b><span class="' + tone(q.chg) + '"><bdi class="num">' + pct(q.chg, 1, true) + '</bdi></span>'; }
    else if (typeof i.prob === 'number') right = '<b><bdi class="num">' + pct(i.prob, 0) + '</bdi></b><span>احتمال در ' + fa(i.horizon || '') + ' جلسه</span>';
    return '<a class="row" href="#/s/' + encodeURIComponent(i.sym) + '"><span class="rank">' + fa(i.rank || '·') + '</span><span class="m"><span class="t"><bdi>' + esc(i.sym) +
      '</bdi> <span class="badge ' + i.kind + '">' + KIND[i.kind] + '</span>' + (i.inModels ? '<span class="badge buy">در فهرست مدل‌ها</span>' : '') + (hot ? '<span class="badge sq">خطر صف فروش</span>' : '') + '</span><span class="s">' + sub + '</span></span><span class="e">' + right + '</span></a>';
  }
  /* the buy rule's shared history, said once and labelled as the rule's average, not a forecast for each symbol */
  function ruleNote(arr) {
    var b = arr.filter(function (i) { return i.kind === 'buy' && i.exp; })[0]; if (!b) return '';
    var mo = D.desk && D.desk.models && D.desk.models[b.model], e = mo && mo.eras && mo.eras.y1400, t = timing();
    return '<div class="rule">همهٔ این معامله‌ها از یک قاعده‌اند. میانگین تاریخی خالص قاعده <b><bdi class="num">' + pct(b.exp.m, 1, true) + '</bdi></b> در ' + fa(b.horizon) + ' جلسه است' +
      (e ? ' و از ۱۴۰۰ در <bdi class="num">' + pct(e.hit, 0) + '</bdi> موارد سود داده' : '') + '؛ این عدد پیش‌بینی هر سهم نیست.' +
      (t ? (t.passed ? '<br>ورود قیمت پایانی <b>' + esc(t.label) + '</b> بود، فقط برای سهمی که آن روز صف خرید نشد.' : '<br>ورود: قیمت پایانی <b>' + esc(t.label) + '</b>' + (t.est ? ' (اگر تعطیل نباشد)' : '') + '، فقط اگر تا پایان آن روز صف خرید نشود.') : '') + '</div>';
  }
  function list(arr, empty) { return arr.length ? '<div class="list">' + arr.map(row).join('') + '</div>' : '<div class="card empty">' + esc(empty) + '</div>'; }
  function allocCard(a) {
    if (!a) return '';
    return '<div class="card" id="alloc"><div class="h3">' + esc(a.sym) + ' <span class="badge alloc">معیار مقایسه</span></div>' +
      '<p class="small" style="margin:4px 0 0;line-height:1.9">یعنی پول را سه قسمت مساوی کنید: یک‌سوم در صندوق شاخصی بورس، یک‌سوم در طلای ۱۸ عیار و یک‌سوم در دلار آزاد. هر ۲۰ جلسهٔ بورس (حدود یک ماه) دوباره هر قسمت را به یک‌سوم برگردانید. این پیشنهاد معامله نیست؛ خط پایه‌ای است که قاعده‌های خرید باید از آن بهتر باشند.</p>' +
      '<div class="kv" style="margin-top:10px">' + (a.weights || []).map(function (w) { return '<div><span>' + esc(w[0]) + '</span><b><bdi class="num">' + pct(w[1], 0) + '</bdi></b></div>'; }).join('') +
      (a.exp ? '<div><span>میانگین تاریخی ' + fa(a.horizon) + ' جلسه</span><b class="' + tone(a.exp.m) + '"><bdi class="num">' + pct(a.exp.m, 1, true) + '</bdi></b></div>' : '') + '</div>' +
      '<div class="small">' + esc(when(a.when)) + '</div><a class="btn ghost" href="#/s/' + encodeURIComponent(a.sym) + '">جزئیات و ریسک‌ها</a></div>';
  }

  /* ---------- pages ---------- */
  /* the next session on which an order can still be carried out: today before the close, else the next trading day */
  function actDay() { var n = tehranNow(), wd = ymdDate(n.day).getUTCDay(); return (n.min < 12 * 60 + 30 && [4, 5].indexOf(wd) < 0) ? n.day : sessionsAfter(n.day, 1)[0].d; }
  /* home = executable orders only: valid buys for the next session, sells due, and sell-queue warnings on positions
   * the list may have opened. Nothing informational; with no valid order it says only that. */
  function homeModels() {
    var it = items(), buy = it.filter(function (i) { return i.kind === 'buy'; }).sort(byRank), t = timing(), old = t && t.passed, h = '', ad = actDay(), w = sqWindow();
    if (t && !old && buy.length) {
      var hz = buy[0].horizon || 10, out = sessionsAfter(t.day, hz)[hz - 1], tm = sessionsAfter(tehranNow().day, 1)[0].d;
      var whenW = t.today ? 'امروز' : (t.day === tm ? 'فردا' : ''), dayW = dayName(t.day);
      h += '<div class="sec"><span>' + (whenW ? 'خرید ' + whenW + ' · ' : 'دستور خرید · ') + esc(dayW) + '</span><a href="#/desk?l=buy">همه (' + fa(buy.length) + ')</a></div>' +
        '<div class="rule">این سهم‌ها را <b>' + (whenW ? whenW + '، ' : '') + esc(dayW) + '</b> بخرید: در طول جلسه و بهتر است نزدیک پایان بازار، با قیمتی داخل بازهٔ «ورود» هر سهم. سهمی را که صف خرید شده نخرید.' +
        '<br>فروش: ' + fa(hz) + ' جلسه بعد از خرید' + (out ? '، حدود <b>' + esc(dayName(out.d)) + '</b>' : '') + '.</div>' + list(buy.slice(0, 8), '');
    }
    if (t && old) {
      var held = buy.map(function (i) { return { i: i, c: entryCheck(i) }; }).filter(function (x) { return x.c && (x.c.st === 'entered' || x.c.st === 'tradeLive'); });
      var sell = held.filter(function (x) { return x.c.exit && x.c.exit.d === ad; });
      var warn = w && w.open ? held.filter(function (x) { return sqOf(x.i.sym); }) : [];
      if (sell.length) h += '<div class="sec"><span>دستور فروش · ' + esc(dayName(ad)) + '</span></div><div class="rule">اگر این سهم‌ها را با فهرست ' + esc(t.label) + ' خریده‌اید، با قیمت پایانی ' + esc(dayName(ad)) + ' بفروشید.</div>' + list(sell.map(function (x) { return x.i; }), '');
      if (warn.length) h += '<div class="sec"><span>هشدار صف فروش تا ' + esc(dayName(w.end.d)) + '</span></div><div class="rule">اگر این سهم‌ها را با فهرست ' + esc(t.label) + ' خریده‌اید، احتمال صف فروش بالای آستانهٔ هشدار است و ممکن است چند جلسه نتوانید بفروشید.</div>' + list(warn.map(function (x) { return sqOf(x.i.sym); }), '');
    }
    var B = basis('models', 'فقط مدل‌ها', 'مدل یادگیری ماشین احتمال صف خرید هر سهم در ۵ جلسهٔ آینده را برآورد می‌کند؛ سهم‌های با احتمال ۲۰٪ یا بیشتر. تحلیل تکنیکال در آن نیست.', 'ورودی مدل (درخت‌های تقویتی): قیمت، سقف و کف روزانه، ارزش معاملات، صف‌های خرید و فروش گذشته و وضع کل بازار. ابزارهایی مثل ایچیموکو و زیگزاگ در آن نیستند. ترتیب فهرست: اول احتمال ۳۰٪ یا بیشتر، بعد امتیاز میز اقدام (بازده تاریخی خالص قاعده، پایداری سالانه، احتمال اجرا و ریسک زیان).');
    if (!h) return B + '<div class="card empty">الان دستور اجرایی معتبری نیست.</div>';
    return B + h + riskLine();
  }
  /* the three home tabs (Amir, 2026-12-14): models only, technical analysis only, the two combined; each says what it is built on and
   * shows its own record, measured the same way (scripts/mobile/tarank.py: after 1.25% cost, the desk's entry and queue rules) */
  var homeState = { v: 'models' };
  var TABS3 = [['models', 'مدل‌ها'], ['ta', 'تحلیل تکنیکال'], ['cmb', 'ترکیبی']];
  function home(q) {
    if (q && q.v && /^(models|ta|cmb)$/.test(q.v)) homeState.v = q.v;
    var v = homeState.v;
    return marketStrip() + '<div class="seg seg3">' + TABS3.map(function (b) { return '<button class="' + (v === b[0] ? 'on' : '') + '" data-v="' + b[0] + '">' + b[1] + '</button>'; }).join('') + '</div>' +
      (v === 'models' ? homeModels() : rankTab(v));
  }
  function homeWire() { view.querySelectorAll('.seg3 [data-v]').forEach(function (b) { b.onclick = function () { homeState.v = b.dataset.v; history.replaceState(null, '', '#/?v=' + b.dataset.v + '&keep=1'); route(); }; }); }
  function verdict(E) { var x = E && E.vs_market && E.vs_market.y1400; return !!(x && x.avg > 0 && x.t_nonoverlap >= 2); }
  function cell(v, k) { return '<td><bdi class="num' + (k === 'r' ? ' ' + tone(v) : '') + '">' + (typeof v === 'number' && isFinite(v) ? pct(v, k === 'p' ? 0 : 1, k !== 'p') : '—') + '</bdi></td>'; }
  function basis(key, name, short, how) {
    var R = D.rank && D.rank.eval, E = R && R[key], a = E && E.y1400, m = E && E.m12, va = E && E.vs_market && E.vs_market.y1400, vm = E && E.vs_market && E.vs_market.m12;
    var h = '<div class="card basis"><div class="h3">پایه: ' + esc(name) + '</div><p class="small">' + esc(short) + '</p>';
    if (a) {
      h += '<table class="rec"><tr><th></th><th>از ۱۴۰۰</th><th>۱۲ ماه اخیر</th></tr>' +
        '<tr><th>میانگین خالص هر معامله</th>' + cell(a.avg, 'r') + cell(m && m.avg, 'r') + '</tr>' +
        '<tr><th>معامله‌های سودده</th>' + cell(a.hit, 'p') + cell(m && m.hit, 'p') + '</tr>' +
        '<tr><th>مرز ۱۰٪ بدترین معامله‌ها</th>' + cell(a.p10, 'n') + cell(m && m.p10, 'n') + '</tr>' +
        '<tr><th>جلوتر از کل بازار در همان روزها</th>' + cell(va && va.avg, 'r') + cell(vm && vm.avg, 'r') + '</tr></table>';
      h += key === 'models' ? '' : verdict(E) ? '<p class="small good">نتیجهٔ آزمون: بهتر از کل بازار بود.</p>' : '<p class="small crit"><b>نتیجهٔ آزمون: بهتر از کل بازار نبود.</b> این فهرست آزمون را رد کرده و دستور معتبر نیست.</p>';
    } else if (key !== 'models') h += '<p class="small">سابقهٔ آزمون این فهرست هنوز منتشر نشده است.</p>';
    if (key === 'models') h += gateBlock();
    return h + '<details><summary>روش و آزمون</summary><p class="small">' + esc(how) + '</p><p class="small">آزمون رو‌به‌جلو روی دادهٔ گذشته: هر روز فقط با دانستهٔ همان روز؛ خرید با قیمت پایانی روز اجرا اگر صف خرید نبود، فروش ۱۰ جلسه بعد (اگر صف فروش بود، اولین روز بعد از آن)، پس از هزینهٔ ۱٫۲۵٪. «کل بازار» همین معامله روی همهٔ سهم‌های نقدشونده است.</p></details></div>';
  }
  function gateBlock() {   // shadow test of the "don't buy in a falling market" rule; it does not change the desk list
    var R = D.rank, G = R && R.gate; if (!G || !G.eval) return '';
    var fresh = D.desk && D.desk.meta && String(R.asOf) === String(D.desk.meta.asOf || '').replace(/-/g, '');
    var st = !fresh ? 'وضع جلسهٔ بعد هنوز ساخته نشده است.' : G.open
      ? 'جلسهٔ بعد: <b class="good">باز</b>؛ این قاعده هم خرید می‌کرد.'
      : 'جلسهٔ بعد: <b class="crit">بسته</b>؛ این قاعده خرید نمی‌کرد و نقد می‌ماند.';
    if (fresh) st += ' بازار در ۵ جلسهٔ اخیر <bdi class="num">' + pct(G.m5, 1, true) + '</bdi> و در ۲۰ جلسه <bdi class="num">' + pct(G.m20, 1, true) + '</bdi>.';
    function tab(e, title) {
      if (!e) return '';
      return '<tr><th colspan="3" class="era">' + title + '</th></tr>' +
        '<tr><th>روزهایی که خرید مجاز بود</th>' + cell(e.open, 'p') + '<td><bdi class="num">' + pct(1, 0) + '</bdi></td></tr>' +
        '<tr><th>میانگین خالص هر معامله</th>' + cell(e.trade_open, 'r') + cell(e.trade_all, 'r') + '</tr>' +
        '<tr><th>میانگین هر روز در دوره‌های افت بازار</th>' + cell(e.down_gate, 'r') + cell(e.down_all, 'r') + '</tr>' +
        '<tr><th>مرز ۱۰٪ بدترین روزها</th>' + cell(e.p10_gate, 'n') + cell(e.p10_all, 'n') + '</tr>';
    }
    var E = G.eval, live = E.live;
    return '<details class="gate"><summary>قاعدهٔ «در بازار نزولی نخر» · در حال آزمون</summary>' +
      '<p class="small">این قاعده فهرست خرید را تغییر نمی‌دهد و فقط کنار آن آزموده می‌شود. قاعده: فقط وقتی خرید شود که میانگین هم‌وزن سهم‌های نقدشونده در ۵ و ۲۰ جلسهٔ اخیر بالا رفته باشد.</p>' +
      '<p class="small">' + st + '</p>' +
      '<table class="rec"><tr><th></th><th>با قاعده</th><th>بدون قاعده</th></tr>' + tab(E.y1400, 'از ۱۴۰۰') + tab(E.m12, '۱۲ ماه اخیر') + tab(live, 'کارنامهٔ زنده از ۲۴ آذر ۱۴۰۵') + '</table>' +
      (live ? '' : '<p class="small">کارنامهٔ زنده از ۲۴ آذر ۱۴۰۵ شروع می‌شود و اولین نتیجه‌اش حدود ۱۱ جلسه بعد می‌رسد.</p>') +
      '<p class="small">روزهای بسته در آزمون بازدهی صفر حساب شده‌اند. این قاعده از میان سه قاعدهٔ از پیش تعیین‌شده بهترین بود، پس بخشی از نتیجهٔ گذشته‌اش ممکن است شانس باشد. سود را تضمین نمی‌کند.</p></details>';
  }
  var RANKTXT = {
    ta: ['فقط تحلیل تکنیکال', 'امتیاز ایچیموکو، روند زیگزاگ و فاصله تا حمایت و مقاومت؛ ۸ سهم برتر. مدل‌ها در آن نیستند.', 'امتیاز ثابتِ از پیش تعیین‌شده روی قیمت‌های تعدیل‌شده: ایچیموکو (بالا یا پایین ابر، تنکان نسبت به کیجون، رنگ ابر آینده)، جهت آخرین چرخش زیگزاگ (۳ برابر ATR) و فاصله تا مقاومت بالا منهای فاصله تا حمایت پایین. ۸ سهم نقدشونده با بیشترین امتیاز. مدل‌ها در آن نقشی ندارند.'],
    cmb: ['مدل‌ها و تحلیل تکنیکال با هم', 'میانگین رتبهٔ هر سهم در مدل و در تحلیل تکنیکال؛ ۸ سهم برتر.', 'میانگین رتبهٔ هر سهم در احتمال صف خرید مدل و رتبه‌اش در امتیاز تحلیل تکنیکال، میان همهٔ سهم‌های نقدشونده؛ ۸ سهم با بهترین میانگین. این ترکیب پیش از آزمون تعیین شد.']
  };
  function rankTab(v) {
    var R = D.rank, t = timing(), h = basis(v, RANKTXT[v][0], RANKTXT[v][1], RANKTXT[v][2]);
    var fresh = R && D.desk && D.desk.meta && String(R.asOf) === String(D.desk.meta.asOf || '').replace(/-/g, '') && t && !t.passed;
    var arr = fresh ? (R.lists && R.lists[v] || []).map(function (i) { return { kind: v, sym: i.sym, rank: i.rank, entry: i.entry, horizon: i.horizon, inModels: i.inModels }; }) : [];
    if (!arr.length) return h + '<div class="card empty">' + (R ? 'فهرست این زبانه برای جلسهٔ بعد هنوز ساخته نشده است.' : 'فایل این فهرست هنوز منتشر نشده است.') + '</div>';
    var tm = sessionsAfter(tehranNow().day, 1)[0].d, whenW = t.today ? 'امروز' : (t.day === tm ? 'فردا' : '');
    return h + '<div class="sec"><span>' + (whenW ? whenW + ' · ' : '') + esc(dayName(t.day)) + '</span></div>' + list(arr, '') +
      '<p class="note">بازهٔ ورود و موعد فروش همان قاعدهٔ فهرست مدل‌هاست. حد ضرر آزموده نشده است. این فهرست سود را تضمین نمی‌کند.</p>';
  }
  /* the market dashboard lives in market.js (window.HubMarket); the gold, coin and dollar tiles stay on top */
  function market() { var m = marketStrip(); return (m || '') + (window.HubMarket ? window.HubMarket.render(D.md) : '<div class="card empty">دادهٔ بازار نرسیده است.</div>'); }
  function warnPage() {   // buy-queue warnings: information, not an order
    var a = items().filter(function (i) { return i.kind === 'bq'; }).sort(byRank);
    return '<p class="note">احتمال صف خرید در ۵ جلسه. این‌ها اطلاع‌اند، نه دستور خرید.</p>' + list(a, 'هشداری نیست.');
  }
  function byRank(a, b) { return (a.rank || 999) - (b.rank || 999); }
  /* the previous list, kept only to follow what happened: how many entered, how many stayed in a buy queue */
  function prevCount(buy) { var n = { in: 0, out: 0, na: 0 }; buy.forEach(function (i) { var c = entryCheck(i); n[c ? ENTRY[c.st][2] : 'na']++; }); return n; }
  function prevCard(buy) {
    var t = timing(), n = prevCount(buy), sn = snap(), lv = buy.some(function (i) { var c = entryCheck(i); return c && c.live; });
    return '<div class="sec"><span>فهرست قبلی</span></div><a class="card go" href="#/prev"><div class="h3">پیگیری فهرست ' + esc(t.label) + '</div><div class="small muted" style="line-height:1.9">' +
      '<bdi class="num">' + fa(n.in) + '</bdi> سهم معامله ' + (lv ? 'می‌شد' : 'شد') + '، <bdi class="num">' + fa(n.out) + '</bdi> سهم در صف خرید ' + (lv ? 'بود' : 'ماند') + (n.na ? '، <bdi class="num">' + fa(n.na) + '</bdi> سهم معامله‌ای نداشت یا داده‌اش نرسید' : '') +
      (lv && sn.time ? ' (تا ساعت <bdi class="num">' + fa(sn.time) + '</bdi>؛ قیمت پایانی هنوز نرسیده)' : '') + '.</div><div class="small acc" style="margin-top:6px">ورود، بازده تا الان، موعد خروج و خطر صف فروش هر سهم</div></a>';
  }
  var prevState = { f: 'all' };
  function prev(q) {
    if (q.f) prevState.f = q.f;
    var t = timing(), buy = items().filter(function (i) { return i.kind === 'buy'; }).sort(byRank);
    if (!t || !buy.length) return '<div class="card empty">فهرست قبلی‌ای برای پیگیری نیست.</div>';
    var n = prevCount(buy), F = prevState.f, sn = snap();
    var h = '<p class="note">فهرستی که با دادهٔ ' + esc(dayName(t.from)) + ' ساخته شد و ورودش قیمت پایانی ' + esc(t.label) + ' بود. این صفحه فقط برای پیگیری است، نه اقدام تازه.</p>';
    h += tiles(true);
    h += '<div class="chips">' + [['all', 'همه', buy.length], ['in', 'معامله ' + (n.in && buy.some(function (i) { var c = entryCheck(i); return c && c.st === 'tradeLive'; }) ? 'می‌شد' : 'شد'), n.in], ['out', 'صف خرید', n.out], ['na', 'بی‌داده یا بی‌معامله', n.na]].filter(function (c) { return c[0] === 'all' || c[2]; })
      .map(function (c) { return '<button class="chip ' + (F === c[0] ? 'on' : '') + '" data-f="' + c[0] + '">' + c[1] + ' (' + fa(c[2]) + ')</button>'; }).join('') + '</div>';
    h += ruleNote(buy);
    var arr = buy.filter(function (i) { var c = entryCheck(i); return F === 'all' || (c ? ENTRY[c.st][2] : 'na') === F; });
    h += arr.length ? '<div class="list">' + arr.map(prevRow).join('') + '</div>' : '<div class="card empty">موردی نیست.</div>';
    if (sn.time && sn.date === t.day) h += '<p class="note">قیمت‌های ' + esc(t.label) + ' تا ساعت <bdi class="num">' + fa(sn.time) + '</bdi> رسیده‌اند؛ هر وقت قیمت پایانی برسد، این صفحه خودش به‌روز می‌شود.</p>';
    return h;
  }
  function prevRow(i) {
    var c = entryCheck(i), e = ENTRY[c.st], q = quote(i.sym), hot = sqOf(i.sym), sub = '';
    if (c.st === 'entered') sub = 'ورود <bdi class="num">' + num(c.px) + '</bdi>' + (typeof c.ret === 'number' ? ' · تا الان <bdi class="num ' + tone(c.ret) + '">' + pct(c.ret, 1, true) + '</bdi>' : '') + ' · خروج ' + esc(dayName(c.exit.d));
    else if (c.st === 'tradeLive') sub = 'قیمت پایانی هنوز نرسیده · خروج ' + esc(dayName(c.exit.d));
    else if (c.st === 'lockLive') sub = 'تا ساعت <bdi class="num">' + fa(c.time) + '</bdi> یک‌قیمتی در سقف';
    else sub = esc(e[0]);
    return '<a class="row" href="#/s/' + encodeURIComponent(i.sym) + '"><span class="rank">' + fa(i.rank || '·') + '</span><span class="m"><span class="t"><bdi>' + esc(i.sym) + '</bdi> <span class="badge ' + e[1] + '">' + e[0] + '</span>' +
      (hot ? '<span class="badge sq">خطر صف فروش</span>' : '') + '</span><span class="s">' + sub + '</span></span><span class="e">' + (q ? '<b><bdi class="num">' + num(q.last) + '</bdi></b><span class="' + tone(q.chg) + '"><bdi class="num">' + pct(q.chg, 1, true) + '</bdi></span>' : '') + '</span></a>';
  }
  function prevWire() { view.querySelectorAll('[data-f]').forEach(function (b) { b.onclick = function () { prevState.f = b.dataset.f; history.replaceState(null, '', '#/prev?f=' + b.dataset.f); route(); }; }); }
  function nosig() {
    var n = (D.desk && D.desk.noSig || []).slice().sort(function (a, b) { return a.sym < b.sym ? -1 : 1; }), t = timing();
    if (!n.length) return '<div class="card empty">همهٔ نمادها در فهرست بودند.</div>';
    return '<p class="note">نمادهایی که با دادهٔ ' + esc(t ? dayName(t.from) : '') + ' هیچ قاعدهٔ آزموده‌شده‌ای برایشان فعال نبود، با دلیل هر کدام.</p><div class="list">' + n.map(function (r) {
      var q = quote(r.sym);
      return '<a class="row" href="#/s/' + encodeURIComponent(r.sym) + '"><span class="rank">·</span><span class="m"><span class="t"><bdi>' + esc(r.sym) + '</bdi></span><span class="s">' + esc(r.why) + '</span></span><span class="e">' +
        (q ? '<b><bdi class="num">' + num(q.last) + '</bdi></b><span class="' + tone(q.chg) + '"><bdi class="num">' + pct(q.chg, 1, true) + '</bdi></span>' : '') + '</span></a>';
    }).join('') + '</div>';
  }
  var deskState = { l: 'buy', k: 'all' };
  function desk(q) {
    if (q.l) deskState.l = q.l; if (q.k) deskState.k = q.k;
    var it = items(), L = deskState.l, m = D.desk && D.desk.meta || {}, t = timing(), old = t && t.passed, w = sqWindow();
    var arr = it.filter(function (i) { return i.list === L && i.kind !== 'alloc'; }).sort(byRank);
    var kinds = [];
    if (L === 'strict') arr = arr.filter(function (i) { return i.kind === 'sq'; });
    var h = statusBanner();
    h += '<div class="seg"><button data-l="buy" class="' + (L === 'buy' ? 'on' : '') + '">معامله‌های خرید</button><button data-l="strict" class="' + (L === 'strict' ? 'on' : '') + '">هشدار صف فروش</button></div>';
    if (kinds.length) h += '<div class="chips">' + kinds.map(function (k) { return '<button class="chip ' + (deskState.k === k ? 'on' : '') + '" data-k="' + k + '">' + (k === 'all' ? 'همه' : KIND[k]) + '</button>'; }).join('') + '</div>';
    if (L === 'buy' && old) h += '<div class="card empty">دستور خرید معتبری نیست.</div>';
    else if (L === 'strict' && w && !w.open) h += '<div class="card empty">این هشدارها تا ' + esc(dayName(w.end.d)) + ' بودند و تمام شده‌اند. هشدار تازه با فهرست تازه می‌آید.</div>';
    else {
      if (L === 'buy' && arr.length) h += ruleNote(arr);
      if (L === 'strict' && w) h += '<p class="note">احتمال‌ها برای ۵ جلسه پس از ' + esc(dayName(t.from)) + '، یعنی تا ' + esc(dayLbl(w.end)) + '.</p>';
      h += list(arr, L === 'buy' ? 'هیچ معاملهٔ خرید آزموده‌شده‌ای در این فهرست نیست.' : 'هشداری فعال نیست.');
      if (L === 'buy' && arr.length) h += riskLine();
    }
    h += '<details class="card"><summary class="h3">روش این فهرست</summary><div class="small" style="line-height:1.9">' + esc(when(L === 'buy' ? m.methodBuy || m.method : m.method)) + '</div></details>';
    return h;
  }
  function deskWire() {
    view.querySelectorAll('[data-l]').forEach(function (b) { b.onclick = function () { deskState.l = b.dataset.l; deskState.k = 'all'; route(); }; });
    view.querySelectorAll('[data-k]').forEach(function (b) { b.onclick = function () { deskState.k = b.dataset.k; route(); }; });
  }

  function itemCard(i) {
    var mo = D.desk && D.desk.models && D.desk.models[i.model], h = '<div class="card">';
    var tt = timing(), c = entryCheck(i), past = c && tt.passed;
    if (past) return trackCard(i, c, mo);
    h += '<div class="h3">' + esc(when(i.actFa) || KIND[i.kind]) + ' <span class="badge ' + i.kind + '">' + KIND[i.kind] + '</span>' + (i.rank ? ' <span class="muted small">رتبهٔ ' + fa(i.rank) + ' در فهرست ' + (i.list === 'buy' ? 'خرید' : 'هشدار') + '</span>' : '') + '</div>';
    var kv = [];
    if (i.entry) kv.push(['زمان ورود', esc(when(i.entry.when) || '—'), 'w'], ['بازهٔ ورود', rng(i.entry.lo, i.entry.hi)]);
    if (i.kind === 'buy') { var sqt = sqText(i.sym); kv.push(['خطر صف فروش', sqt.html, 'w']); }
    if (i.kind === 'buy') kv.push(['حد ضرر', i.stop ? '<bdi class="num">' + num(i.stop) + '</bdi>' : 'آزموده نشده؛ خروج زمانی'], ['هدف', i.tgt && i.tgt.length ? i.tgt.map(function (t) { return '<bdi class="num">' + num(t) + '</bdi>'; }).join('، ') : 'خروج پس از ' + fa(i.horizon) + ' جلسه']);
    kv.push(['افق', fa(i.horizon || '—') + ' جلسه']);
    if (typeof i.prob === 'number') kv.push(['احتمال (واسنجی‌شده)', '<bdi class="num">' + pct(i.prob, 0) + '</bdi>' + (typeof i.prob1 === 'number' ? ' · ' + esc(when('جلسهٔ بعد')) + ' <bdi class="num">' + pct(i.prob1, 0) + '</bdi>' : '')]);
    if (i.exp) kv.push(['میانگین تاریخی قاعده (نه پیش‌بینی این سهم)', '<bdi class="num ' + tone(i.exp.m) + '">' + pct(i.exp.m, 1, true) + '</bdi> <span class="muted small">دامنه <bdi class="num">' + pct(i.exp.lo, 0, true) + '</bdi> تا <bdi class="num">' + pct(i.exp.hi, 0, true) + '</bdi></span>', 'w']);
    if (typeof i.rr === 'number') kv.push(['نسبت بازده به ریسک', '<bdi class="num">' + num(i.rr, 2) + '</bdi>']);
    if (typeof i.fill === 'number') kv.push(['احتمال اجرای سفارش', '<bdi class="num">' + pct(i.fill, 0) + '</bdi>']);
    if (typeof i.liq === 'number') kv.push(['ارزش معامله (میانگین)', big(i.liq) + ' ریال']);
    var half = kv.filter(function (k) { return !k[2]; }); if (half.length % 2) half[half.length - 1][2] = 'w';   // no empty half cell
    var ord = function (k) { return k[0] === 'زمان ورود' ? 0 : k[2] === 'w' ? 2 : 1; };   // the entry time on top, pairs together, full-width lines last
    kv = kv.map(function (k, n) { return [k, n]; }).sort(function (a, b) { return ord(a[0]) - ord(b[0]) || a[1] - b[1]; }).map(function (x) { return x[0]; });
    h += '<div class="kv">' + kv.map(function (k) { return '<div class="' + (k[2] || '') + '"><span>' + k[0] + '</span><b>' + k[1] + '</b></div>'; }).join('') + '</div>';
    if (i.weights) h += '<div class="kv">' + i.weights.map(function (w) { return '<div><span>' + esc(w[0]) + '</span><b><bdi class="num">' + pct(w[1], 0) + '</bdi></b></div>'; }).join('') + '</div>' + (i.when ? '<p class="small">' + esc(when(i.when)) + '</p>' : '');
    if (i.why && i.why.length) h += '<div class="h3">چرا</div><ul class="why">' + i.why.map(function (w) { return '<li>' + esc(when(w)) + '</li>'; }).join('') + '</ul>';
    if (c) h += '<div class="h3" style="margin-top:10px">شرط ورود</div><p class="small" style="margin:0">' + entryLong(c) + '</p>';
    else if (i.confirm) h += '<div class="h3" style="margin-top:10px">تأیید</div><p class="small" style="margin:0">' + esc(when(i.confirm)) + '</p>';
    if (i.invalid) h += '<div class="h3" style="margin-top:10px">ابطال</div><p class="small" style="margin:0">' + esc(when(i.invalid)) + '</p>';
    if (i.risks && i.risks.length) h += '<div class="h3" style="margin-top:10px">ریسک‌ها</div><ul class="why">' + i.risks.map(function (w) { return '<li>' + esc(when(w)) + '</li>'; }).join('') + '</ul>';
    h += '<p class="note" style="margin-bottom:0">اعتبارسنجی: ' + esc(i.validation || '—') + (mo ? '<br>قاعده: <a class="acc" href="#/record?m=' + encodeURIComponent(i.model) + '">' + esc(mo.nameFa) + '</a>' : '') + '</p>';
    return h + '</div>';
  }
  /* a buy whose entry day is over: what actually happened that day, then the original proposal folded away */
  function trackCard(i, c, mo) {
    var e = ENTRY[c.st], sq = sqText(i.sym), h = '<div class="card"><div class="h3">پیگیری پیشنهاد ' + esc(c.label) + ' <span class="badge ' + e[1] + '">' + e[0] + '</span></div>';
    h += '<p class="small" style="margin:6px 0 10px;line-height:1.9">' + entryLong(c) + '</p>';
    var kv = [];
    if (c.st === 'entered') kv.push(['قیمت ورود', '<bdi class="num">' + num(c.px) + '</bdi>'], ['بازده تا الان (پیش از هزینه)', typeof c.ret === 'number' ? '<bdi class="num ' + tone(c.ret) + '">' + pct(c.ret, 1, true) + '</bdi>' : '—']);
    if (['entered', 'tradeLive', 'wait', 'nodata'].indexOf(c.st) >= 0) kv.push(['موعد خروج', 'قیمت پایانی ' + esc(dayLbl(c.exit)) + '، ' + fa(c.H) + ' جلسه پس از ورود', 'w']);
    kv.push(['خطر صف فروش', sq.html, 'w']);
    h += '<div class="kv">' + kv.map(function (k) { return '<div class="' + (k[2] || '') + '"><span>' + k[0] + '</span><b>' + k[1] + '</b></div>'; }).join('') + '</div>';
    h += '<details class="orig"><summary class="h3">پیشنهاد اصلی و دلیل‌ها</summary><div class="kv"><div><span>بازهٔ ورود</span><b>' + rng(i.entry.lo, i.entry.hi) + '</b></div><div><span>احتمال صف خرید در ۵ جلسه</span><b><bdi class="num">' + pct(i.prob, 0) + '</bdi></b></div>' +
      (i.exp ? '<div class="w"><span>میانگین تاریخی قاعده (نه پیش‌بینی این سهم)</span><b><bdi class="num ' + tone(i.exp.m) + '">' + pct(i.exp.m, 1, true) + '</bdi> <span class="muted small">دامنه <bdi class="num">' + pct(i.exp.lo, 0, true) + '</bdi> تا <bdi class="num">' + pct(i.exp.hi, 0, true) + '</bdi></span></b></div>' : '') + '</div>';
    if (i.why && i.why.length) h += '<ul class="why">' + i.why.map(function (w) { return '<li>' + esc(when(w)) + '</li>'; }).join('') + '</ul>';
    if (i.risks && i.risks.length) h += '<div class="h3" style="margin-top:10px">ریسک‌ها</div><ul class="why">' + i.risks.map(function (w) { return '<li>' + esc(when(w)) + '</li>'; }).join('') + '</ul>';
    h += '<p class="note" style="margin-bottom:0">اعتبارسنجی: ' + esc(i.validation || '—') + (mo ? '<br>قاعده: <a class="acc" href="#/record?m=' + encodeURIComponent(i.model) + '">' + esc(mo.nameFa) + '</a>' : '') + '</p></details>';
    return h + '</div>';
  }
  function symbol(sym) {
    var its = bySym(sym).sort(function (a, b) { return a.kind === 'buy' ? -1 : b.kind === 'buy' ? 1 : 0; }), q = quote(sym), M = D.mob;
    var alloc = its.length && its[0].kind === 'alloc';
    var h = '';
    if (!alloc) {
      h += '<div class="muted small">' + esc(nameOf(sym)) + (sectorOf(sym) ? ' · ' + esc(sectorOf(sym)) : '') + '</div>';
      var sn = snap(), stale = q && q.live && oldLive(q.date);
      if (q) h += '<div class="px"><b><bdi class="num">' + num(q.last) + '</bdi></b><span class="' + tone(q.chg) + '"><bdi class="num">' + pct(q.chg, 2, true) + '</bdi></span><span class="muted small">' +
        (stale ? 'آخرین قیمت رسیده، ساعت <bdi class="num">' + fa(sn.time || '') + '</bdi> ' + esc(dayName(q.date)) + '؛ پایانی هنوز نرسیده' : q.live ? 'حین بازار · ' + esc(dayName(q.date)) : 'پایانی · ' + esc(dayName(q.date))) + '</span></div>';
      var buy = its.filter(function (i) { return i.entry; })[0], tb = timing();
      h += '<div class="card" style="padding:8px 6px">' + priceChart(M && M.px && M.px[sym], M && M.cal, buy && !(tb && tb.passed) ? buy.entry : null) + '</div>';
      if (q) h += '<div class="kv"><div><span>ارزش معاملات</span><b>' + big(q.val) + '</b></div><div><span>تاریخ داده</span><b>' + jd(q.date) + '</b></div></div>';
    }
    if (its.length) h += its.map(itemCard).join('');
    else h += '<div class="card"><div class="h3">امروز سیگنال معتبری ندارد</div><p class="small" style="margin:0">' + esc(noSigWhy(sym) || 'این نماد در میز امروز نیامده است.') + '</p></div>';
    if (!alloc) h += taHTML(sym);
    if (!alloc) h += '<div class="sec"><span>اطلاعیه‌های کدال</span></div><div class="card" id="codal">' + codalHTML(sym) + '</div>';
    return h;
  }
  /* technical analysis (Hub.symta, data/symta.json): descriptive, collapsed below the orders; the live order book and P/E are desktop-only */
  function taHTML(sym) {
    var TA = window.Hub && window.Hub.symta, T = D.ta && D.ta.by && D.ta.by[sym];
    if (!TA || !T) return '';
    var TONE = { pos: 'good', neg: 'crit' }, svg = TA.flowSVG(T);
    var body = '<p class="note">' + esc(TA.NOTE) + '</p>' + TA.lines(T, {}).map(function (sec) {
      return '<div class="h3">' + esc(sec.h) + '</div>' + (sec.rows.length ? '<div class="kv">' + sec.rows.map(function (r) {
        return '<div><span>' + esc(r[0]) + '</span><b class="' + (TONE[r[2]] || '') + '">' + esc(r[1]) + '</b></div>'; }).join('') + '</div>' : '') +
        (sec.h === 'قدرت خریدار و ورود پول' && svg ? '<div class="ta-chart">' + svg + '</div><p class="note">ورود (سبز) و خروج (قرمز) خالص پول حقیقی در ۲۰ جلسهٔ اخیر، میلیارد ریال</p>' : '') +
        (sec.note ? '<p class="note">' + esc(sec.note) + '</p>' : '');
    }).join('');
    return '<details class="card ta"><summary class="h3">تحلیل تکنیکال</summary>' + body + '</details>';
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
    return (t ? '' : '<div class="sec"><span>نمادهای میز اقدام</span></div>') + '<div class="list">' + hits.map(function (s) {
      var its = bySym(s), q = quote(s), b = its.length ? its.map(function (i) { return '<span class="badge ' + i.kind + '">' + KIND[i.kind] + '</span>'; }).join(' ') : '<span class="badge">بدون سیگنال</span>';
      return '<a class="row" href="#/s/' + encodeURIComponent(s) + '"><span class="rank">' + (its.length ? '●' : '·') + '</span><span class="m"><span class="t"><bdi>' + esc(s) + '</bdi> ' + b + '</span><span class="s">' + esc(nameOf(s) || when(its[0] && its[0].actFa) || noSigWhy(s) || '') + '</span></span>' +
        '<span class="e">' + (q ? '<b><bdi class="num">' + num(q.last) + '</bdi></b><span class="' + tone(q.chg) + '"><bdi class="num">' + pct(q.chg, 1, true) + '</bdi></span>' : '') + '</span></a>';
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
      var m = mods[k]; h += '<div class="card" id="m-' + esc(k) + '"' + (q.m === k ? ' style="border-color:var(--fill)"' : '') + '><div class="h3">' + esc(m.nameFa || k) + '</div><div class="small muted">' + esc(m.what || '') + '</div>';
      if (m.eras) h += '<table class="era"><tr><th>دوره</th><th>تعداد</th><th>موفق</th><th>میانگین</th><th>بیشترین افت</th></tr>' + ERA.map(function (e) { var r = m.eras[e[0]]; if (!r) return '';
        return '<tr><td>' + e[1] + '</td><td><bdi class="num">' + num(r.n) + '</bdi></td><td><bdi class="num">' + pct(r.hit, 0) + '</bdi></td><td class="' + tone(r.avg) + '"><bdi class="num">' + pct(r.avg, 1, true) + '</bdi></td><td class="crit"><bdi class="num">' + pct(r.dd, 0) + '</bdi></td></tr>'; }).join('') + '</table>';
      h += equityChart(m.equity);
      if (m.validation) h += '<p class="note" style="margin-bottom:0">' + esc(m.validation) + '</p>';
      h += '</div>';
    });
    var al = items().filter(function (i) { return i.kind === 'alloc'; })[0];
    if (al) h += '<div class="sec"><span>معیار مقایسه</span></div>' + allocCard(al);
    var log = (D.desk && D.desk.log || []).slice(-40).reverse();
    if (log.length) {
      var done = (D.desk.log || []).filter(function (l) { return l.outcome != null; });
      h += '<div class="sec"><span>ثبت پیش‌بینی‌ها</span><span class="muted small">' + fa(D.desk.log.length) + ' ردیف · ' + fa(done.length) + ' نتیجه‌دار</span></div><div class="list">' + log.map(function (l) {
        var o = l.outcome, os = o == null ? '<span class="muted">هنوز نتیجه ندارد</span>' : typeof o === 'number' ? '<span class="' + tone(o) + '"><bdi class="num">' + pct(o, 1, true) + '</bdi></span>' : o === true || o === 1 ? '<span class="good">رخ داد</span>' : o === false || o === 0 ? '<span class="crit">رخ نداد</span>' : esc(o);
        return '<a class="row" href="#/s/' + encodeURIComponent(l.sym) + '"><span class="rank">·</span><span class="m"><span class="t"><bdi>' + esc(l.sym) + '</bdi> <span class="badge ' + l.kind + '">' + (KIND[l.kind] || l.kind) + '</span></span><span class="s">' + (dayName(ymdNum(l.date)) ? esc(dayName(ymdNum(l.date))) : '<bdi class="num">' + esc(fa(l.date)) + '</bdi>') + ' · احتمال <bdi class="num">' + pct(l.prob, 0) + '</bdi> · ' + fa(l.horizon) + ' جلسه</span></span><span class="e"><b>' + os + '</b></span></a>';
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

  /* ---------- sheet: more ---------- */
  function standalone() { return window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; }
  function openSheet() {
    var s = D.status, m = D.desk && D.desk.meta, h = '<div><div class="grab"></div>';
    if (!standalone()) h += '<div class="card"><div class="h3">نصب روی صفحهٔ اصلی</div><ol class="small" style="margin:0;padding-right:18px;line-height:2"><li>در سافاری دکمهٔ اشتراک‌گذاری (مربع با فلش) را بزنید.</li><li>«Add to Home Screen» را بزنید.</li><li>از آیکون «فایننس هاب» باز کنید؛ تمام‌صفحه و بدون نوار سافاری.</li></ol></div>';
    h += '<div class="card"><div class="h3">گزارش‌ها</div><div class="list">' + [['#/market', 'داشبورد بازار'], ['#/prev', 'پیگیری فهرست قبلی'], ['#/nosig', 'نمادهای بدون سیگنال و دلیلشان'], ['#/warn', 'هشدار صف خرید'], ['#/record', 'سابقهٔ قاعده‌ها و سبد مقایسه']].map(function (x) {
      return '<a class="row" data-go href="' + x[0] + '"><span class="m"><span class="t">' + x[1] + '</span></span></a>'; }).join('') + '</div></div>';
    h += '<div class="card"><div class="h3">داده‌ها</div><div class="kv" style="margin:0">' +
      '<div><span>دادهٔ میز اقدام تا</span><b>' + esc(m ? dayName(ymdNum(m.asOf)) || jd(m.asOf) : '—') + '</b></div><div><span>اجرای روزانه</span><b>' + (s ? (s.ok ? '<span class="good">موفق</span>' : '<span class="warn">منتشر نشد</span>') + ' · ' + ago(s.at) : '—') + '</b></div>' +
      '<div><span>بستهٔ بازار</span><b>' + (D.mob ? ago(D.mob.builtAt) : 'هنوز منتشر نشده') + '</b></div><div><span>کدال از رایانه</span><b>' + (D.codal ? ago(D.codal.at) : '—') + '</b></div></div>' +
      '<button class="btn" id="rf">تازه‌سازی</button></div>';
    h += '<a class="btn ghost" href="../app.html">باز کردن هاب کامل</a><p class="note" style="text-align:center">نسخهٔ ' + fa(VERSION) + '</p></div>';
    sheet.innerHTML = h; sheet.hidden = false;
    sheet.onclick = function (e) { if (e.target === sheet) closeSheet(); };
    $('#rf', sheet).onclick = function () { closeSheet(); refresh(); };
    sheet.querySelectorAll('[data-go]').forEach(function (a) { a.onclick = function () { closeSheet(); }; });
  }
  function closeSheet() { sheet.hidden = true; sheet.innerHTML = ''; }
  $('#more').onclick = openSheet;
  back.onclick = function () { if (history.length > 1) history.back(); else location.hash = '#/'; };

  /* ---------- router ---------- */
  function parse() { var h = location.hash.replace(/^#/, '') || '/', i = h.indexOf('?'), p = i >= 0 ? h.slice(0, i) : h, q = {};
    if (i >= 0) h.slice(i + 1).split('&').forEach(function (kv) { var a = kv.split('='); if (a[0]) q[decodeURIComponent(a[0])] = decodeURIComponent(a[1] || ''); }); return { p: p, q: q }; }
  var TITLES = { '/': 'امروز', '/desk': 'میز اقدام', '/search': 'جست‌وجو', '/record': 'سابقهٔ قاعده‌ها', '/prev': 'پیگیری فهرست قبلی', '/nosig': 'بدون سیگنال', '/market': 'داشبورد بازار', '/warn': 'هشدار صف خرید' };
  function route() {
    var r = parse(), sm = /^\/s\/(.+)$/.exec(r.p), tab = sm ? '' : r.p === '/' ? 'home' : r.p.slice(1);
    tabs.querySelectorAll('a').forEach(function (a) { a.classList.toggle('on', a.dataset.tab === tab); });
    var sub = sm || ['/prev', '/nosig', '/market', '/warn'].indexOf(r.p) >= 0;
    back.hidden = !sub; title.textContent = sm ? decodeURIComponent(sm[1]) : TITLES[r.p] || 'فایننس هاب';
    if (!D.at) view.innerHTML = '<div class="boot"><div class="spin"></div></div>';
    load().then(function () {
      var h;
      try {
        if (sm) h = symbol(decodeURIComponent(sm[1])); else if (r.p === '/desk') h = desk(r.q); else if (r.p === '/search') h = search(r.q); else if (r.p === '/record') h = record(r.q); else if (r.p === '/prev') h = prev(r.q); else if (r.p === '/nosig') h = nosig(); else if (r.p === '/market') h = market(); else if (r.p === '/warn') h = warnPage(); else h = home(r.q);
      } catch (e) { h = '<div class="card"><div class="h3">نمایش ممکن نشد</div><p class="small">' + esc(e.message) + '</p></div>'; }
      view.innerHTML = '<div class="fade">' + h + '</div>';
      if (r.p === '/') homeWire(); if (r.p === '/desk') deskWire(); if (r.p === '/prev') prevWire(); if (r.p === '/search') searchWire(); if (r.p === '/market' && window.HubMarket) window.HubMarket.wire(view, D.md); if (sm) { var c = $('#codal'); if (c) c.dataset.sym = decodeURIComponent(sm[1]); wireCodal(); }
      if (r.q.m) { var el = document.getElementById('m-' + r.q.m); if (el) el.scrollIntoView({ block: 'start' }); } else if (!r.q.keep) window.scrollTo(0, 0);
    }, function (e) { view.innerHTML = '<div class="card"><div class="h3">داده نرسید</div><p class="small">' + esc(e.message || e) + '</p><button class="btn" onclick="location.reload()">دوباره</button></div>'; });
  }
  function refresh() { D.at = 0; route(); }
  window.addEventListener('hashchange', route);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && D.at && Date.now() - D.at > 5 * 6e4) refresh(); });

  if ('serviceWorker' in navigator) {   // a new version takes over on its own; reload once so the new files show at once
    var hadCtl = !!navigator.serviceWorker.controller, reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (hadCtl && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js').then(function (r) { try { r.update(); } catch (e) {} }).catch(function () {});
  }
  route();
})();
