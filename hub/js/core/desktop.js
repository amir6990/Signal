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
  function postStrict(m) { if (ch) ch.postMessage(m); }   // a result that cannot be copied throws here and the job reports it
  function emit(m) { listeners.forEach(function (f) { try { f(m); } catch (e) { /* ignore */ } }); }

  /* ---------- UI side: ask the background window to run a job ---------- */
  function run(cmd, args, onProg) { if (!isUi || !ch) return Promise.reject(new Error('no background window'));
    var id = 'j' + Date.now().toString(36) + (++seq);
    return new Promise(function (res, rej) { pend[id] = { res: res, rej: rej, cmd: cmd, at: Date.now(), prog: onProg || null }; emit({ t: 'queued', id: id, cmd: cmd });
      var send = function () { post({ t: 'cmd', id: id, cmd: cmd, args: args || null }); };
      if (ready) send(); else { waiters.push(send); try { BR.startBg(); } catch (e) { rej(e); } } }); }
  // a finished job: a packed result is unpacked here (views over its blocks, arrays built when first read); jobs that return data resolve with it
  function settle(p, m, chunks) {
    var fin = function () { emit(m); if (m.ok) p.res(m.data !== undefined ? m.data : m.msg); else p.rej(new Error(m.msg || 'ناموفق')); };
    if (m.ok && m.graph && Hub.xfer && Hub.xfer.decodeAsync) { var g = m.graph; delete m.graph;   // rebuilt in slices of ≈ 8 ms: the page keeps answering
      Hub.xfer.decodeAsync(g, chunks || [], m.where || null, 8).then(function (d) { m.data = d; fin(); }, function (x) { m.ok = false; m.msg = 'بازکردن نتیجه ناموفق بود: ' + x.message; fin(); }); return; }
    if (m.ok && m.packed && m.data !== undefined && Hub.xfer) { try { Hub.xfer.unpack(m.data, chunks || [], m.where || null); } catch (x) { m.ok = false; m.msg = 'بازکردن نتیجه ناموفق بود: ' + x.message; } }
    fin(); }
  function busy() { return Object.keys(pend).length > 0; }
  function jobs() { return Object.keys(pend).map(function (k) { return { id: k, cmd: pend[k].cmd, at: pend[k].at }; }); }

  /* ---------- engine side: run the commands, report progress ---------- */
  var CMDS = {}, queue = [], working = false, lastDone = Date.now(), LOADED = false;   // engine: no job starts before all stored data is in memory
  function register(name, fn) { CMDS[name] = fn; }
  function pump() { if (!LOADED || working || !queue.length) return; var m = queue.shift(), fn = CMDS[m.cmd]; working = true;
    var fin = function (ok, msg, data, packIt) { working = false; lastDone = Date.now(); var o = { t: 'done', id: m.id, ok: ok, msg: msg || '' }, P = null; if (data !== undefined) o.data = data;
      // a large result travels packed (typed columns, one block copy) and is restored here right after the post
      // the typed blocks follow as separate messages of ≈ 16 MB, so the page takes them one short task at a time
      if (packIt && data !== undefined && Hub.xfer) { try { P = Hub.xfer.pack(data, { chunk: 16 * 1048576 }); o.packed = 1; o.where = P.where; o.nchunks = P.chunks.length; } catch (e) { if (P) P.restore(); P = null; }
        // and the object structure as typed arrays + one text (rebuilt on the page in short slices); if it cannot be encoded the ordinary copy is sent
        if (P && Hub.xfer.encode) { try { o.graph = Hub.xfer.encode(data); delete o.data; } catch (e) { delete o.graph; } } }
      try { postStrict(o); if (P) P.chunks.forEach(function (buf, i) { postStrict({ t: 'chunk', id: m.id, i: i, buf: buf }); }); }
      catch (e) { var o2 = { t: 'done', id: m.id, ok: false, msg: 'نتیجه قابل انتقال نبود: ' + (e && e.message || e) }; post(o2); } finally { if (P) P.restore(); } setTimeout(pump, 0); };
    if (!fn) return fin(false, 'دستور ناشناخته: ' + m.cmd);
    try { var r = fn(m.args, function (lines) { post({ t: 'prog', id: m.id, lines: lines }); }); var flush = function () { return Hub.util && Hub.util.store && Hub.util.store.flush ? Hub.util.store.flush() : null; };   // results are in IndexedDB before the UI hears «done»
      Promise.resolve(r).then(function (v) { return Promise.resolve(flush()).then(function () { fin(true, v && v.msg, v ? v.data : undefined, !!(v && v.pack)); }); }, function (e) { fin(false, e && e.message || String(e)); }); }
    catch (e) { fin(false, e && e.message || String(e)); } }
  function report(id, lines) { post({ t: 'prog', id: id, lines: lines }); }

  if (ch) ch.onmessage = function (e) { var m = e.data || {};
    if (isUi) {
      if (m.t === 'ready') { ready = true; var w = waiters; waiters = []; w.forEach(function (f) { f(); }); }
      else if (m.t === 'bye') { ready = false; }
      else if (m.t === 'prog' && pend[m.id]) { if (pend[m.id].prog) try { pend[m.id].prog(m.lines); } catch (x) { /* ignore */ } emit(m); }
      else if (m.t === 'done' && pend[m.id]) { var p = pend[m.id];
        if (m.ok && m.packed && m.nchunks > 0) { p.wait = { m: m, got: new Array(m.nchunks), left: m.nchunks }; return; }   // the blocks follow
        delete pend[m.id]; settle(p, m); }
      else if (m.t === 'chunk' && pend[m.id] && pend[m.id].wait) { var q = pend[m.id], W = q.wait; if (W.got[m.i] === undefined) { W.got[m.i] = m.buf; W.left--; }
        if (!W.left) { delete pend[m.id]; settle(q, W.m, W.got); } } }
    else if (isEngine) {
      if (m.t === 'cmd') { queue.push(m); pump(); }
      else if (m.t === 'ping' && LOADED) post({ t: 'ready' }); } };

  // the engine window announces itself once the store is open, and asks the application to close it after 60 s with nothing to do
  if (isEngine) { root.addEventListener('load', function () { var go = function () { LOADED = true; lastDone = Date.now(); post({ t: 'ready' }); pump(); }, st = Hub.util && Hub.util.store; if (st && st.loaded) st.loaded().then(go, go); else if (st && st.ready) st.ready().then(go, go); else go(); });   // ready only once ALL stored data is in memory: a job started earlier would run on part of the data
    setInterval(function () { if (LOADED && !working && !queue.length && Date.now() - lastDone > 60000) { post({ t: 'bye' }); try { BR.bgIdle(); } catch (e) { /* ignore */ } } }, 10000); }
  if (isUi) { try { post({ t: 'ping' }); } catch (e) { /* ignore */ }
    // the background window was closed or crashed while jobs were waiting: they fail now (the callers fall back or report), never hang
    if (BR.onBgGone) try { BR.onBgGone(function () { ready = false; var P = pend; pend = {}; Object.keys(P).forEach(function (id) { emit({ t: 'done', id: id, ok: false }); P[id].rej(new Error('پنجرهٔ محاسبهٔ پس‌زمینه بسته شد')); }); }); } catch (e) { /* ignore */ } }

  // background switches (run beside the Windows clock, start with Windows): null in builds before 1.1.41 or outside the app
  function bgGet() { return BR && BR.bgGet ? BR.bgGet() : Promise.resolve(null); }
  function bgSet(o) { return BR && BR.bgSet ? BR.bgSet(o) : Promise.resolve(null); }
  Hub.desktop = { on: on, ui: isUi, engine: isEngine, bgGet: bgGet, bgSet: bgSet, version: on && BR.version ? BR.version : null, run: run, busy: busy, jobs: jobs, register: register, report: report,
    onEvent: function (f) { listeners.push(f); }, info: function () { return on && BR.info ? BR.info() : Promise.resolve(null); },
    backupTo: function (name, text) { return on && BR.saveFile ? BR.saveFile(name, text) : Promise.reject(new Error('فقط در برنامهٔ دسکتاپ')); },
    openFile: function () { return on && BR.openFile ? BR.openFile() : Promise.reject(new Error('فقط در برنامهٔ دسکتاپ')); } };
})(typeof window !== 'undefined' ? window : globalThis);
