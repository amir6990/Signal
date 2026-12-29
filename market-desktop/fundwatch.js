/* Fund watch: what the leveraged funds «اهرم» and «موج» and the managed account «PRXسبد-شرک63048--شرک79403-» hold, and
 * every change TSETMC shows in it, read on the Altis data server in Iran (or in the Altis Windows app while it is open) and published to hub/data/fundwatch.json for Altis,
 * the iPhone app and the Telegram bot.
 *
 * Why (Amir, 2026-12-24: «هر باری که اینها سهام جدیدی خریدند، به من زود اطلاع بده» and, for the PRX account, «همان لحظه»).
 * What can honestly be known, and when (checked 2026-12-24):
 *   - No public source shows a fund's or an account's orders as they happen. The broker and the depository see them; the public
 *     does not.
 *   - TSETMC's shareholder list of each company shows its larger holders (about 1% of the company and up) by name, with the
 *     number of shares. A fund or a PRX account appears there only for the companies where its stake is that large, and the list
 *     changes some time after the trade, not at the trade (each event keeps the session date TSETMC gives and the time this
 *     server first saw it, so the real delay is measured, not assumed). This is the fastest public trace of a purchase, so it
 *     is the alert.
 *   - Each fund publishes its full portfolio once a month, a few days after the month ends, on its own site (mojfund.ir,
 *     ahrom.charismafunds.ir) and on Codal. That is the only complete list; this file announces each new one with its link.
 * TSETMC, Codal and the fund sites answer only inside Iran, so this runs on the Iran server (altis-server.js), never in the cloud.
 *
 * Sources and requests (all GET, through the server's fetch):
 *   universe        amir6990.github.io/Signal/market/data/all.json          the names Altis follows (insCode, symbol, name)
 *   full scan       cdn.tsetmc.com/api/Shareholder/GetInstrumentShareHolderLast/{insCode}   once per trading day, after 17:00,
 *                   every name Altis follows (finds a name a holder newly entered)
 *   watch scan      the same request for each company where a holder is already listed          every 30 minutes, 08:30–23:30
 *   quick check     cdn.tsetmc.com/api/Shareholder/GetShareHolderChanges/false             every 30 minutes, market-wide changes
 * A buy is a rise in the holder's percentage of the company with more shares; a sale is a fall with fewer shares (Amir,
 * 2026-12-25: «وقتی سهمی را می‌خرند ... درصد سهامداری‌شان افزایش می‌یابد ... وقتی می‌فروشند درصد سهامداری‌شان کاهش می‌یابد»).
 * More shares at the same percentage is a capital increase (bonus or rights), and a new percentage at the same number of
 * shares is a change in the company's share count: neither is a trade, so neither is announced; the snapshot just follows.
 *   session date    cdn.tsetmc.com/api/MarketData/GetMarketOverview/1
 *   monthly report  {fund site}/Reports/FundFinancialStatements              every 3 hours
 * The quick check's answer has not been seen from here (TSETMC does not answer outside Iran); it is read defensively and the
 * full scan is the check of record. Nothing here places an order, signs in anywhere or needs a token; publishing uses the
 * relay's putFile with the server's GitHub token. */
'use strict';
const fs = require('fs');
const path = require('path');

const TSE = 'https://cdn.tsetmc.com/api/';
const ALL_URL = 'https://amir6990.github.io/Signal/market/data/all.json';
const OUT_PATH = 'hub/data/fundwatch.json';
const HDR = { Accept: 'application/json', Referer: 'https://www.tsetmc.com/' };
const TEHRAN_MIN = 210;
const SEED = path.join(__dirname, 'fundwatch-seed.json');
const KEEP_DAYS = 60, KEEP_EVENTS = 300;
const SITE_HOSTS = ['mojfund.ir', 'ahrom.charismafunds.ir'];

