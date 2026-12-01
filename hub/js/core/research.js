/* =====================================================================
 * Finance Hub — Research layer (directive 38): one registry, one selection matrix, causal regimes and the queue view over the stores that already
 * exist (hub.ammim.v1, hub.modellab.v1, hub.amlog.v1). It computes NOTHING that the forecast engine computes: every number is read from a store,
 * so the dashboard can never contradict the engine. Experiment id = hash(model | family | horizon | target | dataset version | engine version).
 * Nothing here is wired into the central decision (pre-registration d38).
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {}; var AM = Hub.ammim; if (!AM) return;
  var KEY = 'hub.research.v1', RSX = 'hub.rsx.v1', isF = AM.isF;
  function U() { return Hub.util; } function get(k) { try { return U().store.get(k, null); } catch (e) { return null; } }
  function hash(s) { var h1 = 5381, h2 = 52711; for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); h1 = ((h1 << 5) + h1) ^ c; h2 = ((h2 << 5) + h2 + c) | 0; } return ((h1 >>> 0).toString(16) + (h2 >>> 0).toString(16)).slice(0, 12); }
  function ammim() { var L = get(AM.KEY); return L && L.v === AM.VER ? L : null; }
  function datasetVersion(L, f) { var F = L && L.fam[f]; return F ? f + ':' + F.to + ':' + F.n + ':' + L.dataTo : null; }
  function expId(f, h, tg, model, L) { return hash([model, f, h, tg, datasetVersion(L, f), L.ver].join('|')); }

  /* every (family, horizon, target) of the AMMIM store as one registry row */
  function rows(L) { L = L || ammim(); var o = []; if (!L) return o;
    Object.keys(L.fam).forEach(function (f) { var F = L.fam[f]; Object.keys(F.h).forEach(function (hz) { var H = F.h[hz], T = H.t; Object.keys(T).forEach(function (tg) { var x = T[tg], c = x.cand && x.cand[x.sel], oos = H.oos || {};
      o.push({ id: expId(f, +hz, tg, x.sel, L), f: f, h: +hz, tg: tg, model: x.sel, alt: x.alt || null, st: x.st, skillV: c ? c.v : null, skillH: c ? c.h : null, p: x.p, q: x.q != null ? x.q : null, indep: x.indep, nDates: x.nDates,
        thirds: x.thirds || [], nPos: (x.thirds || []).filter(function (v) { return v > 0; }).length, oos: oos, assets: F.n, dataset: datasetVersion(L, f), ver: L.ver, why: x.why || null, demoted: x.demoted || null }); }); }); });
    return o; }

  /* the selection matrix: family × horizon → per task model, alternative, validation/holdout skill, status. Headline = the strongest APPROVED task, else «no approved model» */
  function matrix(L) { var R = rows(L), by = {}; R.forEach(function (r) { var k = r.f + '|' + r.h; (by[k] = by[k] || { f: r.f, h: r.h, t: {} }).t[r.tg] = r; });
    return Object.keys(by).map(function (k) { var m = by[k], best = null; Object.keys(m.t).forEach(function (tg) { var r = m.t[tg]; if (r.st === 'approved' && isF(r.skillH) && (!best || r.skillH > best.skillH)) best = r; });
      m.best = best; m.counts = { approved: 0, trial: 0, rejected: 0, none: 0 }; Object.keys(m.t).forEach(function (tg) { m.counts[m.t[tg].st]++; }); m.level = best ? 'oos' : 'none'; return m; }); }

  /* causal regimes (d30 definitions + shock): the label at index i uses closes up to i only */
  function sd(a, i, n) { var s1 = 0, s2 = 0, k = 0; for (var j = i - n + 1; j <= i; j++) { if (j < 1) continue; var r = Math.log(a[j] / a[j - 1]); if (!isFinite(r)) continue; s1 += r; s2 += r * r; k++; } return k > 5 ? Math.sqrt(Math.max(0, (s2 - s1 * s1 / k) / (k - 1))) : NaN; }
  function regimeAt(c, i) { if (i < 250) return null; var s120 = sd(c, i, 120), z = Math.log(c[i] / c[i - 120]) / ((s120 * Math.sqrt(120)) || NaN), s60 = sd(c, i, 60), s250 = sd(c, i, 250), vr = s60 / s250, shock = false;
    for (var j = i - 9; j <= i; j++) { var r = Math.log(c[j] / c[j - 1]); if (Math.abs(r) > 4 * sd(c, j - 1, 60)) shock = true; }
    var trend = !isFinite(z) ? 'flat' : z > 1 ? 'bull-strong' : z > 0.4 ? 'bull-weak' : z < -1 ? 'bear-strong' : z < -0.4 ? 'bear-weak' : 'flat';
    return { trend: trend, vol: !isFinite(vr) ? 'normal' : vr > 1.25 ? 'high' : vr < 0.8 ? 'low' : 'normal', shock: shock }; }

  /* append-only log of every experiment id ever seen (reproducibility); returns the number of new ids */
  function snapshot(L) { L = L || ammim(); if (!L) return 0; var G = get(RSX) || { v: 1, ids: {}, order: [] }, n = 0;
    rows(L).forEach(function (r) { if (G.ids[r.id]) return; G.ids[r.id] = { f: r.f, h: r.h, tg: r.tg, m: r.model, st: r.st, sk: r.skillH, ds: r.dataset, ver: r.ver, at: Date.now() }; G.order.push(r.id); n++; });
    if (n) { try { U().store.set(RSX, G); } catch (e) { /* full */ } } return n; }
  function history() { var G = get(RSX); return G ? G.order.map(function (id) { var x = G.ids[id]; return { id: id, f: x.f, h: x.h, tg: x.tg, model: x.m, st: x.st, skill: x.sk, dataset: x.ds, ver: x.ver, at: x.at }; }) : []; }

  /* live register quality per family × horizon × target (graded forecasts only) */
  function live() { var G = get(AM.LOGK), o = {}; ((G && G.f) || []).forEach(function (e) { if (!e.res) return; var k = e.f + '|' + e.h + '|' + e.tg, x = o[k] = o[k] || { n: 0, l: 0, b: 0, d: {} }; x.n++; x.l += e.res.l; x.b += e.res.b; x.d[e.d] = 1; });
    Object.keys(o).forEach(function (k) { var x = o[k], h = +k.split('|')[1]; x.skill = x.b > 0 ? 1 - x.l / x.b : null; x.indep = Math.floor(Object.keys(x.d).length / h); delete x.d; }); return o; }

  /* trainer queue / health: the trainer (hub-research/trainer.js) writes research.json; the app only reads it */
  function queue() { var Q = get(KEY); return Q && Q.rs === 'd38' ? Q : null; }
  function health() { var L = ammim(), N = get(AM.NOWK), Q = queue(), out = { ok: true, items: [] }, add = function (lv, msg) { out.items.push({ level: lv, msg: msg }); if (lv === 'bad') out.ok = false; };
    if (!L) { add('bad', 'نتیجهٔ AMMIM روی این دستگاه نیست'); return out; }
    var age = (Date.now() - (L.at || 0)) / 864e5; add(age > 45 ? 'warn' : 'ok', 'آخرین بازآموزی AMMIM ' + Math.round(age) + ' روز پیش'); if (age > 45) out.ok = false;
    if (!N) add('warn', 'پیش‌بینی امروز محاسبه نشده'); else add(N.ver !== L.ver ? 'warn' : 'ok', 'پیش‌بینی امروز با نسخهٔ ' + N.ver);
    if (Q) { var bad = (Q.jobs || []).filter(function (j) { return j.status === 'error'; }).length, run = (Q.jobs || []).filter(function (j) { return j.status !== 'done'; }).length; add(bad ? 'bad' : 'ok', 'صف مربی: ' + ((Q.jobs || []).length - run) + ' انجام‌شده، ' + run + ' باقی‌مانده، ' + bad + ' خطا'); } else add('info', 'مربی هنوز نتیجه‌ای منتشر نکرده است');
    return out; }

  Hub.research = { KEY: KEY, RSX: RSX, hash: hash, ammim: ammim, rows: rows, matrix: matrix, regimeAt: regimeAt, snapshot: snapshot, history: history, live: live, queue: queue, health: health, expId: expId, datasetVersion: datasetVersion };
})(typeof window !== 'undefined' ? window : globalThis);
