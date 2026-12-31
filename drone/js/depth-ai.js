/* FlyCut 플라이컷 — depth estimation
   1) proceduralDepth(): instant perspective-based depth (vanishing point + floor/ceiling
      falloff + image edge energy). Zero wait, always available.
   2) DepthAI: on-demand Depth Anything V2 Small (INT8 ONNX, 27MB) through
      onnxruntime-web (WASM) — runs in the browser, no server. Cached in Cache Storage
      (model) and IndexedDB (per-photo depth maps). */

const MODEL = {
  name: 'Depth Anything V2 Small · INT8',
  url: './models/depth_anything_v2_small_int8.onnx',
  bytes: 27258801,
  license: 'Apache-2.0',
};
export const AI_MODEL_INFO = MODEL;

const MODEL_CACHE = 'flycut-model-v1';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/* ------------------------------------------------------------------ */
/* Instant procedural depth (0 ms)                                     */
/* ------------------------------------------------------------------ */
export function proceduralDepth(bitmap, w, h) {
  // small luminance grid
  const side = 44;
  const sw = w >= h ? side : Math.max(8, Math.round(side * w / h));
  const sh = w >= h ? Math.max(8, Math.round(side * h / w)) : side;
  const sc = document.createElement('canvas');
  sc.width = sw; sc.height = sh;
  const sg = sc.getContext('2d', { willReadFrequently: true });
  sg.drawImage(bitmap, 0, 0, sw, sh);
  const sd = sg.getImageData(0, 0, sw, sh).data;
  const lum = new Float32Array(sw * sh);
  for (let i = 0; i < sw * sh; i++) lum[i] = (sd[i * 4] * 0.299 + sd[i * 4 + 1] * 0.587 + sd[i * 4 + 2] * 0.114) / 255;
  const edge = new Float32Array(sw * sh);
  let maxE = 0;
  for (let y = 1; y < sh - 1; y++) {
    for (let x = 1; x < sw - 1; x++) {
      const i = y * sw + x;
      const gx = lum[i + 1] - lum[i - 1];
      const gy = lum[i + sw] - lum[i - sw];
      const e = Math.min(1, Math.sqrt(gx * gx + gy * gy) * 2.2);
      edge[i] = e;
      if (e > maxE) maxE = e;
    }
  }
  if (maxE > 0) for (let i = 0; i < edge.length; i++) edge[i] = Math.pow(edge[i] / maxE, 0.8);

  // output depth map (long side 96)
  const LONG = 96;
  const dw = w >= h ? LONG : Math.max(16, Math.round(LONG * w / h));
  const dh = w >= h ? Math.max(16, Math.round(LONG * h / w)) : LONG;
  const out = new Uint8Array(dw * dh);
  const aspect = w / h;
  const vpU = 0.5, vpV = 0.44;
  // farthest corner distance from the vanishing point (normalised so corners ~ 1)
  let rmax = 0;
  for (const [cu, cv] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const r = Math.hypot((cu - vpU) * aspect, cv - vpV);
    if (r > rmax) rmax = r;
  }
  for (let y = 0; y < dh; y++) {
    const v = (y + 0.5) / dh;
    for (let x = 0; x < dw; x++) {
      const u = (x + 0.5) / dw;
      const r = Math.hypot((u - vpU) * aspect, v - vpV) / rmax;
      // radial depth from the vanishing point (centre far, edges/floor/ceiling near)
      let d = 0.08 + 0.92 * Math.pow(r, 1.25);
      // floor grows closer toward the bottom of the frame
      if (v > 0.5) d += 0.10 * Math.pow((v - 0.5) * 2, 1.6);
      // texture / edge energy lifts objects in front of the wall
      const ex = Math.min(sw - 1, Math.floor(u * sw));
      const ey = Math.min(sh - 1, Math.floor(v * sh));
      const e = edge[ey * sw + ex] || 0;
      d = d * 0.84 + (0.25 + 0.75 * e) * 0.16 * (0.6 + 0.4 * r);
      out[y * dw + x] = Math.round(clamp(d, 0, 1) * 255);
    }
  }
  return { data: out, w: dw, h: dh, source: 'procedural' };
}

/* ------------------------------------------------------------------ */
/* IndexedDB cache for per-photo AI depth maps                         */
/* ------------------------------------------------------------------ */
const DB_NAME = 'flycut-db';
const STORE = 'depth';

