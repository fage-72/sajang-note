/* ==========================================================================
   RealCheck — ② 픽셀·주파수 포렌식 (Canvas 2D + JS FFT, 전부 브라우저 로컬)
   · ELA(오류 수준 분석) 히트맵 — 재압축 차이로 합성·부분 수정 영역 탐지
   · 주파수 스펙트럼(2D FFT) + 고주파 에너지 + 주기적 패턴(격자) 피크
   · 노이즈 균일도(라플라시안 분산) — 과도한 매끄러움 / 들쭉날쭉한 노이즈 탐지
   ========================================================================== */

const SRC_MAX = 1024;   // ELA·분석 기준 최대 변 길이
const NOISE_MAX = 512;  // 노이즈 분석 최대 변 길이
const FFT_N = 256;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function toBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    if (canvas.toBlob) canvas.toBlob((b) => resolve(b), type, quality);
    else resolve(null);
  });
}

async function loadBitmap(blob) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(blob); } catch { /* fallthrough */ }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
    img.src = url;
  });
}

/* ------------------------------------------------------------------ ELA */
async function runELA(srcBitmap, srcW, srcH) {
  const scale = Math.min(1, SRC_MAX / Math.max(srcW, srcH));
  const w = Math.max(32, Math.round(srcW * scale));
  const h = Math.max(32, Math.round(srcH * scale));
  const c1 = makeCanvas(w, h);
  const g1 = c1.getContext('2d', { willReadFrequently: true });
  g1.fillStyle = '#ffffff'; g1.fillRect(0, 0, w, h);
  g1.drawImage(srcBitmap, 0, 0, w, h);
  const orig = g1.getImageData(0, 0, w, h).data;

  const blob = await toBlob(c1, 'image/jpeg', 0.90);
  const recompBmp = await loadBitmap(blob);
  const c2 = makeCanvas(w, h);
  const g2 = c2.getContext('2d', { willReadFrequently: true });
  g2.fillStyle = '#ffffff'; g2.fillRect(0, 0, w, h);
  g2.drawImage(recompBmp, 0, 0, w, h);
  if (recompBmp.close) recompBmp.close();
  const recomp = g2.getImageData(0, 0, w, h).data;

  const AMP = 15;
  const out = new ImageData(w, h);
  const od = out.data;
  let sum = 0, max = 0, cntHigh = 0;
  const hist = new Float64Array(256);
  const BW = 32;
  const bw = Math.ceil(w / BW), bh = Math.ceil(h / BW);
  const bSum = new Float64Array(bw * bh), bCnt = new Float64Array(bw * bh);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const dr = Math.abs(orig[i] - recomp[i]);
      const dg = Math.abs(orig[i + 1] - recomp[i + 1]);
      const db = Math.abs(orig[i + 2] - recomp[i + 2]);
      const d = (dr + dg + db) / 3;
      sum += d;
      if (d > max) max = d;
      hist[Math.min(255, Math.round(d))]++;
      const ad = Math.min(255, d * AMP * 1.0);
      if (d * AMP > 64) cntHigh++;
      // 색을 살린 증폭 히트맵
      od[i] = Math.min(255, 24 + dr * AMP * 1.25);
      od[i + 1] = Math.min(255, 20 + dg * AMP * 1.25);
      od[i + 2] = Math.min(255, 28 + db * AMP * 0.9);
      od[i + 3] = 255;
      const bi = Math.floor(y / BW) * bw + Math.floor(x / BW);
      bSum[bi] += d; bCnt[bi]++;
    }
  }
  const total = w * h;
  const pct = (p) => {
    let acc = 0; const target = total * p;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= target) return v; }
    return 255;
  };

  // 블록별 평균 오차 → 국소 이상(합성·부분 수정) 비율
  const bMeans = [];
  for (let i = 0; i < bSum.length; i++) if (bCnt[i] > 0) bMeans.push(bSum[i] / bCnt[i]);
  bMeans.sort((a, b) => a - b);
  const med = bMeans[Math.floor(bMeans.length / 2)] || 0;
  const maxB = bMeans[bMeans.length - 1] || 0;
  const blockRatio = med > 0 ? maxB / med : (maxB > 0 ? 99 : 0);

  const elaCanvas = makeCanvas(w, h);
  elaCanvas.getContext('2d').putImageData(out, 0, 0);

  return {
    canvas: elaCanvas, w, h,
    mean: sum / total, p95: pct(0.95), p99: pct(0.99), max,
    highFrac: cntHigh / total, blockRatio, blockMedian: med, blockMax: maxB,
  };
}

