/* Codal reader of Altis: which request to send next, and how many. Used by codal.js, in the Windows app and on the Iran server.
 *
 * Why it exists (2026-12-25, Amir: «خواندن اطلاعات از کدال درست و تکمیل و اصلاح شود»). Until 1.0.38 the app ran Finance Hub's cycle:
 * 12 symbols every 10 minutes, each one a search plus up to three statement pages, everything read again after 12 hours. That is
 * about 40 requests in a few minutes, the size of burst after which Codal answers HTTP 429 and blocks the address for up to an
 * hour or more (seen in codal-status.json on every working day 19–25 December; the authors of two open-source Codal clients
 * report the same). Most of them were wasted: letters already read, and explanation letters opened as if they were statements.
 * Only companies that happened to be among the newest 20 letters were ever added, so 193 of about 800 symbols had data.
 *
 * What it does instead:
 *   feed      one page (20 letters) of the whole market's newest letters every 10 minutes, and further pages only until it meets the
 *             letters it already has. That alone keeps EVERY symbol that was read once up to date, with no request per symbol.
 *   symbols   every share of the platform (market/data/all.json, funds left out) is searched once: the desk's symbols first, then by
 *             market value; again only if the feed was interrupted for longer than it could catch up, or after 14 days.
 *   statement one page per NEW income statement; a page already read is never opened again. A failed page (429, timeout) is not
 *             recorded as «no EPS»; it is tried again later.
 *   pace      every request counts against an hourly allowance kept across restarts (Pace). A 429 shrinks it and stops
 *             everything for a while; clean hours raise it slowly. No request is ever sent to get past a block or a captcha.
 * One request = one step, saved at once, so closing the app or a block in the middle loses nothing.
 *
 * Pure parts (tests/codalread.test.js): jms, Pace, mergeRec, nextStatement, trim, listOf. */
'use strict';

const CFG = {
  cap: 45, capMin: 20, capMax: 120, capUp: 10,         // requests an hour: start, floor, ceiling, raise after a clean, busy hour
  holdFirst: 30 * 6e4, holdMax: 2 * 36e5,              // after a 429: stop for 30 minutes, then double, at most 2 hours
  headMax: 5, gapPages: 4, gapMax: 80,                 // feed pages: newest per cycle, catching up per cycle, giving up
  keep: 12, keepStat: 4, statTry: 4, tries: 3,
  again: 14 * 864e5, typedAgain: 30 * 864e5, failWait: 6 * 36e5, noFeedTtl: 24 * 36e5, drop: 60 * 864e5,
  steps: 40, failStop: 3, uniEvery: 12 * 36e5, margin: 10 * 6e4
};
const PV = 2;                                           // version of the statement parser: pages it could not read are tried again when it changes

/* ---------- Jalali date and Tehran time of a letter → milliseconds ---------- */
function jdays(y, m, d) { y += 1595; return 365 * y + Math.floor(y / 33) * 8 + Math.floor(((y % 33) + 3) / 4) + d + (m < 7 ? (m - 1) * 31 : (m - 7) * 30 + 186); }
const J0 = jdays(1405, 10, 4), G0 = Date.UTC(2026, 11, 25);
function jms(t) { const m = /(\d{4})\/(\d{1,2})\/(\d{1,2})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/.exec(String(t || '')); if (!m) return 0;
  return G0 + (jdays(+m[1], +m[2], +m[3]) - J0) * 864e5 + ((+m[4] || 0) * 3600 + (+m[5] || 0) * 60 + (+m[6] || 0)) * 1e3 - 3.5 * 36e5; }

