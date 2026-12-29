// Face View — 생체 확인(라이브니스): 눈 깜빡임 + 고개 움직임으로 정지 사진·정지 화면 스푸핑 방지
//
//  · 고개 움직임(Yaw/Pitch): 얼굴 랜드마크의 코끝(30)을 두 눈 중심의 '눈선 축'에 투영해
//      yaw   = 코끝의 눈선 방향 편차 / 눈 간 거리(IOD)
//      pitch = 코끝의 눈선 수직 높이 / IOD
//    로 계산한다. 세션 첫 자세(기준)에서 Yaw ≥ 0.14 또는 Pitch ≥ 0.13 이 2프레임 연속 벗어나면 통과.
//    (실측: 같은 사람의 다른 사진 자세 차이 dYaw 0.05~0.42 · dPitch 0.04~0.20, 정지 사진 프레임 간 지터 ≈ 0)
//  · 눈 깜빡임(EAR): 눈 윤곽 랜드마크(오른쪽 36~41, 왼쪽 42~47)로 EAR을 계산하되,
//    face-api 경량 랜드마크가 '감은 눈'의 눈 윤곽을 잘 따라오지 않는다는 실측(진짜 감은 사진에서 EAR 변화 <10%)이 있어
//    눈 영역 픽셀의 '상대적 어두움 비율'(피부 밝기 대비 62% 아래 픽셀 = 홍채·속눈썹이 차지하던 비율)을 함께 측정한다.
//    실측(진짜 감은 눈 사진): 눈 뜸 0.49~0.83 → 감음 0.04~0.12 로 급락.
//    기준(눈 뜸 최대값)의 55% 아래로 떨어졌다가(≥0.15 낙폭) 78% 이상으로 회복되면 깜빡임 1회로 인정.
//  · 양쪽(깜빡임 ≥ 1회 또는 고개 움직임 ≥ 1회) 중 하나라도 확인되면 통과(passed).
//  · 얼굴이 2초 넘게 사라지면 세션 만료 → 다음 등장 시 다시 확인해야 한다.

export const LIVE_OPTS = Object.freeze({
  histLen: 45,
  minSamples: 4,
  closedDarkFactor: 0.55,
  closedDarkDrop: 0.15,
  reopenDarkFactor: 0.78,
  closedHoldMs: 2500,
  earCloseFactor: 0.72,
  earCloseDrop: 0.05,
  yawThresh: 0.14,
  pitchThresh: 0.13,
  devFrames: 2,
  baseSamples: 5,
  sessionTtlMs: 2000,
});

