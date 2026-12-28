// 공통 설정 — 인식 클래스, 색상, 카메라 캘리브레이션, 상황별 인식 모드
export const CLASSES = {
  // ───── 주행 ─────
  car:           { ko: '승용차',    color: '#4cc9ff', hex: 0x4cc9ff, height: 1.45, widthRatio: 1.30, model: 'car' },
  truck:         { ko: '트럭',      color: '#a78bfa', hex: 0xa78bfa, height: 2.70, widthRatio: 0.92, model: 'truck' },
  bus:           { ko: '버스',      color: '#e879f9', hex: 0xe879f9, height: 3.00, widthRatio: 0.85, model: 'bus' },
  motorcycle:    { ko: '오토바이',  color: '#fb923c', hex: 0xfb923c, height: 1.50, widthRatio: 0.62, model: 'motorcycle' },
  bicycle:       { ko: '자전거',    color: '#2dd4bf', hex: 0x2dd4bf, height: 1.65, widthRatio: 0.42, model: 'bicycle' },
  person:        { ko: '보행자',    color: '#fde047', hex: 0xfde047, height: 1.70, widthRatio: 0.40, model: 'person' },
  traffic_light: { ko: '신호등',    color: '#ef4444', hex: 0xef4444, height: 0.95, widthRatio: 0.55, model: 'traffic_light' },
  stop_sign:     { ko: '정지 표지', color: '#e11d48', hex: 0xe11d48, height: 0.75, widthRatio: 1.00, model: 'stop_sign' },
  // ───── 돌봄·반려견 ─────
  dog:           { ko: '강아지',    color: '#f472b6', hex: 0xf472b6, height: 0.55, widthRatio: 1.50, model: 'dog' },
  cat:           { ko: '고양이',    color: '#c084fc', hex: 0xc084fc, height: 0.30, widthRatio: 1.40, model: 'cat' },
  bed:           { ko: '침대',      color: '#93c5fd', hex: 0x93c5fd, height: 0.70, widthRatio: 1.80, model: 'bed' },
  couch:         { ko: '소파',      color: '#4ade80', hex: 0x4ade80, height: 0.85, widthRatio: 2.00, model: 'couch' },
  chair:         { ko: '의자',      color: '#facc15', hex: 0xfacc15, height: 0.90, widthRatio: 0.85, model: 'chair' },
  // ───── 매장·출입 ─────
  backpack:      { ko: '백팩',      color: '#fb7185', hex: 0xfb7185, height: 0.45, widthRatio: 0.85, model: 'backpack' },
  handbag:       { ko: '핸드백',    color: '#f0abfc', hex: 0xf0abfc, height: 0.28, widthRatio: 1.00, model: 'handbag' },
  suitcase:      { ko: '캐리어',    color: '#22d3ee', hex: 0x22d3ee, height: 0.65, widthRatio: 0.72, model: 'suitcase' },
  cell_phone:    { ko: '휴대폰',    color: '#818cf8', hex: 0x818cf8, height: 0.15, widthRatio: 0.55, model: 'cell_phone' },
  laptop:        { ko: '노트북',    color: '#38bdf8', hex: 0x38bdf8, height: 0.24, widthRatio: 1.45, model: 'laptop' },
};

// COCO(MediaPipe EfficientDet) 라벨 → 내부 클래스
export const COCO_MAP = {
  car: 'car', truck: 'truck', bus: 'bus',
  motorcycle: 'motorcycle', bicycle: 'bicycle', person: 'person',
  'traffic light': 'traffic_light', 'stop sign': 'stop_sign',
  dog: 'dog', cat: 'cat', bed: 'bed', couch: 'couch', chair: 'chair',
  backpack: 'backpack', handbag: 'handbag', suitcase: 'suitcase',
  'cell phone': 'cell_phone', laptop: 'laptop',
};

