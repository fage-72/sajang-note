# RealCheck — AI 사진 판별 (온디바이스)

`sajangtip.com/realcheck/` 에서 서비스하는 **AI 생성 사진 vs 실제 사진 판별 웹 앱**입니다.
사진은 **기기 브라우저 안에서만** 분석합니다. 서버 전송 0, API 비용 0, 로그인 없음.

## 사용법
- 사진을 드래그하거나「사진 선택」·「카메라로 촬영」·클립보드 붙여넣기(Ctrl+V)로 올리면 즉시 분석이 시작됩니다.
- 결과: 0~100% **종합 AI 의심 점수** + 판정 배지
  - **실제 사진 가능성 높음** (< 35)
  - **판별 보류 / 판별 보류 · 압축 손실 가능** (35 ~ 70)
  - **AI 생성 의심 높음** (≥ 70)

## 3단계 판별 엔진
| 단계 | 내용 | 구현 |
|---|---|---|
| ① 메타데이터·출처 | JPEG EXIF(제조사·모델·촬영일시·ISO·셔터·조리개·소프트웨어), PNG `tEXt`/`iTXt`/`zTXt`, XMP, IPTC/APP13, JPEG Comment, **C2PA(JUMBF `jumb`)**. Stable Diffusion `parameters`, ComfyUI `workflow`/`prompt`, Midjourney, DALL·E, Firefly, IPTC `trainedAlgorithmicMedia` 등 AI 흔적 탐색 + AI 생성기 정형 해상도(512·1024·896×1152 등) 플래그 | `js/metadata.js` (순수 JS 바이너리 파서) |
| ② 픽셀·주파수 포렌식 | **ELA 히트맵**(JPEG 품질 90% 재압축 후 원본과 차이 ×15), **2D FFT 주파수 스펙트럼**(로그 크기·고주파 에너지 비율·주기적 격자 피크), **노이즈 잔차**(라플라시안 분산·블록 균일도·매끄러운 영역 비율) | `js/forensics.js` (Canvas 2D + JS FFT) |
| ③ 온디바이스 AI 모델 | **CommunityForensics-DeepfakeDet-ViT** (ViT-Small/16 · 384px · INT8 ONNX 22MB · MIT) — 짧은 변 440 리사이즈 → 중앙 384 크롭 → CLIP 정규화 → 단일 logit → sigmoid = AI 생성 확률 | `js/ai-model.js` + `vendor/` (onnxruntime-web 1.31.1 WASM) + `models/cf_int8.onnx` |

모델을 불러오지 못하거나 오프라인일 때도 ①·② 결과만으로 판정을 계속하고, 상태 배지·재시도 버튼을 표시합니다.
모델 파일은 첫 로드 후 Cache Storage(`realcheck-model-cf-int8-v1`)에 저장되어 다음 방문부터는 재다운로드하지 않습니다.

## 파일 구조
```
realcheck/
├── index.html          화면
├── css/style.css       다크 테마 (FSD·Face View 톤)
├── js/app.js           업로드·진행·종합 점수·판정 로직
├── js/metadata.js      ① 메타데이터·출처 파서
├── js/forensics.js     ② ELA·FFT·노이즈 포렌식
├── js/ai-model.js      ③ onnxruntime-web 추론
├── vendor/             ort.wasm.min.js, ort-wasm-simd-threaded.mjs/.wasm (onnxruntime-web v1.31.1, MIT)
├── models/cf_int8.onnx CommunityForensics-DeepfakeDet-ViT INT8 (MIT)
├── icons/, manifest.json
└── README.md
```

## 종합 점수 가중치
- AI 모델 사용 가능 + AI 흔적(메타데이터) 발견 → 90 + 모델 확률×10 (하한 90)
- AI 모델 + 카메라/EXIF 단서 있음 → 메타 25% · 포렌식 15% · AI 60%
- AI 모델 + 메타데이터 없음 → 메타 10% · 포렌식 20% · AI 70%
- AI 모델 미로드 → 메타·포렌식만 (카메라 단서 있으면 55:45, 없으면 35:65)

> 결과는 참고용 보조 지표입니다. 메타데이터가 없거나 카톡·스크린샷으로 압축된 사진은 단서가 줄어 정확도가 낮아집니다.
> 100% 정확하지 않으므로 중요한 판단은 원본 파일과 출처를 함께 확인하세요.

## 출처 · 라이선스
- 모델: [buildborderless/CommunityForensics-DeepfakeDet-ViT](https://huggingface.co/buildborderless/CommunityForensics-DeepfakeDet-ViT) (Jeongsoo Park & Andrew Owens, University of Michigan — *Community Forensics*, CVPR 2025, MIT). `onnx/model_int8.onnx` 사용.
- 런타임: onnxruntime-web v1.31.1 (MIT), jsDelivr 배포본을 `vendor/`에 자체 호스팅.
- 이미지 처리·파싱: 외부 라이브러리 없이 브라우저 내장 Canvas 2D / WebAssembly만 사용.
