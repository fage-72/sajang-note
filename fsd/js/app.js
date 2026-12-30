// FSD View — 메인 컨트롤러
//  입력 소스: 후방 카메라 / 영상 파일(드래그·선택) / 가상 데모
//  화면 전환: 3D 화면 ↔ 실제 영상(인식 박스) ↔ 분할(PIP)
import { Scene3D } from './scene3d.js';
import { Tracker } from './tracker.js';
import { Overlay } from './overlay.js';
import { Detector } from './detector.js';
import { DemoDrive } from './demo.js';
import { CLASSES, DIST_OFFSET, getDistanceOffset, setDistanceOffset, MODES, DEFAULT_MODE, getMode, setMode, getModeInfo, isLabelInMode } from './config.js';
import { UniqueCounter, COUNT_RULES } from './count.js';
import { Recorder, supportsRecorder, supportsFolder, formatClock, formatStamp } from './recorder.js';
import { TripMeter, formatDistance } from './geotrip.js';
import { ProximityAlarm, ALARM_LIMITS } from './audio.js';
import {
  ReceiverLink, SenderLink, isValidCode, parseSendCodeFromUrl, senderUrlForCode, hasPeerJS, normalizeCode,
} from './link.js';

const $ = (id) => document.getElementById(id);
const el = {
  app: $('app'), scene: $('scene'), stage: $('cameraStage'), video: $('video'),
  cameraCanvas: $('cameraCanvas'), demoCanvas: $('demoCanvas'), overlay: $('overlay'), pipTagText: $('pipTagText'),
  statFps: $('statFps'), statVehicles: $('statVehicles'), statPersons: $('statPersons'), statNearest: $('statNearest'),
  aiBadge: $('aiBadge'), aiBadgeText: $('aiBadgeText'), linkBadge: $('linkBadge'), linkBadgeText: $('linkBadgeText'),
  btnWake: $('btnWake'), btnFull: $('btnFull'), btnView: $('btnView'), btnViewIcon: $('btnViewIcon'), btnViewLabel: $('btnViewLabel'), btnViewNext: $('btnViewNext'),
  btnHangup: $('btnHangup'), btnPlay: $('btnPlay'), btnPick: $('btnPick'),
  startScreen: $('startScreen'), startCamera: $('startCamera'), startDemo: $('startDemo'), startFile: $('startFile'),
  startReceive: $('startReceive'), startSend: $('startSend'),
  receiveScreen: $('receiveScreen'), receiveBack: $('receiveBack'), qrCanvas: $('qrCanvas'), qrLoading: $('qrLoading'),
  receiveCode: $('receiveCode'), receiveUrl: $('receiveUrl'), receiveCopy: $('receiveCopy'),
  receiveStatus: $('receiveStatus'), receiveStatusText: $('receiveStatusText'), receiveNew: $('receiveNew'),
  sendScreen: $('sendScreen'), sendBack: $('sendBack'), sendEntry: $('sendEntry'), sendCode: $('sendCode'),
  sendConnect: $('sendConnect'), sendMsg: $('sendMsg'), sendLive: $('sendLive'), sendVideo: $('sendVideo'), sendCanvas: $('sendCanvas'),
  sendStatus: $('sendStatus'), sendStatusText: $('sendStatusText'), sendCodeMini: $('sendCodeMini'),
  sendHint: $('sendHint'), sendPause: $('sendPause'), sendStop: $('sendStop'),
  fileInput: $('fileInput'), toast: $('toast'),
  proxHud: $('proxHud'), proxHudMain: $('proxHudMain'), proxHudSub: $('proxHudSub'),
  btnAlarm: $('btnAlarm'), btnAlarmIcon: $('btnAlarmIcon'), btnAlarmLabel: $('btnAlarmLabel'),
  distChips: [...document.querySelectorAll('.dist-chip[data-dist]')],
  chips: [...document.querySelectorAll('.chip[data-source]')],
  recBar: $('recBar'), btnRec: $('btnRec'), btnRecIcon: $('btnRecIcon'), btnRecLabel: $('btnRecLabel'),
  recTargetChips: [...document.querySelectorAll('.rec-chip[data-rectarget]')], recPart: $('recPart'),
  btnFolder: $('btnFolder'), btnFolderLabel: $('btnFolderLabel'),
  recHud: $('recHud'), recHudTime: $('recHudTime'), recHudCounts: $('recHudCounts'),
  recHudPart: $('recHudPart'), recHudStore: $('recHudStore'),
  recModal: $('recModal'), recResDuration: $('recResDuration'), recResTarget: $('recResTarget'), recResMode: $('recResMode'), recResDist: $('recResDist'),
  recResFiles: $('recResFiles'), recResSave: $('recResSave'), recResCounts: $('recResCounts'),
  recResBreak: $('recResBreak'), recSaveJson: $('recSaveJson'), recSaveTxt: $('recSaveTxt'),
  recOk: $('recOk'), recModalClose: $('recModalClose'), recHudDist: $('recHudDist'),
  calibVal: $('calibVal'), calibMinus: $('calibMinus'), calibPlus: $('calibPlus'),
  sendVideoToggle: $('sendVideoToggle'),
  modeChips: [...document.querySelectorAll('.mode-chip[data-mode], .start-mode-chip[data-mode]')],
  modeBar: $('modeBar'),
  sendRemember: $('sendRemember'), sendRememberCode: $('sendRememberCode'),
  statSpeedBox: $('statSpeedBox'), statSpeedTxt: $('statSpeedTxt'), statSpeedIco: $('statSpeedIco'),
  sendSpeedPill: $('sendSpeedPill'), sendSpeedText: $('sendSpeedText'),
};

const state = {
  source: 'none',     // none | camera | file | demo | remote(무선 폰 카메라)
  view: 'scene',      // scene | video | split
  screen: 'start',    // start | receive | send | none (덮어쓰는 화면)
  wakeWanted: false,
  fps: 0,
  remoteCoords: false, // 무선 연결 중 좌표만 수신(영상 미전송, 3D 전용) 상태
  lastStats: { fps: '', v: '', p: '', n: '' },
};

const VIEWS = [
  { id: 'scene', icon: '◈', label: '3D 화면', next: '실제 영상' },
  { id: 'video', icon: '▣', label: '실제 영상', next: '분할(PIP)' },
  { id: 'split', icon: '◫', label: '분할(PIP)', next: '3D 화면' },
];
const SOURCE_TAG = { camera: '후방 카메라', file: '영상 파일', demo: '가상 데모', remote: '폰 무선 카메라' };
const MIME_RE = /\.(mp4|webm|mov|m4v|mkv|ogv)$/i;

// ───────────────────────── 무선 연결 코드 기억 (localStorage) ─────────────────────────
// PC: 처음 만든 4자리 코드를 저장해 다음에도 같은 코드로 대기 → 폰에서 한 번만 연결하면 다음부터 바로 연결.
// 폰: 마지막으로 연결에 성공한 PC 코드를 저장해 송신 화면에 자동 입력.
const HOST_CODE_KEY = 'fsd.remote.hostCode.v1';
const LAST_TARGET_KEY = 'fsd.remote.lastTarget.v1';
function loadSavedHostCode() {
  try { const v = localStorage.getItem(HOST_CODE_KEY) || ''; return isValidCode(v) ? normalizeCode(v) : ''; } catch (e) { return ''; }
}
function saveHostCode(code) {
  if (!isValidCode(code)) return;
  try { localStorage.setItem(HOST_CODE_KEY, normalizeCode(code)); } catch (e) { /* noop */ }
}
function loadLastTarget() {
  try { const v = localStorage.getItem(LAST_TARGET_KEY) || ''; return isValidCode(v) ? normalizeCode(v) : ''; } catch (e) { return ''; }
}
function saveLastTarget(code) {
  if (!isValidCode(code)) return;
  try { localStorage.setItem(LAST_TARGET_KEY, normalizeCode(code)); } catch (e) { /* noop */ }
}

const scene3d = new Scene3D(el.scene);
const tracker = new Tracker();
const overlay = new Overlay(el.overlay);
const detector = new Detector();
const cameraCanvasCtx = el.cameraCanvas ? el.cameraCanvas.getContext('2d') : null;
const sendCanvasCtx = el.sendCanvas ? el.sendCanvas.getContext('2d') : null;

// 안드로이드 홈 화면 설치 앱(WebAPK)에서 <video>가 검게 나오는 경우를 막기 위해
// 영상 프레임을 캔버스에 object-fit(cover/contain)과 같은 배치로 직접 그린다. (video는 opacity:0으로 숨긴 채 디코딩·AI 인식만 유지)
function drawVideoFrameToCanvas(canvas, ctx, video, fitMode = 'cover') {
  if (!canvas || !ctx || !video) return false;
  const cw = canvas.clientWidth, ch = canvas.clientHeight;
  if (!cw || !ch) return false;
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh || video.readyState < 2) return false;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(cw * dpr), H = Math.round(ch * dpr);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  const s = fitMode === 'contain' ? Math.min(cw / vw, ch / vh) : Math.max(cw / vw, ch / vh);
  const dw = vw * s, dh = vh * s;
  const dx = (cw - dw) / 2, dy = (ch - dh) / 2;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  try { ctx.drawImage(video, dx, dy, dw, dh); } catch (e) { return false; }
  return true;
}
function clearCanvas(canvas, ctx) {
  if (!canvas || !ctx) return;
  try { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); } catch (e) { /* noop */ }
}

