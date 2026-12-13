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
  function sig() { var c = C() && C().get(), n = AV() && AV().nowRO(), l = AV() && AV().loadRO(); var lp = Hub.util.store.getRO ? Hub.util.store.getRO('hub.livepx.v1', null) : null; return [c && c.at, n && n.at, l && l.ver, lp && lp.at, Math.floor(Date.now() / 6e5), (Hub.live && Hub.live.ver) || 0, (function () { try { var m = Hub.modellab && Hub.modellab.KEY && Hub.util.store.getRO ? Hub.util.store.getRO(Hub.modellab.KEY, null) : null; return m ? (m.ver || '') + ':' + ((m.mat && m.mat.at) || '') : 0; } catch (e) { return 0; } })()].join('|'); }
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
      st: a.st && a.st.T1 || 'none', sel: x.sel || null, skill: isF(x.skillH) ? x.skillH : null, ece: isF(x.ece) ? x.ece : null, oos: T && T.oos || null, fam: a.fam, ver: a.ver, ext: !!a.ext, n: a.n || null, ev: isF(a.ev) ? a.ev : null };
  }
  /* the one selected model of an asset × horizon. Only existing grades decide: approved / trial / none — «none» is a valid answer. */
  var TIERFA = { 1: 'تأییدشده و قابل استفاده', 2: 'آزمایشی — برای تصمیم معاملاتی قابل استفاده نیست', 3: 'تحت پایش — نیازمند شواهد بیشتر', 4: 'مردود یا غیرفعال' };
  var TIERSH = { 1: 'تأییدشده', 2: 'آزمایشی', 3: 'تحت پایش', 4: 'مردود/غیرفعال' };
  /* the one classification every page uses (d41): 1 approved & usable · 2 trial · 3 monitoring · 4 rejected / inactive */
  function model(key, hz, f) {
    var ml = Hub.modellab && Hub.modellab.forKey ? Hub.modellab.forKey(key, hz) : null, D = datesInfo();
    if (!f) { var ap = ml && ml.st === 'approved'; return { state: ap ? 'approved' : 'nodata', fa: ap ? MODEL_FA.approved : MODEL_FA.nodata, sel: ml && ml.fa || null, ml: ml, tier: ap ? 3 : 4, tierFa: TIERFA[ap ? 3 : 4], why: ap ? 'مدل آزمایشگاه تأیید کرده اما پیش‌بینی افق‌ها برای این دارایی منتشر نشده' : 'پیش‌بینی ندارد (علت در «پوشش داده»)' }; }
    var st = f.state === 'expired' ? 'stale' : f.st === 'approved' ? 'approved' : f.st === 'trial' ? 'trial' : 'none', tier = st === 'approved' ? 1 : st === 'trial' ? 2 : st === 'stale' ? 3 : 4, why = '';
    if (f.ext && st === 'approved') { st = 'trial'; tier = 2; }
    if (tier === 1 && f.state === 'stale') { tier = 3; why = 'داده پیش‌بینی کهنه است'; }
    if (tier === 1 && D && D.needRetest) { tier = 3; why = 'پس از پایان دورهٔ آزمون مدل داده‌ٔ جدید آمده و هنوز آزمون مجدد نشده است'; }
    if (tier === 1 && isF(f.ev) && f.ev <= 0) { tier = 3; why = 'پس از هزینهٔ معامله و لغزش، بازده موردانتظار معامله استاندارد مثبت نیست'; }
    if (tier === 2) why = f.ext ? 'تاریخچهٔ کوتاه (خارج از پنل اعتبارسنجی)' : 'آزمون‌های تأیید کامل نشده'; if (tier === 4 && !why) why = 'هیچ مدلی از نرخ پایه بهتر نبود'; if (st === 'stale') why = why || 'افق پیش‌بینی پایان یافته';
    return { state: st, fa: MODEL_FA[st], sel: f.sel, skill: f.skill, ece: f.ece, oos: f.oos, ev: f.ev, ext: f.ext, tier: tier, tierFa: TIERFA[tier], why: why, alt: ml && ml.fa && ml.st ? { fa: ml.fa, st: ml.st } : null, ml: ml };
  }

  /* opportunity: only the central decision, life stage decides what is «active» */
  var OPPFA = { confirmed: 'تأییدشده', progress: 'فعال', pre: 'در انتظار تأیید', watch: 'تحت پایش', ended: 'منقضی', none: null };
  function opportunity(key, r) {
    if (!r) return null; var D = C().decision(Object.assign({ key: key }, r), { C: C().get(), noLedger: true }); if (!D) return null;
    var P = C().present(Object.assign({ key: key }, r)), k = D.stage, act = (k === 'confirmed' || k === 'progress') && r.st !== 'rej' && r.st !== 'exp' && r.st !== 'nodata' && D.a9 !== 'none';   // valid = confirmed or in progress only; pre-alerts and watch are «waiting»; a decision of «عدم اقدام» is never an opportunity (2026-12-13: the bot listed «no action» items as trading opportunities)
    var statusFa = k === 'confirmed' ? 'تأییدشده' : k === 'progress' ? 'فعال' : k === 'pre' || k === 'watch' ? 'در انتظار' : k === 'ended' ? 'منقضی' : 'نامعتبر';
    return { active: act, stage: k, statusFa: statusFa, a9: D.a9, a9Fa: D.a9Fa, side: D.life && D.life.side || 'buy', why: D.life && D.life.why || r.why || '', e: D.life && D.life.e || null,
      buy: P.buy, stop: P.stop, tp: P.tp, up: P.up, inv: P.inv, rr: P.rr, conf: P.conf, rank: P.rank, hz: r.hz || null, hzc: r.hzc || 'M', av: (r.hzv && r.hzv[String(r.hzc || 'M').toLowerCase()] || {}).av || null, px: P.px, near: r.near || null, tz: r.tzState || null, p: P, D: D };
  }

  function lazy(o, name, fn) { var v, done = false; Object.defineProperty(o, name, { enumerable: true, get: function () { if (!done) { v = fn(); done = true; } return v; } }); }
  function lazyHz(fn) { var o = {}; HZ.forEach(function (z) { lazy(o, z[0], function () { return fn(z[0]); }); }); return o; }
  function view(key) {
    fresh(); var v = CACHE.views[key]; if (v) return v;
    var Cc = C(), CC = CACHE.C, r = CC && CC.by ? CC.by[key] || null : null, M = CACHE.M, a = M && M.A[Cc.aidOf(key)];
    var cls = r ? r.cls : a ? a.cls : null;
    v = { key: key, aid: Cc.aidOf(key), sym: r ? r.sym : a ? a.sym : key.replace(/^[a-z]+:/, ''), name: a && a.name || (r && r.sym) || key, cls: cls, market: marketOf(key, cls), px: r ? r.px : null };
    // heavy parts are computed on first use and memoised for this data version (one join per data load, not per render)
    lazy(v, 'live', function () { return Hub.live && Hub.live.get ? Hub.live.get(key) : null; });
    lazy(v, 'status', function () { return Cc.status(key, CC); });
    lazy(v, 'fc', function () { var F = {}; HZ.forEach(function (z) { F[z[0]] = forecast(key, z[0]); }); return F; });
    lazy(v, 'model', function () { var Mo = {}; HZ.forEach(function (z) { Mo[z[0]] = model(key, z[0], v.fc[z[0]]); }); return Mo; });
    lazy(v, 'opp', function () { return r && r.st !== 'nodata' && !(r.tier === 'none' && !r.held && r.sell !== 'confirmed' && !r.cyc && !r.cy && r.st !== 'exp') ? opportunity(key, r) : null; });
    lazy(v, 'main', function () { return r && r.hzc && v.fc[r.hzc] ? r.hzc : 'M'; });
    lazy(v, 'cov', function () { return coverage(v, r); });
    lazy(v, 'src', function () { return r && v.opp ? oppSource(r) : null; });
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
    CACHE.opps = all().filter(function (v) { return v.opp && v.opp.active && v.tradable && !(v.live && v.live.block); }).sort(function (a, b) { return C().cmp(a.opp.p, b.opp.p); }); return CACHE.opps;   /* one quality rank across all assets and horizons; horizon is only an attribute (directive 46) */
  }
  /* near an opportunity but not one yet: near entry, near probable floor / ceiling, awaiting confirmation, completing time correction */
  function near() {
    fresh(true); if (CACHE.near) return CACHE.near;
    var out = [];
    all().forEach(function (v) { var o = v.opp; if (!v.tradable || !o || o.active || (v.live && v.live.block)) return; var why = null;
      if (o.stage === 'pre') why = 'نزدیک محدودهٔ ورود / در انتظار تأیید';
      else if (o.stage === 'watch') why = o.near === 'floor' ? 'نزدیک کف احتمالی' : o.near === 'ceil' ? 'نزدیک سقف احتمالی' : 'تحت پایش — در انتظار تأیید';
      else if (o.tz === 'approach' && (o.near === 'floor' || o.near === 'ceil')) why = o.near === 'floor' ? 'نزدیک کف احتمالی' : 'نزدیک سقف احتمالی';
      if (why) out.push({ v: v, why: why }); });
    CACHE.near = out; return out;
  }
  /* confirmed = the central decision's price structure is confirmed (stage confirmed / in progress) on fresh data with a live plan.
     valid = it ALSO passed every validity gate (= opps()). The rest are listed with the exact gate that failed; they are NOT trading opportunities. */
  function gateOf(r) {
    var z = r && r.hzv && r.hzv[String(r.hzc || 'M').toLowerCase()], av = z && z.av, code = z ? z.code : null;
    if (code === 'noasset') { if (!av) return { code: 'notrades', fa: 'استراتژی منتخب بازار برای این دارایی در تاریخچه هیچ معاملهٔ آزمون‌پذیر ندارد' };
      if (av.n < AVN.n || av.on < AVN.oos) return { code: 'smallSample', fa: 'آزمون مستقل دارایی: فقط ' + faN(av.n) + ' معامله در تاریخچه (لازم ' + faN(AVN.n) + ') و ' + faN(av.on) + ' برون‌نمونه (لازم ' + faN(AVN.oos) + ')', n: av.n, on: av.on };
      return { code: 'assetFail', fa: 'آزمون مستقل دارایی رد شد (برون‌نمونه منفی، هزینهٔ دوبرابر یا کنترل آزمون‌های چندگانه)', n: av.n, on: av.on }; }
    if (r && r.st === 'nodata') return { code: 'nodata', fa: 'دادهٔ کافی یا تازه ندارد' };
    if (r && r.st === 'exp') return { code: 'ended', fa: 'طرح قبلی منقضی یا ابطال شد' };
    if (code === 'down') return { code: 'down', fa: 'دید نزولی؛ استراتژی فروش هنوز آزموده نشده' };
    if (code === 'nocond') return { code: 'nocond', fa: 'شرط ورود استراتژی آزموده‌شده برقرار نیست یا تأیید کافی ندارد' };
    if (code === 'nobt') return { code: 'nobt', fa: 'استراتژی آزموده‌شده‌ای برای این بازار و افق نیست' };
    if (code === 'review') return { code: 'review', fa: 'بلوک آخر یا رژیم فعلی ضعیف است' };
    if (code === 'nodata') return { code: 'nodata', fa: 'دادهٔ کافی یا تازه ندارد' };
    return { code: 'other', fa: String(r && r.why || 'شرط دیگری برقرار نیست').slice(0, 160) };
  }
  var AVN = { n: 20, oos: 8 };
  var faN = function (x) { return String(x).replace(/[0-9]/g, function (c) { return '۰۱۲۳۴۵۶۷۸۹'[c]; }); };   // mirrors the asset-level test in tradeengine.js (AV); shown, never applied here
  /* confirmed structure whose central decision is «عدم اقدام» (e.g. a confirmed sell signal for an asset you do not hold): information for holders, not a trade */
  function noAct(v) { var o = v && v.opp; return !!(o && (o.stage === 'confirmed' || o.stage === 'progress') && o.a9 === 'none'); }
  function noActGate(v) { var w = v.opp && v.opp.D && v.opp.D.a9Why; return { code: 'noaction', fa: 'تصمیم مرکزی «عدم اقدام» است' + (w ? ': ' + String(w).slice(0, 140) : '') }; }
  function confirmed() {
    fresh(true); if (CACHE.conf) return CACHE.conf; var CC = CACHE.C, out = [];
    all().forEach(function (v) { var o = v.opp, r = CC && CC.by ? CC.by[v.key] : null; if (!o || !r || !v.tradable || (v.live && v.live.block)) return;
      if (o.stage !== 'confirmed' && o.stage !== 'progress') return;
      if (r.st === 'exp' || r.st === 'nodata' || (r.lv && r.lv.cx) || /^طرح لغو شد/.test(r.why || '')) return;   // plan cancelled (price passed the stop) or expired
      if (v.status && (v.status.code === 'stale' || v.status.code === 'nodata')) return;
      out.push({ v: v, valid: !!o.active, side: o.side === 'sell' || o.a9 === 'sell' || o.a9 === 'close' || r.sell === 'confirmed' ? 'sell' : 'buy', gate: o.active ? { code: 'ok', fa: 'همهٔ دروازه‌های اعتبار را گذرانده' } : noAct(v) ? noActGate(v) : gateOf(r) }); });
    out.sort(function (a, b) { return (b.valid - a.valid) || C().cmp(a.v.opp.p, b.v.opp.p); });
    CACHE.conf = out; return out;
  }
  /* why there is no valid opportunity: every tradable asset with a central record, counted by the FIRST gate it fails */
  function blockers() {
    fresh(true); if (CACHE.blk) return CACHE.blk; var CC = CACHE.C, by = {}, n = 0, valid = 0, trades = [];
    all().forEach(function (v) { var r = CC && CC.by ? CC.by[v.key] : null; if (!r || !v.tradable) return; n++; if (v.opp && v.opp.active) { valid++; return; }
      var g = noAct(v) ? noActGate(v) : gateOf(r); if (g.code === 'noaction') g = { code: 'noaction', fa: 'ساختار تأییدشده، اما تصمیم مرکزی «عدم اقدام» (مثلاً سیگنال فروش برای دارایی‌ای که ندارید)' }; (by[g.code] = by[g.code] || { code: g.code, n: 0, fa: g.code === 'smallSample' ? 'سابقهٔ خود دارایی برای آزمون مستقل کافی نیست (کمتر از ' + faN(AVN.n) + ' معامله یا ' + faN(AVN.oos) + ' برون‌نمونه)' : g.code === 'other' ? 'سایر شرایط' : g.fa }).n++;
      if (g.n != null) trades.push(g.n); });
    trades.sort(function (a, b) { return a - b; });
    CACHE.blk = { n: n, valid: valid, rows: Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.n - a.n; }), need: AVN, medTrades: trades.length ? trades[Math.floor(trades.length / 2)] : null, reach: trades.filter(function (x) { return x >= AVN.n; }).length, confirmed: confirmed().length };
    return CACHE.blk;
  }
  function overview() {
    /* direction of each asset: the 20-session forecast when its direction model is published, else the 5-session one. A forecast WITHOUT a direction
       target (the direction model was rejected for that family × horizon, so only range / risk targets are published) is counted as «nodir» —
       it is NOT a neutral reading. Until 2026-12-09 it was counted as «خنثی», which showed e.g. 659 «neutral» shares that simply had no direction model. */
    var by = {}; MKT.forEach(function (m) { by[m[0]] = { id: m[0], fa: m[1], n: 0, nOpp: 0, nConf: 0, up: 0, down: 0, flat: 0, nodir: 0, nofc: 0, dirOk: 0, dirTrial: 0, hz: { S: 0, M: 0 }, risk: null, last: null, stale: 0 }; });
    var cf = {}; confirmed().forEach(function (x) { cf[x.v.key] = 1; });
    all().forEach(function (v) { var g = by[v.market]; if (!g) return; g.n++; if (v.opp && v.opp.active && v.tradable) g.nOpp++; if (cf[v.key]) g.nConf++;
      var live = function (x) { return x && x.state !== 'expired'; }, hz = live(v.fc.M) && v.fc.M.dir ? 'M' : live(v.fc.S) && v.fc.S.dir ? 'S' : null, f = hz ? v.fc[hz] : (v.fc.M || v.fc.S);
      if (!f || f.state === 'expired') g.nofc++; else if (!hz) g.nodir++; else { g[f.dir]++; g.hz[hz]++; if (v.model[hz] && v.model[hz].tier === 1) g.dirOk++; else g.dirTrial++; }
      if (f && f.state !== 'current') g.stale++; if (f && f.d && (!g.last || f.d > g.last)) g.last = f.d; });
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

  /* ---- d41: why a forecast is missing — exact cause with numbers (sessions held / needed, first and last date) instead of «داده ناکافی» ---- */
  var NEED = { feat: 260, ext: 300, panel: 750 };
  /* a forecast model counts as «awaiting retest» only when its last refit is older than the refit cadence it was validated with.
     The walk-forward that approved the AMMIM models (d34 pre-registration) refits every 120 sessions (markets 60), so forecasts made up to that far
     after a refit ARE the tested regime; d37 allows a monthly refit (ammim-refit.yml, self-scheduling). 35 = one month + 5 days slack: stricter than what was tested.
     Until 2026-12-09 this was 3 days, which demoted every approved model for ~27 days of each month. */
  var RETEST_DAYS = 35;   // features use 250-session windows; 300 = scored with the family model (never above «trial»); 750 = member of the validation panel
  function shamsiOf(d) { var TE = Hub.tradeEngine; if (!d) return '—'; try { if (TE && TE.shamsi) return TE.shamsi(d); } catch (e) { /* fall through */ } var s = String(d); return s.slice(0, 4) + '/' + s.slice(4, 6) + '/' + s.slice(6, 8); }
  function histOf(key) {   // sessions actually stored for a share / fund: count, first and last date, internal gaps longer than 10 calendar days
    var m = /^s:(.+)$/.exec(key); if (!m) return null; var S = Hub.util.store.getRO ? Hub.util.store.getRO('hub.sigstocks.v1', null) : null, d = S && S.data && S.data[m[1]], px = d && d.px; if (!px) return null;
    var rows = px.__p === 1 ? px.r.map(function (a) { return { date: a[px.k.indexOf('date')], live: px.k.indexOf('live') >= 0 ? a[px.k.indexOf('live')] : 0 }; }) : px; rows = rows.filter(function (r) { return r && !r.live && r.date; });
    var gaps = 0; for (var i = 1; i < rows.length; i++) { var a = String(rows[i - 1].date), b = String(rows[i].date); if ((Date.UTC(+b.slice(0, 4), +b.slice(4, 6) - 1, +b.slice(6, 8)) - Date.UTC(+a.slice(0, 4), +a.slice(4, 6) - 1, +a.slice(6, 8))) / 864e5 > 10) gaps++; }
    return rows.length ? { n: rows.length, first: rows[0].date, last: rows[rows.length - 1].date, gaps: gaps } : { n: 0, first: null, last: null, gaps: 0 };
  }
  function coverage(v, r) {
    var N = AV() && AV().nowRO(), o = N && N.by[v.key], n = r && isF(r.n) ? r.n : null, H = histOf(v.key); if (H && H.n) n = H.n;
    var out = { code: 'ok', n: n, first: H && H.first || null, last: H && H.last || (r && r.date) || null, gaps: H ? H.gaps : null, need: NEED.ext, ext: !!(o && o.ext), fa: '', action: '' };
    var have = Object.keys(o && o.h || {}).length; var last = out.last ? shamsiOf(out.last) : '—', span = out.first ? ' (از ' + shamsiOf(out.first) + ' تا ' + last + ')' : '';
    if (/^ix:/.test(v.key)) { out.code = 'ref'; out.fa = 'شاخص مرجع تحلیلی است؛ پیش‌بینی قیمتی برای آن منتشر نمی‌شود.'; return out; }
    if (have) { out.code = o.ext ? 'ext' : 'ok'; out.fa = o.ext ? 'پیش‌بینی با مدل اعتبارسنجی‌شدهٔ گروه محاسبه شده؛ تاریخچهٔ این دارایی (' + (n != null ? n + ' جلسه' : '—') + span + ') کمتر از ' + NEED.panel + ' جلسهٔ لازم برای عضویت در پنل اعتبارسنجی است، پس حداکثر «آزمایشی» است.' : 'در پنل اعتبارسنجی (' + (n != null ? n + ' جلسه' : '') + span + ').'; return out; }
    if (v.cls === 'option') { out.code = 'notmodelled'; out.fa = 'اختیار معامله مدل پیش‌بینی قیمتی ندارد (فقط ابزار قیمت‌گذاری/استراتژی).'; return out; }
    if (n != null && n < NEED.feat) { out.code = 'short'; var left = NEED.feat - n; out.fa = 'فقط ' + n + ' جلسهٔ معاملاتی' + span + '؛ ویژگی‌های مدل پنجرهٔ ۲۵۰ جلسه‌ای دارند و حداقل ' + NEED.feat + ' جلسه لازم است. حدود ' + left + ' جلسهٔ دیگر (≈ ' + Math.ceil(left / 5) + ' هفته) تا امکان پیش‌بینی.'; out.action = 'منتظر تکمیل تاریخچه'; return out; }
    if (n != null && n < NEED.ext) { out.code = 'short'; var l2 = NEED.ext - n; out.fa = n + ' جلسه' + span + '؛ برای پیش‌بینی با مدل گروه ' + NEED.ext + ' جلسه لازم است؛ ' + l2 + ' جلسهٔ دیگر.'; out.action = 'منتظر تکمیل تاریخچه'; return out; }
    if (n != null) { out.code = 'pending'; out.fa = 'تاریخچه کافی است (' + n + ' جلسه' + span + ') اما این دارایی هنوز در خروجی مدل‌ها نیست: در آخرین انتشار مدل‌ها وارد نشده است (یا گروه آن، مثل صندوق‌های درآمد ثابت، مدل پیش‌بینی ندارد).'; out.action = 'نیاز به انتشار/اجرای دوبارهٔ مدل‌ها'; return out; }
    out.code = 'unknown'; out.fa = 'سابقهٔ این دارایی روی این دستگاه یافت نشد؛ «به‌روزرسانی همه» را اجرا کنید.'; out.action = 'به‌روزرسانی داده'; return out;
  }
  /* the four dates that were being confused: last data session · model test window end · model fit/publish time · forecast calculation time */
  function datesInfo() {
    var L = AV() && AV().loadRO(), N = AV() && AV().nowRO(), dataTo = null, fcFor = null; if (!L || !N) return null;
    Object.keys(N.by).forEach(function (k) { var o = N.by[k]; Object.keys(o.h || {}).forEach(function (h) { var d = o.h[h].d; if (d && (!fcFor || d > fcFor)) fcFor = d; }); });
    var test = L.dataTo || null, out = { lastData: fcFor, testTo: test, fitAt: L.at || null, forecastAt: N.at || null, gapDays: fcFor ? ageDays(fcFor) : null, testGapDays: test && fcFor ? Math.round((Date.UTC(+String(fcFor).slice(0, 4), +String(fcFor).slice(4, 6) - 1, +String(fcFor).slice(6, 8)) - Date.UTC(+String(test).slice(0, 4), +String(test).slice(4, 6) - 1, +String(test).slice(6, 8))) / 864e5) : null };
    out.needRetest = !!(out.testGapDays != null && out.testGapDays > RETEST_DAYS); out.stale = out.gapDays != null && out.gapDays > 6; out.retestDays = RETEST_DAYS;
    out.testNote = out.testGapDays != null && out.testGapDays > 0 && !out.needRetest ? 'مدل‌ها تا ' + shamsiOf(out.testTo) + ' بازبرازش شده‌اند (' + out.testGapDays + ' روز پیش از آخرین داده)؛ این فاصله داخل بازه‌ای است که آزمون Walk-Forward همین مدل‌ها را با آن سنجیده (بازبرازش هر ۶۰ تا ۱۲۰ جلسه)؛ بازبرازش ماهانه خودکار است.' : null;
    out.fa = 'آخرین جلسهٔ داده: ' + shamsiOf(out.lastData) + ' · پایان دورهٔ آزمون مدل: ' + shamsiOf(out.testTo) + ' · زمان برازش/انتشار مدل: ' + (out.fitAt ? new Date(out.fitAt).toLocaleDateString('fa-IR') : '—') + ' · زمان محاسبهٔ پیش‌بینی: ' + (out.forecastAt ? new Date(out.forecastAt).toLocaleString('fa-IR') : '—');
    out.warn = out.stale ? 'داده ' + out.gapDays + ' روز قدیمی است؛ پیش‌بینی‌ها بر پایهٔ آخرین جلسهٔ داده‌اند، نه امروز.' : out.needRetest ? 'آخرین بازبرازش مدل‌های پیش‌بینی افق‌ها ' + out.testGapDays + ' روز پیش از آخرین داده است (بیش از ' + RETEST_DAYS + ' روز مجاز)؛ تا بازبرازش بعدی، پیش‌بینی‌های افق حداکثر «تحت پایش» است. این به فرصت‌های معاملاتی ربطی ندارد.' : null; return out;
  }
  /* where an opportunity comes from and what backs it — independent of the horizon forecasts */
  function oppSource(r) {
    if (!r) return null; var bt = r.bt, s = 'موتور معاملاتی مرکزی (ساختار قیمت، سطوح ورود/حد ضرر/هدف)'; if (r.hzc) s += ' · افق ' + ({ S: 'کوتاه‌مدت', M: 'میان‌مدت', L: 'بلندمدت' }[r.hzc] || r.hzc);
    var back = bt && isF(bt.n) ? 'بک‌تست ساختاری: ' + bt.n + ' سیگنال، نرخ برخورد هدف ' + (isF(bt.hit) ? Math.round(bt.hit * 1000) / 10 + '٪' : '—') + (bt.oos && isF(bt.oos.n) ? '؛ خارج از نمونه: ' + bt.oos.n + ' سیگنال، PF ' + (isF(bt.oos.pf) ? bt.oos.pf : '—') + '، میانگین R ' + (isF(bt.oos.avgR) ? bt.oos.avgR : '—') : '') : 'بک‌تست ساختاری ثبت نشده';
    return { engine: s, backing: back, asOf: r.date || null };
  }
  /* Funnel: every stage from «tracked» to «valid trading opportunity», with the reason for each exclusion. One place, one timestamp. */
  function funnel() {
    var all_ = all(), F = { at: Date.now(), tracked: all_.length, tradable: 0, enoughHistory: 0, validForecast: 0, approved: 0, approvedAwaitingRetest: 0, approvedCostBlocked: 0, trial: 0, noEdge: 0, opportunities: 0, near: 0, excluded: { short: 0, pending: 0, notmodelled: 0, unknown: 0, other: 0 }, byHorizon: {}, byMarket: {}, dates: datesInfo() };
    HZ.forEach(function (z) { F.byHorizon[z[0]] = { forecast: 0, approved: 0, awaitingRetest: 0, costBlocked: 0, trial: 0, none: 0, _sk: [], _ev: [], _ece: [], _oos: [] }; });
    all_.forEach(function (v) {
      var m = F.byMarket[v.market] || (F.byMarket[v.market] = { tracked: 0, forecast: 0, approved: 0, opps: 0 }); m.tracked++; if (v.tradable) F.tradable++;
      var has = false, ap = false, aw = false, tr = false, cb = false;
      HZ.forEach(function (z) { var h = z[0], f = v.fc[h], mo = v.model[h], B = F.byHorizon[h]; if (!f) return; has = true; B.forecast++;
        if (mo.tier === 1) { B.approved++; ap = true; if (isF(mo.skill)) B._sk.push(mo.skill); if (isF(mo.ev)) B._ev.push(mo.ev); if (isF(mo.ece)) B._ece.push(mo.ece); if (mo.oos && mo.oos.rows) B._oos.push(mo.oos.rows); } else if (mo.tier === 3 && /هزینهٔ معامله/.test(mo.why || '')) { B.costBlocked++; cb = true; } else if (mo.tier === 3) { B.awaitingRetest++; aw = true; } else if (mo.tier === 2) { B.trial++; tr = true; } else B.none++; });
      if (has) { F.validForecast++; F.enoughHistory++; m.forecast++; if (ap) { F.approved++; m.approved++; } else if (cb) F.approvedCostBlocked = (F.approvedCostBlocked || 0) + 1; else if (aw) F.approvedAwaitingRetest++; else if (tr) F.trial++; else F.noEdge++; }
      else { var c = v.cov && v.cov.code; if (c === 'pending') { F.enoughHistory++; F.excluded.pending++; } else if (F.excluded[c] != null) F.excluded[c]++; else F.excluded.other++; }
    });
    var med = function (a) { a = a.slice().sort(function (x, y) { return x - y; }); return a.length ? a[Math.floor(a.length / 2)] : null; };
    HZ.forEach(function (z) { var B = F.byHorizon[z[0]]; B.skillMed = med(B._sk); B.evMed = med(B._ev); B.eceMed = med(B._ece); B.oosRows = med(B._oos); delete B._sk; delete B._ev; delete B._ece; delete B._oos; });
    var O = opps(); F.opportunities = O.length; F.near = near().length; O.forEach(function (v) { var m = F.byMarket[v.market]; if (m) m.opps++; });
    return F;
  }
  function viewOf(p) { var al = all(), k = p.key, v = k ? al.filter(function (x) { return x.key === k; })[0] : null; return v || al.filter(function (x) { return x.sym === p.asset || x.name === p.asset; })[0] || null; }
  /* the recommendation of ONE position: the central decision of the held asset, mapped to five outputs. A price fall alone never produces SELL and a price rise alone never
     produces HOLD — the central decision rests on thesis validity, forecast validity, trend and reward/risk. Stale data blocks any action. */
  function position(p) {
    var v = viewOf(p), o = { p: p, v: v, rec: 'NA', why: 'این دارایی در سامانه شناسایی نشد؛ نماد را با فهرست سامانه تطبیق دهید.' }; if (!v) return o;
    var Cn = C().get(), r = Cn && Cn.by ? Cn.by[v.key] : null, st = v.status; o.key = v.key; o.px = v.live && isF(v.live.px) ? v.live.px : (r && r.px); if (!r) { o.why = 'رکورد مرکزی این دارایی نیست.'; return o; }
    if (!isF(o.px)) { o.why = 'قیمت در دسترس نیست؛ توصیه‌ای صادر نمی‌شود.'; return o; }
    if (st && (st.code === 'stale' || st.code === 'nodata')) { o.why = 'قیمت/داده کهنه است؛ روی قیمت قدیمی توصیه خرید یا فروش صادر نمی‌شود. ' + (st.cause || ''); return o; }
    var D = C().decision(Object.assign({ key: v.key }, r, { held: true }), { C: Cn, noLedger: true }); if (!D) { o.why = 'تصمیم مرکزی در دسترس نیست.'; return o; }
    var a = D.a9, ok = r.st === 'ok'; o.a9 = a; o.a9Fa = D.a9Fa; o.why = (D.why || (D.life && D.life.why) || D.a9Fa || '');
    o.rec = a === 'sell' || a === 'close' ? 'SELL' : a === 'reduce' || a === 'tp' ? 'REDUCE' : a === 'scale' && ok ? 'ADD' : 'HOLD';
    if (isF(+p.stop) && +p.stop > 0 && o.px <= +p.stop) { o.rec = 'SELL'; o.stopHit = true; o.why = 'قیمت ' + o.px + ' به حد ضرر ثبت‌شدهٔ شما (' + p.stop + ') رسید یا زیر آن است: خروج.'; }
    var L = r.lv || {}; o.stop = isF(+p.stop) && +p.stop > 0 ? Math.max(+p.stop, isF(L.stop) ? L.stop : 0) : (isF(L.stop) ? L.stop : null); o.tp = (L.tp || []).slice(0, 3); return o; }
  Hub.unified = { position: position, funnel: funnel, TIERFA: TIERFA, TIERSH: TIERSH, coverage: coverage, datesInfo: datesInfo, oppSource: oppSource, histOf: histOf, NEED: NEED, view: view, all: all, opps: opps, near: near, overview: overview, confirmed: confirmed, blockers: blockers, gateOf: gateOf, RETEST_DAYS: RETEST_DAYS, modelSummary: modelSummary, alerts: alerts, check: check, MKT: MKT, MKFA: MKFA, HZ: HZ, MODEL_FA: MODEL_FA, OPPFA: OPPFA, marketOf: marketOf, sig: sig };
})(typeof window !== 'undefined' ? window : this);
