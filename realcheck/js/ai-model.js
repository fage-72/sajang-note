/* ==========================================================================
   RealCheck — ③ 온디바이스 AI 딥러닝 모델 (onnxruntime-web · WASM · 서버 전송 0)

   2-모델 앙상블 (둘 다 MIT, FP16 ONNX · 합계 88MB)
   A. CommunityForensics v11 (fev) — Community Forensics ViT-S/16@384 (University of Michigan)의
      MIT 라이선스 fine-tune (angelhd25/ull-ai-image-detector, commfor384_web_fp32 → fp16 변환)
   B. Community Forensics Frontier 2026-08 — OpenFake·최신 생성기(GPT Image, FLUX 2, Imagen 3/4,
      Seedream 4/5, Qwen Image, Midjourney, Z-Image …)로 2026-08 추가 학습한 ViT-S/16@384
      (Thermostatic/community-forensics-frontier-detector-2026-08, MIT, fp16)

   결합 규칙: AI 확률 = min(model A, model B)  ← 두 모델이 모두 확신할 때만 AI로 판정(보수적)
   두 모델의 판단이 크게 엇갈리면(max ≥ 50% > min) 판정 보류 쪽으로 처리합니다.
   ========================================================================== */

const CACHE_NAME = 'realcheck-models-v2';
const OLD_CACHES = ['realcheck-model-cf-int8-v1'];

const CROP = 384;
const SHORT = 440;

const CLIP_MEAN = [0.48145466, 0.4578275, 0.40821073];
const CLIP_STD = [0.26862954, 0.26130258, 0.27577711];
const IMAGENET_MEAN = [0.485, 0.456, 0.406];
const IMAGENET_STD = [0.229, 0.224, 0.225];

export const AI_MODELS = [
  {
    id: 'cfv11',
    name: 'CommunityForensics v11 (fev)',
    short: 'CF v11 (fev)',
    detail: 'ViT-S/16 · 384px · FP16 ONNX · 44.7MB · MIT',
    url: './models/fev_v11_fp16.onnx',
    inputName: 'pixel_values',
    bytes: 44748451,
    filter: 'bicubic',
    mean: CLIP_MEAN,
    std: CLIP_STD,
    calib: { slope: 1, intercept: 0 },
    credit: 'University of Michigan (Community Forensics) · fev v11 fine-tune · MIT',
  },
  {
    id: 'frontier2026',
    name: 'Community Forensics Frontier 2026-08',
    short: 'Frontier 2026-08',
    detail: 'ViT-S/16 · 384px · FP16 ONNX · 43.8MB · MIT',
    url: './models/frontier2026_fp16.onnx',
    inputName: 'images',
    bytes: 43778110,
    filter: 'bilinear',
    mean: IMAGENET_MEAN,
    std: IMAGENET_STD,
    calib: { slope: 1, intercept: -0.7403357915937764 },
    credit: 'Thermostatic (base: OwensLab Community Forensics) · MIT',
  },
];

export const AI_MODEL = {
  name: 'CommunityForensics ViT-S/16 앙상블 (2-모델 · MIT)',
  detail: 'ViT-S/16 · 384px · FP16 ONNX 2종 · 합계 88MB',
};

let ortReady = null;
function waitForOrt(timeoutMs = 15000) {
  if (window.ort && window.ort.InferenceSession) return Promise.resolve(window.ort);
  if (ortReady) return ortReady;
  ortReady = new Promise((resolve, reject) => {
    const t0 = performance.now();
    const tick = () => {
      if (window.ort && window.ort.InferenceSession) return resolve(window.ort);
      if (performance.now() - t0 > timeoutMs) return reject(new Error('onnxruntime-web 스크립트를 불러오지 못했습니다'));
      setTimeout(tick, 60);
    };
    tick();
  });
  return ortReady;
}

async function openCache() {
  try { return await caches.open(CACHE_NAME); } catch { return null; }
}

async function fetchModelBytes(model, onProgress) {
  const cache = await openCache();
  if (cache) {
    try {
      const hit = await cache.match(model.url);
      if (hit) {
        onProgress({ phase: 'cache', loaded: model.bytes, total: model.bytes });
        return await hit.arrayBuffer();
      }
    } catch { /* ignore */ }
  }
  const res = await fetch(model.url, { cache: 'force-cache' });
  if (!res.ok) throw new Error(`모델 파일 로드 실패 (HTTP ${res.status})`);
  const total = Number(res.headers.get('content-length')) || model.bytes;
  let putPromise = null;
  if (cache) {
    try { putPromise = cache.put(model.url, res.clone()).catch(() => {}); } catch { putPromise = null; }
  }
  if (!res.body || !res.body.getReader) {
    const buf = await res.arrayBuffer();
    onProgress({ phase: 'download', loaded: buf.byteLength, total });
    if (putPromise) await putPromise;
    return buf;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress({ phase: 'download', loaded, total });
  }
  if (putPromise) await putPromise;
  const out = new Uint8Array(loaded);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out.buffer;
}

