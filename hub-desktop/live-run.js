'use strict';
/* Runs inside Electron's utility process (plain Node): the data collector of the app. Started and restarted by main.js. */
const path = require('path'), fs = require('fs'), D = path.join(__dirname, 'live');
const { open } = require(D + '/store'), { Engine } = require(D + '/engine'), { fetchJson } = require(D + '/net'), server = require(D + '/server'), backfill = require(D + '/backfill'), { fallbackOpen } = require(D + '/main');
(async () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(D, 'config.example.json'), 'utf8')); let uni = null; try { uni = JSON.parse(fs.readFileSync(path.join(D, 'universe.json'), 'utf8')); } catch (e) { /* open universe */ }
  const store = open(process.env.HUB_LIVE_DB), engine = new Engine({ store, fetchJson, enabled: cfg.enabled, universe: uni, fallbackOpen: fallbackOpen(cfg), log: console.log });
  const api = server.create(engine); let a; try { a = await api.listen(+process.env.HUB_LIVE_PORT || cfg.port); } catch (e) { console.log('collector already running on this port: ' + e.message); process.exit(0); }
  console.log('collector on http://127.0.0.1:' + a.port + ' universe ' + (uni ? uni.length : 'open')); engine.start();
  const bf = async () => { try { const r = await backfill.run(engine, cfg.backfill); if (r.fetched) console.log('backfill', JSON.stringify(r)); } catch (e) { console.error('backfill', e.message); } }; setTimeout(bf, 60000); setInterval(bf, 10 * 60000);
  process.on('SIGTERM', () => { try { engine.stop(); api.close(); store.close(); } catch (e) { /* exit anyway */ } process.exit(0); });
})().catch(e => { console.error('collector failed:', e && e.message || e); process.exit(1); });
