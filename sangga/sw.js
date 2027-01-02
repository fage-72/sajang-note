/* 상가온 (SANGGA ON) — service worker (scope: /sangga/ · 같은 오리진만 · 네트워크 우선 + 오프라인 폴백) */
const CACHE = 'sanggaon-v2';
const ASSETS = [
  './', './index.html',
  './css/style.css?v=2',
  './js/data.js?v=2', './js/api.js?v=1', './js/auth-provider.js?v=2', './js/app.js?v=2',
  './vendor/leaflet/leaflet.js', './vendor/leaflet/leaflet.css',
  './vendor/leaflet/images/layers.png', './vendor/leaflet/images/layers-2x.png',
  './vendor/leaflet/images/marker-icon.png', './vendor/leaflet/images/marker-icon-2x.png',
  './vendor/leaflet/images/marker-shadow.png',
  './img/food.jpg', './img/cafe.jpg', './img/salon.jpg', './img/retail.jpg', './img/office.jpg', './img/storefront.jpg',
  './img/thumb/food.jpg', './img/thumb/cafe.jpg', './img/thumb/salon.jpg', './img/thumb/retail.jpg', './img/thumb/office.jpg', './img/thumb/storefront.jpg',
  './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
  './icons/icon-512-maskable.png', './icons/apple-touch-icon.png', './icons/favicon-32.png'
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.indexOf('sanggaon-') === 0 && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // 다른 오리진(지도 타일·폰트 CDN 등) 요청은 가로채지 않는다.
  if (url.origin !== location.origin) return;
  // 이 앱 범위(/sangga/) 밖의 요청은 건드리지 않는다.
  if (url.pathname.indexOf('/sangga/') !== 0) return;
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
