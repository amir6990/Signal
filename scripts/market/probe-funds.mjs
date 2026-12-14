// Quick read of TSETMC's fund lists and market watch, to learn the fund kinds and which fields carry numbers.
// Prints a short summary only. Run on the GitHub runner (the cloud container cannot reach TSETMC).
const API = 'https://cdn.tsetmc.com/api/';
const H = { 'user-agent': 'Mozilla/5.0', accept: 'application/json' };
const get = async (p, ms = 40000) => { const r = await fetch(API + p, { signal: AbortSignal.timeout(ms), headers: H }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
const nz = (a, k) => a.filter((x) => x[k] && x[k] !== 0).length;
for (const t of [3, 4, 5, 6, 7, 11, 12, 13, 16]) {
  try {
    const f = (await get('Fund/GetFunds/' + t)).funds || [];
    const keys = [...new Set(f.flatMap((x) => Object.keys(x)))];
    console.log(`KIND ${t} n=${f.length} fundType=${[...new Set(f.map((x) => x.fundType))]} fixIncome=${[...new Set(f.map((x) => x.fixIncome))]}`);
    console.log(`KIND ${t} names: ${f.slice(0, 6).map((x) => (x.mfName || '').trim()).join(' | ')}`);
    console.log(`KIND ${t} nonzero: netAsset ${nz(f, 'netAsset')} navRed ${nz(f, 'navRed')} d1 ${nz(f, 'day1Return')} d30 ${nz(f, 'day30Return')} d365 ${nz(f, 'day365Return')} first ${nz(f, 'dayFirstReturn')} stock ${nz(f, 'portfolioStock')} bond ${nz(f, 'portfolioBond')} est ${nz(f, 'estimatedEarningRate')} guar ${nz(f, 'guaranteedEarningRate')} profits ${f.filter((x) => x.fundProfits && x.fundProfits.length).length} stats ${f.filter((x) => x.stats).length} recordDate ${[...new Set(f.map((x) => String(x.recordDate).slice(0, 10)))].slice(0, 4)}`);
    if (keys.length) console.log(`KIND ${t} keys: ${keys.join(',')}`);
    const rich = f.find((x) => x.day30Return && x.netAsset) || f[0];
    if (rich && [4, 6, 7].includes(t)) console.log(`KREC ${t} ` + JSON.stringify(rich).slice(0, 2500));
  } catch (e) { console.log(`KIND ${t}: ${e.message}`); }
}
try {
  const j = await get('ClosingPrice/GetMarketWatch?market=0&industrialGroup=&showTraded=false&withBestLimits=false&hEven=0&RefID=0', 90000);
  const rows = j.marketwatch || j.marketWatch || Object.values(j).find(Array.isArray) || [];
  console.log(`MW rows=${rows.length} topkeys=${Object.keys(j)} rowkeys=${Object.keys(rows[0] || {}).join(',')}`);
  for (const k of ['flow', 'cgrValCot', 'lVal18AFC', 'insCode']) if (rows[0] && k in rows[0]) console.log(`MW has ${k}`);
  const by = {}; for (const r of rows) { const key = `${r.flow ?? '?'}/${r.cgrValCot ?? '?'}`; by[key] = (by[key] || 0) + 1; }
  console.log('MW flow/cgrValCot counts ' + JSON.stringify(by));
  const f7 = rows.filter((r) => String(r.flow) === '7' || String(r.flow) === '6');
  console.log('MW flow6/7 sample ' + JSON.stringify(f7.slice(0, 3)).slice(0, 2500));
} catch (e) { console.log('MW ' + e.message); }
