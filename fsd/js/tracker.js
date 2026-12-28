// 간단한 온라인 트래커 — IoU + 중심거리 매칭, EMA 스무딩, 짧은 유실 유지
import { CLASSES, estimateFromBox } from './config.js';

const TTL = 450;          // 유실 후 유지 시간(ms)
const EMA_POS = 0.45;     // 박스 중심 EMA
const EMA_SIZE = 0.30;    // 박스 크기 EMA
const EMA_DIST = 0.28;    // 거리 EMA (노이즈가 커서 더 부드럽게)
const EMA_LAT = 0.38;
const EMA_SCORE = 0.30;

function iou(a, b) {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
  const iw = Math.max(0, x2 - x1), ih = Math.max(0, y2 - y1);
  const inter = iw * ih;
  const uni = a.w * a.h + b.w * b.h - inter;
  return uni > 0 ? inter / uni : 0;
}

export class Tracker {
  constructor() {
    this.tracks = new Map();
    this.nextId = 1;
  }

  reset() {
    this.tracks.clear();
  }

  /**
   * @param {Array<{label:string, score:number, box:{x:number,y:number,w:number,h:number}}>} dets 정규화 박스
   * @param {number} aspect 프레임 가로/세로
   * @param {number} now performance.now()
   * @param {boolean} fresh 이번 호출이 새 검출 프레임인지(캐시된 dets 재사용이면 false) — obs 증가에만 사용
   */
  update(dets, aspect, now, fresh = true) {
    fresh = fresh !== false;
    aspect = aspect || 16 / 9;
    const items = [];
    for (const d of dets || []) {
      if (!CLASSES[d.label]) continue;
      const b = d.box;
      if (!b || b.w <= 0 || b.h <= 0) continue;
      items.push({
        label: d.label, score: d.score ?? 0.5, box: { x: b.x, y: b.y, w: b.w, h: b.h },
        cx: b.x + b.w / 2, cy: b.y + b.h / 2,
      });
    }

    // 1) 후보 쌍 점수 계산 (그리디 매칭)
    const pairs = [];
    for (const t of this.tracks.values()) {
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const ov = iou(t.box, it.box);
        const cdist = Math.hypot(t.cx - it.cx, (t.cy - it.cy));
        const sameClass = t.label === it.label;
        const accept = ov > 0.12 || (cdist < 0.10 && sameClass) || (cdist < 0.05);
        if (!accept) continue;
        let s = ov + Math.max(0, 1 - cdist / 0.25) * 0.45 + (sameClass ? 0.30 : 0);
        pairs.push({ t, i, s });
      }
    }
    pairs.sort((a, b) => b.s - a.s);
    const usedT = new Set(), usedI = new Set();
    for (const p of pairs) {
      if (usedT.has(p.t.id) || usedI.has(p.i)) continue;
      usedT.add(p.t.id); usedI.add(p.i);
      this._applyMatch(p.t, items[p.i], aspect, now, fresh);
    }

    // 2) 매칭 안 된 트랙: 유실 처리 / TTL 지나면 제거
    for (const t of [...this.tracks.values()]) {
      if (usedT.has(t.id)) continue;
      t.missed++;
      if (now - t.lastSeen > TTL) this.tracks.delete(t.id);
    }

    // 3) 새 검출: 새 트랙 생성
    for (let i = 0; i < items.length; i++) {
      if (usedI.has(i)) continue;
      const it = items[i];
      const est = estimateFromBox(it.label, it.box, aspect);
      const t = {
        id: this.nextId++, label: it.label, score: it.score,
        box: { ...it.box }, cx: it.cx, cy: it.cy,
        dist: est.dist, lat: est.lat,
        hits: 1, obs: fresh ? 1 : 0, missed: 0, lastSeen: now, born: now, age: 0,
      };
      this.tracks.set(t.id, t);
    }

    // 4) 출력용 스냅샷 (fade 포함)
    const out = [];
    for (const t of this.tracks.values()) {
      t.age = now - t.born;
      let fade;
      if (t.missed === 0) fade = Math.min(1, 0.35 + t.hits * 0.22);
      else fade = Math.max(0, 1 - (now - t.lastSeen) / TTL) * 0.9;
      if (fade <= 0.02) continue;
      out.push({
        id: t.id, label: t.label, score: t.score,
        box: { ...t.box }, cx: t.cx, cy: t.cy,
        dist: t.dist, lat: t.lat,
        fade, hits: t.hits, obs: t.obs, missed: t.missed, age: Math.round(t.age),
      });
    }
    out.sort((a, b) => a.dist - b.dist);
    return out;
  }

  _applyMatch(t, it, aspect, now, fresh = true) {
    t.hits++;
    if (fresh) t.obs = (t.obs || 0) + 1; // 실제 검출 프레임에서 관측된 횟수(오탐 필터용)
    t.missed = 0;
    t.lastSeen = now;
    if (t.label !== it.label) {
      // 라벨이 바뀌면(오분류 흔들림) 거리 EMA를 초기화해 튐 방지
      t.label = it.label;
      const est = estimateFromBox(it.label, it.box, aspect);
      t.dist = est.dist;
      t.lat = est.lat;
    }
    t.cx += (it.cx - t.cx) * EMA_POS;
    t.cy += (it.cy - t.cy) * EMA_POS;
    t.box.w += (it.box.w - t.box.w) * EMA_SIZE;
    t.box.h += (it.box.h - t.box.h) * EMA_SIZE;
    t.box.x = t.cx - t.box.w / 2;
    t.box.y = t.cy - t.box.h / 2;
    t.score += (it.score - t.score) * EMA_SCORE;

    const est = estimateFromBox(t.label, t.box, aspect);
    t.dist += (est.dist - t.dist) * EMA_DIST;
    t.lat += (est.lat - t.lat) * EMA_LAT;
  }
}
