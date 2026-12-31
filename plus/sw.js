const C = 'altis-plus-1', M = '../macro/', F = ['./', 'manifest.webmanifest', M + 'index.html', M + 'icons/icon-192.png', 'a.json'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(C).then((c) => c.addAll(F)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('altis-plus-') && x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
const net = (r) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('slow')), 9000); fetch(r).then((x) => { clearTimeout(t); ok(x); }, (y) => { clearTimeout(t); no(y); }); });
self.addEventListener('fetch', (e) => {
  const q = e.request, u = new URL(q.url); if (q.method !== 'GET' || u.origin !== location.origin) return;
  const key = q.mode === 'navigate' ? self.registration.scope : u.origin + u.pathname;
  e.respondWith(net(q).then((n) => { if (n.ok) { const c = n.clone(); caches.open(C).then((x) => x.put(key, c)); } return n; }).catch(() => caches.open(C).then((x) => x.match(key)).then((m) => m || Response.error())));
});
