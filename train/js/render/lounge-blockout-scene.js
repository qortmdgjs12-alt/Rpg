/**
 * Night Express Phase 1 (WI-P1-05) 라운지 객차 블록아웃 & 외형 X/Y 비교 Three.js r180 프리뷰 빌더.
 *
 * - 단일 사양 JSON(train/tools/blender/lounge_blockout_spec.json)을 소비하여
 *   Blender 제작 스크립트(build_lounge_blockout.py)와 1:1 치수·노드명·재질 구조를 유지한다.
 * - 모든 블록아웃 노드는 userData.final = false를 표기한다 (최종 그래픽 증거 아님).
 */
import * as THREE from '../../../hd2d/vendor/three/three.module.min.js';

export function archY(z, width, wallH, apexH) {
  const half = width * 0.5;
  const rise = apexH - wallH;
  if (rise <= 1e-6) return wallH;
  const r = (half * half + rise * rise) / (2 * rise);
  const cy = apexH - r;
  return cy + Math.sqrt(Math.max(0, r * r - z * z));
}

function makeMaterials(spec) {
  const mats = {};
  for (const [name, cfg] of Object.entries(spec.materials)) {
    const isGlass = (cfg.opacity ?? 1) < 1;
    const mat = new THREE.MeshStandardMaterial({
      name,
      color: new THREE.Color(cfg.color),
      roughness: cfg.roughness ?? 0.7,
      metalness: cfg.metalness ?? 0.0,
      transparent: isGlass,
      opacity: cfg.opacity ?? 1.0,
      depthWrite: !isGlass,
      side: isGlass ? THREE.DoubleSide : THREE.FrontSide,
    });
    if (cfg.emissive) {
      mat.emissive = new THREE.Color(cfg.emissive);
      mat.emissiveIntensity = cfg.emissiveIntensity ?? 2.0;
    }
    mats[name] = mat;
  }
  return mats;
}

function tagBlockout(obj, name) {
  obj.name = name;
  obj.userData.final = false;
  return obj;
}

function addBox(parent, mat, cx, cy, cz, sx, sy, sz, cast = true, recv = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
  mesh.position.set(cx, cy, cz);
  mesh.castShadow = cast;
  mesh.receiveShadow = recv;
  parent.add(mesh);
  return mesh;
}

function addCyl(parent, mat, cx, cy, cz, r, h, segs = 16, axis = 'Y', cast = true, recv = true) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, segs), mat);
  mesh.position.set(cx, cy, cz);
  if (axis === 'X') mesh.rotation.z = Math.PI * 0.5;
  if (axis === 'Z') mesh.rotation.x = Math.PI * 0.5;
  mesh.castShadow = cast;
  mesh.receiveShadow = recv;
  parent.add(mesh);
  return mesh;
}

/**
 * 라운지 객차 내부 블록아웃 + 창밖 설원 배경 + 조명 구성.
 */
