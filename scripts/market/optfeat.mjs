// Daily option features per underlying, for the models: market/data/optfeat.json.
// One record per session, appended after the close (opt-features.yml). TSETMC keeps no history of option quotes, implied
// volatility or open interest, so this file is the history: a feature can be tested in a model only for the sessions recorded
// here. Nothing enters a model or a verdict from this file until it passes the walk-forward validation the desk already uses.
//
// Source: TSETMC Instrument/GetInstrumentOptionMarketWatch/0 (fields as read by market/options.js) and, for the historical
// volatility of each underlying, ClosingPrice/GetClosingPriceDailyList/<insCode>/40. Formulas: market/optstrat.js features().
// Usage: node scripts/market/optfeat.mjs [--out market/data/optfeat.json]
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const X = require(path.join(ROOT, 'market', 'optstrat.js')), J = require(path.join(ROOT, 'market', 'jcal.js'));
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
export function fromBundle(b, nowMs = Date.now(), hist = null) {
  const o = b && b.opt;
  if (!b || b.v !== 1 || !o || !Array.isArray(o.k) || !Array.isArray(o.rows) || !(b.session > 20000000)) return null;
  if (nowMs - Date.parse(b.at) > 5 * 86400e3) return null;                                  // older than five days: not used
  // a closed day: TSETMC names it as its session but nothing traded, so its option prices are the session's before it. On 1405/10/05 such a
  // file (1405/10/01) was recorded as a session of its own and the option orders got its date
  const O = b.live && b.live.o1 && b.live.o1.marketOverview;
  if (O && Number(O.marketActivityDEven) === Number(b.session) && Number(O.marketActivityZTotTran) === 0) return null;
  const rows = o.rows.map((r) => Object.fromEntries(o.k.map((f, i) => [f, r[i]])));
  const L = parseRows(rows);
  if (L.length < 50) return null;
  // a phone's quick read (kind 'watch') has no daily lists: past closes from the engine's panel (run/hist.py), the session's own close from the watch
  if (b.kind === 'watch') {
    const P = (hist && hist.v === 1 && hist.px) || {}, hc = P && hist ? hist.k.indexOf('close') : -1, W = new Map(((b.live && b.live.mw && b.live.mw.marketwatch) || []).filter((m) => m.ztt > 0 && m.pcl > 0).map((m) => [String(m.insCode), m.pcl]));
    const cl = {}, hv = {}, last = (c) => (W.has(c) ? W.get(c) : b.px && b.px[c] && b.px[c][0] ? b.px[c][0][4] : null);
    for (const ua of new Set(L.map((c) => c.ua).concat(Object.keys(P)))) {
      const s = (P[ua] || []).filter((r) => r[0] < b.session).map((r) => [r[0], r[hc]]), c = last(ua); if (c > 0) s.push([b.session, c]); if (!s.length) continue;
      cl[ua] = s; const v = hvOf(s.slice(-40).map((x) => x[1])); if (v != null) hv[ua] = v;
    }
    return { date: b.session, L, closes: cl, hv };
  }
  const ci = (b.k || []).indexOf('close'), di = (b.k || []).indexOf('date'), closes = {}, hv = {};
  for (const ua of new Set(L.map((c) => c.ua))) {
    const s = b.px && b.px[ua] && ci >= 0 ? b.px[ua].map((r) => [r[di], r[ci]]) : (o.ua && o.ua[ua]) || null;
    if (!s || !s.length) continue;
    closes[ua] = s.slice().sort((x, y) => x[0] - y[0]);
    // the Altis app now reads only the last ten or so daily rows of each name, too few for a 20-day volatility: earlier closes come from the engine's panel
    if (hist && hist.v === 1 && hist.px && hist.px[ua]) { const hc = hist.k.indexOf('close'), d0 = closes[ua][0][0]; closes[ua] = hist.px[ua].filter((r) => r[0] < d0).map((r) => [r[0], r[hc]]).concat(closes[ua]); }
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
const argOf = (n, d) => { const i = process.argv.indexOf(n); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
/** the records of days that were no session (a holiday recorded by mistake) taken out again; cal = forecast.json's session record */
export function dropClosed(feat, led, cal) {
  if (!cal || !(cal.s || []).length) return { feat, led, n: 0 };
  const C = J.sessions({ s: cal.s, q: cal.q }), no = (d) => !C.is(J.gd(d)); let n = 0;
  const F = feat && Array.isArray(feat.days) ? Object.assign({}, feat, { days: feat.days.filter((d) => { const x = no(d.date); if (x) n++; return !x; }) }) : feat;
  const L = led && Array.isArray(led.open) ? Object.assign({}, led, { open: led.open.filter((e) => { const x = no(e.d); if (x) n++; return !x; }) }) : led;
  return { feat: F, led: L, n };
}
/** write the session's feature record and update the forward-test ledger (settle what expired, record the day's picks) */
export function save(out, ledPath, date, L, closes, hv, by) {
  const rj = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);
  let cal = null; try { cal = JSON.parse(fs.readFileSync(path.join(path.dirname(ledPath), 'forecast.json'), 'utf8')).cal; } catch { /* no session record beside it */ }
  const { feat: prev, led, n: gone } = dropClosed(rj(out), rj(ledPath), cal), rec = record(date, L, hv);
  if (gone) console.log(gone + ' records of closed days removed');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(merge(prev, rec)));
  const nl = ledgerUpdate(led, date, L, closes);
  fs.mkdirSync(path.dirname(ledPath), { recursive: true });
  fs.writeFileSync(ledPath, JSON.stringify(nl));
  console.log(`optledger ${date}: ${nl.open.length} open, ${nl.settled.length} settled, ` + Object.entries(nl.stats).map(([k, v]) => k + ' ' + v.n + '/' + v.status).join(' · '));
  console.log(`optfeat ${date}: ${L.length} contracts, ${rec.rows.length} underlyings, parity pairs ${rec.pairs}, rate ${rec.rate} (${by})`);
  return { rec, ledger: nl };
}
/** a relay file as written by the Altis relay: gzip or plain JSON */
export function readBundle(file) {
  const buf = fs.readFileSync(file);
  return JSON.parse((buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf) : buf).toString('utf8'));
}
/** the session straight from TSETMC (works on the days TSETMC answers GitHub's runners) */
async function fromTsetmc(ledPath) {
  const ov = await getJson('MarketData/GetMarketOverview/1');
  const date = Number(ov && ov.marketOverview && ov.marketOverview.marketActivityDEven);
  if (!(date > 20000000)) throw new Error('TSETMC: no session date');
  let rows = ((await getJson('Instrument/GetInstrumentOptionMarketWatch/0')) || {}).instrumentOptMarketWatch || [];
  if (!rows.length) for (const f of [1, 2]) rows = rows.concat(((await getJson('Instrument/GetInstrumentOptionMarketWatch/' + f).catch(() => null)) || {}).instrumentOptMarketWatch || []);
  const L = parseRows(rows);
  if (L.length < 50) throw new Error('TSETMC: only ' + L.length + ' option contracts, not recorded');
  // the forward-test ledger may hold positions on underlyings whose options have all expired, so their closes are read too
  const led = fs.existsSync(ledPath) ? JSON.parse(fs.readFileSync(ledPath, 'utf8')) : null;
  const uas = [...new Set(L.map((c) => c.ua).concat(((led && led.open) || []).map((e) => e.ua)))], hv = {}, closes = {}; let miss = 0;
  for (const ua of uas) {
    try { const d = (((await getJson('ClosingPrice/GetClosingPriceDailyList/' + ua + '/40', 45e3)) || {}).closingPriceDaily || []).slice().sort((a, b) => a.dEven - b.dEven);
      closes[ua] = d.map((x) => [x.dEven, x.pClosing]);
      const v = hvOf(d.map((x) => x.pClosing)); if (v != null) hv[ua] = v; }
    catch { miss++; }
    await sleep(300);
  }
  return { date, L, closes, hv, by: 'TSETMC, HV for ' + Object.keys(hv).length + '/' + uas.length + ', ' + miss + ' failed' };
}
/** node scripts/market/optfeat.mjs [--bundle relay.json.gz] [--out market/data/optfeat.json] [--ledger market/data/optledger.json] */
async function main() {
  const out = path.resolve(ROOT, argOf('--out', 'market/data/optfeat.json')), ledPath = path.resolve(ROOT, argOf('--ledger', 'market/data/optledger.json'));
  const bf = argOf('--bundle', null);
  if (bf) {
    const hf = argOf('--hist', null); let hist = null; if (hf) { try { hist = readBundle(hf); } catch { console.log('no engine history file: volatility only where the relay file has daily lists'); } }
    const b = readBundle(bf), s = fromBundle(b, Date.now(), hist);
    if (!s) throw new Error('the relay file carries no usable option read (or is older than five days)');
    save(out, ledPath, s.date, s.L, s.closes, s.hv, 'Altis relay ' + b.at + ', HV for ' + Object.keys(s.hv).length);
    return;
  }
  const s = await fromTsetmc(ledPath);
  save(out, ledPath, s.date, s.L, s.closes, s.hv, s.by);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error('optfeat failed: ' + (e.message || e)); process.exit(1); });
