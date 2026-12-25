/* =====================================================================
 * CODAL ON THE COMPUTER (Hub.codal) — announcements and the trailing-twelve-month EPS of a listed company, read from codal.ir
 * by the desktop app on the user's own computer (Codal answers only from inside Iran; the cloud cannot reach it).
 *
 *   letters(sym)            the company's latest announcements from search.codal.ir → [{title, t, url, code, sym}]
 *   ttm(sym)                the newest income statement among those letters → trailing-twelve-month basic EPS, or a reason
 *   get(sym, force)         both, cached for 12 hours in store hub.codal.v1 ({cv, at, data: {sym: {at, letters, eps, why}}}),
 *                           the same store the iPhone app reads from hub/data/codal.json when the computer publishes it
 *
 * Pure parts (tested with fixtures in tests/models/test_codal.js):
 *   datasource(html)        the JSON object a Codal statement page carries as «var datasource = {...};»
 *   eps(ds)                 basic EPS by period from that object → {ok, cur, prevSame, fullYear, ttm, months, end, ...} or {ok:false, why}
 *
 * Where the format comes from: Codal publishes no specification. The page layout (a «var datasource» object with sheets → tables
 * → cells; each cell with its row, column, value and the period end it belongs to; SheetId=1 is the income statement) is the one
 * read by the open-source codalpy library (github.com/yghaderi/codalpy). Key names are matched without regard to case or «_»,
 * because that library's field names are its own. Nothing here was run against the live site from the cloud: the parser refuses
 * (ok:false with a reason) whenever the page does not have exactly one basic-EPS row with the three periods it needs, rather
 * than guess. The first run on the user's computer is the real test.
 *
 * TTM from one interim statement: cumulative year-to-date EPS + last full year − the same year-to-date a year earlier.
 * A 12-month statement is its own TTM. The prior-year figures are the ones printed in the same statement (as restated there).
 * Limits: a capital increase between periods changes the share count; Codal prints per-share figures per period, and the sum
 * mixes them. The section says so.
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  var KEY = 'hub.codal.v1', TTL = 12 * 36e5, CFG = { gap: 2500 }, MAXSTAT = 3;   // gap: pause between requests (codal.ir blocks bursts)
  var SEARCH = 'https://search.codal.ir/api/search/v2/q?&Audited=true&AuditorRef=-1&Category=-1&Childs=false&CompanyState=-1&CompanyType=-1&Consolidatable=true&IsNotAudited=false&Length=-1&LetterType=-1&Mains=true&NotAudited=true&NotConsolidatable=true&PageNumber=1&Publisher=false&TracingNo=-1&search=true&Symbol=';

  /* ---------- text and numbers ---------- */
  var FD = '۰۱۲۳۴۵۶۷۸۹', AD = '٠١٢٣٤٥٦٧٨٩';
  function digits(s) { return String(s == null ? '' : s).replace(/[۰-۹]/g, function (c) { return FD.indexOf(c); }).replace(/[٠-٩]/g, function (c) { return AD.indexOf(c); }); }
  // one spelling for matching labels: Arabic yeh/kaf → Persian, no ZWNJ, spaces, tatweel or dashes
  function norm(s) { return digits(s).replace(/ي/g, 'ی').replace(/ى/g, 'ی').replace(/ك/g, 'ک').replace(/[‌‍‎‏ـ\s\-–—_]/g, ''); }
  // «(1,234)» and «-1,234» are negative; «۱٬۲۳۴» reads; anything else is not a number
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = digits(v).replace(/[,٬،\s]/g, '').replace(/٫/g, '.'); if (!s) return null;
    var neg = /^\(.*\)$/.test(s); if (neg) s = s.slice(1, -1);
    if (!/^[-+]?\d+(\.\d+)?$/.test(s)) return null; var x = +s; return neg ? -x : x;
  }
  // Jalali date «1404/6/31» → [1404, 6, 31] (or null)
  function jdate(s) { var m = /(\d{4})\D(\d{1,2})\D(\d{1,2})/.exec(digits(s)); return m ? [+m[1], +m[2], +m[3]] : null; }
  function jkey(d) { return d ? d[0] * 1e4 + d[1] * 100 + d[2] : 0; }

  /* ---------- keys without regard to case or «_» ---------- */
  function pick(o, name) { if (!o || typeof o !== 'object') return undefined; var want = name.toLowerCase().replace(/_/g, ''), ks = Object.keys(o);
    for (var i = 0; i < ks.length; i++) if (ks[i].toLowerCase().replace(/_/g, '') === want) return o[ks[i]]; return undefined; }
  function list(o, name) { var v = pick(o, name); return Array.isArray(v) ? v : []; }

  /* ---------- the page: «var datasource = {...};» ---------- */
  function datasource(html) {
    var s = String(html || ''), i = s.search(/var\s+datasource\s*=\s*\{/i); if (i < 0) return null;
    var a = s.indexOf('{', i), depth = 0, q = null, esc = false;
    for (var j = a; j < s.length; j++) { var c = s[j];
      if (q) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === q) q = null; continue; }
      if (c === '"' || c === "'") q = c; else if (c === '{') depth++; else if (c === '}') { depth--; if (!depth) { try { return JSON.parse(s.slice(a, j + 1)); } catch (e) { return null; } } } }
    return null;
  }

  /* ---------- basic EPS by period ---------- */
  // the label of the total basic EPS: «سود (زیان) پایه هر سهم»; parts of it (operating, non-operating, continuing, discontinued) and diluted EPS are not it
  function isEpsLabel(t) { var n = norm(t); return /سود.*هرسهم/.test(n) && !/عملیاتی|متوقف|ادامه|تداوم|رقیق|تقسیم|نقدی/.test(n); }
  function eps(ds, title) {
    if (!ds || typeof ds !== 'object') return { ok: false, why: 'صفحهٔ صورت مالی دادهٔ ساختاریافته نداشت' };
    var end = jdate(pick(ds, 'periodEndToDate')), yEnd = jdate(pick(ds, 'yearEndToDate')), months = +pick(ds, 'period');
    if (!(months >= 1 && months <= 12)) { var m = /(\d{1,2})\s*ماهه/.exec(digits(title || pick(ds, 'title_Fa') || pick(ds, 'titleFa') || '')); months = m ? +m[1] : NaN; }
    if (!end) return { ok: false, why: 'تاریخ پایان دوره در صفحه نبود' };
    if (!(months >= 1 && months <= 12)) return { ok: false, why: 'طول دوره (چند ماهه) در صفحه نبود' };
    var rows = [];
    list(ds, 'sheets').forEach(function (sh) { list(sh, 'tables').forEach(function (tb, ti) {
      var by = {}; list(tb, 'cells').forEach(function (c) { var r = pick(c, 'rowSequence'); if (r == null) r = pick(c, 'rowCode'); if (r == null) return; (by[ti + ':' + r] = by[ti + ':' + r] || []).push(c); });
      Object.keys(by).forEach(function (k) { var C = by[k], label = C.filter(function (c) { return num(pick(c, 'value')) == null; }).map(function (c) { return String(pick(c, 'value') || ''); }).join(' ');
        if (isEpsLabel(label)) rows.push({ label: label.trim(), cells: C }); }); }); });
    if (!rows.length) return { ok: false, why: 'سطر «سود پایه هر سهم» در صورت سود و زیان پیدا نشد' };
    // when several rows qualify, keep the ones that say «پایه»; they must then agree for the periods used
    var basic = rows.filter(function (r) { return /پایه/.test(norm(r.label)); }); if (basic.length) rows = basic;
    // every value printed for a period; two different values matter only for a period this sum needs. A 12-month statement needs its
    // own year alone, so a restated earlier year beside the old figure no longer throws the whole statement away (until 2026-12-25 it did)
    var per = {};
    rows.forEach(function (r) { r.cells.forEach(function (c) { var v = num(pick(c, 'value')), d = jdate(pick(c, 'periodEndToDate')); if (v == null || !d) return;
      var k = jkey(d), P = per[k] = per[k] || []; if (P.indexOf(v) < 0) P.push(v); }); });
    var CL = { ok: false, why: 'برای یک دوره دو عدد متفاوت EPS در صفحه بود (احتمالاً ستون تجدید ارائه)؛ حدس زده نشد' };
    var C0 = per[jkey(end)];
    if (!C0) return { ok: false, why: 'EPS دورهٔ جاری (' + end.join('/') + ') در سطر سود هر سهم نبود' };
    if (C0.length > 1) return CL;
    var cur = C0[0];
    var out = { ok: true, months: months, end: end.join('/'), cur: cur, cons: !!pick(ds, 'isConsolidated'), audited: !!pick(ds, 'isAudited'), label: rows[0].label };
    if (months === 12) { out.ttm = cur; out.how = 'صورت مالی ۱۲ ماهه'; return out; }
    // same period a year earlier: year − 1, same month (the day may differ by one at the end of Esfand)
    var ks = Object.keys(per).map(Number), prev = ks.filter(function (k) { return Math.floor(k / 1e4) === end[0] - 1 && Math.floor(k / 100) % 100 === end[1]; });
    var fyM = yEnd ? yEnd[1] : null, full = ks.filter(function (k) { return fyM && Math.floor(k / 1e4) === (yEnd[0] - 1) && Math.floor(k / 100) % 100 === fyM; });
    if (prev.length !== 1) return { ok: false, why: 'EPS همان دورهٔ سال قبل در صفحه ' + (prev.length ? 'بیش از یک ستون داشت' : 'نبود') };
    if (full.length !== 1) return { ok: false, why: 'EPS آخرین سال مالی کامل در صفحه ' + (full.length ? 'بیش از یک ستون داشت' : 'نبود') };
    if (per[prev[0]].length > 1 || per[full[0]].length > 1) return CL;
    out.prevSame = per[prev[0]][0]; out.fullYear = per[full[0]][0];
    out.ttm = cur + out.fullYear - out.prevSame; out.how = months + ' ماههٔ جاری + سال مالی قبل − ' + months + ' ماههٔ سال قبل';
    return out;
  }

  /* ---------- letters ---------- */
  function abs(u) { u = String(u || ''); if (!u) return ''; if (/^https?:/i.test(u)) return u.replace(/^http:/i, 'https:'); return 'https://codal.ir' + (u[0] === '/' ? '' : '/') + u; }
  function parseLetters(j, sym) {
    var L = pick(j, 'Letters'); if (!Array.isArray(L)) throw new Error('پاسخ کدال قالب شناخته‌شده نداشت');
    var want = sym ? norm(sym) : null;
    return L.filter(function (x) { var s = pick(x, 'Symbol'); return !want || !s || norm(s) === want; }).slice(0, 30).map(function (x) {
      return { title: String(pick(x, 'Title') || ''), t: digits(pick(x, 'PublishDateTime') || pick(x, 'SentDateTime') || ''), url: abs(pick(x, 'Url')), code: String(pick(x, 'LetterCode') || ''), tn: pick(x, 'TracingNo') || null }; });
  }
  // an income statement letter: «صورت‌های مالی» (interim or annual), with a page to read. Codal's code for it is «ن-۱۰»; the
  // explanation letters «توضیحات در خصوص اطلاعات و صورت های مالی منتشر شده» («ن-۲۶») and a disclosure («ن-۲۰») that only names a
  // statement carry no income statement: in the letters read up to 2026-12-25 these were 202 of 540 pages opened as statements
  function isStatement(L) { var n = norm(L.title), c = norm(L.code); return !!L.url && /صورتهایمالی|صورتهاىمالی/.test(n) && (!c || c === 'ن10') && !/^توضیحات|^افشا|زمانبندی|پرداختسود|مجمع|دعوت|تمدید|تاخیر|عدمارائه/.test(n); }
  // the period a statement covers, from its title: «… منتهی به ۱۴۰۵/۰۶/۳۱» → 14050631 (0 when the title has no date)
  function endOf(L) { var m = /منتهی\s*به\s*(\d{4}\D\d{1,2}\D\d{1,2})/.exec(digits(L && L.title).replace(/ي/g, 'ی')); return m ? jkey(jdate(m[1])) : 0; }
  // statement letters, the newest period first (a late correction of an older period does not replace a newer period), then the newest letter
  function statements(L) { return (L || []).filter(isStatement).sort(function (a, b) { return endOf(b) - endOf(a) || (a.t < b.t ? 1 : a.t > b.t ? -1 : 0); }); }
  function sheetUrl(u) { try { var x = new URL(u); x.searchParams.set('SheetId', '1'); if (x.hostname === 'www.codal.ir') x.hostname = 'codal.ir'; return x.href; } catch (e) { return u; } }

  /* ---------- network (the computer only) ---------- */
  function D() { return Hub.data; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function letters(sym) { if (!D() || !D().web) return Promise.reject(new Error('ماژول داده بارگذاری نشده است'));
    return D().web(SEARCH + encodeURIComponent(sym), 'codal').then(function (j) { return parseLetters(j, sym); }); }
  function ttm(sym, L) {
    var S = statements(L).slice(0, MAXSTAT), whys = [];
    if (!S.length) return Promise.resolve({ ok: false, why: 'در اطلاعیه‌های اخیر کدال صورت مالی پیدا نشد' });
    var i = 0;
    function next() { if (i >= S.length) return { ok: false, why: whys.join(' · ') };
      var L1 = S[i++]; return (i > 1 ? wait(CFG.gap) : Promise.resolve()).then(function () { return D().text(sheetUrl(L1.url), 'codal'); }).then(function (html) {
        var r = eps(datasource(html), L1.title); if (r.ok) { r.title = L1.title; r.url = L1.url; r.pub = L1.t; return r; } whys.push(r.why); return next(); },
        function (e) { whys.push('صفحهٔ صورت مالی باز نشد: ' + (e && e.message || e)); return next(); }); }
    return next();
  }
  function store() { var U = Hub.util && Hub.util.store; var S = U ? U.get(KEY, null) : null; return S && S.cv === 'codal1' ? S : { cv: 'codal1', at: 0, data: {} }; }
  function save(S) { var U = Hub.util && Hub.util.store; if (U) U.set(KEY, S); }
  function cached(sym) { var E = store().data[sym]; return E || null; }
  var RUN = {};
  function get(sym, force) {
    var E = cached(sym); if (!force && E && Date.now() - E.at < TTL) return Promise.resolve(E);
    if (RUN[sym]) return RUN[sym];
    return (RUN[sym] = letters(sym).then(function (L) { return wait(CFG.gap).then(function () { return ttm(sym, L); }).then(function (e) {
      var S = store(), rec = { at: Date.now(), letters: L.slice(0, 20), eps: e.ok ? e : null, why: e.ok ? null : e.why }; S.data[sym] = rec; S.at = rec.at; save(S); return rec; }); })
      .then(function (r) { delete RUN[sym]; return r; }, function (e) { delete RUN[sym]; throw e; }));
  }
  // P/E on the trailing EPS: positive earnings only (a loss has no meaningful P/E)
  function pe(price, E) { return E && E.ok && price > 0 && E.ttm > 0 ? price / E.ttm : null; }

  Hub.codal = { KEY: KEY, get: get, cached: cached, letters: letters, ttm: ttm, pe: pe, datasource: datasource, eps: eps, _num: num, _norm: norm, _parseLetters: parseLetters, _isStatement: isStatement, _statements: statements, _endOf: endOf, _sheetUrl: sheetUrl, SEARCH: SEARCH, _cfg: CFG };
  if (typeof module !== 'undefined' && module.exports) module.exports = Hub.codal;
})(typeof window !== 'undefined' ? window : globalThis);
