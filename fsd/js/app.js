// FSD View — 메인 컨트롤러
//  입력 소스: 후방 카메라 / 영상 파일(드래그·선택) / 가상 데모
//  화면 전환: 3D 화면 ↔ 실제 영상(인식 박스) ↔ 분할(PIP)
import { Scene3D } from './scene3d.js';
import { Tracker } from './tracker.js';
import { Overlay } from './overlay.js';
import { Detector } from './detector.js';
import { DemoDrive } from './demo.js';
import { CLASSES } from './config.js';
import { ProximityAlarm, ALARM_LIMITS } from './audio.js';
import {
  ReceiverLink, SenderLink, isValidCode, parseSendCodeFromUrl, senderUrlForCode, hasPeerJS, normalizeCode,
} from './link.js';

const $ = (id) => document.getElementById(id);
const el = {
  app: $('app'), scene: $('scene'), stage: $('cameraStage'), video: $('video'),
  demoCanvas: $('demoCanvas'), overlay: $('overlay'), pipTagText: $('pipTagText'),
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
  sendConnect: $('sendConnect'), sendMsg: $('sendMsg'), sendLive: $('sendLive'), sendVideo: $('sendVideo'),
  sendStatus: $('sendStatus'), sendStatusText: $('sendStatusText'), sendCodeMini: $('sendCodeMini'),
  sendHint: $('sendHint'), sendPause: $('sendPause'), sendStop: $('sendStop'),
  fileInput: $('fileInput'), toast: $('toast'),
  proxHud: $('proxHud'), proxHudMain: $('proxHudMain'), proxHudSub: $('proxHudSub'),
  btnAlarm: $('btnAlarm'), btnAlarmIcon: $('btnAlarmIcon'), btnAlarmLabel: $('btnAlarmLabel'),
  distChips: [...document.querySelectorAll('.dist-chip[data-dist]')],
  chips: [...document.querySelectorAll('.chip[data-source]')],
};

const state = {
  source: 'none',     // none | camera | file | demo | remote(무선 폰 카메라)
  view: 'scene',      // scene | video | split
  screen: 'start',    // start | receive | send | none (덮어쓰는 화면)
  wakeWanted: false,
  fps: 0,
  lastStats: { fps: '', v: '', p: '', n: '' },
};

const VIEWS = [
  { id: 'scene', icon: '◈', label: '3D 화면', next: '실제 영상' },
  { id: 'video', icon: '▣', label: '실제 영상', next: '분할(PIP)' },
  { id: 'split', icon: '◫', label: '분할(PIP)', next: '3D 화면' },
];
const SOURCE_TAG = { camera: '후방 카메라', file: '영상 파일', demo: '가상 데모', remote: '폰 무선 카메라' };
const MIME_RE = /\.(mp4|webm|mov|m4v|mkv|ogv)$/i;

const scene3d = new Scene3D(el.scene);
const tracker = new Tracker();
const overlay = new Overlay(el.overlay);
const detector = new Detector();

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

async function startCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    toast('이 브라우저에서는 카메라를 열 수 없어요. HTTPS 주소인지 확인해 주세요.');
    return;
  }
  leaveLinkScreens();
  stopFile();
  stopCamera();
  resetPipeline();
  state.source = 'camera';
  setSourceUI();
  applyView(state.view);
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
    toast(msg + ' — 영상 파일이나 가상 데모로 테스트해 보세요.', 4200);
    state.source = 'none';
    setSourceUI();
    showScreen('start');
    setBadge('', 'AI 대기');
    return;
  }
  el.video.srcObject = stream;
  el.video.loop = false;
  el.video.muted = true;
  videoReady = false;
  try { await el.video.play(); videoReady = true; } catch (e) { videoReady = true; }
  requestWake(true, true);
  ensureDetector();
}

function startDemo() {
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

  let dets = [];
  let aspect = 16 / 9, frameW = 1280, frameH = 720;
  let tracks = [];

  if (state.source === 'demo') {
    if (!demo) demo = new DemoDrive();
    demo.update(dt);
    dets = demo.getDetections();
    aspect = demo.W / demo.H; frameW = demo.W; frameH = demo.H;
    tracks = tracker.update(dets, aspect, now);
    const fit = fitModeFor(aspect);
    if (state.view !== 'scene') {
      drawDemoFrame(fit);
      overlay.draw(tracks, frameW, frameH, fit);
    }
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
          if (d) v._lastDets = d;
          dets = v._lastDets || [];
        } else {
          // 간격 대기·일시정지·같은 프레임: 마지막 검출 결과 유지
          dets = v._lastDets || [];
        }
      }
      tracks = tracker.update(dets, aspect, now);
      const fit = fitModeFor(aspect);
      if (state.view !== 'scene') {
        overlay.draw(tracks, frameW, frameH, fit);
      }
    } else {
      tracks = tracker.update([], aspect, now);
    }
  } else {
    // 시작 전
    tracks = [];
  }

  // 3D 씬 (입력 소스가 없을 때는 그리지 않음 — 시작·수신대기·송신 화면에서 CPU/배터리 절약)
  scene3d.setTracks(tracks);
  if (state.view !== 'video' && state.source !== 'none') {
    const speed = state.source === 'demo' ? 13 : (state.source === 'file' ? 9 : (state.source === 'remote' ? 8 : 5));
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
  el.linkBadgeText.textContent = '📱 무선 연결됨' + (remoteLatency != null ? ` · 지연 ${remoteLatency}ms` : '');
}