/* ---------- pure helpers (tested in fundwatch.test.js) ---------- */
// one spelling for Persian names: Arabic yeh/kaf → Persian, Persian/Arabic digits → Latin, no spaces, half-spaces or dashes
function norm(s) {
  return String(s == null ? '' : s).replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/ة/g, 'ه').replace(/[إأآ]/g, 'ا')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[\s\u200c\u200f\u200e\-_.()]/g, '').toLowerCase();
}
function matcher(targets) {
  const T = targets.map((t) => ({ id: t.id, all: (t.all || []).map(norm), not: (t.not || []).map(norm) }));
  return (name) => { const s = norm(name); const t = T.find((x) => x.all.length && x.all.every((w) => s.includes(w)) && !x.not.some((w) => w && s.includes(w))); return t ? t.id : null; };
}
const num = (v) => { v = Number(v); return Number.isFinite(v) ? v : 0; };
function tehran(ms) { const d = new Date(ms + TEHRAN_MIN * 60e3); return { ymd: d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(), min: d.getUTCHours() * 60 + d.getUTCMinutes(), dow: d.getUTCDay() }; }
// a TSETMC shareholder row in our shape (fields as pytse-client reads them: shareHolderName, cIsin, numberOfShares, perOfShares, change, changeAmount, dEven)
function holderRow(r) {
  if (!r || typeof r !== 'object' || !r.shareHolderName || !r.cIsin) return null;
  return { name: String(r.shareHolderName), cIsin: String(r.cIsin).trim(), shares: num(r.numberOfShares), pct: num(r.perOfShares), change: num(r.change), delta: num(r.changeAmount), dEven: num(r.dEven) };
}
// the first array in a TSETMC answer under one of the known keys (the changes endpoint's key is not confirmed from here)
function rowsOf(j, keys) {
  if (!j || typeof j !== 'object') return [];
  for (const k of keys) if (Array.isArray(j[k])) return j[k];
  for (const k of Object.keys(j)) if (Array.isArray(j[k]) && j[k].length && j[k][0] && j[k][0].shareHolderName != null) return j[k];
  return [];
}
/* compare one holder's visible holdings: prev and now are {cIsin: {s, n, shares, pct}}; readOk(cIsin) says whether the company's
 * list was actually read this time (an unread list is never taken as "sold"). Returns events without id or time. */
// TSETMC gives the percentage with three decimals; a smaller move is rounding
const PCT_EPS = 0.0005;
/* one holding before and after: 'add' (buy: higher % and more shares), 'cut' (sale: lower % and fewer shares), or null when
 * nothing was traded (same numbers, or a capital increase / share-count change that moved only one of the two) */
function classify(a, b) {
  const dp = b.pct - a.pct, ds = b.shares - a.shares;
  if (dp > PCT_EPS && ds > 0) return 'add';
  if (dp < -PCT_EPS && ds < 0) return 'cut';
  return null;
}
function diff(prev, now, readOk) {
  const ev = [];
  for (const c of Object.keys(now)) {
    const a = prev[c], b = now[c];
    if (!a) { ev.push({ kind: 'new', cIsin: c, s: b.s, n: b.n, shares: b.shares, prev: 0, pct: b.pct, pctPrev: 0 }); continue; }
    const k = classify(a, b);
    if (k) ev.push({ kind: k, cIsin: c, s: b.s, n: b.n, shares: b.shares, prev: a.shares, pct: b.pct, pctPrev: a.pct });
  }
  for (const c of Object.keys(prev)) if (!now[c] && readOk(c)) { const a = prev[c]; ev.push({ kind: 'exit', cIsin: c, s: a.s, n: a.n, shares: 0, prev: a.shares, pct: 0, pctPrev: a.pct }); }
  return ev;
}
const evId = (t, e) => t + ':' + e.cIsin + ':' + e.kind + ':' + e.shares;
/* the monthly-report rows of a fund site's «صورت‌های مالی» page: one row per report with a download link; we keep the ones
 * whose title names the portfolio («پرتفوی» or «پورتفوی»). The page is the fund platform's own; read tolerantly. */
