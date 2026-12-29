// Face View — 온디바이스 얼굴 인식 · 출입 모니터 메인 컨트롤러
// 100% 브라우저 안에서 동작(서버 전송 없음 · 서버비 0원). 얼굴 명단·기록은 IndexedDB 에만 저장.
import { FaceEngine, matchDescriptor, THRESH } from './face-engine.js';
import { FaceOverlay, drawSnapshotBoxes, COLOR_GUIDE } from './overlay.js';
import { LivenessTracker, landmarkMetrics, measureEyeOpenness } from './liveness.js';
import { AlertAudio } from './audio.js';
import {
  listPersons, putPerson, deletePerson,
  listLogs, addLog, clearLogs, exportDb, importDb, newId,
} from './db.js';
import {
  ReceiverLink, SenderLink, parseSendCodeFromUrl, senderUrlForCode, shortUrlForCode,
  isValidCode, normalizeCode,
} from './link.js';

const $ = (id) => document.getElementById(id);
const el = {
  app: $('app'),
  video: $('video'), photoImg: $('photoImg'), overlay: $('overlay'), cameraStage: $('cameraStage'),
  pipTagText: $('pipTagText'),
  statFps: $('statFps'), statFaces: $('statFaces'), statPersons: $('statPersons'),
  aiBadge: $('aiBadge'), aiBadgeText: $('aiBadgeText'),
  linkBadge: $('linkBadge'), linkBadgeText: $('linkBadgeText'),
  btnWake: $('btnWake'), btnFull: $('btnFull'),
  faceHud: $('faceHud'), faceHudMain: $('faceHudMain'), faceHudSub: $('faceHudSub'),
  threshRange: $('threshRange'), threshVal: $('threshVal'),
  btnLiveness: $('btnLiveness'), btnLivenessLabel: $('btnLivenessLabel'),
  btnAlarm: $('btnAlarm'), btnAlarmIcon: $('btnAlarmIcon'), btnAlarmLabel: $('btnAlarmLabel'),
  chipUnknown: $('chipUnknown'), chipKnown: $('chipKnown'),
  btnSwitchCam: $('btnSwitchCam'), btnPersons: $('btnPersons'), btnHangup: $('btnHangup'),
  btnLogs: $('btnLogs'), logCount: $('logCount'), btnStop: $('btnStop'),
  startScreen: $('startScreen'), startReceive: $('startReceive'), startSend: $('startSend'),
  startCamera: $('startCamera'), startPhoto: $('startPhoto'), startPersons: $('startPersons'),
  startPersonCount: $('startPersonCount'),
  personsScreen: $('personsScreen'), personsBack: $('personsBack'),
  regName: $('regName'), regPickFiles: $('regPickFiles'), regCapture: $('regCapture'),
  regPhotos: $('regPhotos'), regStatus: $('regStatus'), regSave: $('regSave'),
  personCount: $('personCount'), personList: $('personList'),
  btnExport: $('btnExport'), btnImport: $('btnImport'), importInput: $('importInput'),
  captureScreen: $('captureScreen'), captureBack: $('captureBack'),
  captureVideo: $('captureVideo'), captureOverlay: $('captureOverlay'),
  captureThumbs: $('captureThumbs'), captureHint: $('captureHint'),
  captureSwitch: $('captureSwitch'), captureShoot: $('captureShoot'),
  logScreen: $('logScreen'), logBack: $('logBack'), logPanelCount: $('logPanelCount'),
  logExportJson: $('logExportJson'), logExportTxt: $('logExportTxt'), logClear: $('logClear'),
  logList: $('logList'),
  receiveScreen: $('receiveScreen'), receiveBack: $('receiveBack'),
  qrCanvas: $('qrCanvas'), qrLoading: $('qrLoading'), receiveCode: $('receiveCode'),
  receiveUrl: $('receiveUrl'), receiveCopy: $('receiveCopy'),
  receiveStatus: $('receiveStatus'), receiveStatusText: $('receiveStatusText'), receiveNew: $('receiveNew'),
  sendScreen: $('sendScreen'), sendBack: $('sendBack'), sendEntry: $('sendEntry'),
  sendCode: $('sendCode'), sendRemember: $('sendRemember'), sendRememberCode: $('sendRememberCode'),
  sendConnect: $('sendConnect'), sendMsg: $('sendMsg'), sendLive: $('sendLive'),
  sendVideo: $('sendVideo'), sendOverlay: $('sendOverlay'),
  sendStatus: $('sendStatus'), sendStatusText: $('sendStatusText'), sendCodeMini: $('sendCodeMini'),
  sendHint: $('sendHint'), sendSwitch: $('sendSwitch'), sendPause: $('sendPause'), sendStop: $('sendStop'),
  shotModal: $('shotModal'), shotTitle: $('shotTitle'), shotImg: $('shotImg'),
  shotDl: $('shotDl'), shotClose: $('shotClose'), shotOk: $('shotOk'),
  toast: $('toast'), photoInput: $('photoInput'), regFilesInput: $('regFilesInput'),
};

// ───────────────────────── 설정 · 상태 ─────────────────────────
const LS = {
  threshold: 'face.threshold.v1',
  liveness: 'face.liveness.v1',
  alerts: 'face.alerts.v1',
  facing: 'face.facing.v1',
  hostCode: 'face.remote.hostCode.v1',
  lastTarget: 'face.remote.lastTarget.v1',
};
const MAX_LOGS = 100;
const PRESENCE_TTL_MS = 1600;
const EVENT_COOLDOWN_MS = 8000;

function loadThreshold() {
  const v = Number(localStorage.getItem(LS.threshold));
  return Number.isFinite(v) && v ? Math.max(THRESH.min, Math.min(THRESH.max, Math.round(v))) : THRESH.default;
}
function loadAlerts() {
  try {
    const o = JSON.parse(localStorage.getItem(LS.alerts) || 'null');
    if (o && typeof o === 'object') return { enabled: o.enabled !== false, unknown: o.unknown !== false, known: o.known !== false };
  } catch (e) { /* noop */ }
  return { enabled: true, unknown: true, known: true };
}
function saveAlerts() {
  try { localStorage.setItem(LS.alerts, JSON.stringify(alertCfg)); } catch (e) { /* noop */ }
}

const state = {
  mode: 'none',      // none | camera | photo | remote | send
  panel: null,       // null | persons | capture | logs | receive | send
  facing: localStorage.getItem(LS.facing) === 'environment' ? 'environment' : 'user',
  mirror: false,
  threshold: loadThreshold(),
  livenessOn: loadLiveness(),
  persons: [],
  logs: [],
  dets: [],
  photoRaw: null,
  busy: false,
  wakeWanted: false,
};
const alertCfg = loadAlerts();

const engine = new FaceEngine();
const overlay = new FaceOverlay(el.overlay);
const capOverlay = new FaceOverlay(el.captureOverlay);
const sendOverlay = new FaceOverlay(el.sendOverlay);
const audio = new AlertAudio({ enabled: alertCfg.enabled, onChange: () => syncAlarmUI() });
const liveness = new LivenessTracker();

function loadLiveness() {
  try { return localStorage.getItem(LS.liveness) !== '0'; } catch (e) { return true; }
}

// ───────────────────────── 공통 UI 헬퍼 ─────────────────────────
let toastTimer = 0;
function toast(msg, ms = 2200) {
  el.toast.textContent = msg;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), ms);
}

function setBadge(cls, text) {
  el.aiBadge.className = 'badge' + (cls ? ' ' + cls : '');
  el.aiBadgeText.textContent = text;
}

function showStart() { el.startScreen.classList.remove('hidden'); }
function hideStart() { el.startScreen.classList.add('hidden'); }

function updateStats(n) { el.statFaces.textContent = String(n || 0); }
function updatePersonCount() {
  const n = state.persons.length;
  el.statPersons.textContent = String(n);
  el.startPersonCount.textContent = `${n}명`;
  el.personCount.textContent = `${n}명`;
}
function updateLogBadge() {
  el.logCount.textContent = String(state.logs.length);
  el.logPanelCount.textContent = `${state.logs.length}건`;
}

function syncModeUI() {
  const app = el.app;
  app.classList.remove('mode-none', 'mode-camera', 'mode-photo', 'mode-remote', 'mode-send');
  app.classList.add('mode-' + state.mode);
  app.classList.toggle('mirror', state.mode === 'camera' && !!state.mirror);
  el.btnSwitchCam.hidden = state.mode !== 'camera';
  el.btnHangup.hidden = state.mode !== 'remote';
  el.btnStop.hidden = state.mode === 'none' || state.mode === 'remote';
  el.linkBadge.hidden = state.mode !== 'remote';
  if (state.mode === 'remote') el.linkBadgeText.textContent = '📱 무선 연결됨';
  el.pipTagText.textContent = state.mode === 'photo' ? '사진 분석' : '실시간 얼굴 인식';
}

function setReceiveStatus(cls, text) {
  el.receiveStatus.classList.remove('waiting', 'connecting', 'warn', 'error');
  el.receiveStatus.classList.add(cls);
  el.receiveStatusText.textContent = text;
}
function setSendMsg(text, cls = '') {
  el.sendMsg.textContent = text;
  el.sendMsg.className = 'send-msg' + (cls ? ' ' + cls : '');
}

// ───────────────────────── 모델 로딩 ─────────────────────────
let modelPromise = null;
function ensureModels(silent = true) {
  if (engine.ready) return Promise.resolve(true);
  if (modelPromise) return modelPromise;
  if (state.mode !== 'none') setBadge('loading', '모델 준비 중…');
  modelPromise = engine.load((msg) => { setBadge('loading', msg); })
    .then(() => {
      setBadge('ready', state.mode === 'remote' ? '무선 수신 중' : 'AI 준비됨');
      if (!silent) toast('얼굴 인식 AI 준비 완료', 1800);
      return true;
    })
    .catch((e) => {
      console.error('[FACE] model load failed', e);
      modelPromise = null;
      setBadge('error', '모델 로드 실패');
      toast('얼굴 AI 모델을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.', 4200);
      return false;
    });
  return modelPromise;
}

// ───────────────────────── 카메라 공통 ─────────────────────────
async function openCameraStream(preferred = 'user') {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    const e = new Error('unsupported'); e.name = 'NotSupportedError'; throw e;
  }
  const tries = [
    { audio: false, video: { facingMode: { ideal: preferred }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } },
    { audio: false, video: { facingMode: preferred } },
    { audio: false, video: true },
  ];
  let lastErr = null;
  for (const c of tries) {
    try { return await navigator.mediaDevices.getUserMedia(c); } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('camera failed');
}

function resolveMirror(stream, preferred) {
  try {
    const t = stream.getVideoTracks()[0];
    const fm = t && t.getSettings ? t.getSettings().facingMode : '';
    if (fm === 'user') return true;
    if (fm === 'environment') return false;
  } catch (e) { /* noop */ }
  return preferred === 'user';
}