function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('no indexedDB'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGetDepth(key) {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const q = tx.objectStore(STORE).get(key);
      q.onsuccess = () => resolve(q.result || null);
      q.onerror = () => reject(q.error);
    });
  } catch { return null; }
}

export async function idbPutDepth(key, map) {
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ data: map.data, w: map.w, h: map.h, ms: map.ms || 0, ts: Date.now() }, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch { /* cache is best-effort */ }
}

/* content signature of a photo (16×16 luminance hash) */
export function photoKey(bitmap, w, h) {
  try {
    const c = document.createElement('canvas');
    c.width = 16; c.height = 16;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bitmap, 0, 0, 16, 16);
    const d = g.getImageData(0, 0, 16, 16).data;
    let hash = 2166136261 >>> 0;
    for (let i = 0; i < d.length; i += 4) {
      const l = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
      hash = Math.imul(hash ^ l, 16777619) >>> 0;
    }
    return `${w}x${h}_${hash.toString(36)}`;
  } catch { return null; }
}

/* ------------------------------------------------------------------ */
/* ONNX Runtime Web + Depth Anything V2 Small                          */
/* ------------------------------------------------------------------ */
let ortWait = null;
function waitORT(timeoutMs = 20000) {
  if (window.ort && window.ort.InferenceSession) return Promise.resolve(window.ort);
  if (ortWait) return ortWait;
  ortWait = new Promise((resolve, reject) => {
    const t0 = performance.now();
    const tick = () => {
      if (window.ort && window.ort.InferenceSession) return resolve(window.ort);
      if (performance.now() - t0 > timeoutMs) return reject(new Error('onnxruntime-web 스크립트를 불러오지 못했습니다'));
      setTimeout(tick, 50);
    };
    tick();
  });
  return ortWait;
}

