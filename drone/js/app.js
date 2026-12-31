/* FlyCut 플라이컷 — app logic
   State, UI, timeline, path drawing overlay, WebGL preview, MediaRecorder export. */
import { t, setLang, getLang, applyI18n } from './i18n.js?v=2';
import * as P from './path.js?v=2';
import { Renderer } from './renderer.js?v=2';
import { DepthAI, proceduralDepth, photoKey, idbGetDepth, idbPutDepth } from './depth-ai.js?v=2';

const $ = (id) => document.getElementById(id);

// lightweight error log (used by QA checks; harmless in production)
window.__flycutErrors = [];
window.addEventListener('error', (e) => { try { window.__flycutErrors.push(String((e && e.message) || (e && e.error) || 'error')); } catch { /* ignore */ } });
window.addEventListener('unhandledrejection', (e) => { try { window.__flycutErrors.push('rejection: ' + String(e && e.reason)); } catch { /* ignore */ } });
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const smoothEnv = (u) => smooth(Math.min(1, u / 0.16)) * smooth(Math.min(1, (1 - u) / 0.16));

const RATIOS = { '9:16': 9 / 16, '16:9': 16 / 9, '1:1': 1 };
const RES = {
  '720': { '9:16': [720, 1280], '16:9': [1280, 720], '1:1': [720, 720] },
  '1080': { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080] },
};
const MAX_PHOTOS = 6;
const PREFS_KEY = 'flycut.prefs.v1';

// DOM refs
const glCanvas = $('gl');
const overlay = $('overlay');
const stageBox = $('stageBox');
const stageArea = $('stageArea');

const state = {
  lang: 'ko', ratio: '16:9', res: '720',
  parallax: 0.60, zoom: 0.45, bank: 0.50,
  cinematic: true, showDepth: false, showPath: true,
  photos: [], selected: 0, segs: [], tau: 0, total: 0,
  mode: 'edit', playing: false, t: 0, t0: 0, lastIdx: -1,
  drawing: null, recording: false, lastExport: null,
  hintDone: false,
};

let renderer = null;
let rafId = 0;
let photoSeq = 1;
const ai = new DepthAI();
let aiBusy = null;        // null | 'load' | 'infer'
let aiLoadProgress = 0;

/* ------------------------------------------------------------------ */
/* prefs                                                               */
/* ------------------------------------------------------------------ */
function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) {
      // first visit: portrait short-video ratio on phones, 16:9 on wide screens
      if (window.innerWidth <= 700) state.ratio = '9:16';
    }
    if (raw) {
      const p = JSON.parse(raw);
      if (p.lang) state.lang = p.lang;
      if (p.ratio && RATIOS[p.ratio]) state.ratio = p.ratio;
      if (p.res && RES[p.res]) state.res = p.res;
      if (typeof p.parallax === 'number') state.parallax = clamp(p.parallax, 0, 1);
      if (typeof p.zoom === 'number') state.zoom = clamp(p.zoom, 0, 1);
      if (typeof p.bank === 'number') state.bank = clamp(p.bank, 0, 1);
      if (typeof p.cinematic === 'boolean') state.cinematic = p.cinematic;
      if (typeof p.showPath === 'boolean') state.showPath = p.showPath;
      if (typeof p.hintDone === 'boolean') state.hintDone = p.hintDone;
    }
  } catch { /* ignore */ }
}

function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({
      lang: state.lang, ratio: state.ratio, res: state.res,
      parallax: state.parallax, zoom: state.zoom, bank: state.bank,
      cinematic: state.cinematic, showPath: state.showPath, hintDone: state.hintDone,
    }));
  } catch { /* ignore */ }
}

/* ------------------------------------------------------------------ */
/* toast                                                               */
/* ------------------------------------------------------------------ */
let toastTimer = 0;
function toast(msg, isErr) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.toggle('err', !!isErr);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2800);
}

/* ------------------------------------------------------------------ */
/* photos                                                              */
/* ------------------------------------------------------------------ */
const curPhoto = () => state.photos[state.selected] || null;

function depthLabel(p) {
  if (p.depthStatus === 'loading') return t('depthChipLoading');
  return p.depthSource === 'ai' ? t('depthAI') : t('depthProcedural');
}

function loadViaImg(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      createImageBitmap(img).then(resolve, reject);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode failed')); };
    img.src = url;
  });
}

async function addPhotoBlob(blob, name) {
  if (state.photos.length >= MAX_PHOTOS) return null;
  try {
    let bmp;
    try { bmp = await createImageBitmap(blob); } catch { bmp = await loadViaImg(blob); }
    const maxSide = Math.max(bmp.width, bmp.height);
    if (maxSide > 2048) {
      const k = 2048 / maxSide;
      try {
        const small = await createImageBitmap(blob, { resizeWidth: Math.round(bmp.width * k), resizeHeight: Math.round(bmp.height * k), resizeQuality: 'high' });
        if (bmp.close) bmp.close();
        bmp = small;
      } catch { /* keep original */ }
    }
    const photo = {
      id: 'p' + (photoSeq++), name: name || 'photo',
      bitmap: bmp, w: bmp.width, h: bmp.height, aspect: bmp.width / bmp.height,
      thumbUrl: URL.createObjectURL(blob),
      duration: 4, path: null, presetId: null,
      depth: null, depthSource: 'procedural', depthStatus: 'idle', depthRev: 0,
      key: null, aiMs: 0, aiError: '',
    };
    photo.path = P.presetPath('forward'); photo.presetId = 'forward';
    // instant procedural depth (0 ms fallback)
    photo.depth = proceduralDepth(bmp, photo.w, photo.h); photo.depthRev = 1;
    state.photos.push(photo);
    if (renderer) {
      renderer.uploadImage(photo.id, bmp, 1);
      renderer.uploadDepth(photo.id, { ...photo.depth, rev: photo.depthRev });
    }
    // look for a cached AI depth map for this exact photo
    photo.key = photoKey(bmp, photo.w, photo.h);
    if (photo.key) {
      idbGetDepth(photo.key).then((m) => {
        if (!m || photo.depthSource === 'ai' || photo.depthStatus === 'loading') return;
        photo.depth = { data: new Uint8Array(m.data), w: m.w, h: m.h };
        photo.depthSource = 'ai'; photo.depthStatus = 'ai'; photo.aiMs = m.ms || 0; photo.depthRev++;
        if (renderer) renderer.uploadDepth(photo.id, { ...photo.depth, rev: photo.depthRev });
        rebuildPhotoList(); updateBadge(); updateAIUI();
        if (state.mode === 'edit') renderEdit(); else if (state.photos[state.selected] === photo) frameAt(state.t);
      });
    }
    return photo;
  } catch (e) {
    toast(t('photoLoadFail'), true);
    return null;
  }
}

