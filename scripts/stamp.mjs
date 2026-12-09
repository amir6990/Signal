#!/usr/bin/env node
/* =====================================================================
 * ONE CACHE STAMP — single source of truth: hub/build.json {"stamp","hash"}.
 *
 * Phones keep shared scripts cache-first under ?v=<stamp> (sw.js), so the stamp must change whenever
 * hub/js, hub/css, hub/vendor, sw.js or a page shell changes, and it must be the SAME in every place:
 *   - every page shell (hub/*.html): each ?v=<stamp> and window.HUB_BUILD="<stamp>"
 *   - hub/js/core/manifest.js: HUB_MANIFEST.v
 *   - hub/sw.js: the header comment and the cache name 'hub-<stamp>' (a new name = new service worker = «new version» bar)
 *
 * Do NOT bump the stamp by hand in a pull request. The workflow .github/workflows/build-stamp.yml runs
 * `bump --if-changed` after every push to the default branch and commits the result.
 *
 *   node scripts/stamp.mjs check               exit 1 if any place differs from hub/build.json (also run on pull requests)
 *   node scripts/stamp.mjs apply               write hub/build.json's stamp into every place (repairs drift, e.g. after a merge)
 *   node scripts/stamp.mjs bump [--if-changed] new stamp (UTC yyyymmddHHMM, always above the current one) and apply;
 *                                              with --if-changed only when the content hash differs from the recorded one
 *   option --hub <dir> (default: hub next to this script's repo)
 * ===================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const cmd = args[0] || 'check';
const hi = args.indexOf('--hub');
const HUB = path.resolve(hi >= 0 ? args[hi + 1] : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'hub'));
const BUILD = path.join(HUB, 'build.json');
const S = '(\\d{12})';

// every place the stamp lives: file test → patterns (group 1 = prefix, group 2 = stamp)
const PLACES = [
  { name: 'page shell', match: f => /^[\w-]+\.html$/.test(f), shell: true,
    pats: [new RegExp('(\\?v=)' + S, 'g'), new RegExp('(HUB_BUILD=")' + S, 'g')] },
  { name: 'manifest', match: f => f === 'js/core/manifest.js', required: true,
    pats: [new RegExp('(HUB_MANIFEST = \\{"v":")' + S, 'g')] },
  { name: 'service worker', match: f => f === 'sw.js', required: true,
    pats: [new RegExp('(service worker — version )' + S, 'g'), new RegExp("('hub-)" + S, 'g')] }
];

function read(f) { return fs.readFileSync(path.join(HUB, f), 'utf8'); }
function readBuild() { try { return JSON.parse(fs.readFileSync(BUILD, 'utf8')); } catch (e) { return null; } }

// the files that carry a stamp: page shells that have one, manifest.js and sw.js
function stampedFiles() {
  const out = [];
  for (const f of fs.readdirSync(HUB)) {
    const p = PLACES[0]; if (!p.match(f)) continue;
    const s = read(f); if (p.pats.some(r => s.search(new RegExp(r.source)) >= 0)) out.push({ f, p });
  }
  for (const p of PLACES.slice(1)) for (const f of ['js/core/manifest.js', 'sw.js']) if (p.match(f) && fs.existsSync(path.join(HUB, f))) out.push({ f, p });
  return out;
}

function found(s, p) { const r = []; for (const re of p.pats) for (const m of s.matchAll(new RegExp(re.source, 'g'))) r.push(m[2]); return r; }
function put(s, p, v) { for (const re of p.pats) s = s.replace(new RegExp(re.source, 'g'), (_, a) => a + v); return s; }

// problems: places whose stamp differs from want, places that lost their stamp, page shells loading js/css unstamped
function check(want) {
  const bad = [];
  for (const { f, p } of stampedFiles()) {
    const s = read(f), got = found(s, p);
    if (!got.length && p.required) bad.push(`${f}: no stamp found`);
    const off = [...new Set(got.filter(x => x !== want))];
    if (off.length) bad.push(`${f}: ${got.filter(x => x !== want).length} stamp(s) ${off.join(', ')} ≠ ${want}`);
    if (p.pats.length && p.pats[1] && f.endsWith('.html')) {
      if (!new RegExp(p.pats[1].source).test(s)) bad.push(`${f}: no window.HUB_BUILD`);
      const loose = (s.match(/(?:src|href)="(?:js|css|vendor)\/[^"?]*"/g) || []);
      if (loose.length) bad.push(`${f}: loads without ?v= (stays cached on phones): ${loose.slice(0, 3).join(' ')}`);
    }
  }
  return bad;
}

function apply(v) { let n = 0; for (const { f, p } of stampedFiles()) { const s = read(f), t = put(s, p, v); if (t !== s) { fs.writeFileSync(path.join(HUB, f), t); n++; } } return n; }

// content hash of everything a phone caches under the stamp, with the stamp itself masked out
function contentHash() {
  const h = crypto.createHash('sha256'), files = [];
  const walk = d => { const a = path.join(HUB, d); if (!fs.existsSync(a)) return; for (const e of fs.readdirSync(a, { withFileTypes: true }).sort((x, y) => x.name < y.name ? -1 : 1)) {
    const r = d + '/' + e.name; if (e.isDirectory()) walk(r); else files.push(r); } };
  ['js', 'css', 'vendor'].forEach(walk);
  stampedFiles().forEach(({ f }) => { if (!files.includes(f)) files.push(f); });
  const mask = new Map(stampedFiles().map(({ f, p }) => [f, p]));
  for (const f of files.sort()) {
    let b = fs.readFileSync(path.join(HUB, f));
    if (mask.has(f)) b = Buffer.from(put(b.toString('utf8'), mask.get(f), 'STAMP'));
    h.update(f + '\0'); h.update(b); h.update('\0');
  }
  return h.digest('hex').slice(0, 16);
}

function nextStamp(cur) {
  const d = new Date(), z = n => String(n).padStart(2, '0');
  let v = `${d.getUTCFullYear()}${z(d.getUTCMonth() + 1)}${z(d.getUTCDate())}${z(d.getUTCHours())}${z(d.getUTCMinutes())}`;
  if (cur && /^\d{12}$/.test(cur) && v <= cur) v = String(BigInt(cur) + 1n);   // never repeat or go back
  return v;
}

function currentStamp() {
  const b = readBuild(); if (b && /^\d{12}$/.test(b.stamp || '')) return b.stamp;
  const m = read('js/core/manifest.js').match(/HUB_MANIFEST = \{"v":"(\d{12})"/); return m ? m[1] : null;   // first run: adopt manifest's
}

function writeBuild(stamp, hash) { fs.writeFileSync(BUILD, JSON.stringify({ stamp, hash, note: 'Set by scripts/stamp.mjs (build-stamp workflow). Do not edit by hand or bump in a PR.' }, null, 1) + '\n'); }

if (cmd === 'check') {
  const b = readBuild(); if (!b || !/^\d{12}$/.test(b.stamp || '')) { console.error(`stamp: ${path.relative(process.cwd(), BUILD)} missing or invalid`); process.exit(1); }
  const bad = check(b.stamp);
  if (bad.length) { console.error(`stamp: ${bad.length} problem(s); run \`node scripts/stamp.mjs apply\`\n  ` + bad.join('\n  ')); process.exit(1); }
  console.log(`stamp: ${b.stamp} everywhere (${stampedFiles().length} files)`);
} else if (cmd === 'apply') {
  const v = currentStamp(); if (!v) { console.error('stamp: no current stamp'); process.exit(1); }
  const n = apply(v); if (!readBuild()) writeBuild(v, contentHash());
  console.log(`stamp: ${v} written to ${n} file(s)`);
} else if (cmd === 'bump') {
  // highest stamp anywhere (a hand-bumped page from an old PR may be ahead of build.json): a new stamp must be above it
  const seen = stampedFiles().flatMap(({ f, p }) => found(read(f), p)), b = readBuild(), base = currentStamp();
  const top = [base, ...seen].filter(Boolean).sort().pop();
  apply(base || top || '000000000000');                               // repair drift to build.json first, so the hash is of a consistent tree
  const h = contentHash();
  if (args.includes('--if-changed') && b && b.hash === h) { console.log(`stamp: content unchanged, ${base} everywhere`); process.exit(0); }
  const v = nextStamp(top), n = apply(v); writeBuild(v, h);
  console.log(`stamp: ${base} → ${v} (${n} file(s))`);
} else { console.error('usage: stamp.mjs check | apply | bump [--if-changed] [--hub dir]'); process.exit(2); }
