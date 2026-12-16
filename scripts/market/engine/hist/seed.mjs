#!/usr/bin/env node
// One-time seed of the engine's own price-history store from raw exchange data already in the repository (hub/data: TGJU gold and
// FX quotes, the world-market series, the two TSE indices and the funds' TSETMC daily rows). Only raw prices are copied, no model
// output. After the seed the store is kept up to date by hist/update.mjs straight from the public sources (TGJU, TSETMC, CoinGecko,
// CNBC, U.S. Treasury); hub/data is not read again.
// Usage: node scripts/market/engine/hist/seed.mjs <hub data dir> <out store .json.gz>
import fs from 'node:fs';
import path from 'node:path';
import { empty, put, write } from './store.mjs';
import { SERIES } from './sources.mjs';

const DIR = process.argv[2] || 'hub/data', OUT = process.argv[3] || '/tmp/hist.json.gz';
const J = (f) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
const unpack = (o) => !o || o.__p !== 1 ? o : o.r.map((a) => { const r = {}; o.k.forEach((k, i) => { if (a[i] !== null) r[k] = a[i]; }); return r; });
const S = empty(), at = Date.now(), log = [];

// 1. TGJU gold / FX and the world-market series (the first store that has a key wins, as in the research harness)
const tg = J('tgju.json'), seen = new Set();
for (const st of ['hub.sig-gold.v1', 'hub.sig-fx.v1', 'hub.sigglobal.v1']) {
  for (const k of Object.keys((tg.stores[st] || {}).data || {})) {
    if (seen.has(k) || !SERIES[k]) continue; seen.add(k);
    const rows = (unpack(tg.stores[st].data[k]) || []).filter((x) => x && x.close > 0 && !x.live).map((x) => [x.date, x.open, x.high, x.low, x.close]);
    log.push(put(S, k, 'px', 'seed ' + st, rows, 0));
  }
}
// 2. TSE total and equal-weight index (rows [date, close, high, low, ...])
const lv = J('tse.json').stores['hub.longview.v1'].data;
for (const [k, nm] of [['i:tot', 'شاخص کل بورس'], ['i:eqw', 'شاخص هم‌وزن بورس']]) {
  const d = lv[nm].d, r = d.__p ? d.r : d;
  log.push(put(S, k, 'px', 'seed hub.longview.v1', r.map((x) => [x[0], null, x[2], x[3], x[1]]), 0));
}
// 3. funds: TSETMC daily rows from the stock snapshot shards named by its manifest, plus each fund's type and sector
const man = J('stocks.json'), files = [];
for (let i = 0; i < ((man.base && man.base.shards) || 0); i++) files.push(i ? 'stocks-base-' + i + '.json' : 'stocks-base.json');
for (let i = 0; i < (man.shards || 1); i++) files.push(i ? 'stocks-' + i + '.json' : 'stocks.json');
const W = {}, by = {};
for (const f of files) {
  const st = J(f).stores['hub.sigstocks.v1'];
  (st.watch || []).forEach((w) => { W[w.symbol] = w; });
  for (const [k, v] of Object.entries(st.data || {})) { if (k[0] === '_') continue; const m = by[k] = by[k] || {}; (unpack(v.px) || []).forEach((r) => { if (r && r.date && r.close > 0) m[r.date] = r; }); }
}
for (const [sym, w] of Object.entries(W)) { if (w.insCode && w.sector) S.sectors[String(w.insCode)] = w.sector; }
let nf = 0;
for (const [sym, m] of Object.entries(by)) {
  const w = W[sym] || {}; if (!w.ftype) continue;
  S.funds[sym] = { ins: String(w.insCode || ''), ftype: w.ftype, sector: w.sector || '-' };
  const rows = Object.values(m).sort((a, b) => a.date - b.date).map((r) => [r.date, r.open, r.high, r.low, r.close, r.yclose, r.vol, r.val]);
  put(S, 'f:' + sym, 'tse', 'seed hub.sigstocks.v1', rows, 0); nf++;
}
write(OUT, S);
for (const x of log) console.log(x.key, x.n, 'to', x.last);
console.log('funds', nf, 'sectors', Object.keys(S.sectors).length, 'written', OUT, (fs.statSync(OUT).size / 1e6).toFixed(1) + ' MB');