async function addPhotoFiles(fileList) {
  const files = Array.from(fileList || []).filter((f) => f && /^image\//.test(f.type || ''));
  if (!files.length) return;
  if (state.mode !== 'edit') exitPlay();
  const room = MAX_PHOTOS - state.photos.length;
  if (room <= 0) { toast(t('maxPhotos'), true); return; }
  if (files.length > room) toast(t('maxPhotos'), true);
  const take = files.slice(0, room);
  let firstAdded = null;
  for (const f of take) {
    const p = await addPhotoBlob(f, f.name);
    if (p && !firstAdded) firstAdded = p;
  }
  if (firstAdded) state.selected = state.photos.indexOf(firstAdded);
  afterPhotosChanged();
  if (firstAdded) toast(t('photoAdded', { n: state.photos.length }));
}

function afterPhotosChanged() {
  state.selected = clamp(state.selected, 0, Math.max(0, state.photos.length - 1));
  rebuildPhotoList(); rebuildPresets(); rebuildTimeline(); syncControls();
  if (state.mode !== 'edit') exitPlay();
  renderEdit(); updateBadge(); updateAIUI(); updateTransport();
}

function selectPhoto(i) {
  if (i < 0 || i >= state.photos.length) return;
  if (state.mode !== 'edit') exitPlay();
  state.selected = i;
  rebuildPhotoList(); rebuildPresets(); syncControls(); renderEdit(); updateBadge(); updateAIUI();
}

function movePhoto(i, dir) {
  const j = i + dir;
  if (j < 0 || j >= state.photos.length) return;
  const selPhoto = curPhoto();
  const arr = state.photos;
  [arr[i], arr[j]] = [arr[j], arr[i]];
  state.selected = Math.max(0, arr.indexOf(selPhoto));
  rebuildTimeline(); rebuildPhotoList();
  if (state.mode === 'edit') renderEdit(); else frameAt(state.t);
  updateBadge(); updateTransport();
}

function removePhoto(i) {
  if (state.photos.length <= 1) { toast(t('minPhotos'), true); return; }
  const [p] = state.photos.splice(i, 1);
  if (renderer) renderer.drop(p.id);
  try { URL.revokeObjectURL(p.thumbUrl); } catch { /* ignore */ }
  state.selected = clamp(state.selected > i ? state.selected - 1 : state.selected, 0, state.photos.length - 1);
  if (state.mode !== 'edit') exitPlay();
  afterPhotosChanged();
  toast(t('photoRemoved'));
}

function rebuildPhotoList() {
  const list = $('photoList');
  list.innerHTML = '';
  state.photos.forEach((p, i) => {
    const card = document.createElement('div');
    card.className = 'pcard' + (i === state.selected ? ' on' : '');
    card.dataset.i = String(i);
    card.innerHTML = `
      <div class="pthumb"><img src="${p.thumbUrl}" alt=""></div>
      <div class="pmeta"><b>${t('photoN', { n: i + 1 })}</b><small>${p.duration.toFixed(1)}s · ${depthLabel(p)}</small></div>
      <div class="pbtns">
        <button type="button" data-act="up" title="${t('moveUp')}" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" data-act="down" title="${t('moveDown')}" ${i === state.photos.length - 1 ? 'disabled' : ''}>↓</button>
        <button type="button" data-act="del" class="del" title="${t('remove')}">✕</button>
      </div>`;
    list.appendChild(card);
  });
}

$('photoList').addEventListener('click', (e) => {
  const card = e.target.closest('.pcard');
  if (!card) return;
  const i = Number(card.dataset.i);
  const act = e.target.closest('button[data-act]');
  if (act) {
    const a = act.dataset.act;
    if (a === 'up') movePhoto(i, -1);
    else if (a === 'down') movePhoto(i, 1);
    else if (a === 'del') removePhoto(i);
    return;
  }
  selectPhoto(i);
});

/* ------------------------------------------------------------------ */
/* presets                                                             */
/* ------------------------------------------------------------------ */
function presetSvg(id) {
  const pts = P.presetPath(id);
  const n = pts.length / 2;
  let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
  for (let i = 0; i < n; i++) {
    x0 = Math.min(x0, pts[i * 2]); x1 = Math.max(x1, pts[i * 2]);
    y0 = Math.min(y0, pts[i * 2 + 1]); y1 = Math.max(y1, pts[i * 2 + 1]);
  }
  const spanX = Math.max(1e-4, x1 - x0), spanY = Math.max(1e-4, y1 - y0);
  const W = 96, H = 30, pad = 6;
  const ky = (H - pad * 2) / spanY, kx = (W - pad * 2) / spanX;
  const k = Math.min(kx, ky);
  let d = '';
  for (let i = 0; i < n; i++) {
    const u = pts[i * 2], v = pts[i * 2 + 1];
    const x = pad + (spanX * k) / 2 + (u - (x0 + x1) / 2) * k;
    const y = pad + (spanY * k) / 2 + (v - (y0 + y1) / 2) * k;
    d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
  }
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet"><path d="${d}" fill="none"/><circle cx="${(pad + (spanX * k) / 2 + (pts[0] - (x0 + x1) / 2) * k).toFixed(1)}" cy="${(pad + (spanY * k) / 2 + (pts[1] - (y0 + y1) / 2) * k).toFixed(1)}" r="2.4" fill="currentColor" stroke="none"/></svg>`;
}

function rebuildPresets() {
  const grid = $('presetGrid');
  const cur = curPhoto();
  grid.innerHTML = '';
  P.PRESETS.forEach((pr) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'preset' + (cur && cur.presetId === pr.id ? ' on' : '');
    b.dataset.preset = pr.id;
    b.innerHTML = presetSvg(pr.id) + `<b>${t(pr.key)}</b>`;
    grid.appendChild(b);
  });
}

