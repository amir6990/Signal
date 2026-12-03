// Cloud engine (GitHub Actions): runs the app's own full update + central/AMMIM engine in headless Chromium, then writes the small
// data sets (central, tse, tgju, news, modellab, ammim, research) into hub/data — same layout the PC's datasync.publish produces.
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(process.argv[2] || 'hub'), OUT = path.join(ROOT, 'data'), PAGE = process.env.ENGINE_PAGE || 'trading.html';
const MAXMIN = +(process.env.ENGINE_MAX_MIN || 25), DRY = process.env.ENGINE_DRY === '1';
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', T[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r); });
await new Promise(ok => srv.listen(0, '127.0.0.1', ok)); const base = `http://127.0.0.1:${srv.address().port}/`;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const b = await chromium.launch({ args: ['--disable-web-security', '--disable-features=IsolateOrigins,site-per-process,PrivateNetworkAccessChecks', '--js-flags=--max-old-space-size=3072'] });
const ctx = await b.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 800 } });
const pg = await ctx.newPage(); pg.on('pageerror', e => log('pageerror', String(e.message).slice(0, 160))); pg.on('crash', () => log('PAGE CRASH'));
await pg.addInitScript(() => { try { localStorage.setItem('hub.lang', 'fa'); } catch (e) {} });
await pg.goto(base + PAGE, { waitUntil: 'load', timeout: 60000 });
await pg.waitForFunction(() => window.Hub && Hub.updateAll && Hub.dataSync && Hub.util && Hub.util.store, null, { timeout: 60000 });
await pg.evaluate(async b => { Hub.dataSync.setCfg({ site: b, auto: false }); if (Hub.util.store.ready) await Hub.util.store.ready(); }, base);
log('page ready', PAGE);
// 1 · restore the last published snapshot (stocks base + tail, central, learn …) into the page's stores
const pulled = await pg.evaluate(async () => { try { const r = await Hub.dataSync.pull(true); return { updated: r.updated, errors: r.errors }; } catch (e) { return { err: String(e.message || e) }; } });
log('pull', JSON.stringify(pulled).slice(0, 400));
// 2 · full update (live fetch of every source from the runner) + engine
const done = await pg.evaluate(max => new Promise(res => { const t0 = Date.now(); let fin = false; const end = (why) => { if (fin) return; fin = true; res({ why, ms: Date.now() - t0 }); };
  const ok = Hub.updateAll(null, { auto: true }, () => end('done')); if (ok === false) return end('busy');
  setTimeout(() => end('timeout'), max * 60000); }), MAXMIN);
log('updateAll', JSON.stringify(done));
const eng = await pg.evaluate(async () => { try { const TU = Hub.tradeUI; const R = TU && TU.engineNow ? await TU.engineNow(true) : null; return { ok: !!(R && R.X), sample: !!(R && R.X && R.X.sample) }; } catch (e) { return { err: String(e.message || e) }; } });
log('engine', JSON.stringify(eng));
// AMMIM: re-score the frozen forecasts on the fresh prices (what the app's background window does after a full update), then the central verdict again
const am = await pg.evaluate(async () => { try { const AV = Hub.ammimlive; if (!AV || !AV.rescore) return { skip: true }; const r = await Promise.race([AV.rescore({}), new Promise(res => setTimeout(() => res('timeout'), 8 * 60000))]); const TU = Hub.tradeUI; if (TU && TU.engineNow) await TU.engineNow(true); const N = AV.nowRO(); return { ok: !!N, at: N && N.at, n: N ? Object.keys(N.by).length : 0, r: r === 'timeout' ? 'timeout' : 'done' }; } catch (e) { return { err: String(e.message || e) }; } });
log('ammim', JSON.stringify(am));
// 3 · export the small sets exactly like datasync.build()
const files = await pg.evaluate(() => { const D = Hub.dataSync, S = Hub.util.store, out = [];
  const live = x => !!x && (x.meta ? (x.meta.asOfTs || x.meta.live !== false) : (x.versions || x.items ? (x.versions || x.items).length > 0 : true));
  const pubC = C => { const by = {}; Object.keys(C.by || {}).forEach(k => { const r = Object.assign({}, C.by[k]); delete r.held; if (r.tier === 'pos') r.tier = 'none'; by[k] = r; }); return { at: C.at, upd: C.upd, by }; };
  const rd = v => typeof v === 'number' && isFinite(v) && v % 1 ? +v.toPrecision(7) : v;
  Object.keys(D.FILES).forEach(name => { const st = {}; D.FILES[name].forEach(k => { const v = S.get(k, null); if (k === 'hub.central.v1') { if (v && v.by) st[k] = pubC(v); return; } if (live(v)) st[k] = v; });
    if (Object.keys(st).length) out.push({ name, content: JSON.stringify({ version: 1, publishedAt: new Date().toISOString(), by: 'cloud', stores: st }, (k, v) => rd(v)) }); });
  return out; });
log('files', files.map(f => f.name + ':' + Math.round(f.content.length / 1024) + 'KB').join(' '));
if (!DRY) for (const f of files) {
  if (f.name === 'central') { const c = JSON.parse(f.content).stores['hub.central.v1']; if (!c || !c.by || !Object.keys(c.by).length) { log('skip central: empty'); continue; } }
  fs.writeFileSync(path.join(OUT, f.name + '.json'), f.content);
}
if (!DRY) fs.writeFileSync(path.join(OUT, 'cloud-engine.json'), JSON.stringify({ at: new Date().toISOString(), update: done, engine: eng, ammim: am, pulled: pulled.updated || null, files: files.map(f => f.name) }, null, 1));
await b.close(); srv.close(); log('finished');
