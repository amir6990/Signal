// loads the published history (PC snapshot in the repo): stocks base+tail shards, TGJU gold / FX; returns items {key, cls, X, ref}
const fs = require('fs'), path = require('path'); const D = process.env.HUB_DATA || path.resolve(__dirname, '../../../hub/data');
const unpackRows = o => !o || o.__p !== 1 ? o : o.r.map(a => { const r = {}; o.k.forEach((k, i) => { if (a[i] !== null) r[k] = a[i]; }); return r; });
const isF = x => typeof x === 'number' && isFinite(x), sgn = x => x > 0 ? 1 : x < 0 ? -1 : 0;
function prep(rows) { const n = rows.length; let f = 1; const X = { d: [], o: [], h: [], l: [], c: [], v: [], val: [], lock: [] }, tmp = new Array(n);
  for (let i = n - 1; i >= 0; i--) { const r = rows[i], o = isF(r.open) && r.open > 0 ? r.open : r.close;
    tmp[i] = { d: r.date, o: o * f, h: (r.high || r.close) * f, l: (r.low || r.close) * f, c: r.close * f, v: r.vol || 0, val: r.val || 0, lock: r.high === r.low && r.yclose > 0 ? sgn(r.close - r.yclose) : 0 };
    if (i > 0 && r.yclose > 0 && rows[i - 1].close > 0 && Math.abs(r.yclose / rows[i - 1].close - 1) > 0.002) f *= r.yclose / rows[i - 1].close; }
  tmp.forEach(x => ['d', 'o', 'h', 'l', 'c', 'v', 'val', 'lock'].forEach(k => X[k].push(x[k]))); X.n = n; return X; }
function stocks() { const by = {}, watch = {};
  // only the shards named by the current manifest (older leftover shards in the folder are not part of the snapshot)
  const man = JSON.parse(fs.readFileSync(path.join(D, 'stocks.json'))), shardName = (pre, i) => i === 0 ? pre + '.json' : pre + '-' + i + '.json';
  const files = []; for (let i = 0; i < ((man.base && man.base.shards) || 0); i++) files.push(shardName('stocks-base', i)); for (let i = 0; i < (man.shards || 1); i++) files.push(shardName('stocks', i));
  for (const f of files) { const j = JSON.parse(fs.readFileSync(path.join(D, f))), st = j.stores['hub.sigstocks.v1']; if (st.watch) st.watch.forEach(w => watch[w.symbol] = w);
    for (const [k, v] of Object.entries(st.data || {})) { if (k[0] === '_') continue; const px = unpackRows(v.px) || []; const m = by[k] = by[k] || {}; px.forEach(r => { if (r && r.date && r.close > 0) m[r.date] = r; }); } }
  return Object.entries(by).map(([k, m]) => { const rows = Object.values(m).sort((a, b) => a.date - b.date); const w = watch[k] || {}; return { key: 's:' + k, sym: k, cls: /صندوق/.test(w.sector || '') || w.ftype ? 'fund' : 'stock', ftype: w.ftype, rows }; }); }
function tgju() { const j = JSON.parse(fs.readFileSync(path.join(D, 'tgju.json'))), out = [];
  for (const sk of ['hub.sig-gold.v1', 'hub.sig-fx.v1']) { const st = j.stores[sk]; if (!st) continue; for (const [k, v] of Object.entries(st.data || {})) { const rows = (unpackRows(v) || []).filter(r => r && r.date && r.close > 0); if (rows.length > 300) out.push({ key: 'g:' + k, sym: k, cls: sk === 'hub.sig-gold.v1' ? 'gold' : 'fx', rows }); } }
  return out; }
module.exports = { stocks, tgju, prep };
