# FSD View — 테슬라 FSD 스타일 주행 시각화 (PWA)

폰 하나(또는 PC 브라우저)로 후방 카메라·주행 영상의 차량/보행자를 온디바이스 AI로 인식해
**테슬라 FSD 스타일 전방 3D 화면**으로 실시간 변환하는 정적 웹 앱입니다. 빌드 도구 없이 그대로 배포됩니다.

- 라이브(HTTPS): https://sajangtip.com/fsd/
- 소스: `work/fsd-view/` (배포 사본: `sajang-note/fsd/`)
- 카메라(`getUserMedia`)는 **HTTPS(또는 localhost)** 에서만 열립니다.

## 기능

| 구분 | 내용 |
| --- | --- |
| 입력 소스 | 📷 후방 카메라(`facingMode: environment`, 720p) · 🎞️ 영상 파일(MP4/WebM/MOV, 선택 또는 드래그&드롭, 반복 재생) · 🛣️ 가상 데모 주행 · 📡 **폰 카메라 무선 연결(WebRTC)** |
| 무선 연결 | PC 「🖥️ PC 모니터로 받기」= 4자리 연결 코드(`fsd-view-3842`) + QR 표시 후 폰 스트림 대기 · 폰 「📱 폰 카메라로 쏘기」= 코드 입력(또는 QR의 `?send=3842`로 자동 입력) → 후방 카메라를 PeerJS WebRTC로 전송 → PC가 받아 기존 인식·3D 파이프라인 그대로 표시. 폰에서 일시정지·연결 끊기·지연시간(ms) 표시, 끊김/타임아웃/없는 코드 안내 |
| 객체 인식 | MediaPipe Tasks Vision `ObjectDetector` (EfficientDet-Lite0 float16, CDN 동적 로드, GPU→CPU 폴백). 대상: `car·truck·bus·motorcycle·bicycle·person` |
| 거리·위치 추정 | 박스 높이(h)와 클래스별 실제 높이로 전방 거리(m), 박스 중심(x)으로 좌우 위치(m) 계산 (핀홀 모델, `js/config.js`의 `CALIB`로 보정) |
| 트래킹 | IoU+중심거리 그리디 매칭, EMA 스무딩, 450ms 유실 유지(`js/tracker.js`) |
| 3D 화면 | Three.js: 내 차(Ego) + 레이더/시야 콘 + 차선 가이드(`js/lane.js`, 모듈화) + 클래스별 3D 모델(승용차/트럭/버스/오토바이/자전거/보행자) + 거리 라벨 |
| 화면 전환 | 원터치 버튼(또는 `V`/`1·2·3`): `3D 화면` ↔ `실제 영상(인식 박스)` ↔ `분할/PIP` |
| 상태바 | FPS · 차량 수 · 보행자 수 · 최근접 거리 · AI 상태 · 전체화면(`F`) · 화면 꺼짐 방지(Wake Lock) |
| 거리 경고음 | 설정 거리(`2·3·5·8·10m`, 기본 `5m`) 안에 사물이 들어오면 Web Audio API 오실레이터 비프음(외부 오디오 파일 없음) + 상단 `⚠️ 근접 감지 (사물명 · X.Xm)` HUD. 기준의 50% 이하이면 350ms 간격 높은 톤(삐-삐, `🚨 매우 가까움`), 기준 이내이면 900ms 간격 중간 톤. 카메라·영상 파일·가상 데모·무선(PC 수신) 모두 공통 적용 (`js/audio.js`). 브라우저 자동재생 정책 대응: 첫 탭/클릭/키 입력에서 `AudioContext` resume + 확인음 1회, 하단 `🔊 경고음` 버튼(또는 `A`)으로 ON/OFF |
| PWA | `manifest.json` + `sw.js`(앱 셸·CDN 런타임 캐시) — 홈 화면에 추가하면 전체화면 앱처럼 실행 |

## 파일 구조

```
fsd-view/
├── index.html          # UI (시작 화면, 상태바, 하단 컨트롤, 스테이지, PIP)
├── manifest.json       # PWA 매니페스트
├── sw.js               # 서비스 워커 (오프라인 캐시)
├── css/style.css       # 다크 FSD 테마 · 가로(와이드)/세로 반응형 · PIP
├── js/
│   ├── app.js          # 메인 컨트롤러: 소스 전환, 루프, 상태바, 전체화면, Wake Lock, 드래그&드롭, 경고음 UI 연동
│   ├── audio.js        # 근접 거리 경고음: Web Audio 비프 생성, 쿨다운(350/900ms), 확인음, 잠금 해제
│   ├── config.js       # 클래스 정의(색·실제 높이), 카메라 캘리브레이션, 박스→거리/위치 추정
│   ├── detector.js     # MediaPipe ObjectDetector 래퍼 (CDN, GPU→CPU 폴백)
│   ├── tracker.js      # 매칭·EMA 스무딩·유실 유지 트래커
│   ├── overlay.js      # 영상 위 인식 박스·라벨·신뢰도·거리 칩 (충돌 회피 포함)
│   ├── scene3d.js      # Three.js FSD 씬: ego, 레이더 콘, 3D 모델 팩토리, 거리 라벨
│   ├── lane.js         # 도로 바닥·차선 가이드 (실제 차선 인식으로 교체할 모듈 경계)
│   ├── demo.js         # 가상 데모: 도로 장면 렌더 + 시뮬레이션 검출(핀홀 투영 일관)
│   ├── link.js         # 폰↔PC 무선 연결: ReceiverLink(PC 수신)·SenderLink(폰 송신), PeerJS+WebRTC
│   └── vendor/qrcode.min.js  # QR 코드 생성기 (qrcode-generator 1.4.4, MIT, 로컬 벤더링)
├── icons/              # PWA 아이콘
└── sample/sample-drive.mp4  # 영상 파일 테스트용 샘플 (약 2MB, 10초 반복)
```

