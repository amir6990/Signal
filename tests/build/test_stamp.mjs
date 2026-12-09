/* One cache stamp (scripts/stamp.mjs): the repo is consistent, drift is caught and repaired, bump changes every place
 * only when cached content changed, and the stamp never goes back.  node tests/build/test_stamp.mjs */
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert';
import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), SCRIPT = path.join(REPO, 'scripts/stamp.mjs');
const run = (hub, ...a) => { try { return { ok: true, out: execFileSync('node', [SCRIPT, ...a, ...(hub ? ['--hub', hub] : [])], { encoding: 'utf8', stdio: 'pipe' }) }; } catch (e) { return { ok: false, out: String(e.stdout) + String(e.stderr) }; } };
let fails = 0; const t = (n, f) => { try { f(); console.log('ok   ' + n); } catch (e) { fails++; console.log('FAIL ' + n + '\n     ' + e.message); } };

t('repo: every page shell, manifest.js and sw.js carry the stamp in hub/build.json', () => { const r = run(null, 'check'); assert.ok(r.ok, r.out); });

// a small copy of the hub: two shells, manifest.js, sw.js, one script and the stylesheet (vendor left out on purpose)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stamp-')), H = path.join(REPO, 'hub');
fs.mkdirSync(path.join(tmp, 'js/core'), { recursive: true }); fs.mkdirSync(path.join(tmp, 'css'));
for (const f of ['index.html', 'desk.html', 'sw.js', 'build.json', 'js/core/manifest.js', 'js/core/util.js', 'css/hub.css']) fs.copyFileSync(path.join(H, f), path.join(tmp, f));
const rd = f => fs.readFileSync(path.join(tmp, f), 'utf8'), stampOf = () => JSON.parse(rd('build.json')).stamp, stamp0 = stampOf();
const all = () => [...rd('index.html').matchAll(/\?v=(\d{12})|HUB_BUILD="(\d{12})/g), ...rd('desk.html').matchAll(/\?v=(\d{12})|HUB_BUILD="(\d{12})/g),
  ...rd('js/core/manifest.js').matchAll(/"v":"(\d{12})"/g), ...rd('sw.js').matchAll(/version (\d{12})|'hub-(\d{12})/g)].map(m => m[1] || m[2]);

t('copy is consistent', () => { const r = run(tmp, 'check'); assert.ok(r.ok, r.out); });
t('bump --if-changed with nothing changed leaves every stamp alone', () => {
  // the copy has fewer files than the repo, so record the copy's own hash first (as the workflow would on its first run)
  const b = JSON.parse(rd('build.json')); b.hash = 'x'; fs.writeFileSync(path.join(tmp, 'build.json'), JSON.stringify(b));
  run(tmp, 'bump', '--if-changed'); const s = stampOf(); assert.ok(s > stamp0);
  run(tmp, 'bump', '--if-changed'); assert.strictEqual(stampOf(), s, 'second run is a no-op'); assert.ok(all().every(x => x === s));
});
t('one page with an old stamp fails the check, apply repairs it', () => {
  const s = stampOf(); fs.writeFileSync(path.join(tmp, 'desk.html'), rd('desk.html').replace(/\?v=\d{12}/, '?v=202001010000'));
  const r = run(tmp, 'check'); assert.ok(!r.ok && /desk\.html/.test(r.out), r.out);
  assert.ok(run(tmp, 'apply').ok); assert.ok(run(tmp, 'check').ok); assert.ok(all().every(x => x === s));
});
t('a script loaded without ?v= fails the check', () => {
  const s = rd('index.html'); fs.writeFileSync(path.join(tmp, 'index.html'), s.replace('</head>', '<script src="js/core/new.js"></script></head>'));
  const r = run(tmp, 'check'); assert.ok(!r.ok && /without \?v=/.test(r.out), r.out); fs.writeFileSync(path.join(tmp, 'index.html'), s);
});
t('a changed script bumps the stamp everywhere (pages, HUB_BUILD, manifest, sw cache name), upward', () => {
  const s0 = stampOf(); fs.appendFileSync(path.join(tmp, 'js/core/util.js'), '\n// change\n'); run(tmp, 'bump', '--if-changed');
  const s1 = stampOf(), v = all();
  assert.ok(s1 > s0, `${s1} > ${s0}`); assert.ok(v.length > 10 && v.every(s => s === s1), [...new Set(v)].join(','));
  assert.ok(rd('sw.js').includes(`'hub-${s1}'`)); assert.ok(run(tmp, 'check').ok);
});
t('a page edited in a PR (stamp untouched) is picked up too', () => {
  const s1 = stampOf(); fs.appendFileSync(path.join(tmp, 'desk.html'), '\n<!-- edit -->\n'); run(tmp, 'bump', '--if-changed');
  assert.ok(stampOf() > s1);
});
t('a merge that left a page on another stamp is repaired by bump, no other change needed', () => {
  const s1 = stampOf(); fs.writeFileSync(path.join(tmp, 'index.html'), rd('index.html').replace(/\?v=\d{12}/g, '?v=203001010000'));
  run(tmp, 'bump', '--if-changed'); assert.ok(run(tmp, 'check').ok); assert.strictEqual(stampOf(), s1, 'a stamp-only difference does not need a new stamp');
});
fs.rmSync(tmp, { recursive: true, force: true });
console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
