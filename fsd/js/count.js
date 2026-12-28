// FSD View — 녹화 중 중복 제외 누적 카운터 (상황별 인식 모드 반영)
//  · 트래커의 track.id 를 기준으로 같은 물체는 한 번만 집계한다.
//  · 순간적인 AI 오탐(1~2프레임 깜빡임)이나 ID 재할당으로 인한 과다 집계를 줄이기 위해
//    "최소 유지 조건"(3회 이상 관측 또는 0.4초 이상 안정 추적)을 통과한 트랙만 센다.
//  · 현재 인식 모드(drive/care/store)에 속한 라벨만 집계하고, 모드별 묶음(보행자·차량 / 반려동물 / 가방 …)으로 요약한다.
//  · 무선 연결(PC 수신) 모드에서도 트랙의 id·obs·age·missed 를 그대로 받아 같은 규칙으로 중복 제외한다.
import { CLASSES, getMode, getModeInfo, isLabelInMode } from './config.js';

export const COUNT_RULES = {
  minObs: 3,        // 최소 관측(검출 프레임) 횟수
  minAgeMs: 400,    // 최소 유지 시간(ms)
  minObsForAge: 2,  // 시간 조건으로 인정받기 위한 최소 관측 횟수(1프레임 오탐 차단)
};

/** 트랙이 최소 유지 조건을 통과했는지 */
export function trackQualifies(t, rules = COUNT_RULES) {
  if (!t) return false;
  const obs = t.obs ?? t.hits ?? 1;
  const age = t.age ?? 0;
  const missed = t.missed ?? 0;
  if (obs >= rules.minObs) return true;
  return age >= rules.minAgeMs && obs >= rules.minObsForAge && missed === 0;
}

export class UniqueCounter {
  constructor(rules = COUNT_RULES) {
    this.rules = rules;
    this.reset();
  }

  /** 녹화 시작 시점에 Set·집계를 초기화 */
  reset() {
    this.active = false;
    this.startedAt = 0;
    this.mode = getMode();
    this.countedIds = new Set();
    this.byLabel = {};
    this.firstCountedAt = null;
  }

  start(now = performance.now()) {
    this.reset();
    this.active = true;
    this.startedAt = now;
    this.mode = getMode();
  }

  stop() {
    this.active = false;
    return this.summary();
  }

  /**
   * 매 프레임의 트랙 목록에서 조건을 통과한 새 track.id 만 한 번씩 누적한다.
   * @param {Array} tracks Tracker 출력(또는 무선 수신 좌표 트랙)
   * @returns {boolean} 합계가 바뀌었는지
   */
  observe(tracks, now = performance.now()) {
    if (!this.active || !tracks || !tracks.length) return false;
    let changed = false;
    for (const t of tracks) {
      if (!t || t.id == null) continue;
      if (!CLASSES[t.label]) continue;
      if (!isLabelInMode(t.label, this.mode)) continue; // 모드 대상만 집계
      if (!trackQualifies(t, this.rules)) continue;
      if (!this.countedIds.has(t.id)) {
        this.countedIds.add(t.id);
        this.byLabel[t.label] = (this.byLabel[t.label] || 0) + 1;
        changed = true;
      }
    }
    if (changed && this.firstCountedAt == null) this.firstCountedAt = now;
    return changed;
  }

  /** 모드별 묶음 합계: [{ key, icon, ko, unit, count }] */
  buckets(mode = this.mode) {
    const info = getModeInfo(mode);
    return info.buckets.map((b) => ({
      key: b.key, icon: b.icon, ko: b.ko, unit: b.unit,
      count: b.labels.reduce((s, l) => s + (this.byLabel[l] || 0), 0),
    }));
  }

  summary() {
    const info = getModeInfo(this.mode);
    const buckets = this.buckets(this.mode);
    return {
      mode: this.mode,
      modeName: info.name,
      modeTitle: info.title,
      modeIcon: info.icon,
      buckets,
      byLabel: { ...this.byLabel },
      total: Object.values(this.byLabel).reduce((a, b) => a + b, 0),
      countedIds: [...this.countedIds],
    };
  }
}
