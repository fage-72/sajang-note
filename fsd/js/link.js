// FSD View — 폰(카메라) ↔ PC(모니터) 무선 연결 (PeerJS + WebRTC)
//
//  · PC 수신(ReceiverLink): 4자리 코드의 Peer ID(`fsd-view-3842`)로 대기하다가
//    폰이 보낸 MediaStream(후방 카메라)을 받는다. 받은 스트림은 app.js가 <video>에 붙여
//    기존 detector.js + tracker.js + scene3d.js + overlay.js 파이프라인을 그대로 태운다.
//  · 폰 송신(SenderLink): 4자리 코드의 PC Peer로 전화를 걸어(getUserMedia → peer.call)
//    영상을 보내고, 별도 데이터 채널(제어용)로 연결 확인(ready)·지연시간(ping/pong)·종료(bye)를 주고받는다.
//
//  시그널링은 PeerJS 공용 서버(0.peerjs.com), NAT 통과는 Google STUN을 사용한다.
//  별도 백엔드 없이 정적 호스팅에서 동작한다.

export const PEER_PREFIX = 'fsd-view-';
const SEND_PREFIX = 'fsd-send-';

const PEER_OPTS = {
  debug: 0,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ],
  },
};

const CALL_TIMEOUT_MS = 25000;   // PC: 전화가 왔는데 스트림이 오지 않을 때
const CONNECT_TIMEOUT_MS = 15000; // 폰: 연결을 시도하고 ready를 못 받을 때
const ICE_LOST_MS = 6000;        // PC: ICE가 disconnected 상태로 오래 머물면 끊김으로 판단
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
  return `${location.origin}${location.pathname}?send=${normalizeCode(code)}`;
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
//  PC 수신
//  상태: idle → opening → waiting → (connecting) → connected → disconnected / timeout / error
//        waiting·disconnected·timeout 에서는 같은 코드로 다시 연결을 받을 수 있다.
// ─────────────────────────────────────────────────────────────
export class ReceiverLink {
  constructor({ onState = () => {}, onCode = () => {}, onStream = () => {}, onLatency = () => {}, onPause = () => {}, onTracks = () => {}, onCoords = () => {}, onSpeed = () => {}, onPos = () => {} } = {}) {
    this.onState = onState;
    this.onCode = onCode;
    this.onStream = onStream;
    this.onLatency = onLatency;
    this.onPause = onPause;
    this.onTracks = onTracks;
    this.onCoords = onCoords;
    this.onSpeed = onSpeed;
    this.onPos = onPos;

    this.peer = null;
    this.code = '';
    this.call = null;
    this.ctl = null;
    this.remoteStream = null;
    this._pendingStream = null;
    this.state = 'idle';
    this._coordsMode = false;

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

  /**
   * @param {{newCode?: boolean, code?: string}} opts newCode=false 면 code(저장해 둔 고정 코드) 또는 기존 this.code 로 대기
   */
  start({ newCode = true, code = '' } = {}) {
    this.stop();
    this._coordsMode = false;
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
      // 이미 폰과 연결된 상태에서 중계 서버만 재접속한 경우엔 상태를 유지한다
      if (this.state === 'connected' || this.state === 'connecting') return;
      this._setState('waiting');
    });

    peer.on('call', (call) => {
      if (this.peer === peer) this._handleCall(call);
    });

