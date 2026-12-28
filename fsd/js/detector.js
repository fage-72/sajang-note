// 온디바이스 객체 인식 — 모드별 모델 자동 전환(티어 캐시)
//   · fast     : MediaPipe EfficientDet-Lite0 (float16) — 🚗 주행 (빠른 반응 속도, 기존 그대로)
//   · accurate : YOLO11n COCO 80종 (ONNX Runtime Web) — 🐾 돌봄 · 🏪 매장 (정확도 우선)
// 티어별 인스턴스를 캐시해 두므로, 모드를 오갈 때 이미 받은 모델은
// 다시 다운로드하지 않고 즉시 전환된다. (처음 정밀 모델로 갈 때만 YOLO11n을 내려받는다)
// 모델 파일은 같은 출처(./models/yolo11n.onnx, 약 10.4MB)에 두어 CORS/404 위험을 없앴다.
// ONNX Runtime Web은 CDN에서 동적 로드하며, 데스크톱 하드웨어 GPU에서만 WebGPU를 먼저 쓰고
// (불안정하면 WASM 폴백), 모바일(Android/iPad/iPhone)·헤드리스·소프트웨어 렌더링은 처음부터 WASM을 쓴다.
// 모바일 WASM 추론은 다음 추론 전에 최소 쿨다운(140ms)을 두어 카메라 렌더링·터치·화면 캡처가 끊기지 않게 한다.
import { COCO_MAP } from './config.js';

const TASKS_VERSION = '0.10.14';
const VISION_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VERSION}/vision_bundle.mjs`;
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VERSION}/wasm`;

const ORT_VERSION = '1.22.0';
const ORT_DIST_URL = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
const ORT_WASM_ESM_URL = `${ORT_DIST_URL}ort.wasm.bundle.min.mjs`;
const ORT_ALL_ESM_URL = `${ORT_DIST_URL}ort.all.bundle.min.mjs`;

const YOLO_MODEL_URL = new URL('../models/yolo11n.onnx', import.meta.url).href;
const YOLO_SIZE = 640;
const YOLO_CONF = 0.30;
const YOLO_IOU = 0.45;
const YOLO_MAX = 25;

// 모바일 여부 (Android·iPhone·iPad — iPadOS는 Macintosh UA + 터치로 판별)
const IS_MOBILE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')
  || (/Macintosh/i.test(navigator.userAgent || '') && (navigator.maxTouchPoints || 0) > 1);
// WASM 추론이 끝난 뒤 다음 추론을 시작하기 전 최소 쿨다운(ms).
// 큰 모델 추론을 연달아 돌리면 UI 스레드가 굳어 렌더링·터치·화면 캡처가 밀리므로
// 모바일은 140ms, 데스크톱 WASM은 40ms의 틈을 둔다(WebGPU는 0).
const YOLO_WASM_COOLDOWN_MS = IS_MOBILE ? 140 : 40;

export const MODEL_URLS = {
  fast: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/latest/efficientdet_lite0.tflite',
  accurate: YOLO_MODEL_URL,
};
// 모드 → 모델 티어 (주행은 Lite0 고속, 돌봄·매장은 YOLO11n 정밀)
export const MODE_TIER = { drive: 'fast', care: 'accurate', store: 'accurate' };
export const TIER_INFO = {
  fast: { model: 'EfficientDet-Lite0', ko: '고속' },
  accurate: { model: 'YOLO11n', ko: '정밀' },
};
export function tierForMode(mode) { return MODE_TIER[mode] || 'fast'; }

// YOLO COCO 80종 순서 (output [1, 84, N]의 4~83번 채널과 1:1)
const YOLO_CLASSES = [
  'person', 'bicycle', 'car', 'motorcycle', 'airplane', 'bus', 'train', 'truck', 'boat', 'traffic light',
  'fire hydrant', 'stop sign', 'parking meter', 'bench', 'bird', 'cat', 'dog', 'horse', 'sheep', 'cow',
  'elephant', 'bear', 'zebra', 'giraffe', 'backpack', 'umbrella', 'handbag', 'tie', 'suitcase', 'frisbee',
  'skis', 'snowboard', 'sports ball', 'kite', 'baseball bat', 'baseball glove', 'skateboard', 'surfboard', 'tennis racket', 'bottle',
  'wine glass', 'cup', 'fork', 'knife', 'spoon', 'bowl', 'banana', 'apple', 'sandwich', 'orange',
  'broccoli', 'carrot', 'hot dog', 'pizza', 'donut', 'cake', 'chair', 'couch', 'potted plant', 'bed',
  'dining table', 'toilet', 'tv', 'laptop', 'mouse', 'remote', 'keyboard', 'cell phone', 'microwave', 'oven',
  'toaster', 'sink', 'refrigerator', 'book', 'clock', 'vase', 'scissors', 'teddy bear', 'hair drier', 'toothbrush',
];
// 앱에서 쓰는 18개 클래스만 미리 골라 둔다(80종 전체를 훑지 않아 디코딩이 빠르다).
const YOLO_MAPPED = YOLO_CLASSES
  .map((raw, index) => ({ index, raw, label: COCO_MAP[raw] }))
  .filter((m) => !!m.label);

