// Selalu mengambil versi terbaru dari internet. Salinan hanya dipakai saat offline.
const CACHE = 'catatan-service-v1';
const FILE = ['./', './index.html', './css/style.css', './js/config.js', './js/app.js', './manifest.json', './ikon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILE)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  // Alamat Google tidak disentuh, hanya file halaman masuk ini.
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then((r) => {
      if (r.ok) { const salinan = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, salinan))); }
      return r;
    }).catch(() => caches.match(e.request).then((r) => r || Response.error()))
  );
});