function cameraErrText(err) {
  const name = err && err.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return '카메라 권한이 거부됐어요. 브라우저 주소창의 카메라 권한을 허용해 주세요.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return '사용할 수 있는 카메라를 찾지 못했어요.';
  if (name === 'NotReadableError') return '카메라가 다른 앱에서 사용 중이에요.';
  if (name === 'NotSupportedError') return '이 브라우저에서는 카메라를 열 수 없어요. HTTPS 주소인지 확인해 주세요.';
  if (name) return `카메라 오류: ${name}`;
  return '카메라를 열지 못했어요.';
}

let camStream = null;
let videoReady = false;
function stopCamStream() {
  if (camStream) { try { camStream.getTracks().forEach((t) => t.stop()); } catch (e) { /* noop */ } camStream = null; }
  try { el.video.srcObject = null; } catch (e) { /* noop */ }
  videoReady = false;
}

let photoURL = null;
function stopPhoto() {
  if (photoURL) { try { URL.revokeObjectURL(photoURL); } catch (e) { /* noop */ } photoURL = null; }
  try { el.photoImg.removeAttribute('src'); } catch (e) { /* noop */ }
}

function hideAllPanels() {
  el.personsScreen.classList.add('hidden'); el.personsScreen.setAttribute('aria-hidden', 'true');
  el.logScreen.classList.add('hidden'); el.logScreen.setAttribute('aria-hidden', 'true');
  el.captureScreen.classList.add('hidden'); el.captureScreen.setAttribute('aria-hidden', 'true');
  el.receiveScreen.classList.add('hidden'); el.receiveScreen.setAttribute('aria-hidden', 'true');
  el.sendScreen.classList.add('hidden'); el.sendScreen.setAttribute('aria-hidden', 'true');
  el.sendScreen.classList.remove('live');
  el.sendEntry.hidden = false; el.sendLive.hidden = true;
  el.shotModal.hidden = true;
  if (captureOpen) { captureOpen = false; stopCaptureStream(); }
  state.panel = null;
}

// ───────────────────────── 카메라 · 사진 ─────────────────────────
async function startCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    toast('이 브라우저에서는 카메라를 열 수 없어요. HTTPS 주소인지 확인해 주세요.', 3200);
    return;
  }
  hideAllPanels();
  closeReceiver(false);
  stopPhoto(); stopSendStream(); stopCamStream();
  state.dets = []; state.photoRaw = null; resetPresence(); overlay.clear(); updateStats(0);
  state.mode = 'none'; syncModeUI();
  hideStart();
  setBadge('loading', '카메라 여는 중…');

  let stream = null, err = null;
  try { stream = await openCameraStream(state.facing); } catch (e) { err = e; }
  if (!stream) {
    toast(cameraErrText(err) + ' — 「🖼️ 사진으로 테스트」도 써 보세요.', 4200);
    state.mode = 'none'; syncModeUI(); showStart();
    setBadge(engine.ready ? 'ready' : '', engine.ready ? 'AI 준비됨' : 'AI 대기');
    return;
  }
  camStream = stream;
  state.mirror = resolveMirror(stream, state.facing);
  state.mode = 'camera';
  syncModeUI();
  el.video.loop = false; el.video.muted = true; el.video.playsInline = true;
  el.video.srcObject = stream;
  videoReady = false;
  try { await el.video.play(); } catch (e) { /* noop */ }
  requestAnimationFrame(() => {
    if (state.mode === 'camera' && el.video.paused) {
      el.video.play().catch(() => {});
    }
    overlay.syncSize();
  });
  videoReady = true;
  requestWake(true, true);
  nextRunAt = 0; emaInferMs = 0; state.busy = false;
  setBadge(engine.ready ? 'ready' : 'loading', engine.ready ? 'AI 준비됨' : '모델 준비 중…');
  ensureModels(true);
  resetPresence();
  if (!state.persons.length) toast('🪪 아직 등록된 얼굴이 없어요 — 「명단·등록」에서 먼저 등록하세요.', 2800);
}

async function switchCamera() {
  if (state.mode !== 'camera') return;
  state.facing = state.facing === 'user' ? 'environment' : 'user';
  try { localStorage.setItem(LS.facing, state.facing); } catch (e) { /* noop */ }
  await startCamera();
}

let photoBusy = false;
async function startPhoto(file) {
  if (!file) return;
  if (!(file.type || '').startsWith('image/')) { toast('이미지 파일(JPG·PNG)만 열 수 있어요.', 2400); return; }
  hideAllPanels();
  closeReceiver(false);
  stopCamStream(); stopSendStream(); stopPhoto();
  state.dets = []; state.photoRaw = null; resetPresence(); overlay.clear(); updateStats(0);
  state.mode = 'photo'; state.mirror = false;
  hideStart();
  photoURL = URL.createObjectURL(file);
  el.photoImg.src = photoURL;
  await new Promise((res) => {
    if (el.photoImg.complete && el.photoImg.naturalWidth) { res(); return; }
    el.photoImg.onload = () => res();
    el.photoImg.onerror = () => res();
  });
  syncModeUI();
  requestWake(false);
  setBadge('loading', '사진 분석 중…');
  const ok = await ensureModels(true);
  if (!ok || state.mode !== 'photo') return;
  if (photoBusy) return;
  photoBusy = true;
  try {
    const src = imgToCanvas(el.photoImg, 1280);
    const raw = await engine.detect(src);
    if (state.mode !== 'photo') return;
    state.photoRaw = raw;
    rematchPhoto();
    if (!raw.length) { toast('사진에서 얼굴을 찾지 못했어요.', 2600); setBadge('ready', '얼굴 없음'); }
    else {
      setBadge('ready', `얼굴 ${raw.length}개 · 사진`);
      if (state.livenessOn && state.dets.some((d) => d.pending)) {
        toast('정지 사진은 생체 확인을 통과할 수 없어요 — 실시간 카메라에서 눈 깜빡임·고개 움직임으로 확인됩니다.', 3400);
      }
    }
  } catch (e) {
    console.warn('[FACE] photo analyze failed', e);
    setBadge('error', '분석 실패');
    toast('사진을 분석하지 못했어요.', 2600);
  } finally {
    photoBusy = false;
  }
}

function rematchPhoto() {
  if (state.mode !== 'photo' || !state.photoRaw) return;
  const out = state.photoRaw.map((d) => decorate(d, { static: true }));
  state.dets = out;
  if (el.photoImg.naturalWidth) overlay.draw(out, el.photoImg.naturalWidth, el.photoImg.naturalHeight, { fit: 'contain', mirror: false });
  updateStats(out.length);
}

function stopAllAndHome() {
  closeReceiver(true);
  hideAllPanels();
  stopCamStream(); stopPhoto(); stopSendStream();
  state.mode = 'none';
  state.dets = []; state.photoRaw = null; resetPresence();
  overlay.clear(); updateStats(0);
  setBadge(engine.ready ? 'ready' : '', engine.ready ? 'AI 준비됨' : 'AI 대기');
  syncModeUI();
  showStart();
  requestWake(false);
}

// ───────────────────────── 인식 루프 ─────────────────────────
let nextRunAt = 0;
let emaInferMs = 0;
let fpsCount = 0;
let fpsAt = performance.now();

function tick(now) {
  requestAnimationFrame(tick);
  if (now - fpsAt >= 1000) {
    const fps = Math.round(fpsCount * 1000 / (now - fpsAt));
    fpsCount = 0; fpsAt = now;
    if (state.mode === 'camera' || state.mode === 'remote' || state.mode === 'send') el.statFps.textContent = String(fps);
    else el.statFps.textContent = '--';
  }
  if (state.panel === 'capture') { captureTick(now); return; }
  if (state.mode === 'send') { if (sendLive) sendTick(now); return; }
  if (state.panel) return;
  if (state.mode === 'camera') {
    if (el.video.videoWidth && el.video.readyState >= 2) {
      overlay.draw(state.dets, el.video.videoWidth, el.video.videoHeight, { fit: 'cover', mirror: state.mirror, video: el.video });
    }
    cameraTick(now);
  } else if (state.mode === 'remote') {
    if (el.video.videoWidth && el.video.readyState >= 2) {
      overlay.draw(state.dets, el.video.videoWidth, el.video.videoHeight, { fit: 'cover', mirror: false, video: el.video });
    } else if (remoteFrameImg && remoteFrameImg.complete && remoteFrameImg.naturalWidth > 0) {
      overlay.draw(state.dets, remoteFrameImg.naturalWidth, remoteFrameImg.naturalHeight, { fit: 'cover', mirror: false, video: remoteFrameImg });
    }
  }
}

function decorate(d, ctx = {}) {
  const m = matchDescriptor(d.descriptor, state.persons, state.threshold);
  const box = d.box, score = d.score;
  const pct = m.pct;
  const candidateName = m.candidate ? m.candidate.name : null;
  if (!m.known) {
    return { box, score, known: false, pending: false, live: false, lv: state.livenessOn, name: '미등록', pct, personId: null, candidateName };
  }
  const personId = m.person.id;
  const name = m.person.name;
  if (!state.livenessOn) {
    return { box, score, known: true, pending: false, live: true, lv: false, name, pct, personId, candidateName };
  }
  if (ctx.static) {
    // 정지 사진 분석 — 깜빡임·고개 움직임을 확인할 수 없으므로 생체 확인 대기로 표시
    return { box, score, known: false, pending: true, live: false, lv: true, liveNote: 'static', name, pct, personId, candidateName };
  }
  const now = ctx.now ?? performance.now();
  const metrics = d.landmarks && d.landmarks.length >= 68 ? landmarkMetrics(d.landmarks) : null;
  const eyeDark = metrics && ctx.source ? measureEyeOpenness(ctx.source, d.landmarks) : null;
  const res = liveness.update(personId, { metrics, eyeDark }, now);
  if (res.passed) {
    return { box, score, known: true, pending: false, live: true, lv: true, name, pct, personId, candidateName, liveRes: res };
  }
  return { box, score, known: false, pending: true, live: false, lv: true, liveNote: '', name, pct, personId, candidateName, liveRes: res };
}

function cameraTick(now) {
  if (state.busy || !videoReady || !engine.ready) return;
  if (now < nextRunAt) return;
  if (!el.video.videoWidth) return;
  state.busy = true;
  const t0 = performance.now();
  engine.detect(el.video).then((raw) => {
    if (state.mode !== 'camera') return;
    const dt = performance.now() - t0;
    emaInferMs = emaInferMs ? emaInferMs * 0.8 + dt * 0.2 : dt;
    const now = performance.now();
    const out = raw.map((d) => decorate(d, { source: el.video, now }));
    state.dets = out;
    fpsCount++;
    overlay.draw(out, el.video.videoWidth, el.video.videoHeight, { fit: 'cover', mirror: state.mirror, video: el.video });
    updateStats(out.length);
    setBadge('ready', out.length ? '인식 중' : 'AI 준비됨');
    processEvents(out, now, { kind: 'camera' });
  }).catch((e) => {
    console.warn('[FACE] camera detect error', e);
  }).finally(() => {
    state.busy = false;
    nextRunAt = performance.now() + (engine.isMobile ? 160 : 40);
  });
}

