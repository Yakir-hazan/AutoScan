const VERSION = 'autoscan-v7';
const CORE = ['index.html','scan.html','confirm.html','vehicle.html','vehicle-history.html','checks.html','scans.html','settings.html','manifest.json','sw-register.js','autoscan.js','images/hero.jpg','images/scan-bg.jpg','images/vehicle.jpg','icons/icon-192.png','icons/icon-512.png','icons/icon-180.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== VERSION).map(n => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const url = new URL(r.url);
  if (url.hostname === 'data.gov.il' || url.pathname.startsWith('/api/')) return; // never cache live data
  const sameOrigin = url.origin === location.origin;
  // Same-origin pages: network first, fall back to cache. External (Tailwind/fonts): stale-while-revalidate.
  if (sameOrigin) {
    e.respondWith(fetch(r).then(res => { const cp = res.clone(); caches.open(VERSION).then(c => c.put(r, cp)); return res; }).catch(() => caches.match(r, { ignoreSearch: true })));
  } else {
    e.respondWith(caches.open(VERSION).then(c => c.match(r).then(hit => { const net = fetch(r).then(res => { c.put(r, res.clone()); return res; }).catch(() => hit); return hit || net; })));
  }
});
