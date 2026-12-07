/**
 * Night Express 라운지 객차 5대 독립 모듈 빌더 (Three.js r180).
 *
 * Blender 모듈(train/tools/blender/modules/*.py)과 1:1 치수·노드명·피벗·재질 구조를 유지한다.
 * 향후 Batch 2 고품질 에셋 제작 시 개별 모듈 슬롯만 GLB 로더로 교체할 수 있다.
 *   1. kit_window_frame      : buildWindowFrameModules
 *   2. kit_wall_panel        : buildWallPanelModules
 *   3. kit_ceiling_molding   : buildCeilingMoldingModule
 *   4. prop_velvet_sofa      : buildVelvetSeatingModule
 *   5. prop_brass_chandelier : buildBrassChandelierModules / buildBrassSconceModules
 */
import * as THREE from '../../../../hd2d/vendor/three/three.module.min.js';

export function archY(z, width, wallH, apexH) {
  const half = width * 0.5;
  const rise = apexH - wallH;
  if (rise <= 1e-6) return wallH;
  const r = (half * half + rise * rise) / (2 * rise);
  const cy = apexH - r;
  return cy + Math.sqrt(Math.max(0, r * r - z * z));
}

export function tagBlockout(obj, name, moduleSlot = null) {
  obj.name = name;
  obj.userData.final = false;
  if (moduleSlot) obj.userData.module_slot = moduleSlot;
  return obj;
}

export function addBox(parent, mat, cx, cy, cz, sx, sy, sz, cast = true, recv = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
  mesh.position.set(cx, cy, cz);
  mesh.castShadow = cast;
  mesh.receiveShadow = recv;
  parent.add(mesh);
  return mesh;
}

export function addCyl(parent, mat, cx, cy, cz, r, h, segs = 16, axis = 'Y', cast = true, recv = true) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, segs), mat);
  mesh.position.set(cx, cy, cz);
  if (axis === 'X') mesh.rotation.z = Math.PI * 0.5;
  if (axis === 'Z') mesh.rotation.x = Math.PI * 0.5;
  mesh.castShadow = cast;
  mesh.receiveShadow = recv;
  parent.add(mesh);
  return mesh;
}

/** 1) 창틀·창유리 모듈 (kit_window_frame) */
export function buildWindowFrameModules(spec, mats) {
  const inter = spec.interior;
  const halfW = inter.width * 0.5;
  const winW = inter.window.width;
  const winH = inter.window.height;
  const sillY = inter.window.sillY;
  const ft = 0.06;
  const fd = 0.14;
  const nodes = [];

  inter.windowBaysX.forEach((bx, i) => {
    const idx = i + 1;
    const frame = tagBlockout(new THREE.Group(), `window_frame_${idx}`, 'kit_window_frame');
    frame.position.set(bx, sillY, -halfW);
    addBox(frame, mats.mat_brass, 0, ft * 0.5, -0.04, winW, ft, fd);
    addBox(frame, mats.mat_brass, 0, winH - ft * 0.5, -0.04, winW, ft, fd);
    addBox(frame, mats.mat_brass, -winW * 0.5 + ft * 0.5, winH * 0.5, -0.04, ft, winH, fd);
    addBox(frame, mats.mat_brass, +winW * 0.5 - ft * 0.5, winH * 0.5, -0.04, ft, winH, fd);
    nodes.push(frame);

    const glass = tagBlockout(new THREE.Group(), `window_glass_${idx}`, 'kit_window_frame');
    glass.position.set(bx, sillY, -halfW);
    addBox(glass, mats.mat_glass, 0, winH * 0.5, -0.08, winW - ft * 2, winH - ft * 2, 0.02, false, false);
    nodes.push(glass);
  });

  return nodes;
}

