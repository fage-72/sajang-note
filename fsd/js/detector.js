// 온디바이스 객체 인식 — MediaPipe Tasks Vision ObjectDetector
// 모드별 모델 자동 전환(티어 캐시)
//   · fast     : EfficientDet-Lite0 (float16) — 🚗 주행 (빠른 반응 속도)
//   · accurate : EfficientDet-Lite2 (float16) — 🐾 돌봄 · 🏪 매장 (정확도 우선)
// 티어별 ObjectDetector 인스턴스를 캐시해 두므로, 모드를 오갈 때 이미 받은 모델은
// 다시 다운로드하지 않고 즉시 전환된다. (처음 정밀 모델로 갈 때만 Lite2를 내려받는다)
// CDN에서 동적 로드, GPU delegate 실패 시 CPU로 폴백
import { COCO_MAP } from './config.js';

const TASKS_VERSION = '0.10.14';
const VISION_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VERSION}/vision_bundle.mjs`;
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VERSION}/wasm`;

export const MODEL_URLS = {
  fast: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/latest/efficientdet_lite0.tflite',
  accurate: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite2/float16/latest/efficientdet_lite2.tflite',
};
// 모드 → 모델 티어 (주행은 Lite0 고속, 돌봄·매장은 Lite2 정밀)
export const MODE_TIER = { drive: 'fast', care: 'accurate', store: 'accurate' };
export const TIER_INFO = {
  fast: { model: 'EfficientDet-Lite0', ko: '고속' },
  accurate: { model: 'EfficientDet-Lite2', ko: '정밀' },
};
export function tierForMode(mode) { return MODE_TIER[mode] || 'fast'; }

// WASM(fileset)·vision_bundle 은 티어와 무관하게 한 번만 불러온다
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
  /** @param {'fast'|'accurate'} [tier] 기본 티어 */
  constructor(tier = 'fast') {
    this.tier = MODEL_URLS[tier] ? tier : 'fast'; // 지금 사용할(원하는) 티어
    this.detectors = {};     // tier → { detector, delegate }  (한 번 로드한 모델은 캐시)
    this.loading = {};       // tier → 진행 중인 로드 Promise
    this.statusCb = {};      // tier → 상태 콜백
    this.lastStatus = {};    // tier → 마지막 상태 문구
    this.lastError = null;
  }

  /** 현재 티어의 ObjectDetector (아직 없으면 null) */
  get detector() {
    const e = this.detectors[this.tier];
    return e ? e.detector : null;
  }
  /** 현재 티어가 로드되어 바로 인식 가능한지 */
  get ready() { return !!this.detectors[this.tier]; }
  /** 현재 티어의 실행 delegate ('GPU' | 'CPU' | null) */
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

    const accurate = tier === 'accurate';
    const setStatus = (msg) => this._setStatus(tier, msg);

    const p = (async () => {
      setStatus(accurate ? '정밀 모델 준비 중…' : 'AI 모듈 로딩 중…');
      const { ObjectDetector, fileset } = await loadVision();
      setStatus(accurate ? '정밀 모델 준비 중…' : 'WASM 초기화 중…');
      const opts = (delegate) => ({
        baseOptions: { modelAssetPath: MODEL_URLS[tier], delegate },
        runningMode: 'VIDEO',
        scoreThreshold: 0.32,
        maxResults: 25,
      });
      setStatus(accurate ? '정밀 모델 준비 중…' : '인식 모델 준비 중…');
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
    })();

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

  /** @param {HTMLVideoElement} video @param {number} ts ms (단조 증가) */
  detect(video, ts) {
    const det = this.detector;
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
      out.push({ label, score: cat.score ?? 0, box: { x, y, w, h } });
    }
    return out;
  }
}
