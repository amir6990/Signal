/* =====================================================================
 * TSE TIME-SERIES DATABASE (tse.ir/tsedb) — independent cross-check (2026-12-08).  Hub.tsedb
 *
 * Amir's decision: tse.ir is a source for the desktop application only (the site answers only from inside Iran), used as a
 * CROSS-CHECK that reports and never replaces anything. This module:
 *   - asks tse.ir for official daily series through the application's own proxy (POST Visit/DynamicTSD),
 *   - compares them, day by day, with the series the hub already stores,
 *   - records the result in hub.tsecheck.v1 and lists every disagreement in the error log.
 * It never writes to any data key. Outside the desktop application (phone, GitHub Pages) it does nothing.
 *
 * API (read from the site's own code; see docs/data-integrity/tse-tsdb.md):
 *   POST https://webgw.tse.ir/cms/TSD/api/v1/Visit/DynamicTSD  {period:'day', extradatas:[{formId, itemId}], from, to}
 *   → [{name, data:[["1404/09/17", 3482325.41], …]}]   (Jalali dates, one closing value per day; from/to null = last ≈ 1 year)
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  var TSD = 'https://webgw.tse.ir/cms/TSD/api/v1/', URL_DYN = TSD + 'Visit/DynamicTSD', KEY = 'hub.tsecheck.v1', LV = 'hub.longview.v1';
  var TOL = 0.0005;   // 0.05 %: the hub keeps 4 decimals and tse.ir 2, so equal series agree far inside this
  // market-wide series: formId from the tse.ir catalog, the hub series it is checked against (long-view asset key)
  var SERIES = [
    { formId: 432, name: 'شاخص کل', lv: '32097828799138957' },
    { formId: 438, name: 'شاخص کل (هم وزن)', lv: '67130298613737946' }];

  function digits(s) { return String(s == null ? '' : s).replace(/[۰-۹]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(d); }).replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }); }
  // "1404/09/17" → 20251208
  function jdate(s) { var m = /^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/.exec(digits(s).trim()), J = Hub.jalali; if (!m || !J) return null;
    var g = J.d2g(J.j2d(+m[1], +m[2], +m[3])); return g.gy * 10000 + g.gm * 100 + g.gd; }
  // the site's answer → [{name, rows:[{date, close}]}], rows sorted, one per day, bad cells skipped
  function parse(resp) { var a = Array.isArray(resp) ? resp : resp && Array.isArray(resp.data) ? resp.data : resp && Array.isArray(resp.result) ? resp.result : [];
    return a.filter(function (s) { return s && Array.isArray(s.data); }).map(function (s) { var by = {};
      s.data.forEach(function (c) { if (!Array.isArray(c)) return; var d = jdate(c[0]), v = +c[1]; if (d && isFinite(v) && v > 0) by[d] = v; });
      return { name: String(s.name || ''), rows: Object.keys(by).sort().map(function (d) { return { date: +d, close: by[d] }; }) }; }); }

  /* day-by-day comparison over the period both cover. A day only one side has is listed, not counted as a mismatch:
     the hub may hold a day tse.ir does not list (seen 2026-12-08: 20261115, 20261116), and that is for a person to judge. */
  function compare(ours, theirs, tol) { tol = tol > 0 ? tol : TOL;
    var A = {}, B = {}; (ours || []).forEach(function (r) { if (r && isFinite(r.close)) A[r.date] = +r.close; }); (theirs || []).forEach(function (r) { if (r && isFinite(r.close)) B[r.date] = +r.close; });
    var da = Object.keys(A).map(Number).sort(), db = Object.keys(B).map(Number).sort(), out = { common: 0, matched: 0, mism: [], onlyOurs: [], onlyTheirs: [], from: null, to: null, tol: tol };
    if (!da.length || !db.length) return out;
    var lo = Math.max(da[0], db[0]), hi = Math.min(da[da.length - 1], db[db.length - 1]); if (lo > hi) return out; out.from = lo; out.to = hi;
    da.forEach(function (d) { if (d < lo || d > hi) return; if (!(d in B)) { out.onlyOurs.push(d); return; } out.common++;
      var x = A[d], y = B[d], diff = y ? (x - y) / y : 0; if (Math.abs(diff) <= tol) out.matched++; else out.mism.push({ date: d, ours: x, theirs: y, diff: Math.round(diff * 1e6) / 1e6 }); });
    db.forEach(function (d) { if (d >= lo && d <= hi && !(d in A)) out.onlyTheirs.push(d); });
    return out; }

  // the hub's own daily closes for a long-view asset (packed rows [date, o, h, l, c]); never modified
  function ours(lvKey) { var U = Hub.util, S = U && U.store ? U.store.get(LV, null) : null; if (!S || !S.assets || !S.data) return [];
    var a = S.assets.filter(function (x) { return x.key === lvKey; })[0], d = a && S.data[a.name]; if (!d) return [];
    var rows = Array.isArray(d) ? d : d.d || []; return rows.map(function (r) { return Array.isArray(r) ? { date: r[0], close: r[4] } : { date: r.date, close: r.close }; }); }

  // the proxy of the application this page runs in (desktop: hub://app/proxy; hub-server: same origin). null = not available here.
  var PX = null, pxAt = 0;
  function proxy() { var L = root.location || {}; if (!root.fetch || !/^(hub:|https?:)$/.test(L.protocol || '') || /github\.io$/.test(L.hostname || '')) return Promise.resolve(null);
    if (Date.now() - pxAt < 600e3) return Promise.resolve(PX); pxAt = Date.now();
    return root.fetch('/proxy/health', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { PX = j && j.ok ? '/proxy?url=' : null; return PX; }).catch(function () { PX = null; return null; }); }
  function body(formId, itemId, from, to) { return JSON.stringify({ period: 'day', extradatas: [{ formId: formId, itemId: itemId == null ? null : itemId }], from: from == null ? null : from, to: to == null ? null : to }); }
  function fetchSeries(formId, itemId, opt) { opt = opt || {};
    return proxy().then(function (px) { if (!px) throw new Error('tse.ir فقط از برنامهٔ دسکتاپ (داخل ایران) در دسترس است');
      var ac = root.AbortController ? new root.AbortController() : null, tm = ac ? setTimeout(function () { ac.abort(); }, opt.timeout || 30e3) : 0;
      return root.fetch(px + encodeURIComponent(URL_DYN), { method: 'POST', headers: { 'content-type': 'application/json;charset=UTF-8', accept: 'application/json, text/plain, */*' }, body: body(formId, itemId, opt.from, opt.to), signal: ac ? ac.signal : undefined })
        .then(function (r) { if (!r.ok) throw new Error('tse.ir HTTP ' + r.status); return r.json(); })
        .then(function (j) { clearTimeout(tm); return parse(j); }, function (e) { clearTimeout(tm); throw e; }); }); }

  function summary(s) { var r = s.res; if (s.status === 'error') return s.name + ': ' + s.msg;
    return s.name + ': ' + r.common + ' روز مشترک، ' + r.mism.length + ' اختلاف' + (r.onlyOurs.length ? '، ' + r.onlyOurs.length + ' روز فقط در هاب (' + r.onlyOurs.slice(-3).join('، ') + ')' : '') + (r.onlyTheirs.length ? '، ' + r.onlyTheirs.length + ' روز فقط در tse.ir (' + r.onlyTheirs.slice(-3).join('، ') + ')' : ''); }
  // one series: fetch, compare, report. Throws nothing: failures are part of the report
  function checkOne(sp, opt) {
    return fetchSeries(sp.formId, null, opt).then(function (list) { var th = (list[0] || { rows: [] }).rows, mine = ours(sp.lv), res = compare(mine, th, opt && opt.tol);
      var st = !th.length ? 'no-data' : !mine.length ? 'no-hub-data' : !res.common ? 'no-overlap' : res.mism.length ? 'mismatch' : (res.onlyOurs.length || res.onlyTheirs.length) ? 'gaps' : 'ok';
      res.mism = res.mism.slice(-50); res.onlyOurs = res.onlyOurs.slice(-50); res.onlyTheirs = res.onlyTheirs.slice(-50);
      return { formId: sp.formId, name: sp.name, lv: sp.lv, status: st, res: res, theirsLast: th.length ? th[th.length - 1].date : null, oursLast: mine.length ? mine[mine.length - 1].date : null }; },
    function (e) { return { formId: sp.formId, name: sp.name, lv: sp.lv, status: 'error', msg: String(e && e.message || e).slice(0, 200) }; }); }
  // every series in turn; the result (with the last 30 runs) goes to hub.tsecheck.v1 — the only key this module writes
  function check(opt) { opt = opt || {}; var list = opt.series || SERIES, out = [], U = Hub.util;
    return list.reduce(function (p, sp) { return p.then(function () { return checkOne(sp, opt).then(function (r) { out.push(r); }); }); }, Promise.resolve()).then(function () {
      var run = { at: Date.now(), src: 'tse.ir/tsedb', results: out }, prev = U && U.store ? U.store.get(KEY, null) : null, runs = (prev && Array.isArray(prev.runs) ? prev.runs : []).concat([{ at: run.at, s: out.map(function (r) { return [r.formId, r.status, r.res ? r.res.mism.length : null]; }) }]).slice(-30);
      if (U && U.store) U.store.set(KEY, { v: 1, last: run, runs: runs });
      out.forEach(function (r) { if (r.status !== 'ok' && r.status !== 'no-data' && U && U.errors) U.errors.log('tse.ir', 'مقایسه با سری رسمی بورس — ' + summary(r)); });
      return run; }); }
  // desktop UI window: once a day, a minute after start (never in the background engine window, never on the phone)
  function auto() { var L = root.location || {}; if (L.protocol !== 'hub:' || /role=engine/.test(L.search || '') || !root.document) return;
    setTimeout(function () { var U = Hub.util, p = U && U.store ? U.store.get(KEY, null) : null; if (p && p.last && Date.now() - p.last.at < 20 * 3600e3) return; check().catch(function () { /* recorded inside */ }); }, 60e3); }

  Hub.tsedb = { SERIES: SERIES, URL: URL_DYN, KEY: KEY, TOL: TOL, jdate: jdate, parse: parse, compare: compare, ours: ours, fetchSeries: fetchSeries, check: check, checkOne: checkOne, summary: summary, body: body };
  auto();
})(typeof window !== 'undefined' ? window : globalThis);
