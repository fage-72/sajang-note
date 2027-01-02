# 상가온 (SANGGA ON) — 상가 직거래 MVP

`https://sajangtip.com/sangga/` · 직방(Zigbang) 스타일의 **상가 전용 직거래** 웹 앱 (정적 PWA + 무료 Cloudflare Worker/D1 백엔드).

## 구조

```
sangga/
  index.html                 화면 (헤더·필터·분할 패널/지도·모달·드로어)
  css/style.css              디자인 시스템 (amber #FF7A00 · charcoal #1B1F24 · emerald #0D9488)
  js/data.js                 예시 매물 12건(seed-01..12, 뱃지 '예시') + 지역 좌표·업종 상수
  js/api.js                  공용 API 클라이언트 (https://sanggaon-api.shootjh.workers.dev/api)
  js/auth-provider.js        STEP 1 본인인증 어댑터 (테스트 OTP 123456 → 서버 authToken 30분)
  js/app.js                  앱 로직 (필터·지도핀·등록·문의·신고·PIN 관리·간편 수정·백업)
  img/, img/thumb/           생성한 상가 사진 6종 (로컬 JPEG)
  vendor/leaflet/            Leaflet 1.9.4 (로컬 번들, 지도 타일은 OpenStreetMap 공개 타일)
  icons/, manifest.webmanifest, sw.js   PWA (scope /sangga/, network-first)
```

## 데이터 흐름

| 기능 | 저장처 | 비고 |
|---|---|---|
| 대표 실매물 `ilwon-real-01` · 사용자 등록 매물 | **공용 D1** (`GET/POST /api/listings`) | 모든 기기에서 실시간 공유 |
| 예시 매물 12건 | `js/data.js` (정적) | 뱃지 `예시`, 연락처는 `0507-0000-100X` 시연용 |
| 내 등록 관리 권한 | `localStorage` `sanggaon.myListings.v1` (`{id, ownerToken, pin, title}`) | 다른 기기에서는 상세 화면의 **PIN으로 내 매물 관리** |
| 찜 · 신고/문의 내역 · 면적 단위 | `localStorage` (`sanggaon.favs.v1`, `.reports.v1`, `.inquiries.v1`, `.unit.v1`) | 백업 탭에서 JSON 이전 |
| 인증 세션 | `localStorage` `sanggaon.auth.v1` (`authToken`, 30분) | 만료 시 401 → 자동으로 STEP 1 재요청 |

## 공용 API (요약)

베이스: `https://sanggaon-api.shootjh.workers.dev/api` (계약: `work/sanggaon-api/api-contract.json`)

- `GET /listings` · `GET /listings/:id`
- `POST /auth/verify-demo` `{name, phone, method, consent:true, code:'123456'}` → `authToken`(30분)
- `POST /listings` (`authToken` 필수, `managePin` 4~8자리, 사진 최대 6장·장당 180KB 이하) → `{id, ownerToken, listing}`
- `PATCH /listings/:id` · `DELETE /listings/:id` — `X-Owner-Token` 또는 `managePin`
- `POST /listings/:id/inquiries` · `POST /listings/:id/reports` (신고 3건↑ → `reviewFlag=1`, 뱃지 `검토 중`)

## 실서비스 전환 시 남은 것

- **본인인증**: 지금은 테스트 모드(OTP `123456`, 법적 효력 없음). PortOne V2 통합본인인증(약 ₩40/건, PG 계약)으로 교체 — Worker `POST /auth/verify-portone` 스텁과 `js/auth-provider.js` 의 `verifyWithPortOne()` 참고.
- **문의함(등록자용)**: 문의는 D1에 저장되지만 등록자가 앱에서 읽는 API는 아직 없음.
- **매매가**: D1 스키마에 `sale_price` 컬럼이 없어 API 등록 매매 매물은 "매매가 문의"로 표시됨(예시 매물은 `salePrice` 표시).
- **안심번호 발급**: 실사용자 등록 시에는 번호 공개 또는 문의 접수 중 선택 (0507 안심번호 발급은 통신사/PG 연동 필요).
