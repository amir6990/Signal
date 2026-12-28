/* Codal in Altis — the app reads Codal itself, on this computer, with no GitHub token.
 *
 * Why here: Codal answers only from inside Iran, so the cloud cannot read it; the user's computer can. Until now only
 * Finance Hub did this and published the result to GitHub with a token. Market Watch now runs the same reader in its own
 * main process and hands the result straight to its window, so the fundamental pages fill up without a token.
 *
 * What a Codal page says is read by Finance Hub's code, unchanged: vendor/codal.js (letters, the income statement, trailing EPS).
 * From vendor/codalwatch.js only its state, status and wording are used. tests/codal.test.js checks the two copies are
 * byte-identical to hub/js/core/, so a fix there cannot be missed here. Which request goes next, and how many an hour, is
 * codalread.js (since 2026-12-25): every share of the platform, each letter read once, and an hourly allowance.
 * This file only gives that code what the browser gave it in Finance Hub:
 *   Hub.data.web / Hub.data.text   a fetch limited to Codal's hosts, 25 s timeout
 *   Hub.util.store                 a JSON file in the app's folder (userData/codal-store.json)
 * and adds: the desk's symbols from the live platform (hub/data/actiondesk.json), the schedule, a status in the same
 * shape as codal-status.json (by: 'app'), and reading one symbol when the user opens its page.
 * With the GitHub token saved for the market-data relay, the result is also published to hub/data/codal.json and
 * codal-status.json (see publish below), so the web and iPhone platform and the Telegram bot get it without Finance Hub.
 * With the same token the list of letters comes from a private file instead of Codal (opt.list; codalread.js says why). */
'use strict';
const fs = require('fs');
const path = require('path');
const Read = require('./codalread.js');

