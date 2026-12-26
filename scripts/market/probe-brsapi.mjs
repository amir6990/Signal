#!/usr/bin/env node
/* One-off check of BrsApi from a GitHub runner (Amir, 2026-12-26). Prints counts, field names and agreement rates only: never the key,
 * a URL with it, or an answer's rows. At most one request per service, 1.5 s apart (BrsApi asks for 0.3 s). Commits nothing.
 * Usage: BRSAPI_KEY=... node probe-brsapi.mjs <newest Altis relay file .json.gz> <codes.json> */
import fs from 'node:fs'; import zlib from 'node:zlib';
import { parseAllSymbols, parseIndex, parseIndexRaw, pageLive, build, latinDigits } from './engine/desk/brs-in.mjs';
import { fromRaw } from './live.mjs';
const key = process.env.BRSAPI_KEY || '', B = 'https://Api.BrsApi.ir/', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hide = (e) => { let s = String(e && e.message || e); for (const k of [key, encodeURIComponent(key)]) if (k) s = s.split(k).join('***'); return s.slice(0, 260); };
if (!key) { console.log('NO KEY: neither BRSAPI_KEY nor MARKET_API_KEY is set in the repository'); process.exit(0); }
console.log('key present, length', key.length);
const shape = (x) => Array.isArray(x) ? '[' + x.length + '] of ' + (x[0] && typeof x[0] === 'object' ? '{' + Object.keys(x[0]).join(',') + '}' : typeof x[0]) : x && typeof x === 'object' ? '{' + Object.entries(x).map(([k, v]) => k + (v && typeof v === 'object' ? ':' + shape(v) : '')).join(', ') + '}' : typeof x;
let first = true;
async function ask(label, p, q = {}, ms = 120e3) {
  if (!first) await sleep(1500); first = false; const t = Date.now();
  const u = new URL(B + p); u.searchParams.set('key', key); for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
  try {
    const r = await fetch(u, { signal: AbortSignal.timeout(ms), headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json, text/plain, */*' } }), tx = await r.text();
    const lim = [...r.headers].filter(([k]) => /limit|quota|remain|usage/i.test(k)).map(([k, v]) => k + '=' + v).join(' ');
    console.log(`\n## ${label}: HTTP ${r.status}, ${tx.length} bytes, ${Date.now() - t} ms ${lim}`);
    if (!r.ok) { console.log('  answer:', hide(tx)); return null; }
    let j; try { j = JSON.parse(tx); } catch { console.log('  not JSON:', hide(tx.slice(0, 200))); return null; }
    console.log('  ' + hide(shape(j)).slice(0, 250)); return { tx, j };
  } catch (e) { console.log(`\n## ${label}: failed after ${Date.now() - t} ms: ${hide(e)} ${hide(e && e.cause && (e.cause.code || e.cause.message) || '')}`); return null; }
}
// account and quota (the Codal service reports them)
const cd = await ask('Codal v2 (فولاد)', 'Codal/v2/Announcement.php', { l18: 'فولاد', page: 1 });
if (cd) { console.log('  account:', JSON.stringify(cd.j.account)); console.log('  count', cd.j.count_announcement, 'pages', cd.j.count_page, 'newest', cd.j.data && cd.j.data[0] && cd.j.data[0].date_publish, 'oldest-page-1', cd.j.data && cd.j.data.at(-1) && cd.j.data.at(-1).date_publish); }
const ix1 = await ask('Index 1', 'Tsetmc/Index.php', { type: 1 }); if (ix1) console.log('  ', JSON.stringify(parseIndex(ix1.tx)));
const ix2 = await ask('Index 2', 'Tsetmc/Index.php', { type: 2 });
const ix3 = await ask('Index 3', 'Tsetmc/Index.php', { type: 3 });
const s1 = await ask('AllSymbols 1', 'Tsetmc/AllSymbols.php', { type: 1 });
const s4 = await ask('AllSymbols 4', 'Tsetmc/AllSymbols.php', { type: 4 });
const op = await ask('Option', 'Tsetmc/Option.php');
const sh = await ask('Shareholder (فولاد)', 'Tsetmc/Shareholder.php', { l18: 'فولاد' });
const sd = await ask('Shareholder on 1405-09-30 (فولاد)', 'Tsetmc/Shareholder.php', { l18: 'فولاد', date: '1405-09-30' });
const h0 = await ask('History price (فولاد)', 'Tsetmc/History.php', { type: 0, l18: 'فولاد' });
const h1 = await ask('History individual/institutional (فولاد)', 'Tsetmc/History.php', { type: 1, l18: 'فولاد' });
const c3 = await ask('Candlestick adjusted (فولاد)', 'Tsetmc/Candlestick.php', { type: 3, l18: 'فولاد' });
const nv = await ask('Nav (اهرم)', 'Tsetmc/Nav.php', { l18: 'اهرم' });
const sy = await ask('Symbol (فولاد)', 'Tsetmc/Symbol.php', { l18: 'فولاد' });
const cm = await ask('Commodity', 'Market/Commodity.php');
const arr = (x) => !x ? [] : Array.isArray(x.j) ? x.j : Object.values(x.j).find(Array.isArray) || [];
for (const [n, x] of [['history', h0], ['history i/i', h1], ['candles', c3]]) { const a = arr(x); if (a.length) console.log(n, a.length, 'rows,', a[0].date, '…', a.at(-1).date); }

// ---- against the Altis relay file (TSETMC, read in Iran) ----
const b = JSON.parse(zlib.gunzipSync(fs.readFileSync(process.argv[2]))), codes = new Set(JSON.parse(fs.readFileSync(process.argv[3])).codes.map(String));
console.log('\n## relay file: session', b.session, 'read', b.at, 'keys', Object.keys(b).join(','), '| live', Object.keys(b.live || {}).join(','));
if (ix1 && s1) {
  const sym1 = parseAllSymbols(s1.tx), sym4 = s4 ? parseAllSymbols(s4.tx) : [], P = pageLive({ ix1: parseIndexRaw(ix1.tx), ix2: ix2 ? parseIndexRaw(ix2.tx) : null, sym1, sym4, readAt: new Date().toISOString() });
  console.log('page read:', P.why);
  const T = fromRaw(b.live, 'tse'), k = T.mw.k, tm = new Map(T.mw.r.map((r) => [r[0], r]));
  if (P.ok) {
    const R = fromRaw(P.live, 'brs'), bm = new Map(R.mw.r.map((r) => [r[0], r]));
    const miss = [...codes].filter((c) => !bm.has(c)), missT = [...codes].filter((c) => !tm.has(c));
    console.log(`panel names ${codes.size}: absent in BrsApi ${miss.length}, absent in TSETMC watch ${missT.length}, absent only in BrsApi ${miss.filter((c) => tm.has(c)).map((c) => tm.get(c)[1]).join(' ')}`);
    const tr = [...codes].filter((c) => tm.has(c) && tm.get(c)[k.indexOf('trades')] > 0), trB = tr.filter((c) => bm.has(c) && bm.get(c)[k.indexOf('trades')] > 0);
    console.log(`traded in TSETMC ${tr.length}, also traded in BrsApi ${trB.length}; traded only in TSETMC: ${tr.filter((c) => !trB.includes(c)).slice(0, 12).map((c) => tm.get(c)[1]).join(' ')}`);
    for (const f of k.slice(2)) {
      const i = k.indexOf(f); let same = 0, off = [], cmp = 0;
      for (const c of trB) { const x = tm.get(c)[i], y = bm.get(c)[i]; if (x == null && y == null) continue; cmp++; if (x === y || (typeof x === 'number' && y != null && Math.abs(x - y) <= 1e-9 * Math.abs(x))) same++; else off.push([tm.get(c)[1], x, y]); }
      console.log(`  ${f.padEnd(7)} equal ${same}/${cmp}` + (off.length ? '  e.g. ' + off.slice(0, 4).map((o) => o.join(' ')).join(' | ') : ''));
    }
    if (T.ct && R.ct) { const q = T.ct.k, a = new Map(T.ct.r.map((r) => [r[0], r])), z = new Map(R.ct.r.map((r) => [r[0], r])); for (const f of q.slice(1)) { const i = q.indexOf(f); let s = 0, n = 0; const off = []; for (const c of trB) if (a.has(c) && z.has(c)) { n++; a.get(c)[i] === z.get(c)[i] ? s++ : off.push([tm.get(c)[1], a.get(c)[i], z.get(c)[i]]); } console.log(`  ct ${f.padEnd(7)} equal ${s}/${n}` + (off.length ? '  e.g. ' + off.slice(0, 3).map((o) => o.join(' ')).join(' | ') : '')); } }
    console.log('  index', T.ov[1].idx, R.ov[1].idx, '| equal-weight', T.ov[1].ew, R.ov[1].ew, '| Farabourse', T.ov[2].idx, R.ov[2].idx, '| date', T.ov[1].date, R.ov[1].date);
    console.log('  fixed income rows', T.fi.r.length, R.fi.r.length);
  }
  // would the engine have accepted this session from BrsApi alone? the panel as it stood one session earlier, from the relay's daily lists
  const kk = b.k || ['date', 'open', 'high', 'low', 'close'], di = kk.indexOf('date'), ci = kk.indexOf('close'), close = {}; const cnt = {};
  for (const c of codes) { const o = ((b.px || {})[c] || []).filter((r) => r[di] < b.session).sort((p, q) => p[di] - q[di]).at(-1); if (o) { close[c] = o[ci]; cnt[o[di]] = (cnt[o[di]] || 0) + 1; } }
  const last = Number(Object.entries(cnt).sort((p, q) => q[1] - p[1])[0]?.[0]);
  const r = build({ st: { last, codes: [...codes], close }, symbols: sym1, index: parseIndex(ix1.tx), nowMs: Date.now(), readAt: new Date().toISOString() });
  console.log('engine test from panel', last, '→', r.ok, r.why);
  if (r.ok) { let s = 0, n = 0; for (const [c, R] of Object.entries(r.bundle.px)) { const w = tm.get(c); if (!w) continue; n++; const g = (f) => w[k.indexOf(f)]; if ([g('open'), g('high'), g('low'), g('close'), g('last'), g('yclose'), g('vol'), g('val'), g('trades')].every((v, i) => v === R[0][i + 1])) s++; } console.log(`engine rows identical in all nine fields: ${s}/${n}`); }
}
// ---- options ----
if (op) {
  const O = arr(op), bo = b.options || b.opt || (b.live && (b.live.opt || b.live.op)); console.log('\noptions rows', O.length, 'calls', O.filter((x) => x.type === 'call').length, 'traded', O.filter((x) => Number(x.tno) > 0).length, 'with bid and ask', O.filter((x) => Number(x.pd1) > 0 && Number(x.po1) > 0).length, 'first fields', O[0] && Object.keys(O[0]).join(','));
  console.log('option read in the relay file:', bo ? hide(shape(bo)) : 'under another name');
  const flat = new Map(); for (const r of (bo && bo.rows) || []) { const w = Object.fromEntries(bo.k.map((f, i) => [f, r[i]])); flat.set(String(w.insCode_C), [w, 'C']); flat.set(String(w.insCode_P), [w, 'P']); }
  let n = 0, m = { strike: 0, last: 0, close: 0, oi: 0, bid: 0, ask: 0, vol: 0, base: 0 }, seen = 0;
  for (const x of O) { const g = flat.get(String(x.id)); if (!g) continue; seen++; const [w, s] = g, e = (a, y) => Number(a) === Number(y); n++;
    m.strike += e(w.strikePrice, x.price_strike); m.last += e(w['pDrCotVal_' + s], x.pl); m.close += e(w['pClosing_' + s], x.pc); m.oi += e(w['oP_' + s], x.interest_open); m.bid += e(w['pMeDem_' + s], x.pd1); m.ask += e(w['pMeOf_' + s], x.po1); m.vol += e(w['qTotTran5J_' + s], x.tvol); m.base += e(w.pDrCotVal_UA, x.base_pl); }
  console.log('option contracts in the relay file', flat.size, 'matched', seen, 'equal:', JSON.stringify(m));
}
if (sh || sd) { const show = (x) => x && (Array.isArray(x.j) ? x.j : Object.values(x.j).find((v) => v && (Array.isArray(v) || v.shareholder))); console.log('\nshareholder answer:', hide(shape(show(sh))), '| dated:', sd ? hide(shape(sd.j)) : '-'); }
if (sy) console.log('symbol: date', sy.j.date, 'update', sy.j.date_update, 'state', latinDigits(sy.j.state), 'eps', sy.j.eps != null, 'pe', sy.j.pe != null, 'float', sy.j.ff != null);
if (nv) console.log('nav:', JSON.stringify(nv.j).slice(0, 200)); if (cm) console.log('commodity:', arr(cm).length || hide(shape(cm.j)));
const c2 = await ask('Codal v2 again (quota after)', 'Codal/v2/Announcement.php', { l18: 'فولاد', page: 1 }); if (c2) console.log('  account:', JSON.stringify(c2.j.account));
