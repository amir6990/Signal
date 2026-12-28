/* Altis (named «Market Watch» before 2026-12-16) — Windows application of the market platform (market/ on GitHub Pages).
 * The window opens the live platform, so every change to the platform reaches the app at once with no new installer.
 * The platform's own service worker (market/sw.js) keeps the last pages and data, so the app still opens without internet.
 * In the app, the symbol pages read TSETMC directly (a CORS header is added to TSETMC answers for this window only).
 * Separate from Finance Hub: its own appId, install folder, settings and release (tag market-desktop-latest). */
'use strict';

const { app, BrowserWindow, Menu, shell, session, dialog, ipcMain, net, powerSaveBlocker, powerMonitor, safeStorage, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const R = require('./rules.js');
const Codal = require('./codal.js');
const History = require('./history.js');
const Relay = require('./relay.js');
const ListWatch = require('./listwatch.js');
const FundWatch = require('./fundwatch.js');

// The app was called «Market Watch» until 2026-12-16 (same appId). Its data folder (the Codal store and history, the window size)
// keeps being used after the rename, so nothing read from Codal on this computer is lost.
const OLDDATA = path.join(app.getPath('appData'), 'Market Watch');
try { if (fs.existsSync(OLDDATA)) app.setPath('userData', OLDDATA); } catch (e) {}

if (!app.requestSingleInstanceLock()) { app.quit(); }

const TITLE = 'Altis';
const BG = '#03060d';
let win = null;
let quitting = false;
let updater = null;
let updReady = null;
let retryTimer = null;
let codal = null;
let history = null;
let awake = null;
let relay = null;
let listWatch = null;
let funds = null;
let tokenWin = null;
let progWin = null;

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
function autoOn() { try { return !!app.getLoginItemSettings().openAtLogin; } catch (e) { return false; } }
function buildMenu() {
  const wc = () => (win && !win.isDestroyed() ? win.webContents : null);
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Altis', submenu: [
      { label: 'بازخوانی', accelerator: 'F5', click: () => { const w = wc(); if (w) (w.getURL().startsWith('file:') ? goLive() : w.reload()); } },
      { label: 'بازخوانی', accelerator: 'CmdOrCtrl+R', visible: false, click: () => { const w = wc(); if (w) w.reload(); } },
      { label: 'بازخوانی کامل (بدون حافظهٔ موقت)', accelerator: 'CmdOrCtrl+Shift+R', click: () => { const w = wc(); if (w) w.reloadIgnoringCache(); } },
      { label: 'صفحهٔ اصلی', accelerator: 'Alt+Home', click: () => goLive() },
      { label: 'برگشت', accelerator: 'Alt+Left', click: () => { const w = wc(); if (w && w.navigationHistory.canGoBack()) w.navigationHistory.goBack(); } },
      { label: 'جلو', accelerator: 'Alt+Right', click: () => { const w = wc(); if (w && w.navigationHistory.canGoForward()) w.navigationHistory.goForward(); } },
      { type: 'separator' },
      { label: 'عرضه اولیه (IPO Desk)', click: () => { const w = wc(); if (w) w.loadURL(R.IPO_SITE).catch(() => {}); } },
      { label: 'خواندن کدال همین حالا', click: () => codalNow() },
      { label: 'بازخوانی صورت‌های مالی کدال', submenu: [
        { label: 'شروع یا ادامه…', click: () => historyStart() },
        { label: 'توقف موقت', click: () => { if (history) { history.pause(); historyInfo(); } } },
        { label: 'وضعیت', click: () => historyInfo() },
        { label: 'ذخیرهٔ فایل برای ارسال…', click: () => historyExport() },
        { label: 'باز کردن پوشه', click: () => shell.openPath(path.join(app.getPath('userData'), 'codal-history')) }
      ] },
      { label: 'فرستادن دادهٔ بازار به Altis', submenu: [
        { label: 'ثبت توکن GitHub…', click: () => relayToken() },
        { label: 'خواندن و فرستادن همین حالا', click: () => relayNow() },
        { label: 'خواندن تاریخچهٔ اختیار معامله و فرستادن', click: () => relayBack() },
        { label: 'پیشرفت خواندن', click: () => relayProgress() },
        { label: 'وضعیت', click: () => relayInfo() },
        { label: 'پاک کردن توکن', click: () => relayClear() },
        { type: 'separator' },
        // off until the user ticks it: with it nobody has to open Altis for the list of each session to be built
        { label: 'با روشن شدن ویندوز، Altis خودش باز شود', type: 'checkbox', checked: autoOn(), click: (m) => { app.setLoginItemSettings({ openAtLogin: m.checked }); } }
      ] },
      { label: 'پیگیری اهرم و موج', submenu: [
        { label: 'نمایش صفحه', click: () => fundsPage() },
        { label: 'بررسی همین حالا', click: () => fundsNow() },
        { label: 'وضعیت', click: () => fundsInfo() }
      ] },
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
      message: 'نسخهٔ تازهٔ Altis (' + info.version + ') دریافت شد.',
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
function fromPlatform(e) { try { return R.bridged(e.senderFrame.url); } catch (x) { return false; } }
// where GitHub sends a request for a private file: the address of its file store, taken from the redirect and not followed, so the token stays with GitHub
function redirectOf(url, headers) {
  return new Promise((resolve, reject) => {
    const r = net.request({ method: 'GET', url, redirect: 'manual', bypassCustomProtocolHandlers: true }), t = setTimeout(() => { reject(new Error('GitHub جواب نداد')); r.abort(); }, 30e3), end = (f, x) => { clearTimeout(t); f(x); };
    Object.keys(headers || {}).forEach((k) => r.setHeader(k, headers[k]));
    r.on('redirect', (code, method, to) => { end(resolve, to); r.abort(); });
    r.on('response', (q) => { end(reject, new Error('GitHub نشانی فایل را نداد: HTTP ' + q.statusCode)); r.abort(); });
    r.on('error', (e) => end(reject, e));
    r.end();
  });
}
function setupCodal() {
  codal = Codal.create({
    fetch: (url, o) => net.fetch(url, Object.assign({ bypassCustomProtocolHandlers: true }, o)),
    file: path.join(app.getPath('userData'), 'codal-store.json'),
    seed: Codal.SEED,
    version: app.getVersion(),
    // with the token saved for the market-data relay, Codal's result is published for the web and iPhone platform and the bot
    publish: (p, text, msg) => (relay && relay.hasToken() ? relay.putFile(p, text, msg) : Promise.reject(new Error('توکن GitHub ثبت نشده است؛ نتیجهٔ کدال فقط روی همین رایانه دیده می‌شود'))),
    // the list of Codal letters, read once an hour from BrsApi by a job on GitHub (scripts/codal/list.mjs) and kept in a draft release
    list: () => (relay && relay.hasToken() ? relay.privateFile('codal-private', 'codal-list.json.gz').then((b) => (b ? JSON.parse(zlib.gunzipSync(b)) : null)) : Promise.reject(new Error('توکن GitHub ثبت نشده است؛ فهرست اطلاعیه‌ها از خود کدال خوانده می‌شود'))),
    onChange: () => { if (win && !win.isDestroyed()) win.webContents.send('codal:updated'); }
  });
  ipcMain.handle('codal:get', (e) => (fromPlatform(e) ? codal.snapshot() : null));
  ipcMain.handle('codal:sym', (e, s) => (fromPlatform(e) ? codal.sym(s) : null));
  ipcMain.handle('codal:now', (e) => (fromPlatform(e) ? codal.now().then(() => codal.status()) : null));
  if (!process.env.MKT_SMOKE) codal.start();
}
// ---- Codal history (history.js): every company's past income statements, started by the user from the menu ----
function setupHistory() {
  history = History.create({
    req: (url, as) => codal.req(url, as, 2, ['history']), codal: codal._codal, version: app.getVersion(),
    fetch: (url, o) => net.fetch(url, Object.assign({ bypassCustomProtocolHandlers: true }, o)),
    dir: path.join(app.getPath('userData'), 'codal-history'),
    onChange: historyShown
  });
  if (!process.env.MKT_SMOKE) history.resume();
  historyShown();
}
// the taskbar button shows how far it is; the computer does not go to sleep while it runs
function historyShown() {
  if (!history) return;
  const s = history.status(), on = s.on && s.phase !== 'done';
  if (win && !win.isDestroyed()) win.setProgressBar(on ? Math.max(0.01, s.share) : -1, { mode: s.pausedUntil ? 'paused' : 'normal' });
  if (on && awake == null) awake = powerSaveBlocker.start('prevent-app-suspension');
  if (!on && awake != null) { powerSaveBlocker.stop(awake); awake = null; }
}
function hours(sec) { if (!(sec > 0)) return '—'; const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60); return (h ? h + ' ساعت و ' : '') + m + ' دقیقه'; }
const PHASE = { idle: 'شروع نشده', list: 'گام ۱ از ۲: فهرست صورت‌های مالی هر شرکت', read: 'گام ۲ از ۲: خواندن صورت‌های مالی', done: 'تمام شد' };
function historyText(s) {
  const L = ['وضعیت: ' + (PHASE[s.phase] || s.phase) + (s.phase !== 'done' && !s.on && s.phase !== 'idle' ? ' (متوقف)' : '')];
  if (s.companies) L.push('شرکت‌ها: ' + s.listed + ' از ' + s.companies + ' فهرست شد');
  if (s.statements) L.push('صورت‌های مالی: ' + (s.read + s.noData) + ' از ' + s.statements + ' خوانده شد (' + s.read + ' با جدول، ' + s.noData + ' بی‌جدول، ' + s.failed + ' باز نشد)');
  if (s.phase !== 'done' && s.phase !== 'idle') L.push('زمان باقی‌مانده (تخمینی از سرعت همین حالا): ' + hours(s.etaSec));
  if (s.pausedUntil) L.push('کدال سه بار پشت‌سرهم جواب نداد؛ ۱۵ دقیقه بعد دوباره تلاش می‌کند. آخرین خطا: ' + (s.why || ''));
  if (s.skipped && s.skipped.length) L.push('شرکت‌هایی که فهرستشان باز نشد: ' + s.skipped.join('، '));
  return L.join('\n');
}
function historyStart() {
  const w = win && !win.isDestroyed() ? win : null;
  if (!history) return;
  const s = history.status();
  if (s.phase === 'done') return historyInfo();
  dialog.showMessageBox(w, { type: 'question', title: TITLE, buttons: ['شروع', 'انصراف'], defaultId: 0, cancelId: 1,
    message: s.phase === 'idle' ? 'بازخوانی صورت‌های مالی همهٔ شرکت‌ها از کدال شروع شود؟' : 'بازخوانی صورت‌های مالی ادامه پیدا کند؟',
    detail: 'صورت سود و زیان هر شرکت از ۱۳۹۹ به بعد، صفحه‌به‌صفحه و آهسته خوانده می‌شود. کدال تعداد درخواست‌های هر رایانه را محدود می‌کند، پس این کار ممکن است چند هفته طول بکشد و اولویت با خواندن روزانه است.\n' +
      'فیلترشکن باید خاموش باشد و برنامه باز بماند. تا وقتی کار ادامه دارد، رایانه به خواب نمی‌رود. اگر برنامه را ببندید، دفعهٔ بعد از همان‌جا ادامه می‌دهد.\n' +
      'چیزی به جایی فرستاده نمی‌شود؛ در پایان از همین منو «ذخیرهٔ فایل برای ارسال» را بزنید.' })
    .then((r) => { if (r.response === 0) { history.start(); historyShown(); } }).catch(() => {});
}
function historyInfo() {
  const w = win && !win.isDestroyed() ? win : null;
  if (!history) return;
  dialog.showMessageBox(w, { type: 'info', title: TITLE, message: 'بازخوانی صورت‌های مالی کدال', detail: historyText(history.status()) }).catch(() => {});
}
function historyExport() {
  const w = win && !win.isDestroyed() ? win : null;
  if (!history) return;
  const d = new Date(), name = 'codal-history-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '.ndjson.gz';
  dialog.showSaveDialog(w, { title: TITLE, defaultPath: path.join(app.getPath('desktop'), name), filters: [{ name: 'gzip', extensions: ['gz'] }] }).then((r) => {
    if (r.canceled || !r.filePath) return;
    const size = history.export(r.filePath);
    dialog.showMessageBox(w, { type: 'info', title: TITLE, message: 'فایل ذخیره شد.', detail: r.filePath + '\n' + (size / 1048576).toFixed(1) + ' مگابایت' }).catch(() => {});
    shell.showItemInFolder(r.filePath);
  }).catch((e) => dialog.showMessageBox(w, { type: 'warning', title: TITLE, message: 'فایل ذخیره نشد.', detail: String(e && e.message || e) }).catch(() => {}));
}

// ---- fund watch (fundwatch.js, the same code as the Iran server): while Altis is open, this computer reads TSETMC's
// shareholder lists for «اهرم», «موج» and the PRX account, shows each buy or sell as a Windows notification, and publishes
// hub/data/fundwatch.json for the page, the iPhone app and the bot. Once the Iran server keeps that file fresh, Altis only
// reads and notifies, and leaves the publishing to the server. ----
const FW_RAW = 'https://raw.githubusercontent.com/' + Relay.REPO + '/' + Relay.BRANCH + '/hub/data/fundwatch.json';
const FW_KIND = { add: 'خرید', cut: 'فروش', new: 'خرید سهم تازه', exit: 'خروج از فهرست سهامداران', report: 'گزارش ماهانهٔ تازه' };
function pct(x) { return (Math.round((Number(x) || 0) * 100) / 100).toLocaleString('fa-IR') + '٪'; }
function setupFunds() {
  funds = FundWatch.create({
    fetch: (url, o) => net.fetch(url, Object.assign({ bypassCustomProtocolHandlers: true }, o)),
    file: path.join(app.getPath('userData'), 'fundwatch-state.json'),
    version: 'Altis ' + app.getVersion(), source: 'altis', catchUp: 20,
    publish: (p, text, msg) => (relay && relay.hasToken() ? relay.putFile(p, text, msg) : Promise.reject(new Error('توکن GitHub ثبت نشده است؛ نتیجه فقط در اعلان‌های همین رایانه دیده می‌شود'))),
    defer: async () => {
      const r = await net.fetch(FW_RAW + '?t=' + Date.now(), { bypassCustomProtocolHandlers: true, signal: AbortSignal.timeout(20000) });
      if (!r.ok) return null;
      const j = await r.json(), at = Date.parse((j.status && j.status.pubAt) || j.at || '');
      // the cloud run (BrsApi, fund-watch.yml) publishes four times a trading day; Altis steps aside while its file is less than 26 hours old
      return j.src === 'server' && j.by !== 'seed' && at && Date.now() - at < 26 * 36e5 ? 'پیگیری ابری (BrsApi) همین فایل را به‌روز نگه می‌دارد' : null;
    },
    onEvents: fundsNotify
  });
  if (!process.env.MKT_SMOKE) funds.start();
}
function fundsNotify(list) {
  if (!Notification.isSupported()) return;
  const T = {}; for (const t of funds.snapshot().targets) T[t.id] = t.label;
  const one = (e) => (FW_KIND[e.kind] || e.kind) + ' · ' + (e.s || e.n || '') + (e.kind === 'report' ? '' : ' · ' + pct(e.pctPrev) + ' ← ' + pct(e.pct));
  const groups = {}; for (const e of list) (groups[e.t] = groups[e.t] || []).push(e);
  for (const t of Object.keys(groups)) {
    const L = groups[t];
    const n = new Notification({ title: 'Altis · ' + (T[t] || t), body: (L.length <= 3 ? L.map(one).join('\n') : L.length + ' تغییر تازه در فهرست سهامداران؛ برای دیدن همه، اینجا را بزنید.') + '\nاطلاع‌رسانی است، نه دستور معامله.' });
    n.on('click', () => fundsPage());
    n.show();
  }
}
function fundsPage() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore(); win.show(); win.focus();
  win.loadURL(R.SITE + '#/fw').catch(() => {});
}
function fundsNow() {
  const w = win && !win.isDestroyed() ? win : null;
  if (!funds) return;
  if (funds.busy()) return dialog.showMessageBox(w, { type: 'info', title: TITLE, message: 'بررسی صندوق‌ها همین حالا در جریان است.', detail: fundsText(funds.state()) }).catch(() => {});
  dialog.showMessageBox(w, { type: 'info', title: TITLE, message: 'بررسی صندوق‌ها شروع شد.', detail: 'بار اول همهٔ نمادها خوانده می‌شود (حدود ۱۵ تا ۲۰ دقیقه). فیلترشکن باید خاموش باشد. نتیجه در صفحهٔ «پیگیری اهرم و موج» و در اعلان‌ها می‌آید.' }).catch(() => {});
  funds.check().then(() => fundsInfo(), (e) => dialog.showMessageBox(w, { type: 'warning', title: TITLE, message: 'بررسی صندوق‌ها انجام نشد.', detail: String(e && e.message || e) }).catch(() => {}));
}
function fundsText(S) {
  const st = S.status || {}, L = [];
  const sc = st.scan, wt = st.watch, q = st.quick;
  const nw = st.scanNow; if (nw && funds.busy()) L.push('همین حالا در حال خواندن ' + (nw.kind === 'scan' ? 'همهٔ نمادها' : 'شرکت‌های زیر نظر') + ': ' + nw.done + ' از ' + nw.of + ' نماد (' + Math.floor(nw.done / Math.max(1, nw.of) * 100) + '٪)' + (nw.failed ? '، ' + nw.failed + ' نماد باز نشد' : ''));
  L.push(sc ? 'آخرین خواندن کامل: ' + sc.at + ' · ' + sc.ok + ' از ' + sc.asked + ' نماد' + (sc.err ? ' · خطا: ' + sc.err : ' · ' + (sc.events || 0) + ' تغییر') : 'خواندن کامل هنوز انجام نشده است.');
  if (wt) L.push('آخرین بررسی شرکت‌های زیر نظر: ' + wt.at + ' · ' + wt.ok + ' از ' + wt.asked + (wt.err ? ' · خطا: ' + wt.err : ' · ' + (wt.events || 0) + ' تغییر'));
  if (q) L.push('آخرین بررسی فهرست تغییرات بازار: ' + q.at + (q.err ? ' · خطا: ' + q.err : ' · ' + q.events + ' تغییر'));
  if (st.pubAt) L.push('آخرین انتشار برای صفحه و ربات: ' + st.pubAt);
  if (st.deferred) L.push('انتشار با سرور داخل ایران است: ' + st.deferred.why);
  if (st.pubErr) L.push('خطای انتشار: ' + st.pubErr + (/401|403|نپذیرفت|اجازه نداد/.test(st.pubErr) ? ' (از منو «فرستادن دادهٔ بازار به Altis» ← «ثبت توکن GitHub…»)' : ''));
  L.push('', 'وقتی Altis باز است هر ۳۰ دقیقه بررسی می‌کند. فهرست سهامداران TSETMC فقط دارندگان حدود یک درصد و بیشتر را نشان می‌دهد و مدتی بعد از معامله به‌روز می‌شود.');
  return L.join('\n');
}
function fundsInfo() {
  if (!funds) return;
  dialog.showMessageBox(win && !win.isDestroyed() ? win : null, { type: 'info', title: TITLE, message: 'پیگیری اهرم و موج', detail: fundsText(funds.state()) }).catch(() => {});
}