$('presetGrid').addEventListener('click', (e) => {
  const b = e.target.closest('.preset');
  if (!b) return;
  applyPreset(b.dataset.preset);
});

function applyPreset(id) {
  const photo = curPhoto();
  if (!photo) return;
  if (state.mode !== 'edit') exitPlay();
  photo.path = P.presetPath(id);
  photo.presetId = id;
  state.showPath = true;
  hideHint();
  rebuildPresets(); syncControls(); renderEdit(); updateBadge();
  const pr = P.PRESETS.find((p) => p.id === id);
  toast(t('presetApplied', { name: t(pr.key) }));
}

function clearPath() {
  const photo = curPhoto();
  if (!photo) return;
  if (state.mode !== 'edit') exitPlay();
  photo.path = null; photo.presetId = null;
  rebuildPresets(); renderEdit(); updateBadge();
  toast(t('pathCleared'));
}

/* ------------------------------------------------------------------ */
/* timeline & camera                                                   */
/* ------------------------------------------------------------------ */
function rebuildTimeline() {
  const n = state.photos.length;
  const minDur = n ? Math.min(...state.photos.map((p) => p.duration)) : 0;
  const tau = n > 1 ? Math.min(0.5, minDur * 0.25) : 0;
  let acc = 0;
  state.segs = [];
  for (let i = 0; i < n; i++) {
    const d = state.photos[i].duration;
    state.segs.push({ start: acc, end: acc + d, dur: d });
    acc += d - tau;
  }
  state.tau = tau;
  state.total = n ? state.segs[n - 1].end : 0;
  drawTicks();
}

function drawTicks() {
  const ticks = $('progTicks');
  if (!ticks) return;
  ticks.innerHTML = '';
  if (state.total <= 0) return;
  for (let i = 0; i < state.segs.length - 1; i++) {
    const el = document.createElement('i');
    el.style.left = ((state.segs[i].end / state.total) * 100).toFixed(2) + '%';
    ticks.appendChild(el);
  }
}

function layerParams(photo, lt, boost, alpha, mode, vig, A) {
  const d = photo.duration;
  const u = clamp(lt / d, 0, 1);
  const s = smooth(u);
  const pt = P.sampleAt(photo.path, s);
  let roll = P.bankRoll(photo.path, s, photo.aspect) * state.bank * smoothEnv(u);
  const Ai = photo.aspect;
  const D = Math.max(A, Ai);
  const zoomMult = 1 + state.zoom * (0.05 + 0.38 * s);
  const zUser = zoomMult * boost;

  // safe zoom: enough to cover the frame at this cam point + roll so no black edge shows
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const ex = (A / 2) * Math.abs(cr) + 0.5 * Math.abs(sr);
  const ey = (A / 2) * Math.abs(sr) + 0.5 * Math.abs(cr);
  const ZMAX = 5.5;
  const pxMin = Math.min(0.45, ex / (D * ZMAX)), pyMin = Math.min(0.45, ey / (D * ZMAX));
  const px = clamp(pt[0], pxMin, 1 - pxMin), py = clamp(pt[1], pyMin, 1 - pyMin);
  const mx = Math.max(1e-4, Math.min(px, 1 - px)), my = Math.max(1e-4, Math.min(py, 1 - py));
  const zSafe = Math.max(ex / (D * mx), ey / (D * my), 1) * 1.012;
  const z = Math.max(zUser, zSafe);

  return {
    photoId: photo.id, camX: px, camY: py, zoom: z, roll,
    par: state.parallax * 0.45, alpha, mode, vig, aspect: A, D,
    hasDepth: !!photo.depth,
  };
}

function photoIndexAt(t) {
  const segs = state.segs;
  if (!segs.length) return 0;
  if (state.tau > 0) {
    for (let i = 0; i < segs.length - 1; i++) {
      const b = segs[i].end;
      if (t >= b - state.tau && t < b) {
        const e = (t - (b - state.tau)) / state.tau;
        return e > 0.5 ? i + 1 : i;
      }
    }
  }
  let i = 0;
  for (let k = 0; k < segs.length; k++) if (t >= segs[k].start) i = k;
  return i;
}

/* draws the layered drone frame at time t; returns the active photo index */
function frameAt(t) {
  t = clamp(t, 0, state.total);
  const { photos, segs, tau } = state;
  if (!photos.length) return 0;
  const A = RATIOS[state.ratio];
  const mode = state.showDepth ? 1 : 0;
  const vig = state.cinematic ? 1 : 0;
  renderer.begin();
  if (tau > 0) {
    for (let i = 0; i < photos.length - 1; i++) {
      const b = segs[i].end;
      if (t >= b - tau && t < b) {
        const e = (t - (b - tau)) / tau;      // 0..1 through the transition
        const es = smooth(e);
        const ltA = t - segs[i].start;
        const ltB = t - segs[i + 1].start;     // 0..tau into the next clip
        const boostA = 1 + 0.55 * e * e;        // zoom-through (fly into the frame)
        const boostB = 1 + 0.50 * (1 - e) * (1 - e);
        renderer.drawLayer(layerParams(photos[i], ltA, boostA, 1, mode, vig, A));
        renderer.drawLayer(layerParams(photos[i + 1], ltB, boostB, es, mode, vig, A));
        return e > 0.5 ? i + 1 : i;
      }
    }
  }
  let i = 0;
  for (let k = 0; k < segs.length; k++) if (t >= segs[k].start) i = k;
  const lt = t - segs[i].start;
  renderer.drawLayer(layerParams(photos[i], lt, 1, 1, mode, vig, A));
  return i;
}

