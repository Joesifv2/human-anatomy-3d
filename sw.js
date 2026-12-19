// Offline + self-updating app. Page code and data: network first (always newest when online), saved copy offline.
// 3D models and libraries: saved copy first (fast), refreshed in the background.
const CACHE = 'anatomy-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || !(u.origin === location.origin || /(^|\.)(jsdelivr\.net|gstatic\.com|rsms\.me)$/.test(u.hostname))) return;
  const heavy = /\.(glb|woff2?)$/.test(u.pathname) || u.origin !== location.origin;
  e.respondWith(caches.open(CACHE).then(async c => {
    const saved = await c.match(r, { ignoreSearch: u.origin === location.origin }); // ?v=… links still work offline
    const net = fetch(r).then(res => { if (res.ok) c.put(r, res.clone()); return res; });
    if (heavy && saved) { e.waitUntil(net.catch(() => {})); return saved; }
    return net.catch(() => saved || Response.error());
  }));
});
