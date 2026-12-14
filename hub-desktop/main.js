/* Finance Hub — Windows desktop application (directive 36).
 * One origin (hub://app) serves the hub's files and its data proxy from inside the application: no local server, no port, no browser.
 * Two windows share that origin and its IndexedDB:
 *   - the main window draws the pages (single shell app.html: moving between sections never reloads the page);
 *   - a hidden background window (app.html?role=engine) runs the full data update, the central engine and the AMMIM rescoring when the
 *     main window asks, then closes itself after 60 s of nothing to do. The main window never freezes on those jobs. */
'use strict';

const { app, BrowserWindow, protocol, net, ipcMain, shell, Menu, dialog, utilityProcess, Tray, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

const PUB = path.join(__dirname, 'public');
const { ALLOW, POST = [] } = require('./allow.js');
const postOK = (t) => {
  let u;
  try { u = new URL(t); } catch (e) { return false; }
  return u.protocol === 'https:' && !u.search && !u.hash && !u.username && POST.includes(u.origin + u.pathname);
};

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.mjs': 'text/javascript; charset=utf-8'
};

protocol.registerSchemesAsPrivileged([{
  scheme: 'hub',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true }
}]);

if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null;
let bg = null;
let bgReadyAt = 0;
const T0 = Date.now();

// ---- Running in the background (beside the Windows clock) and starting with Windows ----
// The app keeps running when its window is closed, so the Codal watch (js/core/codalwatch.js) and the other timed jobs run
// whenever the computer is on. Both switches are on by default and can be turned off in the app (data sync page) or the tray menu.
// A start by Windows (--hidden) opens no window: the app works beside the clock until the user opens it.
const BGFILE = () => path.join(app.getPath('userData'), 'background.json');
const BGDEF = { tray: true, login: true, told: false };
function bgGet() { try { return Object.assign({}, BGDEF, JSON.parse(fs.readFileSync(BGFILE(), 'utf8'))); } catch (e) { return Object.assign({}, BGDEF); } }
function bgPut(o) { const v = Object.assign(bgGet(), o); try { fs.writeFileSync(BGFILE(), JSON.stringify(v)); } catch (e) { /* read-only profile */ } return v; }
function applyLogin(on) {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  try { app.setLoginItemSettings({ openAtLogin: !!on, args: ['--hidden'] }); } catch (e) { /* policy-managed machine */ }
}
const startHidden = process.argv.includes('--hidden');
let tray = null;
function showMain() {
  if (!win) return createMain(true);
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}
function makeTray() {
  if (tray || !bgGet().tray) return;
  try {
    const img = nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png')).resize({ width: 16, height: 16 });
    tray = new Tray(img);
    tray.setToolTip('Finance Hub · کدال و داده‌ها در پس‌زمینه');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'باز کردن Finance Hub', click: () => showMain() },
      { label: 'اجرا همراه روشن شدن ویندوز', type: 'checkbox', checked: !!bgGet().login, click: (m) => { bgPut({ login: m.checked }); applyLogin(m.checked); } },
      { type: 'separator' },
      { label: 'خروج کامل', click: () => { quitting = true; app.quit(); } }
    ]));
    tray.on('click', () => showMain());
  } catch (e) { tray = null; }
}
const cache = new Map();
const cors = { 'access-control-allow-origin': '*' };

