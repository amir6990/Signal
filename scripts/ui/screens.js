/* Screenshots of the real hub pages, for a look review before a release (the "Midnight" redesign and later ones).
 * Serves hub/ over a local http server (so the pages load data/ as they do in the app), opens each view in Persian
 * and English at desktop width plus one phone width, and writes PNGs to the folder given (default: screens/).
 * Run: node scripts/ui/screens.js [outdir]     (Playwright + Chromium, as the browser tests) */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');

const HUB = path.resolve(__dirname, '../../hub'), OUT = path.resolve(process.argv[2] || 'screens');
const TY = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.csv': 'text/csv' };
const VIEWS = [
  ['overview', 'desk.html', 'area-overview'],
  ['action-desk', 'desk.html', 'trade-center'],
  ['opportunities', 'desk.html', 'area-opportunities'],
  ['markets', 'desk.html', 'area-markets'],
  ['valuation', 'valuation.html', 'dcf'],
  ['hub-home', 'index.html', 'home']
];

const server = http.createServer((q, r) => {
  const p = path.join(HUB, decodeURIComponent(q.url.split('?')[0].split('#')[0]));
  if (!p.startsWith(HUB) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TY[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r);
});

(async () => {
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const errs = [];
  for (const [lang, w, h, only] of [['fa', 1600, 1000], ['en', 1600, 1000], ['fa', 390, 844, ['overview', 'action-desk']]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w < 500 ? 2 : 1 });
    await ctx.addInitScript(l => { try { localStorage.setItem('hub.lang', JSON.stringify(l)); } catch (e) { /* ignore */ } }, lang);
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());          // no outside network: what the app shows offline
    const page = await ctx.newPage();
    page.on('pageerror', e => errs.push(lang + ' ' + page.url() + ': ' + e.message.slice(0, 160)));
    for (const [name, f, hash] of VIEWS) {
      if (only && !only.includes(name)) continue;
      await page.goto(base + f + '#' + hash, { waitUntil: 'load' });
      await page.waitForTimeout(3500);
      const file = path.join(OUT, `${name}-${lang}-${w}.png`);
      await page.screenshot({ path: file });
      const fonts = await page.evaluate(() => [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/"/g, '')));
      console.log('wrote', path.basename(file), 'fonts:', [...new Set(fonts)].join(', ') || 'none');
    }
    await ctx.close();
  }
  await browser.close(); server.close();
  if (errs.length) { console.log('page errors:\n' + errs.join('\n')); }
})().catch(e => { console.error(e); process.exit(1); });
