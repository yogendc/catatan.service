// File aplikasi selalu diambil versi terbarunya. Salinan dipakai saat offline.
// Data service tidak disimpan di sini, karena permintaan ke Google tidak disentuh.
const CACHE = 'catatan-service-v2';
const FILE = [
  './', './css/style.css', './js/config.js', './js/app.js', './manifest.json', './ikon-192.png',
  './vendor/bootstrap.min.css', './vendor/bootstrap-icons.min.css', './vendor/bootstrap.bundle.min.js', './vendor/chart.umd.js',
  './vendor/fonts/plus-jakarta-sans.woff2'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILE.map((f) => new Request(f, { cache: 'reload' })))));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});

async function dariInternet(minta) {
  const r = await fetch(minta, { cache: 'no-cache' });
  if (r.ok) (await caches.open(CACHE)).put(minta, r.clone());
  return r;
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  if (e.request.url.includes('/versi.json')) return; // selalu dari internet, supaya hasil cek versi benar
  const cari = () => caches.match(e.request, { ignoreSearch: true });
  // Pustaka di folder vendor tidak berubah, jadi salinannya langsung dipakai agar cepat.
  if (e.request.url.includes('/vendor/')) e.respondWith(cari().then((r) => r || dariInternet(e.request)));
  else e.respondWith(dariInternet(e.request).catch(() => cari().then((r) => r || Response.error())));
});
