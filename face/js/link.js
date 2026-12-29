// Face View — 폰(카메라) ↔ 다른 기기(모니터) 무선 연결 (PeerJS + WebRTC)
//  · 받는 기기(ReceiverLink): 4자리 코드의 Peer ID(`face-view-3842`)로 대기하다가
//    폰이 보낸 MediaStream(카메라)과 제어 채널(검출 결과 `dets` · 출입 이벤트 `evt`)을 받는다.
//  · 보내는 폰(SenderLink): 같은 4자리 코드의 Peer로 카메라 스트림을 보내고, 제어 채널로
//    검출 결과(이름·일치율)와 출입 이벤트를 전송한다. 얼굴 사진·임베딩 자체는 보내지 않는다.
// 시그널링은 PeerJS 공용 서버, NAT 통과는 Google STUN 사용. 별도 백엔드 없음(비용 0원).
export const PEER_PREFIX = 'face-view-';
const SEND_PREFIX = 'face-send-';

const PEER_OPTS = {
  debug: 0,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ],
  },
};

const CALL_TIMEOUT_MS = 25000;
const CONNECT_TIMEOUT_MS = 15000;
const ICE_LOST_MS = 6000;
const PING_INTERVAL_MS = 2000;
const UNSUPPORTED_MSG = '무선 연결 라이브러리(PeerJS)를 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.';
const SERVER_MSG = '무선 연결 중계 서버에 접속하지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.';

export function hasPeerJS() {
  return typeof window !== 'undefined' && typeof window.Peer === 'function';
}

export function generateCode() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function isValidCode(code) {
  return /^\d{4}$/.test(String(code == null ? '' : code).trim());
}

export function normalizeCode(code) {
  return String(code == null ? '' : code).trim();
}

export function peerIdForCode(code) {
  return PEER_PREFIX + normalizeCode(code);
}

/** 폰에서 바로 열 수 있는 송신용 주소 (QR 코드에 담는 값) */
export function senderUrlForCode(code) {
  try {
    const u = new URL(location.href);
    u.search = '';
    u.hash = '';
    u.searchParams.set('send', normalizeCode(code));
    return u.toString();
  } catch (e) {
    return `${location.origin}${location.pathname}?send=${normalizeCode(code)}`;
  }
}

/** 표시용 짧은 주소 */
export function shortUrlForCode(code) {
  return `${location.host}${location.pathname}?send=${normalizeCode(code)}`;
}

/** URL의 ?send=3842 값을 읽는다 (QR 스캔으로 열린 경우) */
export function parseSendCodeFromUrl() {
  try {
    const v = new URLSearchParams(location.search).get('send');
    return isValidCode(v) ? normalizeCode(v) : '';
  } catch (e) {
    return '';
  }
}

function isServerErrorType(type) {
  return type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed' || type === 'invalid-key';
}

// ─────────────────────────────────────────────────────────────
//  받는 기기 (PC·폰 모니터)
//  상태: idle → opening → waiting → (connecting) → connected → disconnected / timeout / error
// ─────────────────────────────────────────────────────────────
export class ReceiverLink {
  constructor({ onState = () => {}, onCode = () => {}, onStream = () => {}, onDets = () => {}, onEvt = () => {}, onFrame = () => {}, onLatency = () => {}, onPause = () => {} } = {}) {
    this.onState = onState;
    this.onCode = onCode;
    this.onStream = onStream;
    this.onDets = onDets;
    this.onEvt = onEvt;
    this.onFrame = onFrame;
    this.onLatency = onLatency;
    this.onPause = onPause;

    this.peer = null;
    this.code = '';
    this.call = null;
    this.ctl = null;
    this.remoteStream = null;
    this._pendingStream = null;
    this.state = 'idle';

    this._connectTimer = 0;
    this._iceTimer = 0;
    this._pingTimer = 0;
    this._pingKick = 0;
    this._retries = 0;
  }

