// Cloud engine (GitHub Actions): runs the app's own full update + central/AMMIM engine in headless Chromium, then writes the small
// data sets (central, tse, tgju, news, modellab, ammim, research) into hub/data — same layout the PC's datasync.publish produces.
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { readBase, tailLength, baseSafe, baseDue } from './stockbase.mjs';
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
const STK = () => pg.evaluate(() => { const S = Hub.util.store.get('hub.sigstocks.v1', null), D = S && S.data || {}, ds = []; let n = 0;
  Object.keys(D).forEach(k => { const v = D[k]; if (k[0] === '_' || !v || !v.px) return; const px = v.px, last = px && px.__p === 1 ? px.r[px.r.length - 1] && px.r[px.r.length - 1][px.k.indexOf('date')] : px[px.length - 1] && (px[px.length - 1].date || px[px.length - 1][0]); if (typeof last === 'number') { ds.push(last); n++; } });
  const max = ds.reduce((m, d) => d > m ? d : m, 0); return { n, max, atMax: ds.filter(d => d === max).length, within5: ds.filter(d => d >= max - 5).length }; });
const stkBefore = await STK(); log('stocks before', JSON.stringify(stkBefore));
// 2 · full update (live fetch of every source from the runner) + engine
const done = await pg.evaluate(max => new Promise(res => { const t0 = Date.now(); let fin = false; const end = (why) => { if (fin) return; fin = true; res({ why, ms: Date.now() - t0 }); };
  const ok = Hub.updateAll(null, { auto: true }, () => end('done')); if (ok === false) return end('busy');
  setTimeout(() => end('timeout'), max * 60000); }), MAXMIN);
log('updateAll', JSON.stringify(done));
const updrun = await pg.evaluate(() => { try { const R = Hub.util.store.get('hub.updrun.v1', null) || {}, L = Hub.util.store.get('hub.sigstocks.v1', null) || {}; return { st: R.st || null, calcOk: R.calcOk, asOf: L.meta && L.meta.asOf, depth: L.meta && L.meta.depth, session: L.meta && L.meta.session, lite: !!(Hub.util.lite && Hub.util.lite()), logs: (Hub.smartRefresh && Hub.smartRefresh.state ? 1 : 0) }; } catch (e) { return { err: String(e.message || e) }; } });
log('updrun', JSON.stringify(updrun).slice(0, 1500));
// per-source fetch failures: the reason text (cloud logs were silent about WHY a source failed)
try { const fl = await pg.evaluate(() => { const L = Hub.util.store.get('hub.feedlog.v1', null) || {}, o = {}; Object.keys(L).forEach(k => { if (L[k] && L[k].ok === false) o[k] = String(L[k].msg || '').slice(0, 300); }); return o; }); log('fetch failures', JSON.stringify(fl).slice(0, 1500)); } catch (e) { log('fetchlog n/a'); }
/* partial failures: a feed that «updated» can still have lost a whole stage (e.g. the TSETMC market-watch session), which
   keeps the old prices silently; print every feed's message and failure count, and the latest logged errors, so a run log shows why */
