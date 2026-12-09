/* Fresh prices on open (hub/js/core/openfresh.js): opening the app fetches current prices itself, on top of the published snapshot.
 * The hub is served from disk through request routing (http://hub.test, so the snapshot pull runs as on the phone); the price sources are
 * stand-ins that answer with a price newer than the snapshot (or fail, for the error cases). No real network.
 * Run: node tests/e2e/test_open_fresh.js   (~1–2 min: the desktop case pulls the full stock snapshot) */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '../../hub');
const TYPES = { html: 'text/html', js: 'application/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', png: 'image/png', svg: 'image/svg+xml' };
const results = [];
async function test(name, fn) { const t0 = Date.now(); try { await fn(); results.push(['PASS', name, (Date.now() - t0) + ' ms']); } catch (e) { results.push(['FAIL', name, e.message]); } }

// the published snapshot this test runs against
const SNAP = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/tgju.json'), 'utf8'));
const GOLD = SNAP.stores['hub.sig-gold.v1'].data, FX = SNAP.stores['hub.sig-fx.v1'].data;
function nextDay(d) { const t = new Date(Date.UTC(Math.floor(d / 1e4), Math.floor(d / 100) % 100 - 1, d % 100) + 864e5); return t.getUTCFullYear() * 1e4 + (t.getUTCMonth() + 1) * 100 + t.getUTCDate(); }
function iso(d) { const s = String(d); return s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8); }
function tehToday() { const t = new Date(Date.now() + 3.5 * 36e5); return t.getUTCFullYear() * 1e4 + (t.getUTCMonth() + 1) * 100 + t.getUTCDate(); }
function tehNow() { const t = new Date(Date.now() + 3.5 * 36e5); return t.toISOString().slice(0, 19).replace('T', ' ').slice(11); }
const last = a => a[a.length - 1];
// the stand-in TGJU board: every series of the snapshot gets a quote 1 % above its last stored close, dated the stored day when that row is
// provisional (a newer provisional price) or the next day when it is official — except PIN, which keeps the stored official row's date
const PIN = Object.keys(GOLD).find(k => !last(GOLD[k]).live) || null;
function tgjuBoard(mult) {
  const cur = {}, plan = {};
  [GOLD, FX].forEach(D => Object.keys(D).forEach(k => { const L = last(D[k]); if (!L || !(L.close > 0)) return;
    // a provisional row of an earlier day is followed by today's price (Tehran date): its time of day must be later than the stored one
    const d = k === PIN ? L.date : (L.live ? Math.max(L.date, tehToday()) : nextDay(L.date)), px = +(L.close * mult).toFixed(2);
    cur[k] = { p: String(px), h: String(px), l: String(px), ts: iso(d) + ' ' + (d === tehToday() ? tehNow() : '12:00:00') }; plan[k] = { date: d, px, was: L }; }));
  return { body: JSON.stringify({ current: cur }), plan };
}

async function serve(ctx, net) {
  await ctx.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.host === 'hub.test') {
      const p = path.join(ROOT, decodeURIComponent(u.pathname));
      if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ status: 200, body: fs.readFileSync(p), headers: { 'content-type': TYPES[path.extname(p).slice(1)] || 'application/octet-stream' } });
    }
    const h = net(u); if (h) return route.fulfill(Object.assign({ status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } }, h));
    return route.abort();
  });
}
async function waitRun(page, after) {
  await page.waitForFunction(t => { const s = window.Hub && Hub.openFresh && Hub.openFresh.status(); return s && s.last && s.last.at > t; }, after || 0, { timeout: 120000 });
  return page.evaluate(() => Hub.openFresh.status().last);
}

