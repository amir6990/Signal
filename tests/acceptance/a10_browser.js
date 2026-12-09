/* Browser checks (Playwright + the pre-installed Chromium; pages opened from disk, plus one run with the published data served
 * from disk under the GitHub Pages address). Areas:
 *   1 stability & performance · 8 portfolio monitoring · 9 in-app alert dedup · 10 backup / recovery / visible save errors
 *   11 persistence after a real browser restart · 12 local-first (network off, AI off) · 13 UI consistency
 * Run: node tests/acceptance/a10_browser.js   (~3 min) */
'use strict';
const { chromium, devices } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const L = require('./lib');
const R = { a02: L.recorder('a02b', 'Data fetched when the app opens'), a01: L.recorder('a01', 'Application stability and performance'), a08: L.recorder('a08', 'Portfolio monitoring and position recommendations'),
  a09: L.recorder('a09b', 'In-app alerts (browser part)'), a10: L.recorder('a10', 'Data updates, backup and recovery'), a11: L.recorder('a11', 'Persistence after restart'),
  a12: L.recorder('a12', 'Local-first operation and AI independence'), a13: L.recorder('a13', 'UI consistency and usability') };

const url = (f, h) => 'file://' + path.join(L.HUB, f) + (h ? '#' + h : '');
const M = (() => { const W = {}; require('vm').runInNewContext(fs.readFileSync(path.join(L.HUB, 'js/core/manifest.js'), 'utf8'), { window: W }); return W.HUB_MANIFEST; })();
const ready = p => p.waitForFunction(() => window.Hub && Hub.util && Hub.util.store && document.querySelector('#view') && document.querySelector('#view').children.length > 0, null, { timeout: 30000 });
const toastSpy = () => { window.__toasts = []; new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.textContent) window.__toasts.push(n.textContent); })))
  .observe(document.documentElement, { childList: true, subtree: true }); window.__toastsOnly = () => Array.from(document.querySelectorAll('#toasts .toast, [role=alert], .toast')).map(x => x.textContent); };