// ───── 상황별 인식 모드 (기본: 🚗 주행) ─────
// 선택한 모드의 labels 만 AI 감지·트래킹·3D/박스 표시·경고음·카운트 대상이 된다.
export const DEFAULT_MODE = 'drive';
export const MODES = [
  {
    id: 'drive', icon: '🚗', name: '주행', chip: '🚗 주행', title: '주행 모드',
    desc: '보행자 · 차량 · 신호등 · 정지 표지',
    labels: ['person', 'car', 'bus', 'truck', 'motorcycle', 'bicycle', 'traffic_light', 'stop_sign'],
    buckets: [
      { key: 'ped', icon: '🧑', ko: '보행자', unit: '명', labels: ['person'] },
      { key: 'veh', icon: '🚗', ko: '차량', unit: '대', labels: ['car', 'truck', 'bus', 'motorcycle', 'bicycle'] },
      { key: 'sign', icon: '🚦', ko: '신호·표지', unit: '개', labels: ['traffic_light', 'stop_sign'] },
    ],
  },
  {
    id: 'care', icon: '🐾', name: '돌봄·반려견', chip: '🐾 돌봄', title: '돌봄·반려견 모드',
    desc: '사람 · 강아지 · 고양이 · 침대 · 소파 · 의자',
    labels: ['person', 'dog', 'cat', 'bed', 'couch', 'chair'],
    buckets: [
      { key: 'human', icon: '🧑', ko: '사람', unit: '명', labels: ['person'] },
      { key: 'pet', icon: '🐾', ko: '반려동물', unit: '마리', labels: ['dog', 'cat'] },
      { key: 'furn', icon: '🛋️', ko: '가구·침구', unit: '개', labels: ['bed', 'couch', 'chair'] },
    ],
  },
  {
    id: 'store', icon: '🏪', name: '매장·출입', chip: '🏪 매장', title: '매장·출입 모드',
    desc: '방문자 · 가방 · 전자기기',
    labels: ['person', 'backpack', 'handbag', 'suitcase', 'cell_phone', 'laptop'],
    buckets: [
      { key: 'human', icon: '🧑', ko: '방문자', unit: '명', labels: ['person'] },
      { key: 'bag', icon: '🎒', ko: '가방·소지품', unit: '개', labels: ['backpack', 'handbag', 'suitcase'] },
      { key: 'device', icon: '📱', ko: '전자기기', unit: '대', labels: ['cell_phone', 'laptop'] },
    ],
  },
];

let activeMode = DEFAULT_MODE;

export function getMode() { return activeMode; }
export function setMode(id) {
  activeMode = MODES.some((m) => m.id === id) ? id : DEFAULT_MODE;
  return activeMode;
}
export function getModeInfo(id = activeMode) {
  return MODES.find((m) => m.id === id) || MODES[0];
}
export function modeLabels(id = activeMode) { return getModeInfo(id).labels; }
export function isLabelInMode(label, id = activeMode) { return modeLabels(id).includes(label); }

// 카메라 캘리브레이션
//  - vfovDeg: 세로 화각 가정치(폰 후방 메인 카메라 720p 기준)
//  - camHeight: 카메라 장착 높이(m)
export const CALIB = { vfovDeg: 55, camHeight: 1.25 };

// 거리 보정 — 실측 결과 계산된 거리가 실제보다 약 1.5m 멀게 나와 기본 -1.5m 로 보정한다.
// 표시·경고음·3D Z좌표 모두 이 보정된 거리를 쓴다(인식 측 한 곳에서만 적용 → 무선 수신 시 이중 보정 없음).
export const DIST_OFFSET = { default: -1.5, min: -3.0, max: 3.0, step: 0.5, floor: 0.5 };
let distanceOffsetM = DIST_OFFSET.default;

export function getDistanceOffset() { return distanceOffsetM; }

export function setDistanceOffset(v) {
  const n = Number(v);
  distanceOffsetM = Number.isFinite(n)
    ? Math.max(DIST_OFFSET.min, Math.min(DIST_OFFSET.max, Math.round(n * 10) / 10))
    : DIST_OFFSET.default;
  return distanceOffsetM;
}

// 초점거리(화면 높이에 대한 비율) = 0.5 / tan(vfov/2)
export function focalNorm(vfovDeg = CALIB.vfovDeg) {
  return 0.5 / Math.tan((vfovDeg * Math.PI / 180) / 2);
}

// 바운딩박스(정규화 0..1, 좌상단 원점) → 전방 거리(m)·좌우 위치(m)
//   dist = f * 실제높이 / 박스높이,  lat = (cx - 0.5) * aspect * dist / f
export function estimateFromBox(label, box, aspect) {
  const cls = CLASSES[label] || CLASSES.car;
  const k = focalNorm();
  const h = Math.max(box.h, 0.004);
  let raw = (k * cls.height) / h;
  raw = Math.min(90, Math.max(1.5, raw));
  // 거리 보정(기본 -1.5m) 후 최소 하한 0.5m
  let dist = Math.max(DIST_OFFSET.floor, Math.min(90, raw + distanceOffsetM));
  const cx = box.x + box.w / 2;
  let lat = ((cx - 0.5) * aspect * dist) / k;
  lat = Math.max(-25, Math.min(25, lat));
  return { dist, lat, rawDist: raw };
}
