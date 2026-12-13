#!/usr/bin/env node
/* =====================================================================
 * MOBILE PACK — the small price file the iPhone app (hub/m/) reads.
 *
 * The published stock snapshots (hub/data/stocks*.json) are 5 to 11 MB each: too heavy for a phone on a mobile
 * connection. This script reads them (base shards + the newer tail shards, the same merge the hub does) together with
 * the action desk and TGJU's board, and writes hub/data/mobile.json:
 *   cal      the last N market sessions (yyyymmdd), from the total index
 *   idx      total index closes on those sessions
 *   px       per symbol on the desk (trades, warnings and no-signal names): closes aligned to cal (null = no trade)
 *   q        per symbol: last session's [last price, change vs previous close, traded value (rial), live flag]
 *   names    per symbol: [company name, sector]
 *   ent      per symbol on the desk's buy list: the last 15 sessions as [date, high, low, yesterday's close, close, live]
 *            so the phone can check the entry day itself (a one-price day at the upper limit = a full buy queue, no entry)
 *   snap     when the newest stock snapshot was taken: {date, time, open, asOf} (a mid-session snapshot is not the close)
 *   mkt      dollar, tether, Emami coin, 18k gold, ounce: last N daily closes and the latest value with its date
 * Nothing here is a model output: prices only, copied from the published files. No setting, weight or threshold is read.
 *
 *   node scripts/mobile/pack.mjs [--data hub/data] [--out hub/data/mobile.json] [--n 120]
 * ===================================================================== */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const DATA = opt('--data', 'hub/data'), OUT = opt('--out', path.join(DATA, 'mobile.json')), N = +opt('--n', 120);

const rd = (f) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch { return null; } };
// packed tables: {__p:1, k:[cols], r:[[...]]} → array of objects
const unpack = (t) => (t && t.__p && Array.isArray(t.r)) ? t.r.map((row) => Object.fromEntries(t.k.map((k, i) => [k, row[i]]))) : (Array.isArray(t) ? t : []);

// one family of shards: name.json, name-1.json … name-(shards-1).json, each with stores['hub.sigstocks.v1'].data
function shards(name) {
  const head = rd(name + '.json'); if (!head) return { head: null, parts: [] };
  const n = Math.max(1, head.shards || 1), parts = [head];
  for (let i = 1; i < n; i++) { const p = rd(`${name}-${i}.json`); if (p) parts.push(p); }
  return { head, parts };
}
function merge(into, parts) {
  for (const p of parts) {
    const d = p && p.stores && p.stores['hub.sigstocks.v1'] && p.stores['hub.sigstocks.v1'].data; if (!d) continue;
    for (const [sym, v] of Object.entries(d)) {
      if (sym === '_idx') { const t = unpack(v.total); (into._idx ||= new Map()); for (const r of t) if (r.date && r.close > 0) into._idx.set(r.date, r); continue; }
      if (sym.startsWith('_') || !v || !v.px) continue;
      const m = (into[sym] ||= new Map()); for (const r of unpack(v.px)) if (r.date && (r.close > 0 || r.last > 0)) m.set(r.date, r);
    }
  }
}