  _setState(state, detail = '', message = '') {
    this.state = state;
    this.onState(state, detail, message);
  }

  start({ newCode = false, code = '' } = {}) {
    this.stop();
    if (!hasPeerJS()) { this._setState('error', 'peerjs', UNSUPPORTED_MSG); return; }
    if (newCode || !isValidCode(this.code)) {
      this.code = isValidCode(code) ? normalizeCode(code) : generateCode();
      this._retries = 0;
    }
    this.onCode(this.code);
    this._openPeer();
  }

  _openPeer() {
    const code = this.code;
    const id = peerIdForCode(code);
    let peer;
    try {
      peer = new window.Peer(id, PEER_OPTS);
    } catch (e) {
      this._setState('error', 'start', '연결을 시작하지 못했어요. 잠시 후 「새 코드」로 다시 시도해 주세요.');
      return;
    }
    this.peer = peer;
    this._setState('opening');

    peer.on('open', () => {
      if (this.peer !== peer) return;
      this._retries = 0;
      if (this.state === 'connected' || this.state === 'connecting') return;
      this._setState('waiting');
    });

    peer.on('call', (call) => { if (this.peer === peer) this._handleCall(call); });
    peer.on('connection', (conn) => { if (this.peer === peer) this._handleCtl(conn); });

    peer.on('disconnected', () => {
      if (this.peer !== peer) return;
      if (this.state === 'connected') return; // 미디어는 P2P라 계속 유지
      this._setState('reconnecting');
      setTimeout(() => {
        if (this.peer === peer && !peer.destroyed) {
          try { peer.reconnect(); } catch (e) { /* noop */ }
        }
      }, 900);
    });

    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      const type = err && err.type;
      if (type === 'unavailable-id') {
        if (this._retries < 5) {
          this._retries++;
          this.code = generateCode();
          this.onCode(this.code);
          this._destroyPeer();
          this._openPeer();
        } else {
          this._setState('error', 'unavailable-id', '연결 코드를 배정하지 못했어요. 잠시 후 「새 코드」를 눌러 다시 시도해 주세요.');
        }
      } else if (isServerErrorType(type)) {
        this._setState('error', type, SERVER_MSG);
      } else if (type === 'peer-unavailable') {
        // 수신 측에서는 무시
      } else {
        this._setState('error', type || 'unknown', `연결 중 문제가 생겼어요 (${type || '알 수 없는 오류'}). 「새 코드」로 다시 시도해 주세요.`);
      }
    });
  }

  _handleCall(call) {
    const older = this.call;
    this.call = null;
    if (older) { try { older.close(); } catch (e) { /* noop */ } }
    this._dropStream();
    this._dropPending();
    clearTimeout(this._connectTimer);
    clearTimeout(this._iceTimer);

    this.call = call;
    const isCurrent = () => this.call === call;
    this._setState('connecting');

    call.on('stream', (stream) => {
      if (!isCurrent()) return;
      this._pendingStream = stream;
      const pc = call.peerConnection;
      const ice = pc ? pc.iceConnectionState : 'new';
      if (ice === 'connected' || ice === 'completed') this._acceptStream(stream, call);
    });
    call.on('close', () => { if (this.call === call) this._handleEnded('closed', call); });
    call.on('error', (err) => {
      if (this.call !== call) return;
      const type = err && err.type;
      this._handleEnded(type === 'negotiation-failed' ? 'ice-failed' : 'call-error', call);
    });
    call.on('iceStateChanged', (st) => {
      if (!isCurrent()) return;
      if (st === 'disconnected') {
        clearTimeout(this._iceTimer);
        this._iceTimer = setTimeout(() => {
          if (!isCurrent()) return;
          const pc = call.peerConnection;
          const ice = pc ? pc.iceConnectionState : 'disconnected';
          if (ice === 'disconnected' || ice === 'failed' || ice === 'closed') {
            this._handleEnded(this.state === 'connected' ? 'ice-lost' : 'ice-failed', call);
          }
        }, ICE_LOST_MS);
      } else if (st === 'connected' || st === 'completed') {
        clearTimeout(this._iceTimer);
        if (this._pendingStream && this.remoteStream !== this._pendingStream) this._acceptStream(this._pendingStream, call);
      } else if (st === 'failed' || st === 'closed') {
        this._handleEnded(this.state === 'connected' ? 'ice-lost' : 'ice-failed', call);
      }
    });

    try { call.answer(); } catch (e) { this._handleEnded('answer-failed', call); return; }

    this._connectTimer = setTimeout(() => {
      if (this.call !== call || this.state === 'connected') return;
      this.call = null;
      try { call.close(); } catch (e) { /* noop */ }
      this._dropStream();
      this._dropPending();
      this._closeCtl();
      this._retries = 0;
      this._setState('timeout', 'timeout', '폰과 영상 연결을 맺지 못했어요. 같은 Wi‑Fi에 연결돼 있는지 확인하고 폰에서 다시 연결해 주세요.');
    }, CALL_TIMEOUT_MS);
  }

  _acceptStream(stream, call) {
    clearTimeout(this._connectTimer);
    clearTimeout(this._iceTimer);
    this._pendingStream = null;
    this.remoteStream = stream;
    const track = stream.getVideoTracks()[0];
    if (track) {
      try { track.contentHint = 'motion'; } catch (e) { /* noop */ }
      track.addEventListener('ended', () => {
        if (this.remoteStream === stream && this.call === call) this._handleEnded('ended', call);
      });
    }
    this._setState('connected');
    this.onStream(stream);
    this._sendCtl({ type: 'ready' });
  }

  _handleEnded(reason, call) {
    if (!['connecting', 'connected'].includes(this.state)) return;
    clearTimeout(this._connectTimer);
    clearTimeout(this._iceTimer);
    const c = call || this.call;
    this.call = null;
    if (c) { try { c.close(); } catch (e) { /* noop */ } }
    this._closeCtl();
    this._dropPending();
    this._dropStream();
    this._setState('disconnected', reason);
  }

  _dropPending() {
    const s = this._pendingStream;
    this._pendingStream = null;
    if (s && s !== this.remoteStream) {
      try { s.getTracks().forEach((t) => t.stop()); } catch (e) { /* noop */ }
    }
  }

  _dropStream() {
    const s = this.remoteStream;
    this.remoteStream = null;
    if (s) {
      try { s.getTracks().forEach((t) => t.stop()); } catch (e) { /* noop */ }
      this.onStream(null);
    }
  }

  _handleCtl(conn) {
    if (this.ctl && this.ctl !== conn) { try { this.ctl.close(); } catch (e) { /* noop */ } }
    this.ctl = conn;
    conn.on('open', () => {
      if (this.ctl !== conn) return;
      if (this.remoteStream) this._sendCtl({ type: 'ready' });
      this._startCtlPing();
    });
    conn.on('data', (d) => { if (this.ctl === conn) this._onCtlData(d); });
    conn.on('close', () => {
      if (this.ctl !== conn) return;
      this.ctl = null;
      this._stopCtlPing();
      if (this.state === 'connected' || this.state === 'connecting') this._handleEnded('ctl-closed');
    });
    conn.on('error', () => { /* noop */ });
  }

  _onCtlData(d) {
    if (!d || typeof d !== 'object') return;
    if (d.type === 'hello') {
      if (this.remoteStream) this._sendCtl({ type: 'ready' });
    } else if (d.type === 'dets') {
      this.onDets(Array.isArray(d.dets) ? d.dets : [], { ts: d.ts, frameW: d.frameW, frameH: d.frameH });
    } else if (d.type === 'frame') {
      if (typeof d.data === 'string') this.onFrame(d.data, d.w || 0, d.h || 0);
    } else if (d.type === 'evt') {
      this.onEvt(d.ev);
    } else if (d.type === 'ping') {
      this._sendCtl({ type: 'pong', t: d.t });
      if (typeof d.ts === 'number') this.onLatency(Math.max(0, Math.round(performance.now() - d.ts)));
    } else if (d.type === 'pong') {
      if (typeof d.t === 'number') this.onLatency(Math.max(0, Math.round(performance.now() - d.t)));
    } else if (d.type === 'pause') {
      this.onPause(!!d.paused);
    } else if (d.type === 'bye') {
      if (this.state === 'connected' || this.state === 'connecting') this._handleEnded(d.reason || 'bye');
    }
  }

  _sendCtl(msg) {
    try { if (this.ctl && this.ctl.open) this.ctl.send(msg); } catch (e) { /* noop */ }
  }

  _startCtlPing() {
    this._stopCtlPing();
    const ping = () => { if (this.ctl && this.ctl.open) this._sendCtl({ type: 'ping', t: performance.now() }); };
    this._pingTimer = setInterval(ping, PING_INTERVAL_MS);
    this._pingKick = setTimeout(ping, 500);
  }

  _stopCtlPing() {
    clearInterval(this._pingTimer); this._pingTimer = 0;
    clearTimeout(this._pingKick); this._pingKick = 0;
  }

  _closeCtl() {
    this._stopCtlPing();
    const conn = this.ctl;
    this.ctl = null;
    if (conn) { try { conn.close(); } catch (e) { /* noop */ } }
  }

  /** 연결만 끊고 같은 코드로 다시 대기 (받는 기기의 「연결 끊기」) */
  disconnect() {
    if (this.state !== 'connected' && this.state !== 'connecting') return;
    this._sendCtl({ type: 'bye', reason: 'peer-hangup' });
    clearTimeout(this._connectTimer);
    clearTimeout(this._iceTimer);
    const c = this.call;
    this.call = null;
    if (c) { try { c.close(); } catch (e) { /* noop */ } }
    this._closeCtl();
    this._dropPending();
    this._dropStream();
    this._retries = 0;
    this._setState('waiting', 'hangup');
  }

  _destroyPeer() {
    const p = this.peer;
    this.peer = null;
    if (p) { try { p.destroy(); } catch (e) { /* noop */ } }
  }

  stop() {
    clearTimeout(this._connectTimer);
    clearTimeout(this._iceTimer);
    this._connectTimer = 0;
    this._iceTimer = 0;
    this._closeCtl();
    const c = this.call;
    this.call = null;
    if (c) { try { c.close(); } catch (e) { /* noop */ } }
    this._dropPending();
    this._dropStream();
    this._destroyPeer();
    this._retries = 0;
    if (this.state !== 'idle') {
      this.state = 'idle';
      this.onState('idle');
    }
  }
}

