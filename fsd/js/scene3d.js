// 테슬라 FSD 스타일 전방 3D 씬 (Three.js)
//  - 내 차(Ego) + 전방 레이더/시야 가이드 콘 + 차선 가이드(lane.js)
//  - 인식된 차량(승용차·트럭·버스·이륜차) / 보행자를 구분되는 3D 모델로 실시간 배치
import * as THREE from 'three';
import { CLASSES } from './config.js';
import { createLaneGuide } from './lane.js';

const FONT = '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", system-ui, sans-serif';
const CAR_COLORS = [0xe9eef4, 0xc4ced9, 0x97a8bb, 0x6a7d92, 0xdfe5ea, 0x8d9aa8];

// ───────────────────────── 공용 머티리얼 / 지오메트리 캐시 ─────────────────────────
const MAT = {
  glass: new THREE.MeshStandardMaterial({ color: 0x0a1522, metalness: 0.9, roughness: 0.12, emissive: 0x07131f, emissiveIntensity: 0.6 }),
  tire: new THREE.MeshStandardMaterial({ color: 0x090b0f, metalness: 0.05, roughness: 0.95 }),
  rim: new THREE.MeshStandardMaterial({ color: 0xa9bacb, metalness: 0.85, roughness: 0.28 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x141a22, metalness: 0.25, roughness: 0.75 }),
  red: new THREE.MeshStandardMaterial({ color: 0x2a0000, emissive: 0xff3529, emissiveIntensity: 2.4, roughness: 0.4 }),
  amber: new THREE.MeshStandardMaterial({ color: 0x302000, emissive: 0xffb02e, emissiveIntensity: 1.6, roughness: 0.4 }),
  skin: new THREE.MeshStandardMaterial({ color: 0xf0c6a2, roughness: 0.75 }),
  hair: new THREE.MeshStandardMaterial({ color: 0x20242b, roughness: 0.9 }),
  pants: new THREE.MeshStandardMaterial({ color: 0x1b2430, roughness: 0.85 }),
  truckCargo: new THREE.MeshStandardMaterial({ color: 0xd4dbe3, metalness: 0.35, roughness: 0.45 }),
  truckCab: new THREE.MeshStandardMaterial({ color: 0x3d5e82, metalness: 0.5, roughness: 0.35 }),
  busBody: new THREE.MeshStandardMaterial({ color: 0x3f8cc4, metalness: 0.45, roughness: 0.32 }),
};
const paintCache = new Map();
function paintMat(hex) {
  if (!paintCache.has(hex)) {
    paintCache.set(hex, new THREE.MeshStandardMaterial({ color: hex, metalness: 0.6, roughness: 0.3 }));
  }
  return paintCache.get(hex);
}
const geoCache = new Map();
function cylinder(r, h, seg = 18) {
  const k = `cy:${r}:${h}:${seg}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.CylinderGeometry(r, r, h, seg));
  return geoCache.get(k);
}
function boxGeo(w, h, d) {
  const k = `b:${w}:${h}:${d}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(k);
}
function capsuleGeo(r, len) {
  const k = `cp:${r}:${len}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.CapsuleGeometry(r, len, 6, 14));
  return geoCache.get(k);
}
function sphereGeo(r) {
  const k = `sp:${r}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.SphereGeometry(r, 18, 14));
  return geoCache.get(k);
}

// 측면 프로파일(x=차 길이, y=높이)을 폭 방향으로 압출 → 앞쪽(+x)이 -Z를 향하도록 회전
function extrudeProfile(points, width, bevel = 0.06) {
  const shape = new THREE.Shape();
  points.forEach(([px, py], i) => (i === 0 ? shape.moveTo(px, py) : shape.lineTo(px, py)));
  shape.closePath();
  const depth = Math.max(0.02, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 4,
  });
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(Math.PI / 2);
  return geo;
}
function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
// 가로 w × 세로 h 둥근 사각형을 z축으로 depth만큼 압출(중앙 정렬)
function extrudeRounded(w, h, depth, r, bevel = 0.04) {
  const geo = new THREE.ExtrudeGeometry(roundedRectShape(w, h, r), {
    depth: depth - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6,
  });
  geo.translate(0, 0, -(depth - bevel * 2) / 2);
  return geo;
}

function addWheel(group, r, w, x, y, z) {
  const tire = new THREE.Mesh(cylinder(r, w, 20), MAT.tire);
  tire.rotation.z = Math.PI / 2;
  tire.position.set(x, y, z);
  group.add(tire);
  const rim = new THREE.Mesh(cylinder(r * 0.58, w + 0.02, 14), MAT.rim);
  rim.rotation.z = Math.PI / 2;
  rim.position.set(x, y, z);
  group.add(rim);
  return tire;
}
function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