function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function median(arr) {
  const s = arr.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** 68점 랜드마크 → EAR · Yaw · Pitch (픽셀 좌표 그대로 사용, 비율이라 크기 무관) */
export function landmarkMetrics(pts) {
  if (!pts || pts.length < 68) return null;
  const mean = (a, b) => {
    let x = 0, y = 0;
    for (let i = a; i <= b; i++) { x += pts[i].x; y += pts[i].y; }
    const n = b - a + 1;
    return { x: x / n, y: y / n };
  };
  const eR = mean(36, 41), eL = mean(42, 47);
  const iod = dist(eR, eL);
  if (!(iod > 2)) return null;
  const earR = (dist(pts[37], pts[41]) + dist(pts[38], pts[40])) / (2 * dist(pts[36], pts[39]) + 1e-6);
  const earL = (dist(pts[43], pts[47]) + dist(pts[44], pts[46])) / (2 * dist(pts[42], pts[45]) + 1e-6);
  const ax = (eL.x - eR.x) / iod, ay = (eL.y - eR.y) / iod;
  const mx = (eR.x + eL.x) / 2, my = (eR.y + eL.y) / 2;
  const nose = pts[30];
  const vx = nose.x - mx, vy = nose.y - my;
  const yaw = (vx * ax + vy * ay) / iod;
  const pitch = (-vx * ay + vy * ax) / iod;
  return { ear: (earR + earL) / 2, earR, earL, yaw, pitch, iod };
}

let eyeCanvas = null, eyeCtx = null;

function eyeDarkOne(ctx, source, poly, W, H) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of poly) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
  const w = x1 - x0, h = y1 - y0;
  if (!(w > 4 && h > 3)) return null;
  // 눈 안쪽 사각형(중앙 70%×56%) — 홍채·흰자·속눈썹이 있는 곳
  const ix0 = x0 + 0.15 * w, ix1 = x1 - 0.15 * w, iy0 = y0 + 0.22 * h, iy1 = y1 - 0.22 * h;
  const rx = Math.max(0, Math.round(ix0)), ry = Math.max(0, Math.round(iy0));
  const rw = Math.min(W - rx, Math.round(ix1 - ix0)), rh = Math.min(H - ry, Math.round(iy1 - iy0));
  if (rw < 2 || rh < 2) return null;
  const CW = 32, CH = 20;
  ctx.clearRect(0, 0, CW, CH);
  ctx.drawImage(source, rx, ry, rw, rh, 0, 0, CW, CH);
  const d = ctx.getImageData(0, 0, CW, CH).data;
  // 피부 기준 밝기: 눈 바로 아래 볼 부위
  const cx = (x0 + x1) / 2, sy = y1 + 1.1 * h, sr = Math.max(2, 0.22 * w);
  const sx0 = Math.max(0, Math.round(cx - sr)), sy0 = Math.max(0, Math.round(sy - sr));
  const sw = Math.min(W - sx0, Math.max(2, Math.round(sr * 2))), sh = Math.min(H - sy0, Math.max(2, Math.round(sr * 2)));
  ctx.clearRect(0, 0, 12, 12);
  try { ctx.drawImage(source, sx0, sy0, sw, sh, 0, 0, 12, 12); } catch (e) { return null; }
  const sd = ctx.getImageData(0, 0, 12, 12).data;
  const skin = [];
  for (let i = 0; i < sd.length; i += 4) skin.push(0.299 * sd[i] + 0.587 * sd[i + 1] + 0.114 * sd[i + 2]);
  skin.sort((a, b) => a - b);
  const skinMed = skin[skin.length >> 1] || 1;
  const thr = skinMed * 0.62;
  let dark = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    n++;
    if (lum < thr) dark++;
  }
  return n ? dark / n : null;
}

/**
 * 현재 프레임에서 두 눈의 '어두움 비율' 평균(0..1)을 잰다. 눈을 감으면 급락.
 * @param {HTMLVideoElement|HTMLCanvasElement|HTMLImageElement} source
 * @param {{x:number,y:number}[]} pts 68점 랜드마크(원본 프레임 픽셀 좌표)
 */
export function measureEyeOpenness(source, pts) {
  if (!pts || pts.length < 68 || !source) return null;
  const W = source.videoWidth || source.naturalWidth || source.width || 0;
  const H = source.videoHeight || source.naturalHeight || source.height || 0;
  if (!W || !H) return null;
  try {
    if (!eyeCanvas) {
      eyeCanvas = document.createElement('canvas');
      eyeCanvas.width = 40; eyeCanvas.height = 24;
      eyeCtx = eyeCanvas.getContext('2d', { willReadFrequently: true });
    }
    const a = eyeDarkOne(eyeCtx, source, pts.slice(36, 42), W, H);
    const b = eyeDarkOne(eyeCtx, source, pts.slice(42, 48), W, H);
    const vals = [a, b].filter((v) => v != null);
    if (!vals.length) return null;
    return vals.reduce((s, v) => s + v, 0) / vals.length;
  } catch (e) {
    return null;
  }
}

export class LivenessTracker {
  constructor(opts = {}) {
    this.o = { ...LIVE_OPTS, ...opts };
    this.sessions = new Map();
  }

  reset() { this.sessions.clear(); }
  drop(key) { this.sessions.delete(key); }
  expire(now = performance.now()) {
    for (const [k, s] of this.sessions) {
      if (now - s.lastSeen > this.o.sessionTtlMs) this.sessions.delete(k);
    }
  }

