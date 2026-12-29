// Face View — 온디바이스 얼굴 검출 + 임베딩(face-api.js) 래퍼
// 모델 파일은 이 저장소의 ./models/ 에서 로드한다(외부 서버 전송 없음, 서버비 0원).
//
// 유사도(%) 환산식은 실제 공개 인물 사진(동일인 4쌍 · 타인 32쌍)으로 잰 Euclidean 거리 분포를 기준으로 정했다.
//   · 동일인 거리: 0.33 ~ 0.52
//   · 타인 거리:   0.58 ~ 0.99
//   match% = 115 − 92 × 거리  →  65% ≈ 거리 0.54(가장 느슨) · 72% ≈ 0.47(기본) · 90% ≈ 0.27(가장 엄격)
export const SIM = Object.freeze({ intercept: 115, slope: 92 });
export const THRESH = Object.freeze({ min: 65, max: 90, default: 72 });

export function distToPct(dist) {
  if (!Number.isFinite(dist)) return 0;
  return Math.max(0, Math.min(100, Math.round(SIM.intercept - SIM.slope * dist)));
}

export function pctToDist(pct) {
  return (SIM.intercept - pct) / SIM.slope;
}

export function euclid(a, b) {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return Math.sqrt(s);
}

export function srcSize(source) {
  if (!source) return { w: 0, h: 0 };
  const w = source.videoWidth || source.naturalWidth || source.width || 0;
  const h = source.videoHeight || source.naturalHeight || source.height || 0;
  return { w, h };
}

const MODEL_URL = './models';

export class FaceEngine {
  constructor() {
    this.ready = false;
    this.failed = null;
    this.loading = false;
    this.inputSize = FaceEngine.pickInputSize();
    this.isMobile = FaceEngine.detectMobile();
  }

  static detectMobile() {
    const ua = (navigator.userAgent || '');
    if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return true;
    return (navigator.maxTouchPoints || 0) > 1 && Math.min(screen.width, screen.height) < 600;
  }

  static pickInputSize() {
    // 작은 입력(224) = 빠름(폰), 큰 입력(320) = 작은 얼굴도 잘 잡음(PC)
    return FaceEngine.detectMobile() ? 224 : 320;
  }

  _opts(scoreThreshold = 0.4) {
    const fa = window.faceapi;
    return new fa.TinyFaceDetectorOptions({ inputSize: this.inputSize, scoreThreshold });
  }

  load(onProgress) {
    if (this.ready) return Promise.resolve();
    if (this.loading) return this._promise || Promise.resolve();
    const fa = window.faceapi;
    if (!fa) { this.failed = new Error('얼굴 인식 라이브러리를 불러오지 못했어요.'); return Promise.reject(this.failed); }
    this.loading = true;
    this._promise = (async () => {
      try {
        try { await fa.tf.setBackend('webgl'); } catch (e) { /* CPU/WASM 폴백 */ }
        try { await fa.tf.ready(); } catch (e) { /* noop */ }
        onProgress && onProgress('검출 모델 준비 중…');
        await fa.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
        onProgress && onProgress('특징점 모델 준비 중…');
        await fa.nets.faceLandmark68TinyNet.loadFromUri(MODEL_URL);
        onProgress && onProgress('얼굴 인식 모델 준비 중…');
        await fa.nets.faceRecognitionNet.loadFromUri(MODEL_URL);
        this.ready = true;
        this.failed = null;
      } catch (e) {
        this.failed = e;
        throw e;
      } finally {
        this.loading = false;
      }
    })();
    return this._promise;
  }

  /** 검출만(특징점·임베딩 없음) — 촬영 가이드용. 정규화 박스 반환 */
  async detectBoxes(source) {
    const fa = window.faceapi;
    if (!this.ready) throw new Error('모델이 아직 준비되지 않았어요.');
    const { w, h } = srcSize(source);
    if (!w || !h) return [];
    const res = await fa.detectAllFaces(source, this._opts(0.4));
    return res.map((d) => ({
      box: { x: d.box.x / w, y: d.box.y / h, w: d.box.width / w, h: d.box.height / h },
      score: d.score,
    }));
  }

  /** 검출 + 특징점 + 128차원 얼굴 임베딩. 박스는 0..1 정규화 좌표, 랜드마크는 원본 프레임 픽셀 좌표 */
  async detect(source) {
    const fa = window.faceapi;
    if (!this.ready) throw new Error('모델이 아직 준비되지 않았어요.');
    const { w, h } = srcSize(source);
    if (!w || !h) return [];
    const res = await fa.detectAllFaces(source, this._opts(0.4)).withFaceLandmarks(true).withFaceDescriptors();
    return res.map((f) => ({
      box: {
        x: f.detection.box.x / w,
        y: f.detection.box.y / h,
        w: f.detection.box.width / w,
        h: f.detection.box.height / h,
      },
      score: f.detection.score,
      descriptor: Array.from(f.descriptor),
      landmarks: (f.landmarks && f.landmarks.positions ? f.landmarks.positions : []).map((p) => ({ x: p.x, y: p.y })),
    }));
  }
}

/**
 * 임베딩 1개를 등록 명단 전체와 비교 — 인물별로 가장 닮은 등록 사진(최대 유사도) 기준.
 * @returns {{known:boolean, person:object|null, candidate:object|null, pct:number, dist:number|null}}
 */
export function matchDescriptor(descriptor, persons, thresholdPct) {
  let best = null;
  for (const p of persons || []) {
    for (const ph of p.photos || []) {
      if (!ph || !ph.descriptor || ph.descriptor.length !== 128) continue;
      const d = euclid(descriptor, ph.descriptor);
      if (!best || d < best.dist) best = { dist: d, person: p };
    }
  }
  if (!best) return { known: false, person: null, candidate: null, pct: 0, dist: null };
  const pct = distToPct(best.dist);
  const known = pct >= thresholdPct;
  return { known, person: known ? best.person : null, candidate: best.person, pct, dist: best.dist };
}
