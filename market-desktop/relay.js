/* Altis data relay: this computer reads the market from Iran and sends it to the cloud engine.
 *
 * Why (Amir, 2026-12-17: «باید همه داده ها به روز باشد»): since 2026-12-16 19:44 UTC TSETMC and TGJU do not answer GitHub's
 * runners, so the cloud engine (market-engine.yml) cannot add new sessions. TSETMC and TGJU do answer a computer in Iran.
 * This module, in the app's main process, does what the cloud's own fetch does (scripts/market/engine/desk/fetch-recent.mjs and
 * ref.mjs), on this computer:
 *   - TSETMC: the latest session date (market overview), then the last daily rows of every name the engine follows, and the
 *     total index history;
 *   - TGJU: the gold, coin and currency series the engine's reference file uses;
 * keeps the result in the app's folder (relay/), and sends it when GitHub can be reached (store and forward) as one file in the
 * release "altis-relay" of amir6990/Signal. The cloud engine uses that file only when its own TSETMC read fails, and every check
 * of the cloud job (coverage, session date, unchanged history) still applies to it.
 *
 * Since 2026-12-26 the session's prices are sent first by a quick read (quick(), a minute after 13:00) and the engine starts on them; the
 * full read of every name's daily list, which took 40 minutes and held the list back on 1405/10/05, follows as the cross-check and brings
 * what the quick one lacks. The engine takes a quick file only when it continues its last session, and all its checks apply.
 *
 * It does nothing until the user saves a GitHub token from the menu. The token is kept encrypted by the operating system
 * (Electron safeStorage); without that encryption it is not kept at all. It is sent only to api.github.com and uploads.github.com,
 * never written to a log, a file in plain text or the page. */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const OptHist = require('./opthist.js');
// the quick read (about a dozen requests, under a minute), the same code the phone uses; vendor/ holds exact copies of market/*.js (tests/relay.test.js)
const Phone = require('./vendor/phonecore.js');
const J = require('./vendor/jcal.js');
const Chain = require('./vendor/chain.js');

const REPO = 'amir6990/Signal';
const TAG = 'altis-relay';
const BRANCH = 'claude/iran-stock-signals-excel-guqwon';
const TSE = 'https://cdn.tsetmc.com/api/';
const TGJU = ['https://api.tgju.org/v1/market/indicator/summary-table-data/', 'https://api.accessban.com/v1/market/indicator/summary-table-data/'];
const CODES_URL = 'https://github.com/' + REPO + '/releases/download/market-state/codes.json';
const ALL_URL = 'https://amir6990.github.io/Signal/market/data/all.json';
// the series ref.mjs reads (gold18 = geram18, usd = price_dollar_rl, then EXTRA.gold and EXTRA.fx)
const TGJU_KEYS = ['geram18', 'price_dollar_rl', 'ons', 'geram24', 'mesghal', 'sekee', 'sekeb', 'nim', 'rob', 'gerami', 'silver_999', 'crypto-tether-irr', 'price_eur', 'price_aed'];
const K = ['date', 'open', 'high', 'low', 'close', 'last', 'yclose', 'vol', 'val', 'trades'];
// TSETMC option market watch, trimmed to the fields scripts/market/optfeat.mjs reads (parseRows): one array per strike row
const OPT_K = ['uaInsCode', 'pDrCotVal_UA', 'pClosing_UA', 'lval30_UA', 'strikePrice', 'endDate', 'remainedDay', 'contractSize'].concat(['_C', '_P'].reduce(function (a, s) { return a.concat(['insCode', 'lVal18AFC', 'pDrCotVal', 'pClosing', 'zTotTran', 'qTotCap', 'oP', 'yesterdayOP', 'pMeDem', 'qTitMeDem', 'pMeOf', 'qTitMeOf'].map(function (f) { return f + s; })); }, []));
function trimOpt(j) { return ((j && j.instrumentOptMarketWatch) || []).filter(function (x) { return x && x.uaInsCode && x.strikePrice > 0; }).map(function (x) { return OPT_K.map(function (f) { var v = x[f]; return v == null ? null : v; }); }); }
// old.tsetmc.com: the older TSETMC site, read only by opthist.js as a second source of past option prices
const READ_HOSTS = new Set(['cdn.tsetmc.com', 'old.tsetmc.com', 'api.tgju.org', 'api.accessban.com', 'github.com', 'amir6990.github.io']);
const TOKEN_HOSTS = new Set(['api.github.com', 'uploads.github.com']);
// the only files the app (and the Iran server) writes into the repository: what it read from Codal, and the fund watch
// (market-desktop/fundwatch.js, on the Iran server or in Altis), for the web and iPhone platform and the Telegram bot
const PUT_PATHS = new Set(['hub/data/codal.json', 'hub/data/codal-status.json', 'hub/data/fundwatch.json']);
// the market read the cloud builds the Altis home page from (scripts/market/live.mjs fromRaw) and today's rows from
// (scripts/market/engine/desk/relay-in.mjs watchRows): the same TSETMC requests as live.mjs, answers kept as they came
const MW = 'ClosingPrice/GetMarketWatch?market=0&paperTypes[0]=1&paperTypes[1]=2&paperTypes[2]=3&paperTypes[3]=4&paperTypes[4]=5&paperTypes[5]=6&paperTypes[6]=7&paperTypes[7]=8&paperTypes[8]=9&showTraded=false&withBestLimits=true&hEven=0&RefID=0';
const DAYIDX = ['32097828799138957', '67130298613737946', '43685683301327984', '46342955726788357', '10523825119011581'];
const HDR_TSE = { Accept: 'application/json', Referer: 'https://www.tsetmc.com/' };
const HDR_TGJU = { Accept: 'application/json', Referer: 'https://www.tgju.org/' };
const TEHRAN_MIN = 210;           // Tehran is UTC+03:30 all year
const CLOSED = 13 * 60;           // after 13:00 Tehran today's session has its closing rows (check.py uses the same minute)

