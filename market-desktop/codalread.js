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
 *
 * Since 2026-12-27 (his words: «این محدودیت ها را هر جور که میشه باید رفع کنی. چه با کد brspi که داده بودم یا هر روش دیگر») the list of
 * letters no longer comes from Codal when Altis can get it elsewhere. That day 17 of 20 requests went to the list and 2 to statements.
 *   list      a job on GitHub takes the list, with the link of every letter, from BrsApi once an hour (scripts/codal/list.mjs) and keeps it in
 *             a private file; Altis fetches it with the token saved on the computer. While that file is fresh (listStale) Codal gets NO feed
 *             page and NO search: only the pages of statements not read yet, one per company. Letters known only from it carry b: 1 and are
 *             never written to the public file (pubRec): BrsApi's rules forbid passing its service on.
 *   fallback  without a token, or when the file is old, the feed and the searches above go on, but the feed only every 30 minutes and the
 *             catching up one page at a time while statements still wait.
 *   pace      requests are spread evenly over the hour in place of 12 in a row, and after a block the allowance stays under the rate that
 *             met it for a day.
 * One request = one step, saved at once, so closing the app or a block in the middle loses nothing.
 *
 * Pure parts (tests/codalread.test.js): jms, Pace, mergeRec, nextStatement, trim, listOf. */
'use strict';

