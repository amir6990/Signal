/* IPO Desk for Windows — its own application, separate from Altis (own appId, install folder, settings and release, tag ipo-desktop-latest).
 * The window opens the live IPO Desk page (GitHub Pages), so every change to the page reaches the app with no new installer; the page's
 * service worker keeps the last pages and data, so the app opens without internet too.
 * TSETMC, Codal, ipo.tse.ir and listing.ifb.ir send no CORS header, so a browser page cannot read them. This app adds the header to their
 * answers for its own window only, and the page reads them itself on opening and with its update button. Nothing else needs to run. */
'use strict';

const { app, BrowserWindow, Menu, shell, session, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const R = require('./rules.js');

if (!app.requestSingleInstanceLock()) { app.quit(); }

const TITLE = 'IPO Desk';
const BG = '#03060d';
let win = null, quitting = false, updater = null, updReady = null, retryTimer = null;

const WFILE = () => path.join(app.getPath('userData'), 'window.json');
function winGet() { try { return JSON.parse(fs.readFileSync(WFILE(), 'utf8')); } catch (e) { return {}; } }
function winPut() { if (!win || win.isDestroyed()) return; try { fs.writeFileSync(WFILE(), JSON.stringify(Object.assign(win.getNormalBounds(), { max: win.isMaximized() }))); } catch (e) { /* read-only profile */ } }

function openOffline(reason) {
  if (!win || win.isDestroyed()) return;
  win.loadFile(path.join(__dirname, 'offline.html'), { query: { r: String(reason || '') } }).catch(() => {});
  clearTimeout(retryTimer);
  retryTimer = setTimeout(goLive, 30e3);
}
function goLive() { clearTimeout(retryTimer); if (win && !win.isDestroyed()) win.loadURL(R.SITE).catch(() => {}); }

function createMain() {
  const b = winGet();
  win = new BrowserWindow({
    width: b.width || 1360, height: b.height || 880, x: b.x, y: b.y, minWidth: 420, minHeight: 560,
    title: TITLE, backgroundColor: BG, show: false, autoHideMenuBar: true, icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, preload: path.join(__dirname, 'preload.js'), additionalArguments: ['--ipo-version=' + app.getVersion()] }
  });
  if (b.max) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('page-title-updated', (e) => { e.preventDefault(); win.setTitle(TITLE); });
  ['resize', 'move', 'maximize', 'unmaximize'].forEach((ev) => win.on(ev, () => { clearTimeout(win._wt); win._wt = setTimeout(winPut, 500); }));
  win.on('close', winPut);
  win.on('closed', () => { win = null; });
  const wc = win.webContents;
  // links that leave IPO Desk (Codal letters, source pages, files) open in the default browser
  wc.setWindowOpenHandler(({ url }) => { if (R.inside(url)) wc.loadURL(url); else if (R.external(url)) shell.openExternal(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { if (R.inside(url)) return; e.preventDefault(); if (R.external(url)) shell.openExternal(url); });
  wc.on('will-redirect', (e, url) => { if (!R.inside(url)) { e.preventDefault(); if (R.external(url)) shell.openExternal(url); } });
  wc.on('did-fail-load', (e, code, desc, url, isMain) => { if (isMain && code !== -3 && R.inside(url) && !url.startsWith('file:')) openOffline(desc); });
  wc.on('render-process-gone', () => { if (!quitting) setTimeout(goLive, 1000); });
  // the Excel export saves through the normal download dialog
  session.defaultSession.on('will-download', (e, item) => { item.setSaveDialogOptions({ title: TITLE, defaultPath: path.join(app.getPath('downloads'), item.getFilename()) }); });
  if (process.env.IPO_SMOKE) smoke(wc);
  goLive();
}

// ---- build check (CI only): IPO_SMOKE=<file> loads the live page, writes what it shows, and quits ----
function smoke(wc) {
  const out = process.env.IPO_SMOKE;
  const done = (code, o) => { try { fs.writeFileSync(out, JSON.stringify(o)); } catch (e) { /* no file */ } app.exit(code); };
  const t = setTimeout(() => done(2, { ok: false, why: 'timeout', url: wc.getURL() }), 90e3);
  wc.on('did-finish-load', () => {
    const u = wc.getURL();
    if (u.startsWith('file:')) { clearTimeout(t); return done(1, { ok: false, why: 'offline page', url: u }); }
    setTimeout(() => wc.executeJavaScript('({ title: document.title, nodes: document.querySelectorAll("*").length, desk: !!(window.ipoDesktop && window.ipoDesktop.app === "ipo-desk"), app: !!window.IPOAPP, text: (document.body && document.body.innerText || "").slice(0, 300) })')
      .then((r) => { clearTimeout(t); const good = !!(r && r.nodes > 50 && r.desk && r.app); done(good ? 0 : 1, Object.assign({ ok: good, url: u, version: app.getVersion() }, r)); })
      .catch((e) => { clearTimeout(t); done(1, { ok: false, why: String(e && e.message || e), url: u }); }), 6000);
  });
}

// ---- updates of the app itself (the page inside it is always live) ----
function setupUpdates() {
  if (!app.isPackaged || process.env.IPO_NO_UPDATE) return null;
  let au;
  try { au = require('electron-updater').autoUpdater; } catch (e) { return null; }
  au.autoDownload = true; au.autoInstallOnAppQuit = true; au.logger = null;
  au.on('error', () => {});
  au.on('update-downloaded', (info) => {
    if (updReady === info.version) return;
    updReady = info.version;
    dialog.showMessageBox(win && !win.isDestroyed() ? win : null, {
      type: 'info', buttons: ['نصب و اجرای دوباره', 'بعداً (هنگام بستن برنامه)'], defaultId: 0, cancelId: 1, title: TITLE,
      message: 'نسخهٔ تازهٔ IPO Desk (' + info.version + ') دریافت شد.', detail: 'اگر «بعداً» را بزنید، هنگام بستن برنامه نصب می‌شود.'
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

function buildMenu() {
  const wc = () => (win && !win.isDestroyed() ? win.webContents : null);
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'IPO Desk', submenu: [
      { label: 'بازخوانی', accelerator: 'F5', click: () => { const w = wc(); if (w) (w.getURL().startsWith('file:') ? goLive() : w.reload()); } },
      { label: 'بازخوانی کامل (بدون حافظهٔ موقت)', accelerator: 'CmdOrCtrl+Shift+R', click: () => { const w = wc(); if (w) w.reloadIgnoringCache(); } },
      { label: 'صفحهٔ اصلی', accelerator: 'Alt+Home', click: () => goLive() },
      { label: 'برگشت', accelerator: 'Alt+Left', click: () => { const w = wc(); if (w && w.navigationHistory.canGoBack()) w.navigationHistory.goBack(); } },
      { type: 'separator' },
      { label: 'بررسی نسخهٔ تازه', click: () => checkNow() },
      { label: 'دربارهٔ IPO Desk', click: () => dialog.showMessageBox(win, { type: 'info', title: TITLE, message: 'IPO Desk ' + app.getVersion(), detail: 'عرضه‌های اولیه بورس تهران و فرابورس. داده را خودش از TSETMC، کدال، ipo.tse.ir و listing.ifb.ir می‌خواند.' }).catch(() => {}) },
      { type: 'separator' },
      { label: 'خروج', accelerator: 'CmdOrCtrl+Q', click: () => { quitting = true; app.quit(); } }
    ] },
    { label: 'ویرایش', submenu: [{ role: 'copy', label: 'کپی' }, { role: 'paste', label: 'چسباندن' }, { role: 'selectAll', label: 'انتخاب همه' }] },
    { label: 'نما', submenu: [{ role: 'zoomIn', label: 'بزرگ‌تر' }, { role: 'zoomOut', label: 'کوچک‌تر' }, { role: 'resetZoom', label: 'اندازه عادی' }, { role: 'togglefullscreen', label: 'تمام‌صفحه' }] }
  ]));
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { quitting = true; });

app.whenReady().then(() => {
  session.defaultSession.webRequest.onHeadersReceived({ urls: R.READ_HOSTS.map((h) => 'https://' + h + '/*') }, (d, cb) => {
    cb({ responseHeaders: R.readHost(d.url) ? R.withCors(d.responseHeaders) : d.responseHeaders });
  });
  buildMenu();
  createMain();
  if (!process.env.IPO_SMOKE) updater = setupUpdates();
});
