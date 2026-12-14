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

// Funds, indices, futures and the commodity exchange: which answer the runner, and which a browser page may read (acao).
const T2 = ['Index/GetIndexB1LastAll/All/2', 'MarketData/GetMarketOverview/2'];
// fund lists by type code: count, the type field and the first fund in full (once)
let full = false;
for (let t = 0; t <= 16; t++) {
  try {
    const r = await fetch(API + 'Fund/GetFunds/' + t, { signal: AbortSignal.timeout(25000), headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json' } });
    if (!r.ok) { console.log(`FUNDS ${t}: ${r.status}`); continue; }
    const f = (await r.json()).funds || [];
    console.log(`FUNDS ${t}: ${f.length} types=${[...new Set(f.map((x) => x.fundType))].join(',')} first=${f[0] ? f[0].name || f[0].regNo : ''}`);
    if (f.length && !full) { full = true; console.log('FUNDREC ' + JSON.stringify(f[0])); }
  } catch (e) { console.log(`FUNDS ${t}: ${e.message}`); }
}
const show = async (label, url, init) => {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(25000), ...init, headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json', origin: 'https://amir6990.github.io', ...(init && init.headers) } });
    const t = await r.text(); let keys = '';
    try { const j = JSON.parse(t); keys = Object.keys(j).map((k) => k + (Array.isArray(j[k]) ? `[${j[k].length}]` : '')).join(','); } catch {}
    console.log(`== ${label}\n   ${r.status} acao=${r.headers.get('access-control-allow-origin')} len=${t.length} keys=${keys}\n   ${t.slice(0, 600).replace(/\s+/g, ' ')}`);
  } catch (e) { console.log(`== ${label}\n   failed: ${e.message}`); }
};
for (const p of T2) await show(p, API + p);
const FP = 'https://www.fipiran.com/services/';
const fpH = { 'content-type': 'application/json', referer: 'https://www.fipiran.com/' };
await show('fipiran fundcompare', FP + 'fund/fundcompare/', { method: 'POST', headers: fpH, body: JSON.stringify({ regNos: [], showMarketMakers: false }) });
await show('fipiran fundtype', FP + 'fund/fundtype', { headers: fpH });
await show('fipiran averagereturns', FP + 'fund/averagereturns', { headers: fpH });
await show('fipiran getfundchart 11315', FP + 'chart/getfundchart?regno=11315&groupId=0&showAll=true', { headers: fpH });
const IME = 'https://www.ime.co.ir/SubSystems/IME/Services/Home/imedata.asmx/';
const imeH = { 'content-type': 'application/json; charset=utf-8' };
await show('ime GetHajmArzeshMoamelatDateGrid', IME + 'GetHajmArzeshMoamelatDateGrid', { method: 'POST', headers: imeH, body: JSON.stringify({ Language: 8, GregorianFromDate: '1405/09/13', GregorianToDate: '1405/09/23' }) });
await show('ime GetAmareMoamelatList', IME + 'GetAmareMoamelatList', { method: 'POST', headers: imeH, body: JSON.stringify({ Language: 8, fari: false, GregorianFromDate: '1405/09/22', GregorianToDate: '1405/09/23', MainCat: 0, Cat: 0, SubCat: 0, Producer: 0 }) });
await show('iee GetTradesStatistics', 'https://webapi.iee.ir/api/PhysicalMarket/GetTradesStatistics?PageNumber=1&PageSize=5&FromDate=1405/09/22&ToDate=1405/09/23&Lang=fa');