// ───────────────────────── 거리 경고음 설정 (localStorage 저장) ─────────────────────────
const ALARM_KEY = 'fsd.alarm.v1';
function loadAlarmPrefs() {
  const def = { enabled: true, threshold: ALARM_LIMITS.default };
  try {
    const raw = JSON.parse(localStorage.getItem(ALARM_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      const t = Number(raw.threshold);
      return {
        enabled: raw.enabled !== false,
        threshold: Number.isFinite(t) ? Math.max(ALARM_LIMITS.min, Math.min(ALARM_LIMITS.max, t)) : def.threshold,
      };
    }
  } catch (e) { /* 저장소를 못 쓰는 환경 */ }
  return def;
}
function saveAlarmPrefs() {
  try { localStorage.setItem(ALARM_KEY, JSON.stringify({ enabled: alarm.enabled, threshold: alarm.threshold })); } catch (e) { /* noop */ }
}
const alarmPrefs = loadAlarmPrefs();
const alarm = new ProximityAlarm({
  threshold: alarmPrefs.threshold,
  enabled: alarmPrefs.enabled,
  onChange: () => { saveAlarmPrefs(); syncAlarmUI(); },
});

// ───────────────────────── 거리 보정 설정 (localStorage 저장, 기본 -1.5m) ─────────────────────────
// 실측 결과 계산 거리가 실제보다 약 1.5m 멀게 나와 기본 -1.5m 로 보정한다.
// 보정은 인식 측 거리 계산(estimateFromBox) 한 곳에서만 적용되므로 표시·경고음·3D Z좌표가 모두 일관되고,
// 무선 수신(좌표 전송)에서도 이중 보정되지 않는다.
const DIST_KEY = 'fsd.distOffset.v1';
function loadDistOffset() {
  try {
    const raw = localStorage.getItem(DIST_KEY);
    if (raw != null && raw !== '') {
      const v = Number(raw);
      if (Number.isFinite(v)) return setDistanceOffset(v);
    }
  } catch (e) { /* 저장소를 못 쓰는 환경 */ }
  return setDistanceOffset(DIST_OFFSET.default);
}
function saveDistOffset() {
  try { localStorage.setItem(DIST_KEY, String(getDistanceOffset())); } catch (e) { /* noop */ }
}
function syncCalibUI() {
  const v = getDistanceOffset();
  if (el.calibVal) {
    el.calibVal.textContent = (v > 0 ? '+' : '') + v.toFixed(1) + 'm';
    el.calibVal.classList.toggle('changed', Math.abs(v - DIST_OFFSET.default) > 0.01);
  }
  if (el.calibMinus) el.calibMinus.disabled = v <= DIST_OFFSET.min + 0.001;
  if (el.calibPlus) el.calibPlus.disabled = v >= DIST_OFFSET.max - 0.001;
}
function stepDistOffset(dir) {
  const next = setDistanceOffset(getDistanceOffset() + dir * DIST_OFFSET.step);
  saveDistOffset();
  syncCalibUI();
  toast(`📏 거리 보정 ${next > 0 ? '+' : ''}${next.toFixed(1)}m — 표시·경고음·3D 위치에 바로 적용`, 1800);
}
function resetDistOffset() {
  setDistanceOffset(DIST_OFFSET.default);
  saveDistOffset();
  syncCalibUI();
  toast(`📏 거리 보정을 기본값(${DIST_OFFSET.default.toFixed(1)}m)으로 되돌렸어요`, 1800);
}
loadDistOffset();

// ───────────────────────── 상황별 인식 모드 (🚗 주행 / 🐾 돌봄·반려견 / 🏪 매장·출입) ─────────────────────────
// 선택한 모드의 라벨만 AI 감지·트래킹·3D/박스 표시·경고음·카운트 대상이 된다. (localStorage 저장)
const MODE_KEY = 'fsd.mode.v1';
function loadMode() {
  let id = DEFAULT_MODE;
  try {
    const raw = localStorage.getItem(MODE_KEY);
    if (raw && MODES.some((m) => m.id === raw)) id = raw;
  } catch (e) { /* 저장소를 못 쓰는 환경 */ }
  return setMode(id);
}
function syncModeUI() {
  const id = getMode();
  const info = getModeInfo(id);
  el.modeChips.forEach((c) => {
    const on = c.dataset.mode === id;
    c.classList.toggle('active', on);
    c.setAttribute('aria-pressed', on ? 'true' : 'false');
    const mi = MODES.find((m) => m.id === c.dataset.mode);
    c.title = `${mi ? mi.title : ''} — ${mi ? mi.desc : ''}`.trim();
  });
  if (el.modeBar) el.modeBar.dataset.mode = id;
  el.app.dataset.mode = id;
  return info;
}

function applyMode(id, { silent = false } = {}) {
  const prev = getMode();
  const mode = setMode(id);
  try { localStorage.setItem(MODE_KEY, mode); } catch (e) { /* noop */ }
  syncModeUI();
  if (mode === prev && silent) return mode;
  // 모드에 맞지 않는 현재 트랙·경고·검출 캐시를 깔끔하게 초기화
  tracker.reset();
  scene3d.clear();
  overlay.clear();
  lastTracks = [];
  if (el.video) el.video._lastDets = null;
  if (el.sendVideo) el.sendVideo._lastRemoteDets = null;
  remoteTracks = [];
  remoteTracksAt = 0;
  alarm.reset();
  updateProxHud(null);
  updateStats([]);
  if (counter.active) counter.start(performance.now()); // 녹화 중 모드 전환이면 새 모드 기준으로 다시 집계
  if (!silent) {
    const info = getModeInfo(mode);
    toast(`${info.icon} ${info.title} — ${info.desc} 만 표시·경고·집계합니다`, 2400);
  }
  return mode;
}
function cycleMode() {
  const i = MODES.findIndex((m) => m.id === getMode());
  applyMode(MODES[(i + 1) % MODES.length].id);
}

// ───────────────────────── GPS 실측 속도 → 3D 차선 흐름 ─────────────────────────
// 후방 카메라·무선(폰 송신→PC 수신) 모드에서는 폰의 GPS 속도(coords.speed)를 쓴다.
// 1 km/h 미만이거나 속도·권한이 없으면 정차(차선 스크롤 0)로 표시한다.
// 가상 데모·영상 파일 모드는 기존 고정 주행 속도를 유지한다.
const SPEED_MIN_KMH = 1;
let geoWatchId = null;
let localSpeedKmh = 0;      // 이 기기의 GPS 속도(후방 카메라 모드·폰 송신 모드)
let localSpeedKnown = false;
let geoDenied = false;
let remoteSpeedKmh = 0;     // 무선 수신: 폰이 보낸 GPS 속도
let lastDriveSpeedMps = 0;  // 3D 차선에 실제 반영된 속도(m/s)

// 녹화 중 누적 이동거리(GPS Haversine) — 시작 시 초기화, 정확도 50m·최소 이동 5m 규칙
const localTrip = new TripMeter();   // 후방 카메라(이 기기) GPS 기준
const remoteTrip = new TripMeter();  // 무선 수신: 폰이 보낸 좌표(pos) 기준
let activeTrip = localTrip;
let activeTripKind = 'local';

function speedKmhToMps(kmh) {
  const k = Number(kmh);
  if (!Number.isFinite(k) || k < SPEED_MIN_KMH) return 0;
  return k / 3.6;
}

function kmhFromCoords(c) {
  const s = c && typeof c.speed === 'number' && Number.isFinite(c.speed) ? c.speed : null;
  if (s == null || s < 0) return 0;
  return s * 3.6;
}

function startSpeedTracking() {
  if (geoWatchId != null) return;
  if (!('geolocation' in navigator)) return;
  try {
    geoWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        localSpeedKnown = true;
        geoDenied = false;
        const c = (pos && pos.coords) || {};
        localSpeedKmh = kmhFromCoords(c);
        if (c.latitude != null && c.longitude != null) {
          // 녹화 중이면 이동거리 누적, 무선 송신 중이면 폰 좌표를 PC로 전달
          if (recorder.recording && state.source === 'camera') localTrip.addPoint(c.latitude, c.longitude, c.accuracy, performance.now());
          if (sender) { try { sender.sendPosition(c.latitude, c.longitude, c.accuracy); } catch (e) { /* noop */ } }
        }
        updateSpeedUI();
        if (sender) { try { sender.sendSpeed(localSpeedKmh); } catch (e) { /* noop */ } }
      },
      (err) => {
        localSpeedKmh = 0;
        localSpeedKnown = true;
        geoDenied = !!(err && err.code === 1);
        updateSpeedUI();
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 12000 }
    );
  } catch (e) {
    geoWatchId = null;
  }
}

function stopSpeedTracking() {
  if (geoWatchId != null && 'geolocation' in navigator) {
    try { navigator.geolocation.clearWatch(geoWatchId); } catch (e) { /* noop */ }
  }
  geoWatchId = null;
  localSpeedKmh = 0;
  localSpeedKnown = false;
  geoDenied = false;
  updateSpeedUI();
}

function updateSpeedUI() {
  const show = state.source === 'camera' || state.source === 'remote';
  const kmh = state.source === 'remote' ? remoteSpeedKmh : localSpeedKmh;
  const moving = Number.isFinite(kmh) && kmh >= SPEED_MIN_KMH;
  if (el.statSpeedBox) {
    el.statSpeedBox.hidden = !show;
    el.statSpeedBox.classList.toggle('moving', moving);
    el.statSpeedBox.title = state.source === 'remote'
      ? '폰 GPS 실측 속도 (무선 수신) — 3D 차선 흐름에 반영'
      : (geoDenied ? 'GPS 권한이 없어 정차(0 km/h)로 표시합니다' : '이 기기 GPS 실측 속도 — 3D 차선 흐름에 반영');
  }
  if (el.statSpeedTxt) el.statSpeedTxt.textContent = moving ? `주행 ${Math.round(kmh)}` : '정차 0';
  if (el.statSpeedIco) el.statSpeedIco.textContent = moving ? '🚗' : '🛑';

  // 폰 송신 화면 속도 표시
  if (el.sendSpeedPill) {
    const lmov = localSpeedKmh >= SPEED_MIN_KMH;
    el.sendSpeedPill.hidden = !(sender || sendStream);
    el.sendSpeedPill.classList.toggle('moving', lmov);
    if (el.sendSpeedText) el.sendSpeedText.textContent = lmov ? `주행 ${Math.round(localSpeedKmh)} km/h` : '정차 0 km/h';
  }
}
let proxHudKey = '';
const demoCanvasCtx = el.demoCanvas.getContext('2d');
let demo = null;
let stream = null;
let fileURL = null;
let videoReady = false;
let toastTimer = 0;

// ───────────────────────── 유틸 ─────────────────────────
function toast(msg, ms = 3200) {
  el.toast.textContent = msg;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), ms);
}
function setBadge(kind, text) {
  el.aiBadge.className = 'badge ' + (kind || '');
  el.aiBadgeText.textContent = text;
}
function setSourceUI() {
  el.app.classList.remove('src-none', 'src-camera', 'src-file', 'src-demo', 'src-remote');
  el.app.classList.add('src-' + state.source);
  el.chips.forEach((c) => c.classList.toggle('active', c.dataset.source === state.source));
  el.pipTagText.textContent = SOURCE_TAG[state.source] || '실제 영상';
  const isFile = state.source === 'file';
  const isRemote = state.source === 'remote';
  el.btnPlay.hidden = !isFile;
  el.btnPick.hidden = !isFile;
  el.btnHangup.hidden = !isRemote;
  if (!isRemote) { el.linkBadge.hidden = true; }
  updatePlayBtn();
  syncRecUI();
  updateSpeedUI();
}
// 덮어쓰는 화면(시작 / PC 수신 대기 / 폰 송신) 전환
function showScreen(name) {
  state.screen = name;
  const map = { start: el.startScreen, receive: el.receiveScreen, send: el.sendScreen };
  for (const [k, node] of Object.entries(map)) {
    const on = k === name;
    node.classList.toggle('hidden', !on);
    node.setAttribute('aria-hidden', on ? 'false' : 'true');
  }
}
function applyView(v) {
  if (state.remoteCoords && v !== 'scene') v = 'scene'; // 좌표만 수신 중에는 3D 화면만
  state.view = v;
  el.app.classList.remove('view-scene', 'view-video', 'view-split');
  el.app.classList.add('view-' + v);
  const meta = VIEWS.find((x) => x.id === v) || VIEWS[0];
  el.btnViewIcon.textContent = meta.icon;
  el.btnViewLabel.textContent = meta.label;
  el.btnViewNext.textContent = '→ ' + meta.next;
  // 레이아웃이 바뀐 뒤 오버레이/데모 캔버스 크기 동기화
  requestAnimationFrame(() => { overlay.clear(); sizeDemoCanvas(); });
}
function cycleView() {
  if (state.remoteCoords) { toast('좌표만 수신 중에는 3D 화면만 볼 수 있어요.', 2000); return; }
  const i = VIEWS.findIndex((x) => x.id === state.view);
  applyView(VIEWS[(i + 1) % VIEWS.length].id);
}
function updatePlayBtn() {
  if (!el.btnPlay) return;
  const paused = state.source === 'file' && el.video.paused;
  el.btnPlay.innerHTML = paused ? '▶ <span>재생</span>' : '⏸ <span>일시정지</span>';
}

