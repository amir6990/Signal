/* =====================================================================
 * CODAL WATCH (Hub.codalWatch) — the desktop app reads Codal by itself, on a schedule, while the computer is on.
 *
 * Why on the computer: Codal answers only inside Iran. A GitHub runner could not even find its address
 * (docs/intel/probe-result.json, 2026-12-08: codal.ir and search.codal.ir → EAI_AGAIN), so the user's own computer
 * is the one place that can read it. The app now keeps running beside the Windows clock and starts with Windows
 * (hub-desktop/main.js), so this runs whenever the computer is on.
 *
 * One cycle:
 *   1. one request for the newest announcements of the whole market (search.codal.ir). No answer → Codal is not
 *      reachable from here (no internet, or an IP outside Iran, e.g. a VPN): try again in 15 minutes.
 *   2. the symbols that matter: the user's holdings, then the desk's sell-queue warnings, buys and buy-queue items,
 *      then every company in the market list (the newest filers), so the market platform's fundamental pages fill up too.
 *      A symbol is refreshed (announcements + trailing EPS, Hub.codal.get) when the market list shows a letter it does
 *      not have yet, when it has never been read, or when its record is older than 12 hours. At most 5 a cycle,
 *      6 s apart: Codal answers HTTP 429 after a burst of about 40 requests and then blocks the address for up to an hour.
 *      After a 429 nothing is sent for an hour.
 *   0. since 2026-12-25 Altis (market-desktop/codalread.js) reads every company. While its status file is younger than 26 hours,
 *      this cycle asks Codal nothing on its own schedule: two readers on one address added up to a block, and Finance Hub
 *      takes the published codal.json when it opens (js/core/datasync.js).
 *   3. old records are pruned (12 letters a symbol; symbols off the list for 60 days are dropped).
 *   4. if anything changed and a GitHub token is on this computer: codal.json is published (at most once an hour),
 *      so the iPhone app, the desk and the market platform read the same letters. A change made inside the hour waits
 *      for the next cycle instead of being lost.
 *   4b. every 2 hours (day time) codal-status.json is published even when nothing changed: the market platform shows its
 *      date, and the Telegram bot warns when it stops coming (the computer is off, Codal unreachable, or no token).
 *   5. every 30 minutes the news feeds are read on this computer too (the cloud already publishes news.json).
 * Every 10 minutes from 07:00 to 24:00 Tehran time, hourly at night. State: store hub.codalwatch.v1.
 *
 * Pure parts (tests/models/test_codalwatch.js): parseFeed, watchList, plan, prune, nextDelay.
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  var KEY = 'hub.codalwatch.v1';
  var FEED = 'https://search.codal.ir/api/search/v2/q?&Audited=true&AuditorRef=-1&Category=-1&Childs=true&CompanyState=-1&CompanyType=-1&Consolidatable=true&IsNotAudited=false&Length=-1&LetterType=-1&Mains=true&NotAudited=true&NotConsolidatable=true&PageNumber=1&Publisher=false&TracingNo=-1&search=false';
  var CFG = { every: 10 * 6e4, night: 60 * 6e4, retry: 15 * 6e4, first: 90e3, perCycle: 5, gap: 6000, held: 60 * 6e4, other: 26 * 36e5, ttl: 12 * 36e5, keep: 12, drop: 60 * 864e5, pubEvery: 60 * 6e4, newsEvery: 30 * 6e4, failStop: 3, beatEvery: 2 * 36e5 };

  var FD = '۰۱۲۳۴۵۶۷۸۹', AD = '٠١٢٣٤٥٦٧٨٩';
  function digits(s) { return String(s == null ? '' : s).replace(/[۰-۹]/g, function (c) { return FD.indexOf(c); }).replace(/[٠-٩]/g, function (c) { return AD.indexOf(c); }); }
  function norm(s) { return digits(s).replace(/ي/g, 'ی').replace(/ى/g, 'ی').replace(/ك/g, 'ک').replace(/[‌‍‎‏ـ\s\-–—_]/g, ''); }
  function pick(o, name) { if (!o || typeof o !== 'object') return undefined; var want = name.toLowerCase(), ks = Object.keys(o);
    for (var i = 0; i < ks.length; i++) if (ks[i].toLowerCase() === want) return o[ks[i]]; return undefined; }
  function abs(u) { u = String(u || ''); if (!u) return ''; if (/^https?:/i.test(u)) return u.replace(/^http:/i, 'https:'); return 'https://codal.ir' + (u[0] === '/' ? '' : '/') + u; }
  function letterId(L) { return String(L.tn || L.code || L.url || L.title + '|' + L.t); }

  /* ---------- the market-wide list: {sym, title, t, url, code, tn} ---------- */
  function parseFeed(j) {
    var L = pick(j, 'Letters'); if (!Array.isArray(L)) throw new Error('پاسخ کدال قالب شناخته‌شده نداشت');
    return L.map(function (x) { return { sym: norm(pick(x, 'Symbol') || ''), title: String(pick(x, 'Title') || ''), t: digits(pick(x, 'PublishDateTime') || pick(x, 'SentDateTime') || ''), url: abs(pick(x, 'Url')), code: String(pick(x, 'LetterCode') || ''), tn: pick(x, 'TracingNo') || null }; })
      .filter(function (x) { return x.sym && x.title; });
  }

  /* ---------- the symbols that matter, most important first ---------- */
  // holdings, then desk sell-queue warnings, buys by rank, buy-queue items; «alloc» (the index-fund line) has no company
  // then the companies of the market list (newest first); out.core = how many came from holdings and the desk
  function watchList(desk, holdings, feed) {
    var out = [], seen = {}, add = function (s) { s = String(s || '').trim(); var k = norm(s); if (!k || seen[k]) return; seen[k] = 1; out.push(s); };
    (holdings || []).forEach(add);
    var items = (desk && desk.items) || [], by = function (kind) { return items.filter(function (i) { return i && i.kind === kind && i.sym; }).sort(function (a, b) { return (a.rank || 1e9) - (b.rank || 1e9); }); };
    ['sq', 'buy', 'bq'].forEach(function (k) { by(k).forEach(function (i) { add(i.sym); }); });
    out.core = out.length;
    (feed || []).forEach(function (L) { add(L.sym); });
    return out;
  }

  /* ---------- which symbols to read this cycle ---------- */
  // new: the market list shows a letter this symbol's record lacks · none: never read · old: record past its 12 hours
  function plan(list, data, feed, now, cfg) {
    cfg = cfg || CFG; data = data || {}; var core = list.core == null ? list.length : list.core;
    var fresh = {}; (feed || []).forEach(function (L) { (fresh[L.sym] = fresh[L.sym] || []).push(L); });
    var rows = list.map(function (sym, i) {
      var E = data[sym], k = norm(sym), have = {}; ((E && E.letters) || []).forEach(function (L) { have[letterId(L)] = 1; });
      var miss = (fresh[k] || []).filter(function (L) { return !have[letterId(L)]; });
      var why = !E ? 'none' : miss.length ? 'new' : now - (E.at || 0) > cfg.ttl ? 'old' : null;
      return { sym: sym, i: i, why: why, at: E ? E.at || 0 : 0, n: miss.length, core: i < core };
    }).filter(function (r) { return r.why; });
    // holdings and desk first; a market-list company never pushes back a holding's refresh
    var w = { new: 0, none: 1, old: 3 }, wx = { new: 2, none: 4, old: 5 };
    rows.sort(function (a, b) { return (a.core ? w : wx)[a.why] - (b.core ? w : wx)[b.why] || (a.why === 'old' ? a.at - b.at : 0) || a.i - b.i; });
    return rows.slice(0, cfg.perCycle);
  }

  /* ---------- keep the store small (it is published as codal.json) ---------- */
  function prune(S, list, now, cfg) {
    cfg = cfg || CFG; var on = {}; list.forEach(function (s) { on[s] = 1; }); var D = {}, cut = 0;
    Object.keys((S && S.data) || {}).forEach(function (sym) { var E = S.data[sym]; if (!on[sym] && now - (E.at || 0) > cfg.drop) { cut++; return; }
      D[sym] = Object.assign({}, E, { letters: (E.letters || []).slice(0, cfg.keep) }); });
    return { S: Object.assign({}, S, { data: D }), dropped: cut };
  }

  /* ---------- codal-status.json: what the market platform and the Telegram bot read (no holdings, no token) ---------- */
  function status(st, S, now, ver) {
    var D = (S && S.data) || {}, syms = Object.keys(D), newest = '', withEps = 0, letters = 0;
    syms.forEach(function (k) { var E = D[k] || {}; if (E.eps && E.eps.ttm != null) withEps++;
      (E.letters || []).forEach(function (L) { letters++; if (L.t && String(L.t) > newest) newest = String(L.t); }); });
    return { version: 1, by: 'pc', at: new Date(now).toISOString(), app: ver || null, reach: st.reach || null, why: st.why || null,
      lastOk: st.lastOk ? new Date(st.lastOk).toISOString() : null, lastTry: st.lastTry ? new Date(st.lastTry).toISOString() : null,
      codalAt: S && S.at ? new Date(S.at).toISOString() : null, codalPublishedAt: st.pubAt ? new Date(st.pubAt).toISOString() : null,
      symbols: syms.length, letters: letters, withEps: withEps, newestLetter: newest || null, readTotal: st.read || 0 };
  }

  /* ---------- when the next cycle runs (Tehran time) ---------- */
  function tehranHour(now) { return new Date(now + 3.5 * 36e5).getUTCHours(); }
  function nextDelay(ok, now, cfg) { cfg = cfg || CFG; if (!ok) return cfg.retry; var h = tehranHour(now); return h >= 7 ? cfg.every : cfg.night; }

  /* ---------- runtime (desktop main window only) ---------- */
  function U() { return Hub.util; }
  function get(k, d) { return U() && U().store ? U().store.get(k, d) : d; }
  function put(k, v) { if (U() && U().store) U().store.set(k, v); }
  function state() { return Object.assign({ on: true, reach: null, why: null, lastOk: 0, lastTry: 0, next: 0, read: 0, fails: 0, pubAt: 0, pubWhy: null, newsAt: 0, log: [] }, get(KEY, null) || {}); }
  function save(st) { st.log = (st.log || []).slice(-30); put(KEY, st); try { root.dispatchEvent(new Event('hub:codalwatch')); } catch (e) { /* old browsers */ } }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  // open positions of the portfolio (Hub.portfolio.holdings() → {rows: [{sym, …}]})
  function holdings() { try { var H = Hub.portfolio && Hub.portfolio.holdings && Hub.portfolio.holdings(); return ((H && H.rows) || []).map(function (x) { return x && x.sym; }).filter(Boolean); } catch (e) { return []; } }

  // why a cycle failed, in words that point at the real cause: HTTP 429 is Codal limiting this computer's requests,
  // not a VPN or a non-Iranian IP; any other HTTP code means Codal itself answered with an error
  function failWhy(e) {
    var m = String(e && e.message || e || '');
    if (/HTTP 429/.test(m)) return 'کدال تعداد درخواست‌های این کامپیوتر را محدود کرده است (HTTP 429). مشکل از اینترنت یا فیلترشکن نیست؛ برنامه صبر می‌کند و بعد خودش دوباره می‌خواند.';
    if (/HTTP \d{3}/.test(m)) return 'کدال با خطا جواب داد (' + m + '). برنامه بعداً دوباره می‌خواند.';
    return 'کدال جواب نداد (اینترنت قطع است یا IP ایران نیست، مثلاً فیلترشکن روشن است): ' + m;
  }
  var RUN = null, T = null;
  // is Altis (or its Iran server) reading Codal? Its status file on the platform says so; unreadable = no
  function altisReads() {
    if (!root.fetch || !(Hub.desktop && Hub.desktop.ui)) return Promise.resolve(false);
    return root.fetch('https://amir6990.github.io/Signal/hub/data/codal-status.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return !!(j && j.by === 'app' && Date.now() - Date.parse(j.at) < CFG.other); }).catch(function () { return false; });
  }
  function tick(force) {
    if (RUN) return RUN;
    var st = state(), now = Date.now(); if (!st.on && !force) return Promise.resolve(st);
    if (!Hub.codal || !Hub.data || !Hub.data.web) return Promise.resolve(st);
    st.lastTry = now; st.by = null;
    var stand = {}, first = force ? Promise.resolve() : altisReads().then(function (yes) { if (yes) throw stand; if (now < (st.holdUntil || 0)) throw new Error('HTTP 429'); });
    RUN = first.then(function () { return Hub.data.web(FEED, 'codal'); }).then(function (j) {
      var feed = null; try { feed = parseFeed(j); } catch (e) { st.feedWhy = e.message; }
      st.reach = 'ok'; st.why = null;
      var C = get(Hub.codal.KEY, null) || { cv: 'codal1', at: 0, data: {} }, list = watchList(get('hub.actiondesk.v1', null), holdings(), feed), todo = plan(list, C.data, feed, now), done = 0, fails = 0, i = 0, lastErr = null;
      function one() { if (i >= todo.length || fails >= CFG.failStop) return Promise.resolve();
        var r = todo[i++]; return wait(CFG.gap).then(function () { return Hub.codal.get(r.sym, true); }).then(function () { done++; fails = 0; }, function (e) { fails++; lastErr = e; if (e && e.limited) fails = CFG.failStop; }).then(one); }
      return one().then(function () {
        var S = get(Hub.codal.KEY, null); if (S) { var P = prune(S, list, Date.now()); put(Hub.codal.KEY, P.S); }
        if (fails >= CFG.failStop) { st.reach = 'no'; st.why = /HTTP 429/.test(String(lastErr && lastErr.message)) ? failWhy(lastErr) : 'کدال وسط کار جواب نداد'; }
        st.read += done; st.log.push({ at: Date.now(), feed: feed ? feed.length : null, todo: todo.length, done: done, fail: fails });
        if (done) try { root.dispatchEvent(new Event('hub:codal-updated')); } catch (e) { /* ignore */ }
        if (fails < CFG.failStop) st.lastOk = Date.now();
        if (done) st.dirty = true;
        return st.dirty ? publish(st) : null;
      });
    }, function (e) {
      if (e === stand) { st.reach = 'ok'; st.why = null; st.by = 'altis'; return null; }
      st.reach = 'no'; st.why = failWhy(e); st.log.push({ at: Date.now(), err: String(e && e.message || e).slice(0, 160) }); })
      .then(function () { return news(st); })
      .then(function () { return st.by === 'altis' ? null : beat(st); })
      .then(function () { var lim = st.reach === 'no' && /HTTP 429/.test(st.why || ''); if (lim && now >= (st.holdUntil || 0)) st.holdUntil = Date.now() + CFG.held; if (!lim) st.holdUntil = 0;
        st.next = Math.max(Date.now() + nextDelay(st.reach === 'ok', Date.now()), st.holdUntil || 0); save(st); RUN = null; return st; }, function (e) { st.why = String(e && e.message || e); st.next = Date.now() + CFG.retry; save(st); RUN = null; return st; });
    return RUN;
  }
  // codal.json for the iPhone app and the desk: only with a token on this computer, at most once an hour
  function publish(st) {
    var DS = Hub.dataSync; if (!DS || DS.served()) return null;
    var c = DS.cfg(); if (!c.token) { st.pubWhy = 'توکن GitHub روی این کامپیوتر ثبت نشده؛ نتیجهٔ کدال فقط روی همین کامپیوتر دیده می‌شود.'; return null; }
    if (Date.now() - (st.pubAt || 0) < CFG.pubEvery) return null;
    return DS.publish(['codal']).then(function () { st.pubAt = Date.now(); st.pubWhy = null; st.dirty = false; }, function (e) { st.pubWhy = 'انتشار codal.json ناموفق: ' + (e && e.message || e); });
  }
  // codal-status.json every 2 hours from 07:00 Tehran, also after a failed cycle (it then says why)
  function beat(st) {
    var DS = Hub.dataSync; if (!DS || DS.served() || !DS.putFile) return null;
    if (!DS.cfg().token) { st.beatWhy = 'توکن GitHub روی این کامپیوتر ثبت نشده؛ وضعیت کدال منتشر نمی‌شود.'; return null; }
    var now = Date.now(); if (now - (st.beatAt || 0) < CFG.beatEvery || tehranHour(now) < 7) return null;
    var body = JSON.stringify(status(st, get(Hub.codal.KEY, null), now, Hub.desktop && Hub.desktop.version), null, 1) + '\n';
    return DS.putFile('hub/data/codal-status.json', body, 'data: codal status from PC').then(function () { st.beatAt = Date.now(); st.beatWhy = null; }, function (e) { st.beatWhy = 'انتشار وضعیت کدال ناموفق: ' + (e && e.message || e); });
  }
  function news(st) {
    if (!Hub.news || !Hub.news.fetchAll || Date.now() - (st.newsAt || 0) < CFG.newsEvery) return null;
    return Hub.news.fetchAll().then(function (r) { st.newsAt = Date.now(); st.newsOk = r ? r.ok + ' از ' + r.total : null; }, function () { st.newsAt = Date.now(); });
  }
  function schedule(ms) { clearTimeout(T); T = setTimeout(function () { tick(false).then(function (st) { schedule(Math.max(6e4, (st.next || 0) - Date.now()) || CFG.every); }); }, ms); }
  function start() { if (T || !root.document || !(Hub.desktop && Hub.desktop.ui)) return false; schedule(CFG.first); return true; }
  function setOn(v) { var st = state(); st.on = !!v; save(st); }

  Hub.codalWatch = { KEY: KEY, FEED: FEED, CFG: CFG, start: start, tick: tick, state: state, setOn: setOn, status: status, parseFeed: parseFeed, watchList: watchList, plan: plan, prune: prune, nextDelay: nextDelay, failWhy: failWhy };
  if (typeof module !== 'undefined' && module.exports) module.exports = Hub.codalWatch;
  if (root.document) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else setTimeout(start, 0); }
})(typeof window !== 'undefined' ? window : globalThis);
