/* Market platform layout: every page section spans the full width of the page.
 * The page body (<main>) is a 12-column grid; a section that lands in it without a span class takes one column (1/12 of
 * the width) and its text wraps word by word. This happened on 2026-12-16 to «پیش‌بینی» (#/fc) and «اوراق و اخزا»
 * (#/bond), whose sections were wrapped in an undefined <div class="grid">. Here each tab of both pages, the empty state
 * of the bonds page, and the other market pages are opened at desktop and phone width, and every child of <main> must be
 * at least 90% of <main>'s content width (cards meant to sit side by side, span4/6/8, are exempt).
 * Bonds are served from a small fixture (the page reads TSETMC itself on a device in Iran; here TSETMC is blocked, so the
 * page falls back to the published file, the fixture).
 * Run: node tests/e2e/test_market_layout.js   (Playwright + Chromium; the repository is served on a local port) */
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const BONDS = {
  v: 1, builtAt: '2026-12-16T06:00:00.000Z', src: 'fixture', session: { date: 20261216, jdate: '1405/09/25', hEven: 90000, state: 'باز' }, face: 1e6,
  akhza: [
    { ins: '1', sym: 'اخزا501', name: 'اسنادخزانه-م1بودجه02-050218', close: 900000, last: 900500, chg: 0.001, vol: 1000, val: 9e8, trades: 12, bp: 899000, ap: 901000, mat: '1405/02/18', days: 140, ytm: 0.3155, simple: 0.2896, ytmAsk: 0.3107, ytmBid: 0.3204 },
    { ins: '2', sym: 'اخزا502', name: 'اسنادخزانه-م2بودجه02-051020', close: 820000, last: 820000, chg: -0.002, vol: 500, val: 4.1e8, trades: 5, bp: null, ap: 821000, mat: '1405/10/20', days: 390, ytm: 0.2042, simple: 0.2054, ytmAsk: 0.2030, ytmBid: null }
  ],
  other: [{ ins: '3', sym: 'مرابحه1', name: 'مرابحه عام دولت1', close: 950000, last: 950000, chg: 0, vol: 100, val: 9.5e7, trades: 2, bp: 949000, ap: 951000, kind: 'مرابحه' }]
};

function serve() {
  return new Promise((res) => {
    const s = http.createServer((q, r) => {
      const u = decodeURIComponent(q.url.split('?')[0]);
      const f = path.join(ROOT, u.endsWith('/') ? u + 'index.html' : u);
      if (!f.startsWith(ROOT)) { r.writeHead(403); return r.end(); }
      fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(b); });
    });
    s.listen(0, '127.0.0.1', () => res(s));
  });
}

