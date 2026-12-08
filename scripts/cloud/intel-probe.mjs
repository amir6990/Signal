// Economic Intelligence phase 0: which official / macro / sanctions sources answer GitHub's servers?
// Writes docs/intel/probe-result.json (no secrets). A 401/403 from an API that needs a key still proves the host is reachable.
import fs from 'node:fs';
const U = {
  // Iran official and market institutions
  cbi_home: 'https://www.cbi.ir/', cbi_tsd: 'https://tsd.cbi.ir/', cbi_inflation: 'https://www.cbi.ir/Inflation/Inflation_FA.aspx',
  sci_amar: 'https://amar.org.ir/', sci_www: 'https://www.amar.org.ir/', sci_new: 'https://www.sci.org.ir/',
  codal: 'https://www.codal.ir/', codal_search: 'https://search.codal.ir/api/search/v2/q?PageNumber=1',
  ime: 'https://www.ime.co.ir/', seo: 'https://www.seo.ir/', ifb: 'https://www.ifb.ir/', mefa: 'https://www.mefa.ir/',
  iccima_pmi: 'https://iccima.ir/', majlis_research: 'https://rc.majlis.ir/', irna_rss: 'https://www.irna.ir/rss/tp/20',
  // global macro (no key)
  fred_dxy_broad: 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=DTWEXBGS', fred_us10: 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS10',
  fred_brent: 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=DCOILBRENTEU', fred_vix: 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=VIXCLS',
  fred_hy_spread: 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=BAMLH0A0HYM2', fred_breakeven: 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=T10YIE',
  imf_datamapper: 'https://www.imf.org/external/datamapper/api/v1/PCPIPCH/IRN', worldbank: 'https://api.worldbank.org/v2/country/IRN/indicator/FP.CPI.TOTL.ZG?format=json',
  ecb_data: 'https://data-api.ecb.europa.eu/service/data/EXR/D.USD.EUR.SP00.A?lastNObservations=5&format=csvdata', bis_policy: 'https://stats.bis.org/api/v2/data/dataflow/BIS/WS_CBPOL/1.0/D.US?lastNObservations=3&format=csv',
  eia_api: 'https://api.eia.gov/v2/', opec_basket: 'https://www.opec.org/basket/basketDayArchives.xml',
  fed_rss: 'https://www.federalreserve.gov/feeds/press_all.xml', ecb_rss: 'https://www.ecb.europa.eu/rss/press.html',
  // sanctions and trade
  ofac_recent: 'https://ofac.treasury.gov/recent-actions', ofac_rss: 'https://ofac.treasury.gov/media/3231/download?inline', ofac_sdn_api: 'https://sanctionslist.ofac.treas.gov/api/PublicationPreview/exports/SDN.CSV',
  eu_sanctions: 'https://webgate.ec.europa.eu/fsd/fsf/public/files/csvFullSanctionsList_1_1/content', un_sc_list: 'https://scsanctions.un.org/resources/xml/en/consolidated.xml',
  // AI service for the analyst (401 without a key = reachable)
  anthropic_api: 'https://api.anthropic.com/v1/models',
};
const out = { at: new Date().toISOString(), runner: 'github-actions ubuntu-latest', results: {} };
await Promise.all(Object.entries(U).map(async ([k, u]) => { const t = Date.now(); try { const r = await fetch(u, { signal: AbortSignal.timeout(25000), headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', accept: '*/*' } }); const b = await r.text(); out.results[k] = { url: u, ok: r.ok, status: r.status, ms: Date.now() - t, bytes: b.length, type: r.headers.get('content-type'), head: b.slice(0, 80).replace(/\s+/g, ' ') }; } catch (e) { out.results[k] = { url: u, ok: false, ms: Date.now() - t, err: String(e.cause && e.cause.code || e.message).slice(0, 100) }; } }));
fs.mkdirSync('docs/intel', { recursive: true }); fs.writeFileSync('docs/intel/probe-result.json', JSON.stringify(out, null, 1)); console.log(JSON.stringify(out, null, 1));