// ───────────────────────── 출입 이벤트 · 기록 ─────────────────────────
const presence = new Map();
const lastLogAt = new Map();
function resetPresence() { presence.clear(); lastLogAt.clear(); liveness.reset(); hideFaceHud(); }

function detKey(d) {
  if (d.pending && !d.known) return 'pending:' + (d.personId || d.name || 'x');
  if (d.known) return d.personId || 'known';
  return 'unknown';
}

function processEvents(dets, now, ctx) {
  liveness.expire(now);
  const seen = new Set();
  for (const d of dets) seen.add(detKey(d));
  for (const k of [...presence.keys()]) {
    if (!seen.has(k) && now - presence.get(k) > PRESENCE_TTL_MS) {
      presence.delete(k);
      if (hudKey === k) hideFaceHud();
    }
  }
  for (const d of dets) {
    const key = detKey(d);
    if (d.pending && !d.known) {
      // 등록 인물이지만 생체 확인 전 — 통과·기록·알림 없이 대기 표시만
      presence.set(key, now);
      showPendingHud(d, key);
      continue;
    }
    if (presence.has(key)) { presence.set(key, now); continue; }
    presence.set(key, now);
    const last = lastLogAt.get(key) ?? -Infinity;
    if (now - last < EVENT_COOLDOWN_MS) continue;
    lastLogAt.set(key, now);
    fireAccessEvent(d, now, ctx);
  }
}

let hudTimer = 0;
let hudKey = null;
let hudSticky = false;
function hideFaceHud() {
  clearTimeout(hudTimer); hudTimer = 0;
  hudKey = null; hudSticky = false;
  if (el.faceHud) el.faceHud.hidden = true;
}

function showFaceHud(d, key = null) {
  el.faceHud.hidden = false;
  el.faceHud.className = d.known ? 'ok' : 'warn';
  if (d.known) {
    if (d.lv) {
      el.faceHudMain.textContent = `✅ 실제 인물 확인 · ${d.name}`;
      el.faceHudSub.textContent = `일치율 ${d.pct}% · 생체 확인 통과 (눈 깜빡임/고개 움직임)`;
    } else {
      el.faceHudMain.textContent = `✅ ${d.name}`;
      el.faceHudSub.textContent = `일치율 ${d.pct}% · 등록 인물`;
    }
  } else {
    el.faceHudMain.textContent = '⚠️ 미등록 인물 감지';
    el.faceHudSub.textContent = d.pct ? `등록 인물 최고 일치 ${d.pct}% (기준 ${state.threshold}% 미만)` : '등록된 얼굴과 일치하지 않아요';
  }
  clearTimeout(hudTimer);
  hudKey = key; hudSticky = false;
  hudTimer = setTimeout(() => { el.faceHud.hidden = true; hudTimer = 0; hudKey = null; }, 3200);
}

function showPendingHud(d, key = null) {
  el.faceHud.hidden = false;
  el.faceHud.className = 'pending';
  el.faceHudMain.textContent = `⏳ ${d.name} · 생체 확인 대기 중 (눈 깜빡임/고개 움직임)`;
  el.faceHudSub.textContent = d.liveNote === 'static'
    ? '정지 사진은 생체 확인을 통과할 수 없어요 — 실시간 카메라에서 확인됩니다'
    : '눈 깜빡임 또는 고개를 돌려 실제 인물임을 확인해 주세요';
  clearTimeout(hudTimer); hudTimer = 0;
  hudSticky = true; hudKey = key;
}

function fireAccessEvent(d, now, ctx) {
  const kind = d.known ? 'known' : 'unknown';
  showFaceHud(d, detKey(d));
  if (audio.enabled && alertCfg[kind]) audio.play(kind, now);
  if (ctx.kind === 'photo') return;
  const snap = captureSnapshot(ctx.kind === 'send' ? sendDets : state.dets);
  const entry = {
    id: newId('log'),
    ts: Date.now(),
    known: !!d.known,
    name: d.known ? (d.name || '등록 인물') : '미등록',
    personId: d.personId || null,
    pct: typeof d.pct === 'number' ? d.pct : null,
    candidate: d.known ? null : (d.candidateName || null),
    verified: d.known ? !!d.lv : false,
    source: ctx.kind,
    snapshot: snap,
  };
  persistLog(entry);
  if (ctx.kind === 'send') {
    sender.sendEvt({ id: entry.id, ts: entry.ts, known: entry.known, name: entry.name, pct: entry.pct, lv: entry.verified });
  }
}

async function persistLog(entry) {
  state.logs.unshift(entry);
  if (state.logs.length > MAX_LOGS) state.logs.length = MAX_LOGS;
  updateLogBadge();
  try { await addLog(entry); } catch (e) { console.warn('[FACE] log save failed', e); }
  if (state.panel === 'logs') renderLogs();
}

// ───────────────────────── 스냅샷 ─────────────────────────
let snapCanvas = null;
function captureSnapshot(detsOverride = null) {
  let src, fw, fh, mirror;
  if (state.mode === 'photo') {
    src = el.photoImg; fw = el.photoImg.naturalWidth; fh = el.photoImg.naturalHeight; mirror = false;
  } else if (state.mode === 'send') {
    src = el.sendVideo; fw = el.sendVideo.videoWidth; fh = el.sendVideo.videoHeight; mirror = sendMirror;
  } else {
    src = el.video; fw = el.video.videoWidth; fh = el.video.videoHeight; mirror = state.mode === 'camera' && state.mirror;
  }
  if (!src || !fw || !fh) return null;
  const maxW = 480;
  const scale = Math.min(1, maxW / fw);
  const W = Math.max(1, Math.round(fw * scale));
  const H = Math.max(1, Math.round(fh * scale));
  if (!snapCanvas) snapCanvas = document.createElement('canvas');
  snapCanvas.width = W; snapCanvas.height = H;
  const ctx = snapCanvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  try {
    ctx.save();
    if (mirror) { ctx.translate(W, 0); ctx.scale(-1, 1); }
    ctx.drawImage(src, 0, 0, W, H);
    ctx.restore();
    drawSnapshotBoxes(ctx, detsOverride || state.dets, W, H, { mirror });
    return snapCanvas.toDataURL('image/jpeg', 0.72);
  } catch (e) {
    console.warn('[FACE] snapshot failed', e);
    return null;
  }
}

// ───────────────────────── 기준선 · 알림음 ─────────────────────────
function setThreshold(v, { save = true } = {}) {
  const n = Math.max(THRESH.min, Math.min(THRESH.max, Math.round(Number(v) || THRESH.default)));
  state.threshold = n;
  el.threshRange.value = String(n);
  el.threshVal.textContent = `${n}%`;
  if (save) { try { localStorage.setItem(LS.threshold, String(n)); } catch (e) { /* noop */ } }
  if (state.mode === 'photo') rematchPhoto();
}

function syncAlarmUI() {
  const en = audio.enabled, un = audio.unlocked;
  el.btnAlarm.classList.toggle('off', !en);
  el.btnAlarm.classList.toggle('on', en && un);
  el.btnAlarm.classList.toggle('locked', en && !un);
  el.btnAlarm.setAttribute('aria-pressed', en ? 'true' : 'false');
  el.btnAlarmIcon.textContent = !en ? '🔇' : (un ? '🔊' : '🔔');
  el.btnAlarmLabel.textContent = !en ? '소리 OFF' : (un ? '소리 ON' : '소리 켜기 · 탭');
  el.chipUnknown.classList.toggle('active', !!alertCfg.unknown);
  el.chipUnknown.setAttribute('aria-pressed', String(!!alertCfg.unknown));
  el.chipKnown.classList.toggle('active', !!alertCfg.known);
  el.chipKnown.setAttribute('aria-pressed', String(!!alertCfg.known));
}

function unlockAlarmFromGesture() {
  if (audio.enabled && !audio.unlocked) audio.unlock({ confirm: true });
}

// ───────────────────────── 생체 확인(라이브니스) 토글 ─────────────────────────
function syncLivenessUI() {
  el.btnLiveness.classList.toggle('on', state.livenessOn);
  el.btnLiveness.classList.toggle('off', !state.livenessOn);
  el.btnLiveness.setAttribute('aria-pressed', String(state.livenessOn));
  el.btnLivenessLabel.textContent = state.livenessOn ? '생체 확인 ON' : '생체 확인 OFF';
}

function toggleLiveness() {
  state.livenessOn = !state.livenessOn;
  try { localStorage.setItem(LS.liveness, state.livenessOn ? '1' : '0'); } catch (e) { /* noop */ }
  resetPresence(); // 생체 확인 세션·대기 HUD 초기화
  syncLivenessUI();
  if (state.mode === 'photo') rematchPhoto();
  toast(state.livenessOn
    ? '👁️ 생체 확인 켜짐 — 등록 인물은 눈 깜빡임·고개 움직임이 확인돼야 통과됩니다.'
    : '생체 확인 꺼짐 — 일치하면 바로 이름이 표시됩니다.', 2800);
}

// ───────────────────────── 얼굴 등록 · 명단 ─────────────────────────
let reg = { name: '', photos: [] };
let regBusy = false;
let captureOpen = false;

function setRegStatus(text, cls = '') {
  el.regStatus.textContent = text;
  el.regStatus.className = 'reg-status' + (cls ? ' ' + cls : '');
}

function updateRegButtons() {
  el.regSave.disabled = !(reg.name.trim() && reg.photos.length && !regBusy);
  el.regSave.textContent = `💾 등록 저장 (${reg.photos.length}/5)`;
  const full = reg.photos.length >= 5;
  el.regPickFiles.disabled = regBusy || full;
  el.regCapture.disabled = regBusy || full;
  if (captureOpen) {
    el.captureShoot.disabled = regBusy || full;
  }
}

function renderReg() {
  el.regPhotos.innerHTML = '';
  reg.photos.forEach((ph, i) => {
    const box = document.createElement('div'); box.className = 'reg-photo';
    const img = document.createElement('img'); img.src = ph.thumb; img.alt = `사진 ${i + 1}`;
    const x = document.createElement('button'); x.type = 'button'; x.textContent = '✕';
    x.title = '이 사진 빼기'; x.setAttribute('aria-label', '이 사진 빼기');
    x.addEventListener('click', () => { reg.photos.splice(i, 1); renderReg(); });
    box.append(img, x);
    el.regPhotos.appendChild(box);
  });
  updateRegButtons();
  if (captureOpen) renderCaptureThumbs();
}

