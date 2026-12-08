// copies the built hub (mobile/public, without the phone service worker and published data) and the proxy allow-list into the app
const fs = require('fs'), path = require('path');
const SRC = process.env.HUB_PUBLIC || '/home/claude/hub/mobile/public', DST = path.join(__dirname, 'public');
fs.rmSync(DST, { recursive: true, force: true }); fs.cpSync(SRC, DST, { recursive: true, filter: s => { const r = path.relative(SRC, s); return !(r === 'data' || r.startsWith('data' + path.sep)); } });
const { ALLOW, POST = [] } = require(process.env.HUB_SERVER || (fs.existsSync('/home/claude/hub/mobile/server.js') ? '/home/claude/hub/mobile/server.js' : path.join(__dirname, 'server.js')));
fs.writeFileSync(path.join(__dirname, 'allow.js'), '// generated from mobile/server.js — the same hosts the PC server forwards to (POST: exact URLs only)\nmodule.exports = { ALLOW: new Set(' + JSON.stringify([...ALLOW]) + '), POST: ' + JSON.stringify(POST) + ' };\n');
// the live-data collector (hub-live) runs inside the app, so live prices flow whenever the app is open — no separate program to start
const LIVE = path.join(__dirname, 'live'), LSRC = process.env.HUB_LIVE_SRC || path.join(__dirname, '..', 'hub-live');
fs.rmSync(LIVE, { recursive: true, force: true }); fs.mkdirSync(LIVE, { recursive: true });
['engine.js', 'net.js', 'sources.js', 'store.js', 'server.js', 'backfill.js', 'monitor.html', 'main.js', 'config.example.json'].forEach(f => fs.copyFileSync(path.join(LSRC, f), path.join(LIVE, f)));
try { const C = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'hub', 'data', 'central.json'), 'utf8')).stores['hub.central.v1']; const uni = Object.keys(C.by).filter(k => !/^o:/.test(k)); fs.writeFileSync(path.join(LIVE, 'universe.json'), JSON.stringify(uni)); console.log('live universe', uni.length); } catch (e) { console.log('live universe: open (no central.json)'); }
const pkg = require('./package.json'); console.log('public copied:', fs.readdirSync(DST).length, 'entries; allow-list', ALLOW.size, 'hosts; version', pkg.version);
