/* Altis Macro · works offline; data/latest.json is always read from the network first. */
const C = 'altis-macro-fddc1ef2', SHELL = ["./", "index.html", "app.css?v=fddc1ef2", "xlsx.js?v=fddc1ef2", "engine.js?v=fddc1ef2", "content.js?v=fddc1ef2", "data.js?v=fddc1ef2", "app.js?v=fddc1ef2", "manifest.webmanifest", "icons/icon-192.png", "fonts/plex-arabic-400-arabic.woff2", "fonts/plex-arabic-400-latin.woff2", "fonts/plex-arabic-500-arabic.woff2", "fonts/plex-arabic-500-latin.woff2"];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(C).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('altis-macro-') && x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const key = u.pathname.includes('/data/') ? u.origin + u.pathname : e.request;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(C).then((c) => c.put(key, cp)); } return r; }).catch(() => caches.match(key).then((m) => m || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
