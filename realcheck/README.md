# RealCheck — AI 사진 판별 (온디바이스)

`sajangtip.com/realcheck/` 에서 서비스하는 **AI 생성 사진 vs 실제 사진 판별 웹 앱**입니다.
사진은 **기기 브라우저 안에서만** 분석합니다. 서버 전송 0, API 비용 0, 로그인 없음.

## 사용법
- 사진을 드래그하거나「사진 선택」·「카메라로 촬영」·클립보드 붙여넣기(Ctrl+V)로 올리면 즉시 분석이 시작됩니다.
- 결과: 0~100% **종합 AI 의심 점수** + 판정 배지
  - **AI 생성 의심 높음** (≥ 70)
  - **판별 보류 · 단서 부족 · 판별 보류** (35 ~ 69) — 메타데이터 없이 AI 점수가 애매하거나 두 AI 모델 판단이 엇갈릴 때
  - **실제 사진 가능성 높음** (< 35) — 메타데이터가 없어도 AI 모델 2종이 모두 뚜렷하게 "실제 사진" 쪽일 때만

## 3단계 판별 엔진
| 단계 | 내용 | 구현 |
|---|---|---|
| ① 메타데이터·출처 | JPEG EXIF(제조사·모델·촬영일시·ISO·셔터·조리개·소프트웨어), PNG `tEXt`/`iTXt`/`zTXt`, XMP, IPTC/APP13, JPEG Comment, **C2PA(JUMBF `jumb`)**. Stable Diffusion `parameters`, ComfyUI `workflow`/`prompt`, Midjourney, DALL·E, Firefly, IPTC `trainedAlgorithmicMedia` 등 AI 흔적 탐색 + AI 생성기 정형 해상도(512·1024·896×1152 등) 플래그 | `js/metadata.js` (순수 JS 바이너리 파서) |
| ② 픽셀·주파수 포렌식 | **ELA 히트맵**(JPEG 품질 90% 재압축 후 원본과 차이 ×15), **2D FFT 주파수 스펙트럼**(로그 크기·고주파 에너지 비율·주기적 격자 피크), **노이즈 잔차**(라플라시안 분산·블록 균일도·매끄러운 영역 비율) | `js/forensics.js` (Canvas 2D + JS FFT) |
| ③ 온디바이스 AI 모델 (2-모델 앙상블) | **A. CommunityForensics v11 (fev)** — Community Forensics ViT-S/16@384의 MIT fine-tune (fev v11, FP16 ONNX 44.7MB) · 짧은 변 440 **bicubic** 리샘플 → 중앙 384 크롭 → CLIP 정규화 → sigmoid<br>**B. Community Forensics Frontier 2026-08** — OpenFake·최신 생성기(GPT Image, FLUX 2, Imagen 3/4, Seedream 4/5, Qwen Image, Midjourney, Z-Image 등)로 2026-08 추가 학습한 ViT-S/16@384 (MIT, FP16 ONNX 43.8MB) · 짧은 변 440 **bilinear** 리샘플 → 중앙 384 크롭 → ImageNet 정규화 → sigmoid(logit − 0.7403) | `js/ai-model.js` + `vendor/` (onnxruntime-web 1.31.1 WASM) + `models/fev_v11_fp16.onnx` · `models/frontier2026_fp16.onnx` |

- 리샘플링은 브라우저 `drawImage` 필터 대신 **PIL과 같은 필터(bicubic a=−0.5 / bilinear + 안티앨리어싱)** 를 JS로 직접 계산해 파이썬 벤치마크와 같은 전처리를 맞췄습니다.
- **결합 규칙(보수적)**: 종합 AI 확률 = `min(모델 A, 모델 B)` — 두 모델이 모두 확신할 때만 AI 확률이 올라갑니다.
- 두 모델이 엇갈리면(`max ≥ 50%` 인데 `min < 50%`) AI 카드에「모델 의견 엇갈림」을 표시하고 최종 판정은 **판별 보류**로 내립니다.
- 모델을 불러오지 못하거나 오프라인일 때도 ①·② 결과만으로 판정을 계속하고, 상태 배지·재시도 버튼을 표시합니다.
- 모델 2종(합계 88MB)은 첫 로드 후 Cache Storage(`realcheck-models-v2`)에 저장되어 다음 방문부터는 재다운로드하지 않습니다. (구 모델 캐시 `realcheck-model-cf-int8-v1`은 자동 삭제)