(async () => {
  const srv = await serve();
  const base = 'http://127.0.0.1:' + srv.address().port + '/market/index.html';
  const browser = await chromium.launch(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {});
  const fails = []; let n = 0;
  const check = (name, ok, why) => { n++; if (!ok) fails.push(name + (why ? ': ' + why : '')); };

  for (const [w, h] of [[1440, 900], [390, 844]]) {
    for (const withBonds of [true, false]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
      await ctx.route('**/market/data/bonds.json*', (rt) => withBonds ? rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(BONDS) }) : rt.fulfill({ status: 404, body: '' }));
      // nothing outside this server is reached
      await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (rt) => rt.abort());
      const page = await ctx.newPage();
      const errs = []; page.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
      const narrow = async () => page.evaluate(() => {
        const m = document.querySelector('main'), cs = getComputedStyle(m);
        const inner = m.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        return [...m.children].filter((c) => c.offsetParent !== null && !/\bspan(4|6|8)\b/.test(c.className))
          .map((c) => ({ tag: c.tagName.toLowerCase() + '.' + c.className.replace(/\s+/g, '.'), ratio: Math.round(c.getBoundingClientRect().width / inner * 100) }))
          .filter((x) => x.ratio < 90);
      });
      const visit = async (hash, label) => {
        await page.goto(base + hash, { waitUntil: 'load' }); await page.waitForTimeout(1500);
        const bad = await narrow(); const kids = await page.evaluate(() => document.querySelector('main').children.length);
        check(`${label} @${w}px fills the width`, kids > 0 && !bad.length, 'children ' + kids + ' narrow ' + JSON.stringify(bad));
      };
      if (withBonds) {
        await visit('#/fc', 'forecast');
        for (const tab of ['sig', 'ord', 'q', 'fc', 'idx', 'more']) {
          const b = await page.$(`.tabs[data-fct] button[data-v="${tab}"]`);
          if (b) { await b.click(); await page.waitForTimeout(500); }
          const bad = await narrow();
          check(`forecast tab ${tab} @${w}px fills the width`, !!b && !bad.length, (b ? '' : 'no tab button ') + JSON.stringify(bad));
        }
        { // signal tab: a tap on a count leaves only its own list, right under the counts; a second tap brings the page back
          await page.click('.tabs[data-fct] button[data-v="sig"]'); await page.waitForTimeout(300);
          const heads = () => page.$$eval('main h3.fch', (h) => h.map((x) => x.textContent.trim().split(' · ')[0]).filter((x) => /^(خرید|فروش|اختیار معامله|طلا، ارز و رمزارز)$/.test(x)));
          const all = await heads();
          for (const [k, t] of [['buy', 'خرید'], ['sell', 'فروش'], ['opt', 'اختیار معامله'], ['ast', 'طلا، ارز و رمزارز']]) {
            await page.click(`.sigsum [data-fcs="${k}"]`); await page.waitForTimeout(200);
            const got = await heads(), want = all.filter((x) => x === t), on = await page.$eval(`.sigsum [data-fcs="${k}"]`, (x) => x.getAttribute('aria-pressed'));
            const gap = await page.evaluate(() => { const c = document.querySelector('.sigsum').getBoundingClientRect(), h = document.querySelector('.sigsum ~ h3.fch, .sigsum ~ p.note').getBoundingClientRect(); return Math.round(h.top - c.bottom); });
            check(`signal card ${k} @${w}px shows only its list, right under the cards`, on === 'true' && got.join() === want.join() && gap >= 0 && gap < 80, JSON.stringify({ all, got, on, gap }));
            const bad = await narrow(); check(`signal card ${k} @${w}px fills the width`, !bad.length, JSON.stringify(bad));
          }
          if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/signals-ast-${w}.jpg`, type: 'jpeg', quality: 60, clip: { x: 0, y: 0, width: w, height: 1500 }, fullPage: true });
          { // a tap on an asset opens its chart and reasons, inside the page width
            const row = await page.$('.ast tr.clk'); if (row) { await row.click(); await page.waitForTimeout(400); }
            const bad = await narrow(), open = await page.$('.ast tr.fcx svg.fcchart'); check(`asset row opens its chart @${w}px`, !!open && !bad.length, JSON.stringify(bad));
            if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/signals-ast-open-${w}.jpg`, type: 'jpeg', quality: 60, clip: { x: 0, y: 0, width: w, height: 1500 }, fullPage: true });
          }
          await page.click('.sigsum [data-fcs="ast"]'); await page.waitForTimeout(200);
          if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/signals-${w}.jpg`, type: 'jpeg', quality: 60, clip: { x: 0, y: 0, width: w, height: 1500 }, fullPage: true });
          const back = await heads(); check(`second tap on a signal card @${w}px shows every list again`, back.join() === all.join(), JSON.stringify({ all, back }));
          await page.click('.tabs[data-fct] button[data-v="more"]'); await page.waitForTimeout(300);
        }
        const hubTab = await page.$('.tabs[data-fcm] button[data-v="hub"]');
        if (hubTab) { await hubTab.click(); await page.waitForTimeout(500); }
        { const bad = await narrow(); check(`forecast more → central verdicts @${w}px fills the width`, !!hubTab && !bad.length, (hubTab ? '' : 'no central verdicts tab ') + JSON.stringify(bad)); }
        { // the central verdicts are always on: no Finance Hub on/off key in the page head
          const key = await page.$('.fctop [data-fc="hub"]');
          check(`forecast has no Finance Hub on/off key @${w}px`, !key, key ? 'key still there' : '');
        }
        await visit('#/bond', 'bonds');
        const rows = await page.$$eval('main table tbody tr', (t) => t.length);
        check(`bonds table shows the fixture @${w}px`, rows >= 2, 'rows ' + rows);
        const other = await page.$('.tabs[data-bt] button[data-v="other"]');
        if (other) { await other.click(); await page.waitForTimeout(500); const bad = await narrow(); check(`bonds other tab @${w}px fills the width`, !bad.length, JSON.stringify(bad)); }
        const hist = await page.$('.tabs[data-bt] button[data-v="hist"]');
        if (hist) { await hist.click(); await page.waitForTimeout(1500); }
        { const bad = await narrow(); const t = await page.$eval('main', (m) => m.innerText); check(`bonds yield-history tab @${w}px draws and fills the width`, !!hist && !bad.length && /روند بازده/.test(t), (hist ? '' : 'no history tab ') + JSON.stringify(bad)); }
        await visit('#/mf', 'money flow');
        for (const [k, want] of [['sum', 'سه چیز را قاطی نکنید'], ['all', 'روی هر ردیف بزنید'], ['div', 'واگرایی'], ['how', 'فقط اطلاع']]) {
          const b = await page.$(`.tabs button[data-mt="${k}"]`); if (b) { await b.click(); await page.waitForTimeout(400); }
          const t = await page.$eval('main', (m) => m.innerText), bad = await narrow(); check(`money flow tab ${k} @${w}px draws and fills the width`, !!b && !bad.length && t.includes(want) && !/undefined|NaN|\[object/.test(t), (b ? '' : 'no tab button ') + JSON.stringify(bad));
          if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/flow-${k}-${w}.jpg`, type: 'jpeg', quality: 60, fullPage: true });
        }
        { // a tap on a share opens its words, its charts and its figures inside the page width
          await page.click('.tabs button[data-mt="all"]'); await page.waitForTimeout(300); const row = await page.$('main table tr.clk td:nth-child(3)'); if (row) { await row.click(); await page.waitForTimeout(1200); }
          const bad = await narrow(), svg = (await page.$$('main tr.fcx svg')).length; check(`money flow: a share opens with two charts @${w}px`, svg === 2 && !bad.length, svg + ' ' + JSON.stringify(bad));
          if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/flow-open-${w}.jpg`, type: 'jpeg', quality: 60, clip: { x: 0, y: 0, width: w, height: 2200 }, fullPage: true });
        }
        for (const r of ['', '#/watch', '#/fa', '#/opt', '#/funds', '#/fw', '#/com', '#/relay']) await visit(r, 'page ' + (r || 'home'));
      } else {
        await visit('#/bond', 'bonds without a file');
        const t = await page.$eval('main', (m) => m.innerText);
        check(`bonds without TSETMC or a file says why @${w}px`, /TSETMC/.test(t) && /VPN/.test(t), t.slice(0, 160));
      }
      check(`no page error @${w}px (bonds ${withBonds ? 'served' : 'missing'})`, !errs.length, errs.join(' | '));
      await ctx.close();
    }
  }
  await browser.close(); srv.close();
  if (fails.length) { console.error(fails.length + ' of ' + n + ' checks failed:\n  ' + fails.join('\n  ')); process.exit(1); }
  console.log('market layout: ' + n + ' checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
