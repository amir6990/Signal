'use strict';
/* Data collector daemon: node main.js [config.json]. Runs without a browser; the app, dashboard and bot read http://127.0.0.1:<port>/api/* and live-latest.json. */
const fs = require('fs'), path = require('path');
const { open } = require('./store'), { Engine } = require('./engine'), { fetchJson } = require('./net'), server = require('./server'), backfill = require('./backfill');
function loadConfig(f) { const dir = path.dirname(path.resolve(f || path.join(__dirname, 'config.json'))), ex = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.example.json'), 'utf8')); let c = {}; try { c = JSON.parse(fs.readFileSync(f || path.join(__dirname, 'config.json'), 'utf8')); } catch (e) { /* defaults */ } c = Object.assign({}, ex, c); c.__dir = dir; ['dbFile', 'universeFrom', 'snapshotFile'].forEach(k => { if (c[k] && !path.isAbsolute(c[k])) c[k] = path.resolve(dir, c[k]); }); return c; }
function universeOf(file) { try { const C = JSON.parse(fs.readFileSync(file, 'utf8')).stores['hub.central.v1']; return Object.keys(C.by).filter(k => !/^o:/.test(k)); } catch (e) { return null; } }
function fallbackOpen(c) { const h = c.fallbackMarketHours; return ms => { const p = new Intl.DateTimeFormat('en-GB', { timeZone: h.tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(ms)), g = t => p.find(x => x.type === t).value, wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(g('weekday')), hm = g('hour') + ':' + g('minute'); return h.days.includes(wd) && hm >= h.from && hm <= h.to; }; }
function writeSnapshot(engine, file) { if (!file) return; const out = { at: Date.now(), by: {} }, M = engine.latest(); Object.keys(M).forEach(a => { const L = M[a]; out.by[a] = { px: L.px, ts: L.ts, status: engine.statusOf(L, engine.policy[require('./engine').policyOf(a)], Date.now()), source: L.source, basis: L.basis, bid: L.bid, ask: L.ask, quality: L.quality, conflict: !!L.conflict, day: L.day }; }); const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(out)); fs.renameSync(tmp, file); }
async function main() {
  const cfg = loadConfig(process.argv[2]), uni = universeOf(cfg.universeFrom), store = open(cfg.dbFile);
  const engine = new Engine({ store, fetchJson, enabled: cfg.enabled, universe: uni, fallbackOpen: fallbackOpen(cfg), log: console.log });
  const api = server.create(engine); const addr = await api.listen(cfg.port); console.log('Finance Hub data collector — http://127.0.0.1:' + addr.port + '/  (universe ' + (uni ? uni.length : 'open') + ' assets)');
  engine.start(); setInterval(() => { try { writeSnapshot(engine, cfg.snapshotFile); } catch (e) { console.error('snapshot', e.message); } }, cfg.snapshotEverySec * 1000);
  const bf = async () => { try { const r = await backfill.run(engine, cfg.backfill); if (r.fetched) console.log('backfill', JSON.stringify(r)); } catch (e) { console.error('backfill', e.message); } }; setTimeout(bf, 60000); setInterval(bf, 10 * 60000);
  process.on('SIGINT', () => { engine.stop(); api.close(); store.close(); process.exit(0); });
}
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { loadConfig, universeOf, writeSnapshot, fallbackOpen };