/* --------------------------------------------------------------------------
   PIL 과 같은 필터의 리샘플러 (bicubic a=-0.5 / bilinear, 다운스케일 안티앨리어싱)
   - 브라우저 drawImage 필터는 엔진마다 달라 점수가 흔들려서 직접 계산합니다.
   -------------------------------------------------------------------------- */
function filterWeight(x, kind) {
  const ax = Math.abs(x);
  if (kind === 'bilinear') return ax < 1 ? 1 - ax : 0;
  // bicubic (Catmull-Rom 계열, a = -0.5) — PIL BICUBIC 과 동일한 필터
  if (ax < 1) return (1.5 * ax - 2.5) * ax * ax + 1;
  if (ax < 2) return ((-0.5 * ax + 2.5) * ax - 4) * ax + 2;
  return 0;
}

function buildContribs(srcLen, dstLen, kind) {
  const scale = srcLen / dstLen;
  const filterScale = Math.max(scale, 1);
  const support = (kind === 'bicubic' ? 2 : 1) * filterScale;
  const out = new Array(dstLen);
  for (let x = 0; x < dstLen; x++) {
    const center = (x + 0.5) * scale;
    let xmin = Math.floor(center - support + 0.5);
    let xmax = Math.floor(center + support + 0.5);
    if (xmin < 0) xmin = 0;
    if (xmax > srcLen) xmax = srcLen;
    const n = xmax - xmin;
    const w = new Float32Array(n);
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const wt = filterWeight((i + xmin + 0.5 - center) / filterScale, kind);
      w[i] = wt; sum += wt;
    }
    if (sum !== 0) for (let i = 0; i < n; i++) w[i] /= sum;
    out[x] = { start: xmin, w };
  }
  return out;
}

/* RGBA(원본) → nw×nh RGB(Float32, 0..255) */
function resampleRGB(rgba, sw, sh, nw, nh, kind) {
  const hContrib = buildContribs(sw, nw, kind);
  const vContrib = buildContribs(sh, nh, kind);
  // 가로 패스: sh × nw × 3
  const tmp = new Float32Array(sh * nw * 3);
  for (let y = 0; y < sh; y++) {
    const rowIn = y * sw * 4;
    const rowOut = y * nw * 3;
    for (let x = 0; x < nw; x++) {
      const c = hContrib[x];
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < c.w.length; i++) {
        const wt = c.w[i];
        if (wt === 0) continue;
        const p = rowIn + (c.start + i) * 4;
        r += rgba[p] * wt; g += rgba[p + 1] * wt; b += rgba[p + 2] * wt;
      }
      const o = rowOut + x * 3;
      tmp[o] = r; tmp[o + 1] = g; tmp[o + 2] = b;
    }
  }
  // 세로 패스: nh × nw × 3
  const dst = new Float32Array(nw * nh * 3);
  for (let y = 0; y < nh; y++) {
    const c = vContrib[y];
    const rowOut = y * nw * 3;
    for (let x = 0; x < nw; x++) {
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < c.w.length; i++) {
        const wt = c.w[i];
        if (wt === 0) continue;
        const p = ((c.start + i) * nw + x) * 3;
        r += tmp[p] * wt; g += tmp[p + 1] * wt; b += tmp[p + 2] * wt;
      }
      const o = rowOut + x * 3;
      dst[o] = r; dst[o + 1] = g; dst[o + 2] = b;
    }
  }
  return dst;
}

const MAX_SRC_SIDE = 2560;

/* 이미지 소스 → RGBA 픽셀 (아주 큰 사진은 2560px 로 한 번 줄여 메모리 보호) */
function readSourcePixels(srcBitmap, w, h) {
  let sw = w, sh = h;
  let canvas = document.createElement('canvas');
  let drawSrc = srcBitmap;
  const maxSide = Math.max(w, h);
  if (maxSide > MAX_SRC_SIDE) {
    const k = MAX_SRC_SIDE / maxSide;
    sw = Math.max(1, Math.round(w * k)); sh = Math.max(1, Math.round(h * k));
  }
  canvas.width = sw; canvas.height = sh;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(drawSrc, 0, 0, sw, sh);
  return { data: g.getImageData(0, 0, sw, sh).data, sw, sh };
}

