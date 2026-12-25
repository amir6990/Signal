// Daily desk job, step 1c: when neither TSETMC nor the Altis app's relay gives the runner a new session, read it from BrsApi.
// Since 2026-12-16 19:44 UTC TSETMC has not answered GitHub's runners. On 2026-12-17 (Amir: "باید بتونه خودکار کارکنه", and
// his pick «بساز» for BrsApi) BrsApi became the third source: a paid-optional Iranian data service (https://brsapi.ir) whose
// host Api.BrsApi.ir does answer the runners. It needs a personal key, kept only in the repository secret BRSAPI_KEY.
//
// Two requests per run, nothing more:
//   Tsetmc/AllSymbols.php?type=1  every stock, ETF and right with today's open/high/low/close/last/yesterday/volume/value/trades
//                                 (pf, pmax, pmin, pc, pl, py, tvol, tval, tno), keyed by id = the TSETMC insCode
//   Tsetmc/Index.php?type=1       the market's date (Jalali) and the total index
// The snapshot has no date of its own, so the session is the index's date. It is used only when ALL of these hold:
//   - the session is after the panel's last one, and if it is today, Tehran's clock is past 13:00 (the close; check.py's rule);
//   - it comes straight after the panel's last session: for the names that traded on both days, BrsApi's yesterday price (py)
//     equals the panel's last close for at least 80% of them. A missing session in between fails this test (most names' prices
//     moved on the missing day), so the panel is never extended across a hole; such a hole is filled by the Altis app's relay,
//     which reads 60 sessions per name;
//   - at least 50 of the panel's names are in the snapshot with trades.
// The result is written in the relay's own layout (by: 'brsapi') and goes through relay-in.mjs, extend.py and check.py like any
// other read, so the coverage, session and history checks still apply. Nothing here touches the repository.
// Usage: BRSAPI_KEY=... node brs-in.mjs <state.json> <rec dir with fetch-recent's output> <out.json.gz> [Altis relay .json.gz]
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url';
import { directOk, relayUsable } from './relay-in.mjs';

