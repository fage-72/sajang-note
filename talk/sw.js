/* TALK · 6개국어 여행회화 — service worker (scope: /talk/, 같은 오리진만 · 네트워크 우선 + 오프라인 폴백) */
const CACHE = 'talk-v3';
const ASSETS = [
  './', './index.html', './css/style.css?v=3', './js/app.js?v=3',
  './data/01-basics.js', './data/02-airport.js', './data/03-hotel.js', './data/04-dining.js',
  './data/05-shopping.js', './data/06-transport.js', './data/07-car.js', './data/08-spa.js',
  './data/09-medical.js', './data/10-emergency.js', './data/roles.js',
  './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
  './icons/icon-512-maskable.png', './icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.indexOf('talk-') === 0 && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // 다른 오리진(MyMemory·Gemini·TTS 등) 요청은 가로채지 않는다.
  if (url.origin !== location.origin) return;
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