export function buildLoungeBlockoutScene(spec, options = {}) {
  const root = tagBlockout(new THREE.Group(), 'lounge_blockout_root');
  const mats = makeMaterials(spec);
  const inter = spec.interior;
  const L = inter.length;
  const W = inter.width;
  const halfL = L * 0.5;
  const halfW = W * 0.5;
  const wallH = inter.wallHeight;
  const apexH = inter.ceilingApex;
  const wt = inter.wallThickness;
  const winW = inter.window.width;
  const winH = inter.window.height;
  const sillY = inter.window.sillY;
  const winTop = sillY + winH;
  const doorW = inter.door.width;
  const doorH = inter.door.height;
  const winSet = new Set(inter.windowBaysX);

  // 1) 바닥 & 카펫 러너
  const floorGeo = new THREE.PlaneGeometry(L, W, 20, 6);
  floorGeo.rotateX(-Math.PI * 0.5);
  const floor = tagBlockout(new THREE.Mesh(floorGeo, mats.mat_wood_floor), 'floor');
  floor.receiveShadow = true;
  root.add(floor);

  const cr = inter.carpetRunner;
  const carpet = tagBlockout(new THREE.Group(), 'carpet_runner');
  addBox(carpet, mats.mat_carpet_runner, (cr.xMin + cr.xMax) * 0.5, cr.thickness * 0.5, 0, cr.xMax - cr.xMin, cr.thickness, cr.width, false, true);
  // 황동 러너 테두리 선
  for (const s of [-1, 1]) {
    addBox(carpet, mats.mat_brass, (cr.xMin + cr.xMax) * 0.5, cr.thickness + 0.002, s * (cr.width * 0.5 - 0.04), cr.xMax - cr.xMin, 0.004, 0.04, false, true);
  }
  root.add(carpet);

  // 2) 먼 벽 (wall_far, 창 6개 컷아웃)
  const wallFar = tagBlockout(new THREE.Group(), 'wall_far');
  const zFar = -halfW - wt * 0.5;
  for (const bx of inter.bayCentersX) {
    if (winSet.has(bx)) {
      addBox(wallFar, mats.mat_wood_floor, bx, sillY * 0.5, zFar, 2.0, sillY, wt);
      const topH = wallH - winTop;
      addBox(wallFar, mats.mat_panel, bx, winTop + topH * 0.5, zFar, 2.0, topH, wt);
      const pw = (2.0 - winW) * 0.5;
      addBox(wallFar, mats.mat_panel, bx - (winW * 0.5 + pw * 0.5), sillY + winH * 0.5, zFar, pw, winH, wt);
      addBox(wallFar, mats.mat_panel, bx + (winW * 0.5 + pw * 0.5), sillY + winH * 0.5, zFar, pw, winH, wt);
    } else {
      // 하단 징두리 마호가니(0.9m) + 상단 짙은 녹청 다마스크 패널
      addBox(wallFar, mats.mat_wood_floor, bx, 0.45, zFar, 2.0, 0.9, wt);
      addBox(wallFar, mats.mat_panel, bx, 0.9 + (wallH - 0.9) * 0.5, zFar, 2.0, wallH - 0.9, wt);
    }
  }
  root.add(wallFar);

  // 창틀 6개 & 창유리 6개
  inter.windowBaysX.forEach((bx, i) => {
    const idx = i + 1;
    const frame = tagBlockout(new THREE.Group(), `window_frame_${idx}`);
    frame.position.set(bx, sillY, -halfW);
    const ft = 0.06;
    const fd = 0.14;
    addBox(frame, mats.mat_brass, 0, ft * 0.5, -0.04, winW, ft, fd);
    addBox(frame, mats.mat_brass, 0, winH - ft * 0.5, -0.04, winW, ft, fd);
    addBox(frame, mats.mat_brass, -winW * 0.5 + ft * 0.5, winH * 0.5, -0.04, ft, winH, fd);
    addBox(frame, mats.mat_brass, +winW * 0.5 - ft * 0.5, winH * 0.5, -0.04, ft, winH, fd);
    root.add(frame);

    const glass = tagBlockout(new THREE.Group(), `window_glass_${idx}`);
    glass.position.set(bx, sillY, -halfW);
    addBox(glass, mats.mat_glass, 0, winH * 0.5, -0.08, winW - ft * 2, winH - ft * 2, 0.02, false, false);
    root.add(glass);
  });

  // 3) 가까운 벽 절개 구조 (nearwall_low 상시 + nearwall_upper 절개 대상)
  const zNear = halfW + wt * 0.5;
  const lowH = inter.nearwallLowHeight;
  const nearLow = tagBlockout(new THREE.Group(), 'nearwall_low');
  addBox(nearLow, mats.mat_wood_floor, 0, lowH * 0.5, zNear, L, lowH, wt);
  root.add(nearLow);

  const nearUpper = tagBlockout(new THREE.Group(), 'nearwall_upper');
  for (const bx of inter.bayCentersX) {
    if (winSet.has(bx)) {
      addBox(nearUpper, mats.mat_panel, bx, lowH + (sillY - lowH) * 0.5, zNear, 2.0, sillY - lowH, wt);
      const topH = wallH - winTop;
      addBox(nearUpper, mats.mat_panel, bx, winTop + topH * 0.5, zNear, 2.0, topH, wt);
      const pw = (2.0 - winW) * 0.5;
      addBox(nearUpper, mats.mat_panel, bx - (winW * 0.5 + pw * 0.5), sillY + winH * 0.5, zNear, pw, winH, wt);
      addBox(nearUpper, mats.mat_panel, bx + (winW * 0.5 + pw * 0.5), sillY + winH * 0.5, zNear, pw, winH, wt);
    } else {
      addBox(nearUpper, mats.mat_panel, bx, lowH + (wallH - lowH) * 0.5, zNear, 2.0, wallH - lowH, wt);
    }
  }
  nearUpper.visible = options.showNearwallUpper === true;
  root.add(nearUpper);

  // 4) 양 끝 벽(wall_end_W, wall_end_E) & 연결문(door_W, door_E)
  for (const [side, xWall, xSign] of [['W', -halfL - wt * 0.5, -1], ['E', halfL + wt * 0.5, 1]]) {
    const endWall = tagBlockout(new THREE.Group(), `wall_end_${side}`);
    const sideW = (W - doorW) * 0.5;
    addBox(endWall, mats.mat_panel, xWall, wallH * 0.5, -(doorW * 0.5 + sideW * 0.5), wt, wallH, sideW);
    addBox(endWall, mats.mat_panel, xWall, wallH * 0.5, +(doorW * 0.5 + sideW * 0.5), wt, wallH, sideW);
    addBox(endWall, mats.mat_panel, xWall, doorH + (wallH - doorH) * 0.5, 0, wt, wallH - doorH, doorW);
    const segs = 12;
    for (let i = 0; i < segs; i++) {
      const z0 = -halfW + W * (i + 0.5) / segs;
      const yh = archY(z0, W, wallH, apexH) - wallH;
      if (yh > 0.01) addBox(endWall, mats.mat_panel, xWall, wallH + yh * 0.5, z0, wt, yh, W / segs + 0.02);
    }
    root.add(endWall);

    const door = tagBlockout(new THREE.Group(), `door_${side}`);
    door.position.set(xSign * halfL, 0, 0);
    addBox(door, mats.mat_wood_floor, 0, doorH * 0.5, 0, 0.08, doorH, doorW - 0.08);
    addBox(door, mats.mat_brass, 0, doorH - 0.04, 0, 0.14, 0.08, doorW);
    addBox(door, mats.mat_brass, 0, doorH * 0.5, -doorW * 0.5 + 0.04, 0.14, doorH, 0.08);
    addBox(door, mats.mat_brass, 0, doorH * 0.5, +doorW * 0.5 - 0.04, 0.14, doorH, 0.08);
    root.add(door);
  }

  // 5) 아치형 천장 (ceiling) — 카메라가 위쪽에서 볼 때 방해되지 않게 BackSide/내부면 + 베이 립
  const ceiling = tagBlockout(new THREE.Group(), 'ceiling');
  const archDivs = 18;
  const positions = [];
  const indices = [];
  for (let ix = 0; ix <= 10; ix++) {
    const x = -halfL + (L * ix) / 10;
    for (let iz = 0; iz <= archDivs; iz++) {
      const z = -halfW + (W * iz) / archDivs;
      positions.push(x, archY(z, W, wallH, apexH), z);
    }
  }
  const stride = archDivs + 1;
  for (let ix = 0; ix < 10; ix++) {
    for (let iz = 0; iz < archDivs; iz++) {
      const a = ix * stride + iz;
      const b = (ix + 1) * stride + iz;
      const c = (ix + 1) * stride + iz + 1;
      const d = ix * stride + iz + 1;
      indices.push(a, b, c, a, c, d);
    }
  }
  const ceilGeo = new THREE.BufferGeometry();
  ceilGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  ceilGeo.setIndex(indices);
  ceilGeo.computeVertexNormals();
  const ceilMat = mats.mat_ceiling.clone();
  ceilMat.side = THREE.FrontSide; // 안쪽(-Y)에서만 보이므로 위쪽 카메라 시야를 가리지 않음
  const ceilMesh = new THREE.Mesh(ceilGeo, ceilMat);
  ceilMesh.receiveShadow = true;
  ceiling.add(ceilMesh);

  // 코니스 몰딩(먼 벽 z=-halfW만 상시 표시, 가까운 쪽은 nearwall_upper에 귀속)
  addBox(ceiling, mats.mat_wood_floor, 0, wallH - 0.06, -halfW + 0.06, L, 0.12, 0.12, false, true);
  addBox(ceiling, mats.mat_brass, 0, wallH - 0.13, -halfW + 0.05, L, 0.03, 0.06, false, false);
  root.add(ceiling);

  // 6) §3 가구·소품 프록시
  for (const p of spec.props) {
    const [px, py, pz] = p.pos;
    const g = tagBlockout(new THREE.Group(), p.id);
    g.position.set(px, py, pz);
    const mainM = mats[p.material];
    const accM = mats[p.accent || p.material];

    if (p.kind === 'cylinder') {
      addCyl(g, accM, 0, p.height * 0.42, 0, p.diameter * 0.18, p.height * 0.84, 12);
      addCyl(g, mainM, 0, p.height - 0.06, 0, p.diameter * 0.5, 0.12, 16);
    } else if (p.kind === 'round_table') {
      const r = p.diameter * 0.5;
      addCyl(g, mainM, 0, p.height - 0.04, 0, r, 0.08, 18);
      addCyl(g, mats.mat_brass, 0, (p.height - 0.08) * 0.5, 0, 0.06, p.height - 0.08, 10);
      addCyl(g, mats.mat_brass, 0, 0.03, 0, r * 0.5, 0.06, 14);
      addCyl(g, accM, 0, p.height + 0.14, 0, 0.10, 0.26, 12, 'Y', false, false);
    } else if (p.kind === 'sofa') {
      const [sx, sy, sz] = p.size;
      addBox(g, mainM, 0, 0.225, 0.08, sx, 0.45, sz - 0.16);
      addBox(g, mainM, 0, sy * 0.5, -sz * 0.5 + 0.14, sx, sy, 0.28);
      addBox(g, accM, -sx * 0.5 + 0.09, 0.34, 0, 0.18, 0.68, sz);
      addBox(g, accM, +sx * 0.5 - 0.09, 0.34, 0, 0.18, 0.68, sz);
    } else if (p.kind === 'piano') {
      const [sx, sy, sz] = p.size;
      addBox(g, mainM, 0, sy * 0.5, -0.08, sx, sy, sz - 0.16);
      addBox(g, accM, 0, 0.72, sz * 0.5 - 0.12, sx - 0.04, 0.12, 0.24);
    } else if (p.kind === 'plant') {
      const r = p.diameter * 0.5;
      addCyl(g, accM, 0, p.height * 0.28, 0, r * 0.65, p.height * 0.56, 12);
      addCyl(g, mainM, 0, p.height * 0.72, 0, r, p.height * 0.48, 12);
    } else if (p.kind === 'floorlamp') {
      const r = p.diameter * 0.5;
      addCyl(g, mainM, 0, 0.03, 0, r * 0.8, 0.06, 12);
      addCyl(g, mainM, 0, p.height * 0.45, 0, 0.028, p.height * 0.9, 8);
      addCyl(g, accM, 0, p.height - 0.16, 0, r, 0.32, 12, 'Y', false, false);
    } else {
      const [sx, sy, sz] = p.size;
      addBox(g, mainM, 0, sy * 0.5, 0, sx, sy, sz);
      if (p.id === 'prop_barcounter') {
        addBox(g, accM, 0, sy + 0.02, 0, sx + 0.04, 0.04, sz + 0.04);
        addBox(g, accM, 0, 0.15, sz * 0.5 + 0.05, sx - 0.2, 0.04, 0.04);
      }
    }
    root.add(g);
  }

  // 7) 벽 부착물: 커튼 ×6, 벽등 ×4, 벽시계 ×1
  for (const c of spec.wallAttachments.curtains) {
    const g = tagBlockout(new THREE.Group(), c.id);
    g.position.set(c.x, c.yMin, c.z);
    const ch = c.yMax - c.yMin;
    for (const s of [-1, 1]) {
      addBox(g, mats.mat_velvet, s * (c.windowWidth * 0.5 + 0.11), ch * 0.5, 0, 0.22, ch, 0.10);
    }
    addBox(g, mats.mat_brass, 0, ch + 0.04, 0, c.windowWidth + 0.48, 0.07, 0.10);
    root.add(g);
  }

  for (const sc of spec.wallAttachments.sconces) {
    const g = tagBlockout(new THREE.Group(), sc.id);
    g.position.set(sc.x, sc.y, sc.z);
    addBox(g, mats.mat_brass, 0, -0.04, -0.04, 0.08, 0.22, 0.06, false, false);
    addBox(g, mats.mat_emissive_warm, 0, 0.04, 0.03, 0.12, 0.18, 0.10, false, false);
    root.add(g);
  }

  const clk = spec.wallAttachments.clock;
  const gClk = tagBlockout(new THREE.Group(), clk.id);
  gClk.position.set(clk.x, clk.y, clk.z);
  addCyl(gClk, mats.mat_brass, 0, 0, 0, clk.diameter * 0.5, clk.depth, 16, 'Z', false, false);
  root.add(gClk);

  // 8) 천장 조명: 메인 샹들리에 1, 보조 2, 바 펜던트 3
  for (const lt of spec.ceilingLights) {
    const g = tagBlockout(new THREE.Group(), lt.id);
    g.position.set(lt.x, lt.bottomY, lt.z);
    const ceilY = archY(lt.z, W, wallH, apexH);
    const r = lt.diameter * 0.5;
    if (lt.kind === 'chandelier') {
      const ringH = 0.26;
      const chainH = Math.max(0.05, ceilY - (lt.bottomY + ringH));
      addCyl(g, mats.mat_brass, 0, ringH + chainH * 0.5, 0, 0.03, chainH, 8, 'Y', false, false);
      const torus = new THREE.Mesh(new THREE.TorusGeometry(r * 0.85, 0.045, 8, 20), mats.mat_brass);
      torus.rotation.x = Math.PI * 0.5;
      torus.position.y = ringH * 0.5;
      g.add(torus);
      const count = lt.bulbs || 6;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        addCyl(g, mats.mat_emissive_warm, Math.cos(a) * r * 0.85, ringH * 0.72, Math.sin(a) * r * 0.85, 0.04, 0.14, 8, 'Y', false, false);
      }
    } else {
      const shadeH = 0.22;
      const cordH = Math.max(0.05, ceilY - (lt.bottomY + shadeH));
      addCyl(g, mats.mat_brass, 0, shadeH + cordH * 0.5, 0, 0.015, cordH, 8, 'Y', false, false);
      addCyl(g, mats.mat_emissive_warm, 0, shadeH * 0.5, 0, r, shadeH, 12, 'Y', false, false);
    }
    root.add(g);
  }

  // 9) 레퍼런스 캐릭터(1.7m) & 1m 눈금자 & NPC 프록시
  const heroCfg = spec.references.hero;
  const heroPos = options.heroPos || heroCfg.pos;
  const heroRef = tagBlockout(new THREE.Group(), heroCfg.id);
  heroRef.position.set(heroPos[0], heroPos[1], heroPos[2]);
  addCyl(heroRef, mats.mat_ref_hero, 0, heroCfg.height * 0.5, 0, heroCfg.diameter * 0.5, heroCfg.height, 16, 'Y', true, false);
  // 머리/정면(+Z) 방향 표시
  addBox(heroRef, mats.mat_emissive_warm, 0, heroCfg.height - 0.25, heroCfg.diameter * 0.48, 0.22, 0.10, 0.08, false, false);
  heroRef.visible = options.showHero !== false;
  root.add(heroRef);

  const rul = spec.references.ruler;
  const ruler = tagBlockout(new THREE.Group(), rul.id);
  addBox(ruler, mats.mat_ref_ruler, 0, 0.015, rul.z, rul.xMax - rul.xMin, 0.03, 0.05, false, false);
  for (let x = rul.xMin; x <= rul.xMax + 1e-4; x += rul.step) {
    const h = Math.abs(x % 2) < 1e-4 ? 0.14 : 0.08;
    addBox(ruler, mats.mat_ref_ruler, x, h * 0.5, rul.z, 0.04, h, 0.08, false, false);
  }
  root.add(ruler);

  for (const npc of spec.references.npcs) {
    const ng = tagBlockout(new THREE.Group(), npc.id);
    ng.position.set(npc.pos[0], npc.pos[1], npc.pos[2]);
    addCyl(ng, mats.mat_ceiling, 0, npc.height * 0.5, 0, npc.diameter * 0.5, npc.height, 12, 'Y', true, false);
    root.add(ng);
  }

  // 10) 창밖 차가운 청록 설원 배경판 (임시 블록아웃 대비 확인용)
  const snowGroup = tagBlockout(new THREE.Group(), 'exterior_snow_backdrop');
  const snowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(70, 26),
    new THREE.MeshStandardMaterial({ color: 0x486985, roughness: 0.95 })
  );
  snowPlane.rotation.x = -Math.PI * 0.5;
  snowPlane.position.set(0, -0.8, -14);
  snowGroup.add(snowPlane);

  const skyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 28),
    new THREE.MeshBasicMaterial({ color: 0x162b3d })
  );
  skyPlane.position.set(0, 8.5, -24);
  snowGroup.add(skyPlane);

  const treeMat = new THREE.MeshStandardMaterial({ color: 0x102533, roughness: 0.9 });
  const coneGeo = new THREE.ConeGeometry(1.1, 4.6, 7);
  for (let i = -14; i <= 14; i += 2.3) {
    const t = new THREE.Mesh(coneGeo, treeMat);
    t.position.set(i * 1.4, 1.5, -7.5 - Math.abs(Math.sin(i * 1.7)) * 6.0);
    snowGroup.add(t);
  }
  root.add(snowGroup);

  return { root, heroRef, nearUpper };
}

