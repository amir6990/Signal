// Phase 1 (Amir, 2026-12-13): one-time FULL daily price history from TSETMC for every active symbol of the watch list,
// for research and walk-forward testing only. Nothing here is read by the app; the app keeps its 1,250-session store.
// Usage: node fullhist.mjs <stocks.json> <stocks-base dir> <out dir> [maxMinutes]
// Out dir (branch research/fullhist): px/<insCode>.json.gz  {sym, insCode, k, r, at, req}, audit.json, progress.json
// Throttled: 2 requests in flight, 0.6 s apart, 3 tries each with back-off. Resumes: a symbol fetched in the last 30 days is skipped.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const [, , STOCKS, BASEDIR, OUT, MAXMIN = '50'] = process.argv;
const T0 = Date.now(), BUDGET = +MAXMIN * 60e3, API = 'https://cdn.tsetmc.com/api/ClosingPrice/GetClosingPriceDailyList/';
const HDR = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept': 'application/json', 'Referer': 'https://www.tsetmc.com/', 'Origin': 'https://www.tsetmc.com' };
const K = ['date', 'open', 'high', 'low', 'close', 'last', 'yclose', 'vol', 'val', 'trades'];
const sleep = ms => new Promise(r => setTimeout(r, ms)), log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
fs.mkdirSync(path.join(OUT, 'px'), { recursive: true });
const S = JSON.parse(fs.readFileSync(STOCKS, 'utf8')).stores['hub.sigstocks.v1'];
const watch = (S.watch || []).filter(w => w.insCode && w.active !== false);
// what the app stores today (to measure what the 1,250 cap leaves out)
const stored = {}; for (const f of fs.readdirSync(BASEDIR).filter(f => /^stocks(-base)?(-\d+)?\.json$/.test(f))) {
  let D; try { D = JSON.parse(fs.readFileSync(path.join(BASEDIR, f), 'utf8')).stores['hub.sigstocks.v1'].data || {}; } catch (e) { continue; }
  for (const k of Object.keys(D)) { const px = D[k] && D[k].px; if (k[0] === '_' || !px || px.__p !== 1) continue; const s = stored[k] = stored[k] || new Set(); px.r.forEach(r => s.add(r[0])); } }
const n = v => { v = Number(v); return Number.isFinite(v) ? v : 0; };
async function get(code, count) {
  for (let i = 0; i < 3; i++) {
    try { const ac = new AbortController(), to = setTimeout(() => ac.abort(), 90e3); const r = await fetch(API + code + '/' + count, { headers: HDR, signal: ac.signal }); clearTimeout(to);
      if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json(); return (j && j.closingPriceDaily) || []; }
    catch (e) { if (i === 2) throw e; await sleep(3000 * (i + 1) * (i + 1)); } }
}
const prog = fs.existsSync(path.join(OUT, 'progress.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'progress.json'), 'utf8')) : { done: {}, fail: {} };
const todo = watch.filter(w => !(prog.done[w.insCode] && Date.now() - prog.done[w.insCode] < 30 * 864e5));
log('watch', watch.length, 'to fetch', todo.length);
let ok = 0, bad = 0, i = 0, stopped = false;
async function worker() {
  while (i < todo.length) { if (Date.now() - T0 > BUDGET) { stopped = true; return; } const w = todo[i++];
    try { let rows = await get(w.insCode, 0), req = 0; if (!rows.length) { rows = await get(w.insCode, 20000); req = 20000; }
      const r = rows.map(d => [n(d.dEven), n(d.priceFirst), n(d.priceMax), n(d.priceMin), n(d.pClosing), n(d.pDrCotVal), n(d.priceYesterday), n(d.qTotTran5J), n(d.qTotCap), n(d.zTotTran)]).filter(x => x[4] > 0 && x[2] > 0).sort((a, b) => a[0] - b[0]);
      fs.writeFileSync(path.join(OUT, 'px', w.insCode + '.json.gz'), zlib.gzipSync(JSON.stringify({ sym: w.symbol, insCode: w.insCode, k: K, r, at: Date.now(), req })));
      prog.done[w.insCode] = Date.now(); delete prog.fail[w.insCode]; ok++; }
    catch (e) { prog.fail[w.insCode] = String(e.message || e).slice(0, 120); bad++; }
    if ((ok + bad) % 50 === 0) { log('progress', ok, 'ok', bad, 'failed'); fs.writeFileSync(path.join(OUT, 'progress.json'), JSON.stringify(prog)); }
    await sleep(600); }
}
await Promise.all([worker(), worker()]);
fs.writeFileSync(path.join(OUT, 'progress.json'), JSON.stringify(prog));
log('fetched', ok, 'failed', bad, stopped ? '(time budget reached, next run resumes)' : '');
// audit over everything stored so far
const files = fs.readdirSync(path.join(OUT, 'px')).filter(f => f.endsWith('.json.gz')), cal = new Set(), A = [];
const recs = files.map(f => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(OUT, 'px', f)))));
recs.forEach(x => x.r.forEach(r => cal.add(r[0]))); const C = [...cal].sort((a, b) => a - b), ci = new Map(C.map((d, j) => [d, j]));
const wb = new Map(watch.map(w => [w.insCode, w]));
for (const x of recs) { const r = x.r, w = wb.get(x.insCode) || {}; if (!r.length) { A.push({ sym: x.sym, insCode: x.insCode, n: 0 }); continue; }
  const first = r[0][0], last = r[r.length - 1][0], span = ci.get(last) - ci.get(first) + 1;
  let maxGap = 0; for (let j = 1; j < r.length; j++) maxGap = Math.max(maxGap, ci.get(r[j][0]) - ci.get(r[j - 1][0]) - 1);
  const onePrice = r.filter(q => q[2] === q[3]).length, st = stored[x.sym], sFirst = st && st.size ? Math.min(...st) : null;
  A.push({ sym: x.sym, insCode: x.insCode, type: w.type || w.ftype || '', market: w.market || '', cs: w.cs || '', n: r.length, first, last, spanSessions: span, missingInSpan: span - r.length, maxGap, onePrice,
    storedN: st ? st.size : 0, storedFirst: sFirst, beforeStored: sFirst ? r.filter(q => q[0] < sFirst).length : r.length, req: x.req }); }
fs.writeFileSync(path.join(OUT, 'audit.json'), JSON.stringify({ at: new Date().toISOString(), watchActive: watch.length, fetched: recs.length, failed: Object.keys(prog.fail).length, failures: prog.fail, calendarSessions: C.length, calendarFirst: C[0], rows: A }));
log('audit rows', A.length);
