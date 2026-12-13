#!/usr/bin/env node
/* =====================================================================
 * SYMBOL TECHNICAL ANALYSIS PACK — hub/data/symta.json, read by the symbol detail page on the desktop app and the iPhone app.
 *
 * For every symbol on today's Action desk (trades and warnings) and every desk name without a signal, it merges the published
 * stock snapshots (hub/data/stocks-base*.json, then the newer hub/data/stocks*.json), and runs Hub.symta.compute on the daily bars
 * and the individual / institutional rows. The output is descriptive (Fibonacci, Ichimoku, floor / ceiling, time windows, money
 * flow): no model output, no weight, no threshold, and nothing in it is an order. Data only.
 *
 *   node scripts/mobile/symta.mjs [--data hub/data] [--out hub/data/symta.json]
 * ===================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const TA = require(path.join(ROOT, 'hub/js/core/symta.js'));
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const DATA = opt('--data', 'hub/data'), OUT = opt('--out', path.join(DATA, 'symta.json'));

const rd = (f) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch { return null; } };
const unpack = (t) => (t && t.__p && Array.isArray(t.r)) ? t.r.map((row) => Object.fromEntries(t.k.map((k, i) => [k, row[i]]))) : (Array.isArray(t) ? t : []);
function shards(name) { const head = rd(name + '.json'); if (!head) return []; const n = Math.max(1, head.shards || 1), parts = [head];
  for (let i = 1; i < n; i++) { const p = rd(`${name}-${i}.json`); if (p) parts.push(p); } return parts; }
// per symbol: px and ct maps by date; later parts replace earlier rows of the same date
function merge(into, parts, want) {
  for (const p of parts) { const d = p && p.stores && p.stores['hub.sigstocks.v1'] && p.stores['hub.sigstocks.v1'].data; if (!d) continue;
    for (const [sym, v] of Object.entries(d)) { if (sym[0] === '_' || !want.has(sym) || !v || !v.px) continue;
      const m = (into[sym] ||= { px: new Map(), ct: new Map() });
      for (const r of unpack(v.px)) if (r.date && (r.close > 0 || r.last > 0)) m.px.set(r.date, r);
      for (const r of unpack(v.ct)) if (r.date) m.ct.set(r.date, r); } }
}

export function build() {
  const deskF = rd('actiondesk.json'), D = deskF && deskF.stores && deskF.stores['hub.actiondesk.v1'];
  if (!D || !Array.isArray(D.items)) throw new Error('hub/data/actiondesk.json missing or has no items');
  const want = new Set(D.items.filter((it) => it.kind !== 'alloc').map((it) => it.sym).concat((D.noSig || []).map((r) => r.sym)).filter(Boolean));
  const all = {}; merge(all, shards('stocks-base'), want); merge(all, shards('stocks'), want);
  const by = {}; let missing = 0, thin = 0, last = 0;
  for (const sym of want) { const m = all[sym]; if (!m || !m.px.size) { missing++; continue; }
    const rows = [...m.px.values()].sort((a, b) => a.date - b.date), ct = [...m.ct.values()].sort((a, b) => a.date - b.date);
    const T = TA.compute(rows, ct); if (!T.ok) thin++; else if (T.d > last) last = T.d; by[sym] = T; }
  return { version: 3, publishedAt: new Date().toISOString(), by: 'symta',
    stores: { 'hub.symta.v1': { version: 1, meta: { source: 'published TSETMC daily bars and individual/institutional flows (hub/data/stocks*.json), descriptive only', asOfTs: Date.now(), lastSession: last || null, desk: (D.meta || {}).asOf || null, ver: TA.VER },
      by, missing, thin } } };
}

if (process.argv[1] && process.argv[1].endsWith('symta.mjs')) {
  const out = build(), S = out.stores['hub.symta.v1'], s = JSON.stringify(out);
  fs.writeFileSync(OUT, s);
  console.log(`symbol TA: ${Object.keys(S.by).length} symbols (${S.thin} with too little data), ${S.missing} desk names without prices, last session ${S.meta.lastSession}, ${(s.length / 1024).toFixed(0)} KB → ${OUT}`);
}