// ───────────────────────── 3D 모델 팩토리 ─────────────────────────
function createCarModel(paintHex = 0xe9eef4) {
  const g = new THREE.Group();
  const paint = paintMat(paintHex);
  const body = new THREE.Mesh(extrudeProfile(
    [[-2.20, 0.34], [2.20, 0.34], [2.20, 0.60], [1.48, 0.82], [0.62, 0.90], [-1.55, 0.90], [-2.20, 0.76]],
    1.74, 0.07), paint);
  g.add(body);
  const cabin = new THREE.Mesh(extrudeProfile(
    [[0.68, 0.88], [-0.10, 1.38], [-1.05, 1.38], [-1.62, 0.88]], 1.50, 0.05), MAT.glass);
  g.add(cabin);
  g.add(mesh(boxGeo(1.40, 0.045, 0.92), paint, 0, 1.385, 0.575));
  addWheel(g, 0.33, 0.22, -0.84, 0.33, -1.38);
  addWheel(g, 0.33, 0.22, 0.84, 0.33, -1.38);
  addWheel(g, 0.33, 0.22, -0.84, 0.33, 1.38);
  addWheel(g, 0.33, 0.22, 0.84, 0.33, 1.38);
  // 후미등 · 범퍼
  g.add(mesh(boxGeo(0.50, 0.075, 0.05), MAT.red, -0.56, 0.72, 2.235));
  g.add(mesh(boxGeo(0.50, 0.075, 0.05), MAT.red, 0.56, 0.72, 2.235));
  g.add(mesh(boxGeo(1.50, 0.10, 0.06), MAT.dark, 0, 0.43, 2.22));
  g.add(mesh(boxGeo(0.40, 0.11, 0.03), MAT.dark, 0, 0.60, 2.25));
  return { group: g, top: 1.46, kind: 'car' };
}

function createTruckModel() {
  const g = new THREE.Group();
  // 화물칸
  g.add(mesh(extrudeRounded(2.35, 2.35, 4.9, 0.10, 0.05), MAT.truckCargo, 0, 2.125, 0.65));
  // 조수석 캡
  g.add(mesh(extrudeRounded(2.25, 1.55, 1.8, 0.18, 0.06), MAT.truckCab, 0, 1.45, -2.55));
  g.add(mesh(boxGeo(1.95, 0.62, 0.06), MAT.glass, 0, 1.85, -3.46));
  // 섀시
  g.add(mesh(boxGeo(2.05, 0.38, 6.2), MAT.dark, 0, 0.62, -0.1));
  addWheel(g, 0.47, 0.30, -0.98, 0.47, -2.5);
  addWheel(g, 0.47, 0.30, 0.98, 0.47, -2.5);
  addWheel(g, 0.47, 0.30, -0.98, 0.47, 1.45);
  addWheel(g, 0.47, 0.30, 0.98, 0.47, 1.45);
  addWheel(g, 0.47, 0.30, -0.98, 0.47, 2.65);
  addWheel(g, 0.47, 0.30, 0.98, 0.47, 2.65);
  // 뒷문 디테일
  g.add(mesh(boxGeo(0.035, 2.12, 0.04), MAT.dark, 0, 2.12, 3.115));
  g.add(mesh(boxGeo(2.16, 0.035, 0.04), MAT.dark, 0, 1.55, 3.115));
  g.add(mesh(boxGeo(2.16, 0.035, 0.04), MAT.dark, 0, 2.72, 3.115));
  g.add(mesh(boxGeo(2.34, 0.22, 0.09), MAT.dark, 0, 0.70, 3.12));
  g.add(mesh(boxGeo(0.34, 0.12, 0.05), MAT.red, -0.98, 1.02, 3.12));
  g.add(mesh(boxGeo(0.34, 0.12, 0.05), MAT.red, 0.98, 1.02, 3.12));
  return { group: g, top: 3.34, kind: 'truck' };
}

function createBusModel() {
  const g = new THREE.Group();
  g.add(mesh(extrudeRounded(2.5, 2.75, 10.4, 0.34, 0.08), MAT.busBody, 0, 1.93, 0));
  // 옥상 에어컨
  g.add(mesh(boxGeo(1.6, 0.22, 3.4), paintMat(0xd9e0e7), 0, 3.4, 1.0));
  // 측면 창띠
  g.add(mesh(boxGeo(2.54, 0.82, 8.6), MAT.glass, 0, 2.55, 0));
  // 뒷창
  g.add(mesh(boxGeo(1.9, 0.78, 0.06), MAT.glass, 0, 2.55, 5.19));
  // 후미등 · 범퍼
  g.add(mesh(boxGeo(0.17, 0.34, 0.05), MAT.red, -1.04, 1.2, 5.22));
  g.add(mesh(boxGeo(0.17, 0.34, 0.05), MAT.red, 1.04, 1.2, 5.22));
  g.add(mesh(boxGeo(0.5, 0.12, 0.05), MAT.amber, 0, 2.98, 5.2));
  g.add(mesh(boxGeo(2.44, 0.24, 0.1), MAT.dark, 0, 0.56, 5.22));
  addWheel(g, 0.5, 0.32, -1.03, 0.5, -3.3);
  addWheel(g, 0.5, 0.32, 1.03, 0.5, -3.3);
  addWheel(g, 0.5, 0.32, -1.03, 0.5, 3.3);
  addWheel(g, 0.5, 0.32, 1.03, 0.5, 3.3);
  return { group: g, top: 3.5, kind: 'bus' };
}

