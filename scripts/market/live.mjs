#!/usr/bin/env node
/* =====================================================================
 * MARKET PLATFORM · LIVE READ — one read of TSETMC's public market feeds, for scripts/market/build.mjs and record.mjs.
 * The standalone market platform (market/, «دیده‌بان بازار») is separate from the Finance Hub app and its phone app.
 *
 * Runs on the GitHub runner (TSETMC answers there; it does not answer the cloud sandbox). Eleven requests per run,
 * the same public endpoints the apps already use, nothing behind a sign-in:
 *   MarketData/GetMarketOverview/1 and /2   session date and time, market state, official totals and market value
 *                                           (bourse and Farabourse)
 *   Index/GetIndexB1LastAll/All/1 and /2     every headline and industry index: value, change, high, low
 *   ClosingPrice/GetMarketWatch              every instrument: prices, volume, value, trades, the day's allowed price
 *                                           range (pMax / pMin), shares outstanding (ztd) and the first row of the order book
 *   ClientType/GetClientTypeAll              individual and institutional buyer and seller counts and volumes (no values:
 *                                           TSETMC publishes the money values only per instrument, after the session settles)
 *   Index/GetIndexB1LastDay/{insCode}        today's line of the five headline indices, one point every five minutes
 *                                           (five more requests)
 *
 * Writes a compact JSON file (default /tmp/marketlive.json). It is an input of the build, not a published file.
 * Nothing is written when a required feed fails or looks broken, so marketdash.mjs never mixes a partial read in.
 *
 *   node scripts/market/live.mjs [--out /tmp/marketlive.json]
 * ===================================================================== */
import fs from 'node:fs';
import { createRequire } from 'node:module';
const BC = createRequire(import.meta.url)('../../market/bondcore.js');

const API = 'https://cdn.tsetmc.com/api/';
const MW = 'ClosingPrice/GetMarketWatch?market=0&paperTypes[0]=1&paperTypes[1]=2&paperTypes[2]=3&paperTypes[3]=4&paperTypes[4]=5&paperTypes[5]=6&paperTypes[6]=7&paperTypes[7]=8&paperTypes[8]=9&showTraded=false&withBestLimits=true&hEven=0&RefID=0';
const args = process.argv.slice(2);
const OUT = (() => { const i = args.indexOf('--out'); return i >= 0 ? args[i + 1] : '/tmp/marketlive.json'; })();

