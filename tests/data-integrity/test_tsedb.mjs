// tse.ir cross-check (2026-12-08): Jalali parsing, day-by-day comparison, report-only check, and the guarded POST in the desktop proxy.
// Offline, no browser, no network.   node tests/data-integrity/test_tsedb.mjs [HUB_ROOT]
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
const HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.resolve(HERE, '..', '..'), HUB = path.resolve(process.argv[2] || path.join(REPO, 'hub'));
const SAMPLE = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures/tsd-432-total-index-sample.json'), 'utf8'));
const PUB = JSON.parse(fs.readFileSync(path.join(HUB, 'data/tse.json'), 'utf8')).stores;
const J = x => JSON.parse(JSON.stringify(x));
let pass = 0, fail = 0; const tests = []; const t = (name, fn) => tests.push([name, fn]);

// a page context: Hub.util.store in memory, an error list, and (optionally) a fetch and a location
function page(opt = {}) {
  const mem = {}, errs = [], ctx = { console, setTimeout: opt.noTimers ? () => 0 : setTimeout, clearTimeout, JSON, Promise, AbortController };
  ctx.globalThis = ctx; ctx.window = ctx; if (opt.location) ctx.location = opt.location; if (opt.fetch) ctx.fetch = opt.fetch;
  ctx.Hub = { util: { store: { get: (k, d) => (k in mem ? J(mem[k]) : d), set: (k, v) => { mem[k] = J(v); return true; } }, errors: { log: (src, msg) => errs.push([src, msg]) } } };
  vm.createContext(ctx); for (const f of ['jalali.js', 'tsedb.js']) vm.runInContext(fs.readFileSync(path.join(HUB, 'js/core', f), 'utf8'), ctx);
  return { ctx, mem, errs, T: ctx.Hub.tsedb };
}

