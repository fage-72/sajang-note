# 길뷰 RoadView — 경로 로드뷰 미리보기

출발지부터 도착지까지 경로를 따라 **한국은 카카오 로드뷰**, **해외는 구글 스트리트뷰**를 자동으로 넘겨 보는 웹 앱(PWA)입니다.

- 주소: <https://sajangtip.com/roadview/>
- 프런트: 이 폴더(`roadview/`) — 정적 파일, GitHub Pages
- API 프록시: Cloudflare Worker `roadview-proxy` → <https://roadview-proxy.shootjh.workers.dev>
  (소스: `roadview/worker/worker.js`)

## 기능 (v1)

| 구분 | 내용 |
| --- | --- |
| 모드 | `🇰🇷 한국 · 카카오 로드뷰`(기본) / `🌍 해외 · 구글 스트리트뷰` |
| 한/영 | 헤더 `EN`/`한` 토글, 모든 UI·안내·가이드 전환 (`localStorage`) |
| 주소 | 출발/도착 주소 입력, ⇅ 맞바꾸기, 빠른 예시(일원역→돈 프리미어, 강남역→코엑스, 서울역→광화문광장 / 해외 예시 3종) |
| 이동 수단 | 자동차 · 도보 · 자전거 (카카오: 자동차=카카오내비 `/v1/directions`, 도보=`/v2/routing/walk`, 자전거=`/v2/routing/bicycle`) |
| 로드뷰 | 경로를 `10/25/50/100m` 간격으로 샘플링 → 각 지점에서 가장 가까운 파노라마를 찾아 **연속 같은 panoId는 합침** → 진행 방향(heading)을 계산해 카메라를 자동으로 돌림 |
| 지도 | 경로 폴리라인 + 출발/도착 핀 + 현재 위치 마커(파노라마와 동기화) |
| 재생 | 재생/일시정지, 이전/다음 지점, 속도 `0.5x~3x`, 간격 `10~100m`, 진행 슬라이더, `3 / 42` 인덱스, 남은 거리·예상 시간 |
| 공유 URL | `?mode=kakao&from=...&to=...&t=car&step=25` 자동 갱신 + `링크 복사` |
| 전용 공유 (v5) | `로드뷰만 공유`(`&view=roadview`) · `지도만 공유`(`&view=map`) 버튼으로 전용 링크 복사. `view=roadview`는 로드뷰만 전체화면(하단 컴팩트 재생바: 재생/일시정지·진행 슬라이더·남은 거리·`전체 보기`)으로 바로 열고 경로가 준비되면 자동 재생, `view=map`은 지도만 전체화면(경로 폴리라인·출발/도착 핀·`출발 → 도착 · 거리 · 시간` 요약 칩·`전체 보기`). 두 화면 모두 지도사 출처 표시는 유지하며 `전체 보기`로 `view` 파라미터를 지워 기본 분할 화면으로 복귀 |
| 단일 좌표 (v6) | `?mode=kakao&lat=<위도>&lng=<경도>&view=roadview` — 경로·지오코딩·자동 재생 없이 **그 좌표 하나**의 로드뷰를 정지 화면으로 띄운다(예: 상가온 매물 핀). `getNearestPanoId(좌표, 50m)` → 없으면 `150m` 한 번 더 → 없으면 안내. 카카오맵은 좌표 중심 줌 3에 핀 하나, 로드뷰는 `setPanoId(panoId, 좌표)` 후 **파노라마 위치에서 좌표까지의 방위(bearing)를 `pan`으로 지정**해 건물·매물 쪽을 바라본다. 상단에 `label`(있으면, `textContent`로만 표시) 칩 + `도로까지 Nm`, 재생바·단계 컨트롤은 숨김(분할↔전용 전환은 유지). 기존 `from`/`to` 경로 모드는 그대로 |
| 실패 안내 | 키·Worker·쿼터·경로 없음 등을 구분해 설명하고 **카카오맵/구글 지도 길찾기 링크로 폴백**(가짜 경로를 보여 주지 않음) |
| 구글 모드 | 사용자의 Google Maps API 키를 브라우저 `localStorage`에만 저장 → `StreetViewService.getPanorama` + `StreetViewPanorama` + `DirectionsService`(또는 Routes 라이브러리). 키가 없으면 **데모 미리보기**(실제 스트리트뷰 아님 표시) + 발급·제한 안내 |
| 설정 안내 | 상단 `설정 안내`/`설정 안내 →` 모달: 구글 키 발급 6단계·무료 한도·요금·키 제한·예산 알림, 카카오 설정 상태·무료 쿼터 |
| PWA | `manifest.webmanifest`, `sw.js`(같은 오리진만, 네트워크 우선), 아이콘 4종, 앱 설치 버튼 |
| 프라이버시 | 주소는 선택한 지도 서비스에만 전달(카카오는 이 사이트 Worker 경유, 구글은 브라우저→구글 직접). 구글 키는 브라우저 밖으로 나가지 않음 |
| 내보내기 (v2) | 경로가 불러와진 상태에서만 활성화: **GPX 1.1** · **KML 2.2**(구글 어스 3D) · **CSV**(UTF-8 BOM, 샘플 지점 표 + 경로 정보) · **경로 카드 PNG**(1080×1350, `route.points` 좌표만으로 그리는 미니멀 카드 — 지도 타일·로드뷰 이미지 없음). 모두 브라우저 Blob 생성(서버비 0원) |
| 클린 재생 (v2) | 정류장이 있을 때 전체화면(고정 오버레이 + 가능하면 Fullscreen API)으로 전환 — 사이드바·입력칸·상단바·재생바·배지를 숨기고 로드뷰/스트리트뷰와 지도사 자체 출처 표시만 유지. 하단 hairline 진행선 + 2.5초 뒤 사라지는 미니 컨트롤(일시정지·닫기), Esc로 종료 |
| 오류 안내 (v2) | `TOO_FAR_AWAY` → 도보·자전거로 너무 먼 거리 안내, 카카오 코드 `104` → 출발지=도착지 안내 |