const n = (v) => { const x = Number(v); return isFinite(x) ? x : null; };
async function get(p, ms = 40000) {
  const r = await fetch(API + p, { signal: AbortSignal.timeout(ms), headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json' } });
  if (!r.ok) throw new Error(`${p.split('?')[0]}: HTTP ${r.status}`);
  return r.json();
}
// a failed request is tried again twice, 3 and 10 seconds later; no more, so a busy server is not pressed
async function retry(fn) { let e; for (const wait of [0, 3000, 10000]) { if (wait) await new Promise((ok) => setTimeout(ok, wait)); try { return await fn(); } catch (x) { e = x; } } throw e; }

export function overview(j) {
  const o = (j && j.marketOverview) || {};
  return { date: n(o.marketActivityDEven), hEven: n(o.marketActivityHEven), state: String(o.marketState || ''), stateFa: String(o.marketStateTitle || ''),
    idx: n(o.indexLastValue), idxChg: n(o.indexChange), ew: n(o.indexEqualWeightedLastValue), ewChg: n(o.indexEqualWeightedChange),
    val: n(o.marketActivityQTotCap), vol: n(o.marketActivityQTotTran), trades: n(o.marketActivityZTotTran), mcap: n(o.marketValue) };
}
export function indices(j, flow) {
  return ((j && j.indexB1) || []).filter((r) => r && r.insCode && n(r.xDrNivJIdx004) > 0).map((r) => ({
    id: String(r.insCode), name: String(r.lVal30 || '').trim(), flow, val: n(r.xDrNivJIdx004), chg: n(r.indexChange), chgP: n(r.xVarIdxJRfV),
    hi: n(r.xPhNivJIdx004), lo: n(r.xPbNivJIdx004), hEven: n(r.hEven) }));
}
// bv / av: value of the bids / asks in the order book rows TSETMC publishes with the market watch (up to three), price × volume
export const MWK = ['ins', 'sym', 'cs', 'last', 'close', 'yclose', 'open', 'high', 'low', 'vol', 'val', 'trades', 'upper', 'lower', 'shares', 'bp', 'bq', 'ap', 'aq', 'hEven', 'bv', 'av'];
export function watch(j) {
  return ((j && j.marketwatch) || []).filter((m) => m && m.insCode).map((m) => {
    const L = Array.isArray(m.blDs) ? m.blDs : [], b = L[0] || {};
    let bv = 0, av = 0;
    for (const r of L) { if (!r) continue; if (n(r.pmd) > 0 && n(r.qmd) > 0) bv += r.pmd * r.qmd; if (n(r.pmo) > 0 && n(r.qmo) > 0) av += r.pmo * r.qmo; }
    return [String(m.insCode), String(m.lva || '').trim(), String(m.csv == null ? '' : m.csv).trim(), n(m.pdv), n(m.pcl), n(m.py), n(m.pf), n(m.pmx), n(m.pmn),
      n(m.qtj), n(m.qtc), n(m.ztt), n(m.pMax), n(m.pMin), n(m.ztd), n(b.pmd), n(b.qmd), n(b.pmo), n(b.qmo), n(m.hEven), bv, av];
  });
}
// fixed-income rows (treasury bills اخزا, murabaha, ijara, sukuk, participation papers): market/bondcore.js, shared with the page
export const FIRE = BC.FIRE, FIK = BC.FIK;
export const fixedIncome = BC.fixedIncome;
// the five headline indices whose line of the day is read (Index/GetIndexB1LastDay)
export const DAYIDX = ['32097828799138957', '67130298613737946', '43685683301327984', '46342955726788357', '10523825119011581'];
// [hhmm, value] points of today's index line
// (only the newest session in the answer, so a read before the open never shows the previous day's line as today's)
export function dayLine(j) {
  const R = ((j && j.indexB1) || []).filter((r) => r && n(r.xDrNivJIdx004) > 0 && n(r.hEven) != null);
  const d = Math.max(0, ...R.map((r) => n(r.dEven) || 0));
  return { d, p: R.filter((r) => (n(r.dEven) || 0) === d).map((r) => [Math.floor(r.hEven / 100), r.xDrNivJIdx004]).sort((a, b) => a[0] - b[0]) };
}
export const CTK = ['ins', 'buyIc', 'sellIc', 'buyIv', 'sellIv', 'buyNc', 'sellNc', 'buyNv', 'sellNv'];
export function clientTypes(j) {
  return ((j && j.clientTypeAllDto) || []).filter((c) => c && c.insCode != null).map((c) => [String(c.insCode), n(c.buy_CountI), n(c.sell_CountI), n(c.buy_I_Volume), n(c.sell_I_Volume),
    n(c.buy_CountN), n(c.sell_CountN), n(c.buy_N_Volume), n(c.sell_N_Volume)]);
}

/* the read file from TSETMC's raw answers. raw = {at, o1, o2, i1, i2, mw, ct, day: {insCode: answer}}: the same requests,
 * either made here or made in Iran by the Altis app (market-desktop/relay.js, market/relaycore.js: bundle.live) and sent
 * through the altis-relay release or branch, since TSETMC stopped answering GitHub's runners (2026-12-16 19:44 UTC).
 * Throws when a required feed is missing or looks broken, so a partial read is never built. */
export function fromRaw(raw, src) {
  const ov1 = overview(raw.o1), ov2 = overview(raw.o2), w = watch(raw.mw), c = raw.ct ? clientTypes(raw.ct) : [];
  if (!(ov1.date > 20000000)) throw new Error('session date missing in the market overview');
  if (w.length < 1000) throw new Error(`only ${w.length} instruments in the market watch`);
  const out = { at: raw.at || new Date().toISOString(), src: src || API, ov: { 1: ov1, 2: ov2 }, idx: [...indices(raw.i1, 1), ...indices(raw.i2, 2)],
    mw: { __p: 1, k: MWK, r: w }, fi: { __p: 1, k: FIK, r: fixedIncome(raw.mw) }, ct: c.length >= 300 ? { __p: 1, k: CTK, r: c } : null, day: {} };
  // the index lines are optional: a failed one is left out and the tile shows its longer line instead
  for (const id of DAYIDX) { try { const L = dayLine((raw.day || {})[id]); if (L.d === ov1.date && L.p.length >= 2) out.day[id] = L.p; } catch {} }
  return out;
}

// A read made when the market is closed finds TSETMC's market watch with 0 trades for every instrument: on a holiday the
// overview even names the closed day (for example 1405/10/01, a national shutdown) as its session, with no trades. The home
// page could then not be built and stayed on an old session (1405/09/25). The Altis relay file also carries each name's daily
// rows (px, fields in b.k). Then the session shown is the newest one that has daily rows for at least 100 names (the last day
// that actually traded, unless the overview's own session has them), and those rows fill the watch's prices, volume, value and
// trades. The reset watch's order book, client types and the overview's zero totals are dropped (they are not that session's).
// Returns how many rows were filled (0 when the watch already had trades, or nothing fits).
export function fillFromDaily(out, b) {
  const R = out.mw.r;
  if (R.filter((r) => r[11] > 0).length >= 100 || !b || !b.px || typeof b.px !== 'object') return 0;
  const k = Array.isArray(b.k) ? b.k : ['date', 'open', 'high', 'low', 'close', 'last', 'yclose', 'vol', 'val', 'trades'];
  const at = (f) => k.indexOf(f), F = { date: at('date'), open: at('open'), high: at('high'), low: at('low'), close: at('close'), last: at('last'), yclose: at('yclose'), vol: at('vol'), val: at('val'), trades: at('trades') };
  const count = new Map();
  for (const P of Object.values(b.px)) if (Array.isArray(P)) for (const x of P) if (Array.isArray(x) && x[F.close] > 0 && x[F.trades] > 0) count.set(x[F.date], (count.get(x[F.date]) || 0) + 1);
  const D = [...count.keys()].filter((d) => count.get(d) >= 100 && d <= out.ov[1].date).sort((a, b2) => b2 - a)[0];
  if (!D) return 0;
  let filled = 0;
  for (const r of R) {
    const P = b.px[r[0]]; if (!Array.isArray(P)) continue;
    const d = P.find((x) => Array.isArray(x) && x[F.date] === D); if (!d || !(d[F.close] > 0)) continue;
    r[3] = d[F.last]; r[4] = d[F.close]; r[5] = d[F.yclose]; r[6] = d[F.open]; r[7] = d[F.high]; r[8] = d[F.low];
    r[9] = d[F.vol]; r[10] = d[F.val]; r[11] = d[F.trades];
    r[15] = r[16] = r[17] = r[18] = null; r[20] = r[21] = 0;
    filled++;
  }
  if (!filled) return 0;
  const was = out.ov[1].date;
  for (const o of [out.ov[1], out.ov[2]]) { if (!o) continue; o.date = D; o.hEven = 123000; o.val = o.vol = o.trades = null; }
  out.src += ' · session ' + D + ' from the daily rows (' + filled + ' names; the market watch read on ' + was + ' had no trades)';
  out.fromDaily = { session: D, names: filled, readOn: was }; out.ct = null; out.day = {};
  return filled;
}

if (process.argv[1] && process.argv[1].endsWith('live.mjs')) {
  try {
    const RELAY = (() => { const i = args.indexOf('--relay'); return i >= 0 ? args[i + 1] : null; })();
    let out;
    if (RELAY) {
      // node live.mjs --relay relay-<session>-<time>.json.gz: the answers the Altis app read in Iran (bundle.live)
      const zlib = await import('node:zlib');
      const b = JSON.parse(zlib.gunzipSync(fs.readFileSync(RELAY)));
      if (!b || !b.live || !b.live.mw) throw new Error('the relay file has no market read (bundle.live)');
      out = fromRaw(b.live, (b.by === 'brsapi' ? 'brsapi ' : 'altis-relay ') + (b.at || ''));
      const f = fillFromDaily(out, b); if (f) console.log('the market watch in the relay file had no trades: ' + f + ' names filled from the daily rows of session ' + out.ov[1].date);
    } else {
      const [o1, o2, i1, i2, mw, ct] = await Promise.all([
        retry(() => get('MarketData/GetMarketOverview/1', 20000)), retry(() => get('MarketData/GetMarketOverview/2', 20000)),
        retry(() => get('Index/GetIndexB1LastAll/All/1', 20000)), retry(() => get('Index/GetIndexB1LastAll/All/2', 20000)),
        retry(() => get(MW, 60000)), retry(() => get('ClientType/GetClientTypeAll', 60000)).catch(() => null)]);
      const day = {};
      for (const id of DAYIDX) { try { day[id] = await retry(() => get('Index/GetIndexB1LastDay/' + id, 20000)); } catch {} }
      out = fromRaw({ at: new Date().toISOString(), o1, o2, i1, i2, mw, ct, day });
    }
    const ov1 = out.ov[1], w = out.mw.r, c = out.ct ? out.ct.r : [];
    fs.writeFileSync(OUT, JSON.stringify(out));
    console.log(`market live read: session ${ov1.date} ${ov1.hEven} (${ov1.stateFa}), ${w.length} instruments, ${out.idx.length} indices, ${c.length} client-type rows, ${out.fi.r.length} fixed-income rows, ${Object.keys(out.day).length} index lines → ${OUT}`);
  } catch (e) {
    console.error('market live read failed: ' + (e.message || e) + ' (no file written)');
    try { fs.unlinkSync(OUT); } catch {}
  }
}
