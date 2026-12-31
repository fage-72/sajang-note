/* 플라이컷 FlyCut — service worker (network first, offline fallback) */
const CACHE = 'flycut-v1';
const ASSETS = [
  './', './index.html', './css/style.css?v=2', './js/app.js?v=2',
  './js/i18n.js?v=2', './js/path.js?v=2', './js/renderer.js?v=2', './js/depth-ai.js?v=2',
  './manifest.webmanifest',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
  './assets/demo-living.jpg', './assets/demo-dining.jpg',
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== 'flycut-model-v1').map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // the AI model and ORT wasm are cached explicitly by the app (Cache Storage / HTTP cache)
  if (url.pathname.includes('/models/') || url.pathname.includes('/vendor/')) return;
  e.respondWith(
    fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(req).then((m) => m || (req.mode === 'navigate' ? caches.match('./index.html') : undefined)))
  );
});
