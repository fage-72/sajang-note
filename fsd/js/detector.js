// 온디바이스 객체 인식 — MediaPipe Tasks Vision ObjectDetector (EfficientDet-Lite0, float16)
// 🚗 주행 · 🐾 돌봄 · 🏪 매장 모든 모드가 같은 Lite0 모델 하나를 쓴다(약 3.3MB, 가볍고 빠름).
// CDN에서 동적 로드, GPU delegate 우선 → 실패 시 CPU(WASM)로 폴백.
import { COCO_MAP } from './config.js';

const TASKS_VERSION = '0.10.14';
const VISION_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VERSION}/vision_bundle.mjs`;
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VERSION}/wasm`;
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/latest/efficientdet_lite0.tflite';
export const MODEL_NAME = 'EfficientDet-Lite0';

// vision_bundle·WASM fileset 은 앱 전체에서 한 번만 불러온다(coordDetector 포함).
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

export class Detector {
  constructor() {
    this.detector = null;
    this.ready = false;
    this.loading = null;
    this.lastError = null;
    this.delegate = null;
    this.model = MODEL_NAME;
  }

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

  /** @param {(msg:string)=>void} onStatus */
  load(onStatus = () => {}) {
    if (this.ready) return Promise.resolve(this.detector);
    if (this.loading) return this.loading;

    const p = (async () => {
      onStatus('AI 모듈 로딩 중…');
      const { ObjectDetector, fileset } = await loadVision();
      onStatus('WASM 초기화 중…');
      const opts = (delegate) => ({
        baseOptions: { modelAssetPath: MODEL_URL, delegate },
        runningMode: 'VIDEO',
        scoreThreshold: 0.32,
        maxResults: 25,
      });
      onStatus('인식 모델 준비 중…');
      const order = this._prefersCpu() ? ['CPU', 'GPU'] : ['GPU', 'CPU'];
      let lastErr = null;
      // TFLite WASM의 "INFO: ..." stderr 로그는 console.error로 찍히므로 잠시 걸러낸다
      const origErr = console.error;
      console.error = (...a) => {
        if (typeof a[0] === 'string' && /^(INFO|WARNING)\b/.test(a[0])) return;
        origErr.apply(console, a);
      };
      try {
        for (const delegate of order) {
          try {
            this.detector = await ObjectDetector.createFromOptions(fileset, opts(delegate));
            this.delegate = delegate;
            break;
          } catch (e) {
            console.warn(`[FSD] ${delegate} delegate 실패 → 다음 방식으로 재시도:`, e);
            lastErr = e;
          }
        }
      } finally {
        console.error = origErr;
      }
      if (!this.detector) throw lastErr || new Error('ObjectDetector 생성 실패');
      this.ready = true;
      this.lastError = null;
      onStatus('AI 준비 완료');
      return this.detector;
    })();
    this.loading = p;

    p.then(() => {
      if (this.loading === p) this.loading = null; // 성공: 이후 호출은 ready 로 즉시 반환
    }, (e) => {
      console.error('[FSD] AI 모델 로드 실패:', e);
      this.lastError = e;
      if (this.loading === p) this.loading = null; // 실패 시 재시도 가능
      onStatus('AI 모델 로드 실패');
    });
    return p;
  }

  /** @param {HTMLVideoElement} video @param {number} ts ms (단조 증가) */
  detect(video, ts) {
    if (!this.detector) return null;
    const W = video.videoWidth, H = video.videoHeight;
    if (!W || !H) return null;
    let res;
    try {
      res = this.detector.detectForVideo(video, ts);
    } catch (e) {
      // 타임스탬프 역행 등 일시적 오류는 조용히 넘김
      return null;
    }
    const out = [];
    const dets = res && res.detections ? res.detections : [];
    for (const det of dets) {
      const cat = det.categories && det.categories[0];
      if (!cat) continue;
      const name = String(cat.categoryName || '').toLowerCase();
      const label = COCO_MAP[name];
      if (!label) continue;
      const bb = det.boundingBox;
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
