// FSD View — 근접 거리 경고음 (Web Audio API)
// 외부 오디오 파일 없이 오실레이터로 짧은 전자 비프음을 만든다.
// 브라우저 자동재생 정책 때문에 AudioContext는 사용자 상호작용(탭·클릭·키) 뒤에만 running 상태가 된다.
import { CLASSES } from './config.js';

export const ALARM_PRESETS = [2, 3, 5, 8, 10];
export const ALARM_LIMITS = { min: 1, max: 15, default: 5 };

// 후방 센서 스타일
//  - 기준 이내: 중간 톤(880Hz) 한 번, 약 900ms 간격
//  - 기준의 50% 이하(매우 가까움): 높은 톤(1320Hz) 두 번(삐-삐), 약 350ms 간격
const WARN_INTERVAL = 900;    // ms
const DANGER_INTERVAL = 350;  // ms
const WARN_TONE = 880;        // Hz
const DANGER_TONE = 1320;     // Hz
const CONFIRM_TONES = [660, 990]; // 켤 때 나는 짧은 확인음(도-미 상승)

export function clampThreshold(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return ALARM_LIMITS.default;
  return Math.max(ALARM_LIMITS.min, Math.min(ALARM_LIMITS.max, n));
}

export class ProximityAlarm {
  /**
   * @param {{threshold?: number, enabled?: boolean, onChange?: (alarm: ProximityAlarm) => void}} opts
   */
  constructor({ threshold = ALARM_LIMITS.default, enabled = true, onChange = null } = {}) {
    this.enabled = !!enabled;
    this.threshold = clampThreshold(threshold);
    this.unlocked = false;      // AudioContext가 running 상태인가
    this.ctx = null;
    this.master = null;
    this.alert = null;          // 현재 경고 상태 { level, label, ko, dist, threshold }
    this.lastLevel = null;
    this.lastBeepAt = -Infinity;
    this.lastTone = 0;          // 마지막으로 낸 경고음 주파수(Hz)
    this.beeps = 0;             // 재생된 경고 비프 횟수 (검증·디버깅용)
    this.confirmBeeps = 0;      // 확인음 재생 횟수
    this._onChange = onChange || (() => {});
  }

  _emit() {
    try { this._onChange(this); } catch (e) { /* noop */ }
  }

  _ready() {
    return !!(this.ctx && this.master && this.ctx.state === 'running');
  }