const receiver = new ReceiverLink({
  onCode: (code) => renderReceiveCode(code),
  onState: (st, detail, message) => onReceiverState(st, detail, message),
  onStream: (stream) => { if (stream) startRemote(stream); else stopRemote(); },
  onLatency: (ms) => { remoteLatency = ms; updateLinkBadge(); },
  onPause: (paused) => { remotePaused = !!paused; updateLinkBadge(); },
});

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
  receiver.start({ newCode: true });
}

function startRemote(stream) {
  stopCamera(); stopFile();
  resetPipeline();
  state.source = 'remote';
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
const sendState = { status: 'idle', latency: null, paused: false };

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
      el.sendStatusText.textContent = 'PC 모니터에 연결됨' + (sendState.latency != null ? ` · 지연 ${sendState.latency}ms` : '');
    }
  } else if (sendState.status === 'connecting') {
    pill.classList.add('connecting');
    el.sendStatusText.textContent = 'PC 모니터 연결 중…';
  } else {
    pill.classList.add('connecting');
    el.sendStatusText.textContent = '연결 준비 중…';
  }
}

function openSend(prefill = '') {
  showSendStep('entry');
  showSendMsg('', 'info');
  if (prefill && isValidCode(prefill)) el.sendCode.value = normalizeCode(prefill);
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
}

function teardownSender(sendBye = false) {
  const s = sender;
  sender = null;
  if (!s) return;
  try { if (sendBye) s.hangup('phone-hangup'); else s.stop(); } catch (e) { /* noop */ }
}

function resetSendUiState() {
  sendState.status = 'idle';
  sendState.latency = null;
  sendState.paused = false;
  el.sendPause.classList.remove('paused');
  el.sendPause.innerHTML = '⏸ <span>일시정지</span>';
  el.sendHint.hidden = false;
  el.sendHint.textContent = 'PC에서 3D 화면을 확인하세요';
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
    el.sendHint.textContent = 'PC 모니터에 연결됨 — PC에서 3D 화면을 확인하세요';
  } else if (st === 'ended') {
    let msg = '📴 PC 모니터와의 연결이 끊어졌어요. 다시 연결하려면 「연결하기」를 누르세요.';
    if (detail === 'pc-hangup' || detail === 'bye') msg = '📴 PC 모니터에서 연결을 끊었어요. 다시 연결하려면 「연결하기」를 누르세요.';
    endSendSession(msg, 'warn');
  } else if (st === 'error') {
    endSendSession(message || '연결하지 못했어요. 코드를 확인하고 다시 시도해 주세요.', 'error');
  }
}

async function connectSend() {
  const code = normalizeCode(el.sendCode.value);
  if (!isValidCode(code)) { showSendMsg('4자리 숫자 코드를 입력해 주세요.', 'warn'); el.sendCode.focus(); return; }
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
  el.sendVideo.srcObject = sendStream;
  el.sendVideo.muted = true;
  el.sendVideo.playsInline = true;
  try { await el.sendVideo.play(); } catch (e) { /* noop */ }
  el.sendCodeMini.textContent = code;
  resetSendUiState();
  sendState.status = 'connecting';
  updateSendPill();
  requestWake(true, true);

  sender = new SenderLink({
    onState: onSenderState,
    onLatency: (ms) => {
      sendState.latency = ms;
      if (sendState.status === 'connected') updateSendPill();
    },
  });
  sender.start(code, sendStream);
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
window.__fsd = { receiver, state, alarm, getSender: () => sender, getSendState: () => sendState };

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
  el.sendHint.textContent = sendState.paused ? '일시정지 중 — PC 화면이 멈춰 보여요' : 'PC 모니터에 연결됨 — PC에서 3D 화면을 확인하세요';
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
  if (t && t.closest && t.closest('#alarmBar')) return; // 버튼 자체 클릭은 toggleByUser가 처리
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
  if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (e.key === 'Escape') {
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
syncAlarmUI();
setSourceUI();
applyView('scene');
handleResize();
setBadge('', 'AI 대기');
showScreen('start');
requestAnimationFrame((t) => { lastT = t; fpsT = t; requestAnimationFrame(loop); });

// QR 스캔으로 열린 경우: ?send=3842 → 폰 송신 화면에 코드가 채워진 채로 바로 열기
const urlSendCode = parseSendCodeFromUrl();
if (urlSendCode) openSend(urlSendCode);

// PWA 서비스 워커
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('[FSD] SW 등록 실패', e));
  });
}
