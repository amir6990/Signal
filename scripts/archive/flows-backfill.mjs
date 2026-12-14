// One-off backfill of TSETMC individual / institutional flow history for every instrument in today's flow feed.
// TSETMC serves this history back to 2008-11-26 (archive/flows/history-probe.json). It is too large for git, so the output is a
// gzipped JSONL file (one line per instrument) published as a GitHub release asset; only a small manifest is committed.
//   node scripts/archive/flows-backfill.mjs [outDir]      → outDir/flows-history.jsonl.gz + outDir/backfill-manifest.json
// Limits: instruments delisted before today are not in the market watch, so their history is not fetched (survivorship gap remains).
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';

const API = 'https://cdn.tsetmc.com/api/';
const MW = 'ClosingPrice/GetMarketWatch?market=0&paperTypes[0]=1&paperTypes[1]=2&paperTypes[2]=3&paperTypes[3]=4&paperTypes[4]=5&paperTypes[5]=6&paperTypes[6]=7&paperTypes[7]=8&paperTypes[8]=9&showTraded=false&withBestLimits=true&hEven=0&RefID=0';
export const COLS = ['date', 'buy_I_Volume', 'buy_N_Volume', 'buy_I_Value', 'buy_N_Value', 'buy_CountI', 'buy_CountN', 'sell_I_Volume', 'sell_N_Volume', 'sell_I_Value', 'sell_N_Value', 'sell_CountI', 'sell_CountN'];

async function get(p, ms) {
  const r = await fetch(API + p, { signal: AbortSignal.timeout(ms), headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
async function retry(fn, tries = 3) { let e; for (let i = 0; i < tries; i++) { try { return await fn(); } catch (x) { e = x; if (i < tries - 1) await new Promise(ok => setTimeout(ok, [3000, 10000][i])); } } throw e; }

// universe = every instrument in ClientType/GetClientTypeAll (the feed the daily archive already uses; it answered on every run),
// names from the market watch when that answers (it returned HTTP 502 on the first backfill run, so it is best-effort)
export function instruments(all, mw) {
  const names = new Map();
  for (const m of (mw && mw.marketwatch) || []) if (m && m.insCode != null) names.set(String(m.insCode), { sym: String(m.lva || '').trim(), name: String(m.lvc || '').trim() });
  const seen = new Set(), out = [];
  for (const c of (all && all.clientTypeAllDto) || []) { if (!c || c.insCode == null) continue; const id = String(c.insCode); if (seen.has(id)) continue; seen.add(id); const nm = names.get(id) || { sym: '', name: '' }; out.push({ insCode: id, sym: nm.sym, name: nm.name }); }
  return out;
}
// the history endpoint names the counts buy_I_Count …; the live list (and COLS) use buy_CountI …
export const ALIAS = { buy_CountI: 'buy_I_Count', buy_CountN: 'buy_N_Count', sell_CountI: 'sell_I_Count', sell_CountN: 'sell_N_Count' };
// GetClientTypeHistory response → rows in COLS order, oldest first, one per date (bad dates dropped)
export function historyRows(j) {
  const by = new Map();
  for (const r of (j && j.clientType) || []) { const d = Number(r && (r.recDate || r.dEven)); if (!(d > 20000000 && d < 30000000) || by.has(d)) continue; by.set(d, COLS.map(k => { if (k === 'date') return d; const v = r[k] != null ? r[k] : r[ALIAS[k]]; return typeof v === 'number' ? v : (v == null ? null : Number(v)); })); }
  return [...by.values()].sort((a, b) => a[0] - b[0]);
}

async function pool(items, n, fn) { let i = 0; const run = async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }; await Promise.all(Array.from({ length: n }, run)); }

async function main() {
  const out = path.resolve(process.argv[2] || 'backfill-out'); fs.mkdirSync(out, { recursive: true });
  const all = await retry(() => get('ClientType/GetClientTypeAll', 60000));
  let mw = null; try { mw = await retry(() => get(MW, 60000), 2); } catch (e) { console.log('market watch unavailable, names left empty:', e.message || e); }
  const list = instruments(all, mw);
  if (list.length < 300) throw new Error(`GetClientTypeAll returned only ${list.length} instruments`);
  console.log('instruments', list.length, 'named', list.filter(x => x.sym).length);
  const gz = zlib.createGzip({ level: 9 }), file = path.join(out, 'flows-history.jsonl.gz'), ws = fs.createWriteStream(file); gz.pipe(ws);
  const done = new Promise((ok, no) => { ws.on('finish', ok); ws.on('error', no); });
  const fails = [], stats = { instruments: 0, rows: 0, first: null, last: null };
  await pool(list, 4, async (x, k) => {
    try {
      const rows = historyRows(await retry(() => get('ClientType/GetClientTypeHistory/' + x.insCode, 90000)));
      if (!rows.length) { fails.push({ insCode: x.insCode, sym: x.sym, why: 'empty' }); return; }
      gz.write(JSON.stringify({ insCode: x.insCode, sym: x.sym, name: x.name, cols: COLS, rows }) + '\n');
      stats.instruments++; stats.rows += rows.length;
      if (!stats.first || rows[0][0] < stats.first) stats.first = rows[0][0];
      if (!stats.last || rows[rows.length - 1][0] > stats.last) stats.last = rows[rows.length - 1][0];
    } catch (e) { fails.push({ insCode: x.insCode, sym: x.sym, why: String(e.message || e).slice(0, 120) }); }
    if ((k + 1) % 100 === 0) console.log(`${k + 1}/${list.length} done, ${fails.length} failed`);
  });
  gz.end(); await done;
  const buf = fs.readFileSync(file);
  const manifest = { at: new Date().toISOString(), source: API + 'ClientType/GetClientTypeHistory/{insCode}', universe: API + 'ClientType/GetClientTypeAll (names from ClosingPrice/GetMarketWatch when available)', requested: list.length, ...stats, failed: fails.length, failures: fails,
    file: 'flows-history.jsonl.gz', bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), cols: COLS,
    note: 'One JSON line per instrument: {insCode, sym, name, cols, rows}; rows oldest first. Instruments delisted before the run date are not included.' };
  fs.writeFileSync(path.join(out, 'backfill-manifest.json'), JSON.stringify(manifest, null, 1) + '\n');
  console.log(JSON.stringify({ ...manifest, failures: fails.slice(0, 20) }));
  if (stats.instruments < 0.9 * list.length) { console.error('fewer than 90% of instruments fetched; not publishing'); process.exit(2); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(e => { console.error('backfill failed:', e.message || e); process.exit(1); });
