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
| 상황별 인식 모드 | 상단 칩·시작 화면에서 `🚗 주행`(기본: person·car·bus·truck·motorcycle·bicycle·traffic_light·stop_sign) / `🐾 돌봄`(person·dog·cat·bed·couch·chair) / `🏪 매장`(person·backpack·handbag·suitcase·cell_phone·laptop) 전환. 선택한 모드의 라벨만 감지·트래킹·3D/박스 표시·경고음·카운트 대상이 되며 `localStorage(fsd.mode.v1)`에 저장. 모드를 바꾸면 현재 트랙을 초기화하고 3D에 차량 외 사물(반려동물·가구·소지품·신호등 등)은 전용 실루엣 모델과 이름 라벨로 표시 |
| 거리 보정 | 실측 결과 계산 거리가 실제보다 약 1.5m 멀게 나와 기본 **-1.5m** 보정(`js/config.js` `DIST_OFFSET`, `estimateFromBox` 한 곳에서만 적용 → 표시·경고음·3D Z좌표 일관, 무선 좌표 모드에서도 이중 보정 없음). 경고음 바의 `📏 보정 − / 값 / +` 스텝퍼로 0.5m 단위(-3.0m ~ +3.0m) 조절, 값 클릭 시 기본값 복귀, `localStorage(fsd.distOffset.v1)` 저장, 최소 하한 0.5m |
| GPS 속도 연동 | 후방 카메라·무선(폰→PC) 모드에서 `navigator.geolocation.watchPosition`의 `coords.speed`로 3D 차선 스크롤 속도를 결정 — 1 km/h 미만이거나 속도·권한이 없으면 **정차(차선 스크롤 0)**, 이상이면 실측 속도(m/s)에 비례해 흐름. 가상 데모(13 m/s)·영상 파일(9 m/s)은 기존 고정 주행. 상단 상태바에 `🛑 정차 0 km/h` / `🚗 주행 XX km/h` 배지 표시, 무선 시 폰이 측정 속도를 제어 채널(`speed`/`ping`/`tracks`)로 함께 전송 |
| PC 실시간 녹화 | 하단 `⏺ 녹화 시작`(또는 `R`) — 녹화 대상 `3D 화면`(WebGL 캔버스 `captureStream`) 또는 `실제 영상`(카메라·무선 수신 스트림·영상 파일·데모 캔버스)을 `MediaRecorder`로 `.webm`(VP9) 녹화. `📁 저장 폴더`(File System Access API)를 지정하면 설정 간격(1분/5분, 기본 5분)마다 `fsd-YYYYMMDD-HHMMSS-part001.webm` 로 자동 분할 저장하고, 폴더 미지정·미지원(모바일 등)이면 종료 시(파트별) 브라우저 다운로드로 저장 |
| 중복 제외 카운트 | 녹화 중 `UniqueCounter`(`js/count.js`)가 녹화 시작 시점에 카운트 Set 을 초기화하고, `track.id` 기준으로 한 번만 집계. 최소 유지 조건(3회 관측 또는 0.4초 이상 안정 추적, 1프레임 오탐 차단)을 통과한 트랙만 셈. 상단 HUD `⏺ 00:12 · 🧑 보행자 N명 · 🚗 차량 N대 · 📍 340 m`(모드별 묶음 + GPS 누적 이동거리) 실시간 표시, 중지 시 **녹화 완료 결과 패널**에 녹화 시간·대상·인식 모드·총 이동거리·저장 파일·묶음별 합계·세부 클래스 내역을 표시하고 JSON/텍스트 리포트 저장(`-report.json/.txt`) |
| 이동거리 (GPS) | 녹화 시작~종료 사이 GPS 위치(`latitude`·`longitude`·`accuracy`)로 **누적 이동거리**를 Haversine(`js/geotrip.js` `TripMeter`)으로 계산해 HUD·결과 패널·리포트에 `340 m` / `1.42 km` 로 표시(실내·GPS 미수신 시 `0 m`). GPS 튐 방지: `accuracy <= 50m` 인 측정만, 직전 채택 지점에서 `5m 이상` 이동했을 때만 누적·갱신. 무선 연결에서는 폰이 GPS 좌표(`pos`·ping·speed·tracks 메시지)를 PC로 보내고 PC가 같은 규칙으로 누적 |
| 무선 연결 | PC 「🖥️ PC 모니터로 받기」= 4자리 연결 코드(`fsd-view-3842`) + QR 표시 후 폰 스트림 대기. **PC 코드 고정 저장**(`localStorage fsd.remote.hostCode.v1`) — 다음에도 같은 코드로 대기하고, 충돌(`unavailable-id`) 때만 새 코드 발급(또는 `🔄 새 코드` 버튼) · 폰 「📱 폰 카메라로 쏘기」= 연결에 성공한 PC 코드를 기억(`fsd.remote.lastTarget.v1`)해 다음에 자동 입력 → `연결하기` 한 번으로 연결. **`📷 영상도 함께 전송` 토글**(기본 ON) — 켜면 `peer.call(pcId, cameraStream)`으로 실 영상 전송(PC에서 실제 영상 보기·녹화·인식), 끄면 영상 없이 폰이 직접 인식한 트랙 좌표(보정된 거리·track.id·obs·age·속도)만 제어 DataChannel 로 전송하는 **3D 전용(좌표만 수신)** 모드(PC는 3D 캔버스만 녹화 가능, 수신측 모드 필터 적용). 폰에서 일시정지·연결 끊기·지연시간(ms)·GPS 속도 표시 |
| 객체 인식 | **모드별 모델 자동 전환**: `🚗 주행` = MediaPipe Tasks Vision `ObjectDetector` + EfficientDet-Lite0 float16(fast·빠른 반응, GPU→CPU 폴백), `🐾 돌봄`·`🏪 매장` = **YOLO11n COCO 80종 ONNX** (accurate·정밀, `./models/yolo11n.onnx` 약 10.4MB 로컬 서빙 + ONNX Runtime Web 1.22.0 CDN 동적 로드). **모바일(Android·iPhone·iPad)은 WebGPU 드라이버 불안정·메모리 점유를 피해 처음부터 WASM으로 동작**하고, 데스크톱은 하드웨어 WebGPU 가능 시 WebGPU→WASM 폴백·헤드리스/소프트웨어 렌더링은 WASM. WASM 추론이 끝나면 다음 추론 전 최소 쿨다운(모바일 140ms·데스크톱 WASM 40ms)을 두어 렌더링·터치·화면 캡처가 끊기지 않게 하고, 쿨다운 중에는 직전 검출 결과를 유지한다. 티어별 인스턴스를 `js/detector.js`에 캐시해 모드를 오갈 때는 재다운로드 없이 즉시 전환하며, 처음 정밀 모델로 갈 때만 `정밀 모델(YOLO11n) 준비 중…` 표시. YOLO는 640×640 letterbox → RGB CHW Float32 → `[1,84,N]` 디코딩 + 클래스별 신뢰도 필터 + 클래스별 NMS 후 좌표를 원본 프레임 기준으로 역변환. COCO 라벨 18종 매핑: 주행(차량 5종·사람·신호등·정지 표지), 돌봄(사람·강아지·고양이·침대·소파·의자), 매장(사람·백팩·핸드백·캐리어·휴대폰·노트북) — 현재 모드 대상만 트래킹 |
| 거리·위치 추정 | 박스 높이(h)와 클래스별 실제 높이로 전방 거리(m), 박스 중심(x)으로 좌우 위치(m) 계산 (핀홀 모델, `js/config.js`의 `CALIB`로 보정 + 기본 -1.5m 거리 보정) |
| 트래킹 | IoU+중심거리 그리디 매칭, EMA 스무딩, 450ms 유실 유지(`js/tracker.js`). 새 검출 프레임에서만 `obs`(관측 횟수) 증가 · **라벨 안정화(깜빡임 방지)**: dog↔cat(반려동물)·car↔truck↔bus↔motorcycle(차량군)은 위치(IoU·중심거리)가 충분히 가까우면 순간적으로 라벨이 바뀌어도 같은 트랙으로 매칭하고, 트랙마다 최근 10관측 프레임의 라벨별 누적 점수·관측 횟수·평균 신뢰도로 표시 라벨(`label`/`rawLabel`)을 고정한다. 도전 라벨이 (4회 이상 관측 + 누적 점수 1.7배·평균 신뢰도 1.15배 이상, 또는 누적 점수 3배 이상 압도적 다수)이거나 (3회 연속 관측 + 누적 점수·평균 신뢰도 우세)일 때만 라벨이 바뀐다(히스테리시스). 48%↔51%처럼 근소하게 번갈아 떠는 동안에는 바뀌지 않는다. 신뢰도(%)는 표시 라벨의 최근 관측 평균으로 계산 |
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
│   ├── config.js       # 클래스 정의(색·실제 높이), COCO 매핑, 상황별 인식 모드(드라이브/돌봄/매장), 거리 보정 오프셋, 카메라 캘리브레이션, 박스→거리/위치 추정
│   ├── count.js        # 녹화 중 중복 제외 누적 카운터(track.id, 최소 유지 조건, 모드별 묶음 합계)
│   ├── recorder.js     # PC 실시간 녹화(MediaRecorder .webm), 폴더 자동 분할 저장(File System Access), 폴백 다운로드
│   ├── geotrip.js      # 녹화 중 GPS 누적 이동거리(Haversine, accuracy 50m·최소 5m 필터, m/km 표기)
│   ├── detector.js     # 모드별 감지기: 주행 MediaPipe EfficientDet-Lite0 / 돌봄·매장 YOLO11n ONNX(ORT Web, 모바일 WASM+쿨다운, 데스크톱 WebGPU→WASM)
│   ├── tracker.js      # 매칭·EMA 스무딩·유실 유지·라벨 안정화(히스테리시스) 트래커
│   ├── overlay.js      # 영상 위 인식 박스·라벨·신뢰도·거리 칩 (충돌 회피 포함)
│   ├── scene3d.js      # Three.js FSD 씬: ego, 레이더 콘, 3D 모델 팩토리, 거리 라벨
│   ├── lane.js         # 도로 바닥·차선 가이드 (실제 차선 인식으로 교체할 모듈 경계)
│   ├── demo.js         # 가상 데모: 도로 장면 렌더 + 시뮬레이션 검출(핀홀 투영 일관)
│   ├── link.js         # 폰↔PC 무선 연결: ReceiverLink(PC 수신)·SenderLink(폰 송신), PeerJS+WebRTC, 고정 코드, 영상/좌표만 모드, 속도·트랙 전송
│   └── vendor/qrcode.min.js  # QR 코드 생성기 (qrcode-generator 1.4.4, MIT, 로컬 벤더링)
├── models/yolo11n.onnx # 돌봄·매장 모드용 YOLO11n COCO 80종 ONNX (약 10.4MB, 퍼스트로드 시 캐시)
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
8. **상황별 인식 모드**: 상단(또는 시작 화면)의 `🚗 주행` / `🐾 돌봄` / `🏪 매장` 칩(또는 `M`)으로 전환합니다. 선택한 모드의 사물만 표시·경고음·집계되고, 3D에서는 `강아지 5m`·`신호등 12m`처럼 이름 라벨이 붙습니다.
9. **거리 보정**: 경고음 바 오른쪽 `📏 보정 − -1.5m +` 스텝퍼로 0.5m 단위 조절(값 클릭 = 기본 -1.5m 복귀). 표시 거리·경고 거리·3D 위치에 즉시 반영됩니다.
10. **녹화 + 중복 제외 카운트 + 이동거리**: 하단 `⏺ 녹화 시작`(또는 `R`) → 상단 HUD 에 시간·묶음별 누적 합계(중복 제외)·GPS 이동거리(`📍 340 m`) 실시간 표시 → `⏹ 녹화 중지` → 결과 패널에서 총계·이동거리·세부 내역 확인 및 JSON/텍스트 리포트 저장. `📁 저장 폴더`를 누르면 PC 폴더를 골라 1분/5분 간격으로 `fsd-…-part001.webm` 자동 분할 저장(미지정 시 다운로드).
11. **무선 연결 코드 기억**: PC 수신 대기 코드는 한 번 만든 뒤 다음에도 같은 코드로 대기합니다(새로고침·재접속 유지, 충돌 시 자동 재발급, 원하면 `🔄 새 코드`). 폰은 연결에 성공한 PC 코드를 기억해 다음에 송신 화면을 열면 자동 입력되어 `연결하기`만 누르면 됩니다. `📷 영상도 함께 전송`을 끄면 영상 없이 좌표만 보내 PC가 3D 전용으로 표시합니다.
12. **GPS 속도 연동**: 후방 카메라·무선 모드에서 폰 GPS 속도가 1 km/h 미만(또는 속도 없음)이면 차선이 멈춰 정차를 표시하고, 이동하면 실측 속도에 비례해 차선이 흐릅니다. 상태바에 `🛑 정차 0 km/h` / `🚗 주행 XX km/h` 표시(데모·영상 파일은 기존 고정 주행).