// ---- data relay (relay.js): this computer reads TSETMC and TGJU from Iran and sends them to the cloud engine ----
function setupRelay() {
  relay = Relay.create({
    redirect: redirectOf,
    fetch: (url, o) => net.fetch(url, Object.assign({ bypassCustomProtocolHandlers: true }, o)),
    dir: path.join(app.getPath('userData'), 'relay'),
    version: app.getVersion(),
    safe: { available: () => safeStorage.isEncryptionAvailable(), encrypt: (s) => safeStorage.encryptString(s), decrypt: (b) => safeStorage.decryptString(b) },
    onProgress: relayShown,
    onAuthFail: tokenNotice,
    onQuick: (q) => { if (listWatch) listWatch.onQuick(q); }
  });
  // the page shows the real stage of the next list with this (market/chain.js); no token and no file path in it
  ipcMain.handle('relay:brief', (e) => (fromPlatform(e) ? relay.brief() : null));
  listWatch = ListWatch.create({ fetch: (url, o) => net.fetch(url, Object.assign({ bypassCustomProtocolHandlers: true }, o)), brief: () => relay.brief(), file: path.join(app.getPath('userData'), 'relay', 'notices.json'), notify: listNotice });
  if (!process.env.MKT_SMOKE) { listWatch.start(); powerMonitor.on('resume', () => relay.wake()); }
  ipcMain.handle('relay:progress', (e) => {
    if (!progWin || progWin.isDestroyed() || e.sender !== progWin.webContents) return null;
    return relay.status();
  });
  ipcMain.handle('relay:token', (e, t) => {
    if (!tokenWin || tokenWin.isDestroyed() || e.sender !== tokenWin.webContents) return { ok: false, why: 'نامعتبر' };
    return relay.setToken(t).then(() => { setTimeout(() => relay.cycle().catch(() => {}), 3000); return { ok: true }; }, (x) => ({ ok: false, why: String(x && x.message || x) }));
  });
  if (!process.env.MKT_SMOKE) relay.start();
  // a token GitHub refused earlier (before this start) is shown again a minute after the app opens
  const ae = relay.status().authErr; if (ae && !process.env.MKT_SMOKE) setTimeout(() => tokenNotice(ae.why, ae.status), 60e3);
}
// GitHub refused the saved token: one Windows notice (at most every 6 hours); a click opens «ثبت توکن GitHub…».
// Until a new token is saved nothing reaches the page, the iPhone app or the bot: market data, Codal and the fund watch.
let tokenNoticeAt = 0;
function listNotice(x) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title: x.title, body: x.body });
  n.on('click', () => { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.focus(); } });
  n.show();
}
function tokenNotice(why) {
  if (Date.now() - tokenNoticeAt < 6 * 36e5 || !Notification.isSupported()) return;
  tokenNoticeAt = Date.now();
  const n = new Notification({ title: 'Altis · توکن GitHub کار نمی‌کند', body: String(why || '') + '\nتا توکن تازه ثبت نشود، دادهٔ بازار، کدال و پیگیری صندوق‌ها برای صفحه و ربات فرستاده نمی‌شود. برای ثبت توکن اینجا را بزنید.' });
  n.on('click', () => relayToken());
  n.show();
}
function relayToken() {
  if (tokenWin && !tokenWin.isDestroyed()) { tokenWin.focus(); return; }
  tokenWin = new BrowserWindow({ width: 560, height: 500, parent: win && !win.isDestroyed() ? win : undefined, modal: false, title: TITLE, backgroundColor: BG, autoHideMenuBar: true, resizable: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, preload: path.join(__dirname, 'relay-preload.js') } });
  tokenWin.setMenu(null);
  tokenWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  tokenWin.webContents.on('will-navigate', (e) => e.preventDefault());
  tokenWin.on('closed', () => { tokenWin = null; });
  tokenWin.loadFile(path.join(__dirname, 'relay-token.html')).catch(() => {});
}
// the taskbar button shows how much of the market read (or of the option history) is done; the Codal history keeps it while it runs
const RELAY_BUSY = { names: 1, index: 1, ref: 1, options: 1, send: 1, start: 1, search: 1, rows: 1, check: 1 };
function relayShown(p) {
  if (!win || win.isDestroyed()) return;
  if (history) { const h = history.status(); if (h.on && h.phase !== 'done') return; }
  const m = p && p.market, b = p && p.back;
  const job = m && RELAY_BUSY[m.step] ? m : b && RELAY_BUSY[b.step] ? b : null;
  if (!job) { win.setProgressBar(-1); return; }
  win.setProgressBar(job.of > 0 && (job.step === 'names' || job.step === 'search' || job.step === 'rows') ? Math.max(0.01, Math.min(1, job.done / job.of)) : 2, { mode: job.of > 0 ? 'normal' : 'indeterminate' });
}
function relayProgress() {
  if (progWin && !progWin.isDestroyed()) { progWin.focus(); return; }
  progWin = new BrowserWindow({ width: 520, height: 640, parent: win && !win.isDestroyed() ? win : undefined, modal: false, title: TITLE, backgroundColor: BG, autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, preload: path.join(__dirname, 'relay-preload.js') } });
  progWin.setMenu(null);
  progWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  progWin.webContents.on('will-navigate', (e) => e.preventDefault());
  progWin.on('closed', () => { progWin = null; });
  progWin.loadFile(path.join(__dirname, 'relay-progress.html')).catch(() => {});
}
function relayText(s) {
  const L = [s.token ? 'توکن: ثبت شده' : 'توکن: ثبت نشده (از همین منو «ثبت توکن GitHub…»)'];
  if (s.busy) L.push('همین حالا در حال خواندن یا فرستادن است.');
  if (s.read) L.push('آخرین خواندن: جلسهٔ ' + s.read.session + ' · ' + s.read.ok + ' از ' + s.read.asked + ' نماد' + (s.read.failed ? ' (' + s.read.failed + ' نماد باز نشد)' : '') + ' · ' + s.read.at +
    (s.read.depth ? ' · فقط ' + s.read.depth + ' جلسهٔ آخر هر نماد' + (s.read.panelLast ? ' (Altis تا ' + s.read.panelLast + ' را دارد)' : '') : '') + (s.read.kept ? ' · ' + s.read.kept + ' نماد از خواندن قبلی نگه داشته شد' : ''));
  const pm = s.progress && s.progress.market;
  if (s.busy && pm && pm.step === 'names' && pm.of) L.push('خواندن همین حالا: ' + pm.done + ' از ' + pm.of + ' نماد (' + Math.floor(pm.done / pm.of * 100) + '٪)');
  if (s.quick) L.push('آخرین خواندن سریع: جلسهٔ ' + s.quick.session + ' فرستاده شد · ' + s.quick.at + (s.quick.engineStarted ? ' · موتور ابری شروع شد' : ''));
  if (s.quickErr) L.push('خطای خواندن سریع (' + s.quickErr.at + '): ' + s.quickErr.why);
  if (s.readErr) L.push('خطای خواندن (' + s.readErr.at + '): ' + s.readErr.why);
  if (s.pending) L.push('در انتظار فرستادن: ' + s.pending);
  if (s.sent) L.push('آخرین فرستادن: جلسهٔ ' + s.sent.session + ' · ' + s.sent.at + (s.sent.engineStarted ? ' · موتور ابری شروع شد' : ''));
  if (s.sendErr) L.push('خطای فرستادن (' + s.sendErr.at + '): ' + s.sendErr.why);
  if (s.authErr) L.push('⚠️ ' + s.authErr.why + ' (از منو «ثبت توکن GitHub…»)');
  const b = s.back;
  if (b) {
    L.push('', 'تاریخچهٔ اختیار معامله (برای آزمون روی قیمت‌های گذشته): ' + (b.done ? 'کامل خوانده شد' : 'در حال خواندن، ' + b.left + ' مورد مانده') + ' · ' + b.at);
    L.push('قراردادها: ' + b.contracts + ' (فعال ' + b.live + '، سررسیدشده ' + b.expired + '، با قیمت ' + b.withRows + ') · ردیف‌های روزانه: ' + b.rows + (b.first ? ' · از ' + b.first : ''));
    const bs = b.bySource || {};
    L.push('جست‌وجوی قراردادهای سررسیدشده: TSETMC جدید ' + (bs.cdn ? bs.cdn.expired : 0) + ' قرارداد' + (bs.cdn && bs.cdn.err ? ' (' + bs.cdn.err + ' خطا)' : '') + ' · TSETMC قدیم ' + (bs.old ? bs.old.expired : 0) + ' قرارداد' + (bs.old && bs.old.err ? ' (' + bs.old.err + ' خطا)' : ''));
    if (b.rowsFrom) L.push('قیمت روزانه از TSETMC جدید: ' + b.rowsFrom.cdn + ' قرارداد · از TSETMC قدیم: ' + b.rowsFrom.old + ' قرارداد');
    if (b.check && b.check.contracts) L.push('مقایسهٔ دو منبع: ' + b.check.contracts + ' قرارداد، ' + b.check.same + ' از ' + b.check.rows + ' ردیف یکسان');
  }
  if (s.backErr) L.push('خطای خواندن تاریخچه (' + s.backErr.at + '): ' + s.backErr.why);
  if (s.backPending) L.push('تاریخچه در انتظار فرستادن: ' + s.backPending);
  if (s.backSent) L.push('آخرین فرستادن تاریخچه: ' + s.backSent.at + (s.backSent.testStarted ? ' · آزمون ابری شروع شد' : ''));
  if (s.backSendErr) L.push('خطای فرستادن تاریخچه (' + s.backSendErr.at + '): ' + s.backSendErr.why);
  L.push('یک دقیقه بعد از ساعت ۱۳ قیمت‌های جلسه را سریع می‌خواند و می‌فرستد و بعد خواندن کامل را انجام می‌دهد؛ اگر نشد هر چند دقیقه دوباره تلاش می‌کند. برای خواندن بورس فیلترشکن باید خاموش باشد.');
  return L.join('\n');
}
function relayInfo() {
  if (!relay) return;
  dialog.showMessageBox(win && !win.isDestroyed() ? win : null, { type: 'info', title: TITLE, message: 'فرستادن دادهٔ بازار به Altis', detail: relayText(relay.status()) }).catch(() => {});
}
function relayNow() {
  if (!relay) return;
  if (!relay.hasToken()) return relayToken();
  relayProgress();
  relay.cycle({ history: false }).then((r) => {
    const s = relay.status(), bad = r.readErr || r.sendErr;
    dialog.showMessageBox(win && !win.isDestroyed() ? win : null, { type: bad ? 'warning' : 'info', title: TITLE,
      message: r.sent ? 'داده خوانده و فرستاده شد.' : r.skipped ? r.skipped : bad ? 'کار کامل نشد.' : 'انجام شد.', detail: relayText(s) }).catch(() => {});
  }).catch(() => {});
}
function relayBack() {
  if (!relay) return;
  if (!relay.hasToken()) return relayToken();
  dialog.showMessageBox(win && !win.isDestroyed() ? win : null, { type: 'info', title: TITLE, message: 'خواندن تاریخچهٔ اختیار معامله شروع شد.',
    detail: 'هر بار تا ۲۵ دقیقه می‌خواند و دفعهٔ بعد از همان‌جا ادامه می‌دهد. پیشرفت در پنجرهٔ «پیشرفت خواندن» دیده می‌شود. وقتی کامل شد، خودش فایل را می‌فرستد و آزمون ابری را شروع می‌کند. برنامه هر ۳۰ دقیقه هم خودش ادامه می‌دهد.' }).catch(() => {});
  relayProgress();
  relay.backNow().then((r) => {
    const s = relay.status(), done = r.backSent || (r.back && r.back.done);
    dialog.showMessageBox(win && !win.isDestroyed() ? win : null, { type: 'info', title: TITLE,
      message: r.backSent ? 'تاریخچه خوانده و فرستاده شد.' : r.backSkipped ? r.backSkipped : done ? 'تاریخچه کامل خوانده شد.' : 'بخشی خوانده شد؛ ادامه خودکار است.', detail: relayText(s) }).catch(() => {});
  }, (e) => {
    dialog.showMessageBox(win && !win.isDestroyed() ? win : null, { type: 'warning', title: TITLE, message: 'خواندن تاریخچه کامل نشد.', detail: String(e && e.message || e) + '\n\n' + relayText(relay.status()) }).catch(() => {});
  });
}
function relayClear() {
  if (!relay) return;
  dialog.showMessageBox(win && !win.isDestroyed() ? win : null, { type: 'question', title: TITLE, buttons: ['پاک کن', 'انصراف'], defaultId: 1, cancelId: 1, message: 'توکن GitHub از این رایانه پاک شود؟', detail: 'بعد از آن چیزی فرستاده نمی‌شود تا دوباره توکن ثبت کنید.' })
    .then((r) => { if (r.response === 0) relay.clearToken(); }).catch(() => {});
}

