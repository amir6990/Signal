// History integrity (2026-12-08): add-only backfill, TGJU OHLC repair, stock base pointer and gap-free tail. Offline, no browser.
//   node tests/data-integrity/test_history_integrity.mjs [HUB_ROOT]
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import vm from 'node:vm'; import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), HUB = path.resolve(process.argv[2] || path.join(REPO, 'hub'));
const ctx = { console }; ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(HUB, 'js/core/histmerge.js'), 'utf8'), ctx);
const HM = ctx.Hub.histMerge; const { readBase, tailLength, baseSafe, baseDue } = await import(path.join(REPO, 'scripts/cloud/stockbase.mjs'));
let pass = 0, fail = 0; const t = (name, fn) => { try { fn(); pass++; console.log('PASS', name); } catch (e) { fail++; console.log('FAIL', name, '—', e.message); } };
const day = i => { const d = new Date(Date.UTC(2015, 0, 1) + i * 864e5); return d.getUTCFullYear() * 1e4 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };
const row = (i, p = 100 + i) => ({ date: day(i), open: p, high: p + 1, low: p - 1, close: p });
const J = x => JSON.parse(JSON.stringify(x));

t('backfill adds only rows older than the stored first row and changes no stored row', () => {
  const old = []; for (let i = 100; i < 200; i++) old.push(row(i)); old[old.length - 1] = Object.assign(row(199), { live: 1 });
  const fresh = []; for (let i = 0; i < 200; i++) fresh.push(row(i, i >= 100 ? 100 + i + 0.5 : 100 + i));   // source revised the overlap by +0.5
  const before = J(old), r = HM.backfill(old, fresh, { id: 'tgju-T' });
  assert.equal(r.refused, null); assert.equal(r.added, 100); assert.equal(r.from, day(0)); assert.equal(r.to, day(99));
  assert.deepEqual(J(r.rows.slice(100)), before, 'stored rows untouched (values and the live flag)');
  assert.ok(r.rows.slice(0, 100).every(x => x.bf === 'tgju-T'), 'every added row is stamped');
  assert.ok(fresh.every(x => !('bf' in x)), 'the fresh rows themselves are not mutated');
  assert.deepEqual(J(HM.unbackfill(r.rows, 'tgju-T')), before, 'unbackfill restores the series exactly');
});
t('backfill refuses another unit and a fresh series with no overlap', () => {
  const old = []; for (let i = 100; i < 150; i++) old.push(row(i));
  const x10 = []; for (let i = 0; i < 150; i++) x10.push(row(i, (100 + i) * 10));
  const a = HM.backfill(old, x10, { id: 'u' }); assert.equal(a.refused, 'unit'); assert.equal(a.rows, old);
  const gap = []; for (let i = 0; i < 90; i++) gap.push(row(i)); const b = HM.backfill(old, gap, { id: 'g' }); assert.equal(b.refused, 'no-overlap'); assert.equal(b.rows, old);
});
t('backfill stays within CAP by dropping only the oldest added rows, and reports it', () => {
  const old = []; for (let i = HM.CAP; i < HM.CAP + 10; i++) old.push(row(i));
  const fresh = []; for (let i = 0; i < HM.CAP + 10; i++) fresh.push(row(i)); const rep = [];
  const r = HM.backfill(old, fresh, { id: 'c' }, rep, 'k');
  assert.equal(r.rows.length, HM.CAP); assert.equal(r.trimmed, 10); assert.equal(r.from, day(10)); assert.deepEqual(J(r.rows.slice(-10)), J(old)); assert.ok(rep.some(x => x.kind === 'trimmed'));
});
t('backfilled rows keep their stamp through a later merge (PR #1 tidy/mergeSeries)', () => {
  const old = []; for (let i = 50; i < 120; i++) old.push(row(i)); const f = []; for (let i = 0; i < 120; i++) f.push(row(i));
  const b = HM.backfill(old, f, { id: 'm' }); const nw = []; for (let i = 110; i < 125; i++) nw.push(row(i));
  const m = HM.mergeSeries(b.rows, nw); assert.equal(m.filter(x => x.bf === 'm').length, 50); assert.equal(m.length, 125);
});
t('fixOHLC repairs the TGJU text-compare rows, keeps raw values, is reversible, leaves good rows alone', () => {
  // mesghal 2026-11-21, raw cells from TGJU (GitHub runner 2026-12-08): open 1,007,160,000 low 1,000,010,000 high 999,990,000 close 993,960,000
  const bad = { date: 20261121, open: 1007160000, low: 1000010000, high: 999990000, close: 993960000 }, x = HM.fixOHLC(bad);
  assert.equal(x.high, 1007160000); assert.equal(x.low, 993960000); assert.deepEqual(J(x.rawHL), [1000010000, 999990000]); assert.equal(x.ohlcFix, 1);
  assert.equal(bad.high, 999990000, 'input not mutated'); assert.deepEqual(J(HM.unfixOHLC(x)), J(bad));
  const good = row(5); assert.equal(HM.fixOHLC(good), good); assert.equal(HM.fixOHLC(x), x, 'a repaired row is not repaired twice');
  const s = HM.fixSeries([good, bad]); assert.equal(s.fixed, 1);
});
t('stock base pointer is read from the base files; a shard from another publish marks the set mixed', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-')), mk = (name, at, data, extra) => fs.writeFileSync(path.join(d, name + '.json'), JSON.stringify(Object.assign({ version: 3, publishedAt: at, by: 'pc', shards: 2, stores: { 'hub.sigstocks.v1': { data } } }, extra || {})));
  const pk = rows => ({ px: { __p: 1, k: ['date', 'close'], r: rows } });
  mk('stocks-base', '2026-12-01T09:31:50.215Z', { x: pk([[20261117, 1], [20261121, 2]]) }); mk('stocks-base-1', '2026-12-01T09:31:50.301Z', { y: pk([[20261118, 3]]) });
  assert.deepEqual(readBase(d), { publishedAt: '2026-12-01T09:31:50.215Z', by: 'pc', shards: 2, last: 20261121, rows: { x: 2, y: 1 }, consistent: true, mixed: [] });
  mk('stocks-base-1', '2026-11-21T11:39:00.330Z', { y: pk([[20261118, 3]]) }); const m = readBase(d); assert.equal(m.consistent, false); assert.deepEqual(m.mixed, [1]);
  fs.unlinkSync(path.join(d, 'stocks-base-1.json')); assert.equal(readBase(d), null, 'a missing shard: no base');
});
t('tail reaches back to the base: never shorter than the sessions since the base, min 40, capped with a stale flag', () => {
  const ds = []; for (let i = 0; i < 60; i++) ds.push(20261100 + i); assert.deepEqual(tailLength(ds, 20261130), { tail: 40, after: 29, stale: false });
  const many = []; for (let i = 0; i < 400; i++) many.push(30000000 + i); const r = tailLength(many, 0); assert.equal(r.tail, 250); assert.equal(r.stale, true);
  const r2 = tailLength(many, 30000000 + 300); assert.equal(r2.tail, 104); assert.equal(r2.after, 99);
});
t('a cloud base may replace the old one only if no symbol and no row is lost; at most weekly', () => {
  assert.deepEqual(baseSafe({ a: 10, b: 5 }, { a: 12, b: 5, c: 3 }), { ok: true, lost: [], shorter: [] });
  const r = baseSafe({ a: 10, b: 5, d: 7 }, { a: 9, b: 5 }); assert.equal(r.ok, false); assert.deepEqual(r.lost, ['d']); assert.deepEqual(r.shorter, ['a 10→9']);
  const now = Date.parse('2026-12-08T12:00:00Z'); assert.equal(baseDue({ publishedAt: '2026-12-01T09:31:50Z' }, now), true); assert.equal(baseDue({ publishedAt: '2026-12-05T00:00:00Z' }, now), false); assert.equal(baseDue(null, now), true);
});
// published data: after the repair no TGJU gold / FX row breaks OHLC order (A02.7 measures the same on the live files)
t('published TGJU gold/FX rows are OHLC-consistent once repaired', () => {
  const f = path.join(HUB, 'data/tgju.json'); if (!fs.existsSync(f)) return; const j = JSON.parse(fs.readFileSync(f, 'utf8')); let bad = 0, fixed = 0;
  for (const sk of ['hub.sig-gold.v1', 'hub.sig-fx.v1']) { const D = (j.stores[sk] || {}).data || {}; for (const k of Object.keys(D)) { const s = HM.fixSeries(D[k]); fixed += s.fixed;
    s.rows.forEach(r => { if (r.high < r.low || r.close > r.high * 1.0000001 || r.close < r.low * 0.9999999) bad++; }); } }
  console.log('     rows repaired on the published file:', fixed); assert.equal(bad, 0);
});
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
