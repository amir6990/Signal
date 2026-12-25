/* Codal in Altis — the app reads Codal itself, on this computer, with no GitHub token.
 *
 * Why here: Codal answers only from inside Iran, so the cloud cannot read it; the user's computer can. Until now only
 * Finance Hub did this and published the result to GitHub with a token. Market Watch now runs the same reader in its own
 * main process and hands the result straight to its window, so the fundamental pages fill up without a token.
 *
 * The reading itself is Finance Hub's code, unchanged: vendor/codal.js (letters + trailing EPS from the statements) and
 * vendor/codalwatch.js (the cycle: market-wide list → symbols that matter → at most 12 a cycle, 2.5 s apart → prune).
 * tests/codal.test.js checks the two copies are byte-identical to hub/js/core/, so a fix there cannot be missed here.
 * This file only gives that code what the browser gave it in Finance Hub:
 *   Hub.data.web / Hub.data.text   a fetch limited to Codal's hosts, 25 s timeout
 *   Hub.util.store                 a JSON file in the app's folder (userData/codal-store.json)
 * and adds: the desk's symbols from the live platform (hub/data/actiondesk.json), the schedule, a status in the same
 * shape as codal-status.json (by: 'app'), and reading one symbol when the user opens its page.
 * With the GitHub token saved for the market-data relay, the result is also published to hub/data/codal.json and
 * codal-status.json (see publish below), so the web and iPhone platform and the Telegram bot get it without Finance Hub. */
'use strict';
const fs = require('fs');
const path = require('path');

const CODAL_HOSTS = new Set(['search.codal.ir', 'codal.ir', 'www.codal.ir']);
const DESK_URL = 'https://amir6990.github.io/Signal/hub/data/actiondesk.json';

// a JSON file as the store; written 0.5 s after the last change, through a temporary file
function fileStore(file) {
  let S = {};
  try { S = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (e) { S = {}; }
  let t = null;
  const flush = () => {
    clearTimeout(t); t = null;
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + '.tmp', JSON.stringify(S)); fs.renameSync(file + '.tmp', file); } catch (e) { /* read-only profile: keep in memory */ }
  };
  return {
    get(k, d) { return Object.prototype.hasOwnProperty.call(S, k) ? S[k] : d; },
    set(k, v) { S[k] = v; clearTimeout(t); t = setTimeout(flush, 500); return true; },
    flush
  };
}

// one valid symbol: Persian/Arabic letters and digits, 1–20 characters
function validSym(s) { s = String(s == null ? '' : s).trim(); return /^[؀-ۿ‌0-9 ]{1,20}$/.test(s) ? s : null; }

/* create({fetch, file, version, now, timers}) → {start, stop, now (read now), sym (one symbol), snapshot, status}
 * fetch(url, {signal}) → a WHATWG Response (Electron net.fetch in the app, a fake in tests) */
