'use strict';
/* fw/manifest — what is needed to reproduce a result: code version (git sha + per-file hashes, dirty flag), the exact
   input data (content hash + range), parameters, random seed, command and runtime. verify() tells whether the code
   that produced a record is still the code in the tree; replay() re-runs a registered runner and compares result hashes. */
const fs = require('fs'), path = require('path'), cp = require('child_process'), C = require('./core');
const ROOT = path.join(__dirname, '..', '..');
const rel = p => path.relative(ROOT, path.resolve(ROOT, p)).split(path.sep).join('/');
function git(args) { try { return cp.execFileSync('git', args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch (e) { return null; } }
const fileHash = p => { const f = path.resolve(ROOT, p); return fs.existsSync(f) ? C.sha(fs.readFileSync(f)).slice(0, 16) : null; };
/* data: either {files:[paths]} (hash of bytes) or {object} (hash of canonical JSON); range is informational */
function dataHash(data) {
  if (!data) return null;
  if (data.files) return C.sha(data.files.map(f => rel(f) + ':' + fileHash(f)).join('|')).slice(0, 16);
  return C.hashObj(data.object);
}
function build(o) {
  const files = (o.code || []).map(rel), codeHash = {}; files.forEach(f => { codeHash[f] = fileHash(f); });
  const dirty = files.length ? !!git(['status', '--porcelain', '--'].concat(files)) : null;
  return { gitSha: git(['rev-parse', 'HEAD']), dirty, codeHash, dataHash: dataHash(o.data), dataFiles: o.data && o.data.files ? o.data.files.map(rel) : undefined,
    dataRange: o.dataRange || null, params: o.params || {}, seed: o.seed == null ? null : o.seed, cmd: o.cmd || null, node: process.version, builtAt: C.now() };
}
/* what is missing for the record to count as reproducible */
function gaps(m) {
  const out = []; if (!m) return ['no manifest'];
  if (!m.gitSha) out.push('git sha'); if (!m.codeHash || !Object.keys(m.codeHash).length) out.push('code hashes');
  if (m.dirty) out.push('code had uncommitted changes when run'); if (!m.dataHash) out.push('data hash'); if (!m.cmd) out.push('command');
  return out;
}
/* is the code that produced the record unchanged in the current tree? */
function verify(m) {
  const changed = Object.keys((m && m.codeHash) || {}).filter(f => fileHash(f) !== m.codeHash[f]);
  const dataChanged = m && m.dataFiles ? dataHash({ files: m.dataFiles }) !== m.dataHash : null;
  return { codeMatch: changed.length === 0, changed, dataMatch: dataChanged == null ? null : !dataChanged };
}
const RUNNERS = {};
function runner(name, fn) { RUNNERS[name] = fn; }
/* re-run and compare: the runner gets the record and must return the same results object */
function replay(rec) {
  const fn = RUNNERS[rec.manifest && rec.manifest.runner]; if (!fn) return { ran: false, why: 'no registered runner "' + (rec.manifest && rec.manifest.runner) + '"' };
  const res = fn(rec), h = resultHash(res); return { ran: true, match: h === rec.resultHash, resultHash: h, expected: rec.resultHash, at: C.now() };
}
const VOLATILE = ['at', 'builtAt', 'completedAt', 'elapsedMs'];
function resultHash(res) { const strip = o => Array.isArray(o) ? o.map(strip) : o && typeof o === 'object' ? Object.keys(o).filter(k => VOLATILE.indexOf(k) < 0).reduce((a, k) => (a[k] = strip(o[k]), a), {}) : o; return C.hashObj(strip(res)); }
function commitTime(p) { const t = git(['log', '-1', '--diff-filter=A', '--format=%cI', '--', rel(p)]); return t || null; }
module.exports = { ROOT, build, gaps, verify, replay, runner, resultHash, fileHash, dataHash, commitTime, git, rel };
