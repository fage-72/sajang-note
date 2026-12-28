// 온디바이스 객체 인식 — MediaPipe Tasks Vision ObjectDetector (EfficientDet-Lite0, float16)
// CDN에서 동적 로드, GPU delegate 실패 시 CPU로 폴백
import { COCO_MAP } from './config.js';

const TASKS_VERSION = '0.10.14';
const VISION_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VERSION}/vision_bundle.mjs`;
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VERSION}/wasm`;
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/latest/efficientdet_lite0.tflite';

export class Detector {
  constructor() {
    this.detector = null;
    this.ready = false;
    this.loading = null;
    this.lastError = null;
  }

  /** @param {(msg:string)=>void} onStatus */
  load(onStatus = () => {}) {
    if (this.ready) return Promise.resolve(this.detector);
    if (this.loading) return this.loading;

    this.loading = (async () => {
      onStatus('AI 모듈 로딩 중…');
      const vision = await import(/* @vite-ignore */ VISION_URL);
      const { FilesetResolver, ObjectDetector } = vision;
      onStatus('WASM 초기화 중…');
      const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
      const opts = (delegate) => ({
        baseOptions: { modelAssetPath: MODEL_URL, delegate },
        runningMode: 'VIDEO',
        scoreThreshold: 0.32,
        maxResults: 25,
      });
      onStatus('인식 모델 준비 중…');
      try {
        this.detector = await ObjectDetector.createFromOptions(fileset, opts('GPU'));
      } catch (e) {
        console.warn('[FSD] GPU delegate 실패 → CPU로 재시도:', e);
        this.detector = await ObjectDetector.createFromOptions(fileset, opts('CPU'));
      }
      this.ready = true;
      onStatus('AI 준비 완료');
      return this.detector;
    })();

    this.loading.catch((e) => {
      console.error('[FSD] AI 모델 로드 실패:', e);
      this.lastError = e;
      this.loading = null;
      onStatus('AI 모델 로드 실패');
    });
    return this.loading;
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
      out.push({ label, score: cat.score ?? 0, box: { x, y, w, h } });
    }
    return out;
  }
}
