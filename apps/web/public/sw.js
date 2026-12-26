// Network first, falling back to the last copy, so updates arrive and the app still opens offline.
const CACHE = 'vanishar-v2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  e.respondWith(fetch(request).then((r) => {
    if (r.ok) { const copy = r.clone(); void caches.open(CACHE).then((c) => c.put(request, copy)); }
    return r;
  }).catch(async () => (await caches.match(request)) ?? Response.error()));
});