function create(opt) {
  const fetchFn = opt.fetch;
  const now = opt.now || (() => Date.now());
  const store = opt.store || fileStore(opt.file);
  const onChange = opt.onChange || (() => {});
  const log = opt.log || (() => {});

  // one Codal request at a time, at least opt.gap ms apart (2.5 s), shared by the watch cycle and the history backfill
  const GAP = opt.gap == null ? 2500 : opt.gap;
  let lastReq = 0, line = Promise.resolve();
  // HTTP 429 = Codal limits how many requests this computer sends. The app then sends NOTHING to Codal until the wait it
  // asks for (Retry-After) or, without one, 10 minutes, doubling after each new 429 up to 2 hours; a normal answer resets it.
  const HOLD = { first: 10 * 6e4, max: 2 * 36e5 };
  // the wait survives a restart of the app (kept in the store), so opening Altis again does not hit Codal at once and lengthen the block
  const held = store.get('codal.hold', null) || {};
  let holdUntil = Number(held.until) > now() ? Number(held.until) : 0, backoff = Number(held.backoff) || 0;
  const keepHold = () => { try { store.set('codal.hold', { until: holdUntil, backoff }); } catch (e) { /* in memory only */ } };
  function limitErr(until) { const e = new Error('HTTP 429'); e.limited = true; e.until = until; return e; }
  function retryAfter(r) {
    const v = r && r.headers && typeof r.headers.get === 'function' ? r.headers.get('retry-after') : null; if (v == null || v === '') return 0;
    if (/^\s*\d+\s*$/.test(v)) return +v * 1e3;
    const t = Date.parse(v); return isFinite(t) ? Math.max(0, t - now()) : 0;
  }
  function slot() {
    const p = line.then(() => new Promise((r) => setTimeout(r, Math.max(0, GAP - (now() - lastReq))))).then(() => { lastReq = now(); });
    line = p.catch(() => {}); return p;
  }
  function req(url, as) {
    let u; try { u = new URL(url); } catch (e) { return Promise.reject(new Error('نشانی نادرست')); }
    if (u.protocol !== 'https:' || !CODAL_HOSTS.has(u.hostname)) return Promise.reject(new Error('فقط کدال: ' + u.hostname));
    if (now() < holdUntil) return Promise.reject(limitErr(holdUntil));
    return slot().then(() => (now() < holdUntil ? Promise.reject(limitErr(holdUntil)) : send(u, as)));
  }
  function send(u, as) {
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 25e3);
    return Promise.resolve(fetchFn(u.href, { signal: ac.signal, headers: { accept: as === 'json' ? 'application/json, text/plain, */*' : 'text/html,*/*' } }))
      .then((r) => {
        if (r.status === 429) {
          backoff = backoff ? Math.min(HOLD.max, backoff * 2) : HOLD.first;
          holdUntil = now() + Math.min(HOLD.max, Math.max(backoff, retryAfter(r)));
          log('codal: HTTP 429, nothing is sent to Codal until ' + new Date(holdUntil).toISOString());
          keepHold();
          throw limitErr(holdUntil);
        }
        if (!r.ok) throw new Error('HTTP ' + r.status);
        if (backoff || holdUntil) { backoff = 0; holdUntil = 0; keepHold(); }
        return as === 'json' ? r.json() : r.text();
      })
      .finally(() => clearTimeout(tm));
  }

  // Finance Hub's code runs on globalThis.Hub; give it the network and the store, then load it once
  const Hub = globalThis.Hub = globalThis.Hub || {};
  Hub.data = { web: (url) => req(url, 'json'), text: (url) => req(url, 'text') };
  Hub.util = { store };
  const codal = require('./vendor/codal.js');
  const watch = require('./vendor/codalwatch.js');

  let T = null, stopped = false, desking = 0;
  // the desk's symbols (buys, sell-queue warnings) come first in the list; read from the live platform at most every 30 min
  function desk() {
    if (now() - desking < 30 * 6e4) return Promise.resolve();
    desking = now();
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 25e3);
    return Promise.resolve(fetchFn(DESK_URL + '?t=' + now(), { signal: ac.signal }))
      .then((r) => (r.ok ? r.json() : null)).then((j) => { const S = j && j.stores && j.stores['hub.actiondesk.v1']; if (S && Array.isArray(S.items)) store.set('hub.actiondesk.v1', S); })
      .catch(() => { /* offline: keep the last desk */ }).finally(() => clearTimeout(tm));
  }
  // ---- publishing: with the GitHub token saved for «send market data to Altis» (opt.publish, relay.js putFile), what the app
  // read goes to hub/data/codal.json (at most once an hour, only when something new was read) and hub/data/codal-status.json
  // (every 2 hours from 07:00 Tehran, and at once when Codal stops or starts answering), so the web and iPhone platform and the
  // Telegram bot see it too. Without a token nothing leaves this computer and the reason is in the status. ----
  const PUB = { every: 60 * 6e4, beat: 2 * 36e5, change: 10 * 6e4 };
  const PKEY = 'altis.codalpub';
  function pubState() { return Object.assign({ pubAt: 0, lastSAt: 0, pubWhy: null, beatAt: 0, beatWhy: null, reach: null }, store.get(PKEY, null) || {}); }
  const thour = (t) => new Date(t + 3.5 * 36e5).getUTCHours();
  const why = (e) => String(e && e.message || e).slice(0, 200);
  function publish() {
    if (typeof opt.publish !== 'function') return Promise.resolve(null);
    const P = pubState(), S = store.get(codal.KEY, null), t0 = now(), ws = watch.state();
    const fresh = S && S.cv === 'codal1' && Object.keys(S.data || {}).length > 0 && (S.at || 0) > (P.lastSAt || 0);
    let p = Promise.resolve();
    if (fresh && t0 - P.pubAt >= PUB.every) {
      const body = JSON.stringify({ version: 1, publishedAt: new Date(t0).toISOString(), by: 'app', stores: { [codal.KEY]: S } });
      p = p.then(() => opt.publish('hub/data/codal.json', body, 'data: codal from Altis')).then(() => { P.pubAt = now(); P.lastSAt = S.at || 0; P.pubWhy = null; }, (e) => { P.pubWhy = 'انتشار codal.json ناموفق: ' + why(e); });
    }
    const turned = ws.reach && ws.reach !== P.reach && t0 - P.beatAt >= PUB.change;
    if (turned || (t0 - P.beatAt >= PUB.beat && thour(t0) >= 7)) {
      p = p.then(() => { const s = status(P); return opt.publish('hub/data/codal-status.json', JSON.stringify(s, null, 1) + '\n', 'data: codal status from Altis'); })
        .then(() => { P.beatAt = now(); P.beatWhy = null; P.reach = ws.reach; }, (e) => { P.beatWhy = 'انتشار وضعیت کدال ناموفق: ' + why(e); });
    }
    return p.then(() => { store.set(PKEY, P); store.flush(); return P; });
  }
  function status(P0) {
    const P = P0 || pubState();
    const s = watch.status(watch.state(), store.get(codal.KEY, null), now(), opt.version || null);
    s.by = 'app'; s.next = watch.state().next ? new Date(watch.state().next).toISOString() : null;
    s.codalPublishedAt = P.pubAt ? new Date(P.pubAt).toISOString() : null;
    s.publishWhy = typeof opt.publish !== 'function' ? null : (P.pubWhy || P.beatWhy || null);
    if (now() < holdUntil) {
      s.holdUntil = new Date(holdUntil).toISOString();
      if (!s.next || Date.parse(s.next) < holdUntil) s.next = s.holdUntil;
    }
    return s;
  }
  function snapshot() { const S = store.get(codal.KEY, null); return { store: S && S.cv === 'codal1' ? S : null, status: status() }; }
  function cycle(force) {
    return desk().then(() => watch.tick(!!force)).then((st) => publish().catch((e) => log('codal publish: ' + why(e))).then(() => st))
      .then((st) => { store.flush(); onChange(); log('codal cycle: ' + (st && st.reach) + ' ' + JSON.stringify((st && st.log || []).slice(-1)[0] || {})); return st; });
  }
  function schedule(ms) {
    clearTimeout(T); if (stopped) return;
    T = setTimeout(() => cycle(false).then((st) => schedule(Math.max(6e4, Math.max((st && st.next) || 0, holdUntil) - now()) || watch.CFG.every), () => schedule(watch.CFG.retry)), ms);
  }
  // one symbol the user opened: read it now if it was never read or its record is older than 12 hours; one at a time
  let Q = Promise.resolve(), last = 0;
  function sym(s) {
    s = validSym(s); if (!s) return Promise.resolve({ ok: false, why: 'نماد نامعتبر' });
    const E = codal.cached(s); if (E && now() - (E.at || 0) < watch.CFG.ttl) return Promise.resolve({ ok: true, rec: E, cached: true });
    const p = Q.then(() => new Promise((r) => setTimeout(r, Math.max(0, watch.CFG.gap - (now() - last)))))
      .then(() => { last = now(); return codal.get(s, true); })
      .then((rec) => { store.flush(); onChange(); return { ok: true, rec }; }, (e) => ({ ok: false, why: String(e && e.message || e) }));
    Q = p.catch(() => {}); return p;
  }
  return {
    start(first) { stopped = false; schedule(first == null ? 20e3 : first); },
    stop() { stopped = true; clearTimeout(T); store.flush(); },
    now() { return cycle(true); },
    sym, snapshot, status: () => status(), publish, req, limitedUntil: () => (now() < holdUntil ? holdUntil : 0), _watch: watch, _codal: codal, _store: store
  };
}

module.exports = { create, fileStore, validSym, CODAL_HOSTS, DESK_URL };
