// Altis market engine: technical-analysis pack (market/data/engine/symta.json), the method of Finance Hub's
// scripts/mobile/symta.mjs run on the engine's own bars (ta/bars.py) and flows (ta/flows.mjs). Descriptive only: no order.
// Usage: node symta.mjs bars.json flows.json actiondesk.json out.json
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const TA = require(path.join(path.dirname(fileURLToPath(import.meta.url)), 'symta.js'));
export function build(bars, flows, desk) {
  const D = desk.stores['hub.actiondesk.v1'], F = (flows && flows.by) || {};
  const want = new Set(D.items.filter((it) => it.kind !== 'alloc').map((it) => it.sym).concat((D.noSig || []).map((r) => r.sym)).filter(Boolean));
  const by = {}; let missing = 0, thin = 0, last = 0;
  for (const sym of want) { const b = bars.by[sym]; if (!b || !b.rows.length) { missing++; continue; }
    const rows = b.rows.map(([date, open, high, low, close, yclose]) => ({ date, open, high, low, close, yclose: yclose || undefined }));
    const ct = (F[b.code] || []).map(([date, buyI, sellI, buyN, sellN, buyIc, sellIc]) => ({ date, buyI, sellI, buyN, sellN, buyIc, sellIc }));
    const T = TA.compute(rows, ct); if (!T.ok) thin++; else if (T.d > last) last = T.d; by[sym] = T; }
  return { version: 3, publishedAt: new Date().toISOString(), by: 'altis-engine',
    stores: { 'hub.symta.v1': { version: 1, meta: { source: 'Altis engine: TSETMC daily bars (engine panel) and individual/institutional flows (TSETMC), descriptive only', asOfTs: Date.now(), lastSession: last || null, desk: (D.meta || {}).asOf || null, ver: TA.VER },
      by, missing, thin } } };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , BARS, FLOWS, DESK, OUT] = process.argv; const rd = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  let flows = null; try { flows = rd(FLOWS); } catch {}
  const out = build(rd(BARS), flows, rd(DESK)), S = out.stores['hub.symta.v1'], s = JSON.stringify(out);
  fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, s);
  console.log(`symbol TA: ${Object.keys(S.by).length} symbols (${S.thin} thin), ${S.missing} without bars, last ${S.meta.lastSession}, ${(s.length / 1024).toFixed(0)} KB`);
}
