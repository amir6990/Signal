// Daily desk job, step 1c: the session from BrsApi, the first source after the close (Amir, 2026-12-26: he bought a paid plan and asked for
// it to be used everywhere). BrsApi (https://brsapi.ir) is an Iranian service that collects TSETMC's figures; its host Api.BrsApi.ir answers
// GitHub's runners, which TSETMC has not done since 2026-12-16 19:44 UTC, so no PC or phone has to be on. The files the Altis app or a phone
// sends stay as the second source. The key is a repository secret (BRSAPI_KEY or MARKET_API_KEY).
// Checked on session 1405/10/05 against the read the Windows app made in Iran at 14:07: all 787 names that traded are there, 736 identical in
// open, high, low, close, last, yesterday, volume, value and trades; the other 51 had been updated after 14:07. All 1,971 option contracts match.
//
// Requests, one after the other, at least a second apart (BrsApi asks for 0.3 s; 5,000 a day on this plan):
//   Tsetmc/Index.php?type=1,2          the market's date (Jalali), state, indices and totals of the exchange and of Farabourse
//   Tsetmc/AllSymbols.php?type=1,4,5   shares, ETFs and rights; debt papers; housing-loan papers. Fields carry TSETMC's own filter names
//   Tsetmc/Option.php                  the option board
// The snapshot has no date of its own, so the session is the index's date. It is used only when ALL of these hold:
//   - the session is after the panel's last one, and if it is today, Tehran's clock is past 13:00 (the close; check.py's rule);
//   - it comes straight after the panel's last session: for the names that traded on both days, BrsApi's yesterday price (py) equals the
//     panel's last close for at least 80% of them. A missing session in between fails this test (most names' prices moved on the missing
//     day), so the panel is never extended across a hole; such a hole is filled by the Altis app, which reads the daily lists;
//   - at least 50 of the panel's names are in the snapshot with trades, and at most 12% of the panel's names are not listed in it at all
//     (names TSETMC's own market watch leaves out too, because they are halted: 61 of 849 on 1405/10/05, none of which had traded).
// The result is written in the layout of a phone's quick read (kind 'watch', by 'brsapi'), so relay-in.mjs, live.mjs, optfeat.mjs, medlist.py,
// extend.py and check.py read it like any other and every check still applies.
//
// BrsApi's rules forbid sites and systems that themselves offer an API to others, and this repository is public: its answers stay in the job's temporary
// directory, the price panel they extend is kept in a draft release (scripts/market/store.sh), and the home page files are built from them only when
// the repository variable BRSAPI_PAGE is 1.
// They are never committed, uploaded as a release or artifact, or printed; neither is the key.
//
// Usage: BRSAPI_KEY=... node brs-in.mjs <state.json> <rec dir with fetch-recent's output> <out.json.gz>
//        BRSAPI_KEY=... node brs-in.mjs --page <out.json.gz>       the market now, also while it is open (market-live.yml)
//        node brs-in.mjs --state <brs-report.json> <market/data/brs.json>   what may be said of the last read in public
//        BRSAPI_KEY=... node brs-in.mjs --options <dir>            the closed session with the option board (opt-features.yml)
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url';
import { directOk } from './relay-in.mjs';

export const K = ['date', 'open', 'high', 'low', 'close', 'last', 'yclose', 'vol', 'val', 'trades'];
const BASE = 'https://Api.BrsApi.ir/Tsetmc/';
const CLOSED = 13 * 60;            // minutes after Tehran midnight; same rule as check.py and market-desktop/relay.js
const MIN_LINK = 0.8, MIN_NAMES = 50, PRICE_TOL = 0.005, MAX_ABSENT = 0.12;

