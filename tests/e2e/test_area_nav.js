/* Decision-first navigation: every area landing opens without an uncaught error on its host page, links from other pages reach it,
 * old tool addresses still open their tool, the Workbench lists the corporate-finance tools, and the System gear is present.
 * Also checked at phone width (390 px: no sideways scroll) and in Persian mode (dir=rtl, area names translated).
 * Run: node tests/e2e/test_area_nav.js   (Playwright + Chromium; hub pages opened from disk) */
const { chromium } = require('playwright');
const path = require('path');

const HUB = path.resolve(__dirname, '../../hub');
const url = (f, hash) => 'file://' + path.join(HUB, f) + (hash ? '#' + hash : '');
const AREAS = ['overview', 'economy', 'opportunities', 'portfolio', 'markets', 'research', 'workbench', 'system'];

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const fails = []; let n = 0;
  const check = (name, ok, why) => { n++; if (!ok) fails.push(name + (why ? ': ' + why : '')); };
  const open = async (page, f, hash, wait) => { const errs = []; const on = e => errs.push(e.message.slice(0, 200)); page.on('pageerror', on);
    await page.goto(url(f, hash), { waitUntil: 'load' }); await page.waitForTimeout(wait || 2500); page.off('pageerror', on); return errs; };
  const page = await ctx.newPage();

  // 1. every area opens from a page that is not its host (valuation.html) and lands on its host with a non-empty view
  for (const a of AREAS) {
    const errs = await open(page, 'valuation.html', 'area-' + a, 4000);
    const r = await page.evaluate(() => ({ file: location.pathname.split('/').pop(), hash: location.hash, view: document.querySelector('#view') ? document.querySelector('#view').children.length : 0,
      active: (document.querySelector('.nav-area.active') || {}).dataset ? document.querySelector('.nav-area.active').dataset.area : null, gear: !!document.querySelector('.gear-btn') }));
    check(`area ${a} opens`, r.view > 0 && !errs.length, JSON.stringify(r) + ' ' + errs.join(' | '));
    check(`area ${a} highlighted`, r.active === a, 'active=' + r.active);
    check(`gear on ${r.file}`, r.gear);
  }
  // 2. the hub opens on the Overview; #home is still the full list
  let errs = await open(page, 'index.html', '', 4000);
  let r = await page.evaluate(() => location.pathname.split('/').pop() + location.hash);
  check('hub opens on the Overview', r === 'desk.html#area-overview', r + ' ' + errs.join(' | '));
  errs = await open(page, 'index.html', 'home');
  r = await page.evaluate(() => ({ cards: document.querySelectorAll('#view .sec-card').length, areas: document.querySelectorAll('.nav-area').length }));
  check('hub #home lists areas and workbench', r.cards >= 10 && r.areas === 8 && !errs.length, JSON.stringify(r));
  // 3. old addresses keep working
  for (const [f, hash, want] of [['desk.html', 'trade-center', 'trade-center'], ['desk.html', 'trade-center/opp', 'trade-center'], ['valuation.html', 'dcf', 'dcf'], ['index.html', 'my-invest', 'my-invest']]) {
    errs = await open(page, f, hash, 4000);
    r = await page.evaluate(() => ({ hash: location.hash, view: document.querySelector('#view').children.length, area: (document.querySelector('.nav-area.active') || { dataset: {} }).dataset.area }));
    check(`old link ${f}#${hash}`, r.hash.slice(1).split('/')[0] === want && r.view > 0 && !errs.length, JSON.stringify(r) + ' ' + errs.join(' | '));
  }
  // 3b. folded pages: the old ids open inside their new home, and the Opportunities area lists no separate list page
  for (const [hash, tab, title] of [['opportunities', 'opp', /Trading opportunities centre|مرکز جامع فرصت/], ['model-center', 'overview', /Forecasting Center|مرکز پیش‌بینی/], ['analysis-center/gold', null, /Analysis|تحلیل/]]) {
    errs = await open(page, 'desk.html', hash, 4000);
    r = await page.evaluate(() => ({ view: document.querySelector('#view').children.length, text: document.querySelector('#view').innerText.slice(0, 4000) }));
    check(`folded link #${hash}`, r.view > 0 && title.test(r.text) && !errs.length, errs.join(' | ') + ' ' + r.text.slice(0, 120));
  }
  errs = await open(page, 'desk.html', 'area-opportunities', 3000);
  r = await page.evaluate(() => ({ list: !!document.querySelector('#view .area-more a[href$="#opportunities"]') }));
  check('opportunities area has one centre', !r.list && !errs.length, JSON.stringify(r));
  errs = await open(page, 'desk.html', 'area-markets', 3000);
  r = await page.evaluate(() => ({ detail: [...document.querySelectorAll('#view .area-more a')].filter(a => /analysis-center\//.test(a.getAttribute('href'))).length }));
  check('markets area lists detailed market views', r.detail === 5 && !errs.length, JSON.stringify(r));
  errs = await open(page, 'desk.html', 'area-research', 3500);
  r = await page.evaluate(() => ({ sec: !!document.querySelector('#view [data-provider="forecast-ledger"]'), txt: (document.querySelector('#view [data-provider="forecast-ledger"]') || { innerText: '' }).innerText, prob: /probab|احتمال/i.test((document.querySelector('#view [data-provider="forecast-ledger"]') || { innerText: '' }).innerText) }));
  check('research shows the forecast-range panel without probabilities', r.sec && /not a direction forecast/.test(r.txt) && !errs.length, JSON.stringify(r).slice(0, 200));
  // 4. Workbench groups hold the corporate-finance tools
  await open(page, 'valuation.html', 'dcf');
  r = await page.evaluate(() => ({ groups: document.querySelectorAll('.nav-grp').length, dcf: !!document.querySelector('.nav-grp .nav-link[data-id="dcf"]'), lbo: !!document.querySelector('.nav-grp .nav-link[data-id="lbo"]'), area: (document.querySelector('.nav-area.active') || { dataset: {} }).dataset.area }));
  check('workbench groups', r.groups === 4 && r.dcf && r.lbo && r.area === 'workbench', JSON.stringify(r));
  // 5. the one-page app shell opens on the Overview with the same menu
  errs = await open(page, 'app.html', '', 6000);
  r = await page.evaluate(() => ({ hash: location.hash, view: document.querySelector('#view').children.length, areas: document.querySelectorAll('.nav-area').length }));
  check('app shell', r.view > 0 && r.areas === 8 && !errs.length, JSON.stringify(r) + ' ' + errs.join(' | '));
  // 5b. planetary cycles is archived: not in the menu, found by the menu search and on the Research page
  await open(page, 'desk.html', 'area-research', 4000);
  r = await page.evaluate(() => { const a = document.querySelector('.nav-link[data-id="astro"]'); const vis0 = !!a && !a.hidden;
    const q = document.querySelector('.nav-search'); q.value = 'planetary'; q.dispatchEvent(new Event('input')); const vis1 = !!a && !a.hidden;
    return { inMenu: vis0, bySearch: vis1, onPage: !!document.querySelector('#view .area-more a[href*="astro"]') }; });
  check('planetary cycles archived', !r.inMenu && r.bySearch && r.onPage, JSON.stringify(r));
  // 5c. Executive Overview: five blocks answer the five questions, none failed, no confidence figure on any opportunity, Persian rtl
  let ovErr = await open(page, 'desk.html', 'area-overview', 3500);
  r = await page.evaluate(() => ({ blocks: [...document.querySelectorAll('.ov-block h2')].map(e => e.textContent), failed: document.querySelectorAll('.ov-block .callout.warn').length, oldPanel: !!document.querySelector('.area-head ~ .attention'), conf: /confidence|اطمینان/i.test((document.querySelector('.ov-opps') || {}).innerText || '') }));
  check('overview five blocks', r.blocks.join('|') === 'What is happening|What matters now|Best opportunities|Your positions|Risks to watch' && !r.failed && !r.oldPanel && !r.conf && !ovErr.length, JSON.stringify(r) + ' ' + ovErr.join(' | '));
  r = await page.evaluate(() => { const U = Hub.unified, v = { sym: 'T', key: 's:t', main: 'M', model: { M: { tier: 1 } }, opp: { buy: [1, 2], stop: 1, tp: [3], rr: 2, conf: 88 } };
    U.opps = () => [v]; const d = document.createElement('div'); document.body.appendChild(d); Hub.overview.render(d); const t = d.querySelector('.ov-opps').innerText; d.remove(); return { t, has88: /88/.test(t) }; });
  check('overview shows evidence grade, never confidence', !r.has88 && /Entry/.test(r.t), JSON.stringify(r));
  await page.evaluate(() => localStorage.setItem('hub.lang', JSON.stringify('fa'))); await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(3500);
  r = await page.evaluate(() => ({ dir: document.documentElement.getAttribute('dir'), h: [...document.querySelectorAll('.ov-block h2')].map(e => e.textContent.trim()) }));
  check('overview Persian', r.dir === 'rtl' && r.h.length === 5 && r.h.every(t => !/[A-Za-z]{3,}/.test(t)), JSON.stringify(r));
  await page.evaluate(() => localStorage.setItem('hub.lang', JSON.stringify('en')));
  // 6. Persian mode: rtl and translated area names
  await open(page, 'desk.html', 'area-research', 2500);
  await page.evaluate(() => localStorage.setItem('hub.lang', JSON.stringify('fa'))); await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(3500);
  r = await page.evaluate(() => ({ dir: document.documentElement.getAttribute('dir'), names: [...document.querySelectorAll('.nav-area')].map(a => a.textContent.trim()) }));
  check('Persian menu', r.dir === 'rtl' && r.names.every(t => !/[A-Za-z]{3,}/.test(t)), JSON.stringify(r));
  await page.evaluate(() => localStorage.setItem('hub.lang', JSON.stringify('en')));
  await page.close();
  // 7. phone width: no sideways scroll on area pages
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const pp = await phone.newPage();
  for (const [f, a] of [['desk.html', 'overview'], ['iran.html', 'economy'], ['desk.html', 'research'], ['valuation.html', 'workbench']]) {
    await pp.goto(url(f, 'area-' + a), { waitUntil: 'load' }); await pp.waitForTimeout(3500);
    const over = await pp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(`phone ${a} no sideways scroll`, over <= 4, '+' + over + 'px');
  }
  await browser.close();
  console.log(`${n - fails.length}/${n} navigation checks pass`);
  fails.forEach(f => console.log('FAIL ' + f));
  process.exit(fails.length ? 1 : 0);
})();
