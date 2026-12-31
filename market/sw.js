/* Altis · service worker: the page itself works offline; the market data is always read from the network first,
   and the last copy is shown only when the network fails. */
const C = 'market-57', SHELL = ['./', 'index.html', 'app.css?v=22', 'jcal.js?v=3', 'chain.js?v=2', 'bondcore.js?v=1', 'xlsx.js?v=3', 'livecore.js?v=2', 'app.js?v=19', 'live.js?v=3', 'pages.js?v=16', 'verdict.js?v=6', 'medium.js?v=7', 'trend.js?v=1', 'ta.js?v=4', 'optstrat.js?v=2', 'options.js?v=5', 'funds.js?v=6', 'fundwatch.js?v=5', 'commodity.js?v=5', 'fundamental.js?v=9', 'forecast.js?v=27', 'bonds.js?v=4', 'flow.js?v=3', 'export.js?v=2', 'relaycore.js?v=4', 'phonecore.js?v=3', 'relay.js?v=3', 'vendor/lightweight-charts-4.2.3.js', 'manifest.webmanifest', 'icons/icon-192.png',
  'fonts/plex-arabic-400-arabic.woff2', 'fonts/plex-arabic-400-latin.woff2', 'fonts/plex-arabic-500-arabic.woff2', 'fonts/plex-arabic-500-latin.woff2'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(C).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.includes('/data/')) {
    const key = u.origin + u.pathname;
    e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(C).then((c) => c.put(key, cp)); } return r; }).catch(() => caches.match(key)));
    return;
  }
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(C).then((c) => c.put(e.request, cp)); } return r; }).catch(() => caches.match(e.request)));
});

/* The reminder after each session (scripts/market/nudge.mjs, Web Push). iOS wakes this worker for a few seconds, also when the phone is
 * locked; in them it reads the session from TSETMC and sends it to the cloud engine (phonecore.js), so nothing has to be open and the PC
 * can be off. A notification is required for every push (WebKit ends the subscription of an app that stays silent), so it says what
 * happened; a tap opens Altis, which does the same read again. WebKit gives a push about 30 seconds, so the notification is
 * shown after 22 at the latest, and the shareholder lists for the fund watch are read only when time is left. */
importScripts('jcal.js?v=3', 'bondcore.js?v=1', 'livecore.js?v=2', 'relaycore.js?v=4', 'phonecore.js?v=3');
const PUSH_MS = 22e3;
async function onPush() {
  const P = self.AltisPhone, t0 = Date.now(), f = (u, o) => fetch(u, o); let R = null, late = false;
  const work = (async () => {
    const [token, last] = await Promise.all([P.box.get('token'), P.box.get('last')]);
    const r = await P.session({ fetch: f, token, app: 'altis-push', last: last && last.session, quick: true, ms: 12e3 });
    if (r.code === 'sent') await P.box.set('last', { session: r.session, at: Date.now(), by: 'push', name: r.name });
    await P.box.set('push', { at: t0, ms: Date.now() - t0, code: r.code, session: r.session || null, text: r.text, why: r.why || null, late });
    return r;
  })().catch((e) => ({ code: 'error', text: 'خواندن انجام نشد: ' + String(e && e.message || e).slice(0, 100) }));
  R = await Promise.race([work, new Promise((ok) => setTimeout(() => { late = true; ok({ code: 'slow', text: 'خواندن از TSETMC طول کشید.' }); }, PUSH_MS))]);
  const good = R.code === 'sent' || R.code === 'dup', calm = good || R.code === 'notrade' || R.code === 'open';
  await self.registration.showNotification(good ? 'Altis · دادهٔ بورس رسید' : calm ? 'Altis · چیزی برای فرستادن نبود' : 'Altis · دادهٔ امروز هنوز نرسیده', {
    body: R.text + (calm ? '' : ' Altis را باز کنید تا دوباره بخواند.'), tag: 'altis-data', renotify: false, icon: 'icons/icon-192.png', lang: 'fa', dir: 'rtl', data: { url: './' } }).catch(() => {});   // no permission any more: the send still counts
  if (R.code === 'slow') await work;                      // the send may still finish while the worker is awake
  if (Date.now() - t0 < 14e3 && (good || R.code === 'notrade')) {
    try {
      const [token, at] = await Promise.all([P.box.get('token'), P.box.get('fundsAt')]); if (!token || Date.now() - (at || 0) < 3 * 36e5) return;
      const [fw, all] = await Promise.all(['../hub/data/fundwatch.json', 'data/all.json'].map((u) => fetch(u + '?t=' + Date.now(), { cache: 'no-store' }).then((r) => r.json())));
      const x = await P.funds({ fetch: f, token, names: P.fundNames(fw, all), session: R.session, workers: 6, quick: true });
      if (x.code === 'sent') await P.box.set('fundsAt', Date.now());
    } catch (e) { /* the page reads them when it is opened */ }
  }
}
self.addEventListener('push', (e) => { e.waitUntil(onPush()); });
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((L) => { const w = L.filter((c) => c.url.indexOf('/market/') >= 0)[0]; return w ? w.focus() : self.clients.openWindow('./'); }));
});
