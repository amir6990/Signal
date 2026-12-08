/* Economic Intelligence screens in a real browser (Economy area: brief and watchlist; flags in «What matters now»).
 * Run: node tests/e2e/test_intel_screens.js   (pages open from disk; fetch of data/intel/* is answered from hub/data/intel) */
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), assert = require('assert');
const HUB = path.resolve(__dirname, '../../hub'), results = [];
async function test(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, e.message]); } }
(async () => {
  const browser = await chromium.launch(), ctx = await browser.newContext(), errors = [];
  const tse = JSON.parse(fs.readFileSync(path.join(HUB, 'data/tse.json'), 'utf8')).stores['hub.longview.v1'];
  await ctx.addInitScript(({ files, lv }) => {
    const of = window.fetch; window.fetch = (u, o) => { const m = /data\/intel\/([^?]+)/.exec(String(u)); if (m) return files[m[1]] ? Promise.resolve(new Response(files[m[1]], { status: 200, headers: { 'content-type': 'application/json' } })) : Promise.resolve(new Response('', { status: 404 })); return of(u, o); };
    try { if (!localStorage.getItem('hub.longview.v1')) localStorage.setItem('hub.longview.v1', lv); } catch (e) { /* ignore */ }
  }, { files: Object.fromEntries(fs.readdirSync(path.join(HUB, 'data/intel')).filter(f => /\.json$/.test(f)).map(f => [f, fs.readFileSync(path.join(HUB, 'data/intel', f), 'utf8')])), lv: JSON.stringify(tse) });
  const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message));
  await page.goto('file://' + HUB + '/iran.html#area-economy', { waitUntil: 'load' });
  await page.waitForSelector('[data-provider="intel-brief"]', { timeout: 30000 });
  await page.waitForFunction(() => /Fact:|Assumption:/.test((document.querySelector('[data-provider="intel-brief"]') || {}).innerText || ''), null, { timeout: 30000 });
  await test('the brief draws facts, with source tier and date on each fact', async () => {
    const r = await page.evaluate(() => { const rows = [...document.querySelectorAll('[data-provider="intel-brief"] div[style*="border-inline-start"]')]; return rows.map(x => ({ t: x.innerText, chips: x.querySelectorAll('.chip,a').length })); });
    const facts = r.filter(x => /^Fact:/.test(x.t)); assert.ok(facts.length >= 2, 'facts: ' + facts.length); facts.forEach(f => assert.ok(f.chips >= 1 && /[ABC] · 20\d\d-\d\d-\d\d/.test(f.t), 'fact without tier/date: ' + f.t.slice(0, 80)));
  });
  await test('the brief says AI is off and that the detectors are unvalidated', async () => {
    const t = await page.innerText('[data-provider="intel-brief"]'); assert.ok(/AI off/.test(t)); assert.ok(/failed their pre-registered back-test/.test(t)); assert.ok(!/Forecast:/.test(t));
  });
  await test('the watchlist lists the series with their back-test ratio and the unvalidated warning', async () => {
    await page.waitForSelector('[data-provider="intel-watch"] table', { timeout: 15000 }); const t = await page.innerText('[data-provider="intel-watch"]');
    assert.ok(/unvalidated/i.test(t)); assert.ok(/USD · /.test(t) && /TEDPIX · /.test(t)); assert.ok(/×/.test(t), 'back-test ratios shown');
  });
  await test('Persian renders without losing the evidence chips', async () => {
    await page.evaluate(() => Hub.i18n.set('fa')); await page.waitForTimeout(1500);
    const t = await page.innerText('[data-provider="intel-brief"]'); assert.ok(/واقعیت/.test(t), 'Persian kind label'); assert.ok(/[ABC] · 20\d\d/.test(t));
    await page.evaluate(() => Hub.i18n.set('en'));
  });
  await test('a background redraw does not wipe a field the user is typing in (whenIdle)', async () => {
    await page.evaluate(() => { const i = document.createElement('input'); i.id = 'zz-test'; document.body.appendChild(i); i.focus(); }); await page.keyboard.type('abc');
    await page.evaluate(() => Hub.intel.area[0].render(document.createElement('div'))); await page.waitForTimeout(1500);
    assert.strictEqual(await page.inputValue('#zz-test'), 'abc'); assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'zz-test');
  });
  await test('forecast ledger: a due forecast is flagged, graded by the person, saved, and counted', async () => {
    await page.evaluate(() => { document.activeElement && document.activeElement.blur(); const at = Date.now() - 20 * 864e5; Hub.util.store.set('hub.intel.v1', { version: 1, answers: [], ledger: [{ id: 'ft1', at, dev: 'D', text: { en: 'Test forecast X', fa: 'x' }, horizon: '1 week', due: at + 7 * 864e5, basis: 'judgment', confirm: ['c1'], invalidate: ['i1'], evidence: [], ai: true, status: 'open' }] }); Hub.intel.area[0].render(document.querySelector('[data-provider="intel-brief"]')); });
    await page.waitForFunction(() => /Forecast ledger/.test(document.querySelector('[data-provider="intel-brief"]').innerText), null, { timeout: 15000 });
    const items = await page.evaluate(() => Hub.intel.attention().filter(i => i.type === 'intel-grade')); assert.strictEqual(items.length, 1); assert.strictEqual(items[0].severity, 2);
    assert.ok(/due, please grade/.test(await page.innerText('[data-provider="intel-brief"]')));
    await page.click('[data-provider="intel-brief"] button:has-text("Confirmed")'); await page.waitForFunction(() => /\[confirmed\]/.test(document.querySelector('[data-provider="intel-brief"]').innerText), null, { timeout: 15000 });
    const st = await page.evaluate(() => Hub.util.store.get('hub.intel.v1', null)); assert.strictEqual(st.ledger[0].status, 'confirmed'); assert.ok(st.ledger[0].gradedAt);
    assert.strictEqual((await page.evaluate(() => Hub.intel.attention().filter(i => i.type === 'intel-grade'))).length, 0); assert.ok(/1 graded/.test(await page.innerText('[data-provider="intel-brief"]')));
  });
  await page.goto('file://' + HUB + '/desk.html#area-overview', { waitUntil: 'load' }); await page.waitForTimeout(2500);
  await test('the Overview gets intelligence flags from Hub.area.attention without throwing', async () => {
    const a = await page.evaluate(() => { const r = Hub.area.attention(20); return { total: r.total, intel: r.items.filter(x => /^intel-/.test(x.type)).length, bad: r.items.filter(x => x.type === 'provider-error').length }; });
    assert.strictEqual(a.bad, 0); assert.ok(a.total >= 0);
    const items = await page.evaluate(() => Hub.intel.attention()); items.forEach(i => { assert.ok(i.text.en && i.text.fa && i.asOf > 0 && i.staleAfter > 0 && /^#/.test(i.link) && i.severity >= 2, 'bad item'); });
  });
  await test('Hub.intel.feed returns well-formed, unvalidated-only items for the portfolio alerts', async () => {
    const f = await page.evaluate(() => Hub.intel.feed()); assert.ok(Array.isArray(f)); f.forEach(x => { assert.ok(x.id && ['watch', 'elevated'].includes(x.severity) && x.tier === 'C' && Array.isArray(x.classes) && x.text.fa && x.asOf > 0); });
    assert.strictEqual(await page.evaluate(() => typeof Hub.palerts.macroEvents), 'function');
  });
  await test('no page errors', async () => assert.deepStrictEqual(errors, []));
  results.forEach(r => console.log(r.join(' | ').slice(0, 300))); await browser.close();
  const bad = results.filter(r => r[0] !== 'PASS'); console.log(`\n${results.length - bad.length}/${results.length} passed`); process.exit(bad.length ? 1 : 0);
})();
