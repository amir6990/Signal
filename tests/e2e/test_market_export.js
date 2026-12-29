/* Altis · every page of the menu gives an Excel file that opens and holds the page's data.
 * TSETMC does not answer from here, so it is stood in for by small fixtures with TSETMC's own field names; the published files
 * (all.json, dash.json, forecast.json…) are the real ones. On each page the button is pressed, the downloaded file is read back
 * with ExcelJS, and its sheets, headers, row counts and numbers are checked: numbers are numbers, not text, and no cell holds
 * «undefined», «NaN» or page markup. Also: one button per page, none while the data is not there, and every row of a list, not
 * only the ones the page has drawn so far.
 * Run: node tests/e2e/test_market_export.js [folder to keep the files in]   (Playwright + Chromium) */
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const ExcelJS = require(path.join(ROOT, 'market/vendor/exceljs.min.js'));
const OUT = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'altis-xl-'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const ALL = JSON.parse(fs.readFileSync(path.join(ROOT, 'market/data/all.json'), 'utf8'));
const ROWS = ALL.r.map((x) => Object.fromEntries(ALL.k.map((k, i) => [k, x[i]])));
const F = ROWS.find((r) => r.s === 'فولاد') || ROWS[0], INS = F.ins;

/* ---------- TSETMC stand-in ---------- */
const days = []; for (let t = Date.UTC(2025, 8, 1); days.length < 320; t += 864e5) { const d = new Date(t), w = d.getUTCDay(); if (w !== 4 && w !== 5) days.push(+d.toISOString().slice(0, 10).replace(/-/g, '')); }
const daily = (p0) => days.map((d, i) => { const c = Math.round(p0 * (1 + 0.1 * Math.sin(i / 9)) + i), y = i ? Math.round(p0 * (1 + 0.1 * Math.sin((i - 1) / 9)) + i - 1) : c; return { dEven: d, pClosing: c, priceYesterday: y, priceFirst: y, priceMax: Math.max(c, y) + 20, priceMin: Math.min(c, y) - 20, pDrCotVal: c + 5, qTotTran5J: 1e6 + i, qTotCap: (1e6 + i) * c, zTotTran: 100 + i }; });
const opt = (i, K, end, rem) => ({ uaInsCode: INS, lval30_UA: F.s, pDrCotVal_UA: 5950, pClosing_UA: 5940, priceYesterday_UA: 5900, strikePrice: K, endDate: end, beginDate: '20260901', remainedDay: rem, contractSize: 1000,
  insCode_C: '90' + i, lVal18AFC_C: 'ضفلا' + i, lVal30_C: 'اختیارخ فولاد-' + K, pDrCotVal_C: Math.max(6400 - K, 80), pClosing_C: Math.max(6390 - K, 78), priceYesterday_C: Math.max(6300 - K, 70), zTotTran_C: 12, qTotTran5J_C: 500, qTotCap_C: 3e8, oP_C: 900, yesterdayOP_C: 850, pMeDem_C: Math.max(6380 - K, 75), qTitMeDem_C: 10, pMeOf_C: Math.max(6420 - K, 85), qTitMeOf_C: 8,
  insCode_P: '80' + i, lVal18AFC_P: 'طفلا' + i, lVal30_P: 'اختیارف فولاد-' + K, pDrCotVal_P: Math.max(K - 5700, 60), pClosing_P: Math.max(K - 5710, 58), priceYesterday_P: Math.max(K - 5650, 50), zTotTran_P: 9, qTotTran5J_P: 200, qTotCap_P: 1e8, oP_P: 300, yesterdayOP_P: 310, pMeDem_P: Math.max(K - 5720, 55), qTitMeDem_P: 5, pMeOf_P: Math.max(K - 5680, 65), qTitMeOf_P: 7 });