// ───────────────────────── 소스 전환 ─────────────────────────
function stopCamera() {
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  clearCanvas(el.cameraCanvas, cameraCanvasCtx);
}
function stopFile() {
  if (fileURL) { URL.revokeObjectURL(fileURL); fileURL = null; }
  if (state.source === 'file') { el.video.pause(); el.video.removeAttribute('src'); el.video.src = ''; el.video.load(); }
  videoReady = false;
}
function resetPipeline() {
  tracker.reset();
  scene3d.clear();
  overlay.clear();
  clearCanvas(el.cameraCanvas, cameraCanvasCtx);
  state.lastStats = { fps: '', v: '', p: '', n: '' };
  alarm.reset();
  updateProxHud(null);
}

// ───────────────────────── 거리 경고음 UI ─────────────────────────
function syncAlarmUI() {
  const en = alarm.enabled, un = alarm.unlocked;
  el.btnAlarm.classList.toggle('off', !en);
  el.btnAlarm.classList.toggle('on', en && un);
  el.btnAlarm.classList.toggle('locked', en && !un);
  el.btnAlarm.setAttribute('aria-pressed', en ? 'true' : 'false');
  el.btnAlarm.title = !en ? '거리 경고음 켜기 (A)' : (un ? '거리 경고음 끄기 (A)' : '탭하여 경고음 켜기 (A)');
  el.btnAlarmIcon.textContent = !en ? '🔇' : (un ? '🔊' : '🔔');
  el.btnAlarmLabel.textContent = !en ? '경고음 OFF' : (un ? '경고음 ON' : '경고음 켜기 · 탭');
  el.distChips.forEach((c) => {
    const on = Number(c.dataset.dist) === alarm.threshold;
    c.classList.toggle('active', on);
    c.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  updateProxHud(alarm.alert);
}

function updateProxHud(alert) {
  if (!alert) {
    if (proxHudKey !== 'none') {
      proxHudKey = 'none';
      el.proxHud.hidden = true;
      el.proxHud.className = '';
    }
    return;
  }
  const distTxt = alert.dist < 10 ? alert.dist.toFixed(1) + 'm' : Math.round(alert.dist) + 'm';
  const danger = alert.level === 'danger';
  const main = (danger ? '🚨 매우 가까움' : '⚠️ 근접 감지') + ` (${alert.ko} · ${distTxt})`;
  const sub = alarm.unlocked
    ? `기준 ${alert.threshold}m · 경고음 ${danger ? '빠르게' : '울림'}`
    : `기준 ${alert.threshold}m · 소리를 켜려면 화면을 탭하세요`;
  const key = alert.level + '|' + main + '|' + sub;
  if (key === proxHudKey) return;
  proxHudKey = key;
  el.proxHud.hidden = false;
  el.proxHud.className = danger ? 'danger' : 'warn';
  el.proxHudMain.textContent = main;
  el.proxHudSub.textContent = sub;
}

// 첫 사용자 상호작용(탭·클릭·키)에서 AudioContext를 깨운다 (브라우저 자동재생 정책 대응)
function unlockAlarmFromGesture() {
  if (alarm.enabled && !alarm.unlocked) alarm.unlock({ confirm: true });
}

function waitForCameraFrame(timeoutMs = 5000) {
  const v = el.video;
  return new Promise((resolve) => {
    const t0 = performance.now();
    const check = () => {
      if (v.videoWidth > 0 && v.readyState >= 2) { resolve(true); return; }
      if (performance.now() - t0 >= timeoutMs) { resolve(false); return; }
      checkTimer = setTimeout(check, 100);
    };
    let checkTimer = 0;
    check();
  });
}

async function startCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    toast('이 브라우저에서는 카메라를 열 수 없어요. HTTPS 주소인지 확인해 주세요.');
    return;
  }
  if (recorder.recording) stopRecording();
  stopSpeedTracking();
  leaveLinkScreens();
  stopFile();
  stopCamera();
  resetPipeline();
  state.source = 'camera';
  setSourceUI();
  // '후방 카메라 시작'을 누르면 3D 전용(scene) 상태여도 분할(PIP: 3D + 실제 카메라)로 바로 전환해 카메라 화면이 보이게 한다.
  const autoSplit = state.view === 'scene';
  applyView(autoSplit ? 'split' : state.view);
  setBadge('loading', '카메라 여는 중…');
  const tries = [
    { audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } },
    { audio: false, video: { facingMode: 'environment' } },
    { audio: false, video: true },
  ];
  let err = null;
  for (const c of tries) {
    try { stream = await navigator.mediaDevices.getUserMedia(c); err = null; break; }
    catch (e) { err = e; }
  }
  if (err || !stream) {
    const name = err && err.name;
    let msg = '카메라를 열지 못했어요';
    if (name === 'NotAllowedError' || name === 'SecurityError') msg = '카메라 권한이 거부됐어요. 브라우저 주소창의 카메라 권한을 허용해 주세요.';
    else if (name === 'NotFoundError' || name === 'OverconstrainedError') msg = '사용할 수 있는 카메라를 찾지 못했어요.';
    else if (name === 'NotReadableError') msg = '카메라가 다른 앱에서 사용 중이에요.';
    else if (name) msg = `카메라 오류: ${name}`;
    toast(msg + ' — 폰 설정에서 카메라 권한을 허용했는지 확인하고, 영상 파일이나 가상 데모로도 테스트해 보세요.', 5200);
    state.source = 'none';
    setSourceUI();
    if (autoSplit) applyView('scene');
    showScreen('start');
    setBadge('', 'AI 대기');
    return;
  }
  // 안드로이드 홈 화면 설치 앱(WebAPK)에서 검은 화면이 나오지 않도록 인라인 재생 속성을 명시
  el.video.setAttribute('playsinline', '');
  el.video.setAttribute('webkit-playsinline', '');
  el.video.playsInline = true;
  el.video.muted = true;
  el.video.autoplay = true;
  el.video.loop = false;
  el.video.srcObject = stream;
  videoReady = false;
  try { await el.video.play(); } catch (e) { /* 아래에서 첫 프레임 도착 여부로 판정 */ }
  videoReady = true;
  requestWake(true, true);
  ensureDetector();
  startSpeedTracking(); // 후방 카메라: GPS 실측 속도로 차선 흐름 연동
  // 카메라가 열렸는데도 첫 프레임이 오지 않으면(권한 거부·다른 앱 사용·기기 문제) 설치 앱에서도 보이게 안내
  const gotFrame = await waitForCameraFrame(5000);
  if (state.source !== 'camera') return; // 기다리는 사이 다른 소스로 전환됨
  if (!gotFrame) {
    setBadge('error', '카메라 화면 없음');
    toast('카메라가 열렸지만 화면이 들어오지 않아요. 폰 설정에서 카메라 권한을 허용했는지, 다른 앱이 카메라를 쓰고 있지 않은지 확인한 뒤 다시 눌러 주세요.', 6000);
  }
}

function startDemo() {
  if (recorder.recording) stopRecording();
  stopSpeedTracking();
  remoteSpeedKmh = 0;
  leaveLinkScreens();
  stopCamera(); stopFile();
  resetPipeline();
  state.source = 'demo';
  if (!demo) demo = new DemoDrive(); else demo.reset();
  setSourceUI();
  applyView(state.view);
  setBadge('ready', '시뮬레이션');
  sizeDemoCanvas();
  requestWake(true, true);
}

function startFile(file) {
  if (!file) return;
  const isVideo = (file.type && file.type.startsWith('video/')) || MIME_RE.test(file.name || '');
  if (!isVideo) { toast('영상 파일(MP4·WebM·MOV)만 열 수 있어요.'); return; }
  if (recorder.recording) stopRecording();
  stopSpeedTracking();
  remoteSpeedKmh = 0;
  leaveLinkScreens();
  stopCamera(); stopFile();
  resetPipeline();
  state.source = 'file';
  setSourceUI();
  applyView(state.view);
  setBadge('loading', '영상 여는 중…');
  fileURL = URL.createObjectURL(file);
  el.video.srcObject = null;
  el.video.src = fileURL;
  el.video.loop = true;
  el.video.muted = true;
  el.video.playsInline = true;
  videoReady = false;
  el.video.onloadedmetadata = async () => {
    videoReady = true;
    try { await el.video.play(); } catch (e) { toast('재생 버튼(▶)을 눌러 주세요.'); }
    updatePlayBtn();
    toast(`🎞️ ${file.name} — 객체 인식 시작`, 2200);
    requestWake(true, true);
    ensureDetector();
  };
  el.video.onerror = () => {
    setBadge('error', '재생 오류');
    toast('이 영상은 브라우저에서 재생할 수 없어요. MP4(H.264)나 WebM으로 변환해 보세요.', 4200);
  };
  el.video.load();
  updatePlayBtn();
}

function ensureDetector() {
  if (detector.ready) { setBadge('ready', 'AI 준비됨'); return; }
  setBadge('loading', 'AI 로딩 중…');
  detector.load((msg) => setBadge('loading', msg))
    .then(() => {
      if (state.source === 'camera' || state.source === 'file' || state.source === 'remote') {
        setBadge('ready', 'AI 준비됨');
        toast('차량·보행자 인식 AI 준비 완료', 2000);
      }
    })
    .catch(() => {
      setBadge('error', 'AI 로드 실패');
      toast('AI 모델을 불러오지 못했어요. 인터넷 연결을 확인한 뒤 소스를 다시 선택해 주세요.', 4200);
    });
}

// ───────────────────────── 화면 크기 ─────────────────────────
function handleResize() {
  const w = el.app.clientWidth, h = el.app.clientHeight;
  scene3d.resize(w, h);
  sizeDemoCanvas();
  if (state.view !== 'scene') overlay.clear();
}
function sizeDemoCanvas() {
  const cw = el.demoCanvas.clientWidth, ch = el.demoCanvas.clientHeight;
  if (!cw || !ch) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const W = Math.round(cw * dpr), H = Math.round(ch * dpr);
  if (el.demoCanvas.width !== W || el.demoCanvas.height !== H) { el.demoCanvas.width = W; el.demoCanvas.height = H; }
}
function drawDemoFrame(fitMode = 'cover') {
  if (!demo) return;
  const c = el.demoCanvas;
  if (!c.clientWidth || !c.clientHeight) return;
  const s = fitMode === 'contain' ? Math.min(c.width / demo.W, c.height / demo.H) : Math.max(c.width / demo.W, c.height / demo.H);
  const ox = (c.width - demo.W * s) / 2, oy = (c.height - demo.H * s) / 2;
  demoCanvasCtx.setTransform(1, 0, 0, 1, 0, 0);
  demoCanvasCtx.clearRect(0, 0, c.width, c.height);
  demoCanvasCtx.setTransform(s, 0, 0, s, ox, oy);
  demoCanvasCtx.save();
  demoCanvasCtx.beginPath();
  demoCanvasCtx.rect(0, 0, demo.W, demo.H);
  demoCanvasCtx.clip();
  demo.draw(demoCanvasCtx);
  demoCanvasCtx.restore();
}

