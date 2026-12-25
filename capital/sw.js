/* کار آفلاین: فایل‌های اپ از حافظهٔ دستگاه خوانده می‌شود */
const V = 'ci-v4';
const CORE = ['./', './index.html', './data.js', './calc.js', './fx.js', './xl.js', './live.js', './vendor/exceljs.min.js', './logic.js', './app.js', './manifest.webmanifest', './icons/icon-192.png', './icons/apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // فونت: اول از حافظه، وگرنه از اینترنت و ذخیره
  if (/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) {
    e.respondWith(caches.open(V).then(c => c.match(e.request).then(r => r || fetch(e.request).then(n => { c.put(e.request, n.clone()); return n; }).catch(() => r))));
    return;
  }
  if (u.origin !== location.origin) return;
  // داده‌های بورس اینجا ذخیره نمی‌شوند تا دادهٔ قدیمی به‌جای دادهٔ تازه نشان داده نشود؛ اپ خودش آخرین دادهٔ درست را با تاریخش نگه می‌دارد
  if (/\/data\//.test(u.pathname)) return;
  // فایل‌های اپ: اول از اینترنت تا نسخهٔ جدید برسد، وگرنه از حافظه
  e.respondWith(fetch(e.request).then(n => { const cp = n.clone(); caches.open(V).then(c => c.put(e.request, cp)); return n; }).catch(() => caches.match(e.request).then(r => r || caches.match('./index.html'))));
});