/* ------------------------------------------------------------------ */
/* edit-mode drawing                                                   */
/* ------------------------------------------------------------------ */
function renderEdit() {
  if (state.mode !== 'edit') return;
  const photo = curPhoto();
  if (!photo) return;
  const A = RATIOS[state.ratio];
  const Ai = photo.aspect;
  renderer.begin();
  renderer.drawLayer({
    photoId: photo.id, camX: 0.5, camY: 0.5, zoom: 1, roll: 0, par: 0, alpha: 1,
    mode: state.showDepth ? 1 : 0, vig: state.cinematic ? 1 : 0,
    aspect: A, D: Math.max(A, Ai), hasDepth: !!photo.depth,
  });
  drawOverlay();
}

let ovDpr = 1;
function resizeOverlay() {
  const r = stageBox.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  ovDpr = dpr;
  const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
  if (overlay.width !== w) overlay.width = w;
  if (overlay.height !== h) overlay.height = h;
  drawOverlay();
}

function ovMetrics() {
  const photo = curPhoto();
  const A = RATIOS[state.ratio];
  const Ai = photo ? photo.aspect : A;
  const D = Math.max(A, Ai);
  // screen px per 1 UV unit: x uses D*H, y uses (D/Ai)*H (square pixels on the photo)
  const H = overlay.height;
  return { W: overlay.width, H, D, Ai, sx: D * H, sy: (D / Ai) * H };
}
function uvToPx(m, u, v) {
  return [m.W / 2 + (u - 0.5) * m.sx, m.H / 2 + (v - 0.5) * m.sy];
}
function pxToUv(m, x, y) {
  return [0.5 + (x - m.W / 2) / m.sx, 0.5 + (y - m.H / 2) / m.sy];
}

