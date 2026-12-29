// Face View — 영상/사진 위 얼굴 박스 + 이름·일치율 라벨 오버레이
const FONT = '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", system-ui, sans-serif';
export const COLOR_KNOWN = '#39e6a4';   // 초록·시안 — 등록 인물
export const COLOR_UNKNOWN = '#ff8a3d'; // 주황 — 미등록 인물
export const COLOR_PENDING = '#ffd166'; // 호박색 — 생체 확인 대기 중
export const LIVE_PENDING_LABEL = '⏳ 생체 확인 대기 중 (눈 깜빡임/고개 움직임)';
const COLOR_GUIDE = '#4cc9ff';          // 촬영 가이드

function detColor(det) {
  if (det.color) return det.color;
  if (det.pending && !det.known) return COLOR_PENDING;
  return det.known ? COLOR_KNOWN : COLOR_UNKNOWN;
}
function detTitle(det) {
  if (det.label !== undefined) return det.label;
  if (det.pending && !det.known) return LIVE_PENDING_LABEL;
  if (det.known) return det.lv ? `✅ 실제 인물 확인 · ${det.name || '등록'} ${det.pct}%` : `${det.name || '등록'} ${det.pct}%`;
  return '미등록';
}

function rr(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function hexA(hex, a) {
  const h = String(hex).replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** object-fit 매핑: 원본 프레임 → 캔버스 CSS 픽셀. mirror면 좌우 반전 */
function layout(cw, ch, frameW, frameH, fit, mirror) {
  const s = fit === 'contain' ? Math.min(cw / frameW, ch / frameH) : Math.max(cw / frameW, ch / frameH);
  const ox = (cw - frameW * s) / 2;
  const oy = (ch - frameH * s) / 2;
  return { s, ox, oy, mirror: !!mirror };
}

export class FaceOverlay {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this._dpr = 1;
  }

  syncSize() {
    const c = this.canvas;
    const cw = c.clientWidth, ch = c.clientHeight;
    if (!cw || !ch) return false;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.round(cw * dpr), H = Math.round(ch * dpr);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    this._dpr = dpr;
    return true;
  }

  clear() {
    if (!this.syncSize()) {
      // 캔버스가 아직 배치 전이어도 내부 버퍼는 비워 둔다
      try { this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); } catch (e) { /* noop */ }
      return;
    }
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /**
   * @param {Array} dets [{box:{x,y,w,h}(0..1), known, name, pct, label?, color?, fade?}]
   * @param {number} frameW 원본 프레임 폭
   * @param {number} frameH 원본 프레임 높이
   * @param {{fit?:'cover'|'contain', mirror?:boolean, video?:HTMLVideoElement|null}} opts
   */
  draw(dets, frameW, frameH, { fit = 'cover', mirror = false, video = null } = {}) {
    if (!this.syncSize()) return;
    const ctx = this.ctx, c = this.canvas;
    const dpr = this._dpr;
    const cw = c.clientWidth, ch = c.clientHeight;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!frameW || !frameH) return;

    const L = layout(cw, ch, frameW, frameH, fit, mirror);
    const hasVideo = video && (
      (video.tagName === 'VIDEO' && video.readyState >= 2 && video.videoWidth > 0) ||
      (video.tagName === 'IMG' && video.complete && video.naturalWidth > 0)
    );
    if (hasVideo) {
      ctx.save();
      if (L.mirror) {
        ctx.translate(cw, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, L.ox, L.oy, frameW * L.s, frameH * L.s);
      ctx.restore();
    }
    if (!dets || !dets.length) return;
    const fs = Math.max(11, Math.min(15, cw / 52 + 8));
    const chipH = Math.round(fs + 10);
    const lw = Math.max(1.8, Math.min(3, cw / 280));
    ctx.textBaseline = 'middle';

    // 라벨 칩 충돌 방지(화면상 위쪽 박스 우선)
    const placed = [];
    const hit = (x, y, w, h) => placed.some((r) => x < r.x + r.w && x + w > r.x && y < r.y + r.h && y + h > r.y);
    const reserve = (x, y, w, h) => {
      if (x < 2 || x + w > cw - 2 || y < 2 || y + h > ch - 2) return false;
      if (hit(x, y, w, h)) return false;
      placed.push({ x, y, w, h });
      return true;
    };

    for (const det of dets) {
      if (!det || !det.box) continue;
      const b = det.box;
      const bx0 = L.ox + b.x * frameW * L.s;
      const bw = b.w * frameW * L.s;
      const bx = L.mirror ? cw - (bx0 + bw) : bx0;
      const by = L.oy + b.y * frameH * L.s;
      const bh = b.h * frameH * L.s;
      if (bx + bw < -24 || bx > cw + 24 || by + bh < -24 || by > ch + 24) continue;

      const known = !!det.known;
      const col = detColor(det);
      const title = detTitle(det);
      const fade = Math.max(0.1, Math.min(1, det.fade ?? 1));
      ctx.globalAlpha = fade;

      // 박스
      const rad = Math.max(5, Math.min(12, bw * 0.08, bh * 0.08));
      ctx.save();
      ctx.shadowColor = col; ctx.shadowBlur = 10;
      ctx.lineWidth = lw;
      ctx.strokeStyle = col;
      rr(ctx, bx, by, bw, bh, rad);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = hexA(col, 0.10);
      rr(ctx, bx, by, bw, bh, rad);
      ctx.fill();

      // 네 모서리 강조 브래킷
      const bl = Math.max(10, Math.min(22, bw * 0.22, bh * 0.22));
      ctx.lineWidth = lw + 1;
      ctx.strokeStyle = col;
      const corners = [
        [bx, by, 1, 1], [bx + bw, by, -1, 1], [bx, by + bh, 1, -1], [bx + bw, by + bh, -1, -1],
      ];
      for (const [cx0, cy0, dx, dy] of corners) {
        ctx.beginPath();
        ctx.moveTo(cx0 + dx * bl, cy0);
        ctx.lineTo(cx0, cy0);
        ctx.lineTo(cx0, cy0 + dy * bl);
        ctx.stroke();
      }

      // 이름 + 일치율 칩 (좁은 화면에서 글자가 넘치면 글꼴을 줄여 맞춘다)
      let fontPx = fs;
      ctx.font = `800 ${fontPx}px ${FONT}`;
      let tw = ctx.measureText(title).width;
      if (tw + 15 > cw - 8) {
        fontPx = Math.max(9.5, fontPx * (cw - 24) / (tw + 15));
        ctx.font = `800 ${fontPx}px ${FONT}`;
        tw = ctx.measureText(title).width;
      }
      const chipW = tw + 15;
      const chipH2 = Math.round(fontPx + 10);
      let cx = Math.max(3, Math.min(bx, cw - chipW - 3));
      const candidates = [by - chipH2 - 4, by + 3, by + bh - chipH2 - 3, by + bh + 4];
      let cy = null;
      for (const y of candidates) {
        if (reserve(cx, y, chipW, chipH2)) { cy = y; break; }
      }
      if (cy !== null) {
        ctx.fillStyle = 'rgba(5,10,18,0.86)';
        rr(ctx, cx, cy, chipW, chipH2, 7); ctx.fill();
        ctx.strokeStyle = hexA(col, 0.92); ctx.lineWidth = 1;
        rr(ctx, cx + 0.5, cy + 0.5, chipW - 1, chipH2 - 1, 7); ctx.stroke();
        ctx.fillStyle = '#f2f9ff';
        ctx.fillText(title, cx + 7.5, cy + chipH2 / 2 + 0.5);
      }
      ctx.globalAlpha = 1;
    }
  }
}

/** 저장 스냅샷 캔버스 위에 박스·라벨을 직접 그린다(정규화 좌표 → 픽셀). */
export function drawSnapshotBoxes(ctx, dets, W, H, { mirror = false } = {}) {
  if (!dets || !dets.length) return;
  const fs = Math.max(11, Math.round(W / 46));
  const chipH = fs + 10;
  ctx.textBaseline = 'middle';
  for (const det of dets) {
    if (!det || !det.box) continue;
    const b = det.box;
    let bx = b.x * W;
    const bw = b.w * W;
    if (mirror) bx = W - bx - bw;
    const by = b.y * H, bh = b.h * H;
    const pending = !!(det.pending && !det.known);
    const known = !!det.known;
    const col = pending ? COLOR_PENDING : (known ? COLOR_KNOWN : COLOR_UNKNOWN);
    const title = pending ? '생체 확인 대기 중'
      : known ? (det.lv ? `✅ 실제 인물 확인 · ${det.name || '등록'} ${det.pct}%` : `${det.name || '등록'} ${det.pct}%`)
      : '미등록';
    const lw = Math.max(2, Math.round(W / 200));
    ctx.lineWidth = lw;
    ctx.strokeStyle = col;
    rr(ctx, bx, by, bw, bh, 8);
    ctx.stroke();
    ctx.fillStyle = hexA(col, 0.10);
    rr(ctx, bx, by, bw, bh, 8);
    ctx.fill();

    ctx.font = `800 ${fs}px ${FONT}`;
    const chipW = ctx.measureText(title).width + 14;
    let cx = Math.max(2, Math.min(bx, W - chipW - 2));
    let cy = by - chipH - 3;
    if (cy < 2) cy = by + 3;
    ctx.fillStyle = 'rgba(5,10,18,0.86)';
    rr(ctx, cx, cy, chipW, chipH, 6); ctx.fill();
    ctx.strokeStyle = hexA(col, 0.92); ctx.lineWidth = 1;
    rr(ctx, cx + 0.5, cy + 0.5, chipW - 1, chipH - 1, 6); ctx.stroke();
    ctx.fillStyle = '#f2f9ff';
    ctx.fillText(title, cx + 7, cy + chipH / 2 + 0.5);
  }
}

export { layout as overlayLayout, COLOR_GUIDE };
