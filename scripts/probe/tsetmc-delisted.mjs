// One-off, read-only probe (2026-12-08, data-foundation thread): can TSETMC list instruments that are no longer in today's feed (delisted /
// expired), and does it serve fundamentals (EPS, P/E, share counts)? Runs on a GitHub runner (TSETMC is unreachable from the sandbox).
// Prints JSON to the job log and writes nothing to the repo.
const B = 'https://cdn.tsetmc.com/api/';
const get = async (p, ms = 30000, n = 3) => { for (let i = 1; ; i++) { const r = await get1(p, ms); if (r.status || i >= n) return r; await new Promise(z => setTimeout(z, 3000 * i)); } };
const get1 = async (p, ms) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); try { const r = await fetch(p.startsWith('http') ? p : B + p, { signal: c.signal, headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json,text/plain,*/*' } }); const tx = await r.text(); let j = null; try { j = JSON.parse(tx); } catch (e) {} return { status: r.status, j, bytes: tx.length, head: tx.slice(0, 300) }; } catch (e) { return { status: 0, j: null, head: String(e.message || e) + ' | ' + String(e.cause && (e.cause.code || e.cause.message) || '') }; } finally { clearTimeout(t); } };
const show = (k, o) => console.log(k, JSON.stringify(o).slice(0, 1800));
const all = await get('ClientType/GetClientTypeAll');
const live = new Set((all.j && all.j.clientType || []).map(x => String(x.insCode)));
show('live universe', { status: all.status, n: live.size });
// 1) search: does it return inactive instruments?
const searches = {};
for (const q of ['ح', 'ض', 'ط', 'فولاد', 'وبملت', 'خودرو', 'شپنا', 'سیمرغ', 'ایران خودرو']) {
  const r = await get('Instrument/GetInstrumentSearch/' + encodeURIComponent(q));
  const list = (r.j && r.j.instrumentSearch) || [];
  const notLive = list.filter(x => !live.has(String(x.insCode)));
  searches[q] = { status: r.status, n: list.length, notLive: notLive.length, sample: notLive.slice(0, 5), keys: list[0] && Object.keys(list[0]) };
  show('search ' + q, searches[q]);
}
// 2) pick a handful of codes: one live, plus every not-live code the searches found
const dead = [...new Set(Object.values(searches).flatMap(s => s.sample).map(x => x.insCode))].slice(0, 6);
const probeCodes = ['46348559193224090' /* فولاد */, ...dead].filter(Boolean);
for (const code of probeCodes) {
  const o = {};
  for (const [k, p] of [['identity', 'Instrument/GetInstrumentIdentity/' + code], ['info', 'Instrument/GetInstrumentInfo/' + code], ['shareChange', 'Instrument/GetInstrumentShareChange/' + code], ['closing', 'ClosingPrice/GetClosingPriceDailyList/' + code + '/0'], ['clientHist', 'ClientType/GetClientTypeHistory/' + code]]) {
    const r = await get(p); const rows = r.j && (r.j.closingPriceDaily || r.j.clientType || r.j.instrumentShareChange);
    o[k] = { s: r.status, bytes: r.bytes, rows: Array.isArray(rows) ? rows.length : undefined, first: Array.isArray(rows) ? rows[0] : undefined, last: Array.isArray(rows) ? rows[rows.length - 1] : undefined, head: r.j ? JSON.stringify(r.j).slice(0, 900) : r.head };
  }
  show('code ' + code, o);
}
// 3) other discovery endpoints
for (const p of ['Instrument/GetInstrumentOptionMarketWatch/0', 'Instrument/GetInstrumentGroupList', 'Instrument/GetInstrumentSelectedList', 'MarketData/GetMarketOverview/1', 'Index/GetIndexList', 'ClosingPrice/GetMarketWatch?market=0&paperTypes[0]=1&showTraded=false&withBestLimits=true', 'Instrument/GetInstrumentInfo/46348559193224090']) {
  const r = await get(p); show('ep ' + p, { s: r.status, bytes: r.bytes, head: r.j ? JSON.stringify(r.j).slice(0, 700) : r.head });
}
// 4) old site + Codal
for (const u of ['http://old.tsetmc.com/tsev2/data/InstTradeHistory.aspx?i=46348559193224090&Top=5&A=0', 'http://old.tsetmc.com/tsev2/data/MarketWatchPlus.aspx?h=0&r=0', 'http://old.tsetmc.com/Loader.aspx?ParTree=15131F', 'https://search.codal.ir/api/search/v2/q?&Audited=true&AuditorRef=-1&Category=-1&Childs=true&CompanyState=-1&CompanyType=-1&Consolidatable=true&IsNotAudited=false&Length=-1&LetterType=-1&Mains=true&NotAudited=true&NotConsolidatable=true&PageNumber=1&Publisher=false&TracingNo=-1&search=true', 'https://www.codal.ir/', 'https://tsetmc.com/', 'https://www.rahavard365.com/']) {
  const r = await get(u); show('ext ' + u.slice(0, 80), { s: r.status, bytes: r.bytes, head: r.head });
}