// ───────────────────────── 전체화면 · Wake Lock ─────────────────────────
async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) {
      await el.app.requestFullscreen({ navigationUI: 'hide' });
    } else {
      await document.exitFullscreen();
    }
  } catch (e) {
    try { await el.app.requestFullscreen(); } catch (e2) { toast('전체화면을 전환할 수 없어요.'); }
  }
}
document.addEventListener('fullscreenchange', () => {
  el.btnFull.classList.toggle('on', !!document.fullscreenElement);
  setTimeout(handleResize, 120);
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
  if (document.visibilityState === 'visible' && state.wakeWanted && !wakeSentinel && state.source !== 'none') {
    requestWake(true, true);
  }
});

// ───────────────────────── PC 실시간 녹화 · 중복 제외 카운트 ─────────────────────────
const counter = new UniqueCounter();
const recorder = new Recorder({
  onPart: () => { if (recorder.recording) updateRecHud(); },
  onDone: (summary) => onRecordingDone(summary),
});
let recTarget = 'scene';
let recHudTimer = 0;
let lastResult = null;

function recordTargetAvailable(target) {
  if (state.source === 'none') return false;
  if (target === 'video') {
    // 무선 좌표만 수신(영상 없음) 상태에서는 실제 영상 녹화 불가 → 3D 캔버스만
    if (state.source === 'remote' && state.remoteCoords) return false;
    return true;
  }
  return true;
}

// 데모 '실제 영상' 녹화 중에는 3D 화면 뷰여도 데모 캔버스를 계속 그려 캡처가 비지 않게 한다
function recNeedsVideoFrames() {
  return recorder.recording && recorder.target === 'video' && state.source === 'demo';
}

function buildRecordStream(target) {
  const stopTracks = (s) => s.getTracks().forEach((t) => { try { t.stop(); } catch (e) { /* noop */ } });
  if (target === 'scene') {
    if (typeof el.scene.captureStream !== 'function') return null;
    const s = el.scene.captureStream(30);
    return { stream: s, cleanup: () => stopTracks(s) };
  }
  if (state.source === 'demo') {
    if (typeof el.demoCanvas.captureStream !== 'function') return null;
    const s = el.demoCanvas.captureStream(30);
    return { stream: s, cleanup: () => stopTracks(s) };
  }
  const v = el.video;
  const src = v.srcObject;
  if (src && typeof src.getVideoTracks === 'function') {
    // 카메라·무선 수신 스트림: 트랙을 복제해 녹화 종료가 화면 재생에 영향을 주지 않게 한다
    const clones = [];
    for (const t of src.getVideoTracks()) {
      try { clones.push(t.clone()); } catch (e) { /* noop */ }
      break;
    }
    if (clones.length) {
      return { stream: new MediaStream(clones), cleanup: () => clones.forEach((t) => { try { t.stop(); } catch (e) { /* noop */ } }) };
    }
  }
  if (typeof v.captureStream === 'function') {
    const s = v.captureStream(30);
    return { stream: s, cleanup: () => stopTracks(s) };
  }
  return null;
}

function setRecTarget(target) {
  if (recorder.recording) return;
  recTarget = (target === 'video' && recordTargetAvailable('video')) ? 'video' : 'scene';
  el.recTargetChips.forEach((c) => {
    const on = c.dataset.rectarget === recTarget;
    c.classList.toggle('active', on);
    c.setAttribute('aria-pressed', on ? 'true' : 'false');
    c.disabled = !recordTargetAvailable(c.dataset.rectarget);
  });
}

function syncRecUI() {
  const rec = recorder.recording;
  el.btnRec.classList.toggle('recording', rec);
  el.btnRec.classList.toggle('off', !rec);
  el.btnRecIcon.textContent = rec ? '⏹' : '⏺';
  el.btnRecLabel.textContent = rec ? '녹화 중지' : '녹화 시작';
  el.btnRec.title = rec ? '녹화 중지 (R)' : '녹화 시작 (R)';
  el.btnRec.setAttribute('aria-pressed', rec ? 'true' : 'false');
  el.btnRec.disabled = !rec && (state.source === 'none' || !supportsRecorder());
  el.recTargetChips.forEach((c) => {
    c.disabled = rec || !recordTargetAvailable(c.dataset.rectarget);
  });
  if (el.recPart) el.recPart.disabled = rec;
  if (el.btnFolder) {
    el.btnFolder.hidden = !supportsFolder();
    el.btnFolder.disabled = rec;
    el.btnFolder.classList.toggle('set', !!recorder.folderName);
    el.btnFolderLabel.textContent = recorder.folderName || '저장 폴더';
    el.btnFolder.title = recorder.folderName
      ? `저장 폴더: ${recorder.folderName} (클릭해서 변경)`
      : '저장 폴더 지정 — 녹화 파일을 이 기기 폴더에 자동 분할 저장';
  }
}

function updateRecHud() {
  if (!recorder.recording) return;
  el.recHudTime.textContent = formatClock(performance.now() - recorder._startedAt);
  if (el.recHudCounts) {
    const bs = counter.buckets();
    el.recHudCounts.innerHTML = bs.map((b) => `<span class="rec-item">${b.icon} ${b.ko} <b>${b.count}</b>${b.unit}</span>`).join('<span class="rec-sep">·</span>');
  }
  if (el.recHudDist) el.recHudDist.textContent = formatDistance(activeTrip ? activeTrip.distanceM : 0);
  if (el.recHudPart) {
    el.recHudPart.hidden = recorder._partNo <= 1;
    el.recHudPart.textContent = recorder._partNo > 1 ? `part ${recorder._partNo}` : '';
  }
  if (el.recHudStore) el.recHudStore.textContent = recorder.folderName ? `📁 ${recorder.folderName}` : '⬇ 다운로드';
}

function startRecording() {
  if (recorder.recording) return;
  if (state.source === 'none' || state.screen) { toast('먼저 카메라·영상·데모 중 하나를 시작해 주세요.', 2400); return; }
  if (!supportsRecorder()) { toast('이 브라우저에서는 화면 녹화를 지원하지 않아요.', 2800); return; }
  if (!recordTargetAvailable(recTarget)) setRecTarget('scene');
  const built = buildRecordStream(recTarget);
  if (!built) { toast('녹화할 스트림을 만들지 못했어요.', 2600); return; }
  el.recModal.hidden = true;
  el.app.classList.remove('modal-open');
  counter.start(performance.now()); // 녹화 시작 시점에 중복 제외 카운트 Set 초기화
  localTrip.reset(); // 녹화 시작 시점부터 GPS 이동거리 누적 시작
  remoteTrip.reset();
  if (state.source === 'remote') { activeTrip = remoteTrip; activeTripKind = 'remote'; }
  else { activeTrip = localTrip; activeTripKind = 'local'; }
  const ok = recorder.start(built.stream, {
    target: recTarget,
    cleanup: built.cleanup,
    onDone: (summary) => onRecordingDone(summary),
  });
  if (!ok) { toast('녹화를 시작하지 못했어요.', 2600); return; }
  el.app.classList.add('rec-on');
  el.recHud.hidden = false;
  syncRecUI();
  updateRecHud();
  clearInterval(recHudTimer);
  recHudTimer = setInterval(updateRecHud, 200);
  toast((recTarget === 'scene' ? '⏺ 3D 화면 녹화 시작' : '⏺ 실제 영상 녹화 시작') + ' — 보행자·차량을 중복 없이 셉니다', 2000);
}

function stopRecording() {
  if (!recorder.recording) return;
  counter.stop();
  clearInterval(recHudTimer);
  recHudTimer = 0;
  el.recHudTime.textContent = '저장 중…';
  recorder.stop();
  syncRecUI();
}

function onRecordingDone(summary) {
  clearInterval(recHudTimer);
  recHudTimer = 0;
  el.app.classList.remove('rec-on');
  el.recHud.hidden = true;
  const counts = counter.summary();
  const distanceM = Math.round(activeTrip ? activeTrip.distanceM : 0);
  lastResult = {
    summary, counts,
    source: state.source === 'none' ? '' : (SOURCE_TAG[state.source] || state.source),
    offset: getDistanceOffset(),
    distanceM,
    tripKind: activeTripKind,
    at: new Date(),
  };
  renderRecResult(lastResult);
  syncRecUI();
  el.recModal.hidden = false;
  el.app.classList.add('modal-open');
  try { el.recOk.focus({ preventScroll: true }); } catch (e) { /* noop */ }
  toast('⏺ 녹화 완료 — 결과를 확인해 주세요', 2200);
}

function formatBytes(n) {
  if (!Number.isFinite(n)) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function renderRecResult(res) {
  const { summary, counts } = res;
  el.recResDuration.textContent = formatClock(summary.durationMs);
  el.recResTarget.textContent = (summary.target === 'scene' ? '3D 화면' : '실제 영상') + (res.source ? ` · ${res.source}` : '');
  if (el.recResMode) el.recResMode.textContent = `${counts.modeIcon || ''} ${counts.modeTitle || counts.modeName || ''}`.trim();
  if (el.recResDist) el.recResDist.textContent = formatDistance(res.distanceM);

  // 모드별 묶음 카드 (주행: 보행자·차량·신호표지 / 돌봄: 사람·반려동물·가구 / 매장: 방문자·가방·전자기기)
  if (el.recResCounts) {
    el.recResCounts.innerHTML = '';
    const bs = counts.buckets || [];
    el.recResCounts.style.gridTemplateColumns = `repeat(${Math.max(1, bs.length)}, minmax(0, 1fr))`;
    for (const b of bs) {
      const card = document.createElement('div');
      card.className = `rec-count ${b.key}`;
      const sm = document.createElement('small');
      sm.innerHTML = `${b.icon} ${b.ko} <em>중복 제외</em>`;
      const num = document.createElement('b');
      num.textContent = String(b.count);
      const unit = document.createElement('span');
      unit.textContent = b.unit;
      card.append(sm, num, unit);
      el.recResCounts.appendChild(card);
    }
  }

  // 세부 클래스 내역 (현재 모드 라벨별)
  el.recResBreak.innerHTML = '';
  const head = document.createElement('span');
  head.className = 'rec-break-label';
  head.textContent = '세부 내역';
  el.recResBreak.appendChild(head);
  const labels = getModeInfo(counts.mode).labels;
  for (const l of labels) {
    const chip = document.createElement('span');
    chip.className = 'rec-break-chip' + (counts.byLabel[l] ? '' : ' zero');
    chip.textContent = `${CLASSES[l].ko} ${counts.byLabel[l] || 0}`;
    el.recResBreak.appendChild(chip);
  }

  el.recResFiles.innerHTML = '';
  for (const p of summary.parts) {
    const li = document.createElement('li');
    const nm = document.createElement('b');
    nm.textContent = p.name;
    const st = document.createElement('span');
    st.className = 'rec-file-state ' + p.status;
    if (p.status === 'folder') st.textContent = `📁 ${summary.folderName || '선택 폴더'}에 저장 · ${formatBytes(p.size)}`;
    else if (p.status === 'download') st.textContent = `⬇ 다운로드됨 · ${formatBytes(p.size)}`;
    else if (p.status === 'empty') st.textContent = `⚠ ${p.error || '영상 프레임을 받지 못했어요'}`;
    else st.textContent = `⚠ 저장 실패${p.error ? ' — ' + p.error : ''}`;
    li.appendChild(nm);
    li.appendChild(st);
    el.recResFiles.appendChild(li);
  }
  if (!summary.parts.length) {
    const li = document.createElement('li');
    li.textContent = '저장된 파일이 없습니다.';
    el.recResFiles.appendChild(li);
  }
  el.recResSave.textContent = summary.folderName
    ? `📁 ${summary.folderName} 폴더에 ${summary.parts.length}개 파일 자동 저장`
    : `⬇ 브라우저 다운로드로 ${summary.parts.length}개 파일 자동 저장`;
}

function closeRecModal() {
  el.recModal.hidden = true;
  el.app.classList.remove('modal-open');
}

function recReportName(ext) {
  const base = (lastResult && lastResult.summary && lastResult.summary.baseName) || ('fsd-' + formatStamp(new Date()));
  return `${base}-report.${ext}`;
}

function downloadText(text, name, type) {
  try {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { try { a.remove(); URL.revokeObjectURL(url); } catch (e) { /* noop */ } }, 5000);
  } catch (e) {
    toast('리포트를 저장하지 못했어요.', 2400);
  }
}