const n = (v) => { v = Number(v); return Number.isFinite(v) ? v : 0; };
const strip = (v) => String(v == null ? '' : v).replace(/<[^>]*>/g, '').trim();
function tehran(ms) { const d = new Date(ms + TEHRAN_MIN * 60e3); return { ymd: d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(), min: d.getUTCHours() * 60 + d.getUTCMinutes() }; }

// TSETMC daily list → rows in fetch-recent.mjs's order, oldest first, only rows with a close and a high
function parseDaily(j) {
  return ((j && j.closingPriceDaily) || []).map((d) => [n(d.dEven), n(d.priceFirst), n(d.priceMax), n(d.priceMin), n(d.pClosing), n(d.pDrCotVal), n(d.priceYesterday), n(d.qTotTran5J), n(d.qTotCap), n(d.zTotTran)])
    .filter((x) => x[0] > 19000000 && x[4] > 0 && x[2] > 0).sort((a, b) => a[0] - b[0]);
}
function parseIndex(j) {
  const m = new Map();
  for (const r of (j && j.indexB2) || []) { const d = Number(r.dEven), c = Number(r.xNivInuClMresIbs); if (d > 19000000 && c > 0) m.set(d, c); }
  return [...m.entries()].sort((a, b) => a[0] - b[0]);
}
// TGJU rows: [open, low, high, close, change, pct, jalali date, gregorian date] (same reading as ref.mjs parseTgju)
function parseTgju(j) {
  const m = new Map();
  for (const row of (j && j.data) || []) {
    if (!Array.isArray(row) || row.length < 8) continue;
    const g = /^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})$/.exec(strip(row[7])); if (!g || +g[1] < 1900) continue;
    const c = parseFloat(strip(row[3]).replace(/,/g, '')); if (c > 0) m.set(+g[1] * 10000 + +g[2] * 100 + +g[3], c);
  }
  return [...m.entries()].sort((a, b) => a[0] - b[0]);
}
const validCode = (c) => /^\d{5,25}$/.test(String(c));
// whole days from one yyyymmdd date to another
function daysBetween(a, b) {
  const d = (x) => Date.UTC(Math.floor(x / 10000), Math.floor(x / 100) % 100 - 1, x % 100);
  return Math.round((d(Number(b)) - d(Number(a))) / 864e5);
}
/* how many daily rows to ask for each name. The cloud engine already holds every session up to `last` (codes.json, written by
 * market-engine.yml), so only the sessions after it are new. Calendar days are never fewer than sessions, and 5 more rows
 * overlap what the engine holds, so its check that the stored history did not change still has rows to compare.
 * Without `last` (codes.json not read) the full 60 are asked, as before. */
function depthFor(last, session) {
  if (!(Number(last) > 19000000) || !(Number(session) > 19000000)) return 60;
  return Math.max(10, Math.min(60, daysBetween(last, session) + 5));
}

/* create({fetch, dir, version, safe, now, gap, workers, log, onChange}) → {start, stop, cycle, readNow, sendNow, setToken, clearToken, hasToken, status}
 * fetch(url, {method, headers, body, signal}) → a WHATWG Response (Electron net.fetch in the app, a fake in the tests)
 * safe = {available(), encrypt(string) → Buffer, decrypt(Buffer) → string} (Electron safeStorage) */
