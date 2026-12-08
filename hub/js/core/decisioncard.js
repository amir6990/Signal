/* Hub.decide — directive 48: the Investment Decision Engine front: one coverage matrix + one 12-field card per opportunity.
   It adds NO new model and NO new rank: the order is the central quality rank (Hub.central.cmp via Hub.unified.opps()),
   which already requires a validated model (tier 1), fresh data, EV > 0 after cost and a live entry. Experimental = everything else, kept apart. */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  var isF = function (x) { return typeof x === 'number' && isFinite(x); };
  var CLS = [['bourse', 'سهام بورس/فرابورس', function (v) { return v.market === 'bourse' && v.cls !== 'option'; }], ['fund', 'صندوق‌های سرمایه‌گذاری', function (v) { return v.market === 'fund'; }],
    ['gold', 'طلا و سکه', function (v) { return v.market === 'gold'; }], ['fx', 'ارزهای خارجی', function (v) { return v.market === 'fx'; }],
    ['world', 'سهام و شاخص‌های بین‌المللی', function (v) { return v.market === 'world'; }], ['rates', 'اوراق و نرخ بهره', function (v) { return /ust|bond|rate|fed|yield|sukuk|اوراق/i.test(v.key + ' ' + (v.name || '')); }],
    ['cmdty', 'کالا و نفت', function (v) { return v.market === 'cmdty'; }], ['crypto', 'رمزارز', function (v) { return v.market === 'crypto'; }]];
  var DRV = { bourse: 'نرخ ارز و تورم، سیاست‌گذاری بازار، سود سهم‌ها', fund: 'ارزش خالص دارایی و بازده گروه پایه', gold: 'قیمت جهانی انس، نرخ دلار، حباب سکه', fx: 'تورم نسبی، تراز ارزی، سیاست ارزی', world: 'نرخ بهره آمریکا، سود شرکت‌ها، دلار',
    rates: 'سیاست پولی و انتظار تورم', cmdty: 'عرضه و تقاضای جهانی، ژئوپلیتیک', crypto: 'نقدینگی جهانی و ریسک‌پذیری' };
  function coverage() { var all = Hub.unified.all(), opp = Hub.unified.opps(), near = Hub.unified.near(), okK = {}, nrK = {}; opp.forEach(function (v) { okK[v.key] = 1; }); near.forEach(function (x) { nrK[x.v.key] = 1; });
    return CLS.map(function (c) { var A = all.filter(function (v) { return v.tradable !== false && c[2](v); });
      var cur = A.filter(function (v) { return v.fc && v.fc.M && v.fc.M.state === 'current'; }).length, ap = A.filter(function (v) { return v.model && v.model.M && v.model.M.state === 'approved'; }).length;
      var n = A.length, act = A.filter(function (v) { return okK[v.key] && gate(v).ok; }).length, nr = A.filter(function (v) { return nrK[v.key]; }).length;
      var gap = !n ? 'در موتور تصمیم دارایی قابل‌معامله‌ای ندارد (منبع داده یا مدل ساخته نشده)' : !ap ? 'مدل تأییدشده ندارد؛ فقط تحلیل' : !cur ? 'پیش‌بینی جاری ندارد (داده کهنه)' : '';
      return { id: c[0], fa: c[1], n: n, current: cur, approved: ap, actionable: act, near: nr, gap: gap }; }); }
  /* strict gate for the decision engine: validated model (tier 1) + buy side + full trade plan. Anything else that the central engine marks active is shown as experimental, with the reason. */
  function gate(v) { var o = v.opp, m = v.model && (v.model[v.main] || v.model.M), why = [];
    if (!o || !o.active) return { ok: false, why: ['فرصت فعال نیست'] };
    if (!m || m.tier !== 1) why.push('مدل تأییدشده نیست (' + ((m && m.tierFa) || 'بدون مدل') + ')');
    if (o.side === 'sell') why.push('سیگنال خروج برای دارندگان است، نه فرصت ورود');
    if (!(o.buy && o.buy.length)) why.push('محدودهٔ ورود ندارد'); if (!isF(o.stop)) why.push('حد ضرر ندارد'); if (!(o.tp && o.tp.length)) why.push('هدف ندارد'); if (!(o.rr > 0)) why.push('سود به ریسک نامعلوم');
    return { ok: !why.length, why: why }; }
  function split() { var A = [], X = []; Hub.unified.opps().forEach(function (v) { var g = gate(v); (g.ok ? A : X).push({ v: v, why: g.why }); }); return { actionable: A, experimental: X }; }
  function card(v) { var o = v.opp; if (!o) return null; var Dz = Hub.dossier ? Hub.dossier.of(Object.assign({ key: v.key }, Hub.central.rec(v.key) || {}), null) : null, f = v.fc && (v.fc[v.main] || v.fc.M), m = v.model && (v.model[v.main] || v.model.M);
    var wait = o.hz || null, rr = o.rr;
    return { n: 1, name: v.name, sym: v.sym, key: v.key, market: v.market,
      px: { v: v.px, at: (function () { var t = v.live && v.live.at || (Hub.central.rec(v.key) || {}).pxAt; return t ? new Date(t).toLocaleString('fa-IR') : null; })(), kind: (Hub.central.rec(v.key) || {}).pxKind || null },
      entry: o.buy || null, targets: o.tp || [], stop: o.stop || null, invalidation: o.inv || null, hold: o.hz || o.hzc, rr: isF(rr) ? rr : null,
      evidence: { model: m && m.fa, ev: m && m.ev, skill: m && m.skill, oos: m && m.oos, why: o.why, dossier: Dz && { dir: Dz.dir, caveats: Dz.caveats } },
      confirm: Dz ? Dz.confirm : [], conf: o.conf, validation: { state: m && m.state, tier: m && m.tierFa, status: v.status && v.status.fa },
      scenarios: Dz ? Dz.scen : null, drivers: DRV[v.market] || '', freshness: { state: f && f.state, cov: v.cov && v.cov.fa }, limits: Dz ? Dz.uncertainty : [] }; }
  Hub.decide = { coverage: coverage, card: card, gate: gate, split: split, CLS: CLS };
})(typeof window !== 'undefined' ? window : globalThis);
