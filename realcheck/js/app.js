/* ==========================================================================
   RealCheck — 메인 앱 (사진 업로드 → 3단계 온디바이스 판별)
   ========================================================================== */
import { parseImageMetadata } from './metadata.js';
import { runForensics } from './forensics.js';
import { AIModel, AI_MODEL } from './ai-model.js';

const $ = (s) => document.querySelector(s);

const el = {
  dropScreen: $('#dropScreen'), resultScreen: $('#resultScreen'),
  dropZone: $('#dropZone'), dropSub: $('#dropZone .drop-sub'),
  fileInput: $('#fileInput'), cameraInput: $('#cameraInput'),
  previewImg: $('#previewImg'), fileChips: $('#fileChips'),
  scoreNum: $('#scoreNum'), gaugeArc: $('#gaugeArc'),
  verdictBadge: $('#verdictBadge'), verdictReason: $('#verdictReason'), verdictCaveat: $('#verdictCaveat'),
  scoreMeta: $('#scoreMeta'), scoreMetaVal: $('#scoreMetaVal'), scoreMetaBar: $('#scoreMetaBar'), scoreMetaSub: $('#scoreMetaSub'),
  scoreForensic: $('#scoreForensic'), scoreForensicVal: $('#scoreForensicVal'), scoreForensicBar: $('#scoreForensicBar'), scoreForensicSub: $('#scoreForensicSub'),
  scoreAi: $('#scoreAi'), scoreAiVal: $('#scoreAiVal'), scoreAiBar: $('#scoreAiBar'), scoreAiSub: $('#scoreAiSub'),
  busyLine: $('#busyLine'), busyText: $('#busyText'),
  metaPill: $('#metaPill'), metaFlags: $('#metaFlags'), metaSignals: $('#metaSignals'), metaC2pa: $('#metaC2pa'), metaExif: $('#metaExif'), metaTexts: $('#metaTexts'),
  forensicPill: $('#forensicPill'), elaCanvas: $('#elaCanvas'), fftCanvas: $('#fftCanvas'), noiseCanvas: $('#noiseCanvas'), forensicNotes: $('#forensicNotes'), forensicMetrics: $('#forensicMetrics'),
  aiPill: $('#aiPill'), aiBody: $('#aiBody'), aiModelName: $('#aiModelName'), aiModelDetail: $('#aiModelDetail'),
  modelBadge: $('#modelBadge'), modelBadgeText: $('#modelBadgeText'), btnModelRetry: $('#btnModelRetry'),
};
el.aiModelName.textContent = AI_MODEL.name;
el.aiModelDetail.textContent = AI_MODEL.detail;

const model = new AIModel();
let jobSeq = 0;
let lastFile = null;
let previewUrl = null;
let currentDecoded = null;
let state = null; // { meta, forens, ai }

const GAUGE_C = 2 * Math.PI * 50;
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

