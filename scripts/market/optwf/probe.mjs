#!/usr/bin/env node
// What TSETMC keeps of expired option contracts, for the historical walk-forward of the option scanner.
// Read-only probe: prints status, sizes and sample records. Commits nothing.
const API = 'https://cdn.tsetmc.com/api/';
const H = { 'user-agent': 'Mozilla/5.0', accept: 'application/json' };
async function get(p) {
  try { const r = await fetch(API + p, { signal: AbortSignal.timeout(40000), headers: H }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, t, j }; }
  catch (e) { return { s: 0, t: String(e.message), j: null }; }
}
const keys = (j) => j && typeof j === 'object' ? Object.keys(j).map((k) => k + (Array.isArray(j[k]) ? `[${j[k].length}]` : '')).join(',') : '';
const show = (lab, r, n = 600) => console.log(`== ${lab}\n   ${r.s} len=${r.t.length} keys=${keys(r.j)}\n   ${r.t.slice(0, n).replace(/\s+/g, ' ')}`);
const arr = (j) => j ? Object.values(j).find(Array.isArray) || [] : [];

// 1. all instruments of a past day: does it include options, and which fields
for (const d of ['20261209', '20260601', '20250601', '20230601']) {
  const r = await get('ClosingPrice/GetInstrmentsHistoryInDay/' + d); const a = arr(r.j);
  const opt = a.filter((x) => /^[ضط]/.test(String(x.lVal18AFC || x.insName || x.lVal30 || '')) || /اختیار/.test(JSON.stringify(x)));
  console.log(`== HistoryInDay ${d}: ${r.s} len=${r.t.length} keys=${keys(r.j)} rows=${a.length} optionLike=${opt.length}`);
  if (a[0]) console.log('   ROW0 ' + JSON.stringify(a[0]));
  if (opt[0]) console.log('   OPT0 ' + JSON.stringify(opt[0]));
  if (opt[1]) console.log('   OPT1 ' + JSON.stringify(opt[opt.length >> 1]));
  if (!a.length) console.log('   ' + r.t.slice(0, 300));
}
// 2. today's option watch for a live contract and its underlying
const w = await get('Instrument/GetInstrumentOptionMarketWatch/0'); const W = (w.j && w.j.instrumentOptMarketWatch) || [];
console.log(`== OptionMarketWatch/0: ${w.s} rows=${W.length}`); if (W[0]) console.log('   W0 ' + JSON.stringify(W[0]));
const ua = W[0] && String(W[0].uaInsCode), oc = W[0] && String(W[0].insCode_C || W[0].insCode_P);
if (ua) {
  show('OptionByInstrumentID ' + ua, await get('Instrument/GetInstrumentOptionByInstrumentID/' + ua), 900);
  show('InstrumentInfo option ' + oc, await get('Instrument/GetInstrumentInfo/' + oc), 1500);
  show('InstrumentIdentity option ' + oc, await get('Instrument/GetInstrumentIdentity/' + oc), 900);
}
// 3. search by an option prefix: does it list expired contracts too
for (const q of ['ضهرم', 'طهرم', 'ضخود']) {
  const r = await get('Instrument/GetInstrumentSearch/' + encodeURIComponent(q)); const a = arr(r.j);
  console.log(`== Search ${q}: ${r.s} rows=${a.length} keys=${keys(r.j)}`); a.slice(0, 3).forEach((x) => console.log('   ' + JSON.stringify(x)));
  const last = a[a.length - 1]; if (last) console.log('   LAST ' + JSON.stringify(last));
}
// 4. an expired contract from the 2026-06-01 day list: its daily history, info and the order book of a past day
{
  const r = await get('ClosingPrice/GetInstrmentsHistoryInDay/20260601'); const a = arr(r.j);
  const o = a.find((x) => /^ض/.test(String(x.lVal18AFC || '')) && (x.qTotTran5J || x.zTotTran)) || a.find((x) => /^ض/.test(String(x.lVal18AFC || '')));
  const ins = o && String(o.insCode);
  if (ins) {
    console.log('== expired candidate ' + JSON.stringify(o));
    const h = await get(`ClosingPrice/GetClosingPriceDailyList/${ins}/0`); const ha = arr(h.j);
    console.log(`== DailyList ${ins}: ${h.s} rows=${ha.length}`); if (ha[0]) console.log('   FIRST ' + JSON.stringify(ha[ha.length - 1]) + '\n   LAST ' + JSON.stringify(ha[0]));
    show('InstrumentInfo expired', await get('Instrument/GetInstrumentInfo/' + ins), 1500);
    show('BestLimits expired 20260601', await get(`BestLimits/${ins}/20260601`), 900);
    show('ClosingPriceDaily expired 20260601', await get(`ClosingPrice/GetClosingPriceDaily/${ins}/20260601`), 700);
  }
}
// 5. old tsetmc pages that once listed every instrument
for (const u of ['https://old.tsetmc.com/tsev2/data/search.aspx?skey=%D8%B6%D9%87%D8%B1%D9%85', 'https://www.tsetmc.com/tsev2/data/search.aspx?skey=%D8%B6%D9%87%D8%B1%D9%85']) {
  try { const r = await fetch(u, { signal: AbortSignal.timeout(25000), headers: H }); const t = await r.text(); console.log(`== ${u}\n   ${r.status} len=${t.length} ${t.slice(0, 400).replace(/\s+/g, ' ')}`); } catch (e) { console.log(`== ${u} failed ${e.message}`); }
}
