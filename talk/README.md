# TALK · 6개국어 여행회화 (`sajangtip.com/talk/`)

한국어로 **말하면(또는 입력하면)** 일본어 · 중국어 · 영어 · 프랑스어 · 이탈리아어 · 스페인어
여행 회화로 바꿔 주고, **따라 말하기**로 연습까지 도와주는 PWA 웹 앱입니다.
운영자 서버·비용 0원, 내장 회화는 오프라인에서도 동작합니다.

## 구성
- `index.html` — 음성 퍼스트 화면 (하단 탭: 통역 / 상황 연습 / 저장, 원형 말하기 버튼)
- `css/style.css` — 모바일 퍼스트(390px) + 데스크톱 스타일
- `js/app.js` — 매칭 · 번역 엔진 · TTS(Gemini TTS → 기기 내장 폴백) · 음성 인식 · 따라 말하기 · 루틴 · 롤플레이
- `data/01~10-*.js` — 내장 회화 DB (10가지 상황, 71문장 × 6개국어 + 한글 발음 + 핵심 어휘)
- `data/roles.js` — 상황 롤플레이 상대역·첫 마디 (10가지 상황 × 6개국어)
- `manifest.webmanifest`, `sw.js`, `icons/` — PWA (scope `/talk/`, 네트워크 우선 캐시)

## 하이브리드 번역 엔진 (3단계, 운영자 비용 0원)
1. **내장 회화 DB** — 조사·띄어쓰기·동의어를 무시하는 유사도 매칭. 즉시·오프라인·검증 문장.
2. **MyMemory 무료 번역 API** — 키 없이 자유 한국어 문장 (`ko|ja-JP` 등). 직역투·일일 한도 있음, 발음 표기 없음.
3. **본인 Gemini API 키 (BYOK)** — ⚙️ 설정에서 선택 입력. 브라우저 `localStorage`에만 저장되며
   자연스러운 회화체 + 한글 발음 + 핵심 단어 + 대체 표현을 JSON으로 받아옵니다. (기본 모델 `gemini-2.5-flash`)

## 🔊 음성 듣기 (Gemini TTS 1순위 · 기기 내장 TTS 안전 폴백)
- ⚙️ 설정의 **같은 Gemini 키(localStorage)** 로 `generativelanguage.googleapis.com/v1beta` 의 Gemini TTS 를 호출해 6개국어 원어민 발음을 재생합니다(`x-goog-api-key` 헤더, 키는 어디에도 기록·노출하지 않음).
- 모델: `GET /v1beta/models` 로 지원 TTS 모델을 한 번 탐색해 7일 캐시하고 `gemini-3.8-flash-lite-tts` → `gemini-3.8-flash-tts` → `gemini-3.1-flash-tts-preview` → `gemini-2.5-flash-preview-tts` → `gemini-2.5-flash-tts` → `gemini-2.5-pro-preview-tts` → `gemini-2.5-pro-tts` 순서로 자동 폴백합니다.
- Gemini 3.8 TTS: `parts[].text`(원문 그대로) + `speechMetadata.style` + `speechConfig.languageCode`(ja-JP·cmn-CN·en-US·fr-FR·it-IT·es-ES). 2.5/3.1 preview: "발음 지시 + 원문" 프롬프트. 응답이 raw PCM(`audio/L16;…rate=24000`)이면 44바이트 RIFF/WAVE 헤더를 붙여 재생하고, `audio/wav`·`audio/mpeg` 는 그대로 재생합니다.
- 생성한 문장은 메모리 캐시(`lang|text|voice`)에 두어 다시 듣기·🐢 천천히(`playbackRate=0.7`, `preservesPitch=true`)는 API 호출 없이 즉시 재생합니다. 생성 중 버튼은 `🔊 불러오는 중…`, 연속 탭 시 이전 요청은 abort.
- 키가 없거나 실패·오프라인일 때만 기기 내장 TTS 로 대신 읽되, **해당 언어 음성팩이 있을 때만** 재생합니다(없으면 한국어 보이스로 억지 읽지 않고 안내).
- ⚙️ 설정: 음성 엔진 토글(고품질 AI 음성 / 기기 내장 음성), 보이스 선택(Kore 기본 외 Zephyr·Puck·Charon·Aoede 등 10종), `🔊 테스트 듣기`(성공/실패 사유와 사용된 모델명 표시).

## 기능
- 🎙️ 하단 원형 **말하기** 버튼 (한국어 음성 인식 `ko-KR`, 미지원 브라우저는 타이핑 입력 안내)
- 6개국어 컴팩트 전환 바 — 한 번 말하고 언어만 바꿔 즉시 확인
- 결과 카드: 원문 · 한글 발음 · 뜻/의도 · 핵심 명사·동사 · 🔊 듣기(1.0x) · 🐢 천천히(0.7x) · 📱 크게 보여주기(쇼카드) · ⭐ 즐겨찾기 · 📋 복사
- 🎙️ **따라 말하기**: 목표 문장과 인식 결과를 비교해 단어/글자 일치도 점수 + 격려 피드백 (미지원 시 직접 완료)
- 🎓 **상황 연습 탭**: 오늘의 5문장 루틴 + 10가지 상황 롤플레이(상대 마디 → 내 답변 힌트 → 듣기·따라 말하기)
- ⭐ **저장 탭**: 오늘의 연습 카운트, 즐겨찾기, 최근 기록, 설정

## 개인정보
- 서버 없음. 즐겨찾기·최근 기록·학습 기록·Gemini 키는 모두 브라우저 `localStorage`에만 저장됩니다.
- Gemini 키는 Google API 호출에만 사용되며 코드·로그·저장소에 남지 않습니다.