function fmtBytes(n) {
  if (n == null) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

/* ------------------------------------------------------------------ 모델 상태 */
function updateModelBadge(m) {
  const cls = m.status === 'ready' ? 'ready' : m.status === 'loading' ? 'loading' : m.status === 'error' ? 'error' : 'idle';
  el.modelBadge.className = 'badge ' + cls;
  el.modelBadgeText.textContent =
    m.status === 'ready' ? 'AI 모델 준비됨' :
    m.status === 'loading' ? `AI 모델 로딩 ${Math.round((m.progress || 0) * 100)}%` :
    m.status === 'error' ? 'AI 모델 오프라인' : 'AI 모델 대기';
  el.btnModelRetry.hidden = m.status !== 'error';
  if (state && !state.ai) {
    if (m.status === 'loading') renderAILoading(m.progress || 0);
    else if (m.status === 'error') renderAIError(m.error);
  }
}
model.onStatus(updateModelBadge);

function retryModel() {
  if (model.status === 'loading') return;
  model.load().then(() => {
    if (lastFile) handleFile(lastFile);
  }).catch(() => { /* 상태 배지·카드에 표시됨 */ });
}
el.btnModelRetry.addEventListener('click', retryModel);

/* ------------------------------------------------------------------ 화면 전환 */
function showResultScreen() {
  el.dropScreen.hidden = true;
  el.resultScreen.hidden = false;
}
function showDropScreen() {
  el.dropScreen.hidden = false;
  el.resultScreen.hidden = true;
  jobSeq++;
  if (currentDecoded && currentDecoded.close) { try { currentDecoded.close(); } catch { /* */ } }
  currentDecoded = null;
  state = null;
  if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
}
function setBusy(text) {
  if (text) { el.busyLine.hidden = false; el.busyText.textContent = text; }
  else el.busyLine.hidden = true;
}

function resetResultDom() {
  state = null;
  el.scoreNum.textContent = '--';
  el.gaugeArc.style.strokeDashoffset = GAUGE_C;
  el.gaugeArc.style.stroke = 'var(--warn)';
  el.verdictBadge.className = 'verdict-badge mid';
  el.verdictBadge.textContent = '분석 중…';
  el.verdictReason.textContent = '사진을 분석하고 있어요…';
  el.verdictCaveat.textContent = '메타데이터가 없거나 카톡·스크린샷으로 압축된 사진은 단서가 줄어 정확도가 낮아질 수 있어요.';
  el.fileChips.innerHTML = '';
  el.scoreMeta.className = 'score-card'; el.scoreMetaVal.textContent = '--'; el.scoreMetaBar.style.width = '0%'; el.scoreMetaSub.textContent = '검사 중…';
  el.scoreForensic.className = 'score-card'; el.scoreForensicVal.textContent = '--'; el.scoreForensicBar.style.width = '0%'; el.scoreForensicSub.textContent = '분석 중…';
  el.scoreAi.className = 'score-card'; el.scoreAiVal.textContent = '--'; el.scoreAiBar.style.width = '0%'; el.scoreAiSub.textContent = '대기 중…';
  el.metaPill.className = 'pill'; el.metaPill.textContent = '--';
  el.metaFlags.innerHTML = ''; el.metaSignals.innerHTML = '';
  el.metaC2pa.hidden = true; el.metaExif.hidden = true; el.metaTexts.hidden = true;
  el.forensicPill.className = 'pill'; el.forensicPill.textContent = '--';
  el.forensicNotes.innerHTML = ''; el.forensicMetrics.innerHTML = '';
  el.aiPill.className = 'pill'; el.aiPill.textContent = '--';
  el.aiBody.innerHTML = '';
  for (const c of [el.elaCanvas, el.fftCanvas, el.noiseCanvas]) {
    const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height);
  }
  el.elaCanvas.width = 0; el.elaCanvas.height = 0;
  el.noiseCanvas.width = 0; el.noiseCanvas.height = 0;
}

/* ------------------------------------------------------------------ 이미지 디코딩 */
async function decodeImage(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { src: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close && bmp.close() };
    } catch { /* 옵션 미지원 → 기본 */ }
    try {
      const bmp = await createImageBitmap(file);
      return { src: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close && bmp.close() };
    } catch { /* img 폴백 */ }
  }
  return await new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ src: img, w: img.naturalWidth, h: img.naturalHeight, close: () => URL.revokeObjectURL(url) });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('이미지를 열 수 없어요 — HEIC 등 브라우저가 지원하지 않는 형식일 수 있습니다.')); };
    img.src = url;
  });
}