/* ------------------------------------------------------------------ noise */
function laplacianStats(gray, w, h) {
  const out = new Float32Array(w * h);
  let sumAbs = 0, cnt = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const l = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w];
      out[i] = l;
      sumAbs += Math.abs(l); cnt++;
    }
  }
  return { lap: out, meanAbs: cnt ? sumAbs / cnt : 0 };
}

function runNoise(srcBitmap, srcW, srcH) {
  const scale = Math.min(1, NOISE_MAX / Math.max(srcW, srcH));
  const w = Math.max(32, Math.round(srcW * scale));
  const h = Math.max(32, Math.round(srcH * scale));
  const c = makeCanvas(w, h);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
  g.drawImage(srcBitmap, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const gray = new Float32Array(w * h);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
  }
  const { lap, meanAbs } = laplacianStats(gray, w, h);
  const lapVar = meanAbs * meanAbs; // 참고용 크기 지표

  // 16×16 블록 라플라시안 분산
  const BS = 16;
  const bw = Math.floor(w / BS), bh = Math.floor(h / BS);
  const vars = [];
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      let s = 0, s2 = 0, n = 0;
      for (let y = 1; y < BS - 1; y++) {
        for (let x = 1; x < BS - 1; x++) {
          const v = lap[(by * BS + y) * w + (bx * BS + x)];
          s += v; s2 += v * v; n++;
        }
      }
      const m = s / n;
      vars.push(Math.max(0, s2 / n - m * m));
    }
  }
  vars.sort((a, b) => a - b);
  const mean = vars.reduce((a, b) => a + b, 0) / (vars.length || 1);
  const sd = Math.sqrt(vars.reduce((a, b) => a + (b - mean) ** 2, 0) / (vars.length || 1));
  const cv = mean > 0 ? sd / mean : 0;
  const median = vars[Math.floor(vars.length / 2)] || 0;
  const p10 = vars[Math.floor(vars.length * 0.1)] || 0;
  const p90 = vars[Math.floor(vars.length * 0.9)] || 0;
  const smoothFrac = vars.filter((v) => v < 1.0).length / (vars.length || 1);

  // 노이즈 잔차 맵 시각화
  const map = new ImageData(w, h);
  const md = map.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const v = Math.min(255, Math.abs(lap[i]) * 10);
      const p = i * 4;
      md[p] = Math.min(255, v * 0.55);
      md[p + 1] = Math.min(255, v * 0.95);
      md[p + 2] = Math.min(255, v);
      md[p + 3] = 255;
    }
  }
  const canvas = makeCanvas(w, h);
  canvas.getContext('2d').putImageData(map, 0, 0);

  return { canvas, w, h, meanAbs, lapVar, blockMeanVar: mean, blockMedianVar: median, cv, p10, p90, smoothFrac };
}

/* ------------------------------------------------------------------ FFT */
function fft1d(re, im, off, stride, n) {
  // bit reversal
  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const a = off + i * stride, b = off + j * stride;
      let t = re[a]; re[a] = re[b]; re[b] = t;
      t = im[a]; im[a] = im[b]; im[b] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = off + (i + k) * stride, b = off + (i + k + len / 2) * stride;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr; cr = ncr;
      }
    }
  }
}