const CODAL_HOSTS = new Set(['search.codal.ir', 'codal.ir', 'www.codal.ir']);
const DESK_URL = 'https://amir6990.github.io/Signal/hub/data/actiondesk.json';
const LIST_URL = 'https://amir6990.github.io/Signal/market/data/all.json';
const TSE_URL = 'https://cdn.tsetmc.com/api/MarketData/GetMarketOverview/1';
const TSE_API = 'https://cdn.tsetmc.com/api/';
const PUB_URL = 'https://amir6990.github.io/Signal/hub/data/codal.json';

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

  // one Codal request at a time, at least opt.gap ms apart (6 s), and within the hourly allowance (codalread.js Pace)
  const GAP = opt.gap == null ? 6000 : opt.gap;
  let lastReq = 0, line = Promise.resolve();
  // the allowance and the wait have a small file of their own: they change with every request, the letters do not
  const pstore = opt.store || fileStore(opt.file.replace(/(\.json)?$/, '-pace.json'));
  const pace = Read.Pace(pstore, now, opt.pace ? Object.assign({}, Read.CFG, opt.pace) : undefined);
  // HTTP 429, or a captcha page in place of the answer = Codal limits how many requests this address sends. The app then sends
  // NOTHING to Codal until the wait it asks for (Retry-After) or, without one, 30 minutes, doubling after each new refusal up to
  // 2 hours; a normal answer resets it. A captcha is never answered: it is a refusal like the 429.
  const HOLD = { first: Read.CFG.holdFirst, max: Read.CFG.holdMax };
  // the wait survives a restart of the app (kept in the store), so opening Altis again does not hit Codal at once and lengthen the block
  const held = pstore.get('codal.hold', null) || store.get('codal.hold', null) || {};
  let reader = null, holdUntil = Number(held.until) > now() ? Number(held.until) : 0, backoff = Number(held.backoff) || 0;
  const keepHold = () => { try { pstore.set('codal.hold', { until: holdUntil, backoff }); } catch (e) { /* in memory only */ } };
  function limitErr(until) { const e = new Error('HTTP 429'); e.limited = true; e.until = until; return e; }
  // the allowance of this hour is used up: nothing is wrong, the next requests simply come later
  function budgetErr(until) { const e = new Error('سهم این ساعت برای خواندن کدال پر شده است'); e.limited = true; e.budget = true; e.until = until; return e; }
  // the history backfill (prio 2) gets nothing while a share of the platform still waits for its own reading: until 1.0.52 it took
  // half of the hour and all of the ten-minute allowance, so the regular reading never started (seen on 2026-12-26: 22 + 1 requests, 0 shares)
  const waitFor = (prio) => { if (now() < holdUntil) return holdUntil; const w = pace.wait(prio == null ? 1 : prio); return w || (prio === 2 && reader && reader.busy() ? now() + 10 * 6e4 : 0); };
  // what Codal answered to the last 40 requests, shown on the page and published with the status: time, what, HTTP code or error, how much
  const JKEY = 'altis.codaljournal', J = pstore.get(JKEY, null) || [];
  function note(tag, t0, code, n, net) { J.push({ net: net ? 1 : undefined, t: t0, k: (tag && tag[0]) || 'other', s: (tag && tag[1]) || undefined, code: String(code).slice(0, 80), ms: now() - t0, n: n == null ? undefined : n }); if (J.length > 40) J.splice(0, J.length - 40); pstore.set(JKEY, J); }
  const errText = (e) => String(e && e.cause && e.cause.code || e && e.message || e);
  // the request did not get as far as Codal
  const OFFLINE = /ERR_(NAME|INTERNET|ADDRESS|PROXY|TUNNEL|NETWORK|SOCKS|CONNECTION_(TIMED_OUT|REFUSED|FAILED))|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|UND_ERR_CONNECT/;
  function retryAfter(r) {
    const v = r && r.headers && typeof r.headers.get === 'function' ? r.headers.get('retry-after') : null; if (v == null || v === '') return 0;
    if (/^\s*\d+\s*$/.test(v)) return +v * 1e3;
    const t = Date.parse(v); return isFinite(t) ? Math.max(0, t - now()) : 0;
  }
  function slot() {
    const p = line.then(() => new Promise((r) => setTimeout(r, Math.max(0, GAP - (now() - lastReq))))).then(() => { lastReq = now(); });
    line = p.catch(() => {}); return p;
  }
  // prio: 0 the feed, or the user is waiting · 1 the regular cycle (default) · 2 the history backfill
  function req(url, as, prio, tag) {
    let u; try { u = new URL(url); } catch (e) { return Promise.reject(new Error('نشانی نادرست')); }
    if (u.protocol !== 'https:' || !CODAL_HOSTS.has(u.hostname)) return Promise.reject(new Error('فقط کدال: ' + u.hostname));
    const no = () => { if (now() < holdUntil) return limitErr(holdUntil); const w = waitFor(prio); return w ? budgetErr(w) : null; };
    const e0 = no(); if (e0) return Promise.reject(e0);
    return slot().then(() => { const e = no(); if (e) throw e; pace.sent(); return send(u, as, tag); });
  }
  function blocked(kind, r) {
    const ra = retryAfter(r);
    backoff = backoff ? Math.min(HOLD.max, backoff * 2) : HOLD.first;
    holdUntil = now() + Math.max(backoff, Math.min(ra, 24 * 36e5));
    pace.hit(kind, ra);
    log('codal: ' + kind + ', nothing is sent to Codal until ' + new Date(holdUntil).toISOString() + ' ' + JSON.stringify(pace.info()));
    keepHold();
    return Object.assign(limitErr(holdUntil), { kind });
  }
  // a short page that asks for a captcha and carries no statement data
  const isCaptcha = (t) => t.length < 60000 && /captcha|کد امنیتی|من ربات نیستم/i.test(t) && !/var\s+datasource/i.test(t);
  function send(u, as, tag) {
    const t0 = now(); let code = null, n = null;
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 40e3);
    return Promise.resolve(fetchFn(u.href, { signal: ac.signal, headers: { accept: as === 'json' ? 'application/json, text/plain, */*' : 'text/html,*/*' } }))
      .then((r) => {
        code = 'HTTP ' + (r.status || 200);
        if (r.status === 429) throw blocked('HTTP 429', r);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text().then((t) => {
          if (as === 'json') { let j; try { j = JSON.parse(t); } catch (e) { if (isCaptcha(t)) throw blocked('captcha', r); throw new Error('پاسخ کدال خواندنی نبود'); } const L = j && (j.Letters || j.letters); n = Array.isArray(L) ? L.length : null; accepted(); return j; }
          if (isCaptcha(t)) throw blocked('captcha', r);
          n = /var\s+datasource/i.test(t) ? 1 : 0; accepted(); return t;
        });
      })
      .then((x) => { note(tag, t0, code, n); return x; }, (e) => {
        const m = e && e.kind ? e.kind : e && e.name === 'AbortError' ? 'timeout 40 s' : errText(e);
        if (!code && OFFLINE.test(m)) pace.unsent();
        note(tag, t0, e && e.kind === 'captcha' ? m : code && code !== 'HTTP 200' ? code : m, null, !code);
        const x = code || !e || e.limited || e.message === m ? e : Object.assign(new Error(m), { cause: e }); if (!code && x && typeof x === 'object') x.net = true; throw x;
      })
      .finally(() => clearTimeout(tm));
  }
  function accepted() { pace.ok(); if (backoff || holdUntil) { backoff = 0; holdUntil = 0; keepHold(); } }

  // Finance Hub's code runs on globalThis.Hub; give it the network and the store, then load it once
  const Hub = globalThis.Hub = globalThis.Hub || {};
  Hub.data = { web: (url) => req(url, 'json', 0), text: (url) => req(url, 'text', 0) };
  Hub.util = { store };
  const codal = require('./vendor/codal.js');
  const watch = require('./vendor/codalwatch.js');
  // the window is told while a cycle runs, not only at its end, but at most once a minute
  let told = 0; const onStep = () => { if (now() - told >= 6e4) { told = now(); onChange(); } };
  reader = Read.create({ req, wait: waitFor, store, codal, watch, now, valid: validSym, cfg: opt.read, onStep });

  // records two computers had read before each could see the other's (codal-seed.json): taken over once
  if (opt.seed && !store.get('altis.codalseed', null)) { try { const k = reader.adopt(JSON.parse(fs.readFileSync(opt.seed, 'utf8'))); store.set('altis.codalseed', 1); log('codal: ' + k + ' earlier records taken over'); } catch (e) { log('codal seed: ' + (e.message || e)); } }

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
  function getJ(url) { const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 40e3);
    return Promise.resolve(fetchFn(url + '?t=' + now(), { signal: ac.signal })).then((r) => (r.ok ? r.json() : null)).catch(() => null).finally(() => clearTimeout(tm)); }
  // every share of the platform, twice a day; without internet the last list is kept
  function shares() { return now() - reader.uniAt() < Read.CFG.uniEvery ? Promise.resolve() : getJ(LIST_URL).then((j) => { if (j) reader.setUniverse(j); }); }
  // what another reader published (a second computer, the Iran server, Finance Hub): merged, so nobody reads the same page twice
  // and no publisher overwrites the other's symbols. Read at start, then hourly, and always just before publishing.
  // Codal did not connect: does TSETMC, which also answers only inside Iran, answer from this computer? That tells a VPN or a cut
  // line from a fault on Codal's side. One light request, only after a failed connection.
  function diagnose(m) { const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 15e3);
    return Promise.resolve(fetchFn(TSE_URL, { signal: ac.signal, headers: { accept: 'application/json' } })).then((r) => !!r.ok, () => false).finally(() => clearTimeout(tm))
      .then((ok) => (ok ? 'کدال وصل نشد (' + m + ')، ولی TSETMC از همین رایانه جواب می‌دهد. پس اینترنت و IP ایران درست است و مشکل از خود کدال یا مسیر اینترنت تا کدال است.'
        : 'نه کدال وصل شد (' + m + ') و نه TSETMC. اینترنت قطع است یا فیلترشکن روشن است؛ فیلترشکن را خاموش کنید.') + ' برنامه چند دقیقه بعد خودش دوباره تلاش می‌کند.'); }
  // the list of letters from the private file (main.js: relay.privateFile), looked for when ours is over an hour old, at most every 10 minutes.
  // Any failure leaves the last list in use until it is stale; then Codal's own list is read again
  let listTry = 0, listWhy = null;
  function letters() {
    if (typeof opt.list !== 'function' || now() - reader.listAt() < 62 * 6e4 || now() - listTry < 10 * 6e4) return Promise.resolve();
    listTry = now();
    return Promise.resolve().then(() => opt.list()).then((j) => { if (!j) { listWhy = 'فهرست خصوصی اطلاعیه‌ها هنوز ساخته نشده است'; return; } listWhy = null; const n = reader.takeList(j); log('codal list: ' + n + ' shares changed'); }, (e) => { listWhy = why(e); log('codal list: ' + listWhy); });
  }
  // One look, once for each version of this check: does TSETMC, which answers inside Iran and has no such limit, hold the statements' figures?
  // Its own site asks these addresses; what they hold cannot be seen from outside Iran. A short sample goes out with the status.
  // It runs beside the reading, never in its way: without a connection it stops at the first address and tries again an hour later.
  const TSE_V = 1; let tseAt = 0;
  function tseLook() {
    const K = 'altis.tselook', had = store.get(K, null); if (opt.tseLook === false || had && had.v === TSE_V || !reader.insOf() || now() - tseAt < 36e5) return Promise.resolve();
    tseAt = now();
    const x = reader.insOf(), P = ['Codal/GetStatementContentByInsCode/6/6/0/' + x.i, 'Codal/GetStatementContentByInsCode/6/6/1/' + x.i, 'Codal/GetStatementContentByInsCode/6/8/-1/' + x.i, 'Codal/GetPreparedDataByInsCode/9/' + x.i], out = [];
    const one = (p) => { const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 20e3);
      return Promise.resolve(fetchFn(TSE_API + p, { signal: ac.signal, headers: { accept: 'application/json' } })).then((r) => r.text().then((t) => { const q = t.search(/هر سهم/); out.push({ p, code: r.status || 200, len: t.length, head: t.slice(0, 500), eps: q < 0 ? undefined : t.slice(Math.max(0, q - 200), q + 400) }); }),
        (e) => { out.push({ p, code: errText(e).slice(0, 80) }); throw e; }).finally(() => clearTimeout(tm)); };
    return P.reduce((a, p) => a.then(() => one(p)), Promise.resolve()).catch(() => {}).then(() => { if (out.some((o) => o.code === 200)) store.set(K, { v: TSE_V, at: now(), s: x.s, r: out }); });
  }
  const CAPTCHA = 'کدال برای این رایانه کد امنیتی خواست. مشکل از اینترنت یا فیلترشکن نیست؛ برنامه به کد جواب نمی‌دهد، صبر می‌کند و بعد آهسته‌تر ادامه می‌دهد.';
  let pubd = null, pubdAt = 0;
  function adopt(force) { if (!force && now() - pubdAt < 60 * 6e4) return Promise.resolve();
    return getJ(PUB_URL).then((j) => { const P = j && j.stores && j.stores[codal.KEY]; if (!P || P.cv !== 'codal1') return; pubd = P; pubdAt = now(); const n = reader.adopt(P); if (n) log('codal: ' + n + ' published records merged'); }); }
  // ---- publishing: with the GitHub token saved for «send market data to Altis» (opt.publish, relay.js putFile), what the app
  // read goes to hub/data/codal.json (at most once an hour) and hub/data/codal-status.json
  // (every 2 hours from 07:00 Tehran, hourly while shares still wait, and at once when Codal stops or starts answering), so the web and iPhone platform and the
  // Telegram bot see it too. Without a token nothing leaves this computer and the reason is in the status. ----
  const PUB = { every: 60 * 6e4, again: 6 * 36e5, beat: 2 * 36e5, change: 10 * 6e4 };
  const PKEY = 'altis.codalpub';
  function pubState() { return Object.assign({ pubAt: 0, pubWhy: null, beatAt: 0, beatWhy: null, reach: null }, store.get(PKEY, null) || {}); }
  const thour = (t) => new Date(t + 3.5 * 36e5).getUTCHours();
  const why = (e) => String(e && e.message || e).slice(0, 200);
  function publish() {
    if (typeof opt.publish !== 'function') return Promise.resolve(null);
    const P = pubState(), S = store.get(codal.KEY, null), t0 = now(), ws = watch.state();
    const has = S && S.cv === 'codal1' && Object.keys(S.data || {}).length > 0;
    let p = Promise.resolve();
    // published when the file on the platform lacks something this reader has (so a file overwritten by an older one is repaired),
    // and every 6 hours for the «read until» time alone
    if (has && t0 - P.pubAt >= PUB.every) {
      p = p.then(() => adopt(true)).then(() => {
        if (!reader.differs(pubd) && t0 - P.pubAt < PUB.again) return null;
        const body = JSON.stringify({ version: 1, publishedAt: new Date(t0).toISOString(), by: 'app', stores: { [codal.KEY]: reader.view(true) } });
        return opt.publish('hub/data/codal.json', body, 'data: codal from Altis').then(() => { P.pubAt = now(); P.pubWhy = null; });
      }).catch((e) => { P.pubWhy = 'انتشار codal.json ناموفق: ' + why(e); });
    }
    const turned = ws.reach && ws.reach !== P.reach && t0 - P.beatAt >= PUB.change;
    if (turned || (t0 - P.beatAt >= (reader.busy() ? PUB.every : PUB.beat) && thour(t0) >= 7)) {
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
    // the window shows every letter; what is published says how many there are, not which (they are not in the published file)
    s.coverage = reader.coverage(); s.symbols = s.coverage.read || s.symbols; s.listWhy = typeof opt.list === 'function' && !reader.listOn() ? listWhy : null; s.pace = pace.info(); s.tse = store.get('altis.tselook', null) || undefined; s.journal = J.slice(-15).reverse();
    if (now() < holdUntil) {
      s.holdUntil = new Date(holdUntil).toISOString();
      if (!s.next || Date.parse(s.next) < holdUntil) s.next = s.holdUntil;
    }
    return s;
  }
  function snapshot() { const S = store.get(codal.KEY, null); return { store: S && S.cv === 'codal1' ? reader.view() : null, status: status() }; }
  let RUN = null;
  function cycle(force) {
    if (RUN) return RUN;
    const st = watch.state();
    RUN = Promise.all([desk(), shares(), adopt(false)]).then(letters).then(() => reader.cycle(st, !!force))
      .catch((e) => { st.reach = 'no'; st.why = why(e); })
      .then(() => { const l = J[J.length - 1]; st.off = st.reach === 'no' && l && l.net ? (st.off || 0) + 1 : 0; if (st.reach === 'no' && now() < holdUntil && pace.info().kind === 'captcha') st.why = CAPTCHA; return st.off ? diagnose(l.code).then((w) => { st.why = w; }) : null; })
      .then(() => {
        // work left over is read around the clock, a finished list keeps the old rhythm (10 minutes by day, hourly at night)
        const left = reader.plan().length; const w = waitFor(1);
        // with work left the next cycle starts when the next request may go
        st.next = now() + (st.reach === 'ok' && left ? Math.min(watch.CFG.every, Math.max(20e3, w ? w - now() + 500 : 0)) : st.off ? (st.off <= 5 ? 3 : 10) * 6e4 : watch.nextDelay(st.reach !== 'no', now()));
        st.log = (st.log || []).slice(-30); store.set(watch.KEY, st);
        return publish().catch((e) => log('codal publish: ' + why(e)));
      })
      .then(() => { tseLook().catch((e) => log('tsetmc look: ' + why(e))); })
      .then(() => { store.flush(); if (pstore !== store) pstore.flush(); onChange(); log('codal cycle: ' + st.reach + ' ' + JSON.stringify(st.log.slice(-1)[0] || {}) + ' ' + JSON.stringify(pace.info())); return st; })
      .finally(() => { RUN = null; });
    return RUN;
  }
  function schedule(ms) {
    clearTimeout(T); if (stopped) return;
    T = setTimeout(() => cycle(false).then((st) => schedule(Math.max(15e3, Math.max((st && st.next) || 0, holdUntil) - now()) || watch.CFG.every), () => schedule(watch.CFG.retry)), ms);
  }
  // one symbol the user opened: only what is missing is read, ahead of the queue; one symbol at a time
  let Q = Promise.resolve();
  const clock = (t) => new Date(t + 3.5 * 36e5).toISOString().slice(11, 16);
  function sym(s) {
    s = validSym(s); if (!s) return Promise.resolve({ ok: false, why: 'نماد نامعتبر' });
    const p = Q.then(() => reader.sym(s)).then((r) => { if (!r.cached) { store.flush(); onChange(); } return Object.assign({ ok: !!r.rec }, r); },
      (e) => ({ ok: false, why: e && e.limited ? (e.budget ? 'سهم این ساعت برای خواندن کدال پر شده است؛ حدود ساعت ' : 'کدال موقتاً درخواست‌های این رایانه را محدود کرده است؛ حدود ساعت ') + clock(e.until) + ' خوانده می‌شود' : String(e && e.message || e) }));
    Q = p.catch(() => {}); return p;
  }
  return {
    start(first) { stopped = false; schedule(first == null ? 20e3 : first); },
    stop() { stopped = true; clearTimeout(T); store.flush(); if (pstore !== store) pstore.flush(); },
    now() { return cycle(true); },
    sym, snapshot, status: () => status(), publish, req, limitedUntil: () => (now() < holdUntil ? holdUntil : 0), _watch: watch, _codal: codal, _store: store, _reader: reader, _pace: pace, _cycle: () => cycle(false)
  };
}

const SEED = path.join(__dirname, 'codal-seed.json');
module.exports = { SEED, create, fileStore, validSym, CODAL_HOSTS, DESK_URL, LIST_URL, PUB_URL, TSE_URL };
