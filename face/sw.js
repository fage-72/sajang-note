// Face View 서비스 워커 — 앱 셸 오프라인 캐시 + 모델·CDN 런타임 캐시
// 사이트 내 다른 앱(FSD View 등)과 섞이지 않도록 캐시 이름을 face-view 전용으로 둔다.
const SHELL_CACHE = 'face-view-shell-v8';
const RUNTIME_CACHE = 'face-view-runtime-v8';

const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/app.js',
  './js/audio.js',
  './js/db.js',
  './js/face-engine.js',
  './js/link.js',
  './js/liveness.js',
  './js/overlay.js',
  './js/vendor/face-api.min.js',
  './js/vendor/qrcode.min.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(SHELL_CACHE)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
      .catch((err) => { console.warn('[FACE SW] install cache failed', err); return self.skipWaiting(); })
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('face-view-') && k !== SHELL_CACHE && k !== RUNTIME_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 페이지 내비게이션: 네트워크 우선 → 실패 시 캐시된 index.html
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(SHELL_CACHE).then((c) => c.put('./index.html', copy));
        return res;
      }).catch(() => caches.match('./index.html'))
    );
    return;
  }

  // 같은 출처: 모델/아이콘은 캐시 우선, JS/CSS는 네트워크 우선(항상 최신 반영)
  if (url.origin === self.location.origin) {
    const isStaticAsset = url.pathname.includes('/models/') || url.pathname.includes('/icons/') || url.pathname.includes('/vendor/');
    if (isStaticAsset) {
      e.respondWith(
        caches.match(req).then((hit) => hit || fetch(req).then((res) => {
          if (res && res.ok) { const copy = res.clone(); caches.open(RUNTIME_CACHE).then((c) => c.put(req, copy)); }
          return res;
        }))
      );
    } else {
      e.respondWith(
        fetch(req).then((res) => {
          if (res && res.ok) { const copy = res.clone(); caches.open(SHELL_CACHE).then((c) => c.put(req, copy)); }
          return res;
        }).catch(() => caches.match(req))
      );
    }
    return;
  }

  // CDN(PeerJS 등 교차 출처): 캐시 우선 → 없으면 네트워크 후 캐시
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res && (res.ok || res.type === 'opaque')) {
        const copy = res.clone();
        caches.open(RUNTIME_CACHE).then((c) => c.put(req, copy));
      }
      return res;
    }))
  );
});
