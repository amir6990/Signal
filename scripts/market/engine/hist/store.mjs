// The engine's own price-history store for the AMMIM models (gold, FX, world markets, crypto, commodities, the two TSE indices, funds).
// Shares come from the engine's price panel (panel.npz), not from here.
// File: one JSON object, gzip-compressed:
//   { v: 1, at, series: { key: { kind, src, ok, rows } }, funds: { sym: { ins, ftype, sector } }, sectors: { insCode: sector } }
//   kind 'px'  rows [date, open, high, low, close]                        (open/high/low may be null)
//   kind 'tse' rows [date, open, high, low, close, yclose, vol, val]      (one TSETMC trading day)
//   ok = when the series was last read from its source (ms); a series that could not be read keeps its rows and its old ok.
// Dates are Gregorian yyyymmdd numbers, oldest first.
import fs from 'node:fs';
import zlib from 'node:zlib';

export const KIND = { px: 5, tse: 8 };
export function empty() { return { v: 1, at: 0, series: {}, funds: {}, sectors: {} }; }
export function read(file) {
  if (!file || !fs.existsSync(file)) return empty();
  let b = fs.readFileSync(file); if (b[0] === 0x1f && b[1] === 0x8b) b = zlib.gunzipSync(b);
  const j = JSON.parse(b.toString('utf8')); if (!j || j.v !== 1 || !j.series) throw new Error('not a history store: ' + file);
  j.funds = j.funds || {}; j.sectors = j.sectors || {}; return j;
}
export function write(file, S) { S.at = Date.now(); const b = Buffer.from(JSON.stringify(S)); fs.writeFileSync(file, /\.gz$/.test(file) ? zlib.gzipSync(b, { level: 9 }) : b); }
const fin = (x) => typeof x === 'number' && Number.isFinite(x);
// a row is kept only when its date is a real yyyymmdd and its close is positive; numbers that are not finite become null
export function clean(kind, rows) {
  const w = KIND[kind], out = [];
  for (const r of rows || []) {
    if (!Array.isArray(r) || !(r[0] > 19000101 && r[0] < 21000101) || !(fin(r[4]) && r[4] > 0)) continue;
    const x = new Array(w); for (let i = 0; i < w; i++) x[i] = i === 0 ? r[0] : fin(r[i]) ? r[i] : null; out.push(x);
  }
  return out;
}
// merge: a date in the new read replaces the stored row for that date
export function merge(kind, old, add) {
  const m = new Map(); for (const r of clean(kind, old)) m.set(r[0], r); for (const r of clean(kind, add)) m.set(r[0], r);
  return [...m.values()].sort((a, b) => a[0] - b[0]);
}
// put: append-only. Rows dated on or before the store's last date are never changed or added, so the seeded history (the
// Finance Hub's own series, which the AMMIM models were studied on) keeps its dates and closes exactly; a source that labels
// its days differently (for example one trading day apart) can only extend the series, never rewrite it. Before appending,
// the source's row for the store's last date, when it has one, must agree with the stored close within 1%; otherwise nothing
// is appended and the result says why (mismatch), so a source that changed convention is caught rather than spliced in.
export function put(S, key, kind, src, rows, ok) {
  const s = S.series[key] || (S.series[key] = { kind, src, ok: 0, rows: [] });
  if (s.kind !== kind) throw new Error('series ' + key + ' changes kind');
  const before = s.rows.length, last = before ? s.rows[before - 1][0] : 0, add = clean(kind, rows);
  const res = { key, n: before, added: 0, last, was: last };
  if (before) {
    const same = add.find((r) => r[0] === last), lc = s.rows[before - 1][4];
    if (same && Math.abs(same[4] / lc - 1) > 0.01) { res.mismatch = { date: last, stored: lc, source: same[4] }; return res; }
  }
  const fresh = add.filter((r) => r[0] > last);
  s.rows = merge(kind, s.rows, fresh); s.src = src || s.src; if (ok) s.ok = ok;
  res.n = s.rows.length; res.added = s.rows.length - before; res.last = res.n ? s.rows[res.n - 1][0] : 0;
  return res;
}
