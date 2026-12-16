// The Altis AMMIM families must be built exactly as the Finance Hub research harness built them (research/refit/famlib.js),
// so the frozen pre-registered study applies unchanged. Checks every family except shares (which come from the engine's own
// panel, a different TSETMC export): same assets in the same order, same dates and prices, same external series.
// Usage: node tests/market/test_ammim_family.mjs [hist store]   (without a store, one is seeded from hub/data first)
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
let store = process.argv[2];
if (!store) { store = '/tmp/test-ammim-hist.json.gz'; execFileSync('node', ['scripts/market/engine/hist/seed.mjs', 'hub/data', store], { stdio: 'ignore' }); }
const ALT = require('../../scripts/market/engine/ammim/lib.cjs').open({ hist: store });
const FL = require('../../research/refit/famlib.js');
let fail = 0, ok = 0;
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i] || (v == null && b[i] == null) || (Number.isNaN(v) && Number.isNaN(b[i])));
function check(f) {
  const A = ALT.family(f), H = FL.family(f), bad = [];
  if (A.A.length !== H.A.length) bad.push('assets ' + A.A.length + ' vs ' + H.A.length);
  H.A.forEach((h, i) => { const a = A.A[i]; if (!a) return; for (const k of Object.keys(h)) { const x = a[k], y = h[k]; if (Array.isArray(y) ? !Array.isArray(x) || !same(x, y) : x !== y) { bad.push(h.key + '.' + k + (Array.isArray(y) ? ' n' + (x || []).length + '/' + y.length : ' ' + x + '/' + y)); break; } } });
  for (const k of Object.keys(H.ext)) for (const c of ['d', 'c', 'h', 'l']) if (!A.ext[k] || !same(A.ext[k][c], H.ext[k][c])) bad.push('ext.' + k + '.' + c);
  if (Object.keys(A.ext).join() !== Object.keys(H.ext).join()) bad.push('ext keys');
  if (bad.length) { fail++; console.log('FAIL', f, bad.slice(0, 6).join('; ')); } else { ok++; console.log('ok', f, A.A.length, 'assets'); }
}
for (const f of ['gold', 'fx', 'crypto', 'cmdty', 'world', 'index', 'eqfund', 'cfund', 'fixed']) check(f);
console.log(ok + ' families match, ' + fail + ' differ');

// Today's forecasts: the Hub's stored models scored on the Altis-built families (cut at the date the Hub last scored) must give the
// Hub's own forecasts (hub/data/ammim.json, hub.ammimnow.v1).
const { scoreFamily } = require('../../scripts/market/engine/ammim/score.cjs'), { open } = require('../../scripts/market/engine/ammim/lib.cjs');
let hubAm = null; try { hubAm = JSON.parse(fs.readFileSync('hub/data/ammim.json', 'utf8')).stores; } catch (e) { console.log('no hub/data/ammim.json: forecast check skipped'); }
if (hubAm) {
  const zlib = require('node:zlib'), L = hubAm['hub.ammim.v1'], N = hubAm['hub.ammimnow.v1'], S = JSON.parse(zlib.gunzipSync(fs.readFileSync(store)));
  for (const f of Object.keys(L.models || {})) {
    if (f === 'stock') continue;
    const ds = Object.values(N.by).filter((o) => o.fam === f).map((o) => Object.values(o.h)[0].d); if (!ds.length) continue;
    const cut = Math.max(...ds), S2 = JSON.parse(JSON.stringify(S)); for (const k in S2.series) S2.series[k].rows = S2.series[k].rows.filter((r) => r[0] <= cut);
    const out = { by: {} }; scoreFamily(f, L, open({ hist: S2 }).family(f), out);
    let cmp = 0, md = 0;
    for (const k in out.by) { const b = N.by[k]; if (!b) continue; for (const h in out.by[k].h) { const ea = out.by[k].h[h], eb = b.h[h]; if (!eb || ea.d !== eb.d) continue; for (const tg in ea.p) { if (!eb.p[tg]) continue; cmp++; ea.p[tg].forEach((v, i) => { md = Math.max(md, Math.abs(v - eb.p[tg][i])); }); } } }
    if (md > 1e-3) { fail++; console.log('FAIL forecasts', f, 'max difference', md); } else console.log('ok forecasts', f, cmp, 'cells', cmp ? '' : '(no common date; not compared)');
  }
}
process.exit(fail ? 1 : 0);