function recReportJson(res) {
  const { summary, counts, source, offset, at } = res;
  const epoch = (performance.timeOrigin || Date.now()) + summary.startedAt;
  return JSON.stringify({
    app: 'FSD View',
    generatedAt: at.toISOString(),
    recordedAt: new Date(epoch).toISOString(),
    source: source || '',
    target: summary.target === 'scene' ? '3D 화면' : '실제 영상',
    mode: counts.mode,
    modeName: counts.modeTitle || counts.modeName,
    durationMs: summary.durationMs,
    duration: formatClock(summary.durationMs),
    distanceM: res.distanceM,
    distance: formatDistance(res.distanceM),
    distanceTripKind: res.tripKind || 'local',
    distanceOffsetM: offset,
    files: summary.parts.map((p) => ({
      name: p.name, bytes: p.size,
      savedTo: p.status === 'folder' ? `folder:${summary.folderName}` : p.status,
    })),
    counts: {
      buckets: counts.buckets.map((b) => ({ key: b.key, ko: b.ko, count: b.count, unit: b.unit })),
      byLabel: counts.byLabel,
      total: counts.total,
      countedIds: counts.countedIds,
    },
    dedupRule: { by: 'track.id', minObs: COUNT_RULES.minObs, minAgeMs: COUNT_RULES.minAgeMs, minObsForAge: COUNT_RULES.minObsForAge },
  }, null, 2);
}

function recReportText(res) {
  const { summary, counts, source, offset, at } = res;
  const labels = getModeInfo(counts.mode).labels;
  return [
    'FSD View 녹화 결과 리포트',
    `생성 시각: ${at.toLocaleString('ko-KR')}`,
    `녹화 대상: ${summary.target === 'scene' ? '3D 화면' : '실제 영상'}${source ? ` (${source})` : ''}`,
    `인식 모드: ${counts.modeIcon || ''} ${counts.modeTitle || counts.modeName || ''}`.trim(),
    `녹화 시간: ${formatClock(summary.durationMs)}`,
    `총 이동거리(GPS): ${formatDistance(res.distanceM)}`,
    '',
    ...counts.buckets.map((b) => `총 ${b.ko}(중복 제외): ${b.count}${b.unit}`),
    `세부 내역: ${labels.map((l) => `${CLASSES[l].ko} ${counts.byLabel[l] || 0}`).join(' · ')}`,
    `집계 기준: track.id 당 1회, 최소 ${COUNT_RULES.minObs}회 관측 또는 ${COUNT_RULES.minAgeMs / 1000}초 이상 추적`,
    `거리 보정: ${offset > 0 ? '+' : ''}${offset.toFixed(1)}m`,
    '',
    '저장 파일:',
    ...summary.parts.map((p) => `- ${p.name} (${formatBytes(p.size)}) — ${p.status === 'folder' ? `${summary.folderName || '폴더'}에 저장` : p.status === 'download' ? '다운로드' : '저장 실패'}`),
  ].join('\n');
}

// ───────────────────────── 메인 루프 ─────────────────────────
let lastT = performance.now();
let fpsT = lastT, fpsFrames = 0;
let tsCounter = 0;

function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, Math.max(0.001, (now - lastT) / 1000));
  lastT = now;
  try {
    tick(now, dt);
  } catch (e) {
    console.error('[FSD] loop error', e);
  }
}

// 스테이지 비율과 영상 비율이 크게 다르면(세로 화면에 16:9 영상 등) 잘라내지 않고 contain(레터박스)으로 배치
function fitModeFor(aspect) {
  const cw = el.stage.clientWidth, ch = el.stage.clientHeight;
  if (!cw || !ch) return 'cover';
  const ratio = (cw / ch) / aspect;
  const mode = (ratio < 0.62 || ratio > 1.6) ? 'contain' : 'cover';
  el.stage.classList.toggle('fit-contain', mode === 'contain');
  return mode;
}

function tick(now, dt) {
  // FPS
  fpsFrames++;
  if (now - fpsT >= 500) {
    state.fps = Math.round((fpsFrames * 1000) / (now - fpsT));
    fpsFrames = 0; fpsT = now;
  }

  // 폰 송신 미리보기 — 카메라 프리뷰도 캔버스에 직접 그린다
  if (state.screen === 'send' && sendStream && el.sendCanvas) {
    drawVideoFrameToCanvas(el.sendCanvas, sendCanvasCtx, el.sendVideo, 'cover');
  }

  let dets = [];
  let aspect = 16 / 9, frameW = 1280, frameH = 720;
  let tracks = [];
  let fresh = false; // 이번 프레임이 새 검출 결과인지(관측 횟수 obs 증가용)

  if (state.source === 'demo') {
    if (!demo) demo = new DemoDrive();
    demo.update(dt);
    dets = demo.getDetections().filter((d) => isLabelInMode(d.label)); // 현재 모드 대상만
    aspect = demo.W / demo.H; frameW = demo.W; frameH = demo.H;
    tracks = tracker.update(dets, aspect, now, true);
    const fit = fitModeFor(aspect);
    if (state.view !== 'scene' || recNeedsVideoFrames()) {
      drawDemoFrame(fit);
      if (state.view !== 'scene') overlay.draw(tracks, frameW, frameH, fit);
    }
  } else if (state.source === 'remote' && state.remoteCoords) {
    // 무선(좌표만 수신) 모드: 폰이 보낸 트랙(보정된 거리·track.id·obs·age 포함)을 수신측 모드로 걸러 그대로 사용
    tracks = (now - remoteTracksAt) < REMOTE_TRACK_TTL_MS ? remoteTracks.filter((t) => isLabelInMode(t.label)) : [];
  } else if (state.source === 'camera' || state.source === 'file' || state.source === 'remote') {
    const v = el.video;
    if (videoReady && v.readyState >= 2 && v.videoWidth) {
      aspect = v.videoWidth / v.videoHeight;
      frameW = v.videoWidth; frameH = v.videoHeight;
      if (detector.ready) {
        // 인식은 적응형 간격으로 실행(렌더 FPS 확보): 실제 소요시간의 1.15배, 70~450ms
        const gap = v._detInterval || 90;
        if (!v.paused && v.currentTime !== v._lastCT && (now - (v._lastDetT || 0) >= gap || !v._lastDets)) {
          v._lastCT = v.currentTime;
          const ts = Math.max(now, tsCounter + 1);
          tsCounter = ts;
          const t0 = performance.now();
          const d = detector.detect(v, ts);
          const cost = performance.now() - t0;
          v._detInterval = Math.max(70, Math.min(450, cost * 1.15));
          if (d) { v._lastDets = d.filter((x) => isLabelInMode(x.label)); fresh = true; } // 현재 모드 대상만 트래킹
          dets = v._lastDets || [];
        } else {
          // 간격 대기·일시정지·같은 프레임: 마지막 검출 결과 유지
          dets = v._lastDets || [];
        }
      }
      tracks = tracker.update(dets, aspect, now, fresh);
      const fit = fitModeFor(aspect);
      if (state.view !== 'scene') {
        // 후방 카메라: 실제 화면은 캔버스에 직접 그려 WebAPK 검은 화면 문제를 피한다(인식 박스는 그 위 #overlay)
        if (state.source === 'camera') drawVideoFrameToCanvas(el.cameraCanvas, cameraCanvasCtx, v, fit);
        overlay.draw(tracks, frameW, frameH, fit);
      }
    } else {
      tracks = tracker.update([], aspect, now, false);
    }
  } else {
    // 시작 전
    tracks = [];
  }

  // 녹화 중 누적 카운트(중복 제외) — 모든 소스·무선 수신 공통
  lastTracks = tracks;
  if (counter.active) counter.observe(tracks, now);

  // 3D 씬 (입력 소스가 없을 때는 그리지 않음 — 시작·수신대기·송신 화면에서 CPU/배터리 절약)
  // 녹화 대상이 3D 캔버스면 실제 영상 뷰에서도 씬을 계속 그려 캡처가 멈추지 않게 한다.
  scene3d.setTracks(tracks);
  const needScene = state.view !== 'video' || (recorder.recording && recorder.target === 'scene');
  if (needScene && state.source !== 'none') {
    // 데모·영상 파일: 기존 주행 속도 / 후방 카메라·무선: GPS 실측 속도(정차 시 0 → 차선 정지)
    let speed;
    if (state.source === 'demo') speed = 13;
    else if (state.source === 'file') speed = 9;
    else if (state.source === 'remote') speed = speedKmhToMps(remoteSpeedKmh);
    else speed = speedKmhToMps(localSpeedKmh);
    lastDriveSpeedMps = speed;
    scene3d.frame(dt, now / 1000, speed);
  }

  updateStats(tracks);

  // 거리 경고음: 카메라·영상 파일·가상 데모·무선(PC 수신) 모두 같은 tracks를 쓰므로 동일하게 울린다
  let nearestTrack = null;
  for (const t of tracks) {
    if ((t.fade ?? 1) < 0.3) continue;
    if (!nearestTrack || t.dist < nearestTrack.dist) nearestTrack = t;
  }
  updateProxHud(alarm.update(now, nearestTrack));
}

function updateStats(tracks) {
  let vehicles = 0, persons = 0, nearest = Infinity;
  for (const t of tracks) {
    if ((t.fade ?? 1) < 0.3) continue;
    if (t.label === 'person') persons++; else vehicles++;
    if (t.dist < nearest) nearest = t.dist;
  }
  const nearestTxt = nearest === Infinity ? '—' : (nearest < 20 ? nearest.toFixed(1) + 'm' : Math.round(nearest) + 'm');
  const l = state.lastStats;
  const fpsTxt = state.fps ? String(state.fps) : '--';
  if (l.fps !== fpsTxt) { el.statFps.textContent = fpsTxt; l.fps = fpsTxt; }
  if (l.v !== vehicles) { el.statVehicles.textContent = String(vehicles); l.v = vehicles; }
  if (l.p !== persons) { el.statPersons.textContent = String(persons); l.p = persons; }
  if (l.n !== nearestTxt) { el.statNearest.textContent = nearestTxt; l.n = nearestTxt; }
}

