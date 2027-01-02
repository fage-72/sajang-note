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
- `GET /listings/:id/inquiries` — **등록자 전용 받은 문의함** (`X-Owner-Token` / `Authorization: Bearer` / `X-Manage-Pin` / `?pin=`; 자격 없음 401, 불일치 403) → `{listingId, count, inquiries:[{id, senderName, senderPhone, message, createdAt}]}` 최신순

### v3 추가 (매매가 · 받은 문의함)
- **매매가 `salePrice`(만원)** — D1 `listings.sale_price` 컬럼. `POST /listings`·`PATCH /listings/:id` 에 `salePrice`(또는 `sale_price`) 전달. `dealType === '매매'` 이면 필수(0이면 400), 그 외에는 0으로 저장. 응답에 `sale_price`·`salePrice` 둘 다 포함.
- **등록 폼**: 거래 구분이 `매매` 면 `매매가(만원)` 입력칸이 나타나고(보증금·월세·관리비·권리금 줄은 숨김) 실시간으로 `85,000 → 8억 5,000만 원` 도우미 표시. 매물 수정 모달에서도 매매가 수정 가능.
- **표시**: 카드·지도 핀 `매매 6.8억`, 상세 배너 `매매가 6억 8,000만 원`.
- **받은 문의함**: `내 등록` 드로어의 각 매물 카드에 `📩 받은 문의 N건` 버튼 → 문의함 모달(보낸 사람 이름·전화 `tel:` 링크·번호 복사·내용·시각). 상세의 `🔑 PIN으로 내 매물 관리` 모달에서도 `📩 받은 문의 보기` 로 다른 기기에서 PIN만으로 확인 가능.
- **공개 문의 건수**: `GET /listings`·`GET /listings/:id` 응답에 `inquiryCount`(정수)만 포함(문의 내용·전화번호는 비공개). 상세 화면에 `문의 N건` 뮈게 표시.
- **광고·요금 모달**: `내 활동` 드로어 헤더의 `광고·요금` 버튼 · 하단 푸터 `광고·요금` · 내 등록의 `강조핀·끌어올리기` 버튼 → 비중개 단순 광고 이용료 6종 안내(일반 등록 무료 / 끌어올리기 4,900원 / 강조핀 29,000원 / 최상단 99,000원 / 추가등록 건당 19,900원 / 배너 월 150,000원, 부가세 포함 제안가). 결제는 연동 전이며 `mailto:shootjh@gmail.com?subject=[상가온] 광고 문의` 로 사전 문의만 받는다(가짜 결제 없음).
- **약관·개인정보 모달**: 좌측 목록 패널/모바일 목록 하단 푸터의 `직거래 이용약관` · `개인정보 처리방침` · `광고·요금` · `shootjh@gmail.com` 링크. 개인정보 처리방침은 개인정보 보호법 제30조 주요 항목(수집·목적·파기·국외이전(Cloudflare/GitHub)·위치정보·localStorage·책임자) 초안.
- **향후 유료 강조핀 스타일**: `.pin.promo`(추천 배지)·`.badge.promo` CSS 지원. 현재 `ilwon-real-01` 은 기존 `✓ 직거래 · 본인인증` 뱃지 그대로(유료 AD 오표기 없음).

## 실서비스 전환 시 남은 것

- **본인인증**: 지금은 테스트 모드(OTP `123456`, 법적 효력 없음). PortOne V2 통합본인인증(약 ₩40/건, PG 계약)으로 교체 — Worker `POST /auth/verify-portone` 스텁과 `js/auth-provider.js` 의 `verifyWithPortOne()` 참고.
- **안심번호 발급**: 실사용자 등록 시에는 번호 공개 또는 문의 접수 중 선택 (0507 안심번호 발급은 통신사/PG 연동 필요).

## 변경 이력
- v3 (2027-01-02): 매매가(`sale_price`) 등록·수정·필터·표시 + 등록자 받은 문의함(API·UI) + `inquiryCount`. PWA 캐시 `sanggaon-v3`.
- v2 (2027-01-02): 공용 API 연동·지도·본인인증 2단계 등록.