  _newSession(now) {
    return {
      startAt: now, lastSeen: now, frames: 0,
      darkHist: [], earHist: [],
      closedFrames: 0, closedStartAt: 0, lastClosedAt: 0, blinkCount: 0, blinkAt: 0,
      yawInit: [], pitchInit: [], baseYaw: null, basePitch: null,
      devFrames: 0, headCount: 0, headAt: 0,
      passed: false,
      ear: null, yaw: null, pitch: null, eyeDark: null,
    };
  }

  /**
   * @param {string} key 인물 id
   * @param {{metrics: object|null, eyeDark: number|null}} sample
   * @returns {{passed:boolean, blink:boolean, head:boolean, blinkCount:number, headCount:number, ear:number|null, yaw:number|null, pitch:number|null, eyeDark:number|null, closed:boolean}}
   */
  update(key, sample, now = performance.now()) {
    const o = this.o;
    let s = this.sessions.get(key);
    if (!s) { s = this._newSession(now); this.sessions.set(key, s); }
    s.lastSeen = now;
    s.frames++;
    const metrics = sample && sample.metrics;
    const eyeDark = sample && typeof sample.eyeDark === 'number' ? sample.eyeDark : null;
    if (!metrics) return this._result(s, false);

    const ear = metrics.ear, yaw = metrics.yaw, pitch = metrics.pitch;

    // ── 눈 깜빡임: 기준(최근 눈 뜬 상태 최대값) 대비 급락 → 회복 ──
    const n = s.darkHist.length;
    let closedNow = false;
    if (n >= o.minSamples) {
      const maxDark = Math.max(...s.darkHist);
      const maxEar = Math.max(...s.earHist);
      const darkClosed = eyeDark != null && eyeDark < maxDark * o.closedDarkFactor && (maxDark - eyeDark) >= o.closedDarkDrop;
      const earClosed = ear < maxEar * o.earCloseFactor && (maxEar - ear) >= o.earCloseDrop;
      closedNow = darkClosed || earClosed;
      if (closedNow) {
        if (s.closedFrames === 0) s.closedStartAt = now;
        s.closedFrames++;
        s.lastClosedAt = now;
      } else if (s.closedFrames > 0) {
        if (now - s.closedStartAt <= o.closedHoldMs) {
          const reopened = (eyeDark == null || eyeDark >= maxDark * o.reopenDarkFactor) || (ear >= maxEar * 0.84);
          if (reopened) {
            s.blinkCount++;
            s.blinkAt = now;
            s.closedFrames = 0;
          }
        } else {
          s.closedFrames = 0; // 눈을 너무 오래(>1.6s) 감고 있었으면 깜빡임으로 치지 않는다
        }
      }
    }
    if (eyeDark != null) {
      s.darkHist.push(eyeDark);
      if (s.darkHist.length > o.histLen) s.darkHist.shift();
    }
    s.earHist.push(ear);
    if (s.earHist.length > o.histLen) s.earHist.shift();

    // ── 고개 움직임: 세션 첫 자세 기준에서 Yaw/Pitch 가 연속 2프레임 벗어남 ──
    if (s.baseYaw === null) {
      s.yawInit.push(yaw);
      s.pitchInit.push(pitch);
      if (s.yawInit.length >= o.baseSamples) {
        s.baseYaw = median(s.yawInit);
        s.basePitch = median(s.pitchInit);
      }
    } else {
      const dev = Math.abs(yaw - s.baseYaw) >= o.yawThresh || Math.abs(pitch - s.basePitch) >= o.pitchThresh;
      s.devFrames = dev ? s.devFrames + 1 : 0;
      if (s.devFrames >= o.devFrames) {
        s.headCount++;
        s.headAt = now;
      }
    }
    s.ear = ear; s.yaw = yaw; s.pitch = pitch; s.eyeDark = eyeDark;
    s.passed = s.blinkCount > 0 || s.headCount > 0;
    return this._result(s, closedNow);
  }

  _result(s, closed) {
    return {
      passed: s.passed,
      blink: s.blinkCount > 0,
      head: s.headCount > 0,
      blinkCount: s.blinkCount,
      headCount: s.headCount,
      frames: s.frames,
      ear: s.ear, yaw: s.yaw, pitch: s.pitch, eyeDark: s.eyeDark,
      closed: !!closed,
    };
  }
}