// ---- dates ----
const FA = '۰۱۲۳۴۵۶۷۸۹', AR = '٠١٢٣٤٥٦٧٨٩';
export const latinDigits = (s) => String(s).replace(/[۰-۹]/g, (c) => FA.indexOf(c)).replace(/[٠-٩]/g, (c) => AR.indexOf(c));
// Jalali → Gregorian (the arithmetic of jalaali-js, MIT); returns yyyymmdd
export function j2g(jy, jm, jd) {
  jy += 1595;
  let days = -355668 + 365 * jy + Math.floor(jy / 33) * 8 + Math.floor(((jy % 33) + 3) / 4) + jd + (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  let gy = 400 * Math.floor(days / 146097); days %= 146097;
  if (days > 36524) { gy += 100 * Math.floor(--days / 36524); days %= 36524; if (days >= 365) days++; }
  gy += 4 * Math.floor(days / 1461); days %= 1461;
  if (days > 365) { gy += Math.floor((days - 1) / 365); days = (days - 1) % 365; }
  let gd = days + 1; const ml = [31, (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 0; while (gm < 12 && gd > ml[gm]) { gd -= ml[gm]; gm++; }
  return gy * 10000 + (gm + 1) * 100 + gd;
}
// "1405-09-26" or "1405/09/26" (any digits) → 20261217; null when it is not a Jalali date
export function parseJalali(s) {
  const m = /^\s*(1[34]\d\d)[-/](\d{1,2})[-/](\d{1,2})/.exec(latinDigits(s || ''));
  if (!m) return null; const y = +m[1], mo = +m[2], d = +m[3];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return j2g(y, mo, d);
}
export function tehran(nowMs) { const t = new Date(nowMs + 3.5 * 3600e3); return { ymd: t.getUTCFullYear() * 10000 + (t.getUTCMonth() + 1) * 100 + t.getUTCDate(), min: t.getUTCHours() * 60 + t.getUTCMinutes() }; }

// ---- responses ----
// ids above 2^53 lose digits in JSON.parse; BrsApi sends some ids as numbers, so turn every "id": 123 (and an option's "base_id") into a string first
export function parseAllSymbols(text) {
  const j = JSON.parse(String(text).replace(/("(?:base_)?id"\s*:\s*)(-?\d+)/g, '$1"$2"'));
  const arr = Array.isArray(j) ? j : (j && Array.isArray(j.data) ? j.data : null);
  if (!arr) throw new Error('AllSymbols: not a list' + (j && j.message ? ' (' + String(j.message).slice(0, 80) + ')' : ''));
  return arr;
}
export function parseIndex(text) {
  let j = JSON.parse(text); if (Array.isArray(j)) j = j[0]; if (j && j.data && !j.date) j = Array.isArray(j.data) ? j.data[0] : j.data;
  if (!j || typeof j !== 'object') throw new Error('Index: unexpected answer');
  const date = parseJalali(j.date), v = Number(latinDigits(j.index != null ? j.index : j.value).replace(/,/g, ''));
  if (!date) throw new Error('Index: no Jalali date in ' + JSON.stringify(j.date));
  return { date, value: Number.isFinite(v) && v > 0 ? v : null, time: j.time != null ? String(j.time) : null };
}
const num = (x) => { const v = Number(typeof x === 'string' ? latinDigits(x).replace(/,/g, '') : x); return Number.isFinite(v) ? v : NaN; };
// one snapshot row → the relay's row layout K, or null when the name did not trade
export function toRow(s, d) {
  const r = [d, num(s.pf), num(s.pmax), num(s.pmin), num(s.pc), num(s.pl), num(s.py), num(s.tvol), num(s.tval), num(s.tno)];
  if (!r.every(Number.isFinite) || !(r[9] > 0) || !(r[2] > 0) || !(r[4] > 0) || !(r[6] > 0)) return null;
  return r;
}

// → {ok, why, bundle?, link?}
// live = the raw market read of pageLive() (order books, client types, totals) and opt = the option board, when they were read
export function build({ st, symbols, index, nowMs, readAt, live, opt }) {
  const t = tehran(nowMs), s = index.date, last = Number(st.last);
  if (!(s > last)) return { ok: false, code: 'no-new', session: s, why: 'BrsApi has no session after ' + last + ' (its date is ' + s + ')' };
  if (s > t.ymd) return { ok: false, why: 'BrsApi date ' + s + ' is after today in Tehran (' + t.ymd + ')' };
  if (s === t.ymd && t.min < CLOSED) return { ok: false, code: 'open', why: 'today\'s session is not closed yet (Tehran ' + Math.floor(t.min / 60) + ':' + String(t.min % 60).padStart(2, '0') + ')' };
  const want = new Set(st.codes), px = {}; let n = 0;
  const lc = st.close || {}; let both = 0, same = 0;
  for (const x of symbols) {
    const id = x && x.id != null ? String(x.id).trim() : ''; if (!want.has(id) || px[id]) continue;
    const r = toRow(x, s); if (!r) continue;
    px[id] = [r]; n++;
    const c = lc[id]; if (c > 0) { both++; if (Math.abs(r[6] / c - 1) <= PRICE_TOL) same++; }
  }
  const link = both ? same / both : 0;
  if (n < MIN_NAMES) return { ok: false, code: 'no-trades', why: 'only ' + n + ' of the panel\'s ' + st.codes.length + ' names traded in the BrsApi snapshot', link };
  if (!(both >= MIN_NAMES && link >= MIN_LINK)) return { ok: false, link, code: 'hole', why: 'session ' + s + ' does not follow the panel\'s last session ' + last + ' (yesterday price = panel close for ' + same + ' of ' + both + ' names); a session is missing in between, which the Altis app must fill first' };
  const listed = new Set(symbols.map((x) => (x && x.id != null ? String(x.id).trim() : ''))), idle = st.codes.filter((c) => !listed.has(String(c)));
  if (idle.length > MAX_ABSENT * st.codes.length) return { ok: false, link, code: 'short', why: idle.length + ' of the panel\'s ' + st.codes.length + ' names are not in the BrsApi snapshot: it is not complete' };
  const L = live || { at: readAt, o1: { marketOverview: { marketActivityDEven: s } }, mw: { marketwatch: symbols.map(mwRow) }, ct: null };
  const bundle = { v: 1, by: 'brsapi', kind: 'watch', at: readAt, session: s, k: K, codesFrom: 'market-state', px, idle, fail: {}, index: index.value ? [[s, index.value]] : [], indexPrev: last, link: { both, same }, tgju: {}, opt: opt || null, live: L };
  return { ok: true, why: 'BrsApi session ' + s + ': ' + n + ' of ' + st.codes.length + ' names; yesterday price = panel close for ' + same + ' of ' + both, bundle, link };
}

// ---- the Altis home page (market/data/dash.json) from the same free services ----
// The page is built by scripts/market/live.mjs fromRaw() out of TSETMC's raw answers. BrsApi's AllSymbols carries the same
// fields under TSETMC's own filter names, so its rows are put into that shape here: type=1 (shares, ETFs, rights), type=4
// (debt papers, for the treasury-bill table) and type=5 (housing-loan papers), with Index type=1 and 2 for the two market overviews,
// their totals and the headline indices. The page step builds from this only when it is newer than the published page and has trades
// (a closed market resets the counts).
const IDX = { total: '32097828799138957', ew: '67130298613737946', fara: '43685683301327984' };
export function parseIndexRaw(text) {
  let j = JSON.parse(text); if (Array.isArray(j)) j = j[0]; if (j && j.data && !j.date) j = Array.isArray(j.data) ? j.data[0] : j.data;
  if (!j || typeof j !== 'object' || !parseJalali(j.date)) throw new Error('Index: unexpected answer'); return j;
}
const hEven = (t) => { const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(latinDigits(t || '')); return m ? +m[1] * 10000 + +m[2] * 100 + (+m[3] || 0) : null; };
const nn = (x) => { const v = x == null || x === '' ? NaN : num(x); return Number.isFinite(v) ? v : null; }, some = (x) => (nn(x) > 0 ? nn(x) : undefined);
function ovOf(j, flow) {
  const st = String(j.state || '').trim();
  return { marketOverview: { marketActivityDEven: parseJalali(j.date), marketActivityHEven: hEven(j.time), marketState: /باز/.test(st) && !/بسته/.test(st) ? 'O' : 'F', marketStateTitle: st,
    indexLastValue: nn(j.index), indexChange: nn(j.index_change), indexEqualWeightedLastValue: flow === 1 ? nn(j.index_equalWeight) : 0, indexEqualWeightedChange: flow === 1 ? nn(j.index_equalWeight_change) : 0,
    // Farabourse's market value is its first and second markets (mv_main), as in TSETMC's overview. A total that is missing is left out, so the page shows none rather than 0
    marketActivityQTotCap: some(j.tval), marketActivityQTotTran: some(j.tvol), marketActivityZTotTran: some(j.tno), marketValue: some(flow === 1 ? j.mv : j.mv_main) } };
}
function idxRow(id, name, j, v, chg) { return { insCode: id, lVal30: name, xDrNivJIdx004: nn(v), indexChange: nn(chg), xVarIdxJRfV: null, xPhNivJIdx004: null, xPbNivJIdx004: null, hEven: hEven(j.time), dEven: parseJalali(j.date) }; }
function mwRow(x) {
  const L = [1, 2, 3].map((i) => ({ pmd: nn(x['pd' + i]), qmd: nn(x['qd' + i]), pmo: nn(x['po' + i]), qmo: nn(x['qo' + i]) }));
  return { insCode: String(x.id).trim(), lva: String(x.l18 || '').trim(), lvc: String(x.l30 || '').trim(), csv: x.cs_id == null ? '' : String(x.cs_id).trim().padStart(2, '0'),   // TSETMC writes sector 1 as «01»
   
    pdv: nn(x.pl), pcl: nn(x.pc), py: nn(x.py), pf: nn(x.pf), pmx: nn(x.pmax), pmn: nn(x.pmin), qtj: nn(x.tvol), qtc: nn(x.tval), ztt: nn(x.tno),
    pMax: nn(x.tmax), pMin: nn(x.tmin), ztd: nn(x.z), hEven: hEven(x.time), blDs: L };
}
function ctRow(x) { return { insCode: String(x.id).trim(), buy_CountI: nn(x.Buy_CountI), sell_CountI: nn(x.Sell_CountI), buy_I_Volume: nn(x.Buy_I_Volume), sell_I_Volume: nn(x.Sell_I_Volume),
  buy_CountN: nn(x.Buy_CountN), sell_CountN: nn(x.Sell_CountN), buy_N_Volume: nn(x.Buy_N_Volume), sell_N_Volume: nn(x.Sell_N_Volume) }; }
// → {ok, why, live?}: live is the raw {at, o1, o2, i1, i2, mw, ct, day} that live.mjs fromRaw() reads
export function pageLive({ ix1, ix2, sym1, sym4, sym5, readAt }) {
  if (!ix1) return { ok: false, why: 'no Index answer' };
  const seen = new Set(), mw = [], ct = [];
  for (const x of [...(sym1 || []), ...(sym4 || []), ...(sym5 || [])]) { const id = x && x.id != null ? String(x.id).trim() : ''; if (!id || seen.has(id)) continue; seen.add(id); mw.push(mwRow(x)); if (x.Buy_CountI != null) ct.push(ctRow(x)); }
  const traded = mw.filter((m) => m.ztt > 0 && m.pcl > 0).length;
  if (traded < 100) return { ok: false, why: 'only ' + traded + ' names traded in the BrsApi snapshot (market closed or reset)' };
  if (mw.length < 1000) return { ok: false, why: 'only ' + mw.length + ' instruments in the BrsApi snapshot' };
  const i1 = [idxRow(IDX.total, 'شاخص كل', ix1, ix1.index, ix1.index_change)]; if (nn(ix1.index_equalWeight) > 0) i1.push(idxRow(IDX.ew, 'شاخص كل (هم وزن)', ix1, ix1.index_equalWeight, ix1.index_equalWeight_change));
  const i2 = ix2 && nn(ix2.index) > 0 ? [idxRow(IDX.fara, 'شاخص كل فرابورس', ix2, ix2.index, ix2.index_change)] : [];
  const live = { at: readAt, o1: ovOf(ix1, 1), o2: ix2 ? ovOf(ix2, 2) : { marketOverview: {} }, i1: { indexB1: i1 }, i2: { indexB1: i2 }, mw: { marketwatch: mw }, ct: ct.length ? { clientTypeAllDto: ct } : null, day: {} };
  return { ok: true, why: 'BrsApi page read: session ' + parseJalali(ix1.date) + ', ' + mw.length + ' instruments, ' + traded + ' traded', live };
}

// ---- the option board, in the relay's column layout (market/relaycore.js OPT_K): one row per underlying, expiry and strike, call and put side by
// side. BrsApi does not give yesterday's open interest, so it stays empty and the change in open interest is not measured on such a day.
export const OPT_K = ['uaInsCode', 'pDrCotVal_UA', 'pClosing_UA', 'lval30_UA', 'strikePrice', 'endDate', 'remainedDay', 'contractSize'].concat(['_C', '_P'].reduce((a, s) => a.concat(['insCode', 'lVal18AFC', 'pDrCotVal', 'pClosing', 'zTotTran', 'qTotCap', 'oP', 'yesterdayOP', 'pMeDem', 'qTitMeDem', 'pMeOf', 'qTitMeOf'].map((f) => f + s)), []));
export function optionBoard(list) {
  const M = new Map();
  for (const x of list || []) {
    const t = /^call$/i.test(x.type) ? '_C' : /^put$/i.test(x.type) ? '_P' : null, end = parseJalali(x.date_end), id = x.id == null ? '' : String(x.id).trim(), ua = x.base_id == null ? '' : String(x.base_id).trim();
    if (!t || !end || !id || !ua || !(nn(x.price_strike) > 0)) continue;
    const key = ua + '|' + end + '|' + nn(x.price_strike), w = M.get(key) || { uaInsCode: ua, pDrCotVal_UA: nn(x.base_pl), pClosing_UA: nn(x.base_pc), lval30_UA: String(x.base_l18 || '').trim(), strikePrice: nn(x.price_strike), endDate: end, remainedDay: nn(x.day_remain), contractSize: nn(x.size_contract) };
    Object.assign(w, { ['insCode' + t]: id, ['lVal18AFC' + t]: String(x.l18 || '').trim(), ['pDrCotVal' + t]: nn(x.pl), ['pClosing' + t]: nn(x.pc), ['zTotTran' + t]: nn(x.tno), ['qTotCap' + t]: nn(x.tval), ['oP' + t]: nn(x.interest_open),
      ['pMeDem' + t]: nn(x.pd1), ['qTitMeDem' + t]: nn(x.qd1), ['pMeOf' + t]: nn(x.po1), ['qTitMeOf' + t]: nn(x.qo1) });
    M.set(key, w);
  }
  const rows = [...M.values()].map((w) => OPT_K.map((k) => (w[k] === undefined ? null : w[k])));
  return rows.length ? { k: OPT_K, rows, ua: {}, err: null } : null;
}

// ---- requests ----
// what a refusal means, in words for the status and for Amir. The answer itself is not kept: only its HTTP code and BrsApi's own short message
export const FAULT = { key: 'BrsApi کلید را نپذیرفت', plan: 'اشتراک BrsApi تمام شده یا این سرویس در پلن نیست', quota: 'سهمیهٔ درخواست BrsApi پر شده است', down: 'BrsApi جواب نداد', shape: 'جواب BrsApi قابل خواندن نبود' };
export function faultOf(status) { return status === 401 || status === 403 ? 'key' : status === 402 ? 'plan' : status === 429 ? 'quota' : 'down'; }
const BASE_GAP = 1100, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function client(key, o = {}) {
  const f = o.fetch || fetch, gap = o.gap == null ? BASE_GAP : o.gap; let last = 0, n = 0;
  const hide = (e) => { let s = String(e && e.message || e); for (const k of [key, encodeURIComponent(key)]) if (k) s = s.split(k).join('***'); return s.replace(/key=[^&\s"']+/gi, 'key=***').slice(0, 200); };
  async function get(file, q = {}, ms = 90e3) {
    let err;
    for (const wait of [0, 4000]) {                      // a dropped connection or a 5xx is tried once more; a refusal is not
      await sleep(Math.max(wait, last + gap - Date.now())); last = Date.now(); n++;
      const u = new URL(BASE + file); u.searchParams.set('key', key); for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
      try {
        const r = await f(u, { signal: AbortSignal.timeout(ms), headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json, text/plain, */*' } }), tx = await r.text(); last = Date.now();
        if (r.ok) return tx;
        const c = faultOf(r.status); let m = ''; try { const j = JSON.parse(tx); m = String(j.message_error || j.message || j.error || '').slice(0, 100); } catch { /* not JSON */ }
        err = Object.assign(new Error(hide('HTTP ' + r.status + (m ? ' ' + m : ''))), { fault: c }); if (c !== 'down') throw err;
      } catch (e) { if (e.fault && e.fault !== 'down') throw e; err = e.fault ? e : Object.assign(new Error(hide(e && e.cause && e.cause.code || e)), { fault: 'down' }); }
    }
    throw err;
  }
  return { get, hide, count: () => n };
}
const soft = async (say, what, fn) => { try { return await fn(); } catch (e) { say('BrsApi ' + what + ' not read: ' + e.message); return null; } };
// the whole market: → {ix1Text, ix1, ix2, sym1, sym4, sym5, opt, readAt}. The exchange's index and the shares are required, the rest is not
export async function readMarket(C, o = {}) {
  const say = o.say || console.log, bad = (e) => Object.assign(e, { fault: e.fault || 'shape' }), ix1Text = await C.get('Index.php', { type: 1 });
  let ix1; try { ix1 = parseIndexRaw(ix1Text); } catch (e) { throw bad(e); }
  if (o.gate) { const g = o.gate(parseIndex(ix1Text)); if (g) return { stop: g, ix1Text, ix1 }; }
  let sym1; const t1 = await C.get('AllSymbols.php', { type: 1 }, 120e3); const readAt = new Date().toISOString(); try { sym1 = parseAllSymbols(t1); } catch (e) { throw bad(e); }
  const sym4 = await soft(say, 'debt papers', async () => parseAllSymbols(await C.get('AllSymbols.php', { type: 4 }, 120e3))), sym5 = await soft(say, 'housing papers', async () => parseAllSymbols(await C.get('AllSymbols.php', { type: 5 }, 120e3)));
  const ix2 = await soft(say, 'Farabourse index', async () => parseIndexRaw(await C.get('Index.php', { type: 2 })));
  const opt = o.options ? await soft(say, 'option board', async () => optionBoard(parseAllSymbols(await C.get('Option.php', {}, 120e3)))) : null;
  return { ix1Text, ix1, ix2, sym1, sym4: sym4 || [], sym5: sym5 || [], opt, readAt };
}
const gz = (f, j) => { fs.mkdirSync(path.dirname(path.resolve(f)), { recursive: true }); fs.writeFileSync(f, zlib.gzipSync(JSON.stringify(j))); };

async function engine(key, [STATE, REC, OUT]) {
  const st = JSON.parse(fs.readFileSync(STATE, 'utf8')), REP = path.join(path.dirname(path.resolve(OUT)), 'brs-report.json');
  const report = (r) => fs.writeFileSync(REP, JSON.stringify(Object.assign({ at: new Date().toISOString() }, r)));
  let direct = null; try { direct = JSON.parse(fs.readFileSync(path.join(REC, 'fetch-report.json'), 'utf8')); } catch {}
  if (directOk(direct)) return console.log('not needed - direct TSETMC read is fine');
  if (!key) { report({ ok: false, code: 'no-key', why: 'no key' }); return console.log('not used - no BRSAPI_KEY or MARKET_API_KEY secret in the repository'); }
  const C = client(key); let m;
  // nothing but the date is asked for while there is no new closed session
  const gate = (ix) => { const r = build({ st, symbols: [], index: ix, nowMs: Date.now(), readAt: null }); return r.code === 'no-new' || r.code === 'open' ? r : null; };
  try { m = await readMarket(C, { options: true, gate }); }
  catch (e) { report({ ok: false, code: e.fault || 'shape', why: C.hide(e), fa: FAULT[e.fault || 'shape'] }); return console.log('BrsApi not read (' + (e.fault || 'shape') + '):', C.hide(e)); }
  if (m.stop) { report({ ok: true, code: m.stop.code, session: parseIndex(m.ix1Text).date, why: m.stop.why }); return console.log('not used -', m.stop.why); }
  const P = pageLive(Object.assign({}, m));
  console.log(P.ok ? 'BrsApi page file written -' : 'no BrsApi page -', P.why);
  if (P.ok) gz(OUT.replace(/\.json\.gz$/, '') + '-live.json.gz', { v: 1, by: 'brsapi', at: m.readAt, live: P.live });
  const r = build({ st, symbols: [...m.sym1, ...m.sym4, ...m.sym5], index: parseIndex(m.ix1Text), nowMs: Date.now(), readAt: m.readAt, live: P.ok ? P.live : null, opt: m.opt });
  console.log(r.ok ? 'BrsApi file written -' : 'not used -', r.why, '·', C.count(), 'requests');
  report({ ok: r.ok, code: r.ok ? 'ok' : r.code || 'refused', session: parseIndex(m.ix1Text).date, why: r.why, readAt: m.readAt, fa: r.ok || r.code === 'no-new' ? null : 'دادهٔ BrsApi از وارسی رد شد' });
  if (r.ok) gz(OUT, r.bundle);
}
async function page(key, [OUT]) {
  if (!key) return console.log('no BrsApi page - no key'); const C = client(key);
  try { const m = await readMarket(C), P = pageLive(m); if (P.ok) gz(OUT, { v: 1, by: 'brsapi', at: m.readAt, live: P.live }); console.log((P.ok ? '' : 'no BrsApi page - ') + P.why); }
  catch (e) { console.log('::warning::' + (FAULT[e.fault] || FAULT.down) + ' - ' + C.hide(e)); }
}
/* the closed session with its option board, for optfeat.mjs --bundle. Before the open TSETMC names the new day and resets the boards, so a session that
 * is not closed, a market with no trades and a board with hardly any trade are left out: a good record of the evening is never replaced by an empty one */
export function optionsFile(m, nowMs) {
  const s = parseIndex(m.ix1Text).date, t = tehran(nowMs); if (s > t.ymd || (s === t.ymd && t.min < CLOSED)) return { ok: false, why: 'session ' + s + ' is not closed yet' };
  const P = pageLive(m); if (!P.ok) return P; const i = ['_C', '_P'].map((x) => OPT_K.indexOf('zTotTran' + x)), n = m.opt ? m.opt.rows.reduce((a, r) => a + (r[i[0]] > 0) + (r[i[1]] > 0), 0) : 0;
  if (n < 50) return { ok: false, why: 'only ' + n + ' option contracts traded in the BrsApi board' };
  return { ok: true, why: 'session ' + s + ', ' + m.opt.rows.length + ' strikes, ' + n + ' contracts traded', name: 'relay-' + s + '-' + m.readAt.replace(/[-:]/g, '').slice(0, 15) + '.json.gz', b: { v: 1, by: 'brsapi', kind: 'watch', at: m.readAt, session: s, k: K, px: {}, idle: [], fail: {}, index: [], tgju: {}, opt: m.opt, live: P.live } };
}
async function options(key, [DIR]) {
  if (!key) return console.log('no option board from BrsApi - no key'); const C = client(key);
  try { const m = await readMarket(C, { options: true }), r = optionsFile(m, Date.now()); console.log((r.ok ? 'BrsApi option board: ' : 'no option board from BrsApi - ') + r.why); if (r.ok) gz(path.join(DIR, r.name), r.b); }
  catch (e) { console.log('::warning::' + (FAULT[e.fault] || FAULT.down) + ' - ' + C.hide(e)); }
}
/* what the page, the reminder and the bot may know of the read (market/data/brs.json): the session, whether it was accepted and the error in words; no price */
export function publicState(rep, prev) {
  // before the close BrsApi already names today; that is not a session that has come (1405/10/06, 06:47: the reminder and the page took it for one), so the last closed one stays
  if (rep.code === 'open') return prev || { v: 1, session: null, ok: true, code: 'open', fa: null, readAt: rep.at || null };
  const j = { v: 1, session: rep.session || null, ok: !!rep.ok, code: rep.ok ? 'ok' : rep.code || 'refused', fa: rep.ok ? null : rep.fa || null, readAt: rep.readAt || rep.at || null };
  return prev && prev.session === j.session && prev.ok === j.ok && prev.code === j.code ? prev : j;       // the same answer again is not a new commit
}
function state([REP, OUT]) { let p = null; try { p = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { /* first one */ } fs.writeFileSync(OUT, JSON.stringify(publicState(JSON.parse(fs.readFileSync(REP, 'utf8')), p)) + '\n'); }
const KEY = process.env.BRSAPI_KEY || process.env.MARKET_API_KEY || '';
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), run = a[0] === '--state' ? Promise.resolve().then(() => state(a.slice(1))) : a[0] === '--page' ? page(KEY, a.slice(1)) : a[0] === '--options' ? options(KEY, a.slice(1)) : engine(KEY, a);
  run.catch((e) => { console.error(client(KEY).hide(e)); process.exit(0); });   // never stops the desk: the next source is tried
}
