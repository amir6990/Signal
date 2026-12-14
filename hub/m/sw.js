/* Finance Hub · iPhone web app service worker.
 * The page: network first (so a new version shows on the next opening). App files: versioned (?v=), served from the cache.
 * Data (../data/*): network first, the last copy when offline.
 * Push (once switched on): every push shows a notification, as iOS requires; a tap opens the Action desk. */
const V = 'hubm-8';
const SHELL = ['./', './index.html', './app.js?v=8', './app.css?v=8', './market.js?v=8', './market.css?v=8', '../js/core/symta.js?v=8', './manifest.webmanifest', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('hubm-') && k !== V && k !== V + '-data').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return; const u = new URL(r.url); if (u.origin !== location.origin) return;
  if (u.pathname.includes('/data/')) {   // network first; the cache key drops the ?t= cache-buster
    const key = u.origin + u.pathname;
    e.respondWith(fetch(r).then(res => { if (res.ok) { const cp = res.clone(); caches.open(V + '-data').then(c => c.put(key, cp)); } return res; })
      .catch(() => caches.open(V + '-data').then(c => c.match(key)).then(m => m || Response.error())));
    return;
  }
  if (r.mode === 'navigate') {   // the page itself: network first, so a new version shows on the next opening; the cached copy offline
    e.respondWith(fetch(r).then(res => { if (res.ok) { const cp = res.clone(); caches.open(V).then(c => c.put('./index.html', cp)); } return res; })
      .catch(() => caches.open(V).then(c => c.match('./index.html')).then(m => m || Response.error())));
    return;
  }
  e.respondWith(caches.open(V).then(c => c.match(r).then(m => {
    const net = fetch(r).then(res => { if (res.ok && res.type === 'basic') c.put(r, res.clone()); return res; }).catch(() => m);
    return m || net;
  })));
});
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: 'فایننس هاب', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'فایننس هاب', { body: d.body || '', tag: d.tag || 'hub', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: d.murl || './#/desk' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const url = new URL((e.notification.data && e.notification.data.url) || './#/desk', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => { for (const c of cs) if (c.url.startsWith(self.registration.scope)) { c.navigate(url); return c.focus(); } return self.clients.openWindow(url); }));
});
