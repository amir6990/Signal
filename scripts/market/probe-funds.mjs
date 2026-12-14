// Quick check on the runner: a few fund registration numbers per kind, for the screenshot list.
const API = 'https://cdn.tsetmc.com/api/';
for (const k of [6, 4, 5]) {
  try { const r = await fetch(API + 'Fund/GetFunds/' + k, { signal: AbortSignal.timeout(60000), headers: { 'user-agent': 'Mozilla/5.0' } }); const j = await r.json();
    const f = (j.funds || []).sort((a, b) => b.netAsset - a.netAsset).slice(0, 3); console.log('REG ' + k + ' ' + f.map((x) => x.regNo + ':' + x.mfName).join(' | ')); } catch (e) { console.log('REG ' + k + ' ' + e.message); }
}
