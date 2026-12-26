// Market engine: the dashboard's own reference series (no Finance Hub file is read).
//   tedpix  TSETMC total index, daily close        cdn.tsetmc.com Index/GetIndexB2History/32097828799138957
//   gold18  18-carat gold gram, daily close (IRR)  api.tgju.org summary-table-data/geram18
//   usd     free-market dollar, daily close (IRR)  api.tgju.org summary-table-data/price_dollar_rl
// Dates are Gregorian yyyymmdd numbers, oldest first. A series that cannot be fetched keeps its last published rows
// (the file records when each series was last read), so one failed source never blanks the others.
// When a series cannot be read from the runner, the rows the Altis app read in Iran (MK_RELAY = a relay-*.json.gz from the release
// "altis-relay", written by market-desktop/relay.js) are used instead, if that file was read in the last 5 days; read[k].via says so.
// The total index can also come from a BrsApi file (MK_RELAY2, written by desk/brs-in.mjs; within 15% of the last stored close).
// Usage: [MK_RELAY=relay.json.gz] [MK_RELAY2=brsapi.json.gz] node scripts/market/engine/ref.mjs [out=market/data/engine/ref.json]
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = process.argv[2] || 'market/data/engine/ref.json';
const TSE = 'https://cdn.tsetmc.com/api/';
const TGJU = ['https://api.tgju.org/v1/market/indicator/summary-table-data/', 'https://api.accessban.com/v1/market/indicator/summary-table-data/'];
const H = { 'user-agent': 'Mozilla/5.0', accept: 'application/json', referer: 'https://www.tgju.org/' };

// a host that did not answer twice is not asked again in this run: fourteen series on two silent hosts held the engine for five
// minutes (run 51784849747), and the rows come from the relay file or the store either way
const dead = {};
async function getJson(url, ms = 40000) {
  const h = new URL(url).hostname; if (dead[h] >= 2) throw new Error(h + ' did not answer twice in this run');
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms); let r;
  try {
    try { r = await fetch(url, { headers: H, signal: ac.signal }); dead[h] = 0; } catch (e) { dead[h] = (dead[h] || 0) + 1; throw e; }
    if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json();
  } finally { clearTimeout(t); }
}
const strip = (v) => String(v == null ? '' : v).replace(/<[^>]*>/g, '').trim();
const num = (s) => { const x = parseFloat(String(s).replace(/,/g, '')); return Number.isFinite(x) ? x : null; };

// tgju rows: [open, low, high, close, change, pct, jalali date, gregorian date]
export function parseTgju(j) {
  const out = new Map();
  for (const row of (j && j.data) || []) {
    if (!Array.isArray(row) || row.length < 8) continue;
    const m = /^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})$/.exec(strip(row[7])); if (!m || +m[1] < 1900) continue;
    const d = +m[1] * 10000 + +m[2] * 100 + +m[3], c = num(strip(row[3]));
    if (c > 0) out.set(d, c);
  }
  return [...out.entries()].sort((a, b) => a[0] - b[0]);
}
export function parseIndex(j) {
  const out = new Map();
  for (const r of (j && j.indexB2) || []) { const d = Number(r.dEven), c = Number(r.xNivInuClMresIbs); if (d > 19000000 && c > 0) out.set(d, c); }
  return [...out.entries()].sort((a, b) => a[0] - b[0]);
}
async function tgju(key) {
  let err;
  for (const base of TGJU) {
    try { const rows = parseTgju(await getJson(base + encodeURIComponent(key) + '?lang=fa&order_dir=desc&start=0&length=10000')); if (rows.length) return rows; err = new Error('no rows'); }
    catch (e) { err = e; }
  }
  throw err;
}
const index = async () => { const rows = parseIndex(await getJson(TSE + 'Index/GetIndexB2History/32097828799138957')); if (!rows.length) throw new Error('no rows'); return rows; };

// the other TGJU series the range forecasts pool (the same lists Finance Hub's gold and FX stores carry); geram18 and the dollar are gold18 and usd
export const EXTRA = { gold: ['ons', 'geram24', 'mesghal', 'sekee', 'sekeb', 'nim', 'rob', 'gerami', 'silver_999'], fx: ['crypto-tether-irr', 'price_eur', 'price_aed'] };
// merge new rows into old ones: a date present in the new read replaces the old value
export function mergeRows(old, add) { const m = new Map(old || []); for (const [d, c] of add || []) m.set(d, c); return [...m.entries()].sort((a, b) => a[0] - b[0]); }

