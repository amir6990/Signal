/* Altis · Shamsi (Jalali) dates as day numbers, for the forecast and bonds pages and their builder.
 * Borkowski's conversion, the same one hub/js/core/jalali.js uses (the user's own effective-rate calculator).
 * Day numbers are integers, so a difference of two dates is the number of days between them.
 * Loaded by the page (window.MKJ) and by scripts/market/forecast.mjs and bonds.mjs (module.exports). */
(function (root) {
  'use strict';
  var div = function (a, b) { return ~~(a / b); }, mod = function (a, b) { return a - ~~(a / b) * b; };
  var BR = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
  function jalCal(jy) {
    var bl = BR.length, gy = jy + 621, leapJ = -14, jp = BR[0], jm, jump = 0, leap, n, i;
    if (jy < jp || jy >= BR[bl - 1]) throw new Error('Jalali year out of range');
    for (i = 1; i < bl; i++) { jm = BR[i]; jump = jm - jp; if (jy < jm) break; leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4); jp = jm; }
    n = jy - jp; leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
    if (mod(jump, 33) === 4 && jump - n === 4) leapJ++;
    var leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150, march = 20 + leapJ - leapG;
    if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
    leap = mod(mod(n + 1, 33) - 1, 4); if (leap === -1) leap = 4;
    return { leap: leap, gy: gy, march: march };
  }
  function g2d(gy, gm, gd) { var d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408; return d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752; }
  function d2g(j) {
    var jj = 4 * j + 139361631; jj = jj + div(div(4 * j + 183187720, 146097) * 3, 4) * 4 - 3908;
    var i = div(mod(jj, 1461), 4) * 5 + 308, gd = div(mod(i, 153), 5) + 1, gm = mod(div(i, 153), 12) + 1;
    return { gy: div(jj, 1461) - 100100 + div(8 - gm, 6), gm: gm, gd: gd };
  }
  function j2d(jy, jm, jd) { var r = jalCal(jy); return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1; }
  function jLen(jy, jm) { if (jm <= 6) return 31; if (jm <= 11) return 30; return jalCal(jy).leap === 0 ? 30 : 29; }
  function d2j(jdn) {
    var g = d2g(jdn), jy = g.gy - 621, r = jalCal(jy), start = g2d(r.gy, 3, r.march), k = jdn - start;
    if (k < 0) { jy--; r = jalCal(jy); start = g2d(r.gy, 3, r.march); k = jdn - start; }
    if (k >= 366) { var nx = jalCal(jy + 1), ns = g2d(nx.gy, 3, nx.march); if (jdn >= ns) { jy++; k = jdn - ns; } }
    var jm, jd; if (k < 186) { jm = 1 + div(k, 31); jd = mod(k, 31) + 1; } else { var kk = k - 186; jm = 7 + div(kk, 30); jd = mod(kk, 30) + 1; }
    return { jy: jy, jm: jm, jd: jd };
  }
  var dow = function (jdn) { return ((jdn % 7) + 2) % 7; };   // 0 Saturday … 5 Thursday, 6 Friday
  function digits(s) { return String(s == null ? '' : s).replace(/[۰-۹]/g, function (c) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(c); }).replace(/[٠-٩]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(c); }); }
  // '1405/09/23' (Persian or Latin digits) → day number, or null
  function jd(s) {
    var m = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(digits(s).trim()); if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3]; if (mo < 1 || mo > 12 || d < 1) return null;
    try { if (d > jLen(y, mo)) return null; return j2d(y, mo, d); } catch (e) { return null; }
  }
  // 20261216 → day number, or null
  function gd(n) { n = +n; if (!(n > 19000101)) return null; return g2d(Math.floor(n / 1e4), Math.floor(n / 100) % 100, n % 100); }
  function toG(jdn) { var g = d2g(jdn); return g.gy * 1e4 + g.gm * 100 + g.gd; }
  function toJ(jdn) { var j = d2j(jdn); return j.jy + '/' + (j.jm < 10 ? '0' : '') + j.jm + '/' + (j.jd < 10 ? '0' : '') + j.jd; }
  // the exchange trades Saturday to Wednesday; public holidays are not known here, so a holiday counts as a trading day
  function trading(jdn) { var w = dow(jdn); return w !== 5 && w !== 6; }
  function nextTrading(jdn) { var k = jdn + 1; while (!trading(k)) k++; return k; }
  /* the sessions that really took place, as far as the data shows, so an official holiday between two sessions is not counted as one.
   * The published files carry cal = {s: [yyyymmdd of each session, ascending], q: [[from, to], …]}: s is complete from its first to its
   * last date, and a pair of q says that no session took place after `from` up to and including `to` (TSETMC was read at that time and had
   * none). live = more such pairs from the page's own read. Days that neither covers are counted by the calendar above. */
  function sessions(cal, live) {
    var s = (cal && cal.s || []).map(gd).filter(function (x) { return x != null; }), has = {}, a = s[0], z = s[s.length - 1];
    s.forEach(function (x) { has[x] = 1; });
    var q = (cal && cal.q || []).concat(live || []).map(function (p) { return [gd(p[0]), gd(p[1])]; }).filter(function (p) { return p[0] != null && p[1] != null && p[1] > p[0]; });
    function is(k) { return trading(k) && !(s.length && k >= a && k <= z && !has[k]) && !q.some(function (p) { return k > p[0] && k <= p[1]; }); }
    return { is: is, known: function (k) { return !!has[k]; }, next: function (k) { var n = nextTrading(k), i = 0; while (!is(n) && i++ < 400) n = nextTrading(n); return n; } };
  }
  /* a list made on session D is for the close of the first session after it, and for nothing later. o = {D, C: sessions(…), A: the latest
   * session the page shows (day number or null), open: that session is running, now: ms}. ok: may still be used. e: the session it is for;
   * sure: that session is on record (not only counted by the calendar, which would miss a holiday).
   * A later session on the page decides by itself; without one the clock decides (the exchange closes at 12:30 Tehran). */
  function entry(o) {
    var e = o.C.next(o.D), d = new Date((o.now == null ? Date.now() : o.now) + 210 * 6e4), t = gd(d.getUTCFullYear() * 1e4 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate());
    if (o.A != null && o.A > o.D) return { ok: o.A < e || (o.A === e && !!o.open), e: e, closed: o.A === e, sure: o.A === e || o.C.known(e) };
    return { ok: t < e || (t === e && d.getUTCHours() * 60 + d.getUTCMinutes() < 750), e: e, closed: t === e, sure: o.C.known(e) };
  }
  // the session a position bought at the close of session e is sold in: the h-th one after it (official holidays still ahead are not known)
  function exit(C, e, h) { for (var x = e, k = 0; k < (h || 10); k++) x = C.next(x); return x; }
  function day(jdn) { return ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'][dow(jdn)]; }
  var J = { sessions: sessions, entry: entry, exit: exit, day: day, jd: jd, gd: gd, toG: toG, toJ: toJ, d2j: d2j, j2d: j2d, dow: dow, trading: trading, nextTrading: nextTrading, digits: digits };
  if (typeof module === 'object' && module.exports) module.exports = J; else root.MKJ = J;
})(typeof window !== 'undefined' ? window : this);