function renderCaptureThumbs() {
  el.captureThumbs.innerHTML = '';
  reg.photos.forEach((ph) => {
    const img = document.createElement('img'); img.className = 'capture-thumb'; img.src = ph.thumb; img.alt = '';
    el.captureThumbs.appendChild(img);
  });
}

function imgToCanvas(img, maxDim = 960) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const s = Math.min(1, maxDim / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s));
  c.height = Math.max(1, Math.round(h * s));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}

function largestFace(res) {
  return res.reduce((a, b) => (b.box.w * b.box.h > a.box.w * a.box.h ? b : a));
}

function makeFaceThumb(src, box) {
  const W = src.width || src.videoWidth, H = src.height || src.videoHeight;
  const bw = box.w * W, bh = box.h * H;
  const cx = (box.x + box.w / 2) * W, cy = (box.y + box.h / 2) * H;
  const side = Math.min(Math.max(bw, bh) * 1.7, W, H);
  const sx = Math.max(0, Math.min(W - side, cx - side / 2));
  const sy = Math.max(0, Math.min(H - side, cy - side / 2));
  const c = document.createElement('canvas'); c.width = 160; c.height = 160;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0a1420'; ctx.fillRect(0, 0, 160, 160);
  try { ctx.drawImage(src, sx, sy, side, side, 0, 0, 160, 160); } catch (e) { /* noop */ }
  return c.toDataURL('image/jpeg', 0.74);
}

async function addFilesToReg(files) {
  const list = Array.from(files || []).filter((f) => f && (f.type || '').startsWith('image/'));
  if (!list.length) { toast('이미지 파일(JPG·PNG)만 등록할 수 있어요.', 2400); return; }
  if (regBusy) return;
  setRegStatus('얼굴 AI 모델 준비 중…');
  const ok = await ensureModels(true);
  if (!ok) { setRegStatus('얼굴 AI 모델을 불러오지 못했어요.', 'error'); return; }
  regBusy = true; updateRegButtons();
  let added = 0, noFace = 0, multi = 0;
  for (const file of list) {
    if (reg.photos.length >= 5) { toast('사진은 최대 5장까지 등록할 수 있어요.', 2200); break; }
    setRegStatus(`사진 분석 중… ${file.name || ''}`);
    let url = '';
    try {
      url = URL.createObjectURL(file);
      const img = new Image();
      await new Promise((res, rej) => {
        img.onload = res;
        img.onerror = () => rej(new Error('image load failed'));
        img.src = url;
      });
      const src = imgToCanvas(img, 960);
      const res = await engine.detect(src);
      if (!res.length) { noFace++; continue; }
      if (res.length > 1) multi++;
      const best = largestFace(res);
      reg.photos.push({ id: newId('ph'), descriptor: best.descriptor, thumb: makeFaceThumb(src, best.box), createdAt: Date.now(), source: 'file' });
      added++;
      renderReg();
    } catch (e) {
      console.warn('[FACE] add photo failed', e);
    } finally {
      if (url) { try { URL.revokeObjectURL(url); } catch (e) { /* noop */ } }
    }
  }
  regBusy = false; renderReg();
  if (added) {
    let msg = `${added}장 추가됨 (${reg.photos.length}/5)`;
    if (noFace) msg += ` · 얼굴 못 찾음 ${noFace}장`;
    if (multi) msg += ` · 여러 얼굴 중 가장 큰 얼굴 기준 ${multi}장`;
    setRegStatus(msg);
  } else if (noFace) {
    setRegStatus('얼굴을 찾지 못했어요 — 정면 얼굴이 잘 보이는 사진으로 다시 시도해 주세요.', 'warn');
  } else {
    setRegStatus('');
  }
}

async function savePerson() {
  const name = el.regName.value.trim();
  if (!name) { toast('이름을 입력해 주세요.', 2000); el.regName.focus(); return; }
  if (!reg.photos.length) { toast('얼굴 사진을 1장 이상 추가해 주세요.', 2000); return; }
  const person = {
    id: newId('p'),
    name: name.slice(0, 30),
    createdAt: Date.now(),
    photos: reg.photos.map((p) => ({
      id: p.id || newId('ph'),
      createdAt: p.createdAt || Date.now(),
      source: p.source || '',
      thumb: p.thumb || '',
      descriptor: (p.descriptor || []).slice(0, 128),
    })),
  };
  try {
    await putPerson(person);
    state.persons = await listPersons();
  } catch (e) {
    toast('저장에 실패했어요: ' + (e.message || ''), 2600);
    return;
  }
  updatePersonCount();
  reg = { name: '', photos: [] };
  el.regName.value = '';
  setRegStatus('');
  renderReg(); renderPersons();
  toast(`✅ ${person.name} 등록 완료 · 사진 ${person.photos.length}장`, 2400);
}

async function removePerson(id, name) {
  try {
    await deletePerson(id);
    state.persons = await listPersons();
  } catch (e) {
    toast('삭제에 실패했어요.', 2200);
    return;
  }
  updatePersonCount();
  renderPersons();
  toast(`🗑 ${name} 삭제됨`, 2000);
  if (state.mode === 'photo') rematchPhoto();
}

function renderPersons() {
  el.personList.innerHTML = '';
  if (!state.persons.length) {
    const p = document.createElement('p'); p.className = 'empty';
    p.textContent = '아직 등록된 얼굴이 없어요. 이름과 사진을 넣어 첫 얼굴을 등록해 보세요.';
    el.personList.appendChild(p);
    return;
  }
  for (const person of state.persons) {
    const item = document.createElement('div'); item.className = 'person-item';

    const cover = document.createElement('img');
    cover.className = 'person-cover';
    cover.alt = person.name;
    if (person.photos && person.photos[0] && person.photos[0].thumb) cover.src = person.photos[0].thumb;

    const info = document.createElement('div'); info.className = 'person-info';
    const nameEl = document.createElement('div'); nameEl.className = 'person-name'; nameEl.textContent = person.name;
    const meta = document.createElement('div'); meta.className = 'person-meta';
    meta.textContent = `사진 ${(person.photos || []).length}장 · 등록 ${fmtDay(person.createdAt)}`;
    info.append(nameEl, meta);

    const strip = document.createElement('div'); strip.className = 'person-thumbs';
    for (const ph of (person.photos || []).slice(0, 5)) {
      if (!ph.thumb) continue;
      const t = document.createElement('img'); t.className = 'person-thumb'; t.src = ph.thumb; t.alt = '';
      strip.appendChild(t);
    }
    if (strip.childNodes.length) info.appendChild(strip);

    const del = document.createElement('button');
    del.type = 'button'; del.className = 'person-del'; del.textContent = '🗑 삭제';
    let armed = false, timer = 0;
    del.addEventListener('click', async () => {
      if (!armed) {
        armed = true; del.classList.add('armed'); del.textContent = '삭제 확인';
        timer = setTimeout(() => { armed = false; del.classList.remove('armed'); del.textContent = '🗑 삭제'; }, 3000);
        return;
      }
      clearTimeout(timer); armed = false;
      await removePerson(person.id, person.name);
    });

    item.append(cover, info, del);
    el.personList.appendChild(item);
  }
}

function openPersons() {
  state.panel = 'persons';
  el.personsScreen.classList.remove('hidden');
  el.personsScreen.setAttribute('aria-hidden', 'false');
  renderReg(); renderPersons();
}

function closePersons() {
  if (state.panel === 'capture' || captureOpen) closeCapture(true);
  el.personsScreen.classList.add('hidden');
  el.personsScreen.setAttribute('aria-hidden', 'true');
  if (state.panel === 'persons') state.panel = null;
  if (state.mode === 'none') showStart();
  if (state.mode === 'photo') rematchPhoto();
}

// ───────────────────────── 카메라 촬영(등록용) ─────────────────────────
let capStream = null;
let capFacing = 'user';
let capMirror = true;
let capBusy = false;
let capNextAt = 0;
let capBoxes = [];

async function startCaptureStream() {
  stopCaptureStream();
  try {
    capStream = await openCameraStream(capFacing);
  } catch (e) {
    capStream = null;
    toast(cameraErrText(e), 2800);
    return;
  }
  capMirror = resolveMirror(capStream, capFacing);
  el.captureVideo.classList.toggle('mirror', capMirror);
  el.captureVideo.srcObject = capStream;
  try { await el.captureVideo.play(); } catch (e) { /* noop */ }
  capNextAt = 0; capBoxes = [];
  capOverlay.clear();
}

function stopCaptureStream() {
  if (capStream) { try { capStream.getTracks().forEach((t) => t.stop()); } catch (e) { /* noop */ } capStream = null; }
  try { el.captureVideo.srcObject = null; } catch (e) { /* noop */ }
  capBoxes = [];
  try { capOverlay.clear(); } catch (e) { /* noop */ }
}

async function openCapture() {
  if (reg.photos.length >= 5) { toast('사진은 최대 5장까지 등록할 수 있어요.', 2200); return; }
  state.panel = 'capture';
  captureOpen = true;
  el.captureScreen.classList.remove('hidden');
  el.captureScreen.setAttribute('aria-hidden', 'false');
  el.captureHint.textContent = '얼굴을 화면 가운데에 맞추고 「촬영」을 누르세요 (최대 5장)';
  renderCaptureThumbs();
  updateRegButtons();
  await startCaptureStream();
  ensureModels(true);
}

function closeCapture(silent = false) {
  stopCaptureStream();
  captureOpen = false;
  el.captureScreen.classList.add('hidden');
  el.captureScreen.setAttribute('aria-hidden', 'true');
  state.panel = 'persons';
  renderReg();
  if (!silent) renderPersons();
}

function captureTick(now) {
  capOverlay.syncSize();
  if (capBusy || !engine.ready || now < capNextAt) return;
  if (!el.captureVideo.videoWidth) return;
  capNextAt = now + 450;
  capBusy = true;
  engine.detectBoxes(el.captureVideo).then((boxes) => {
    capBoxes = boxes;
    if (state.panel === 'capture' && el.captureVideo.videoWidth) {
      const guide = capBoxes.map((b) => ({ box: b.box, known: true, label: '얼굴 감지', color: COLOR_GUIDE }));
      capOverlay.draw(guide, el.captureVideo.videoWidth, el.captureVideo.videoHeight, { fit: 'cover', mirror: capMirror });
    }
  }).catch(() => { /* noop */ }).finally(() => { capBusy = false; });
}