function tehranClock(t) {
  try { return new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' }).format(new Date(t)); }
  catch (e) { const d = new Date(t + 3.5 * 36e5); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); }
}
function codalNow() {
  const w = win && !win.isDestroyed() ? win : null;
  if (!codal) return;
  // while Codal limits this computer (HTTP 429) the app sends nothing; say until when, instead of trying again
  const hold = codal.limitedUntil ? codal.limitedUntil() : 0;
  if (hold) {
    dialog.showMessageBox(w, { type: 'info', title: TITLE, message: 'کدال فعلاً درخواست تازه نمی‌پذیرد.',
      detail: 'کدال تعداد درخواست‌های این کامپیوتر را محدود کرده است (HTTP 429 یا کد امنیتی). مشکل از اینترنت، IP یا فیلترشکن نیست. برنامه تا حدود ساعت ' + tehranClock(hold) + ' چیزی به کدال نمی‌فرستد و بعد خودش دوباره می‌خواند.' }).catch(() => {});
    return;
  }
  codal.now().then(() => {
    const s = codal.status();
    const ok = s.reach === 'ok', j = (s.journal || [])[0];
    const last = j ? '\nآخرین پاسخ کدال: ' + tehranClock(j.t) + ' · ' + j.code + (j.n != null ? ' · ' + j.n : '') : '';
    dialog.showMessageBox(w, { type: ok ? 'info' : 'warning', title: TITLE,
      message: ok ? 'کدال خوانده شد.' : 'کدال جواب نداد.',
      detail: (ok ? ('سهم‌های خوانده‌شده: ' + s.coverage.read + ' از ' + s.coverage.universe + ' · با EPS از صورت مالی: ' + s.coverage.withEps + ' · در نوبت: ' + s.coverage.waiting + ' · اطلاعیه‌ها: ' + s.letters) : ((s.why || '') + (s.holdUntil ? ' خواندن دوباره: حدود ساعت ' + tehranClock(Date.parse(s.holdUntil)) + '.' : ''))) + last }).catch(() => {});
  }).catch(() => {});
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });

app.whenReady().then(() => {
  app.setAppUserModelId('ir.amir.marketwatch');
  const ses = session.defaultSession;
  // the platform asks for nothing on this computer: no camera, microphone, place or notifications
  ses.setPermissionRequestHandler((wc, perm, cb) => cb(false));
  // TSETMC answers carry a CORS header in this app, so symbol pages read the market straight from Iran; so do ipo.tse.ir and listing.ifb.ir, for IPO Desk
  ses.webRequest.onHeadersReceived({ urls: R.TSE_HOSTS.concat(R.IPO_HOSTS).map((h) => 'https://' + h + '/*') }, (d, cb) => {
    cb({ responseHeaders: R.corsHost(d.url) ? R.withCors(d.responseHeaders) : d.responseHeaders });
  });
  buildMenu();
  setupCodal();
  createMain();
  setupHistory();
  setupRelay();
  setupFunds();
  if (!process.env.MKT_SMOKE) updater = setupUpdates();
});

app.on('before-quit', () => { quitting = true; if (history) history._save(); if (codal) codal.stop(); if (relay) relay.stop(); if (listWatch) listWatch.stop(); if (funds) funds.stop(); });
app.on('window-all-closed', () => app.quit());
