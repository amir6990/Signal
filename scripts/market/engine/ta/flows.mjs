// Altis market engine: individual / institutional flows (حقیقی/حقوقی) from TSETMC for the names in bars.json, for ta/symta.mjs.
// One call per name (ClientType/GetClientTypeHistory); the last 400 rows are kept. A name whose read fails keeps the rows of
// the previous run's file when one is given, so one failed call never blanks a name. When TSETMC does not answer the runner at all
// (the first STOP_AFTER calls all fail), the read stops and every name keeps its previous rows: one name could otherwise take
// minutes of retries, and a few hundred of them held the whole engine run until its time limit.
// Usage: node flows.mjs bars.json out.json [previous flows.json]
import fs from 'node:fs';
const [, , BARS, OUT, PREV] = process.argv;
const API = 'https://cdn.tsetmc.com/api/', HDR = { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json', Referer: 'https://www.tsetmc.com/', Origin: 'https://www.tsetmc.com' };
export const STOP_AFTER = 6;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), n = (v) => { v = Number(v); return Number.isFinite(v) ? v : 0; };
export function rowsOf(j) {
  return ((j && j.clientType) || []).map((q) => [n(q.recDate), n(q.buy_I_Value), n(q.sell_I_Value), n(q.buy_N_Value), n(q.sell_N_Value), n(q.buy_I_Count), n(q.sell_I_Count)])
    .filter((x) => x[0] > 19000000 && (x[1] > 0 || x[2] > 0)).sort((a, b) => a[0] - b[0]).slice(-400);
}
async function getJson(url) {
  for (let i = 0; i < 2; i++) {
    try { const ac = new AbortController(), to = setTimeout(() => ac.abort(), 25e3); const r = await fetch(url, { headers: HDR, signal: ac.signal }); clearTimeout(to);
      if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
    catch (e) { if (i === 1) throw e; await sleep(3000); } }
}
/** read every code with two workers; stop when the first STOP_AFTER calls all failed. get(code) → json */
export async function readAll(codes, get, prev, pause) {
  const by = {}, fail = {}; let ok = 0, kept = 0, i = 0, stopped = false;
  async function worker() {
    while (i < codes.length && !stopped) { const c = codes[i++];
      try { by[c] = rowsOf(await get(c)); ok++; }
      catch (e) { fail[c] = String(e.message || e).slice(0, 80); if (!ok && Object.keys(fail).length >= STOP_AFTER) stopped = true; }
      if (pause) await sleep(pause); } }
  await Promise.all([worker(), worker()]);
  for (const c of codes) if (!by[c] && prev[c]) { by[c] = prev[c]; kept++; }
  return { by, ok, kept, fail, stopped };
}
async function main() {
  const B = JSON.parse(fs.readFileSync(BARS, 'utf8')).by; let prev = {}; try { prev = JSON.parse(fs.readFileSync(PREV, 'utf8')).by || {}; } catch {}
  const codes = [...new Set(Object.values(B).map((v) => v.code))];
  const { by, ok, kept, fail, stopped } = await readAll(codes, (c) => getJson(API + 'ClientType/GetClientTypeHistory/' + c), prev, 400);
  if (stopped) console.log('flows: TSETMC did not answer the first ' + STOP_AFTER + ' calls; previous rows kept for every name');
  fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), k: ['date', 'buyI', 'sellI', 'buyN', 'sellN', 'buyIc', 'sellIc'], asked: codes.length, ok, kept, failed: Object.keys(fail).length, by }));
  console.log('flows: asked', codes.length, 'ok', ok, 'kept from last run', kept, 'failed', Object.keys(fail).length);
}
if (process.argv[1] && process.argv[1].endsWith('/flows.mjs')) main().catch((e) => { console.error(e); process.exit(1); });
