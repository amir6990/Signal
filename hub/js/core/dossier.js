/* Hub.dossier — directive 47: one scenario file per asset, composed ONLY from what the engine already measured.
   Nothing here is a new forecast. It states: direction per horizon, base / bull / bear / tail with the engine's own levels,
   a timing window (flagged as context unless validated), confirmation and invalidation, evidence and uncertainty.
   Numbers that no validated model supplies are shown as "unavailable", never invented.
   Time-in-correction context comes from d47 experiment E1 (pooled, 665 assets, pre-registered): after a rebound off a trough
   inside a >=10% drawdown, P(new low within 40 sessions) was 22% / 16% / 8% for early / middle / late stage of the correction
   (tercile cuts 164 and 339 sessions since the peak; base 15.5%). Stable across halves and years; NOT significant for 20-session
   forward return, so it is context for the scenario weights, not a trading signal. Survivorship bias is uncontrolled. */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  var isF = function (x) { return typeof x === 'number' && isFinite(x); };
  var E1 = { cuts: [164, 339], newLow: [0.221, 0.159, 0.084], base: 0.155, n: 35000, src: 'd47/E1' };
  var HFA = { s: 'کوتاه‌مدت', m: 'میان‌مدت', l: 'بلندمدت' }, VFA = { up: 'صعودی', down: 'نزولی', flat: 'خنثی' };
  function pct(a, b) { return isF(a) && isF(b) && b ? (a / b - 1) : null; }
  /* position inside a correction from the bars (optional). returns null when there is no drawdown >= 10% */
  function corr(X) { if (!X || !X.n || X.n < 60) return null; var c = X.c, n = X.n, pk = 0, pki = 0, tr = 1e99, tri = 0;
    for (var t = 0; t < n; t++) { if (c[t] >= pk) { pk = c[t]; pki = t; tr = c[t]; tri = t; } if (c[t] < tr) { tr = c[t]; tri = t; } }
    var dd = 1 - c[n - 1] / pk; if (dd < 0.10) return { inCorr: false, dd: dd };
    var tau = n - 1 - pki, st = tau < E1.cuts[0] ? 0 : tau < E1.cuts[1] ? 1 : 2, b = c[n - 1] / tr - 1;
    return { inCorr: true, dd: dd, tau: tau, stage: st, stageFa: ['اوایل اصلاح', 'میانهٔ اصلاح', 'اواخر اصلاح'][st], bounce: b, sinceLow: n - 1 - tri,
      pNewLow: b >= 0.05 ? E1.newLow[st] : null }; }
  function of(r, X) { if (!r) return null; var L = r.lv || {}, H = r.hzv || {}, px = r.px, out = { key: r.key || null, sym: r.sym, px: px, date: r.date, status: r.stFa || r.st, why: r.why, caveats: [] };
    if (r.dataState && r.dataState !== 'fresh') out.caveats.push('داده کهنه یا ناقص است؛ سناریوها قابل اتکا نیستند.');
    out.dir = ['s', 'm', 'l'].map(function (h) { var v = H[h]; return v ? { h: h, hFa: HFA[h], view: v.view, viewFa: VFA[v.view] || '—', code: v.code, actionable: v.code === 'ok', fa: v.fa || '' } : { h: h, hFa: HFA[h], view: null, viewFa: '—', code: null, actionable: false, fa: '' }; });
    var up = L.tp && L.tp.length ? L.tp : (L.ceil || []), dn = L.dnTp || [], tail = dn.length ? dn[dn.length - 1] : (isF(L.dn) ? L.dn : null);
    var mk = function (name, lvls, note) { return { name: name, levels: lvls.filter(isF), movePct: lvls.filter(isF).map(function (v) { return pct(v, px); }), note: note }; };
    out.scen = { base: mk('پایه', [L.up, L.ceil && L.ceil[0]], 'دامنهٔ میان سطح پایین و سقف نزدیک بدون شکست؛ احتمال عددی ندارد.'),
      bull: mk('صعودی', up.slice(0, 3), 'اهداف مهندسی‌شدهٔ موتور؛ پس از تأیید برقرار می‌شود.'),
      bear: mk('نزولی', [L.dn], 'کف مرجع موتور در سناریوی نزولی.'),
      tail: mk('ریسک دُم', isF(tail) ? [tail] : [], 'دورترین سطح نزولی موتور؛ نه پیش‌بینی بلکه حد بدترین حالت.') };
    var gated = out.dir.some(function (d) { return d.actionable; });
    out.prob = gated ? 'احتمال بر پایهٔ مدل تأییدشده در جدول افق‌ها' : 'احتمال عددی قابل ارائه نیست: مدل جهت برای این دارایی تأیید نشده است.';
    out.timing = L.win && L.win.from ? { from: L.win.from, to: L.win.to, validated: false, note: 'پنجرهٔ زمانی بافت است، نه تضمین برگشت: در آزمون تاریخی پنجره‌های چرخه‌ای/فیبوناچی برتری ثابت‌شده نداشتند.' } : null;
    out.confirm = [isF(L.brkLv) ? L.brkLv : (L.ceil && isF(L.ceil[0]) ? L.ceil[0] : null)].filter(isF).map(function (v) { return 'بسته‌شدن قیمت بالای ' + v; }).concat(L.buy && L.buy.length ? ['ورود فقط در محدودهٔ ' + L.buy.map(function (v) { return Math.round(v); }).join(' تا ')] : []);
    out.invalid = [ isF(L.stop) ? 'حد ضرر ' + L.stop : null, isF(L.tzInv) ? 'ابطال زمانی/قیمتی بالای ' + L.tzInv : null].filter(Boolean);
    var cc = corr(X); if (!cc && r.cc) cc = r.cc.tau != null ? { inCorr: true, dd: r.cc.dd, tau: r.cc.tau, stage: r.cc.st, stageFa: ['اوایل اصلاح', 'میانهٔ اصلاح', 'اواخر اصلاح'][r.cc.st], bounce: r.cc.b, pNewLow: r.cc.b >= 0.05 ? E1.newLow[r.cc.st] : null } : { inCorr: false, dd: r.cc.dd }; out.correction = cc; out.invalidBear = isF(L.inv) ? 'دید نزولی با بسته‌شدن بالای ' + L.inv + ' باطل می‌شود.' : null;
    if (cc && cc.inCorr) { out.caveats.push('اصلاح ' + Math.round(cc.dd * 100) + '٪ از قله؛ ' + cc.tau + ' جلسه از قله گذشته (' + cc.stageFa + ').');
      if (cc.pNewLow != null) out.caveats.push('بازگشت ' + Math.round(cc.bounce * 100) + '٪ از کف، پایان اصلاح را ثابت نمی‌کند: در پژوهش تاریخی ' + Math.round(cc.pNewLow * 100) + '٪ از چنین بازگشت‌ها در این مرحله ظرف ۴۰ جلسه کف جدید ثبت کردند (نرخ پایه ' + Math.round(E1.base * 100) + '٪؛ نمونهٔ تجمیعی، نه ویژهٔ این دارایی).'); }
    out.evidence = { bt: r.bt || null, conf: r.conf, tier: r.tierFa || r.tier, st: r.stFa };
    out.uncertainty = [r.st !== 'ok' && r.st !== 'approved' ? 'اعتبار مستقل دارایی تأیید نشده' : null, !gated ? 'هیچ افقی «قابل اقدام» نیست' : null, 'سوگیری بقا در داده‌های تاریخی کنترل نشده است'].filter(Boolean);
    return out; }
  Hub.dossier = { of: of, corr: corr, E1: E1 };
  if (typeof module !== 'undefined' && module.exports) module.exports = Hub.dossier;
})(typeof window !== 'undefined' ? window : globalThis);
