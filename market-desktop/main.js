/* Market Watch (دیده‌بان بازار) — Windows application of the market platform (market/ on GitHub Pages).
 * The window opens the live platform, so every change to the platform reaches the app at once with no new installer.
 * The platform's own service worker (market/sw.js) keeps the last pages and data, so the app still opens without internet.
 * In the app, the symbol pages read TSETMC directly (a CORS header is added to TSETMC answers for this window only).
 * Separate from Finance Hub: its own appId, install folder, settings and release (tag market-desktop-latest). */
'use strict';

const { app, BrowserWindow, Menu, shell, session, dialog, ipcMain, net } = require('electron');
const path = require('path');
const fs = require('fs');
const R = require('./rules.js');
const Codal = require('./codal.js');

if (!app.requestSingleInstanceLock()) { app.quit(); }

const TITLE = 'دیده‌بان بازار';
const BG = '#03060d';
let win = null;
let quitting = false;
let updater = null;
let updReady = null;
let retryTimer = null;
let codal = null;

// ---- window size and place survive a restart ----
const WFILE = () => path.join(app.getPath('userData'), 'window.json');
function winGet() { try { return JSON.parse(fs.readFileSync(WFILE(), 'utf8')); } catch (e) { return {}; } }
function winPut() {
  if (!win || win.isDestroyed()) return;
  try { fs.writeFileSync(WFILE(), JSON.stringify(Object.assign(win.getNormalBounds(), { max: win.isMaximized() }))); } catch (e) { /* read-only profile */ }
}

function openOffline(reason) {
  if (!win || win.isDestroyed()) return;
  win.loadFile(path.join(__dirname, 'offline.html'), { query: { r: String(reason || '') } }).catch(() => {});
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => goLive(), 30e3); // try again by itself every 30 s
}
function goLive() {
  clearTimeout(retryTimer);
  if (win && !win.isDestroyed()) win.loadURL(R.SITE).catch(() => {});
}