// MediaPipe WASM(fileset)·vision_bundle 은 fast 티어에서 한 번만 불러온다
let visionPromise = null;
function loadVision() {
  if (!visionPromise) {
    visionPromise = (async () => {
      const vision = await import(/* @vite-ignore */ VISION_URL);
      const fileset = await vision.FilesetResolver.forVisionTasks(WASM_URL);
      return { ObjectDetector: vision.ObjectDetector, fileset };
    })();
    visionPromise.catch(() => { visionPromise = null; }); // 실패 시 다음 호출에서 재시도
  }
  return visionPromise;
}

// ONNX Runtime Web ESM은 한 번만 불러온다. (WASM 전용 / WebGPU 포함)
let ortWasmPromise = null;
let ortAllPromise = null;
function loadOrtWasm() {
  if (!ortWasmPromise) {
    ortWasmPromise = import(/* @vite-ignore */ ORT_WASM_ESM_URL);
    ortWasmPromise.catch(() => { ortWasmPromise = null; });
  }
  return ortWasmPromise;
}
function loadOrtAll() {
  if (!ortAllPromise) {
    ortAllPromise = import(/* @vite-ignore */ ORT_ALL_ESM_URL);
    ortAllPromise.catch(() => { ortAllPromise = null; });
  }
  return ortAllPromise;
}

function configureOrt(ort) {
  // GitHub Pages에는 COOP/COEP 헤더가 없어 SharedArrayBuffer(멀티스레드)를 쓸 수 없다.
  // 단일 스레드 SIMD WASM으로 어디서나 동일하게 동작시킨다.
  ort.env.wasm.wasmPaths = ORT_DIST_URL;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.simd = true;
  ort.env.wasm.proxy = false;
  ort.env.logLevel = 'error';
}

function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
function boxIou(a, b) {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
  const iw = Math.max(0, x2 - x1), ih = Math.max(0, y2 - y1);
  const inter = iw * ih;
  const uni = a.w * a.h + b.w * b.h - inter;
  return uni > 0 ? inter / uni : 0;
}

export class Detector {
  /** @param {'fast'|'accurate'} [tier] 기본 티어 */
  constructor(tier = 'fast') {
    this.tier = MODEL_URLS[tier] ? tier : 'fast'; // 지금 사용할(원하는) 티어
    this.detectors = {};     // tier → { detector, delegate, ort? }  (한 번 로드한 모델은 캐시)
    this.loading = {};       // tier → 진행 중인 로드 Promise
    this.statusCb = {};      // tier → 상태 콜백
    this.lastStatus = {};    // tier → 마지막 상태 문구
    this.lastError = null;

    // YOLO 비동기 추론 상태 — detect()는 기존처럼 동기 시그니처를 유지하고,
    // 완료된 최신 결과가 있을 때만 배열을 돌려준다(없으면 null → 직전 검출 유지).
    this._yoloBusy = false;
    this._yoloPending = null;
    this._yoloRunId = 0;
    this._yoloErrorAt = 0;
    this._yoloNextAt = 0;   // WASM 쿨다운 — 이 시각 전에는 다음 추론을 시작하지 않는다
    this._yoloFallbackPromise = null;
    this._yoloCanvas = null;
    this._yoloCtx = null;
    this._yoloInput = null;
  }