## 파일 구조
```
realcheck/
├── index.html          화면
├── css/style.css       다크 테마 (FSD·Face View 톤)
├── js/app.js           업로드·진행·종합 점수·판정 로직
├── js/metadata.js      ① 메타데이터·출처 파서
├── js/forensics.js     ② ELA·FFT·노이즈 포렌식
├── js/ai-model.js      ③ onnxruntime-web 2-모델 추론 + PIL식 리샘플러
├── vendor/             ort.wasm.min.js, ort-wasm-simd-threaded.mjs/.wasm (onnxruntime-web v1.31.1, MIT)
├── models/fev_v11_fp16.onnx          CommunityForensics v11 (fev) FP16 (MIT)
├── models/frontier2026_fp16.onnx     Community Forensics Frontier 2026-08 FP16 (MIT)
├── icons/, manifest.json
└── README.md
```

## 종합 점수 · 판정 규칙 (v2)
- AI 모델 사용 가능 + AI 흔적(메타데이터) 발견 → 90 + 모델 확률×10 (하한 90) → **AI 생성 의심 높음**
- AI 모델 + 카메라/EXIF 단서 있음 → 메타 25% · 포렌식 15% · AI 60%
- AI 모델 + 메타데이터 없음 → 메타 10% · 포렌식 20% · AI 70%
- AI 모델 미로드 → 메타·포렌식만 (카메라 단서 있으면 55:45, 없으면 35:65)
- **판정 보류 보정**
  - 메타데이터(EXIF·AI 흔적)가 없고 AI 확률이 애매(≥ 15%)하면 점수가 낮게 나와도 "실제 사진 가능성 높음"이라고 단정하지 않고 **「단서 부족 · 판별 보류」**(표시 점수 최소 35)로 안내합니다.
  - 두 모델 판단이 엇갈리면 **「판별 보류 · 모델 의견 엇갈림」**으로 내립니다.

> 결과는 참고용 보조 지표입니다. 메타데이터가 없거나 카톡·스크린샷으로 압축된 사진은 단서가 줄어 정확도가 낮아집니다.
> 100% 정확하지 않으므로 중요한 판단은 원본 파일과 출처를 함께 확인하세요.

## 모델 업그레이드 기록 (v2, 2026-12-30)
- 기존 `CommunityForensics-DeepfakeDet-ViT` v1.1 INT8은 최신 생성기(Gemini 2.5 Flash Image 등)로 만든 극실사 AI 사진을 0.04~4%로 "실제 사진" 쪽으로 판정하는 한계가 있었습니다.
- 2024~2026 오픈소스 탐지 모델 12종을 실제 카메라·웹 실사진 17장 vs 최신 AI 사진 14장으로 직접 벤치마크한 뒤, 라이선스가 MIT이고 브라우저에서 FP16 ONNX로 돌아가는 두 모델을 앙상블로 채택했습니다.
  - 실제 사진(17장): "AI 생성 의심 높음" 0장, 최대 점수 57(판별 보류 1장)
  - 최신 AI 사진(핵심 테스트 포함 7장): 전부 "AI 생성 의심 높음"(71~83)
- **남는 한계**: 복잡한 네온 간판·야경 도시 사진, 아주 오래된 흑백 스캔처럼 텍스처가 특이한 실제 사진은 "판별 보류"까지 올라갈 수 있습니다. AI 생성 의심으로 단정된 실제 사진은 벤치마크 기준 없었습니다. 생성기가 계속 바뀌므로 모델도 주기적으로 교체가 필요합니다.

## 출처 · 라이선스
- 모델 A: [angelhd25/ull-ai-image-detector](https://huggingface.co/angelhd25/ull-ai-image-detector) `commfor384_web_fp32.onnx` (fev v13/v11, MIT) — 기반 [OwensLab/commfor-model-384](https://huggingface.co/OwensLab/commfor-model-384) (Jeongsoo Park & Andrew Owens, University of Michigan — *Community Forensics*, CVPR 2025, MIT). fp16 변환본 사용.
  - 참고: 모델 카드에 OpenFake 검증 분할(CC BY-NC 4.0)을 일부 학습에 사용했다는 주석이 있어, 데이터셋 라이선스가 가중치에 미치는 영향은 확정되지 않았다고 밝히고 있습니다.
- 모델 B: [Thermostatic/community-forensics-frontier-detector-2026-08](https://huggingface.co/Thermostatic/community-forensics-frontier-detector-2026-08) `community_forensics_frontier_fp16.onnx` (MIT, 2026-08-16, 44MB). 기반 OwensLab Community Forensics 384 (MIT).
- 런타임: onnxruntime-web v1.31.1 (MIT), jsDelivr 배포본을 `vendor/`에 자체 호스팅.
- 이미지 처리·파싱: 외부 라이브러리 없이 브라우저 내장 Canvas 2D / WebAssembly만 사용.