/* ---------- the hourly allowance ---------- */
// prio 0: the user is waiting for one symbol · 1: the 10-minute cycle · 2: the history backfill, which gets at most half
function Pace(store, now, cfg) {
  cfg = cfg || CFG; const KEY = 'altis.codalpace.v1';
  const P = Object.assign({ log: [], cap: cfg.cap, hits: [], raised: 0, ra: null, kind: null }, store.get(KEY, null) || {});
  P.cap = Math.min(cfg.capMax, Math.max(cfg.capMin, +P.cap || cfg.cap));
  const cut = () => { const t = now(); P.log = P.log.filter((x) => x > t - 36e5 && x <= t); P.hits = P.hits.filter((x) => x > t - 864e5); };
  const save = () => store.set(KEY, P);
  return {
    // 0 = may be sent now; otherwise the time from which it may
    wait(prio) {
      cut(); const t = now(), room = P.cap - (prio === 2 ? Math.ceil(P.cap / 2) : prio === 1 ? 4 : 0), n = P.log.length;
      let until = n >= room ? P.log[n - room] + 36e5 : 0;
      if (prio) { const burst = Math.max(8, Math.ceil(P.cap / 4)), L = P.log.filter((x) => x > t - 10 * 6e4); if (L.length >= burst) until = Math.max(until, L[L.length - burst] + 10 * 6e4); }
      return until > t ? until : 0;
    },
    sent() { cut(); P.log.push(now()); save(); },
    // the request never reached Codal (no internet, a VPN): it does not count
    unsent() { P.log.pop(); save(); },
    ok() { const t = now(); cut(); const last = Math.max(P.raised, P.hits.length ? P.hits[P.hits.length - 1] : 0);
      if (!P.raised) { P.raised = t; save(); return; }
      if (t - last >= 36e5 && P.log.length >= 0.6 * P.cap && P.cap < cfg.capMax) { P.cap = Math.min(cfg.capMax, P.cap + cfg.capUp); P.raised = t; save(); } },
    hit(kind, retryAfter) { cut(); const n = P.log.length;
      // a probe refused right after a wait says nothing about the pace; a block in the middle of work does
      if (n > 5) P.cap = Math.max(cfg.capMin, Math.round(Math.min(P.cap, n) * 0.7));
      P.hits.push(now()); P.raised = now(); P.kind = kind; P.ra = retryAfter || null; save(); },
    info() { cut(); return { perHour: P.cap, lastHour: P.log.length, blocks24h: P.hits.length, lastBlock: P.hits.length ? new Date(P.hits[P.hits.length - 1]).toISOString() : null, kind: P.kind, retryAfterSec: P.ra ? Math.round(P.ra / 1e3) : null }; }
  };
}

/* ---------- records: {at, letters, eps, why, tried, pv, typedAt, skip, seen} ---------- */
function lid(L) { return String(L.tn || L.url || (L.title + '|' + L.t)); }
function ekey(e) { const m = /(\d{4})\D(\d{1,2})\D(\d{1,2})/.exec(String(e && e.end || '')); return m ? +m[1] * 1e4 + +m[2] * 100 + +m[3] : 0; }
function newestFirst(a, b) { return a.t < b.t ? 1 : a.t > b.t ? -1 : 0; }
// the newest 12 letters, and the newest statements even when they are older than those
function trim(letters, statements, cfg) {
  cfg = cfg || CFG; const seen = new Set(), all = [];
  letters.forEach((L) => { const k = lid(L); if (!seen.has(k)) { seen.add(k); all.push(L); } });
  all.sort(newestFirst); const top = all.slice(0, cfg.keep), has = new Set(top.map(lid));
  statements(all).slice(0, cfg.keepStat).forEach((L) => { if (!has.has(lid(L))) top.push(L); });
  return top.sort(newestFirst);
}
// two readings of one symbol (this computer, the server, an older file) → one: all letters, the EPS of the newest period
function mergeRec(a, b, statements) {
  if (!a) return b; if (!b) return a;
  const n = (b.at || 0) > (a.at || 0) ? b : a, o = n === a ? b : a;
  const E = Object.assign({}, o, n); E.letters = trim((n.letters || []).concat(o.letters || []), statements);
  const x = n.eps, y = o.eps;
  E.eps = !x ? y || null : !y ? x : (ekey(y) - ekey(x) || (String(y.pub || '') > String(x.pub || '') ? 1 : -1)) > 0 ? y : x;
  E.tried = Object.assign({}, o.pv === PV ? o.tried : null, n.pv === PV ? n.tried : null); E.pv = PV;
  E.typedAt = Math.max(a.typedAt || 0, b.typedAt || 0) || undefined;
  if (E.eps) E.why = null;
  return E;
}
function sig(E) { return (E.letters || []).map(lid).join() + '|' + (E.eps ? E.eps.url + E.eps.ttm : '') + '|' + (E.why || ''); }
// the statement letter to open next for this record, or null: newest period first, never one already read
function nextStatement(E, codal, cfg) {
  cfg = cfg || CFG; const T = E.pv === PV ? E.tried || {} : {}, e = E.eps;
  for (const c of codal._statements(E.letters || []).slice(0, cfg.statTry)) {
    const k = lid(c); if (T[k]) continue;
    if (e) { if (e.url === c.url) return null; const end = codal._endOf(c), d = end ? end - ekey(e) : 0; if (d < 0 || (!d && String(e.pub || '') >= c.t)) return null; }
    return c;
  }
  return null;
}
// the shares of the platform's market list, largest market value first
function listOf(j, valid) {
  const k = (j && j.k) || [], iS = k.indexOf('s'), iI = k.indexOf('ind'), iM = k.indexOf('mcap'); if (iS < 0 || !Array.isArray(j.r)) return [];
  return j.r.filter((r) => valid(r[iS]) && !/صندوق/.test(String(r[iI] || ''))).sort((a, b) => (+b[iM] || 0) - (+a[iM] || 0)).map((r) => String(r[iS]).trim());
}