/** 2) 벽면 패널·절개벽·연결문 모듈 (kit_wall_panel) */
export function buildWallPanelModules(spec, mats, options = {}) {
  const inter = spec.interior;
  const L = inter.length;
  const W = inter.width;
  const halfL = L * 0.5;
  const halfW = W * 0.5;
  const wallH = inter.wallHeight;
  const apexH = inter.ceilingApex;
  const wt = inter.wallThickness;
  const wainH = inter.wainscotHeight ?? 0.9;
  const lowH = inter.nearwallLowHeight;
  const winW = inter.window.width;
  const winH = inter.window.height;
  const sillY = inter.window.sillY;
  const winTop = sillY + winH;
  const doorW = inter.door.width;
  const doorH = inter.door.height;
  const winSet = new Set(inter.windowBaysX);

  const nodes = [];

  // wall_far
  const wallFar = tagBlockout(new THREE.Group(), 'wall_far', 'kit_wall_panel');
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
      addBox(wallFar, mats.mat_wood_floor, bx, wainH * 0.5, zFar, 2.0, wainH, wt);
      addBox(wallFar, mats.mat_panel, bx, wainH + (wallH - wainH) * 0.5, zFar, 2.0, wallH - wainH, wt);
    }
  }
  nodes.push(wallFar);

  // nearwall_low (0.35m 상시)
  const zNear = halfW + wt * 0.5;
  const nearLow = tagBlockout(new THREE.Group(), 'nearwall_low', 'kit_wall_panel');
  addBox(nearLow, mats.mat_wood_floor, 0, lowH * 0.5, zNear, L, lowH, wt);
  nodes.push(nearLow);

  // nearwall_upper (절개 대상 — 가까운 쪽 코니스 포함)
  const nearUpper = tagBlockout(new THREE.Group(), 'nearwall_upper', 'kit_wall_panel');
  for (const bx of inter.bayCentersX) {
    if (winSet.has(bx)) {
      addBox(nearUpper, mats.mat_wood_floor, bx, lowH + (sillY - lowH) * 0.5, zNear, 2.0, sillY - lowH, wt);
      const topH = wallH - winTop;
      addBox(nearUpper, mats.mat_panel, bx, winTop + topH * 0.5, zNear, 2.0, topH, wt);
      const pw = (2.0 - winW) * 0.5;
      addBox(nearUpper, mats.mat_panel, bx - (winW * 0.5 + pw * 0.5), sillY + winH * 0.5, zNear, pw, winH, wt);
      addBox(nearUpper, mats.mat_panel, bx + (winW * 0.5 + pw * 0.5), sillY + winH * 0.5, zNear, pw, winH, wt);
    } else {
      addBox(nearUpper, mats.mat_wood_floor, bx, lowH + (wainH - lowH) * 0.5, zNear, 2.0, wainH - lowH, wt);
      addBox(nearUpper, mats.mat_panel, bx, wainH + (wallH - wainH) * 0.5, zNear, 2.0, wallH - wainH, wt);
    }
  }
  addBox(nearUpper, mats.mat_wood_floor, 0, wallH - 0.06, halfW + 0.055, L, 0.12, 0.12);
  nearUpper.visible = options.showNearwallUpper === true;
  nodes.push(nearUpper);

  // wall_end_W / E & door_W / E
  for (const [side, xWall, xSign] of [['W', -halfL - wt * 0.5, -1], ['E', halfL + wt * 0.5, 1]]) {
    const endWall = tagBlockout(new THREE.Group(), `wall_end_${side}`, 'kit_wall_panel');
    const sideW = (W - doorW) * 0.5;
    addBox(endWall, mats.mat_panel, xWall, wallH * 0.5, -(doorW * 0.5 + sideW * 0.5), wt, wallH, sideW);
    addBox(endWall, mats.mat_panel, xWall, wallH * 0.5, +(doorW * 0.5 + sideW * 0.5), wt, wallH, sideW);
    addBox(endWall, mats.mat_panel, xWall, doorH + (wallH - doorH) * 0.5, 0, wt, wallH - doorH, doorW);
    const segs = 12;
    for (let i = 0; i < segs; i++) {
      const z0 = -halfW + (W * (i + 0.5)) / segs;
      const yh = archY(z0, W, wallH, apexH) - wallH;
      if (yh > 0.01) addBox(endWall, mats.mat_panel, xWall, wallH + yh * 0.5, z0, wt, yh, W / segs + 0.02);
    }
    nodes.push(endWall);

    const door = tagBlockout(new THREE.Group(), `door_${side}`, 'kit_wall_panel');
    door.position.set(xSign * halfL, 0, 0);
    addBox(door, mats.mat_wood_floor, 0, doorH * 0.5, 0, 0.08, doorH, doorW - 0.08);
    addBox(door, mats.mat_brass, 0, doorH - 0.04, 0, 0.14, 0.08, doorW);
    addBox(door, mats.mat_brass, 0, doorH * 0.5, -doorW * 0.5 + 0.04, 0.14, doorH, 0.08);
    addBox(door, mats.mat_brass, 0, doorH * 0.5, +doorW * 0.5 - 0.04, 0.14, doorH, 0.08);
    nodes.push(door);
  }

  return { nodes, nearUpper };
}

