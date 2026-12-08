/* Older gold / FX history loads by itself when the app is opened (2026-12-08): Hub.signals.deepOnOpen tops up series that lack their older
 * TGJU history through the normal add-only fetch, once per 20 hours, and leaves complete series alone. TGJU is stubbed.
 * Run: node tests/e2e/test_deep_on_open.js   (Playwright + Chromium; hub/trading.html from disk) */
const { chromium } = require('playwright'); const path = require('path'); const assert = require('assert');
const PAGE = 'file://' + path.resolve(__dirname, '../../hub/trading.html');
(async () => {
  const browser = await chromium.launch(), page = await (await browser.newContext()).newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(PAGE, { waitUntil: 'load' });
  await page.waitForFunction(() => window.Hub && Hub.signals && Hub.signals.deepOnOpen && Hub.signals.feed('sig-gold') && Hub.histMerge && Hub.histMerge.backfill, null, { timeout: 30000 });
  const o = await page.evaluate(async () => {
    const day = i => { const d = new Date(Date.UTC(2013, 6, 22) + i * 864e5); return d.getUTCFullYear() * 1e4 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };
    const N = 3500, src = []; for (let i = 0; i < N; i++) { const p = 1000 + i; src.push({ date: day(i), open: p, high: p + 2, low: p - 2, close: p + 1 }); }
    const calls = []; Hub.data.tgju = (k, len) => { calls.push([k, len]); const n = len ? Math.min(len, N) : N, r = src.slice(-n).map(x => Object.assign({}, x)); Object.defineProperty(r, 'total', { value: N, enumerable: false }); return Promise.resolve(r); };
    Hub.data.tgjuNow = () => Promise.reject(new Error('offline'));
    const f = Hub.signals.feed('sig-gold'), S = Hub.signals.gold.sample(); S.meta.source = 'TGJU'; S.ins = [{ series: 'ounce', key: 'ons', active: true }];
    S.data = { ons: src.slice(N - 3000).map(r => Object.assign({}, r)) }; const before = JSON.parse(JSON.stringify(S.data.ons)); Hub.util.store.set(f.storeKey, S); Hub.util.store.set('hub.deepopen.last', 0);
    const ran1 = await Hub.signals.deepOnOpen(), T = Hub.signals.loadFeed(f), rows = T.data.ons, added = rows.filter(r => r.bf), old = rows.filter(r => !r.bf);
    const ran2 = await Hub.signals.deepOnOpen(); let ran3 = true, rounds = 0, n2 = 0; while (ran3 && rounds < 4) { rounds++; Hub.util.store.set('hub.deepopen.last', 0); ran3 = await Hub.signals.deepOnOpen(); } Hub.util.store.set('hub.deepopen.last', 0); n2 = calls.length; const ran4 = await Hub.signals.deepOnOpen();
    const same = before.every(b => { const x = old.find(r => r.date === b.date); return x && ['open', 'high', 'low', 'close'].every(k => x[k] === b[k]); });
    return { ran1, ran2, ran3, ran4, rounds, n: rows.length, added: added.length, same, oldN: old.length, bf: T.meta.backfill && T.meta.backfill.ons, deepCalls: calls.filter(c => c[1] === 8000).length, callsAfter3: calls.length - n2, last: Hub.util.store.get('hub.deepopen.last', 0) };
  });
  console.log(JSON.stringify(o));
  assert.strictEqual(o.ran1, true); assert.strictEqual(o.n, 3500); assert.strictEqual(o.added, 500); assert.ok(o.same, 'stored rows unchanged'); assert.strictEqual(o.oldN, 3000);
  assert.ok(o.bf && o.bf.added === 500, 'logged'); assert.strictEqual(o.ran2, false, 'within 20 h: nothing'); assert.strictEqual(o.ran3, false, 'settles: every series done within a few opens'); assert.ok(o.rounds <= 3); assert.strictEqual(o.ran4, false, 'complete: nothing to ask'); assert.strictEqual(o.callsAfter3, 0);
  assert.deepStrictEqual(errors, []); console.log('PASS deep history on open'); await browser.close();
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