const PH = {};
(async () => {
  const browser = await chromium.launch();

  /* ---------- 1. stability and performance ---------- */
  {
    const ctx = await browser.newContext(); const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)));
    const times = [];
    for (const m of M.modules.concat([{ file: 'index.html' }, { file: 'app.html' }])) {
      const t0 = Date.now(); await page.goto(url(m.file), { waitUntil: 'load' });
      let ok = true; try { await ready(page); } catch (e) { ok = /index/.test(m.file); }
      times.push({ f: m.file, ms: Date.now() - t0, ok });
    }
    const heap = await page.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null);
    await R.a01.check('A01.1', 'every module page renders its first view in < 5 s on desktop (bundled data, from disk)', () => {
      const slow = times.filter(t => t.ms > 5000 || !t.ok); return { status: slow.length ? 'FAIL' : 'PASS', metric: times, evidence: times.map(t => `${t.f} ${t.ms} ms${t.ok ? '' : ' NO VIEW'}`).join('; ') + `; JS heap after the tour ${heap} MB` };
    });
    await R.a01.check('A01.2', 'no uncaught page error while opening every page', () => ({ status: errs.length ? 'FAIL' : 'PASS', metric: errs.length, evidence: errs.slice(0, 5).join(' | ') || 'none' }));
    await ctx.close();
  }
  // phone run against the real published data: GitHub Pages address answered from the local tree (no network, no server)
  {
    const ctx = await browser.newContext({ ...devices['iPhone 13'] });
    const SITE = 'https://amir6990.github.io/Signal/hub/';
    let ext = 0; await ctx.route('**/*', route => { const u = route.request().url();
      if (u.startsWith(SITE)) { const rel = decodeURIComponent(u.slice(SITE.length).split(/[?#]/)[0]) || 'index.html'; const f = path.join(L.HUB, rel);
        if (fs.existsSync(f) && fs.statSync(f).isFile()) return route.fulfill({ path: f, contentType: /\.json$/.test(f) ? 'application/json' : /\.js$/.test(f) ? 'text/javascript' : /\.html$/.test(f) ? 'text/html' : undefined }); return route.fulfill({ status: 404, body: '' }); }
      ext++; return route.abort(); });
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)));
    const t0 = Date.now(); await page.goto(SITE + 'desk.html#market-dash', { waitUntil: 'load' }); let firstView = null, synced = null;
    try { await ready(page); firstView = Date.now() - t0; } catch (e) { /* */ }
    try { await page.waitForFunction(() => { const s = Hub.util.store.get('hub.central.v1', null); return s && s.by && Object.keys(s.by).length > 100; }, null, { timeout: 90000 }); synced = Date.now() - t0; } catch (e) { /* */ }
    await page.waitForTimeout(3000);
    const info = await page.evaluate(() => ({ n: Object.keys((Hub.util.store.get('hub.central.v1', {}) || {}).by || {}).length, heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, last: Hub.util.store.get('hub.sync.v1.last', null) }));
    await R.a02.check('A02.9', 'the app fetches the published data by itself when it is opened: a fresh browser holds the latest snapshot after opening, with no click', () => {
      const last = info.last && info.last.snaps || {}, pubs = ['central', 'tgju', 'tse', 'news'].map(n => [n, (last[n] || {}).publishedAt, L.readJSON(n + '.json').publishedAt]);
      const bad = pubs.filter(([, got, want]) => got !== want);
      return { status: info.n > 100 && !bad.length ? 'PASS' : info.n > 100 ? 'PARTIAL' : 'FAIL', metric: pubs,
        evidence: `${info.n} central verdicts after opening (nothing stored before); snapshot times pulled vs published: ${pubs.map(([n, g, w]) => `${n} ${g === w ? 'current' : g + ' ≠ ' + w}`).join(', ')}. Opening the app pulls the newest published snapshot; a live price refresh then runs on top of it.` };
    });
    await R.a01.check('A01.3', 'phone (iPhone 13 profile) with the real published data: first view < 5 s, central verdicts loaded < 30 s, no page error', () => ({
      status: firstView != null && firstView < 5000 && synced != null && synced < 30000 && !errs.length ? 'PASS' : synced != null ? 'PARTIAL' : 'FAIL', metric: { firstView, synced, verdicts: info.n, heapMB: info.heap },
      evidence: `first view ${firstView} ms, ${info.n} central verdicts after ${synced} ms, heap ${info.heap} MB, page errors ${errs.length}${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}; external requests blocked: ${ext}` }));
    // area 8 on real data: record a position in a symbol that has a central verdict, then read the recommendation row
    const pick = await page.evaluate(() => { const by = Hub.util.store.get('hub.central.v1', {}).by || {}; const u = Hub.unified.all().filter(x => x.tradable && by[x.key] && by[x.key].lv && x.key[0] === 's'); return u.length ? { sym: u[0].sym, key: u[0].key, px: by[u[0].key].px, stop: by[u[0].key].lv.stop } : null; });
    let row = '';
    if (pick) { await page.goto(SITE + 'desk.html#my-invest'); await ready(page); await page.waitForTimeout(2500);
      await page.fill('#mi-s', pick.sym); await page.fill('#mi-p', String(Math.round(pick.px))); await page.fill('#mi-q', '10'); await page.click('button:text-is("ثبت موقعیت")'); await page.waitForTimeout(3000);
      row = await page.evaluate((sym) => { const tr = Array.from(document.querySelectorAll('#view tr')).find(t => t.innerText.includes(sym)); return tr ? tr.innerText : ''; }, pick.sym); }
    const rec3 = await page.evaluate(() => { const C = Hub.scorecard && Hub.scorecard.calls && Hub.scorecard.calls(); return { shown: /کارنامهٔ توصیه‌ها: چه شد/.test(document.querySelector('#view').innerText), C: C ? { scored: C.scored, calls: C.calls, pending: C.pending, actionable: C.actionable.n, base: C.base, groups: C.groups.length } : null }; });
    PH.a08 = { pick, row, rec3 };
    await ctx.close();
  }

  /* ---------- 11. persistence after a real browser restart ---------- */
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-acc-'));
    const big = 'x'.repeat(200000);
    let c = await chromium.launchPersistentContext(dir); let p = await c.newPage();
    await p.goto(url('desk.html', 'my-invest')); await ready(p);
    const wrote = await p.evaluate(async (big) => { const S = Hub.util.store; const r1 = S.set('hub.acctest.small.v1', { a: 1, t: 'آزمون' }); const r2 = S.set('hub.acctest.big.v1', { big }); await S.flush(); return [r1, r2]; }, big);
    // a tool's own inputs: the DCF page, first numeric field
    await p.goto(url('valuation.html', 'dcf')); await ready(p); await p.waitForTimeout(1500);
    const fld = await p.evaluate(() => { const i = Array.from(document.querySelectorAll('#view input')).find(x => (x.type === 'text' || x.type === 'number') && x.offsetParent && x.id); return i ? { id: i.id, v: i.value } : null; });
    if (fld) { await p.fill('#' + fld.id, '0.137'); await p.press('#' + fld.id, 'Tab'); await p.waitForTimeout(800); await p.evaluate(() => Hub.util.store.flush && Hub.util.store.flush()); await p.goto(url('index.html')); await p.waitForTimeout(1500); }
    await c.close();                                                      // the whole browser process ends here
    c = await chromium.launchPersistentContext(dir); p = await c.newPage();
    await p.goto(url('desk.html', 'my-invest')); await ready(p); await p.waitForTimeout(1500);
    const back = await p.evaluate(() => { const S = Hub.util.store, b = S.get('hub.acctest.big.v1', null); return { small: S.get('hub.acctest.small.v1', null), big: b && b.big ? b.big.length : 0 }; });
    await R.a11.check('A11.1', 'a small (localStorage) and a large (IndexedDB, 200 KB) record survive closing and restarting the browser', () => ({
      status: back.small && back.small.t === 'آزمون' && back.big === 200000 ? 'PASS' : 'FAIL', metric: back, evidence: `set() returned ${JSON.stringify(wrote)}; after restart small=${JSON.stringify(back.small)}, big length ${back.big}` }));
    let fv = null; if (fld) { await p.goto(url('valuation.html', 'dcf')); await ready(p); await p.waitForTimeout(1500); fv = await p.evaluate(id => (document.getElementById(id) || {}).value, fld.id); }
    await R.a11.check('A11.2', 'a value typed into a model (DCF) survives a browser restart', () => fld ? ({ status: /0?\.137|13\.7/.test(String(fv)) ? 'PASS' : 'FAIL', evidence: `field #${fld.id}: before ${fld.v}, typed 0.137, after restart "${fv}"` }) : ({ status: 'SKIP', evidence: 'no input with an id found on the DCF page' }));
    await c.close(); fs.rmSync(dir, { recursive: true, force: true });
  }

  /* ---------- 10. backup and recovery, visible save errors ---------- */
  {
    const ctxA = await browser.newContext(); const a = await ctxA.newPage(); await a.goto(url('desk.html', 'my-invest')); await ready(a);
    const text = await a.evaluate(async () => { const S = Hub.util.store; S.set('hub.acctest.pos.v1', { positions: [{ asset: 'فملی', entry: 12345, qty: 100 }] }); S.set('hub.acctest.big.v1', { big: 'y'.repeat(120000) }); await S.flush();
      const c = Hub.backup.build(); return { text: await c.blob.text(), n: c.n, skipped: c.skipped, keys: S.keys(), raws: Object.fromEntries(S.keys().map(k => [k, S.raw(k)])) }; });
    await ctxA.close();
    const ctxB = await browser.newContext(); const b = await ctxB.newPage(); await b.goto(url('desk.html', 'my-invest')); await ready(b);
    const res = await b.evaluate(async (bk) => { const S = Hub.util.store; S.set('hub.acctest.extra.v1', { stray: true }); await S.flush();
      const bad = await Hub.backup.importFile(new File([bk.text.slice(0, Math.floor(bk.text.length * 0.7))], 'x.hubbak')).then(() => 'accepted', e => 'rejected: ' + e.message);
      const beforeOk = S.get('hub.acctest.pos.v1', null) === null;
      const r = await Hub.backup.importFile(new File([bk.text], 'x.hubbak'));
      const diff = bk.keys.filter(k => S.raw(k) !== bk.raws[k]);
      return { bad, beforeOk, r, diff, extra: S.get('hub.acctest.extra.v1', null) }; }, text);
    await R.a10.check('A10.1', 'full backup → restore into a fresh browser gives back every stored item byte-for-byte', () => ({
      status: res.diff.length === 0 && res.r.n === text.n ? 'PASS' : 'FAIL', metric: { items: text.n, restored: res.r.n, differing: res.diff.length, skipped: text.skipped.length },
      evidence: `backup ${text.n} items (${Math.round(text.text.length / 1024)} KB), restored ${res.r.n}, differing ${res.diff.length}${res.diff.length ? ': ' + res.diff.slice(0, 5).join(', ') : ''}; items skipped at backup: ${text.skipped.length}` }));
    await R.a10.check('A10.2', 'a truncated backup file is refused and changes nothing', () => ({ status: /^rejected/.test(res.bad) && res.beforeOk ? 'PASS' : 'FAIL', evidence: `${res.bad}; store untouched: ${res.beforeOk}` }));
    await R.a10.check('A10.3', 'restore returns exactly the backed-up state (items created after the backup are removed or reported)', () => ({
      status: res.extra ? 'PARTIAL' : 'PASS', evidence: res.extra ? 'an item written before the restore and absent from the backup is still there after it (restore merges, it does not replace) — the screen promises "exactly the same state"' : 'state replaced' }));
    // a write that fails inside IndexedDB: does the person see it?
    const fail = await b.evaluate(async () => { const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { throw new DOMException('QuotaExceededError', 'QuotaExceededError'); };
      const ls = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new DOMException('QuotaExceededError', 'QuotaExceededError'); };
      const box = document.getElementById('toasts'), n0 = box ? box.children.length : 0;
      let ret; try { ret = Hub.util.store.set('hub.acctest.fail.v1', { big: 'z'.repeat(100000) }); } catch (e) { ret = 'threw ' + e.message; }
      await new Promise(r => setTimeout(r, 800)); const shown = box ? Array.from(box.children).slice(n0).map(x => x.textContent) : [];
      IDBObjectStore.prototype.put = put; Storage.prototype.setItem = ls; return { ret, shown }; });
    await R.a10.check('A10.4', 'a failed save (storage full / IndexedDB error) is reported to the caller (set() → false) and shown on screen', () => ({
      status: fail.ret === false && fail.shown.length ? 'PASS' : fail.shown.length || fail.ret === false ? 'PARTIAL' : 'FAIL', metric: fail,
      evidence: `set() returned ${JSON.stringify(fail.ret)}; message shown: ${fail.shown.join(' | ') || 'none'}` }));
    // automatic versioned snapshots (PR #1: Hub.backup.snapshotNow / listSnaps / restoreSnap)
    const snap = await b.evaluate(async () => { const B = Hub.backup; if (!B.snapshotNow || !B.listSnaps || !B.restoreSnap) return null; const S = Hub.util.store;
      S.set('hub.acctest.pos.v1', { positions: [{ asset: 'نسخه-۱' }] }); await S.flush(); await B.snapshotNow('acceptance');
      const list = await B.listSnaps(); S.set('hub.acctest.pos.v1', { positions: [{ asset: 'خراب' }] }); await S.flush();
      const last = list.slice().sort((x, y) => y.at - x.at)[0]; let ok = null, err = null; try { await B.restoreSnap(last.id); ok = (S.get('hub.acctest.pos.v1', {}).positions || [])[0]; } catch (e) { err = e.message; }
      const after = await B.listSnaps(); return { n: list.length, after: after.length, restored: ok && ok.asset, err, keepMax: null }; });
    // the automatic snapshot: a fresh browser that only opens the hub must get one without any click (PR #1: first tick after 15 s)
    let daily = false; if (snap) { const ctxC = await browser.newContext(); const c = await ctxC.newPage(); await c.goto(url('desk.html', 'my-invest')); await ready(c);
      await c.evaluate(async () => { Hub.util.store.set('hub.acctest.pos.v1', { positions: [{ asset: 'خودکار' }] }); await Hub.util.store.flush(); });
      await c.waitForTimeout(20000); daily = await c.evaluate(async () => (await Hub.backup.listSnaps()).some(x => x.why === 'auto')); await ctxC.close(); }
    await R.a10.check('A10.5', 'backups happen automatically on a schedule, with versions kept, and a version restores', () => snap ? ({
      status: snap.n >= 1 && snap.restored === 'نسخه-۱' && daily ? 'PASS' : 'PARTIAL', metric: snap,
      evidence: `snapshots listed ${snap.n} → after restore ${snap.after} (restore first snapshots the current state); restored value «${snap.restored}»${snap.err ? ', error ' + snap.err : ''}; automatic snapshot taken in a fresh browser within 20 s of opening the hub, no click: ${daily} (it runs only while the hub is open)` })
      : ({ status: 'NOTBUILT', evidence: 'backup is manual only (button in the data centre); no scheduled or versioned backup' }));
    await ctxB.close();
  }

  /* ---------- 9 (browser part). in-app alert from a central-verdict change, with dedup ---------- */
  {
    const ctx = await browser.newContext(); const p = await ctx.newPage(); await p.goto(url('desk.html', 'trade-center')); await ready(p);
    const r = await p.evaluate(() => { const A = Hub.alerts; if (!A || !A.evaluateCentral) return null;
      const base = { sym: 'آزمون', cls: 'stock', st: 'rej', act: 'wait', tier: 'wait', px: 1000, lv: { buy: [990, 1000], stop: 900, tp: [1100, 1200, 1300], rr: 2 }, why: 'x' };
      const C1 = { at: Date.now(), by: { 's:آزمون': base } }, C2 = { at: Date.now() + 1, by: { 's:آزمون': Object.assign({}, base, { st: 'ok', act: 'buy', tier: 'ok', sig: 'buy' }) } };
      const e0 = A.evaluateCentral(C1) || [], e1 = A.evaluateCentral(C2) || [], e2 = A.evaluateCentral(C2) || [];
      const n = x => Array.isArray(x) ? x.length : (x && x.events ? x.events.length : -1), ty = x => (Array.isArray(x) ? x : (x && x.events) || []).map(e => e.type || e.t || e.k).join(',');
      return { first: n(e0), change: n(e1), repeat: n(e2), types: ty(e1) }; });
    await R.a09.check('A09.2b', 'in-app alerts: a verdict change (wait → confirmed buy) raises an alert; evaluating the same verdict again raises none', () => r ? ({
      status: r.change > 0 && r.repeat === 0 ? 'PASS' : 'FAIL', metric: r, evidence: `first snapshot ${r.first} events, change ${r.change} (${r.types}), repeat ${r.repeat}` }) : ({ status: 'FAIL', evidence: 'Hub.alerts.evaluateCentral not available on the desk page' }));
    await ctx.close();
  }

  /* ---------- 8. portfolio monitoring ---------- */
  {
    const ctx = await browser.newContext(); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(url('desk.html', 'my-invest')); await ready(p); await p.waitForTimeout(1200);
    const sym = await p.evaluate(() => { const a = Hub.unified.all().filter(x => x.tradable); return a.length ? a[0].sym : null; });
    let txt = '';
    if (sym) { await p.fill('#mi-s', sym); await p.fill('#mi-p', '1000'); await p.fill('#mi-q', '10'); await p.click('button:text-is("ثبت موقعیت")'); await p.waitForTimeout(2500); txt = await p.evaluate(() => document.querySelector('#view').innerText); }
    const verdict = (txt.match(/\b(HOLD|SELL|REDUCE|ADD)\b|نگه‌داری|فروش|کاهش|افزایش/g) || []);
    const ph = PH.a08 || {}, rec = (ph.row.match(/\b(HOLD|SELL|REDUCE|ADD|MONITOR|NO ACTION)\b/) || [])[0];
    await R.a08.check('A08.1', 'a recorded position (real published data) gets a recommendation with the central stop and targets', () => ({
      status: ph.pick && rec && rec !== 'NO ACTION' && /[\d۰-۹]/.test(ph.row) ? 'PASS' : ph.pick && rec ? 'PARTIAL' : 'FAIL', metric: { pick: ph.pick, rec },
      evidence: ph.pick ? `position ${ph.pick.sym} @${Math.round(ph.pick.px)} ×10 (central stop ${ph.pick.stop}) → row: ${ph.row.replace(/\s+/g, ' ').slice(0, 300)}` : 'no stock with a central verdict found after sync' }));
    await R.a08.check('A08.1b', 'from disk (no published data) a position without a central verdict or price says plainly why (never a silent blank) and does not issue a model-based action', () => {
      const why = /رکورد مرکزی|کهنه|ناموجود|قیمت ندارد/.test(txt), safe = /(MONITOR|NO ACTION)/.test(txt);
      return { status: sym && why && safe ? 'PASS' : sym && (why || safe) ? 'PARTIAL' : 'FAIL', evidence: sym ? `bundled-data position ${sym}: explanation shown ${why}, action limited to MONITOR / NO ACTION ${safe}` : 'no tradable symbol' }; });
    await R.a08.check('A08.2', 'portfolio-level risk on holdings (concentration, correlation, drawdown, VaR on what is actually held) is shown', () => ({ status: /VaR|ارزش در معرض|تمرکز|همبستگی/.test(txt) ? 'PARTIAL' : 'NOTBUILT',
      evidence: 'my-invest judges each position on its own; portfolio risk exists only inside the trading engine for its own simulated book (VaR / stress tests), not for the holdings entered here — portfolio thread is scoping' }));
    const rc = (PH.a08 && PH.a08.rec3 && PH.a08.rec3.C) || null, shownReal = !!(PH.a08 && PH.a08.rec3 && PH.a08.rec3.shown);   // measured in the phone run on the real published data
    await R.a08.check('A08.3', 'position recommendations are graded against what happened afterwards (automatic track record of HOLD/ADD and SELL/REDUCE calls, shown to the user, no manual step)', () => {
      const shown = shownReal;
      if (!rc || !shown) return { status: /پیش‌بینی در برابر واقعیت/.test(txt) ? 'PARTIAL' : 'NOTBUILT', evidence: rc ? 'the grading exists but the track-record panel is not shown on the positions tab' : 'Hub.scorecard.calls is not available' };
      return { status: rc.scored >= 30 ? 'PASS' : 'PARTIAL', metric: rc,
        evidence: `${rc.scored} calls graded against the realised forward return (${rc.pending} still running), shown with n, hit rate, Wilson interval and the base rate (${rc.base == null ? 'n/a' : Math.round(rc.base * 100) + ' % of scored rows rose'}); only ${rc.actionable} of them passed the validity gate (grade B), so the record proves the mechanism, not skill` }; });
    await ctx.close();
  }

  /* ---------- 12. local-first: network off, AI off ---------- */
  {
    const ctx = await browser.newContext({ offline: true }); await ctx.route(/^(https?|wss?):/, r => r.abort());
    const out = [];
    for (const [f, h] of [['desk.html', 'market-dash'], ['desk.html', 'my-invest'], ['trading.html', 'trading-engine'], ['valuation.html', 'dcf'], ['pe.html', 'lbo'], ['bonds.html', 'bond'], ['iran.html', 'long-view'], ['strategy.html', 'strategy-engine']]) {
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message.slice(0, 120)));
      await p.goto(url(f, h), { waitUntil: 'load' }); let ok = true; try { await ready(p); } catch (e) { ok = false; } await p.waitForTimeout(2500);
      const t = ok ? await p.evaluate(() => document.querySelector('#view').innerText.length) : 0; out.push({ page: f + '#' + h, ok, chars: t, errs: errs.length }); await p.close();
    }
    await R.a12.check('A12.1', 'with the network off every core page still opens and shows content without page errors', () => {
      const bad = out.filter(o => !o.ok || o.errs || o.chars < 200); return { status: bad.length ? 'FAIL' : 'PASS', metric: out, evidence: out.map(o => `${o.page}: ${o.ok ? o.chars + ' chars' : 'NO VIEW'}${o.errs ? ', ' + o.errs + ' errors' : ''}`).join('; ') };
    });
    const p = await ctx.newPage(); await p.goto(url('strategy.html', 'strategy-engine')); await ready(p);
    const ai = await p.evaluate(async () => { let got, via; try { got = await Hub.ai.sampler(); via = await Hub.ai.status(); } catch (e) { got = 'threw ' + e.message; } return { hasLocal: !!Hub.localAI, got: got === null ? null : typeof got, via }; });
    await R.a12.check('A12.2', 'with no AI key and no network, "ask Claude" features fall back to the local rule-based engine', () => ({
      status: ai.hasLocal && ai.got === null ? 'PASS' : 'FAIL', metric: ai, evidence: `Hub.localAI present: ${ai.hasLocal}; AI client without key and network: sampler() → ${JSON.stringify(ai.got)}, status ${JSON.stringify(ai.via)} (null = no AI → local engine / copy-prompt fallback)` }));
    await ctx.close();
    const fontsRemote = fs.readFileSync(path.join(L.HUB, 'desk.html'), 'utf8').includes('fonts.googleapis.com');
    await R.a12.check('A12.3', 'no third-party runtime dependency for the interface (fonts, scripts) — a blocked CDN in Iran does not change the UI', () => ({
      status: fontsRemote ? 'PARTIAL' : 'PASS', evidence: fontsRemote ? 'pages load fonts from fonts.googleapis.com (Vazirmatn, IBM Plex); offline they fall back to system fonts — readable, but the look differs and the request can hang on filtered networks' : 'fonts bundled' }));
  }

  /* ---------- 13. UI consistency ---------- */
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const res = [];
    await ctx.addInitScript(() => { try { localStorage.setItem('hub.lang', JSON.stringify('fa')); } catch (e) { /* */ } });
    for (const m of M.modules) {
      const p = await ctx.newPage(); await p.goto(url(m.file, m.tools[0])); try { await ready(p); } catch (e) { /* */ } await p.waitForTimeout(1500);
      res.push(await p.evaluate((f) => { const de = document.documentElement, over = de.scrollWidth - de.clientWidth;
        const btn = Array.from(document.querySelectorAll('button')).filter(b => b.offsetParent && !(b.textContent.trim() || b.getAttribute('aria-label') || b.title)).length;
        const txt = document.querySelector('#view') ? document.querySelector('#view').innerText : ''; const lat = (txt.match(/[A-Za-z]{3,}/g) || []).length, fa = (txt.match(/[؀-ۿ]{3,}/g) || []).length;
        return { f, dir: de.dir || getComputedStyle(document.body).direction, lang: de.lang, over, unlabeled: btn, latinShare: lat + fa ? +(lat / (lat + fa)).toFixed(2) : null, areas: document.querySelectorAll('.nav-area').length, gear: !!document.querySelector('.gear-btn') }; }, m.file));
      await p.close();
    }
    await R.a13.check('A13.1', 'phone width (390 px): no page scrolls sideways', () => { const bad = res.filter(r => r.over > 4); return { status: bad.length ? 'FAIL' : 'PASS', metric: res.map(r => [r.f, r.over]), evidence: bad.length ? 'overflow: ' + bad.map(r => `${r.f} +${r.over}px`).join(', ') : 'none' }; });
    await R.a13.check('A13.2', 'every visible button has a text or an accessible label', () => { const n = res.reduce((s, r) => s + r.unlabeled, 0); return { status: n ? 'PARTIAL' : 'PASS', metric: n, evidence: res.filter(r => r.unlabeled).map(r => `${r.f}: ${r.unlabeled}`).join(', ') || 'all labelled' }; });
    await R.a13.check('A13.3', 'Persian mode is consistently Persian and right-to-left (Latin words < 15 % of view text, dir=rtl)', () => {
      const bad = res.filter(r => r.dir !== 'rtl' || (r.latinShare != null && r.latinShare > 0.15));
      return { status: bad.length === 0 ? 'PASS' : bad.length <= res.length / 3 ? 'PARTIAL' : 'FAIL', metric: res.map(r => [r.f, r.dir, r.latinShare]), evidence: res.map(r => `${r.f} ${r.dir} latin ${Math.round((r.latinShare || 0) * 100)}%`).join('; ') };
    });
    await ctx.close();
    const menus = M.modules.length, tools = Object.keys(M.tools).length;
    await R.a13.check('A13.4', 'decision-first navigation (6 areas) replaces the tool-per-menu structure', () => { const bad = res.filter(r => r.areas !== 8 || !r.gear);
      return { status: bad.length ? 'FAIL' : 'PASS', metric: { modules: menus, tools, pages: res.map(r => [r.f, r.areas, r.gear]) }, evidence: bad.length ? 'menu missing on: ' + bad.map(r => `${r.f} (${r.areas} entries${r.gear ? '' : ', no gear'})`).join(', ') : `every module page shows the 6 decision areas, the Workbench and the System gear (${res.length} pages); ${tools} tools keep their addresses` }; });
  }

  await browser.close();
  Object.values(R).forEach(r => r.save());
})();