// ─────────────────────────────────────────────────────────────
//  보내는 폰 (카메라 → 받는 기기)
// ─────────────────────────────────────────────────────────────
const settled = (p) => { if (p && typeof p.catch === 'function') p.catch(() => {}); };

export class SenderLink {
  constructor({ onState = () => {}, onLatency = () => {} } = {}) {
    this.onState = onState;
    this.onLatency = onLatency;

    this.peer = null;
    this.call = null;
    this.ctl = null;
    this.localStream = null;
    this.code = '';
    this.state = 'idle';
    this.paused = false;
    this._pausedSenders = null;

    this._timeoutTimer = 0;
    this._pingTimer = 0;
    this._pingKick = 0;
  }

  _setState(state, detail = '', message = '') {
    this.state = state;
    this.onState(state, detail, message);
  }

  start(code, stream) {
    this.stop();
    if (!hasPeerJS()) { this._setState('error', 'peerjs', UNSUPPORTED_MSG); return; }
    this.code = normalizeCode(code);
    this.localStream = stream;
    this.paused = false;

    const pcId = peerIdForCode(this.code);
    let peer;
    try {
      peer = new window.Peer(SEND_PREFIX + Math.random().toString(36).slice(2, 10), PEER_OPTS);
    } catch (e) {
      this._setState('error', 'start', '연결을 시작하지 못했어요. 다시 시도해 주세요.');
      return;
    }
    this.peer = peer;
    this._setState('opening');

    peer.on('open', () => {
      if (this.peer !== peer) return;
      this._setState('connecting');

      const ctl = peer.connect(pcId, { reliable: true, metadata: { app: 'face-view', role: 'ctl' } });
      this.ctl = ctl;
      ctl.on('open', () => {
        if (this.ctl !== ctl) return;
        this._sendCtl({ type: 'hello', app: 'face-view' });
        this._startCtlPing();
      });
      ctl.on('data', (d) => { if (this.ctl === ctl) this._onCtlData(d); });
      ctl.on('close', () => {
        if (this.ctl !== ctl) return;
        this.ctl = null;
        this._stopCtlPing();
        if (this.state === 'connected') this._ended('peer-gone');
      });
      ctl.on('error', () => { /* noop */ });

      let call;
      try {
        call = peer.call(pcId, stream, { metadata: { app: 'face-view', role: 'camera' } });
      } catch (e) {
        this._finish();
        this._setState('error', 'call-failed', '영상 연결을 시작하지 못했어요. 다시 시도해 주세요.');
        return;
      }
      this.call = call;
      call.on('close', () => { if (this.call === call) this._ended('closed'); });
      call.on('error', () => { if (this.call === call) this._ended('call-error'); });
      call.on('iceStateChanged', (st) => {
        if (this.call !== call) return;
        if (st === 'failed' || st === 'closed') this._ended('ice-lost');
      });

      clearTimeout(this._timeoutTimer);
      this._timeoutTimer = setTimeout(() => {
        if (this.peer !== peer || this.state === 'connected') return;
        this._finish();
        this._setState('error', 'timeout', '받는 기기와 연결하지 못했어요. 코드를 확인하고, 받는 기기에서 「🖥️ 다른 기기로 받기」가 켜져 있는지 확인해 주세요.');
      }, CONNECT_TIMEOUT_MS);
    });

    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      const type = err && err.type;
      if (type === 'peer-unavailable') {
        this._finish();
        this._setState('error', 'notfound', `코드 ${this.code}로 대기 중인 기기가 없어요. 받는 기기 화면의 4자리 코드를 다시 확인해 주세요.`);
      } else if (isServerErrorType(type)) {
        this._finish();
        this._setState('error', type, SERVER_MSG);
      } else if (type !== 'connection-closed') {
        this._finish();
        this._setState('error', type || 'unknown', `연결 중 문제가 생겼어요 (${type || '알 수 없는 오류'}). 다시 시도해 주세요.`);
      }
    });

    peer.on('disconnected', () => {
      if (this.peer !== peer) return;
      if (this.state === 'connected' || this.state === 'connecting') return;
      try { peer.reconnect(); } catch (e) { /* noop */ }
    });
  }

  /** 검출 결과(정규화 박스 + 이름·일치율) 전송 */
  sendDets(dets) {
    if (!Array.isArray(dets)) return;
    this._sendCtl({ type: 'dets', ts: Math.round(performance.now()), dets });
  }

  /** 출입 이벤트 전송 (받는 기기가 기록·알림·스냅샷 저장) */
  sendEvt(ev) {
    if (!ev) return;
    this._sendCtl({ type: 'evt', ev });
  }

  /** 카메라 전환 — 영상 트랙만 새 트랙으로 교체 */
  replaceVideoTrack(track) {
    const pc = this.call && this.call.peerConnection;
    const senders = pc && pc.getSenders ? pc.getSenders() : [];
    const sender = senders.find((s) => s.track && s.track.kind === 'video') || senders[0];
    if (!sender) return false;
    try {
      settled(sender.replaceTrack(track));
      return true;
    } catch (e) { return false; }
  }

  _onCtlData(d) {
    if (!d || typeof d !== 'object') return;
    if (d.type === 'ready') {
      if (this.state === 'connected') return;
      clearTimeout(this._timeoutTimer);
      this._setState('connected');
    } else if (d.type === 'pong') {
      if (typeof d.t === 'number') this.onLatency(Math.max(0, Math.round(performance.now() - d.t)));
    } else if (d.type === 'ping') {
      this._sendCtl({ type: 'pong', t: d.t });
    } else if (d.type === 'bye') {
      if (this.state === 'connected' || this.state === 'connecting') this._ended(d.reason || 'peer-hangup');
    }
  }

  sendFrame(data, w, h) {
    if (this.ctl && this.ctl.open && !this.paused) {
      this._sendCtl({ type: 'frame', data, w, h });
    }
  }

  _sendCtl(msg) {
    try { if (this.ctl && this.ctl.open) this.ctl.send(msg); } catch (e) { /* noop */ }
  }

  _startCtlPing() {
    this._stopCtlPing();
    const ping = () => { if (this.ctl && this.ctl.open) this._sendCtl({ type: 'ping', t: performance.now() }); };
    this._pingTimer = setInterval(ping, PING_INTERVAL_MS);
    this._pingKick = setTimeout(ping, 400);
  }

  _stopCtlPing() {
    clearInterval(this._pingTimer); this._pingTimer = 0;
    clearTimeout(this._pingKick); this._pingKick = 0;
  }

  _ended(reason) {
    if (!['connecting', 'connected'].includes(this.state)) return;
    this._finish();
    this._setState('ended', reason);
  }

  /** 트랙 전송만 잠시 멈춤 / 재개 (폰 카메라 프리뷰·인식은 그대로) */
  setPaused(paused) {
    const p = !!paused;
    if (p === this.paused) return;
    this.paused = p;
    const track = this.localStream ? this.localStream.getVideoTracks()[0] : null;
    const pc = this.call && this.call.peerConnection;
    let ok = false;
    if (track && pc && pc.getSenders) {
      try {
        if (p) {
          this._pausedSenders = pc.getSenders().filter((s) => s.track === track);
          if (this._pausedSenders.length) {
            this._pausedSenders.forEach((s) => { try { settled(s.replaceTrack(null)); } catch (e) { /* noop */ } });
            ok = true;
          }
        } else if (this._pausedSenders && this._pausedSenders.length) {
          this._pausedSenders.forEach((s) => { try { settled(s.replaceTrack(track)); } catch (e) { /* noop */ } });
          this._pausedSenders = [];
          ok = true;
        }
      } catch (e) { ok = false; }
    }
    if (!ok && track) {
      try { track.enabled = !p; } catch (e) { /* noop */ }
    }
    this._sendCtl({ type: 'pause', paused: this.paused });
  }

  _finish() {
    clearTimeout(this._timeoutTimer);
    this._timeoutTimer = 0;
    this._stopCtlPing();
    this._pausedSenders = null;
    this.paused = false;
    const ctl = this.ctl;
    this.ctl = null;
    if (ctl) { try { ctl.close(); } catch (e) { /* noop */ } }
    const call = this.call;
    this.call = null;
    if (call) { try { call.close(); } catch (e) { /* noop */ } }
    const p = this.peer;
    this.peer = null;
    if (p) { try { p.destroy(); } catch (e) { /* noop */ } }
    if (this.localStream) {
      this.localStream.getVideoTracks().forEach((t) => { try { t.enabled = true; } catch (e) { /* noop */ } });
    }
  }

  hangup(reason = 'phone-hangup') {
    this._sendCtl({ type: 'bye', reason });
    this.stop();
  }

  stop() {
    this._finish();
    this.localStream = null;
    if (this.state !== 'idle') { this.state = 'idle'; }
  }
}
