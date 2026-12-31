/* The signals page between the close of a session and its new list (Amir, 2026-12-26: at 13:30 the page showed 0 buys and 0 options, with no
 * word on when they come back). With the published files dated 1405/09/30 and the clock at real moments of 1405/10/05, the page must say the
 * stage, never a bare 0 for a list that is not built yet; put the new list on screen by itself; and tell a true 0 from a missing list.
 * GitHub's answers are stand-ins; no real request leaves the machine.
 * Run: node tests/e2e/test_market_stage.js   (Playwright + Chromium; the repository is served on a local port) */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../..'), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const rd = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'market/data', f), 'utf8'));
const J = require(path.join(ROOT, 'market/jcal.js')), D0 = 20261221, D1 = 20261226, T = (h, m) => Date.UTC(2026, 11, 26, h, m || 0) - 210 * 6e4;
/* the two lists: `old` of 1405/09/30, `neu` of 1405/10/05; made from the published file, so its shape is the real one */
const base = rd('forecast.json'), buys = (n) => { const b = base.orders.filter((o) => o.kind === 'buy'), t = b[0] || { id: 'x', kind: 'buy', sym: 'آزمون', name: 'آزمون', horizon: 20, entry: { lo: 100, hi: 102 }, exp: { p: 1 } }; return Array.from({ length: n }, (_, i) => Object.assign({}, b[i] || t, { id: 'e2e' + i, sym: (b[i] || t).sym + (b[i] ? '' : i) })); };
// without the one-month list, so the number on the tile is the short list's own; the last case brings it back
const list = (day, s, n, keep) => { const f = JSON.parse(JSON.stringify(base)); if (!keep) f.med = null; delete f.lock; delete f.meet; delete f.info; f.cal = { s, q: [[D0, 20261223]] }; f.src.desk = Object.assign({}, f.src.desk, { asOf: String(day), dataThrough: J.toJ(J.gd(day)) }); f.orders = buys(n).concat(f.orders.filter((o) => o.kind !== 'buy')); f.builtAt = new Date(T(13, 25)).toISOString(); return f; };
const old = list(D0, [20261219, 20261220, D0], 40), neu = list(D1, [20261220, D0, D1], 33), none = list(D1, [20261220, D0, D1], 0), led = rd('optledger.json');
// the page's own prices are those of the old list's session, whatever the published files hold on the day the test runs
const dash = rd('dash.json'), all = rd('all.json'); all.date = D0; for (const x of [dash, all]) x.asOf = Object.assign({}, x.asOf, { date: D0, jdate: J.toJ(J.gd(D0)), open: false });
const serve = () => new Promise((res) => { const s = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]), f = path.join(ROOT, u.endsWith('/') ? u + 'index.html' : u); if (!f.startsWith(ROOT)) { r.writeHead(403); return r.end(); }
  fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); }); s.listen(0, '127.0.0.1', () => res(s)); });