const CFG = {
  cap: 30, capMin: 10, capMax: 120, capUp: 10,         // requests an hour: start, floor, ceiling, raise after a clean, busy hour
  under: 0.85,                                         // for a day after a block: at most this share of the rate that met it
  holdFirst: 30 * 6e4, holdMax: 2 * 36e5,              // after a 429: stop for 30 minutes, then double, at most 2 hours
  headMax: 5, gapPages: 4, gapMax: 80,                 // feed pages: newest per cycle, catching up per cycle, giving up
  keep: 12, keepStat: 4, statTry: 4, tries: 3,
  again: 14 * 864e5, typedAgain: 30 * 864e5, failWait: 6 * 36e5, noFeedTtl: 24 * 36e5, drop: 60 * 864e5,
  steps: 40, failStop: 3, uniEvery: 12 * 36e5, margin: 10 * 6e4,
  feedEvery: 9 * 6e4, feedBusy: 30 * 6e4,              // fallback: how often the first feed page is read, and while statements wait
  listStale: 6 * 36e5                                  // the private list counts as fresh for this long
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
  const P = Object.assign({ log: [], cap: cfg.cap, hits: [], raised: 0, ra: null, kind: null, lim: 0 }, store.get(KEY, null) || {});
  P.cap = Math.min(cfg.capMax, Math.max(cfg.capMin, +P.cap || cfg.cap));
  const cut = () => { const t = now(); P.log = P.log.filter((x) => x > t - 36e5 && x <= t); P.hits = P.hits.filter((x) => x > t - 864e5); };
  const save = () => store.set(KEY, P);
  return {
    // 0 = may be sent now; otherwise the time from which it may
    wait(prio) {
      cut(); const t = now(), room = P.cap - (prio === 2 ? Math.ceil(P.cap / 2) : prio === 1 ? 2 : 0), n = P.log.length;
      let until = n >= room ? P.log[n - room] + 36e5 : 0;
      if (prio && n && cfg.even !== false) until = Math.max(until, P.log[n - 1] + 36e5 / P.cap);           // one at a time, evenly over the hour
      return until > t ? until : 0;
    },
    sent() { cut(); P.log.push(now()); save(); },
    // the request never reached Codal (no internet, a VPN): it does not count
    unsent() { P.log.pop(); save(); },
    ok() { const t = now(); cut(); const last = Math.max(P.raised, P.hits.length ? P.hits[P.hits.length - 1] : 0);
      if (!P.raised) { P.raised = t; save(); return; }
      if (t - last >= 36e5 && P.log.length >= 0.6 * P.cap && P.cap < cfg.capMax) {
        const top = P.lim && P.hits.length ? Math.max(cfg.capMin, Math.floor(P.lim * cfg.under)) : cfg.capMax;
        P.cap = Math.max(P.cap, Math.min(cfg.capMax, top, P.cap + cfg.capUp)); P.raised = t; save(); } },
    hit(kind, retryAfter) { cut(); const n = P.log.length;
      // a probe refused right after a wait says nothing about the pace; a block in the middle of work does
      const probe = n < 2 || P.log[n - 1] - P.log[n - 2] > 15 * 6e4;
      if (n > 5 && !probe) { const span = Math.max(10 * 6e4, now() - P.log[0]); P.lim = Math.min(P.cap, Math.round(n * 36e5 / span)); P.cap = Math.max(cfg.capMin, Math.round(P.lim * 0.7)); }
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
  cfg = cfg || CFG; const seen = new Map(), all = [];
  // the same letter from both sources: Codal's own copy stays (it may be published, b: 1 may not)
  letters.forEach((L) => { const k = lid(L), i = seen.get(k); if (i == null) { seen.set(k, all.length); all.push(L); } else if (all[i].b && !L.b) all[i] = L; });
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
// what may be published of a record: letters known only from the private list stay here, unless their page was opened on Codal.
// null = nothing of Codal's own yet (a share still waiting for its statement)
function pubRec(E) { const T = E.tried || {}, L = (E.letters || []).filter((l) => !l.b || T[lid(l)]).map((l) => { if (!l.b) return l; const c = Object.assign({}, l); delete c.b; return c; });
  if (L.length === (E.letters || []).length && !(E.letters || []).some((l) => l.b)) return E;
  if (!L.length && !E.eps) return null;
  return Object.assign({}, E, { letters: L }); }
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

// TSETMC's number of one share in the market list
function insIn(j, s) { const k = j.k, iS = k.indexOf('s'), iN = k.indexOf('ins'), r = iN < 0 ? null : j.r.find((x) => String(x[iS]).trim() === s); return r && /^\d{5,20}$/.test(String(r[iN])) ? { s, i: String(r[iN]) } : null; }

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

  function setUniverse(j) { const L = listOf(j, valid); if (!L.length) return false; R.uni = { at: now(), list: L, ins: insIn(j, L[0]) };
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

  /* ---------- the private list: {v, at, from, r: [[symbol, title, code, t, tn, link]]}, newest first ---------- */
  const listOn = () => !!R.list && now() - R.list.at < cfg.listStale;
  // every followed share gets its letters and counts as complete up to the moment the list was read. Returns how many shares changed
  function takeList(J) {
    if (!J || J.v !== 1 || !Array.isArray(J.r) || !(J.at > 0) || !(J.from > 0) || (R.list && J.at <= R.list.at)) return 0;
    const by = {}; let n = 0, on = 0; J.r.forEach((x) => { const k = norm(x[0]); if (k && x[1] && /^https:\/\/codal\.ir\//.test(x[5])) (by[k] = by[k] || []).push({ title: String(x[1]), t: String(x[3]), url: String(x[5]), code: String(x[2] || ''), tn: x[4], b: 1 }); });
    follow().forEach((f) => { const k = norm(f.s), L = by[k] || [], a = rec(f.s); if (!a && !L.length) return; on++;
      // a record older than the list's first day may lack letters in between: they are not statements (those go back six months), so nothing is searched for them
      const E = a || { letters: [], eps: null, why: null, tried: {}, pv: PV }, s0 = sig(E); E.letters = trim((E.letters || []).concat(L), stm, cfg); E.at = Math.max(E.at || 0, J.at); delete E.due;
      if (!a || sig(E) !== s0) n++; reason(E); const key = IX[k] || f.s; IX[k] = key; S.data[key] = E; });
    const F = R.feed, top = J.r[0] && String(J.r[0][3]); if (top && (!F.top || top > F.top)) F.top = top;
    F.at = Math.max(F.at || 0, J.at); F.from = J.from; F.gap = null;                             // should the list stop coming, Codal's feed goes on from here
    R.list = { at: J.at, n: J.r.length, on }; S.at = now(); store.set(codal.KEY, S); saveR(); return n;
  }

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
      let L = take(await req(feedUrl(p), 'json', prio, ['feed'])); if (!L.length && p === 1 && !F.site) { F.site = true; L = take(await req(feedUrl(1), 'json', prio, ['feed'])); }
      const ids = L.map(lid).join();
      if (!L.length || ids === last) break;                                    // no further page (or paging is ignored): treated as a break in the feed
      last = ids; n += L.length; if (!top) top = L[0].t; oldest = L[L.length - 1].t; fresh += prev ? L.filter((x) => x.t > prev).length : 0;
      if (!prev || oldest < prev) { met = true; break; }
      if (p >= cfg.headMax || wait(0)) break; p++;
    }
    if (!top) throw new Error('کدال فهرست اطلاعیه‌ها را خالی برگرداند');
    F.top = !prev || top > prev ? top : prev; F.at = now();
    if (!prev) F.from = jms(oldest);
    else if (!met) { F.gap = { page: p + 1, to: F.gap ? F.gap.to : prev, from0: F.gap ? F.gap.from0 : F.from }; F.from = jms(oldest); }
    else if (F.gap) F.gap.page += Math.floor(fresh / 20);
    saveR();
    // letters published while the app was closed: page back until the last ones it knew
    // (one page a cycle while statements wait: on 2026-12-27 the catching up took the whole allowance)
    for (let i = 0, back = 1, m = waiting() ? 1 : cfg.gapPages; F.gap && i < m && !wait(0); i++, back = 0) {
      const G = F.gap, L = take(await req(feedUrl(Math.max(1, G.page - back)), 'json', prio, ['feed'])), ids = L.map(lid).join(); n += L.length;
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
  // no connection at all says nothing about the page: it is put aside for half an hour and the try is not counted
  function failed(k, e) { const f = R.fail[k] = R.fail[k] || { n: 0 }; if (e && e.net) { f.until = now() + 30 * 6e4; saveR(); return 0; } f.n++; f.until = now() + cfg.failWait * (f.n > 1 ? 2 : 1); saveR(); return f.n; }
  function itemOf(s) { const E = rec(s), k = norm(s);
    if (!E) return held('s:' + k) ? null : { s, do: 'search', w: 'none' };
    const c = nextStatement(E, codal, cfg); if (c && !held('d:' + lid(c))) return { s, do: 'page', w: 'page', L: c };
    if (listOn()) return c || stm(E.letters).length || now() - (E.typedAt || 0) < cfg.typedAgain || held('t:' + k) ? null : { s, do: 'typed', w: 'typed' };
    if (!current(E) || E.due > (E.at || 0)) return held('s:' + k) ? null : { s, do: 'search', w: 'old', at: E.due ? 0 : E.at || 0 };
    if (!c && !stm(E.letters).length && !(now() - (E.typedAt || 0) < cfg.typedAgain) && !held('t:' + k)) return { s, do: 'typed', w: 'typed' };
    return null; }
  function plan() { const W = { page: 0, none: 1, typed: 2, old: 3 };
    return follow().map((f, i) => { const x = itemOf(f.s); return x && Object.assign(x, { i, p: (f.core ? 0 : 10) + W[x.w] }); }).filter(Boolean)
      .sort((a, b) => a.p - b.p || (a.w === 'old' ? a.at - b.at : 0) || a.i - b.i); }

  const waiting = () => plan().some((x) => x.w === 'page' || x.w === 'none');
  const feedDue = () => !listOn() && now() - Math.max(R.feed.at || 0, R.feed.no || 0) >= ((R.feed.at || R.feed.no) && waiting() ? cfg.feedBusy : cfg.feedEvery);

  const spell = (s) => { const r = R.raw[norm(s)]; return Array.from(new Set([r, s, s.replace(/\s+/g, '‌'), s.replace(/[\s‌]+/g, ''), s.replace(/ی/g, 'ي').replace(/ک/g, 'ك')].filter(Boolean))); };
  async function run(x, prio) {
    const s = x.s, k = norm(s);
    if (x.do === 'page') {
      const id = lid(x.L); let html;
      try { html = await req(codal._sheetUrl(x.L.url), 'text', prio, ['page', s]); }
      catch (e) { if (e.limited) throw e; if (failed('d:' + id, e) >= cfg.tries) { const E = rec(s); E.tried[id] = 'صفحهٔ صورت مالی باز نشد: ' + (e.message || e); delete R.fail['d:' + id]; settle(s, E); } throw e; }
      const E = rec(s), r = codal.eps(codal.datasource(html), x.L.title); delete R.fail['d:' + id];
      if (r.ok) { E.eps = Object.assign(r, { title: x.L.title, url: x.L.url, pub: x.L.t }); E.tried[id] = 'ok'; } else E.tried[id] = r.why;
      return settle(s, E);
    }
    let j; const q = spell(s), a = Math.min(R.alt[k] || 0, q.length - 1);
    const url = x.do === 'typed' ? codal.SEARCH.replace('Category=-1', 'Category=1').replace('LetterType=-1', 'LetterType=6') : codal.SEARCH;
    try { j = await req(url + encodeURIComponent(q[a]), 'json', prio, ['search', s]); } catch (e) { if (!e.limited) failed((x.do === 'typed' ? 't:' : 's:') + k, e); throw e; }
    const L = codal._parseLetters(j, s), E = rec(s) || { letters: [], eps: null, why: null, tried: {}, pv: PV }; delete R.fail['s:' + k]; delete R.fail['t:' + k];
    if (x.do === 'typed') { E.typedAt = now(); E.letters = (E.letters || []).concat(stm(L)); return settle(s, E); }
    // Codal knows some symbols under another spelling (a space, a half-space, Arabic letters): try them before saying it has nothing
    if (!L.length && !(E.letters || []).length && a + 1 < q.length) { R.alt[k] = a + 1; saveR(); return null; }
    E.at = now(); delete E.due; E.letters = L.concat(E.letters || []); if (!E.letters.length) { E.typedAt = now(); delete R.alt[k]; saveR(); }
    return settle(s, E);
  }
  // the reason shown when there is no EPS, and the newer statement that could not be read when an older one is used
  function settle(s, E) { reason(E); return put(s, E); }
  function reason(E) {
    const C = stm(E.letters || []).slice(0, cfg.statTry), bad = C.filter((c) => E.tried[lid(c)] && E.tried[lid(c)] !== 'ok');
    E.why = E.eps ? null : !(E.letters || []).length ? 'کدال برای این نماد اطلاعیه‌ای برنگرداند' : !C.length ? 'در اطلاعیه‌های کدال صورت مالی پیدا نشد' :
      bad.length ? Array.from(new Set(bad.map((c) => E.tried[lid(c)]))).join(' · ') : 'صورت مالی در نوبت خواندن است';
    const nw = E.eps && bad.find((c) => codal._endOf(c) > ekey(E.eps)); E.skip = nw ? { title: nw.title, url: nw.url, why: E.tried[lid(nw)] } : null;
  }

  // drop letters of companies gone from the market for 60 days, and tried pages no longer among the letters
  function prune() { const on = new Set(follow().map((f) => norm(f.s))), t = now();
    Object.keys(S.data).forEach((s) => { const E = S.data[s]; if (R.uni.list.length && !on.has(norm(s)) && t - (E.at || 0) > cfg.drop) { delete S.data[s]; return; }
      const ids = new Set((E.letters || []).map(lid)); Object.keys(E.tried || {}).forEach((k) => { if (!ids.has(k)) delete E.tried[k]; }); });
    Object.keys(R.fail).forEach((k) => { if (R.fail[k].until < t - cfg.typedAgain) delete R.fail[k]; }); index(); store.set(codal.KEY, S); saveR(); }

  // one cycle: the feed when it is due (never while the private list is fresh), then as many steps as the allowance permits: with the even
  // pace that is one, and codal.js starts the next cycle when the next request may go. st = codalwatch's state object, filled in place
  async function cycle(st, force) {
    let n = null, done = 0, err = null, x;
    if (feedDue() || (force && !listOn())) {
      const t0 = st.lastTry = now();
      try { n = await feedPass(0); R.feed.err = null; R.feed.no = 0; }
      catch (e) {
        if (R.feed.at >= t0) { st.reach = 'ok'; st.why = null; st.lastOk = now(); }     // the newest page came; only the catching up stopped
        else if (!e.budget) { st.reach = 'no'; st.why = watch.failWhy(e); }
        st.log.push({ at: now(), err: String(e.message || e).slice(0, 160) }); saveR();
        // the list failed but Codal itself answers (an error page, another format): the symbols can still be read one by one
        if (e.limited || !/HTTP [45]|پاسخ کدال|خالی/.test(String(e.message))) return st;
        R.feed.err = String(e.message || e); R.feed.no = now(); saveR();
        if (R.bad >= cfg.failStop) R.bad--; else if (plan().length) { st.reach = 'ok'; st.why = null; }
      }
      if (!R.feed.err) { st.reach = 'ok'; st.why = null; st.lastOk = now(); }
    }
    for (let i = 0; i < cfg.steps && !wait(force && !i ? 0 : 1) && (x = plan()[0]); i++) {
      st.lastTry = now();
      try { await run(x, force && !i ? 0 : 1); done++; R.bad = 0; st.reach = 'ok'; st.lastOk = now(); st.why = R.feed.err && !listOn() ? 'فهرست کل بازار باز نشد (' + R.feed.err + ')؛ نمادها یکی‌یکی خوانده می‌شوند.' : null; if (o.onStep) o.onStep(); }
      catch (e) { err = e; if (e.budget) break;
        // no connection, a block, or three answers in a row that were errors: Codal does not answer now
        R.bad = (R.bad || 0) + 1; if (e.limited || e.net) { st.reach = 'no'; st.why = watch.failWhy(e); break; }
        if (R.bad >= cfg.failStop) { st.reach = 'no'; st.why = 'کدال وسط کار جواب نداد: ' + (e.message || e); break; } }
    }
    prune(); st.read = (st.read || 0) + done; if (done || err || n != null) st.log.push({ at: now(), feed: n, done, left: plan().length, err: err ? String(err.message || err).slice(0, 80) : undefined });
    return st;
  }
  // one symbol the user opened: only what is missing
  async function sym(s) { let hit = 0; for (let i = 0; i < 6; i++) { const E = rec(s); let x = itemOf(s);
      if (!x && !E) x = { s, do: 'search' }; if (!x) return { rec: rec(s), cached: !hit }; hit++; await run(x, 0); }
    return { rec: rec(s), cached: false }; }

  // read = nothing of this share waits any more, or an EPS is there (a newer statement may still wait: pages counts those)
  function coverage() { const c = { universe: 0, read: 0, withEps: 0, noEps: 0, waiting: 0, pages: 0, feedAt: R.feed.at ? new Date(R.feed.at).toISOString() : null, feedOpen: !!R.feed.gap,
      list: R.list ? { at: new Date(R.list.at).toISOString(), on: listOn(), letters: R.list.n, shares: R.list.on } : null, missing: [] };
    follow().forEach((f) => { c.universe++; const E = rec(f.s), x = itemOf(f.s), c0 = E && nextStatement(E, codal, cfg); if (x || !E || c0) c.waiting++; if (c0) c.pages++; if (!E) return;
      if (E.eps) c.withEps++; else if (!x && !c0) { c.noEps++; if (c.missing.length < 80) c.missing.push([f.s, E.why || '']); } if (E.eps || (!x && !c0)) c.read++; }); return c; }
  // what the window gets, and with pub what the public file gets (pubRec); «seen» = complete up to this moment
  function view(pub) { const D = {}, F = R.feed; Object.keys(S.data).forEach((s) => { const E0 = S.data[s], E = pub ? pubRec(E0) : E0; if (E) D[s] = Object.assign({}, E, { seen: current(E0) && !F.gap ? Math.max(E0.at || 0, F.at || 0) : E0.at || 0 }); }); return Object.assign({}, S, { data: D }); }
  // how many shares the published file lacks or shows older than this reader could publish
  function differs(P) { const D = (P && P.data) || {}, by = {}; Object.keys(D).forEach((k) => { by[norm(k)] = D[k]; });
    return Object.keys(S.data).filter((s) => { const E = pubRec(S.data[s]), b = by[norm(s)]; return E && (!b || sig(mergeRec(b, E, stm)) !== sig(b)); }).length; }

  return { busy: () => (!R.feed.at && !listOn()) || plan().length > 0, cycle, sym, coverage, view, adopt, takeList, listAt: () => (R.list ? R.list.at : 0), listOn, setUniverse, plan, store: () => S, uniAt: () => R.uni.at, insOf: () => R.uni.ins || null, differs, _R: R, _run: run, _feed: feedPass };
}

module.exports = { create, Pace, CFG, PV, jms, mergeRec, nextStatement, pubRec, trim, listOf, lid };