const OPTS = []; for (let i = 0; i < 120; i++) OPTS.push(opt(100 + i, 4000 + i * 40, i % 2 ? '20270120' : '20270320', i % 2 ? 26 : 85));
const mwRow = (r, i) => ({ insCode: r.ins, lva: r.s, lvc: r.n, flow: 1, pcl: r.p, py: r.p, pdv: r.p, eps: i % 7 ? Math.round(r.p / 8) : -20, qtj: r.vol, qtc: r.v, ztt: r.tr });
const COM = []; for (let i = 0; i < 100; i++) COM.push({ insCode: '70' + i, lva: 'سلف' + i, lvc: (i % 2 ? 'سلف موازی کالا ' : 'گواهی سپرده ') + i, flow: i < 90 ? 7 : 6, pcl: 1000 + i, py: 990, pdv: 1001, pmn: 980, pmx: 1010, qtj: 10, qtc: 1e10 + i, ztt: 3, pmd: 999, pmo: 1002 });
function tse(p) {
  if (/GetMarketWatch/.test(p)) return { marketwatch: ROWS.map(mwRow).concat(COM) };
  if (/GetInstrumentOptionMarketWatch/.test(p)) return { instrumentOptMarketWatch: OPTS };
  if (/GetInstrumentFutureMarketWatch/.test(p)) return { instrumentFtMarketWatch: [{ insCode: '601', lVal18AFC: 'جطلا۱', lVal30: 'آتی طلا', lVal30_UA: 'طلا', pDrCotVal: 1200, pClosing: 1190, priceYesterday: 1180, pClosing_UA: 1100, zTotTran: 5, remainedDay: 60, endDate: 20270220, contractSize: 10, mop: 50, yesterdayMOP: 40, qTotTran5J: 6, qTotCap: 7e9, pMeDem: 1195, pMeOf: 1205 }] };
  if (/Fund\/GetFunds\//.test(p)) { const k = +p.split('/').pop(); return { funds: Array.from({ length: k === 6 ? 75 : 3 }, (_, i) => ({ regNo: k * 1000 + i, mfName: 'صندوق آزمایشی ' + k + '-' + i, recordDate: '2026-12-21T00:00:00', initiationDate: '2020-01-01T00:00:00', netAsset: 1e13 + i, units: 1e6, navRed: 12000 + i, navSub: 12100, navStat: 12050, day1Return: 0.4, day7Return: 1.2, day30Return: -3.1, day90Return: 9, day180Return: 20, day365Return: 60, dayFirstReturn: 300, portfolioStock: 80, portfolioBond: 5, portfolioDeposit: 10, portfolioOther: 5, portfolioFiveBest: 30, manager: 'سبدگردان نمونه', webSite: 'https://example.com' })) }; }
  if (/GetClosingPriceDailyList/.test(p)) return { closingPriceDaily: daily(/\/9|\/8/.test(p) ? 900 : 5500).slice(/List\/(9|8)0/.test(p) ? -60 : 0) };
  if (/GetClosingPriceInfo/.test(p)) return { closingPriceInfo: { pDrCotVal: 5950, pClosing: 5940, priceYesterday: 5900, priceFirst: 5910, priceMin: 5900, priceMax: 5990, zTotTran: 3000, qTotTran5J: 2e8, qTotCap: 1.1e12, hEven: 122959, instrumentState: { cEtavalTitle: 'مجاز' } } };
  if (/BestLimits/.test(p)) return { bestLimits: [1, 2, 3, 4, 5].map((i) => ({ number: i, zOrdMeDem: i, qTitMeDem: 1000 * i, pMeDem: 5950 - i, pMeOf: 5950 + i, qTitMeOf: 900 * i, zOrdMeOf: i })) };
  if (/GetClientTypeHistory/.test(p)) return { clientType: days.slice(-30).map((d) => ({ recDate: d, buy_I_Value: 5e11, sell_I_Value: 4e11, buy_I_Count: 900, sell_I_Count: 800 })) };
  if (/GetClientType/.test(p)) return { clientType: { buy_I_Volume: 9e7, buy_N_Volume: 1e7, buy_CountI: 900, buy_CountN: 4, sell_I_Volume: 8e7, sell_N_Volume: 2e7, sell_CountI: 700, sell_CountN: 6 } };
  if (/GetInstrumentInfo/.test(p)) return { instrumentInfo: { lVal18AFC: F.s, lVal30: F.n, zTitad: 8e11, baseVol: 1e6, flowTitle: 'بورس', staticThreshold: { psGelStaMin: 5723, psGelStaMax: 6077 }, eps: { estimatedEPS: '700', sectorPE: 7.4, psr: 2900 }, sector: { lSecVal: 'فلزات اساسی' } } };
  if (/GetInstrumentShareHolderLast/.test(p)) return { shareHolder: [{ shareHolderName: 'شرکت نمونه', numberOfShares: 1.4e11, perOfShares: 17.2, changeAmount: 5000 }, { shareHolderName: 'صندوق نمونه', numberOfShares: 2e10, perOfShares: 2.562, changeAmount: 0 }] };
  if (/GetPreparedDataByInsCode/.test(p)) return { preparedData: [{ title: 'صورت‌های مالی ۹ ماهه', publishDateTime_Gregorian: '2026-12-20T14:00:00', url: '/Reports/Decision.aspx?LetterSerial=abc' }, { title: 'گزارش فعالیت ماهانه', publishDateTime_Gregorian: '2026-12-01T14:00:00' }] };
  if (/Trade\/GetTrade/.test(p)) return { trade: Array.from({ length: 40 }, (_, i) => ({ nTran: i + 1, hEven: 90000 + i, qTitTran: 100 + i, pTran: 5950, canceled: 0 })) };
  return null;
}

function serve() {
  return new Promise((res) => {
    const s = http.createServer((q, r) => {
      const u = decodeURIComponent(q.url.split('?')[0]), f = path.join(ROOT, u.endsWith('/') ? u + 'index.html' : u);
      if (!f.startsWith(ROOT)) { r.writeHead(403); return r.end(); }
      fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(b); });
    });
    s.listen(0, '127.0.0.1', () => res(s));
  });
}
async function read(file) { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(fs.readFileSync(file)); return wb; }