/* PIL 전처리와 동일: 짧은 변 440 리샘플(모델별 bicubic/bilinear) → 중앙 384 크롭 → 정규화 CHW */
function buildTensor(pixels, model) {
  const { data, sw, sh } = pixels;
  const s = SHORT / Math.min(sw, sh);
  const nw = Math.max(CROP, Math.round(sw * s));
  const nh = Math.max(CROP, Math.round(sh * s));
  const rgb = resampleRGB(data, sw, sh, nw, nh, model.filter);
  const left = (nw - CROP) >> 1;
  const top = (nh - CROP) >> 1;
  const area = CROP * CROP;
  const out = new Float32Array(3 * area);
  const { mean, std } = model;
  for (let y = 0; y < CROP; y++) {
    const rowIn = ((top + y) * nw + left) * 3;
    const rowOut = y * CROP;
    for (let x = 0; x < CROP; x++) {
      const p = rowIn + x * 3;
      const i = rowOut + x;
      out[i] = (rgb[p] / 255 - mean[0]) / std[0];
      out[area + i] = (rgb[p + 1] / 255 - mean[1]) / std[1];
      out[2 * area + i] = (rgb[p + 2] / 255 - mean[2]) / std[2];
    }
  }
  return out;
}

function sigmoid(x) { return 1 / (1 + Math.exp(-x)); }

export class AIModel {
  constructor() {
    this.status = 'idle';      // idle | loading | ready | error
    this.progress = 0;         // 0..1
    this.error = null;
    this.sessions = new Map();
    this.loadPromise = null;
    this.listeners = new Set();
  }

  onStatus(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { for (const fn of this.listeners) { try { fn(this); } catch { /* ignore */ } } }

  setStatus(status, extra = {}) {
    this.status = status;
    Object.assign(this, extra);
    this.emit();
  }

  load() {
    if (this.status === 'ready') return Promise.resolve(this.sessions);
    if (this.loadPromise) return this.loadPromise;
    this.setStatus('loading', { progress: 0, error: null });
    this.loadPromise = (async () => {
      try {
        const ort = await waitForOrt();
        ort.env.wasm.wasmPaths = new URL('../vendor/', import.meta.url).href;
        ort.env.wasm.numThreads = 1;
        ort.env.logLevel = 'error';
        for (const c of OLD_CACHES) { try { await caches.delete(c); } catch { /* */ } }

        const totalBytes = AI_MODELS.reduce((a, m) => a + m.bytes, 0);
        let baseDone = 0;
        for (const model of AI_MODELS) {
          if (this.sessions.has(model.id)) { baseDone += model.bytes; continue; }
          let lastEmit = 0;
          const buf = await fetchModelBytes(model, ({ loaded }) => {
            const p = Math.min(1, (baseDone + Math.min(loaded, model.bytes)) / totalBytes);
            if (p - this.progress > 0.01 || p >= 1) {
              const now = performance.now();
              if (now - lastEmit > 60 || p >= 1) { this.progress = p; lastEmit = now; this.emit(); }
            }
          });
          const session = await ort.InferenceSession.create(new Uint8Array(buf), {
            executionProviders: ['wasm'],
            graphOptimizationLevel: 'all',
          });
          this.sessions.set(model.id, session);
          baseDone += model.bytes;
        }
        this.setStatus('ready', { progress: 1, error: null });
        return this.sessions;
      } catch (e) {
        this.loadPromise = null;
        this.sessions.clear();
        this.setStatus('error', { error: (e && e.message) || String(e) });
        throw e;
      }
    })();
    return this.loadPromise;
  }

  /* 이미지 → 모델별 전처리 → 각각 추론 → 보수적 결합 (min) */
  async classify(srcBitmap, srcW, srcH) {
    const ort = await waitForOrt();
    const t0 = performance.now();
    const pixels = readSourcePixels(srcBitmap, srcW, srcH);
    const results = [];
    for (const model of AI_MODELS) {
      const session = this.sessions.get(model.id);
      if (!session) throw new Error(`${model.name} 모델이 로드되지 않았습니다`);
      const t1 = performance.now();
      const data = buildTensor(pixels, model);
      const tensor = new ort.Tensor('float32', data, [1, 3, CROP, CROP]);
      const feeds = {};
      feeds[model.inputName] = tensor;
      const out = await session.run(feeds);
      const key = session.outputNames ? session.outputNames[0] : 'logits';
      const logit = Number(out[key].data[0]);
      const p = sigmoid(model.calib.slope * logit + model.calib.intercept);
      results.push({
        id: model.id, short: model.short, name: model.name,
        p, logit, ms: Math.round(performance.now() - t1),
      });
    }
    const ps = results.map((r) => r.p);
    const fake = Math.min(...ps);
    const maxFake = Math.max(...ps);
    const disagree = maxFake >= 0.5 && fake < 0.5;
    const ms = Math.round(performance.now() - t0);
    return { models: results, fake, maxFake, real: 1 - fake, disagree, ms };
  }
}