// the relay's rows for one ref.json key; [] when the file is missing, old, or lacks the series
// A BrsApi file (desk/brs-in.mjs) carries the total index only; its value is used only when it is within 15% of the last stored
// index close, so a series on another scale can never be mixed in.
export function relayRows(b, key, nowMs = Date.now(), old = null) {
  if (!b || b.v !== 1 || (b.by !== 'altis' && b.by !== 'brsapi')) return [];
  // a phone's quick read (kind 'watch', MK_RELAY3) also carries one value of the total index: the same rule
  if (b.by === 'brsapi' || b.kind === 'watch') {
    // the Windows app's quick read also brings the TGJU series themselves; they are read like a full file's
    if (key !== 'tedpix') return b.kind === 'watch' ? relayRows(Object.assign({}, b, { kind: null }), key, nowMs) : [];
    if (!old || !old.length) return [];
    const p = old[old.length - 1][1];
    const rr = relayRows(Object.assign({}, b, { by: 'altis', kind: null }), key, nowMs);
    return rr.filter((r) => r[0] > old[old.length - 1][0] && Math.abs(r[1] / p - 1) <= 0.15);
  }
  const at = Date.parse(b.at); if (!Number.isFinite(at) || nowMs - at > 5 * 864e5 || at - nowMs > 36e5) return [];
  const t = b.tgju || {}, rows = key === 'tedpix' ? b.index : key === 'gold18' ? t.geram18 : key === 'usd' ? t.price_dollar_rl : key.startsWith('g:') ? t[key.slice(2)] : null;
  return (Array.isArray(rows) ? rows : []).filter((r) => Array.isArray(r) && r.length === 2 && r[0] > 19000000 && r[1] > 0 && Number.isFinite(r[1])).sort((a, b) => a[0] - b[0]);
}

// The repo's own TGJU store (hub/data/tgju.json), refreshed in the cloud by cloud-engine.yml several times a day. Used only when
// neither the direct read nor a relay file has the series; its rows are used only when the store was published in the last 5 days.
const STORE_KEYS = { 'hub.sig-gold.v1': 1, 'hub.sig-fx.v1': 1 };
export function storeRows(j, key, nowMs = Date.now()) {
  if (!j || !j.stores) return [];
  const at = Date.parse(j.publishedAt); if (!Number.isFinite(at) || nowMs - at > 5 * 864e5 || at - nowMs > 36e5) return [];
  const sym = key === 'gold18' ? 'geram18' : key === 'usd' ? 'price_dollar_rl' : key.startsWith('g:') ? key.slice(2) : null;
  if (!sym) return [];
  for (const sk of Object.keys(STORE_KEYS)) {
    const rows = j.stores[sk] && j.stores[sk].data && j.stores[sk].data[sym];
    if (!Array.isArray(rows) || !rows.length) continue;
    const m = new Map();
    for (const r of rows) { const d = Number(r && r.date), c = Number(r && r.close); if (d > 19000000 && d < 21000000 && c > 0 && Number.isFinite(c)) m.set(d, c); }
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }
  return [];
}

async function main() {
  // MK_RELAY: the Altis relay file; MK_RELAY2: the BrsApi file (desk/brs-in.mjs). MK_RELAY3: the phone's quick read. The newest rows win.
  const relays = [];
  for (const f of [process.env.MK_RELAY, process.env.MK_RELAY3, process.env.MK_RELAY2]) { if (!f || !fs.existsSync(f)) continue; try { relays.push(JSON.parse(zlib.gunzipSync(fs.readFileSync(f)))); } catch (e) { console.log('relay file unreadable:', e.message); } }
  let prev = null; try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch {}
  let store = null; try { store = JSON.parse(fs.readFileSync(process.env.MK_TGJU_STORE || 'hub/data/tgju.json', 'utf8')); } catch {}
  const S = { tedpix: index, gold18: () => tgju('geram18'), usd: () => tgju('price_dollar_rl') };
  const src = { tedpix: 'TSETMC GetIndexB2History', gold18: 'TGJU geram18', usd: 'TGJU price_dollar_rl' };
  for (const sym of [...EXTRA.gold, ...EXTRA.fx]) { S['g:' + sym] = () => tgju(sym); src['g:' + sym] = 'TGJU ' + sym; }
  const out = { v: 1, builtAt: new Date().toISOString(), src, read: {}, series: {} };
  let ok = 0;
  for (const [k, f] of Object.entries(S)) {
    const old = prev && prev.series && prev.series[k];
    try { const rows = await f(); out.series[k] = mergeRows(old, rows); out.read[k] = { at: out.builtAt, rows: rows.length, last: rows[rows.length - 1][0] }; ok++; }
    catch (e) {
      let rr = [], relay = null; for (const b of relays) { const x = relayRows(b, k, Date.now(), old); if (x.length && (!rr.length || x[x.length - 1][0] > rr[rr.length - 1][0])) { rr = rr.length ? mergeRows(rr, x) : x; relay = b; } }
      if (rr.length) { out.series[k] = mergeRows(old, rr); out.read[k] = { at: out.builtAt, rows: rr.length, last: rr[rr.length - 1][0], via: relay.by === 'brsapi' ? 'brsapi' : 'altis-relay', relayAt: relay.at, directError: String(e.message || e).slice(0, 120) }; ok++; }
      else {
        const sr = storeRows(store, k);
        if (sr.length) { out.series[k] = mergeRows(old, sr); out.read[k] = { at: out.builtAt, rows: sr.length, last: sr[sr.length - 1][0], via: 'tgju-store', storeAt: store.publishedAt, directError: String(e.message || e).slice(0, 120) }; ok++; }
        else { out.series[k] = old || []; out.read[k] = Object.assign({}, prev && prev.read && prev.read[k], { error: String(e.message || e).slice(0, 120), failedAt: out.builtAt }); }
      }
    }
    console.log(k, out.read[k]);
  }
  if (!ok && !prev) { console.error('no reference series could be read'); process.exit(1); }
  fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(out));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e); process.exit(1); });