function createMotorcycleModel(accentHex = 0xfb923c) {
  const g = new THREE.Group();
  const accent = paintMat(accentHex);
  addWheel(g, 0.32, 0.13, 0, 0.32, -0.66);
  addWheel(g, 0.32, 0.13, 0, 0.32, 0.66);
  g.add(mesh(extrudeRounded(0.38, 0.44, 1.15, 0.1, 0.04), accent, 0, 0.72, 0.02));
  g.add(mesh(boxGeo(0.32, 0.10, 0.55), MAT.dark, 0, 0.98, -0.18));
  g.add(mesh(boxGeo(0.62, 0.045, 0.045), MAT.dark, 0, 1.16, -0.44));
  g.add(mesh(boxGeo(0.2, 0.09, 0.05), MAT.red, 0, 0.86, 0.66));
  // 기사
  const torso = mesh(capsuleGeo(0.165, 0.42), MAT.pants, 0, 1.3, 0.02);
  torso.rotation.x = -0.18;
  g.add(torso);
  g.add(mesh(sphereGeo(0.155), paintMat(0xe8edf2), 0, 1.7, -0.04));
  for (const sx of [-1, 1]) {
    const arm = mesh(capsuleGeo(0.055, 0.4), MAT.pants, sx * 0.2, 1.24, -0.22);
    arm.rotation.x = 1.05;
    g.add(arm);
    const leg = mesh(capsuleGeo(0.07, 0.4), MAT.pants, sx * 0.16, 0.72, 0.05);
    leg.rotation.x = 0.5;
    g.add(leg);
  }
  return { group: g, top: 1.88, kind: 'motorcycle' };
}

function createBicycleModel(accentHex = 0x2dd4bf) {
  const g = new THREE.Group();
  const accent = paintMat(accentHex);
  const wheelGeo = new THREE.TorusGeometry(0.34, 0.032, 8, 22);
  for (const z of [-0.55, 0.55]) {
    const w = mesh(wheelGeo, MAT.tire, 0, 0.35, z);
    w.rotation.y = Math.PI / 2;
    g.add(w);
  }
  const tube = mesh(boxGeo(0.045, 0.045, 1.0), accent, 0, 0.72, 0);
  tube.rotation.x = 0.16;
  g.add(tube);
  const seatTube = mesh(boxGeo(0.045, 0.5, 0.045), accent, 0, 0.85, -0.24);
  seatTube.rotation.x = -0.25;
  g.add(seatTube);
  g.add(mesh(boxGeo(0.045, 0.52, 0.045), accent, 0, 0.82, -0.5));
  g.add(mesh(boxGeo(0.52, 0.045, 0.045), MAT.dark, 0, 1.08, -0.5));
  g.add(mesh(boxGeo(0.28, 0.07, 0.32), MAT.dark, 0, 1.02, -0.26));
  // 라이더
  const torso = mesh(capsuleGeo(0.16, 0.4), paintMat(accentHex), 0, 1.33, 0.0);
  torso.rotation.x = 0.38;
  g.add(torso);
  g.add(mesh(sphereGeo(0.15), paintMat(0xe8edf2), 0, 1.73, -0.22));
  for (const sx of [-1, 1]) {
    const leg = mesh(capsuleGeo(0.065, 0.42), MAT.pants, sx * 0.13, 0.72, -0.05);
    leg.rotation.x = -0.5;
    g.add(leg);
    const arm = mesh(capsuleGeo(0.05, 0.4), MAT.pants, sx * 0.19, 1.3, -0.32);
    arm.rotation.x = 0.9;
    g.add(arm);
  }
  return { group: g, top: 1.9, kind: 'bicycle' };
}

