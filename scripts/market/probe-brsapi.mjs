#!/usr/bin/env node
/* One-off check of BrsApi from a GitHub runner (Amir, 2026-12-26), second look: when the differing names last traded, the option board by exact id,
 * housing papers (type 5). Prints counts and a few examples only: never the key. Usage: BRSAPI_KEY=... node probe-brsapi.mjs <relay .json.gz> <codes.json> */
import fs from 'node:fs'; import zlib from 'node:zlib';
import { parseAllSymbols, parseJalali } from './engine/desk/brs-in.mjs';
const key = process.env.BRSAPI_KEY || '', B = 'https://Api.BrsApi.ir/Tsetmc/', sleep = (ms) => new Promise((r) => setTimeout(r, ms)); if (!key) { console.log('NO KEY'); process.exit(0); }
const get = async (p, q) => { await sleep(1000); const u = new URL(B + p); u.searchParams.set('key', key); for (const k in q) u.searchParams.set(k, q[k]); const r = await fetch(u, { signal: AbortSignal.timeout(90e3), headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' } }); const t = await r.text(); if (!r.ok) throw new Error('HTTP ' + r.status); return t; };
console.log('key present');
const b = JSON.parse(zlib.gunzipSync(fs.readFileSync(process.argv[2]))), codes = new Set(JSON.parse(fs.readFileSync(process.argv[3])).codes.map(String));
for (const t of [1, 2]) console.log('index', t, (await get('Index.php', { type: t })));
const o1 = b.live.o1.marketOverview, o2 = b.live.o2.marketOverview; console.log('TSETMC 1', JSON.stringify(o1)); console.log('TSETMC 2', JSON.stringify(o2));
const S = new Map(); for (const t of [1, 4, 5]) for (const x of parseAllSymbols(await get('AllSymbols.php', { type: t }))) if (!S.has(String(x.id))) S.set(String(x.id), Object.assign(x, { _t: t }));
const M = new Map(b.live.mw.marketwatch.map((m) => [String(m.insCode), m])), read = 140725;
let same = 0, after = 0, other = [], none = [];
for (const c of codes) { const m = M.get(c); if (!(m && m.ztt > 0)) continue; const x = S.get(c); if (!x) { none.push(m.lva); continue; }
  const eq = [['pf', 'pf'], ['pmax', 'pmx'], ['pmin', 'pmn'], ['pc', 'pcl'], ['pl', 'pdv'], ['py', 'py'], ['tvol', 'qtj'], ['tval', 'qtc'], ['tno', 'ztt']].every(([p, q]) => Number(x[p]) === Number(m[q]));
  if (eq) { same++; continue; } const h = Number(String(x.time).replace(/:/g, '')); if (h > read && Number(x.tno) > m.ztt) after++; else other.push([m.lva, x.time, x.tno, m.ztt, x.pc, m.pcl].join(' ')); }
console.log(`identical ${same}, traded again after the read of 14:07 ${after}, other difference ${other.length} ${other.slice(0, 8).join(' | ')}, absent ${none.join(' ')}`);
const nt = [...codes].filter((c) => M.has(c) && !(M.get(c).ztt > 0)), abs = [...codes].filter((c) => !S.has(c)); console.log('panel names not traded in the watch', nt.length, '; absent from BrsApi', abs.length, 'of which TSETMC watch lists', abs.filter((c) => M.has(c)).length);
// options by exact id
const fix = (t) => JSON.parse(t.replace(/("(?:base_)?id"\s*:\s*)(-?\d+)/g, '$1"$2"')), O = fix(await get('Option.php', {})), L = Array.isArray(O) ? O : Object.values(O).find(Array.isArray), F = new Map();
for (const r of b.opt.rows) { const w = Object.fromEntries(b.opt.k.map((f, i) => [f, r[i]])); for (const s of ['C', 'P']) if (w['insCode_' + s] && w['insCode_' + s] !== '0') F.set(String(w['insCode_' + s]), [w, s]); }
const m = {}, n = {}, ex = {}, cmp = { strike: ['strikePrice', 'price_strike'], days: ['remainedDay', 'day_remain'], size: ['contractSize', 'size_contract'], last: ['pDrCotVal_', 'pl'], close: ['pClosing_', 'pc'], tr: ['zTotTran_', 'tno'], val: ['qTotCap_', 'tval'], oi: ['oP_', 'interest_open'], bid: ['pMeDem_', 'pd1'], bq: ['qTitMeDem_', 'qd1'], ask: ['pMeOf_', 'po1'], aq: ['qTitMeOf_', 'qo1'], uaLast: ['pDrCotVal_UA', 'base_pl'], uaClose: ['pClosing_UA', 'base_pc'] };
let hit = 0, end = 0, ua = 0; const extra = [];
for (const x of L) { const g = F.get(String(x.id)); if (!g) { if (Number(x.tno) > 0) extra.push(x.l18); continue; } hit++; const [w, s] = g; if (Number(w.endDate) === parseJalali(x.date_end)) end++; if (String(w.uaInsCode) === String(x.base_id)) ua++;
  for (const [k, [p, q]] of Object.entries(cmp)) { const v = w[p.endsWith('_') ? p + s : p]; n[k] = (n[k] || 0) + 1; if (Number(v) === Number(x[q])) m[k] = (m[k] || 0) + 1; else (ex[k] = ex[k] || []).push([x.l18, v, x[q]].join(' ')); } }
const missing = [...F].filter(([id]) => !L.some((x) => String(x.id) === id)); console.log(`options: BrsApi ${L.length}, TSETMC ${F.size}, matched ${hit}; absent in BrsApi ${missing.length}, of which traded ${missing.filter(([, [w, s]]) => w['zTotTran_' + s] > 0).length}; traded only in BrsApi ${extra.length}; end date ${end}, underlying ${ua}`);
for (const k in cmp) console.log('  ' + k, (m[k] || 0) + '/' + n[k], (ex[k] || []).slice(0, 3).join(' | '));
