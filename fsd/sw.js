// FSD View 서비스 워커 — 앱 셸 오프라인 캐시 + CDN(Three.js·MediaPipe·ONNX Runtime·PeerJS) 런타임 캐시
// 사이트 내 다른 앱과 섞이지 않도록 캐시 이름을 fsd-view 전용으로 둔다.
// YOLO 모델(./models/yolo11n.onnx, 약 10.4MB)은 설치 시가 아니라 🐾 돌봄/🏪 매장 모드를 처음 쓸 때
// 같은 출처 런타임 캐시에 저장된다(주행 모드 사용자는 내려받지 않음).
const SHELL_CACHE = 'fsd-view-shell-v14';
const CDN_CACHE = 'fsd-view-cdn-v2';

const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/app.js',
  './js/audio.js',
  './js/config.js',
  './js/count.js',
  './js/geotrip.js',
  './js/recorder.js',
  './js/scene3d.js',
  './js/lane.js',
  './js/tracker.js',
  './js/overlay.js',
  './js/detector.js',
  './js/demo.js',
  './js/link.js',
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
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('fsd-view-') && k !== SHELL_CACHE && k !== CDN_CACHE).map((k) => caches.delete(k))))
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

  // 같은 출처(앱 셸): 캐시 우선 + 백그라운드 갱신
  if (url.origin === self.location.origin) {
    e.respondWith(
      caches.match(req).then((hit) => {
        const net = fetch(req).then((res) => {
          if (res && res.ok) { const copy = res.clone(); caches.open(SHELL_CACHE).then((c) => c.put(req, copy)); }
          return res;
        }).catch(() => hit);
        return hit || net;
      })
    );
    return;
  }

  // CDN·모델(교차 출처): 캐시 우선 → 없으면 네트워크 후 캐시
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res && (res.ok || res.type === 'opaque')) {
        const copy = res.clone();
        caches.open(CDN_CACHE).then((c) => c.put(req, copy));
      }
      return res;
    }))
  );
});
