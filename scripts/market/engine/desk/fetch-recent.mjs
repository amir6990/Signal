// Daily desk job, step 1: the latest daily rows from TSETMC for the names in the panel, in the same file format as
// scripts/research/fullhist.mjs (px/<insCode>.json.gz with keys k and rows r), so run/extend.py can append them.
// Also asks TSETMC for the date of the latest session (market overview) and writes fetch-report.json.
// Usage: node fetch-recent.mjs <state.json from run/state.py> <out dir> [rows per name, default 30]
// Nothing here touches the repository; the caller decides what is published.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const [, , STATE, OUT, COUNT = '30'] = process.argv;
const API = 'https://cdn.tsetmc.com/api/', HDR = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept': 'application/json', 'Referer': 'https://www.tsetmc.com/', 'Origin': 'https://www.tsetmc.com' };
const K = ['date', 'open', 'high', 'low', 'close', 'last', 'yclose', 'vol', 'val', 'trades'];
const sleep = ms => new Promise(r => setTimeout(r, ms)), n = v => { v = Number(v); return Number.isFinite(v) ? v : 0; };
async function getJson(url) {
  for (let i = 0; i < 3; i++) {
    try { const ac = new AbortController(), to = setTimeout(() => ac.abort(), 60e3); const r = await fetch(url, { headers: HDR, signal: ac.signal }); clearTimeout(to);
      if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
    catch (e) { if (i === 2) throw e; await sleep(3000 * (i + 1) * (i + 1)); } }
}
const st = JSON.parse(fs.readFileSync(STATE, 'utf8')); fs.mkdirSync(path.join(OUT, 'px'), { recursive: true });
const ov = await getJson(API + 'MarketData/GetMarketOverview/1').catch(e => ({ err: String(e.message || e) }));
const session = n(ov && ov.marketOverview && ov.marketOverview.marketActivityDEven) || null;
let ok = 0, i = 0; const fail = {}, latest = {};
async function worker() {
  while (i < st.codes.length) { const code = st.codes[i++];
    try { let rows = (await getJson(API + 'ClosingPrice/GetClosingPriceDailyList/' + code + '/' + COUNT)).closingPriceDaily || [];
      const r = rows.map(d => [n(d.dEven), n(d.priceFirst), n(d.priceMax), n(d.priceMin), n(d.pClosing), n(d.pDrCotVal), n(d.priceYesterday), n(d.qTotTran5J), n(d.qTotCap), n(d.zTotTran)]).filter(x => x[4] > 0 && x[2] > 0).sort((a, b) => a[0] - b[0]);
      fs.writeFileSync(path.join(OUT, 'px', code + '.json.gz'), zlib.gzipSync(JSON.stringify({ insCode: code, k: K, r })));
      if (r.length) { const d = r[r.length - 1][0]; latest[d] = (latest[d] || 0) + 1; } ok++; }
    catch (e) { fail[code] = String(e.message || e).slice(0, 120); }
    await sleep(400); }
}
await Promise.all([worker(), worker()]);
const rep = { at: new Date().toISOString(), panelLast: st.last, session, overviewError: ov && ov.err || null, asked: st.codes.length, ok, failed: Object.keys(fail).length, failures: fail, latestRowDates: latest };
fs.writeFileSync(path.join(OUT, 'fetch-report.json'), JSON.stringify(rep, null, 1));
console.log('session', session, 'asked', rep.asked, 'ok', ok, 'failed', rep.failed, 'latest rows', JSON.stringify(latest));