async function captureShoot() {
  if (capBusy || regBusy) return;
  if (reg.photos.length >= 5) { toast('사진은 이미 5장이에요. 닫고 저장을 눌러 주세요.', 2200); return; }
  const v = el.captureVideo;
  if (!v.videoWidth) return;
  const ok = await ensureModels(true);
  if (!ok) return;
  capBusy = true; updateRegButtons();
  try {
    const full = document.createElement('canvas');
    full.width = v.videoWidth; full.height = v.videoHeight;
    full.getContext('2d').drawImage(v, 0, 0);
    const src = imgToCanvas(full, 960);
    const res = await engine.detect(src);
    if (!res.length) {
      toast('얼굴을 찾지 못했어요. 얼굴이 잘 보이게 다시 찍어 주세요.', 2600);
      el.captureHint.textContent = '얼굴을 찾지 못했어요 — 얼굴을 화면 가운데에 맞춰 다시 찍어 주세요';
      return;
    }
    const best = largestFace(res);
    reg.photos.push({ id: newId('ph'), descriptor: best.descriptor, thumb: makeFaceThumb(src, best.box), createdAt: Date.now(), source: 'capture' });
    renderReg();
    el.captureHint.textContent = `${reg.photos.length}/5장 촬영 완료 — 다른 각도로 더 찍거나 「← 등록으로」를 눌러 저장하세요`;
    if (reg.photos.length >= 5) toast('5장 모두 채웠어요. 이제 닫고 「등록 저장」을 누르세요.', 2400);
  } catch (e) {
    console.warn('[FACE] capture shoot failed', e);
    toast('촬영 처리 중 문제가 생겼어요.', 2400);
  } finally {
    capBusy = false; updateRegButtons();
  }
}

// ───────────────────────── 감지 기록 패널 ─────────────────────────
async function openLogs() {
  state.panel = 'logs';
  el.logScreen.classList.remove('hidden');
  el.logScreen.setAttribute('aria-hidden', 'false');
  try { state.logs = await listLogs(); } catch (e) { console.warn(e); }
  updateLogBadge();
  renderLogs();
}

function closeLogs() {
  el.logScreen.classList.add('hidden');
  el.logScreen.setAttribute('aria-hidden', 'true');
  if (state.panel === 'logs') state.panel = null;
  if (state.mode === 'none') showStart();
  if (state.mode === 'photo') rematchPhoto();
}

function sourceLabel(src) {
  if (src === 'remote') return '무선';
  if (src === 'send') return '송신 폰';
  if (src === 'photo') return '사진';
  return '카메라';
}

function renderLogs() {
  el.logList.innerHTML = '';
  if (!state.logs.length) {
    const p = document.createElement('p'); p.className = 'empty';
    p.textContent = '아직 감지 기록이 없어요. 카메라를 켜면 등록·미등록 인물이 새로 감지될 때마다 자동으로 기록됩니다.';
    el.logList.appendChild(p);
    return;
  }
  for (const log of state.logs) {
    const item = document.createElement('div');
    item.className = 'log-item ' + (log.known ? 'known' : 'unknown');

    if (log.snapshot) {
      const img = document.createElement('img');
      img.className = 'log-thumb'; img.src = log.snapshot; img.alt = '감지 스냅샷';
      img.addEventListener('click', () => openShot(log));
      item.appendChild(img);
    } else {
      const no = document.createElement('div'); no.className = 'log-noimg'; no.textContent = '📷 없음';
      item.appendChild(no);
    }

    const info = document.createElement('div'); info.className = 'log-info';
    const line = document.createElement('div'); line.className = 'log-line';
    const tag = document.createElement('span'); tag.className = 'tag ' + (log.known ? 'known' : 'unknown');
    tag.textContent = log.known ? '등록' : '미등록';
    line.appendChild(tag);
    if (log.known) {
      const nm = document.createElement('span'); nm.className = 'log-name'; nm.textContent = log.name || '등록 인물';
      line.appendChild(nm);
    }
    const mt = document.createElement('span'); mt.className = 'log-match';
    if (log.known) mt.textContent = log.pct != null ? `일치 ${log.pct}%` : '일치 —';
    else mt.textContent = log.pct ? `최고 ${log.pct}%` : '일치 —';
    line.appendChild(mt);
    const meta = document.createElement('div'); meta.className = 'log-meta';
    meta.textContent = `${fmtTime(log.ts)} · ${sourceLabel(log.source)}${log.verified ? ' · 생체 확인' : ''}`;
    info.append(line, meta);
    item.appendChild(info);

    if (log.snapshot) {
      const dl = document.createElement('button');
      dl.type = 'button'; dl.className = 'log-dl'; dl.textContent = '⬇'; dl.title = '스냅샷 저장';
      dl.setAttribute('aria-label', '스냅샷 저장');
      dl.addEventListener('click', () => downloadDataUrl(logFileName(log), log.snapshot));
      item.appendChild(dl);
    }
    el.logList.appendChild(item);
  }
}

function logFileName(log) {
  const d = new Date(log.ts || Date.now());
  const p = (n) => String(n).padStart(2, '0');
  const ds = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  const who = log.known ? 'known' : 'unknown';
  return `face-${who}-${ds}.jpg`;
}

let shotUrl = null, shotName = '';
function openShot(log) {
  shotUrl = log.snapshot;
  shotName = logFileName(log);
  el.shotImg.src = shotUrl;
  el.shotTitle.textContent = `${log.known ? '✅ ' + log.name : '⚠️ 미등록'} · ${fmtDateTime(log.ts)}`;
  el.shotModal.hidden = false;
}
function closeShot() { el.shotModal.hidden = true; el.shotImg.removeAttribute('src'); shotUrl = null; shotName = ''; }

// ───────────────────────── 파일 내려받기 ─────────────────────────
function downloadBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) { /* noop */ } }, 4000);
}
function downloadText(name, text, mime = 'application/json') { downloadBlob(name, new Blob([text], { type: mime })); }
function downloadDataUrl(name, dataUrl) {
  const a = document.createElement('a');
  a.href = dataUrl; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
}
function stamp() {
  const d = new Date(); const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
function pad2(n) { return String(n).padStart(2, '0'); }
function fmtTime(ts) {
  const d = new Date(ts); const now = new Date();
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  const hms = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  return sameDay ? hms : `${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${hms}`;
}
function fmtDateTime(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}
function fmtDay(ts) {
  const d = new Date(ts || Date.now());
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
}

// ───────────────────────── 무선 수신 (받는 기기) ─────────────────────────
let receiverActive = false;
const seenRemoteEvtIds = new Set();
let remoteFrameImg = null;
let remoteFrameLoading = false;

function onRemoteFrame(data) {
  if (state.mode !== 'remote' || remoteFrameLoading) return;
  if (!remoteFrameImg) remoteFrameImg = new Image();
  remoteFrameLoading = true;
  remoteFrameImg.onload = () => { remoteFrameLoading = false; };
  remoteFrameImg.onerror = () => { remoteFrameLoading = false; };
  remoteFrameImg.src = data;
}

const receiver = new ReceiverLink({
  onState: onReceiverState,
  onCode: onReceiverCode,
  onStream: onReceiverStream,
  onDets: onRemoteDets,
  onEvt: onRemoteEvt,
  onFrame: onRemoteFrame,
  onLatency: () => {},
  onPause: (paused) => { if (state.mode === 'remote') el.linkBadgeText.textContent = paused ? '⏸ 무선 일시정지' : '📱 무선 연결됨'; },
});

function onReceiverCode(code) {
  try { localStorage.setItem(LS.hostCode, code); } catch (e) { /* noop */ }
  const spans = el.receiveCode.querySelectorAll('span');
  const digits = String(code).split('');
  spans.forEach((s, i) => { s.textContent = digits[i] || '–'; });
  el.receiveUrl.textContent = shortUrlForCode(code);
  drawQR(senderUrlForCode(code));
}

function drawQR(text) {
  const cv = el.qrCanvas;
  const ctx = cv.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, cv.width, cv.height);
  if (typeof window.qrcode !== 'function') {
    el.qrLoading.hidden = false;
    el.qrLoading.textContent = 'QR 생성기를 불러오지 못했어요 — 코드를 직접 입력하세요';
    return;
  }
  try {
    const qr = window.qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    const quiet = 4;
    const total = n + quiet * 2;
    const scale = Math.max(1, Math.floor(cv.width / total));
    const offset = Math.floor((cv.width - scale * total) / 2);
    ctx.fillStyle = '#0a1018';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qr.isDark(r, c)) ctx.fillRect(offset + (c + quiet) * scale, offset + (r + quiet) * scale, scale, scale);
      }
    }
    el.qrLoading.hidden = true;
  } catch (e) {
    el.qrLoading.hidden = false;
    el.qrLoading.textContent = 'QR을 만들지 못했어요';
  }
}

function showReceiveScreen() {
  state.panel = 'receive';
  el.receiveScreen.classList.remove('hidden');
  el.receiveScreen.setAttribute('aria-hidden', 'false');
}

function openReceive() {
  hideStart();
  stopSendStream(); stopCamStream(); stopPhoto();
  state.mode = 'none'; state.dets = []; state.photoRaw = null;
  resetPresence(); overlay.clear(); updateStats(0);
  syncModeUI();
  showReceiveScreen();
  el.qrLoading.hidden = false; el.qrLoading.textContent = 'QR 준비 중…';
  if (!receiverActive) {
    receiverActive = true;
    let saved = '';
    try { saved = localStorage.getItem(LS.hostCode) || ''; } catch (e) { /* noop */ }
    receiver.start({ newCode: !isValidCode(saved), code: isValidCode(saved) ? saved : '' });
  } else {
    updateReceiveStatusFromState();
  }
}

function updateReceiveStatusFromState() {
  const st = receiver.state;
  if (st === 'waiting') setReceiveStatus('waiting', '폰에서 코드를 입력하거나 QR을 찍어 연결하세요.');
  else if (st === 'disconnected' || st === 'timeout') setReceiveStatus('warn', '연결이 끊어졌어요 — 같은 코드로 다시 연결을 기다리는 중이에요.');
  else if (st === 'error') setReceiveStatus('error', '연결 중 문제가 생겼어요. 「새 코드」로 다시 시도해 주세요.');
  else if (st === 'connecting') setReceiveStatus('connecting', '폰과 연결 중…');
  else setReceiveStatus('connecting', '연결 중계 서버에 접속하는 중…');
}

function closeReceiver(resetPanel = true) {
  if (receiverActive) {
    receiverActive = false;
    try { receiver.stop(); } catch (e) { /* noop */ }
  }
  el.receiveScreen.classList.add('hidden');
  el.receiveScreen.setAttribute('aria-hidden', 'true');
  if (resetPanel && state.panel === 'receive') state.panel = null;
}