/* ------------------------------------------------------------------ 분석 파이프라인 */
async function handleFile(file) {
  if (!file) return;
  const looksImage = /^image\//.test(file.type) || /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(file.name || '');
  if (!looksImage) {
    el.dropSub.textContent = '이미지 파일만 분석할 수 있어요 (JPG · PNG · WebP).';
    return;
  }
  lastFile = file;
  const job = ++jobSeq;

  if (currentDecoded && currentDecoded.close) { try { currentDecoded.close(); } catch { /* */ } }
  currentDecoded = null;

  showResultScreen();
  resetResultDom();
  setBusy('사진을 준비하는 중…');
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = URL.createObjectURL(file);
  el.previewImg.src = previewUrl;

  /* --- 디코딩 --- */
  let decoded;
  try { decoded = await decodeImage(file); }
  catch (e) {
    if (job !== jobSeq) return;
    el.verdictBadge.className = 'verdict-badge mid';
    el.verdictBadge.textContent = '열 수 없음';
    el.verdictReason.textContent = e.message || '이미지를 디코딩할 수 없어요.';
    setBusy(null);
    return;
  }
  if (job !== jobSeq) { if (decoded.close) decoded.close(); return; }
  currentDecoded = decoded;
  state = { meta: null, forens: null, ai: null };

  /* --- ① 메타데이터 --- */
  let meta;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    meta = await parseImageMetadata(bytes, { type: file.type, width: decoded.w, height: decoded.h });
  } catch (e) {
    meta = {
      format: (file.type || '').split('/')[1]?.toUpperCase() || '기타', width: decoded.w, height: decoded.h, fileSize: file.size,
      exifRows: [], flags: [{ type: 'info', text: '메타데이터를 읽지 못했습니다: ' + (e.message || e) }], signals: [], strongSignals: [],
      c2paActions: [], texts: [], cameraEvidence: false, partialExif: false, hasExif: false, hasXmp: false, hasC2PA: false,
      score: 50, level: 'none',
    };
  }
  if (job !== jobSeq) return;
  state.meta = meta;
  renderMeta(meta);
  updateVerdict();

  /* --- ② 픽셀·주파수 포렌식 --- */
  setBusy('픽셀·주파수 포렌식 분석 중…');
  await nextFrame();
  let forens = null;
  try {
    forens = await runForensics(decoded.src, decoded.w, decoded.h, { isPng: meta.format === 'PNG' });
  } catch (e) {
    if (job !== jobSeq) return;
    el.forensicPill.className = 'pill warn';
    el.forensicPill.textContent = '일부 실패';
    el.forensicNotes.innerHTML = `<div class="flag warn"><span class="fi">!</span><span>포렌식 분석 오류: ${esc(e.message || e)}</span></div>`;
  }
  if (job !== jobSeq) return;
  if (forens) { state.forens = forens; renderForensics(forens); }
  updateVerdict();

  /* --- ③ 온디바이스 AI 모델 --- */
  let ai = null;
  if (model.status === 'error') {
    renderAIError(model.error);
  } else {
    setBusy(model.status === 'ready' ? 'AI 모델 추론 중…' : 'AI 모델 준비 중…');
    if (model.status !== 'ready') renderAILoading(model.progress || 0);
    try {
      await model.load();
      if (job !== jobSeq) return;
      setBusy('AI 모델 추론 중…');
      await nextFrame();
      ai = await model.classify(decoded.src, decoded.w, decoded.h);
      if (job !== jobSeq) return;
      state.ai = ai;
      renderAIReady(ai);
    } catch (e) {
      if (job !== jobSeq) return;
      renderAIError(model.error || e.message || String(e));
    }
  }
  if (job !== jobSeq) return;
  updateVerdict();
  setBusy(null);
}

