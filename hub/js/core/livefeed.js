/* =====================================================================
 * LIVE FEED — the app's one connection to the local data collector (hub-live, http://127.0.0.1:8791).
 *   Hub.live.get(key)      -> { px, ts, recv, ageSec, status, source, basis, quality, conflict, block } | null
 *   Hub.live.status()      -> { connected, lastOk, n, error, base, ver }
 *   Hub.live.monitor()     -> Promise of the collector's monitoring snapshot
 *   Hub.live.block(key)    -> reason string when a LIVE-connected asset has no usable fresh price (Stale / Offline), else null
 * Prices are handed to the existing light layer (Hub.alerts.evaluatePrices → hub.livepx.v1) so stop / entry-zone logic, alerts and every page use
 * the SAME quote. Quotes with status Stale / Offline / Estimated are never handed over. When the collector is not running nothing changes:
 * the app behaves exactly as before and says so ("not connected").
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {}, KEY = 'hub.live.v1', DEF = { base: 'http://127.0.0.1:8791', on: true };
  var M = {}, S = { connected: false, lastOk: 0, n: 0, error: null, ver: 0 }, since = 0, T = null, busy = false, pend = {}, lastEval = 0, evalT = null, lastFull = 0;
  function cfg() { var c = Hub.util && Hub.util.store ? Hub.util.store.get(KEY, null) : null; return Object.assign({}, DEF, c || {}); }
  function setCfg(c) { if (Hub.util && Hub.util.store) Hub.util.store.set(KEY, Object.assign(cfg(), c)); restart(); }
  var USABLE = { Live: 1, Delayed: 1, Closed: 1 };
  function ping(k) { try { root.document && root.document.dispatchEvent(new root.CustomEvent('hub:live', { detail: { k: k } })); } catch (e) { /* no DOM */ } }
  function flush() {
    evalT = null; lastEval = Date.now(); var map = pend; pend = {}; var ks = Object.keys(map); if (!ks.length) return;
    try { if (Hub.alerts && Hub.alerts.evaluatePrices) { var res = Hub.alerts.evaluatePrices(map, { m: 'live' }); if (res && res.events && res.events.length && Hub.alerts.deliver) Hub.alerts.deliver(res.events); } } catch (e) { /* the light layer is optional */ }
  }
  function apply(by, full) {
    var changed = false, now = Date.now();
    Object.keys(by).forEach(function (k) { var q = by[k]; if (!q || !(q.px > 0)) return; var old = M[k]; if (!old || old.status !== q.status || old.source !== q.source || !!old.conflict !== !!q.conflict) { S.ver++; changed = true; }
      M[k] = q; q.block = (q.status === 'Stale' || q.status === 'Offline') ? (q.status === 'Offline' ? 'منبع زنده در دسترس نیست' : 'قیمت زنده کهنه است (' + Math.round((q.ageSec || 0) / 60) + ' دقیقه)') : null;
      if (USABLE[q.status] && (!old || old.px !== q.px || old.ts !== q.ts)) pend[k] = { px: q.px, at: q.ts || now, src: (q.source || '') + ' (' + q.status + ')' }; });
    if (Object.keys(pend).length && !evalT) evalT = setTimeout(flush, Math.max(500, 20000 - (Date.now() - lastEval)));   // at most one pass of the light layer per 20 s
    if (changed) ping('status');
  }
  function poll() {
    if (busy || !cfg().on) return; busy = true; var c = cfg(), full = !since || Date.now() - lastFull > 120000, url = c.base.replace(/\/$/, '') + '/api/latest' + (full ? '' : '?since=' + since);
    root.fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (j) {
      S.connected = true; S.lastOk = Date.now(); S.error = null; if (full) lastFull = Date.now(); since = (j.at || Date.now()) - 15000; apply(j.by || {}, full); S.n = Object.keys(M).length;
    }).catch(function (e) { if (S.connected) { S.ver++; ping('status'); } S.connected = false; S.error = String(e && e.message || e).slice(0, 80); }).then(function () { busy = false; });
  }
  function restart() { if (T) clearInterval(T); T = null; since = 0; if (!cfg().on || !root.fetch) return; poll(); T = setInterval(poll, 4000); }
  function alive() { return S.connected && Date.now() - S.lastOk < 30000; }
  function get(k) { var q = M[k]; if (!q || !alive()) return null; var o = Object.assign({}, q); o.ageSec = Math.max(0, Math.round((Date.now() - (q.ts || q.recv)) / 1000)); return o; }
  function block(k) { var q = get(k); return q ? q.block || null : null; }
  function monitor() { var c = cfg(); return root.fetch(c.base.replace(/\/$/, '') + '/api/monitor', { cache: 'no-store' }).then(function (r) { return r.json(); }); }
  function summary() { var by = {}, n = 0; Object.keys(M).forEach(function (k) { var s = M[k].status; by[s] = (by[s] || 0) + 1; n++; }); return { n: n, by: by, connected: alive() }; }
  Hub.live = { get: get, block: block, status: function () { return Object.assign({ base: cfg().base, connected: alive() }, S, { connected: alive() }); }, monitor: monitor, summary: summary, all: function () { var o = {}; Object.keys(M).forEach(function (k) { o[k] = Object.assign({}, M[k]); }); return o; }, cfg: cfg, setCfg: setCfg, restart: restart, _apply: apply, _flush: flush };
  Object.defineProperty(Hub.live, 'ver', { get: function () { return S.ver; } });
  if (root.document) { var go = function () { try { restart(); } catch (e) { /* offline */ } }; if (root.document.readyState === 'complete') setTimeout(go, 1500); else root.addEventListener('load', function () { setTimeout(go, 1500); }); }
})(typeof window !== 'undefined' ? window : globalThis);
