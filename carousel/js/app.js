/* ==========================================================================
   이음컷 SeamCut — 이음새 없는 캐러셀 메이커
   100% 브라우저 Canvas/DOM. 사진은 서버로 전송되지 않습니다.
   ========================================================================== */
(function () {
  'use strict';

  /* ---------------- constants ---------------- */
  const RATIOS = { '4:5': [1080, 1350], '9:16': [1080, 1920], '1:1': [1080, 1080] };
  const FONT = "'Pretendard','Pretendard Variable','Noto Sans KR','Apple SD Gothic Neo',system-ui,-apple-system,'Segoe UI',sans-serif";
  const MAX_DIM = 1800;          // 업로드 사진 최대 변 (메모리 절약)
  const HIST_MAX = 40;           // undo 스텝
  const SNAP_PX = 8;             // 스냅 감도(화면 px)

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
  const uid = () => 'e' + Math.random().toString(36).slice(2, 9);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------------- i18n ---------------- */
  const I18N = {
    ko: {
      brand: '이음컷', tagline: '이음새 없는 캐러셀',
      undo: '실행 취소', redo: '다시 실행', preview: '미리보기', saveAll: 'PNG 저장',
      edit: '편집', fit: '맞춤', guides: '경계선', photo: '사진', text: '텍스트', badge: '배지',
      saveOne: '1장', panelTitle: '편집 패널', secTemplates: '템플릿', secBg: '배경', secAdd: '추가',
      bgSolid: '단색', bgGrad: '그라데이션', bgC1: '색 1', bgC2: '색 2', bgAngle: '각도',
      secSel: '선택한 요소', secPageNum: '페이지 번호', pageNumAuto: '1/N 배지 자동 추가',
      secExport: '저장', exportHint: '각 장을 원본 해상도 PNG로 정확히 잘라 ZIP 한 파일로 저장합니다. 워터마크는 없습니다.',
      privacy: '사진은 이 브라우저 안에서만 처리됩니다. 서버로 전송되지 않습니다.',
      pvTip: '좌우로 넘겨 이음새를 확인하세요', dropHere: '여기에 사진을 놓으세요',
      tplBlank: '빈 캔버스', tplVlog: '브이로그 · 포토덤프', tplPromo: '매장 · 상품 홍보',
      tplBefore: '전 · 후 비교', tplMag: '미니멀 매거진',
      selEmpty: '캔버스의 사진이나 글자를 눌러 선택하세요. 사진을 끌어다 놓거나 아래 [사진] 버튼으로 추가할 수 있습니다.',
      selTitlePhoto: '사진', selTitleText: '글자', selTitleBadge: '배지', selTitlePageNum: '페이지 번호',
      replace: '사진 바꾸기', corners: '둥근 모서리', border: '테두리', borderW: '두께', borderC: '색',
      polaroid: '폴라로이드', opacity: '불투명도', flip: '좌우 반전', scale: '크기', rotate: '회전',
      forward: '앞으로', back: '뒤로', dup: '복제', del: '삭제',
      content: '내용', weight: '굵기', align: '정렬', boxbg: '배경 박스', none: '없음', pill: '알약', rect: '사각',
      textColor: '글자색', boxColor: '박스색', width: '폭',
      charSize: '글자 크기', addPhoto: '사진 추가', pageNumHint: '페이지 번호는 캔버스에서 직접 옮길 수 있습니다.',
      working: 'PNG를 만드는 중…', done: '저장했습니다', zipDone: 'ZIP 저장 완료', oneDone: 'PNG 저장 완료',
      err: '문제가 생겼습니다', photoOnly: '이미지 파일만 올릴 수 있습니다',
      added: '장 추가', replaced: '사진을 바꿨습니다', noEl: '먼저 요소를 선택하세요',
      slideAddMax: '최대 10장까지', slideMin: '최소 2장', newText: '글자를 입력하세요', newBadge: '배지',
      previewTitle: '미리보기', pvOf: '/',
      on: '켬', off: '끔', tplApplied: '템플릿을 적용했습니다'
    },
    en: {
      brand: 'SeamCut', tagline: 'Seamless carousels',
      undo: 'Undo', redo: 'Redo', preview: 'Preview', saveAll: 'Save PNGs',
      edit: 'Edit', fit: 'Fit', guides: 'Seams', photo: 'Photo', text: 'Text', badge: 'Badge',
      saveOne: 'Slide', panelTitle: 'Editor', secTemplates: 'Templates', secBg: 'Background', secAdd: 'Add',
      bgSolid: 'Solid', bgGrad: 'Gradient', bgC1: 'Color 1', bgC2: 'Color 2', bgAngle: 'Angle',
      secSel: 'Selected element', secPageNum: 'Page numbers', pageNumAuto: 'Auto 1/N badge',
      secExport: 'Export', exportHint: 'Each slide is cut at full resolution and saved as a single ZIP. No watermark.',
      privacy: 'Photos are processed in this browser only. Nothing is uploaded to a server.',
      pvTip: 'Swipe across to check the seams', dropHere: 'Drop photos here',
      tplBlank: 'Blank canvas', tplVlog: 'Vlog · photo dump', tplPromo: 'Shop · product promo',
      tplBefore: 'Before · after', tplMag: 'Minimal magazine',
      selEmpty: 'Tap a photo or text on the canvas to select it. Drop photos in, or use the Photo button below.',
      selTitlePhoto: 'Photo', selTitleText: 'Text', selTitleBadge: 'Badge', selTitlePageNum: 'Page number',
      replace: 'Replace photo', corners: 'Corner radius', border: 'Border', borderW: 'Width', borderC: 'Color',
      polaroid: 'Polaroid frame', opacity: 'Opacity', flip: 'Flip', scale: 'Size', rotate: 'Rotation',
      forward: 'Bring forward', back: 'Send back', dup: 'Duplicate', del: 'Delete',
      content: 'Content', weight: 'Weight', align: 'Align', boxbg: 'Text box', none: 'None', pill: 'Pill', rect: 'Rect',
      textColor: 'Text color', boxColor: 'Box color', width: 'Width',
      charSize: 'Font size', addPhoto: 'Add photo', pageNumHint: 'Drag the page number on the canvas to move it.',
      working: 'Rendering PNGs…', done: 'Saved', zipDone: 'ZIP saved', oneDone: 'PNG saved',
      err: 'Something went wrong', photoOnly: 'Only image files can be added',
      added: ' added', replaced: 'Photo replaced', noEl: 'Select an element first',
      slideAddMax: 'Up to 10 slides', slideMin: 'At least 2 slides', newText: 'Type something', newBadge: 'Badge',
      previewTitle: 'Preview', pvOf: '/',
      on: 'On', off: 'Off', tplApplied: 'Template applied'
    }
  };
  let lang = localStorage.getItem('seamcut.lang') || 'ko';
  const t = (k) => (I18N[lang] && I18N[lang][k]) || I18N.ko[k] || k;

  /* ---------------- generated art (SVG) ---------------- */
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return function () { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  const PALETTES = [
    ['#ff9a5a', '#c2410c', '#ffd08a'], ['#7dd3fc', '#0c4a6e', '#a5f3fc'],
    ['#a3e635', '#14532d', '#fef08a'], ['#c4b5fd', '#3b0764', '#f5d0fe'],
    ['#fcd34d', '#78350f', '#fde68a'], ['#e5e7eb', '#111827', '#9ca3af'],
    ['#fda4af', '#881337', '#ffe4e6'], ['#5eead4', '#134e4a', '#ccfbf1'],
    ['#93c5fd', '#1e3a8a', '#dbeafe'], ['#f0abfc', '#581c87', '#fbcfe8']
  ];
  function art(seed, w, h, palIdx) {
    const r = rng(seed * 7919 + 13);
    const p = PALETTES[(palIdx == null ? seed : palIdx) % PALETTES.length];
    const a = p[0], b = p[1], c = p[2];
    const ang = Math.floor(r() * 90) + 20;
    let blobs = '';
    for (let i = 0; i < 3; i++) {
      const cx = Math.round(r() * w), cy = Math.round(r() * h), rad = Math.round((0.22 + r() * 0.35) * Math.max(w, h));
      blobs += `<circle cx="${cx}" cy="${cy}" r="${rad}" fill="url(#rg)" opacity="${(0.35 + r() * 0.4).toFixed(2)}"/>`;
    }
    let hills = '';
    const base = h * (0.62 + r() * 0.1);
    hills += `<path d="M0 ${base.toFixed(0)} C ${(w * 0.25).toFixed(0)} ${(base - h * 0.12).toFixed(0)}, ${(w * 0.5).toFixed(0)} ${(base + h * 0.08).toFixed(0)}, ${w} ${(base - h * 0.05).toFixed(0)} L ${w} ${h} L 0 ${h} Z" fill="${b}" opacity=".55"/>`;
    hills += `<path d="M0 ${(base + h * 0.16).toFixed(0)} C ${(w * 0.3).toFixed(0)} ${(base + h * 0.04).toFixed(0)}, ${(w * 0.6).toFixed(0)} ${(base + h * 0.28).toFixed(0)}, ${w} ${(base + h * 0.12).toFixed(0)} L ${w} ${h} L 0 ${h} Z" fill="${b}" opacity=".8"/>`;
    let dots = '';
    for (let i = 0; i < 22; i++) {
      const x = Math.round(r() * w), y = Math.round(r() * h * 0.7), rr = Math.round(1 + r() * 3);
      dots += `<circle cx="${x}" cy="${y}" r="${rr}" fill="#fff" opacity="${(0.15 + r() * 0.5).toFixed(2)}"/>`;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
      `<defs><linearGradient id="lg" gradientTransform="rotate(${ang})"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>` +
      `<radialGradient id="rg"><stop offset="0" stop-color="${c}" stop-opacity=".95"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient></defs>` +
      `<rect width="${w}" height="${h}" fill="url(#lg)"/>${blobs}${hills}${dots}` +
      `<rect width="${w}" height="${h}" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="2"/></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  /* ---------------- measuring ---------------- */
  const measureCtx = document.createElement('canvas').getContext('2d');
  function textW(txt, size, weight) {
    measureCtx.font = `${weight} ${size}px ${FONT}`;
    return measureCtx.measureText(txt).width;
  }

  /* ---------------- state ---------------- */
  const st = {
    ratio: '4:5', slides: 3, pageNum: true, guides: true, zoom: 'fit',
    bg: { type: 'gradient', c1: '#221826', c2: '#0b0b10', angle: 150 },
    els: [], sel: null
  };
  let hist = [], hIdx = -1, k = 0.3;

  const dims = () => ({ sw: RATIOS[st.ratio][0], sh: RATIOS[st.ratio][1], totalW: RATIOS[st.ratio][0] * st.slides });
  const byId = (id) => st.els.find((e) => e.id === id);
  const selEl = () => (st.sel ? byId(st.sel) : null);

  function pagenumEl(sw, sh) {
    const size = Math.round(sw * 0.028), w = size * 3.4, hh = size * 1.2 + size * 0.28;
    const e = {
      id: 'pagenum', type: 'pagenum', x: sw - Math.round(sw * 0.055) - w, y: sh - Math.round(sw * 0.055) - hh,
      w: Math.round(w), rot: 0, size: size, weight: 800, color: '#15151b', align: 'center',
      bg: 'pill', bgColor: '#ffffff', opacity: 1
    };
    return e;
  }

  /* ---------------- templates ---------------- */
  function baseEl(o) {
    return Object.assign({
      id: uid(), type: 'photo', x: 0, y: 0, w: 400, h: 300, rot: 0, radius: 18, borderW: 0,
      borderC: '#ffffff', polaroid: false, opacity: 1, flip: false, src: '', isPlaceholder: true
    }, o);
  }
  function txtEl(o) {
    return Object.assign({
      id: uid(), type: 'text', x: 0, y: 0, w: 600, rot: 0, text: '', i18n: null, size: 48, weight: 700,
      color: '#f7f3ee', align: 'left', bg: 'none', bgColor: '#ffffff', opacity: 1
    }, o);
  }

  const TEMPLATES = [
    { key: 'blank', build() {
      const { sw, sh } = dims();
      return { ratio: st.ratio, slides: 3, bg: { type: 'solid', c1: '#111118', c2: '#26263a', angle: 150 },
        els: [pagenumEl(sw, sh)] };
    } },
    { key: 'vlog', build() {
      const { sw, sh } = dims(), W = sw, H = sh;
      const els = [
        txtEl({ x: W * 0.08, y: H * 0.075, w: W * 0.86, size: Math.round(W * 0.098), weight: 900, color: '#1d1a17',
          i18n: { ko: '겨울의 기록', en: 'Winter Notes' } }),
        txtEl({ x: W * 0.085, y: H * 0.185, w: W * 0.8, size: Math.round(W * 0.032), weight: 500, color: '#6b6157',
          i18n: { ko: '2026 · 12 · 서울', en: 'DEC 2026 · SEOUL' } }),
        baseEl({ x: W * 0.46, y: H * 0.285, w: W * 0.98, h: H * 0.40, rot: -4, polaroid: true, radius: 4,
          src: art(21, 1000, 700, 0) }),
        baseEl({ x: W * 0.10, y: H * 0.60, w: W * 0.42, h: H * 0.19, rot: 5, polaroid: true, radius: 4,
          src: art(34, 760, 700, 4) }),
        txtEl({ x: W * 1.06, y: H * 0.705, w: W * 0.84, size: Math.round(W * 0.030), weight: 500, color: '#4a423b',
          i18n: { ko: '첫눈 오던 날,\n따뜻한 커피 한 잔', en: 'The day of first snow,\none warm cup of coffee' } }),
        baseEl({ x: W * 2.00, y: H * 0.22, w: W * 0.54, h: H * 0.34, rot: 3, polaroid: true, radius: 4,
          src: art(48, 760, 900, 6) }),
        txtEl({ x: W * 2.62, y: H * 0.26, w: W * 0.28, rot: 90, size: Math.round(W * 0.024), weight: 700, color: '#7a7166',
          i18n: { ko: '포토덤프', en: 'PHOTO DUMP' } })
      ];
      return { ratio: st.ratio, slides: 3, bg: { type: 'gradient', c1: '#f6eee3', c2: '#e6d5c0', angle: 160 }, els };
    } },
    { key: 'promo', build() {
      const { sw, sh } = dims(), W = sw, H = sh;
      const els = [
        txtEl({ x: W * 0.08, y: H * 0.085, w: W * 0.6, size: Math.round(W * 0.026), weight: 800, color: '#ffb03a',
          i18n: { ko: '오늘의 추천 메뉴', en: "TODAY'S PICK" } }),
        txtEl({ x: W * 0.08, y: H * 0.135, w: W * 0.84, size: Math.round(W * 0.088), weight: 900, color: '#ffffff',
          i18n: { ko: '겨울 한정\n돈카츠 세트', en: 'Winter only\nKatsu set' } }),
        baseEl({ x: W * 0.30, y: H * 0.45, w: W * 0.86, h: H * 0.33, rot: -2, radius: 26, src: art(62, 1000, 760, 4) }),
        txtEl({ x: W * 0.08, y: H * 0.845, w: W * 0.84, size: Math.round(W * 0.040), weight: 800, color: '#141418',
          bg: 'rect', bgColor: '#ffcf5c', align: 'center',
          i18n: { ko: '1만 원 · 오늘 하루만', en: '10,000 won · today only' } }),
        txtEl({ x: W * 2.08, y: H * 0.20, w: W * 0.84, size: Math.round(W * 0.072), weight: 900, color: '#ffffff',
          i18n: { ko: '바삭함은\n그대로', en: 'Still crispy' } }),
        txtEl({ x: W * 2.08, y: H * 0.40, w: W * 0.80, size: Math.round(W * 0.030), weight: 500, color: '#b9b3c6',
          i18n: { ko: '국내산 등심 · 매일 아침 손질\n11:00 – 21:00', en: 'Korean pork loin, cut each morning\n11:00 – 21:00' } })
      ];
      return { ratio: st.ratio, slides: 3, bg: { type: 'gradient', c1: '#1a1428', c2: '#0a0a10', angle: 155 }, els };
    } },
    { key: 'before', build() {
      const { sw, sh } = dims(), W = sw, H = sh;
      const els = [
        txtEl({ x: W * 0.09, y: H * 0.15, w: W * 0.3, size: Math.round(W * 0.028), weight: 800, color: '#141418',
          bg: 'pill', bgColor: '#ffffff', align: 'center', i18n: { ko: '전', en: 'BEFORE' } }),
        baseEl({ x: W * 0.09, y: H * 0.24, w: W * 0.91, h: H * 0.50, radius: 20, src: art(77, 900, 1100, 9) }),
        txtEl({ x: W * 1.09, y: H * 0.15, w: W * 0.3, size: Math.round(W * 0.028), weight: 800, color: '#141418',
          bg: 'pill', bgColor: '#ffb03a', align: 'center', i18n: { ko: '후', en: 'AFTER' } }),
        baseEl({ x: W * 1.00, y: H * 0.24, w: W * 0.91, h: H * 0.50, radius: 20, src: art(78, 900, 1100, 0) }),
        txtEl({ x: W * 2.00, y: H * 0.26, w: W * 0.92, size: Math.round(W * 0.075), weight: 900, color: '#ffffff',
          i18n: { ko: '하루 차이', en: 'One day apart' } }),
        txtEl({ x: W * 2.00, y: H * 0.38, w: W * 0.86, size: Math.round(W * 0.030), weight: 500, color: '#a8a4b8',
          i18n: { ko: '같은 자리, 같은 조명.\n바뀐 건 하나뿐입니다.', en: 'Same spot, same light.\nOnly one thing changed.' } })
      ];
      return { ratio: st.ratio, slides: 3, bg: { type: 'solid', c1: '#0c0c11', c2: '#1a1a24', angle: 150 }, els };
    } },
    { key: 'mag', build() {
      const { sw, sh } = dims(), W = sw, H = sh;
      const els = [
        txtEl({ x: W * 0.07, y: H * 0.14, w: W * 0.5, size: Math.round(W * 0.022), weight: 700, color: '#8a8578',
          i18n: { ko: '이달의 기록', en: 'THIS MONTH' } }),
        txtEl({ x: W * 0.055, y: H * 0.30, w: W * 1.9, size: Math.round(W * 0.175), weight: 900, color: '#17171a',
          i18n: { ko: '여백의 미', en: 'SPACE' } }),
        txtEl({ x: W * 1.05, y: H * 0.58, w: W * 0.8, size: Math.round(W * 0.028), weight: 500, color: '#4b4a44',
          i18n: { ko: '비우는 만큼 보이는 것들.', en: 'What shows when you leave room.' } }),
        baseEl({ x: W * 1.60, y: H * 0.66, w: W * 0.60, h: H * 0.28, radius: 2, src: art(91, 800, 600, 5) }),
        txtEl({ x: W * 1.60, y: H * 0.96, w: W * 0.6, size: Math.round(W * 0.020), weight: 500, color: '#8a8578',
          i18n: { ko: '일원동, 오후 세 시', en: 'Irwon-dong, 3 PM' } })
      ];
      return { ratio: st.ratio, slides: 3, bg: { type: 'solid', c1: '#f8f5ef', c2: '#ece5d8', angle: 150 }, els };
    } }
  ];

  function demoDoc() {
    const W = 1080, H = 1350;
    const els = [
      txtEl({ x: W * 0.075, y: H * 0.075, w: W * 0.86, size: 96, weight: 900, color: '#fbf7f2',
        i18n: { ko: '이음새 없이\n이어지는 3장', en: 'Three frames,\none seamless flow' } }),
      txtEl({ x: W * 0.08, y: H * 0.245, w: W * 0.5, size: 26, weight: 700, color: '#ffb03a',
        i18n: { ko: 'SEAMCUT · DEMO', en: 'SEAMCUT · DEMO' } }),
      baseEl({ x: W * 0.50, y: H * 0.315, w: W * 1.02, h: H * 0.40, rot: -3, polaroid: true, radius: 4,
        src: art(11, 1100, 760, 0), isPlaceholder: false }),
      txtEl({ x: W * 1.06, y: H * 0.755, w: W * 0.84, size: 34, weight: 500, color: '#d9d1c9',
        i18n: { ko: '경계를 넘어도 한 장의 사진처럼.', en: 'One photo, even across the seam.' } }),
      baseEl({ x: W * 1.92, y: H * 0.20, w: W * 0.56, h: H * 0.34, rot: 4, polaroid: true, radius: 4,
        src: art(27, 800, 900, 3), isPlaceholder: false }),
      txtEl({ x: W * 2.06, y: H * 0.60, w: W * 0.86, size: 40, weight: 800, color: '#fbf7f2',
        i18n: { ko: '여기를 눌러\n글자를 고쳐 보세요', en: 'Tap here to\nedit the text' } }),
      pagenumEl(W, H)
    ];
    return { ratio: '4:5', slides: 3, bg: { type: 'gradient', c1: '#2b1c2f', c2: '#0a0a0f', angle: 155 }, els };
  }

  /* ---------------- history ---------------- */
  function serialize() {
    return JSON.stringify({ ratio: st.ratio, slides: st.slides, bg: st.bg, els: st.els, pageNum: st.pageNum });
  }
  function applySnapshot(json) {
    const d = JSON.parse(json);
    st.ratio = d.ratio; st.slides = d.slides; st.bg = d.bg; st.els = d.els; st.pageNum = d.pageNum;
    if (!byId(st.sel)) st.sel = null;
    renderAll();
  }
  function pushHist() {
    const s = serialize();
    if (hist[hIdx] === s) return;
    hist = hist.slice(0, hIdx + 1);
    hist.push(s);
    if (hist.length > HIST_MAX) hist.shift();
    hIdx = hist.length - 1;
    updateHistBtns();
  }
  let commitTimer = null;
  function commit(now) {
    clearTimeout(commitTimer);
    if (now) { pushHist(); save(); return; }
    commitTimer = setTimeout(() => { pushHist(); save(); }, 350);
  }
  function undo() { if (hIdx > 0) { hIdx--; applySnapshot(hist[hIdx]); updateHistBtns(); save(); } }
  function redo() { if (hIdx < hist.length - 1) { hIdx++; applySnapshot(hist[hIdx]); updateHistBtns(); save(); } }
  function updateHistBtns() {
    $('#btnUndo').disabled = hIdx <= 0;
    $('#btnRedo').disabled = hIdx >= hist.length - 1;
  }
  function save() {
    try { localStorage.setItem('seamcut.doc', serialize()); localStorage.setItem('seamcut.lang', lang); } catch (e) {}
  }

  /* ---------------- render: stage ---------------- */
  function fitScale() {
    const sc = $('#stageScroll'), { sw, sh, totalW } = dims();
    const aw = Math.max(120, sc.clientWidth - 48), ah = Math.max(120, sc.clientHeight - 48);
    const kAll = Math.min(aw / totalW, ah / sh, 1);
    if (kAll >= 0.26) return kAll;
    // 좌으면 한 장을 화면 폭에 맞춰 편집 가능하게
    return Math.max(kAll, Math.min((aw / sw) * 0.98, ah / sh, 1));
  }
  function getK() { return st.zoom === 'fit' ? fitScale() : st.zoom / 100; }

  function bgCss() {
    const b = st.bg;
    return b.type === 'solid' ? b.c1 : `linear-gradient(${b.angle}deg, ${b.c1}, ${b.c2})`;
  }

  function handlesHTML(kk) {
    const hs = Math.max(8, 11 / kk), bw = Math.max(1, 2 / kk), off = Math.max(10, 26 / kk);
    const h = (cls, extra) => `<i class="h ${cls}" data-handle="${cls}" style="width:${hs}px;height:${hs}px;border-width:${bw}px;${extra || ''}"></i>`;
    return h('nw') + h('ne') + h('sw') + h('se') + h('rot', `top:-${off}px`);
  }

  function elInner(el, kk, idx) {
    if (el.type === 'photo') {
      const pol = el.polaroid, pad = pol ? Math.round(Math.min(el.w, el.h) * 0.055) : 0;
      const padB = pol ? Math.round(pad * 2.6) : 0;
      const innerR = Math.max(0, (el.radius || 0) - (pol ? pad : 0));
      const phold = el.isPlaceholder ? ' phold' : '';
      return `<div class="frame" style="padding:${pad}px ${pad}px ${padB}px;background:${pol ? '#ffffff' : 'transparent'};border-radius:${el.radius || 0}px">` +
        `<div class="ph"><div class="iw${phold}" style="border-radius:${innerR}px;${el.borderW ? `border:${el.borderW}px solid ${el.borderC};` : ''}${el.flip ? 'transform:scaleX(-1);' : ''}">` +
        `<img src="${el.src}" alt="" draggable="false"></div></div></div>` +
        (el.isPlaceholder ? `<div class="phold-ico" style="font-size:${Math.max(11, Math.min(el.w, el.h) * 0.05)}px">＋ ${esc(t('replace'))}</div>` : '');
    }
    const content = el.type === 'pagenum' ? `${idx + 1}/${st.slides}` : (el.i18n ? (el.i18n[lang] || el.i18n.ko) : el.text);
    const padH = el.bg === 'none' ? 0 : el.size * 0.5, padV = el.bg === 'none' ? 0 : el.size * 0.14;
    const radius = el.bg === 'pill' ? '999px' : el.bg === 'rect' ? `${Math.round(el.size * 0.18)}px` : '0';
    const bgc = el.bg === 'none' ? 'transparent' : el.bgColor;
    return `<div class="tx" style="font-size:${el.size}px;font-weight:${el.weight};color:${el.color};text-align:${el.align};` +
      `padding:${padV}px ${padH}px;background:${bgc};border-radius:${radius}">${esc(content)}</div>`;
  }

  function elHTML(el, kk) {
    const idx = st.els.indexOf(el);
    const sel = st.sel === el.id;
    const nodes = [];
    const copies = el.type === 'pagenum' ? st.slides : 1;
    if (el.type === 'pagenum' && !st.pageNum) return '';
    for (let i = 0; i < copies; i++) {
      const off = el.type === 'pagenum' ? i * dims().sw : 0;
      const w = el.w, hgt = el.type === 'photo' ? `height:${el.h}px;` : '';
      nodes.push(`<div class="el ${el.type === 'photo' ? 'photo' : 'text'}${sel ? ' sel' : ''}" data-id="${el.id}" data-copy="${i}" ` +
        `style="left:${Math.round(el.x + off)}px;top:${Math.round(el.y)}px;width:${Math.round(w)}px;${hgt}` +
        `z-index:${idx + 1};transform:rotate(${el.rot || 0}deg);opacity:${el.opacity == null ? 1 : el.opacity};` +
        `${sel ? `outline:${Math.max(1.5, 2 / kk)}px solid #38d1ff;outline-offset:0;` : ''}">` +
        elInner(el, kk, el.type === 'pagenum' ? i : 0) + (sel ? handlesHTML(kk) : '') + `</div>`);
    }
    return nodes.join('');
  }

  function renderStage(keepScroll) {
    const { sw, sh, totalW } = dims();
    const stage = $('#stage'), padEl = $('#stagePad'), sc = $('#stageScroll');
    k = getK();
    const sl = sc.scrollLeft, stp = sc.scrollTop;
    stage.style.width = totalW + 'px';
    stage.style.height = sh + 'px';
    stage.style.transform = `scale(${k})`;
    const padX = Math.max(24, (sc.clientWidth - totalW * k) / 2);
    const padY = Math.max(24, (sc.clientHeight - sh * k) / 2);
    stage.style.left = padX + 'px';
    stage.style.top = padY + 'px';
    padEl.style.width = (totalW * k + padX * 2) + 'px';
    padEl.style.height = (sh * k + padY * 2) + 'px';

    let html = `<div class="bg" style="background:${bgCss()}"></div>`;
    if (st.guides) {
      for (let i = 1; i < st.slides; i++) html += `<div class="guide" style="left:${i * sw}px;width:${Math.max(1, 1.5 / k)}px"></div>`;
    }
    st.els.forEach((el) => { html += elHTML(el, k); });
    stage.innerHTML = html;
    $('#zoomLbl').textContent = st.zoom === 'fit' ? Math.round(k * 100) + '%' : st.zoom + '%';
    $('#btnFit').classList.toggle('on', st.zoom === 'fit');
    if (keepScroll) { sc.scrollLeft = sl; sc.scrollTop = stp; }
  }

  function rerenderEl(el) {
    const stage = $('#stage');
    $$(`#stage .el[data-id="${el.id}"]`).forEach((n) => n.remove());
    stage.insertAdjacentHTML('beforeend', elHTML(el, k));
  }

  /* ---------------- render: header / toolbar / panel ---------------- */
  function renderI18N() {
    document.documentElement.lang = lang;
    $$('[data-i18n]').forEach((n) => { n.textContent = t(n.dataset.i18n); });
    $$('[data-i18n-title]').forEach((n) => { const v = t(n.dataset.i18nTitle); n.title = v; n.setAttribute('aria-label', v); });
    $('#langLbl').textContent = lang === 'ko' ? 'EN' : 'KO';
    document.title = lang === 'ko' ? '이음컷 SeamCut — 이음새 없는 캐러셀' : 'SeamCut — seamless carousels';
  }

  function renderHeader() {
    $$('#ratioSeg button').forEach((b) => b.classList.toggle('on', b.dataset.ratio === st.ratio));
    $('#slideCount').textContent = st.slides;
    $('#slideMinus').disabled = st.slides <= 2;
    $('#slidePlus').disabled = st.slides >= 10;
    $('#pageNumTgl').checked = !!st.pageNum;
    $('#btnGuides').classList.toggle('on', !!st.guides);
    updateHistBtns();
  }

  const SWATCHES = ['#0a0a0f', '#141420', '#2b1c2f', '#3a1f18', '#123326', '#10243f', '#f8f5ef', '#f2e3cf', '#ffb03a', '#ff6b3d'];

  function renderTemplates() {
    $('#tplGrid').innerHTML = TEMPLATES.map((tp) => {
      const prev = tp.key === 'blank' ? 'background:#111118' :
        tp.key === 'vlog' ? 'background:linear-gradient(150deg,#f6eee3,#e6d5c0)' :
        tp.key === 'promo' ? 'background:linear-gradient(155deg,#2a2140,#0a0a10)' :
        tp.key === 'before' ? 'background:linear-gradient(90deg,#1b1b2a 50%,#0c0c11 50%)' :
        'background:linear-gradient(120deg,#f8f5ef,#e5dccd)';
      return `<button type="button" class="tpl" data-tpl="${tp.key}"><span class="thumb" style="${prev}"></span><b>${esc(t('tpl' + tp.key.charAt(0).toUpperCase() + tp.key.slice(1)))}</b></button>`;
    }).join('');
  }

  function renderBgPanel() {
    $$('#panel [data-bgtype]').forEach((b) => b.classList.toggle('on', st.bg.type === b.dataset.bgtype));
    const sw = $('#swatches');
    sw.innerHTML = SWATCHES.map((c) => `<button type="button" data-swatch="${c}" style="background:${c}" class="${st.bg.c1 === c || st.bg.c2 === c ? 'on' : ''}"></button>`).join('');
    $('#bgC1').value = st.bg.c1;
    $('#bgC2').value = st.bg.c2;
    $('#bgAngle').value = st.bg.angle;
    $('#bgAngleVal').textContent = st.bg.angle + '°';
    const GRADS = [
      ['#2b1c2f', '#0a0a0f'], ['#1b2a4a', '#08111f'], ['#3a1f18', '#140a08'],
      ['#123326', '#06120d'], ['#f6eee3', '#e2cfb6'], ['#331b3a', '#101a2e'],
      ['#0f0f16', '#2d2d44'], ['#4a1420', '#1a0a10']
    ];
    $('#grads').innerHTML = GRADS.map((g) => `<button type="button" data-grad="${g[0]}|${g[1]}" style="background:linear-gradient(140deg,${g[0]},${g[1]})" class="${st.bg.c1 === g[0] && st.bg.c2 === g[1] ? 'on' : ''}"></button>`).join('');
  }

  function row(label, ctrl) { return `<label class="row range"><span>${esc(label)}</span>${ctrl}</label>`; }
  function rangeCtl(prop, min, max, step, val, fmt) {
    return `<input type="range" data-el="${prop}" min="${min}" max="${max}" step="${step}" value="${val}"><b class="val">${fmt ? fmt(val) : val}</b>`;
  }

  function renderSel() {
    const el = selEl();
    const body = $('#selBody');
    $('#selTitle').textContent = el ? t(el.type === 'photo' ? 'selTitlePhoto' : el.type === 'pagenum' ? 'selTitlePageNum' : el.type === 'badge' ? 'selTitleBadge' : 'selTitleText') : t('secSel');
    if (!el) { body.innerHTML = `<div class="selbox"><p class="empty">${esc(t('selEmpty'))}</p></div>`; return; }

    let html = '<div class="selbox">';
    if (el.type === 'photo') {
      html += `<div class="btnrow"><button type="button" class="btn" data-act="replace">${esc(t('replace'))}</button>` +
        `<button type="button" class="btn ${el.polaroid ? 'on' : ''}" data-act="polaroid">${esc(t('polaroid'))}</button>` +
        `<button type="button" class="btn ${el.flip ? 'on' : ''}" data-act="flip">${esc(t('flip'))}</button></div>`;
      html += row(t('corners'), rangeCtl('radius', 0, Math.round(Math.min(el.w, el.h) / 2), 1, el.radius || 0, (v) => v + 'px'));
      html += row(t('borderW'), rangeCtl('borderW', 0, 24, 1, el.borderW || 0, (v) => v + 'px'));
      html += `<div class="row colors"><label><span>${esc(t('borderC'))}</span><input type="color" data-elcolor="borderC" value="${(el.borderC || '#ffffff').slice(0, 7)}"></label>` +
        `<label><span>${esc(t('opacity'))}</span><input type="range" data-el="opacity" min="0.1" max="1" step="0.02" value="${el.opacity == null ? 1 : el.opacity}"><b class="val">${Math.round((el.opacity == null ? 1 : el.opacity) * 100)}%</b></label></div>`;
      html += row(t('scale'), `<input type="range" data-el="scale" min="15" max="200" step="1" value="100"><b class="val">100%</b>`);
    } else {
      if (el.type === 'pagenum') {
        html += `<p class="hint">${esc(t('pageNumHint'))}</p>`;
      } else {
        html += `<textarea data-eltxt rows="3">${esc(el.i18n ? (el.i18n[lang] || el.i18n.ko) : el.text)}</textarea>`;
      }
      html += row(t('charSize'), rangeCtl('size', 10, Math.round(dims().sw * 0.35), 1, el.size, (v) => v + 'px'));
      html += `<div class="row">${[400, 500, 700, 900].map((w) => `<button type="button" class="chip ${el.weight == w ? 'on' : ''}" data-act="weight" data-v="${w}">${w}</button>`).join('')}</div>`;
      html += `<div class="row">${['left', 'center', 'right'].map((a) => `<button type="button" class="chip ${el.align === a ? 'on' : ''}" data-act="align" data-v="${a}">${a === 'left' ? '◧' : a === 'center' ? '▣' : '◨'}</button>`).join('')}` +
        `<label style="display:flex;align-items:center;gap:6px;flex:1"><span style="font-size:11px;color:var(--dim)">${esc(t('textColor'))}</span><input type="color" data-elcolor="color" value="${(el.color || '#ffffff').slice(0, 7)}" style="flex:1"></label></div>`;
      html += `<div class="row">${['none', 'pill', 'rect'].map((b) => `<button type="button" class="chip ${el.bg === b ? 'on' : ''}" data-act="bg" data-v="${b}">${esc(t(b))}</button>`).join('')}` +
        (el.bg !== 'none' ? `<label style="display:flex;align-items:center;gap:6px;flex:1"><span style="font-size:11px;color:var(--dim)">${esc(t('boxColor'))}</span><input type="color" data-elcolor="bgColor" value="${(el.bgColor || '#ffffff').slice(0, 7)}" style="flex:1"></label>` : '') + `</div>`;
      html += row(t('width'), `<input type="range" data-el="w" min="80" max="${Math.round(dims().sw * 1.9)}" step="4" value="${Math.round(el.w)}"><b class="val">${Math.round(el.w)}</b>`);
    }
    html += row(t('rotate'), `<input type="range" data-el="rot" min="-180" max="180" step="1" value="${Math.round(el.rot || 0)}"><b class="val">${Math.round(el.rot || 0)}°</b>`);
    html += `<div class="btnrow"><button type="button" class="btn" data-act="fwd">${esc(t('forward'))}</button>` +
      `<button type="button" class="btn" data-act="back">${esc(t('back'))}</button>` +
      `<button type="button" class="btn" data-act="dup">${esc(t('dup'))}</button>` +
      (el.type === 'pagenum' ? '' : `<button type="button" class="btn danger" data-act="del">${esc(t('del'))}</button>`) + `</div>`;
    html += '</div>';
    body.innerHTML = html;
  }

  function renderAll() {
    renderI18N(); renderHeader(); renderStage(); renderTemplates(); renderBgPanel(); renderSel();
  }

  function select(id) {
    if (st.sel === id) { renderSel(); return; }
    st.sel = id; renderStage(); renderSel();
  }

  /* ---------------- toast ---------------- */
  let toastT = null;
  function toast(msg, isErr) {
    const el = $('#toast');
    el.textContent = msg; el.hidden = false; el.classList.toggle('err', !!isErr);
    clearTimeout(toastT);
    toastT = setTimeout(() => { el.hidden = true; }, 2600);
  }

  /* ---------------- pointer interaction ---------------- */
  let drag = null;

  function stagePoint(e) {
    const r = $('#stage').getBoundingClientRect();
    return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k };
  }

  function elHeight(el, node) {
    if (el.type === 'photo') return el.h;
    if (node) return node.offsetHeight || el.size * 1.2;
    return el.size * 1.2 * ((el.i18n ? (el.i18n[lang] || el.i18n.ko) : el.text || '').split('\n').length || 1) + el.size * 0.28;
  }

  function snapMove(el, x, y) {
    const { sw, sh } = dims();
    const thr = SNAP_PX / k;
    const xs = [], ys = [0, sh / 2, sh];
    for (let i = 0; i <= st.slides; i++) xs.push(i * sw);
    for (let i = 0; i < st.slides; i++) xs.push(i * sw + sw / 2);
    const h = elHeight(el);
    let bestX = null, bx = thr, bestY = null, by = thr;
    [x, x + el.w / 2, x + el.w].forEach((c) => {
      xs.forEach((L) => { const d = Math.abs(c - L); if (d < bx) { bx = d; bestX = L - (c - x); } });
    });
    [y, y + h / 2, y + h].forEach((c) => {
      ys.forEach((L) => { const d = Math.abs(c - L); if (d < by) { by = d; bestY = L - (c - y); } });
    });
    return { x: bestX == null ? x : bestX, y: bestY == null ? y : bestY, gx: bestX != null ? x + (bestX - x) : null, gy: bestY != null ? y + (bestY - y) : null };
  }

  function showSnap(gx, gy) {
    let s = '';
    if (gx != null) s += `<div class="snap" style="left:${gx}px;width:${Math.max(1, 1.5 / k)}px"></div>`;
    if (gy != null) s += `<div class="snap" style="left:0;right:0;top:${gy}px;height:${Math.max(1, 1.5 / k)}px;bottom:auto"></div>`;
    let box = $('.snaplayer');
    if (!box) { box = document.createElement('div'); box.className = 'snaplayer'; box.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:99'; $('#stage').appendChild(box); }
    box.innerHTML = s;
  }
  function clearSnap() { const b = $('.snaplayer'); if (b) b.innerHTML = ''; }

  $('#stage').addEventListener('dblclick', (e) => {
    const elDom = e.target.closest('.el');
    if (!elDom) return;
    const el = byId(elDom.dataset.id);
    if (el && el.type === 'photo') openPicker(el.id);
  });

  $('#stage').addEventListener('pointerdown', (e) => {
    const elDom = e.target.closest('.el');
    if (!elDom) { select(null); return; }
    const el = byId(elDom.dataset.id);
    if (!el) return;
    e.preventDefault();
    if (st.sel !== el.id) select(el.id);
    const node = $(`#stage .el[data-id="${el.id}"]`);
    const hdl = e.target.closest('[data-handle]');
    const rect = node.getBoundingClientRect();
    drag = {
      id: el.id, mode: hdl ? hdl.dataset.handle : 'move', sx: e.clientX, sy: e.clientY, k,
      orig: JSON.parse(JSON.stringify(el)), moved: false,
      cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2,
      startAngle: Math.atan2(e.clientY - (rect.top + rect.height / 2), e.clientX - (rect.left + rect.width / 2))
    };
    window.addEventListener('pointermove', onDrag);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
  });

  function onDrag(e) {
    if (!drag) return;
    const el = byId(drag.id); if (!el) return;
    const dxp = e.clientX - drag.sx, dyp = e.clientY - drag.sy;
    if (Math.abs(dxp) > 2 || Math.abs(dyp) > 2) drag.moved = true;
    const rad = (drag.orig.rot || 0) * Math.PI / 180;
    const dx = (dxp * Math.cos(rad) + dyp * Math.sin(rad)) / k;
    const dy = (-dxp * Math.sin(rad) + dyp * Math.cos(rad)) / k;
    const o = drag.orig;
    if (drag.mode === 'move') {
      let nx = o.x + dx, ny = o.y + dy;
      const s = snapMove(el, nx, ny);
      el.x = s.x; el.y = s.y;
      showSnap(s.gx, s.gy);
    } else if (drag.mode === 'rot') {
      const a = Math.atan2(e.clientY - drag.cy, e.clientX - drag.cx);
      el.rot = Math.round(((o.rot || 0) + (a - drag.startAngle) * 180 / Math.PI));
      if (el.rot > 180) el.rot -= 360; if (el.rot < -180) el.rot += 360;
    } else if (el.type === 'photo') {
      const minS = 40;
      let nx = o.x, ny = o.y, nw = o.w, nh = o.h;
      if (drag.mode.indexOf('e') >= 0) nw = Math.max(minS, o.w + dx);
      if (drag.mode.indexOf('w') >= 0) { nw = Math.max(minS, o.w - dx); nx = o.x + (o.w - nw); }
      if (drag.mode.indexOf('s') >= 0) nh = Math.max(minS, o.h + dy);
      if (drag.mode.indexOf('n') >= 0) { nh = Math.max(minS, o.h - dy); ny = o.y + (o.h - nh); }
      if (!e.shiftKey && (drag.mode === 'nw' || drag.mode === 'ne' || drag.mode === 'sw' || drag.mode === 'se')) {
        const ar = o.w / o.h;
        if (Math.abs(nw / ar - nh) > 0) { nh = nw / ar; if (drag.mode.indexOf('n') >= 0) ny = o.y + (o.h - nh); }
      }
      el.x = nx; el.y = ny; el.w = nw; el.h = nh;
    } else {
      // text: corner drag changes width
      let nw = o.w, nx = o.x;
      if (drag.mode.indexOf('e') >= 0) nw = Math.max(80, o.w + dx);
      if (drag.mode.indexOf('w') >= 0) { nw = Math.max(80, o.w - dx); nx = o.x + (o.w - nw); }
      el.w = nw; el.x = nx;
    }
    const node = $(`#stage .el[data-id="${el.id}"]`);
    if (node) {
      node.style.left = Math.round(el.x) + 'px';
      node.style.top = Math.round(el.y) + 'px';
      node.style.width = Math.round(el.w) + 'px';
      if (el.type === 'photo') node.style.height = Math.round(el.h) + 'px';
      node.style.transform = `rotate(${el.rot || 0}deg)`;
      const tx = node.querySelector('.tx');
      if (tx) tx.style.fontSize = el.size + 'px';
      const iw = node.querySelector('.iw');
      if (iw && el.type === 'photo') {
        const pol = el.polaroid, pad = pol ? Math.round(Math.min(el.w, el.h) * 0.055) : 0;
        iw.style.borderRadius = Math.max(0, (el.radius || 0) - (pol ? pad : 0)) + 'px';
      }
    }
  }

  function endDrag() {
    window.removeEventListener('pointermove', onDrag);
    window.removeEventListener('pointerup', endDrag);
    window.removeEventListener('pointercancel', endDrag);
    clearSnap();
    if (!drag) return;
    const d = drag; drag = null;
    const el = byId(d.id);
    if (!el) { renderStage(); return; }
    el.x = Math.round(el.x); el.y = Math.round(el.y); el.w = Math.round(el.w);
    if (el.type === 'photo') el.h = Math.round(el.h);
    if (!d.moved && el.type === 'photo' && el.isPlaceholder) { openPicker(el.id); return; }
    if (d.moved) commit(true);
    renderStage(); renderSel();
  }

  /* ---------------- photos ---------------- */
  let pickTarget = null;
  const fileInput = $('#fileInput');

  function openPicker(target) {
    pickTarget = target || null;
    fileInput.value = '';
    fileInput.multiple = !pickTarget;
    fileInput.click();
  }

  fileInput.addEventListener('change', async () => {
    const files = Array.prototype.slice.call(fileInput.files || []);
    const id = pickTarget; pickTarget = null;
    if (!files.length) return;
    await addPhotos(files, id);
  });

  function loadImg(src) {
    return new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error('img load'));
      im.src = src;
    });
  }

  function readFile(file) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result);
      fr.onerror = rej;
      fr.readAsDataURL(file);
    });
  }

  async function processFile(file) {
    if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|gif|bmp|avif|heic)$/i.test(file.name)) throw new Error('not image');
    const dataUrl = await readFile(file);
    const img = await loadImg(dataUrl);
    const sc = Math.min(1, MAX_DIM / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * sc));
    c.height = Math.max(1, Math.round(img.naturalHeight * sc));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const keepPng = /png|webp/i.test(file.type) && file.size < 3e6;
    return { src: c.toDataURL(keepPng ? 'image/png' : 'image/jpeg', 0.92), w: img.naturalWidth, h: img.naturalHeight };
  }

  async function addPhotos(files, targetId) {
    try {
      const imgs = [];
      for (const f of files) { try { imgs.push(await processFile(f)); } catch (err) { /* skip non-image */ } }
      if (!imgs.length) { toast(t('photoOnly'), true); return; }
      if (targetId) {
        const el = byId(targetId);
        if (el) { el.src = imgs[0].src; el.isPlaceholder = false; }
        commit(true); renderStage(); renderSel(); toast(t('replaced')); return;
      }
      const { sw, sh } = dims();
      let placed = 0;
      imgs.forEach((im) => {
        const slot = st.els.find((e) => e.type === 'photo' && e.isPlaceholder);
        if (slot) { slot.src = im.src; slot.isPlaceholder = false; placed++; return; }
        const ar = im.w / im.h;
        let w = sw * 0.68, h = w / ar;
        if (h > sh * 0.8) { h = sh * 0.8; w = h * ar; }
        const si = currentSlide();
        const n = placed % 6;
        st.els.push(baseEl({
          x: Math.round(si * sw + sw * 0.16 + n * 14), y: Math.round(sh * 0.20 + n * 14),
          w: Math.round(w), h: Math.round(h), radius: 16, src: im.src, isPlaceholder: false
        }));
        placed++;
      });
      if (st.pageNum) { // 페이지 번호는 항상 맨 앞
        const pn = st.els.find((e) => e.type === 'pagenum');
        if (pn) { st.els = st.els.filter((e) => e !== pn); st.els.push(pn); }
      }
      commit(true); renderStage(); renderSel();
      toast(placed + (lang === 'ko' ? '장 추가' : ' photo(s) added'));
    } catch (e) { toast(t('err'), true); }
  }

  function currentSlide() {
    const { sw, totalW } = dims();
    const sc = $('#stageScroll');
    const center = (sc.scrollLeft + sc.clientWidth / 2 - 24) / k;
    return clamp(Math.floor(center / sw), 0, st.slides - 1);
  }

  /* drag & drop */
  const scroller = $('#stageScroll');
  ['dragenter', 'dragover'].forEach((ev) => scroller.addEventListener(ev, (e) => {
    if (!e.dataTransfer || Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') < 0) return;
    e.preventDefault(); $('#dropHint').hidden = false;
  }));
  ['dragleave', 'dragend'].forEach((ev) => scroller.addEventListener(ev, () => { $('#dropHint').hidden = true; }));
  scroller.addEventListener('drop', async (e) => {
    e.preventDefault(); $('#dropHint').hidden = true;
    const files = Array.prototype.slice.call((e.dataTransfer && e.dataTransfer.files) || []);
    if (files.length) await addPhotos(files, null);
  });

  /* ---------------- canvas renderer (export / preview) ---------------- */
  function setFont(ctx, el) { ctx.font = `${el.weight} ${el.size}px ${FONT}`; }

  function wrapText(ctx, text, maxW) {
    const out = [];
    String(text == null ? '' : text).split('\n').forEach((par) => {
      if (!par) { out.push(''); return; }
      const tokens = par.split(/(\s+)/), lines = [];
      let line = '';
      tokens.forEach((tk) => {
        if (!tk) return;
        if (ctx.measureText(line + tk).width <= maxW || line === '') {
          if (ctx.measureText(line + tk).width > maxW && line === '') {
            let cur = '';
            for (const ch of tk) {
              if (ctx.measureText(cur + ch).width > maxW && cur) { lines.push(cur); cur = ch; } else cur += ch;
            }
            line = cur;
          } else line += tk;
        } else {
          lines.push(line.replace(/\s+$/, ''));
          if (ctx.measureText(tk).width > maxW) {
            let cur = '';
            for (const ch of tk) {
              if (ctx.measureText(cur + ch).width > maxW && cur) { lines.push(cur); cur = ch; } else cur += ch;
            }
            line = cur;
          } else line = tk.replace(/^\s+/, '');
        }
      });
      lines.push(line);
      lines.forEach((l) => out.push(l));
    });
    return out;
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r || 0, Math.min(w, h) / 2));
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawBg(ctx, w, h) {
    const b = st.bg;
    if (b.type === 'solid') { ctx.fillStyle = b.c1; ctx.fillRect(0, 0, w, h); return; }
    const a = b.angle * Math.PI / 180;
    const dx = Math.sin(a), dy = -Math.cos(a);
    const len = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
    const cx = w / 2, cy = h / 2;
    const g = ctx.createLinearGradient(cx - dx * len, cy - dy * len, cx + dx * len, cy + dy * len);
    g.addColorStop(0, b.c1); g.addColorStop(1, b.c2);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }

  function drawPhoto(ctx, el, imgs) {
    const w = el.w, h = el.h;
    const pol = el.polaroid, pad = pol ? Math.min(w, h) * 0.055 : 0, padB = pol ? pad * 2.6 : 0;
    const r = el.radius || 0;
    if (pol) { roundRect(ctx, -w / 2, -h / 2, w, h, r); ctx.fillStyle = '#ffffff'; ctx.fill(); }
    const ix = -w / 2 + pad, iy = -h / 2 + pad, iw = w - pad * 2, ih = h - pad - padB;
    const ir = Math.max(0, r - (pol ? pad : 0));
    ctx.save();
    roundRect(ctx, ix, iy, iw, ih, ir); ctx.clip();
    const img = imgs.get(el.src);
    if (img && img.width) {
      const s = Math.max(iw / img.width, ih / img.height);
      const dw = img.width * s, dh = img.height * s;
      ctx.save();
      ctx.translate(ix + iw / 2, iy + ih / 2);
      if (el.flip) ctx.scale(-1, 1);
      ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
    } else { ctx.fillStyle = '#23232d'; ctx.fillRect(ix, iy, iw, ih); }
    ctx.restore();
    if (el.borderW > 0) {
      ctx.save(); roundRect(ctx, ix, iy, iw, ih, ir);
      ctx.lineWidth = el.borderW; ctx.strokeStyle = el.borderC; ctx.stroke(); ctx.restore();
    }
  }

  function drawTextEl(ctx, el, slideIdx) {
    setFont(ctx, el);
    const content = el.type === 'pagenum' ? `${slideIdx + 1}/${st.slides}` : (el.i18n ? (el.i18n[lang] || el.i18n.ko) : el.text);
    const padH = el.bg === 'none' ? 0 : el.size * 0.5, padV = el.bg === 'none' ? 0 : el.size * 0.14;
    const lines = wrapText(ctx, content, Math.max(20, el.w - padH * 2));
    const lh = el.size * 1.2, blockH = lines.length * lh + padV * 2;
    ctx.save();
    ctx.globalAlpha = el.opacity == null ? 1 : el.opacity;
    ctx.fillStyle = el.color;
    for (let i = 0; i < lines.length; i++) {
      const y = -blockH / 2 + padV + (i + 0.5) * lh;
      ctx.textBaseline = 'middle';
      if (el.align === 'center') { ctx.textAlign = 'center'; ctx.fillText(lines[i], 0, y); }
      else if (el.align === 'right') { ctx.textAlign = 'right'; ctx.fillText(lines[i], el.w / 2 - padH, y); }
      else { ctx.textAlign = 'left'; ctx.fillText(lines[i], -el.w / 2 + padH, y); }
    }
    ctx.restore();
  }

  function drawEl(ctx, el, slideIdx, imgs, sw) {
    if (el.type === 'pagenum' && !st.pageNum) return;
    const gx = el.type === 'pagenum' ? slideIdx * sw : 0;
    ctx.save();
    ctx.globalAlpha = el.opacity == null ? 1 : el.opacity;
    if (el.type === 'photo') {
      ctx.translate(el.x + gx + el.w / 2, el.y + el.h / 2);
      ctx.rotate((el.rot || 0) * Math.PI / 180);
      drawPhoto(ctx, el, imgs);
    } else {
      setFont(ctx, el);
      const content = el.type === 'pagenum' ? `${slideIdx + 1}/${st.slides}` : (el.i18n ? (el.i18n[lang] || el.i18n.ko) : el.text);
      const padH = el.bg === 'none' ? 0 : el.size * 0.5, padV = el.bg === 'none' ? 0 : el.size * 0.14;
      const lines = wrapText(ctx, content, Math.max(20, el.w - padH * 2));
      const lh = el.size * 1.2, blockH = lines.length * lh + padV * 2;
      ctx.translate(el.x + gx + el.w / 2, el.y + blockH / 2);
      ctx.rotate((el.rot || 0) * Math.PI / 180);
      if (el.bg !== 'none') {
        const rr = el.bg === 'pill' ? blockH / 2 : el.size * 0.18;
        roundRect(ctx, -el.w / 2, -blockH / 2, el.w, blockH, rr);
        ctx.fillStyle = el.bgColor; ctx.fill();
      }
      drawTextEl(ctx, el, slideIdx);
    }
    ctx.restore();
  }

  async function preload() {
    const map = new Map();
    const srcs = Array.from(new Set(st.els.filter((e) => e.type === 'photo' && e.src).map((e) => e.src)));
    await Promise.all(srcs.map((s) => loadImg(s).then((im) => map.set(s, im)).catch(() => {})));
    return map;
  }

  async function fontsReady() {
    if (!document.fonts) return;
    try {
      await Promise.all(['400', '500', '700', '800', '900'].map((w) => document.fonts.load(`${w} 40px Pretendard`).catch(() => {})));
      await document.fonts.ready;
    } catch (e) {}
  }

  async function renderSlides(scale) {
    scale = scale || 1;
    await fontsReady();
    const { sw, sh, totalW } = dims();
    const imgs = await preload();
    const out = [];
    for (let i = 0; i < st.slides; i++) {
      const c = document.createElement('canvas');
      c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
      const ctx = c.getContext('2d');
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.translate(-i * sw, 0);
      ctx.beginPath(); ctx.rect(i * sw, 0, sw, sh); ctx.clip();
      drawBg(ctx, totalW, sh);
      st.els.forEach((el) => drawEl(ctx, el, i, imgs, sw));
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      out.push(c);
    }
    return out;
  }

  function saveBlob(blob, name) {
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 4000);
  }

  let exporting = false;
  async function exportZip() {
    if (exporting) return;
    exporting = true;
    toast(t('working'));
    try {
      const { sw, sh } = dims();
      const canvases = await renderSlides(1);
      const base = `seamcut-${st.ratio.replace(':', 'x')}-${st.slides}slides`;
      if (!window.JSZip) {
        // 폴백: 순차 저장
        for (let i = 0; i < canvases.length; i++) {
          const blob = await new Promise((r) => canvases[i].toBlob(r, 'image/png'));
          saveBlob(blob, `seamcut-${st.ratio.replace(':', 'x')}-${String(i + 1).padStart(2, '0')}.png`);
          await new Promise((r) => setTimeout(r, 350));
        }
        toast(t('done'));
        return;
      }
      const zip = new JSZip();
      for (let i = 0; i < canvases.length; i++) {
        const blob = await new Promise((r) => canvases[i].toBlob(r, 'image/png'));
        zip.file(`seamcut-${st.ratio.replace(':', 'x')}-${String(i + 1).padStart(2, '0')}.png`, blob);
      }
      const out = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      saveBlob(out, base + '.zip');
      toast(t('zipDone'));
    } catch (e) {
      console.error(e); toast(t('err'), true);
    } finally { exporting = false; }
  }

  async function exportOne(idx) {
    try {
      const canvases = await renderSlides(1);
      const i = clamp(idx || 0, 0, canvases.length - 1);
      const blob = await new Promise((r) => canvases[i].toBlob(r, 'image/png'));
      saveBlob(blob, `seamcut-${st.ratio.replace(':', 'x')}-${String(i + 1).padStart(2, '0')}.png`);
      toast(t('oneDone'));
    } catch (e) { console.error(e); toast(t('err'), true); }
  }

  /* ---------------- preview modal ---------------- */
  let pvIdx = 0, pvCount = 0;
  async function openPreview() {
    const modal = $('#previewModal');
    const track = $('#pvTrack');
    modal.hidden = false;
    track.innerHTML = '';
    $('#pvCounter').textContent = '…';
    const canvases = await renderSlides(0.7);
    pvCount = canvases.length;
    const pw = $('#pvStage').clientWidth || window.innerWidth;
    track.innerHTML = canvases.map(() => `<div class="pv-slide" style="width:${pw}px"></div>`).join('');
    $$('.pv-slide', track).forEach((d, i) => d.appendChild(canvases[i]));
    $('#pvDots').innerHTML = canvases.map((_, i) => `<i data-i="${i}"></i>`).join('');
    pvIdx = 0; setPv(0);
  }
  function setPv(i) {
    pvIdx = clamp(i, 0, pvCount - 1);
    const w = $('#pvStage').clientWidth || window.innerWidth;
    $('#pvTrack').style.transform = `translateX(${-pvIdx * w}px)`;
    $('#pvCounter').textContent = `${pvIdx + 1} / ${pvCount}`;
    $$('#pvDots i').forEach((d, j) => d.classList.toggle('on', j === pvIdx));
    $('#pvPrev').style.visibility = pvIdx === 0 ? 'hidden' : 'visible';
    $('#pvNext').style.visibility = pvIdx >= pvCount - 1 ? 'hidden' : 'visible';
  }
  function closePreview() { $('#previewModal').hidden = true; $('#pvTrack').innerHTML = ''; }

  /* ---------------- events ---------------- */
  function bind() {
    $('#btnLang').addEventListener('click', () => {
      lang = lang === 'ko' ? 'en' : 'ko';
      localStorage.setItem('seamcut.lang', lang);
      renderAll();
      if (!$('#previewModal').hidden) openPreview();
    });
    $$('#ratioSeg button').forEach((b) => b.addEventListener('click', () => setRatio(b.dataset.ratio)));
    $('#slideMinus').addEventListener('click', () => setSlides(st.slides - 1));
    $('#slidePlus').addEventListener('click', () => setSlides(st.slides + 1));
    $('#btnUndo').addEventListener('click', undo);
    $('#btnRedo').addEventListener('click', redo);
    $('#btnPreview').addEventListener('click', openPreview);
    $('#btnZip').addEventListener('click', exportZip);
    $('#btnZip2').addEventListener('click', exportZip);
    $('#btnSlidePng').addEventListener('click', () => exportOne(currentSlide()));
    $('#btnPanel').addEventListener('click', () => $('#panel').classList.toggle('open'));
    $('#panelClose').addEventListener('click', () => $('#panel').classList.remove('open'));
    $('#btnFit').addEventListener('click', () => { st.zoom = 'fit'; renderStage(); });
    $('#zoomIn').addEventListener('click', () => setZoom(+1));
    $('#zoomOut').addEventListener('click', () => setZoom(-1));
    $('#btnGuides').addEventListener('click', () => { st.guides = !st.guides; renderHeader(); renderStage(); });
    $('#btnAddPhoto').addEventListener('click', () => openPicker(null));
    $('#btnPanelPhoto').addEventListener('click', () => openPicker(null));
    $('#btnPanelText').addEventListener('click', addText);
    $('#btnPanelBadge').addEventListener('click', addBadge);
    $('#btnAddText').addEventListener('click', addText);
    $('#btnAddBadge').addEventListener('click', addBadge);
    $('#pageNumTgl').addEventListener('change', (e) => {
      st.pageNum = e.target.checked;
      if (st.pageNum && !st.els.some((el) => el.type === 'pagenum')) {
        const { sw, sh } = dims(); st.els.push(pagenumEl(sw, sh));
      }
      commit(true); renderStage(); renderSel();
    });
    $('#pvClose').addEventListener('click', closePreview);
    $('#pvPrev').addEventListener('click', () => setPv(pvIdx - 1));
    $('#pvNext').addEventListener('click', () => setPv(pvIdx + 1));

    // panel delegation
    const panel = $('#panel');
    panel.addEventListener('click', (e) => {
      const tpl = e.target.closest('[data-tpl]');
      if (tpl) { applyTemplate(tpl.dataset.tpl); return; }
      const bt = e.target.closest('[data-bgtype]');
      if (bt) { st.bg.type = bt.dataset.bgtype; commit(true); renderBgPanel(); renderStage(); return; }
      const swb = e.target.closest('[data-swatch]');
      if (swb) { if (st.bg.type === 'gradient') st.bg.c2 = swb.dataset.swatch; else st.bg.c1 = swb.dataset.swatch; commit(true); renderBgPanel(); renderStage(); return; }
      const gr = e.target.closest('[data-grad]');
      if (gr) { const [a, b] = gr.dataset.grad.split('|'); st.bg.type = 'gradient'; st.bg.c1 = a; st.bg.c2 = b; commit(true); renderBgPanel(); renderStage(); return; }
      const act = e.target.closest('[data-act]');
      if (act) doAct(act.dataset.act, act.dataset.v);
    });
    panel.addEventListener('input', (e) => {
      const tg = e.target;
      if (tg.id === 'bgC1' || tg.id === 'bgC2') { st.bg[tg.id === 'bgC1' ? 'c1' : 'c2'] = tg.value; renderStage(); return; }
      if (tg.id === 'bgAngle') { st.bg.angle = +tg.value; $('#bgAngleVal').textContent = tg.value + '°'; renderStage(); return; }
      const el = selEl();
      if (!el) return;
      if (tg.dataset.elcolor) { el[tg.dataset.elcolor] = tg.value; rerenderEl(el); return; }
      const p = tg.dataset.el;
      if (!p) return;
      const v = +tg.value;
      const out = tg.parentElement.querySelector('.val');
      if (p === 'scale') {
        const s = v / 100;
        const o = drag && drag.orig ? drag.orig : null;
        if (!el._base) el._base = { w: el.w, h: el.h, x: el.x, y: el.y };
        const b = el._base;
        el.w = Math.round(b.w * s); el.h = Math.round(b.h * s);
        el.x = Math.round(b.x + (b.w - el.w) / 2); el.y = Math.round(b.y + (b.h - el.h) / 2);
        if (out) out.textContent = v + '%';
        rerenderEl(el); return;
      }
      el[p] = v;
      if (out) out.textContent = (p === 'opacity' ? Math.round(v * 100) + '%' : p === 'rot' ? v + '°' : p === 'size' || p === 'borderW' || p === 'radius' ? v + 'px' : v);
      rerenderEl(el);
    });
    panel.addEventListener('change', (e) => {
      const tg = e.target;
      if (tg.id === 'bgC1' || tg.id === 'bgC2' || tg.id === 'bgAngle') { commit(true); renderBgPanel(); return; }
      if (tg.dataset.el === 'scale') { const el = selEl(); if (el) delete el._base; renderSel(); commit(true); return; }
      if (tg.dataset.el || tg.dataset.elcolor || tg.tagName === 'TEXTAREA') { commit(true); }
    });
    let txtTimer = null;
    panel.addEventListener('input', (e) => {
      if (e.target.tagName !== 'TEXTAREA') return;
      const el = selEl(); if (!el) return;
      const node = $(`#stage .el[data-id="${el.id}"] .tx`);
      const val = e.target.value;
      if (el.type === 'pagenum') return;
      if (el.i18n) { const m = Object.assign({}, el.i18n); m[lang] = val; el.i18n = m; }
      else el.text = val;
      if (node) node.textContent = val;
      clearTimeout(txtTimer); txtTimer = setTimeout(() => commit(true), 500);
    });

    // keyboard
    window.addEventListener('keydown', (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      const meta = e.ctrlKey || e.metaKey;
      if (meta && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
      if (meta && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
      if (e.key === 'Escape') { closePreview(); select(null); $('#panel').classList.remove('open'); return; }
      const el = selEl();
      if (!el) return;
      const step = e.shiftKey ? 10 : 1;
      const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (moves[e.key]) { e.preventDefault(); el.x += moves[e.key][0]; el.y += moves[e.key][1]; rerenderEl(el); commit(); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { if (el.type !== 'pagenum') { e.preventDefault(); doAct('del'); } }
    });

    // preview swipe
    let ps = null;
    const pv = $('#pvStage');
    pv.addEventListener('pointerdown', (e) => { ps = { x: e.clientX, y: e.clientY }; });
    pv.addEventListener('pointerup', (e) => {
      if (!ps) return;
      const dx = e.clientX - ps.x, dy = e.clientY - ps.y;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) setPv(pvIdx + (dx < 0 ? 1 : -1));
      ps = null;
    });

    window.addEventListener('resize', () => { renderStage(true); });
    scroller.addEventListener('scroll', () => {});
  }

  function setZoom(dir) {
    const steps = [25, 50, 75, 100, 150, 200];
    const cur = st.zoom === 'fit' ? Math.round(k * 100) : st.zoom;
    let i = steps.findIndex((s) => s >= cur);
    if (i < 0) i = steps.length - 1;
    if (dir > 0) i = Math.min(steps.length - 1, steps.indexOf(cur) >= 0 ? steps.indexOf(cur) + 1 : i);
    else i = steps.indexOf(cur) >= 0 ? Math.max(0, steps.indexOf(cur) - 1) : i;
    st.zoom = steps[i];
    renderStage(true);
  }

  function setRatio(r) {
    if (!RATIOS[r] || st.ratio === r) return;
    const oldW = RATIOS[st.ratio][0], oldH = RATIOS[st.ratio][1];
    const nw = RATIOS[r][0], nh = RATIOS[r][1];
    st.els.forEach((el) => {
      const sx = nw / oldW;
      el.x = Math.round(el.x * sx);
      el.w = Math.round(el.w * sx);
      if (el.type === 'photo') el.h = Math.round(el.h * (nh / oldH));
      else el.size = Math.round(el.size * sx);
      if (el.type === 'pagenum') { el.x = nw - Math.round(nw * 0.055) - el.w; el.y = nh - Math.round(nw * 0.055) - Math.round(el.size * 1.48); }
    });
    st.ratio = r;
    commit(true); renderAll();
  }

  function setSlides(n) {
    n = clamp(n, 2, 10);
    if (n === st.slides) { toast(n >= 10 ? t('slideAddMax') : t('slideMin')); return; }
    const { sw, sh } = dims();
    const pn = st.els.find((e) => e.type === 'pagenum');
    if (n < st.slides) {
      // 잘리는 슬라이드에 있던 요소 제거(전부 그 밖이면 남김)
      const limit = n * sw;
      st.els = st.els.filter((e) => e.type === 'pagenum' || e.x < limit - 8);
    }
    st.slides = n;
    if (pn) { pn.x = sw - Math.round(sw * 0.055) - pn.w; pn.y = sh - Math.round(sw * 0.055) - Math.round(pn.size * 1.48); }
    st.els = st.els.filter((e) => e.type !== 'pagenum').concat(pn ? [pn] : []);
    commit(true); renderAll();
  }

  function doAct(act, v) {
    const el = selEl();
    if (!el) { toast(t('noEl'), true); return; }
    if (act === 'replace') { openPicker(el.id); return; }
    if (act === 'polaroid') { el.polaroid = !el.polaroid; }
    else if (act === 'flip') { el.flip = !el.flip; }
    else if (act === 'weight') { el.weight = +v; }
    else if (act === 'align') { el.align = v; }
    else if (act === 'bg') { el.bg = v; }
    else if (act === 'fwd') { const i = st.els.indexOf(el); if (i < st.els.length - 1) { st.els.splice(i, 1); st.els.splice(i + 1, 0, el); } }
    else if (act === 'back') { const i = st.els.indexOf(el); if (i > 0) { st.els.splice(i, 1); st.els.splice(i - 1, 0, el); } }
    else if (act === 'dup') {
      const c = JSON.parse(JSON.stringify(el)); c.id = uid(); c.x += 24; c.y += 24;
      st.els.push(c); st.sel = c.id;
    } else if (act === 'del') {
      st.els = st.els.filter((e) => e !== el); st.sel = null;
    }
    commit(true); renderStage(); renderSel();
  }

  function addText(kind) {
    const { sw, sh } = dims();
    const si = currentSlide();
    const size = Math.round(sw * 0.055);
    const txt = kind === 'badge' ? t('newBadge') : t('newText');
    const w = Math.round(Math.min(sw * 0.8, Math.max(size * 3, textW(txt, size, 700) + size)));
    const el = txtEl({
      x: Math.round(si * sw + (sw - w) / 2), y: Math.round(sh * 0.42),
      w: w, size: size, weight: 800, color: st.bg.type === 'solid' && isLight(st.bg.c1) ? '#17171a' : '#ffffff',
      align: 'center', text: txt,
      bg: kind === 'badge' ? 'pill' : 'none', bgColor: kind === 'badge' ? '#ffffff' : '#ffffff'
    });
    if (kind === 'badge') el.color = '#15151b';
    st.els.push(el); st.sel = el.id;
    commit(true); renderStage(); renderSel();
  }
  function addBadge() { addText('badge'); }

  function isLight(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return false;
    const n = parseInt(m[1], 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) > 150;
  }

  function applyTemplate(key) {
    const tp = TEMPLATES.find((x) => x.key === key); if (!tp) return;
    const d = tp.build();
    const { sw, sh } = dims();
    // 교체 (히스토리 남김)
    st.bg = d.bg;
    st.els = d.els.filter((e) => e.type !== 'pagenum');
    st.slides = clamp(d.slides || st.slides, 2, 10);
    st.sel = null;
    if (st.pageNum) st.els.push(pagenumEl(sw, sh));
    commit(true); renderAll();
    toast(t('tplApplied'));
  }

  /* ---------------- init ---------------- */
  function init() {
    let doc = null;
    const fresh = /[?&]fresh=1/.test(location.search);
    try { if (!fresh) { const raw = localStorage.getItem('seamcut.doc'); if (raw) doc = JSON.parse(raw); } } catch (e) {}
    if (doc && doc.els && doc.els.length) {
      st.ratio = RATIOS[doc.ratio] ? doc.ratio : '4:5';
      st.slides = clamp(doc.slides || 3, 2, 10);
      st.bg = doc.bg || st.bg;
      st.els = doc.els;
      st.pageNum = !!doc.pageNum;
    } else {
      const d = demoDoc();
      st.ratio = d.ratio; st.slides = d.slides; st.bg = d.bg; st.els = d.els;
    }
    renderI18N();
    bind();
    renderAll();
    pushHist();
    // 폰트 로드 후 다시 그리기(썸네일 텍스트 폭 보정)
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => renderStage(true));
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js?v=1', { scope: './' }).catch(() => {});
    }
    window.SeamCut = {
      st, renderAll, renderStage, renderSlides, exportZip, exportOne, openPreview,
      setLang: (l) => { lang = l; renderAll(); }, getLang: () => lang,
      undo, redo, select, addPhotos, applyTemplate, setRatio, setSlides
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
