/* Storage reliability: failed saves are reported, errors are logged, a restore gives back exactly the backed-up state,
 * history merges keep order and do not lose history.
 * Run: node tests/e2e/test_reliability.js   (Playwright + Chromium; hub/desk.html opened from disk) */
const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');

const DESK = 'file://' + path.resolve(__dirname, '../../hub/desk.html');
const results = [];
async function test(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, e.message]); } }

(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext()).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const open = async () => { await page.goto(DESK + '#my-invest', { waitUntil: 'load' }); await page.waitForFunction(() => window.Hub && Hub.util && Hub.backup && document.querySelector('#view .tab-body'), null, { timeout: 30000 }); await page.evaluate(() => Hub.util.store.ready()); await page.waitForTimeout(800); };
  await open();

  await test('a save that fails everywhere returns false, shows a toast and is logged', async () => {
    const r = await page.evaluate(() => {
      Hub.util.errors.clear();
      const ls = Storage.prototype.setItem, tx = IDBDatabase.prototype.transaction;
      Storage.prototype.setItem = function (k, v) { if (k === 'hub.errors.v1') return ls.call(this, k, v); throw new DOMException('full', 'QuotaExceededError'); };
      IDBDatabase.prototype.transaction = function () { throw new DOMException('closed', 'InvalidStateError'); };
      let ok;
      try { ok = Hub.util.store.set('hub.test.fail.v1', { a: 1 }); } finally { Storage.prototype.setItem = ls; IDBDatabase.prototype.transaction = tx; }
      const toast = [...document.querySelectorAll('#toasts .toast')].map(t => t.textContent).join(' | ');
      return { ok, toast, log: Hub.util.errors.list().map(e => e.msg) };
    });
    assert.strictEqual(r.ok, false, 'set() claimed success');
    assert.ok(/hub\.test\.fail\.v1/.test(r.toast), 'no toast: ' + r.toast);
    assert.ok(r.log.some(m => /hub\.test\.fail\.v1/.test(m)), 'not in the error log');
  });

  await test('a normal save still returns true and survives a restart', async () => {
    assert.strictEqual(await page.evaluate(() => Hub.util.store.set('hub.test.ok.v1', { n: 42 })), true);
    await page.evaluate(() => Hub.util.store.flush());
    await open();
    assert.deepStrictEqual(await page.evaluate(() => Hub.util.store.get('hub.test.ok.v1', null)), { n: 42 });
  });

  await test('an uncaught error and an unhandled rejection land in the persistent error log', async () => {
    await page.evaluate(() => { Hub.util.errors.clear(); setTimeout(() => { throw new Error('boom-sync'); }, 0); Promise.reject(new Error('boom-async')); });
    await page.waitForTimeout(300);
    errors.length = 0;   // these two were thrown on purpose
    const log = await page.evaluate(() => Hub.util.errors.list().map(e => e.src + ':' + e.msg));
    assert.ok(log.some(m => /page:.*boom-sync/.test(m)), JSON.stringify(log));
    assert.ok(log.some(m => /promise:.*boom-async/.test(m)), JSON.stringify(log));
    await open();
    assert.ok((await page.evaluate(() => Hub.util.errors.list().length)) >= 2, 'error log lost on restart');
  });

  await test('restore gives back exactly the backed-up state (changed value restored, newer key removed)', async () => {
    const r = await page.evaluate(async () => {
      const st = Hub.util.store; st.set('hub.test.keep.v1', { v: 'original' }); await st.flush();
      const b = Hub.backup.build(); const file = new File([b.blob], 'b.hubbak');
      st.set('hub.test.keep.v1', { v: 'changed' }); st.set('hub.test.added.v1', { v: 'after backup' }); await st.flush();
      const res = await Hub.backup.importFile(file);
      return { keep: st.get('hub.test.keep.v1', null), added: st.get('hub.test.added.v1', null), removed: res.removed };
    });
    assert.deepStrictEqual(r.keep, { v: 'original' });
    assert.strictEqual(r.added, null, 'key created after the backup survived the restore');
    assert.ok(r.removed.includes('hub.test.added.v1'));
    await open();
    assert.strictEqual(await page.evaluate(() => Hub.util.store.get('hub.test.added.v1', null)), null, 'removed key came back after restart');
  });

  await test('restore with mode merge keeps keys that are not in the file', async () => {
    const r = await page.evaluate(async () => {
      const st = Hub.util.store; const file = new File([Hub.backup.build().blob], 'b.hubbak');
      st.set('hub.test.merge.v1', { v: 1 }); await st.flush();
      await Hub.backup.importFile(file, { mode: 'merge' }); return st.get('hub.test.merge.v1', null);
    });
    assert.deepStrictEqual(r, { v: 1 });
  });

  await test('automatic snapshot: user records kept, market data and secrets left out; restore brings records back and keeps current keys', async () => {
    const r = await page.evaluate(async () => {
      const st = Hub.util.store;
      st.set('hub.test.rec.v1', { positions: [{ asset: 'X', entry: 100 }] }); st.set('hub.test.cfg.v1', { token: 'SECRET-1', apiKey: 'K-1', name: 'n' }); await st.flush();
      const s1 = await Hub.backup.snapshotNow('test');
      const raw = await new Promise(res => { const rq = indexedDB.open('hub-snapshots', 1); rq.onsuccess = () => { const g = rq.result.transaction('snaps').objectStore('snaps').get(s1.id); g.onsuccess = () => { res(g.result); rq.result.close(); }; }; });
      const keys = Object.keys(raw.items), txt = JSON.stringify(raw.items);
      st.set('hub.test.rec.v1', { positions: [] }); st.set('hub.test.cfg.v1', { token: 'SECRET-2', apiKey: 'K-2', name: 'changed' }); await st.flush();
      await Hub.backup.restoreSnap(s1.id);
      return { keys, leak: /SECRET-1|K-1/.test(txt), data: keys.filter(k => /^hub\.(sigstocks|central|modellab|ammim|news|errors)/.test(k)), rec: st.get('hub.test.rec.v1'), cfg: st.get('hub.test.cfg.v1'), list: (await Hub.backup.listSnaps()).length };
    });
    assert.ok(r.keys.includes('hub.test.rec.v1'), 'user record not in snapshot');
    assert.strictEqual(r.leak, false, 'secret stored in snapshot');
    assert.deepStrictEqual(r.data, [], 'market data in snapshot: ' + r.data);
    assert.deepStrictEqual(r.rec, { positions: [{ asset: 'X', entry: 100 }] }, 'record not restored');
    assert.deepStrictEqual(r.cfg, { token: 'SECRET-2', apiKey: 'K-2', name: 'n' }, 'restore must keep current secrets and restore the rest');
    assert.ok(r.list >= 2 && r.list <= 7, 'retention: ' + r.list);
  });

  await test('backup file without secrets: no token in the file; restoring it keeps the device keys', async () => {
    const r = await page.evaluate(async () => {
      const st = Hub.util.store; st.set('hub.test.cfg.v1', { token: 'SECRET-3', name: 'a' }); await st.flush();
      const b = Hub.backup.build({ noSecrets: true }); const txt = await b.blob.text();
      st.set('hub.test.cfg.v1', { token: 'SECRET-4', name: 'b' }); await st.flush();
      await Hub.backup.importFile(new File([b.blob], 'b.hubbak'));
      return { leak: txt.includes('SECRET-3'), cfg: st.get('hub.test.cfg.v1') };
    });
    assert.strictEqual(r.leak, false);
    assert.deepStrictEqual(r.cfg, { token: 'SECRET-4', name: 'a' });
  });

  await test('history merge: unsorted / duplicate fresh rows are ordered and de-duplicated, official beats provisional', async () => {
    const out = await page.evaluate(() => Hub.histMerge.mergeSeries(
      [{ date: 20240101, close: 10 }, { date: 20240102, close: 11 }],
      [{ date: 20240104, close: 13, live: true }, { date: 20240103, close: 12 }, { date: 20240104, close: 13.5 }, { date: 20240104, close: 14, live: true }], [], 't'));
    assert.deepStrictEqual(out.map(r => [r.date, r.close]), [[20240101, 10], [20240102, 11], [20240103, 12], [20240104, 13.5]]);
  });

  await test('history merge keeps more than 3,000 rows (old cap) and reports any trim', async () => {
    const r = await page.evaluate(() => { const mk = (n, d0) => Array.from({ length: n }, (_, i) => [d0 + i, 1, 1, 1, 1 + i]);
      const o = mk(3000, 20000000), rep = []; const out = Hub.histMerge.mergeSeries(o, mk(5, 20003000), rep, 's');
      const rep2 = []; Hub.histMerge.mergeSeries(mk(Hub.histMerge.CAP, 20000000), mk(3, 20000000 + Hub.histMerge.CAP), rep2, 'big');
      return { n: out.length, trim: rep2.filter(x => x.kind === 'trimmed') }; });
    assert.strictEqual(r.n, 3005);
    assert.strictEqual(r.trim.length, 1, 'a trim beyond the cap was not reported');
  });

  await page.evaluate(async () => { ['hub.test.rec.v1', 'hub.test.cfg.v1', 'hub.test.fail.v1', 'hub.test.ok.v1', 'hub.test.keep.v1', 'hub.test.added.v1', 'hub.test.merge.v1'].forEach(k => Hub.util.store.del(k)); await Hub.util.store.flush(); });
  await test('no uncaught page errors', async () => { assert.deepStrictEqual(errors, []); });
  await browser.close();
  results.forEach(r => console.log(r.join(' | ')));
  process.exit(results.some(r => r[0] === 'FAIL') ? 1 : 0);
})();