/* ------------------------------------------------------------------ ① 메타데이터 렌더 */
function renderMeta(meta) {
  const chips = [meta.format];
  if (meta.width && meta.height) chips.push(`${meta.width}×${meta.height}`);
  if (meta.fileSize != null) chips.push(fmtBytes(meta.fileSize));
  if (meta.hasExif) chips.push('EXIF');
  if (meta.hasXmp) chips.push('XMP');
  if (meta.hasC2PA) chips.push('C2PA');
  if (meta.icc) chips.push('ICC');
  el.fileChips.innerHTML = chips.map((c) => `<span>${esc(c)}</span>`).join('');

  const icon = { good: '✓', bad: '✕', warn: '!', info: 'i' };
  el.metaFlags.innerHTML = meta.flags.map((f) => `<div class="flag ${f.type}"><span class="fi">${icon[f.type] || 'i'}</span><span>${esc(f.text)}</span></div>`).join('');

  if (meta.signals.length) {
    el.metaSignals.innerHTML = meta.signals.slice(0, 8).map((s) => `
      <div class="signal">
        <b>${esc(s.label)}</b><span class="where">${esc(s.where)}</span>
        ${s.snippet ? `<code>${esc(s.snippet)}</code>` : ''}
      </div>`).join('');
  } else {
    el.metaSignals.innerHTML = '';
  }

  if (meta.c2paActions && meta.c2paActions.length) {
    el.metaC2pa.hidden = false;
    el.metaC2pa.innerHTML = `<div class="sub-title">C2PA / Content Credentials</div><ul>${meta.c2paActions.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>`;
  } else {
    el.metaC2pa.hidden = true;
  }

  if (meta.exifRows && meta.exifRows.length) {
    el.metaExif.hidden = false;
    el.metaExif.innerHTML = `<div class="sub-title">EXIF 촬영 정보</div><dl class="kv">${meta.exifRows.map((r) => `<dt>${esc(r.label)}</dt><dd>${esc(r.value)}</dd>`).join('')}</dl>`;
  } else {
    el.metaExif.hidden = true;
  }

  if (meta.texts && meta.texts.length) {
    el.metaTexts.hidden = false;
    el.metaTexts.innerHTML = `<div class="sub-title">텍스트 청크 (${meta.texts.length})</div><dl class="kv">${meta.texts.slice(0, 6).map((t) => `<dt>${esc(t.key || '(키 없음)')}</dt><dd>${esc((t.preview || '').replace(/\s+/g, ' ').slice(0, 120))}${t.len > 120 ? '…' : ''}</dd>`).join('')}</dl>`;
  } else {
    el.metaTexts.hidden = true;
  }

  // 점수 카드
  const s = meta.score;
  el.scoreMeta.className = 'score-card ' + scoreClass(s);
  el.scoreMetaVal.textContent = s;
  el.scoreMetaBar.style.width = s + '%';
  el.scoreMetaSub.textContent = meta.level === 'ai' ? `AI 흔적 ${meta.strongSignals.length}건` :
    meta.level === 'camera' ? '카메라 촬영 정보 있음' :
    meta.level === 'partial' ? 'EXIF 일부 있음' : '메타데이터 없음';

  if (meta.level === 'ai') { el.metaPill.className = 'pill bad'; el.metaPill.textContent = `AI 흔적 ${meta.strongSignals.length}건`; }
  else if (meta.level === 'camera') { el.metaPill.className = 'pill good'; el.metaPill.textContent = '카메라 촬영 정보'; }
  else if (meta.level === 'partial') { el.metaPill.className = 'pill good'; el.metaPill.textContent = 'EXIF 일부'; }
  else { el.metaPill.className = 'pill warn'; el.metaPill.textContent = '메타데이터 없음'; }
}

/* ------------------------------------------------------------------ ② 포렌식 렌더 */
function drawCanvas(target, src) {
  target.width = src.width; target.height = src.height;
  const g = target.getContext('2d');
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0);
}

