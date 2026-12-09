// Point-in-time EPS record (2026-12-09). TSETMC's market watch carries the last reported EPS and P/E per share but no history, and the
// company statements (Codal) are not reachable from the cloud. This job logs a line only when a share's EPS changes, stamped with the date it
// was first seen, so later models can ask "what EPS was public on day D" for dates from now on. Values are as published by TSETMC, unaudited.
//   node scripts/archive/eps-vintages.mjs        appends to archive/fundamentals/eps-changes.jsonl
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const API = 'https://cdn.tsetmc.com/api/ClosingPrice/GetMarketWatch?market=0&paperTypes[0]=1&showTraded=false&withBestLimits=false';
export const FILE = 'archive/fundamentals/eps-changes.jsonl';
export function lastByCode(text) { const m = new Map(); for (const l of text.split('\n')) { if (!l.trim()) continue; try { const o = JSON.parse(l); m.set(o.c, o); } catch (e) {} } return m; }
export function changes(rows, last, date) {
  const out = [];
  for (const r of rows) {
    if (!r || r.insCode == null || typeof r.eps !== 'number' || !r.eps) continue;
    const c = String(r.insCode), p = last.get(c);
    if (p && p.eps === r.eps) continue;
    out.push({ d: date, c, s: String(r.lva || '').trim(), eps: r.eps, pe: r.pe == null || r.pe === '' ? null : Number(r.pe), px: r.pClosing ?? null });
  }
  return out;
}
export async function main() {
  const r = await fetch(API, { signal: AbortSignal.timeout(60000), headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const rows = (await r.json()).marketwatch || [];
  if (rows.filter(x => x.eps).length < 500) throw new Error('only ' + rows.filter(x => x.eps).length + ' shares with EPS; refusing to write');
  const date = Number(new Date(Date.now() + 3.5 * 3600e3).toISOString().slice(0, 10).replace(/-/g, ''));
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const last = lastByCode(fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8') : '');
  const ch = changes(rows, last, date);
  if (ch.length) fs.appendFileSync(FILE, ch.map(o => JSON.stringify(o)).join('\n') + '\n');
  console.log('shares with EPS', rows.filter(x => x.eps).length, 'changes written', ch.length);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