## 사용법

1. `https://sajangtip.com/fsd/` 접속
2. **PC 모니터 테스트**: `🎞️ 영상 파일로 테스트` → 블랙박스·주행 영상(MP4/WebM/MOV) 선택, 또는 화면에 끌어다 놓기.
   파일이 없다면 시작 화면의 `샘플 주행 영상 내려받기`로 받아서 열면 됩니다.
3. **폰 카메라**: `📷 후방 카메라 시작` → 권한 허용. 폰을 거치하면 후방 카메라 영상이 3D로 변환됩니다.
4. **카메라 없이 확인**: `🛣️ 가상 데모 주행`
5. 하단 가운데 버튼(또는 `V`)으로 `3D ↔ 실제 영상 ↔ 분할(PIP)` 전환. 우측 상단에서 전체화면·화면 꺼짐 방지.
   - 하단 `🔔 경고음 켜기 · 탭`(기본 ON, 첫 탭에서 소리 활성화) / `🔊 경고음 ON` / `🔇 경고음 OFF` 버튼과 `기준 2m·3m·5m·8m·10m` 칩으로 경고 거리를 정합니다(설정은 브라우저에 저장).
6. **폰 카메라를 PC 모니터로 무선 연결(추천)**:
   - **PC 브라우저**에서 `🖥️ PC 모니터로 받기` → 화면에 4자리 코드(예: `3842`)와 QR 코드가 크게 표시됩니다.
   - **폰**으로 그 QR을 찍으면(`https://sajangtip.com/fsd/?send=3842`) 코드가 자동 입력된 송신 화면이 열립니다. 아니면 폰에서 `📱 폰 카메라로 쏘기` → 4자리 코드 입력 → `연결하기`.
   - 폰 후방 카메라가 켜지고 WebRTC(P2P)로 PC에 전송되면, PC 화면이 자동으로 **3D 주행 화면**으로 바뀝니다. 하단 버튼(또는 `V`)으로 3D ↔ 실제 영상(인식 박스) ↔ 분할(PIP) 전환.
   - 폰 화면: `PC 모니터에 연결됨 · 지연 XXms` 상태, `일시정지`(폰 프리뷰는 유지하고 전송만 멈춤), `연결 끊기`.
   - PC 화면 우하단 `🔌 연결 끊기` → 같은 코드로 다시 대기(폰에서 다시 `연결하기`만 누르면 재연결). `🔄 새 코드`로 코드 재발급.
   - 시그널링은 PeerJS 공용 서버(`0.peerjs.com`), NAT 통과는 Google STUN(`stun.l.google.com:19302`)을 사용하며 별도 백엔드가 없습니다.
7. 폰에 띄운 클라이언트를 모니터로 보낼 때: 스마트뷰/미러링(무선) 또는 USB-C(HDMI) 연결 후 브라우저를 전체화면으로 띄우면 가로 16:9에 꽉 차게 표시됩니다.

## 보정 포인트 (실사용 튜닝)

- 거리 추정은 `js/config.js`의 `CALIB.vfovDeg`(기본 55°)와 클래스별 `height`(m)로 결정됩니다.
  폰 카메라·차종에 따라 3D 위치가 실제와 다르면 `vfovDeg`(카메라 화각)를 조정하세요. 값이 클수록 원근이 과장됩니다.
- 3D 물체가 튀면 `js/tracker.js`의 `EMA_DIST`, `EMA_LAT`, `TTL`을 조정합니다.
- 차선을 실제 인식으로 바꿀 때는 `js/lane.js`의 `createLaneGuide(scene)`가 반환하는 `{ update(dt, speed) }`만 교체하면 됩니다.

## 배포

- GitHub `fage-72/sajang-note` 저장소의 `fsd/` 폴더로 복사해 커밋→푸시하면 GitHub Pages(`sajangtip.com/fsd/`)에 그대로 올라갑니다.
- `sajang-note/build.py`(블로그 빌더)는 `fsd/`를 건드리지 않습니다. `index.html`에 `noindex` 메타를 넣어 검색 노출에는 영향이 없습니다.

## 출처

- 3D: three.js r160 (CDN jsDelivr) · 인식: MediaPipe Tasks Vision 0.10.14 + EfficientDet-Lite0 float16 (Google, Apache-2.0)
- 무선 연결: PeerJS 1.5.4 (CDN unpkg → jsDelivr 폴백, MIT) · QR: qrcode-generator 1.4.4 (로컬 `js/vendor/qrcode.min.js`, MIT)
- 샘플 영상 사진: Wikimedia Commons “Jerusalem street traffic.jpg” (CC BY-SA 4.0) — 테스트용으로만 사용