// ───────────────────────── 무선 연결: PC 수신 ─────────────────────────
let remoteLatency = null;
let remotePaused = false;

function updateLinkBadge() {
  if (state.source !== 'remote') { el.linkBadge.hidden = true; return; }
  el.linkBadge.hidden = false;
  if (remotePaused) { el.linkBadgeText.textContent = '⏸ 폰에서 일시정지됨'; return; }
  el.linkBadgeText.textContent = '📱 무선 연결됨' + (state.remoteCoords ? ' · 좌표만' : '') + (remoteLatency != null ? ` · 지연 ${remoteLatency}ms` : '');
}

const receiver = new ReceiverLink({
  onCode: (code) => { renderReceiveCode(code); saveHostCode(code); },
  onState: (st, detail, message) => onReceiverState(st, detail, message),
  onStream: (stream) => { if (stream) startRemote(stream); else stopRemote(); },
  onLatency: (ms) => { remoteLatency = ms; updateLinkBadge(); },
  onPause: (paused) => { remotePaused = !!paused; updateLinkBadge(); },
  onTracks: (list) => receiveRemoteTracks(list),
  onCoords: (on) => { if (on) startRemoteCoords(); else stopRemoteCoords(); },
  onSpeed: (kmh) => {
    const v = Number(kmh);
    remoteSpeedKmh = Number.isFinite(v) && v > 0 ? v : 0;
    updateSpeedUI();
  },
  onPos: (lat, lon, acc) => {
    // 무선 수신: 녹화 중 폰 GPS 좌표를 PC가 누적(같은 Haversine 규칙)
    if (recorder.recording && state.source === 'remote') remoteTrip.addPoint(lat, lon, acc, performance.now());
  },
});

// ───────────────────────── 무선 연결: 좌표만 수신(3D 전용) 모드 ─────────────────────────
// 폰이 '📷 영상도 함께 전송'을 끄면 영상 대신 트랙 좌표(보정된 거리·track.id·obs·age·missed)만 보낸다.
// PC는 그 좌표를 그대로 3D 씬과 중복 제외 카운터에 넣는다(거리 보정은 송신측에서 한 번만 적용됨).
const REMOTE_TRACK_TTL_MS = 1500;
let remoteTracks = [];
let remoteTracksAt = 0;

function receiveRemoteTracks(list) {
  if (!Array.isArray(list)) return;
  const out = [];
  for (const t of list) {
    if (!t || t.id == null || !CLASSES[t.label] || !t.box) continue;
    out.push({
      id: t.id, label: t.label, score: Number(t.score) || 0,
      box: { x: Number(t.box.x) || 0, y: Number(t.box.y) || 0, w: Number(t.box.w) || 0, h: Number(t.box.h) || 0 },
      cx: Number(t.cx) || 0, cy: Number(t.cy) || 0,
      dist: Number(t.dist) || 0, lat: Number(t.lat) || 0,
      fade: t.fade == null ? 1 : Number(t.fade),
      hits: Number(t.hits) || 0, obs: Number(t.obs ?? t.hits) || 0, missed: Number(t.missed) || 0, age: Number(t.age) || 0,
    });
  }
  out.sort((a, b) => a.dist - b.dist);
  remoteTracks = out;
  remoteTracksAt = performance.now();
}

function startRemoteCoords() {
  if (recorder.recording) stopRecording();
  stopSpeedTracking();
  remoteSpeedKmh = 0;
  stopCamera(); stopFile();
  resetPipeline();
  state.source = 'remote';
  state.remoteCoords = true;
  remoteTracks = []; remoteTracksAt = 0;
  showScreen(null);
  setSourceUI();
  applyView('scene');
  // 로컬 파일·카메라 영상이 남아 있지 않도록 정리
  el.video.onloadedmetadata = null;
  el.video.onerror = null;
  el.video.removeAttribute('src');
  try { el.video.pause(); } catch (e) { /* noop */ }
  el.video.srcObject = null;
  videoReady = false;
  remotePaused = false; remoteLatency = null;
  updateLinkBadge();
  setBadge('ready', '무선 좌표 수신');
  requestWake(true, true);
  syncRecUI();
  toast('📱 폰과 연결됨 — 좌표만 수신(영상 미전송, 3D 전용). 3D 화면 녹화가 가능해요.', 2800);
}

function stopRemoteCoords() {
  if (!(state.source === 'remote' && state.remoteCoords)) return;
  state.source = 'none';
  state.remoteCoords = false;
  remoteSpeedKmh = 0;
  remoteTracks = []; remoteTracksAt = 0;
  resetPipeline();
  setSourceUI();
  setBadge('', 'AI 대기');
  remotePaused = false; remoteLatency = null;
  el.linkBadge.hidden = true;
  syncRecUI();
}

function renderReceiveCode(code) {
  const digits = String(code || '----').split('');
  el.receiveCode.innerHTML = '';
  for (const d of digits) {
    const s = document.createElement('span');
    s.textContent = d;
    el.receiveCode.appendChild(s);
  }
  const url = senderUrlForCode(code);
  el.receiveUrl.textContent = url.replace(/^https?:\/\//, '');
  drawQR(url);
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
    console.warn('[FSD] QR 생성 실패', e);
    el.qrLoading.hidden = false;
    el.qrLoading.textContent = 'QR를 만들지 못했어요 — 코드를 직접 입력하세요';
  }
}

function setReceiveStatus(kind, text) {
  el.receiveStatus.className = 'receive-status ' + kind;
  el.receiveStatusText.textContent = text;
}

function onReceiverState(st, detail, message) {
  switch (st) {
    case 'opening':
      setReceiveStatus('waiting', '연결 중계 서버에 접속하는 중…');
      break;
    case 'reconnecting':
      setReceiveStatus('waiting', '중계 서버에 다시 연결하는 중…');
      break;
    case 'waiting':
      if (detail === 'hangup') {
        showScreen('receive');
        setReceiveStatus('waiting', '📱 폰 연결을 다시 기다리는 중… (같은 코드로 다시 연결할 수 있어요)');
      } else {
        setReceiveStatus('waiting', '📱 폰 연결을 기다리는 중…');
      }
      break;
    case 'connecting':
      setReceiveStatus('connecting', '📱 폰과 연결 중…');
      break;
    case 'connected':
      setReceiveStatus('connecting', '연결됨 — 3D 화면 준비 중…');
      break;
    case 'disconnected':
      showScreen('receive');
      if (detail === 'phone-hangup' || detail === 'bye') {
        setReceiveStatus('warn', '📴 폰에서 연결을 끊었어요 — 같은 코드로 다시 연결할 수 있어요');
      } else if (detail === 'ice-failed' || detail === 'answer-failed') {
        setReceiveStatus('warn', '⚠️ 영상 연결에 실패했어요 — 네트워크(NAT·방화벽) 때문에 폰과 직접 연결되지 않았어요. 같은 Wi‑Fi에서 다시 시도해 주세요.');
      } else if (detail === 'ice-lost' || detail === 'ctl-closed' || detail === 'closed' || detail === 'call-error' || detail === 'ended') {
        setReceiveStatus('warn', '📴 폰과의 연결이 끊어졌어요 — Wi‑Fi 상태를 확인하고 같은 코드로 다시 연결하세요');
      } else {
        setReceiveStatus('warn', '📴 폰과의 연결이 끊어졌어요 — 같은 코드로 다시 연결할 수 있어요');
      }
      break;
    case 'timeout':
      showScreen('receive');
      setReceiveStatus('warn', message || '⚠️ 연결 시간이 초과됐어요. 폰 화면에서 코드를 확인한 뒤 다시 연결해 주세요.');
      break;
    case 'error':
      showScreen('receive');
      setReceiveStatus('error', message || '연결 중 문제가 생겼어요.');
      break;
    default:
      break;
  }
}

function openReceive() {
  showScreen('receive');
  setReceiveStatus('waiting', '연결 중계 서버에 접속하는 중…');
  el.qrLoading.hidden = false;
  el.qrLoading.textContent = 'QR 준비 중…';
  el.linkBadge.hidden = true;
  // 저장해 둔 고정 코드로 대기 (없으면 새로 발급 → onCode 에서 저장)
  receiver.start({ newCode: false, code: loadSavedHostCode() });
}

function startRemote(stream) {
  if (recorder.recording) stopRecording();
  stopSpeedTracking();
  remoteSpeedKmh = 0;
  stopCamera(); stopFile();
  resetPipeline();
  state.source = 'remote';
  state.remoteCoords = false;
  remoteTracks = []; remoteTracksAt = 0;
  showScreen(null);
  setSourceUI();
  applyView('scene');
  // 로컬 파일/카메라 스트림이 남아 있지 않도록 정리하고 무선 스트림을 붙인다
  el.video.onloadedmetadata = null;
  el.video.onerror = null;
  el.video.removeAttribute('src');
  el.video.loop = false;
  el.video.muted = true;
  el.video.playsInline = true;
  el.video.srcObject = stream;
  el.video._lastDets = null;
  el.video._lastCT = -1;
  el.video._lastDetT = 0;
  videoReady = false;
  const markReady = () => { videoReady = true; };
  el.video.onloadedmetadata = markReady;
  if (el.video.readyState >= 2 && el.video.videoWidth) videoReady = true;
  el.video.play().then(markReady).catch(() => markReady());
  remotePaused = false; remoteLatency = null;
  updateLinkBadge();
  setBadge('loading', 'AI 로딩 중…');
  ensureDetector();
  requestWake(true, true);
  toast('📱 폰 카메라 연결됨 — 실시간 3D 시각화 시작', 2600);
}

function stopRemote() {
  if (state.source !== 'remote') return;
  state.source = 'none';
  state.remoteCoords = false;
  remoteSpeedKmh = 0;
  remoteTracks = []; remoteTracksAt = 0;
  videoReady = false;
  el.video.onloadedmetadata = null;
  try { el.video.pause(); } catch (e) { /* noop */ }
  el.video.srcObject = null;
  el.video.removeAttribute('src');
  el.video._lastDets = null;
  resetPipeline();
  setSourceUI();
  setBadge('', 'AI 대기');
  remotePaused = false; remoteLatency = null;
  el.linkBadge.hidden = true;
}

// ───────────────────────── 무선 연결: 폰 송신 ─────────────────────────
let sender = null;
let sendStream = null;
const sendState = { status: 'idle', latency: null, paused: false, code: '' };

function showSendMsg(text, kind = 'info') {
  el.sendMsg.textContent = text || '';
  el.sendMsg.className = 'send-msg' + (kind && text ? ' ' + kind : '');
}

function showSendStep(step) {
  const live = step === 'live';
  el.sendEntry.hidden = live;
  el.sendLive.hidden = !live;
  el.sendScreen.classList.toggle('live', live);
}

function updateSendConnect() {
  el.sendConnect.disabled = !isValidCode(el.sendCode.value);
}

