/* IPO Desk (ipo-desk/): the three company sections (shareholders, sales mix, profit) read from a private file the reader picks on the device,
 * at phone size. Every name and figure in FIX is made up. Checks: nothing of the kind on the public page before a file is picked, what the
 * page says then, wrong files refused, any extension accepted, the data kept after a reload, after a new version of the page's cache and
 * offline, the Excel sheets, and deleting. Run: node tests/e2e/test_ipo_company.js   (Playwright + Chromium) */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.resolve(__dirname, '../..'), ExcelJS = require(path.join(ROOT, 'market/vendor/exceljs.min.js'));
const SHOTS = process.env.SHOT_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'ipo-company-'));
const T = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const SYM = 'شیفته', OTHER = 'لبن';
const FIX = { format: 'ipo-desk-companies', v: 1, co: { hAt: '1405/10/01', conf: {}, rows: { [SYM]: { biz: 'تولید کالای آزمایشی.', k: 'p', per: '1405/08/30', pub: '1405/09/05', mo: 8, pk: 's', tot: 900000, pt: 600000, ded: 0, exp: 90000, pexp: 0,
  h: [['شرکت آزمایشی الف', 'c', 61.5, 1], ['صندوق آزمایشی ب', 'f', 12.25, 2], ['شخص آزمایشی', 'p', 3, 3]], mix: [['کالای یک', 600000, 400000, 90000], ['کالای دو', 300000, 200000, 0]],
  pl: [{ fy: '1402/12/29', rev: 500000, gross: 200000, op: 150000, net: 100000, eps: 100, cap: 1000000, g: 1 }, { fy: '1403/12/30', rev: 800000, gross: 300000, op: 200000, net: -40000, eps: -40, cap: 1000000, g: 1 }] } } } };
const buf = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o));
let fail = 0, swv = null; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]).replace(/^\/Signal/, ''); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  let b = fs.readFileSync(f); if (swv && /ipo-desk\/sw\.js$/.test(p)) b = String(b).replace(/ipo-desk-\w+/, swv);
  r.writeHead(200, { 'content-type': (T[path.extname(f)] || 'application/octet-stream') + '; charset=utf-8', 'cache-control': 'no-store' }); r.end(b);
});
(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + srv.address().port + '/Signal/ipo-desk/';
  const html = fs.readFileSync(path.join(ROOT, 'ipo-desk/index.html'), 'utf8'); ok(!/IPO_CO_DATA\s*=/.test(html) && !/"format"\s*:\s*"ipo-desk-companies"/.test(html), 'no company data in the published page');
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true, locale: 'fa-IR' });
  await c.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort());
  let pg = await c.newPage(); const errs = []; const hook = (p) => p.on('pageerror', (e) => errs.push(e.message)); hook(pg);
  const go = async (h) => { await pg.evaluate((h) => { location.hash = h; }, h); await pg.waitForTimeout(250); }, rec = (s) => go('ipo/' + encodeURIComponent(s));
  const pick = async (name, body) => { await pg.setInputFiles('[data-cof]', { name, mimeType: 'application/octet-stream', buffer: body }); await pg.waitForTimeout(900); };
  const msg = () => pg.evaluate(() => (document.querySelector('[data-com]') || {}).textContent || ''), kept = () => pg.evaluate(() => localStorage.getItem('ipo.co.v1.d'));
  const sec = () => pg.evaluate(() => { const h = document.querySelector('#ico'); return h && h.shadowRoot ? h.shadowRoot.querySelector('.wrap').innerText : ''; });
  await pg.goto(base + '#ipo/' + encodeURIComponent(SYM)); await pg.waitForTimeout(800);
  ok(/فایل خصوصی خودتان/.test(await pg.textContent('#coask')) && !(await sec()), 'without a file the record says how to add it');
  ok(await pg.evaluate(() => !document.querySelector('[data-cof]').accept), 'the picker greys out no file');
  await pick('a.txt', buf('hello')); const w1 = await msg(); await pick('a.json', buf({ rows: {} })); const w2 = await msg();
  const bad = JSON.parse(JSON.stringify(FIX)); bad.co.rows[SYM].mix[0][0] = '<img src=x>'; await pick('a.json', buf(bad)); const w3 = await msg();
  const cut = JSON.parse(JSON.stringify(FIX)); cut.co.rows[SYM].pl = []; await pick('a.json', buf(cut)); const w4 = await msg();
  ok([w1, w2, w3].every((m) => /فایل اطلاعات شرکت‌ها نیست/.test(m)) && /ناقص است/.test(w4) && !(await kept()), 'wrong, marked-up and incomplete files refused, nothing kept');
  await pick('IPO-Desk-Companies.json.txt', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), buf(FIX)]));
  let t = await sec(); ok(/شرکت آزمایشی الف/.test(t) && /کالای یک/.test(t) && /سودآوری/.test(t) && !/NaN|undefined|null/.test(t), 'a .txt copy is read and the three sections drawn');
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scroll on a phone'); await pg.screenshot({ path: path.join(SHOTS, 'ipo-company-phone.png'), fullPage: true });
  const [d] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-xl="one"]')]), f = path.join(SHOTS, d.suggestedFilename()); await d.saveAs(f); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(fs.readFileSync(f));
  ok(['سهامداران عمده', 'ترکیب فروش و درآمد', 'سود و زیان سالانه'].every((n) => wb.getWorksheet(n) && wb.getWorksheet(n).rowCount >= 3), 'Excel carries the three sheets');
  await rec(OTHER); ok(/در فایل اطلاعات شرکت‌ها نیست/.test(await pg.textContent('#coask')), 'a company missing from the file is said to be missing');
  await go('data'); await pg.click('#clrv2'); swv = 'ipo-desk-next'; await pg.evaluate(async () => { const r = await navigator.serviceWorker.ready; await r.update(); });
  await pg.waitForFunction(async () => (await caches.keys()).join() === 'ipo-desk-next', null, { timeout: 15000 }); await pg.close(); await c.setOffline(true);
  pg = await c.newPage(); hook(pg); await pg.goto(base + '#ipo/' + encodeURIComponent(SYM)); await pg.waitForTimeout(800); ok(/شرکت آزمایشی الف/.test(await sec()), 'kept after clearing the live data, a new version, closing, and offline');
  await go('data'); ok(/۱ شرکت وارد شده است/.test(await pg.textContent('#cop')), 'the data tab says what is on the device'); await c.setOffline(false);
  await pg.click('#codel'); await pg.waitForTimeout(900); ok(!(await kept()) && /انتخاب فایل/.test(await pg.textContent('#cop')), 'deleted from the device');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs.slice(0, 3)));
  await b.close(); srv.close(); console.log(fail ? 'FAILED ' + fail : 'ipo-company: all passed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
