# 🚁 플라이컷 FlyCut — 손가락 동선 드론 영상 앱 v1

`sajangtip.com/drone/` — 실내 사진 위에 손가락(마우스)으로 비행 동선을 그리면
2.5D 입체감(깊이 패럴랙스) 드론 영상으로 만들어 브라우저 안에서 저장하는 100% 클라이언트 앱입니다.
**서버비 0원 · 서버 전송 0** — GitHub Pages 정적 파일만으로 동작합니다.

## 기능
- **한/영 전환** (`EN`/`KO` 버튼, `localStorage` 기억)
- **비율 3종** 9:16 · 16:9 · 1:1, **해상도** 720p / 1080p
- **손가락 동선 그리기** — Pointer Events 자유곡선 → 이동평균 스무딩 → Catmull-Rom → 균일 호장(arc-length) 리샘플 96점
- **S/E 마커 · 방향 화살표 · 동선 보기/숨김 · 지우기 · 추천 프리셋 4종** (안으로 전진·좌→우 스위프·대각 상승·S자)
- **여러 장 이어 날기 (1~6장)** — 사진별 독립 동선·재생 시간(2~8초)·깊이맵, 전환은 스피드 램프 + 줌스루 크로스페이드
- **드론 비행 효과** — ease-in-out, 줌 강도(돌리 인), FPV 뱅킹(회전 방향 기울기), 2.5D 입체감, 시네마틱 비네팅
- **2.5D 깊이 패럴랙스 (WebGL2)**
  - 즉시 동작하는 **원근 기반 깊이맵**(소실점 + 바닥/천장 + 에지 에너지) — 0ms 대기
  - **AI 깊이 분석**: Depth Anything V2 Small INT8 ONNX(27MB, Apache-2.0)을 onnxruntime-web(WASM)으로 브라우저에서 실행, Cache Storage(모델)·IndexedDB(사진별 깊이) 캐시, 다운로드 진행률 표시
  - 가장자리 검은 빈틈 방지 **자동 안전 줌/클램프**(카메라 위치·롤·줌에 따라 프레임을 항상 덮도록)
- **미리보기 & 영상 저장** — `canvas.captureStream(30)` + `MediaRecorder`. 브라우저가 MP4 녹화를 지원하면 MP4, 아니면 WebM (**실제 형식 그대로의 확장자**)
- **데모 실내 사진 2장 내장** (`assets/demo-living.jpg`, `assets/demo-dining.jpg` — AI 생성 이미지)
- **PWA** — `manifest.webmanifest`, `sw.js`(네트워크 우선), 아이콘 SVG/192/512/maskable/apple-touch

## 파일 구조
```
drone/
  index.html, css/style.css
  js/i18n.js       한/영 사전
  js/path.js       스무딩·리샘플·프리셋·뱅킹 계산
  js/renderer.js   WebGL2 2.5D 셰이더 렌더러
  js/depth-ai.js   원근 깊이(즉시) + Depth Anything V2 ONNX + 캐시
  js/app.js        상태·UI·타임라인·녹화
  vendor/          onnxruntime-web 1.31.1 (ort.wasm.min.js + wasm)
  models/depth_anything_v2_small_int8.onnx  (27,258,801 bytes · Apache-2.0)
  assets/          데모 사진 2장
  icons/, manifest.webmanifest, sw.js
```

## 라이선스/출처
- Depth Anything V2 Small — Apache-2.0 (onnx-community/depth-anything-v2-small, INT8 양자화본)
- onnxruntime-web 1.31.1 — MIT
- 데모 사진 — 이 앱용으로 생성한 이미지 (media-generation)

## 알려진 한계
- 2.5D 패럴랙스는 단일 사진 + 깊이맵 합성이라 벽 뒤로 실제로 돌아 들어가는 3D 회전은 아닙니다.
- 깊이 패럴랙스는 가까운 영역을 확대해 보여 주므로 입체감을 올리면 가장자리 화질이 다소 부드러워집니다.
- iOS Safari는 실기기 검증하지 않았습니다(MediaRecorder는 Safari 14.1+에서 WebM/MP4 지원하나 기기별 차이 있음).
- 영상 저장은 실시간 녹화입니다(총 길이만큼 시간이 걸림).
