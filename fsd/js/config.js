// 공통 설정 — 인식 클래스, 색상, 카메라 캘리브레이션
export const CLASSES = {
  car:        { ko: '승용차',   color: '#4cc9ff', hex: 0x4cc9ff, height: 1.45, widthRatio: 1.30, model: 'car' },
  truck:      { ko: '트럭',     color: '#a78bfa', hex: 0xa78bfa, height: 2.70, widthRatio: 0.92, model: 'truck' },
  bus:        { ko: '버스',     color: '#e879f9', hex: 0xe879f9, height: 3.00, widthRatio: 0.85, model: 'bus' },
  motorcycle: { ko: '오토바이', color: '#fb923c', hex: 0xfb923c, height: 1.50, widthRatio: 0.62, model: 'motorcycle' },
  bicycle:    { ko: '자전거',   color: '#2dd4bf', hex: 0x2dd4bf, height: 1.65, widthRatio: 0.42, model: 'bicycle' },
  person:     { ko: '보행자',   color: '#fde047', hex: 0xfde047, height: 1.70, widthRatio: 0.40, model: 'person' },
};

// COCO(MediaPipe EfficientDet) 라벨 → 내부 클래스
export const COCO_MAP = {
  car: 'car', truck: 'truck', bus: 'bus',
  motorcycle: 'motorcycle', bicycle: 'bicycle', person: 'person',
};

// 카메라 캘리브레이션
//  - vfovDeg: 세로 화각 가정치(폰 후방 메인 카메라 720p 기준)
//  - camHeight: 카메라 장착 높이(m)
export const CALIB = { vfovDeg: 55, camHeight: 1.25 };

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
  let dist = (k * cls.height) / h;
  dist = Math.min(90, Math.max(1.5, dist));
  const cx = box.x + box.w / 2;
  let lat = ((cx - 0.5) * aspect * dist) / k;
  lat = Math.max(-25, Math.min(25, lat));
  return { dist, lat };
}
