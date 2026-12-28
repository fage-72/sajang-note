// 간단한 온라인 트래커 — IoU + 중심거리 매칭, EMA 스무딩, 짧은 유실 유지
// + 라벨 안정화(깜빡임 방지): 유사 클래스(dog↔cat, car↔truck↔bus 등)는 위치가 가까우면
//   같은 트랙으로 매칭하고, 최근 N관측 프레임의 라벨별 누적 점수로 표시 라벨을 고정한다.
//   라벨은 "일정 격차 이상으로 우세"하거나 "연속으로 우세"할 때만 바뀐다(히스테리시스).
import { CLASSES, estimateFromBox } from './config.js';

const TTL = 450;          // 유실 후 유지 시간(ms)
const EMA_POS = 0.45;     // 박스 중심 EMA
const EMA_SIZE = 0.30;    // 박스 크기 EMA
const EMA_DIST = 0.28;    // 거리 EMA (노이즈가 커서 더 부드럽게)
const EMA_LAT = 0.38;
const EMA_SCORE = 0.30;

// ── 라벨 안정화(깜빡임 방지) 설정 ──
const LABEL_WINDOW = 10;        // 최근 관측 N프레임으로 라벨 우세도 판정
const LABEL_GAP_RATIO = 1.70;   // 뚜렷한 격차: 누적 점수가 현재 라벨의 1.7배 이상
const LABEL_GAP_MIN_OBS = 4;    //   + 도전 라벨이 창 안에서 4회 이상 관측
const LABEL_CONF_RATIO = 1.15;  //   + 평균 신뢰도도 현재 라벨보다 1.15배 이상 높을 때
const LABEL_DOMINANT_RATIO = 3.0; // 신뢰도가 비슷해도 누적 점수 3배 이상(8:2 등 압도적 다수)이면 교체
const LABEL_RUN = 3;            // 또는 도전 라벨이 3회 연속 관측되고
const LABEL_RUN_RATIO = 1.05;   //   누적 점수에서도 현재 라벨보다 우세할 때