function renderForensics(f) {
  drawCanvas(el.elaCanvas, f.ela.canvas);
  drawCanvas(el.fftCanvas, f.fft.canvas);
  drawCanvas(el.noiseCanvas, f.noise.canvas);

  const icon = { good: '✓', bad: '✕', warn: '!', info: 'i' };
  el.forensicNotes.innerHTML = f.notes.map((n) => `<div class="flag ${n.type}"><span class="fi">${icon[n.type] || 'i'}</span><span>${esc(n.text)}</span></div>`).join('');

  const m = [
    ['ELA 평균 오차', f.ela.mean.toFixed(2)],
    ['ELA p99 / 최대', `${f.ela.p99} / ${Math.round(f.ela.max)}`],
    ['ELA 블록 편차비', `${f.ela.blockRatio.toFixed(1)}×`],
    ['ELA 큰 오차 비율', `${(f.ela.highFrac * 100).toFixed(1)}%`],
    ['고주파 에너지 비율', `${(f.fft.hfRatio * 100).toFixed(2)}%`],
    ['주기 피크 비율', `${f.fft.peakRatio.toFixed(1)}× (r=${f.fft.peakR.toFixed(2)})`],
    ['스펙트럼 평탄도', f.fft.flatness.toFixed(2)],
    ['노이즈 평균 |L|', f.noise.meanAbs.toFixed(2)],
    ['블록 분산 중앙값', f.noise.blockMedianVar.toFixed(2)],
    ['노이즈 균일도(CV)', f.noise.cv.toFixed(2)],
    ['매끄러운 영역', `${(f.noise.smoothFrac * 100).toFixed(0)}%`],
  ];
  el.forensicMetrics.innerHTML = m.map(([k, v]) => `<div class="metric"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');

  const s = f.score;
  el.scoreForensic.className = 'score-card ' + scoreClass(s);
  el.scoreForensicVal.textContent = s;
  el.scoreForensicBar.style.width = s + '%';
  el.scoreForensicSub.textContent = `주기 피크 ${f.fft.peakRatio.toFixed(1)}× · 고주파 ${(f.fft.hfRatio * 100).toFixed(1)}%`;

  const anyWarn = f.notes.some((n) => n.type === 'warn' || n.type === 'bad');
  if (s >= 70) { el.forensicPill.className = 'pill bad'; el.forensicPill.textContent = '이상 신호 다수'; }
  else if (s >= 48 || anyWarn) { el.forensicPill.className = 'pill warn'; el.forensicPill.textContent = '주의 신호'; }
  else { el.forensicPill.className = 'pill good'; el.forensicPill.textContent = '특이 패턴 없음'; }
}

/* ------------------------------------------------------------------ ③ AI 모델 렌더 */
function renderAILoading(progress) {
  if (!state) return;
  el.aiPill.className = 'pill warn';
  el.aiPill.textContent = '모델 로딩 중';
  el.aiBody.innerHTML = `
    <div class="ai-msg"><span class="spinner"></span><span>온디바이스 AI 모델을 내려받는 중… ${Math.round(progress * 100)}%</span></div>
    <div class="ai-progress"><i style="width:${clamp(progress * 100, 2, 100)}%"></i></div>`;
  el.scoreAi.className = 'score-card';
  el.scoreAiVal.textContent = '--';
  el.scoreAiSub.textContent = `모델 로딩 ${Math.round(progress * 100)}%`;
}

function renderAIError(msg) {
  if (!state) return;
  el.aiPill.className = 'pill bad';
  el.aiPill.textContent = '로드 실패';
  el.aiBody.innerHTML = `
    <div class="ai-msg error"><span>⚠ AI 모델을 불러오지 못했어요: ${esc(msg || '알 수 없는 오류')}</span>
      <button id="btnAiRetryInline" class="mini-btn" type="button">↻ 다시 시도</button></div>
    <p class="card-note">모델 없이도 ① 메타데이터와 ② 픽셀 포렌식 결과로 판별을 계속합니다.</p>`;
  const b = document.getElementById('btnAiRetryInline');
  if (b) b.addEventListener('click', retryModel);
  el.scoreAi.className = 'score-card';
  el.scoreAiVal.textContent = '--';
  el.scoreAiSub.textContent = '모델 로드 실패 — 재시도 가능';
}

function renderAIReady(ai) {
  if (!state) return;
  const fakePct = ai.fake * 100, realPct = ai.real * 100;
  const rows = (ai.models || []).map((m) => {
    const pct = m.p * 100;
    const c = pct >= 70 ? 'bad' : pct >= 35 ? 'mid' : 'good';
    return `<div class="ai-model-item"><span>${esc(m.short)}</span><b class="${c}">AI ${pct >= 10 ? pct.toFixed(1) : pct.toFixed(2)}%</b></div>`;
  }).join('');
  const warn = ai.disagree
    ? `<div class="flag warn"><span class="fi">!</span><span>두 모델의 판단이 엇갈렸어요 — 보수적으로 낮은 값(${fakePct.toFixed(1)}%)을 종합 AI 확률로 쓰고, '판별 보류'로 처리합니다.</span></div>`
    : '';
  const detail = (ai.models || []).map((m) => `${m.short} ${m.ms}ms · logit ${m.logit.toFixed(2)}`).join(' / ');
  el.aiBody.innerHTML = `
    <div class="ai-prob">
      <div class="ai-prob-card real"><small>실제 사진일 확률</small><b>${realPct.toFixed(1)}%</b></div>
      <div class="ai-prob-card fake ${fakePct >= 35 && fakePct < 70 ? 'mid' : ''}"><small>AI 생성일 확률 (보수적 결합)</small><b>${fakePct.toFixed(1)}%</b></div>
    </div>
    <div class="ai-models">${rows}</div>
    ${warn}
    <div class="ai-time">추론 ${ai.ms}ms (${detail}) · 입력 384×384 (짧은 변 440 리샘플 후 중앙 크롭) · 결합 = min(두 모델)</div>`;
  const cls = scoreClass(fakePct);
  el.scoreAi.className = 'score-card ' + cls;
  el.scoreAiVal.textContent = Math.round(fakePct);
  el.scoreAiBar.style.width = clamp(fakePct, 0, 100) + '%';
  el.scoreAiSub.textContent = `2-모델 보수적 결합 · 추론 ${ai.ms}ms`;
  if (ai.disagree) { el.aiPill.className = 'pill warn'; el.aiPill.textContent = '모델 의견 엇갈림'; }
  else if (fakePct >= 70) { el.aiPill.className = 'pill bad'; el.aiPill.textContent = 'AI 생성 의심'; }
  else if (fakePct >= 35) { el.aiPill.className = 'pill warn'; el.aiPill.textContent = '경계선'; }
  else { el.aiPill.className = 'pill good'; el.aiPill.textContent = '실제 사진 쪽'; }
}

/* ------------------------------------------------------------------ 종합 판정 */
function scoreClass(s) { return s >= 70 ? 'bad' : s >= 35 ? 'mid' : 'good'; }

function computeVerdict(meta, forens, ai) {
  const mScore = meta ? meta.score : 50;
  const fScore = forens ? forens.score : 50;
  const strong = !!(meta && meta.strongSignals && meta.strongSignals.length);
  const hasCamera = !!(meta && (meta.cameraEvidence || meta.partialExif));
  const hasMeta = !!(strong || hasCamera);
  const aiPct = ai ? ai.fake * 100 : null;
  const disagree = !!(ai && ai.disagree);

  let raw;
  if (ai) {
    if (strong) raw = 90 + Math.min(10, aiPct / 10);
    else if (hasMeta) raw = 0.25 * mScore + 0.15 * fScore + 0.60 * aiPct;
    else raw = 0.10 * mScore + 0.20 * fScore + 0.70 * aiPct;
  } else {
    if (strong) raw = 95;
    else if (hasMeta) raw = 0.55 * mScore + 0.45 * fScore;
    else raw = 0.35 * mScore + 0.65 * fScore;
  }
  let overall = Math.round(clamp(raw, 0, 100));

  const modelLine = ai ? ai.models.map((m) => `${m.short} ${(m.p * 100).toFixed(m.p >= 0.1 ? 0 : 1)}%`).join(' · ') : '';
  const realPctStr = ai ? (100 - aiPct).toFixed(1) : '';

  // 판정 보류 보정: (1) 두 모델의 판단이 엇갈림 (2) 메타데이터 없음 + AI 점수가 애매(≥15%) —
  // 이런 경우 섣불리 '실제 사진 가능성 높음'으로 단정하지 않고 '단서 부족 · 판별 보류'로 안내합니다.
  const ambiguousNoMeta = !!(ai && !hasMeta && !strong && !disagree && aiPct >= 15);
  if (ai && !strong && (disagree || ambiguousNoMeta) && overall < 70) {
    overall = Math.max(overall, 35);
  }

  let cls, label, reason;
  if (overall >= 70) {
    cls = 'bad'; label = 'AI 생성 의심 높음';
    if (strong) reason = `메타데이터에서 AI 생성 흔적이 발견됐어요 — ${meta.strongSignals[0].label}`;
    else if (ai) reason = `온디바이스 AI 모델 2종이 모두 AI 생성 쪽으로 판단했어요 (${modelLine}).`;
    else reason = `메타데이터·포렌식 지표에서 AI 생성 신호가 강하게 나타났어요.`;
  } else if (overall >= 35) {
    cls = 'mid';
    if (disagree) {
      label = hasMeta ? '판별 보류 · 모델 의견 엇갈림' : '단서 부족 · 판별 보류';
      reason = `두 AI 모델의 판단이 엇갈렸어요 (${modelLine}). 보수적으로 낮은 값을 쓰되 단정하지 않고 판별을 보류합니다.`;
    } else if (!hasMeta) {
      label = '단서 부족 · 판별 보류';
      reason = ai
        ? `메타데이터(EXIF) 단서가 없고 AI 모델 점수도 애매해요 (${modelLine}). 실제 사진이라고 단정하기 어려워 판별을 보류합니다.`
        : `메타데이터 단서가 없고 AI 모델도 아직 반영되지 않아 판별을 보류합니다.`;
    } else if (ai) {
      label = '판별 보류';
      reason = `지표가 엇갈려요 — AI 모델 ${aiPct.toFixed(0)}% (${modelLine}) · 메타데이터 ${mScore}점 · 포렌식 ${fScore}점.`;
    } else {
      label = '판별 보류';
      reason = `AI 모델 없이 메타데이터·포렌식 결과만 반영했어요 — 단서가 부족해 판별을 보류합니다.`;
    }
  } else {
    cls = 'good'; label = '실제 사진 가능성 높음';
    if (meta && meta.cameraEvidence) {
      const cam = [meta.exif.make, meta.exif.model].filter(Boolean).join(' ') || 'EXIF';
      reason = ai
        ? `카메라 촬영 정보(${cam})가 확인되고, AI 모델 2종도 실제 사진(${realPctStr}%)으로 판단했어요.`
        : `카메라 촬영 정보(${cam})가 확인됐어요. (AI 모델 미반영)`;
    } else if (ai) {
      reason = `AI 모델 2종이 모두 실제 사진(${realPctStr}%)으로 판단했어요 (${modelLine}).`;
    } else {
      reason = `포렌식 지표에서 특이 패턴이 발견되지 않았어요. (AI 모델 미반영)`;
    }
  }

  let caveat = '메타데이터가 없거나 카톡·스크린샷으로 압축된 사진은 단서가 줄어 정확도가 낮아질 수 있어요.';
  if (!ai) caveat = 'AI 모델이 아직 로드되지 않아 ①·② 결과만 반영했어요. ' + caveat;
  else if (strong) caveat = 'AI 생성 흔적이 메타데이터에서 확인됐어요. 메타데이터는 위조·재저장될 수 있어 AI 모델 결과와 함께 참고하세요.';
  else if (disagree) caveat = '두 AI 모델이 서로 다른 판단을 했어요. 원본 파일과 출처, 메타데이터(EXIF)를 함께 확인하세요.';
  else if (meta && !hasMeta) caveat = '이 사진은 메타데이터(EXIF)가 없어 AI 모델 2종·픽셀 지표 중심으로 판단했어요. 카톡·스크린샷으로 압축된 사진은 정확도가 낮아질 수 있어요.';
  else if (meta && meta.cameraEvidence && ai && aiPct >= 70) caveat = '촬영 정보(EXIF)는 위조·재사용될 수 있어 AI 모델 결과와 함께 참고하세요.';

  return { overall, cls, label, reason, caveat };
}

function updateVerdict() {
  if (!state) return;
  const v = computeVerdict(state.meta, state.forens, state.ai);
  el.scoreNum.textContent = v.overall;
  el.gaugeArc.style.strokeDashoffset = GAUGE_C * (1 - v.overall / 100);
  el.gaugeArc.style.stroke = v.cls === 'good' ? 'var(--ok)' : v.cls === 'mid' ? 'var(--warn)' : 'var(--bad)';
  el.verdictBadge.className = 'verdict-badge ' + v.cls;
  el.verdictBadge.textContent = v.label;
  el.verdictReason.textContent = v.reason;
  el.verdictCaveat.textContent = v.caveat;
}

/* ------------------------------------------------------------------ 입력 이벤트 */
el.dropZone.addEventListener('click', (e) => {
  if (e.target.closest('button')) return;
  el.fileInput.click();
});
el.dropZone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.fileInput.click(); }
});
$('#btnPickFile').addEventListener('click', (e) => { e.stopPropagation(); el.fileInput.click(); });
$('#btnCamera').addEventListener('click', (e) => { e.stopPropagation(); el.cameraInput.click(); });
$('#btnPaste').addEventListener('click', async (e) => {
  e.stopPropagation();
  try {
    if (navigator.clipboard && navigator.clipboard.read) {
      const items = await navigator.clipboard.read();
      for (const it of items) {
        const type = it.types.find((t) => t.startsWith('image/'));
        if (type) { const blob = await it.getType(type); handleFile(new File([blob], 'clipboard.' + type.split('/')[1], { type })); return; }
      }
    }
    el.dropSub.textContent = '클립보드에 이미지가 없어요 — Ctrl+V(폰은 길게 눌러 붙여넣기)로도 붙일 수 있어요.';
  } catch {
    el.dropSub.textContent = '키보드 Ctrl+V로 붙여넣거나 「사진 선택」을 눌러 주세요.';
  }
});
$('#btnReset').addEventListener('click', showDropScreen);
$('#brand').addEventListener('click', showDropScreen);

el.fileInput.addEventListener('change', () => { const f = el.fileInput.files[0]; el.fileInput.value = ''; if (f) handleFile(f); });
el.cameraInput.addEventListener('change', () => { const f = el.cameraInput.files[0]; el.cameraInput.value = ''; if (f) handleFile(f); });

document.addEventListener('paste', (e) => {
  const items = (e.clipboardData && e.clipboardData.items) || [];
  for (const it of items) {
    if (it.type && it.type.startsWith('image/')) {
      const f = it.getAsFile();
      if (f) { e.preventDefault(); handleFile(f); return; }
    }
  }
});

let dragDepth = 0;
window.addEventListener('dragenter', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { dragDepth++; el.dropZone.classList.add('dragover'); if (el.resultScreen.hidden === false && el.dropScreen.hidden) showDropScreen(); } });
window.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
window.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) el.dropZone.classList.remove('dragover'); });
window.addEventListener('drop', (e) => {
  if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
  e.preventDefault();
  dragDepth = 0; el.dropZone.classList.remove('dragover');
  handleFile(e.dataTransfer.files[0]);
});

/* ------------------------------------------------------------------ 시작 */
updateModelBadge(model);
setTimeout(() => { model.load().catch(() => { /* 배지·카드에 표시 */ }); }, 250);