    peer.on('connection', (conn) => {
      if (this.peer === peer) this._handleCtl(conn);
    });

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
        // 다른 기기가 같은 4자리 코드를 쓰는 중 → 다른 코드로 재시도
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
        // 수신 측에서는 무시 (다른 피어 탐색 오류)
      } else {
        this._setState('error', type || 'unknown', `연결 중 문제가 생겼어요 (${type || '알 수 없는 오류'}). 「새 코드」로 다시 시도해 주세요.`);
      }
    });
  }

  _handleCall(call) {
    // 새 폰이 전화를 걸어오면 기존 연결은 정리하고 새 연결을 받는다
    const older = this.call;
    this.call = null; // 먼저 비워 기존 통화의 close 이벤트가 끊김으로 처리되지 않게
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
      // 영상 트랙이 와도 ICE(실제 통신 경로)가 연결돼야 영상이 흐른다 → ICE 연결 후에 화면 전환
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

    // 수신 전용으로 응답한다 (PC는 영상을 보내지 않음)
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
    if (this._coordsMode) { this._coordsMode = false; this.onCoords(false); }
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
      if (d.mode === 'coords') {
        // 영상 없이 좌표(트랙)만 받는 3D 전용 모드
        this._coordsMode = true;
        clearTimeout(this._connectTimer);
        clearTimeout(this._iceTimer);
        if (this.state !== 'connected') this._setState('connected');
        this.onCoords(true);
        this._sendCtl({ type: 'ready' });
      } else if (this.remoteStream) {
        this._sendCtl({ type: 'ready' });
      }
    } else if (d.type === 'tracks') {
      if (typeof d.speedKmh === 'number') this.onSpeed(d.speedKmh);
      if (d.pos) this.onPos(d.pos.lat, d.pos.lon, d.pos.acc);
      if (Array.isArray(d.tracks)) this.onTracks(d.tracks);
    } else if (d.type === 'speed') {
      if (typeof d.speedKmh === 'number') this.onSpeed(d.speedKmh);
      if (d.pos) this.onPos(d.pos.lat, d.pos.lon, d.pos.acc);
    } else if (d.type === 'pos') {
      this.onPos(d.lat, d.lon, d.acc);
    } else if (d.type === 'ping') {
      this._sendCtl({ type: 'pong', t: d.t });
      if (typeof d.speedKmh === 'number') this.onSpeed(d.speedKmh);
      if (d.pos) this.onPos(d.pos.lat, d.pos.lon, d.pos.acc);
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

  /** 연결만 끊고 같은 코드로 다시 대기 (PC 화면의 「연결 끊기」) */
  disconnect() {
    if (this.state !== 'connected' && this.state !== 'connecting') return;
    this._sendCtl({ type: 'bye', reason: 'pc-hangup' });
    clearTimeout(this._connectTimer);
    clearTimeout(this._iceTimer);
    const c = this.call;
    this.call = null;
    if (c) { try { c.close(); } catch (e) { /* noop */ } }
    this._closeCtl();
    this._dropPending();
    this._dropStream();
    if (this._coordsMode) { this._coordsMode = false; this.onCoords(false); }
    this._retries = 0;
    this._setState('waiting', 'hangup');
  }

  _destroyPeer() {
    const p = this.peer;
    this.peer = null;
    if (p) { try { p.destroy(); } catch (e) { /* noop */ } }
  }

  /** 완전 종료 — 대기 화면을 닫을 때 */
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
    if (this._coordsMode) { this._coordsMode = false; this.onCoords(false); }
    this._destroyPeer();
    this._retries = 0;
    if (this.state !== 'idle') {
      this.state = 'idle';
      this.onState('idle');
    }
  }
}

