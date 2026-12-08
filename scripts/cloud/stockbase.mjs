// Stock history base set (hub/data/stocks-base*.json) as it is on disk — the single source of truth for the base pointer (2026-12-08).
// Before this, the cloud engine copied the pointer from the previous stocks.json, so a base republished by the PC (2026-12-01) was never
// named: stocks.json kept pointing at the 2026-11-21 base, which no longer exists. The pointer now also carries the base's last session,
// and the tail is made long enough to reach back to it, so a new device (base + tail) never has a gap between the two.
import fs from 'node:fs'; import path from 'node:path';
const SKEY = 'hub.sigstocks.v1';
function rowsOf(v) { const px = v && v.px; return !px ? 0 : px.__p === 1 ? px.r.length : Array.isArray(px) ? px.length : 0; }
function lastDateOf(v) { const px = v && v.px; if (!px) return 0;
  if (px.__p === 1) { const i = px.k.indexOf('date'), r = px.r[px.r.length - 1]; return r && typeof r[i] === 'number' ? r[i] : 0; }
  const r = Array.isArray(px) ? px[px.length - 1] : null; return r ? +(r.date || (Array.isArray(r) ? r[0] : 0)) || 0 : 0; }
// { publishedAt, by, shards, last } from the files themselves, or null when the base set is missing or incomplete
export function readBase(dir) {
  let h; try { h = JSON.parse(fs.readFileSync(path.join(dir, 'stocks-base.json'), 'utf8')); } catch (e) { return null; }
  const n = +h.shards || 0; if (!n) return null; let last = 0; const rows = {}, mixed = [];
  for (let i = 0; i < n; i++) { let j; try { j = i ? JSON.parse(fs.readFileSync(path.join(dir, 'stocks-base-' + i + '.json'), 'utf8')) : h; } catch (e) { return null; }
    // a shard from another publish (each shard is stamped when built, ~0.1 s apart): the set is mixed. Found 2026-12-08: the PC's 2026-12-01
    // publish committed shards 0–5 and stopped, so shards 6–15 are still the 2026-11-21 ones. A mixed set is still served (it is all there is)
    // but it is marked, and the cloud replaces it with a consistent one at once (engine.mjs, baseSafe keeps every symbol and row)
    if (i && Math.abs(Date.parse(j.publishedAt) - Date.parse(h.publishedAt)) > 60e3) mixed.push(i);
    const D = (j.stores && j.stores[SKEY] && j.stores[SKEY].data) || {}; for (const k of Object.keys(D)) { if (k[0] === '_') continue; const d = lastDateOf(D[k]); if (d > last) last = d; rows[k] = rowsOf(D[k]); } }
  return { publishedAt: h.publishedAt, by: h.by || null, shards: n, last, rows, consistent: !mixed.length, mixed };
}
// sessions the tail must hold: every session after the base's last one (+5 for revisions), at least min; capped at max (then the base is stale)
export function tailLength(sessionDates, baseLast, min = 40, max = 250) {
  const after = new Set(sessionDates.filter(d => d > baseLast)).size, need = Math.max(min, after + 5);
  return { tail: Math.min(need, max), after, stale: need > max };
}

// a new base may replace the old one only if it loses nothing: every symbol of the old base is present with at least as many rows
// (Amir 2026-12-08: history is never discarded; the 2026-12-01 base is kept on branch backup/stocks-base-2026-12-01)
export function baseSafe(oldRows, newRows) {
  const lost = [], shorter = []; for (const k of Object.keys(oldRows || {})) { if (!(k in newRows)) lost.push(k); else if (newRows[k] < oldRows[k]) shorter.push(k + ' ' + oldRows[k] + '→' + newRows[k]); }
  return { ok: !lost.length && !shorter.length, lost, shorter };
}
// the base is republished from the cloud at most weekly (it is ~90 MB; the repository keeps every version)
export function baseDue(base, now = Date.now(), days = 7) { return !base || !(Date.parse(base.publishedAt) > now - days * 864e5); }
