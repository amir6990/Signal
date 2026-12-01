/* hub-server — serves the Finance Models Hub as a phone app (PWA) AND forwards its market-data requests.
 *   Same origin for app and data, so the phone needs no settings and no CORS workaround.
 *   GET /                 → the app (index.html, manifest, service worker, icons from ./public)
 *   GET /proxy/health     → {"ok":true}
 *   GET /proxy?url=<URL>  → forwards a GET to an allow-listed host only (not an open proxy)
 * Node 18+, no dependencies.  Run:  node server.js   (PORT env var, default 3000)
 * Host it on a server inside Iran (e.g. a Liara Node app or any VPS) — TSETMC may refuse requests from abroad. */
'use strict';
const http = require('http'), https = require('https'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const PORT = +process.env.PORT || 3000, PUB = path.join(__dirname, 'public');
const ALLOW = new Set(['api.coingecko.com', 'api.nobitex.ir', 'www.okx.com', 'api.alternative.me', 'cdn.tsetmc.com', 'old.tsetmc.com', 'www.tsetmc.com', 'api.tgju.org', 'www.tgju.org', 'call.tgju.org', 'pages.stern.nyu.edu', 'api.worldbank.org', 'www.imf.org',
  'financialmodelingprep.com', 'www.alphavantage.co', 'codal.ir', 'search.codal.ir',
  'www.irna.ir', 'www.mehrnews.com', 'www.isna.ir', 'www.sena.ir', 'www.federalreserve.gov', 'www.ecb.europa.eu', 'donya-e-eqtesad.com', 'tejaratnews.com', 'call1.tgju.org', 'call2.tgju.org', 'call3.tgju.org', 'apiv2.nobitex.ir', 'api.wallex.ir', 'api.binance.com', 'api.bitpin.ir', 'api.kucoin.com', 'api-futures.kucoin.com', 'api.bitget.com', 'contract.mexc.com', 'api.gateio.ws', 'query1.finance.yahoo.com', 'query2.finance.yahoo.com', 'fred.stlouisfed.org', 'markets.newyorkfed.org', 'api.gold-api.com', 'news.google.com', 'www.bing.com', 'www.donya-e-eqtesad.com', 'www.boursenews.ir', 'www.tejaratnews.com', 'www.khabaronline.ir', 'www.eghtesadnews.com', // news feeds (same list as proxy/hub-proxy.py)
  ...(process.env.HUB_PROXY_EXTRA || '').split(',').map(s => s.trim()).filter(Boolean)]);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const cache = new Map(); // short cache so several phones / reloads do not hammer TSETMC
function send(res, code, body, type, extra) { res.writeHead(code, Object.assign({ 'content-type': type || 'text/plain; charset=utf-8', 'access-control-allow-origin': '*' }, extra || {})); res.end(body); }
function forward(target, res, depth) {
  let u; try { u = new URL(target); } catch (e) { return send(res, 400, 'bad url'); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return send(res, 400, 'bad scheme');
  if (!ALLOW.has(u.hostname)) return send(res, 403, 'host not allowed: ' + u.hostname);
  const hit = cache.get(u.href); if (hit && Date.now() - hit.t < 60e3) return send(res, 200, hit.b, hit.ty, { 'x-hub-cache': 'hit' });
  const lib = u.protocol === 'https:' ? https : http;
  const rq = lib.get(u, { headers: { 'user-agent': 'Mozilla/5.0 (FinanceHub)', accept: 'application/json, text/plain, */*', 'accept-encoding': 'gzip, deflate' }, timeout: 25e3 }, r => {
    if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && (depth || 0) < 3) { r.resume(); return forward(new URL(r.headers.location, u).href, res, (depth || 0) + 1); }
    const enc = r.headers['content-encoding'], st = enc === 'gzip' ? r.pipe(zlib.createGunzip()) : enc === 'deflate' ? r.pipe(zlib.createInflate()) : r, parts = [];
    st.on('data', c => parts.push(c)); st.on('error', e => send(res, 502, 'upstream decode: ' + e.message));
    st.on('end', () => { const b = Buffer.concat(parts), ty = r.headers['content-type'] || 'application/octet-stream'; if (r.statusCode === 200) cache.set(u.href, { t: Date.now(), b, ty }); if (cache.size > 2000) cache.clear(); send(res, r.statusCode, b, ty); });
  });
  rq.on('timeout', () => rq.destroy(new Error('timeout'))); rq.on('error', e => { if (!res.headersSent) send(res, 502, 'upstream: ' + e.message); });
}
module.exports = { ALLOW };
if (require.main === module) http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') return send(res, 204, '', null, { 'access-control-allow-methods': 'GET, OPTIONS', 'access-control-allow-headers': '*' });
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'GET only');
  if (u.pathname === '/proxy/health') return send(res, 200, JSON.stringify({ ok: true, proxy: 'hub-server', version: '1.0' }), 'application/json', { 'cache-control': 'no-store' });
  if (u.pathname === '/proxy') return forward(u.searchParams.get('url') || '', res);
  let f = path.normalize(path.join(PUB, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname)));
  if (!f.startsWith(PUB)) return send(res, 403, 'forbidden');
  fs.readFile(f, (err, b) => {
    if (err) return send(res, 404, 'not found');
    const ext = path.extname(f), noCache = ext === '.html' || f.endsWith('sw.js') || ext === '.webmanifest';
    const gz = /gzip/.test(req.headers['accept-encoding'] || '') && (ext === '.html' || ext === '.js');
    res.writeHead(200, Object.assign({ 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': noCache ? 'no-cache' : 'public, max-age=86400' }, gz ? { 'content-encoding': 'gzip' } : {}));
    res.end(gz ? zlib.gzipSync(b) : b);
  });
}).listen(PORT, () => console.log('Finance Hub: http://localhost:' + PORT + '  (proxy at /proxy?url=)'));
