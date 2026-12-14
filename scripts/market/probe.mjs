#!/usr/bin/env node
// Which public TSETMC endpoints answer, and which ones a browser page may read directly (CORS). Prints status, the
// access-control header, size, top-level keys and the first characters of each answer. Read-only, one request each.
const API = 'https://cdn.tsetmc.com/api/';
const I = '46348559193224090'; // فولاد
const d = new Date(Date.now() + 3.5 * 3600e3); const ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
const C = [
  `ClosingPrice/GetClosingPriceInfo/${I}`, `BestLimits/${I}`, `ClientType/GetClientType/${I}/1/0`, `Trade/GetTrade/${I}`,
  `Instrument/GetInstrumentInfo/${I}`, `Shareholder/${I}/${ymd}`, `Shareholder/GetInstrumentShareHolderLast/${I}`,
  `ClosingPrice/GetClosingPriceDailyList/${I}/0`, `ClientType/GetClientTypeHistory/${I}`, `Codal/GetPreparedDataByInsCode/5/${I}`,
  `Codal/GetETFByInsCode/${I}`, `Instrument/GetInstrumentOptionMarketWatch/0`, `Instrument/GetInstrumentOptionMarketWatch/1`,
  `Instrument/GetInstrumentHistory/${I}/20261210`, `ClosingPrice/GetRelatedCompany/${I}`, `Instrument/GetInstrumentIdentity/${I}`,
  `Instrument/GetInstrumentSearch/فولاد`, `MarketData/GetInstrumentStatistic/${I}`, `Fund/GetETFByInsCode/${I}`,
  `Shareholder/GetShareHolderHistory/${I}`, `ClosingPrice/GetChartData/${I}/D`,
];
for (const p of C) {
  try {
    const r = await fetch(API + p, { signal: AbortSignal.timeout(25000), headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json', origin: 'https://amir6990.github.io' } });
    const t = await r.text(); let keys = '';
    try { const j = JSON.parse(t); keys = Object.keys(j).map((k) => k + (Array.isArray(j[k]) ? `[${j[k].length}]` : '')).join(','); } catch {}
    if (/OptionMarketWatch\/0/.test(p)) { try { const j = JSON.parse(t).instrumentOptMarketWatch; console.log('OPTROW ' + JSON.stringify(j[0])); console.log('OPTROW2 ' + JSON.stringify(j[Math.floor(j.length / 2)])); } catch {} }
    console.log(`== ${p}\n   ${r.status} acao=${r.headers.get('access-control-allow-origin')} len=${t.length} keys=${keys}\n   ${t.slice(0, 260).replace(/\s+/g, ' ')}`);
  } catch (e) { console.log(`== ${p}\n   failed: ${e.message}`); }
}
