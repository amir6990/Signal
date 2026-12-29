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
    if (/MarketData\/GetMarketOverview/.test(u)) return r.fulfill(J({ marketOverview: { lastDataDEven: 20261227 } }));
    if (/ClosingPrice\/GetMarketWatch/.test(u)) { const S = JSON.parse(fs.readFileSync(path.join(ROOT, 'ipo-desk/data/ipo-data.json'), 'utf8')).rows.map((x) => x.sym);
      const mw = S.map((x, i) => ({ lva: x.replace(/ی/g, 'ي').replace(/ک/g, 'ك'), insCode: String(9e15 + i), pcl: 24000, pdv: 24100, ztd: 1e9 })); for (let i = 0; i < 120; i++) mw.push({ lva: 'پرکن' + i, insCode: '1' + i, pcl: 1000, pdv: 1000, ztd: 1e6 });
      return r.fulfill(J({ marketwatch: mw })); }
    if (/GetClosingPriceDailyList/.test(u)) return r.fulfill(J({ closingPriceDaily: [{ dEven: 20261227, pClosing: 24000, priceYesterday: 21000, zTotTran: 50 }, { dEven: 20261210, pClosing: 21000, priceYesterday: 9000, zTotTran: 50 }, { dEven: 20261001, pClosing: 18000, priceYesterday: 15514, zTotTran: 50 }, { dEven: 20260530, pClosing: 15514, priceYesterday: 12336, zTotTran: 50 }] }));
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
  ok(/بازده از عرضه۲[۰-۹]{2}\.[۰-۹]٪/.test(v) && /قیمت مرجع بازگشایی/.test(v) && !/بازده از عرضه۴۴/.test(v), 'return since the offering allows for the capital increase');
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
  // then: the sites answer (inside Altis, or through the Userscripts bridge)
  await pg.unroute(/cdn\.tsetmc\.com|search\.codal\.ir|ipo\.tse\.ir|listing\.ifb\.ir/); await standIns(pg);
  await pg.goto(base + '#data'); await pg.waitForTimeout(300);
  await pg.click('#runall'); await pg.waitForFunction(() => { const s = window.IPOAPP.LV().src; return s.codal && s.codal.tried > Date.now() - 60000 && !document.querySelector('#runall[disabled]'); }, null, { timeout: 120000 });
  src = await pg.evaluate(() => window.IPOAPP.LV().src); const cands = await pg.evaluate(() => window.IPOAPP.LV().cands.map((c) => c.sym + ':' + c.ex));
  ok(src.tse.st === 'ok' && src.tseipo.st === 'ok' && src.ifb.st === 'ok', 'all sources read when they answer');
  ok(cands.indexOf('تستاب:TSE') >= 0 && cands.indexOf('نوتست:IFB') >= 0 && cands.length === 2, 'new offerings added: ' + cands.join(', '));
  ok(src.tse.st === 'ok' && /قیمت و ارزش بازار/.test(src.tse.msg), 'TSETMC market watch read: ' + src.tse.msg);
  const sh = await pg.evaluate(() => { const r = window.IPOAPP.rows().find((x) => x.sym === 'شیفته'); return [r.mc1, r.mc1Src]; }); ok(sh[1] === 'l:tse' && Math.abs(sh[0] - 2.4) < 1e-9, 'market value today from TSETMC: ' + sh.join(' '));
  // all offerings, Persian months, market value rows, at phone size
  await pg.goto(base + '#dash'); await pg.evaluate(() => window.IPOAPP.setEx('ALL')); await pg.waitForTimeout(300); let va = await pg.textContent('#view');
  ok(/همه عرضه‌های اولیه/.test(va) && /فروردین/.test(va) && !/NaN|undefined/.test(va), 'all-offerings dashboard with Persian months');
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'all view: no sideways scroll on a phone');
  await logShot(pg, 'all'); await pg.screenshot({ path: path.join(SHOTS, 'ipo-desk-all-phone-full.png'), fullPage: true });
  await pg.click('a.mcr >> nth=0'); await pg.waitForTimeout(300); ok(/^#ipo\//.test(await pg.evaluate(() => location.hash)), 'a market value row opens the record');
  await pg.goto(base + '#ipo/' + encodeURIComponent('شیفته')); await pg.waitForTimeout(300); await pg.click('#phload'); await pg.waitForTimeout(600); va = await pg.textContent('#view');
  ok(/نمای تصویری/.test(va) && /سهامداران عمده/.test(va) && /قیمت پایانی از روز عرضه/.test(va), 'visual record with price history');
  const rr = await pg.evaluate(() => window.IPOAPP.rows().find((x) => x.sym === 'شیفته').ret); ok(rr && rr.s === 'tse' && Math.abs(rr.v - (24000 / (15514 * 0.5) - 1)) < 1e-6 && !rr.warn, 'return from the daily list this device read: ' + JSON.stringify(rr));
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'visual record: no sideways scroll on a phone');
  await logShot(pg, 'visual');
  // the same at desktop size
  const dk = await b.newContext({ viewport: { width: 1366, height: 820 }, locale: 'fa-IR' }); await dk.addInitScript(() => { window.IPO_PACE = 0.002; }); const dp = await dk.newPage(); await standIns(dp);
  await dp.goto(base + '#dash'); await dp.waitForFunction(() => window.IPOAPP && window.IPOAPP.LV().src.tse, null, { timeout: 60000 }); await dp.evaluate(() => window.IPOAPP.setEx('ALL')); await dp.waitForTimeout(400);
  ok(await dp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'all view: no sideways scroll on a desktop'); await logShot(dp, 'desk-all');
  await dp.goto(base + '#ipo/' + encodeURIComponent('شیفته')); await dp.waitForTimeout(400); await logShot(dp, 'desk-record'); await dk.close();
  await pg.goto(base + '#data'); await pg.waitForTimeout(300);
  va = await pg.textContent('#view'); ok(!/ipo-live|run-refresh|Userscripts|python3/.test(va), 'data tab: no files or developer commands');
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
