/* Finance Hub — desktop application bridge (directive 36).
   In the Windows application the hub runs as two windows of one origin:
   - the UI window (role «ui»): draws pages, never runs the full update or a central-engine recomputation itself;
   - the background window (role «engine», hidden, opened on demand by the application and closed when idle): runs those jobs.
   They talk over a BroadcastChannel ('hub-bg'); results reach the UI through the shared store (IndexedDB) and its existing change
   events (directive 31), so every page shows the new run without recomputing it. Outside the desktop application (browser, phone,
   files) this module does nothing and every page works as before. */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  var BR = root.hubDesktop || null;                     // exposed by the application's preload script
  var role = null; try { role = new URLSearchParams(root.location.search).get('role'); } catch (e) { /* old browsers */ }
  var on = !!BR, isEngine = on && role === 'engine', isUi = on && !isEngine;
  var ch = null; try { if (on && root.BroadcastChannel) ch = new root.BroadcastChannel('hub-bg'); } catch (e) { ch = null; }
  var pend = {}, seq = 0, ready = false, waiters = [], listeners = [];
  function post(m) { if (ch) try { ch.postMessage(m); } catch (e) { /* closed */ } }
  function emit(m) { listeners.forEach(function (f) { try { f(m); } catch (e) { /* ignore */ } }); }

  /* ---------- UI side: ask the background window to run a job ---------- */
  function run(cmd, args, onProg) { if (!isUi || !ch) return Promise.reject(new Error('no background window'));
    var id = 'j' + Date.now().toString(36) + (++seq);
    return new Promise(function (res, rej) { pend[id] = { res: res, rej: rej, cmd: cmd, at: Date.now(), prog: onProg || null }; emit({ t: 'queued', id: id, cmd: cmd });
      var send = function () { post({ t: 'cmd', id: id, cmd: cmd, args: args || null }); };
      if (ready) send(); else { waiters.push(send); try { BR.startBg(); } catch (e) { rej(e); } } }); }
  function busy() { return Object.keys(pend).length > 0; }
  function jobs() { return Object.keys(pend).map(function (k) { return { id: k, cmd: pend[k].cmd, at: pend[k].at }; }); }

  /* ---------- engine side: run the commands, report progress ---------- */
  var CMDS = {}, queue = [], working = false, lastDone = Date.now();
  function register(name, fn) { CMDS[name] = fn; }
  function pump() { if (working || !queue.length) return; var m = queue.shift(), fn = CMDS[m.cmd]; working = true;
    var fin = function (ok, msg) { working = false; lastDone = Date.now(); post({ t: 'done', id: m.id, ok: ok, msg: msg || '' }); setTimeout(pump, 0); };
    if (!fn) return fin(false, 'دستور ناشناخته: ' + m.cmd);
    try { var r = fn(m.args, function (lines) { post({ t: 'prog', id: m.id, lines: lines }); }); var flush = function () { return Hub.util && Hub.util.store && Hub.util.store.flush ? Hub.util.store.flush() : null; };   // results are in IndexedDB before the UI hears «done»
      Promise.resolve(r).then(function (v) { return Promise.resolve(flush()).then(function () { fin(true, v && v.msg); }); }, function (e) { fin(false, e && e.message || String(e)); }); }
    catch (e) { fin(false, e && e.message || String(e)); } }
  function report(id, lines) { post({ t: 'prog', id: id, lines: lines }); }

  if (ch) ch.onmessage = function (e) { var m = e.data || {};
    if (isUi) {
      if (m.t === 'ready') { ready = true; var w = waiters; waiters = []; w.forEach(function (f) { f(); }); }
      else if (m.t === 'bye') { ready = false; }
      else if (m.t === 'prog' && pend[m.id]) { if (pend[m.id].prog) try { pend[m.id].prog(m.lines); } catch (x) { /* ignore */ } emit(m); }
      else if (m.t === 'done' && pend[m.id]) { var p = pend[m.id]; delete pend[m.id]; emit(m); if (m.ok) p.res(m.msg); else p.rej(new Error(m.msg || 'ناموفق')); } }
    else if (isEngine) {
      if (m.t === 'cmd') { queue.push(m); pump(); }
      else if (m.t === 'ping') post({ t: 'ready' }); } };

  // the engine window announces itself once the store is open, and asks the application to close it after 60 s with nothing to do
  if (isEngine) { root.addEventListener('load', function () { var go = function () { post({ t: 'ready' }); }; if (Hub.util && Hub.util.store && Hub.util.store.ready) Hub.util.store.ready().then(go, go); else go(); });
    setInterval(function () { if (!working && !queue.length && Date.now() - lastDone > 60000) { post({ t: 'bye' }); try { BR.bgIdle(); } catch (e) { /* ignore */ } } }, 10000); }
  if (isUi) { try { post({ t: 'ping' }); } catch (e) { /* ignore */ }
    // the background window was closed or crashed while jobs were waiting: they fail now (the callers fall back or report), never hang
    if (BR.onBgGone) try { BR.onBgGone(function () { ready = false; var P = pend; pend = {}; Object.keys(P).forEach(function (id) { emit({ t: 'done', id: id, ok: false }); P[id].rej(new Error('پنجرهٔ محاسبهٔ پس‌زمینه بسته شد')); }); }); } catch (e) { /* ignore */ } }

  Hub.desktop = { on: on, ui: isUi, engine: isEngine, version: on && BR.version ? BR.version : null, run: run, busy: busy, jobs: jobs, register: register, report: report,
    onEvent: function (f) { listeners.push(f); }, info: function () { return on && BR.info ? BR.info() : Promise.resolve(null); },
    backupTo: function (name, text) { return on && BR.saveFile ? BR.saveFile(name, text) : Promise.reject(new Error('فقط در برنامهٔ دسکتاپ')); },
    openFile: function () { return on && BR.openFile ? BR.openFile() : Promise.reject(new Error('فقط در برنامهٔ دسکتاپ')); } };
})(typeof window !== 'undefined' ? window : globalThis);