  /** 현재 티어의 추론 세션 (아직 없으면 null) */
  get detector() {
    const e = this.detectors[this.tier];
    return e ? e.detector : null;
  }
  /** 현재 티어가 로드되어 바로 인식 가능한지 */
  get ready() { return !!this.detectors[this.tier]; }
  /** 현재 티어의 실행 백엔드 ('GPU' | 'CPU' | 'WebGPU' | 'WASM' | null) */
  get delegate() {
    const e = this.detectors[this.tier];
    return e ? e.delegate : null;
  }
  /** 해당 티어 모델이 이미 캐시되어 있는지 (재다운로드 없이 즉시 전환 가능) */
  hasTier(tier) { return !!this.detectors[tier]; }
  /** 로드는 하지 않고 "다음에 사용할 티어"만 바꿔 둔다 (소스 시작 시 load()가 그 티어를 로드) */
  selectTier(tier) {
    this.tier = MODEL_URLS[tier] ? tier : 'fast';
    return this.tier;
  }
  /** 이 Detector 인스턴스에 하나라도 로드된 모델이 있는지 */
  anyReady() { return Object.keys(this.detectors).length > 0; }
  loadedTiers() { return Object.keys(this.detectors); }

  // WebGL이 소프트웨어 렌더링(SwiftShader 등)이면 GPU delegate가 오히려 매우 느리므로 CPU(WASM)로 시작
  _prefersCpu() {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const r = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
      return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(r);
    } catch (e) {
      return false;
    }
  }

  _setStatus(tier, msg) {
    this.lastStatus[tier] = msg;
    const cb = this.statusCb[tier];
    if (cb) { try { cb(msg); } catch (e) { /* noop */ } }
  }

  /**
   * 티어를 바꾼다. 이미 로드된 티어면 즉시 사용(재다운로드 없음),
   * 처음 보는 티어면 그때 내려받는다.
   * @param {'fast'|'accurate'} tier
   * @param {(msg:string)=>void} [onStatus]
   */
  setTier(tier, onStatus) {
    const t = MODEL_URLS[tier] ? tier : 'fast';
    const changed = t !== this.tier;
    this.tier = t;
    if (changed) {
      // 이전 티어의 진행 중이던 YOLO 결과가 새 티어 화면에 섞이지 않게 한다.
      this._yoloRunId++;
      this._yoloBusy = false;
      this._yoloPending = null;
      this._yoloNextAt = 0;
    }
    if (onStatus) {
      this.statusCb[t] = onStatus;
      if (this.lastStatus[t]) { try { onStatus(this.lastStatus[t]); } catch (e) { /* noop */ } }
    }
    if (this.detectors[t]) return Promise.resolve(this.detectors[t].detector);
    return this._loadTier(t, onStatus);
  }

  /** 현재 티어를 로드한다(기본: fast) */
  load(onStatus = () => {}) {
    return this._loadTier(this.tier, onStatus);
  }

  _loadTier(tier, onStatus) {
    if (this.detectors[tier]) return Promise.resolve(this.detectors[tier].detector);
    if (onStatus) {
      this.statusCb[tier] = onStatus;
      if (this.lastStatus[tier]) { try { onStatus(this.lastStatus[tier]); } catch (e) { /* noop */ } }
    }
    if (this.loading[tier]) return this.loading[tier];

    const setStatus = (msg) => this._setStatus(tier, msg);
    const p = tier === 'accurate'
      ? this._loadYoloTier(tier, setStatus)
      : this._loadFastTier(tier, setStatus);

    this.loading[tier] = p;
    p.catch((e) => {
      console.error(`[FSD] AI 모델(${tier}) 로드 실패:`, e);
      this.lastError = e;
      setStatus('AI 모델 로드 실패');
    }).finally(() => {
      if (this.loading[tier] === p) delete this.loading[tier]; // 성공/실패와 무관하게 진행 표시 해제(실패 시 재시도 가능)
    });
    return p;
  }

  // ── fast: 기존 MediaPipe EfficientDet-Lite0 (주행 모드, 100% 유지) ──
  async _loadFastTier(tier, setStatus) {
    setStatus('AI 모듈 로딩 중…');
    const { ObjectDetector, fileset } = await loadVision();
    setStatus('WASM 초기화 중…');
    const opts = (delegate) => ({
      baseOptions: { modelAssetPath: MODEL_URLS[tier], delegate },
      runningMode: 'VIDEO',
      scoreThreshold: 0.32,
      maxResults: 25,
    });
    setStatus('인식 모델 준비 중…');
    const order = this._prefersCpu() ? ['CPU', 'GPU'] : ['GPU', 'CPU'];
    let lastErr = null;
    let entry = null;
    // TFLite WASM의 "INFO: ..." stderr 로그는 console.error로 찍히므로 잠시 걸러낸다
    const origErr = console.error;
    console.error = (...a) => {
      if (typeof a[0] === 'string' && /^(INFO|WARNING)\b/.test(a[0])) return;
      origErr.apply(console, a);
    };
    try {
      for (const delegate of order) {
        try {
          const d = await ObjectDetector.createFromOptions(fileset, opts(delegate));
          entry = { detector: d, delegate };
          break;
        } catch (e) {
          console.warn(`[FSD] ${tier}/${delegate} delegate 실패 → 다음 방식으로 재시도:`, e);
          lastErr = e;
        }
      }
    } finally {
      console.error = origErr;
    }
    if (!entry) throw lastErr || new Error('ObjectDetector 생성 실패');
    this.detectors[tier] = entry;
    this.lastError = null;
    setStatus('AI 준비 완료');
    return entry.detector;
  }

  // ── accurate: YOLO11n ONNX (돌봄·매장 모드) ──
  async _loadYoloTier(tier, setStatus) {
    setStatus('정밀 모델(YOLO11n) 준비 중…');

    // 하드웨어 WebGPU가 실제로 어댑터를 주는 데스크톱에서만 WebGPU를 먼저 시도한다.
    // 모바일은 WebGPU 드라이버 불안정·메모리 점유를 피해 처음부터 WASM을 쓴다.
    // 헤드리스(Chrome headless/SwiftShader)도 바로 WASM.
    let preferGpu = false;
    if (!IS_MOBILE) {
      try {
        if (!this._prefersCpu() && navigator.gpu && navigator.gpu.requestAdapter) {
          preferGpu = !!(await navigator.gpu.requestAdapter());
        }
      } catch (e) { preferGpu = false; }
    }

    setStatus(preferGpu ? 'YOLO11n WebGPU 준비 중…' : 'YOLO11n WASM 준비 중…');
    let ort = preferGpu ? await loadOrtAll() : await loadOrtWasm();
    configureOrt(ort);

    let session = null;
    let delegate = null;
    if (preferGpu) {
      try {
        session = await this._createYoloSession(ort, 'webgpu');
        delegate = 'WebGPU';
      } catch (e) {
        console.warn('[FSD] YOLO WebGPU 세션 실패 → WASM 폴백:', e);
      }
    }
    if (!session) {
      if (preferGpu) {
        setStatus('YOLO11n WASM 폴백 준비 중…');
        ort = await loadOrtWasm();
        configureOrt(ort);
      }
      session = await this._createYoloSession(ort, 'wasm');
      delegate = 'WASM';
    }

    const entry = { detector: session, delegate, ort };
    this.detectors[tier] = entry;
    this.lastError = null;
    this._yoloBusy = false;
    this._yoloPending = null;
    this._yoloNextAt = 0;
    setStatus('AI 준비 완료');
    return session;
  }

  _createYoloSession(ort, ep) {
    return ort.InferenceSession.create(YOLO_MODEL_URL, {
      executionProviders: [ep],
      graphOptimizationLevel: 'all',
    });
  }

  // WebGPU 세션은 만들어졌는데 실제 추론에서 실패하는 기기(드라이버·어댑터 문제)를 위한 런타임 폴백.
  _fallbackYoloWasm() {
    if (this._yoloFallbackPromise) return this._yoloFallbackPromise;
    this._yoloRunId++;
    this._yoloBusy = true;
    this._yoloPending = null;
    const p = (async () => {
      const ort = await loadOrtWasm();
      configureOrt(ort);
      const session = await this._createYoloSession(ort, 'wasm');
      this.detectors.accurate = { detector: session, delegate: 'WASM', ort };
      this.lastStatus.accurate = 'AI 준비 완료';
      if (this.tier === 'accurate') {
        this._yoloBusy = false;
        this._yoloPending = null;
        this._yoloErrorAt = 0;
        this._yoloNextAt = 0;
      }
    })().catch((e) => {
      console.error('[FSD] YOLO WASM 폴백 실패:', e);
      this.lastError = e;
      this._yoloBusy = false;
      this._yoloErrorAt = performance.now() + 2000;
    }).finally(() => {
      this._yoloFallbackPromise = null;
    });
    this._yoloFallbackPromise = p;
    return p;
  }

  _prepareYoloInput(video, W, H) {
    const S = YOLO_SIZE;
    if (!this._yoloCanvas) {
      this._yoloCanvas = document.createElement('canvas');
      this._yoloCanvas.width = S;
      this._yoloCanvas.height = S;
      this._yoloCtx = this._yoloCanvas.getContext('2d', { willReadFrequently: true });
      this._yoloInput = new Float32Array(3 * S * S);
    }
    const ctx = this._yoloCtx;
    // letterbox: 비율 유지 → 640×640 중앙 패딩(114 회색), 좌표 역변환에 dx/dy·배율 사용
    const scale = Math.min(S / W, S / H);
    const rw = Math.max(1, Math.round(W * scale));
    const rh = Math.max(1, Math.round(H * scale));
    const dx = Math.floor((S - rw) / 2);
    const dy = Math.floor((S - rh) / 2);
    ctx.fillStyle = 'rgb(114,114,114)';
    ctx.fillRect(0, 0, S, S);
    ctx.drawImage(video, 0, 0, W, H, dx, dy, rw, rh);

    const rgba = ctx.getImageData(0, 0, S, S).data;
    const out = this._yoloInput;
    const plane = S * S;
    for (let i = 0, p = 0; i < plane; i++, p += 4) {
      out[i] = rgba[p] / 255;
      out[plane + i] = rgba[p + 1] / 255;
      out[plane * 2 + i] = rgba[p + 2] / 255;
    }
    return { data: out, sx: rw / W, sy: rh / H, dx, dy, W, H };
  }

  _decodeYolo(output, prep) {
    const data = output.data;
    const dims = output.dims || [];
    // 공식 YOLO11n export: [1, 84, N] (4 bbox + 80 class). 전치 형태 [1, N, 84]도 방어적으로 지원.
    let attrs = 0, n = 0, transposed = false;
    if (dims.length === 3 && dims[1] === 4 + YOLO_CLASSES.length) {
      attrs = dims[1]; n = dims[2];
    } else if (dims.length === 3 && dims[2] === 4 + YOLO_CLASSES.length) {
      attrs = dims[2]; n = dims[1]; transposed = true;
    } else {
      return [];
    }
    const at = transposed
      ? (a, i) => data[i * attrs + a]
      : (a, i) => data[a * n + i];

    const { sx, sy, dx, dy, W, H } = prep;
    const cands = [];
    for (let i = 0; i < n; i++) {
      let bestScore = 0, bestMap = null;
      for (let m = 0; m < YOLO_MAPPED.length; m++) {
        const map = YOLO_MAPPED[m];
        const s = at(4 + map.index, i);
        if (s > bestScore) { bestScore = s; bestMap = map; }
      }
      if (!bestMap || bestScore < YOLO_CONF) continue;

      const cx = at(0, i), cy = at(1, i), bw = at(2, i), bh = at(3, i);
      // 640×640 letterbox 좌표 → 원본 프레임 픽셀 → 정규화(0..1, 좌상단 원점)
      const x1 = ((cx - bw / 2 - dx) / sx) / W;
      const y1 = ((cy - bh / 2 - dy) / sy) / H;
      const x2 = ((cx + bw / 2 - dx) / sx) / W;
      const y2 = ((cy + bh / 2 - dy) / sy) / H;
      const nx1 = clamp01(x1), ny1 = clamp01(y1), nx2 = clamp01(x2), ny2 = clamp01(y2);
      const w = nx2 - nx1, h = ny2 - ny1;
      if (w <= 0.002 || h <= 0.002) continue;
      cands.push({
        label: bestMap.label,
        rawLabel: bestMap.raw,
        score: bestScore,
        box: { x: nx1, y: ny1, w, h },
      });
    }

    // 클래스별 NMS (같은 클래스끼리만 겹침 억제 → 강아지 여러 마리·사람과 강아지가 겹쳐도 각각 유지)
    cands.sort((a, b) => b.score - a.score);
    const kept = [];
    for (let i = 0; i < cands.length && kept.length < YOLO_MAX; i++) {
      const c = cands[i];
      let dup = false;
      for (let j = 0; j < kept.length; j++) {
        const k = kept[j];
        if (k.label === c.label && boxIou(k.box, c.box) > YOLO_IOU) { dup = true; break; }
      }
      if (!dup) kept.push(c);
    }
    return kept;
  }

  _detectYolo(video) {
    const entry = this.detectors.accurate;
    if (!entry || !entry.detector) return null;
    const W = video.videoWidth, H = video.videoHeight;
    if (!W || !H) return null;

    const now = performance.now();
    // 쿨다운 중에는 새 추론을 시작하지 않고 직전 검출 결과를 유지한다(UI 스레드에 렌더·터치·캡처 틈을 준다).
    if (!this._yoloBusy && !this._yoloPending && now >= this._yoloErrorAt && now >= this._yoloNextAt) {
      this._startYolo(video, entry, W, H);
    }
    if (this._yoloPending !== null) {
      const out = this._yoloPending;
      this._yoloPending = null;
      return out;
    }
    return null;
  }

  _startYolo(video, entry, W, H) {
    const runId = ++this._yoloRunId;
    this._yoloBusy = true;
    // 프레임 캡처·텐서 변환은 시작 시점에 동기로 끝내고, 추론만 백그라운드로 돌린다.
    let prep;
    try {
      prep = this._prepareYoloInput(video, W, H);
    } catch (e) {
      this._yoloBusy = false;
      console.warn('[FSD] YOLO 입력 준비 실패:', e);
      return;
    }
    const { ort, detector: session } = entry;
    let tensor;
    try {
      tensor = new ort.Tensor('float32', prep.data, [1, 3, YOLO_SIZE, YOLO_SIZE]);
    } catch (e) {
      this._yoloBusy = false;
      console.warn('[FSD] YOLO 텐서 생성 실패:', e);
      return;
    }
    const inputName = session.inputNames && session.inputNames[0];
    const feeds = { [inputName || 'images']: tensor };
    session.run(feeds).then((outputs) => {
      const outName = session.outputNames && session.outputNames[0];
      const out = (outName && outputs[outName]) || Object.values(outputs || {})[0];
      if (!out) return;
      const dets = this._decodeYolo(out, prep);
      if (this.tier === 'accurate' && this.detectors.accurate === entry) this._yoloPending = dets;
    }).catch((e) => {
      this._yoloErrorAt = performance.now() + 2000;
      if (this.tier === 'accurate' && this.detectors.accurate === entry) {
        this._yoloPending = [];
        if (entry.delegate === 'WebGPU') {
          console.warn('[FSD] YOLO WebGPU 추론 실패 → WASM 폴백:', e);
          this._fallbackYoloWasm();
        } else {
          console.warn('[FSD] YOLO 추론 실패(2초 후 재시도):', e);
        }
      }
    }).finally(() => {
      // WASM 추론 뒤에는 최소 쿨다운을 두어 다음 추론이 곧바로 이어 돌지 않게 한다.
      if (entry.delegate === 'WASM') this._yoloNextAt = performance.now() + YOLO_WASM_COOLDOWN_MS;
      if (runId === this._yoloRunId) this._yoloBusy = false;
    });
  }

  /** @param {HTMLVideoElement} video @param {number} ts ms (단조 증가) */
  detect(video, ts) {
    if (this.tier === 'accurate') return this._detectYolo(video);
    const det = this.detectors.fast ? this.detectors.fast.detector : null;
    if (!det) return null;
    const W = video.videoWidth, H = video.videoHeight;
    if (!W || !H) return null;
    let res;
    try {
      res = det.detectForVideo(video, ts);
    } catch (e) {
      // 타임스탬프 역행 등 일시적 오류는 조용히 넘김
      return null;
    }
    const out = [];
    const dets = res && res.detections ? res.detections : [];
    for (const d of dets) {
      const cat = d.categories && d.categories[0];
      if (!cat) continue;
      const name = String(cat.categoryName || '').toLowerCase();
      const label = COCO_MAP[name];
      if (!label) continue;
      const bb = d.boundingBox;
      if (!bb) continue;
      const x = Math.max(0, Math.min(1, bb.originX / W));
      const y = Math.max(0, Math.min(1, bb.originY / H));
      const w = Math.max(0, Math.min(1 - x, bb.width / W));
      const h = Math.max(0, Math.min(1 - y, bb.height / H));
      if (w <= 0 || h <= 0) continue;
      out.push({ label, rawLabel: name, score: cat.score ?? 0, box: { x, y, w, h } });
    }
    return out;
  }
}
