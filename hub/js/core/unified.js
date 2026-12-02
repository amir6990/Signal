/* =====================================================================
 * UNIFIED DECISION LAYER — directive 39.  Hub.unified
 *
 * A READ-ONLY join. It computes nothing new: it reads the central decision record (Hub.central), the AMMIM forecast
 * (Hub.ammimlive) and the model lab (Hub.modellab) and presents ONE view per asset, so every page shows the same thing.
 *   view(key)      status · opportunity · forecast (S / M / L) · selected model · consistency problems
 *   opps()         valid trading opportunities only (life stage active), in the central order
 *   near()         assets close to an opportunity (near entry, near floor / ceiling, awaiting confirmation)
 *   overview()     market-by-market summary for the dashboard
 *   modelSummary() counts of approved / trial models, classes with and without a valid model
 *   alerts()       what changed (new opportunity, confirmation, stop / target, model change)
 *   check()        integrity: contradictory forecasts for one asset/horizon, duplicate asset IDs, forecast shown as current after expiry
 * Everything is cached per data version (central at · AMMIM now-snapshot · model-lab version): one join per data load, not per render.
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  var isF = function (x) { return typeof x === 'number' && isFinite(x); };
  var HZ = [['S', 5, 'کوتاه‌مدت'], ['M', 20, 'میان‌مدت'], ['L', 60, 'بلندمدت']];
  var WK = { stock: 5, eqfund: 5, cfund: 5, index: 5, gold: 6, fx: 6, crypto: 7, cmdty: 5, world: 5 };
  var MKT = [['bourse', 'بورس ایران'], ['gold', 'طلا و سکه'], ['fx', 'ارز'], ['crypto', 'رمزارز'], ['cmdty', 'کالا و انرژی'], ['fund', 'صندوق‌ها'], ['world', 'بازارهای جهانی']];
  var MKFA = {}; MKT.forEach(function (m) { MKFA[m[0]] = m[1]; });
  var MODEL_FA = { approved: 'مدل تأییدشده', trial: 'مدل آزمایشی', none: 'مدل تأییدشده‌ای وجود ندارد', stale: 'پیش‌بینی منقضی', nodata: 'داده برای مدل کافی نیست' };
  var CACHE = { sig: null, views: {}, all: null, C: null, M: null };

  function C() { return Hub.central; }
  function AV() { return Hub.ammimlive; }
  function sig() { var c = C() && C().get(), n = AV() && AV().nowRO(), l = AV() && AV().loadRO(); var lp = Hub.util.store.getRO ? Hub.util.store.getRO('hub.livepx.v1', null) : null; return [c && c.at, n && n.at, l && l.ver, lp && lp.at, Math.floor(Date.now() / 6e5), (function () { try { var m = Hub.modellab && Hub.modellab.KEY && Hub.util.store.getRO ? Hub.util.store.getRO(Hub.modellab.KEY, null) : null; return m ? (m.ver || '') + ':' + ((m.mat && m.mat.at) || '') : 0; } catch (e) { return 0; } })()].join('|'); }
  function fresh(force) { var now = Date.now(); if (!force && CACHE.sig && now - CACHE.t < 1500) return; var s = sig(); CACHE.t = now; if (s !== CACHE.sig) { if (s !== CACHE.sig) CACHE = { sig: s, t: now, views: {}, all: null, opps: null, near: null, C: C().get(), M: C().master() }; } }
  function today() { var d = new Date(); return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); }
  function addDays(d, n) { var s = String(d), t = new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8))); t.setUTCDate(t.getUTCDate() + n); return t.getUTCFullYear() * 10000 + (t.getUTCMonth() + 1) * 100 + t.getUTCDate(); }
  function ageDays(d) { var s = String(d); return Math.round((Date.now() - Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8))) / 864e5); }

  /* the market of an asset (one place for the grouping every page shares) */
  function marketOf(key, cls) {
    if (/^ix:/.test(key)) return 'bourse';
    if (/^s:/.test(key)) return cls === 'fund' ? 'fund' : 'bourse';
    if (/^o:/.test(key)) return 'bourse';
    if (cls === 'gold') return 'gold'; if (cls === 'fx') return 'fx'; if (cls === 'crypto') return 'crypto';
    if (cls === 'commodity') return 'cmdty'; if (cls === 'intl') return 'world';
    return /^x:/.test(key) ? 'world' : /^g:/.test(key) ? 'gold' : 'bourse';
  }

  /* ---- forecast: from the frozen AMMIM tables; marked expired when its horizon has ended, stale when the data it rests on is old ---- */
  function forecast(key, hz) {
    var a = AV() && AV().forKey(key, hz); if (!a || !a.p) return null;
    var e = a.p, pu = e.T1 ? e.T1[0] : null, pd = e.T1 ? e.T1[1] : null, gap = isF(pu) && isF(pd) ? pu - pd : null;
    var dir = gap == null ? null : gap > 0.05 ? 'up' : gap < -0.05 ? 'down' : 'flat';
    var end = a.d ? addDays(a.d, Math.round(a.h * 7 / (WK[a.fam] || 5))) : null, age = a.d ? ageDays(a.d) : null;
    var L = AV().loadRO(), T = L && L.fam[a.fam] && L.fam[a.fam].h[String(a.h)], x = T && T.t.T1 || {};
    var state = end && end < today() ? 'expired' : age != null && age > 6 ? 'stale' : 'current';
    return { hz: hz, h: a.h, d: a.d, end: end, age: age, state: state, px: a.px, dir: dir, pu: pu, pd: pd, band: a.band || null, range: a.range || null,
      st: a.st && a.st.T1 || 'none', sel: x.sel || null, skill: isF(x.skillH) ? x.skillH : null, ece: isF(x.ece) ? x.ece : null, oos: T && T.oos || null, fam: a.fam, ver: a.ver };
  }
  /* the one selected model of an asset × horizon. Only existing grades decide: approved / trial / none — «none» is a valid answer. */
  function model(key, hz, f) {
    var ml = Hub.modellab && Hub.modellab.forKey ? Hub.modellab.forKey(key, hz) : null;
    if (!f) return { state: ml && ml.st === 'approved' ? 'approved' : 'nodata', fa: ml && ml.st === 'approved' ? MODEL_FA.approved : MODEL_FA.nodata, sel: ml && ml.fa || null, ml: ml };
    var st = f.state === 'expired' ? 'stale' : f.st === 'approved' ? 'approved' : f.st === 'trial' ? 'trial' : 'none';
    return { state: st, fa: MODEL_FA[st], sel: f.sel, skill: f.skill, ece: f.ece, oos: f.oos, evalAt: f.ver ? null : null, alt: ml && ml.fa && ml.st ? { fa: ml.fa, st: ml.st } : null, ml: ml };
  }

  /* opportunity: only the central decision, life stage decides what is «active» */
  var OPPFA = { confirmed: 'تأییدشده', progress: 'فعال', pre: 'در انتظار تأیید', watch: 'تحت پایش', ended: 'منقضی', none: null };
  function opportunity(key, r) {
    if (!r) return null; var D = C().decision(Object.assign({ key: key }, r), { C: C().get(), noLedger: true }); if (!D) return null;
    var P = C().present(Object.assign({ key: key }, r)), k = D.stage, act = (k === 'confirmed' || k === 'progress') && r.st !== 'rej' && r.st !== 'exp' && r.st !== 'nodata';   // valid = confirmed or in progress only; pre-alerts and watch are «waiting»
    var statusFa = k === 'confirmed' ? 'تأییدشده' : k === 'progress' ? 'فعال' : k === 'pre' || k === 'watch' ? 'در انتظار' : k === 'ended' ? 'منقضی' : 'نامعتبر';
    return { active: act, stage: k, statusFa: statusFa, a9: D.a9, a9Fa: D.a9Fa, side: D.life && D.life.side || 'buy', why: D.life && D.life.why || r.why || '', e: D.life && D.life.e || null,
      buy: P.buy, stop: P.stop, tp: P.tp, up: P.up, inv: P.inv, rr: P.rr, conf: P.conf, rank: P.rank, hz: r.hz || null, hzc: r.hzc || 'M', px: P.px, near: r.near || null, tz: r.tzState || null, p: P, D: D };
  }

  function lazy(o, name, fn) { var v, done = false; Object.defineProperty(o, name, { enumerable: true, get: function () { if (!done) { v = fn(); done = true; } return v; } }); }
  function lazyHz(fn) { var o = {}; HZ.forEach(function (z) { lazy(o, z[0], function () { return fn(z[0]); }); }); return o; }
  function view(key) {
    fresh(); var v = CACHE.views[key]; if (v) return v;
    var Cc = C(), CC = CACHE.C, r = CC && CC.by ? CC.by[key] || null : null, M = CACHE.M, a = M && M.A[Cc.aidOf(key)];
    var cls = r ? r.cls : a ? a.cls : null;
    v = { key: key, aid: Cc.aidOf(key), sym: r ? r.sym : a ? a.sym : key.replace(/^[a-z]+:/, ''), name: a && a.name || (r && r.sym) || key, cls: cls, market: marketOf(key, cls), px: r ? r.px : null };
    // heavy parts are computed on first use and memoised for this data version (one join per data load, not per render)
    lazy(v, 'status', function () { return Cc.status(key, CC); });
    lazy(v, 'fc', function () { var F = {}; HZ.forEach(function (z) { F[z[0]] = forecast(key, z[0]); }); return F; });
    lazy(v, 'model', function () { var Mo = {}; HZ.forEach(function (z) { Mo[z[0]] = model(key, z[0], v.fc[z[0]]); }); return Mo; });
    lazy(v, 'opp', function () { return r && r.st !== 'nodata' && !(r.tier === 'none' && !r.held && r.sell !== 'confirmed' && !r.cyc && !r.cy && r.st !== 'exp') ? opportunity(key, r) : null; });
    lazy(v, 'main', function () { return r && r.hzc && v.fc[r.hzc] ? r.hzc : 'M'; });
    lazy(v, 'tradable', function () { return !/^ix:/.test(key) && v.status.code !== 'ref'; });
    lazy(v, 'verdict', function () { return verdict(v); });
    CACHE.views[key] = v; return v;
  }
  /* forecast ≠ trading opportunity: one sentence that keeps them apart */
  function verdict(v) {
    var f = v.fc[v.main] || v.fc.M || v.fc.S || v.fc.L, o = v.opp;
    if (!f) return { code: 'nofc', fa: 'پیش‌بینی معتبر برای این دارایی در دسترس نیست.' };
    if (f.state === 'expired') return { code: 'expired', fa: 'پیش‌بینی منقضی شده؛ تا به‌روزرسانی داده، جاری حساب نمی‌شود.' };
    var d = f.dir === 'up' ? 'صعودی' : f.dir === 'down' ? 'نزولی' : 'خنثی';
    if (o && o.active) return { code: 'opp', fa: 'پیش‌بینی ' + d + ' و فرصت معاملاتی ' + o.statusFa + ' وجود دارد.' };
    if (f.dir === 'up') return { code: 'fc-no-opp', fa: 'پیش‌بینی صعودی است، اما قیمت در محدودهٔ ورود مناسب نیست یا نسبت سود به ریسک کافی نیست؛ فرصت معاملاتی: ندارد (در انتظار).' };
    return { code: 'fc-only', fa: 'پیش‌بینی ' + d + '؛ فرصت معاملاتی: ندارد.' };
  }

  function keys() {
    var s = {}, Cc = C(), c = Cc.get(), N = AV() && AV().nowRO(), M = Cc.master();
    if (c && c.by) Object.keys(c.by).forEach(function (k) { s[k] = 1; });
    if (N && N.by) Object.keys(N.by).forEach(function (k) { s[k] = 1; });
    if (M && M.map) Object.keys(M.map).forEach(function (k) { s[k] = 1; });
    return Object.keys(s);
  }
  function all() { fresh(true); if (!CACHE.all) CACHE.all = keys().map(view); return CACHE.all; }
  function opps() {
    fresh(true); if (CACHE.opps) return CACHE.opps;
    CACHE.opps = all().filter(function (v) { return v.opp && v.opp.active && v.tradable; }).sort(function (a, b) { return C().cmp(a.opp.p, b.opp.p); }); return CACHE.opps;
  }
  /* near an opportunity but not one yet: near entry, near probable floor / ceiling, awaiting confirmation, completing time correction */
  function near() {
    fresh(true); if (CACHE.near) return CACHE.near;
    var out = [];
    all().forEach(function (v) { var o = v.opp; if (!v.tradable || !o || o.active) return; var why = null;
      if (o.stage === 'pre') why = 'نزدیک محدودهٔ ورود / در انتظار تأیید';
      else if (o.stage === 'watch') why = o.near === 'floor' ? 'نزدیک کف احتمالی' : o.near === 'ceil' ? 'نزدیک سقف احتمالی' : 'تحت پایش — در انتظار تأیید';
      else if (o.tz === 'approach' && (o.near === 'floor' || o.near === 'ceil')) why = o.near === 'floor' ? 'نزدیک کف احتمالی' : 'نزدیک سقف احتمالی';
      if (why) out.push({ v: v, why: why }); });
    CACHE.near = out; return out;
  }
  function overview() {
    var by = {}; MKT.forEach(function (m) { by[m[0]] = { id: m[0], fa: m[1], n: 0, nOpp: 0, up: 0, down: 0, flat: 0, nofc: 0, risk: null, last: null, stale: 0 }; });
    all().forEach(function (v) { var g = by[v.market]; if (!g) return; g.n++; if (v.opp && v.opp.active && v.tradable) g.nOpp++;
      var f = v.fc.M || v.fc.S; if (!f || f.state === 'expired') g.nofc++; else g[f.dir || 'flat']++; if (f && f.state !== 'current') g.stale++; if (f && f.d && (!g.last || f.d > g.last)) g.last = f.d; });
    return MKT.map(function (m) { var g = by[m[0]], tot = g.up + g.down + g.flat; g.dom = !tot ? null : g.up / tot >= 0.55 ? 'up' : g.down / tot >= 0.55 ? 'down' : 'flat'; return g; }).filter(function (g) { return g.n; });
  }
  function modelSummary() {
    var n = { approved: 0, trial: 0, none: 0, stale: 0, nodata: 0 }, cl = {}, L = AV() && AV().loadRO(), degr = [];
    all().forEach(function (v) { if (!v.tradable && !/^ix:/.test(v.key)) return; var m = v.model.M; n[m.state] = (n[m.state] || 0) + 1; var c = cl[v.market] = cl[v.market] || { approved: 0, total: 0 }; c.total++; if (m.state === 'approved') c.approved++; });
    var with_ = [], without = []; Object.keys(cl).forEach(function (k) { (cl[k].approved ? with_ : without).push(MKFA[k] || k); });
    var last = L && L.hist && L.hist.length ? L.hist[L.hist.length - 1] : null;
    return { n: n, with: with_, without: without, lastEval: last ? last.at : null, lastNote: last ? last.note : null, ver: L ? L.ver : null };
  }
  function alerts() {
    var out = [], L = AV() && AV().loadRO(), now = Date.now();
    all().forEach(function (v) { var o = v.opp; if (!o || !v.tradable) return; var Lf = o.D.life || {};
      if (Lf.isNew && o.active) out.push({ t: 'new', fa: 'فرصت جدید', v: v });
      else if (o.stage === 'pre') out.push({ t: 'near', fa: 'نزدیک ورود / در انتظار تأیید', v: v });
      else if (o.stage === 'ended') out.push({ t: 'ended', fa: 'سیگنال خاتمه یافت: ' + (Lf.why || ''), v: v }); });
    if (L && L.hist) L.hist.filter(function (h) { return now - h.at < 7 * 864e5; }).forEach(function (h) { out.push({ t: 'model', fa: 'تغییر در مدل‌ها: ' + h.note, at: h.at }); });
    return out;
  }
  /* integrity: contradictions are errors, never silently shown */
  function check() {
    var bad = [], seen = {};
    all().forEach(function (v) {
      if (seen[v.aid] && seen[v.aid] !== v.key && v.key.charAt(0) === seen[v.aid].charAt(0)) bad.push({ k: 'dup-aid', key: v.key, fa: 'شناسهٔ یکتا برای دو کلید تکرار شده است: ' + v.aid }); seen[v.aid] = seen[v.aid] || v.key;
      HZ.forEach(function (z) { var f = v.fc[z[0]], m = v.model[z[0]] && v.model[z[0]].ml; if (!f || !m || f.state !== 'current' || f.st !== 'approved' || m.st !== 'approved' || !isF(m.p) || !f.dir) return;
        var md = m.p > 0.55 ? 'up' : m.p < 0.45 ? 'down' : 'flat'; if (md !== 'flat' && f.dir !== 'flat' && md !== f.dir) bad.push({ k: 'contradict', key: v.key, fa: 'دو پیش‌بینی تأییدشدهٔ متناقض برای ' + v.sym + ' در افق ' + z[2] }); });
      if (v.opp && v.opp.active && v.status.code === 'stale') bad.push({ k: 'stale-opp', key: v.key, fa: 'فرصت با داده کهنه فعال نشان داده شده: ' + v.sym });
    });
    return bad;
  }
  Hub.unified = { view: view, all: all, opps: opps, near: near, overview: overview, modelSummary: modelSummary, alerts: alerts, check: check, MKT: MKT, MKFA: MKFA, HZ: HZ, MODEL_FA: MODEL_FA, OPPFA: OPPFA, marketOf: marketOf, sig: sig };
})(typeof window !== 'undefined' ? window : this);