## 파일

```
roadview/
  index.html
  css/style.css
  js/config.js          공개 설정 (Kakao JavaScript 키 · Worker URL)
  js/app.js             상태·지오메트리·카카오/구글 연동·재생·i18n·가이드
  manifest.webmanifest
  sw.js
  icons/                icon.svg, 192/512, 512-maskable, apple-touch-icon
  worker/worker.js      Cloudflare Worker 프록시 소스 (참고용, 배포는 별도)
  README.md
```

## 키·비밀값 구조

- **Kakao JavaScript 키** — `js/config.js`의 `kakaoJsKey`. 브라우저에 노출되는 공개 키이며 카카오 콘솔에서 **JavaScript SDK 도메인 `https://sajangtip.com`** 으로 제한.
- **Kakao REST API 키** — 프런트·git에 없음. Cloudflare Worker `roadview-proxy` 비밀값 `KAKAO_REST_KEY`(Secret)로만 보관.
- **Google Maps API 키** — 사용자가 자기 브라우저 `localStorage['roadview.googleKey']`에만 저장. 서버로 보내지 않음.

## Worker API (`roadview-proxy.shootjh.workers.dev`)

| 엔드포인트 | 설명 |
| --- | --- |
| `GET /health` | `{ok, configured, endpoints, time}` |
| `GET /geocode?q=` | 카카오 주소 검색 + 키워드 검색을 합쳐 `{results:[{name,address,roadAddress,lat,lng,kind}]}` |
| `GET /route/car?from=lng,lat&to=lng,lat` | 카카오내비 자동차 길찾기 → `{distance,duration,points:[[lat,lng]...]}` |
| `GET /route/walk?from=&to=` | 카카오 도보 경로 → `{distance,duration,landingUrl,points}` |
| `GET /route/bike?from=&to=` | 카카오 자전거 경로 → `{distance,duration,landingUrl,points}` |

- CORS: `https://sajangtip.com`, `https://www.sajangtip.com`, `http://localhost:*` 만 허용.
- IP당 분당 100회 제한(엣지 메모리, 최선 노력), 성공 응답은 엣지 캐시에 잠깐 보관(지오코딩 6시간, 경로 5분).
- 배포: `worker/worker.js`를 Cloudflare API(`PUT /accounts/{acc}/workers/scripts/roadview-proxy`, ES module)로 올리고
  `KAKAO_REST_KEY`는 `PUT .../secrets`로 등록.

## 무료 쿼터 (참고)

- 카카오(개발자 계정 첫 번째 카카오맵 활성화 앱): 지도 Web SDK 300,000/일 · Local REST(주소/키워드) 100,000/일 · 자동차 길찾기 10,000/일 · 도보/자전거/대중교통 각 1,000/일. Biz Wallet·유료 API는 켜지 않음.
- 구글(2025-03-01 이후 SKU별 월 무료): Dynamic Maps 10,000 · Dynamic Street View 5,000 · Static Street View 10,000 · Geocoding 10,000 · Routes Compute Routes Essentials 10,000.

## 동작 메모

- 경로가 길면 간격을 자동으로 넓히고 지점 수를 제한합니다(카카오 최대 150, 구글 최대 80 — 스트리트뷰 조회 한도 보호).
- 카카오 로드뷰 `setPanoId` 직후 `setViewpoint({pan: heading, tilt: 0, zoom: 0})`을 즉시·120ms·420ms·`init` 이벤트에서 적용해 첫 프레임에서도 진행 방향을 바라봅니다.
- 단일 좌표 모드(v6)는 파노라마 위치(`roadview.getPosition()`)가 로드된 뒤 그 위치→좌표 방위를 계산해 `pan`으로 적용합니다(0·180·450·900·1500ms 및 `init` 이벤트). 검증용으로 `#viewer`의 `data-point-lat/lng`, `data-pano-lat/lng`, `data-pano-dist`(m), `data-pano-heading`, `data-pano-id`, `data-pano-radius`를 남깁니다.
- 모드 전환 시 `#map`·`#pano`·`#gpano` 컨테이너를 새로 만들어 카카오/구글 인스턴스가 섞이지 않게 합니다.
- 정적 파일 캐시: CSS/JS는 `?v=6`, 서비스워커는 `roadview-v6`(네트워크 우선) — 수정 후 `?v=`와 `CACHE` 버전을 올리세요.

## 로컬 확인

```bash
python3 -m http.server 8123 --directory roadview
# http://localhost:8123/  (서비스워커는 https 또는 localhost에서만 등록)
```
카카오 SDK 도메인 제한 때문에 `localhost`에서는 카카오 지도가 뜨지 않을 수 있습니다(카카오 콘솔에 `http://localhost:8123`을 추가하거나 라이브 도메인에서 확인).
