// 3D 도로 바닥 + 차선 가이드 (모듈화 — 향후 실제 차선 인식 결과로 교체 가능)
import * as THREE from 'three';

export function createLaneGuide(scene, opts = {}) {
  const laneWidth = opts.laneWidth ?? 3.6;
  const lanes = opts.lanes ?? 3;
  const length = opts.length ?? 300;
  const cycle = opts.cycle ?? 9;           // 점선 1주기(m): 3m 선 + 6m 간격
  const roadWidth = laneWidth * lanes;
  const group = new THREE.Group();
  group.name = 'laneGuide';

  // --- 도로 텍스처 (아스팔트 + 차선) : 캔버스 1장이 가로 = 도로 폭, 세로 = 1주기(9m)
  const CW = 1024, CH = 512;
  const cv = document.createElement('canvas');
  cv.width = CW; cv.height = CH;
  const g = cv.getContext('2d');
  g.fillStyle = '#0e141c';
  g.fillRect(0, 0, CW, CH);
  // 아스팔트 미세 노이즈
  for (let i = 0; i < 2600; i++) {
    const a = Math.random() * 0.045;
    g.fillStyle = Math.random() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 2})`;
    g.fillRect(Math.random() * CW, Math.random() * CH, 2 + Math.random() * 5, 2 + Math.random() * 5);
  }
  const ppm = CW / roadWidth;              // px per meter (가로)
  const lineW = 0.16 * ppm;
  // 가장자리 실선
  g.fillStyle = 'rgba(210,232,250,0.85)';
  g.fillRect(0.38 * ppm - lineW / 2, 0, lineW, CH);
  g.fillRect(CW - 0.38 * ppm - lineW / 2, 0, lineW, CH);
  // 차선 점선 (3m 선 + 6m 간격) — 캔버스 v: 1주기
  const dashLen = (3 / cycle) * CH;
  for (let i = 1; i < lanes; i++) {
    const x = (roadWidth * i / lanes) * ppm;
    g.fillStyle = 'rgba(232,242,252,0.92)';
    g.fillRect(x - lineW / 2, 0, lineW, dashLen);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, length / cycle);
  tex.anisotropy = opts.anisotropy ?? 8;

  const roadGeo = new THREE.PlaneGeometry(roadWidth, length);
  const roadMat = new THREE.MeshStandardMaterial({
    map: tex, roughness: 0.92, metalness: 0.05, color: 0xffffff,
  });
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.02, -length / 2 + 30);
  group.add(road);

  // --- 도로 양끝 발광 가이드 라인
  const edgeMat = new THREE.MeshBasicMaterial({
    color: 0x3fc6ff, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  for (const side of [-1, 1]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.09, length), edgeMat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(side * (roadWidth / 2 + 0.02), 0.035, -length / 2 + 30);
    group.add(strip);
  }

  // --- 내 차선 하이라이트 리본 (앞쪽으로 갈수록 옅어지는 그라디언트)
  const rcv = document.createElement('canvas');
  rcv.width = 64; rcv.height = 256;
  const rg = rcv.getContext('2d');
  const grad = rg.createLinearGradient(0, 256, 0, 0);
  grad.addColorStop(0, 'rgba(76,201,255,0.42)');
  grad.addColorStop(0.35, 'rgba(76,201,255,0.20)');
  grad.addColorStop(1, 'rgba(76,201,255,0)');
  rg.fillStyle = grad;
  rg.fillRect(0, 0, 64, 256);
  const ribbonTex = new THREE.CanvasTexture(rcv);
  ribbonTex.colorSpace = THREE.SRGBColorSpace;
  const ribbonMat = new THREE.MeshBasicMaterial({
    map: ribbonTex, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending,
    depthWrite: false, fog: false, side: THREE.DoubleSide,
  });
  const ribbonLen = 70;
  const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(laneWidth - 0.35, ribbonLen), ribbonMat);
  ribbon.rotation.x = -Math.PI / 2;
  ribbon.position.set(0, 0.045, 4 - ribbonLen / 2);
  group.add(ribbon);

  // --- 도로 밖 어두운 지면
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(600, 600),
    new THREE.MeshStandardMaterial({ color: 0x06090e, roughness: 1, metalness: 0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.02, -120);
  group.add(ground);

  // --- 옅은 그리드 (기술적 느낌)
  const grid = new THREE.GridHelper(500, 100, 0x1a2c40, 0x0d1724);
  grid.position.set(0, -0.01, -150);
  grid.material.transparent = true;
  grid.material.opacity = 0.35;
  grid.material.depthWrite = false;
  group.add(grid);

  scene.add(group);

  let ribbonPhase = 0;
  return {
    group,
    road,
    /** @param dt 초 @param speed m/s */
    update(dt, speed = 10) {
      tex.offset.y += (speed * dt) / cycle;
      if (tex.offset.y > 1) tex.offset.y -= 1;
      ribbonPhase += dt;
      ribbonMat.opacity = 0.78 + Math.sin(ribbonPhase * 2.1) * 0.12;
    },
  };
}
