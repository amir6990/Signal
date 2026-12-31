/* IPO Desk (ipo-desk/): the parties tab (#org) at phone and laptop size. Checks: the counts on screen against the data file counted here
 * on its own, the filters by exchange, year, role and firm, a firm's page, typing in what is missing (marked, counted, kept after a reload
 * and beside the other typed fields), moving entries to another device, and the Excel sheets.
 * Run: node tests/e2e/test_ipo_parties.js   (Playwright + Chromium) */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.resolve(__dirname, '../..'), ExcelJS = require(path.join(ROOT, 'market/vendor/exceljs.min.js'));
const SHOTS = process.env.SHOT_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'ipo-parties-'));
const T = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'ipo-desk/data', f), 'utf8')), det = read('ipo-detail.json'), base0 = read('ipo-data.json').rows;
const fa = (s) => String(s).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]), plain = (s) => String(s).replace(/أ/g, 'ا').replace(/[\s\u200c]/g, '');
// the same question asked straight from the file: whose cell for this role names the firm
const count = (firm, k, f) => base0.filter((r) => (!f || f(r)) && det.rows[r.sym].f[k] && plain(det.rows[r.sym].f[k].v).includes(plain(firm))).map((r) => r.sym);
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]).replace(/^\/Signal/, ''); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': (T[path.extname(f)] || 'application/octet-stream') + '; charset=utf-8' }); fs.createReadStream(f).pipe(r);
});
(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + srv.address().port + '/Signal/ipo-desk/', b = await chromium.launch(), errs = [];
  const open = async (o) => { const c = await b.newContext(Object.assign({ acceptDownloads: true, locale: 'fa-IR' }, o)); await c.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort()); const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(base + '#org'); await p.waitForTimeout(900); return p; };
  const pg = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const go = async (h) => { await pg.evaluate((h) => { location.hash = h; }, h); await pg.waitForTimeout(250); }, tap = async (s) => { await pg.click(s); await pg.waitForTimeout(150); };
  const text = () => pg.evaluate(() => document.querySelector('#view').innerText), clean = async (m) => { const t = await text(); ok(!/NaN|undefined|null|\[object/.test(t) && await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), m + ': clean, no sideways scroll'); };
  // firm row -> the symbols listed beside it
  const row = (n) => pg.evaluate((n) => { const r = [...document.querySelectorAll('.pt-r')].find((x) => x.querySelector('.pt-n').innerText.split('\n')[0].trim() === n); return r && [...r.querySelectorAll('.pt-ch a')].map((a) => a.textContent).sort().join(); }, n);
  const OM = 'تأمین سرمایه امید', LO = 'تأمین سرمایه لوتوس پارسیان';
  for (const k of ['appr', 'uw']) { await tap(`[data-ptk=${k}]`); for (const n of [OM, LO, 'تأمین سرمایه دماوند', 'تأمین سرمایه کاردان']) ok(await row(n) === count(n, k).sort().join(), n + ', ' + k + ': ' + count(n, k).length); }
  await clean('firms'); await pg.screenshot({ path: path.join(SHOTS, 'ipo-parties-phone.png'), fullPage: true });
  ok(await pg.evaluate(() => { const t = document.querySelector('#tabs [aria-selected=true]').getBoundingClientRect(), s = document.querySelector('#tabs').getBoundingClientRect(); return t.left >= s.left - 1 && t.right <= s.right + 1; }), 'the open tab is in view');
  await tap('[data-ptk=appr]'); await tap('[data-ex=TSE]'); ok(await row(OM) === count(OM, 'appr', (r) => r.ex === 'TSE').sort().join(), 'only the Tehran exchange'); await tap('[data-ex=ALL]');
  await pg.selectOption('#pty', '1404'); await pg.waitForTimeout(150); ok(await row(LO) === count(LO, 'appr', (r) => r.y === 1404).sort().join(), 'only 1404'); await pg.selectOption('#pty', 'all'); await pg.waitForTimeout(150);
  await pg.fill('#ptq', 'تامین سرمايه اميد'); ok(await pg.evaluate(() => [...document.querySelectorAll('.pt-r')].filter((x) => x.offsetParent).length) === 1, 'search finds a firm in another spelling'); await pg.fill('#ptq', '');
  const n = (k) => base0.filter((r) => det.rows[r.sym].f[k]).length; ok((await pg.innerText('[data-ptk=mm]')).includes(fa(n('mm'))) && (await pg.innerText('[data-ptk=mm]')).includes('از ۵۰'), 'the tiles say how many companies have data');
  await tap('[data-ptv=sum]'); await clean('together'); ok(await pg.locator('.pt-sm svg').count() === 6 && await pg.locator('.pt-g tbody tr').count() >= 10, 'charts and table of the whole');
  await go('org/' + encodeURIComponent(LO)); await clean('one firm'); ok(await pg.locator('.pt-m tbody tr').count() === new Set([...count(LO, 'appr'), ...count(LO, 'uw')]).size, 'a firm\'s page lists each of its offerings once');
  // typing in what is missing
  const GAP = base0.find((r) => !det.rows[r.sym].f.appr).sym; await go('org'); await tap('[data-ptv=firm]'); await tap(`[data-pte="${GAP}"]`);
  await pg.fill('#pt_appr', 'شرکت تامین سرمایه امید'); await tap('#ptsv'); ok(await row(OM) === count(OM, 'appr').concat(GAP).sort().join(), 'an own entry is counted under the same firm');
  await go('ipo/' + encodeURIComponent(GAP)); ok(/شرکت تامین سرمایه امید/.test(await text()) && /ورود دستی/.test(await text()), 'and is in the record, marked as typed here');
  await tap('#edit1'); await pg.fill('[data-e=np]', '1200'); await tap('#sv'); await tap('#edit1'); await tap('#clr'); await pg.reload(); await pg.waitForTimeout(900); await go('org');
  ok((await row(OM)).includes(GAP), 'kept after a reload and after the other typed fields are cleared');
  await tap('[data-ptv=co]'); await pg.fill('#ptq', GAP); ok(/ورود خودم/.test(await pg.innerText('.pt-m tbody tr:not([hidden])')), 'marked in the companies view'); await clean('companies'); await pg.fill('#ptq', '');
  await go('dash'); ok(/چه نهادهایی بیشترین عرضه را داشتند/.test(await text()), 'the dashboard keeps its short list'); await go('org');
  const [d] = await Promise.all([pg.waitForEvent('download'), pg.click('#ptout')]), f = path.join(SHOTS, d.suggestedFilename()); await d.saveAs(f);
  const [x] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-ptx=all]')]), xf = path.join(SHOTS, x.suggestedFilename()); await x.saveAs(xf); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(fs.readFileSync(xf));
  const s1 = wb.getWorksheet('ارکان، هر شرکت'), s2 = wb.getWorksheet('ارکان، تجمعی'); let om = null; s2.eachRow((r) => { if (r.getCell(1).value === OM) om = r.getCell(2).value; });
  ok(s1.rowCount === base0.length + 2 && om === count(OM, 'appr').length + 1 && wb.worksheets.length === 3, 'Excel: every company, and the same counts');
  // another device, laptop size
  const p2 = await open({ viewport: { width: 1366, height: 800 } }); await p2.setInputFiles('#ptin', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{}') }); await p2.waitForTimeout(200); ok(/نیست/.test(await p2.innerText('#ptmsg')), 'a wrong file is refused');
  await p2.setInputFiles('#ptin', { name: 'IPO-Arkan.json.txt', mimeType: 'text/plain', buffer: fs.readFileSync(f) }); await p2.waitForTimeout(300); ok(/۱ ورود تازه/.test(await p2.innerText('#ptmsg')) && !(await p2.locator(`[data-pte="${GAP}"]`).count()), 'the entry arrives on the other device');
  await p2.screenshot({ path: path.join(SHOTS, 'ipo-parties-laptop.png'), fullPage: true });
  const mark = '<img src=x onerror=window.HIT=1>'; await p2.evaluate((m) => { IPOAPP.PT.setOwn('لبن', 'mm', m); }, mark); for (const h of ['#dash', '#org', '#ipo/' + encodeURIComponent('لبن'), '#org/' + encodeURIComponent(mark)]) { await p2.evaluate((h) => { location.hash = h; }, h); await p2.waitForTimeout(200); } ok(!(await p2.evaluate(() => window.HIT)), 'typed text is shown as text');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs.slice(0, 3)));
  await b.close(); srv.close(); console.log(fail ? 'FAILED ' + fail : 'ipo-parties: all passed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