## 보정 포인트 (실사용 튜닝)

- 거리 추정은 `js/config.js`의 `CALIB.vfovDeg`(기본 55°)와 클래스별 `height`(m)로 결정됩니다.
  폰 카메라·차종에 따라 3D 위치가 실제와 다르면 `vfovDeg`(카메라 화각)를 조정하거나, 화면의 `📏 보정` 스텝퍼(기본 -1.5m, `DIST_OFFSET`)로 오프셋을 맞추세요.
- 3D 물체가 튀면 `js/tracker.js`의 `EMA_DIST`, `EMA_LAT`, `TTL`을 조정합니다.
- 중복 제외 최소 유지 조건은 `js/count.js`의 `COUNT_RULES`(minObs 3, minAgeMs 400)에서 조정합니다.
- 모드별 대상 라벨과 카운트 묶음은 `js/config.js`의 `MODES`에서 정의합니다.
- 차선을 실제 인식으로 바꿀 때는 `js/lane.js`의 `createLaneGuide(scene)`가 반환하는 `{ update(dt, speed) }`만 교체하면 됩니다.

## 배포

- GitHub `fage-72/sajang-note` 저장소의 `fsd/` 폴더로 복사해 커밋→푸시하면 GitHub Pages(`sajangtip.com/fsd/`)에 그대로 올라갑니다.
- `sajang-note/build.py`(블로그 빌더)는 `fsd/`를 건드리지 않습니다. `index.html`에 `noindex` 메타를 넣어 검색 노출에는 영향이 없습니다.

## 출처

- 3D: three.js r160 (CDN jsDelivr) · 인식: MediaPipe Tasks Vision 0.10.14 + EfficientDet-Lite0(주행) float16 (Google, Apache-2.0) · YOLO11n ONNX(돌봄·매장, Ultralytics 공식 export) + ONNX Runtime Web 1.22.0 (Microsoft, MIT)
- 무선 연결: PeerJS 1.5.4 (CDN unpkg → jsDelivr 폴백, MIT) · QR: qrcode-generator 1.4.4 (로컬 `js/vendor/qrcode.min.js`, MIT)
- 샘플 영상 사진: Wikimedia Commons “Jerusalem street traffic.jpg” (CC BY-SA 4.0) — 테스트용으로만 사용
