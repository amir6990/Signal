// Price history behind the forecast page's charts: market/data/fchist.json.
// For every asset the forecast page shows (asset forecasts, index, the desk's orders and the queue warnings) it keeps the last
// sessions of the same history the models read: the engine's history store (TGJU gold and currencies, world markets, oil and
// metals, the TSE indices, the funds' TSETMC rows) and, for shares, the engine's share panel. TSETMC rows are split-adjusted
// exactly as the models adjust them (ammim/lib.cjs prep). Nothing here is a forecast; the page draws the forecast on top.
// Usage: node scripts/market/fchist.mjs <forecast.json> <ammim-hist.json.gz> [shares.json.gz] [out=market/data/fchist.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { prep, readJson } = require(path.join(ROOT, 'scripts', 'market', 'engine', 'ammim', 'lib.cjs'));

export const KEEP = 130;                         // sessions kept per asset (about six months)
const tseRow = (r) => ({ date: r[0], open: r[1], high: r[2], low: r[3], close: r[4], yclose: r[5], vol: r[6], val: r[7] });
const r4 = (x) => (Math.abs(x) >= 1000 ? Math.round(x) : Math.round(x * 10000) / 10000);

/** the keys the page can open: 'g:'/'x:'/'i:' series of the store, 's:<sym>' for a fund or a share */
export function wanted(F) {
  const K = new Map(), add = (key, ins) => { if (!key) return; const k = String(key); if (!K.has(k) || (ins && !K.get(k))) K.set(k, ins ? String(ins) : ''); };
  for (const r of F.fc || []) add(r.key);
  for (const r of F.index || []) add(r.key === 'i:tedpix' ? 'i:tot' : r.key);
  for (const o of F.orders || []) if (o.kind !== 'alloc' && o.sym) add('s:' + o.sym, o.ins);
  for (const q of ['bq', 'sq']) for (const o of ((F.queue || {})[q] || []).slice(0, 80)) if (o.sym) add('s:' + o.sym, o.ins);
  for (const o of ((F.hub || {}).ok || [])) if (o.cls === 'stock' || o.cls === 'fund') add('s:' + o.sym, o.ins);
  return K;
}
/** one series: dates and closes of the last KEEP sessions */
function cut(d, c) { const n = Math.min(d.length, c.length), a = Math.max(0, n - KEEP); return { d: d.slice(a, n), c: c.slice(a, n).map(r4) }; }

export function build(F, S, shares, nowMs = Date.now()) {
  const bySym = new Map(); for (const s of shares || []) if (s && s.sym && !bySym.has(s.sym)) bySym.set(s.sym, s);
  const out = {}, miss = [];
  for (const [key, ins0] of wanted(F)) {
    let e = null;
    if (/^[gx]:/.test(key) || /^i:/.test(key)) {
      const s = S.series[key.slice(2)] || S.series[key];
      if (s && s.rows && s.rows.length) { const R = s.rows.filter((r) => r[4] > 0); e = cut(R.map((r) => r[0]), R.map((r) => r[4])); }
    } else if (key.startsWith('s:')) {
      const sym = key.slice(2), f = S.series['f:' + sym], sh = bySym.get(sym);
      const rows = f && f.rows && f.rows.length ? f.rows : sh && sh.rows && sh.rows.length ? sh.rows : null;
      if (rows) { const X = prep(rows.filter((r) => r[4] > 0).map(tseRow)); e = cut(X.d, X.c); }
      const ins = ins0 || (S.funds[sym] && S.funds[sym].ins) || (sh && sh.ins) || '';
      if (e && ins) e.ins = String(ins);
    }
    if (e && e.d.length >= 2) out[key] = e; else miss.push(key);
  }
  return { v: 1, at: new Date(nowMs).toISOString(), keep: KEEP, adj: 'TSETMC rows split-adjusted as the models read them', s: out, miss };
}

async function main() {
  const [, , FC = path.join(ROOT, 'market/data/forecast.json'), HIST, SHARES, OUT = path.join(ROOT, 'market/data/fchist.json')] = process.argv;
  if (!HIST || !fs.existsSync(HIST)) { console.log('fchist: no history store; the chart file is left as it is'); return; }
  const F = JSON.parse(fs.readFileSync(FC, 'utf8')), S = readJson(HIST);
  let sh = null; if (SHARES && fs.existsSync(SHARES)) { try { sh = readJson(SHARES); } catch (e) { console.log('fchist: shares file unreadable:', e.message); } }
  const J = build(F, S, sh);
  fs.writeFileSync(OUT, JSON.stringify(J));
  console.log('fchist:', Object.keys(J.s).length, 'assets,', J.miss.length, 'without history', J.miss.slice(0, 12).join(' '), '·', fs.statSync(OUT).size, 'bytes');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e); process.exit(1); });
