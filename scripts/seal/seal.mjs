#!/usr/bin/env node
/* Private data for the cloud jobs (format: hub/js/core/seal.js).
 *
 *   node scripts/seal/seal.mjs open  [dir]        decrypt every sealed file under dir (default hub/data) in place, so a job reads plain data
 *   node scripts/seal/seal.mjs close [dir|files…] encrypt every plain sealable file again before `git add`. A file whose plain text equals
 *                                                 the committed (HEAD) version gets the committed envelope back byte for byte, so an
 *                                                 unchanged file never shows up as a change.
 *   node scripts/seal/seal.mjs init  [dir]        once: write dir/seal.json (salt, iterations, check), then encrypt everything (close)
 *   node scripts/seal/seal.mjs check [dir]        is HUB_DATA_PASSPHRASE the passphrase of dir/seal.json?
 *
 * The passphrase comes only from the environment (HUB_DATA_PASSPHRASE = the repository secret). It is never printed.
 * Before init (no seal.json) and without the secret, open/close do nothing, so jobs keep working as before the switch.
 * After init, close REFUSES to leave a sealable file plain when the secret is missing: nothing private is published by mistake.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Seal = require('../../hub/js/core/seal.js');
const [cmd = 'check', ...rest] = process.argv.slice(2);
const PASS = process.env.HUB_DATA_PASSPHRASE || '';
const say = (...a) => console.log('[seal]', ...a);
const die = (m) => { console.error('::error::' + m); process.exit(1); };

function walk(d) { const out = []; if (!fs.existsSync(d)) return out; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) out.push(...walk(p)); else if (/\.(json|csv)$/.test(e.name)) out.push(p); } return out; }
function dataDir(args) { const a = args.find(x => fs.existsSync(x) && fs.statSync(x).isDirectory()); return a || 'hub/data'; }
function targets(args) { const files = args.filter(x => fs.existsSync(x) && fs.statSync(x).isFile()); return files.length ? files : walk(dataDir(args)); }
function sealDirOf(f) { let d = path.dirname(path.resolve(f)); while (d !== path.dirname(d)) { if (fs.existsSync(path.join(d, 'seal.json'))) return d; if (path.basename(d) === 'data') return d; d = path.dirname(d); } return path.resolve('hub/data'); }
function headText(f) { try { return execFileSync('git', ['show', 'HEAD:' + path.relative(gitRoot(), path.resolve(f)).split(path.sep).join('/')], { encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { return null; } }
let ROOT = null; function gitRoot() { if (ROOT) return ROOT; try { ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim(); } catch (e) { ROOT = process.cwd(); } return ROOT; }

const KEYS = {};
async function keyFor(dir) {
  if (KEYS[dir]) return KEYS[dir];
  const pf = path.join(dir, 'seal.json'); if (!fs.existsSync(pf)) return null;
  if (!PASS) return null;
  const P = JSON.parse(fs.readFileSync(pf, 'utf8')), k = await Seal.derive(PASS, P);
  try { await Seal.verify(P, k); } catch (e) { die('HUB_DATA_PASSPHRASE does not match ' + pf + ' (the secret was changed?)'); }
  return (KEYS[dir] = k);
}

async function openAll(args) {
  let n = 0, files = targets(args);
  for (const f of files) { const t = fs.readFileSync(f, 'utf8'); if (!Seal.looksSealed(t)) continue;
    const k = await keyFor(sealDirOf(f)); if (!k) die('sealed data found (' + f + ') but HUB_DATA_PASSPHRASE is not set for this job');
    fs.writeFileSync(f, await Seal.open(JSON.parse(t), k)); n++; }
  say('opened', n, 'files');
}
async function closeAll(args) {
  let n = 0, kept = 0, plainLeft = [], files = targets(args);
  for (const f of files) { const rel = path.relative(sealDirOf(f), path.resolve(f)).split(path.sep).join('/');
    if (!Seal.sealable(rel)) continue; const t = fs.readFileSync(f, 'utf8'); if (Seal.looksSealed(t)) continue;
    const dir = sealDirOf(f), k = await keyFor(dir);
    if (!k) { plainLeft.push(f); continue; }
    const h = headText(f);
    if (h && Seal.looksSealed(h)) { try { if (await Seal.open(JSON.parse(h), k) === t) { fs.writeFileSync(f, h); kept++; continue; } } catch (e) { /* older key: seal anew */ } }
    fs.writeFileSync(f, await Seal.closeText(t, k, /\.csv$/.test(f) ? 'text' : 'json') + '\n'); n++; }
  if (plainLeft.length) { const sealed = plainLeft.some(f => fs.existsSync(path.join(sealDirOf(f), 'seal.json')));
    if (sealed) die('HUB_DATA_PASSPHRASE is not set: refusing to publish ' + plainLeft.length + ' private files in plain text (' + plainLeft.slice(0, 3).join(', ') + ' …)');
    say('not switched on yet (no seal.json): ' + plainLeft.length + ' files stay plain'); }
  say('sealed', n, 'changed files,', kept, 'unchanged');
}
async function init(args) {
  if (!PASS) die('HUB_DATA_PASSPHRASE is not set');
  if (PASS.length < 12) die('HUB_DATA_PASSPHRASE is too short (use at least 12 characters, e.g. five random words)');
  const dir = dataDir(args), pf = path.join(dir, 'seal.json');
  if (fs.existsSync(pf)) { say('seal.json already exists'); } else { fs.writeFileSync(pf, JSON.stringify(await Seal.makeParams(PASS), null, 1) + '\n'); say('wrote', pf); }
  await closeAll([dir]);
}
async function check(args) { const k = await keyFor(path.resolve(dataDir(args))); if (!k) die(PASS ? 'no seal.json yet' : 'HUB_DATA_PASSPHRASE is not set'); say('passphrase matches'); }

const run = { open: openAll, close: closeAll, init, check }[cmd];
if (!run) die('usage: seal.mjs open|close|init|check [dir|files…]');
await run(rest);