// ─────────────────────────────────────────────────────────────
//  폰 송신
//  상태: idle → opening → connecting → connected → (종료 시) ended / error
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
    this.sendVideo = true;
    this.speedKmh = 0;
    this.pos = null; // 폰 GPS 마지막 위치 {lat, lon, acc}
    this._pausedSenders = null;

    this._timeoutTimer = 0;
    this._pingTimer = 0;
    this._pingKick = 0;
  }

  _setState(state, detail = '', message = '') {
    this.state = state;
    this.onState(state, detail, message);
  }

  /**
   * @param {string} code 4자리 코드
   * @param {MediaStream} stream 후방 카메라 스트림
   * @param {{video?: boolean}} opts video=false 이면 영상 전화를 걸지 않고 좌표(트랙)만 전송하는 3D 전용 모드
   */
  start(code, stream, { video = true } = {}) {
    this.stop();
    if (!hasPeerJS()) { this._setState('error', 'peerjs', UNSUPPORTED_MSG); return; }
    this.code = normalizeCode(code);
    this.localStream = stream;
    this.sendVideo = video !== false;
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

      // 1) 제어 채널: 연결 확인(ready)·지연시간(ping/pong)·종료(bye)
      const ctl = peer.connect(pcId, { reliable: true, metadata: { app: 'fsd-view', role: 'ctl' } });
      this.ctl = ctl;
      ctl.on('open', () => {
        if (this.ctl !== ctl) return;
        this._sendCtl({ type: 'hello', mode: this.sendVideo ? 'video' : 'coords' });
        this._startCtlPing();
      });
      ctl.on('data', (d) => { if (this.ctl === ctl) this._onCtlData(d); });
      ctl.on('close', () => {
        if (this.ctl !== ctl) return;
        this.ctl = null;
        this._stopCtlPing();
        if (this.state === 'connected') this._ended('pc-gone');
      });
      ctl.on('error', () => { /* noop */ });

      // 2) 카메라 영상 전화 걸기 (후방 카메라 스트림 전송) — '영상도 함께 전송' OFF 면 좌표만 보내는 3D 전용 모드
      if (this.sendVideo) {
        let call;
        try {
          call = peer.call(pcId, stream, { metadata: { app: 'fsd-view', role: 'camera' } });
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
      }

      clearTimeout(this._timeoutTimer);
      this._timeoutTimer = setTimeout(() => {
        if (this.peer !== peer || this.state === 'connected') return;
        this._finish();
        this._setState('error', 'timeout', '받는 기기와 연결하지 못했어요. 코드를 확인하고, 받는 기기에서 「🖥️ 다른 기기로 받기 (PC·폰)」가 켜져 있는지 확인해 주세요.');
      }, CONNECT_TIMEOUT_MS);
    });

    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      const type = err && err.type;
      if (type === 'peer-unavailable') {
        this._finish();
        const msg = `코드 ${this.code}로 대기 중인 기기가 없어요. 받는 기기 화면의 4자리 코드를 다시 확인해 주세요.`;
        this._setState('error', 'notfound', msg);
      } else if (isServerErrorType(type)) {
        this._finish();
        this._setState('error', type, SERVER_MSG);
      } else if (type !== 'connection-closed') {
        this._finish();
        this._setState('error', type || 'unknown', `연결 중 문제가 생겼어요 (${type || '알 수 없는 오류'}). 다시 시도해 주세요.`);
      }
    });

    peer.on('disconnected', () => {
      // 시그널링 소켓이 잠시 끊겨도 P2P 영상은 유지된다. 연결 전이면 재접속 시도.
      if (this.peer !== peer) return;
      if (this.state === 'connected' || this.state === 'connecting') return;
      try { peer.reconnect(); } catch (e) { /* noop */ }
    });
  }

  /** 좌표만 전송(3D 전용) 모드에서 현재 트랙 목록을 제어 채널로 보낸다 */
  sendTracks(tracks) {
    if (!Array.isArray(tracks)) return;
    const m = { type: 'tracks', ts: Math.round(performance.now()), speedKmh: this.speedKmh || 0, tracks };
    if (this.pos) m.pos = this.pos;
    this._sendCtl(m);
  }

  /** 폰 GPS 실측 속도(km/h)를 PC로 보낸다 — PC 3D 차선 흐름(정지/주행)에 반영 */
  sendSpeed(kmh) {
    const v = Number(kmh);
    this.speedKmh = Number.isFinite(v) && v > 0 ? Math.round(v * 10) / 10 : 0;
    const m = { type: 'speed', speedKmh: this.speedKmh };
    if (this.pos) m.pos = this.pos;
    this._sendCtl(m);
  }

  /** 폰 GPS 좌표를 PC로 보낸다 — PC가 녹화 중 누적 이동거리(Haversine)를 계산 */
  sendPosition(lat, lon, acc) {
    const la = Number(lat), lo = Number(lon), ac = Number(acc);
    if (!Number.isFinite(la) || !Number.isFinite(lo)) return;
    this.pos = { lat: la, lon: lo, acc: Number.isFinite(ac) ? Math.round(ac * 10) / 10 : null };
    this._sendCtl({ type: 'pos', lat: this.pos.lat, lon: this.pos.lon, acc: this.pos.acc });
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
      if (this.state === 'connected' || this.state === 'connecting') this._ended(d.reason || 'pc-hangup');
    }
  }

  _sendCtl(msg) {
    try { if (this.ctl && this.ctl.open) this.ctl.send(msg); } catch (e) { /* noop */ }
  }

  _startCtlPing() {
    this._stopCtlPing();
    const ping = () => {
      if (!this.ctl || !this.ctl.open) return;
      const m = { type: 'ping', t: performance.now(), speedKmh: this.speedKmh || 0 };
      if (this.pos) m.pos = this.pos;
      this._sendCtl(m);
    };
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

  /** 트랙 전송만 잠시 멈춤 / 재개 (연결·폰 카메라 프리뷰는 그대로 유지) */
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
          // 보내는 트랙을 비워 PC로 프레임을 보내지 않는다 (폰 프리뷰는 계속 재생)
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
      // replaceTrack을 못 쓰는 환경에서는 트랙 자체를 끄고 켠다 (폰 프리뷰도 함께 멈춤)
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

  /** 통화 종료 알림(bye)을 보내고 연결 정리 */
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
