#!/usr/bin/env node
// Daily update of the engine's price-history store from the public sources (hist/sources.mjs). A series that cannot be read keeps
// its rows and its last read time, so one failed source never blanks the others. Funds: the last 30 TSETMC sessions of each fund.
// Usage: node scripts/market/engine/hist/update.mjs <store .json.gz> [report.json]
import fs from 'node:fs';
import { read, write, put } from './store.mjs';
import { SERIES, daily } from './sources.mjs';

const FILE = process.argv[2], REP = process.argv[3];
if (!FILE) { console.error('usage: update.mjs <store>'); process.exit(2); }
const S = read(FILE), now = Date.now(), rep = { at: new Date(now).toISOString(), ok: [], failed: [] };
for (const [k, s] of Object.entries(SERIES)) {
  try { const rows = await s.fetch(); if (!rows.length) throw new Error('no rows'); const r = put(S, k, 'px', s.src, rows, now); rep.ok.push(r); console.log(k, 'rows', r.n, 'last', r.last, '+' + r.added); }
  catch (e) { rep.failed.push({ key: k, error: String(e.message || e).slice(0, 120) }); console.log(k, 'failed', e.message); }
}
let fo = 0, ff = 0;
for (const [sym, f] of Object.entries(S.funds)) {
  if (!f.ins) continue;
  try { const rows = await daily(f.ins, 30); put(S, 'f:' + sym, 'tse', 'TSETMC ClosingPriceDailyList ' + f.ins, rows, now); fo++; }
  catch (e) { ff++; if (ff <= 5) rep.failed.push({ key: 'f:' + sym, error: String(e.message || e).slice(0, 120) }); }
}
rep.funds = { ok: fo, failed: ff }; console.log('funds read', fo, 'failed', ff);
if (!rep.ok.length && !fo) { console.error('no source could be read; store left as it was'); if (REP) fs.writeFileSync(REP, JSON.stringify(rep)); process.exit(3); }
write(FILE, S); if (REP) fs.writeFileSync(REP, JSON.stringify(rep));
