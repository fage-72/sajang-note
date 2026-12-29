// Face View — 출입 알림음 (Web Audio API, 외부 오디오 파일 없음)
//  · unknown: 낮게 떨어지는 경고 삐-뽀 두 번 (미등록 인물)
//  · known:   밝게 올라가는 딩-동 (등록 인물)
//  · confirm: 소리를 처음 켤 때 나는 짧은 확인음
// 브라우저 자동재생 정책 때문에 AudioContext 는 사용자 상호작용(탭·클릭·키) 뒤에만 running 이 된다.
const CONFIRM_TONES = [660, 990];
const KNOWN_TONES = [740, 1108];       // F#5 → C#6 상승 2음
const UNKNOWN_TONES = [392, 294, 392, 294]; // G4 → D4 반복 (경고)
export const AUDIO_GAP_MS = 2500;      // 같은 종류 알림음 최소 간격(쿨다운)

export class AlertAudio {
  constructor({ enabled = true, onChange = null } = {}) {
    this.enabled = enabled !== false;
    this.unlocked = false;
    this.ctx = null;
    this.master = null;
    this.lastPlayedAt = { known: -Infinity, unknown: -Infinity };
    this.beeps = 0;
    this.confirmBeeps = 0;
    this._onChange = onChange || (() => {});
  }

  _emit() { try { this._onChange(this); } catch (e) { /* noop */ } }
  _ready() { return !!(this.ctx && this.master && this.ctx.state === 'running'); }

  async unlock({ confirm = true } = {}) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this.unlocked = false; this._emit(); return false; }
    try {
      if (!this.ctx) {
        this.ctx = new AC({ latencyHint: 'interactive' });
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.8;
        this.master.connect(this.ctx.destination);
        this.ctx.addEventListener('statechange', () => {
          const running = !!(this.ctx && this.ctx.state === 'running');
          if (running !== this.unlocked) {
            this.unlocked = running;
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

  playConfirm() {
    if (!this._ready()) return false;
    const t = this.ctx.currentTime + 0.005;
    CONFIRM_TONES.forEach((f, i) => this._tone(f, t + i * 0.085, 0.075, 0.13));
    this.confirmBeeps++;
    return true;
  }

  /** 마스터 ON/OFF 토글 (잠겨 있으면 깨우고 확인음) */
  async toggleByUser() {
    if (this.enabled && !this.unlocked) return this.unlock({ confirm: true });
    if (this.enabled) {
      this.enabled = false;
      this._emit();
      return false;
    }
    this.enabled = true;
    return this.unlock({ confirm: true });
  }

  setEnabled(on) {
    this.enabled = !!on;
    if (this.enabled) return this.unlock({ confirm: true });
    this._emit();
    return Promise.resolve(false);
  }

  canPlay(kind, now, minGap = AUDIO_GAP_MS) {
    return now - (this.lastPlayedAt[kind] ?? -Infinity) >= minGap;
  }

  /** kind: 'known' | 'unknown'. 쿨다운 중이거나 잠겨 있으면 아무것도 하지 않는다. */
  play(kind, now = performance.now()) {
    if (!this._ready()) return false;
    if (!this.canPlay(kind, now)) return false;
    this.lastPlayedAt[kind] = now;
    if (kind === 'unknown') this._unknown(); else this._known();
    this.beeps++;
    return true;
  }

  _known() {
    const t = this.ctx.currentTime + 0.005;
    this._tone(KNOWN_TONES[0], t, 0.11, 0.16, 'triangle');
    this._tone(KNOWN_TONES[1], t + 0.13, 0.2, 0.17, 'triangle');
  }

  _unknown() {
    const t = this.ctx.currentTime + 0.005;
    UNKNOWN_TONES.forEach((f, i) => this._tone(f, t + i * 0.15, 0.1, 0.19, 'triangle'));
  }

  _tone(freq, startAt, dur, peak, type = 'triangle') {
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
    o.type = type;
    o.frequency.setValueAtTime(freq, startAt);
    o.connect(g);

    const h = ctx.createOscillator();
    h.type = 'sine';
    h.frequency.setValueAtTime(freq * 2, startAt);
    const hg = ctx.createGain();
    hg.gain.value = 0.14;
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
      beeps: this.beeps,
      confirmBeeps: this.confirmBeeps,
      lastPlayedAt: { ...this.lastPlayedAt },
      ctxState: this.ctx ? this.ctx.state : 'none',
    };
  }
}
