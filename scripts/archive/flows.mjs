// Daily archive of TSETMC individual / institutional (client-type) flows for every instrument.
// Why: the app keeps only a short tail of each share's flow history, so flow-based models cannot be tested over long periods.
// This job stores one record per trading session, append-only, in archive/flows/YYYYMM.jsonl (one JSON line per session).
//   node scripts/archive/flows.mjs            fetch today's session and append it if that session is not stored yet
//   node scripts/archive/flows.mjs --probe    also measure how far back TSETMC's per-instrument flow history goes
// Nothing is written when the response fails the sanity checks, so a bad fetch can never replace or pollute stored sessions.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

const API = 'https://cdn.tsetmc.com/api/';
export const MIN_ROWS = 300;
export const SETTLED_HHMM = 1600;        // Tehran time after which a session's totals are final (equities close 12:30; margin for late-closing boards)
// Tehran has been UTC+3:30 all year since daylight saving ended in 2022
export function tehran(iso) { const d = new Date(Date.parse(iso) + 210 * 60000); return { ymd: d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(), hhmm: d.getUTCHours() * 100 + d.getUTCMinutes() }; }            // a full session has well over 1,000 instruments; fewer than this means a broken response

async function get(p, ms = 40000) {
  const r = await fetch(API + p, { signal: AbortSignal.timeout(ms), headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json' } });
  if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`);
  return r.json();
}
async function retry(fn, tries = 3) { let e; for (let i = 0; i < tries; i++) { try { return await fn(); } catch (x) { e = x; if (i < tries - 1) await new Promise(ok => setTimeout(ok, [2000, 8000][i])); } } throw e; }

// overview = MarketData/GetMarketOverview/1 response, all = ClientType/GetClientTypeAll response → one session record (or throws)
export function buildRecord(overview, all, at = new Date().toISOString()) {
  const o = (overview && overview.marketOverview) || {}, date = Number(o.marketActivityDEven);
  if (!(date > 20000000 && date < 30000000)) throw new Error('session date missing in the market overview');
  // during trading hours the feed holds running intraday totals; storing them would freeze a partial session (later runs skip a stored date).
  // The feed's state code is not reliable (2026-12-08: state 'S' at 09:29 Tehran, mid-session), so the Tehran clock decides:
  // a session is final once its date is past, or after SETTLED_HHMM Tehran time on that date.
  const state = String(o.marketState || ''), t = tehran(at);
  if (!(date < t.ymd || (date === t.ymd && t.hhmm >= SETTLED_HHMM))) throw new Error(`market is open or not settled (Tehran ${t.ymd} ${t.hhmm}); the session is stored after ${SETTLED_HHMM}`);
  const list = ((all && all.clientTypeAllDto) || []).filter(c => c && c.insCode != null);
  if (list.length < MIN_ROWS) throw new Error(`only ${list.length} instruments in GetClientTypeAll (minimum ${MIN_ROWS})`);
  // columns: insCode first, then every other field the feed sends, sorted, so a new field is kept rather than dropped
  const keys = new Set(); list.forEach(c => Object.keys(c).forEach(k => k !== 'insCode' && keys.add(k)));
  const cols = ['insCode', ...[...keys].sort()];
  const seen = new Set(), rows = [];
  for (const c of list) { const id = String(c.insCode); if (seen.has(id)) continue; seen.add(id); rows.push(cols.map(k => k === 'insCode' ? id : (c[k] === undefined ? null : c[k]))); }
  return { date, at, state, source: API + 'ClientType/GetClientTypeAll', n: rows.length, cols, rows };
}

export function fileFor(dir, date) { return path.join(dir, String(date).slice(0, 6) + '.jsonl'); }
export function storedDates(file) {
  if (!fs.existsSync(file)) return new Set();
  return new Set(fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l).date; } catch (e) { return null; } }).filter(Boolean));
}
// append only when the session is new; returns true when written
export function appendIfNew(dir, rec) {
  fs.mkdirSync(dir, { recursive: true });
  const f = fileFor(dir, rec.date);
  if (storedDates(f).has(rec.date)) return false;
  fs.appendFileSync(f, JSON.stringify(rec) + '\n');
  return true;
}

// how far back GetClientTypeHistory goes for a few instruments (rows, first and last session)
export function summariseHistory(j) {
  const rows = ((j && j.clientType) || []).map(r => Number(r.recDate || r.dEven || r.date)).filter(d => d > 20000000).sort((a, b) => a - b);
  return { rows: rows.length, first: rows[0] || null, last: rows[rows.length - 1] || null };
}

async function main() {
  const dir = path.resolve(process.env.FLOW_DIR || 'archive/flows'), probe = process.argv.includes('--probe');
  const [ov, all] = await Promise.all([retry(() => get('MarketData/GetMarketOverview/1', 20000)), retry(() => get('ClientType/GetClientTypeAll'))]);
  let rec = null;
  try { rec = buildRecord(ov, all); }
  catch (e) { if (!/market is open or not settled/.test(e.message)) throw e; console.log('skipped:', e.message); }   // open market = nothing to store yet, not a failure
  if (rec) { const wrote = appendIfNew(dir, rec); console.log(JSON.stringify({ session: rec.date, instruments: rec.n, columns: rec.cols, written: wrote, file: path.relative(process.cwd(), fileFor(dir, rec.date)) })); }
  if (probe) {
    // Foolad plus the three largest instruments by individual buy volume in the current feed
    const list = ((all && all.clientTypeAllDto) || []).filter(c => c && c.insCode != null);
    const top = list.slice().sort((a, b) => (b.buy_I_Volume || 0) - (a.buy_I_Volume || 0)).slice(0, 3).map(c => String(c.insCode));
    const codes = [...new Set(['46348559193224090', ...top])], out = { at: new Date().toISOString(), endpoint: API + 'ClientType/GetClientTypeHistory/{insCode}', instruments: {} };
    for (const c of codes) { try { out.instruments[c] = summariseHistory(await retry(() => get('ClientType/GetClientTypeHistory/' + c, 60000))); } catch (e) { out.instruments[c] = { error: String(e.message || e).slice(0, 200) }; } }
    fs.writeFileSync(path.join(dir, 'history-probe.json'), JSON.stringify(out, null, 1) + '\n');
    console.log(JSON.stringify(out));
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(e => { console.error('flow archive failed:', e.message || e); process.exit(1); });
