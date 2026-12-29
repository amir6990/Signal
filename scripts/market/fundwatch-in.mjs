#!/usr/bin/env node
/* Fund watch with the PC off: the shareholder lists a phone in Iran read (market/phonecore.js, funds-<session>-<time>.json.gz on the branch
 * altis-relay-data) go through the same comparison the Altis app runs (market-desktop/fundwatch.js, its «watch scan»: only the companies
 * where «اهرم», «موج» or the PRX account is already listed), starting from the published file. A change becomes the same event with the same
 * id, so the bot announces it once even if the PC later finds it too. A holder newly entering another company is found only by the full
 * scan of all names, which the Altis app makes when the PC is on. Nothing is published when more than a fifth of the lists is missing.
 * Usage: node scripts/market/fundwatch-in.mjs <funds.json.gz> [file = hub/data/fundwatch.json]   exit 3 = nothing new to publish */
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const FW = createRequire(import.meta.url)('../../market-desktop/fundwatch.js');

// the published file → the watcher's own state; the companies' TSETMC codes come from the phone's file, by symbol
export function stateOf(pub, seed, names) {
  const S = { v: 1, holdings: {}, isin: {}, reports: {}, events: (pub.events || []).slice(), status: Object.assign({}, pub.status) }, by = {}; for (const n of names) by[n.s] = n;
  for (const t of seed.targets) {
    const h = pub.holdings && pub.holdings[t.id]; if (!h) continue; const rows = {};
    // rows are kept by the company's TSETMC code since 2026-12-28; a file still keyed by ISIN is not carried over (the next full read starts it)
    if ((h.rows || []).some((r) => !/^\d{5,25}$/.test(String(r.cIsin)))) continue;
    for (const r of h.rows || []) { rows[r.cIsin] = { s: r.s, n: r.n, shares: r.shares, pct: r.pct }; const m = by[r.s]; S.isin[r.cIsin] = { ins: r.cIsin, s: r.s, n: (m && m.n) || r.n }; }
    S.holdings[t.id] = { asOf: h.asOf, at: h.at, rows, baseline: h.baseline, sig: FW.sigFor(t) };
    const rp = pub.reports && pub.reports[t.id]; if (rp) S.reports[t.id] = { ids: [rp.id], latest: rp, at: h.at };
  }
  return S;
}
// → {why} or {out: new file object, events: how many new}
export async function apply(pub, seed, b, nowMs = Date.now()) {
  if (!b || b.v !== 1 || b.kind !== 'funds' || !b.sh || !Array.isArray(b.names)) return { why: 'not a funds file' };
  const at = Date.parse(b.at); if (!(nowMs - at < 2 * 864e5 && at - nowMs < 36e5)) return { why: 'read too long ago: ' + b.at };
  const last = (pub.status || {}).lastOk; if (last && Date.parse(last) >= at) return { why: 'the published file is newer (' + last + ')' };
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fw-')), 'state.json'); fs.writeFileSync(file, JSON.stringify(stateOf(pub, seed, b.names)));
  const answer = (j) => ({ ok: true, status: 200, json: async () => j });
  const fetchFn = async (url) => {
    if (/GetMarketOverview/.test(url)) return answer({ marketOverview: { marketActivityDEven: b.session } });
    const m = /GetInstrumentShareHolderLast\/(\d+)/.exec(url), L = m && b.sh[m[1]]; if (!L) return { ok: false, status: 404, json: async () => ({}) };
    return answer({ shareHolder: L });
  };
  const W = FW.create({ fetch: fetchFn, file, seed, gap: 0, now: () => at, version: 'Altis phone', source: 'phone' }), had = new Set((pub.events || []).map((e) => e.id));
  const list = W.watchList(); if (!list.length) return { why: 'no company to compare' };
  const st = await W.scan(list); if (st.err) return { why: st.err };
  const out = W.snapshot(), events = out.events.filter((e) => !had.has(e.id)).length;
  return { out, events, read: st.ok, asked: st.asked };
}
async function main() {
  const [, , inF, outF = 'hub/data/fundwatch.json'] = process.argv;
  const pub = JSON.parse(fs.readFileSync(outF, 'utf8')), seed = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../market-desktop/fundwatch-seed.json', import.meta.url)), 'utf8'));
  const r = await apply(pub, seed, JSON.parse(zlib.gunzipSync(fs.readFileSync(inF))));
  if (!r.out) { console.log('fund watch: nothing to publish: ' + r.why); process.exit(3); }
  fs.writeFileSync(outF, JSON.stringify(r.out, null, 1) + '\n'); console.log(`fund watch from the phone: ${r.read} of ${r.asked} companies read, ${r.events} new changes`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error('fund watch: ' + (e.message || e)); process.exit(1); });