function createPersonModel(jacketHex = 0xfde047) {
  const g = new THREE.Group();
  const jacket = new THREE.MeshStandardMaterial({
    color: jacketHex, emissive: jacketHex, emissiveIntensity: 0.28, roughness: 0.62, metalness: 0.05,
  });
  const legL = mesh(capsuleGeo(0.082, 0.46), MAT.pants, -0.105, 0.37, 0);
  const legR = mesh(capsuleGeo(0.082, 0.46), MAT.pants, 0.105, 0.37, 0);
  g.add(legL, legR);
  g.add(mesh(capsuleGeo(0.20, 0.40), jacket, 0, 1.06, 0));
  const armL = mesh(capsuleGeo(0.06, 0.40), jacket, -0.285, 1.1, 0);
  const armR = mesh(capsuleGeo(0.06, 0.40), jacket, 0.285, 1.1, 0);
  armL.rotation.z = 0.12; armR.rotation.z = -0.12;
  g.add(armL, armR);
  g.add(mesh(sphereGeo(0.145), MAT.skin, 0, 1.62, 0));
  const hair = mesh(sphereGeo(0.152), MAT.hair, 0, 1.66, 0.012);
  hair.scale.set(1, 0.72, 1);
  g.add(hair);
  const phase = Math.random() * 6.28;
  return {
    group: g, top: 1.78, kind: 'person',
    anim(t) {
      const s = Math.sin(t * 6.2 + phase);
      legL.rotation.x = s * 0.5;
      legR.rotation.x = -s * 0.5;
      armL.rotation.x = -s * 0.4;
      armR.rotation.x = s * 0.4;
      g.position.y = Math.abs(s) * 0.025;
    },
  };
}

