/* FlyCut 플라이컷 — i18n (ko / en) */

const DICT = {
  ko: {
    brand: '플라이컷',
    tagline: '손가락 동선 드론 영상',
    docTitle: '플라이컷 FlyCut — 손가락 동선 드론 영상',
    save: '영상 저장',
    edit: '편집',
    panelTitle: '편집 패널',

    secPhotos: '사진 (최대 6장)',
    addPhoto: '사진 추가',
    photoN: '사진 {n}',
    moveUp: '앞으로',
    moveDown: '뒤로',
    remove: '삭제',

    secPresets: '추천 동선',
    presetForward: '안으로 전진',
    presetSweep: '좌→우 스위프',
    presetClimb: '대각 상승',
    presetScurve: '부드러운 S자',

    secFlight: '비행 효과',
    parallax: '입체감 (2.5D)',
    zoom: '줌 강도',
    bank: 'FPV 기울기 (뱅킹)',
    duration: '재생 시간',
    cinematic: '시네마틱 톤 (비네팅)',
    showDepth: '깊이맵 보기',
    showPath: '동선 보기',

    secAI: 'AI 깊이 분석',
    aiBtn: 'AI 깊이 분석',
    aiBtnBusy: '분석 중…',
    aiDesc: 'Depth Anything V2 Small (INT8 · 27MB)을 이 브라우저에서만 실행합니다. 처음 한 번만 내려받고 이후에는 캐시에서 불러옵니다. 현재 선택한 사진에 적용됩니다.',
    aiIdle: '아직 분석하지 않았어요. 기본 원근 깊이로도 바로 재생·저장됩니다.',
    aiDownload: 'AI 모델 내려받는 중… {p}%',
    aiLoading: '모델 준비 중…',
    aiInfer: 'AI 깊이 추론 중… (몇 초 걸려요)',
    aiDone: 'AI 깊이 적용 완료 · 추론 {ms}ms',
    aiCached: '캐시에 저장된 AI 깊이를 불러왔어요',
    aiError: 'AI 깊이 실패: {msg} — 기본 원근 깊이로 계속합니다',

    secExport: '영상 저장',
    resLabel: '해상도',
    exportHint: '누르면 처음부터 끝까지 실시간으로 그려 저장합니다. 브라우저가 MP4 녹화를 지원하면 MP4, 아니면 WebM으로 저장됩니다(확장자는 실제 형식 그대로).',
    exportBtn: '영상 저장',

    privacy: '사진과 영상은 이 브라우저 안에서만 처리됩니다. 서버로 전송되지 않습니다.',
    honest: '2.5D 원근 합성이라 벽 뒤로 돌아 들어가는 실제 3D 회전은 아닙니다.',

    clearPath: '동선 지우기',
    drawHint: '사진 위에 손가락(마우스)으로 비행 동선을 그려보세요',
    dropHere: '여기에 사진을 놓으세요',
    pathSet: '동선을 다시 그렸어요',
    pathCleared: '동선을 지웠어요 — 사진을 눌러 새로 그려보세요',
    presetApplied: '‘{name}’ 동선을 적용했어요',
    photoAdded: '사진 {n}장',
    maxPhotos: '최대 6장까지 넣을 수 있어요',
    photoRemoved: '사진을 삭제했어요',
    minPhotos: '최소 1장은 필요해요',
    photoLoadFail: '사진을 불러오지 못했어요',
    demoLoaded: '데모 실내 사진 2장으로 시작합니다',

    depthProcedural: '원근 깊이',
    depthAI: 'AI 깊이',
    depthChipLoading: 'AI 분석 중…',
    photoBadge: '{i} / {n}',

    play: '재생',
    pause: '일시정지',
    restart: '처음부터',
    backToEdit: '편집으로',

    recording: '영상 저장 중… {p}%',
    recordPrep: '준비 중…',
    recordDone: '저장 완료 · {dur}초 · {w}×{h} · {fmt}',
    recordError: '영상 저장 실패: {msg}',
    exportTitle: '영상 저장',
    exportResultTitle: '저장 완료',
    downloadAgain: '다시 다운로드',
    close: '닫기',
    exportingNote: '저장 중에는 화면을 그대로 두세요. ({dur}초)',
    codecNote: '형식: {fmt} · {w}×{h} · {dur}초 · {mb}MB',
    noMR: '이 브라우저는 영상 녹화(MediaRecorder)를 지원하지 않습니다',
    webglFail: '이 브라우저에서는 WebGL2를 쓸 수 없어요',
  },
  en: {
    brand: 'FlyCut',
    tagline: 'Finger-path drone video',
    docTitle: 'FlyCut — finger-path drone video from photos',
    save: 'Save video',
    edit: 'Edit',
    panelTitle: 'Edit panel',

    secPhotos: 'Photos (up to 6)',
    addPhoto: 'Add photos',
    photoN: 'Photo {n}',
    moveUp: 'Move earlier',
    moveDown: 'Move later',
    remove: 'Remove',

    secPresets: 'Route presets',
    presetForward: 'Push in',
    presetSweep: 'Left→Right sweep',
    presetClimb: 'Diagonal climb',
    presetScurve: 'Soft S-curve',

    secFlight: 'Flight feel',
    parallax: 'Depth (2.5D)',
    zoom: 'Zoom strength',
    bank: 'FPV banking',
    duration: 'Clip length',
    cinematic: 'Cinematic tone (vignette)',
    showDepth: 'Show depth map',
    showPath: 'Show route',

    secAI: 'AI depth analysis',
    aiBtn: 'Analyze depth (AI)',
    aiBtnBusy: 'Analyzing…',
    aiDesc: 'Runs Depth Anything V2 Small (INT8 · 27MB) entirely in this browser. It downloads once and is cached afterwards. Applies to the selected photo.',
    aiIdle: 'Not analyzed yet. Base perspective depth already works for playback and export.',
    aiDownload: 'Downloading AI model… {p}%',
    aiLoading: 'Preparing model…',
    aiInfer: 'Inferring AI depth… (a few seconds)',
    aiDone: 'AI depth applied · {ms}ms inference',
    aiCached: 'Loaded cached AI depth',
    aiError: 'AI depth failed: {msg} — continuing with base depth',

    secExport: 'Export video',
    resLabel: 'Resolution',
    exportHint: 'Renders and records in real time from start to end. Saves MP4 when the browser can record it, otherwise WebM — with the honest extension.',
    exportBtn: 'Save video',

    privacy: 'Photos and videos are processed only inside this browser. Nothing is sent to a server.',
    honest: 'This is 2.5D parallax compositing — not a true 3D turn behind walls.',

    clearPath: 'Clear route',
    drawHint: 'Draw a flight path on the photo with your finger (or mouse)',
    dropHere: 'Drop photos here',
    pathSet: 'Route updated',
    pathCleared: 'Route cleared — draw a new one on the photo',
    presetApplied: 'Applied the “{name}” route',
    photoAdded: '{n} photo(s)',
    maxPhotos: 'Up to 6 photos',
    photoRemoved: 'Photo removed',
    minPhotos: 'Keep at least one photo',
    photoLoadFail: 'Could not load the photo',
    demoLoaded: 'Starting with 2 demo interior photos',

    depthProcedural: 'Base depth',
    depthAI: 'AI depth',
    depthChipLoading: 'AI analyzing…',
    photoBadge: '{i} / {n}',

    play: 'Play',
    pause: 'Pause',
    restart: 'Restart',
    backToEdit: 'Back to edit',

    recording: 'Saving video… {p}%',
    recordPrep: 'Preparing…',
    recordDone: 'Saved · {dur}s · {w}×{h} · {fmt}',
    recordError: 'Export failed: {msg}',
    exportTitle: 'Export video',
    exportResultTitle: 'Saved',
    downloadAgain: 'Download again',
    close: 'Close',
    exportingNote: 'Leave this screen as it is while saving. ({dur}s)',
    codecNote: 'Format: {fmt} · {w}×{h} · {dur}s · {mb}MB',
    noMR: 'This browser does not support video recording (MediaRecorder)',
    webglFail: 'WebGL2 is not available in this browser',
  },
};

let lang = 'ko';

export function getLang() { return lang; }

export function setLang(l) {
  lang = (l === 'en') ? 'en' : 'ko';
  document.documentElement.lang = lang;
  document.title = t('docTitle');
}

export function t(key, vars) {
  let s = (DICT[lang] && DICT[lang][key] != null) ? DICT[lang][key] : (DICT.ko[key] != null ? DICT.ko[key] : key);
  if (vars) {
    for (const k of Object.keys(vars)) s = s.split('{' + k + '}').join(String(vars[k]));
  }
  return s;
}

export function applyI18n(root) {
  const scope = root || document;
  scope.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  scope.querySelectorAll('[data-i18n-title]').forEach((el) => {
    const s = t(el.dataset.i18nTitle);
    el.title = s;
    el.setAttribute('aria-label', s);
  });
}