async function fetchModelBytes(onProgress) {
  const url = new URL(MODEL.url, location.href).href;
  let cache = null;
  try { cache = await caches.open(MODEL_CACHE); } catch { /* ignore */ }
  if (cache) {
    try {
      const hit = await cache.match(url);
      if (hit) {
        const buf = await hit.arrayBuffer();
        onProgress(1, true);
        return { buf, cached: true };
      }
    } catch { /* ignore */ }
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`model HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length')) || MODEL.bytes;
  let putPromise = null;
  if (cache) { try { putPromise = cache.put(url, res.clone()).catch(() => {}); } catch { /* ignore */ } }
  if (!res.body || !res.body.getReader) {
    const buf = await res.arrayBuffer();
    onProgress(1, false);
    if (putPromise) await putPromise;
    return { buf, cached: false };
  }
  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress(Math.min(1, loaded / total), false);
  }
  if (putPromise) await putPromise;
  const out = new Uint8Array(loaded);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return { buf: out.buffer, cached: false };
}

const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

export class DepthAI {
  constructor() {
    this.status = 'idle'; // idle | loading | ready | error
    this.progress = 0;
    this.error = null;
    this.session = null;
    this.loadPromise = null;
    this.loadMs = 0;
    this.modelCached = false;
    this.inputName = 'pixel_values';
  }

  get ready() { return !!(this.session && this.status === 'ready'); }

  async load(onProgress) {
    if (this.session) return;
    if (this.loadPromise) return this.loadPromise;
    this.status = 'loading'; this.error = null; this.progress = 0;
    this.loadPromise = (async () => {
      const t0 = performance.now();
      try {
        const ort = await waitORT();
        ort.env.wasm.wasmPaths = new URL('../vendor/', import.meta.url).href;
        ort.env.wasm.numThreads = 1;
        ort.env.logLevel = 'error';
        const { buf, cached } = await fetchModelBytes((p) => {
          this.progress = p * 0.85;
          if (onProgress) onProgress(this.progress);
        });
        this.modelCached = cached;
        this.session = await ort.InferenceSession.create(new Uint8Array(buf), {
          executionProviders: ['wasm'],
          graphOptimizationLevel: 'all',
        });
        try { if (this.session.inputNames && this.session.inputNames.length) this.inputName = this.session.inputNames[0]; } catch { /* keep default */ }
        this.loadMs = Math.round(performance.now() - t0);
        this.status = 'ready'; this.progress = 1;
        if (onProgress) onProgress(1);
      } catch (e) {
        this.status = 'error';
        this.error = (e && e.message) || String(e);
        this.loadPromise = null;
        throw e;
      }
    })();
    return this.loadPromise;
  }

  /* bitmap -> { data:Uint8Array, w, h, ms } */
  async infer(bitmap, srcW, srcH) {
    const ort = window.ort;
    if (!this.session) throw new Error('model not loaded');

    // input size: keep aspect, both dims multiples of 14, about 141k pixels
    const AREA = 141000, MAXD = 518;
    const scale = Math.sqrt(AREA / (srcW * srcH));
    let nw = Math.max(14, Math.round(srcW * scale / 14) * 14);
    let nh = Math.max(14, Math.round(srcH * scale / 14) * 14);
    if (Math.max(nw, nh) > MAXD) {
      const k = MAXD / Math.max(nw, nh);
      nw = Math.max(14, Math.floor(nw * k / 14) * 14);
      nh = Math.max(14, Math.floor(nh * k / 14) * 14);
    }

    const cv = document.createElement('canvas');
    cv.width = nw; cv.height = nh;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(bitmap, 0, 0, nw, nh);
    const px = g.getImageData(0, 0, nw, nh).data;
    const area = nw * nh;
    const data = new Float32Array(3 * area);
    for (let i = 0; i < area; i++) {
      data[i] = (px[i * 4] / 255 - MEAN[0]) / STD[0];
      data[area + i] = (px[i * 4 + 1] / 255 - MEAN[1]) / STD[1];
      data[2 * area + i] = (px[i * 4 + 2] / 255 - MEAN[2]) / STD[2];
    }

    // let the UI paint "inferring…" before the (blocking) WASM run
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));

    const t0 = performance.now();
    const tensor = new ort.Tensor('float32', data, [1, 3, nh, nw]);
    const out = await this.session.run({ [this.inputName]: tensor });
    const o = out.predicted_depth || out[Object.keys(out)[0]];
    const ms = Math.round(performance.now() - t0);
    const dims = o.dims || [1, nh, nw];
    const oh = dims.length >= 3 ? dims[dims.length - 2] : nh;
    const ow = dims[dims.length - 1];
    const vals = o.data;
    return postprocess(vals, ow, oh, srcW, srcH, ms, [nw, nh]);
  }
}

/* predicted disparity (larger = nearer) -> 0..255 nearness map, long side 192 */
function postprocess(vals, ow, oh, srcW, srcH, ms, inputDims) {
  const n = ow * oh;
  // percentile stretch (2% .. 98%) to shrug off outliers
  const sorted = new Float32Array(n);
  for (let i = 0; i < n; i++) sorted[i] = vals[i];
  sorted.sort();
  let lo = sorted[Math.floor(n * 0.02)];
  let hi = sorted[Math.floor(n * 0.98)];
  if (!(hi > lo)) { lo = sorted[0]; hi = sorted[n - 1]; }
  if (!(hi > lo)) hi = lo + 1e-6;
  const range = hi - lo;

  const LONG = 192;
  let dw, dh;
  if (srcW >= srcH) { dw = LONG; dh = Math.max(16, Math.round(LONG * srcH / srcW)); }
  else { dh = LONG; dw = Math.max(16, Math.round(LONG * srcW / srcH)); }
  const out = new Uint8Array(dw * dh);
  for (let y = 0; y < dh; y++) {
    const y0 = Math.floor(y * oh / dh), y1 = Math.max(y0 + 1, Math.floor((y + 1) * oh / dh));
    for (let x = 0; x < dw; x++) {
      const x0 = Math.floor(x * ow / dw), x1 = Math.max(x0 + 1, Math.floor((x + 1) * ow / dw));
      let s = 0, c = 0;
      for (let yy = y0; yy < y1 && yy < oh; yy++) {
        const row = yy * ow;
        for (let xx = x0; xx < x1 && xx < ow; xx++) { s += clamp((vals[row + xx] - lo) / range, 0, 1); c++; }
      }
      const d = c ? s / c : 0;
      out[y * dw + x] = Math.round(Math.pow(d, 0.85) * 255);
    }
  }
  return { data: out, w: dw, h: dh, ms, input: inputDims, source: 'ai' };
}
