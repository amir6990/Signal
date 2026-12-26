/* Altis brings itself up to date (2026-12-25): opening the page in Iran reads TSETMC directly and shows that session without a tap or a
 * token; when TSETMC does not answer the page says the update failed and which date it shows; with the page's work left to a push, the
 * service worker reads the session and sends it to the cloud by itself.
 * TSETMC and GitHub are stand-ins here: the shares are the published ones (market/data/all.json) dated 1405/09/23, and the stand-in
 * answers with the session of 1405/09/24, every share up 2 percent. No real request leaves the machine.
 * Run: node tests/e2e/test_market_live.js   (Playwright + Chromium; the repository is served on a local port) */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.resolve(__dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const D0 = 20261214, D1 = 20261215, J0 = '1405/09/23', J1 = '۱۴۰۵/۰۹/۲۴', J0fa = '۱۴۰۵/۰۹/۲۳';
const all = JSON.parse(fs.readFileSync(path.join(ROOT, 'market/data/all.json'), 'utf8')), dash = JSON.parse(fs.readFileSync(path.join(ROOT, 'market/data/dash.json'), 'utf8'));
all.date = D0; all.asOf = Object.assign({}, all.asOf, { date: D0, jdate: J0 }); dash.asOf = Object.assign({}, dash.asOf, { date: D0, jdate: J0, open: false, src: 'TSETMC' });
const col = (k) => all.k.indexOf(k), shares = all.r.filter((r) => r[col('p')] > 0);
{ const ci = col('cl'); if (ci >= 0) shares.forEach((r) => { r[ci] = r[col('p')]; }); }
const first = shares.slice().sort((a, b) => b[col('v')] - a[col('v')])[0], want = Math.round(first[col('p')] * 1.02);
let down = false; const put = {}, asked = { tse: 0, gh: [] }, notes = [];

function tse(p) {
  asked.tse++; if (down) return null;
  const rows = shares.map((r) => [r[col('ins')], r[col('s')], r[col('n')], r[col('p')]]); for (let i = 0; rows.length < 1100; i++) rows.push([String(9000000 + i), 'آزمون' + i, 'نماد آزمون ' + i, 1000]);
  const ix = (ids) => ({ indexB1: ids.map((id) => ({ insCode: id, lVal30: 'شاخص', xDrNivJIdx004: 3100000, indexChange: 1000, xVarIdxJRfV: 0.03, xPhNivJIdx004: 3100001, xPbNivJIdx004: 3090000, hEven: 123000 })) });
  if (/GetMarketOverview/.test(p)) return { marketOverview: { marketActivityDEven: D1, marketActivityHEven: 123000, marketStateTitle: 'بسته', marketActivityZTotTran: 9000, marketActivityQTotCap: 1e13, marketValue: 1e16 } };
  if (/GetIndexB1LastAll\/All\/1/.test(p)) return ix(['32097828799138957', '67130298613737946']); if (/GetIndexB1LastAll\/All\/2/.test(p)) return ix(['43685683301327984']);
  if (/GetIndexB1LastDay/.test(p)) return { indexB1: [{ dEven: D1, hEven: 90000, xDrNivJIdx004: 3099000 }, { dEven: D1, hEven: 100000, xDrNivJIdx004: 3100000 }] };
  if (/GetMarketWatch/.test(p)) return { marketwatch: rows.map(([ins, s, n, p0], i) => { const c = Math.round(p0 * 1.02); return { insCode: ins, lva: s, lvc: n, csv: '27 ', py: p0, pcl: c, pdv: c, pf: p0, pmx: c, pmn: p0, qtj: 1e6, qtc: 1e12 - i * 1e6, ztt: 500, pMax: Math.round(p0 * 1.05), pMin: Math.round(p0 * 0.95), ztd: 1e9, hEven: 122959, blDs: [{ n: 1, pmd: c, qmd: 10, pmo: c + 1, qmo: 5 }] }; }) };
  if (/GetClientTypeAll/.test(p)) return { clientTypeAllDto: rows.map(([ins]) => ({ insCode: ins, buy_CountI: 30, sell_CountI: 25, buy_I_Volume: 7e5, sell_I_Volume: 5e5, buy_CountN: 1, sell_CountN: 1, buy_N_Volume: 3e5, sell_N_Volume: 5e5 })) };
  if (/GetInstrumentOptionMarketWatch/.test(p)) return { instrumentOptMarketWatch: [] };
  return undefined;
}
function github(m, p, body) {
  asked.gh.push(m + ' ' + p); p = p.split('?')[0];
  if (m === 'GET' && /contents\/codes\.json$/.test(p)) return [200, { last: D0, codes: shares.map((r) => r[col('ins')]) }];
  if (m === 'GET' && /contents\/relay$/.test(p)) return [200, []];
  if (m === 'PUT') { put[decodeURIComponent(p.split('/contents/')[1])] = JSON.parse(body).content; return [201, {}]; }
  if (m === 'POST' && /dispatches$/.test(p)) return [204, null];
  return [404, {}];
}
function serve() {
  return new Promise((res) => {
    const s = http.createServer((q, r) => {
      const u = decodeURIComponent(q.url.split('?')[0]); let b = '';
      if (u.startsWith('/__tse')) { const x = tse(u); if (x === null) return q.destroy(); r.writeHead(x ? 200 : 404, { 'content-type': 'application/json' }); return r.end(JSON.stringify(x || {})); }
      if (u === '/__note') { q.on('data', (d) => { b += d; }); q.on('end', () => { notes.push(JSON.parse(b)); r.writeHead(204); r.end(); }); return; }
      if (u.startsWith('/__gh')) { q.on('data', (d) => { b += d; }); q.on('end', () => { const [c, x] = github(q.method, u.slice(5), b); r.writeHead(c, { 'content-type': 'application/json' }); r.end(x ? JSON.stringify(x) : ''); }); return; }
      if (u.endsWith('/market/data/dash.json') || u.endsWith('/market/data/all.json')) { r.writeHead(200, { 'content-type': 'application/json' }); return r.end(JSON.stringify(/dash/.test(u) ? dash : all)); }
      const f = path.join(ROOT, u.endsWith('/') ? u + 'index.html' : u); if (!f.startsWith(ROOT)) { r.writeHead(403); return r.end(); }
      fs.readFile(f, (e, d) => {
        if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
        // the worker's requests to TSETMC and GitHub go to the stand-ins (page routes do not cover a service worker)
        if (u.endsWith('/market/sw.js')) d = "{ const F = self.fetch.bind(self); self.fetch = (u, o) => F(typeof u === 'string' ? u.replace('https://cdn.tsetmc.com', '/__tse').replace('https://api.github.com', '/__gh') : u, o);"
          // what the worker asks the system to show, and whether this browser agreed (a headless one may have no notifications)
          + " const N = self.registration.showNotification.bind(self.registration); self.registration.showNotification = (t, k) => N(t, k).then(() => F('/__note', { method: 'POST', body: JSON.stringify([t, k.body, 'shown']) }), (e) => F('/__note', { method: 'POST', body: JSON.stringify([t, k.body, String(e)]) }).then(() => { throw e; })); }\n" + d;
        r.end(d);
      });
    });
    s.listen(0, '127.0.0.1', () => res(s));
  });
}

(async () => {
  const srv = await serve(), origin = 'http://127.0.0.1:' + srv.address().port, base = origin + '/market/index.html';
  const browser = await chromium.launch(); let bad = 0, n = 0;
  const check = (name, ok, why) => { n++; if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || why == null ? '' : ' · ' + String(why).slice(0, 400))); };
  const shot = async (page, f) => { if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, f) }).catch(() => {}); };
  const mk = async (o) => {
    const ctx = await browser.newContext(Object.assign({ viewport: { width: 390, height: 844 } }, o));
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (rt) => {
      const u = new URL(rt.request().url()), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (u.hostname !== 'cdn.tsetmc.com') return rt.abort(); const x = tse(u.pathname); if (x === null) return rt.abort('connectionfailed');
      return rt.fulfill({ status: x ? 200 : 404, contentType: 'application/json', headers: cors, body: JSON.stringify(x || {}) });
    });
    const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message.slice(0, 200))); return { ctx, page, errs };
  };
  const line = (page) => page.$eval('#livebar', (x) => x.textContent).catch(() => '');
  const has = (page, re, ms) => page.waitForFunction((s) => new RegExp(s).test((document.getElementById('livebar') || {}).textContent || ''), re, { timeout: ms || 25000 }).then(() => true, () => false);

  // 1. TSETMC answers: the session of this moment is on the page, with nothing pressed and no token
  {
    const { ctx, page, errs } = await mk({ serviceWorkers: 'block' });
    await page.goto(base, { waitUntil: 'load' });
    check('opening the page reads TSETMC and shows the new session', await has(page, 'به‌روز شد.*' + J1), await line(page)); await shot(page, 'live-open.png');
    const got = await page.evaluate(async (ins) => { const a = await window.MK.get('all.json'), d = await window.MK.get('dash.json'), r = a.r.find((x) => x[a.k.indexOf('ins')] === ins); return { p: r[a.k.indexOf('p')], c: r[a.k.indexOf('c')], date: d.asOf.date, up: d.breadth.up, idx: d.idx[0].val, dash: window.MK.dash().asOf.date }; }, first[col('ins')]);
    check('the price, the day change, the counts and the index are of that session', got.p === want && Math.abs(got.c - 0.02) < 0.01 && got.date === D1 && got.dash === D1 && got.up > 600 && got.idx === 3100000, JSON.stringify(got) + ' want ' + want);
    for (const h of ['#/watch', '#/map', '#/filters', '#/rank', '#/relay']) { await page.goto(base + h); await page.waitForTimeout(500); check('page ' + h + ' opens and keeps the line under the menu', (await page.$eval('main', (m) => m.children.length)) > 0 && /TSETMC/.test(await line(page)), await line(page)); }
    await shot(page, 'live-relay.png');
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); check('nothing is wider than the phone screen', over <= 1, over);
    check('GitHub is never asked without a token', asked.gh.length === 0, asked.gh.join()); check('no script error', !errs.length, errs.join(' | ')); await ctx.close();
  }
  // 2. TSETMC does not answer (VPN on): said plainly, with the date shown; «دوباره» reads again
  {
    down = true; const { ctx, page, errs } = await mk({ serviceWorkers: 'block' });
    await page.goto(base, { waitUntil: 'load' });
    check('a failed update is said, with the VPN hint and the date of the data shown', await has(page, 'به‌روزرسانی انجام نشد.*VPN.*' + J0fa), await line(page)); await shot(page, 'live-failed.png');
    check('the published page is still there', (await page.evaluate(() => window.MK.dash().asOf.date)) === D0);
    down = false; await page.click('#livebar [data-live="again"]'); check('«دوباره» reads again and brings the new session', await has(page, 'به‌روز شد.*' + J1), await line(page));
    check('no script error after a failure', !errs.length, errs.join(' | ')); await ctx.close();
  }
  // 2b. TSETMC does not answer, but the cloud has just read the session from BrsApi: no failure, no VPN hint; the source and its time are on the page
  {
    down = true; const was = dash.asOf; dash.asOf = Object.assign({}, was, { src: 'BrsApi', read: new Date(Date.now() - 5 * 6e4).toISOString() });
    const { ctx, page, errs } = await mk({ serviceWorkers: 'block' }); await page.goto(base, { waitUntil: 'load' });
    check('a fresh BrsApi page is not called a failure', await has(page, J0fa + '.*خودکار از BrsApi') && !/VPN|انجام نشد/.test(await line(page)), await line(page)); await shot(page, 'live-brsapi.png');
    const src = await page.evaluate(() => [document.getElementById('asof').textContent, document.getElementById('foot').textContent, document.documentElement.scrollWidth - document.documentElement.clientWidth]);
    check('the source is named beside the date and in the footer, within the phone screen', /BrsApi/.test(src[0]) && /خوانده شده، [۰-۹:]+/.test(src[1]) && src[2] <= 1, JSON.stringify(src)); check('no script error with BrsApi', !errs.length, errs.join(' | '));
    down = false; dash.asOf = was; await ctx.close();
  }
  // 3. a push with the page doing nothing: the service worker reads the session, sends it and starts the engine
  {
    const { ctx, page } = await mk({}); await ctx.grantPermissions(['notifications'], { origin });
    await page.goto(base, { waitUntil: 'load' }); await has(page, 'به‌روز شد');
    await page.evaluate(async (t) => { await window.AltisPhone.box.set('token', t); await window.AltisPhone.box.set('last', null); await window.AltisPhone.box.set('fundsAt', Date.now()); await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; }, 'github_pat_' + 'T'.repeat(40));
    const cdp = await ctx.newCDPSession(page); let id = null; cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => { for (const r of e.registrations) if (/\/market\//.test(r.scopeURL)) id = r.registrationId; });
    await cdp.send('ServiceWorker.enable'); for (let i = 0; i < 40 && !id; i++) await page.waitForTimeout(100);
    await page.goto(origin + '/market/manifest.webmanifest').catch(() => {}); await page.goto(origin + '/market/data/dash.json').catch(() => {});     // no Altis page is open now
    const before = Object.keys(put).length; await cdp.send('ServiceWorker.deliverPushMessage', { origin, registrationId: String(id), data: '' });
    for (let i = 0; i < 150 && !Object.keys(put).some((k) => /relayw-/.test(k)); i++) await page.waitForTimeout(100);
    const name = Object.keys(put).find((k) => /relay\/relayw-20261215-/.test(k)); check('the push alone puts the session on the relay branch', before === 0 && !!name, 'registration ' + id + ' put ' + Object.keys(put) + ' asked ' + asked.gh.join(' , '));
    if (name) { const B = JSON.parse(zlib.gunzipSync(Buffer.from(put[name], 'base64'))); check('the file holds the whole market of that session', B.session === D1 && B.kind === 'watch' && B.live.mw.marketwatch.length >= shares.length, JSON.stringify([B.session, B.kind])); }
    for (let i = 0; i < 50 && !asked.gh.some((x) => /market-engine\.yml\/dispatches/.test(x)); i++) await page.waitForTimeout(100);
    check('the cloud engine is started', asked.gh.some((x) => /market-engine\.yml\/dispatches/.test(x)), asked.gh.join());
    await page.goto(base, { waitUntil: 'load' }); await page.waitForTimeout(1500);
    const push = await page.evaluate(() => window.AltisPhone.box.get('push')); console.log('notification: ' + JSON.stringify(notes));
    check('exactly one notification is asked for, saying the data arrived', notes.length === 1 && /رسید/.test(notes[0][0]) && notes[0][1].includes(J1) && push && push.code === 'sent', JSON.stringify([notes, push])); await ctx.close();
  }
  await browser.close(); srv.close(); console.log(`${n - bad}/${n} checks passed`); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
