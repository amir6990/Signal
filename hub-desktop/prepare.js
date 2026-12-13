// copies the built hub (mobile/public, without the phone service worker and published data) and the proxy allow-list into the app
const fs = require('fs');
const path = require('path');

const SRC = process.env.HUB_PUBLIC || '/home/claude/hub/mobile/public';
const DST = path.join(__dirname, 'public');

// Remove destination completely
fs.rmSync(DST, { recursive: true, force: true });

// Filter function: exclude unnecessary files for desktop
// CI passes HUB_PUBLIC="$GITHUB_WORKSPACE/hub" which is the root hub folder containing app.html, js/, css/, etc.
const shouldCopy = (srcPath) => {
  const rel = path.relative(SRC, srcPath);

  // Exclude data folder (published data - not needed in desktop)
  if (rel === 'data' || rel.startsWith('data' + path.sep)) return false;

  // Exclude PWA-specific files (desktop uses hub:// protocol, no SW needed)
  if (rel === 'sw.js') return false;
  if (rel.startsWith('workbox-')) return false;

  // Exclude PWA manifests (desktop has its own installer icons)
  if (rel === 'manifest.webmanifest' || rel === 'manifest.json') return false;
  if (rel.startsWith('manifest-') && rel.endsWith('.webmanifest')) return false;

  // Exclude source maps (debug only)
  if (rel.endsWith('.map')) return false;

  // Exclude test/debug files
  if (rel.includes('test') || rel.includes('spec') || rel.includes('cypress')) return false;
  if (rel.endsWith('.test.js') || rel.endsWith('.spec.js')) return false;

  // Exclude documentation
  if (rel.endsWith('.md') || rel.endsWith('.txt')) return false;

  // Exclude large unused assets
  if (rel.startsWith('assets' + path.sep) && (rel.includes('video') || rel.includes('audio'))) return false;

  // Exclude icon files (desktop uses build/icon.ico)
  if (rel.startsWith('icon') && (rel.endsWith('.png') || rel.endsWith('.ico'))) return false;

  return true;
};

fs.cpSync(SRC, DST, { recursive: true, filter: shouldCopy });

// Copy allow-list from server.js (same hosts the PC server forwards to)
const serverPath = process.env.HUB_SERVER || (fs.existsSync('/home/claude/hub/mobile/server.js')
  ? '/home/claude/hub/mobile/server.js'
  : path.join(__dirname, 'server.js'));

const { ALLOW, POST = [] } = require(serverPath);
fs.writeFileSync(path.join(__dirname, 'allow.js'),
  '// generated from mobile/server.js — the same hosts the PC server forwards to (POST: exact URLs only)\n' +
  'module.exports = { ALLOW: new Set(' + JSON.stringify([...ALLOW]) + '), POST: ' + JSON.stringify(POST) + ' };\n');

// Copy live data collector (hub-live) into app
const LIVE = path.join(__dirname, 'live');
const LSRC = process.env.HUB_LIVE_SRC || path.join(__dirname, '..', 'hub-live');

fs.rmSync(LIVE, { recursive: true, force: true });
fs.mkdirSync(LIVE, { recursive: true });

const liveFiles = [
  'engine.js', 'net.js', 'sources.js', 'store.js', 'server.js',
  'backfill.js', 'monitor.html', 'main.js', 'config.example.json'
];

for (const f of liveFiles) {
  const src = path.join(LSRC, f);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(LIVE, f));
  } else {
    console.warn('[prepare] live file not found:', src);
  }
}

// Extract universe from central.json (if available)
try {
  const C = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'hub', 'data', 'central.json'), 'utf8'))
    .stores['hub.central.v1'];
  const uni = Object.keys(C.by).filter(k => !/^o:/.test(k));
  fs.writeFileSync(path.join(LIVE, 'universe.json'), JSON.stringify(uni));
  console.log('live universe:', uni.length);
} catch (e) {
  console.log('live universe: open (no central.json)');
}

const pkg = require('./package.json');
console.log('public copied:', fs.readdirSync(DST).length, 'entries; allow-list', ALLOW.size, 'hosts; version', pkg.version);
