/* ==========================================================================
   RealCheck — ③ 온디바이스 AI 딥러닝 모델 (onnxruntime-web · WASM · 서버 전송 0)
   모델: CommunityForensics-DeepfakeDet-ViT (ViT-Small/16 · 384px · INT8, MIT)
         University of Michigan, CVPR 2025 — AI 생성 이미지 탐지
   ========================================================================== */

export const AI_MODEL = {
  id: 'CommunityForensics-DeepfakeDet-ViT',
  name: 'CommunityForensics-DeepfakeDet-ViT',
  detail: 'ViT-S/16 · 384px · INT8 ONNX · 22MB',
  credit: 'University of Michigan (CVPR 2025) · MIT',
  url: './models/cf_int8.onnx',
  cacheName: 'realcheck-model-cf-int8-v1',
  bytes: 23028026,
};

const CROP = 384;
const SHORT = 440;
const MEAN = [0.48145466, 0.4578275, 0.40821073];
const STD = [0.26862954, 0.26130258, 0.27577711];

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

async function fetchModelBytes(url, onProgress) {
  let cache = null;
  try { cache = await caches.open(AI_MODEL.cacheName); } catch { cache = null; }
  if (cache) {
    try {
      const hit = await cache.match(url);
      if (hit) {
        onProgress({ phase: 'cache', loaded: AI_MODEL.bytes, total: AI_MODEL.bytes });
        return await hit.arrayBuffer();
      }
    } catch { /* ignore */ }
  }
  const res = await fetch(url, { cache: 'force-cache' });
  if (!res.ok) throw new Error(`모델 파일 로드 실패 (HTTP ${res.status})`);
  const total = Number(res.headers.get('content-length')) || AI_MODEL.bytes;
  let putPromise = null;
  if (cache) {
    try { putPromise = cache.put(url, res.clone()).catch(() => {}); } catch { putPromise = null; }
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

export class AIModel {
  constructor() {
    this.status = 'idle';      // idle | loading | ready | error
    this.progress = 0;         // 0..1
    this.error = null;
    this.session = null;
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
    if (this.status === 'ready') return Promise.resolve(this.session);
    if (this.loadPromise) return this.loadPromise;
    this.setStatus('loading', { progress: 0, error: null });
    this.loadPromise = (async () => {
      try {
        const ort = await waitForOrt();
        ort.env.wasm.wasmPaths = new URL('../vendor/', import.meta.url).href;
        ort.env.wasm.numThreads = 1;
        ort.env.logLevel = 'error';
        const buf = await fetchModelBytes(AI_MODEL.url, ({ loaded, total }) => {
          const p = total ? Math.min(1, loaded / total) : 0;
          if (p - this.progress > 0.01 || p >= 1) { this.progress = p; this.emit(); }
        });
        const session = await ort.InferenceSession.create(new Uint8Array(buf), {
          executionProviders: ['wasm'],
          graphOptimizationLevel: 'all',
        });
        this.session = session;
        this.setStatus('ready', { progress: 1, error: null });
        return session;
      } catch (e) {
        this.loadPromise = null;
        this.setStatus('error', { error: (e && e.message) || String(e) });
        throw e;
      }
    })();
    return this.loadPromise;
  }

  /* 이미지(ImageBitmap/HTMLImageElement) → 384×384 CLIP 정규화 텐서 → sigmoid(logit) */
  async classify(srcBitmap, srcW, srcH) {
    const ort = await waitForOrt();
    const t0 = performance.now();
    const scale = SHORT / Math.min(srcW, srcH);
    const nw = Math.max(CROP, Math.round(srcW * scale));
    const nh = Math.max(CROP, Math.round(srcH * scale));
    const big = document.createElement('canvas');
    big.width = nw; big.height = nh;
    const gb = big.getContext('2d', { willReadFrequently: true });
    gb.imageSmoothingEnabled = true;
    gb.imageSmoothingQuality = 'high';
    gb.fillStyle = '#808080'; gb.fillRect(0, 0, nw, nh);
    gb.drawImage(srcBitmap, 0, 0, nw, nh);

    const crop = document.createElement('canvas');
    crop.width = CROP; crop.height = CROP;
    const gc = crop.getContext('2d', { willReadFrequently: true });
    gc.fillStyle = '#808080'; gc.fillRect(0, 0, CROP, CROP);
    const left = Math.floor((nw - CROP) / 2), top = Math.floor((nh - CROP) / 2);
    gc.drawImage(big, left, top, CROP, CROP, 0, 0, CROP, CROP);
    const d = gc.getImageData(0, 0, CROP, CROP).data;

    const area = CROP * CROP;
    const data = new Float32Array(3 * area);
    for (let i = 0, p = 0; i < area; i++, p += 4) {
      data[i] = (d[p] / 255 - MEAN[0]) / STD[0];
      data[area + i] = (d[p + 1] / 255 - MEAN[1]) / STD[1];
      data[2 * area + i] = (d[p + 2] / 255 - MEAN[2]) / STD[2];
    }
    const tensor = new ort.Tensor('float32', data, [1, 3, CROP, CROP]);
    const feeds = {};
    feeds[this.session.inputNames ? this.session.inputNames[0] : 'pixel_values'] = tensor;
    const out = await this.session.run(feeds);
    const key = this.session.outputNames ? this.session.outputNames[0] : 'logits';
    const logit = Number(out[key].data[0]);
    const fake = 1 / (1 + Math.exp(-logit));
    const ms = Math.round(performance.now() - t0);
    return { fake, real: 1 - fake, logit, ms };
  }
}
