/* Altis · past option prices, read on this computer in Iran for the historical test of the option strategies.
 *
 * Why (Amir, 2026-12-17: «آزمون باید روی قیمت‌های گذشتهٔ اختیار معامله اجرا شود»): the forward record of the strategy scanner
 * (scripts/market/optledger.mjs) needs months of live sessions before a strategy can pass. TSETMC keeps the daily prices of every
 * option contract as an instrument, so the same test can be run on past sessions now (scripts/market/optback.mjs, in the cloud).
 * TSETMC does not answer GitHub's runners, so this computer reads it.
 *
 * What is read, from TSETMC only (cdn.tsetmc.com first, the older site old.tsetmc.com as a second source):
 *   - every contract in today's option market watch: its daily rows (ClosingPrice/GetClosingPriceDailyList/<insCode>/0 the first
 *     time, the last 10 rows afterwards);
 *   - contracts that have already expired: TSETMC's instrument search (cdn Instrument/GetInstrumentSearch/<text>, then the older
 *     site's tsev2/data/search.aspx?skey=<text>) for the symbol prefix of each option series in today's watch (e.g. «ضهرم») and for
 *     the contract names («اختیارخ اهرم», «اختیارف اهرم»). Whether a search lists expired contracts is not known until this runs in
 *     Iran, so every search records how many it found from each source; an expired contract is read once;
 *   - when cdn's daily list is empty for a contract, the older site's daily history (tsev2/data/InstTradeHistory.aspx) is read
 *     instead, and the source is kept with the contract. Where both sources answer, a sample of contracts is read from both and the
 *     rows of the same days are compared (check), so the report can say whether the two agree;
 *   - every underlying: its full daily history once, the last 10 rows afterwards.
 * Option rows are kept only for days the contract traded. The result is kept in the app's folder (relay/opthist.json); the bundle
 * sent to the cloud (optback-*.json.gz) is built from it. The run is resumable: it stops after maxMs and goes on next time. */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const TSE = 'https://cdn.tsetmc.com/api/';
const OLD = 'https://old.tsetmc.com/tsev2/data/';
const CHECK_N = 30;               // contracts read from both sources for the comparison
const SEARCH_DAYS = 30;           // a series prefix searched without an error is searched again only after this many days
const HDR_TSE = { Accept: 'application/json', Referer: 'https://www.tsetmc.com/' };
const HDR_OLD = { Accept: 'text/plain, */*', Referer: 'https://old.tsetmc.com/' };
const n = (v) => { v = Number(v); return Number.isFinite(v) ? v : 0; };
const validCode = (c) => /^\d{5,25}$/.test(String(c));
const fdig = (s) => String(s == null ? '' : s).replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c));

const norm = (s) => fdig(s).replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\u200f\u200e]/g, '').replace(/\s+/g, ' ').trim();