t('Jalali dates convert to the Gregorian yyyymmdd the hub stores (Latin and Persian digits)', () => {
  const { T } = page();
  assert.equal(T.jdate('1404/09/17'), 20251208); assert.equal(T.jdate('۱۴۰۵/۰۸/۲۴'), 20261115); assert.equal(T.jdate('1405/1/1'), 20260321);
  assert.equal(T.jdate('bad'), null);
});
t('the site answer parses into sorted daily rows, one per day', () => {
  const { T } = page(), s = T.parse(SAMPLE);
  assert.equal(s.length, 1); assert.ok(s[0].rows.length > 200, 'rows ' + s[0].rows.length);
  assert.ok(s[0].rows.every((r, i, a) => !i || r.date > a[i - 1].date), 'sorted, unique');
  assert.deepEqual(J(s[0].rows[0]), { date: 20251208, close: 3482325.41 });
  assert.equal(T.parse({ data: SAMPLE })[0].rows.length, s[0].rows.length, 'a {data:[…]} wrapper is accepted');
  assert.deepEqual(J(T.parse(null)), []);
});
t('published total index agrees with tse.ir on every common day; the hub-only days are listed, not called mismatches', () => {
  const { T, mem } = page(); mem['hub.longview.v1'] = PUB['hub.longview.v1'];
  const r = T.compare(T.ours('32097828799138957'), T.parse(SAMPLE)[0].rows);
  assert.ok(r.common >= 200, 'common ' + r.common); assert.equal(r.mism.length, 0, JSON.stringify(r.mism.slice(0, 3))); assert.equal(r.matched, r.common);
  assert.ok(r.onlyOurs.includes(20261115) && r.onlyOurs.includes(20261116), 'the two days tse.ir does not list: ' + r.onlyOurs);
});
t('a changed value and a missing day are both caught', () => {
  const { T } = page(), th = T.parse(SAMPLE)[0].rows, ours = J(th);
  ours[50].close *= 1.01; const gone = ours.splice(80, 1)[0];
  const r = T.compare(ours, th);
  assert.equal(r.mism.length, 1); assert.equal(r.mism[0].date, th[50].date); assert.ok(Math.abs(r.mism[0].diff - 0.01) < 1e-6);
  assert.deepEqual(J(r.onlyTheirs), [gone.date]); assert.equal(r.onlyOurs.length, 0);
  assert.equal(T.compare(J(th).map(x => ({ date: x.date, close: x.close * 1.0001 })), th).mism.length, 0, 'rounding (0.01 %) is not a mismatch');
});
t('check() asks tse.ir through the application proxy, writes only hub.tsecheck.v1 and logs disagreements', async () => {
  const calls = [], lv = J(PUB['hub.longview.v1']);
  const fetch = async (url, init) => { calls.push([url, init && init.method, init && init.body]);
    if (url === '/proxy/health') return { ok: true, json: async () => ({ ok: true, proxy: 'hub-desktop' }) };
    const b = JSON.parse(init.body), id = b.extradatas[0].formId;
    return { ok: true, status: 200, json: async () => (id === 432 ? SAMPLE : []) }; };
  const P = page({ fetch, location: { protocol: 'hub:', hostname: 'app', search: '' }, noTimers: true }); P.mem['hub.longview.v1'] = lv;
  const before = Object.keys(P.mem).sort(), run = await P.T.check();
  assert.equal(calls[0][0], '/proxy/health');
  const post = calls.filter(c => c[1] === 'POST'); assert.equal(post.length, 2);
  assert.equal(post[0][0], '/proxy?url=' + encodeURIComponent('https://webgw.tse.ir/cms/TSD/api/v1/Visit/DynamicTSD'));
  assert.deepEqual(JSON.parse(post[0][2]), { period: 'day', extradatas: [{ formId: 432, itemId: null }], from: null, to: null });
  assert.deepEqual(Object.keys(P.mem).sort(), before.concat(['hub.tsecheck.v1']).sort(), 'no other key written');
  assert.deepEqual(P.mem['hub.longview.v1'], lv, 'stored series untouched');
  const r432 = run.results.find(r => r.formId === 432), r438 = run.results.find(r => r.formId === 438);
  assert.equal(r432.status, 'gaps'); assert.equal(r432.res.mism.length, 0); assert.equal(r438.status, 'no-data');
  assert.equal(P.mem['hub.tsecheck.v1'].runs.length, 1);
  assert.equal(P.errs.length, 1); assert.match(P.errs[0][1], /فقط در هاب/);
});
t('outside the desktop application nothing is fetched (phone / GitHub Pages)', async () => {
  let n = 0; const P = page({ fetch: async () => { n++; return { ok: false }; }, location: { protocol: 'https:', hostname: 'amir6990.github.io', search: '' }, noTimers: true });
  const run = await P.T.check(); assert.equal(n, 0); assert.ok(run.results.every(r => r.status === 'error'));
});
t('desktop proxy: tse.ir host allowed; POST only to the exact data URLs, never anywhere else', () => {
  const req = createRequire(import.meta.url), S = req(path.join(REPO, 'hub-desktop/server.js'));
  assert.ok(S.ALLOW.has('webgw.tse.ir'));
  assert.equal(S.postOK('https://webgw.tse.ir/cms/TSD/api/v1/Visit/DynamicTSD'), true);
  for (const bad of ['https://webgw.tse.ir/cms/TSD/api/v1/Visit/DynamicTSD?x=1', 'http://webgw.tse.ir/cms/TSD/api/v1/Visit/DynamicTSD', 'https://webgw.tse.ir/cms/TSD/api/v1/Visit/Other', 'https://api.tgju.org/v1/x', 'https://u@webgw.tse.ir/cms/TSD/api/v1/Visit/DynamicTSD', 'nonsense'])
    assert.equal(S.postOK(bad), false, bad);
  const main = fs.readFileSync(path.join(REPO, 'hub-desktop/main.js'), 'utf8');
  assert.match(main, /req\.method === 'POST'/); assert.match(main, /postOK\(t\)/);
});

for (const [name, fn] of tests) { try { await fn(); pass++; console.log('PASS', name); } catch (e) { fail++; console.log('FAIL', name, '—', e.message); } }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
