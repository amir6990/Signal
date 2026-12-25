/* Altis · service worker: the page itself works offline; the market data is always read from the network first,
   and the last copy is shown only when the network fails. */
const C = 'market-35', SHELL = ['./', 'index.html', 'app.css?v=14', 'jcal.js?v=1', 'bondcore.js?v=1', 'xlsx.js?v=3', 'app.js?v=14', 'pages.js?v=13', 'ta.js?v=4', 'optstrat.js?v=2', 'options.js?v=5', 'funds.js?v=6', 'fundwatch.js?v=5', 'commodity.js?v=5', 'fundamental.js?v=6', 'forecast.js?v=12', 'bonds.js?v=4', 'export.js?v=1', 'relaycore.js?v=2', 'relay.js?v=1', 'vendor/lightweight-charts-4.2.3.js', 'manifest.webmanifest', 'icons/icon-192.png',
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
