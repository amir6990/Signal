/* IPO Desk (ipo-desk/) at phone size: the list, a full record page, the Excel files read back, and updating from the four Iranian
 * sources. TSETMC, Codal, ipo.tse.ir and listing.ifb.ir do not answer from here, so small stand-ins with their own field names answer
 * instead (the real layout of the two exchange sites is not known from outside Iran: the stand-ins check the reader's search, not their
 * layout). The repo's published hub/data files are the real ones. Pictures go to $SHOT_DIR.
 * Run: node tests/e2e/test_ipo_desk.js   (Playwright + Chromium) */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const ExcelJS = require(path.join(ROOT, 'market/vendor/exceljs.min.js'));
const SHOTS = process.env.SHOT_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'ipo-desk-'));
const T = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
// in CI the pictures are also printed to the log as small JPEGs between markers, for a reader who cannot download the artifact
const logShot = async (pg, name) => { if (!process.env.GITHUB_ACTIONS) return; const b = await pg.screenshot({ type: 'jpeg', quality: 45, scale: 'css' }); console.log('IPO-SHOT-BEGIN ' + name + '\n' + b.toString('base64') + '\nIPO-SHOT-END'); };
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]).replace(/^\/Signal/, ''); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': (T[path.extname(f)] || 'application/octet-stream') + '; charset=utf-8' }); fs.createReadStream(f).pipe(r);
});
const J = (b) => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
const H = (b, t) => ({ status: 200, contentType: t || 'text/html', headers: { 'access-control-allow-origin': '*' }, body: b });
async function standIns(pg) {
  await pg.route(/cdn\.tsetmc\.com/, (r) => { const u = r.request().url();
    if (/GetInstrumentSearch/.test(u)) { const s = decodeURIComponent(u.split('/').pop()); return r.fulfill(J({ instrumentSearch: [{ lVal18AFC: s, lVal30: 'شرکت ' + s, insCode: '77' + s.length }] })); }
    if (/GetInstrumentInfo/.test(u)) return r.fulfill(J({ instrumentInfo: { zTitad: 1e9, eps: { epsValue: 1500, sectorPE: 9.5 }, sector: { lSecVal: 'گروه آزمایشی' } } }));
    if (/GetClosingPriceInfo/.test(u)) return r.fulfill(J({ closingPriceInfo: { pClosing: 24000 } }));
    return r.fulfill({ status: 404, body: '' }); });
  await pg.route(/search\.codal\.ir/, (r) => r.fulfill(J({ Letters: [{ Title: 'صورت‌های مالی سال مالی منتهی به ۱۴۰۴/۱۲/۲۹', PublishDateTime: '۱۴۰۵/۰۳/۰۱ ۱۰:۰۰', Url: '/Reports/Decision.aspx?LetterSerial=x' }] })));
  await pg.route(/ipo\.tse\.ir/, (r) => r.fulfill(H('<table><tr><th>نماد</th><th>نام شرکت</th><th>تاریخ عرضه</th></tr><tr><td>شتبریز</td><td>پتروشیمی تبریز</td><td>1405/08/06</td></tr><tr><td>تستاب</td><td>شرکت آزمایشی</td><td>۱۴۰۵/۱۰/۰۲</td></tr></table>')));
  await pg.route(/listing\.ifb\.ir/, (r) => { const u = r.request().url();
    if (/app\.js/.test(u)) return r.fulfill(H('fetch("/api/IpoCompany/List").then(r=>r.json())', 'text/javascript'));
    if (/\/api\/IpoCompany\/List/.test(u)) return r.fulfill(J({ items: [{ symbol: 'نوتست', companyName: 'شرکت نوتست', offerDate: '1405/10/03' }] }));
    return r.fulfill(H('<html><head><script src="/static/app.js"></script></head><body></body></html>')); });
}
(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + srv.address().port + '/Signal/ipo-desk/';
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true, locale: 'fa-IR' });
  await ctx.addInitScript(() => { window.IPO_PACE = 0.002; });   // the app's waits between requests, shortened for the test
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  // first: the four sites refuse, as they do for a plain page; the repo's own files still update prices
  await pg.route(/cdn\.tsetmc\.com|search\.codal\.ir|ipo\.tse\.ir|listing\.ifb\.ir/, (r) => r.abort('failed'));
  await pg.goto(base + '#list'); await pg.waitForFunction(() => window.IPOAPP && window.IPOAPP.LV().src.ifb, null, { timeout: 30000 });
  let src = await pg.evaluate(() => window.IPOAPP.LV().src);
  ok(src.pub && src.pub.st === 'ok', 'repo files read: ' + (src.pub && src.pub.msg));
  ok(['cors', 'down'].indexOf(src.tse.st) >= 0 && ['cors', 'down'].indexOf(src.ifb.st) >= 0, 'refused sites reported as ' + src.tse.st + ' / ' + src.ifb.st);
  await pg.screenshot({ path: path.join(SHOTS, 'ipo-desk-list-phone.png') }); await logShot(pg, 'list');
  const nPx = await pg.evaluate(() => window.IPOAPP.rows().filter((r) => r.px).length); ok(nPx >= 30, 'offerings with a price after listing: ' + nPx);
  // full record
  await pg.goto(base + '#ipo/' + encodeURIComponent('شیفته')); await pg.waitForTimeout(400);
  const v = await pg.textContent('#view');
  ok(/شرکت و فعالیت/.test(v) && /ارکان عرضه/.test(v) && /صورت‌های مالی/.test(v) && /عملکرد پس از عرضه/.test(v), 'record page sections');
  ok(!/NaN|undefined|\[object/.test(v), 'record page clean');
  const wide = await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1); ok(wide, 'no sideways scroll on a phone');
  await pg.screenshot({ path: path.join(SHOTS, 'ipo-desk-record-phone.png') }); await logShot(pg, 'record');
  await pg.screenshot({ path: path.join(SHOTS, 'ipo-desk-record-phone-full.png'), fullPage: true });
  const [d1] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-xl="one"]')]); const f1 = path.join(SHOTS, d1.suggestedFilename()); await d1.saveAs(f1);
  let wb = new ExcelJS.Workbook(); await wb.xlsx.load(fs.readFileSync(f1)); let all = ''; wb.eachSheet((s) => s.eachRow((r) => r.eachCell((c) => { all += ' ' + c.text; })));
  ok(wb.worksheets[0].views[0].rightToLeft && /۱۰۶۷۶/.test(all) && /تأمین سرمایه کاردان/.test(all), 'one-offering Excel read back (' + wb.worksheets.map((s) => s.name).join(', ') + ')');
  // whole list
  await pg.goto(base + '#list'); await pg.waitForTimeout(300);
  const [d2] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-xl="all"]')]); const f2 = path.join(SHOTS, d2.suggestedFilename()); await d2.saveAs(f2);
  wb = new ExcelJS.Workbook(); await wb.xlsx.load(fs.readFileSync(f2));
  const sT = wb.getWorksheet('عرضه‌های بورس تهران'), sI = wb.getWorksheet('عرضه‌های فرابورس');
  ok(sT && sI && sT.rowCount === 18 && sI.rowCount === 34, 'exchange sheets apart, 17 + 33 rows');
  all = ''; wb.eachSheet((s) => s.eachRow((r) => r.eachCell((c) => { all += ' ' + c.text; }))); ok(!/undefined|NaN|\[object/.test(all), 'workbook clean');
  ok(wb.getWorksheet('منبع هر رقم').rowCount > 500, 'a source for every figure');
  ok(wb.getWorksheet('حال بازار') && wb.getWorksheet('صنایع بورس تهران') && wb.getWorksheet('صنایع فرابورس'), 'market sheets in the workbook');
  // market mood and same-size peers, from the files Altis publishes under market/data
  src = await pg.evaluate(() => window.IPOAPP.LV().src); ok(src.mkt && src.mkt.st === 'ok', 'market files read: ' + (src.mkt && src.mkt.msg));
  const tested = await pg.evaluate(() => window.IPOAPP.MKT().ir.cells.filter((c) => c.ok).length);
  await pg.goto(base + '#dash'); await pg.waitForTimeout(300); let vd = await pg.textContent('#view');
  ok(/حال بازار برای عرضه/.test(vd) && (tested ? /احتمال افت [۰-۹]+٪ یا بیشتر شاخص کل/.test(vd) : /هیچ برآوردی/.test(vd)) && /نه توصیه یا تضمین/.test(vd), 'mood panel on the dashboard (' + tested + ' tested rows)');
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'dashboard: no sideways scroll');
  await logShot(pg, 'mood');
  await pg.evaluate(() => { const A = window.IPOAPP.A; A.mk = 'TSE2'; A.ind = 'غذایی بجز قند'; A.tgt = '20000'; localStorage.setItem('ipo.adv.v1', JSON.stringify(A)); });
  await pg.goto(base + '#adv'); await pg.waitForTimeout(300); vd = await pg.textContent('#view');
  ok(/شرکت‌های هم‌اندازه در همان صنعت/.test(vd) && !/NaN|undefined/.test(vd), 'same-size peers in the advisor');
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'advisor: no sideways scroll');
  await pg.click('#sizep'); const np = await pg.evaluate(() => window.IPOAPP.A.peers.filter((p) => p.s && p.ex === 'TSE').length); ok(np >= 3, 'peers added from the same exchange: ' + np);
  // then: the sites answer (inside Altis, or through the Userscripts bridge)
  await pg.unroute(/cdn\.tsetmc\.com|search\.codal\.ir|ipo\.tse\.ir|listing\.ifb\.ir/); await standIns(pg);
  await pg.goto(base + '#data'); await pg.waitForTimeout(300);
  await pg.click('#runall'); await pg.waitForFunction(() => { const s = window.IPOAPP.LV().src; return s.codal && s.codal.tried > Date.now() - 60000 && !document.querySelector('#runall[disabled]'); }, null, { timeout: 120000 });
  src = await pg.evaluate(() => window.IPOAPP.LV().src); const cands = await pg.evaluate(() => window.IPOAPP.LV().cands.map((c) => c.sym + ':' + c.ex));
  ok(src.tse.st === 'ok' && src.tseipo.st === 'ok' && src.ifb.st === 'ok', 'all sources read when they answer');
  ok(cands.indexOf('تستاب:TSE') >= 0 && cands.indexOf('نوتست:IFB') >= 0 && cands.length === 2, 'new offerings added: ' + cands.join(', '));
  const over = await pg.evaluate(() => { window.scrollTo(0, window.scrollY); const W = document.documentElement.clientWidth, out = [];
    const inScroll = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') return true; } return false; };
    document.querySelectorAll('body *').forEach((e) => { if (inScroll(e) || getComputedStyle(e).position === 'fixed') return; const w = e.scrollWidth; if (w > W + 1) out.push([w, e.tagName + '#' + e.id + '.' + e.className + ' «' + (e.textContent || '').slice(0, 40) + '»']); });
    out.sort((x, y) => y[0] - x[0]);
    return { W, sw: document.documentElement.scrollWidth, vv: window.visualViewport ? [window.visualViewport.width, window.visualViewport.pageLeft, window.visualViewport.scale] : null, els: out.slice(0, 6) }; });
  console.log('data tab layout', JSON.stringify(over));
  ok(over.sw <= over.W + 1, 'data tab: nothing wider than a phone');
  await pg.screenshot({ path: path.join(SHOTS, 'ipo-desk-update-phone.png') }); await logShot(pg, 'update');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs.slice(0, 3)));
  await b.close(); srv.close();
  console.log(fail ? 'FAILED ' + fail : 'ipo-desk: all passed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
