// Daily desk job, step 1: the latest daily rows from TSETMC for the names in the panel, in the same file format as
// scripts/research/fullhist.mjs (px/<insCode>.json.gz with keys k and rows r), so run/extend.py can append them.
// Also asks TSETMC for the date of the latest session (market overview) and writes fetch-report.json.
// Usage: node fetch-recent.mjs <state.json from run/state.py> <out dir> [rows per name, default 30]
// Bounded so a slow TSETMC evening cannot hold the job (seen 2026-12-16: a run waited more than 20 minutes here):
//   - no market overview, or no session after the panel's last one: no price is fetched (check.py then stops or skips the run);
//   - the whole fetch stops after FETCH_BUDGET_MIN minutes (default 25), and after the first 20 names if none of them arrived.
// Names not tried are counted as failed, so check.py refuses to publish a partial day and the previous desk stays.
// Nothing here touches the repository; the caller decides what is published.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const [, , STATE, OUT, COUNT = '30'] = process.argv;
const API = 'https://cdn.tsetmc.com/api/', HDR = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept': 'application/json', 'Referer': 'https://www.tsetmc.com/', 'Origin': 'https://www.tsetmc.com' };
const K = ['date', 'open', 'high', 'low', 'close', 'last', 'yclose', 'vol', 'val', 'trades'];
const sleep = ms => new Promise(r => setTimeout(r, ms)), n = v => { v = Number(v); return Number.isFinite(v) ? v : 0; };
async function getJson(url) {
  for (let i = 0; i < 3; i++) {
    // the 30-second limit covers the body too: TSETMC can send the headers and then stall (seen 2026-12-16 and 17, when a run
    // waited two hours on one name until GitHub cancelled it)
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), 30e3);
    try { const r = await fetch(url, { headers: HDR, signal: ac.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status); return JSON.parse(await r.text()); }
    catch (e) { if (i === 2) throw e; await sleep(3000 * (i + 1) * (i + 1)); }
    finally { clearTimeout(to); } }
}
const st = JSON.parse(fs.readFileSync(STATE, 'utf8')); fs.mkdirSync(path.join(OUT, 'px'), { recursive: true });
const ov = await getJson(API + 'MarketData/GetMarketOverview/1').catch(e => ({ err: String(e.message || e) }));
const session = n(ov && ov.marketOverview && ov.marketOverview.marketActivityDEven) || null;
// a closed day: the overview names it as the session but nothing traded at all (check.py then sees no new session)
const closedDay = !!(session && ov.marketOverview && ov.marketOverview.marketActivityZTotTran === 0);
let ok = 0, i = 0, stop = ''; const fail = {}, latest = {}, T0 = Date.now(), BUDGET = (Number(process.env.FETCH_BUDGET_MIN) || 25) * 60e3;
if (!session) stop = 'no market overview';
else if (Number(st.last) >= session) stop = 'no session after ' + st.last;
async function worker() {
  while (i < st.codes.length && !stop) {
    if (Date.now() - T0 > BUDGET) { stop = 'time budget'; break; }
    if (i >= 20 && ok === 0) { stop = 'none of the first 20 names arrived'; break; }
    const code = st.codes[i++];
    try { let rows = (await getJson(API + 'ClosingPrice/GetClosingPriceDailyList/' + code + '/' + COUNT)).closingPriceDaily || [];
      const r = rows.map(d => [n(d.dEven), n(d.priceFirst), n(d.priceMax), n(d.priceMin), n(d.pClosing), n(d.pDrCotVal), n(d.priceYesterday), n(d.qTotTran5J), n(d.qTotCap), n(d.zTotTran)]).filter(x => x[4] > 0 && x[2] > 0).sort((a, b) => a[0] - b[0]);
      fs.writeFileSync(path.join(OUT, 'px', code + '.json.gz'), zlib.gzipSync(JSON.stringify({ insCode: code, k: K, r })));
      if (r.length) { const d = r[r.length - 1][0]; latest[d] = (latest[d] || 0) + 1; } ok++; }
    catch (e) { fail[code] = String(e.message || e).slice(0, 120); }
    await sleep(400); }
}
await Promise.all([worker(), worker()]);
// a stop for lack of a new session is not a failure (check.py exits 3); any other stop leaves the untried names as failed
const untried = stop && session && Number(st.last) < session ? st.codes.slice(i) : [];
for (const c of untried) fail[c] = 'not tried: ' + stop;
const rep = { at: new Date().toISOString(), panelLast: st.last, session, overviewError: ov && ov.err || null, stopped: stop || null, asked: st.codes.length, ok, failed: Object.keys(fail).length, failures: fail, latestRowDates: latest, closedDay };
fs.writeFileSync(path.join(OUT, 'fetch-report.json'), JSON.stringify(rep, null, 1));
console.log('session', session, 'stopped', stop || '-', 'asked', rep.asked, 'ok', ok, 'failed', rep.failed, 'latest rows', JSON.stringify(latest));
