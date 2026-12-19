/* Service worker: cache tampilan biar web kebuka walau offline. API gak pernah di-cache. */
const CACHE = 'yumi-v2.7.0';
const SHELL = ['./', 'index.html', 'style.css', 'script.js', 'config.js', 'firebase.js', 'admin.html', 'admin.js', 'tools.html', 'tools.js', 'manifest.json', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/avatar.jpg'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.startsWith('/api/') || u.origin !== location.origin) return;
  // network dulu (biar update langsung kepake), cache kalau offline
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); if (r.ok) caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
