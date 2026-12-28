// 실제 영상(또는 데모 캔버스) 위에 인식 박스·라벨·신뢰도·거리/좌우 위치를 그리는 2D 오버레이
import { CLASSES } from './config.js';

const FONT = '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", system-ui, sans-serif';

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

export class Overlay {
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
    if (!this.syncSize()) return;
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /** @param tracks Tracker 출력 @param frameW 원본 프레임 폭 @param frameH 원본 프레임 높이 @param fitMode 'cover' | 'contain' */
  draw(tracks, frameW, frameH, fitMode = 'cover') {
    if (!this.syncSize()) return;
    const ctx = this.ctx, c = this.canvas;
    const dpr = this._dpr;
    const cw = c.clientWidth, ch = c.clientHeight;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // 이제부터 CSS px 좌표
    if (!tracks || !tracks.length) return;

    // 영상 배치(object-fit)와 동일한 매핑 (영상 프레임 → 스테이지)
    const s = fitMode === 'contain' ? Math.min(cw / frameW, ch / frameH) : Math.max(cw / frameW, ch / frameH);
    const ox = (cw - frameW * s) / 2;
    const oy = (ch - frameH * s) / 2;

    const fs = Math.max(10, Math.min(13.5, cw / 60 + 7));
    const chipH = Math.round(fs + 9);
    const lw = Math.max(1.5, Math.min(2.6, cw / 300));
    ctx.textBaseline = 'middle';

    // 라벨 칩 충돌 방지(가까운 물체 우선)
    const placed = [];
    const hit = (x, y, w, h) => placed.some((r) => x < r.x + r.w && x + w > r.x && y < r.y + r.h && y + h > r.y);
    const reserve = (x, y, w, h) => {
      if (!hit(x, y, w, h)) { placed.push({ x, y, w, h }); return y; }
      return null;
    };

    const drawChip = (text, x, y, w, h, border, textColor) => {
      ctx.fillStyle = 'rgba(5,10,18,0.84)';
      rr(ctx, x, y, w, h, 6); ctx.fill();
      ctx.strokeStyle = border; ctx.lineWidth = 1;
      rr(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 6); ctx.stroke();
      ctx.fillStyle = textColor;
      ctx.fillText(text, x + 6.5, y + h / 2 + 0.5);
    };

    for (const t of tracks) {
      const cls = CLASSES[t.label];
      if (!cls) continue;
      const col = cls.color;
      const b = t.box;
      const bx = ox + b.x * frameW * s;
      const by = oy + b.y * frameH * s;
      const bw = b.w * frameW * s;
      const bh = b.h * frameH * s;
      if (bx + bw < -20 || bx > cw + 20 || by + bh < -20 || by > ch + 20) continue;

      const fade = Math.max(0.05, Math.min(1, t.fade ?? 1));
      ctx.globalAlpha = fade;

      // 박스
      const rad = Math.max(4, Math.min(9, bw * 0.06, bh * 0.06));
      ctx.save();
      ctx.shadowColor = col; ctx.shadowBlur = 8;
      ctx.lineWidth = lw;
      ctx.strokeStyle = col;
      rr(ctx, bx, by, bw, bh, rad);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = hexA(col, 0.10);
      rr(ctx, bx, by, bw, bh, rad);
      ctx.fill();

      // 너무 작은 박스는 칩 생략(박스만)
      const tiny = bh < 24 && bw < 56;
      const compact = bh < 46 || bw < 76;
      if (tiny) { ctx.globalAlpha = 1; continue; }

      // 상단 라벨 칩: 클래스 + 신뢰도
      const title = compact ? cls.ko : `${cls.ko} ${Math.round((t.score ?? 0) * 100)}%`;
      ctx.font = `700 ${fs}px ${FONT}`;
      const chipW = ctx.measureText(title).width + 13;
      const cx = Math.max(2, Math.min(bx, cw - chipW - 2));
      let cy = null;
      // 박스 위 → 안쪽 위 → 박스 아래 순으로 자리 찾기
      const candidates = [by - chipH - 3, by + 2, by + bh - chipH - 2, by + bh + 3];
      for (const y of candidates) {
        if (y < 2 || y + chipH > ch - 2) continue;
        const ok = reserve(cx, y, chipW, chipH);
        if (ok !== null) { cy = ok; break; }
      }
      if (cy !== null) drawChip(title, cx, cy, chipW, chipH, hexA(col, 0.9), '#f2f9ff');

      // 하단 칩: 추정 거리 · 좌우 위치 (여유 있는 박스만)
      if (!compact) {
        const side = Math.abs(t.lat) < 0.4 ? '중앙' : (t.lat < 0 ? `좌 ${Math.abs(t.lat).toFixed(1)}m` : `우 ${t.lat.toFixed(1)}m`);
        const sub = `${t.dist.toFixed(1)}m · ${side}`;
        ctx.font = `600 ${Math.max(9.5, fs - 1.5)}px ${FONT}`;
        const sw = ctx.measureText(sub).width + 12;
        const sh = Math.round(chipH - 2);
        const sx = Math.max(2, Math.min(bx, cw - sw - 2));
        const subCandidates = [by + bh + 3, by + bh - sh - 3, by + 2, by - sh - 3];
        let sy = null;
        for (const y of subCandidates) {
          if (y < 2 || y + sh > ch - 2) continue;
          const ok = reserve(sx, y, sw, sh);
          if (ok !== null) { sy = ok; break; }
        }
        if (sy !== null) drawChip(sub, sx, sy, sw, sh, 'rgba(10,18,28,0.9)', col);
      }

      ctx.globalAlpha = 1;
    }
  }
}

function hexA(hex, a) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return `rgba(${r},${g},${b},${a})`;
}