function colormap(t) {
  // 0 → 짙은 남색, 0.5 → 파랑·청록, 0.8 → 하늘, 1 → 흰색
  t = Math.max(0, Math.min(1, t));
  const stops = [
    [0.0, [4, 8, 18]],
    [0.25, [16, 40, 96]],
    [0.5, [30, 120, 220]],
    [0.75, [90, 205, 255]],
    [0.92, [190, 240, 255]],
    [1.0, [255, 255, 255]],
  ];
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const [t0, c0] = stops[i - 1], [t1, c1] = stops[i];
      const f = (t - t0) / (t1 - t0 || 1);
      return [Math.round(c0[0] + (c1[0] - c0[0]) * f), Math.round(c0[1] + (c1[1] - c0[1]) * f), Math.round(c0[2] + (c1[2] - c0[2]) * f)];
    }
  }
  return stops[stops.length - 1][1];
}

function runFFT(srcBitmap, srcW, srcH) {
  const N = FFT_N;
  // 중앙 정사각형 영역을 256×256으로
  const side = Math.min(srcW, srcH);
  const sx = Math.floor((srcW - side) / 2), sy = Math.floor((srcH - side) / 2);
  const c = makeCanvas(N, N);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#808080'; g.fillRect(0, 0, N, N);
  g.drawImage(srcBitmap, sx, sy, side, side, 0, 0, N, N);
  const d = g.getImageData(0, 0, N, N).data;

  const re = new Float64Array(N * N), im = new Float64Array(N * N);
  for (let y = 0; y < N; y++) {
    const wy = 0.5 - 0.5 * Math.cos((2 * Math.PI * y) / (N - 1));
    for (let x = 0; x < N; x++) {
      const p = (y * N + x) * 4;
      const gray = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2] - 128;
      const wx = 0.5 - 0.5 * Math.cos((2 * Math.PI * x) / (N - 1));
      re[y * N + x] = gray * wx * wy;
    }
  }
  for (let y = 0; y < N; y++) fft1d(re, im, y * N, 1, N);
  for (let x = 0; x < N; x++) fft1d(re, im, x, N, N);

  // 로그 매그니튜드 + fftshift
  const logMag = new Float32Array(N * N);
  let maxLog = 0;
  for (let i = 0; i < N * N; i++) {
    const m = Math.hypot(re[i], im[i]);
    const v = Math.log1p(m);
    logMag[i] = v;
    if (v > maxLog) maxLog = v;
  }
  const half = N / 2;
  // 상위 99.5% 정규화
  const sorted = Float32Array.from(logMag).sort();
  const hi = sorted[Math.floor(sorted.length * 0.998)] || maxLog || 1;
  const lo = sorted[Math.floor(sorted.length * 0.05)] || 0;

  const img = new ImageData(N, N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const sx2 = (x - half + N) % N, sy2 = (y - half + N) % N;
      const v = logMag[sy2 * N + sx2];
      const t = Math.pow(Math.max(0, Math.min(1, (v - lo) / (hi - lo || 1))), 0.85);
      const [r, gg, b] = colormap(t);
      const p = (y * N + x) * 4;
      img.data[p] = r; img.data[p + 1] = gg; img.data[p + 2] = b; img.data[p + 3] = 255;
    }
  }
  const canvas = makeCanvas(N, N);
  canvas.getContext('2d').putImageData(img, 0, 0);

  // 방사형(링) 에너지 프로파일 — 축(수평·수직) 성분은 윈도우 누설이라 제외
  const rings = new Float64Array(20); // 0..1 을 20등분
  const ringCnt = new Float64Array(20);
  const hfBins = [];
  let hfPower = 0, midPower = 0, lowPower = 0;
  for (let y = 0; y < N; y++) {
    const fy = y < half ? y : y - N;
    for (let x = 0; x < N; x++) {
      const fx = x < half ? x : x - N;
      if (Math.abs(fx) <= 2 || Math.abs(fy) <= 2) continue; // 축 제외
      const r = Math.hypot(fx, fy) / half;
      if (r > 1) continue;
      const p = re[y * N + x] ** 2 + im[y * N + x] ** 2;
      const ri = Math.min(19, Math.floor(r * 20));
      rings[ri] += p; ringCnt[ri]++;
      if (r < 0.1) lowPower += p;
      else if (r < 0.5) midPower += p;
      else { hfPower += p; hfBins.push({ r, mag: Math.sqrt(p) }); }
    }
  }
  const totalMidHf = midPower + hfPower || 1;
  const hfRatio = hfPower / totalMidHf;

  // 주기적 격자 피크: 고주파 대역(r 0.25~0.95) 매그니튜드 최대 / 중앙값
  const band = [];
  for (let y = 0; y < N; y++) {
    const fy = y < half ? y : y - N;
    for (let x = 0; x < N; x++) {
      const fx = x < half ? x : x - N;
      if (Math.abs(fx) <= 2 || Math.abs(fy) <= 2) continue;
      const r = Math.hypot(fx, fy) / half;
      if (r < 0.25 || r > 0.95) continue;
      band.push({ mag: Math.sqrt(re[y * N + x] ** 2 + im[y * N + x] ** 2), r });
    }
  }
  band.sort((a, b) => a.mag - b.mag);
  const bMed = band[Math.floor(band.length / 2)]?.mag || 1e-9;
  const bMax = band[band.length - 1]?.mag || 0;
  const peakRatio = bMax / bMed;
  const peakR = band[band.length - 1]?.r || 0;
  const bP99 = band[Math.floor(band.length * 0.99)]?.mag || 0;
  const flatness = bMed / (bP99 || 1); // 높을수록 스펙트럼이 평평(자연)

  return { canvas, size: N, hfRatio, peakRatio, peakR, flatness, lowPower, midPower, hfPower };
}