/**
 * 외형 X안 vs Y안 실루엣 비교 프록시 씬 빌더.
 */
export function buildExteriorComparisonScene(spec) {
  const root = tagBlockout(new THREE.Group(), 'exterior_xy_comparison');
  const mats = makeMaterials(spec);

  const offsets = { X: -4.2, Y: 4.2 };
  for (const key of ['X', 'Y']) {
    const ext = spec.exteriors[key];
    const g = tagBlockout(new THREE.Group(), ext.id);
    g.position.set(0, 0, offsets[key]);

    const bodyWallTop = ext.height - ext.roofRise;
    const bodyH = bodyWallTop - ext.floorY;
    addBox(g, mats.mat_panel, 0, ext.floorY + bodyH * 0.5, 0, ext.bodyLength + ext.bulkheadEach * 2, bodyH, ext.width);

    const vestX = ext.bodyLength * 0.5 + ext.bulkheadEach + ext.vestibuleEach * 0.5;
    for (const s of [-1, 1]) {
      addBox(g, mats.mat_prop_atlas, s * vestX, ext.floorY + (bodyH - 0.15) * 0.5, 0, ext.vestibuleEach, bodyH - 0.15, ext.width * 0.78);
    }

    const rSegs = 12;
    for (let i = 0; i < rSegs; i++) {
      const z0 = -ext.width * 0.5 + (ext.width * (i + 0.5)) / rSegs;
      const yh = archY(z0, ext.width, bodyWallTop, ext.height) - bodyWallTop;
      if (yh > 0.01) {
        addBox(g, mats.mat_prop_atlas, 0, bodyWallTop + yh * 0.5, z0, ext.length, yh, ext.width / rSegs + 0.02);
      }
    }

    for (const bx of ext.windowBaysX) {
      for (const s of [-1, 1]) {
        addBox(g, mats.mat_emissive_warm, bx, ext.floorY + ext.windowSillRelY + ext.windowHeight * 0.5, s * (ext.width * 0.5 + 0.02), ext.windowWidth, ext.windowHeight, 0.04, false, false);
      }
    }

    addBox(g, mats.mat_prop_atlas, 0, ext.floorY - 0.25, 0, ext.length - 1.0, 0.5, ext.width * 0.72);
    const wr = ext.wheelDia * 0.5;
    for (const bx of ext.bogieX) {
      for (const dx of [-1.1, 1.1]) {
        for (const sz of [-0.85, 0.85]) {
          addCyl(g, mats.mat_brass, bx + dx, wr, sz, wr, 0.16, 16, 'Z');
        }
      }
    }
    root.add(g);
  }

  // 레일 지면
  const railGround = new THREE.Mesh(
    new THREE.PlaneGeometry(50, 26),
    new THREE.MeshStandardMaterial({ color: 0x3b5369, roughness: 0.95 })
  );
  railGround.rotation.x = -Math.PI * 0.5;
  railGround.receiveShadow = true;
  root.add(railGround);

  return root;
}