// ───────────────────────── 상황별 모드용 사물 모델 (돌봄·매장·신호 등) ─────────────────────────
// 차량 외 사물(신호등·표지·반려동물·가구·소지품·전자기기)을 클래스 색과 실루엣으로 간단히 구분해 그린다.
function createPropModel(cls) {
  const g = new THREE.Group();
  const c = paintMat(cls.hex);
  const emit = new THREE.MeshStandardMaterial({ color: cls.hex, emissive: cls.hex, emissiveIntensity: 0.45, roughness: 0.5, metalness: 0.1 });
  let top = 1;
  switch (cls.model) {
    case 'traffic_light': {
      g.add(mesh(cylinder(0.035, 2.1, 10), MAT.dark, 0, 1.05, 0));
      g.add(mesh(boxGeo(0.32, 0.85, 0.2), MAT.dark, 0, 2.15, 0));
      const lamps = [[0.26, 0xff3b30], [0, 0xffb02e], [-0.26, 0x30d158]];
      for (const [dy, col] of lamps) {
        g.add(mesh(sphereGeo(0.075), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.6, roughness: 0.4 }), 0, 2.15 + dy, 0.105));
      }
      top = 2.65; break;
    }
    case 'stop_sign': {
      g.add(mesh(cylinder(0.035, 1.7, 10), MAT.dark, 0, 0.85, 0));
      const oct = mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 8), emit, 0, 2.0, 0);
      oct.rotation.x = Math.PI / 2;
      g.add(oct);
      g.add(mesh(boxGeo(0.3, 0.07, 0.02), paintMat(0xffffff), 0, 2.0, 0.033));
      top = 2.36; break;
    }
    case 'dog': {
      const body = mesh(capsuleGeo(0.14, 0.34), c, 0, 0.34, 0);
      body.rotation.x = Math.PI / 2;
      g.add(body);
      g.add(mesh(sphereGeo(0.115), c, 0, 0.46, 0.28));
      g.add(mesh(sphereGeo(0.05), MAT.dark, 0, 0.44, 0.375));
      for (const sx of [-1, 1]) {
        const ear = mesh(boxGeo(0.05, 0.11, 0.04), MAT.dark, sx * 0.08, 0.56, 0.27);
        ear.rotation.z = sx * 0.25;
        g.add(ear);
      }
      for (const sx of [-1, 1]) for (const sz of [-0.15, 0.17]) g.add(mesh(cylinder(0.032, 0.26, 8), c, sx * 0.085, 0.13, sz));
      const tail = mesh(capsuleGeo(0.03, 0.16), c, 0, 0.46, -0.3);
      tail.rotation.x = -0.7;
      g.add(tail);
      top = 0.62; break;
    }
    case 'cat': {
      const body = mesh(capsuleGeo(0.085, 0.2), c, 0, 0.19, 0);
      body.rotation.x = Math.PI / 2;
      g.add(body);
      g.add(mesh(sphereGeo(0.075), c, 0, 0.28, 0.17));
      for (const sx of [-1, 1]) {
        const ear = mesh(boxGeo(0.035, 0.07, 0.03), c, sx * 0.05, 0.36, 0.17);
        ear.rotation.z = sx * 0.25;
        g.add(ear);
      }
      for (const sx of [-1, 1]) for (const sz of [-0.09, 0.1]) g.add(mesh(cylinder(0.02, 0.15, 8), c, sx * 0.05, 0.075, sz));
      const tail = mesh(capsuleGeo(0.02, 0.16), c, 0, 0.34, -0.2);
      tail.rotation.x = -0.5;
      g.add(tail);
      top = 0.42; break;
    }
    case 'bed': {
      g.add(mesh(boxGeo(1.55, 0.28, 2.0), MAT.dark, 0, 0.16, 0));
      g.add(mesh(boxGeo(1.5, 0.2, 1.95), c, 0, 0.4, 0));
      g.add(mesh(boxGeo(0.62, 0.12, 0.34), paintMat(0xf1f5f9), -0.36, 0.56, -0.74));
      g.add(mesh(boxGeo(0.62, 0.12, 0.34), paintMat(0xf1f5f9), 0.36, 0.56, -0.74));
      g.add(mesh(boxGeo(1.5, 0.1, 1.15), paintMat(0x60a5fa), 0, 0.55, 0.38));
      g.add(mesh(boxGeo(1.55, 0.7, 0.12), MAT.dark, 0, 0.42, -1.02));
      top = 0.85; break;
    }
    case 'couch': {
      g.add(mesh(boxGeo(2.0, 0.36, 0.9), c, 0, 0.24, 0));
      g.add(mesh(boxGeo(2.0, 0.55, 0.22), c, 0, 0.68, -0.35));
      g.add(mesh(boxGeo(0.24, 0.52, 0.9), c, -0.88, 0.55, 0));
      g.add(mesh(boxGeo(0.24, 0.52, 0.9), c, 0.88, 0.55, 0));
      g.add(mesh(boxGeo(0.72, 0.12, 0.62), paintMat(0xe2e8f0), -0.4, 0.47, 0.05));
      g.add(mesh(boxGeo(0.72, 0.12, 0.62), paintMat(0xe2e8f0), 0.4, 0.47, 0.05));
      top = 0.98; break;
    }
    case 'chair': {
      g.add(mesh(boxGeo(0.46, 0.06, 0.46), c, 0, 0.46, 0));
      g.add(mesh(boxGeo(0.46, 0.5, 0.06), c, 0, 0.75, -0.2));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(mesh(boxGeo(0.045, 0.46, 0.045), MAT.dark, sx * 0.19, 0.23, sz * 0.19));
      top = 1.02; break;
    }
    case 'backpack': {
      g.add(mesh(extrudeRounded(0.36, 0.48, 0.22, 0.08, 0.03), c, 0, 0.3, 0));
      g.add(mesh(boxGeo(0.24, 0.2, 0.08), paintMat(0x1e293b), 0, 0.24, 0.13));
      g.add(mesh(new THREE.TorusGeometry(0.07, 0.018, 6, 14), MAT.dark, 0, 0.57, 0));
      top = 0.64; break;
    }
    case 'handbag': {
      g.add(mesh(extrudeRounded(0.34, 0.26, 0.14, 0.07, 0.03), c, 0, 0.2, 0));
      g.add(mesh(new THREE.TorusGeometry(0.112, 0.02, 6, 16, Math.PI), MAT.dark, 0, 0.33, 0));
      top = 0.46; break;
    }
    case 'suitcase': {
      g.add(mesh(extrudeRounded(0.44, 0.64, 0.28, 0.09, 0.03), c, 0, 0.38, 0));
      for (const sx of [-1, 1]) {
        const w = mesh(cylinder(0.035, 0.05, 10), MAT.dark, sx * 0.16, 0.035, 0);
        w.rotation.z = Math.PI / 2;
        g.add(w);
      }
      g.add(mesh(boxGeo(0.04, 0.34, 0.04), MAT.dark, -0.07, 0.84, 0));
      g.add(mesh(boxGeo(0.04, 0.34, 0.04), MAT.dark, 0.07, 0.84, 0));
      g.add(mesh(boxGeo(0.2, 0.04, 0.04), MAT.dark, 0, 1.0, 0));
      top = 1.02; break;
    }
    case 'cell_phone': {
      g.add(mesh(boxGeo(0.085, 0.17, 0.012), MAT.dark, 0, 0.5, 0));
      g.add(mesh(boxGeo(0.075, 0.155, 0.004), emit, 0, 0.5, 0.008));
      top = 0.6; break;
    }
    case 'laptop': {
      g.add(mesh(boxGeo(0.36, 0.022, 0.25), c, 0, 0.45, 0.02));
      const lid = mesh(boxGeo(0.36, 0.24, 0.018), emit, 0, 0.57, -0.12);
      lid.rotation.x = -0.22;
      g.add(lid);
      top = 0.72; break;
    }
    default: {
      g.add(mesh(boxGeo(0.5, 0.5, 0.5), c, 0, 0.25, 0));
      top = 0.5; break;
    }
  }
  return { group: g, top, kind: cls.model };
}