function parseReports(html, site) {
  const out = [], seen = new Set();
  for (const part of String(html || '').split(/<tr(?=[\s>])/i).slice(1)) {
    const chunk = part.slice(part.indexOf('>') + 1);          // the rest of the <tr ...> tag itself is not text (2026-12-29: «class="cssGridItem">» in a title)
    const id = /attachmentId=(\d+)/i.exec(chunk); if (!id || seen.has(id[1])) continue;
    const text = chunk.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    if (!/پرتفوی|پورتفوی|پرتفوي|پورتفوي/.test(text)) continue;
    const dl = /(\d{4}|[۰-۹]{4})\/(\d{2}|[۰-۹]{2})\/(\d{2}|[۰-۹]{2})/.exec(text);
    // the period's end stays in the title («منتهی به ۱۴۰۵/۰۹/۳۰»); the other dates are the page's own columns
    const title = cleanTitle(text.replace(/دانلود/g, '').replace(/(?<!منتهی به\s?)(\d{4}|[۰-۹]{4})\/(\d{2}|[۰-۹]{2})\/(\d{2}|[۰-۹]{2})/g, ''));
    seen.add(id[1]); out.push({ id: id[1], title, date: dl ? norm(dl[0]) : null, url: site + '/Download/DownloadPDFByAttachmentId?attachmentId=' + id[1] });
  }
  return out;
}
// a title as read before 2026-12-29 may still start with the row tag's attributes
function cleanTitle(t) { return String(t || '').replace(/^\s*(?:[a-z-]+="[^"]*"\s*)*>?\s*/i, '').replace(/\s+/g, ' ').trim().slice(0, 160); }
function sortedRows(H) { return Object.keys(H || {}).map((c) => Object.assign({ cIsin: c }, H[c])).sort((a, b) => b.pct - a.pct || b.shares - a.shares); }

/* which names a target's holdings were read with, and the key they are kept by ('ins' since 2026-12-28: the company's TSETMC code).
 * A snapshot with another signature is dropped and read again as a baseline, so no false buys follow a change of either. */
function sigFor(t) { return JSON.stringify([t.all || [], t.not || [], 'ins']); }

/* ---------- the watcher ---------- */
function create(opt) {
  const fetchFn = opt.fetch;
  const now = opt.now || (() => Date.now());
  const log = opt.log || (() => {});
  const file = opt.file;
  const gap = opt.gap == null ? 1200 : opt.gap;
  const sleep = opt.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const seed = opt.seed || JSON.parse(fs.readFileSync(SEED, 'utf8'));
  const targets = seed.targets;
  const who = matcher(targets);
  // which names a target's holdings were read with: when the seed's match words change (2026-12-25: «موج» is cut to
  // «...موج فيروز» in TSETMC), that target's snapshot is dropped and the next full read starts it again as a baseline,
  // so holdings that were simply not recognised before are not reported as buys
  const sigOf = (t) => sigFor(t);
  let S = load();
  for (const t of targets) { const h = S.holdings[t.id]; if (h && h.sig !== sigOf(t)) delete S.holdings[t.id]; }
  let busy = false, timer = null, lastPub = 0;

  function blank() { return { v: 1, holdings: {}, isin: {}, cmap: {}, reports: {}, events: [], status: {} }; }
  function load() { try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); return tidy(Object.assign(blank(), j)); } catch (e) { return blank(); } }
  function tidy(X) {
    for (const k of Object.keys(X.reports || {})) { const r = X.reports[k]; if (r && r.latest && r.latest.title) r.latest.title = cleanTitle(r.latest.title); }
    for (const e of X.events || []) if (e.kind === 'report' && e.n) e.n = cleanTitle(e.n);
    if (X.status) delete X.status.deferred;              // the 26-hour step-aside of 2026-12-28 is gone
    return X;
  }
  /* another source's newer published file (the cloud run from BrsApi, or the phone): its holdings, events and reports are taken
   * over, so this copy continues from the same snapshot and publishes nothing older. Events new to this copy and seen in the last
   * 6 hours go to opt.onEvents too (the Altis app shows them as Windows notifications). Returns how many events were taken. */
  async function adopt() {
    if (!opt.remote) return 0;
    let R = null; try { R = await opt.remote(); } catch (e) { R = null; }
    const at = R && R.status && R.status.lastOk;
    if (!at || !(at > (S.status.lastOk || '')) || !(at > (S.adoptedAt || ''))) return 0;
    for (const t of targets) {
      const h = R.holdings && R.holdings[t.id]; if (!h || !Array.isArray(h.rows) || h.rows.some((r) => !/^\d{5,25}$/.test(String(r.cIsin)))) continue;
      const rows = {}; for (const r of h.rows) { rows[r.cIsin] = { s: r.s, n: r.n, shares: r.shares, pct: r.pct }; S.isin[r.cIsin] = Object.assign({ ins: r.cIsin }, S.isin[r.cIsin], { s: r.s, n: r.n || (S.isin[r.cIsin] || {}).n }); }
      S.holdings[t.id] = { asOf: h.asOf, at: h.at, rows, baseline: !!h.baseline, sig: sigOf(t) };
      const rp = R.reports && R.reports[t.id];
      if (rp && rp.id) { const m = S.reports[t.id] || { ids: [] }; if (!m.ids.includes(rp.id)) m.ids = m.ids.concat(rp.id).slice(-40); m.latest = rp; m.at = m.at || h.at; S.reports[t.id] = m; }
    }
    const have = new Set(S.events.map((e) => e.id)), fresh = (R.events || []).filter((e) => e && e.id && !have.has(e.id)).map((e) => (e.kind === 'report' && e.n ? Object.assign({}, e, { n: cleanTitle(e.n) }) : e));
    S.events = S.events.concat(fresh).sort((a, b) => String(a.seen).localeCompare(String(b.seen))).slice(-KEEP_EVENTS);
    S.adoptedAt = at; S.status.adopted = { at: new Date(now()).toISOString(), from: R.src || null, lastOk: at, events: fresh.length }; save();
    const recent = fresh.filter((e) => now() - Date.parse(e.seen) < 6 * 36e5);
    if (recent.length && opt.onEvents) { try { opt.onEvents(recent); } catch (e) { log('fundwatch: onEvents: ' + e.message); } }
    log('fundwatch: took over ' + (R.src || 'another source') + "'s file of " + at + ' (' + fresh.length + ' new events)');
    return fresh.length;
  }
  function save() { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + '.tmp', JSON.stringify(S)); fs.renameSync(file + '.tmp', file); } catch (e) { log('fundwatch: state not saved: ' + e.message); } }
  async function getJson(url, ms) {
    const r = await fetchFn(url, { headers: HDR, signal: AbortSignal.timeout(ms || 25000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  function addEvents(t, list, src, dEven) {
    let added = 0; const at = new Date(now()).toISOString(), have = new Set(S.events.map((e) => e.id));
    for (const e of list) { const id = evId(t, e); if (have.has(id)) continue; have.add(id); S.events.push(Object.assign({ id, t, src, dEven: dEven || e.dEven || null, seen: at }, e)); added++; }
    const cut = now() - KEEP_DAYS * 864e5;
    S.events = S.events.filter((e) => Date.parse(e.seen) >= cut).slice(-KEEP_EVENTS);
    // the Altis app shows each new change as a Windows notification; the baseline scan adds none, so it shows none
    if (added && opt.onEvents) { try { opt.onEvents(S.events.slice(-added)); } catch (e) { log('fundwatch: onEvents: ' + e.message); } }
    return added;
  }
  async function session() {
    try { const j = await getJson(TSE + 'MarketData/GetMarketOverview/1', 20000); const d = num(j && j.marketOverview && j.marketOverview.marketActivityDEven); return d > 19000000 ? d : null; } catch (e) { return null; }
  }

  /* full scan: every followed company's latest shareholder list; the targets' rows become the new snapshot.
   * watch scan (list given): only the companies where a holder is already listed; the rest of the snapshot is kept */
  async function scan(list) {
    const part = Array.isArray(list), key = part ? 'watch' : 'scan';
    const st = { at: new Date(now()).toISOString(), ok: 0, asked: 0, failed: 0, found: 0, err: null };
    let U;
    if (part) U = list;
    else {
      try { const j = await getJson(ALL_URL + '?t=' + now(), 60000); U = (j.r || []).map((r) => ({ ins: String(r[0]), s: String(r[1] || ''), n: String(r[2] || '') })).filter((u) => /^\d{5,25}$/.test(u.ins)); }
      catch (e) { st.err = 'فهرست نمادها خوانده نشد: ' + e.message; S.status.scan = st; save(); return st; }
      if (!U.length) { st.err = 'فهرست نمادها خالی بود'; S.status.scan = st; save(); return st; }
    }
    const dEven = await session();
    const now0 = {}, readIsin = new Set(); targets.forEach((t) => { now0[t.id] = {}; });
    // the progress of this read, for the app's status window (kept off the published file)
    const mark = () => { S.status.scanNow = { kind: key, done: st.asked, of: U.length, failed: st.failed, at: st.at }; save(); };
    mark();
    for (const u of U) {
      if (st.asked && st.asked % 25 === 0) mark();
      st.asked++;
      try {
        const j = await getJson(TSE + 'Shareholder/GetInstrumentShareHolderLast/' + u.ins);
        st.ok++;
        // holdings are kept by the company's TSETMC code (insCode): the Altis app, the phone and BrsApi (whose rows carry no ISIN) all
        // know it, so the three sources compare the same keys. A company read with no listed holder counts as read.
        const c = String(u.ins); readIsin.add(c); S.isin[c] = { ins: u.ins, s: u.s, n: u.n };
        for (const raw of rowsOf(j, ['shareHolder'])) {
          const r = holderRow(raw); if (!r) continue;
          if (/^IR/.test(r.cIsin)) S.cmap[r.cIsin] = c;
          const t = who(r.name); if (!t) continue;
          st.found++; const H = now0[t]; const old = H[c];
          // the same holder can be listed twice for one company (two codes): add them up
          H[c] = { s: u.s, n: u.n, shares: (old ? old.shares : 0) + r.shares, pct: Math.round(((old ? old.pct : 0) + r.pct) * 1000) / 1000 };
        }
      } catch (e) { st.failed++; }
      if (gap) await sleep(gap);
    }
    // a scan that missed more than a fifth of the names is kept as a status only: a half-read market must not look like sales
    delete S.status.scanNow;
    if (st.asked && st.failed / st.asked > 0.2) { st.err = 'بیش از یک پنجم نمادها خوانده نشد (' + st.failed + ' از ' + st.asked + ')'; S.status[key] = st; save(); return st; }
    let events = 0;
    for (const t of targets) {
      const prev = S.holdings[t.id];
      if (part && !(prev && prev.rows)) continue;                     // a watch scan never starts a snapshot
      if (prev && prev.rows) {
        events += addEvents(t.id, diff(prev.rows, now0[t.id], (c) => readIsin.has(c)), key, dEven);
        // a company whose list was not read this time keeps the holding it had
        for (const c of Object.keys(prev.rows)) if (!readIsin.has(c) && !now0[t.id][c]) now0[t.id][c] = prev.rows[c];
      }
      S.holdings[t.id] = { asOf: dEven || (prev && prev.asOf) || null, at: st.at, rows: now0[t.id], baseline: !prev, sig: sigOf(t) };
    }
    st.events = events; st.session = dEven; S.status[key] = st; S.status.lastOk = st.at; save();
    log('fundwatch: ' + key + ' ' + st.ok + '/' + st.asked + ' read, ' + st.found + ' holdings, ' + events + ' changes');
    return st;
  }
  /* the companies where any holder is listed now, for the watch scan */
  function watchList() {
    const seen = new Set(), L = [];
    for (const t of targets) { const h = S.holdings[t.id]; if (!h || !h.rows) continue;
      for (const c of Object.keys(h.rows)) { const m = S.isin[c]; if (m && m.ins && !seen.has(m.ins)) { seen.add(m.ins); L.push({ ins: m.ins, s: m.s, n: m.n }); } } }
    return L;
  }

  /* quick check: TSETMC's market-wide list of shareholder changes; a target's change that the snapshot does not have yet
   * becomes an event at once and updates the snapshot, so the evening scan does not report it twice */
  async function quick() {
    const st = { at: new Date(now()).toISOString(), rows: 0, found: 0, events: 0, err: null };
    try {
      const j = await getJson(TSE + 'Shareholder/GetShareHolderChanges/false', 40000);
      const rows = rowsOf(j, ['shareHoldersChanges', 'shareHolderChanges', 'shareShareholder', 'shareHolder']).map(holderRow).filter(Boolean);
      st.rows = rows.length;
      // the newest row of each holder and company (the list covers several days)
      const last = {};
      for (const r of rows) { const t = who(r.name); if (!t) continue; const k = t + '|' + r.cIsin; if (!last[k] || r.dEven >= last[k].r.dEven) last[k] = { t, r }; }
      for (const k of Object.keys(last)) {
        const { t, r } = last[k]; st.found++;
        const H = S.holdings[t]; if (!H || !H.rows) continue;            // before the first full scan there is nothing to compare with
        const c = S.cmap[r.cIsin]; if (!c) continue;                     // a company no full read has mapped to its TSETMC code yet
        r.cIsin = c;
        const was = H.rows[r.cIsin], map = S.isin[r.cIsin] || {};
        if (was && was.shares === r.shares && Math.abs(was.pct - r.pct) <= PCT_EPS) continue;
        if (!was && r.shares <= 0) continue;
        const kind = r.shares <= 0 ? 'exit' : !was ? 'new' : classify(was, r);
        const sym = map.s || (was && was.s) || null, nm = map.n || (was && was.n) || null;
        if (kind) st.events += addEvents(t, [{ kind, cIsin: r.cIsin, s: sym, n: nm, shares: Math.max(0, r.shares), prev: was ? was.shares : 0, pct: kind === 'exit' ? 0 : r.pct, pctPrev: was ? was.pct : 0 }], 'changes', r.dEven || null);
        // the snapshot follows also when nothing was traded (a capital increase), so the next comparison starts from here
        if (r.shares <= 0) delete H.rows[r.cIsin]; else H.rows[r.cIsin] = { s: sym || r.cIsin, n: nm || '', shares: r.shares, pct: r.pct };
      }
    } catch (e) { st.err = e.message; }
    S.status.quick = st; if (!st.err) S.status.lastOk = st.at; save();
    return st;
  }

  /* monthly reports on the funds' own sites: a report id not seen before is announced (the first read only learns the list) */
  async function reports() {
    const st = { at: new Date(now()).toISOString(), sites: 0, events: 0, err: [] };
    for (const t of targets) {
      if (!t.site) continue;
      try {
        const r = await fetchFn(t.site + '/Reports/FundFinancialStatements', { signal: AbortSignal.timeout(30000) });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const L = parseReports(await r.text(), t.site); st.sites++;
        const known = S.reports[t.id];
        if (known && known.ids) {
          const fresh = L.filter((x) => known.ids.indexOf(x.id) < 0);
          st.events += addEvents(t.id, fresh.map((x) => ({ kind: 'report', cIsin: 'r' + x.id, s: null, n: x.title, shares: 0, prev: 0, pct: 0, date: x.date, url: x.url })), 'site', null);
        }
        if (L.length) S.reports[t.id] = { ids: L.map((x) => x.id).slice(0, 80), latest: L[0], at: st.at };
      } catch (e) { st.err.push(t.label + ': ' + e.message); }
    }
    S.status.reports = st; save();
    return st;
  }

  /* what goes to hub/data/fundwatch.json: no token, no chat, only what the sources published */
  function snapshot() {
    const H = {};
    for (const t of targets) { const h = S.holdings[t.id]; H[t.id] = h ? { asOf: h.asOf, at: h.at, baseline: !!h.baseline, rows: sortedRows(h.rows) } : null; }
    const R = {}; for (const t of targets) { const r = S.reports[t.id]; if (r && r.latest) R[t.id] = r.latest; }
    return {
      v: 1, at: new Date(now()).toISOString(), by: opt.version || 'server', src: opt.source || 'server',
      note: 'خرید یعنی بالا رفتن درصد سهامداری با تعداد سهم بیشتر و فروش یعنی پایین آمدن آن با تعداد سهم کمتر؛ افزایش سرمایهٔ شرکت معامله حساب نمی‌شود. فهرست سهامداران TSETMC فقط دارندگان حدود یک درصد سهام هر شرکت و بیشتر را نشان می‌دهد و مدتی بعد از معامله به‌روز می‌شود، نه لحظهٔ خرید؛ خروج از فهرست یعنی فروش کامل یا رسیدن به زیر حدود یک درصد. فهرست کامل هر صندوق ماهی یک بار در گزارش ماهانهٔ خودش می‌آید.',
      targets: targets.map((t) => ({ id: t.id, label: t.label, title: t.title, site: t.site || null })),
      holdings: H, monthly: seed.monthly || {}, reports: R,
      events: S.events.slice(-150), status: Object.assign({}, S.status, { scanNow: undefined })
    };
  }
  async function publish(force) {
    if (!opt.publish) return false;
    const snap = snapshot(), body = JSON.stringify(snap, null, 1) + '\n';
    // what counts as a change: everything but the file's own time and the publishing notes
    const key = JSON.stringify(Object.assign({}, snap, { at: null, status: Object.assign({}, snap.status, { pubAt: null, pubErr: null }) }));
    if (!force && key === S.lastKey) return false;
    // the Altis app steps aside while the Iran server keeps the same file fresh (opt.defer answers why, or nothing)
    if (opt.defer) {
      let why = null; try { why = await opt.defer(); } catch (e) { why = null; }
      if (why) { S.status.deferred = { at: new Date(now()).toISOString(), why: String(why) }; save(); return false; }
      if (S.status.deferred) { delete S.status.deferred; save(); }
    }
    try { await opt.publish(OUT_PATH, body, 'data: fund watch (' + (opt.version || 'server') + ')'); S.lastKey = key; lastPub = now(); S.status.pubAt = new Date(lastPub).toISOString(); delete S.status.pubErr; save(); return true; }
    catch (e) { S.status.pubErr = e.message; save(); log('fundwatch: publish failed: ' + e.message); return false; }
  }

  /* the schedule, every 30 minutes: quick check and watch scan 08:30–23:30 Tehran; full scan once per trading day after 17:00
   * (Saturday to Wednesday); the fund sites every 3 hours; publish when something changed, and at least every 6 hours */
  async function tick() {
    if (busy) return; busy = true;
    try {
      await adopt();
      const T = tehran(now()), work = T.dow !== 4 && T.dow !== 5;
      const sc = S.status.scan, scannedToday = sc && !sc.err && tehran(Date.parse(sc.at)).ymd === T.ymd;
      // a full scan once per trading day after 17:00; also at once when there is no snapshot yet, and (opt.catchUp hours)
      // when the last good full scan is older than that, since the Altis app is not always open at 17:00
      const never = targets.some((t) => !(S.holdings[t.id] && S.holdings[t.id].rows));
      const stale = opt.catchUp && (!sc || sc.err || now() - Date.parse(sc.at) >= opt.catchUp * 36e5);
      const full = (work && T.min >= 17 * 60 && !scannedToday) || never || !!stale;
      if (T.min >= 510 && T.min <= 1410) { await quick(); if (!full) { const L = watchList(); if (L.length) await scan(L); } }
      if (full) await scan();
      const rp = S.status.reports; if (!rp || now() - Date.parse(rp.at) >= 3 * 36e5) await reports();
      await publish(now() - lastPub >= 6 * 36e5);
    } catch (e) { log('fundwatch: ' + e.message); } finally { busy = false; }
  }
  function start() { if (timer) return; setTimeout(tick, 120e3); timer = setInterval(tick, 30 * 6e4); }
  function stop() { clearInterval(timer); timer = null; }
  async function once() { await quick(); await reports(); await scan(); await publish(true); return snapshot(); }
  /* «check now» from the Altis menu: the quick check, then the watched companies (or a full scan if there is no snapshot yet) */
  async function check() {
    if (busy) return { busy: true }; busy = true;
    try {
      await adopt();
      await quick();
      const L = watchList(); const st = L.length ? await scan(L) : await scan();
      await reports(); const pub = await publish(false);
      return { scan: st, published: pub, deferred: S.status.deferred || null };
    } finally { busy = false; }
  }
  return { start, stop, tick, scan, quick, reports, publish, adopt, snapshot, once, check, watchList, state: () => S, busy: () => busy };
}

module.exports = { sigFor, cleanTitle, create, norm, matcher, holderRow, rowsOf, classify, diff, evId, parseReports, tehran, OUT_PATH, SITE_HOSTS };