// 위치(IoU·중심거리)가 충분히 가까우면 라벨이 순간적으로 바뀌어도 같은 트랙으로 잇는 유사 클래스 묶음
const LABEL_GROUPS = [
  ['dog', 'cat'],                        // 반려동물 (돌봄 모드)
  ['car', 'truck', 'bus', 'motorcycle'], // 차량군 (주행 모드)
];
const GROUP_OF = {};
for (let g = 0; g < LABEL_GROUPS.length; g++) {
  for (const l of LABEL_GROUPS[g]) GROUP_OF[l] = g;
}
function sameGroup(a, b) {
  return GROUP_OF[a] !== undefined && GROUP_OF[a] === GROUP_OF[b];
}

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
   * @param {Array<{label:string, rawLabel?:string, score:number, box:{x:number,y:number,w:number,h:number}}>} dets 정규화 박스
   * @param {number} aspect 프레임 가로/세로
   * @param {number} now performance.now()
   * @param {boolean} fresh 이번 호출이 새 검출 프레임인지(캐시된 dets 재사용이면 false) — obs·라벨 이력 증가에만 사용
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
        label: d.label, rawLabel: d.rawLabel || d.label, score: d.score ?? 0.5,
        box: { x: b.x, y: b.y, w: b.w, h: b.h },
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
        const compatible = sameClass || sameGroup(t.label, it.label); // dog↔cat, car↔truck↔bus 등
        // 위치가 충분히 가까우면 유사 클래스의 순간적 라벨 변경도 같은 트랙으로 매칭한다.
        const accept = ov > 0.12 || (cdist < 0.10 && compatible) || (cdist < 0.05);
        if (!accept) continue;
        let s = ov + Math.max(0, 1 - cdist / 0.25) * 0.45 + (sameClass ? 0.30 : (compatible ? 0.16 : 0));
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
        id: this.nextId++, label: it.label, rawLabel: it.rawLabel, score: it.score,
        box: { ...it.box }, cx: it.cx, cy: it.cy,
        dist: est.dist, lat: est.lat,
        hits: 1, obs: fresh ? 1 : 0, missed: 0, lastSeen: now, born: now, age: 0,
        labelHist: fresh ? [{ label: it.label, score: it.score, raw: it.rawLabel }] : [],
        labelRun: 1, runLabel: it.label,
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
        id: t.id, label: t.label, rawLabel: t.rawLabel, score: t.score,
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

    // 새 검출 프레임에서만 라벨 이력을 쌓고 표시 라벨을 안정화한다(캐시된 검출 재적용은 히스테리시스에 영향 없음)
    const labelChanged = fresh ? this._observeLabel(t, it) : false;

    t.cx += (it.cx - t.cx) * EMA_POS;
    t.cy += (it.cy - t.cy) * EMA_POS;
    t.box.w += (it.box.w - t.box.w) * EMA_SIZE;
    t.box.h += (it.box.h - t.box.h) * EMA_SIZE;
    t.box.x = t.cx - t.box.w / 2;
    t.box.y = t.cy - t.box.h / 2;

    if (!fresh) t.score += (it.score - t.score) * EMA_SCORE;

    const est = estimateFromBox(t.label, t.box, aspect);
    if (labelChanged) {
      // 표시 라벨이 실제로 바뀐 순간: 클래스별 실제 높이가 달라 거리 기준도 바뀌므로 현재 박스로 다시 계산
      t.dist = est.dist;
      t.lat = est.lat;
    } else {
      t.dist += (est.dist - t.dist) * EMA_DIST;
      t.lat += (est.lat - t.lat) * EMA_LAT;
    }
  }

  /**
   * 최근 LABEL_WINDOW 관측의 라벨별 누적 점수로 표시 라벨을 정한다(히스테리시스).
   * - 현재 라벨이 가장 우세하면 유지
   * - 도전 라벨이 (창 안에서 4회 이상 관측 + 누적 점수 1.7배 이상) 또는
   *   (3회 연속 관측 + 누적 점수에서도 우세)일 때만 교체
   *   → 48%/51%처럼 근소하게 번갈아 떠는 동안에는 라벨이 바뀌지 않는다.
   * @returns {boolean} 표시 라벨이 바뀌었는지
   */
  _observeLabel(t, it) {
    if (!t.labelHist) t.labelHist = [];
    t.labelHist.push({ label: it.label, score: it.score, raw: it.rawLabel || it.label });
    if (t.labelHist.length > LABEL_WINDOW) t.labelHist.shift();
    const h = t.labelHist;

    // 라벨별 누적 점수 · 관측 횟수 (최근 LABEL_WINDOW 관측, 균등 가중 → 어느 라벨이 마지막이든 편향 없음)
    const acc = {}, cnt = {};
    for (const o of h) {
      acc[o.label] = (acc[o.label] || 0) + o.score;
      cnt[o.label] = (cnt[o.label] || 0) + 1;
    }
    const avg = (l) => (cnt[l] ? acc[l] / cnt[l] : 0);

    // 같은 라벨이 연속으로 관측된 횟수
    if (it.label === t.runLabel) t.labelRun = (t.labelRun || 0) + 1;
    else { t.runLabel = it.label; t.labelRun = 1; }

    // 가장 우세한 라벨 (동점이면 현재 표시 라벨 우선)
    let best = t.label, bestScore = acc[t.label] || 0;
    for (const l of Object.keys(acc)) {
      if (l === t.label) continue;
      if (acc[l] > bestScore + 1e-9) { best = l; bestScore = acc[l]; }
    }

    let changed = false;
    if (best !== t.label) {
      const curScore = acc[t.label] || 0;
      const candCnt = cnt[best] || 0;
      const voteRatio = curScore > 0 ? bestScore / curScore : bestScore * 100;
      const confRatio = avg(best) / Math.max(avg(t.label), 1e-6);
      // 1) 뚜렷한 격차: 4회 이상 관측 + 누적 1.7배 이상 + 평균 신뢰도 1.15배 이상 (또는 3배 이상 압도적 다수)
      const byGap = candCnt >= LABEL_GAP_MIN_OBS && confRatio >= LABEL_CONF_RATIO && voteRatio >= LABEL_GAP_RATIO;
      const byDominant = candCnt >= LABEL_GAP_MIN_OBS && voteRatio >= LABEL_DOMINANT_RATIO;
      // 2) 연속 우세: 도전 라벨이 3회 연속 관측 + 누적 점수 우세 + 평균 신뢰도 1.15배 이상
      const byRun = t.runLabel === best && t.labelRun >= LABEL_RUN && candCnt >= LABEL_RUN
        && confRatio >= LABEL_CONF_RATIO && voteRatio >= LABEL_RUN_RATIO;
      if (byGap || byDominant || byRun) {
        t.label = best;
        changed = true;
      }
    }

    // 표시 라벨의 최근 관측만 모아 신뢰도(평균)와 rawLabel을 갱신 → 라벨과 점수가 같은 대상 기준으로 유지된다
    let n = 0, sSum = 0, lastRaw = null;
    for (let k = h.length - 1; k >= 0; k--) {
      const o = h[k];
      if (o.label !== t.label) continue;
      n++; sSum += o.score;
      if (!lastRaw) lastRaw = o.raw;
    }
    if (n > 0) {
      t.score = sSum / n;
      if (lastRaw) t.rawLabel = lastRaw;
    }
    return changed;
  }
}
