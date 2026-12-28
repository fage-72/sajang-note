// FSD View — PC 실시간 녹화(3D 캔버스 / 실제 영상) + 지정 폴더 자동 분할 저장 + 폴백 다운로드
//  · MediaRecorder 로 .webm 녹화. 지정 간격(1분/5분, 기본 5분)마다 새 파트로 이어 녹화하고
//    fsd-YYYYMMDD-HHMMSS-part001.webm 형태로 저장 폴더(File System Access API)에 자동 저장한다.
//  · 폴더를 지정하지 않았거나 미지원 환경(모바일 등)에서는 파트가 끝날 때마다 브라우저 다운로드로 저장한다.

const MIME_CANDIDATES = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

export function supportsRecorder() {
  return typeof window !== 'undefined'
    && typeof window.MediaRecorder === 'function'
    && typeof HTMLCanvasElement !== 'undefined'
    && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

export function supportsFolder() {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

export function pickMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const m of MIME_CANDIDATES) {
    try { if (MediaRecorder.isTypeSupported(m)) return m; } catch (e) { /* noop */ }
  }
  return '';
}

export function pad2(n) { return String(n).padStart(2, '0'); }

export function formatClock(ms) {
  const s = Math.max(0, Math.floor((ms || 0) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return h > 0 ? `${h}:${pad2(m)}:${pad2(ss)}` : `${pad2(m)}:${pad2(ss)}`;
}

export function formatStamp(d = new Date()) {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
}

export class Recorder {
  constructor({ onPart = () => {}, onDone = () => {} } = {}) {
    this.onPart = onPart;       // (part, totalParts) — 파트 하나가 저장(폴더/다운로드) 완료될 때
    this.onDone = onDone;       // (summary) — 녹화 중지 후 마지막 파트까지 저장이 끝났을 때
    this.recording = false;
    this.target = 'scene';
    this.partMs = 5 * 60 * 1000;
    this.folderHandle = null;
    this.folderName = '';
    this.parts = [];
    this._rec = null;
    this._stream = null;
    this._cleanup = null;
    this._chunks = [];
    this._partNo = 0;
    this._baseName = '';
    this._startedAt = 0;
    this._partStartedAt = 0;
    this._rotateTimer = 0;
    this._finished = true;
    this._mime = '';
  }

  /** 저장 폴더 지정 (사용자 클릭 제스처 안에서 호출해야 함) */
  async chooseFolder() {
    if (!supportsFolder()) throw new Error('unsupported');
    const handle = await window.showDirectoryPicker({ id: 'fsd-recordings', mode: 'readwrite', startIn: 'videos' });
    if (handle && typeof handle.requestPermission === 'function') {
      let perm = 'granted';
      try { perm = await handle.requestPermission({ mode: 'readwrite' }); } catch (e) { /* 이미 허용된 경우 등 */ }
      if (perm !== 'granted') throw new Error('denied');
    }
    this.folderHandle = handle;
    this.folderName = handle.name || '선택한 폴더';
    return this.folderName;
  }

  clearFolder() {
    this.folderHandle = null;
    this.folderName = '';
  }

  setPartMinutes(min) {
    const m = Math.max(0.05, Number(min) || 5);
    this.partMs = m * 60 * 1000;
  }

  /**
   * @param {MediaStream} stream 녹화할 스트림
   * @param {{cleanup?:Function, target?:string, onPart?:Function, onDone?:Function}} opts
   */
  start(stream, { cleanup = () => {}, target = 'scene', onPart, onDone } = {}) {
    if (this.recording) return false;
    if (!stream) return false;
    if (onPart) this.onPart = onPart;
    if (onDone) this.onDone = onDone;
    this._stream = stream;
    this._cleanup = cleanup;
    this.target = target;
    this._mime = pickMime();
    this._baseName = 'fsd-' + formatStamp(new Date());
    this._partNo = 0;
    this.parts = [];
    this._chunks = [];
    this._startedAt = performance.now();
    this._finished = false;
    this.recording = true;
    this._startPart();
    return true;
  }

  partName(no) { return `${this._baseName}-part${String(no).padStart(3, '0')}.webm`; }

  _startPart() {
    if (!this.recording) return;
    this._partNo++;
    const no = this._partNo;
    this._chunks = [];
    this._partStartedAt = performance.now();
    const name = this.partName(no);
    let rec;
    try {
      rec = new MediaRecorder(this._stream, this._mime ? { mimeType: this._mime, videoBitsPerSecond: 5_000_000 } : undefined);
    } catch (e) {
      try { rec = new MediaRecorder(this._stream); } catch (e2) {
        console.warn('[FSD] MediaRecorder 생성 실패', e2);
        this.recording = false;
        this._finish();
        return;
      }
    }
    this._rec = rec;
    rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) this._chunks.push(ev.data); };
    rec.onerror = (ev) => { console.warn('[FSD] MediaRecorder 오류', ev && ev.error); };
    rec.onstop = () => {
      if (this._rec === rec) this._rec = null;
      const blob = new Blob(this._chunks, { type: this._mime || 'video/webm' });
      this._chunks = [];
      const part = { no, name, blob, size: blob.size, target: this.target, status: 'saving', error: '' };
      this.parts.push(part);
      const deliver = blob.size > 0
        ? this._deliver(part).catch((e) => {
          part.status = 'error';
          part.error = String((e && e.message) || e);
        })
        : Promise.resolve({ part, status: 'empty', error: '영상 프레임을 받지 못했어요' });
      if (blob.size === 0) { part.status = 'empty'; part.error = '영상 프레임을 받지 못했어요 (다른 창이 이 화면을 가리거나 화면이 꺼져 있으면 녹화가 멈춰요)'; }
      if (this.recording) {
        // 분할 저장: 끝난 파트 저장은 백그라운드로 두고 바로 다음 파트 녹화 시작
        this._startPart();
      }
      deliver.then(() => {
        if (!this.recording && this._partNo === no) {
          this._finish();
        } else {
          this.onPart(part, this.parts.length);
        }
      });
    };
    try {
      rec.start(1000); // 1초 조각 수집 → 중지·분할 시 지연 최소화
    } catch (e) {
      console.warn('[FSD] MediaRecorder 시작 실패', e);
      this.recording = false;
      this._finish();
      return;
    }
    this._scheduleRotate();
  }

  _scheduleRotate() {
    clearTimeout(this._rotateTimer);
    this._rotateTimer = setTimeout(() => { if (this.recording) this._rotate(); }, this.partMs);
  }

  /** 현재 파트를 닫고 다음 파트로 넘어간다(설정 간격마다 자동 호출) */
  _rotate() {
    const rec = this._rec;
    if (!rec || rec.state === 'inactive') return;
    try { rec.stop(); } catch (e) { /* noop */ }
  }

  async _deliver(part) {
    if (this.folderHandle) {
      try {
        const fh = await this.folderHandle.getFileHandle(part.name, { create: true });
        const w = await fh.createWritable();
        await w.write(part.blob);
        await w.close();
        part.status = 'folder';
        return;
      } catch (e) {
        console.warn('[FSD] 폴더 저장 실패 → 다운로드로 전환', e);
        part.error = '폴더 저장 실패로 다운로드';
        this._download(part.blob, part.name);
        part.status = 'download';
        return;
      }
    }
    this._download(part.blob, part.name);
    part.status = 'download';
  }

  _download(blob, name) {
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        try { a.remove(); URL.revokeObjectURL(url); } catch (e) { /* noop */ }
      }, 5000);
    } catch (e) {
      console.warn('[FSD] 다운로드 실패', e);
    }
  }

  /** 녹화 중지 — 마지막 파트 저장이 끝나면 onDone(summary) 호출 */
  stop() {
    if (!this.recording) return;
    this.recording = false;
    clearTimeout(this._rotateTimer);
    this._rotateTimer = 0;
    const rec = this._rec;
    if (rec && rec.state !== 'inactive') {
      try { rec.stop(); } catch (e) { this._finish(); }
    } else if (this.parts.length && this.parts[this.parts.length - 1].status !== 'saving') {
      this._finish();
    } else {
      // onstop 이 아직 안 온 경우 잠시 기다렸다가 마무리
      setTimeout(() => { if (!this._finished) this._finish(); }, 1500);
    }
  }

  _finish() {
    if (this._finished) return;
    this._finished = true;
    clearTimeout(this._rotateTimer);
    this._rotateTimer = 0;
    const cleanup = this._cleanup;
    this._cleanup = null;
    this._stream = null;
    if (cleanup) { try { cleanup(); } catch (e) { /* noop */ } }
    let summary;
    try { summary = this.summary(); } catch (e) { summary = null; }
    if (summary) this.onDone(summary);
  }

  summary(now = performance.now()) {
    return {
      startedAt: this._startedAt,
      durationMs: Math.max(0, Math.round(now - this._startedAt)),
      target: this.target,
      baseName: this._baseName,
      folderName: this.folderName,
      parts: this.parts.map((p) => ({ no: p.no, name: p.name, size: p.size, status: p.status, error: p.error })),
    };
  }
}
