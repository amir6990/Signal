/* Altis · from the close of a session to the next list: where it stands, when the list is due, and what is wrong when it is late.
 *
 * Why (Amir, 2026-12-26: «این موضوع را باید برای همیشه درست و اصلاح کنی»): on 1405/10/05 the old list ended at 12:30 and the page showed a
 * bare 0 for hours, while the PC was still reading. A list that is not built yet and a list that is truly empty looked the same.
 *
 *   due     the latest session whose list should exist now (the sessions on record, then the calendar, minus the days known to be closed)
 *   view    the stage in words, for the page, the Windows app and the bot. o.chain = market/data/chain.json (scripts/market/chain.mjs, the
 *           job that follows every session), o.app = what the Windows app itself is doing (market-desktop/relay.js, brief())
 *   late    the warning when the list of a session is still missing at 18:00, and again from 07:30 before the next one opens
 *   check   the published files of a session: new, valid for the next session, complete. Used after every real session and by the daily replay
 * Nothing here decides what is a signal, and no rule is loosened: it only says what is known. Pure functions; loaded by the page
 * (window.AltisChain), the bot, the Windows app (vendor/) and the cloud job. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./jcal.js'));
  else root.AltisChain = factory(root.MKJ);
})(typeof self !== 'undefined' ? self : this, function (J) {
  'use strict';
  var CLOSED = 13 * 60, OPEN = 9 * 60, EVE = 18 * 60, MORN = 7 * 60 + 30;
  var BUILD_MIN = 18;                                    // from the engine's start to the list on the page, measured on 1405/10/04 and shortened since
  var fa = function (s) { return String(s).replace(/\d/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[d]; }); };
  function tn(ms) { var d = new Date(ms + 210 * 6e4), y = d.getUTCFullYear() * 1e4 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); return { ymd: y, jdn: J.gd(y), min: d.getUTCHours() * 60 + d.getUTCMinutes() }; }
  var jfa = function (k) { return k == null ? '—' : fa(J.toJ(k)); };
  var dayFa = function (k) { return J.day(k) + ' ' + jfa(k); };
  function hm(ms) { var t = tn(ms); return fa(String(Math.floor(t.min / 60)).padStart(2, '0') + ':' + String(t.min % 60).padStart(2, '0')); }
  var ymd = function (v) { return Number(String(v == null ? '' : v).replace(/-/g, '')) || null; };

  // the sessions, with the days TSETMC showed to be closed (chain.closed) and what the page itself has read (quiet)
  function sessions(o) {
    var c = ((o.chain && o.chain.closed) || []).concat(o.closed || []).filter(function (d) { return J.gd(d) != null; });
    return J.sessions(o.cal, (o.quiet || []).concat(c.map(function (d) { return [J.toG(J.gd(d) - 1), d]; })));
  }
  function due(o) {
    var t = tn(o.now), S = sessions(o), k = t.min >= CLOSED ? t.jdn : t.jdn - 1, i = 0;
    while (!S.is(k) && i++ < 60) k--; return k;
  }

  /* o = {now, cal, chain, desk: yyyymmdd of the list on hand, app, quiet, closed}
   * → {code, ready, k: day number of the session that is due, t: the stage, act: what helps (or ''), eta: ms or null, pct: 0..1 or null, bad} */
  function view(o) {
    var now = o.now, t = tn(now), S = sessions(o), k = due(o), D = J.gd(ymd(o.desk)), c = o.chain || null, a = o.app || null;
    var R = function (code, txt, x) { var r = { code: code, ready: code === 'ready' || code === 'soon', k: k, t: txt, act: '', eta: null, pct: null, bad: false }; for (var z in x || {}) r[z] = x[z]; return r; };
    if (D != null && D >= k) {
      var nx = S.next(D), open = S.is(t.jdn) && D < t.jdn;
      if (open && t.min >= 750) return R('soon', 'معاملات امروز تمام شد. قیمت‌های پایانی از ساعت ۱۳:۰۰ خوانده می‌شود و فهرست تازه بعد از آن ساخته می‌شود.', { eta: null });
      return R('ready', 'فهرست جلسهٔ ' + dayFa(D) + ' ساخته شده است. فهرست بعدی پس از پایان جلسهٔ ' + dayFa(nx) + '، از ساعت ۱۳:۰۰ به بعد.');
    }
    var what = 'جلسهٔ ' + dayFa(k), G = J.toG(k), today = k === t.jdn, mine = c && ymd(c.due) === G ? c : null, st = mine && mine.stage;
    // the cloud already has the file: its stage is further along than anything this computer is doing
    if (st === 'build') { var s0 = Date.parse(mine.run && mine.run.at || mine.at), eta = s0 + BUILD_MIN * 6e4; return R('build', 'قیمت‌های ' + what + ' رسید و فهرست تازه در حال ساخت است.', { eta: eta > now ? eta : null, pct: Math.max(0.05, Math.min(0.95, (now - s0) / (BUILD_MIN * 6e4))) }); }
    if (st === 'ready' || st === 'bad' && mine.desk === G) return R('publish', 'فهرست ' + what + ' ساخته شد و در حال رسیدن به این صفحه است.', { pct: 0.97 });
    if (st === 'refused') return R('refused', 'قیمت‌های ' + what + ' رسید، ولی وارسی داده آن را نپذیرفت و فهرستی ساخته نشد: ' + (mine.why || 'دلیل ثبت نشده است') , { bad: true, act: 'اگر Altis با فیلترشکن خاموش باز بماند، خودش دوباره کامل می‌خواند و می‌فرستد.' });
    // this computer (the Windows app)
    if (a) {
      if (!a.token) return R('token', 'توکن GitHub در Altis ثبت نشده است، پس قیمت‌های ' + what + ' فرستاده نمی‌شود.', { bad: true, act: 'از منوی Altis «ثبت توکن GitHub…» را بزنید.' });
      if (a.authErr) return R('token', 'GitHub توکن Altis را نپذیرفت، پس قیمت‌های ' + what + ' فرستاده نشد.', { bad: true, act: 'از منوی Altis «ثبت توکن GitHub…» را بزنید و توکن تازه بدهید.' });
      if (a.quick && ymd(a.quick.session) === G || a.sent && ymd(a.sent.session) === G) return R('sent', 'قیمت‌های ' + what + ' فرستاده شد؛ موتور ابری آن را برمی‌دارد.', { pct: 0.05 });
      if (a.step === 'names' && a.of > 0) return R('read', 'همین رایانه در حال خواندن قیمت‌های ' + what + ' است: ' + fa(a.done) + ' از ' + fa(a.of) + ' نماد.', { pct: a.done / a.of });
      if (a.step === 'quick' || a.step === 'send') return R('read', 'همین رایانه در حال خواندن و فرستادن قیمت‌های ' + what + ' است.', { pct: 0.03 });
      if (a.err) return R('unreachable', 'خواندن قیمت‌های ' + what + ' انجام نشد: ' + a.err, { bad: true, act: 'فیلترشکن را خاموش کنید؛ Altis هر چند دقیقه خودش دوباره تلاش می‌کند.' });
      return R('wait', 'قیمت‌های ' + what + ' هنوز خوانده نشده است؛ Altis تا چند دقیقهٔ دیگر خودش می‌خواند.', { act: 'فیلترشکن خاموش بماند.' });
    }
    if (today && t.min < CLOSED + 5) return R('wait', 'قیمت‌های پایانی ' + what + ' از همین حالا خوانده می‌شود.', {});
    return R('wait', 'قیمت‌های ' + what + ' هنوز به موتور نرسیده است، پس فهرست تازه ساخته نشده.', { bad: t.min >= 15 * 60 || !today,
      act: 'TSETMC فقط به دستگاه داخل ایران جواب می‌دهد: Altis را روی رایانه یا گوشی با فیلترشکن خاموش باز کنید؛ فهرست حدود ۲۰ دقیقه بعد می‌آید.' });
  }

  /* the warning that the list is late; o as in view(). → {id, k, slot: 'eve' | 'morn', t, act} or null */
  function late(o) {
    var t = tn(o.now), v = view(o); if (v.ready || v.code === 'publish' || v.code === 'build') return null;
    var S = sessions(o), slot = null;
    if (v.k === t.jdn && t.min >= EVE) slot = 'eve';
    else if (v.k < t.jdn && S.is(t.jdn) && t.min >= MORN && t.min < OPEN) slot = 'morn';
    if (!slot) return null;
    return { id: J.toG(v.k) + ':' + slot, k: v.k, slot: slot, t: v.t, act: v.act };
  }

  /* the published files of session `s` (yyyymmdd). f = {F: forecast.json, L: optledger.json, desk: actiondesk.json or null}
   * → list of problems, each {code, why}; an empty list means the list is new, valid for the next session and complete. */
  function check(f, s, o) {
    var P = [], add = function (code, why) { P.push({ code: code, why: why }); }, F = f.F, d = F && F.src && F.src.desk; o = o || {};
    if (!F || !Array.isArray(F.orders) || !d) { add('no-file', 'فایل فهرست خوانده نشد'); return P; }
    var D = J.jd(d.dataThrough), K = J.gd(s), C = J.sessions(F.cal);
    if (D !== K) { add('old-list', 'فهرست منتشرشده برای ' + jfa(D) + ' است، نه ' + jfa(K)); return P; }
    // valid: from the close of its own session until 12:30 of the next one, and not a minute longer
    var e = C.next(D), at = function (k, min) { return Date.UTC(1970, 0, 1) + (k - J.gd(19700101)) * 864e5 + (min - 210) * 6e4; };
    var ok = function (ms) { return J.entry({ D: D, C: C, A: null, now: ms }).ok; };
    if (!ok(at(D, 14 * 60)) || !ok(at(e, 749)) || ok(at(e, 751))) add('validity', 'مهلت فهرست با جلسهٔ ' + jfa(e) + ' نمی‌خواند');
    var B = F.orders.filter(function (x) { return x.kind === 'buy'; });
    var bad = B.filter(function (x) { return !x.sym || !(x.horizon > 0) || !x.entry || !(x.entry.lo > 0) || !(x.entry.hi >= x.entry.lo) || !x.exp; });
    if (bad.length) add('row', bad.length + ' ردیف خرید قیمت، افق یا بازده ندارد: ' + bad.slice(0, 5).map(function (x) { return x.sym || '؟'; }).join('، '));
    if (new Set(B.map(function (x) { return x.sym; })).size !== B.length) add('twice', 'یک نماد دو بار در فهرست خرید است');
    var A = f.desk && f.desk.stores && f.desk.stores['hub.actiondesk.v1'];
    // the smart-money index leaves some of the desk's buys out, by name (docs/SMART_MONEY.md); every other buy must be there
    var SM = F.smart && F.smart.on && J.gd(ymd(F.smart.asOf)) === K && Array.isArray(F.smart.drop) ? F.smart.drop.map(function (x) { return x.sym; }) : [];
    if (A && Array.isArray(A.items)) { var n = A.items.filter(function (x) { return x.kind === 'buy' && SM.indexOf(x.sym) < 0; }).length; if (n !== B.length) add('count', 'موتور ' + n + ' خرید ساخت ولی ' + B.length + ' خرید منتشر شد'); }
    if (B.length && !(F.opens || []).some(function (x) { return J.jd(x.date) === D; })) add('sales', 'خریدهای این فهرست در پیگیری فروش ثبت نشده است');
    var L = f.L; if (o.options !== false && !(L && ymd(L.asOf) === ymd(s))) add('options', 'دستورهای اختیار معامله هنوز برای ' + jfa(L && J.gd(ymd(L.asOf))) + ' است');
    return P;
  }

  return { CLOSED: CLOSED, BUILD_MIN: BUILD_MIN, tn: tn, sessions: sessions, due: due, view: view, late: late, check: check, dayFa: dayFa, jfa: jfa, hm: hm, ymd: ymd };
});
