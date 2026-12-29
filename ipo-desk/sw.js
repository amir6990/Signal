/* offline cache for IPO Desk; data/ipo-live.* and the Signal repo's published data files are always fetched fresh when online */
const C='ipo-desk-20261229b';const CORE=['./','index.html','manifest.webmanifest','data/ipo-data.js?v=20261229b','data/ipo-guide.js?v=20261229b','data/ipo-repo.js?v=20261229b','data/ipo-detail.js?v=20261229b','data/ipo-path.js?v=20261229b','present.html','vendor/vazirmatn-var-arabic.woff2','vendor/vazirmatn-var-latin.woff2','vendor/exceljs.min.js?v=20261229b','icons/icon-180.png','icons/icon-192.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
 if(/ipo-live\.|\/hub\/data\/|\/market\/data\//.test(u.pathname)){e.respondWith(fetch(e.request).then(r=>{const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp));return r}).catch(()=>caches.match(e.request)));return}
 e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(n=>{const cp=n.clone();caches.open(C).then(c=>c.put(e.request,cp));return n})))});