export const K = ['date', 'open', 'high', 'low', 'close', 'last', 'yclose', 'vol', 'val', 'trades'];
const BASE = 'https://Api.BrsApi.ir/Tsetmc/';
const CLOSED = 13 * 60;            // minutes after Tehran midnight; same rule as check.py and market-desktop/relay.js
const MIN_LINK = 0.8, MIN_NAMES = 50, PRICE_TOL = 0.005;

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
// ids above 2^53 lose digits in JSON.parse; BrsApi sends some ids as numbers, so turn every "id": 123 into a string first
export function parseAllSymbols(text) {
  const j = JSON.parse(String(text).replace(/("id"\s*:\s*)(-?\d+)/g, '$1"$2"'));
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
export function build({ st, symbols, index, nowMs, readAt }) {
  const t = tehran(nowMs), s = index.date, last = Number(st.last);
  if (!(s > last)) return { ok: false, why: 'BrsApi has no session after ' + last + ' (its date is ' + s + ')' };
  if (s > t.ymd) return { ok: false, why: 'BrsApi date ' + s + ' is after today in Tehran (' + t.ymd + ')' };
  if (s === t.ymd && t.min < CLOSED) return { ok: false, why: 'today\'s session is not closed yet (Tehran ' + Math.floor(t.min / 60) + ':' + String(t.min % 60).padStart(2, '0') + ')' };
  const want = new Set(st.codes), px = {}; let n = 0;
  const lc = st.close || {}; let both = 0, same = 0;
  for (const x of symbols) {
    const id = x && x.id != null ? String(x.id).trim() : ''; if (!want.has(id) || px[id]) continue;
    const r = toRow(x, s); if (!r) continue;
    px[id] = [r]; n++;
    const c = lc[id]; if (c > 0) { both++; if (Math.abs(r[6] / c - 1) <= PRICE_TOL) same++; }
  }
  const link = both ? same / both : 0;
  if (n < MIN_NAMES) return { ok: false, why: 'only ' + n + ' of the panel\'s ' + st.codes.length + ' names traded in the BrsApi snapshot', link };
  if (!(both >= MIN_NAMES && link >= MIN_LINK)) return { ok: false, link, why: 'session ' + s + ' does not follow the panel\'s last session ' + last + ' (yesterday price = panel close for ' + same + ' of ' + both + ' names); a session is missing in between, which the Altis app\'s relay must fill first' };
  const fail = {}; for (const c of st.codes) if (!px[c]) fail[c] = 'no trade in the BrsApi snapshot';
  const bundle = { v: 1, by: 'brsapi', at: readAt, session: s, k: K, codesFrom: 'market-state', px, fail, index: index.value ? [[s, index.value]] : [], indexPrev: last, link: { both, same }, tgju: {} };
  return { ok: true, why: 'BrsApi session ' + s + ': ' + n + ' of ' + st.codes.length + ' names; yesterday price = panel close for ' + same + ' of ' + both, bundle, link };
}

// ---- the Altis home page (market/data/dash.json) from the same free services ----
// The page is built by scripts/market/live.mjs fromRaw() out of TSETMC's raw answers. BrsApi's AllSymbols carries the same
// fields under TSETMC's own filter names, so its rows are put into that shape here: type=1 (shares, ETFs, rights) and type=4
// (debt papers, for the treasury-bill table), with Index type=1 and 2 for the two market overviews and the headline indices.
// The page step builds from this only when it is newer than the published page and has trades (a closed market resets the
// counts). Overview totals (value, volume, trades of the whole market) are not in these answers and stay empty.
const IDX = { total: '32097828799138957', ew: '67130298613737946', fara: '43685683301327984' };
export function parseIndexRaw(text) {
  let j = JSON.parse(text); if (Array.isArray(j)) j = j[0]; if (j && j.data && !j.date) j = Array.isArray(j.data) ? j.data[0] : j.data;
  if (!j || typeof j !== 'object' || !parseJalali(j.date)) throw new Error('Index: unexpected answer'); return j;
}
const hEven = (t) => { const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(latinDigits(t || '')); return m ? +m[1] * 10000 + +m[2] * 100 + (+m[3] || 0) : null; };
const nn = (x) => { const v = num(x); return Number.isFinite(v) ? v : null; };
function ovOf(j, flow) {
  const st = String(j.state || '').trim();
  return { marketOverview: { marketActivityDEven: parseJalali(j.date), marketActivityHEven: hEven(j.time), marketState: /باز/.test(st) && !/بسته/.test(st) ? 'O' : 'F', marketStateTitle: st,
    indexLastValue: nn(j.index), indexChange: nn(j.index_change), indexEqualWeightedLastValue: flow === 1 ? nn(j.index_equalWeight) : 0, indexEqualWeightedChange: flow === 1 ? nn(j.index_equalWeight_change) : 0,
    marketActivityQTotCap: undefined, marketActivityQTotTran: undefined, marketActivityZTotTran: undefined, marketValue: undefined } };   // not in BrsApi's answers: left out, so the page shows no total rather than 0
}
function idxRow(id, name, j, v, chg) { return { insCode: id, lVal30: name, xDrNivJIdx004: nn(v), indexChange: nn(chg), xVarIdxJRfV: null, xPhNivJIdx004: null, xPbNivJIdx004: null, hEven: hEven(j.time), dEven: parseJalali(j.date) }; }
function mwRow(x) {
  const L = [1, 2, 3].map((i) => ({ pmd: nn(x['pd' + i]), qmd: nn(x['qd' + i]), pmo: nn(x['po' + i]), qmo: nn(x['qo' + i]) }));
  return { insCode: String(x.id).trim(), lva: String(x.l18 || '').trim(), lvc: String(x.l30 || '').trim(), csv: x.cs_id == null ? '' : String(x.cs_id).trim(),
    pdv: nn(x.pl), pcl: nn(x.pc), py: nn(x.py), pf: nn(x.pf), pmx: nn(x.pmax), pmn: nn(x.pmin), qtj: nn(x.tvol), qtc: nn(x.tval), ztt: nn(x.tno),
    pMax: nn(x.tmax), pMin: nn(x.tmin), ztd: nn(x.z), hEven: hEven(x.time), blDs: L };
}
function ctRow(x) { return { insCode: String(x.id).trim(), buy_CountI: nn(x.Buy_CountI), sell_CountI: nn(x.Sell_CountI), buy_I_Volume: nn(x.Buy_I_Volume), sell_I_Volume: nn(x.Sell_I_Volume),
  buy_CountN: nn(x.Buy_CountN), sell_CountN: nn(x.Sell_CountN), buy_N_Volume: nn(x.Buy_N_Volume), sell_N_Volume: nn(x.Sell_N_Volume) }; }
// → {ok, why, live?}: live is the raw {at, o1, o2, i1, i2, mw, ct, day} that live.mjs fromRaw() reads
export function pageLive({ ix1, ix2, sym1, sym4, readAt }) {
  if (!ix1) return { ok: false, why: 'no Index answer' };
  const seen = new Set(), mw = [], ct = [];
  for (const x of [...(sym1 || []), ...(sym4 || [])]) { const id = x && x.id != null ? String(x.id).trim() : ''; if (!id || seen.has(id)) continue; seen.add(id); mw.push(mwRow(x)); if (x.Buy_CountI != null) ct.push(ctRow(x)); }
  const traded = mw.filter((m) => m.ztt > 0 && m.pcl > 0).length;
  if (traded < 100) return { ok: false, why: 'only ' + traded + ' names traded in the BrsApi snapshot (market closed or reset)' };
  if (mw.length < 1000) return { ok: false, why: 'only ' + mw.length + ' instruments in the BrsApi snapshot' };
  const i1 = [idxRow(IDX.total, 'شاخص كل', ix1, ix1.index, ix1.index_change)]; if (nn(ix1.index_equalWeight) > 0) i1.push(idxRow(IDX.ew, 'شاخص كل (هم وزن)', ix1, ix1.index_equalWeight, ix1.index_equalWeight_change));
  const i2 = ix2 && nn(ix2.index) > 0 ? [idxRow(IDX.fara, 'شاخص كل فرابورس', ix2, ix2.index, ix2.index_change)] : [];
  const live = { at: readAt, o1: ovOf(ix1, 1), o2: ix2 ? ovOf(ix2, 2) : { marketOverview: {} }, i1: { indexB1: i1 }, i2: { indexB1: i2 }, mw: { marketwatch: mw }, ct: ct.length ? { clientTypeAllDto: ct } : null, day: {} };
  return { ok: true, why: 'BrsApi page read: session ' + parseJalali(ix1.date) + ', ' + mw.length + ' instruments, ' + traded + ' traded', live };
}

async function get(url, ms = 60e3) {
  const ac = new AbortController(), tm = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { signal: ac.signal, headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json, text/plain, */*' } });
    const tx = await r.text(); if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + tx.slice(0, 120)); return tx;
  } finally { clearTimeout(tm); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const [, , STATE, REC, OUT, RELAY] = process.argv, key = process.env.BRSAPI_KEY || '';
  const st = JSON.parse(fs.readFileSync(STATE, 'utf8'));
  let direct = null; try { direct = JSON.parse(fs.readFileSync(path.join(REC, 'fetch-report.json'), 'utf8')); } catch {}
  if (directOk(direct)) return console.log('not needed - direct TSETMC read is fine');
  if (RELAY && fs.existsSync(RELAY)) { try { const b = JSON.parse(zlib.gunzipSync(fs.readFileSync(RELAY))); if (!relayUsable(b, st.last, Date.now())) return console.log('not needed - the Altis relay has the session'); } catch {} }
  if (!key) return console.log('not used - no BRSAPI_KEY secret in the repository');
  const q = (f, t = 1) => BASE + f + '?key=' + encodeURIComponent(key) + '&type=' + t, hide = (e) => String(e && e.message || e).split(key).join('***').slice(0, 200);
  let index, symbols, ixText;
  try { ixText = await get(q('Index.php')); index = parseIndex(ixText); await sleep(1200); symbols = parseAllSymbols(await get(q('AllSymbols.php'), 120e3)); }
  catch (e) { return console.log('BrsApi not read:', hide(e)); }
  const readAt = new Date().toISOString();
  // the home page: two more free requests (Farabourse index, debt papers), each at least 1.2 s after the one before (BrsApi asks 0.3 s)
  try {
    let ix2 = null, sym4 = [];
    try { await sleep(1200); ix2 = parseIndexRaw(await get(q('Index.php', 2))); } catch (e) { console.log('BrsApi Farabourse index not read:', hide(e)); }
    try { await sleep(1200); sym4 = parseAllSymbols(await get(q('AllSymbols.php', 4), 120e3)); } catch (e) { console.log('BrsApi debt papers not read:', hide(e)); }
    const P = pageLive({ ix1: parseIndexRaw(ixText), ix2, sym1: symbols, sym4, readAt });
    console.log(P.ok ? 'BrsApi page file written -' : 'no BrsApi page -', P.why);
    if (P.ok) fs.writeFileSync(OUT.replace(/\.json\.gz$/, '') + '-live.json.gz', zlib.gzipSync(JSON.stringify({ v: 1, by: 'brsapi', at: readAt, live: P.live })));
  } catch (e) { console.log('no BrsApi page -', hide(e)); }
  const r = build({ st, symbols, index, nowMs: Date.now(), readAt });
  console.log(r.ok ? 'BrsApi file written -' : 'not used -', r.why);
  if (r.ok) fs.writeFileSync(OUT, zlib.gzipSync(JSON.stringify(r.bundle)));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(String(e && e.message || e).split(process.env.BRSAPI_KEY || '\u0000').join('***')); process.exit(0); });
