// Daily option features per underlying, for the models: market/data/optfeat.json.
// One record per session, appended after the close (opt-features.yml). TSETMC keeps no history of option quotes, implied
// volatility or open interest, so this file is the history: a feature can be tested in a model only for the sessions recorded
// here. Nothing enters a model or a verdict from this file until it passes the walk-forward validation the desk already uses.
//
// Source: TSETMC Instrument/GetInstrumentOptionMarketWatch/0 (fields as read by market/options.js) and, for the historical
// volatility of each underlying, ClosingPrice/GetClosingPriceDailyList/<insCode>/40. Formulas: market/optstrat.js features().
// Usage: node scripts/market/optfeat.mjs [--out market/data/optfeat.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const X = require(path.join(ROOT, 'market', 'optstrat.js'));
import { update as ledgerUpdate } from './optledger.mjs';

export const KEYS = ['ua', 'sym', 'S', 'expiry', 'days', 'contracts', 'atmIV', 'hv', 'ivMinusHv', 'skew', 'oiCall', 'oiPut', 'pcOI', 'pcVal', 'oiChange', 'convYield', 'ccMonthly'];
const KEEP = 600;                                     // sessions kept in the file (about two and a half years)

const z = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
/** TSETMC option market watch rows (one per strike, call and put side by side) → one contract per side, as market/options.js builds them */
export function parseRows(rows) {
  const L = [], key = {};
  for (const x of rows || []) {
    const S = z(x.pDrCotVal_UA) || z(x.pClosing_UA);
    const base = { ua: String(x.uaInsCode), uaS: x.lval30_UA || '', S, K: z(x.strikePrice), end: String(x.endDate), days: z(x.remainedDay), size: x.contractSize || 1000 };
    for (const [t, k] of [['C', '_C'], ['P', '_P']]) {
      const ins = x['insCode' + k]; if (!ins || ins === '0') continue;
      const c = Object.assign({}, base, { ins: String(ins), t, s: x['lVal18AFC' + k] || '', last: z(x['pDrCotVal' + k]), close: z(x['pClosing' + k]),
        tr: x['zTotTran' + k] || 0, val: x['qTotCap' + k] || 0, oi: z(x['oP' + k]), yoi: z(x['yesterdayOP' + k]),
        bid: z(x['pMeDem' + k]), bq: z(x['qTitMeDem' + k]), ask: z(x['pMeOf' + k]), aq: z(x['qTitMeOf' + k]) });
      L.push(c); const kk = c.ua + '|' + c.end + '|' + c.K; (key[kk] = key[kk] || {})[t] = c;
    }
  }
  for (const k of Object.keys(key)) { const p = key[k]; if (p.C && p.P) { p.C.pair = p.P; p.P.pair = p.C; } }
  return L;
}
/** rate implied by put-call parity (median of pairs that traded at least 3 times on both legs, 20+ days), as in market/options.js */
export function parity(L) {
  const R = [];
  for (const c of L) {
    if (c.t !== 'C' || !c.pair || c.days < 20 || c.tr < 3 || c.pair.tr < 3 || !(c.last > 0 && c.pair.last > 0 && c.S > 0)) continue;
    const pv = c.S - c.last + c.pair.last, T = c.days / 365; if (!(pv > 0)) continue;
    const r = Math.exp(-Math.log(pv / c.K) / T) - 1; if (isFinite(r)) R.push(r);
  }
  R.sort((a, b) => a - b);
  return R.length ? { n: R.length, r: R[Math.round(0.5 * (R.length - 1))] } : { n: 0, r: null };
}
/** annualised close-to-close volatility of the last 20 daily returns (240 trading days a year); null with fewer than 15 returns */
export function hvOf(closes) {
  const c = (closes || []).filter((x) => x > 0), r = [];
  for (let i = Math.max(1, c.length - 20); i < c.length; i++) r.push(Math.log(c[i] / c[i - 1]));
  if (r.length < 15) return null;
  const m = r.reduce((s, x) => s + x, 0) / r.length, v = r.reduce((s, x) => s + (x - m) * (x - m), 0) / (r.length - 1);
  return Math.sqrt(v * 240);
}
/** one session record; rate needs at least 5 parity pairs, otherwise implied volatility is not measured (null) */
export function record(date, L, hv) {
  const p = parity(L), r = p.n >= 5 ? p.r : null;
  const rows = X.features(L, r, hv).filter((f) => f.contracts >= 4).map((f) => KEYS.map((k) => (typeof f[k] === 'number' ? +f[k].toPrecision(6) : f[k])));
  return { date, rate: r == null ? null : +r.toFixed(4), pairs: p.n, rows };
}
/** add or replace the session's record, oldest first, keeping the last KEEP sessions */
export function merge(file, rec) {
  const f = file && Array.isArray(file.days) ? file : { k: KEYS, days: [] };
  const days = f.days.filter((d) => d.date !== rec.date).concat([rec]).sort((a, b) => a.date - b.date).slice(-KEEP);
  return { note: 'Daily option features per underlying (scripts/market/optfeat.mjs). Research input only: not used by any model until validated walk-forward.', k: KEYS, days };
}