// ---- HTTP request cache (60s TTL, max 2000 entries) ----
async function proxy(target, body) {
  let u;
  try { u = new URL(target); } catch (e) { return new Response('bad url', { status: 400, headers: cors }); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return new Response('bad scheme', { status: 400, headers: cors });
  if (!ALLOW.has(u.hostname)) return new Response('host not allowed: ' + u.hostname, { status: 403, headers: cors });
  if (body != null && !postOK(u.href)) return new Response('POST not allowed', { status: 403, headers: cors });

  const ck = body != null ? 'POST ' + u.href + ' ' + body : u.href;
  const hit = cache.get(ck);
  if (hit && Date.now() - hit.t < 60e3) {
    return new Response(hit.b, {
      status: 200,
      headers: Object.assign({ 'content-type': hit.ty, 'x-hub-cache': 'hit' }, cors)
    });
  }

  const ac = new AbortController();
  const tm = setTimeout(() => ac.abort(), 25e3);
  const hd = { 'user-agent': 'Mozilla/5.0 (FinanceHub)', accept: 'application/json, text/plain, */*' };
  if (body != null) hd['content-type'] = 'application/json;charset=UTF-8';

  try {
    const r = await net.fetch(u.href, Object.assign({
      headers: hd,
      signal: ac.signal,
      bypassCustomProtocolHandlers: true
    }, body != null ? { method: 'POST', body } : {}));

    const b = Buffer.from(await r.arrayBuffer());
    const ty = r.headers.get('content-type') || 'application/octet-stream';

    if (r.status === 200) {
      cache.set(ck, { t: Date.now(), b, ty });
      if (cache.size > 2000) cache.clear();
    }
    return new Response(b, { status: r.status, headers: Object.assign({ 'content-type': ty }, cors) });
  } catch (e) {
    return new Response('upstream: ' + (e && e.message || e), { status: 502, headers: cors });
  } finally {
    clearTimeout(tm);
  }
}

// ---- Protocol handler ----
async function serve(req) {
  const u = new URL(req.url);

  if (u.pathname === '/proxy/health') {
    return new Response(JSON.stringify({ ok: true, proxy: 'hub-desktop', version: app.getVersion() }), {
      headers: Object.assign({ 'content-type': 'application/json', 'cache-control': 'no-store' }, cors)
    });
  }

  if (u.pathname === '/proxy' && req.method === 'POST') {
    const t = u.searchParams.get('url') || '';
    if (!postOK(t)) return new Response('POST not allowed', { status: 403, headers: cors });
    const b = await req.text();
    if (b.length > 4096) return new Response('body too large', { status: 413, headers: cors });
    try { JSON.parse(b); } catch (e) { return new Response('body must be JSON', { status: 400, headers: cors }); }
    return proxy(t, b);
  }

  if (u.pathname === '/proxy') return proxy(u.searchParams.get('url') || '');

  const f = path.normalize(path.join(PUB, decodeURIComponent(u.pathname === '/' ? '/app.html' : u.pathname)));
  if (!f.startsWith(PUB)) return new Response('forbidden', { status: 403 });

  try {
    const b = await fs.promises.readFile(f);
    return new Response(b, {
      headers: {
        'content-type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream',
        'cache-control': 'no-cache'
      }
    });
  } catch (e) {
    return new Response('not found', { status: 404 });
  }
}

// ---- External navigation guard ----
function external(contents) {
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (e, url) => {
    if (!url.startsWith('hub://app/')) {
      e.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });
}

const PRELOAD = path.join(__dirname, 'preload.js');

// ---- Main window ----
function createMain(forceShow) {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#111418',
    title: 'Finance Hub',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
      additionalArguments: ['--hub-version=' + app.getVersion()]
    }
  });

  external(win.webContents);
  win.on('page-title-updated', (e) => e.preventDefault());

  win.once('ready-to-show', () => {
    if (!startHidden || forceShow) win.show();
    if (process.env.HUB_LOG) console.log('[hub] window shown after', Date.now() - T0, 'ms');
  });

  // closing the window keeps the app running beside the clock (unless that switch is off or the user chose «exit»)
  win.on('close', (e) => {
    if (quitting || !bgGet().tray || !tray) return;
    e.preventDefault();
    win.hide();
    if (!bgGet().told) {
      bgPut({ told: true });
      try { tray.displayBalloon({ title: 'Finance Hub', content: 'برنامه کنار ساعت ویندوز باز می‌ماند تا کدال و داده‌ها خودکار به‌روز شوند. برای خروج کامل: کلیک راست روی آیکون ← خروج کامل.' }); } catch (x) { /* older Windows */ }
    }
  });

  win.on('closed', () => {
    win = null;
    if (bg) {
      try { bg.destroy(); } catch (e) { /* ignore */ }
      bg = null;
    }
  });

  win.loadURL('hub://app/app.html' + (process.env.HUB_START ? '#' + process.env.HUB_START : ''));
}

// ---- Background window (engine) - LAZY, فقط وقتی نیاز ----
function startBg() {
  if (bg) return;
  bgReadyAt = 0;

  bg = new BrowserWindow({
    show: false,
    width: 1200,
    height: 800,
    title: 'Finance Hub · background',
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false,
      additionalArguments: ['--hub-version=' + app.getVersion()]
    }
  });

  external(bg.webContents);

  const gone = () => {
    const w = bg;
    bg = null;
    if (w && !w.isDestroyed()) try { w.destroy(); } catch (e) { /* ignore */ }
    if (win && !win.isDestroyed()) win.webContents.send('bg:gone');
  };

  bg.webContents.on('render-process-gone', gone);
  bg.on('closed', () => {
    if (bg) { bg = null; if (win && !win.isDestroyed()) win.webContents.send('bg:gone'); }
  });

  // Notify main when engine is ready
  bg.webContents.once('did-finish-load', () => {
    bgReadyAt = Date.now();
    if (win && !win.isDestroyed()) win.webContents.send('bg:ready');
  });

  bg.loadURL('hub://app/app.html?role=engine');
}