(async () => {
  const srv = await serve(), url = 'http://127.0.0.1:' + srv.address().port + '/market/index.html#/fc', browser = await chromium.launch(); let n = 0, bad = 0;
  const check = (t, ok, x) => { n++; if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + t + (ok || x == null ? '' : ' · ' + JSON.stringify(x).slice(0, 700))); };
  // st = what GitHub and the page's own copies hold; changed while a page is open to play the afternoon through
  const open = async (now, st, app) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }), page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message));
    const J200 = (rt, x) => (x ? rt.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(x) }) : rt.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '' }));
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (rt) => { const u = rt.request().url(), f = /contents\/market\/data\/([\w-]+\.json)/.exec(u); if (!/^https:\/\/api\.github\.com\//.test(u) || !f) return rt.abort(); if (rt.request().method() === 'OPTIONS') return rt.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }); return J200(rt, (st.api || {})[f[1]]); });
    await ctx.route(/^http:\/\/127\.0\.0\.1:\d+\/market\/data\/(chain|forecast|optledger|dash|all)\.json/, (rt) => { const f = /data\/(\w+\.json)/.exec(rt.request().url())[1]; return J200(rt, f === 'dash.json' ? dash : f === 'all.json' ? all : st.page[f]); });
    await page.clock.install({ time: new Date(now) }); if (app) await page.addInitScript((a) => { window.mktApp = { relay: () => Promise.resolve(a) }; }, app);
    await page.goto(url); await page.waitForSelector('.sigsum', { timeout: 20000 }); await page.clock.runFor(6000); await page.waitForTimeout(300);
    const see = () => page.evaluate(() => { const t = (e) => (e ? e.innerText.replace(/\s+/g, ' ').trim() : null), c = (k) => t(document.querySelector('.sigsum [data-fcs="' + k + '"]')); return { stage: t(document.querySelector('#fcstage')), buy: c('buy'), opt: c('opt'), bar: (document.querySelector('.stbar i') || { style: {} }).style.width || null }; });
    return { ctx, page, errs, see };
  };
  const P = (F, L, c) => ({ 'forecast.json': F, 'optledger.json': L, 'chain.json': c }), ledOld = Object.assign({}, led, { asOf: D0, open: [] });

  { const p = await open(T(10, 30), { page: P(old, ledOld, null) }), v = await p.see(); check('10:30 of the next session: the last list is shown, with its number', /۴۰/.test(v.buy) && /ساخته شده/.test(v.stage), v); await p.ctx.close(); }
  { const st = { page: P(old, ledOld, null), api: {} }, p = await open(T(14), st); let v = await p.see();
    check('14:00 with no file: «on its way», not a bare 0, and what it waits for', /در راه/.test(v.buy) && !/۰$|۰ /.test(v.buy.replace(/۱۰/g, '')) && /۱۴۰۵\/۱۰\/۰۵/.test(v.stage), v);
    if (process.env.SHOT_DIR) await p.page.screenshot({ path: path.join(process.env.SHOT_DIR, 'stage-wait.png') });
    // the file arrives and the engine starts: the page hears it from GitHub, without a reload
    st.api['chain.json'] = { v: 1, at: new Date(T(14, 2)).toISOString(), due: D1, desk: D0, opt: D0, stage: 'build', run: { id: 1, at: new Date(T(14, 2)).toISOString(), n: 1 }, problems: [], closed: [] };
    await p.page.clock.runFor(100000); await p.page.waitForTimeout(400); v = await p.see(); check('the engine is building: said, with the time the list is due and a bar', /در حال ساخت/.test(v.stage) && /۱۴:۲۰/.test(v.stage) && v.bar, v);
    if (process.env.SHOT_DIR) await p.page.screenshot({ path: path.join(process.env.SHOT_DIR, 'stage-build.png') });
    // the list is published, the page's own copy still lags: the new list comes on screen by itself
    st.api['chain.json'] = Object.assign({}, st.api['chain.json'], { at: new Date(T(14, 19)).toISOString(), stage: 'ready', desk: D1, opt: D1 }); st.api['forecast.json'] = neu; st.api['optledger.json'] = Object.assign({}, led, { asOf: D1, open: [] });
    await p.page.clock.runFor(100000); await p.page.waitForTimeout(1500); await p.page.clock.runFor(6000); await p.page.waitForTimeout(300); v = await p.see(); check('published: the new list is on screen without a tap or a reload', /۳۳/.test(v.buy) && /ساخته شده/.test(v.stage) && /۱۰\/۰۵/.test(v.stage), v);
    check('… and a true 0 for options says it was checked', /۰/.test(v.opt) && /بررسی شد/.test(v.opt), v); check('no page error', !p.errs.length, p.errs); await p.ctx.close(); }
  { const p = await open(T(13, 35), { page: P(old, ledOld, null) }, { v: 1, token: true, authErr: false, quick: null, sent: null, closed: [], step: 'names', done: 134, of: 856, session: D1 }), v = await p.see();
    check('in the Windows app: names read so far, of all', /۱۳۴ از ۸۵۶/.test(v.stage) && v.bar === '16%', v); await p.ctx.close(); }
  { const p = await open(T(16), { page: P(old, ledOld, { v: 1, at: new Date(T(15)).toISOString(), due: D1, desk: D0, opt: D0, stage: 'refused', why: 'شمار نمادها کم بود', problems: [], closed: [] }) }), v = await p.see();
    check('refused: said with the reason', /شمار نمادها کم بود/.test(v.stage) && /نرسیده/.test(v.buy), v); await p.ctx.close(); }
  { const p = await open(T(16), { page: P(none, ledOld, null) }), v = await p.see(); check('a true 0: the list is built and says nothing qualified', /۰/.test(v.buy) && /بررسی شد/.test(v.buy) && !/در راه/.test(v.buy), v); await p.ctx.close(); }
  if (base.med && base.med.lists.length) { // with it: the number is both lists together, and the caption keeps the state of the short one
    const f = list(D0, [20261219, 20261220, D0], 40, true); f.med.lists = f.med.lists.slice(-1).map((l) => Object.assign({}, l, { d: D0 })); const p = await open(T(14), { page: P(f, ledOld, null) }), v = await p.see();
    check('with the one-month list open: its count, and the short list still «on its way»', /یک‌ماهه [۰-۹]+ · کوتاه‌مدت در راه/.test(v.buy), v); await p.ctx.close(); }
  await browser.close(); srv.close(); console.log('\nstage: ' + (n - bad) + ' of ' + n + ' checks passed'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