// ───────────────────────── 지면 마커 · 거리 라벨 ─────────────────────────
const markerCache = new Map();
function markerMaterial(hex) {
  if (markerCache.has(hex)) return markerCache.get(hex);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d');
  const col = `#${hex.toString(16).padStart(6, '0')}`;
  const g = c.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, hexToRgba(col, 0.62));
  g.addColorStop(0.55, hexToRgba(col, 0.22));
  g.addColorStop(1, hexToRgba(col, 0));
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.9,
  });
  markerCache.set(hex, mat);
  return mat;
}
function hexToRgba(hex, a) {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
const FOOTPRINT = {
  car: [2.9, 5.6], truck: [3.4, 8.0], bus: [3.6, 12.2],
  motorcycle: [1.3, 2.5], bicycle: [1.1, 2.1], person: [1.1, 1.1],
  traffic_light: [0.9, 0.9], stop_sign: [0.9, 0.9],
  dog: [0.8, 1.1], cat: [0.5, 0.8], bed: [1.9, 2.3], couch: [2.3, 1.3], chair: [0.7, 0.7],
  backpack: [0.6, 0.5], handbag: [0.5, 0.4], suitcase: [0.7, 0.6], cell_phone: [0.35, 0.3], laptop: [0.6, 0.5],
};
const markerPlane = new THREE.PlaneGeometry(1, 1);

function makeLabelSprite(colorHex) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 96;
  const ctx = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 999;
  return { sprite, cv, ctx, tex, text: '', color: '#' + colorHex.toString(16).padStart(6, '0') };
}
function drawLabel(lbl, text) {
  if (lbl.text === text) return;
  lbl.text = text;
  const c = lbl.ctx;
  c.clearRect(0, 0, 256, 96);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  let fs = 46;
  c.font = `700 ${fs}px ${FONT}`;
  let tw0 = c.measureText(text).width;
  if (tw0 > 188) { // 클래스 이름이 길면 폰트를 줄여 라벨 안에 맞춘다
    fs = Math.max(22, Math.floor((46 * 188) / tw0));
    c.font = `700 ${fs}px ${FONT}`;
    tw0 = c.measureText(text).width;
  }
  const tw = Math.min(240, tw0 + 40);
  const x = (256 - tw) / 2, y = 16, w = tw, h = 60, r = 30;
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
  c.fillStyle = 'rgba(4,10,18,0.74)';
  c.fill();
  c.strokeStyle = lbl.color;
  c.lineWidth = 4;
  c.stroke();
  c.fillStyle = '#f0f8ff';
  c.fillText(text, 128, 48);
  lbl.tex.needsUpdate = true;
}