/* ------------------------------------------------------------------ public */
export async function runForensics(srcBitmap, srcW, srcH, opts = {}) {
  const ela = await runELA(srcBitmap, srcW, srcH);
  const noise = runNoise(srcBitmap, srcW, srcH);
  const fft = runFFT(srcBitmap, srcW, srcH);

  /* ---- 종합 휴리스틱 점수 (참고 지표) ---- */
  let s = 40;
  const notes = [];
  // 1) 주기적 격자 패턴
  if (fft.peakRatio > 25) { s += 28; notes.push({ type: 'bad', text: '주파수 스펙트럼에서 주기적 격자 피크 감지 (업샘플링·생성 모델 흔적)' }); }
  else if (fft.peakRatio > 12) { s += 14; notes.push({ type: 'warn', text: '고주파 대역에 다소 뚜렷한 주기 피크' }); }
  else notes.push({ type: 'good', text: '주기적 격자 패턴 없음' });
  // 2) 고주파 에너지
  if (fft.hfRatio < 0.004) { s += 16; notes.push({ type: 'bad', text: '고주파 에너지가 매우 낮음 — 과도하게 매끄러운 영상' }); }
  else if (fft.hfRatio < 0.012) { s += 8; notes.push({ type: 'warn', text: '고주파 에너지가 낮은 편' }); }
  else notes.push({ type: 'good', text: '고주파(미세 디테일) 에너지 정상 범위' });
  // 3) 노이즈 매끄러움
  if (noise.smoothFrac > 0.72 && noise.meanAbs < 1.6) { s += 14; notes.push({ type: 'warn', text: '거의 모든 영역이 디지털처럼 매끄러움 (센서 노이즈 부족)' }); }
  else if (noise.smoothFrac < 0.35 && noise.meanAbs > 1.2) { s -= 12; notes.push({ type: 'good', text: '노이즈 분포가 자연스러워 뚜렷한 이상 없음' }); }
  // 4) ELA 국소 이상 (합성·부분 수정)
  if (ela.blockRatio > 5 && ela.p99 > 20) { s += 10; notes.push({ type: 'warn', text: 'ELA에서 국소적으로 오차가 큰 블록 — 합성·부분 수정 영역 가능성' }); }
  else if (ela.blockRatio < 3 && ela.p99 < 12) notes.push({ type: 'good', text: 'ELA 오차 분포 균일 — 부분 합성 흔적 없음' });

  s = Math.max(0, Math.min(100, Math.round(s)));

  return {
    ela, noise, fft, score: s, notes,
    isPng: !!opts.isPng,
  };
}
