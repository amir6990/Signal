'use strict';
const path = require('path');
process.argv[2] = path.join(__dirname, 'cloud-config.json');
process.argv[2] = path.join(__dirname, 'cloud-config.json');
const { loadConfig, universeOf, writeSnapshot, fallbackOpen } = require('./main');
const { open } = require('./store'), { Engine } = require('./engine'), { fetchJson } = require('./net'), server = require('./server');
(async () => { const cfg = loadConfig(process.argv[2]), uni = universeOf(cfg.universeFrom), store = open(cfg.dbFile);
  const engine = new Engine({ store, fetchJson, enabled: cfg.enabled, universe: uni, fallbackOpen: fallbackOpen(cfg), log: console.log });
  const api = server.create(engine); const a = await api.listen(cfg.port); console.log('cloud collector on', a.port, 'universe', uni ? uni.length : 'open'); engine.start(); })().catch(e => { console.error(e); process.exit(1); });
