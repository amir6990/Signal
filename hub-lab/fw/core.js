'use strict';
/* fw/core — storage, hashing and statistics shared by the governance layer.
   Storage is append-only JSONL under hub-lab/memory/fw (override with FW_DIR). A later line with the same id
   supersedes an earlier one for reads; the full history stays in the file and in git. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const V = require('../val');

const dir = () => process.env.FW_DIR || path.join(__dirname, '..', 'memory', 'fw');
function file(name) { const d = dir(); fs.mkdirSync(d, { recursive: true }); return path.join(d, name); }
const CACHE = {};   // parsed file per path, invalidated by size/mtime (appends always change the size)
function readLines(name) {
  const f = file(name); if (!fs.existsSync(f)) return [];
  const st = fs.statSync(f), c = CACHE[f]; if (c && c.size === st.size && c.mtimeMs === st.mtimeMs) return c.rows.slice();
  const rows = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)); CACHE[f] = { size: st.size, mtimeMs: st.mtimeMs, rows }; return rows.slice();
}
function append(name, obj) { fs.appendFileSync(file(name), JSON.stringify(obj) + '\n'); return obj; }
function latest(name) { const m = new Map(); readLines(name).forEach(r => m.set(r.id, r)); return Array.from(m.values()); }
function history(name, id) { return readLines(name).filter(r => r.id === id); }
function readJson(name, def) { const f = file(name); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : def; }
function writeJson(name, obj, absPath) { const f = absPath || file(name), t = f + '.tmp'; fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(t, JSON.stringify(obj, null, 1)); fs.renameSync(t, f); return f; }

/* canonical JSON (sorted keys) so the same content always hashes the same */
function stable(o) {
  if (o === null || typeof o !== 'object') return JSON.stringify(o === undefined ? null : o);
  if (Array.isArray(o)) return '[' + o.map(stable).join(',') + ']';
  return '{' + Object.keys(o).filter(k => o[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stable(o[k])).join(',') + '}';
}
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const hashObj = (o, n) => sha(stable(o)).slice(0, n || 16);
const now = () => process.env.FW_NOW || new Date().toISOString();
const isF = x => typeof x === 'number' && isFinite(x);

/* Benjamini-Hochberg q-values (step-up), same order as input; NaN p stays NaN */
function bh(ps) {
  const idx = ps.map((p, i) => [p, i]).filter(x => isF(x[0])).sort((a, b) => a[0] - b[0]), m = idx.length, q = ps.map(() => NaN);
  let run = 1; for (let k = m - 1; k >= 0; k--) { run = Math.min(run, idx[k][0] * m / (k + 1)); q[idx[k][1]] = Math.min(1, run); }
  return q;
}
function wilson(k, n) { if (!n) return null; const z = 1.96, p = k / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, w = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d; return [Math.max(0, c - w), Math.min(1, c + w)]; }

module.exports = { dir, file, readLines, append, latest, history, readJson, writeJson, stable, sha, hashObj, now, isF, bh, wilson,
  mean: V.mean, sd: V.sd, ncdf: V.ncdf, blockP: V.blockP, dsr: V.dsr, pbo: V.pbo, rng: V.rng };
