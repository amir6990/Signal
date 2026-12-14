#!/usr/bin/env node
/* =====================================================================
 * MARKET DASHBOARD · LIVE READ — one read of TSETMC's public market feeds, for scripts/mobile/marketdash.mjs.
 *
 * Runs on the GitHub runner (TSETMC answers there; it does not answer the cloud sandbox). Five requests per run,
 * the same public endpoints the apps already use, nothing behind a sign-in:
 *   MarketData/GetMarketOverview/1 and /2   session date and time, market state, official totals and market value
 *                                           (bourse and Farabourse)
 *   Index/GetIndexB1LastAll/All/1 and /2     every headline and industry index: value, change, high, low
 *   ClosingPrice/GetMarketWatch              every instrument: prices, volume, value, trades, the day's allowed price
 *                                           range (pMax / pMin), shares outstanding (ztd) and the first row of the order book
 *   ClientType/GetClientTypeAll              individual and institutional buyer and seller counts and volumes (no values:
 *                                           TSETMC publishes the money values only per instrument, after the session settles)
 *
 * Writes a compact JSON file (default /tmp/marketlive.json). It is an input of the build, not a published file.
 * Nothing is written when a required feed fails or looks broken, so marketdash.mjs never mixes a partial read in.
 *
 *   node scripts/mobile/marketlive.mjs [--out /tmp/marketlive.json]
 * ===================================================================== */
import fs from 'node:fs';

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
export const MWK = ['ins', 'sym', 'cs', 'last', 'close', 'yclose', 'open', 'high', 'low', 'vol', 'val', 'trades', 'upper', 'lower', 'shares', 'bp', 'bq', 'ap', 'aq', 'hEven'];
export function watch(j) {
  return ((j && j.marketwatch) || []).filter((m) => m && m.insCode).map((m) => {
    const b = Array.isArray(m.blDs) && m.blDs[0] ? m.blDs[0] : {};
    return [String(m.insCode), String(m.lva || '').trim(), String(m.csv == null ? '' : m.csv).trim(), n(m.pdv), n(m.pcl), n(m.py), n(m.pf), n(m.pmx), n(m.pmn),
      n(m.qtj), n(m.qtc), n(m.ztt), n(m.pMax), n(m.pMin), n(m.ztd), n(b.pmd), n(b.qmd), n(b.pmo), n(b.qmo), n(m.hEven)];
  });
}
export const CTK = ['ins', 'buyIc', 'sellIc', 'buyIv', 'sellIv', 'buyNc', 'sellNc', 'buyNv', 'sellNv'];
export function clientTypes(j) {
  return ((j && j.clientTypeAllDto) || []).filter((c) => c && c.insCode != null).map((c) => [String(c.insCode), n(c.buy_CountI), n(c.sell_CountI), n(c.buy_I_Volume), n(c.sell_I_Volume),
    n(c.buy_CountN), n(c.sell_CountN), n(c.buy_N_Volume), n(c.sell_N_Volume)]);
}

if (process.argv[1] && process.argv[1].endsWith('marketlive.mjs')) {
  try {
    const [o1, o2, i1, i2, mw, ct] = await Promise.all([
      retry(() => get('MarketData/GetMarketOverview/1', 20000)), retry(() => get('MarketData/GetMarketOverview/2', 20000)),
      retry(() => get('Index/GetIndexB1LastAll/All/1', 20000)), retry(() => get('Index/GetIndexB1LastAll/All/2', 20000)),
      retry(() => get(MW, 60000)), retry(() => get('ClientType/GetClientTypeAll', 60000)).catch(() => null)]);
    const ov1 = overview(o1), ov2 = overview(o2), w = watch(mw), c = ct ? clientTypes(ct) : [];
    if (!(ov1.date > 20000000)) throw new Error('session date missing in the market overview');
    if (w.length < 1000) throw new Error(`only ${w.length} instruments in the market watch`);
    const out = { at: new Date().toISOString(), src: API, ov: { 1: ov1, 2: ov2 }, idx: [...indices(i1, 1), ...indices(i2, 2)],
      mw: { __p: 1, k: MWK, r: w }, ct: c.length >= 300 ? { __p: 1, k: CTK, r: c } : null };
    fs.writeFileSync(OUT, JSON.stringify(out));
    console.log(`market live read: session ${ov1.date} ${ov1.hEven} (${ov1.stateFa}), ${w.length} instruments, ${out.idx.length} indices, ${c.length} client-type rows → ${OUT}`);
  } catch (e) {
    console.error('market live read failed: ' + (e.message || e) + ' (no file written)');
    try { fs.unlinkSync(OUT); } catch {}
  }
}