function onReceiverState(st, detail, message) {
  if (st === 'opening') setReceiveStatus('connecting', '연결 중계 서버에 접속하는 중…');
  else if (st === 'reconnecting') setReceiveStatus('connecting', '중계 서버에 다시 접속하는 중…');
  else if (st === 'waiting') {
    setReceiveStatus('waiting', '폰에서 코드를 입력하거나 QR을 찍어 연결하세요.');
    if (receiverActive && state.mode !== 'remote') showReceiveScreen();
  } else if (st === 'connecting') setReceiveStatus('connecting', '폰과 연결 중…');
  else if (st === 'connected') { /* stream handler switches view */ }
  else if (st === 'disconnected' || st === 'timeout') {
    setReceiveStatus('warn', st === 'timeout' ? '연결 시간이 초과됐어요 — 폰에서 다시 연결해 주세요.' : '연결이 끊어졌어요 — 같은 코드로 다시 연결을 기다리는 중이에요.');
    endRemoteView();
    if (receiverActive) showReceiveScreen();
  } else if (st === 'error') {
    setReceiveStatus('error', message || '연결 중 문제가 생겼어요.');
    if (receiverActive) showReceiveScreen();
  }
}

function onReceiverStream(stream) {
  if (!stream) { endRemoteView(); return; }
  startRemoteView(stream);
}

function startRemoteView(stream) {
  el.receiveScreen.classList.add('hidden');
  el.receiveScreen.setAttribute('aria-hidden', 'true');
  state.panel = null;
  stopCamStream(); stopPhoto();
  state.mode = 'remote';
  state.mirror = false;
  state.dets = []; state.photoRaw = null;
  resetPresence(); seenRemoteEvtIds.clear();
  hideStart();
  syncModeUI();
  el.video.loop = false; el.video.muted = true; el.video.playsInline = true;
  el.video.setAttribute('playsinline', '');
  el.video.setAttribute('webkit-playsinline', '');
  el.video.srcObject = stream;
  const kickPlay = () => {
    if (state.mode !== 'remote') return;
    try { el.video.play().catch(() => {}); } catch (e) { /* noop */ }
    overlay.syncSize();
  };
  el.video.onloadedmetadata = kickPlay;
  el.video.oncanplay = kickPlay;
  kickPlay();
  requestAnimationFrame(kickPlay);
  overlay.clear(); updateStats(0);
  requestWake(true, true);
  setBadge('ready', '무선 수신 중');
  nextRunAt = 0;
}

function endRemoteView() {
  if (state.mode !== 'remote') return;
  try { el.video.srcObject = null; } catch (e) { /* noop */ }
  state.mode = 'none';
  state.dets = [];
  overlay.clear();
  updateStats(0);
  setBadge(engine.ready ? 'ready' : '', engine.ready ? 'AI 준비됨' : 'AI 대기');
  syncModeUI();
  if (!receiverActive) showStart();
}

function onRemoteDets(dets, meta) {
  if (state.mode !== 'remote') return;
  state.dets = dets.map((d) => ({
    box: { x: d.x, y: d.y, w: d.w, h: d.h },
    known: !!d.known,
    pending: !!d.pending && !d.known,
    live: !!d.live,
    lv: !!d.lv,
    name: d.name || ((d.known || d.pending) ? '등록 인물' : '미등록'),
    pct: typeof d.pct === 'number' ? d.pct : 0,
    personId: null,
    candidateName: null,
  }));
  fpsCount++;
  const v = el.video;
  if (v.videoWidth && v.readyState >= 2) {
    overlay.draw(state.dets, v.videoWidth, v.videoHeight, { fit: 'cover', mirror: false, video: v });
  } else if (remoteFrameImg && remoteFrameImg.complete && remoteFrameImg.naturalWidth > 0) {
    overlay.draw(state.dets, remoteFrameImg.naturalWidth, remoteFrameImg.naturalHeight, { fit: 'cover', mirror: false, video: remoteFrameImg });
  }
  updateStats(state.dets.length);
  const pend = state.dets.find((d) => d.pending);
  if (pend && !state.dets.some((d) => d.known)) showPendingHud(pend, 'remote-pending');
  else if (hudSticky && hudKey === 'remote-pending') hideFaceHud();
}

function onRemoteEvt(ev) {
  if (state.mode !== 'remote' || !ev || typeof ev !== 'object') return;
  if (ev.id) {
    if (seenRemoteEvtIds.has(ev.id)) return;
    seenRemoteEvtIds.add(ev.id);
    if (seenRemoteEvtIds.size > 100) {
      const first = seenRemoteEvtIds.values().next().value;
      seenRemoteEvtIds.delete(first);
    }
  }
  const d = {
    known: !!ev.known,
    lv: !!ev.lv,
    name: ev.known ? (ev.name || '등록 인물') : '미등록',
    pct: typeof ev.pct === 'number' ? ev.pct : null,
    personId: null,
    candidateName: null,
  };
  showFaceHud(d);
  const now = performance.now();
  const kind = d.known ? 'known' : 'unknown';
  if (audio.enabled && alertCfg[kind]) audio.play(kind, now);
  const snap = captureSnapshot();
  persistLog({
    id: ev.id || newId('log'),
    ts: Number(ev.ts) || Date.now(),
    known: d.known,
    name: d.name,
    personId: null,
    pct: d.pct,
    candidate: null,
    verified: d.known ? !!ev.lv : false,
    source: 'remote',
    snapshot: snap,
  });
}

// ───────────────────────── 무선 송신 (폰 카메라) ─────────────────────────
let sendStream = null;
let sendFacing = 'environment';
let sendMirror = false;
let sendLive = false;
let sendBusy = false;
let sendNextAt = 0;
let sendDets = [];
let sendPaused = false;
let sendConnected = false;
let sendLatency = 0;

const sender = new SenderLink({
  onState: onSenderState,
  onLatency: (ms) => {
    sendLatency = ms;
    if (sendConnected && !sendPaused) el.sendStatusText.textContent = `다른 기기에 연결됨 · 지연 ${ms}ms`;
  },
});

function onSenderState(st, detail, message) {
  if (st === 'opening' || st === 'connecting') {
    el.sendStatus.className = 'send-pill connecting';
    el.sendStatusText.textContent = '다른 기기 연결 중…';
  } else if (st === 'connected') {
    sendConnected = true;
    el.sendStatus.className = 'send-pill connected';
    el.sendStatusText.textContent = `다른 기기에 연결됨${sendLatency ? ` · 지연 ${sendLatency}ms` : ''}`;
    el.sendHint.textContent = '받는 기기에서 얼굴 인식 화면을 확인하세요';
    try { localStorage.setItem(LS.lastTarget, sender.code); } catch (e) { /* noop */ }
  } else if (st === 'ended') {
    finishSendView('상대 기기와 연결이 끊어졌어요. 코드를 확인하고 다시 연결해 주세요.', 'warn');
  } else if (st === 'error') {
    finishSendView(message || '연결하지 못했어요. 다시 시도해 주세요.', 'error');
  }
}

function stopSendStream() {
  try { sender.stop(); } catch (e) { /* noop */ }
  if (sendStream) { try { sendStream.getTracks().forEach((t) => t.stop()); } catch (e) { /* noop */ } sendStream = null; }
  try { el.sendVideo.srcObject = null; } catch (e) { /* noop */ }
  sendLive = false; sendBusy = false; sendDets = [];
  sendPaused = false; sendConnected = false;
  try { sendOverlay.clear(); } catch (e) { /* noop */ }
}

function openSend(prefill = '') {
  hideStart();
  closeReceiver(false);
  stopCamStream(); stopPhoto(); stopSendStream();
  state.mode = 'none'; state.dets = []; state.photoRaw = null;
  resetPresence(); overlay.clear(); updateStats(0);
  syncModeUI();
  state.panel = 'send';
  el.sendScreen.classList.remove('hidden');
  el.sendScreen.setAttribute('aria-hidden', 'false');
  el.sendScreen.classList.remove('live');
  el.sendEntry.hidden = false;
  el.sendLive.hidden = true;
  setSendMsg('');
  let remembered = '';
  try { remembered = localStorage.getItem(LS.lastTarget) || ''; } catch (e) { /* noop */ }
  const code = isValidCode(prefill) ? normalizeCode(prefill) : (isValidCode(remembered) ? remembered : '');
  el.sendCode.value = code;
  el.sendRemember.hidden = !(code && !prefill);
  el.sendRememberCode.textContent = code || '----';
  el.sendConnect.disabled = !isValidCode(code);
}

async function connectSend() {
  const code = normalizeCode(el.sendCode.value);
  if (!isValidCode(code)) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setSendMsg('이 브라우저에서는 카메라를 열 수 없어요. HTTPS 주소인지 확인해 주세요.', 'error');
    return;
  }
  el.sendConnect.disabled = true;
  setSendMsg('카메라 여는 중…', 'info');
  sendFacing = 'environment';
  let stream = null, err = null;
  try { stream = await openCameraStream(sendFacing); } catch (e) { err = e; }
  if (!stream) {
    el.sendConnect.disabled = false;
    setSendMsg(cameraErrText(err), 'error');
    return;
  }
  sendStream = stream;
  sendMirror = resolveMirror(stream, sendFacing);
  el.sendEntry.hidden = true; el.sendLive.hidden = false;
  el.sendScreen.classList.add('live');
  el.sendVideo.classList.toggle('mirror', sendMirror);
  el.sendVideo.muted = true; el.sendVideo.playsInline = true;
  el.sendVideo.srcObject = stream;
  try { await el.sendVideo.play(); } catch (e) { /* noop */ }
  sendLive = true; sendBusy = false; sendNextAt = 0; sendDets = [];
  sendPaused = false; sendConnected = false; sendLatency = 0;
  el.sendCodeMini.textContent = code;
  el.sendPause.classList.remove('paused');
  el.sendPause.innerHTML = '⏸ <span>일시정지</span>';
  el.sendStatus.className = 'send-pill connecting';
  el.sendStatusText.textContent = '다른 기기 연결 중…';
  el.sendHint.textContent = '받는 기기에서 얼굴 인식 화면을 확인하세요';
  state.mode = 'send'; state.panel = 'send';
  syncModeUI();
  requestWake(true, true);
  ensureModels(true);
  resetPresence();
  sender.start(code, stream);
  if (!state.persons.length) toast('🪪 이 폰에 등록된 얼굴이 없어요 — 받는 기기에는 모두 「미등록」으로 표시됩니다.', 3200);
}

function finishSendView(msg = '', cls = 'info') {
  stopSendStream();
  el.sendScreen.classList.remove('live');
  el.sendEntry.hidden = false;
  el.sendLive.hidden = true;
  state.mode = 'none'; state.panel = 'send';
  syncModeUI();
  el.sendConnect.disabled = !isValidCode(el.sendCode.value);
  setSendMsg(msg, cls);
  requestWake(false);
}

