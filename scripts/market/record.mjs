#!/usr/bin/env node
/* =====================================================================
 * MARKET PLATFORM · DAY RECORD — market/data/day.json, the intraday lines of «دیده‌بان بازار» (market/).
 *
 * TSETMC publishes today's line of an index (one point every five minutes), but it keeps no line of the day for the
 * market as a whole: how many individuals are buying and selling, how much they buy and sell, what the order book holds.
 * So the platform keeps one itself: each read of the session (scripts/market/live.mjs → build.mjs, about every five
 * minutes while the market is open) adds one row here, taken from the file the build just wrote. Every number in a row
 * is a published TSETMC figure at that moment or a plain sum of published figures; nothing is filled in between reads.
 * A new session starts a new file; rows read after the close are not added (the final read keeps the closing row).
 *
 * Row: [hhmm, total index, equal-weight index, traded value of shares (rial), shares up, shares down, buy queues,
 *       sell queues, buy queue value, sell queue value, individual buyers, individual sellers, individual buy volume,
 *       individual sell volume, value of all bids in the published order book rows, value of all asks]
 *
 *   node scripts/market/record.mjs [--dash market/data/dash.json] [--out market/data/day.json]
 * ===================================================================== */
import fs from 'node:fs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const DASH = opt('--dash', 'market/data/dash.json'), OUT = opt('--out', 'market/data/day.json');
export const KEYS = ['t', 'idx', 'ew', 'val', 'up', 'down', 'bq', 'sq', 'bqv', 'sqv', 'buyers', 'sellers', 'biv', 'siv', 'bidv', 'askv'];

export function row(d) {
  const a = d.asOf || {}; if (!a.time) return null;
  const t = Number(a.time.replace(':', '')); if (!(t >= 900 && t <= 1300)) return null;     // the session runs 09:00–12:30 Tehran time
  const ix = (id) => { const o = (d.idx || []).find((i) => i.id === id && i.live); return o ? o.val : null; };
  const b = d.breadth || {}, c = d.crowd || {}, k = (d.market && d.market.book) || {}, sh = (d.market && d.market.shares) || {};
  return [t, ix('32097828799138957'), ix('67130298613737946'), sh.val ?? null, b.up ?? null, b.down ?? null, b.bq ?? null, b.sq ?? null,
    b.bqv ?? null, b.sqv ?? null, c.buyers ?? null, c.sellers ?? null, c.biv ?? null, c.siv ?? null, k.bv ?? null, k.av ?? null];
}

export function add(prev, d) {
  const date = d && d.asOf && d.asOf.date, r = d ? row(d) : null;
  let out = prev && prev.date === date ? prev : { version: 1, date, jdate: d && d.asOf ? d.asOf.jdate : null, k: KEYS, r: [] };
  if (!r) return out;
  const last = out.r[out.r.length - 1];
  if (last && last[0] === r[0]) out.r[out.r.length - 1] = r;              // the same minute read twice: keep the newer
  else if (!last || r[0] > last[0]) out.r.push(r);
  out.builtAt = new Date().toISOString();
  return out;
}

if (process.argv[1] && process.argv[1].endsWith('record.mjs')) {
  let d, prev = null;
  try { d = JSON.parse(fs.readFileSync(DASH, 'utf8')); } catch { console.error('day record: no market file at ' + DASH); process.exit(0); }
  try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch {}
  const out = add(prev, d);
  if (!out.date) { console.error('day record: the market file has no session date'); process.exit(0); }
  fs.mkdirSync(OUT.replace(/\/[^/]*$/, '') || '.', { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log(`day record: session ${out.date}, ${out.r.length} rows, last ${out.r.length ? out.r[out.r.length - 1][0] : '—'} → ${OUT}`);
}