function createMain() {
  const b = winGet();
  win = new BrowserWindow({
    width: b.width || 1440, height: b.height || 900, x: b.x, y: b.y, minWidth: 900, minHeight: 600,
    title: TITLE, backgroundColor: BG, show: false, autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, preload: path.join(__dirname, 'preload.js') }
  });
  if (b.max) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('page-title-updated', (e) => { e.preventDefault(); win.setTitle(TITLE); });
  ['resize', 'move', 'maximize', 'unmaximize'].forEach((ev) => win.on(ev, () => { clearTimeout(win._wt); win._wt = setTimeout(winPut, 500); }));
  win.on('close', winPut);
  win.on('closed', () => { win = null; });

  const wc = win.webContents;
  // links that leave the platform (Codal letters, TSETMC pages) open in the default browser; nothing opens a second app window
  wc.setWindowOpenHandler(({ url }) => { if (R.external(url) && !R.inside(url)) shell.openExternal(url); else if (R.inside(url)) wc.loadURL(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { if (R.inside(url)) return; e.preventDefault(); if (R.external(url)) shell.openExternal(url); });
  wc.on('will-redirect', (e, url) => { if (!R.inside(url)) { e.preventDefault(); if (R.external(url)) shell.openExternal(url); } });
  // no internet and nothing cached yet: the offline page, which tries again by itself
  wc.on('did-fail-load', (e, code, desc, url, isMain) => { if (isMain && code !== -3 && R.inside(url) && !url.startsWith('file:')) openOffline(desc); });
  wc.on('render-process-gone', () => { if (!quitting) setTimeout(goLive, 1000); });

  if (process.env.MKT_SMOKE) smoke(wc);
  goLive();
}

// ---- build check (CI only): MKT_SMOKE=<file> loads the live platform, writes what the page shows, and quits ----
function smoke(wc) {
  const out = process.env.MKT_SMOKE;
  const done = (code, o) => { try { fs.writeFileSync(out, JSON.stringify(o)); } catch (e) { /* no file */ } app.exit(code); };
  const t = setTimeout(() => done(2, { ok: false, why: 'timeout', url: wc.getURL() }), 90e3);
  wc.on('did-finish-load', () => {
    const u = wc.getURL();
    if (u.startsWith('file:')) { clearTimeout(t); return done(1, { ok: false, why: 'offline page', url: u }); }
    // the page draws, the Codal bridge is there, and one Codal cycle ran (from the runner Codal does not answer: reach 'no' with the reason)
    const cyc = codal ? codal.now().then(() => codal.status(), (e) => ({ err: String(e && e.message || e) })) : Promise.resolve(null);
    setTimeout(() => Promise.all([wc.executeJavaScript('({ title: document.title, nodes: document.querySelectorAll("*").length, bridge: typeof window.mktApp === "object" && typeof window.mktApp.codal === "function", text: (document.body && document.body.innerText || "").slice(0, 400) })'), cyc])
      .then(([r, cs]) => { clearTimeout(t); const good = !!(r && r.nodes > 50 && r.bridge && cs && (cs.reach === 'ok' || cs.reach === 'no')); done(good ? 0 : 1, Object.assign({ ok: good, url: u, version: app.getVersion(), codal: cs }, r)); })
      .catch((e) => { clearTimeout(t); done(1, { ok: false, why: String(e && e.message || e), url: u }); }), 8000);
  });
}

// ---- menu: hidden bar (Alt shows it), keys work without it ----
function buildMenu() {
  const wc = () => (win && !win.isDestroyed() ? win.webContents : null);
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'دیده‌بان بازار', submenu: [
      { label: 'بازخوانی', accelerator: 'F5', click: () => { const w = wc(); if (w) (w.getURL().startsWith('file:') ? goLive() : w.reload()); } },
      { label: 'بازخوانی', accelerator: 'CmdOrCtrl+R', visible: false, click: () => { const w = wc(); if (w) w.reload(); } },
      { label: 'بازخوانی کامل (بدون حافظهٔ موقت)', accelerator: 'CmdOrCtrl+Shift+R', click: () => { const w = wc(); if (w) w.reloadIgnoringCache(); } },
      { label: 'صفحهٔ اصلی', accelerator: 'Alt+Home', click: () => goLive() },
      { label: 'برگشت', accelerator: 'Alt+Left', click: () => { const w = wc(); if (w && w.navigationHistory.canGoBack()) w.navigationHistory.goBack(); } },
      { label: 'جلو', accelerator: 'Alt+Right', click: () => { const w = wc(); if (w && w.navigationHistory.canGoForward()) w.navigationHistory.goForward(); } },
      { type: 'separator' },
      { label: 'خواندن کدال همین حالا', click: () => codalNow() },
      { label: 'بررسی نسخهٔ تازهٔ برنامه', click: () => checkNow() },
      { label: 'باز کردن در مرورگر', click: () => { const w = wc(); shell.openExternal(w && R.inside(w.getURL()) && !w.getURL().startsWith('file:') ? w.getURL() : R.SITE); } },
      { type: 'separator' },
      { label: 'خروج', accelerator: 'CmdOrCtrl+Q', click: () => { quitting = true; app.quit(); } }
    ] },
    { label: 'نما', submenu: [
      { label: 'بزرگ‌نمایی', accelerator: 'CmdOrCtrl+=', role: 'zoomIn' },
      { label: 'بزرگ‌نمایی', accelerator: 'CmdOrCtrl+Plus', role: 'zoomIn', visible: false },
      { label: 'کوچک‌نمایی', accelerator: 'CmdOrCtrl+-', role: 'zoomOut' },
      { label: 'اندازهٔ عادی', accelerator: 'CmdOrCtrl+0', role: 'resetZoom' },
      { label: 'تمام‌صفحه', accelerator: 'F11', role: 'togglefullscreen' },
      { label: 'ابزار توسعه', accelerator: 'CmdOrCtrl+Shift+I', role: 'toggleDevTools' }
    ] }
  ]));
}