let _frameCanvas = null, _frameCtx = null, _lastFrameSentAt = 0;
function pumpRemoteFrame(now) {
  if (!sendConnected || sendPaused || now - _lastFrameSentAt < 120) return;
  const v = el.sendVideo;
  if (!v.videoWidth || v.readyState < 2) return;
  _lastFrameSentAt = now;
  const maxSide = 480;
  const scale = Math.min(1, maxSide / Math.max(v.videoWidth, v.videoHeight));
  const w = Math.max(2, Math.round(v.videoWidth * scale));
  const h = Math.max(2, Math.round(v.videoHeight * scale));
  if (!_frameCanvas) { _frameCanvas = document.createElement('canvas'); _frameCtx = _frameCanvas.getContext('2d'); }
  if (_frameCanvas.width !== w || _frameCanvas.height !== h) { _frameCanvas.width = w; _frameCanvas.height = h; }
  _frameCtx.drawImage(v, 0, 0, w, h);
  try { sender.sendFrame(_frameCanvas.toDataURL('image/jpeg', 0.55), w, h); } catch (e) { /* noop */ }
}

function sendTick(now) {
  if (!sendLive) return;
  pumpRemoteFrame(now);
  if (sendBusy || !engine.ready || now < sendNextAt) return;
  if (!el.sendVideo.videoWidth) return;
  sendBusy = true;
  engine.detect(el.sendVideo).then((raw) => {
    if (!sendLive) return;
    const now = performance.now();
    const out = raw.map((d) => decorate(d, { source: el.sendVideo, now }));
    sendDets = out;
    fpsCount++;
    sendOverlay.draw(out, el.sendVideo.videoWidth, el.sendVideo.videoHeight, { fit: 'cover', mirror: sendMirror });
    sender.sendDets(out.map((d) => ({
      x: +d.box.x.toFixed(4), y: +d.box.y.toFixed(4), w: +d.box.w.toFixed(4), h: +d.box.h.toFixed(4),
      known: d.known, pending: !!d.pending, live: !!d.live, lv: !!d.lv, name: d.name, pct: d.pct,
    })));
    if (sendConnected) el.sendHint.textContent = out.length ? `인식 중 · 얼굴 ${out.length}개` : '받는 기기에서 얼굴 인식 화면을 확인하세요';
    processEvents(out, now, { kind: 'send' });
  }).catch((e) => {
    console.warn('[FACE] send detect error', e);
  }).finally(() => {
    sendBusy = false;
    sendNextAt = performance.now() + (engine.isMobile ? 160 : 40);
  });
}

async function switchSendCamera() {
  if (!sendLive) return;
  const next = sendFacing === 'environment' ? 'user' : 'environment';
  let ns = null;
  try { ns = await openCameraStream(next); } catch (e) { toast('카메라를 전환하지 못했어요.', 2200); return; }
  const old = sendStream;
  sendStream = ns;
  sendFacing = next;
  sendMirror = resolveMirror(ns, next);
  sender.localStream = ns;
  el.sendVideo.classList.toggle('mirror', sendMirror);
  el.sendVideo.srcObject = ns;
  try { await el.sendVideo.play(); } catch (e) { /* noop */ }
  const track = ns.getVideoTracks()[0];
  if (track) sender.replaceVideoTrack(track);
  if (old) { try { old.getTracks().forEach((t) => t.stop()); } catch (e) { /* noop */ } }
  sendNextAt = 0; sendBusy = false; sendDets = []; sendOverlay.clear();
}

// ───────────────────────── 오버레이 다시 그리기 ─────────────────────────
function redrawOverlay() {
  if (state.mode === 'camera' && el.video.videoWidth) {
    overlay.draw(state.dets, el.video.videoWidth, el.video.videoHeight, { fit: 'cover', mirror: state.mirror });
  } else if (state.mode === 'photo' && el.photoImg.naturalWidth) {
    overlay.draw(state.dets, el.photoImg.naturalWidth, el.photoImg.naturalHeight, { fit: 'contain', mirror: false });
  } else if (state.mode === 'remote' && el.video.videoWidth) {
    overlay.draw(state.dets, el.video.videoWidth, el.video.videoHeight, { fit: 'cover', mirror: false });
  } else if (state.mode === 'send' && el.sendVideo.videoWidth) {
    sendOverlay.draw(sendDets, el.sendVideo.videoWidth, el.sendVideo.videoHeight, { fit: 'cover', mirror: sendMirror });
  }
}

// ───────────────────────── 전체화면 · Wake Lock ─────────────────────────
async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) await el.app.requestFullscreen({ navigationUI: 'hide' });
    else await document.exitFullscreen();
  } catch (e) {
    try { await el.app.requestFullscreen(); } catch (e2) { toast('전체화면을 전환할 수 없어요.'); }
  }
}
document.addEventListener('fullscreenchange', () => {
  el.btnFull.classList.toggle('on', !!document.fullscreenElement);
  setTimeout(redrawOverlay, 120);
});

let wakeSentinel = null;
async function requestWake(on, silent = false) {
  if (on) {
    state.wakeWanted = true;
    if (!('wakeLock' in navigator)) {
      el.btnWake.classList.remove('on');
      if (!silent) toast('이 브라우저는 화면 꺼짐 방지(Wake Lock)를 지원하지 않아요.');
      return;
    }
    if (wakeSentinel) return;
    try {
      wakeSentinel = await navigator.wakeLock.request('screen');
      el.btnWake.classList.add('on');
      wakeSentinel.addEventListener('release', () => {
        wakeSentinel = null;
        el.btnWake.classList.remove('on');
      });
    } catch (e) {
      el.btnWake.classList.remove('on');
      if (!silent) toast('화면 꺼짐 방지를 켤 수 없어요: ' + (e.message || e.name));
    }
  } else {
    state.wakeWanted = false;
    if (wakeSentinel) { try { await wakeSentinel.release(); } catch (e) { /* noop */ } wakeSentinel = null; }
    el.btnWake.classList.remove('on');
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.wakeWanted && !wakeSentinel && state.mode !== 'none') {
    requestWake(true, true);
  }
  if (document.visibilityState === 'visible' && audio.enabled && audio.ctx && audio.ctx.state !== 'running') {
    audio.unlock({ confirm: false });
  }
});

// ───────────────────────── 패널 단축키/닫기 ─────────────────────────
function closeTopPanel() {
  if (!el.shotModal.hidden) { closeShot(); return; }
  if (state.panel === 'capture') { closeCapture(false); return; }
  if (state.panel === 'persons') { closePersons(); return; }
  if (state.panel === 'logs') { closeLogs(); return; }
  if (state.panel === 'receive') { el.receiveBack.click(); return; }
  if (state.panel === 'send') { if (sendLive) el.sendStop.click(); else el.sendBack.click(); }
}

