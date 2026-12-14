// Quick checks on the runner (the cloud container cannot reach TSETMC): what the market watch's eps and pe columns are,
// the fields of a symbol's EPS block and of its Codal letters. Prints a short summary only.
const API = 'https://cdn.tsetmc.com/api/';
const H = { 'user-agent': 'Mozilla/5.0', accept: 'application/json' };
const get = async (p, ms = 40000) => { const r = await fetch(API + p, { signal: AbortSignal.timeout(ms), headers: H }); if (!r.ok) throw new Error(String(r.status)); return { j: await r.json(), acao: r.headers.get('access-control-allow-origin') }; };
try {
  const { j, acao } = await get('ClosingPrice/GetMarketWatch?market=0&industrialGroup=&showTraded=false&withBestLimits=false&hEven=0&RefID=0', 90000);
  const rows = j.marketwatch || [];
  console.log(`MW acao=${acao} rows=${rows.length} withEps=${rows.filter((r) => r.eps).length} withPe=${rows.filter((r) => r.pe != null).length}`);
  const pick = rows.filter((r) => r.eps && r.pcl > 0 && (r.flow === 1 || r.flow === 2)).sort((a, b) => b.qtc - a.qtc).slice(0, 6);
  for (const r of pick) {
    let info = {};
    try { info = (await get('Instrument/GetInstrumentInfo/' + r.insCode)).j.instrumentInfo || {}; } catch (e) { info = { err: e.message }; }
    console.log(`CMP ${r.lva} mw.eps=${r.eps} mw.pe=${r.pe} pcl=${r.pcl} pcl/eps=${(r.pcl / r.eps).toFixed(2)} | info.eps=${JSON.stringify(info.eps)} zTitad=${info.zTitad} sector=${JSON.stringify(info.sector)}`);
  }
  if (pick[0]) {
    const c = (await get('Codal/GetPreparedDataByInsCode/30/' + pick[0].insCode)).j;
    const L = c.preparedData || [];
    console.log(`CODAL n=${L.length} keys=${Object.keys(L[0] || {}).join(',')}`);
    console.log('CODAL titles ' + L.slice(0, 30).map((x) => x.title).join(' || ').slice(0, 3000));
    console.log('CODAL rec ' + JSON.stringify(L[0]).slice(0, 1200));
  }
} catch (e) { console.log('MW ' + e.message); }