// ---- updates of the app itself (the platform inside it is always live) ----
function setupUpdates() {
  if (!app.isPackaged || process.env.MKT_NO_UPDATE) return null;
  let au;
  try { au = require('electron-updater').autoUpdater; } catch (e) { return null; }
  au.autoDownload = true;
  au.autoInstallOnAppQuit = true;
  au.logger = null;
  au.on('error', () => {});
  au.on('update-downloaded', (info) => {
    if (updReady === info.version) return;
    updReady = info.version;
    dialog.showMessageBox(win && !win.isDestroyed() ? win : null, {
      type: 'info', buttons: ['نصب و اجرای دوباره', 'بعداً (هنگام بستن برنامه)'], defaultId: 0, cancelId: 1, title: TITLE,
      message: 'نسخهٔ تازهٔ دیده‌بان بازار (' + info.version + ') دریافت شد.',
      detail: 'اگر «بعداً» را بزنید، هنگام بستن برنامه نصب می‌شود.'
    }).then((r) => { if (r.response === 0) { quitting = true; setImmediate(() => au.quitAndInstall(true, true)); } }).catch(() => {});
  });
  const check = () => au.checkForUpdates().catch(() => {});
  setTimeout(check, 15e3);
  setInterval(check, 6 * 3600e3);
  return au;
}
function checkNow() {
  const w = win && !win.isDestroyed() ? win : null;
  if (!updater) return dialog.showMessageBox(w, { type: 'info', title: TITLE, message: 'بررسی نسخهٔ تازه فقط در نسخهٔ نصب‌شده کار می‌کند.' }).catch(() => {});
  updater.checkForUpdates().then((r) => {
    const v = r && r.updateInfo && r.updateInfo.version;
    if (!v || v === app.getVersion()) dialog.showMessageBox(w, { type: 'info', title: TITLE, message: 'نسخهٔ نصب‌شده (' + app.getVersion() + ') تازه‌ترین نسخه است.' }).catch(() => {});
  }).catch((e) => dialog.showMessageBox(w, { type: 'warning', title: TITLE, message: 'بررسی نسخهٔ تازه انجام نشد.', detail: String(e && e.message || e) }).catch(() => {}));
}

// ---- Codal, read on this computer (codal.js); the window gets it through preload.js ----
function fromPlatform(e) { try { const u = new URL(e.senderFrame.url); return u.origin === R.ORIGIN && u.pathname.startsWith('/Signal/market/'); } catch (x) { return false; } }
function setupCodal() {
  codal = Codal.create({
    fetch: (url, o) => net.fetch(url, Object.assign({ bypassCustomProtocolHandlers: true }, o)),
    file: path.join(app.getPath('userData'), 'codal-store.json'),
    version: app.getVersion(),
    onChange: () => { if (win && !win.isDestroyed()) win.webContents.send('codal:updated'); }
  });
  ipcMain.handle('codal:get', (e) => (fromPlatform(e) ? codal.snapshot() : null));
  ipcMain.handle('codal:sym', (e, s) => (fromPlatform(e) ? codal.sym(s) : null));
  ipcMain.handle('codal:now', (e) => (fromPlatform(e) ? codal.now().then(() => codal.status()) : null));
  if (!process.env.MKT_SMOKE) codal.start();
}
function codalNow() {
  const w = win && !win.isDestroyed() ? win : null;
  if (!codal) return;
  codal.now().then(() => {
    const s = codal.status();
    const ok = s.reach === 'ok';
    dialog.showMessageBox(w, { type: ok ? 'info' : 'warning', title: TITLE,
      message: ok ? 'کدال خوانده شد.' : 'کدال جواب نداد.',
      detail: ok ? ('نمادهای خوانده‌شده: ' + s.symbols + ' · با EPS از صورت مالی: ' + s.withEps + ' · اطلاعیه‌ها: ' + s.letters) : (s.why || '') }).catch(() => {});
  }).catch(() => {});
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });

app.whenReady().then(() => {
  app.setAppUserModelId('ir.amir.marketwatch');
  const ses = session.defaultSession;
  // the platform asks for nothing on this computer: no camera, microphone, place or notifications
  ses.setPermissionRequestHandler((wc, perm, cb) => cb(false));
  // TSETMC answers carry a CORS header in this app, so symbol pages read the market straight from Iran
  ses.webRequest.onHeadersReceived({ urls: R.TSE_HOSTS.map((h) => 'https://' + h + '/*') }, (d, cb) => {
    cb({ responseHeaders: R.tseHost(d.url) ? R.withCors(d.responseHeaders) : d.responseHeaders });
  });
  buildMenu();
  setupCodal();
  createMain();
  if (!process.env.MKT_SMOKE) updater = setupUpdates();
});

app.on('before-quit', () => { quitting = true; if (codal) codal.stop(); });
app.on('window-all-closed', () => app.quit());