// ---- IPC handlers ----
ipcMain.on('bg:start', () => startBg());

ipcMain.on('bg:idle', (e) => {
  if (bg && e.sender === bg.webContents) {
    const w = bg;
    bg = null;
    try { w.destroy(); } catch (x) { /* ignore */ }
  }
});

ipcMain.handle('info', async () => {
  const m = app.getAppMetrics();
  let ws = 0, priv = 0;
  m.forEach(p => {
    ws += (p.memory && p.memory.workingSetSize) || 0;
    priv += (p.memory && p.memory.privateBytes) || 0;
  });
  return {
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    uptime: Date.now() - T0,
    processes: m.length,
    workingSetMB: Math.round(ws / 1024),
    privateMB: Math.round(priv / 1024),
    cpu: m.reduce((s, p) => s + ((p.cpu && p.cpu.percentCPUUsage) || 0), 0),
    bg: !!bg,
    userData: app.getPath('userData')
  };
});

// ---- Live data collector (utility process) - LAZY START ----
let coll = null;
let collTries = 0;
let quitting = false;

function startCollector() {
  if (coll || quitting) return;

  const env = Object.assign({}, process.env, {
    HUB_LIVE_DB: path.join(app.getPath('userData'), 'live.sqlite'),
    HUB_LIVE_PORT: '8791',
    NODE_NO_WARNINGS: '1'
  });

  try {
    const px = fs.readFileSync(path.join(app.getPath('userData'), 'live-proxy.txt'), 'utf8').trim();
    if (/^(https?|socks5h?):\/\//.test(px)) env.HTTPS_PROXY = env.HTTP_PROXY = px;
  } catch (e) { /* no proxy file */ }

  try {
    coll = utilityProcess.fork(path.join(__dirname, 'live-run.js'), [], {
      env,
      serviceName: 'Finance Hub data collector',
      stdio: 'pipe'
    });
  } catch (e) {
    if (process.env.HUB_LOG) console.log('[hub] collector fork failed', e.message);
    return;
  }

  const up = Date.now();
  if (coll.stdout) coll.stdout.on('data', d => { if (process.env.HUB_LOG) process.stdout.write('[live] ' + d); });
  if (coll.stderr) coll.stderr.on('data', d => { if (process.env.HUB_LOG) process.stdout.write('[live!] ' + d); });

  coll.on('exit', code => {
    coll = null;
    if (quitting) return;
    collTries = Date.now() - up > 120e3 ? 0 : collTries + 1;
    if (collTries <= 6) setTimeout(startCollector, Math.min(60e3, 3e3 * collTries));
  });
}

app.on('before-quit', () => {
  quitting = true;
  if (coll) try { coll.kill(); } catch (e) { /* ignore */ }
});

// ---- Auto-updates ----
let updReady = null;
let updater = null;

function setupUpdates() {
  if (!app.isPackaged || process.env.HUB_NO_UPDATE) return null;

  let au;
  try { au = require('electron-updater').autoUpdater; } catch (e) {
    if (process.env.HUB_LOG) console.log('[hub] updater missing', e.message);
    return null;
  }

  au.autoDownload = true;
  au.autoInstallOnAppQuit = true;
  // Enable differential downloads for smaller updates
  au.disableDifferentialDownload = false;
  au.logger = process.env.HUB_LOG ? console : null;

  au.on('error', e => {
    if (process.env.HUB_LOG) console.log('[hub] update check failed:', e && e.message);
  });

  au.on('update-downloaded', info => {
    if (updReady === info.version) return;
    updReady = info.version;

    const w = win && !win.isDestroyed() ? win : null;
    dialog.showMessageBox(w, {
      type: 'info',
      buttons: ['نصب و اجرای دوباره', 'بعداً (هنگام بستن برنامه)'],
      defaultId: 0,
      cancelId: 1,
      title: 'Finance Hub',
      message: 'نسخهٔ تازهٔ Finance Hub (' + info.version + ') دریافت شد.',
      detail: 'داده‌ها و تنظیمات شما دست نمی‌خورند. اگر «بعداً» را بزنید، هنگام بستن برنامه نصب می‌شود.'
    }).then(r => {
      if (r.response === 0) {
        quitting = true;
        setImmediate(() => au.quitAndInstall(true, true));
      }
    }).catch(() => {});
  });

  const check = () => au.checkForUpdates().catch(e => {
    if (process.env.HUB_LOG) console.log('[hub] update check failed:', e && e.message);
  });

  // Check 15s after start, then every 6 hours
  setTimeout(check, 15e3);
  setInterval(check, 6 * 3600e3);

  return au;
}

// ---- App lifecycle ----
app.on('second-instance', () => showMain());

app.whenReady().then(() => {
  protocol.handle('hub', serve);

  // Build application menu
  Menu.setApplicationMenu(Menu.buildFromTemplate([{
    label: 'Finance Hub',
    submenu: [
      { role: 'reload', label: 'بارگذاری دوباره' },
      { role: 'toggleDevTools', label: 'ابزار توسعه' },
      { type: 'separator' },
      { role: 'resetZoom', label: 'اندازهٔ عادی' },
      { role: 'zoomIn', label: 'بزرگ‌تر' },
      { role: 'zoomOut', label: 'کوچک‌تر' },
      { role: 'togglefullscreen', label: 'تمام‌صفحه' },
      { type: 'separator' },
      {
        label: 'بررسی نسخهٔ تازه',
        click: () => {
          if (!updater) return dialog.showMessageBox(win, {
            type: 'info', title: 'Finance Hub', message: 'به‌روزرسانی خودکار در این نسخه فعال نیست.'
          });
          updater.checkForUpdates().then(r => {
            const v = r && r.updateInfo && r.updateInfo.version;
            if (!v || v === app.getVersion()) {
              dialog.showMessageBox(win, { type: 'info', title: 'Finance Hub', message: 'این آخرین نسخه است (' + app.getVersion() + ').' });
            } else {
              dialog.showMessageBox(win, { type: 'info', title: 'Finance Hub', message: 'نسخهٔ ' + v + ' در حال دریافت است؛ پس از دریافت خبر می‌دهیم.' });
            }
          }).catch(e => dialog.showMessageBox(win, {
            type: 'warning', title: 'Finance Hub', message: 'بررسی نسخهٔ تازه ممکن نشد.',
            detail: String(e && e.message || e).slice(0, 300)
          }));
        }
      },
      { label: 'محل ذخیرهٔ داده‌ها', click: () => shell.openPath(app.getPath('userData')) },
      { label: 'درباره', click: () => dialog.showMessageBox(win, {
        type: 'info', title: 'Finance Hub', message: 'Finance Hub ' + app.getVersion(),
        detail: 'Electron ' + process.versions.electron + ' · Chromium ' + process.versions.chrome + '\nداده‌ها: ' + app.getPath('userData')
      }) },
      { type: 'separator' }, { role: 'quit', label: 'خروج' }
    ]
  }]));

  // ---- LAZY INITIALIZATION: UI first, background work later ----
  createMain();
  makeTray();
  applyLogin(bgGet().login);

  // Defer collector and updater to avoid blocking UI startup
  if (typeof requestIdleCallback !== 'undefined') {
    requestIdleCallback(() => {
      startCollector();
      updater = setupUpdates();
    }, { timeout: 2000 });
  } else {
    setTimeout(() => {
      startCollector();
      updater = setupUpdates();
    }, 1000);
  }
});

app.on('window-all-closed', () => { if (quitting || !tray) app.quit(); });

// background switches for the page (js/core/codalwatch.js settings)
ipcMain.handle('bgset:get', () => Object.assign(bgGet(), { tray: !!bgGet().tray && !!tray, platform: process.platform, packaged: app.isPackaged }));
ipcMain.handle('bgset:set', (e, o) => {
  o = o || {};
  const v = bgPut({ tray: 'tray' in o ? !!o.tray : bgGet().tray, login: 'login' in o ? !!o.login : bgGet().login });
  if ('login' in o) applyLogin(v.login);
  if ('tray' in o) { if (v.tray) makeTray(); else if (tray) { try { tray.destroy(); } catch (x) { /* ignore */ } tray = null; } }
  return Object.assign(v, { tray: !!v.tray && !!tray });
});

// ---- Memory monitoring (dev only) ----
if (process.env.HUB_LOG) {
  setInterval(() => {
    const m = app.getAppMetrics()[0];
    if (m) {
      console.log('[mem]', {
        ws: Math.round((m.memory?.workingSetSize || 0) / 1024 / 1024) + 'MB',
        heap: Math.round((m.memory?.heapUsed || 0) / 1024 / 1024) + 'MB',
        cpu: m.cpu?.percentCPUUsage || 0
      });
    }
  }, 60000);
}
