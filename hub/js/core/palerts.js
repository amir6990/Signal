/* =====================================================================
 * PORTFOLIO ALERTS — prioritised, deduplicated, rate-limited (2026-12-08).
 *
 * Every alert answers: what happened · how good is the evidence (grade) · what to do · as of when · where to look.
 *   P1 critical  stop hit · thesis level broken · validated-model SELL on a holding · stale data on a holding · a failed save / app failure
 *                → delivered at once, ignores quiet hours and the daily cap.
 *   P2 important target reached · recommendation change on a holding · deterioration · new validated opportunity · entry zone reached ·
 *                macro / geopolitical event that touches the holdings · forecast-scenario change on a held asset
 *                → delivered at once by day, at most `p2cap` per day (default 5); the rest, and everything in quiet hours, goes to the digest.
 *   P3 info      everything else (unvalidated changes, improvements, general market) → the daily digest only.
 * No alert is ever raised for a price move alone. Every alert has a dedupe id and a cooldown (default 24 h). The first run only records a baseline.
 *
 * Store key  hub.palerts.v1  { v:1, set:{…}, sent:{id:ts}, day:{date,p2}, digestQ:[…], lastDigest:'YYYY-MM-DD', seen:{…}, scen:{…}, log:[…] } — written only here.
 * route(), digest(), reviewEvents(), replay() are pure (Node: Telegram bot, acceptance replay).
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  var KEY = 'hub.palerts.v1', HR = 36e5;
  function isF(x) { return typeof x === 'number' && isFinite(x); }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function f0(x) { return isF(x) ? Math.round(x).toLocaleString('en-US') : '—'; }

  /* ---------- taxonomy ---------- */
  var TYPES = {
    'pos-stop':     { pri: 1, fa: 'حد ضرر فعال شد', en: 'Stop level hit' },
    'pos-invalid':  { pri: 1, fa: 'فرضیهٔ سرمایه‌گذاری باطل شد', en: 'Thesis invalidated' },
    'pos-sell':     { pri: 1, fa: 'مدل تأییدشده: فروش', en: 'Validated model says sell' },
    'data-stale':   { pri: 1, fa: 'داده یا قیمت دارایی شما کهنه است', en: 'Stale data on a holding' },
    'app-fail':     { pri: 1, fa: 'خطای ذخیره یا برنامه', en: 'Save or app failure' },
    'pos-target':   { pri: 2, fa: 'هدف محقق شد', en: 'Target reached' },
    'pos-deteriorate': { pri: 2, fa: 'بدتر شدن موقعیت', en: 'Position deteriorating' },
    'pos-change':   { pri: 2, fa: 'تغییر توصیه', en: 'Recommendation changed' },
    'opp-new':      { pri: 2, fa: 'فرصت جدید با شواهد تأییدشده', en: 'New validated opportunity' },
    'opp-entry':    { pri: 2, fa: 'شرط ورود برقرار شد', en: 'Entry condition reached' },
    'macro':        { pri: 2, fa: 'رویداد کلان / ژئوپلیتیک مرتبط با دارایی‌های شما', en: 'Macro / geopolitical event touching your holdings' },
    'scenario':     { pri: 2, fa: 'تغییر سناریوی پیش‌بینی', en: 'Forecast scenario changed' },
    'data-global':  { pri: 2, fa: 'تازگی داده‌های بازار مختل است', en: 'Market data freshness degraded' },
    'pos-info':     { pri: 3, fa: 'تغییر جزئی در موقعیت', en: 'Minor position change' },
    'macro-info':   { pri: 3, fa: 'رویداد کلان', en: 'Macro item' },
    'scenario-info': { pri: 3, fa: 'تغییر جزئی سناریو', en: 'Minor scenario change' }
  };
  function defaults() { var t = {}; Object.keys(TYPES).forEach(function (k) { t[k] = true; });
    return { on: true, app: true, sys: false, telegram: true, types: t, p2cap: 5, cooldownH: 24, quietFrom: 23, quietTo: 7, digestHour: 13, digestMin: 30, heldOnly: false, intervalSec: 60 }; }
  function blank() { return { v: 1, set: defaults(), sent: {}, day: { date: '', p2: 0 }, digestQ: [], lastDigest: '', seen: {}, scen: {}, errAt: 0, init: false, log: [] }; }
  function norm(S) { var b = blank(); S = S && typeof S === 'object' ? S : {}; var o = Object.assign(b, S); o.set = Object.assign(defaults(), S.set || {}); o.set.types = Object.assign(defaults().types, (S.set && S.set.types) || {});
    ['sent', 'seen', 'scen'].forEach(function (k) { if (!o[k] || typeof o[k] !== 'object') o[k] = {}; }); if (!Array.isArray(o.digestQ)) o.digestQ = []; if (!Array.isArray(o.log)) o.log = []; if (!o.day) o.day = { date: '', p2: 0 }; return o; }

  /* ---------- time in Tehran ---------- */
  function teh(now) { var d = new Date(now), p = {};
    try { new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d).forEach(function (x) { p[x.type] = x.value; }); }
    catch (e) { var u = new Date(now + 3.5 * HR); p = { year: u.getUTCFullYear(), month: ('0' + (u.getUTCMonth() + 1)).slice(-2), day: ('0' + u.getUTCDate()).slice(-2), hour: u.getUTCHours(), minute: u.getUTCMinutes() }; }
    return { date: p.year + '-' + p.month + '-' + p.day, hour: (+p.hour) % 24, min: +p.minute }; }
  function quiet(set, now) { var h = teh(now).hour, a = set.quietFrom, b = set.quietTo; return a === b ? false : a > b ? (h >= a || h < b) : (h >= a && h < b); }

  /* ---------- pure: events of one position review ----------
     a = { sym, key, prevRec, next (step result), d (decide result), i (facts), first } */
  function reviewEvents(a) {
    var d = a.d, i = a.i || {}, n = a.next, sym = a.sym, ev = [], px = i.px, rank = { SELL: 0, REDUCE: 1, MONITOR: 2, HOLD: 3, BUY_ADD: 4 };
    var base = function (type, o) { return Object.assign({ id: type + ':' + sym, type: type, sym: sym, key: a.key || null, grade: d.grade, asOf: i.now || Date.now(), link: '#my-invest', px: px }, o); };
    var title = function (t) { return { fa: sym + ' — ' + TYPES[t].fa, en: sym + ' — ' + TYPES[t].en }; };
    if (d.code === 'stale') { ev.push(base('data-stale', { id: 'data-stale:' + sym, title: title('data-stale'), body: { fa: d.why[0], en: 'Price or data for ' + sym + ' is stale; no model action is issued.' }, action: { fa: 'قیمت را از کارگزاری بررسی کنید و داده را تازه کنید.', en: 'Check the price with your broker and refresh the data.' } })); return ev; }
    var chg = n && n.changed && (!n.first || (rank[n.rec] <= 1 && n.grade === 'A')); if (!chg) return ev;
    var from = a.prevRec, to = n.rec, why = (d.why || [])[0] || '';
    if (d.code === 'stop') ev.push(base('pos-stop', { id: 'pos-stop:' + sym + ':' + f0(d.level), title: title('pos-stop'), body: { fa: why, en: sym + ' traded at ' + f0(px) + ', at or below your stop ' + f0(d.level) + '.' }, action: { fa: 'خروج طبق برنامهٔ خودتان.', en: 'Exit per your plan.' } }));
    else if (d.code === 'invalid') ev.push(base('pos-invalid', { id: 'pos-invalid:' + sym + ':' + f0(d.level), title: title('pos-invalid'), body: { fa: why, en: sym + ' broke your thesis-invalidation level ' + f0(d.level) + '.' }, action: { fa: 'فرضیه را بازنگری و در صورت باطل بودن خارج شوید.', en: 'Review the thesis; exit if it no longer holds.' } }));
    else if (d.code === 'tp1') ev.push(base('pos-target', { id: 'pos-target:' + sym + ':' + f0(d.level), title: title('pos-target'), body: { fa: why, en: sym + ' reached your target 1 (' + f0(d.level) + ').' }, action: { fa: 'بخشی را بفروشید و حد ضرر را به سربه‌سر ببرید.', en: 'Sell a part and move the stop to break-even.' } }));
    else if (d.code === 'model-sell') ev.push(base('pos-sell', { id: 'pos-sell:' + sym + ':' + (i.central && i.central.stage || ''), title: title('pos-sell'), body: { fa: why, en: 'A validated model now says exit ' + sym + '.' }, action: { fa: 'خروج را بررسی کنید (شواهد درجه B).', en: 'Consider exiting (grade B evidence).' } }));
    else if (n.grade !== 'C' && rank[to] < rank[from || 'HOLD'] && (from || n.first)) ev.push(base('pos-deteriorate', { id: 'pos-deteriorate:' + sym + ':' + to, title: title('pos-deteriorate'), body: { fa: (from ? from + ' ← ' : '') + to + '. ' + why, en: 'Recommendation ' + (from ? 'moved from ' + from + ' to ' : 'is ') + to + '.' }, action: { fa: to === 'MONITOR' ? 'پایش نزدیک؛ اقدام فوری لازم نیست.' : 'موقعیت را بازنگری کنید.', en: to === 'MONITOR' ? 'Watch closely; no immediate action.' : 'Review the position.' } }));
    else if (from && to !== from) ev.push(base(to === 'BUY_ADD' ? 'pos-change' : (n.grade === 'C' || to === 'HOLD') ? 'pos-info' : 'pos-change', { id: 'pos-change:' + sym + ':' + from + '>' + to, title: { fa: sym + ' — ' + from + ' ← ' + to, en: sym + ' — ' + from + ' → ' + to }, body: { fa: why, en: 'Recommendation changed from ' + from + ' to ' + to + '.' }, action: { fa: to === 'BUY_ADD' ? 'افزودن فقط در چارچوب برنامه و سقف وزن.' : '—', en: to === 'BUY_ADD' ? 'Add only within your plan and weight cap.' : '—' } }));
    return ev;
  }

  /* ---------- pure: priority, dedupe, rate limit ---------- */
  function route(events, S0, now) {
    var S = norm(clone(S0)), set = S.set, out = { deliver: [], digest: [], dropped: [], S: S }, t = teh(now);
    if (S.day.date !== t.date) S.day = { date: t.date, p2: 0 };
    var q = quiet(set, now), cool = (set.cooldownH || 24) * HR;
    Object.keys(S.sent).forEach(function (k) { if (now - S.sent[k] > 3 * 864e5) delete S.sent[k]; });
    (events || []).forEach(function (e) {
      var T = TYPES[e.type]; if (!T) { out.dropped.push({ e: e, why: 'unknown type' }); return; } var pri = e.pri || T.pri; e.pri = pri;
      if (!set.on || set.types[e.type] === false) { out.dropped.push({ e: e, why: 'switched off' }); return; }
      if (S.sent[e.id] && now - S.sent[e.id] < cool) { out.dropped.push({ e: e, why: 'duplicate within cooldown' }); return; }
      S.sent[e.id] = now;
      if (pri === 1) out.deliver.push(e);
      else if (pri === 2 && !q && S.day.p2 < set.p2cap) { S.day.p2++; out.deliver.push(e); }
      else { S.digestQ.push(slim(e)); out.digest.push(e); }
    });
    S.digestQ = S.digestQ.slice(-80); return out;
  }
  function slim(e) { return { id: e.id, type: e.type, pri: e.pri, sym: e.sym, title: e.title, body: e.body, action: e.action, grade: e.grade, asOf: e.asOf, link: e.link }; }
  /* the daily digest: due once per Tehran day after digestHour:digestMin */
  function digestDue(S, now) { var t = teh(now), set = S.set || defaults(); return S.lastDigest !== t.date && (t.hour > set.digestHour || (t.hour === set.digestHour && t.min >= set.digestMin)); }
  function digest(S0, now, extra) { var S = norm(clone(S0)), t = teh(now); if (!digestDue(S, now)) return null;
    var items = S.digestQ.slice(); S.digestQ = []; S.lastDigest = t.date; return { S: S, date: t.date, items: items, extra: extra || null }; }

  /* ---------- text of one alert ---------- */
  function gradeLine(g, lang) { var G = Hub.posreview ? (lang === 'en' ? Hub.posreview.GRADEEN : Hub.posreview.GRADE) : {}; return G[g] || g || ''; }
  function text(e, lang) { lang = lang || 'fa'; var tt = e.title && (e.title[lang] || e.title.fa || e.title.en), b = e.body && (e.body[lang] || e.body.fa || e.body.en), a = e.action && (e.action[lang] || e.action.fa);
    var P = { 1: lang === 'en' ? 'CRITICAL' : 'بسیار مهم', 2: lang === 'en' ? 'IMPORTANT' : 'مهم', 3: lang === 'en' ? 'INFO' : 'اطلاع' };
    return [P[e.pri] + ' · ' + tt, b, a && a !== '—' ? (lang === 'en' ? 'Action: ' : 'اقدام: ') + a : '', (e.grade ? (lang === 'en' ? 'Evidence: ' : 'شواهد: ') + gradeLine(e.grade, lang) : '') + (e.asOf ? ' · ' + new Date(e.asOf).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '')].filter(Boolean).join('\n'); }

  /* ---------- replay (acceptance A08.4): positions + snapshots → events ----------
     positions: [{ sym, key, qty, avg, plan:{stop,tp1,invalid,partial,cap} }]
     snapshots: [{ at, px:{ <sym>:price }, stale:{ <sym>:bool }, central:{ <sym>:{ act, tier, conf, planOk } } }]  in time order; opt: { set, cap } */
  function replay(positions, snapshots, opt) {
    opt = opt || {}; var PR = Hub.posreview; if (!PR) throw new Error('posreview not loaded'); var S = norm({ set: opt.set }), prev = {}, all = [], delivered = [], digestQ = [];
    (snapshots || []).forEach(function (sn, k) {
      var vals = positions.map(function (p) { var px = sn.px && sn.px[p.sym]; return { p: p, px: px, v: isF(px) && isF(p.qty) ? p.qty * px : 0 }; }), tot = vals.reduce(function (s, x) { return s + x.v; }, 0) + (opt.cash || 0), evs = [];
      vals.forEach(function (x) { var p = x.p, i = { sym: p.sym, key: p.key, px: x.px, stale: !!(sn.stale && sn.stale[p.sym]) || !isF(x.px), plan: p.plan || {}, weight: tot > 0 ? x.v / tot : null, cap: (p.plan && p.plan.cap) || opt.cap || null, central: sn.central && sn.central[p.sym] || null, now: sn.at };
        var d = PR.decide(i), nx = PR.step(prev[p.sym], d, String(sn.at)); evs = evs.concat(reviewEvents({ sym: p.sym, key: p.key, prevRec: prev[p.sym] && prev[p.sym].rec, next: nx, d: d, i: i })); prev[p.sym] = nx; });
      var r = route(evs, S, sn.at); S = r.S; all = all.concat(evs); delivered = delivered.concat(r.deliver.map(function (e) { return Object.assign({ at: sn.at }, e); })); digestQ = digestQ.concat(r.digest);
    });
    return { events: all, delivered: delivered, digest: digestQ, final: prev, state: S };
  }

  /* ---------- browser side: gather, route, deliver ---------- */
  function load() { var S = null; try { S = Hub.util.store.get(KEY, null); } catch (e) { S = null; } return norm(S); }
  function save(S) { S.log = S.log.slice(-300); var ok; try { ok = Hub.util.store.set(KEY, S); } catch (e) { ok = false; } if (ok === false) { try { Hub.util.errors.log('palerts', 'save failed: ' + KEY); } catch (e) { /* ignore */ } } return ok !== false; }
  function onlyNew(S, evs, init) { var out = []; evs.forEach(function (e) { if (S.seen[e.id]) return; S.seen[e.id] = Date.now(); if (!init) out.push(e); }); var ks = Object.keys(S.seen); if (ks.length > 600) ks.sort(function (a, b) { return S.seen[a] - S.seen[b]; }).slice(0, ks.length - 500).forEach(function (k) { delete S.seen[k]; }); return out; }
  function oppEvents(held) {
    var DC = Hub.decide, out = []; if (!DC || !DC.split) return out; var sp = null; try { sp = DC.split(); } catch (e) { return out; }
    sp.actionable.forEach(function (x) { var v = x.v, o = v.opp; if (!o || held[v.sym] || held[v.key]) return; var sid = (o.p && (o.p.sigId || o.p.date)) || o.sid || ''; var buy = o.buy, px = v.px;
      out.push({ id: 'opp-new:' + v.key + ':' + sid, type: 'opp-new', pri: 2, sym: v.sym, key: v.key, grade: 'B', asOf: Date.now(), link: '#trade-center/opp', px: px, title: { fa: v.sym + ' — فرصت جدید با شواهد تأییدشده', en: v.sym + ' — new validated opportunity' }, body: { fa: 'ورود ' + (buy ? f0(buy[0]) + '–' + f0(buy[1]) : '—') + ' · حد ضرر ' + f0(o.stop) + ' · هدف ' + (o.tp || []).map(f0).join('/') + ' · سود به ریسک ' + (isF(o.rr) ? o.rr.toFixed(1) : '—'), en: 'Entry ' + (buy ? f0(buy[0]) + '–' + f0(buy[1]) : '—') + ' · stop ' + f0(o.stop) + ' · targets ' + (o.tp || []).map(f0).join('/') } , action: { fa: 'برنامهٔ کامل را در «فرصت‌ها» ببینید؛ اندازهٔ موقعیت را خودتان تعیین کنید.', en: 'See the full plan in Opportunities; you decide the size.' } });
      if (buy && buy.length === 2 && isF(px) && px >= Math.min(buy[0], buy[1]) && px <= Math.max(buy[0], buy[1])) out.push({ id: 'opp-entry:' + v.key + ':' + sid, type: 'opp-entry', pri: 2, sym: v.sym, key: v.key, grade: 'B', asOf: Date.now(), link: '#trade-center/opp', px: px, title: { fa: v.sym + ' — قیمت در محدودهٔ ورود', en: v.sym + ' — price inside the entry zone' }, body: { fa: 'قیمت ' + f0(px) + ' در محدودهٔ ' + f0(buy[0]) + '–' + f0(buy[1]), en: 'Price ' + f0(px) + ' is inside ' + f0(buy[0]) + '–' + f0(buy[1]) }, action: { fa: 'فقط اگر برنامه را قبول دارید.', en: 'Only if you accept the plan.' } }); });
    return out; }
  function macroEvents(Hd) {
    var items = []; try { var I = Hub.intel; items = I && typeof I.feed === 'function' ? I.feed() || [] : []; } catch (e) { items = []; }
    var cls = {}, syms = {}, sec = {}; Hd.rows.forEach(function (r) { cls[r.cls] = 1; syms[r.sym] = 1; if (r.sector) sec[r.sector] = 1; });
    return items.map(function (it) { if (!it || !it.id) return null; var exposed = (it.assets || []).some(function (a) { return syms[a]; }) || (it.classes || []).some(function (c) { return cls[c]; }) || (it.sectors || []).some(function (s) { return sec[s]; });
      var sev = it.severity, pri = sev === 'alert' && exposed && it.tier !== 'C' ? 2 : (sev === 'alert' || (sev === 'elevated' && exposed)) ? 3 : 0; if (!pri) return null;
      var tx = function (l) { return it.text && (it.text[l] || it.text.fa || it.text.en) || ''; };
      return { id: 'macro:' + it.id, type: pri === 2 ? 'macro' : 'macro-info', pri: pri, sym: '', grade: it.tier === 'A' ? 'A' : null, asOf: it.asOf || Date.now(), link: it.link || '#economy', title: { fa: (exposed ? 'مرتبط با دارایی‌های شما: ' : '') + tx('fa'), en: (exposed ? 'Touches your holdings: ' : '') + tx('en') }, body: { fa: 'شدت: ' + sev + ' · منبع رده ' + (it.tier || '?'), en: 'Severity ' + sev + ' · source tier ' + (it.tier || '?') }, action: { fa: 'تحلیل رویداد را در بخش اقتصاد ببینید.', en: 'See the development in Economy.' } }; }).filter(Boolean); }
  function scenarioEvents(S, held, init) {
    var out = [], SC = null; try { SC = Hub.util.store.get('hub.scenario.v1', null); } catch (e) { SC = null; } if (!SC || !SC.by) return out;
    Object.keys(SC.by).forEach(function (k) { var r = SC.by[k], was = S.scen[k]; S.scen[k] = { ver: r.ver, active: r.active }; if (!was || was.ver === r.ver || init) return; if (!held[k] && !held[r.sym || '']) return;
      var act = was.active !== r.active; out.push({ id: 'scenario:' + k + ':' + r.ver, type: act ? 'scenario' : 'scenario-info', pri: act ? 2 : 3, sym: k, key: k, grade: null, asOf: r.asOf || Date.now(), link: '#forecast', title: { fa: k + ' — سناریوی فعال: ' + (was.active || '—') + ' ← ' + (r.active || '—'), en: k + ' — active scenario ' + (was.active || '—') + ' → ' + (r.active || '—') }, body: { fa: 'نسخهٔ سناریو تغییر کرد (احتمال‌ها هنوز تأیید نشده‌اند).', en: 'The scenario version changed (probabilities are not validated).' }, action: { fa: 'سطوح جدید را در «پیش‌بینی» ببینید.', en: 'See the new levels in Forecasts.' } }); });
    return out; }
  function appEvents(S) {
    var out = [], L = []; try { L = Hub.util.errors.list(); } catch (e) { L = []; } var since = S.errAt || 0, mx = since;
    L.forEach(function (x) { if (!x || x.at <= since) return; mx = Math.max(mx, x.at); if (/save failed|IndexedDB|quota/i.test(x.msg || '') || x.src === 'store') out.push({ id: 'app-fail:' + String(x.msg).slice(0, 60), type: 'app-fail', pri: 1, sym: '', grade: 'A', asOf: x.at, link: '#data-center', title: { fa: 'ذخیره‌سازی با خطا روبه‌رو شد', en: 'A save failed' }, body: { fa: String(x.msg || '') + (x.x ? ' — ' + x.x : ''), en: String(x.msg || '') }, action: { fa: 'از داده‌ها پشتیبان بگیرید و خطاها را بررسی کنید.', en: 'Take a backup and check the error list.' } }); });
    S.errAt = mx || Date.now(); return out; }
  function globalEvents(Hd) {
    var out = []; if (!Hd.rows.length) return out; var UN = Hub.unified, D = null; try { D = UN && UN.datesInfo ? UN.datesInfo() : null; } catch (e) { D = null; }
    if (D && D.stale) out.push({ id: 'data-global:' + teh(Date.now()).date, type: 'data-global', pri: 2, sym: '', grade: 'A', asOf: Date.now(), link: '#data-center', title: { fa: 'داده‌های بازار کهنه‌اند', en: 'Market data is stale' }, body: { fa: 'تا تازه شدن داده، هیچ توصیهٔ مبتنی بر مدل برای دارایی‌های شما صادر نمی‌شود.', en: 'No model-based recommendation is issued for your holdings until the data is fresh.' }, action: { fa: 'در بخش سامانه داده را تازه کنید.', en: 'Refresh the data in System.' } });
    return out; }

  var BUSY = false, LASTTICK = 0;
  function tick(force) {
    if (BUSY || !Hub.portfolio || !Hub.posreview || (Hub.portfolio.isReady && !Hub.portfolio.isReady())) return null; var now = Date.now(); if (!force && now - LASTTICK < 15e3) return null; BUSY = true; LASTTICK = now;
    try {
      var S = load(), R = Hub.posreview.evaluateAll(), Hd = R.Hd, init = !S.init, held = {}; Hd.rows.forEach(function (h) { held[h.sym] = 1; if (h.key) held[h.key] = 1; });
      var evs = [];
      R.rows.forEach(function (r) { evs = evs.concat(reviewEvents({ sym: r.h.sym, key: r.h.key, prevRec: r.from, next: { changed: r.changed, rec: r.rec, grade: r.grade, first: r.first }, d: Object.assign({}, r.d, { rec: r.rec, grade: r.grade }), i: r.i })); });
      evs = evs.concat(globalEvents(Hd)); evs = evs.concat(onlyNew(S, oppEvents(held).concat(macroEvents(Hd)), init)); evs = evs.concat(scenarioEvents(S, held, init)); evs = evs.concat(appEvents(S));
      if (init) { S.init = true; evs = evs.filter(function (e) { return e.pri === 1 || e.type === 'data-stale'; }); }
      var out = route(evs, S, now), S2 = out.S; S2.init = S.init; S2.seen = S.seen; S2.scen = S.scen; S2.errAt = S.errAt;
      out.deliver.forEach(function (e) { S2.log.push(Object.assign(slim(e), { at: now, how: 'now' })); }); out.digest.forEach(function (e) { S2.log.push(Object.assign(slim(e), { at: now, how: 'digest' })); });
      var dg = digest(S2, now, { positions: R.rows.length }); if (dg) { S2.digestQ = dg.S.digestQ; S2.lastDigest = dg.S.lastDigest; S2.log.push({ at: now, id: 'digest:' + dg.date, type: 'digest', pri: 3, title: { fa: 'خلاصهٔ روزانه', en: 'Daily digest' }, items: dg.items.length, how: 'digest' }); LASTDIGEST = dg; }
      var changed = out.deliver.length || out.digest.length || dg || init; if (changed || force) save(S2);
      if (S2.set.app) out.deliver.forEach(function (e) { show(e); });
      return { delivered: out.deliver, digest: dg, dropped: out.dropped };
    } catch (e) { try { Hub.util.errors.log('palerts', e); } catch (x) { /* ignore */ } return null; } finally { BUSY = false; }
  }
  var LASTDIGEST = null;
  function lang() { return Hub.i18n && Hub.i18n.lang ? Hub.i18n.lang() : 'fa'; }
  function show(e) { var L = lang() === 'en' ? 'en' : 'fa'; try { Hub.util.toast((e.title[L] || e.title.fa) + ' — ' + ((e.body && (e.body[L] || e.body.fa)) || ''), e.pri === 1 ? 'crit' : 'warn'); } catch (x) { /* no DOM */ }
    try { if (load().set.sys && root.Notification && Notification.permission === 'granted') new Notification((e.title[L] || e.title.fa), { body: text(e, L), tag: e.id, requireInteraction: e.pri === 1 }); } catch (x) { /* notifications unavailable */ } }
  function setSet(patch) { var S = load(); S.set = Object.assign(S.set, patch || {}); if (patch && patch.types) S.set.types = Object.assign(load().set.types, patch.types); return save(S); }
  function log() { return load().log.slice().reverse(); }

  /* ---------- the Telegram channel: is it really set up, and did alerts arrive? (status file published by the bot job, 2026-12-09) ---------- */
  var CH = { file: null, at: 0, err: null, loading: false };
  function judge(f, now, hasPos) {
    var P = [], need = !!hasPos;
    if (!f || f.schema !== 1) return { state: 'none', problems: ['تلگرام راه‌اندازی نشده است: ربات هنوز هیچ وضعیتی منتشر نکرده (توکن ربات در تنظیمات مخزن نیست یا ربات هنوز اجرا نشده).'], f: null };
    var c = f.configured || {};
    if (!c.token) P.push('توکن ربات (TELEGRAM_BOT_TOKEN) در تنظیمات مخزن ثبت نشده است.');
    if (!c.owner) P.push('هنوز در تلگرام به ربات پیام /start نفرستاده‌اید؛ تا آن موقع ربات نمی‌داند هشدار را به چه کسی بفرستد.');
    if (need && !c.passphrase) P.push('رمز سبد (PORTFOLIO_PASSPHRASE) در تنظیمات مخزن ثبت نشده است؛ ربات بدون آن سبد شما را نمی‌خواند.');
    if (need && c.passphrase && !c.portfolioFile) P.push('فایل رمزشدهٔ سبد را هنوز برای ربات نفرستاده‌اید.');
    var age = f.lastCycleAt ? now - f.lastCycleAt : null;
    if (!P.length && (age == null || age > 12 * HR)) P.push('ربات بیش از ۱۲ ساعت است که اجرا نشده (GitHub اجرای زمان‌بندی‌شده را رد می‌کند). هشدارها دیر می‌رسند.');
    var miss = (f.missed || []).length; if (miss) P.push(miss + ' هشدار مهم ارسال شده ولی تأیید «دریافت شد» نگرفته است.');
    var cfgOk = !!(c.token && c.owner && (!need || (c.passphrase && c.portfolioFile)));
    return { state: !cfgOk ? 'partial' : (age == null || age > 12 * HR) ? 'stale' : 'ready', problems: P, f: f };
  }
  function channel() { var hp = false; try { hp = !!(Hub.portfolio && Hub.portfolio.positions && Hub.portfolio.positions().length); } catch (e) { hp = false; } var j = judge(CH.file, Date.now(), hp); j.loaded = CH.at > 0; j.err = CH.err; return j; }
  function loadChannel(force) {
    if (CH.loading || (!force && Date.now() - CH.at < 10 * 60 * 1000)) return Promise.resolve(channel());
    CH.loading = true; return fetch('data/alert-status.json?t=' + Math.floor(Date.now() / 6e5), { cache: 'no-store' }).then(function (r) { if (r.status === 404) return null; if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) { CH.file = j; CH.err = null; }, function (e) { CH.err = String(e && e.message || e); Hub.util && Hub.util.errors && Hub.util.errors.log('palerts', 'alert-status.json not read', { err: CH.err }); })
      .then(function () { CH.loading = false; CH.at = Date.now(); return channel(); });
  }
  /* items for the shell's «What matters now»: open P1/P2 events of the last 24 h, plus positions that need an action right now */
  function attention() {
    var out = [], now = Date.now(), L = lang() === 'en' ? 'en' : 'fa';
    var R = Hub.posreview && Hub.posreview.last && Hub.posreview.last(); if (R) R.rows.forEach(function (r) { if (r.rec === 'SELL' || r.rec === 'REDUCE') out.push({ type: 'position-' + r.rec.toLowerCase(), severity: 1, text: { en: r.h.sym + ': ' + Hub.posreview.RECEN[r.rec] + ' — ' + GR(r.grade, 'en'), fa: r.h.sym + ': ' + (Hub.posreview.REC[r.rec] || r.rec) + ' — شواهد ' + r.grade }, asOf: R.at, staleAfter: 6 * HR, link: '#my-invest' }); else if (r.rec === 'MONITOR') out.push({ type: 'position-monitor', severity: 2, text: { en: r.h.sym + ': monitor — ' + GR(r.grade, 'en'), fa: r.h.sym + ': پایش — شواهد ' + r.grade }, asOf: R.at, staleAfter: 6 * HR, link: '#my-invest' }); });
    load().log.forEach(function (e) { if (e.type === 'digest' || e.how !== 'now' || now - e.at > 864e5 || e.type === 'pos-stop' || e.type === 'pos-invalid') return; out.push({ type: e.type, severity: e.pri === 1 ? 1 : 2, text: { en: e.title.en, fa: e.title.fa }, asOf: e.at, staleAfter: 12 * HR, link: e.link || '#my-invest' }); });
    var ch = channel(); if (ch.loaded && ch.state !== 'ready' && Hub.portfolio && Hub.portfolio.positions && Hub.portfolio.positions().length) out.push({ type: 'alerts-channel', severity: 2, text: { en: 'Telegram alerts are not fully set up: ' + (ch.state === 'stale' ? 'the bot has not run lately' : 'a setup step is missing'), fa: 'هشدار تلگرام کامل راه‌اندازی نشده: ' + (ch.problems[0] || '').replace(/[.؛].*$/, '') }, asOf: CH.at, staleAfter: 24 * HR, link: '#my-invest' });
    return out; }
  function GR(g, l) { var G = Hub.posreview && (l === 'en' ? Hub.posreview.GRADEEN : Hub.posreview.GRADE); return (G && G[g]) || g; }

  Hub.palerts = { macroEvents: macroEvents, KEY: KEY, TYPES: TYPES, defaults: defaults, route: route, digest: digest, digestDue: digestDue, reviewEvents: reviewEvents, replay: replay, text: text, teh: teh, quiet: quiet, tick: tick, setSet: setSet, state: load, log: log, attention: attention, judge: judge, channel: channel, loadChannel: loadChannel, lastDigest: function () { return LASTDIGEST; } };
  if (Hub.portfolio) Hub.portfolio.replay = replay;
  // run while a page is open: every minute, and shortly after the data changes
  try { if (root.document && !root.HUB_HEADLESS && root.document.addEventListener) { var T = null, ev = function () { clearTimeout(T); T = setTimeout(function () { tick(); }, 4000); }; root.document.addEventListener('hub:store', function (e) { var k = e && e.detail && e.detail.k; if (k === 'hub.central.v1' || k === 'hub.portfolio.v1' || k === 'hub.livepx.v1' || k === 'hub.scenario.v1') ev(); });
    setTimeout(function () { tick(true); loadChannel(); }, 6000); setInterval(function () { if (!root.document.hidden) loadChannel(); }, 10 * 60e3); setInterval(function () { if (!root.document.hidden) tick(); }, 60e3); } } catch (e) { /* no DOM */ }
})(typeof window !== 'undefined' ? window : globalThis);