function drawOverlay() {
  const ctx = overlay.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  if (state.mode !== 'edit' || state.recording) return;
  const photo = curPhoto();
  if (!photo) return;
  const m = ovMetrics();
  const k = ovDpr;

  if (state.showPath && photo.path) {
    const pts = photo.path;
    const n = pts.length / 2;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const [x, y] = uvToPx(m, pts[i * 2], pts[i * 2 + 1]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    // dark halo
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(0,0,0,.5)';
    ctx.lineWidth = 6.5 * k;
    ctx.stroke();
    // orange route
    ctx.strokeStyle = 'rgba(255,120,55,.98)';
    ctx.lineWidth = 3.2 * k;
    ctx.stroke();
    // dashed core
    ctx.strokeStyle = 'rgba(255,255,255,.9)';
    ctx.lineWidth = 1.2 * k;
    ctx.setLineDash([5 * k, 7 * k]);
    ctx.stroke();
    ctx.setLineDash([]);

    // direction arrows
    for (const s of [0.24, 0.5, 0.76]) {
      const a = P.sampleAt(photo.path, clamp(s - 0.02, 0, 1));
      const b = P.sampleAt(photo.path, clamp(s + 0.02, 0, 1));
      const [x, y] = uvToPx(m, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      const ang = Math.atan2((b[1] - a[1]) / photo.aspect, b[0] - a[0]);
      const sz = 5.4 * k;
      ctx.save();
      ctx.translate(x, y); ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(sz * 1.25, 0); ctx.lineTo(-sz, sz * 0.85); ctx.lineTo(-sz * 0.35, 0); ctx.lineTo(-sz, -sz * 0.85);
      ctx.closePath();
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = 'rgba(24,12,4,.9)';
      ctx.lineWidth = 1.3 * k;
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }

    // S / E markers
    const sPt = uvToPx(m, pts[0], pts[1]);
    const ePt = uvToPx(m, pts[(n - 1) * 2], pts[(n - 1) * 2 + 1]);
    const r = 10.5 * k;
    // E first so S paints on top when close
    ctx.beginPath(); ctx.arc(ePt[0], ePt[1], r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(16,16,23,.92)'; ctx.fill();
    ctx.lineWidth = 2.2 * k; ctx.strokeStyle = '#ff8a55'; ctx.stroke();
    ctx.fillStyle = '#ffd7c6'; ctx.font = `800 ${12.5 * k}px ${getComputedStyle(document.body).fontFamily}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('E', ePt[0], ePt[1] + 0.5 * k);

    ctx.beginPath(); ctx.arc(sPt[0], sPt[1], r, 0, Math.PI * 2);
    const grad = ctx.createLinearGradient(sPt[0] - r, sPt[1] - r, sPt[0] + r, sPt[1] + r);
    grad.addColorStop(0, '#ff6b3d'); grad.addColorStop(1, '#ffb03a');
    ctx.fillStyle = grad; ctx.fill();
    ctx.lineWidth = 1.6 * k; ctx.strokeStyle = 'rgba(20,10,4,.75)'; ctx.stroke();
    ctx.fillStyle = '#1a0d05';
    ctx.fillText('S', sPt[0], sPt[1] + 0.5 * k);
  }

  // in-progress finger stroke
  if (state.drawing && state.drawing.pts.length > 1) {
    const raw = state.drawing.pts;
    ctx.beginPath();
    for (let i = 0; i < raw.length; i++) {
      const [x, y] = uvToPx(m, raw[i][0], raw[i][1]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,.95)';
    ctx.lineWidth = 2.6 * k;
    ctx.stroke();
  }
}

function ovPoint(e) {
  const r = overlay.getBoundingClientRect();
  const m = ovMetrics();
  const x = (e.clientX - r.left) * (overlay.width / Math.max(1, r.width));
  const y = (e.clientY - r.top) * (overlay.height / Math.max(1, r.height));
  const [u, v] = pxToUv(m, x, y);
  return [clamp(u, 0, 1), clamp(v, 0, 1)];
}

stageBox.addEventListener('pointerdown', (e) => {
  if (state.mode !== 'edit' || state.recording || !curPhoto()) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  e.preventDefault();
  try { stageBox.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  state.drawing = { id: e.pointerId, pts: [ovPoint(e)] };
  drawOverlay();
});

stageBox.addEventListener('pointermove', (e) => {
  const d = state.drawing;
  if (!d || d.id !== e.pointerId) return;
  e.preventDefault();
  const p = ovPoint(e);
  const last = d.pts[d.pts.length - 1];
  if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.0035) {
    d.pts.push(p);
    drawOverlay();
  }
});

function endStroke(e) {
  const d = state.drawing;
  if (!d || (e && d.id !== e.pointerId)) return;
  state.drawing = null;
  const photo = curPhoto();
  const path = P.makePath(d.pts);
  if (photo && path) {
    photo.path = path; photo.presetId = null;
    state.showPath = true;
    hideHint();
    rebuildPresets(); syncControls(); renderEdit(); updateBadge();
    toast(t('pathSet'));
  } else {
    drawOverlay();
  }
}
stageBox.addEventListener('pointerup', endStroke);
stageBox.addEventListener('pointercancel', endStroke);

function hideHint() {
  if (state.hintDone) return;
  state.hintDone = true;
  $('drawHint').classList.add('off');
  savePrefs();
}

/* ------------------------------------------------------------------ */
/* playback                                                            */
/* ------------------------------------------------------------------ */
function updatePlayIcon() {
  $('icoPlay').hidden = state.playing;
  $('icoPause').hidden = !state.playing;
  $('btnPlay').title = state.playing ? t('pause') : t('play');
  $('btnPlay').setAttribute('aria-label', $('btnPlay').title);
}

function updateProgress() {
  const pct = state.total > 0 ? clamp(state.t / state.total, 0, 1) * 100 : 0;
  $('progBar').style.width = pct.toFixed(2) + '%';
  $('timeLbl').textContent = `${state.t.toFixed(1)} / ${state.total.toFixed(1)}s`;
}

function updateTransport() {
  updateProgress(); updatePlayIcon();
  $('btnEditMode').hidden = state.mode !== 'play';
}

function enterPlay(from) {
  closePanel();
  state.mode = 'play';
  state.playing = false;
  state.t = clamp(from || 0, 0, state.total);
  state.lastIdx = -1;
  document.body.classList.add('playing');
  overlay.style.display = 'none';
  $('btnEditMode').hidden = false;
  frameAt(state.t);
  updateTransport();
}

function exitPlay() {
  state.playing = false;
  cancelAnimationFrame(rafId); rafId = 0;
  state.mode = 'edit'; state.t = 0; state.lastIdx = -1;
  document.body.classList.remove('playing');
  overlay.style.display = '';
  $('btnEditMode').hidden = true;
  renderEdit();
  updateTransport();
  updateBadge();
}

function startLoop(from) {
  if (state.mode !== 'play') enterPlay(from);
  state.playing = true;
  state.t0 = performance.now() - from * 1000;
  updatePlayIcon();
  cancelAnimationFrame(rafId);
  const step = (now) => {
    if (!state.playing) return;
    const t = (now - state.t0) / 1000;
    if (t >= state.total) {
      state.t = state.total; state.playing = false;
      const idx = frameAt(state.total);
      updateBadge(idx); updateTransport();
      return;
    }
    state.t = t;
    const idx = frameAt(t);
    if (idx !== state.lastIdx) { state.lastIdx = idx; updateBadge(idx); }
    updateProgress();
    rafId = requestAnimationFrame(step);
  };
  rafId = requestAnimationFrame(step);
}

function togglePlay() {
  if (state.recording) return;
  if (state.mode === 'edit') { enterPlay(0); startLoop(0); return; }
  if (state.playing) {
    state.playing = false;
    cancelAnimationFrame(rafId); rafId = 0;
    updatePlayIcon();
    return;
  }
  const from = state.t >= state.total - 0.01 ? 0 : state.t;
  if (from === 0) state.t = 0;
  startLoop(from);
}

$('btnPlay').addEventListener('click', togglePlay);
$('btnRestart').addEventListener('click', () => {
  if (state.recording) return;
  enterPlay(0); startLoop(0);
});
$('btnEditMode').addEventListener('click', () => exitPlay());
$('progress').addEventListener('click', (e) => {
  if (state.recording || state.total <= 0) return;
  const r = e.currentTarget.getBoundingClientRect();
  const f = clamp((e.clientX - r.left) / r.width, 0, 1);
  if (state.mode !== 'play') enterPlay(0);
  state.playing = false; cancelAnimationFrame(rafId); rafId = 0;
  state.t = f * state.total;
  const idx = frameAt(state.t);
  state.lastIdx = idx;
  updatePlayIcon(); updateProgress(); updateBadge(idx);
});

/* ------------------------------------------------------------------ */
/* badges                                                              */
/* ------------------------------------------------------------------ */
function updateBadge(idx) {
  const n = state.photos.length;
  if (!n) { $('photoBadge').textContent = '0 / 0'; return; }
  let i = idx;
  if (i == null) i = state.mode === 'edit' ? state.selected : photoIndexAt(state.t);
  i = clamp(i, 0, n - 1);
  $('photoBadge').textContent = t('photoBadge', { i: i + 1, n });
  const p = state.photos[i];
  const el = $('depthBadge');
  el.classList.remove('ai');
  if (p.depthStatus === 'loading') { el.textContent = t('depthChipLoading'); }
  else if (p.depthSource === 'ai') { el.textContent = t('depthAI'); el.classList.add('ai'); }
  else { el.textContent = t('depthProcedural'); }
}

/* ------------------------------------------------------------------ */
/* AI depth                                                            */
/* ------------------------------------------------------------------ */
function updateAIUI() {
  const p = curPhoto();
  const busy = !!aiBusy;
  const btnAI = $('btnAI');
  btnAI.classList.toggle('busy', busy);
  btnAI.disabled = busy || !p;
  $('tbAI').classList.toggle('busy', busy);
  $('aiBtnLbl').textContent = busy ? t('aiBtnBusy') : t('aiBtn');
  let pct = 0, text = '', cls = '';
  if (aiBusy === 'load') {
    pct = Math.round(aiLoadProgress * 100);
    text = ai.ready ? t('aiInfer') : (aiLoadProgress >= 0.85 ? t('aiLoading') : t('aiDownload', { p: pct }));
  } else if (aiBusy === 'infer') {
    pct = 100; text = t('aiInfer');
  } else if (p) {
    if (p.depthStatus === 'error') { text = t('aiError', { msg: p.aiError || '' }); cls = 'err'; }
    else if (p.depthSource === 'ai') { text = t('aiDone', { ms: p.aiMs || 0 }); cls = 'ok'; pct = 100; }
    else { text = t('aiIdle'); }
  }
  $('aiBar').style.width = pct + '%';
  $('aiStatus').textContent = text;
  $('aiStatus').className = 'aistat ' + cls;
}

async function analyzeCurrent() {
  const photo = curPhoto();
  if (!photo || aiBusy) return;
  if (state.mode !== 'edit') exitPlay();
  aiBusy = 'load'; aiLoadProgress = 0;
  photo.depthStatus = 'loading'; photo.aiError = '';
  updateAIUI(); updateBadge(); rebuildPhotoList(); renderEdit();
  try {
    if (!ai.ready) {
      await ai.load((p) => { aiLoadProgress = p; updateAIUI(); });
    }
    aiBusy = 'infer'; aiLoadProgress = 1;
    updateAIUI(); updateBadge();
    const map = await ai.infer(photo.bitmap, photo.w, photo.h);
    photo.depth = { data: map.data, w: map.w, h: map.h };
    photo.depthSource = 'ai'; photo.depthStatus = 'ai'; photo.aiMs = map.ms; photo.depthRev++;
    renderer.uploadDepth(photo.id, { ...photo.depth, rev: photo.depthRev });
    if (photo.key) idbPutDepth(photo.key, { data: map.data, w: map.w, h: map.h, ms: map.ms });
    photo.aiMeta = `${map.input[0]}×${map.input[1]} → ${map.w}×${map.h}`;
    toast(t('aiDone', { ms: map.ms }));
  } catch (e) {
    photo.depthStatus = 'error';
    photo.aiError = (e && e.message) || String(e);
    toast(t('aiError', { msg: photo.aiError }), true);
  } finally {
    aiBusy = null; aiLoadProgress = 0;
    updateAIUI(); updateBadge(); rebuildPhotoList();
    if (state.mode === 'edit') renderEdit(); else frameAt(state.t);
  }
}

/* ------------------------------------------------------------------ */
/* export (MediaRecorder)                                              */
/* ------------------------------------------------------------------ */
function pickMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  const cands = [
    ['video/mp4;codecs=avc1.42E01E', 'mp4'],
    ['video/mp4;codecs=avc1', 'mp4'],
    ['video/mp4', 'mp4'],
    ['video/webm;codecs=vp9', 'webm'],
    ['video/webm;codecs=vp8', 'webm'],
    ['video/webm', 'webm'],
  ];
  for (const [m, ext] of cands) {
    try { if (MediaRecorder.isTypeSupported(m)) return { mime: m, ext }; } catch { /* ignore */ }
  }
  return null;
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function triggerDownload(url, name) {
  const a = document.createElement('a');
  a.href = url; a.download = name;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => a.remove(), 800);
}

function showExportProgress(pct) {
  $('exportModal').hidden = false;
  $('exProgress').hidden = false;
  $('exResult').hidden = true;
  $('exTitle').textContent = t('exportTitle');
  $('exPct').textContent = Math.round(pct) + '%';
  $('exBar').style.width = clamp(pct, 0, 100).toFixed(1) + '%';
  $('exNote').textContent = t('exportingNote', { dur: state.total.toFixed(1) });
}

function showExportResult(exp) {
  $('exportModal').hidden = false;
  $('exProgress').hidden = true;
  $('exResult').hidden = false;
  $('exTitle').textContent = t('exportResultTitle');
  const v = $('exVideo');
  v.src = exp.url;
  try { v.load(); } catch { /* ignore */ }
  const dl = $('exDownload');
  dl.href = exp.url; dl.download = exp.name;
  $('exMeta').textContent = t('codecNote', {
    fmt: exp.ext.toUpperCase(), w: exp.w, h: exp.h, dur: exp.dur.toFixed(1), mb: (exp.size / 1048576).toFixed(1),
  });
}

function closeExportModal() {
  if (state.recording) return;
  $('exportModal').hidden = true;
  try { $('exVideo').pause(); } catch { /* ignore */ }
}

async function exportVideo() {
  if (state.recording) return;
  if (!state.photos.length) return;
  if (state.mode !== 'edit') exitPlay();
  rebuildTimeline();
  const mm = pickMime();
  if (!mm) { toast(t('recordError', { msg: t('noMR') }), true); return; }

  const [w, h] = RES[state.res][state.ratio];
  if (glCanvas.width !== w || glCanvas.height !== h) { renderer.resize(w, h); }

  state.recording = true;
  const wasShowDepth = state.showDepth;
  state.showDepth = false;   // export always records the real photo, never the depth view
  document.body.classList.add('recording');
  showExportProgress(0);

  let stream, rec;
  try {
    frameAt(0);
    stream = glCanvas.captureStream(30);
    const bits = state.res === '1080' ? 10000000 : 6000000;
    rec = new MediaRecorder(stream, { mimeType: mm.mime, videoBitsPerSecond: bits });
  } catch (e) {
    state.recording = false; state.showDepth = wasShowDepth; document.body.classList.remove('recording');
    $('exportModal').hidden = true;
    toast(t('recordError', { msg: (e && e.message) || String(e) }), true);
    return;
  }

  const chunks = [];
  rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.push(ev.data); };
  const stopped = new Promise((resolve) => { rec.onstop = resolve; });

  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 40)));
  const total = state.total;
  rec.start(200);
  const t0 = performance.now();
  await new Promise((resolve) => {
    const step = (now) => {
      const el = (now - t0) / 1000;
      const tt = Math.min(el, total);
      state.t = tt;
      const idx = frameAt(tt);
      if (idx !== state.lastIdx) { state.lastIdx = idx; updateBadge(idx); }
      showExportProgress(Math.min(100, (el / total) * 100));
      updateProgress();
      if (el < total + 0.25) requestAnimationFrame(step); else resolve();
    };
    requestAnimationFrame(step);
  });
  try { rec.stop(); } catch { /* ignore */ }
  await stopped;
  try { stream.getTracks().forEach((tr) => tr.stop()); } catch { /* ignore */ }

  const mimeBase = mm.mime.split(';')[0];
  const blob = new Blob(chunks, { type: mimeBase });
  const url = URL.createObjectURL(blob);
  const name = `flycut_${stamp()}.${mm.ext}`;
  const exp = { url, name, size: blob.size, ext: mm.ext, mime: mm.mime, w, h, dur: total };
  state.lastExport = exp;
  triggerDownload(url, name);

  state.recording = false;
  state.showDepth = wasShowDepth;
  document.body.classList.remove('recording');
  state.mode = 'edit'; state.t = 0; state.playing = false; state.lastIdx = -1;
  overlay.style.display = '';
  $('btnEditMode').hidden = true;
  renderEdit(); updateTransport(); updateBadge(); syncControls();
  showExportResult(exp);
  toast(t('recordDone', { dur: total.toFixed(1), w, h, fmt: mm.ext.toUpperCase() }));
}

/* ------------------------------------------------------------------ */
/* controls                                                            */
/* ------------------------------------------------------------------ */
function syncControls() {
  document.querySelectorAll('#ratioSeg button').forEach((b) => b.classList.toggle('on', b.dataset.ratio === state.ratio));
  document.querySelectorAll('#resSeg button').forEach((b) => b.classList.toggle('on', b.dataset.res === state.res));
  $('rParallax').value = Math.round(state.parallax * 100);
  $('vParallax').textContent = Math.round(state.parallax * 100) + '%';
  $('rZoom').value = Math.round(state.zoom * 100);
  $('vZoom').textContent = Math.round(state.zoom * 100) + '%';
  $('rBank').value = Math.round(state.bank * 100);
  $('vBank').textContent = Math.round(state.bank * 100) + '%';
  const p = curPhoto();
  const dur = p ? p.duration : 4;
  $('rDur').value = dur;
  $('vDur').textContent = dur.toFixed(1) + 's';
  $('chkCine').checked = state.cinematic;
  $('chkShowDepth').checked = state.showDepth;
  $('chkShowPath').checked = state.showPath;
  $('tbDepth').classList.toggle('on', state.showDepth);
  $('tbPath').classList.toggle('on', state.showPath);
  $('tbCine').classList.toggle('on', state.cinematic);
  $('drawHint').classList.toggle('off', state.hintDone);
  $('langLbl').textContent = getLang() === 'ko' ? 'EN' : 'KO';
  $('tbClear').title = t('clearPath');
  $('tbAI').title = t('aiBtn');
  $('tbDepth').title = t('showDepth');
  $('tbPath').title = t('showPath');
  $('tbCine').title = t('cinematic');
}

function setRatio(r) {
  if (!RATIOS[r] || state.ratio === r) return;
  if (state.recording) return;
  state.ratio = r;
  savePrefs();
  applyCanvasSize();
  syncControls();
  rebuildPresets();
}

function setRes(r) {
  if (!RES[r] || state.res === r) return;
  if (state.recording) return;
  state.res = r;
  savePrefs();
  applyCanvasSize();
  syncControls();
}

function applyCanvasSize() {
  const [w, h] = RES[state.res][state.ratio];
  if (renderer) renderer.resize(w, h);
  fitStage();
  if (state.mode === 'edit') renderEdit(); else frameAt(state.t);
}

function fitStage() {
  const area = stageArea.getBoundingClientRect();
  const A = RATIOS[state.ratio];
  const mobile = window.innerWidth <= 900;
  const padX = mobile ? 16 : 28, padY = mobile ? 16 : 22;
  const aw = Math.max(40, area.width - padX * 2), ah = Math.max(40, area.height - padY * 2);
  let h = Math.min(ah, aw / A);
  let w = h * A;
  if (w > aw) { w = aw; h = w / A; }
  stageBox.style.width = Math.round(w) + 'px';
  stageBox.style.height = Math.round(h) + 'px';
  requestAnimationFrame(resizeOverlay);
}

function openPanel() {
  $('panel').classList.add('open');
  $('dim').hidden = false;
}
function closePanel() {
  $('panel').classList.remove('open');
  $('dim').hidden = true;
}

/* language */
function toggleLang() {
  const next = getLang() === 'ko' ? 'en' : 'ko';
  setLang(next);
  state.lang = next;
  savePrefs();
  refreshTexts();
}

function refreshTexts() {
  applyI18n();
  syncControls();
  rebuildPhotoList(); rebuildPresets();
  updateBadge(); updateAIUI(); updateTransport();
  if (!$('exportModal').hidden && state.lastExport && !$('exResult').hidden) showExportResult(state.lastExport);
}

/* ------------------------------------------------------------------ */
/* listeners                                                           */
/* ------------------------------------------------------------------ */
function bind() {
  $('btnLang').addEventListener('click', toggleLang);

  document.querySelectorAll('#ratioSeg button').forEach((b) => b.addEventListener('click', () => setRatio(b.dataset.ratio)));
  document.querySelectorAll('#resSeg button').forEach((b) => b.addEventListener('click', () => setRes(b.dataset.res)));

  $('btnPanel').addEventListener('click', openPanel);
  $('panelClose').addEventListener('click', closePanel);
  $('dim').addEventListener('click', closePanel);

  $('btnSaveTop').addEventListener('click', exportVideo);
  $('btnSave').addEventListener('click', exportVideo);
  $('exClose').addEventListener('click', closeExportModal);
  $('exDone').addEventListener('click', closeExportModal);
  $('exDownload').addEventListener('click', () => {
    if (state.lastExport) triggerDownload(state.lastExport.url, state.lastExport.name);
  });

  $('btnAdd').addEventListener('click', () => $('fileInput').click());
  $('tbAdd').addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', (e) => {
    const files = e.target.files;
    addPhotoFiles(files).finally(() => { e.target.value = ''; });
  });

  $('tbClear').addEventListener('click', clearPath);
  $('tbPath').addEventListener('click', () => {
    state.showPath = !state.showPath; savePrefs(); syncControls();
    if (state.mode === 'edit') drawOverlay();
  });
  $('chkShowPath').addEventListener('change', (e) => {
    state.showPath = e.target.checked; savePrefs(); syncControls();
    if (state.mode === 'edit') drawOverlay();
  });
  $('tbDepth').addEventListener('click', () => {
    state.showDepth = !state.showDepth; savePrefs(); syncControls();
    if (state.mode === 'edit') renderEdit(); else frameAt(state.t);
  });
  $('chkShowDepth').addEventListener('change', (e) => {
    state.showDepth = e.target.checked; savePrefs(); syncControls();
    if (state.mode === 'edit') renderEdit(); else frameAt(state.t);
  });
  $('tbCine').addEventListener('click', () => {
    state.cinematic = !state.cinematic; savePrefs(); syncControls();
    if (state.mode === 'edit') renderEdit(); else frameAt(state.t);
  });
  $('chkCine').addEventListener('change', (e) => {
    state.cinematic = e.target.checked; savePrefs(); syncControls();
    if (state.mode === 'edit') renderEdit(); else frameAt(state.t);
  });
  $('tbAI').addEventListener('click', analyzeCurrent);
  $('btnAI').addEventListener('click', analyzeCurrent);

  $('rParallax').addEventListener('input', (e) => {
    state.parallax = Number(e.target.value) / 100; savePrefs();
    $('vParallax').textContent = e.target.value + '%';
    if (state.mode === 'edit') renderEdit(); else frameAt(state.t);
  });
  $('rZoom').addEventListener('input', (e) => {
    state.zoom = Number(e.target.value) / 100; savePrefs();
    $('vZoom').textContent = e.target.value + '%';
    if (state.mode === 'edit') renderEdit(); else frameAt(state.t);
  });
  $('rBank').addEventListener('input', (e) => {
    state.bank = Number(e.target.value) / 100; savePrefs();
    $('vBank').textContent = e.target.value + '%';
    if (state.mode === 'edit') renderEdit(); else frameAt(state.t);
  });
  $('rDur').addEventListener('input', (e) => {
    const p = curPhoto(); if (!p) return;
    p.duration = clamp(Number(e.target.value) || 4, 2, 8);
    $('vDur').textContent = p.duration.toFixed(1) + 's';
    rebuildTimeline(); rebuildPhotoList();
    if (state.mode === 'edit') renderEdit(); else frameAt(clamp(state.t, 0, state.total));
    updateTransport(); updateBadge();
  });

  // draw mode gets the touch-action:none overlay; prevent page scroll while drawing
  overlay.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });

  // drag & drop
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) { dragDepth++; $('dropOverlay').hidden = false; e.preventDefault(); }
  });
  window.addEventListener('dragover', (e) => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) e.preventDefault();
  });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) $('dropOverlay').hidden = true;
  });
  window.addEventListener('drop', (e) => {
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
      e.preventDefault(); dragDepth = 0; $('dropOverlay').hidden = true;
      addPhotoFiles(e.dataTransfer.files);
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    else if (e.code === 'Escape') { if (!$('exportModal').hidden) closeExportModal(); else closePanel(); }
  });

  window.addEventListener('resize', () => { fitStage(); });
  if (window.ResizeObserver) new ResizeObserver(() => fitStage()).observe(stageArea);
}

/* ------------------------------------------------------------------ */
/* init                                                                */
/* ------------------------------------------------------------------ */
async function loadDemoPhotos() {
  const demos = [
    ['./assets/demo-living.jpg', 'forward'],
    ['./assets/demo-dining.jpg', 'sweep'],
  ];
  for (const [url, preset] of demos) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const blob = await res.blob();
      const p = await addPhotoBlob(blob, url.split('/').pop());
      if (p) { p.path = P.presetPath(preset); p.presetId = preset; }
    } catch { /* skip */ }
  }
  state.selected = 0;
  rebuildTimeline();
}

function registerSW() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

async function init() {
  loadPrefs();
  setLang(state.lang);
  try { renderer = new Renderer(glCanvas); }
  catch (e) {
    stageArea.innerHTML = `<div style="padding:24px;text-align:center;color:#ffc9b8;font-weight:700">${t('webglFail')}</div>`;
    return;
  }
  renderer.resize(...RES[state.res][state.ratio]);
  bind();
  syncControls();
  fitStage();
  rebuildPresets();
  updateTransport();

  await loadDemoPhotos();
  state.mode = 'edit';
  afterPhotosChanged();

  registerSW();

  // QA helper hook (non-visual): lets automated checks read state
  window.__flycut = { state, renderer, ai, frameAt, renderEdit, exportVideo, addPhotoFiles, analyzeCurrent };
}

init();
