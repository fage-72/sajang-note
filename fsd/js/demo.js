// 샘플 주행(가상 데모) — 카메라 없이도 도로 장면을 그리고,
// 같은 기하(핀홀 투영)로 시뮬레이션 검출을 만들어 트래커·3D 매핑 파이프라인 전체를 검증한다.
import { CLASSES, focalNorm, CALIB } from './config.js';

const W = 1280, H = 720;
const CAR_PAINTS = ['#d8dee6', '#aeb9c5', '#7f8fa1', '#e8ebee', '#55667a', '#c2c9d1'];
const CLOTHES = ['#e6b84a', '#d96a5a', '#5d8fd6', '#e0e0e0', '#7c8aa0', '#c084fc', '#62b6a8'];

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function hexToRgb(h) {
  h = h.replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function shade(hex, amt) {
  const [r, g, b] = hexToRgb(hex);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v + 255 * amt)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
function rr(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function circle(ctx, cx, cy, r) { ctx.beginPath(); ctx.arc(cx, cy, Math.max(0.1, r), 0, Math.PI * 2); ctx.fill(); }
function ellipse(ctx, cx, cy, rx, ry) { ctx.beginPath(); ctx.ellipse(cx, cy, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2); }

const LABEL_WEIGHTS = [
  ['car', 0.42], ['truck', 0.15], ['bus', 0.10], ['motorcycle', 0.09],
  ['bicycle', 0.08], ['person', 0.16],
];
const LANES = [-3.6, 0, 3.6];

export class DemoDrive {
  constructor() {
    this.W = W; this.H = H;
    this.K = focalNorm(CALIB.vfovDeg);
    this.f = this.K * H;
    this.horizon = H * 0.43;
    this.roadHalf = 5.4;
    this.laneW = 3.6;
    this.speed = 13;          // 내 차 속도(m/s) — 차선 스크롤
    this.t = 0;
    this.scroll = 0;
    this.objects = [];
    this._nextId = 1;
    this._rnd = mulberry32(20261228);
    this._buildSkyline();
    this.reset();
  }

  reset() {
    this.t = 0; this.scroll = 0; this.objects = []; this._nextId = 1;
    this._rnd = mulberry32(20261228);
    this._add('car', LANES[1], 16, -2.6);
    this._add('car', LANES[0], 24, -1.6);
    this._add('motorcycle', 1.2, 20, -4.6);
    this._add('car', LANES[2], 30, -2.2);
    this._add('person', 5.3, 21, -12.7);
    this._add('truck', LANES[0], 38, -1.0);
    this._add('bicycle', -5.0, 33, -12.4);
    this._add('bus', LANES[2], 55, -0.6);
  }

  _pickLabel() {
    let r = this._rnd();
    for (const [label, w] of LABEL_WEIGHTS) { if (r < w) return label; r -= w; }
    return 'car';
  }

  _add(label, x, d, rel) {
    const isVuln = (label === 'person' || label === 'bicycle');
    const o = {
      id: this._nextId++, label,
      baseX: x, x, d,
      rel: rel ?? (isVuln ? -12.6 : -(1.2 + this._rnd() * 3.4)),
      phase: this._rnd() * 6.283,
      score: 0.74 + this._rnd() * 0.22,
      paint: CAR_PAINTS[Math.floor(this._rnd() * CAR_PAINTS.length)],
      cloth: CLOTHES[Math.floor(this._rnd() * CLOTHES.length)],
    };
    this.objects.push(o);
    return o;
  }

  _respawn(o) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const label = this._pickLabel();
      const vuln = (label === 'person' || label === 'bicycle' || label === 'motorcycle');
      const d = 52 + this._rnd() * 24;
      const baseX = vuln
        ? (this._rnd() < 0.5 ? -(4.9 + this._rnd() * 0.8) : (4.9 + this._rnd() * 0.8))
        : LANES[Math.floor(this._rnd() * 3)];
      const tooClose = this.objects.some(p => p !== o && Math.abs(p.d - d) < 9 && Math.abs(p.baseX - baseX) < 1.6);
      if (tooClose) continue;
      o.label = label;
      o.baseX = baseX; o.x = baseX; o.d = d;
      o.rel = vuln && label !== 'motorcycle' ? -(12.4 + this._rnd() * 0.5) : -(1.2 + this._rnd() * 3.6);
      o.phase = this._rnd() * 6.283;
      o.score = 0.74 + this._rnd() * 0.22;
      o.paint = CAR_PAINTS[Math.floor(this._rnd() * CAR_PAINTS.length)];
      o.cloth = CLOTHES[Math.floor(this._rnd() * CLOTHES.length)];
      return;
    }
  }

  update(dt) {
    dt = Math.min(dt, 0.05);
    this.t += dt;
    this.scroll += this.speed * dt;
    for (const o of this.objects) {
      o.d += o.rel * dt;
      const wob = (o.label === 'person' || o.label === 'bicycle') ? 0.10 : 0.22;
      o.x = o.baseX + Math.sin(this.t * 0.7 + o.phase) * wob;
      const near = (o.label === 'person' || o.label === 'bicycle') ? 6.6 : 8.0;
      if (o.d < near || o.d > 84) this._respawn(o);
    }
  }

  _project(o) {
    const d = o.d;
    if (d < 3) return null;
    const cls = CLASSES[o.label];
    const f = this.f;
    const bottom = this.horizon + f * CALIB.camHeight / d;
    const h = f * cls.height / d;
    const cx = W / 2 + f * o.x / d;
    const w = h * cls.widthRatio;
    return { x: cx - w / 2, y: bottom - h, w, h, cx, bottom, d };
  }

  /** 시뮬레이션 검출 (정규화 박스, 약간의 지터·드롭아웃 포함) */
  getDetections() {
    const dets = [];
    for (const o of this.objects) {
      const r = this._project(o);
      if (!r) continue;
      if (r.x + r.w < -8 || r.x > W + 8 || r.bottom < 0 || r.y > H) continue;
      if (this._rnd() < 0.03) continue; // 간헐적 미검출 → 트래커 유지/페이드 확인
      const jx = (this._rnd() - 0.5) * 2.0;
      const jy = (this._rnd() - 0.5) * 1.2;
      const js = 1 + (this._rnd() - 0.5) * 0.028;
      const w = r.w * js, h = r.h * js;
      const cx = r.cx + jx, bottom = r.bottom + jy;
      dets.push({
        label: o.label,
        score: Math.max(0.5, Math.min(0.97, o.score + (this._rnd() - 0.5) * 0.05)),
        box: { x: (cx - w / 2) / W, y: (bottom - h) / H, w: w / W, h: h / H },
      });
    }
    return dets;
  }

  _buildSkyline() {
    const rnd = mulberry32(4242);
    this.skyline = [];
    let x = -30;
    while (x < W + 30) {
      const bw = 22 + rnd() * 78;
      const bh = 10 + rnd() * 58;
      const tone = 96 + Math.floor(rnd() * 22);
      const wins = [];
      const cols = Math.max(1, Math.floor(bw / 16));
      const rows = Math.max(1, Math.floor(bh / 16));
      for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
        if (rnd() < 0.22) wins.push([x + 6 + c * 16, this.horizon - bh + 5 + r * 16]);
      }
      this.skyline.push({ x, w: bw, h: bh, tone, wins });
      x += bw + 3 + rnd() * 16;
    }
  }

  /** 2D 캔버스에 가상 후방 카메라 화면을 그린다. ctx는 이미 1280×720 논리 좌표계로 변환돼 있어야 한다. */
  draw(ctx) {
    const hz = this.horizon, f = this.f, camH = CALIB.camHeight;

    // 하늘
    let g = ctx.createLinearGradient(0, 0, 0, hz);
    g.addColorStop(0, '#3a485c');
    g.addColorStop(0.55, '#7b8ca1');
    g.addColorStop(1, '#c8d0d9');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, hz + 2);

    // 지면(도로 밖)
    g = ctx.createLinearGradient(0, hz, 0, H);
    g.addColorStop(0, '#6b757f');
    g.addColorStop(0.18, '#39424a');
    g.addColorStop(1, '#1a1f24');
    ctx.fillStyle = g;
    ctx.fillRect(0, hz, W, H - hz);

    // 스카이라인
    for (const b of this.skyline) {
      ctx.fillStyle = `rgba(${b.tone},${b.tone + 10},${b.tone + 24},0.85)`;
      ctx.fillRect(b.x, hz - b.h, b.w, b.h);
      ctx.fillStyle = 'rgba(255,214,140,0.55)';
      for (const [wx, wy] of b.wins) ctx.fillRect(wx, wy, 5, 7);
    }

    const gy = (d) => hz + f * camH / d;
    const px = (x, d) => W / 2 + f * x / d;
    const ds = [4, 6, 9, 14, 22, 36, 60, 110, 260];
    const HALF = this.roadHalf;

    // 도로면
    ctx.beginPath();
    ctx.moveTo(px(-HALF, 4), H + 60);
    for (const d of ds) ctx.lineTo(px(-HALF, d), gy(d));
    ctx.lineTo(W / 2, hz);
    ctx.lineTo(W / 2, hz);
    for (const d of ds.slice().reverse()) ctx.lineTo(px(HALF, d), gy(d));
    ctx.lineTo(px(HALF, 4), H + 60);
    ctx.closePath();
    g = ctx.createLinearGradient(0, hz, 0, H);
    g.addColorStop(0, '#78828d');
    g.addColorStop(0.25, '#3f464e');
    g.addColorStop(1, '#23282e');
    ctx.fillStyle = g;
    ctx.fill();

    const quad = (x1, x2, d0, d1, fill) => {
      const d1c = Math.min(d1, 600);
      ctx.beginPath();
      ctx.moveTo(px(x1, d0), gy(d0));
      ctx.lineTo(px(x2, d0), gy(d0));
      ctx.lineTo(px(x2, d1c), gy(d1c));
      ctx.lineTo(px(x1, d1c), gy(d1c));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };

    // 가장자리 실선
    quad(-HALF + 0.25, -HALF + 0.40, 4, 600, 'rgba(236,240,244,0.82)');
    quad(HALF - 0.40, HALF - 0.25, 4, 600, 'rgba(236,240,244,0.82)');

    // 차선 점선 (9m 주기: 3m 선 + 6m 간격)
    const off = ((this.scroll % 9) + 9) % 9;
    for (const lx of [-1.8, 1.8]) {
      for (let k = 0; k < 14; k++) {
        let d0 = 4 + k * 9 - off;
        const d1 = d0 + 3;
        if (d1 < 4) continue;
        if (d0 < 4) d0 = 4;
        const a = Math.max(0.18, Math.min(0.9, 1 - (d0 - 30) / 110));
        quad(lx - 0.075, lx + 0.075, d0, d1, `rgba(240,244,248,${a})`);
      }
    }

    // 가로등(스크롤)
    const lampOff = ((this.scroll % 24) + 24) % 24;
    for (const side of [-1, 1]) {
      for (let k = 0; k < 6; k++) {
        const d = 7 + k * 24 - lampOff;
        if (d < 5) continue;
        const bx = px(side * 6.6, d), by = gy(d);
        const ty = gy(d) - f * 6.4 / d;
        const tx = px(side * (6.6 - 1.9), d);
        const w = Math.max(1, Math.min(4, 130 / d));
        const a = Math.max(0.15, Math.min(0.75, 1 - (d - 20) / 90));
        ctx.strokeStyle = `rgba(22,26,32,${a})`;
        ctx.lineWidth = w;
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, ty); ctx.lineTo(tx, ty); ctx.stroke();
        ctx.fillStyle = `rgba(255,240,200,${a * 0.9})`;
        ellipse(ctx, tx, ty + w * 0.6, w * 1.5, w * 0.8); ctx.fill();
      }
    }

    // 차량·보행자 (먼 것부터)
    const sorted = [...this.objects].sort((a, b) => b.d - a.d);
    for (const o of sorted) {
      const r = this._project(o);
      if (!r || r.bottom < 0 || r.y > H || r.x + r.w < 0 || r.x > W) continue;
      this._drawObject(ctx, o, r);
    }

    // 비네팅
    g = ctx.createRadialGradient(W / 2, H * 0.55, H * 0.35, W / 2, H * 0.55, H * 0.95);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.34)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  _drawObject(ctx, o, r) {
    const { x, y, w, h, cx } = r;
    if (w < 2 || h < 2) return;
    ctx.save();
    switch (o.label) {
      case 'truck': {
        ctx.fillStyle = '#0c0e11';
        rr(ctx, x + w * 0.05, y + h * 0.80, w * 0.16, h * 0.20, h * 0.03); ctx.fill();
        rr(ctx, x + w * 0.79, y + h * 0.80, w * 0.16, h * 0.20, h * 0.03); ctx.fill();
        ctx.fillStyle = o.paint;
        rr(ctx, x + w * 0.02, y + h * 0.02, w * 0.96, h * 0.84, h * 0.025); ctx.fill();
        ctx.strokeStyle = 'rgba(25,35,45,0.45)';
        ctx.lineWidth = Math.max(1, w * 0.012);
        ctx.beginPath();
        ctx.moveTo(cx, y + h * 0.05); ctx.lineTo(cx, y + h * 0.83);
        ctx.moveTo(x + w * 0.05, y + h * 0.42); ctx.lineTo(x + w * 0.95, y + h * 0.42);
        ctx.stroke();
        ctx.fillStyle = '#161a1f';
        rr(ctx, x + w * 0.03, y + h * 0.845, w * 0.94, h * 0.10, h * 0.02); ctx.fill();
        ctx.fillStyle = '#ff3b30'; ctx.shadowColor = '#ff3b30'; ctx.shadowBlur = Math.max(2, h * 0.04);
        rr(ctx, x + w * 0.07, y + h * 0.76, w * 0.13, h * 0.05, 2); ctx.fill();
        rr(ctx, x + w * 0.80, y + h * 0.76, w * 0.13, h * 0.05, 2); ctx.fill();
        break;
      }
      case 'bus': {
        ctx.fillStyle = '#0c0e11';
        rr(ctx, x + w * 0.04, y + h * 0.80, w * 0.16, h * 0.20, h * 0.03); ctx.fill();
        rr(ctx, x + w * 0.80, y + h * 0.80, w * 0.16, h * 0.20, h * 0.03); ctx.fill();
        ctx.fillStyle = o.paint;
        rr(ctx, x + w * 0.01, y + h * 0.01, w * 0.98, h * 0.88, h * 0.07); ctx.fill();
        ctx.fillStyle = '#17222e';
        rr(ctx, x + w * 0.10, y + h * 0.07, w * 0.80, h * 0.26, h * 0.04); ctx.fill();
        ctx.strokeStyle = 'rgba(20,30,40,0.35)'; ctx.lineWidth = Math.max(1, w * 0.01);
        for (const fy of [0.42, 0.56, 0.70]) {
          ctx.beginPath(); ctx.moveTo(x + w * 0.06, y + h * fy); ctx.lineTo(x + w * 0.94, y + h * fy); ctx.stroke();
        }
        ctx.fillStyle = '#ff3b30'; ctx.shadowColor = '#ff3b30'; ctx.shadowBlur = Math.max(2, h * 0.04);
        rr(ctx, x + w * 0.05, y + h * 0.52, w * 0.07, h * 0.20, 2); ctx.fill();
        rr(ctx, x + w * 0.88, y + h * 0.52, w * 0.07, h * 0.20, 2); ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#161a1f';
        rr(ctx, x + w * 0.03, y + h * 0.865, w * 0.94, h * 0.075, h * 0.02); ctx.fill();
        break;
      }
      case 'motorcycle': {
        ctx.fillStyle = '#12151a';
        ellipse(ctx, cx, y + h * 0.91, w * 0.22, h * 0.085); ctx.fill();
        ctx.fillStyle = o.paint;
        rr(ctx, x + w * 0.26, y + h * 0.50, w * 0.48, h * 0.34, h * 0.06); ctx.fill();
        ctx.fillStyle = '#2b3440';
        rr(ctx, x + w * 0.22, y + h * 0.20, w * 0.56, h * 0.36, h * 0.10); ctx.fill();
        ctx.fillStyle = '#dfe6ee';
        circle(ctx, cx, y + h * 0.115, w * 0.20);
        ctx.fillStyle = '#ff3b30'; ctx.shadowColor = '#ff3b30'; ctx.shadowBlur = Math.max(2, h * 0.04);
        rr(ctx, x + w * 0.38, y + h * 0.55, w * 0.24, h * 0.06, 2); ctx.fill();
        break;
      }
      case 'bicycle': {
        ctx.strokeStyle = '#101418'; ctx.lineWidth = Math.max(1.2, w * 0.05);
        ellipse(ctx, cx, y + h * 0.87, w * 0.20, h * 0.12); ctx.stroke();
        ctx.lineWidth = Math.max(1, w * 0.035);
        ctx.beginPath(); ctx.moveTo(cx, y + h * 0.58); ctx.lineTo(cx, y + h * 0.84); ctx.stroke();
        ctx.fillStyle = o.cloth;
        rr(ctx, x + w * 0.24, y + h * 0.24, w * 0.52, h * 0.38, h * 0.08); ctx.fill();
        ctx.fillStyle = '#1d2633';
        rr(ctx, x + w * 0.30, y + h * 0.58, w * 0.16, h * 0.28, h * 0.04); ctx.fill();
        rr(ctx, x + w * 0.54, y + h * 0.58, w * 0.16, h * 0.28, h * 0.04); ctx.fill();
        ctx.fillStyle = '#e9c3a0';
        circle(ctx, cx, y + h * 0.135, w * 0.20);
        break;
      }
      case 'person': {
        const swing = Math.sin(this.t * 7 + o.phase) * h * 0.05;
        ctx.fillStyle = '#1d2633';
        rr(ctx, x + w * 0.27, y + h * 0.55, w * 0.19, h * 0.42 + swing, h * 0.05); ctx.fill();
        rr(ctx, x + w * 0.54, y + h * 0.55, w * 0.19, h * 0.42 - swing, h * 0.05); ctx.fill();
        ctx.fillStyle = o.cloth;
        rr(ctx, x + w * 0.14, y + h * 0.21, w * 0.72, h * 0.39, h * 0.09); ctx.fill();
        ctx.fillStyle = '#e9c3a0';
        circle(ctx, cx, y + h * 0.115, w * 0.26);
        ctx.fillStyle = '#2a2f36';
        ctx.beginPath(); ctx.arc(cx, y + h * 0.105, w * 0.265, Math.PI, Math.PI * 2); ctx.fill();
        break;
      }
      default: { // car
        ctx.fillStyle = '#0c0e11';
        rr(ctx, x + w * 0.01, y + h * 0.74, w * 0.14, h * 0.24, h * 0.04); ctx.fill();
        rr(ctx, x + w * 0.85, y + h * 0.74, w * 0.14, h * 0.24, h * 0.04); ctx.fill();
        ctx.fillStyle = o.paint;
        rr(ctx, x + w * 0.04, y + h * 0.30, w * 0.92, h * 0.63, h * 0.11); ctx.fill();
        ctx.fillStyle = shade(o.paint, -0.16);
        rr(ctx, x + w * 0.15, y + h * 0.03, w * 0.70, h * 0.38, h * 0.11); ctx.fill();
        ctx.fillStyle = '#17222e';
        rr(ctx, x + w * 0.20, y + h * 0.075, w * 0.60, h * 0.25, h * 0.06); ctx.fill();
        ctx.fillStyle = '#ff3b30'; ctx.shadowColor = '#ff3b30'; ctx.shadowBlur = Math.max(2, h * 0.07);
        rr(ctx, x + w * 0.09, y + h * 0.49, w * 0.22, h * 0.085, h * 0.03); ctx.fill();
        rr(ctx, x + w * 0.69, y + h * 0.49, w * 0.22, h * 0.085, h * 0.03); ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#e8edf2';
        rr(ctx, x + w * 0.42, y + h * 0.62, w * 0.16, h * 0.075, 2); ctx.fill();
        ctx.fillStyle = '#14181d';
        rr(ctx, x + w * 0.06, y + h * 0.81, w * 0.88, h * 0.115, h * 0.04); ctx.fill();
      }
    }
    ctx.restore();
  }
}