function create(opt) {
  const fetchFn = opt.fetch, dir = opt.dir, safe = opt.safe;
  const now = opt.now || (() => Date.now());
  const GAP = opt.gap == null ? 400 : opt.gap;
  const log = opt.log || (() => {});
  const onChange = opt.onChange || (() => {});
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const TFILE = path.join(dir, 'token.bin'), SFILE = path.join(dir, 'status.json'), PFILE = path.join(dir, 'part.json');
  let S = {}; try { S = JSON.parse(fs.readFileSync(SFILE, 'utf8')) || {}; } catch (e) { S = {}; }
  let busy = null, timer = null, qbusy = null, qtimer = null;
  // what is being read right now, for the progress window and the taskbar: { market: {...}, back: {...} } (in memory only)
  const P = {};
  function prog(job, x) {
    P[job] = Object.assign(P[job] || {}, x, { t: now() });
    try { (opt.onProgress || (() => {}))(JSON.parse(JSON.stringify(P))); } catch (e) { /* the window is optional */ }
  }
  function save() { try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(SFILE + '.tmp', JSON.stringify(S)); fs.renameSync(SFILE + '.tmp', SFILE); } catch (e) { /* read-only profile */ } onChange(); }

  async function fetchAs(url, headers, ms, tries, kind) {
    const u = new URL(url); if (u.protocol !== 'https:' || !READ_HOSTS.has(u.hostname)) throw new Error('نشانی مجاز نیست: ' + u.hostname);
    let err;
    for (let i = 0; i < (tries || 1); i++) {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms || 30e3);
      try { const r = await fetchFn(url, { headers: headers || {}, signal: ac.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return kind === 'text' ? await r.text() : await r.json(); }
      catch (e) { err = e; if (i + 1 < (tries || 1)) await sleep(2000 * (i + 1)); }
      finally { clearTimeout(t); }
    }
    throw err;
  }
  const get = (url, headers, ms, tries) => fetchAs(url, headers, ms, tries, 'json');
  const getText = (url, headers, ms, tries) => fetchAs(url, headers, ms, tries, 'text');
  // past option prices for the historical test (opthist.js); it reads only after the market read and the send of each cycle
  const hist = OptHist.create({ get, getText, dir, now, gap: GAP, workers: opt.workers, maxMs: opt.histMs, log, onProgress: (x) => prog('back', x) });

  // ---- the token ----
  // GitHub refused the saved token (expired, revoked or without the permission): the app is told at once (opt.onAuthFail),
  // so the user sees it the same day instead of finding days later that nothing was sent
  function authFail(status) {
    const why = status === 401 ? 'GitHub توکن ثبت‌شده را نپذیرفت (HTTP 401): احتمالاً تاریخ اعتبارش تمام شده یا پاک شده است. یک توکن تازه بسازید و از منو ثبت کنید.'
      : 'GitHub به این توکن اجازه نداد (HTTP 403). توکن باید دسترسی «Contents: Read and write» به مخزن داشته باشد.';
    S.authErr = { at: new Date(now()).toISOString(), status, why }; save();
    if (opt.onAuthFail) { try { opt.onAuthFail(why, status); } catch (e) { /* the notice is best effort */ } }
    const e = new Error(why); e.auth = status; return e;
  }
  function hasToken() { return fs.existsSync(TFILE); }
  function token() { try { return safe.decrypt(fs.readFileSync(TFILE)); } catch (e) { return null; } }
  async function gh(method, url, body, headers) {
    const u = new URL(url); if (u.protocol !== 'https:' || !TOKEN_HOSTS.has(u.hostname)) throw new Error('نشانی مجاز نیست: ' + u.hostname);
    const tk = token(); if (!tk) throw new Error('توکن GitHub ثبت نشده است');
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 120e3);
    try {
      return await fetchFn(url, { method, body, signal: ac.signal, headers: Object.assign({ Authorization: 'Bearer ' + tk, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, headers || {}) });
    } finally { clearTimeout(t); }
  }
  // checks the token can read the relay release before keeping it; nothing is kept if the check fails
  async function setToken(tk) {
    tk = String(tk || '').trim();
    if (!/^(github_pat_[A-Za-z0-9_]{20,}|ghp_[A-Za-z0-9]{30,})$/.test(tk)) throw new Error('این متن شبیه توکن GitHub نیست (باید با github_pat_ شروع شود).');
    if (!safe || !safe.available()) throw new Error('رمزگذاری ویندوز در دسترس نیست، پس توکن ذخیره نمی‌شود.');
    const r = await fetchFn('https://api.github.com/repos/' + REPO, { headers: { Authorization: 'Bearer ' + tk, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } });
    if (r.status === 401) throw new Error('GitHub این توکن را نپذیرفت (۴۰۱).');
    if (r.status === 404) throw new Error('این توکن به مخزن ' + REPO + ' دسترسی ندارد.');
    if (!r.ok) throw new Error('GitHub جواب نداد: HTTP ' + r.status);
    fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(TFILE, safe.encrypt(tk));
    S.tokenAt = new Date(now()).toISOString(); S.authErr = null; save();
    return true;
  }
  function clearToken() { try { fs.unlinkSync(TFILE); } catch (e) { /* none */ } S.tokenAt = null; save(); }

  // ---- what to read ----
  async function codes() {
    const out = new Set(); let from = [], last = null;
    try { const j = await get(CODES_URL, {}, 60e3, 2); for (const c of j.codes || []) if (validCode(c)) out.add(String(c)); if (out.size) { from.push('market-state'); last = Number(j.last) > 19000000 ? Number(j.last) : null; } } catch (e) { log('codes.json: ' + e.message); }
    try {
      const j = await get(ALL_URL, {}, 60e3, 2), ki = (j.k || []).indexOf('ins');
      if (ki >= 0) { const b = out.size; for (const r of j.r || []) if (validCode(r[ki])) out.add(String(r[ki])); if (out.size > b) from.push('all.json'); }
    } catch (e) { log('all.json: ' + e.message); }
    const cache = path.join(dir, 'codes.json');
    if (out.size) { try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(cache, JSON.stringify([...out])); } catch (e) { /* */ } return { codes: [...out], from: from.join('+'), last }; }
    try { return { codes: JSON.parse(fs.readFileSync(cache, 'utf8')), from: 'cache', last: null }; } catch (e) { throw new Error('فهرست نمادها دریافت نشد'); }
  }

  // ---- the quick read of a closed session, sent before the full one ----
  // the gold and currency series the desk's basket uses go with it (ref.mjs reads them); at most 25 seconds, and the file goes without them if TGJU is slow
  async function series(B) {
    const end = now() + 25e3, Q = TGJU_KEYS.slice();
    const work = async () => { while (Q.length && now() < end) { const k = Q.shift(); try { const rows = parseTgju(await get(TGJU[0] + encodeURIComponent(k) + '?lang=fa&order_dir=desc&start=0&length=60', HDR_TGJU, 12e3, 1)); if (rows.length) B.tgju[k] = rows; } catch (e) { /* the full read asks again */ } } };
    await Promise.all([work(), work(), work(), work()]);
  }
  const tseFetch = (url, o) => {
    const h = new URL(url).hostname; if (!READ_HOSTS.has(h) && !TOKEN_HOSTS.has(h)) return Promise.reject(new Error('نشانی مجاز نیست: ' + h));
    return fetchFn(url, h === 'cdn.tsetmc.com' ? Object.assign({}, o, { headers: Object.assign({}, HDR_TSE, (o && o.headers) || {}) }) : o);
  };
  // the session whose list should exist by now and that this computer has not sent; null when nothing is owed (then nothing is asked)
  const haveSent = () => Math.max((S.quick && S.quick.session) || 0, (S.sent && S.sent.session) || 0);
  function owed() { const y = J.toG(Chain.due({ now: now(), closed: S.closed || [] })); return haveSent() >= y ? null : y; }
  const markClosed = (y) => { S.closed = [...new Set((S.closed || []).concat([y]))].sort().slice(-20); };
  function quick() {
    if (qbusy) return qbusy; if (opt.quick === false || !hasToken() || !owed()) return Promise.resolve(null);
    const t = tehran(now());
    qbusy = (async () => {
      prog('quick', { step: 'quick', startedAt: now(), why: null });
      const r = await Phone.session({ fetch: tseFetch, token: token(), now, app: opt.version || 'altis', last: haveSent() || null, told: (S.closed || []).includes(t.ymd) ? t.ymd : null, extra: series, ms: 30e3,
        gzip: async (x) => new Uint8Array(zlib.gzipSync(x)) });
      const at = new Date(now()).toISOString(); if (r.holiday) markClosed(r.holiday);
      if (r.code === 'sent') { S.quick = { session: r.session, at, file: r.name, engineStarted: r.engineStarted, engineLast: r.engineLast }; S.quickErr = null; S.authErr = null; S.quickFails = 0; }
      else if (r.code === 'dup' || r.code === 'open') { S.quickErr = null; S.quickFails = 0; }
      else if (r.code === 'notrade') { S.quickErr = null; if (r.closedDay) markClosed(r.closedDay); }
      else { S.quickErr = { at, code: r.code, why: r.text }; S.quickFails = (S.quickFails || 0) + 1; if (r.code === 'github' && /۴۰۱|HTTP 401/.test(r.text)) authFail(401); }
      prog('quick', { step: r.code === 'sent' ? 'sent' : 'idle', code: r.code, finishedAt: now() }); save();
      if (opt.onQuick) { try { opt.onQuick({ code: r.code, session: r.session || null, why: r.text, fails: S.quickFails || 0 }); } catch (e) { /* the notice is best effort */ } }
      return r;
    })().catch((e) => { S.quickErr = { at: new Date(now()).toISOString(), code: 'error', why: String(e && e.message || e).slice(0, 200) }; save(); return null; }).finally(() => { qbusy = null; });
    return qbusy;
  }
  /* when to look next: one minute after the close; every 3 minutes until the session is sent, every 10 after 15:00; otherwise every half hour */
  function nextQuick() {
    const t = tehran(now()), y = owed(), today = J.trading(J.gd(t.ymd)) && !(S.closed || []).includes(t.ymd);
    if (y === t.ymd) return (t.min < 15 * 60 ? 3 : 10) * 60e3;
    if (today && t.min <= CLOSED) return Math.min(30 * 60e3, (CLOSED + 1 - t.min) * 60e3);
    return 30 * 60e3;
  }

  // ---- one full read on this computer ----
  async function readMarket() {
    const ov = await get(TSE + 'MarketData/GetMarketOverview/1', HDR_TSE, 30e3, 3);
    const session = n(ov && ov.marketOverview && ov.marketOverview.marketActivityDEven) || 0;
    if (!session) throw new Error('TSETMC تاریخ آخرین جلسه را نداد');
    const tn = tehran(now());
    const skip = (why) => { prog('market', { step: 'skipped', why, session, finishedAt: now() }); return { skipped: why, session }; };
    if (session === tn.ymd && tn.min < CLOSED) return skip('جلسهٔ امروز هنوز بسته نشده است (بعد از ساعت ۱۳ خوانده می‌شود)');
    const prev = S.read || {};
    // a read by a version without the option watch (no options count), or without the market read (no `live`), is read again,
    // so the options, the home page and the session's own rows reach the cloud the same day
    if (prev.session === session && prev.complete && prev.options != null && prev.live) return skip('جلسهٔ ' + session + ' قبلاً کامل خوانده شده است');
    const { codes: list, from, last } = await codes();
    const depth = depthFor(last, session);
    // names an earlier read of this same session already got (part.json) are kept and not read again: a read that was cut
    // short, or that missed some names, goes on with the names still missing
    let part = null; try { part = JSON.parse(fs.readFileSync(PFILE, 'utf8')); } catch (e) { part = null; }
    const px = (part && part.session === session && part.px && typeof part.px === 'object') ? part.px : {}, fail = {};
    const todo = list.filter((c) => !px[c]), kept = list.length - todo.length;
    const savePart = () => { try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(PFILE + '.tmp', JSON.stringify({ session, px })); fs.renameSync(PFILE + '.tmp', PFILE); } catch (e) { /* read-only profile */ } };
    prog('market', { step: 'names', session, of: list.length, kept, done: kept, failed: 0, depth, panelLast: last, startedAt: now(), finishedAt: null, result: null });
    let i = 0, read = 0;
    const work = async () => {
      while (i < todo.length) {
        const c = todo[i++];
        try { const r = parseDaily(await get(TSE + 'ClosingPrice/GetClosingPriceDailyList/' + c + '/' + depth, HDR_TSE, 30e3, 3)); if (r.length) px[c] = r; }
        catch (e) { fail[c] = String(e && e.message || e).slice(0, 100); }
        read++; prog('market', { done: kept + read, failed: Object.keys(fail).length });
        if (read % 50 === 0) savePart();
        if (GAP) await sleep(GAP);
      }
    };
    await Promise.all(Array.from({ length: opt.workers || 2 }, work));
    savePart();
    prog('market', { step: 'index' });
    let index = [], indexErr = null;
    try { index = parseIndex(await get(TSE + 'Index/GetIndexB2History/32097828799138957', HDR_TSE, 60e3, 3)); } catch (e) { indexErr = String(e.message || e); }
    const tgju = {}, tgjuErr = {};
    prog('market', { step: 'ref' });
    for (const k of TGJU_KEYS) {
      let rows = [];
      for (const base of TGJU) { try { rows = parseTgju(await get(base + encodeURIComponent(k) + '?lang=fa&order_dir=desc&start=0&length=400', HDR_TGJU, 40e3, 1)); if (rows.length) break; } catch (e) { tgjuErr[k] = String(e.message || e).slice(0, 100); } }
      if (rows.length) { tgju[k] = rows; delete tgjuErr[k]; }
    }
    // the option market watch and the closes of underlyings the read above did not cover (for the option record)
    prog('market', { step: 'options' });
    const optRead = { k: OPT_K, rows: [], ua: {}, err: null };
    try { optRead.rows = trimOpt(await get(TSE + 'Instrument/GetInstrumentOptionMarketWatch/0', HDR_TSE, 60e3, 2)); } catch (e) { optRead.err = String(e.message || e).slice(0, 100); }
    const ui = OPT_K.indexOf('uaInsCode');
    for (const u of [...new Set(optRead.rows.map((r) => String(r[ui])))].filter((u) => validCode(u) && !px[u])) {
      try { const r = parseDaily(await get(TSE + 'ClosingPrice/GetClosingPriceDailyList/' + u + '/60', HDR_TSE, 30e3, 2)); if (r.length) optRead.ua[u] = r.map((y) => [y[0], y[4]]); } catch (e) { /* the record skips it */ }
      if (GAP) await sleep(GAP);
    }
    // the market read (live.mjs): overview, indices, market watch, client types and the five index lines of the day
    prog('market', { step: 'watch' });
    let live = null, liveErr = null;
    try {
      const o2 = await get(TSE + 'MarketData/GetMarketOverview/2', HDR_TSE, 30e3, 3);
      const i1 = await get(TSE + 'Index/GetIndexB1LastAll/All/1', HDR_TSE, 30e3, 3), i2 = await get(TSE + 'Index/GetIndexB1LastAll/All/2', HDR_TSE, 30e3, 3);
      const mw = await get(TSE + MW, HDR_TSE, 90e3, 3);
      let ct = null; try { ct = await get(TSE + 'ClientType/GetClientTypeAll', HDR_TSE, 60e3, 2); } catch (e) { /* optional */ }
      const day = {}; for (const id of DAYIDX) { try { day[id] = await get(TSE + 'Index/GetIndexB1LastDay/' + id, HDR_TSE, 30e3, 2); } catch (e) { /* optional */ } }
      live = { at: new Date(now()).toISOString(), o1: ov, o2, i1, i2, mw, ct, day };
    } catch (e) { liveErr = String(e && e.message || e).slice(0, 100); }
    const okN = list.filter((c) => px[c]).length, atLast = list.filter((c) => px[c] && px[c][px[c].length - 1][0] === session).length;
    const b = { v: 1, by: 'altis', app: opt.version || null, at: new Date(now()).toISOString(), session, codesFrom: from, asked: list.length, ok: okN, failed: Object.keys(fail).length, atSession: atLast, depth, kept, k: K, px, fail, index, indexErr, tgju, tgjuErr, opt: optRead, live, liveErr };
    const name = 'relay-' + session + '-' + new Date(now()).toISOString().replace(/[-:]/g, '').slice(0, 15) + '.json.gz';
    fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), zlib.gzipSync(JSON.stringify(b)));
    for (const f of fs.readdirSync(dir).filter((f) => /^relay-\d{8}-.*\.json\.gz$/.test(f)).sort().slice(0, -10)) { try { fs.unlinkSync(path.join(dir, f)); } catch (e) { /* */ } }
    S.read = { at: b.at, session, asked: b.asked, ok: b.ok, failed: b.failed, atSession: atLast, file: name, complete: b.failed <= b.asked * 0.02 && b.ok > 0, index: index.length ? index[index.length - 1][0] : null, tgju: Object.keys(tgju).length, options: optRead.rows.length, live: !!live, liveErr, depth, kept, panelLast: last };
    prog('market', { step: 'read', finishedAt: now() });
    if (optRead.rows.length) { try { fs.writeFileSync(path.join(dir, 'optwatch.json'), JSON.stringify({ session, rows: optRead.rows })); } catch (e) { /* */ } }
    S.pending = name; save();
    return { read: S.read };
  }

  // ---- send the newest file to the release; older relay files there are removed after the new one is up ----
  // upload one file to the release, then remove the older files of the same kind there (the cloud reads the newest name)
  async function upload(name, kind) {
    const file = path.join(dir, name);
    let r = await gh('GET', 'https://api.github.com/repos/' + REPO + '/releases/tags/' + TAG);
    if (r.status === 404) throw new Error('انتشار altis-relay هنوز ساخته نشده است؛ موتور ابری در اجرای بعدی آن را می‌سازد.');
    if (r.status === 401 || r.status === 403) throw authFail(r.status);
    if (!r.ok) throw new Error('GitHub جواب نداد: HTTP ' + r.status);
    const rel = await r.json();
    r = await gh('POST', 'https://uploads.github.com/repos/' + REPO + '/releases/' + rel.id + '/assets?name=' + encodeURIComponent(name), fs.readFileSync(file), { 'Content-Type': 'application/gzip' });
    if (!r.ok) throw new Error('فرستادن فایل انجام نشد: HTTP ' + r.status);
    const up = await r.json(), re = new RegExp('^' + kind + '-.*\\.json\\.gz$');
    for (const a of rel.assets || []) if (re.test(a.name) && a.id !== up.id) { try { await gh('DELETE', 'https://api.github.com/repos/' + REPO + '/releases/assets/' + a.id); } catch (e) { /* */ } }
    return up;
  }
  async function dispatch(wf, inputs) {
    try { const d = await gh('POST', 'https://api.github.com/repos/' + REPO + '/actions/workflows/' + wf + '/dispatches', JSON.stringify(inputs ? { ref: BRANCH, inputs } : { ref: BRANCH }), { 'Content-Type': 'application/json' }); return d.status === 204; } catch (e) { return false; }
  }
  async function send() {
    if (!S.pending) return { skipped: 'چیزی برای فرستادن نیست' };
    const file = path.join(dir, S.pending); if (!fs.existsSync(file)) { S.pending = null; save(); return { skipped: 'فایل پیدا نشد' }; }
    prog('market', { step: 'send' });
    await upload(S.pending, 'relay');
    // ask the cloud engine to run now; a token without the Actions permission only means the next scheduled run picks it up
    const started = await dispatch('market-engine.yml', { via: 'altis-relay' });
    S.sent = { at: new Date(now()).toISOString(), asset: S.pending, session: S.read && S.read.session, engineStarted: started };
    S.pending = null; S.sendErr = null; S.authErr = null; save();
    prog('market', { step: 'sent', finishedAt: now() });
    return { sent: S.sent };
  }

  // ---- past option prices: read a part each cycle (resumable); when the read is complete, send it and start the cloud test ----
  async function readBack() {
    let w = null; try { w = JSON.parse(fs.readFileSync(path.join(dir, 'optwatch.json'), 'utf8')); } catch (e) { /* none yet */ }
    const skip = (why) => { prog('back', { step: 'skipped', why, finishedAt: now() }); return { backSkipped: why }; };
    if (!w || !w.rows || !w.rows.length) return skip('دیده‌بان اختیار معامله هنوز خوانده نشده است');
    const prev = S.back || {};
    if (prev.session === w.session && prev.done && prev.file) return skip('تاریخچهٔ جلسهٔ ' + w.session + ' قبلاً خوانده شده است');
    prog('back', { step: 'start', session: w.session, startedAt: now(), finishedAt: null, done: 0, of: 0 });
    const st = await hist.run(w.rows, OPT_K, w.session);
    prog('back', { step: st.done ? 'read' : 'paused', finishedAt: now() });
    S.back = Object.assign({}, st, { file: null });
    if (st.done) { const f = hist.write(opt.version); S.back.file = f.name; S.backPending = f.name; }
    save();
    return { back: S.back };
  }
  async function sendBack() {
    if (!S.backPending) return { backSkipped: 'چیزی برای فرستادن نیست' };
    if (!fs.existsSync(path.join(dir, S.backPending))) { S.backPending = null; save(); return { backSkipped: 'فایل پیدا نشد' }; }
    prog('back', { step: 'send' });
    await upload(S.backPending, 'optback');
    const started = await dispatch('opt-back.yml');
    S.backSent = { at: new Date(now()).toISOString(), asset: S.backPending, testStarted: started };
    S.backPending = null; S.backSendErr = null; save();
    prog('back', { step: 'sent', finishedAt: now() });
    return { backSent: S.backSent };
  }

  // ---- the schedule: every 30 minutes, read when a new closed session is out, send whatever waits ----
  function cycle(x) {
    if (busy) return busy;
    const withHistory = opt.history !== false && !(x && x.history === false);
    busy = (async () => {
      const out = {};
      if (!hasToken()) { S.why = 'توکن ثبت نشده است'; save(); return out; }
      const q = await quick(); if (q && q.code === 'sent') out.quick = S.quick;
      try { Object.assign(out, await readMarket()); S.readErr = null; }
      catch (e) { S.readErr = { at: new Date(now()).toISOString(), why: String(e && e.message || e).slice(0, 200) }; out.readErr = S.readErr.why; prog('market', { step: 'error', why: S.readErr.why, finishedAt: now() }); }
      try { if (S.pending) Object.assign(out, await send()); }
      catch (e) { S.sendErr = { at: new Date(now()).toISOString(), why: String(e && e.message || e).slice(0, 200) }; out.sendErr = S.sendErr.why; prog('market', { step: 'error', why: S.sendErr.why, finishedAt: now() }); }
      if (withHistory) {
        try { Object.assign(out, await readBack()); S.backErr = null; }
        catch (e) { S.backErr = { at: new Date(now()).toISOString(), why: String(e && e.message || e).slice(0, 200) }; out.backErr = S.backErr.why; prog('back', { step: 'error', why: S.backErr.why, finishedAt: now() }); }
        try { if (S.backPending) Object.assign(out, await sendBack()); }
        catch (e) { S.backSendErr = { at: new Date(now()).toISOString(), why: String(e && e.message || e).slice(0, 200) }; out.backSendErr = S.backSendErr.why; prog('back', { step: 'error', why: S.backSendErr.why, finishedAt: now() }); }
      }
      S.why = null; save(); return out;
    })().finally(() => { busy = null; });
    return busy;
  }
  // the quick read has a clock of its own, so a long full read or the option history never holds it back
  function start() {
    stop(); const first = opt.firstDelay == null ? 15e3 : opt.firstDelay;
    qtimer = setTimeout(function look() { quick().catch(() => {}).then(() => { if (qtimer) qtimer = setTimeout(look, nextQuick()); }); }, first);
    timer = setTimeout(function tick() { cycle().catch(() => {}); timer = setTimeout(tick, 30 * 60e3); }, opt.firstDelay == null ? 90e3 : opt.firstDelay);
  }
  function stop() { clearTimeout(timer); timer = null; clearTimeout(qtimer); qtimer = null; }
  // the computer woke up: a timer that was due during the sleep may fire late, so the quick read looks now
  function wake() { if (qtimer) { clearTimeout(qtimer); qtimer = setTimeout(function look() { quick().catch(() => {}).then(() => { if (qtimer) qtimer = setTimeout(look, nextQuick()); }); }, 20e3); } }
  // the few facts the page shows about this computer (market/chain.js view); no token, no path
  function brief() {
    const m = P.market || {}, q = P.quick || {}, live = !!busy && ['names', 'index', 'ref', 'options', 'watch', 'send'].includes(m.step), e = S.quickErr;
    return { v: 1, token: hasToken(), authErr: !!S.authErr, quick: S.quick ? { session: S.quick.session, at: S.quick.at } : null, sent: S.sent ? { session: S.sent.session, at: S.sent.at } : null, closed: S.closed || [],
      step: qbusy ? 'quick' : live ? (m.step === 'names' ? 'names' : 'send') : null, done: live ? m.done || 0 : 0, of: live ? m.of || 0 : 0, session: live ? m.session : null, err: !qbusy && e ? e.why : null, app: opt.version || null, code: q.code || null };
  }
  function status() { return Object.assign({ token: hasToken(), busy: !!busy }, JSON.parse(JSON.stringify(S)), { progress: JSON.parse(JSON.stringify(P)) }); }
  // the menu's «history now»: one part of the past-price read, then the send when it is complete
  function backNow() {
    if (busy) return busy;
    busy = (async () => {
      if (!hasToken()) throw new Error('توکن GitHub ثبت نشده است');
      const out = {};
      try { Object.assign(out, await readBack()); S.backErr = null; }
      catch (e) { S.backErr = { at: new Date(now()).toISOString(), why: String(e && e.message || e).slice(0, 200) }; prog('back', { step: 'error', why: S.backErr.why, finishedAt: now() }); save(); throw e; }
      try { if (S.backPending) Object.assign(out, await sendBack()); }
      catch (e) { S.backSendErr = { at: new Date(now()).toISOString(), why: String(e && e.message || e).slice(0, 200) }; prog('back', { step: 'error', why: S.backSendErr.why, finishedAt: now() }); save(); throw e; }
      save(); return out;
    })().finally(() => { busy = null; });
    return busy;
  }
  // ---- one file in the repository, with the same token (Contents API); only the Codal files the platform reads ----
  // a file of a DRAFT release: only an account that may write to the repository sees it. Used for the list of Codal letters (codal.js), whose
  // source may not be passed on. GitHub answers with a short-lived address of its file store; the token is not sent there (opt.redirect, main.js).
  // Returns the bytes, or null while there is no such file
  const FILE_HOST = /(^|\.)githubusercontent\.com$/, REL = {};
  async function privateFile(tag, name) {
    if (!hasToken()) throw new Error('توکن GitHub ثبت نشده است');
    const api = 'https://api.github.com/repos/' + REPO + '/releases', ask = async (u) => { const r = await gh('GET', u); if (r.status === 401) throw authFail(r.status); if (r.status === 404) return null; if (!r.ok) throw new Error('GitHub جواب نداد: HTTP ' + r.status); return r.json(); };
    let rel = REL[tag] ? await ask(api + '/' + REL[tag]) : null;
    for (let p = 1; !rel && p <= 5; p++) { const L = await ask(api + '?per_page=100&page=' + p) || []; rel = L.find((x) => x.tag_name === tag) || null; if (L.length < 100) break; }
    if (!rel) return null; REL[tag] = rel.id;
    const a = (rel.assets || []).find((x) => x.name === name && x.state !== 'starter'); if (!a) return null;
    const to = await opt.redirect(api + '/assets/' + Number(a.id), { Authorization: 'Bearer ' + token(), Accept: 'application/octet-stream', 'X-GitHub-Api-Version': '2022-11-28' });
    const u = new URL(to); if (u.protocol !== 'https:' || !FILE_HOST.test(u.hostname)) throw new Error('نشانی فایل خصوصی ناشناخته بود: ' + u.hostname);
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 120e3);
    try { const r = await fetchFn(u.href, { signal: ac.signal }); if (!r.ok) throw new Error('فایل خصوصی گرفته نشد: HTTP ' + r.status); return Buffer.from(await r.arrayBuffer()); } finally { clearTimeout(t); }
  }
  async function putFile(repoPath, text, msg) {
    if (!PUT_PATHS.has(repoPath)) throw new Error('این فایل منتشر نمی‌شود: ' + repoPath);
    if (!hasToken()) throw new Error('توکن GitHub ثبت نشده است');
    const url = 'https://api.github.com/repos/' + REPO + '/contents/' + repoPath.split('/').map(encodeURIComponent).join('/');
    for (let i = 0; i < 3; i++) {
      let r = await gh('GET', url + '?ref=' + encodeURIComponent(BRANCH)), sha = null;
      if (r.status === 401 || r.status === 403) throw authFail(r.status);
      if (r.ok) sha = (await r.json()).sha; else if (r.status !== 404) throw new Error('GitHub جواب نداد: HTTP ' + r.status);
      r = await gh('PUT', url, JSON.stringify(Object.assign({ message: msg || ('data: ' + repoPath), content: Buffer.from(String(text), 'utf8').toString('base64'), branch: BRANCH }, sha ? { sha } : {})), { 'Content-Type': 'application/json' });
      if (r.ok) { if (S.authErr) { S.authErr = null; save(); } return true; }
      if (r.status !== 409 && r.status !== 422) throw new Error('انتشار ' + repoPath + ' انجام نشد: HTTP ' + r.status);
      await sleep(1500 * (i + 1));   // another commit moved the file meanwhile: read its new version and try again
    }
    throw new Error('انتشار ' + repoPath + ' پس از سه تلاش انجام نشد');
  }
  return { start, stop, wake, quick, nextQuick, brief, cycle, readNow: readMarket, sendNow: send, backNow, setToken, clearToken, hasToken, status, putFile, privateFile, _codes: codes };
}

module.exports = { create, PUT_PATHS, parseDaily, parseIndex, parseTgju, trimOpt, OPT_K, tehran, TGJU_KEYS, K, TAG, REPO, BRANCH, depthFor, daysBetween };