function updateSendPill() {
  const pill = el.sendStatus;
  pill.classList.remove('connecting', 'connected', 'paused');
  if (sendState.status === 'connected') {
    if (sendState.paused) {
      pill.classList.add('paused');
      el.sendStatusText.textContent = '일시정지됨 — 전송 멈춤' + (sendState.latency != null ? ` · 지연 ${sendState.latency}ms` : '');
    } else {
      pill.classList.add('connected');
      el.sendStatusText.textContent = '다른 기기에 연결됨' + (sendState.latency != null ? ` · 지연 ${sendState.latency}ms` : '');
    }
  } else if (sendState.status === 'connecting') {
    pill.classList.add('connecting');
    el.sendStatusText.textContent = '다른 기기 연결 중…';
  } else {
    pill.classList.add('connecting');
    el.sendStatusText.textContent = '연결 준비 중…';
  }
}

function openSend(prefill = '') {
  showSendStep('entry');
  showSendMsg('', 'info');
  let code = isValidCode(prefill) ? normalizeCode(prefill) : '';
  let remembered = false;
  if (!code) {
    const last = loadLastTarget();
    if (last) { code = last; remembered = true; }
  }
  if (code) el.sendCode.value = code;
  if (el.sendRemember) {
    el.sendRemember.hidden = !remembered;
    if (remembered && el.sendRememberCode) el.sendRememberCode.textContent = code;
  }
  updateSendConnect();
  showScreen('send');
}

function cameraErrorText(err) {
  const name = err && err.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return '카메라 권한이 거부됐어요. 브라우저 주소창의 카메라 권한을 허용해 주세요.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return '사용할 수 있는 카메라를 찾지 못했어요.';
  if (name === 'NotReadableError') return '카메라가 다른 앱에서 사용 중이에요. 다른 앱을 닫고 다시 시도해 주세요.';
  return name ? `카메라 오류: ${name}` : '카메라를 열지 못했어요.';
}

function stopSendStream() {
  if (sendStream) { sendStream.getTracks().forEach((t) => { try { t.stop(); } catch (e) { /* noop */ } }); sendStream = null; }
  try { el.sendVideo.pause(); } catch (e) { /* noop */ }
  el.sendVideo.srcObject = null;
  clearCanvas(el.sendCanvas, sendCanvasCtx);
  if (state.source !== 'camera') stopSpeedTracking();
  updateSpeedUI();
}

function teardownSender(sendBye = false) {
  const s = sender;
  sender = null;
  stopCoordSender();
  if (!s) return;
  try { if (sendBye) s.hangup('phone-hangup'); else s.stop(); } catch (e) { /* noop */ }
}

// ───────────────────────── 무선 송신: 좌표만 전송(3D 전용) 모드 ─────────────────────────
// '📷 영상도 함께 전송'을 끄면 카메라 영상은 PC로 보내지 않고,
// 폰에서 직접 인식한 트랙 좌표(보정된 거리·track.id·obs·age)만 제어 채널로 보낸다.
let coordTimer = 0;
let coordDetector = null;
let coordTracker = null;
const r4 = (n) => Math.round((Number(n) || 0) * 10000) / 10000;

function stopCoordSender() {
  clearInterval(coordTimer);
  coordTimer = 0;
}

function startCoordSender() {
  stopCoordSender();
  if (!coordDetector) coordDetector = new Detector();
  if (!coordTracker) coordTracker = new Tracker();
  coordTracker.reset();
  if (el.sendVideo) el.sendVideo._lastRemoteDets = null;
  el.sendHint.textContent = 'AI 준비 중… (좌표만 전송 · 영상 미전송)';
  coordDetector.load((msg) => { if (sender) el.sendHint.textContent = msg + ' (좌표만 전송)'; })
    .then(() => { if (sender) el.sendHint.textContent = '좌표만 전송 중 — 받는 기기에서 3D 화면으로 표시됩니다'; })
    .catch(() => { if (sender) el.sendHint.textContent = 'AI 모델을 불러오지 못해 좌표를 보낼 수 없어요'; });
  let tsCounter = 0;
  let busy = false;
  coordTimer = setInterval(() => {
    if (!sender || busy || !coordDetector.ready) return;
    const v = el.sendVideo;
    if (!v || !v.videoWidth || v.readyState < 2 || v.paused) return;
    busy = true;
    try {
      const now = performance.now();
      const ts = Math.max(now, tsCounter + 1);
      tsCounter = ts;
      const d = coordDetector.detect(v, ts);
      // detect()가 null을 돌려줄 때(일시적 오류 등) → 빈 배열로 덮어쓰지 말고 직전 검출을 유지(PC 박스가 깜빡 사라지지 않게)
      if (d) v._lastRemoteDets = d;
      const dets = v._lastRemoteDets || [];
      const tracks = coordTracker.update(dets, v.videoWidth / v.videoHeight, now, !!d);
      sender.sendTracks(tracks.map((t) => ({
        id: t.id, label: t.label, score: Math.round((t.score || 0) * 100) / 100,
        box: { x: r4(t.box.x), y: r4(t.box.y), w: r4(t.box.w), h: r4(t.box.h) },
        cx: r4(t.cx), cy: r4(t.cy),
        dist: Math.round((t.dist || 0) * 100) / 100, lat: Math.round((t.lat || 0) * 100) / 100,
        fade: Math.round((t.fade ?? 1) * 100) / 100,
        hits: t.hits, obs: t.obs ?? t.hits, missed: t.missed, age: Math.round(t.age || 0),
      })));
    } catch (e) { /* noop */ }
    busy = false;
  }, 300);
}

function resetSendUiState() {
  sendState.status = 'idle';
  sendState.latency = null;
  sendState.paused = false;
  el.sendPause.classList.remove('paused');
  el.sendPause.innerHTML = '⏸ <span>일시정지</span>';
  el.sendHint.hidden = false;
  el.sendHint.textContent = '받는 기기에서 3D 화면을 확인하세요';
  updateSendPill();
}

function endSendSession(msg, kind = 'info') {
  teardownSender(false);
  stopSendStream();
  requestWake(false);
  resetSendUiState();
  showSendStep('entry');
  showSendMsg(msg, kind);
  updateSendConnect();
}

function onSenderState(st, detail, message) {
  if (st === 'opening' || st === 'connecting') {
    sendState.status = 'connecting';
    updateSendPill();
  } else if (st === 'connected') {
    sendState.status = 'connected';
    sendState.latency = null;
    updateSendPill();
    el.sendHint.textContent = (sender && sender.sendVideo === false)
      ? '좌표만 전송 중 — 받는 기기에서 3D 화면으로 표시됩니다'
      : '다른 기기에 연결됨 — 받는 기기에서 3D 화면을 확인하세요';
    saveLastTarget(sendState.code || normalizeCode(el.sendCode.value)); // 다음 접속 때 자동 입력
  } else if (st === 'ended') {
    let msg = '📴 다른 기기와의 연결이 끊어졌어요. 다시 연결하려면 「연결하기」를 누르세요.';
    if (detail === 'pc-hangup' || detail === 'bye') msg = '📴 받는 기기에서 연결을 끊었어요. 다시 연결하려면 「연결하기」를 누르세요.';
    endSendSession(msg, 'warn');
  } else if (st === 'error') {
    endSendSession(message || '연결하지 못했어요. 코드를 확인하고 다시 시도해 주세요.', 'error');
  }
}

async function connectSend() {
  const code = normalizeCode(el.sendCode.value);
  if (!isValidCode(code)) { showSendMsg('4자리 숫자 코드를 입력해 주세요.', 'warn'); el.sendCode.focus(); return; }
  sendState.code = code;
  if (!hasPeerJS()) { showSendMsg('무선 연결 라이브러리(PeerJS)를 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.', 'error'); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showSendMsg('이 브라우저에서는 카메라를 열 수 없어요. HTTPS 주소인지 확인해 주세요.', 'error');
    return;
  }
  el.sendConnect.disabled = true;
  showSendMsg('📷 카메라를 준비하는 중…', 'info');
  teardownSender(false);
  stopSendStream();

  const tries = [
    { audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } },
    { audio: false, video: { facingMode: 'environment' } },
    { audio: false, video: true },
  ];
  let err = null;
  for (const c of tries) {
    try { sendStream = await navigator.mediaDevices.getUserMedia(c); err = null; break; } catch (e) { err = e; }
  }
  if (!sendStream) {
    showSendMsg(cameraErrorText(err), 'error');
    updateSendConnect();
    return;
  }
  const vt = sendStream.getVideoTracks()[0];
  if (vt) {
    try { vt.contentHint = 'motion'; } catch (e) { /* noop */ }
    vt.addEventListener('ended', () => {
      if (sender) endSendSession('카메라가 종료됐어요. 다시 연결하려면 「연결하기」를 누르세요.', 'warn');
    });
  }

  // 송신 중 화면 (카메라 프리뷰 + 상태/제어)
  showSendMsg('', 'info');
  showSendStep('live');
  el.sendVideo.setAttribute('playsinline', '');
  el.sendVideo.setAttribute('webkit-playsinline', '');
  el.sendVideo.playsInline = true;
  el.sendVideo.muted = true;
  el.sendVideo.autoplay = true;
  el.sendVideo.srcObject = sendStream;
  try { await el.sendVideo.play(); } catch (e) { /* noop */ }
  el.sendCodeMini.textContent = code;
  resetSendUiState();
  sendState.status = 'connecting';
  updateSendPill();
  requestWake(true, true);
  startSpeedTracking(); // 폰 GPS 실측 속도 → PC 3D 차선 흐름에 반영
  updateSpeedUI();

  sender = new SenderLink({
    onState: onSenderState,
    onLatency: (ms) => {
      sendState.latency = ms;
      if (sendState.status === 'connected') updateSendPill();
    },
  });
  // '📷 영상도 함께 전송' 토글: 켜면 카메라 영상(WebRTC peer.call), 끄면 좌표만(3D 전용)
  const withVideo = !el.sendVideoToggle || el.sendVideoToggle.checked;
  if (withVideo) {
    sender.start(code, sendStream);
  } else {
    sender.start(code, sendStream, { video: false });
    startCoordSender();
  }
}

function hangupSend(msg) {
  teardownSender(true);
  stopSendStream();
  requestWake(false);
  resetSendUiState();
  showSendStep('entry');
  showSendMsg(msg, 'info');
  updateSendConnect();
}

function leaveLinkScreens() {
  // 다른 입력 소스(카메라·파일·데모)로 넘어갈 때 무선 연결 화면을 정리
  if (state.screen === 'send' || sender || sendStream) {
    teardownSender(true);
    stopSendStream();
    resetSendUiState();
    showSendStep('entry');
  }
  if (receiver.state !== 'idle' || state.screen === 'receive') receiver.stop();
  el.linkBadge.hidden = true;
  if (state.screen !== null) showScreen(null);
}

// 검증·디버깅용 참조 (앱 동작과 무관)
window.__fsd = {
  receiver, state, alarm, counter, recorder,
  getSender: () => sender, getSendState: () => sendState,
  getDistOffset: () => getDistanceOffset(), setDistOffset: (v) => { const n = setDistanceOffset(v); saveDistOffset(); syncCalibUI(); return n; },
  getRemoteTracks: () => remoteTracks,
  getTracks: () => lastTracks,
  getSpeed: () => ({ localKmh: localSpeedKmh, remoteKmh: remoteSpeedKmh, laneMps: lastDriveSpeedMps }),
  getTrip: () => ({ localM: localTrip.distanceM, remoteM: remoteTrip.distanceM, activeM: activeTrip ? activeTrip.distanceM : 0, kind: activeTripKind }),
  trips: { local: localTrip, remote: remoteTrip },
  getMode: () => getMode(), setMode: (id, opts) => applyMode(id, opts), MODES,
  getDetectorInfo: () => ({ model: detector.model, ready: detector.ready, delegate: detector.delegate, loading: !!detector.loading }),
  startRecording, stopRecording,
};
let lastTracks = [];