export function build() {
  const deskF = rd('actiondesk.json'), D = deskF && deskF.stores && deskF.stores['hub.actiondesk.v1'];
  if (!D || !Array.isArray(D.items)) throw new Error('hub/data/actiondesk.json missing or has no items');
  const want = new Set(D.items.filter((it) => it.kind !== 'alloc').map((it) => it.sym).concat((D.noSig || []).map((r) => r.sym)).filter(Boolean));

  const base = shards('stocks-base'), tail = shards('stocks'), all = {};
  merge(all, base.parts); merge(all, tail.parts);                     // tail after base: newer rows replace older ones
  const idx = all._idx || new Map();
  const cal = [...idx.keys()].sort((a, b) => a - b).slice(-N);
  if (cal.length < 20) throw new Error('too few index sessions in the stock snapshots: ' + cal.length);

  const names = {}, head = tail.head || base.head, watch = head && head.stores && head.stores['hub.sigstocks.v1'] && head.stores['hub.sigstocks.v1'].watch;
  for (const w of watch || []) if (w && w.symbol && want.has(w.symbol)) names[w.symbol] = [w.name || '', w.sector || w.csName || ''];

  const px = {}, q = {}, ent = {}; let missing = 0;
  const buySyms = new Set(D.items.filter((it) => it.kind === 'buy').map((it) => it.sym)), tailCal = cal.slice(-15);
  for (const sym of want) {
    const m = all[sym]; if (!m || !m.size) { missing++; continue; }
    const row = cal.map((d) => { const r = m.get(d); return r ? (r.close > 0 ? r.close : r.last) : null; });
    if (row.every((x) => x == null)) { missing++; continue; }
    px[sym] = row;
    const ds = [...m.keys()].sort((a, b) => a - b), last = m.get(ds[ds.length - 1]), prevClose = last.yclose > 0 ? last.yclose : (ds.length > 1 ? m.get(ds[ds.length - 2]).close : null);
    const p = last.last > 0 ? last.last : last.close;
    q[sym] = [p, prevClose > 0 ? +(p / prevClose - 1).toFixed(5) : null, last.val || null, last.live ? 1 : 0, ds[ds.length - 1]];
    if (buySyms.has(sym)) ent[sym] = tailCal.map((d) => m.get(d)).filter(Boolean).map((r) => [r.date, r.high || null, r.low || null, r.yclose || null, r.close > 0 ? r.close : (r.last || null), r.live ? 1 : 0]);
  }

  // gold, coin, FX: TGJU daily closes
  const tg = rd('tgju.json'), S = (tg && tg.stores) || {}, MK = [['dollar', 'hub.sig-fx.v1', 'price_dollar_rl', 'دلار آزاد'], ['usdt', 'hub.sig-fx.v1', 'crypto-tether-irr', 'تتر'],
    ['coin', 'hub.sig-gold.v1', 'sekee', 'سکهٔ امامی'], ['gold18', 'hub.sig-gold.v1', 'geram18', 'طلای ۱۸ عیار'], ['ounce', 'hub.sig-gold.v1', 'ons', 'انس طلا']];
  const mkt = [];
  for (const [id, store, key, fa] of MK) {
    const rows = ((S[store] && S[store].data && S[store].data[key]) || []).filter((r) => r && r.date && r.close > 0).sort((a, b) => a.date - b.date).slice(-N);
    if (!rows.length) continue;
    const l = rows[rows.length - 1], p = rows.length > 1 ? rows[rows.length - 2].close : null;
    mkt.push({ id, fa, unit: id === 'ounce' ? 'دلار' : 'ریال', last: l.close, at: l.date, chg: p ? +(l.close / p - 1).toFixed(5) : null, c: rows.map((r) => r.close), d0: rows[0].date });
  }

  const ixl = idx.get(cal[cal.length - 1]), ixp = idx.get(cal[cal.length - 2]);
  const hm = (head && head.stores && head.stores['hub.sigstocks.v1'] && head.stores['hub.sigstocks.v1'].meta) || {}, ses = hm.session || {};
  const snap = { date: ses.date || null, time: ses.time || null, open: !!ses.open, asOf: hm.asOf || null };
  return {
    version: 1, builtAt: new Date().toISOString(), sessions: cal.length,
    src: { desk: deskF.publishedAt || null, deskAsOf: (D.meta || {}).asOf || null, stocks: (tail.head || {}).publishedAt || null, base: (base.head || {}).publishedAt || null, tgju: (tg || {}).publishedAt || null },
    cal, idx: { c: cal.map((d) => (idx.get(d) || {}).close || null), last: ixl && ixl.close, chg: ixl && ixp ? +(ixl.close / ixp.close - 1).toFixed(5) : null, live: !!(ixl && ixl.live) },
    names, px, q, ent, snap, mkt, missing
  };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1] && process.argv[1].endsWith('pack.mjs')) {
  const out = build(), s = JSON.stringify(out);
  fs.writeFileSync(OUT, s);
  console.log(`mobile pack: ${Object.keys(out.px).length} symbols × ${out.sessions} sessions, ${out.mkt.length} market series, ${out.missing} desk names without prices, ${(s.length / 1024).toFixed(0)} KB → ${OUT}`);
}