(async () => {
  const srv = await serve(), base = 'http://127.0.0.1:' + srv.address().port + '/market/index.html';
  const browser = await chromium.launch(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {});
  const fails = []; let n = 0; const check = (name, ok, why) => { n++; if (!ok) fails.push(name + (why ? ': ' + why : '')); };
  const errs = [];
  const open = async (w, h, blockTse) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', acceptDownloads: true });
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (rt) => { const u = rt.request().url(), j = !blockTse && /cdn\.tsetmc\.com\/api\//.test(u) ? tse(u) : null; return j ? rt.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(j) }) : rt.abort(); });
    const page = await ctx.newPage(); page.on('pageerror', (e) => errs.push(e.message.slice(0, 200))); return { ctx, page };
  };
  const BTN = '[data-xl],[data-fc="xlsx"],[data-b="xlsx"]';
  // opens a page, presses its button, reads the file back and checks what holds for every file
  const file = async (page, hash, label, before) => {
    await page.goto('about:blank'); await page.goto(base + hash, { waitUntil: 'load' });
    let ok = true; await page.waitForSelector('main ' + BTN, { timeout: 15000 }).catch(() => { ok = false; });
    check(label + ' has an Excel button', ok); if (!ok) return null;
    await page.waitForTimeout(900); if (before) await before(page);
    check(label + ' has one Excel button', (await page.$$('main ' + BTN)).length === 1);
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }).catch(() => null), page.click('main ' + BTN)]);
    check(label + ' saves a file', !!dl, dl ? '' : await page.$eval('main ' + BTN, (b) => b.textContent)); if (!dl) return null;
    const f = path.join(OUT, (hash.replace(/[^a-z0-9]+/gi, '_') || 'home') + (label.includes('phone') ? '-phone' : '') + '.xlsx'); await dl.saveAs(f);
    check(label + ' file name', /^[a-z-]+[a-z0-9-]*\d{8}(-\d{4})?\.xlsx$/.test(dl.suggestedFilename()), dl.suggestedFilename());
    const wb = await read(f); let bad = '';
    wb.eachSheet((ws) => {
      if (!ws.views[0] || !ws.views[0].rightToLeft) bad = bad || ws.name + ' is not right to left';
      ws.getRow(1).eachCell({ includeEmpty: true }, (c) => { if (ws.name !== 'منبع' && !String(c.value || '').trim()) bad = bad || ws.name + ' has a column with no header'; });
      ws.eachRow((r, i) => r.eachCell((c) => {
        const v = c.value, t = v && typeof v === 'object' ? v.text : v;
        if (typeof t === 'string' && (/undefined|NaN|\[object|<\/?[a-z]/.test(t))) bad = bad || ws.name + ' ' + c.address + ' ' + t.slice(0, 60);
        if (i > 1 && typeof t === 'number' && /%/.test(c.numFmt || '') && /افق|قیمت|تعداد|ریال|روز مانده|حجم$/.test(String(ws.getRow(1).getCell(c.col).value)) && !/÷/.test(String(ws.getRow(1).getCell(c.col).value))) bad = bad || ws.name + ' ' + c.address + ' shown as a percent';
        if (i > 1 && typeof t === 'string' && /^[−+-]?[\d۰-۹][\d۰-۹٬,٫.]*٪?$/.test(t.trim()) && t.trim().length > 1 && !/ثبت|تاریخ|سررسید|هدف/.test(String(ws.getRow(1).getCell(c.col).value)) && !/ثبت/.test(String(r.getCell(1).value))) bad = bad || ws.name + ' ' + c.address + ' number as text ' + t;
      }));
    });
    check(label + ' cells are clean', !bad, bad);
    return wb;
  };
  const rows = (wb, i) => { const ws = typeof i === 'string' ? wb.getWorksheet(i) : wb.worksheets[i || 0]; return ws ? ws.rowCount - 1 : -1; };
  const col = (ws, h) => { let k = 0; ws.getRow(1).eachCell((c, i) => { if (c.value === h) k = i; }); return k; };

  const { ctx, page } = await open(1440, 900);
  let wb = await file(page, '', 'home');
  if (wb) { check('home: indices and industries', rows(wb, 'شاخص‌ها') > 3 && rows(wb, 'صنعت‌ها') > 20, wb.worksheets.map((w) => w.name + ' ' + w.rowCount).join(' · ')); }
  wb = await file(page, '#/watch', 'watch');
  if (wb) { const ws = wb.worksheets[0]; check('watch: every share, not only the 60 drawn', rows(wb) === ROWS.length, rows(wb) + ' of ' + ROWS.length); const c = ws.getRow(2).getCell(col(ws, 'تغییر امروز')); check('watch: change is a percent number', typeof c.value === 'number' && c.numFmt === '0.00%', c.value + ' ' + c.numFmt); }
  wb = await file(page, '#/watch', 'watch with a search and a portfolio', async (p) => {
    await p.fill('#pfs', F.s); await p.fill('#pfq', '1000'); await p.fill('#pfc', '5000'); await p.click('[data-act="pfadd"]'); await p.fill('#wq', 'فولاد'); await p.waitForTimeout(400);
  });
  if (wb) { check('watch: the portfolio is its own sheet', rows(wb, 'پرتفوی من') === 1); const want = ROWS.filter((r) => r.s.includes('فولاد') || r.n.includes('فولاد')).length; check('watch: the search is kept', rows(wb, 'دیده‌بان') === want, rows(wb, 'دیده‌بان') + ' of ' + want); }
  wb = await file(page, '#/map', 'map'); if (wb) check('map: every share with a market value', rows(wb) === ROWS.filter((r) => r.mcap > 0).length);
  wb = await file(page, '#/tape', 'tape'); if (wb) check('tape: ten lists', wb.worksheets.length === 11, wb.worksheets.length + ' sheets');
  wb = await file(page, '#/filters', 'filters'); if (wb) check('filters: definitions and each list', rows(wb, 'فیلترها') === 15 && wb.worksheets.length === 17);
  wb = await file(page, '#/filters', 'filters with one on', async (p) => { await p.click('[data-flt="up20"]'); await p.waitForTimeout(300); }); if (wb) check('filters: the result', rows(wb, 'نتیجهٔ فیلتر') === ROWS.filter((r) => r.v20 >= 1e10 && r.a20 === 1 && r.a50 === 1).length);
  wb = await file(page, '#/rank', 'rank'); if (wb) check('rank: every ranked share', rows(wb) > 50, rows(wb) + '');
  wb = await file(page, '#/sym', 'symbol search'); if (wb) check('symbols: the full list', rows(wb) === ROWS.length);
  wb = await file(page, '#/sym/' + INS, 'symbol', async (p) => { await p.waitForSelector('#sday svg'); await p.click('[data-act="sct"]'); await p.click('[data-act="str"]'); await p.waitForTimeout(700); });
  if (wb) { check('symbol: price history, holders, trades', rows(wb, 'قیمت روزانه') === 320 && rows(wb, 'سهامداران عمده') === 2 && rows(wb, 'معاملات امروز') === 40 && rows(wb, 'پول حقیقی') === 30, wb.worksheets.map((w) => w.name + ' ' + w.rowCount).join(' · ')); const l = wb.getWorksheet('اطلاعیه‌های کدال').getRow(2).getCell(2).value; check('symbol: Codal letters keep their link', l && /^https:\/\/www\.codal\.ir\/Reports/.test(l.hyperlink || '')); }
  wb = await file(page, '#/ta', 'technical search'); if (wb) check('technical: the list', rows(wb) === ROWS.length);
  wb = await file(page, '#/ta/' + INS, 'technical'); if (wb) { const ws = wb.worksheets[0]; check('technical: every bar with its indicators', rows(wb) === 320 && typeof ws.getRow(2).getCell(col(ws, 'RSI ۱۴')).value === 'number' && /^14\d\d\/\d\d\/\d\d$/.test(ws.getRow(2).getCell(1).value), ws.getRow(2).getCell(1).value + ''); }
  wb = await file(page, '#/fa', 'fundamental'); if (wb) { const ws = wb.worksheets[0]; check('fundamental: every share, P/E a number', rows(wb) === ROWS.length && typeof ws.getRow(2).getCell(col(ws, 'P/E')).value === 'number'); }
  wb = await file(page, '#/fa/' + INS, 'fundamental of one share'); if (wb) check('fundamental: summary, model, letters', rows(wb, 'خلاصه') > 10 && rows(wb, 'مدل سود و زیان') === 18 && rows(wb, 'نامه‌های کدال در TSETMC') === 2, wb.worksheets.map((w) => w.name + ' ' + w.rowCount).join(' · '));
  wb = await file(page, '#/fc', 'forecast'); if (wb) check('forecast: its own export still works', wb.worksheets.length > 5);
  wb = await file(page, '#/fc/sig', 'signals'); if (wb) check('signals: the same file', wb.worksheets.length > 5);
  wb = await file(page, '#/mf', 'money flow'); if (wb) check('money flow: every share and what each indicator means', rows(wb) > 300 && wb.worksheets.length > 2, wb.worksheets.map((w) => w.name + ' ' + w.rowCount).join(' · '));
  wb = await file(page, '#/bond', 'bonds'); if (wb) check('bonds: its own export still works', rows(wb, 'اخزا') > 0);
  wb = await file(page, '#/bond/hist', 'bond yield history', (p) => p.waitForSelector('[data-bh]', { timeout: 20000 })); if (wb) { const ws = wb.getWorksheet('روند بازده (هر ورقه)'); check('bond history: the yield column is the percent one', !!ws && /%/.test(ws.getRow(2).getCell(5).numFmt) && !/%/.test(ws.getRow(2).getCell(4).numFmt || '')); }
  wb = await file(page, '#/opt', 'options'); if (wb) { const ws = wb.worksheets[0]; check('options: every contract, not only the 80 drawn', rows(wb) === 240, rows(wb) + ''); check('options: strike a number, expiry a date', typeof ws.getRow(2).getCell(col(ws, 'قیمت اعمال')).value === 'number' && /^1405\//.test(ws.getRow(2).getCell(col(ws, 'سررسید')).value)); }
  wb = await file(page, '#/opt/chain', 'option chain'); if (wb) check('chain: the strikes of one expiry', rows(wb) === 60, rows(wb) + '');
  wb = await file(page, '#/opt/calc/90110', 'option calculator'); if (wb) check('calculator: inputs and Greeks', rows(wb) > 15);
  wb = await file(page, '#/opt/hist/90110', 'option history', (p) => p.waitForSelector('#hc')); if (wb) check('option history: every session, not only the 30 drawn', rows(wb) === 60, rows(wb) + '');
  wb = await file(page, '#/opt/strat', 'strategy', async (p) => { await p.click('[data-opre="cc"]'); await p.waitForTimeout(300); }); if (wb) check('strategy: legs and payoff', rows(wb, 'پاهای استراتژی') === 2 && rows(wb, 'سود و زیان') === 241);
  wb = await file(page, '#/opt/cc', 'covered call'); if (wb) check('covered call: every row', rows(wb) === 120, rows(wb) + '');
  wb = await file(page, '#/opt/conv', 'conversion'); if (wb) check('conversion: every row', rows(wb) > 0);
  wb = await file(page, '#/funds', 'funds'); if (wb) { const ws = wb.worksheets[0]; check('funds: the kind and all of them', rows(wb) === 75 && rows(wb, 'همهٔ صندوق‌ها') === 99, rows(wb) + ' ' + rows(wb, 'همهٔ صندوق‌ها')); const v = ws.getRow(2).getCell(col(ws, 'بازده ۳۰ روز')).value; check('funds: -3.1 percent is -0.031', Math.abs(v + 0.031) < 1e-9, v + ''); }
  wb = await file(page, '#/funds/6001', 'one fund'); if (wb) check('one fund: its figures', rows(wb) > 20);
  wb = await file(page, '#/fw', 'fund watch'); if (wb) check('fund watch: events and holders', !!wb.getWorksheet('خرید و فروش‌ها') && wb.worksheets.length > 3, wb.worksheets.map((w) => w.name).join(' · '));
  wb = await file(page, '#/com', 'commodity'); if (wb) check('commodity: every symbol, not only the 80 drawn', rows(wb) === 90, rows(wb) + '');
  wb = await file(page, '#/com/6', 'energy'); if (wb) check('energy', rows(wb) === 10);
  wb = await file(page, '#/com/fut', 'futures'); if (wb) check('futures', rows(wb) === 1);
  await page.goto('about:blank'); await page.goto(base + '#/relay'); await page.waitForTimeout(700); check('settings page has no Excel button', !(await page.$('main ' + BTN)));
  // a strategy with nothing in it says so instead of giving an empty file
  await page.goto('about:blank'); await page.goto(base + '#/opt/strat'); await page.waitForSelector('[data-xl]'); await page.waitForTimeout(500);
  if (await page.$('[data-o="sclr"]')) { await page.click('[data-o="sclr"]'); await page.waitForTimeout(200); }
  await page.click('[data-xl]'); check('nothing to export is said on the button', /هنوز داده‌ای/.test(await page.$eval('[data-xl]', (b) => b.textContent)));
  await ctx.close();

  // TSETMC silent: no button on a page that has no data
  { const o = await open(1440, 900, true); await o.page.goto(base + '#/opt'); await o.page.waitForTimeout(1500); check('no button while the data is not there', !(await o.page.$('[data-xl]'))); await o.ctx.close(); }

  // phone: the button is on the screen, inside the width, and gives the file
  { const o = await open(390, 844);
    for (const h of ['', '#/watch', '#/tape', '#/rank', '#/sym/' + INS, '#/ta/' + INS, '#/fa', '#/opt', '#/funds', '#/fw', '#/com']) {
      await o.page.goto('about:blank'); await o.page.goto(base + h); const b = await o.page.waitForSelector('[data-xl]', { timeout: 15000 }).catch(() => null); await o.page.waitForTimeout(500);
      const r = await o.page.evaluate(() => { const x = document.querySelector('[data-xl]'); if (!x) return null; const q = x.getBoundingClientRect(); return { l: q.left, r: q.right, t: q.top, w: innerWidth, sw: document.documentElement.scrollWidth }; });
      check('phone ' + (h || 'home') + ': the button fits and is at the top', !!b && r && r.l >= 0 && r.r <= r.w && r.t < 500, JSON.stringify(r));
    }
    await file(o.page, '#/watch', 'phone watch'); await o.ctx.close(); }
  check('no page error', !errs.length, [...new Set(errs)].join(' | '));
  await browser.close(); srv.close();
  if (fails.length) { console.error(fails.length + ' of ' + n + ' checks failed:\n  ' + fails.join('\n  ')); process.exit(1); }
  console.log('market export: ' + n + ' checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