// ───────────────────────── 이벤트 바인딩 ─────────────────────────
function bindEvents() {
  // 시작 화면
  el.startCamera.addEventListener('click', startCamera);
  el.startPhoto.addEventListener('click', () => el.photoInput.click());
  el.startPersons.addEventListener('click', openPersons);
  el.startReceive.addEventListener('click', openReceive);
  el.startSend.addEventListener('click', () => openSend());
  el.photoInput.addEventListener('change', () => {
    const f = el.photoInput.files && el.photoInput.files[0];
    el.photoInput.value = '';
    if (f) startPhoto(f);
  });

  // 상태바
  el.btnFull.addEventListener('click', toggleFullscreen);
  el.btnWake.addEventListener('click', () => requestWake(!state.wakeWanted));

  // 기준선 · 생체 확인
  el.threshRange.addEventListener('input', () => setThreshold(el.threshRange.value, { save: true }));
  el.btnLiveness.addEventListener('click', toggleLiveness);

  // 알림음
  el.btnAlarm.addEventListener('click', async () => {
    await audio.toggleByUser();
    alertCfg.enabled = audio.enabled;
    saveAlerts(); syncAlarmUI();
  });
  el.chipUnknown.addEventListener('click', () => {
    alertCfg.unknown = !alertCfg.unknown;
    if (audio.enabled && !audio.unlocked) audio.unlock({ confirm: true });
    saveAlerts(); syncAlarmUI();
  });
  el.chipKnown.addEventListener('click', () => {
    alertCfg.known = !alertCfg.known;
    if (audio.enabled && !audio.unlocked) audio.unlock({ confirm: true });
    saveAlerts(); syncAlarmUI();
  });

  // 하단 소스 · 명단 · 기록 · 연결 끊기 · 중지
  document.querySelectorAll('[data-source]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = btn.dataset.source;
      if (s === 'camera') startCamera();
      else if (s === 'photo') el.photoInput.click();
    });
  });
  el.btnSwitchCam.addEventListener('click', switchCamera);
  el.btnPersons.addEventListener('click', openPersons);
  el.btnLogs.addEventListener('click', openLogs);
  el.btnStop.addEventListener('click', stopAllAndHome);
  el.btnHangup.addEventListener('click', () => {
    try { receiver.disconnect(); } catch (e) { /* noop */ }
  });

  // 명단 패널
  el.personsBack.addEventListener('click', closePersons);
  el.regName.addEventListener('input', () => { reg.name = el.regName.value; updateRegButtons(); });
  el.regName.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !el.regSave.disabled) savePerson(); });
  el.regPickFiles.addEventListener('click', () => { if (!regBusy && reg.photos.length < 5) el.regFilesInput.click(); });
  el.regFilesInput.addEventListener('change', () => {
    const files = Array.from(el.regFilesInput.files || []);
    el.regFilesInput.value = '';
    addFilesToReg(files);
  });
  el.regCapture.addEventListener('click', openCapture);
  el.regSave.addEventListener('click', savePerson);
  el.regPhotos.addEventListener('dragover', (e) => e.preventDefault());
  el.regPhotos.addEventListener('drop', (e) => {
    e.preventDefault();
    if (e.dataTransfer && e.dataTransfer.files) addFilesToReg(e.dataTransfer.files);
  });

  el.btnExport.addEventListener('click', async () => {
    try {
      const data = await exportDb();
      if (!data.persons.length) { toast('내보낼 등록 얼굴이 없어요.', 2200); return; }
      downloadText(`sajang-face-backup-${stamp()}.json`, JSON.stringify(data), 'application/json');
      toast(`📤 ${data.persons.length}명 얼굴 백업 파일을 저장했어요.`, 2600);
    } catch (e) { toast('내보내기에 실패했어요: ' + (e.message || ''), 2600); }
  });
  el.btnImport.addEventListener('click', () => el.importInput.click());
  el.importInput.addEventListener('change', async () => {
    const f = el.importInput.files && el.importInput.files[0];
    el.importInput.value = '';
    if (!f) return;
    try {
      const text = await f.text();
      const r = await importDb(text);
      state.persons = await listPersons();
      updatePersonCount(); renderPersons();
      renderReg();
      toast(`📥 가져오기 완료 — 추가 ${r.added}명${r.updated ? ` · 갱신 ${r.updated}명` : ''}${r.skipped ? ` · 건너뜀 ${r.skipped}` : ''}`, 3200);
      if (state.mode === 'photo') rematchPhoto();
    } catch (e) {
      toast('가져오지 못했어요: ' + (e.message || '형식 오류'), 3200);
    }
  });

  // 촬영 오버레이
  el.captureBack.addEventListener('click', () => closeCapture(false));
  el.captureSwitch.addEventListener('click', async () => {
    capFacing = capFacing === 'user' ? 'environment' : 'user';
    await startCaptureStream();
  });
  el.captureShoot.addEventListener('click', captureShoot);

  // 기록 패널
  el.logBack.addEventListener('click', closeLogs);
  el.logExportJson.addEventListener('click', () => {
    if (!state.logs.length) { toast('저장할 기록이 없어요.', 2000); return; }
    const data = { app: 'sajang-face-logs', version: 1, exportedAt: new Date().toISOString(), logs: state.logs };
    downloadText(`sajang-face-logs-${stamp()}.json`, JSON.stringify(data), 'application/json');
    toast(`📄 기록 ${state.logs.length}건을 JSON으로 저장했어요.`, 2400);
  });
  el.logExportTxt.addEventListener('click', () => {
    if (!state.logs.length) { toast('저장할 기록이 없어요.', 2000); return; }
    const lines = [`[Face View 감지 기록] ${fmtDateTime(Date.now())} · 총 ${state.logs.length}건`, ''];
    for (const l of state.logs) {
      const match = l.pct != null ? (l.known ? `일치 ${l.pct}%` : `최고 ${l.pct}%`) : '일치 —';
      lines.push(`[${fmtDateTime(l.ts)}] ${l.known ? '등록' : '미등록'}${l.known ? ' ' + l.name : ''} · ${match}${l.verified ? ' · 생체확인' : ''} · ${sourceLabel(l.source)}`);
    }
    downloadText(`sajang-face-logs-${stamp()}.txt`, lines.join('\n'), 'text/plain');
    toast(`📝 기록 ${state.logs.length}건을 텍스트로 저장했어요.`, 2400);
  });
  let logClearArmed = false, logClearTimer = 0;
  el.logClear.addEventListener('click', async () => {
    if (!logClearArmed) {
      logClearArmed = true; el.logClear.classList.add('armed'); el.logClear.textContent = '정말 비울까요? 한 번 더';
      logClearTimer = setTimeout(() => { logClearArmed = false; el.logClear.classList.remove('armed'); el.logClear.textContent = '🗑 기록 비우기'; }, 3000);
      return;
    }
    clearTimeout(logClearTimer); logClearArmed = false;
    el.logClear.classList.remove('armed'); el.logClear.textContent = '🗑 기록 비우기';
    try { await clearLogs(); } catch (e) { /* noop */ }
    state.logs = [];
    updateLogBadge(); renderLogs();
    toast('기록을 비웠어요.', 1800);
  });

  // 스냅샷 모달
  el.shotClose.addEventListener('click', closeShot);
  el.shotOk.addEventListener('click', closeShot);
  el.shotModal.addEventListener('click', (e) => { if (e.target === el.shotModal) closeShot(); });
  el.shotDl.addEventListener('click', () => { if (shotUrl) downloadDataUrl(shotName || `face-shot-${stamp()}.jpg`, shotUrl); });

  // 수신 화면
  el.receiveBack.addEventListener('click', () => {
    closeReceiver(true);
    state.panel = null;
    if (state.mode === 'none') showStart();
  });
  el.receiveNew.addEventListener('click', () => {
    if (!receiverActive) return;
    receiver.start({ newCode: true });
  });
  el.receiveCopy.addEventListener('click', async () => {
    const code = receiver.code;
    if (!isValidCode(code)) return;
    const url = senderUrlForCode(code);
    try { await navigator.clipboard.writeText(url); toast('주소를 복사했어요.', 1800); }
    catch (e) { toast('복사하지 못했어요 — 주소를 길게 눌러 복사해 주세요.', 2400); }
  });

  // 송신 화면
  el.sendCode.addEventListener('input', () => {
    const v = el.sendCode.value.replace(/\D/g, '').slice(0, 4);
    if (v !== el.sendCode.value) el.sendCode.value = v;
    el.sendConnect.disabled = !isValidCode(v);
    setSendMsg('');
  });
  el.sendCode.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !el.sendConnect.disabled) connectSend(); });
  el.sendConnect.addEventListener('click', connectSend);
  el.sendBack.addEventListener('click', () => {
    stopSendStream();
    el.sendScreen.classList.add('hidden');
    el.sendScreen.setAttribute('aria-hidden', 'true');
    el.sendScreen.classList.remove('live');
    state.panel = null; state.mode = 'none';
    syncModeUI(); showStart(); requestWake(false);
  });
  el.sendStop.addEventListener('click', () => {
    try { sender.hangup('phone-hangup'); } catch (e) { /* noop */ }
    stopSendStream();
    el.sendScreen.classList.add('hidden');
    el.sendScreen.setAttribute('aria-hidden', 'true');
    el.sendScreen.classList.remove('live');
    el.sendEntry.hidden = false; el.sendLive.hidden = true;
    state.panel = null; state.mode = 'none';
    syncModeUI(); showStart(); requestWake(false);
  });
  el.sendPause.addEventListener('click', () => {
    if (!sendLive) return;
    sendPaused = !sendPaused;
    sender.setPaused(sendPaused);
    el.sendPause.classList.toggle('paused', sendPaused);
    el.sendPause.innerHTML = sendPaused ? '▶ <span>재개</span>' : '⏸ <span>일시정지</span>';
    if (sendConnected) {
      el.sendStatus.className = 'send-pill ' + (sendPaused ? 'paused' : 'connected');
      el.sendStatusText.textContent = sendPaused ? '전송 일시정지' : `다른 기기에 연결됨${sendLatency ? ` · 지연 ${sendLatency}ms` : ''}`;
    }
  });
  el.sendSwitch.addEventListener('click', switchSendCamera);

  // 첫 사용자 상호작용에서 알림음 잠금 해제 (버튼 자체 클릭은 각 핸들러가 처리)
  window.addEventListener('pointerdown', (e) => {
    const t = e.target;
    if (t && t.closest && t.closest('#btnAlarm, #chipUnknown, #chipKnown')) return;
    unlockAlarmFromGesture();
  }, { capture: true, passive: true });
  window.addEventListener('keydown', (e) => {
    if (!e.isTrusted) return;
    if (e.key === 'a' || e.key === 'A') return;
    unlockAlarmFromGesture();
  }, { capture: true });

  // 단축키: F 전체화면 · Esc 닫기
  window.addEventListener('keydown', (e) => {
    if (!e.isTrusted) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'f' || e.key === 'F') { toggleFullscreen(); }
    else if (e.key === 'Escape') closeTopPanel();
  });

  // 창 크기 변경 시 오버레이 다시 그리기
  window.addEventListener('resize', () => setTimeout(redrawOverlay, 80));
  window.addEventListener('orientationchange', () => setTimeout(redrawOverlay, 220));

  // 패널이 열려 있으면 토스트를 화면 위쪽으로 올려 버튼을 가리지 않게
  const panelEls = [el.personsScreen, el.captureScreen, el.logScreen, el.receiveScreen, el.sendScreen];
  const panelObs = new MutationObserver(() => {
    const sendPanelOpen = !el.sendScreen.classList.contains('hidden') && !el.sendScreen.classList.contains('live');
    const open = [el.personsScreen, el.captureScreen, el.logScreen, el.receiveScreen].some((p) => !p.classList.contains('hidden')) || sendPanelOpen;
    el.app.classList.toggle('panel-open', open);
  });
  panelEls.forEach((p) => panelObs.observe(p, { attributes: true, attributeFilter: ['class'] }));
}

// ───────────────────────── 초기화 ─────────────────────────
function applySettingsToUI() {
  el.threshRange.value = String(state.threshold);
  el.threshVal.textContent = `${state.threshold}%`;
}

async function init() {
  bindEvents();
  applySettingsToUI();
  try { state.persons = await listPersons(); } catch (e) { console.warn('[FACE] persons load failed', e); }
  try { state.logs = await listLogs(); } catch (e) { console.warn('[FACE] logs load failed', e); }
  updatePersonCount();
  updateLogBadge();
  showStart();
  syncModeUI();
  syncAlarmUI();
  syncLivenessUI();
  requestAnimationFrame(tick);
  ensureModels(true);

  const registerSW = () => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!window.__swReloading) {
          window.__swReloading = true;
          location.reload();
        }
      });
      navigator.serviceWorker.register('./sw.js?v=9')
        .then((reg) => reg.update().catch(() => {}))
        .catch((e) => console.warn('[FACE] SW 등록 실패', e));
    }
  };
  if (document.readyState === 'complete') registerSW();
  else window.addEventListener('load', registerSW);

  // QR 스캔으로 열린 경우: ?send=3842 → 폰 송신 화면에 코드가 채워진 채로 열기
  const urlCode = parseSendCodeFromUrl();
  if (urlCode) openSend(urlCode);

  console.log('[FACE] ready · persons', state.persons.length, '· logs', state.logs.length, '· inputSize', engine.inputSize, '· mobile', engine.isMobile);
}

// 읽기 전용 상태 (디버깅·검증용 · 얼굴 데이터는 이미 이 기기 안에만 있음)
window.__faceView = {
  getState: () => ({
    mode: state.mode,
    panel: state.panel,
    threshold: state.threshold,
    livenessOn: state.livenessOn,
    facing: state.facing,
    mirror: state.mirror,
    engineReady: engine.ready,
    inputSize: engine.inputSize,
    isMobile: engine.isMobile,
    persons: state.persons.map((p) => ({ id: p.id, name: p.name, photos: (p.photos || []).length })),
    dets: state.dets.map((d) => ({ known: d.known, pending: !!d.pending, live: !!d.live, lv: !!d.lv, name: d.name, pct: d.pct, box: d.box })),
    logs: state.logs.map((l) => ({ id: l.id, ts: l.ts, known: l.known, name: l.name, pct: l.pct, verified: !!l.verified, source: l.source, hasSnap: !!l.snapshot })),
    livenessSessions: [...liveness.sessions.entries()].map(([key, s]) => ({
      key, passed: s.passed, blinkCount: s.blinkCount, headCount: s.headCount, frames: s.frames,
      eyeDark: s.eyeDark, ear: s.ear, yaw: s.yaw, pitch: s.pitch, closedFrames: s.closedFrames,
      baseYaw: s.baseYaw, basePitch: s.basePitch,
    })),
    hud: { hidden: el.faceHud.hidden, cls: el.faceHud.className, main: el.faceHudMain.textContent, sub: el.faceHudSub.textContent },
    audio: audio.getState(),
    senderState: sender.state,
    receiverState: receiver.state,
  }),
  getLastLogSnapshot: () => (state.logs[0] && state.logs[0].snapshot) || null,
};

init();