/** a session read in Iran by the Altis relay (market-desktop/relay.js, market/relaycore.js): the option rows it carries, the
 *  closes of every underlying (from its price read, or the extra read it made for the option record) and their volatility.
 *  Used when TSETMC does not answer the runner. null when the file carries no usable option read. */
export function fromBundle(b, nowMs = Date.now()) {
  const o = b && b.opt;
  if (!b || b.v !== 1 || !o || !Array.isArray(o.k) || !Array.isArray(o.rows) || !(b.session > 20000000)) return null;
  if (nowMs - Date.parse(b.at) > 5 * 86400e3) return null;                                  // older than five days: not used
  const rows = o.rows.map((r) => Object.fromEntries(o.k.map((f, i) => [f, r[i]])));
  const L = parseRows(rows);
  if (L.length < 50) return null;
  const ci = (b.k || []).indexOf('close'), di = (b.k || []).indexOf('date'), closes = {}, hv = {};
  for (const ua of new Set(L.map((c) => c.ua))) {
    const s = b.px && b.px[ua] && ci >= 0 ? b.px[ua].map((r) => [r[di], r[ci]]) : (o.ua && o.ua[ua]) || null;
    if (!s || !s.length) continue;
    closes[ua] = s.slice().sort((x, y) => x[0] - y[0]);
    const v = hvOf(closes[ua].slice(-40).map((x) => x[1])); if (v != null) hv[ua] = v;
  }
  for (const ua of Object.keys(b.px || {})) if (!closes[ua] && ci >= 0) closes[ua] = b.px[ua].map((r) => [r[di], r[ci]]);   // ledger positions on underlyings with no open series
  return { date: b.session, L, closes, hv };
}

/* ---------- run ---------- */
const API = 'https://cdn.tsetmc.com/api/', HDR = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', Accept: 'application/json', Referer: 'https://www.tsetmc.com/' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(p, ms = 90e3) {
  for (let i = 0; i < 3; i++) {
    try { const ac = new AbortController(), to = setTimeout(() => ac.abort(), ms); const r = await fetch(API + p, { headers: HDR, signal: ac.signal }); clearTimeout(to);
      if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
    catch (e) { if (i === 2) throw e; await sleep(3000 * (i + 1) * (i + 1)); }
  }
}
function save(out, date, L, closes, hv, by) {
  const LED = path.resolve(ROOT, 'market/data/optledger.json'), led = fs.existsSync(LED) ? JSON.parse(fs.readFileSync(LED, 'utf8')) : null;
  save(out, date, L, closes, hv, 'TSETMC, HV for ' + Object.keys(hv).length + '/' + uas.length + ', ' + miss + ' failed');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error('optfeat failed: ' + (e.message || e)); process.exit(1); });