try { const fp = await pg.evaluate(() => { const L = Hub.util.store.get('hub.feedlog.v1', null) || {}, o = {}; Object.keys(L).forEach(k => { const x = L[k] || {}; if (x.msg || x.fail) o[k] = { ok: x.ok, fail: x.fail || 0, msg: String(x.msg || '').slice(0, 600) }; }); return o; }); log('feed messages', JSON.stringify(fp).slice(0, 4000)); } catch (e) { log('feed messages n/a'); }
try { const sp = await pg.evaluate(() => Hub.data.tse && Hub.data.tse.session ? Promise.race([Hub.data.tse.session(true).then(x => ({ ok: true, date: x && x.date, time: x && x.time, rows: x && x.rows ? x.rows.length : undefined }), e => ({ ok: false, err: String(e && e.message || e).slice(0, 600) })), new Promise(r => setTimeout(() => r({ ok: false, err: 'probe timeout 90s' }), 90000))]) : { ok: false, err: 'no tse.session' }); log('market-watch probe', JSON.stringify(sp)); } catch (e) { log('market-watch probe n/a', String(e.message || e).slice(0, 300)); }
try { const el = await pg.evaluate(() => (Hub.util.errors && Hub.util.errors.list ? Hub.util.errors.list() : []).slice(-15).map(x => ({ at: new Date(x.at).toISOString(), src: x.src, msg: x.msg }))); log('logged errors', JSON.stringify(el).slice(0, 4000)); } catch (e) { log('logged errors n/a'); }
const stkAfter = await STK(); log('stocks after', JSON.stringify(stkAfter));
const eng = await pg.evaluate(async () => { try { const TU = Hub.tradeUI; const R = TU && TU.engineNow ? await TU.engineNow(true) : null; return { ok: !!(R && R.X), sample: !!(R && R.X && R.X.sample) }; } catch (e) { return { err: String(e.message || e) }; } });
log('engine', JSON.stringify(eng));
// AMMIM: re-score the frozen forecasts on the fresh prices (what the app's background window does after a full update), then the central verdict again
const am = await pg.evaluate(async () => { try { const AV = Hub.ammimlive; if (!AV || !AV.rescore) return { skip: true }; const r = await Promise.race([AV.rescore({}), new Promise(res => setTimeout(() => res('timeout'), 8 * 60000))]); const TU = Hub.tradeUI; if (TU && TU.engineNow) await TU.engineNow(true); const N = AV.nowRO(); return { ok: !!N, at: N && N.at, n: N ? Object.keys(N.by).length : 0, r: r === 'timeout' ? 'timeout' : 'done' }; } catch (e) { return { err: String(e.message || e) }; } });
log('ammim', JSON.stringify(am));
// 2b · validation report (read-only measurement, no rule changes): per market × horizon, every strategy's sample, hit rate, payoff,
// out-of-sample result, doubled-cost result, drawdown and walk-forward blocks, plus the per-asset gate counts — the evidence for
// decisions on history length, sector pooling and a shorter horizon. Written to hub/data/val-report.json.
const vr = await pg.evaluate(() => { try {
  const S0 = Hub.util.store.get('hub.tradingEngine.v1', null) || {}; let db = null;
  const seek = (o, d) => { if (db || !o || typeof o !== 'object' || d > 4) return; if (o.strat && o.pools && o.split) { db = o; return; } Object.keys(o).forEach(k => seek(o[k], d + 1)); };
  seek(S0, 0); if (!db) return { none: true, keys: Object.keys(S0).slice(0, 20) };
  const r2 = v => typeof v === 'number' && isFinite(v) ? Math.round(v * 1000) / 1000 : v;
  const pick = (r, ks) => { const o = {}; ks.forEach(k => { if (r[k] !== undefined) o[k] = r[k] && typeof r[k] === 'object' && !Array.isArray(r[k]) ? JSON.parse(JSON.stringify(r[k], (q, v) => r2(v))) : r2(r[k]); }); return o; };
  const strat = {}; Object.keys(db.strat || {}).forEach(key => { const o = db.strat[key], rows = {};
    Object.keys(o.rows || {}).forEach(k => { rows[k] = pick(o.rows[k], ['n', 'hit', 'avgR', 'avgW', 'avgL', 'payoff', 'pf', 'mdd', 'mddP', 'c2', 'days', 'turnover', 'years', 'folds', 'oos', 'is', 'byRg', 'recent', 'decay', 'ok', 'fails', 'sens']); });
    const A = o.assets || {}, ak = Object.keys(A), cnt = { assets: ak.length, ok: 0, nLt5: 0, n5to9: 0, n10to19: 0, n20p: 0, oosOk: 0, bhFail: 0 };
    ak.forEach(a => { const x = A[a]; if (x.ok) cnt.ok++; const n = x.n || 0; if (n < 5) cnt.nLt5++; else if (n < 10) cnt.n5to9++; else if (n < 20) cnt.n10to19++; else cnt.n20p++; if ((x.on || 0) >= 8) cnt.oosOk++; if (/BH/.test(x.f || '')) cnt.bhFail++; });
    strat[key] = { sel: o.sel, why: o.why, data: o.data, rows, assetGate: cnt }; });
  const pools = {}; Object.keys(db.pools || {}).forEach(k => { pools[k] = JSON.parse(JSON.stringify(db.pools[k], (q, v) => r2(v))); });
  return { at: db.at, asOf: db.asOf, from: db.from, split: db.split, eng: db.eng, ver: db.ver, lite: db.lite, nAssets: db.nAssets, nTrades: db.nTrades, cost: db.cost, minConf: db.minConf, strat, pools };
} catch (e) { return { err: String(e.message || e) }; } });
log('val-report', JSON.stringify(vr).slice(0, 600));
if (!DRY && vr && vr.strat) fs.writeFileSync(path.join(OUT, 'val-report.json'), JSON.stringify(vr, null, 1));
// 2c · trade-level research file (not committed; uploaded as a run artifact): every back-test trade of every rule strategy and the
// ensemble with its asset, date, result in R and round-trip cost, so history length, sector pooling and a shorter horizon can be
// measured offline from the engine's own trades.
const RO = process.env.RESEARCH_OUT || '';
if (RO) { try {
  const dump = await pg.evaluate(() => { const TU = Hub.tradeUI, BT = TU && TU._bt ? TU._bt() : null; if (!BT || !BT.strat) return { none: true };
    const U = Hub.tradeEngine.universe ? Hub.tradeEngine.universe(Hub.tradeEngine.defaults()) : null, meta = {};
    ((U && U.assets) || []).forEach(a => { meta[a.sym] = [a.cls, a.sector || '', a.cs || '', a.rows ? a.rows.length : 0, a.rows && a.rows.length ? a.rows[0].date || a.rows[0][0] : 0]; });
    const syms = [], ix = {}, id = s => (ix[s] != null ? ix[s] : (ix[s] = syms.push(s) - 1)), T = [];
    Object.keys(BT.strat).forEach(key => { Object.keys(BT.strat[key]).forEach(k => { (BT.strat[key][k] || []).forEach(x => { T.push([key, k, id(x.asset), x.d, Math.round(x.r * 1e4) / 1e4, Math.round((x.cr || 0) * 1e4) / 1e4, x.days, x.exit || '', x.rg || '', x.hk || '']); }); }); });
    // today's gate per asset and horizon: which checks failed, the plan levels and the strategy that fired — to preview, without changing
    // anything, which assets a different asset-level rule would let through
    const G = []; try { const M = TU._memo ? TU._memo() : null, X = M && M.R ? (M.R.X || M.R) : null, K = X && X.decide ? X.decide().desk : null;
      ((K && K.items) || []).forEach(x => { const hz = x.hzs || {}; ['s', 'm', 'l'].forEach(h => { const g = hz[h]; if (!g) return; const lv = g.lv || {};
        G.push([x.key, x.sym, x.cls, h, g.view || '', g.code || '', (g.chk || []).filter(q => !q.ok).map(q => q.c).join(','), g.k || '', lv.entry || null, Number.isFinite(lv.stop) ? lv.stop : null, lv.tp || null,
          Number.isFinite(g.rrNow) ? Math.round(g.rrNow * 100) / 100 : null, g.fired || '', x.last != null ? x.last : null, x.date || null, x.name || '']); }); }); } catch (e) { G.push(['error', String(e.message || e).slice(0, 200)]); }
    return { split: BT.split, syms, meta: syms.map(s => meta[s] || null), cols: ['key', 'strat', 'asset', 'd', 'r', 'cr', 'days', 'exit', 'rg', 'hk'], T,
      gcols: ['key', 'sym', 'cls', 'h', 'view', 'code', 'failed', 'strat', 'entry', 'stop', 'tp', 'rrNow', 'fired', 'last', 'date', 'name'], G }; });
  fs.mkdirSync(RO, { recursive: true }); fs.writeFileSync(path.join(RO, 'bt-trades.json'), JSON.stringify(dump));
  log('research trades', dump.none ? 'none' : dump.T.length + ' trades, ' + dump.syms.length + ' assets');
} catch (e) { log('research trades n/a', String(e.message || e).slice(0, 300)); } }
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
// 4 · stock history tail (last 40 sessions) — published ONLY when this run advanced the last session date, so a failed fetch can never overwrite good data with old data
let stockPub = { published: false, why: 'not-advanced' };
if (stkAfter.max > stkBefore.max && stkAfter.atMax >= 0.5 * stkAfter.n && !DRY) {
  // the base pointer comes from the base files on disk (scripts/cloud/stockbase.mjs), not from the previous stocks.json (it went stale on 2026-12-01)
  let bi = readBase(OUT), baseRepub = { done: false, why: 'not-due' };
  /* weekly base republish from the cloud (Amir 2026-12-08, after the backup branch backup/stocks-base-2026-12-01): only when this run advanced
     the stocks, the base is a week old, and the new base loses no symbol and no row of the old one (baseSafe) — otherwise the old base stays */
  if (bi && (baseDue(bi) || !bi.consistent)) {
    const nb = await pg.evaluate(() => { const F = Hub.dataSync._buildStocks(0), D = (Hub.util.store.get('hub.sigstocks.v1', null) || {}).data || {}, rows = {};
      Object.keys(D).forEach(k => { const px = D[k] && D[k].px; if (k[0] !== '_' && px) rows[k] = px.__p === 1 ? px.r.length : px.length; }); return { F, rows }; });
    const chk = baseSafe(bi.rows, nb.rows);
    if (nb.F && nb.F.length && chk.ok) { nb.F.forEach(f => fs.writeFileSync(path.join(OUT, f.name + '.json'), f.content.replace('"by":"pc"', '"by":"cloud"'))); const nbi = readBase(OUT);
      baseRepub = nbi ? { done: true, shards: nbi.shards, last: nbi.last, was: { publishedAt: bi.publishedAt, shards: bi.shards, last: bi.last, mixed: bi.mixed } } : { done: false, why: 'unreadable-after-write' }; if (nbi) bi = nbi; }
    else baseRepub = { done: false, why: !chk.ok ? 'would-lose-history' : 'empty', lost: chk.lost.slice(0, 20), shorter: chk.shorter.slice(0, 20) };
  }
  log('stocks base', JSON.stringify(baseRepub).slice(0, 600));
  const baseInfo = bi ? { publishedAt: bi.publishedAt, shards: bi.shards, last: bi.last } : null;
  // tail length: every session after the base's last one, so base + tail never leaves a gap on a new device
  const dates = baseInfo ? await pg.evaluate(() => { const D = (Hub.util.store.get('hub.sigstocks.v1', null) || {}).data || {}, s = {};
    Object.keys(D).forEach(k => { const px = D[k] && D[k].px; if (k[0] === '_' || !px) return; const i = px.__p === 1 ? px.k.indexOf('date') : -1, R = px.__p === 1 ? px.r : px;
      for (let j = Math.max(0, R.length - 300); j < R.length; j++) { const r = R[j], d = i >= 0 ? r[i] : r && (r.date || r[0]); if (typeof d === 'number') s[d] = 1; } }); return Object.keys(s).map(Number); }) : [];
  const tl = baseInfo ? tailLength(dates, baseInfo.last) : { tail: 40 };
  const sf = baseInfo ? await pg.evaluate(a => Hub.dataSync._buildStocks(a[0], a[1]), [tl.tail, baseInfo]) : null;
  if (sf && sf.length && baseInfo) { sf.forEach(f => fs.writeFileSync(path.join(OUT, f.name + '.json'), f.content.replace('"by":"pc"', '"by":"cloud"'))); stockPub = { published: true, shards: sf.length, last: stkAfter.max, tail: tl.tail, sinceBase: tl.after, base: baseInfo, baseStale: !!tl.stale, baseRepub }; }
  else stockPub = { published: false, why: !baseInfo ? 'no-consistent-base' : 'empty', baseRepub };
}
log('stocks tail', JSON.stringify(stockPub));
if (!DRY) fs.writeFileSync(path.join(OUT, 'cloud-engine.json'), JSON.stringify({ at: new Date().toISOString(), update: done, engine: eng, ammim: am, pulled: pulled.updated || null, stocks: { before: stkBefore, after: stkAfter, tail: stockPub }, files: files.map(f => f.name) }, null, 1));
await b.close(); srv.close(); log('finished');