/** 3) 아치형 천장 및 코니스 몰딩 모듈 (kit_ceiling_molding) */
export function buildCeilingMoldingModule(spec, mats) {
  const inter = spec.interior;
  const L = inter.length;
  const W = inter.width;
  const halfL = L * 0.5;
  const halfW = W * 0.5;
  const wallH = inter.wallHeight;
  const apexH = inter.ceilingApex;

  const ceiling = tagBlockout(new THREE.Group(), 'ceiling', 'kit_ceiling_molding');
  const archDivs = 18;
  const xDivs = 10;
  const positions = [];
  const indices = [];

  for (let ix = 0; ix <= xDivs; ix++) {
    const x = -halfL + (L * ix) / xDivs;
    for (let iz = 0; iz <= archDivs; iz++) {
      const z = -halfW + (W * iz) / archDivs;
      positions.push(x, archY(z, W, wallH, apexH), z);
    }
  }
  const stride = archDivs + 1;
  for (let ix = 0; ix < xDivs; ix++) {
    for (let iz = 0; iz < archDivs; iz++) {
      const a = ix * stride + iz;
      const b = (ix + 1) * stride + iz;
      const c = (ix + 1) * stride + iz + 1;
      const d = ix * stride + iz + 1;
      // 안쪽(-Y) 단면 법선 유지
      indices.push(a, b, c, a, c, d);
    }
  }

  const ceilGeo = new THREE.BufferGeometry();
  ceilGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  ceilGeo.setIndex(indices);
  ceilGeo.computeVertexNormals();

  const ceilMat = mats.mat_ceiling.clone();
  ceilMat.side = THREE.FrontSide;
  const ceilMesh = new THREE.Mesh(ceilGeo, ceilMat);
  ceilMesh.receiveShadow = true;
  ceiling.add(ceilMesh);

  // 먼 벽 상시 코니스 몰딩 (마호가니 + 황동 선)
  addBox(ceiling, mats.mat_wood_floor, 0, wallH - 0.06, -halfW + 0.06, L, 0.12, 0.12, false, true);
  addBox(ceiling, mats.mat_brass, 0, wallH - 0.13, -halfW + 0.05, L, 0.03, 0.06, false, false);
  return ceiling;
}

/** 4) 벨벳 소파·안락의자·오토만 모듈 (prop_velvet_sofa) */
export function buildVelvetSeatingModule(p, mats) {
  const [px, py, pz] = p.pos;
  const [sx, sy, sz] = p.size;
  const mainM = mats[p.material];
  const accM = mats[p.accent || 'mat_wood_floor'];
  const g = tagBlockout(new THREE.Group(), p.id, 'prop_velvet_sofa');
  g.position.set(px, py, pz);

  if (p.kind === 'sofa' || p.kind === 'armchair') {
    addBox(g, mainM, 0, 0.225, 0.08, sx, 0.45, sz - 0.16);
    addBox(g, mainM, 0, sy * 0.5, -sz * 0.5 + 0.14, sx, sy, 0.28);
    addBox(g, accM, -sx * 0.5 + 0.09, 0.34, 0, 0.18, 0.68, sz);
    addBox(g, accM, +sx * 0.5 - 0.09, 0.34, 0, 0.18, 0.68, sz);
  } else {
    // ottoman: 하단 황동 트림 + 상단 벨벳 쿠션 (높이 0.45m)
    addBox(g, accM, 0, 0.05, 0, sx * 0.94, 0.10, sz * 0.94);
    addBox(g, mainM, 0, 0.10 + (sy - 0.10) * 0.5, 0, sx, sy - 0.10, sz);
  }
  return g;
}

/** 5) 황동 샹들리에·바 펜던트·벽등 모듈 (prop_brass_chandelier) */
export function buildBrassChandelierModules(spec, mats) {
  const inter = spec.interior;
  const W = inter.width;
  const wallH = inter.wallHeight;
  const apexH = inter.ceilingApex;
  const nodes = [];

  for (const lt of spec.ceilingLights) {
    const g = tagBlockout(new THREE.Group(), lt.id, 'prop_brass_chandelier');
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
    nodes.push(g);
  }
  return nodes;
}

export function buildBrassSconceModules(spec, mats) {
  const nodes = [];
  for (const sc of spec.wallAttachments.sconces) {
    const g = tagBlockout(new THREE.Group(), sc.id, 'prop_brass_chandelier');
    g.position.set(sc.x, sc.y, sc.z);
    addBox(g, mats.mat_brass, 0, -0.04, -0.04, 0.08, 0.22, 0.06, false, false);
    addBox(g, mats.mat_emissive_warm, 0, 0.04, 0.03, 0.12, 0.18, 0.10, false, false);
    nodes.push(g);
  }
  return nodes;
}