// Jalali → Gregorian yyyymmdd (Borkowski, the same conversion as market/jcal.js)
const div = (a, b) => ~~(a / b), mod = (a, b) => a - ~~(a / b) * b;
const BR = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
function jalCal(jy) {
  let jp = BR[0], jm, jump = 0, leapJ = -14, i;
  for (i = 1; i < BR.length; i++) { jm = BR[i]; jump = jm - jp; if (jy < jm) break; leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4); jp = jm; }
  let nn = jy - jp; leapJ = leapJ + div(nn, 33) * 8 + div(mod(nn, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - nn === 4) leapJ++;
  const gy = jy + 621, leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  return { gy, march: 20 + leapJ - leapG };
}
function g2d(gy, gm, gd) { const d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408; return d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752; }
function d2g(j) {
  let jj = 4 * j + 139361631; jj = jj + div(div(4 * j + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(jj, 1461), 4) * 5 + 308, gd = div(mod(i, 153), 5) + 1, gm = mod(div(i, 153), 12) + 1;
  return (div(jj, 1461) - 100100 + div(8 - gm, 6)) * 10000 + gm * 100 + gd;
}
function j2g(jy, jm, jd) {
  if (!(jy > 1300 && jy < 1500 && jm >= 1 && jm <= 12 && jd >= 1 && jd <= 31)) return null;
  const r = jalCal(jy); return d2g(g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1);
}

/** TSETMC option name, e.g. «اختیارخ اهرم-18000-1405/09/26» or «اختیارف شستا-1000-14050926» → { t, uaName, K, end } or null */
function parseName(s) {
  const x = norm(s);
  const m = /^اختیار\s*([خف])\s*(.+?)\s*-\s*([\d,٬]+)\s*-\s*(\d{4})\/?(\d{1,2})\/?(\d{1,2})\s*$/.exec(x);
  if (!m) return null;
  const K = +m[3].replace(/[,٬]/g, ''), end = j2g(+m[4], +m[5], +m[6]);
  if (!(K > 0) || !end) return null;
  return { t: m[1] === 'خ' ? 'C' : 'P', uaName: m[2].trim(), K, end };
}
/** «ضهرم1009» → «ضهرم»: the series prefix (letters before the digits) */
function prefixOf(sym) { const m = /^([^\d۰-۹]+)/.exec(norm(sym)); return m && m[1].length >= 2 ? m[1] : null; }
/** search answer → [{ ins, s, name }] (any array whose items carry an insCode) */
function parseSearch(j) {
  const out = [], arrs = j && typeof j === 'object' ? Object.values(j).filter(Array.isArray) : [];
  for (const a of arrs) for (const x of a) if (x && validCode(x.insCode)) out.push({ ins: String(x.insCode), s: norm(x.lVal18AFC), name: norm(x.lVal30) });
  return out;
}
/** TSETMC daily list → [[date, last, close, trades, volume]] for days with a trade, oldest first */
function parseOptDaily(j) {
  return ((j && j.closingPriceDaily) || []).map((d) => [n(d.dEven), n(d.pDrCotVal), n(d.pClosing), n(d.zTotTran), n(d.qTotTran5J)])
    .filter((x) => x[0] > 19000000 && x[3] > 0 && x[1] > 0).sort((a, b) => a[0] - b[0]);
}
/** underlying daily list → [[date, close, last]], oldest first */
function parseUaDaily(j) {
  return ((j && j.closingPriceDaily) || []).map((d) => [n(d.dEven), n(d.pClosing), n(d.pDrCotVal)])
    .filter((x) => x[0] > 19000000 && x[1] > 0).sort((a, b) => a[0] - b[0]);
}
/** old site search text: rows split by ';', fields by ',' (l18, l30, insCode, …) → [{ ins, s, name }] */
function parseOldSearch(t) {
  const out = [];
  for (const row of String(t || '').split(';')) { const f = row.split(','); if (f.length >= 3 && validCode(f[2].trim())) out.push({ ins: f[2].trim(), s: norm(f[0]), name: norm(f[1]) }); }
  return out;
}
/** old site daily history: rows by ';', fields by '@' (date, high, low, close, last, first, yesterday, value, volume, trades)
 *  → [[date, last, close, trades, volume]] for days with a trade, oldest first */
function parseOldHistory(t) {
  const out = [];
  for (const row of String(t || '').split(';')) {
    const f = row.split('@'); if (f.length < 10) continue;
    const r = [n(f[0]), n(f[4]), n(f[3]), n(f[9]), n(f[8])]; if (r[0] > 19000000 && r[3] > 0 && r[1] > 0) out.push(r);
  }
  return out.sort((a, b) => a[0] - b[0]);
}
/** rows of the same days in two sources: how many, how many with the same last and close */
function compareRows(a, b) {
  const m = new Map((b || []).map((r) => [r[0], r])); let rows = 0, same = 0;
  for (const r of a || []) { const x = m.get(r[0]); if (!x) continue; rows++; if (x[1] === r[1] && x[2] === r[2]) same++; }
  return { rows, same };
}
// whole days from one yyyymmdd date to another
function daysBetween(a, b) {
  const d = (x) => Date.UTC(Math.floor(x / 10000), Math.floor(x / 100) % 100 - 1, x % 100);
  return Math.round((d(Number(b)) - d(Number(a))) / 864e5);
}
/** rows to ask for a contract or an underlying already read up to session `at`: the days since then and 5 more, 10 to 60;
 *  nothing read yet → 0, the full history */
function depthSince(at, today, have) {
  if (!have) return 0;
  if (!(Number(at) > 19000000)) return 60;
  return Math.max(10, Math.min(60, daysBetween(at, today) + 5));
}
function mergeRows(old, add) { const m = new Map((old || []).map((r) => [r[0], r])); for (const r of add || []) m.set(r[0], r); return [...m.values()].sort((a, b) => a[0] - b[0]); }

/** contracts of today's option market watch (rows as relay.js trimOpt keeps them, fields OPT_K) */
function liveContracts(rows, OPT_K) {
  const ix = (f) => OPT_K.indexOf(f), out = [];
  for (const r of rows || []) {
    const ua = String(r[ix('uaInsCode')]), base = { ua, uaS: r[ix('lval30_UA')] || '', K: n(r[ix('strikePrice')]), end: n(r[ix('endDate')]), size: n(r[ix('contractSize')]) || 1000 };
    for (const [t, sfx] of [['C', '_C'], ['P', '_P']]) {
      const ins = r[ix('insCode' + sfx)]; if (!validCode(ins)) continue;
      out.push(Object.assign({ ins: String(ins), t, s: String(r[ix('lVal18AFC' + sfx)] || '').trim(), bid: n(r[ix('pMeDem' + sfx)]), ask: n(r[ix('pMeOf' + sfx)]), tr: n(r[ix('zTotTran' + sfx)]) }, base));
    }
  }
  return out;
}

/* create({get, dir, now, gap, workers, maxMs, log}) → { run(rows, OPT_K, today), bundle(version), status() }
 * get(url, headers, ms, tries) → parsed JSON (relay.js's reader, cdn.tsetmc.com only) */
function create(o) {
  const get = o.get, getText = o.getText || null, dir = o.dir, now = o.now || (() => Date.now()), GAP = o.gap == null ? 400 : o.gap, log = o.log || (() => {});
  const onProgress = (x) => { try { (o.onProgress || (() => {}))(x); } catch (e) { /* the window is optional */ } };
  const FILE = path.join(dir, 'opthist.json'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let H = null;
  function load() { if (H) return H; try { H = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { H = null; } if (!H || H.v !== 1) H = { v: 1, c: {}, ua: {}, search: {}, sp: [], st: {} }; return H; }
  function save() { try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(FILE + '.tmp', JSON.stringify(H)); fs.renameSync(FILE + '.tmp', FILE); } catch (e) { /* read-only profile */ } }

  /** one pass: today's watch → search → contracts and underlyings still to read. Returns the status; done=false means it stopped
   *  at maxMs and goes on next time. today = the session date (yyyymmdd) the watch belongs to. */
  async function run(rows, OPT_K, today) {
    load();
    const t0 = now(), maxMs = o.maxMs || 25 * 60e3, live = liveContracts(rows, OPT_K);
    if (!live.length) throw new Error('دیده‌بان اختیار معامله خالی بود');
    const rowsOf = () => Object.values(H.c).reduce((s, c) => s + (c.h ? c.h.length : 0), 0);
    const had = { contracts: Object.keys(H.c).length, rows: rowsOf() };
    H.today = today; H.sp = live.filter((c) => c.bid > 0 && c.ask >= c.bid && c.tr > 0).map((c) => [c.bid, c.ask]);
    const liveSet = new Set(live.map((c) => c.ins)), pre = {};
    for (const c of live) {
      const old = H.c[c.ins] || {};
      H.c[c.ins] = Object.assign(old, { ua: c.ua, uaS: c.uaS, s: norm(c.s), t: c.t, K: c.K, end: c.end, size: c.size, live: 1 });
      const p = prefixOf(c.s); if (p && !pre[p]) pre[p] = { ua: c.ua, uaS: c.uaS, size: c.size, names: new Set() };
    }
    for (const ins of Object.keys(H.c)) if (!liveSet.has(ins)) H.c[ins].live = 0;
    let calls = 0, timedOut = false;
    const late = () => { if (now() - t0 > maxMs) { timedOut = true; return true; } return false; };
    const pause = () => (GAP ? sleep(GAP) : null);
    // 1. the instrument search, once a day per series prefix: the prefix itself (and prefix + each digit when the answer looks cut
    //    short), then the contract names; cdn first, the older site second. Every answer is counted by source.
    // a prefix already searched without an error is not searched again for SEARCH_DAYS days: the contracts it found are kept,
    // and contracts that expire later are already known from the daily watch
    const fresh = (r) => r && !r.err && Number(r.day) > 19000000 && daysBetween(r.day, today) < SEARCH_DAYS;
    const asks = Object.keys(pre).filter((p) => !fresh(H.search[p]));
    let asked = 0;
    onProgress({ step: 'search', done: 0, of: asks.length, held: had });
    for (const p of asks) {
      if (late()) break;
      onProgress({ step: 'search', done: asked++, of: asks.length });
      const ser = pre[p], uaNames = ser.names;       // the underlying's name as the contract names write it, learnt from the answers
      const rec = { day: today, asked: [], found: 0, expired: 0, err: null, src: { cdn: { asked: 0, found: 0, expired: 0, err: 0 }, old: { asked: 0, found: 0, expired: 0, err: 0 } } }, seen = new Set();
      const take = (L, src) => {
        for (const x of L) {
          if (seen.has(x.ins)) continue;
          const nm = parseName(x.name); if (!nm) continue;
          if (x.s.startsWith(p) && liveSet.has(x.ins)) uaNames.add(norm(nm.uaName));
          // the same series: the symbol starts with the prefix, or the name's underlying is this series' underlying
          if (!(x.s.startsWith(p) || uaNames.has(norm(nm.uaName)))) continue;
          if (!x.s.startsWith(p) && prefixOf(x.s) && pre[prefixOf(x.s)] && pre[prefixOf(x.s)] !== ser) continue;   // another series' contract
          seen.add(x.ins); rec.found++; rec.src[src].found++;
          if (!liveSet.has(x.ins)) {
            rec.expired++; rec.src[src].expired++;
            const old = H.c[x.ins] || {};
            H.c[x.ins] = Object.assign(old, { ua: ser.ua, uaS: ser.uaS, s: x.s, t: nm.t, K: nm.K, end: nm.end, size: old.size || ser.size, live: 0, by: old.by || src });
          }
        }
      };
      const look = async (q, src) => {
        rec.asked.push(src + ':' + q); rec.src[src].asked++; calls++;
        try {
          const L = src === 'cdn' ? parseSearch(await get(TSE + 'Instrument/GetInstrumentSearch/' + encodeURIComponent(q), HDR_TSE, 30e3, 2))
            : parseOldSearch(await getText(OLD + 'search.aspx?skey=' + encodeURIComponent(q), HDR_OLD, 30e3, 2));
          take(L, src); return L.length;
        } catch (e) { rec.src[src].err++; rec.err = String(e && e.message || e).slice(0, 100); return 0; }
        finally { await pause(); }
      };
      const got = await look(p, 'cdn');
      if (got >= 15) for (let d = 0; d <= 9; d++) { if (late()) break; await look(p + d, 'cdn'); }
      if (getText && !late()) await look(p, 'old');
      const names = [];
      for (const u of uaNames) names.push('اختیارخ ' + u, 'اختیارف ' + u);
      for (const q of names) { if (late()) break; await look(q, 'cdn'); if (getText && !late()) await look(q, 'old'); }
      rec.names = [...uaNames];
      delete ser.names; H.search[p] = rec;
    }
    onProgress({ step: 'search', done: asked, of: asks.length });
    // 2. the daily rows still to read: cdn's daily list; when that is empty or fails, the older site's history
    const todo = [];
    for (const ins of Object.keys(H.c)) {
      const c = H.c[ins];
      if (c.live) { if (c.at !== today) todo.push(['c', ins, depthSince(c.at, today, c.h && c.h.length)]); }
      else if (!c.done) todo.push(['c', ins, 0]);               // expired: read once, in full
    }
    for (const ua of new Set(Object.values(H.c).map((c) => c.ua))) {
      if (!validCode(ua)) continue;
      const u = H.ua[ua] || (H.ua[ua] = {}); if (u.at !== today) todo.push(['u', ua, depthSince(u.at, today, u.r && u.r.length)]);
    }
    const oldHist = async (ins, depth) => { calls++; try { return parseOldHistory(await getText(OLD + 'InstTradeHistory.aspx?i=' + ins + '&Top=' + (depth || 999999) + '&A=0', HDR_OLD, 30e3, 2)); } finally { await pause(); } };
    let i = 0, errs = 0, fin = 0;
    const full = todo.filter((t) => t[2] === 0).length;
    onProgress({ step: 'rows', done: 0, of: todo.length, full, recent: todo.length - full });
    const work = async () => {
      while (i < todo.length && !late()) {
        const [kind, id, depth] = todo[i++]; calls++;
        try {
          let j = null, e1 = null;
          try { j = await get(TSE + 'ClosingPrice/GetClosingPriceDailyList/' + id + '/' + depth, HDR_TSE, 30e3, 2); } catch (e) { e1 = e; }
          if (kind === 'c') {
            const c = H.c[id]; let rows = j ? parseOptDaily(j) : [], src = 'cdn';
            if (!rows.length && getText) { try { const r2 = await oldHist(id, depth); if (r2.length) { rows = r2; src = 'old'; } } catch (e) { if (e1) throw e1; } }
            else if (e1) throw e1;
            c.h = mergeRows(c.h, rows); c.at = today; if (rows.length) c.src = src; if (!c.live) c.done = 1;
          } else {
            if (e1) throw e1;
            const u = H.ua[id]; u.r = mergeRows(u.r, parseUaDaily(j)); u.at = today;
          }
        } catch (e) { errs++; }
        fin++; onProgress({ step: 'rows', done: fin, of: todo.length, errs });
        if (GAP) await sleep(GAP);
        if (i % 100 === 0) save();
      }
    };
    await Promise.all(Array.from({ length: o.workers || 2 }, work));
    // 3. the comparison of the two sources, once: contracts that cdn answered, read again from the older site
    if (getText && !late() && !(H.check && H.check.n >= CHECK_N)) {
      onProgress({ step: 'check' });
      const ck = H.check || { n: 0, rows: 0, same: 0, err: 0, ins: [] };
      const pick = Object.keys(H.c).filter((x) => H.c[x].src === 'cdn' && H.c[x].h && H.c[x].h.length >= 2 && !ck.ins.includes(x)).slice(0, CHECK_N - ck.n);
      for (const x of pick) {
        if (late()) break;
        try { const r = compareRows(H.c[x].h, await oldHist(x, 0)); ck.n++; ck.rows += r.rows; ck.same += r.same; ck.ins.push(x); }
        catch (e) { ck.err++; if (ck.err >= 5) break; }
      }
      H.check = ck;
    }
    H.st = status0(today, { calls, errs, left: Math.max(0, todo.length - fin), done: !timedOut && i >= todo.length && asks.every((p) => H.search[p]),
      had, added: { contracts: Object.keys(H.c).length - had.contracts, rows: rowsOf() - had.rows }, todo: todo.length, searchAsked: asks.length });
    save();
    return H.st;
  }
  function status0(today, x) {
    const C = Object.values(H.c), S = Object.values(H.search);
    return Object.assign({ at: new Date(now()).toISOString(), session: today, contracts: C.length, live: C.filter((c) => c.live).length, expired: C.filter((c) => !c.live).length,
      expiredRead: C.filter((c) => !c.live && c.done).length, withRows: C.filter((c) => c.h && c.h.length).length, rows: C.reduce((s, c) => s + (c.h ? c.h.length : 0), 0),
      first: C.reduce((m, c) => (c.h && c.h.length && (!m || c.h[0][0] < m) ? c.h[0][0] : m), null), underlyings: Object.keys(H.ua).length,
      searched: S.length, searchFound: S.reduce((s, r) => s + r.found, 0), searchExpired: S.reduce((s, r) => s + r.expired, 0), searchErr: S.filter((r) => r.err).length,
      bySource: ['cdn', 'old'].reduce((m, k) => { m[k] = { found: S.reduce((s, r) => s + (r.src ? r.src[k].found : 0), 0), expired: S.reduce((s, r) => s + (r.src ? r.src[k].expired : 0), 0), err: S.reduce((s, r) => s + (r.src ? r.src[k].err : 0), 0) }; return m; }, {}),
      rowsFrom: { cdn: C.filter((c) => c.src === 'cdn').length, old: C.filter((c) => c.src === 'old').length },
      check: H.check ? { contracts: H.check.n, rows: H.check.rows, same: H.check.same, err: H.check.err } : null }, x);
  }
  /** the file the cloud test reads: contracts with at least one traded day, their underlyings, and today's bid / ask sample */
  function bundle(version) {
    load();
    const ck = ['ins', 'ua', 'uaS', 's', 't', 'K', 'end', 'size', 'live', 'src'], cr = [], h = {}, uas = new Set();
    for (const ins of Object.keys(H.c)) { const c = H.c[ins]; if (!c.h || !c.h.length) continue; cr.push([ins, c.ua, c.uaS, c.s, c.t, c.K, c.end, c.size, c.live ? 1 : 0, c.src || 'cdn']); h[ins] = c.h; uas.add(c.ua); }
    const first = cr.reduce((m, r) => Math.min(m, h[r[0]][0][0]), 99999999), ua = {};
    for (const u of uas) if (H.ua[u] && H.ua[u].r) ua[u] = H.ua[u].r.filter((x) => x[0] >= first - 400);    // a year before the first option row is enough
    return { v: 1, kind: 'optback', by: 'altis', app: version || null, at: new Date(now()).toISOString(), session: H.today || null,
      ck, c: cr, hk: ['date', 'last', 'close', 'trades', 'vol'], h, uk: ['date', 'close', 'last'], ua, sp: H.sp || [], search: H.search, check: H.check || null, st: H.st };
  }
  function write(version) {
    const b = bundle(version), name = 'optback-' + (b.session || 0) + '-' + b.at.replace(/[-:]/g, '').slice(0, 15) + '.json.gz';
    fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), zlib.gzipSync(JSON.stringify(b)));
    for (const f of fs.readdirSync(dir).filter((f) => /^optback-\d+-.*\.json\.gz$/.test(f)).sort().slice(0, -2)) { try { fs.unlinkSync(path.join(dir, f)); } catch (e) { /* */ } }
    return { name, contracts: b.c.length };
  }
  function status() { load(); return H.st || null; }
  return { run, bundle, write, status };
}

module.exports = { create, depthSince, daysBetween, parseName, prefixOf, parseSearch, parseOldSearch, parseOldHistory, compareRows, parseOptDaily, parseUaDaily, liveContracts, j2g, norm };
