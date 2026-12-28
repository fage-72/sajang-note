// FSD View — 메인 컨트롤러
//  입력 소스: 후방 카메라 / 영상 파일(드래그·선택) / 가상 데모
//  화면 전환: 3D 화면 ↔ 실제 영상(인식 박스) ↔ 분할(PIP)
import { Scene3D } from './scene3d.js';
import { Tracker } from './tracker.js';
import { Overlay } from './overlay.js';
import { Detector } from './detector.js';
import { DemoDrive } from './demo.js';
import { CLASSES } from './config.js';

const $ = (id) => document.getElementById(id);
const el = {
  app: $('app'), scene: $('scene'), stage: $('cameraStage'), video: $('video'),
  demoCanvas: $('demoCanvas'), overlay: $('overlay'), pipTagText: $('pipTagText'),
  statFps: $('statFps'), statVehicles: $('statVehicles'), statPersons: $('statPersons'), statNearest: $('statNearest'),
  aiBadge: $('aiBadge'), aiBadgeText: $('aiBadgeText'),
  btnWake: $('btnWake'), btnFull: $('btnFull'), btnView: $('btnView'), btnViewIcon: $('btnViewIcon'), btnViewLabel: $('btnViewLabel'), btnViewNext: $('btnViewNext'),
  btnPlay: $('btnPlay'), btnPick: $('btnPick'),
  startScreen: $('startScreen'), startCamera: $('startCamera'), startDemo: $('startDemo'), startFile: $('startFile'),
  fileInput: $('fileInput'), toast: $('toast'),
  chips: [...document.querySelectorAll('.chip[data-source]')],
};

const state = {
  source: 'none',     // none | camera | file | demo
  view: 'scene',      // scene | video | split
  wakeWanted: false,
  fps: 0,
  lastStats: { fps: '', v: '', p: '', n: '' },
};

const VIEWS = [
  { id: 'scene', icon: '◈', label: '3D 화면', next: '실제 영상' },
  { id: 'video', icon: '▣', label: '실제 영상', next: '분할(PIP)' },
  { id: 'split', icon: '◫', label: '분할(PIP)', next: '3D 화면' },
];
const SOURCE_TAG = { camera: '후방 카메라', file: '영상 파일', demo: '가상 데모' };
const MIME_RE = /\.(mp4|webm|mov|m4v|mkv|ogv)$/i;

const scene3d = new Scene3D(el.scene);
const tracker = new Tracker();
const overlay = new Overlay(el.overlay);
const detector = new Detector();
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
  el.app.classList.remove('src-none', 'src-camera', 'src-file', 'src-demo');
  el.app.classList.add('src-' + state.source);
  el.chips.forEach((c) => c.classList.toggle('active', c.dataset.source === state.source));
  el.pipTagText.textContent = SOURCE_TAG[state.source] || '실제 영상';
  const isFile = state.source === 'file';
  el.btnPlay.hidden = !isFile;
  el.btnPick.hidden = !isFile;
  if (state.source !== 'none') el.startScreen.classList.add('hidden');
  else el.startScreen.classList.remove('hidden');
  updatePlayBtn();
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
}

async function startCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    toast('이 브라우저에서는 카메라를 열 수 없어요. HTTPS 주소인지 확인해 주세요.');
    return;
  }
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
      if (state.source === 'camera' || state.source === 'file') {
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
  } else if (state.source === 'camera' || state.source === 'file') {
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

  // 3D 씬
  scene3d.setTracks(tracks);
  if (state.view !== 'video') {
    const speed = state.source === 'demo' ? 13 : (state.source === 'file' ? 9 : 5);
    scene3d.frame(dt, now / 1000, speed);
  }

  updateStats(tracks);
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

// ───────────────────────── 이벤트 연결 ─────────────────────────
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
  if (e.key === '1') applyView('scene');
  else if (e.key === '2') applyView('video');
  else if (e.key === '3') applyView('split');
  else if (e.key === 'v' || e.key === 'V') cycleView();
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
setSourceUI();
applyView('scene');
handleResize();
setBadge('', 'AI 대기');
requestAnimationFrame((t) => { lastT = t; fpsT = t; requestAnimationFrame(loop); });

// PWA 서비스 워커
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('[FSD] SW 등록 실패', e));
  });
}