// ───────────────────────── Scene3D ─────────────────────────
export class Scene3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x04070c);
    this.scene.fog = new THREE.Fog(0x04070c, 70, 190);

    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 500);
    this.lookTarget = new THREE.Vector3(0, 0.75, -20);

    this.entities = new Map();
    this._carSeq = 0;

    this._buildLights();
    this._buildHorizon();
    this.lane = createLaneGuide(this.scene, { anisotropy: this.renderer.capabilities.getMaxAnisotropy() });
    this.ego = this._buildEgo();
    this.scene.add(this.ego);
    this._buildVisionCone();

    this.resize(canvas.clientWidth || 1280, canvas.clientHeight || 720);
  }

  _buildLights() {
    this.scene.add(new THREE.HemisphereLight(0x9cc4ff, 0x0a0f16, 1.35));
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(-8, 20, 14);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x58b6ff, 1.6);
    rim.position.set(6, 8, -34);
    this.scene.add(rim);
  }

  _buildHorizon() {
    const cv = document.createElement('canvas');
    cv.width = 32; cv.height = 256;
    const c = cv.getContext('2d');
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, 'rgba(20,60,120,0)');
    g.addColorStop(0.5, 'rgba(40,110,200,0.14)');
    g.addColorStop(0.8, 'rgba(70,160,240,0.34)');
    g.addColorStop(0.94, 'rgba(90,180,250,0.16)');
    g.addColorStop(1, 'rgba(90,180,250,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 32, 256);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.9,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(620, 110), mat);
    plane.position.set(0, 34, -176);
    plane.renderOrder = -1;
    this.scene.add(plane);
  }

  _buildEgo() {
    const g = new THREE.Group();
    const pearl = paintMat(0xe9eff6);
    const body = new THREE.Mesh(extrudeProfile(
      [[-2.30, 0.36], [2.30, 0.36], [2.30, 0.62], [1.55, 0.82], [0.70, 0.92], [-1.62, 0.92], [-2.30, 0.78]],
      1.86, 0.09), pearl);
    g.add(body);
    const cabin = new THREE.Mesh(extrudeProfile(
      [[0.78, 0.90], [-0.05, 1.42], [-1.12, 1.42], [-1.72, 0.90]], 1.56, 0.07), MAT.glass);
    g.add(cabin);
    g.add(mesh(boxGeo(1.48, 0.05, 1.1), pearl, 0, 1.425, 0.60));
    addWheel(g, 0.35, 0.25, -0.92, 0.35, -1.45);
    addWheel(g, 0.35, 0.25, 0.92, 0.35, -1.45);
    addWheel(g, 0.35, 0.25, -0.92, 0.35, 1.45);
    addWheel(g, 0.35, 0.25, 0.92, 0.35, 1.45);
    // 후미등 라이트 바 · 디퓨저
    g.add(mesh(boxGeo(1.62, 0.065, 0.05), MAT.red, 0, 0.79, 2.37));
    g.add(mesh(boxGeo(1.5, 0.13, 0.08), MAT.dark, 0, 0.43, 2.34));
    // 그림자 · 언더글로우
    const scv = document.createElement('canvas');
    scv.width = scv.height = 128;
    const sc = scv.getContext('2d');
    const sg = sc.createRadialGradient(64, 64, 6, 64, 64, 64);
    sg.addColorStop(0, 'rgba(0,0,0,0.85)');
    sg.addColorStop(0.6, 'rgba(0,0,0,0.5)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    sc.fillStyle = sg; sc.fillRect(0, 0, 128, 128);
    const shadowTex = new THREE.CanvasTexture(scv);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(3.6, 6.4, 1);
    shadow.position.set(0, 0.035, 0.05);
    g.add(shadow);
    // 언더글로우
    const ucv = document.createElement('canvas'); ucv.width = ucv.height = 128;
    const uc = ucv.getContext('2d');
    const ug = uc.createRadialGradient(64, 64, 10, 64, 64, 64);
    ug.addColorStop(0, 'rgba(76,201,255,0.0)');
    ug.addColorStop(0.62, 'rgba(76,201,255,0.30)');
    ug.addColorStop(1, 'rgba(76,201,255,0)');
    uc.fillStyle = ug; uc.fillRect(0, 0, 128, 128);
    const underTex = new THREE.CanvasTexture(ucv);
    const under = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: underTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }));
    under.rotation.x = -Math.PI / 2;
    under.scale.set(4.4, 7.6, 1);
    under.position.set(0, 0.05, 0.1);
    g.add(under);
    return g;
  }

  _buildVisionCone() {
    const R = 54, half = THREE.MathUtils.degToRad(34);
    const rings = 7, segs = 40;
    const pos = [], col = [], idx = [];
    for (let j = 0; j <= rings; j++) {
      const r = Math.max(0.01, R * (j / rings));
      const a = 0.34 * Math.pow(1 - j / rings, 1.5);
      for (let i = 0; i <= segs; i++) {
        const ang = -half + (2 * half) * (i / segs);
        pos.push(Math.sin(ang) * r, 0.06, -Math.cos(ang) * r);
        col.push(0.22, 0.70, 1.0, a);
      }
    }
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < segs; i++) {
        const a = j * (segs + 1) + i, b = a + 1, c = a + (segs + 1), d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    geo.setIndex(idx);
    this.coneMat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide, fog: false,
    });
    const cone = new THREE.Mesh(geo, this.coneMat);
    cone.renderOrder = 1;
    this.scene.add(cone);
    this.cone = cone;

    // 거리 아크 (15 / 30 / 45 m)
    const arcMat = new THREE.MeshBasicMaterial({
      color: 0x3fc6ff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide,
    });
    for (const r of [15, 30, 45]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.06, r + 0.06, 56, 1, Math.PI / 2 - half, half * 2), arcMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.07;
      this.scene.add(ring);
    }
    // 콘 가장자리 라인
    const lineMat = new THREE.LineBasicMaterial({ color: 0x46c8ff, transparent: true, opacity: 0.34, fog: false });
    for (const s of [-1, 1]) {
      const pts = [new THREE.Vector3(0, 0.08, 0), new THREE.Vector3(Math.sin(half) * R * s, 0.08, -Math.cos(half) * R)];
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat);
      this.scene.add(line);
    }

    // 레이더 펄스 링 (내 차 주위로 퍼짐)
    this.pulseMat = new THREE.MeshBasicMaterial({
      color: 0x4cc9ff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide,
    });
    const pulse = new THREE.Mesh(new THREE.RingGeometry(0.94, 1.0, 64), this.pulseMat);
    pulse.rotation.x = -Math.PI / 2;
    pulse.position.y = 0.075;
    this.scene.add(pulse);
    this.pulse = pulse;
  }

  // ───────── 외부 API ─────────
  resize(w, h) {
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    const a = w / h;
    this.camera.aspect = a;
    if (a >= 1.15) {
      // 가로 · 와이드 모니터 (16:9 ~ 21:9)
      this.camera.fov = a >= 2.0 ? 40 : 42;
      this.camera.position.set(0, 4.6, 13.2);
      this.lookTarget.set(0, 1.05, -20);
    } else {
      // 세로 (폰 단독 거치)
      this.camera.fov = 50;
      this.camera.position.set(0, 10, 21);
      this.lookTarget.set(0, 0.4, -25);
    }
    this.camera.lookAt(this.lookTarget);
    this.camera.updateProjectionMatrix();
  }

  setTracks(tracks) {
    const alive = new Set();
    for (const t of tracks) {
      alive.add(t.id);
      let e = this.entities.get(t.id);
      if (e && e.kind !== t.label) { this._removeEntity(t.id, e); e = null; }
      if (!e) {
        e = this._createEntity(t);
        this.entities.set(t.id, e);
        this.scene.add(e.group);
        e.group.position.set(
          THREE.MathUtils.clamp(t.lat, -14, 14),
          0,
          -THREE.MathUtils.clamp(t.dist, 2.2, 92)
        );
      }
      e.targetX = THREE.MathUtils.clamp(t.lat, -14, 14);
      e.targetZ = -THREE.MathUtils.clamp(t.dist, 2.2, 92);
      e.aliveAt = t;
    }
    for (const [id, e] of [...this.entities]) {
      if (!alive.has(id)) this._removeEntity(id, e);
    }
  }

  clear() {
    for (const [id, e] of [...this.entities]) this._removeEntity(id, e);
  }

  _createEntity(t) {
    const cls = CLASSES[t.label];
    let model;
    switch (cls.model) {
      case 'truck': model = createTruckModel(); break;
      case 'bus': model = createBusModel(); break;
      case 'motorcycle': model = createMotorcycleModel(cls.hex); break;
      case 'bicycle': model = createBicycleModel(cls.hex); break;
      case 'person': model = createPersonModel(cls.hex); break;
      case 'car': model = createCarModel(CAR_COLORS[this._carSeq++ % CAR_COLORS.length]); break;
      default: model = createPropModel(cls); break; // 상황별 모드용 사물(신호등·반려동물·가구·소지품 등)
    }
    const group = new THREE.Group();
    group.add(model.group);

    // 지면 발광 마커
    const fp = FOOTPRINT[cls.model] || [2.5, 4];
    const marker = new THREE.Mesh(markerPlane, markerMaterial(cls.hex));
    marker.rotation.x = -Math.PI / 2;
    marker.scale.set(fp[0], fp[1], 1);
    marker.position.y = 0.04;
    group.add(marker);

    // 거리 라벨 스프라이트
    const label = makeLabelSprite(cls.hex);
    group.add(label.sprite);

    return {
      kind: t.label, group, model, label, marker,
      top: model.top || 1.6,
      targetX: 0, targetZ: 0,
      nameKo: cls.ko || t.label,
      // 차량·보행자 외 사물은 3D 라벨에 이름을 함께 표시 (“강아지 5m”, “신호등 12m”)
      showName: !['car', 'truck', 'bus', 'motorcycle', 'bicycle', 'person'].includes(t.label),
    };
  }

  _removeEntity(id, e) {
    this.scene.remove(e.group);
    e.label.tex.dispose();
    e.label.sprite.material.dispose();
    this.entities.delete(id);
  }

  /** @param dt 초 @param t 초 @param speed 차선 스크롤 속도(m/s) */
  frame(dt, t, speed = 8) {
    this.entities.forEach((e) => {
      const g = e.group;
      const k = 1 - Math.exp(-dt * 14);
      g.position.x += (e.targetX - g.position.x) * k;
      g.position.z += (e.targetZ - g.position.z) * k;
      const dist = Math.max(1.2, -g.position.z);
      const txt = dist >= 100 ? '100m+' : (dist >= 20 ? `${Math.round(dist / 5) * 5}m` : `${Math.round(dist)}m`);
      drawLabel(e.label, e.showName ? `${e.nameKo} ${txt}` : txt);
      const sh = Math.max(0.6, dist * 0.036);
      e.label.sprite.scale.set(sh * 2.5, sh, 1);
      e.label.sprite.position.set(0, e.top + 0.3 + sh / 2, 0);
      if (e.model.anim) e.model.anim(t, dt);
    });

    this.lane.update(dt, speed);
    this.coneMat.opacity = 0.86 + Math.sin(t * 2.1) * 0.14;
    this.ego.position.y = Math.sin(t * 1.7) * 0.012;

    const ph = (t % 2.6) / 2.6;
    const s = 3.2 + ph * 10;
    this.pulse.scale.set(s, s, 1);
    this.pulseMat.opacity = 0.42 * (1 - ph);

    this.renderer.render(this.scene, this.camera);
  }
}