/* create({req, wait, store, codal, watch, now, valid, desk, log}) → {cycle, sym, coverage, data, adopt, setUniverse}
 *   req(url, 'json'|'text', prio, [what, symbol])   codal.js's guarded request: rejects with e.limited while Codal or the allowance says wait */
function create(o) {
  const { req, wait, store, codal, watch, now, valid } = o, cfg = Object.assign({}, CFG, o.cfg), RK = 'altis.codalread.v1', norm = codal._norm, stm = codal._statements;
  const R = Object.assign({ v: 1, feed: { top: null, from: 0, at: 0, gap: null }, raw: {}, alt: {}, fail: {}, uni: { at: 0, list: [] } }, store.get(RK, null) || {});
  const saveR = () => store.set(RK, R);
  let S = store.get(codal.KEY, null); if (!S || S.cv !== 'codal1' || !S.data) S = { cv: 'codal1', at: 0, data: {} };
  // a page that could not be read stays aside only for the parser that failed on it
  Object.values(S.data).forEach((E) => { if (E.pv !== PV) { E.tried = {}; E.pv = PV; } });
  let IX = {}; function index() { IX = {}; Object.keys(S.data).forEach((s) => { IX[norm(s)] = s; }); } index();
  const rec = (s) => { const k = IX[norm(s)]; return k ? S.data[k] : null; };
  function put(s, E) { const k = norm(s), key = IX[k] || s; IX[k] = key; E.letters = trim(E.letters || [], stm, cfg); S.data[key] = E; S.at = now(); store.set(codal.KEY, S); return E; }

  function setUniverse(j) { const L = listOf(j, valid); if (!L.length) return false; R.uni = { at: now(), list: L };
    // one spelling: the platform's
    L.forEach((s) => { const k = IX[norm(s)]; if (k && k !== s) { S.data[s] = S.data[k]; delete S.data[k]; IX[norm(s)] = s; } }); saveR(); return true; }
  // what to follow: the desk first, then every share; without the market list, the companies the feed has shown
  function follow() { const seen = new Set(), out = []; const add = (s, core) => { const k = norm(s); if (!valid(s) || seen.has(k)) return; seen.add(k); out.push({ s: IX[k] || s, core }); };
    watch.watchList(store.get('hub.actiondesk.v1', null), [], null).forEach((s) => add(s, true));
    (R.uni.list.length ? R.uni.list : Object.values(R.raw)).forEach((s) => add(s, false)); return out; }

  // merge another reader's file: nothing here is replaced by something older. Returns how many of its records differ from ours now
  function adopt(P) { if (!P || P.cv !== 'codal1' || !P.data) return 0; let n = 0;
    Object.keys(P.data).forEach((s) => { const b = P.data[s]; if (!valid(s) || !b || !Array.isArray(b.letters)) return;
      const c = { at: Math.min(now(), Math.max(+b.at || 0, +b.seen || 0)), letters: b.letters.filter((L) => L && L.title && L.url), eps: b.eps && typeof b.eps.ttm === 'number' ? b.eps : null, why: b.why || null, tried: b.tried || {}, pv: b.pv, typedAt: b.typedAt };
      const a = rec(s), m = mergeRec(a, c, stm); if (!a || sig(m) !== sig(a) || m.at !== a.at) { n++; put(s, m); } });
    return n; }

  // is this record complete up to the newest letter the feed has shown?
  function current(E) { const F = R.feed, t = now(); if (!E || t - (E.at || 0) > cfg.again) return false; if (!F.at || !F.from) return t - (E.at || 0) < cfg.noFeedTtl;
    return E.at >= (F.gap ? F.gap.from0 : F.from) + cfg.margin || t - E.at < 36e5; }

  /* ---------- the feed ---------- */
  // the plain list (letters of subsidiaries left out, as in a symbol's own search). Should Codal answer it with nothing, the site's own
  // front-page list is used instead; it also carries subsidiaries' letters, so there a new letter only marks its symbol for a search
  function feedUrl(p) { if (R.feed.site) return watch.FEED.replace(/PageNumber=\d+/, 'PageNumber=' + p); return codal.SEARCH.replace(/&Symbol=$/, '').replace(/PageNumber=\d+/, 'PageNumber=' + p); }
  function take(j) {
    const raw = j && (j.Letters || j.letters); if (!Array.isArray(raw)) throw new Error('پاسخ کدال قالب شناخته‌شده نداشت');
    const L = codal._parseLetters(j, null), out = []; let ch = false;
    raw.slice(0, L.length).forEach((x, i) => { const s = String(x.Symbol || x.symbol || '').trim(), l = L[i]; if (!l.t) return; out.push(l); const k = norm(s); if (!k || !l.title || !valid(s)) return;
      R.raw[k] = s; const E = rec(s); if (!E || (E.letters || []).some((q) => lid(q) === lid(l))) return;
      if (R.feed.site) E.due = now(); else E.letters = trim([l].concat(E.letters || []), stm, cfg); ch = true; });
    if (ch) { S.at = now(); store.set(codal.KEY, S); }
    return out.sort(newestFirst);
  }
  async function feedPass(prio) {
    const F = R.feed, prev = F.top; let p = 1, top = null, oldest = null, fresh = 0, met = false, last = '', n = 0;
    for (;;) {
      let L = take(await req(feedUrl(p), 'json', p === 1 ? prio : 1, ['feed'])); if (!L.length && p === 1 && !F.site) { F.site = true; L = take(await req(feedUrl(1), 'json', 1, ['feed'])); }
      const ids = L.map(lid).join();
      if (!L.length || ids === last) break;                                    // no further page (or paging is ignored): treated as a break in the feed
      last = ids; n += L.length; if (!top) top = L[0].t; oldest = L[L.length - 1].t; fresh += prev ? L.filter((x) => x.t > prev).length : 0;
      if (!prev || oldest < prev) { met = true; break; }
      if (p >= cfg.headMax || wait(1)) break; p++;
    }
    if (!top) throw new Error('کدال فهرست اطلاعیه‌ها را خالی برگرداند');
    F.top = !prev || top > prev ? top : prev; F.at = now();
    if (!prev) F.from = jms(oldest);
    else if (!met) { F.gap = { page: p + 1, to: prev, from0: F.from }; F.from = jms(oldest); }
    else if (F.gap) F.gap.page += Math.floor(fresh / 20);
    saveR();
    // letters published while the app was closed: page back until the last ones it knew
    for (let i = 0, back = 1; F.gap && i < cfg.gapPages && !wait(1); i++, back = 0) {
      const G = F.gap, L = take(await req(feedUrl(Math.max(1, G.page - back)), 'json', 1, ['feed'])), ids = L.map(lid).join(); n += L.length;
      const old = L.length ? L[L.length - 1].t : null;
      if (old && old < G.to) { F.from = G.from0; F.gap = null; }
      else if (!L.length || (ids === last && !back) || G.page > cfg.gapMax) F.gap = null;           // cannot be closed: those symbols are searched again one by one
      else { last = ids; if (jms(old) < F.from) F.from = jms(old); if (!back) G.page++; }
      saveR();
    }
    return n;
  }

  /* ---------- the next request ---------- */
  const held = (k) => { const f = R.fail[k]; return f && f.until > now(); };
  function failed(k) { const f = R.fail[k] = R.fail[k] || { n: 0 }; f.n++; f.until = now() + cfg.failWait * (f.n > 1 ? 2 : 1); saveR(); return f.n; }
  function itemOf(s) { const E = rec(s), k = norm(s);
    if (!E) return held('s:' + k) ? null : { s, do: 'search', w: 'none' };
    const c = nextStatement(E, codal, cfg); if (c && !held('d:' + lid(c))) return { s, do: 'page', w: 'page', L: c };
    if (!current(E) || E.due > (E.at || 0)) return held('s:' + k) ? null : { s, do: 'search', w: 'old', at: E.due ? 0 : E.at || 0 };
    if (!c && !stm(E.letters).length && !(now() - (E.typedAt || 0) < cfg.typedAgain) && !held('t:' + k)) return { s, do: 'typed', w: 'typed' };
    return null; }
  function plan() { const W = { page: 0, none: 1, typed: 2, old: 3 };
    return follow().map((f, i) => { const x = itemOf(f.s); return x && Object.assign(x, { i, p: (f.core ? 0 : 10) + W[x.w] }); }).filter(Boolean)
      .sort((a, b) => a.p - b.p || (a.w === 'old' ? a.at - b.at : 0) || a.i - b.i); }

  const spell = (s) => { const r = R.raw[norm(s)]; return Array.from(new Set([r, s, s.replace(/\s+/g, '‌'), s.replace(/[\s‌]+/g, ''), s.replace(/ی/g, 'ي').replace(/ک/g, 'ك')].filter(Boolean))); };
  async function run(x, prio) {
    const s = x.s, k = norm(s);
    if (x.do === 'page') {
      const id = lid(x.L); let html;
      try { html = await req(codal._sheetUrl(x.L.url), 'text', prio, ['page', s]); }
      catch (e) { if (e.limited) throw e; if (failed('d:' + id) >= cfg.tries) { const E = rec(s); E.tried[id] = 'صفحهٔ صورت مالی باز نشد: ' + (e.message || e); delete R.fail['d:' + id]; settle(s, E); } throw e; }
      const E = rec(s), r = codal.eps(codal.datasource(html), x.L.title); delete R.fail['d:' + id];
      if (r.ok) { E.eps = Object.assign(r, { title: x.L.title, url: x.L.url, pub: x.L.t }); E.tried[id] = 'ok'; } else E.tried[id] = r.why;
      return settle(s, E);
    }
    let j; const q = spell(s), a = Math.min(R.alt[k] || 0, q.length - 1);
    const url = x.do === 'typed' ? codal.SEARCH.replace('Category=-1', 'Category=1').replace('LetterType=-1', 'LetterType=6') : codal.SEARCH;
    try { j = await req(url + encodeURIComponent(q[a]), 'json', prio, ['search', s]); } catch (e) { if (!e.limited) failed((x.do === 'typed' ? 't:' : 's:') + k); throw e; }
    const L = codal._parseLetters(j, s), E = rec(s) || { letters: [], eps: null, why: null, tried: {}, pv: PV }; delete R.fail['s:' + k]; delete R.fail['t:' + k];
    if (x.do === 'typed') { E.typedAt = now(); E.letters = (E.letters || []).concat(stm(L)); return settle(s, E); }
    // Codal knows some symbols under another spelling (a space, a half-space, Arabic letters): try them before saying it has nothing
    if (!L.length && !(E.letters || []).length && a + 1 < q.length) { R.alt[k] = a + 1; saveR(); return null; }
    E.at = now(); delete E.due; E.letters = L.concat(E.letters || []); if (!E.letters.length) { E.typedAt = now(); delete R.alt[k]; saveR(); }
    return settle(s, E);
  }
  // the reason shown when there is no EPS, and the newer statement that could not be read when an older one is used
  function settle(s, E) {
    const C = stm(E.letters || []).slice(0, cfg.statTry), bad = C.filter((c) => E.tried[lid(c)] && E.tried[lid(c)] !== 'ok');
    E.why = E.eps ? null : !(E.letters || []).length ? 'کدال برای این نماد اطلاعیه‌ای برنگرداند' : !C.length ? 'در اطلاعیه‌های کدال صورت مالی پیدا نشد' :
      bad.length ? Array.from(new Set(bad.map((c) => E.tried[lid(c)]))).join(' · ') : 'صورت مالی در نوبت خواندن است';
    const nw = E.eps && bad.find((c) => codal._endOf(c) > ekey(E.eps)); E.skip = nw ? { title: nw.title, url: nw.url, why: E.tried[lid(nw)] } : null;
    return put(s, E);
  }

  // drop letters of companies gone from the market for 60 days, and tried pages no longer among the letters
  function prune() { const on = new Set(follow().map((f) => norm(f.s))), t = now();
    Object.keys(S.data).forEach((s) => { const E = S.data[s]; if (R.uni.list.length && !on.has(norm(s)) && t - (E.at || 0) > cfg.drop) { delete S.data[s]; return; }
      const ids = new Set((E.letters || []).map(lid)); Object.keys(E.tried || {}).forEach((k) => { if (!ids.has(k)) delete E.tried[k]; }); });
    Object.keys(R.fail).forEach((k) => { if (R.fail[k].until < t - cfg.typedAgain) delete R.fail[k]; }); index(); store.set(codal.KEY, S); saveR(); }

  // one cycle: the feed, then as many steps as the allowance permits. st = codalwatch's state object, filled in place
  async function cycle(st, force) {
    let n = null, done = 0, bad = 0, err = null, x, feedErr = null;
    st.lastTry = now();
    // the feed is one request every 10 minutes and keeps everything current: it goes ahead of all other work
    try { n = await feedPass(0); }
    catch (e) {
      if (R.feed.at >= st.lastTry) { st.reach = 'ok'; st.why = null; st.lastOk = now(); }     // the newest page came; only the catching up stopped
      else if (!e.budget) { st.reach = 'no'; st.why = watch.failWhy(e); }
      st.log.push({ at: now(), err: String(e.message || e).slice(0, 160) }); saveR();
      // the list failed but Codal itself answers (an error page, another format): the symbols can still be read one by one
      if (e.limited || !/HTTP [45]|پاسخ کدال|خالی/.test(String(e.message))) return st;
      const f = plan().find((q) => !wait(1) && q); if (!f) return st; try { await run(f, 1); done++; } catch (e2) { return st; }
      feedErr = String(e.message || e);
    }
    st.reach = 'ok'; st.why = feedErr ? 'فهرست کل بازار باز نشد (' + feedErr + ')؛ نمادها یکی‌یکی خوانده می‌شوند.' : null; st.lastOk = now();
    for (let i = 0; i < cfg.steps && !wait(1) && (x = plan()[0]); i++) {
      try { await run(x, 1); done++; bad = 0; if (o.onStep) o.onStep(); } catch (e) { err = e; if (e.limited) break; if (++bad >= cfg.failStop) { st.reach = 'no'; st.why = 'کدال وسط کار جواب نداد: ' + (e.message || e); break; } }
    }
    prune(); st.read = (st.read || 0) + done; st.log.push({ at: now(), feed: n, done, left: plan().length, err: err ? String(err.message || err).slice(0, 80) : undefined });
    return st;
  }
  // one symbol the user opened: only what is missing
  async function sym(s) { let hit = 0; for (let i = 0; i < 6; i++) { const E = rec(s); let x = itemOf(s);
      if (!x && !E) x = { s, do: 'search' }; if (!x) return { rec: rec(s), cached: !hit }; hit++; await run(x, 0); }
    return { rec: rec(s), cached: false }; }

  function coverage() { const c = { universe: 0, read: 0, withEps: 0, noEps: 0, waiting: 0, feedAt: R.feed.at ? new Date(R.feed.at).toISOString() : null, feedOpen: !!R.feed.gap, missing: [] };
    follow().forEach((f) => { c.universe++; const E = rec(f.s), x = itemOf(f.s); if (x || !E) c.waiting++; if (!E) return; c.read++; if (E.eps) c.withEps++; else if (!x) { c.noEps++; if (c.missing.length < 80) c.missing.push([f.s, E.why || '']); } }); return c; }
  // what the page and the published file get: «seen» = complete up to this moment
  function view() { const D = {}, F = R.feed; Object.keys(S.data).forEach((s) => { const E = S.data[s]; D[s] = Object.assign({}, E, { seen: current(E) && !F.gap ? Math.max(E.at || 0, F.at || 0) : E.at || 0 }); }); return Object.assign({}, S, { data: D }); }

  return { busy: () => !R.feed.at || plan().length > 0, cycle, sym, coverage, view, adopt, setUniverse, plan, store: () => S, uniAt: () => R.uni.at, differs: (P) => { const D = (P && P.data) || {}, by = {}; Object.keys(D).forEach((k) => { by[norm(k)] = D[k]; });
    return Object.keys(S.data).filter((s) => { const b = by[norm(s)]; return !b || sig(mergeRec(b, S.data[s], stm)) !== sig(b); }).length; }, _R: R, _run: run, _feed: feedPass };
}

module.exports = { create, Pace, CFG, PV, jms, mergeRec, nextStatement, trim, listOf, lid };