// ───────────────────────── 이벤트 연결 ─────────────────────────
el.startReceive.addEventListener('click', openReceive);
el.startSend.addEventListener('click', () => openSend());
el.receiveBack.addEventListener('click', () => { receiver.stop(); showScreen('start'); });
el.receiveNew.addEventListener('click', () => { el.qrLoading.hidden = false; el.qrLoading.textContent = 'QR 준비 중…'; receiver.start({ newCode: true }); });
el.receiveCopy.addEventListener('click', async () => {
  const code = receiver.code || el.receiveCode.textContent.replace(/\D/g, '');
  if (!isValidCode(code)) return;
  try { await navigator.clipboard.writeText(senderUrlForCode(code)); toast('폰에서 열 주소를 복사했어요', 2000); }
  catch (e) { toast('복사할 수 없어요 — 4자리 코드를 폰에 직접 입력해 주세요.', 2600); }
});
el.btnHangup.addEventListener('click', () => { if (state.source === 'remote') receiver.disconnect(); });

el.sendBack.addEventListener('click', () => {
  if (sendState.status !== 'idle' || sendStream) { teardownSender(true); stopSendStream(); requestWake(false); resetSendUiState(); showSendStep('entry'); }
  showScreen('start');
});
el.sendCode.addEventListener('input', () => {
  const digits = el.sendCode.value.replace(/\D/g, '').slice(0, 4);
  if (digits !== el.sendCode.value) el.sendCode.value = digits;
  updateSendConnect();
});
el.sendCode.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !el.sendConnect.disabled) { e.preventDefault(); el.sendConnect.click(); }
});
el.sendConnect.addEventListener('click', connectSend);
el.sendPause.addEventListener('click', () => {
  if (!sender || !sendStream) return;
  sendState.paused = !sendState.paused;
  sender.setPaused(sendState.paused);
  el.sendPause.classList.toggle('paused', sendState.paused);
  el.sendPause.innerHTML = sendState.paused ? '▶ <span>다시 보내기</span>' : '⏸ <span>일시정지</span>';
  el.sendHint.textContent = sendState.paused ? '일시정지 중 — 받는 기기 화면이 멈춰 보여요' : '다른 기기에 연결됨 — 받는 기기에서 3D 화면을 확인하세요';
  updateSendPill();
});
el.sendStop.addEventListener('click', () => {
  const wasConnected = sendState.status === 'connected';
  hangupSend(wasConnected ? '연결을 끊었어요. 다시 연결하려면 「연결하기」를 누르세요.' : '연결을 취소했어요.');
});
window.addEventListener('pagehide', () => {
  if (sender) { try { teardownSender(true); } catch (e) { /* noop */ } }
  if (receiver.state !== 'idle') { try { receiver.stop(); } catch (e) { /* noop */ } }
});

// 거리 경고음: 토글 버튼·거리 칩·첫 상호작용 잠금 해제
el.btnAlarm.addEventListener('click', () => { alarm.toggleByUser(); });
el.distChips.forEach((c) => c.addEventListener('click', () => {
  const d = Number(c.dataset.dist);
  if (alarm.enabled && !alarm.unlocked) { alarm.setThreshold(d); alarm.unlock({ confirm: true }); }
  else alarm.setThreshold(d, { preview: true });
}));
window.addEventListener('pointerdown', (e) => {
  const t = e.target;
  if (t && t.closest && t.closest('#btnAlarm, .dist-chip')) return; // 버튼 자체 클릭은 toggleByUser·칩 핸들러가 처리
  unlockAlarmFromGesture();
}, { capture: true, passive: true });
window.addEventListener('keydown', (e) => {
  if (!e.isTrusted || e.key === 'a' || e.key === 'A') return;
  unlockAlarmFromGesture();
}, { capture: true });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && alarm.enabled && alarm.ctx && alarm.ctx.state !== 'running') {
    alarm.unlock({ confirm: false });
  }
});

// 상황별 인식 모드 칩 (🚗 주행 / 🐾 돌봄 / 🏪 매장)
el.modeChips.forEach((c) => c.addEventListener('click', () => applyMode(c.dataset.mode)));

// 거리 보정 스텝퍼(기본 -1.5m, 0.5m 단위, -3.0m ~ +3.0m)
if (el.calibMinus) el.calibMinus.addEventListener('click', () => stepDistOffset(-1));
if (el.calibPlus) el.calibPlus.addEventListener('click', () => stepDistOffset(1));
if (el.calibVal) el.calibVal.addEventListener('click', resetDistOffset);

// 녹화 컨트롤
el.btnRec.addEventListener('click', () => { if (recorder.recording) stopRecording(); else startRecording(); });
el.recTargetChips.forEach((c) => c.addEventListener('click', () => { setRecTarget(c.dataset.rectarget); syncRecUI(); }));
if (el.recPart) {
  el.recPart.addEventListener('change', () => {
    recorder.setPartMinutes(Number(el.recPart.value) || 5);
    toast(`분할 저장 간격: ${el.recPart.value}분마다 새 파일`, 1800);
  });
}
if (el.btnFolder) {
  el.btnFolder.addEventListener('click', async () => {
    if (!supportsFolder()) { toast('이 브라우저는 폴더 지정을 지원하지 않아요 — 녹화 파일은 다운로드로 저장됩니다.', 2800); return; }
    try {
      const name = await recorder.chooseFolder();
      syncRecUI();
      toast(`📁 저장 폴더: ${name} — 녹화 파일이 이 폴더에 자동 저장됩니다`, 2600);
    } catch (e) {
      if (e && e.name === 'AbortError') return; // 사용자가 취소
      if (e && e.message === 'denied') toast('폴더 쓰기 권한이 필요해요. 다시 시도해 주세요.', 2600);
      else toast('저장 폴더를 지정하지 못했어요 — 다운로드로 저장됩니다.', 2600);
    }
  });
}
el.recOk.addEventListener('click', closeRecModal);
el.recModalClose.addEventListener('click', closeRecModal);
el.recModal.addEventListener('click', (e) => { if (e.target === el.recModal) closeRecModal(); });
el.recSaveJson.addEventListener('click', () => {
  if (!lastResult) return;
  downloadText(recReportJson(lastResult), recReportName('json'), 'application/json');
  toast('📄 JSON 리포트를 저장했어요', 1800);
});
el.recSaveTxt.addEventListener('click', () => {
  if (!lastResult) return;
  downloadText(recReportText(lastResult), recReportName('txt'), 'text/plain;charset=utf-8');
  toast('📝 텍스트 리포트를 저장했어요', 1800);
});

el.btnView.addEventListener('click', cycleView);
el.btnFull.addEventListener('click', toggleFullscreen);
el.btnWake.addEventListener('click', () => requestWake(!state.wakeWanted));

el.startCamera.addEventListener('click', startCamera);
el.startDemo.addEventListener('click', startDemo);
el.startFile.addEventListener('click', () => el.fileInput.click());
el.btnPick.addEventListener('click', () => el.fileInput.click());
el.fileInput.addEventListener('change', () => {
  const f = el.fileInput.files && el.fileInput.files[0];
  if (f) startFile(f);
  el.fileInput.value = '';
});

el.chips.forEach((chip) => {
  chip.addEventListener('click', () => {
    const s = chip.dataset.source;
    if (s === 'camera') startCamera();
    else if (s === 'demo') startDemo();
    else if (s === 'file') el.fileInput.click();
  });
});

el.btnPlay.addEventListener('click', () => {
  const v = el.video;
  if (state.source !== 'file') return;
  if (v.paused) v.play().then(updatePlayBtn).catch(() => {}); else v.pause();
  updatePlayBtn();
});
el.video.addEventListener('play', updatePlayBtn);
el.video.addEventListener('pause', updatePlayBtn);
el.stage.addEventListener('click', () => {
  if (state.source === 'file' && el.video.paused) el.video.play().then(updatePlayBtn).catch(() => {});
});

// 드래그 앤 드롭
let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) {
    dragDepth++;
    el.app.classList.add('dragging');
    e.preventDefault();
  }
});
window.addEventListener('dragover', (e) => {
  if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault();
});
window.addEventListener('dragleave', (e) => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) el.app.classList.remove('dragging');
});
window.addEventListener('drop', (e) => {
  dragDepth = 0;
  el.app.classList.remove('dragging');
  const files = e.dataTransfer && e.dataTransfer.files;
  if (files && files.length) {
    e.preventDefault();
    const f = [...files].find((x) => (x.type && x.type.startsWith('video/')) || MIME_RE.test(x.name || '')) || files[0];
    startFile(f);
  }
});

// 키보드
window.addEventListener('keydown', (e) => {
  if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
  if (e.key === 'Escape') {
    if (!el.recModal.hidden) { closeRecModal(); return; }
    if (state.screen === 'receive') el.receiveBack.click();
    else if (state.screen === 'send' && sendState.status === 'idle' && !sendStream) el.sendBack.click();
    return;
  }
  if (state.screen === 'send') return;
  if (e.key === '1') applyView('scene');
  else if (e.key === '2') applyView('video');
  else if (e.key === '3') applyView('split');
  else if (e.key === 'v' || e.key === 'V') cycleView();
  else if (e.key === 'a' || e.key === 'A') alarm.toggleByUser();
  else if (e.key === 'm' || e.key === 'M') cycleMode();
  else if (e.key === 'r' || e.key === 'R') { if (recorder.recording) stopRecording(); else startRecording(); }
  else if (e.key === 'f' || e.key === 'F') toggleFullscreen();
  else if (e.key === ' ') {
    if (state.source === 'file') { e.preventDefault(); el.btnPlay.click(); }
  }
});

window.addEventListener('resize', handleResize);
window.addEventListener('orientationchange', () => setTimeout(handleResize, 200));
if (window.ResizeObserver) {
  new ResizeObserver(() => handleResize()).observe(el.app);
}

// 시작
loadDistOffset();
syncCalibUI();
loadMode();
syncModeUI();
syncAlarmUI();
setSourceUI();
applyView('scene');
handleResize();
setBadge('', 'AI 대기');
showScreen('start');
recorder.setPartMinutes(Number(el.recPart && el.recPart.value) || 5);
syncRecUI();
requestAnimationFrame((t) => { lastT = t; fpsT = t; requestAnimationFrame(loop); });

// QR 스캔으로 열린 경우: ?send=3842 → 폰 송신 화면에 코드가 채워진 채로 바로 열기
const urlSendCode = parseSendCodeFromUrl();
if (urlSendCode) openSend(urlSendCode);

// PWA 서비스 워커 — 새 워커가 제어를 넘겨받으면(controllerchange) 한 번 자동 리로드해 홈 화면 설치 앱도 바로 새 버전을 받는다
if ('serviceWorker' in navigator) {
  let swReloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (swReloading) return;
    swReloading = true;
    location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js?v=17')
      .then((reg) => reg.update().catch(() => {}))
      .catch((e) => console.warn('[FSD] SW 등록 실패', e));
  });
}