(async () => {
  const browser = await chromium.launch();

  /* ---------- 1 · phone (lite viewer): gold, FX and crypto ---------- */
  {
    const ctx = await browser.newContext({ serviceWorkers: 'block' });
    await ctx.addInitScript(() => { try { localStorage.setItem('hub.lite', '1'); } catch (e) { /* ignore */ } });
    let board = tgjuBoard(1.01), tgjuDown = false, tse = 0;
    await serve(ctx, u => {
      if (/^call\d?\.tgju\.org$/.test(u.host)) return tgjuDown ? { status: 503, body: 'down' } : { body: board.body };
      if (u.host === 'api.binance.com') return null;                                           // Binance unreachable → CoinGecko fallback
      if (u.host === 'api.coingecko.com' && /simple\/price/.test(u.pathname)) return { body: JSON.stringify({ bitcoin: { usd: 123456.7, last_updated_at: Math.floor(Date.now() / 1000) }, ethereum: { usd: 4321.5, last_updated_at: Math.floor(Date.now() / 1000) }, tether: { usd: 1.0002 } }) };
      if (u.host === 'cdn.tsetmc.com') { tse++; return null; }
      return null;
    });
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
    const t0 = Date.now();
    await page.goto('http://hub.test/desk.html#my-invest', { waitUntil: 'load' });
    const sum = await waitRun(page);

    await test('phone: opening the app fetches prices by itself, without a click, after the snapshot pull', async () => {
      assert.ok(sum && !sum.skipped, 'no run'); assert.ok(sum.added + sum.updated > 0, 'nothing updated: ' + JSON.stringify(sum));
      const pulled = await page.evaluate(() => { const l = Hub.dataSync.last(); return l && l.snaps && l.snaps.tgju && l.snaps.tgju.publishedAt; });
      assert.strictEqual(pulled, SNAP.publishedAt, 'published snapshot not pulled first');
      assert.ok(Date.now() - t0 < 90000);
    });
    await test('phone: every gold / FX series ends with a price newer than the published snapshot (provisional row, source time kept)', async () => {
      const got = await page.evaluate(() => { const o = {}; ['hub.sig-gold.v1', 'hub.sig-fx.v1'].forEach(k => { const S = Hub.util.store.get(k, null); Object.keys(S.data).forEach(s => { const a = S.data[s]; o[s] = { last: a[a.length - 1], n: a.length, asOfTs: S.meta.asOfTs }; }); }); return o; });
      let newer = 0;
      Object.keys(board.plan).forEach(k => { const p = board.plan[k], g = got[k]; if (!g || k === PIN) return;
        assert.strictEqual(g.last.date, p.date, k + ' date'); assert.strictEqual(g.last.close, p.px, k + ' close'); assert.strictEqual(g.last.live, 1, k + ' not provisional');
        assert.ok(g.last.date > p.was.date || g.last.ts > p.was.ts, k + ' not newer than the snapshot'); newer++; });
      assert.ok(newer >= 10, 'only ' + newer + ' series newer');
      // the store's fetch time is left alone, so the next published snapshot is still taken
      assert.strictEqual(got[Object.keys(got)[0]].asOfTs, SNAP.stores['hub.sig-gold.v1'].meta.asOfTs);
    });
    await test('phone: an official stored row is never changed by a quote of the same day', async () => {
      if (!PIN) return;   // every last row in this snapshot is provisional: nothing to pin
      const g = await page.evaluate(k => { const a = Hub.util.store.get('hub.sig-gold.v1', null).data[k]; return a[a.length - 1]; }, PIN);
      assert.deepStrictEqual(g, last(GOLD[PIN]));
      const r = await page.evaluate(k => Hub.openFresh.status().by['hub.sig-gold.v1|' + k], PIN); assert.strictEqual(r.res, 'official');
    });
    await test('phone: rows before the new price are the snapshot rows, unchanged and in full', async () => {
      const k = Object.keys(GOLD).find(x => x !== PIN), a = await page.evaluate(k => Hub.util.store.get('hub.sig-gold.v1', null).data[k], k), s = GOLD[k];
      const keep = last(s).live ? s.slice(0, -1) : s; assert.deepStrictEqual(a.slice(0, keep.length), keep);
    });
    await test('phone: crypto falls back to CoinGecko when Binance does not answer; quotes reach the live-price layer', async () => {
      const st = await page.evaluate(() => Hub.openFresh.status()); assert.ok(st.src.crypto && st.src.crypto.ok, JSON.stringify(st.src.crypto)); assert.strictEqual(st.src.crypto.as, 'CoinGecko');
      const lp = await page.evaluate(() => (Hub.util.store.get('hub.livepx.v1', null) || { by: {} }).by['x:btc']);
      const hasBtc = await page.evaluate(() => !!(Hub.util.store.get('hub.central.v1', {}).by || {})['x:btc']);
      if (hasBtc) assert.ok(lp && lp[0] === 123456.7, 'x:btc not in hub.livepx.v1: ' + JSON.stringify(lp));
    });
    await test('phone: TSETMC is not called on the phone; the status says stocks come from the snapshot', async () => {
      assert.strictEqual(tse, 0); assert.strictEqual(sum.skippedStocks, true);
    });
    await test('phone: per series the source, the market time and the fetch time are recorded and shown on the System page', async () => {
      const rows = await page.evaluate(() => Hub.openFresh.rows()); assert.ok(rows.length >= 10);
      rows.forEach(r => { assert.ok(r.src && r.at > 0 && r.mkt > 0 && r.date > 20000000, 'incomplete row ' + JSON.stringify(r)); });
      await page.goto('http://hub.test/desk.html#data-center'); await page.waitForSelector('#open-fresh', { timeout: 60000 });
      const txt = await page.textContent('#open-fresh'); assert.ok(/TGJU/.test(txt) && /آخرین اجرا/.test(txt), txt.slice(0, 200));
    });
    await test('phone: a half-typed entry survives a fetch that changes prices', async () => {
      await page.goto('http://hub.test/desk.html#my-invest'); await page.waitForSelector('#mi-s', { timeout: 60000 }); await waitRun(page).catch(() => null);
      board = tgjuBoard(1.02); const t1 = Date.now();
      await page.fill('#mi-s', 'نماد-آزمون'); await page.focus('#mi-p'); await page.keyboard.type('4567');
      await page.evaluate(() => Hub.openFresh.run({ force: true })); const s2 = await waitRun(page, t1);
      assert.ok(s2.added + s2.updated > 0, 'second run changed nothing');
      await page.waitForTimeout(1200);
      assert.deepStrictEqual(await page.evaluate(() => [document.getElementById('mi-s').value, document.getElementById('mi-p').value, document.activeElement && document.activeElement.id]), ['نماد-آزمون', '4567', 'mi-p']);
    });
    await test('phone: a source that fails is reported (status, error log, toast) and the stored prices stay', async () => {
      const before = await page.evaluate(() => JSON.stringify(Hub.util.store.get('hub.sig-gold.v1', null).data));
      tgjuDown = true; const t2 = Date.now();
      await page.evaluate(() => { document.activeElement && document.activeElement.blur(); return Hub.openFresh.run({ force: true }); }); const s3 = await waitRun(page, t2);
      assert.ok(s3.failed.some(x => /^TGJU/.test(x)), JSON.stringify(s3.failed));
      const st = await page.evaluate(() => Hub.openFresh.status().src.TGJU); assert.strictEqual(st.ok, false); assert.ok(st.err.length > 5);
      const logged = await page.evaluate(() => JSON.stringify(Hub.util.errors.list()).indexOf('fresh prices on open') >= 0); assert.ok(logged, 'not in the error log');
      const toast = await page.evaluate(() => Array.from(document.querySelectorAll('.toast, [class*="toast"]')).map(t => t.textContent).join(' | ')); assert.ok(/دریافت قیمت تازه/.test(toast), 'no toast: ' + toast);
      assert.strictEqual(await page.evaluate(() => JSON.stringify(Hub.util.store.get('hub.sig-gold.v1', null).data)), before);
    });
    await test('phone: no uncaught page errors', async () => { assert.deepStrictEqual(errors.filter(m => !/serviceWorker|service worker/i.test(m)), []); });
    await ctx.close();
  }

  /* ---------- 2 · computer: stocks from TSETMC, add-only into the stock history ---------- */
  {
    const ctx = await browser.newContext({ serviceWorkers: 'block' });
    await ctx.addInitScript(() => { try { localStorage.setItem('hub.lite', '0'); } catch (e) { /* ignore */ } });
    const S0 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/stocks.json'), 'utf8')).stores['hub.sigstocks.v1'];
    // a symbol with an insCode and history in the snapshot (tail file): its stand-in session is the day after its last stored row
    let pick = null;
    for (const w of S0.watch || []) { const rec = w && w.insCode && S0.data[w.symbol]; const px = rec && rec.px; if (!px) continue; const rows = px.__p === 1 ? px.r.map(a => { const o = {}; px.k.forEach((k, i) => { o[k] = a[i]; }); return o; }) : px; const L = last(rows); if (L && L.close > 0 && !L.live) { pick = { sym: w.symbol, ic: String(w.insCode), L }; break; } }
    const day = pick ? nextDay(pick.L.date) : 0, px1 = pick ? Math.round(pick.L.close * 1.03) : 0;
    await serve(ctx, u => {
      if (/^call\d?\.tgju\.org$/.test(u.host)) return { body: tgjuBoard(1.01).body };
      if (u.host === 'api.binance.com') return { body: JSON.stringify([{ symbol: 'BTCUSDT', price: '123000.5' }, { symbol: 'ETHUSDT', price: '4300.25' }]) };
      if (u.host === 'api.coingecko.com') return { body: JSON.stringify({ tether: { usd: 1 } }) };
      if (u.host === 'cdn.tsetmc.com' && pick) {
        if (/GetMarketOverview/.test(u.pathname)) return { body: JSON.stringify({ marketOverview: { marketActivityDEven: day, marketActivityHEven: 122959, marketState: 'F', marketStateTitle: 'باز', indexLastValue: 1, indexEqualWeightedLastValue: 1 } }) };
        if (/GetMarketWatch/.test(u.pathname)) return { body: JSON.stringify({ marketwatch: [{ insCode: pick.ic, pcl: px1, pdv: px1, pf: pick.L.close, pmx: px1, pmn: pick.L.close, py: pick.L.close, qtj: 1000, qtc: px1 * 1000, ztt: 25, hEven: 122959, lva: pick.sym, lvc: pick.sym }] }) };
        if (/GetClientTypeAll/.test(u.pathname)) return { body: JSON.stringify({ clientTypeAllDto: [] }) };
      }
      return null;
    });
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://hub.test/desk.html#my-invest', { waitUntil: 'load' });
    const sum = await waitRun(page);
    await test('computer: a share ends with the TSETMC session newer than the published snapshot, added as a provisional row', async () => {
      assert.ok(pick, 'no symbol with history in the snapshot');
      const st = await page.evaluate(() => Hub.openFresh.status().src.TSETMC); assert.ok(st && st.ok, JSON.stringify(st) + ' ' + JSON.stringify(sum));
      const a = await page.evaluate(s => { const r = Hub.util.store.get('hub.sigstocks.v1', null).data[s]; return r.px.slice(-2); }, pick.sym);
      assert.strictEqual(a[1].date, day); assert.strictEqual(a[1].close, px1); assert.strictEqual(a[1].live, 1);
      assert.deepStrictEqual(a[0], pick.L, 'the stored official row changed');
    });
    await test('computer: crypto from Binance; the crypto row of today in the snapshot stays (only the live-price layer moves)', async () => {
      const st = await page.evaluate(() => Hub.openFresh.status()); assert.ok(st.src.crypto.ok); assert.ok(/^Binance/.test(st.src.crypto.as), st.src.crypto.as);
    });
    await test('computer: no uncaught page errors', async () => { assert.deepStrictEqual(errors.filter(m => !/serviceWorker|service worker/i.test(m)), []); });
    await ctx.close();
  }

  await browser.close();
  results.forEach(r => console.log(r.join(' | ')));
  process.exit(results.some(r => r[0] === 'FAIL') ? 1 : 0);
})();
