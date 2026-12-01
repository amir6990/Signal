// copies the built hub (mobile/public, without the phone service worker and published data) and the proxy allow-list into the app
const fs = require('fs'), path = require('path');
const SRC = process.env.HUB_PUBLIC || '/home/claude/hub/mobile/public', DST = path.join(__dirname, 'public');
fs.rmSync(DST, { recursive: true, force: true }); fs.cpSync(SRC, DST, { recursive: true, filter: s => { const r = path.relative(SRC, s); return !(r === 'data' || r.startsWith('data' + path.sep)); } });
const { ALLOW } = require(process.env.HUB_SERVER || '/home/claude/hub/mobile/server.js');
fs.writeFileSync(path.join(__dirname, 'allow.js'), '// generated from mobile/server.js — the same hosts the PC server forwards to\nmodule.exports = { ALLOW: new Set(' + JSON.stringify([...ALLOW]) + ') };\n');
const pkg = require('./package.json'); console.log('public copied:', fs.readdirSync(DST).length, 'entries; allow-list', ALLOW.size, 'hosts; version', pkg.version);