  /** 사용자 상호작용 안에서 호출: AudioContext를 만들고 resume한다. confirm=true면 확인음 1회 재생 */
  async unlock({ confirm = true } = {}) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this.unlocked = false; this._emit(); return false; }
    try {
      if (!this.ctx) {
        this.ctx = new AC({ latencyHint: 'interactive' });
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.85;
        this.master.connect(this.ctx.destination);
        this.ctx.addEventListener('statechange', () => {
          const running = !!(this.ctx && this.ctx.state === 'running');
          if (running !== this.unlocked) {
            this.unlocked = running;
            if (!running) this.lastBeepAt = -Infinity;
            this._emit();
          }
        });
      }
      if (this.ctx.state !== 'running') await this.ctx.resume();
      this.unlocked = this.ctx.state === 'running';
    } catch (e) {
      this.unlocked = false;
    }
    if (this.unlocked && confirm) this.playConfirm();
    this._emit();
    return this.unlocked;
  }

  /** 짧은 확인음(상승 2음) 1회 — 경고음이 실제로 들리는지 알려 준다 */
  playConfirm() {
    if (!this._ready()) return false;
    const t = this.ctx.currentTime + 0.005;
    CONFIRM_TONES.forEach((freq, i) => this._tone(freq, t + i * 0.085, 0.075, 0.13));
    this.confirmBeeps++;
    return true;
  }

  async setEnabled(on) {
    this.enabled = !!on;
    if (this.enabled) {
      await this.unlock({ confirm: true });
    } else {
      this.reset();
    }
    this._emit();
    return this.enabled;
  }

  /** 버튼 클릭: 아직 소리가 잠겨 있으면 (ON 유지) 깨우고 확인음, 이미 켜져 있으면 OFF/ON 토글 */
  async toggleByUser() {
    if (this.enabled && !this.unlocked) return this.unlock({ confirm: true });
    return this.setEnabled(!this.enabled);
  }

  setThreshold(v, { preview = false } = {}) {
    const d = clampThreshold(v);
    this.threshold = d;
    if (this.alert && this.alert.dist > d) { this.alert = null; this.lastLevel = null; }
    if (preview && this.enabled && this.unlocked) this.playConfirm();
    this._emit();
    return d;
  }

  /** 입력 소스가 바뀔 때 경고 상태 초기화 */
  reset() {
    this.alert = null;
    this.lastLevel = null;
    this.lastBeepAt = -Infinity;
  }

  /**
   * 매 프레임 호출.
   * @param {number} now performance.now()
   * @param {{dist:number, label:string}|null} nearest 가장 가까운 사물 트랙
   * @returns {null | {level:'warn'|'danger', label:string, ko:string, dist:number, threshold:number}}
   */
  update(now, nearest) {
    let alert = null;
    if (this.enabled && nearest && Number.isFinite(nearest.dist) && nearest.dist <= this.threshold) {
      const level = nearest.dist <= this.threshold * 0.5 ? 'danger' : 'warn';
      const cls = CLASSES[nearest.label];
      alert = {
        level,
        label: nearest.label,
        ko: (cls && cls.ko) || nearest.label,
        dist: nearest.dist,
        threshold: this.threshold,
      };
    }
    this.alert = alert;
    if (!alert) { this.lastLevel = null; return null; }

    // 경고 진입·단계 상승 시 즉시 울림, 이후에는 단계별 간격(쿨다운)마다
    if (this.lastLevel !== alert.level) { this.lastLevel = alert.level; this.lastBeepAt = -Infinity; }
    const interval = alert.level === 'danger' ? DANGER_INTERVAL : WARN_INTERVAL;
    if (this._ready() && now - this.lastBeepAt >= interval) {
      this._beep(alert.level);
      this.lastBeepAt = now;
    }
    return alert;
  }

  _beep(level) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime + 0.005;
    if (level === 'danger') {
      this._tone(DANGER_TONE, t, 0.07, 0.21);
      this._tone(DANGER_TONE, t + 0.11, 0.07, 0.21);
      this.lastTone = DANGER_TONE;
    } else {
      this._tone(WARN_TONE, t, 0.12, 0.18);
      this.lastTone = WARN_TONE;
    }
    this.beeps++;
  }

  /** 깔끔한 전자 비프 1음: 삼각파 기본음 + 2배음(사인)을 약하게 섞고 짧은 어택/릴리스 */
  _tone(freq, startAt, dur, peak) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    const atk = 0.008;
    const rel = Math.min(0.03, dur * 0.4);
    g.gain.setValueAtTime(0.0001, startAt);
    g.gain.exponentialRampToValueAtTime(peak, startAt + atk);
    g.gain.setValueAtTime(peak, startAt + Math.max(atk + 0.005, dur - rel));
    g.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);
    g.connect(this.master);

    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(freq, startAt);
    o.connect(g);

    const h = ctx.createOscillator();
    h.type = 'sine';
    h.frequency.setValueAtTime(freq * 2, startAt);
    const hg = ctx.createGain();
    hg.gain.value = 0.16;
    h.connect(hg);
    hg.connect(g);

    const end = startAt + dur + 0.02;
    o.start(startAt); o.stop(end);
    h.start(startAt); h.stop(end);
    o.onended = () => {
      try { o.disconnect(); h.disconnect(); hg.disconnect(); g.disconnect(); } catch (e) { /* noop */ }
    };
  }

  getState() {
    return {
      enabled: this.enabled,
      unlocked: this.unlocked,
      threshold: this.threshold,
      alert: this.alert ? { ...this.alert } : null,
      beeps: this.beeps,
      confirmBeeps: this.confirmBeeps,
      lastTone: this.lastTone,
      ctxState: this.ctx ? this.ctx.state : 'none',
    };
  }
}
