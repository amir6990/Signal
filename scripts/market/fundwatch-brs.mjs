#!/usr/bin/env node
/* Fund watch with no device: on GitHub's runner, the shareholder lists come from BrsApi (Api.BrsApi.ir/Tsetmc/Shareholder.php, the paid
 * key in the repository secret BRSAPI_KEY or MARKET_API_KEY) and go through the same watcher the Altis app and the phone use
 * (market-desktop/fundwatch.js): every 30 minutes would cost too many requests, so fund-watch.yml runs it four times on each trading day
 * (10:00, 12:00, 14:00 and 18:00 Tehran). Each run re-reads the companies where a followed holder is listed (about 120 requests); the
 * first run, the 18:00 run of a trading day and any run after more than 20 hours without one read the shareholder list of every Altis
 * name (about 800 requests, one every 1.1 s) to find a holder entering a new company. The plan allows 5000 requests a day.
 *
 * Why (Amir, 2026-12-25 «نباید فقط وقتی کامپیوتر روشن میشود دیتا را بگیرد. خودش باید به روز شود»; 2026-12-28: also «نمک» and «وسبحان»).
 * What is published (hub/data/fundwatch.json) holds only the followed holders' own rows, as the Altis app already published them from
 * TSETMC; BrsApi's answers themselves are not kept or published (its terms; the repository is public).
 *
 * The watcher's state (hub/data/fundwatch.json's holdings, events and status) is read back from the published file, so every source
 * continues from the same snapshot. A fault of the key, the plan or the quota stops the run at once and is reported, nothing else changes.
 * Usage: BRSAPI_KEY=... node scripts/market/fundwatch-brs.mjs [--full]   exit 0 = file written, 3 = nothing to publish, 1 = failed */
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
import { client, FAULT } from './engine/desk/brs-in.mjs';
const FW = createRequire(import.meta.url)('../../market-desktop/fundwatch.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// the published file → the watcher's state (rows kept by the company's TSETMC code; a file still keyed by ISIN starts again as a baseline)
export function stateOf(pub, seed) {
  const S = { v: 1, holdings: {}, isin: {}, cmap: {}, reports: {}, events: (pub.events || []).slice(), status: Object.assign({}, pub.status) };
  for (const t of seed.targets) {
    const h = pub.holdings && pub.holdings[t.id]; if (!h || !Array.isArray(h.rows)) continue;
    if (h.rows.some((r) => !/^\d{5,25}$/.test(String(r.cIsin)))) continue;
    const rows = {}; for (const r of h.rows) { rows[r.cIsin] = { s: r.s, n: r.n, shares: r.shares, pct: r.pct }; S.isin[r.cIsin] = { ins: r.cIsin, s: r.s, n: r.n }; }
    S.holdings[t.id] = { asOf: h.asOf, at: h.at, rows, baseline: !!h.baseline, sig: FW.sigFor(t) };
    const rp = pub.reports && pub.reports[t.id]; if (rp) S.reports[t.id] = { ids: [rp.id], latest: rp, at: h.at };
  }
  // a snapshot only one source's last read had: the published scan time, so a full read is not repeated needlessly
  if (S.status.scanNow) delete S.status.scanNow;
  return S;
}
// one BrsApi answer → TSETMC's shape for the watcher (the company's code stands for the ISIN BrsApi does not give)
export function rowsFromBrs(text, ins) {
  const j = JSON.parse(text), arr = Array.isArray(j) ? j : (j && Array.isArray(j.data) ? j.data : null);
  if (!arr) throw Object.assign(new Error('Shareholder: not a list' + (j && (j.message || j.message_error) ? ' (' + String(j.message || j.message_error).slice(0, 80) + ')' : '')), { fault: 'shape' });
  return arr.filter((x) => x && x.name).map((x) => ({ shareHolderName: String(x.name), cIsin: String(ins), numberOfShares: Number(x.volume) || 0, perOfShares: Number(x.percent) || 0, change: 0, dEven: 0 }));
}
// the watcher's network: Altis's own files from the checkout, shareholder lists from BrsApi, the funds' sites as they are
export function makeFetch({ C, all, session, siteFetch, onFault }) {
  const sym = {}; for (const r of all.r || []) sym[String(r[0])] = String(r[1] || '');
  let fatal = null;
  const ans = (j, ok = true, status = 200) => ({ ok, status, json: async () => j, text: async () => (typeof j === 'string' ? j : JSON.stringify(j)) });
  return async (url, o) => {
    const u = String(url);
    if (/\/market\/data\/all\.json/.test(u)) return ans(all);
    if (/GetMarketOverview/.test(u)) return ans({ marketOverview: { marketActivityDEven: session } });
    if (/GetShareHolderChanges/.test(u)) return ans({});          // BrsApi has no market-wide changes list; the re-reads cover it
    const m = /GetInstrumentShareHolderLast\/(\d+)/.exec(u);
    if (m) {
      if (fatal) return ans({}, false, 503);
      const s = sym[m[1]]; if (!s) return ans({}, false, 404);
      try { return ans({ shareHolder: rowsFromBrs(await C.get('Shareholder.php', { l18: s }, 60e3), m[1]) }); }
      catch (e) { if (e.fault === 'key' || e.fault === 'plan' || e.fault === 'quota') { fatal = e.fault; if (onFault) onFault(e); } return ans({}, false, 502); }
    }
    return siteFetch(url, o);
  };
}
async function main() {
  const key = process.env.BRSAPI_KEY || process.env.MARKET_API_KEY || '';
  if (!key) { console.log('fund watch (BrsApi): no BRSAPI_KEY or MARKET_API_KEY secret; nothing done'); process.exit(3); }
  const OUT = path.join(ROOT, 'hub/data/fundwatch.json'), read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
  const seed = read('market-desktop/fundwatch-seed.json'), all = read('market/data/all.json'); let pub = {}; try { pub = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { /* first run */ }
  let session = null; try { session = Number(read('market/data/dash.json').asOf.date) || null; } catch { /* the page has no date */ }
  const C = client(key); let fault = null;
  const fetchFn = makeFetch({ C, all, session, siteFetch: (u, o) => fetch(u, o), onFault: (e) => { fault = e; } });
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fwb-')), 'state.json'); fs.writeFileSync(file, JSON.stringify(stateOf(pub, seed)));
  let wrote = null;
  const W = FW.create({ fetch: fetchFn, file, seed, gap: 0, version: 'BrsApi (GitHub)', source: 'server', catchUp: 20, log: (s) => console.log(s),
    publish: async (p, body) => { wrote = body; return true; } });
  if (process.argv.includes('--full')) { await W.quick(); await W.scan(); await W.reports(); await W.publish(true); } else await W.tick();
  const st = W.state().status;
  console.log('fund watch (BrsApi): ' + C.count() + ' requests' + (st.scan ? ' · full read ' + st.scan.at + ' ' + st.scan.ok + '/' + st.scan.asked + (st.scan.err ? ' (' + st.scan.err + ')' : '') : '') +
    (st.watch ? ' · re-read ' + st.watch.at + ' ' + st.watch.ok + '/' + st.watch.asked + (st.watch.err ? ' (' + st.watch.err + ')' : '') : ''));
  if (fault) { console.log('::warning::fund watch: ' + (FAULT[fault.fault] || fault.message)); process.exit(1); }
  if (!wrote) { console.log('fund watch (BrsApi): nothing to publish'); process.exit(3); }
  fs.writeFileSync(OUT, wrote); console.log('fund watch (BrsApi): hub/data/fundwatch.json written');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error('fund watch (BrsApi): ' + (e.message || e)); process.exit(1); });
