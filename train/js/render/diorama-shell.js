/**
 * Night Express — 스토리 객차 옆 단면 디오라마 쉘 · 외형 · 이웃 객차 · P1 검사 (Antigravity 소유).
 *
 * 사양 근거 (WP-4 §0, §1-1/2/3/7):
 * - 가까운 벽(nearwall_low, nearwall_upper 등 nearwall_*)을 항상 숨김(콜리전·내비 불변).
 * - 절단면에서 바닥 두께 · 끝벽 두께 · 매끄러운 곡면 지붕 가장자리(눈 쌓인 두께)가 또렷하게 읽히는 단면 프레임.
 * - 외형 색: 차체 짙은 녹색 #1f3a2e, 황동 트림 #b8893a, 지붕 눈 덮개, 하부 대차·바퀴 어두운 철.
 * - car_exterior_X_BLOCKOUT.glb 기반 하부 대차 + 좌/우 이웃 객차 각 1칸(같은 외형·다른 장식, 연결부·통로 문).
 * - 파괴 가능한 지붕 패널 별도 노드 `roof_panel` (가시성 on/off 지원, 컷신 s3 전제).
 * - P1 검사: 라운지 내부(4.9 m) ≤ 외형 폭(5.4 m), 투영 화면 초과 면적 0 증명.
 * - 정적 블록아웃 메시 재질별 병합으로 mid 드로콜 ≤ 80 달성.
 */
import * as THREE from '../../../hd2d/vendor/three/three.module.min.js';
import { GLTFLoader } from '../../../hd2d/vendor/three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from '../../../hd2d/vendor/three/addons/utils/BufferGeometryUtils.js';
import { applyVelvetSheenToScene } from '../../shaders/velvet-sheen.js';
import { createFrostedWindowMaterial } from '../../shaders/frosted-glass.js';
import { DIORAMA_TRACK_GAUGE_HALF_Z } from './diorama-env.js';
import { archY } from './modules/lounge-kit-modules.js';

export const EXTERIOR_X_URL = new URL('../../../assets/train/cars/car_exterior_X_BLOCKOUT.glb', import.meta.url).href;

export const DIORAMA_SHELL_PALETTE = Object.freeze({
  carGreen: 0x1f3a2e,
  carGreenDark: 0x172d23,
  brassTrim: 0xb8893a,
  snowRoof: 0xc2d9ec,
  darkIron: 0x222931,
  steelWheel: 0x526170,
  cutawayCore: 0x241c17,
  cutawayWood: 0x5c3721,
  bellowsRubber: 0x181d22,
  neighborWindowWest: 0xffa74d,
  neighborWindowEast: 0xffcb82,
});

// ExteriorSpec X안 기준 치수 (내부 바닥 y=0 기준 좌표계)
export const EXTERIOR_X_BOUNDS = Object.freeze({
  length: 26.0,
  bodyLength: 20.0,
  bulkheadEach: 0.6,
  vestibuleEach: 2.4,
  width: 5.4,
  halfWidth: 2.7,
  floorYOffset: -1.0, // 외형 GLB 원점(레일 상면) → 내부 바닥(y=0) 보정
  wallTopY: 3.55,     // 4.55 - 1.0
  roofApexY: 4.20,    // 5.20 - 1.0
  roofPanelHalfX: 3.0,
  interiorLength: 20.0,
  interiorWidth: 4.9,
  interiorHalfWidth: 2.45,
});

const WINDOW_BAYS_X = Object.freeze([-7, -5, -1, 1, 5, 7]);

function normalizeNodeName(rawName) {
  return String(rawName || '').trim().replace(/\.\d{3}$/, '');
}

function normalizeForMerge(sourceGeo, matrixWorld = null) {
  const g = sourceGeo.index ? sourceGeo.toNonIndexed() : sourceGeo.clone();
  if (matrixWorld) g.applyMatrix4(matrixWorld);
  const count = g.attributes.position.count;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const attrName of Object.keys(g.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      g.deleteAttribute(attrName);
    }
  }
  return g;
}

function addBoxPart(list, cx, cy, cz, sx, sy, sz) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  g.translate(cx, cy, cz);
  list.push(normalizeForMerge(g));
  g.dispose();
}

function addCylPart(list, cx, cy, cz, rTop, rBot, h, segs = 12, rotAxis = null) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, segs);
  if (rotAxis === 'Z') g.rotateX(Math.PI * 0.5);
  else if (rotAxis === 'X') g.rotateZ(Math.PI * 0.5);
  g.translate(cx, cy, cz);
  list.push(normalizeForMerge(g));
  g.dispose();
}

/**
 * Z-Y 단면 곡선을 X 축 방향으로 매끄럽게 압출(Extrude)해 계단 현상 없는 아치 지붕·적설 쉘을 만든다.
 */
function addSmoothArchBand(list, xMin, xMax, zMin, zMax, yBotFn, yTopFn, segs = 14) {
  const len = xMax - xMin;
  if (len <= 1e-4 || zMax - zMin <= 1e-4) return;
  const shape = new THREE.Shape();
  // Shape 2D: (x_2d = z, y_2d = y), Extrude along +Z_local then rotateY(+PI/2) → X축 압출
  for (let i = 0; i <= segs; i++) {
    const z = zMin + (zMax - zMin) * (i / segs);
    const y = yTopFn(z);
    if (i === 0) shape.moveTo(z, y);
    else shape.lineTo(z, y);
  }
  for (let i = segs; i >= 0; i--) {
    const z = zMin + (zMax - zMin) * (i / segs);
    shape.lineTo(z, yBotFn(z));
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: len,
    bevelEnabled: false,
    curveSegments: 1,
    steps: 1,
  });
  // ExtrudeGeometry: x_local = z_world, y_local = y_world, z_local ∈ [0, len]
  // 변환: (x_local, y_local, z_local) → (xMin + z_local, y_local, x_local)
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const xl = pos.getX(i);
    const yl = pos.getY(i);
    const zl = pos.getZ(i);
    pos.setXYZ(i, xMin + zl, yl, xl);
  }
  // 좌우 반전 변환으로 인한 와인딩 보정(인덱스/삼각형 반전)
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  const p = nonIdx.attributes.position;
  for (let i = 0; i < p.count; i += 3) {
    const x1 = p.getX(i + 1), y1 = p.getY(i + 1), z1 = p.getZ(i + 1);
    p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2));
    p.setXYZ(i + 2, x1, y1, z1);
  }
  nonIdx.computeVertexNormals();
  list.push(normalizeForMerge(nonIdx));
  geo.dispose();
  if (nonIdx !== geo) nonIdx.dispose();
}

/**
 * 아치 창 상단 스팬드럴(부드러운 원호 모서리)을 생성한다.
 */
function addWindowArchHeader(woodParts, brassParts, bx, sillY, winW, winH, zFace) {
  const halfW = winW * 0.5;
  const topY = sillY + winH;
  const archR = halfW;
  const springY = topY - 0.24;
  const segs = 10;

  // 좌·우 상단 원호 코너 채움 (목재 스팬드럴)
  for (const side of [-1, 1]) {
    const shape = new THREE.Shape();
    const xOuter = side * halfW;
    shape.moveTo(xOuter, topY);
    shape.lineTo(0, topY);
    for (let i = 0; i <= segs; i++) {
      const a = Math.PI * 0.5 - side * (Math.PI * 0.5) * (i / segs);
      const px = Math.cos(a) * archR;
      const py = springY + Math.sin(a) * 0.24;
      shape.lineTo(px, py);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.055, bevelEnabled: false });
    geo.translate(bx, 0, zFace - 0.025);
    woodParts.push(normalizeForMerge(geo));
    geo.dispose();
  }

  // 원호 내부를 따라가는 황동 아치 테두리 + 하단 창턱 황동 몰딩
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const a0 = Math.PI * (1 - t0);
    const a1 = Math.PI * (1 - t1);
    const x0 = Math.cos(a0) * halfW;
    const y0 = springY + Math.sin(a0) * 0.24;
    const x1 = Math.cos(a1) * halfW;
    const y1 = springY + Math.sin(a1) * 0.24;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const segLen = Math.hypot(dx, dy) + 0.015;
    const g = new THREE.BoxGeometry(segLen, 0.032, 0.048);
    g.rotateZ(Math.atan2(dy, dx));
    g.translate(bx + (x0 + x1) * 0.5, (y0 + y1) * 0.5, zFace + 0.012);
    brassParts.push(normalizeForMerge(g));
    g.dispose();
  }
  addBoxPart(brassParts, bx, sillY + 0.012, zFace + 0.018, winW + 0.06, 0.036, 0.065);
}

function finalizeMerged(parts, material, name, { castShadow = false, receiveShadow = true } = {}) {
  if (!parts.length) return null;
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  const mesh = new THREE.Mesh(merged, material);
  mesh.name = name;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  mesh.userData.final = false;
  return mesh;
}

/**
 * 마호가니 바닥용 경량 절차적 널빤지 텍스처(256×256, ~0.25 MiB).
 */
function createMahoganyPlankTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#5a341e';
  g.fillRect(0, 0, 256, 256);

  const plankH = 32;
  for (let row = 0; row < 8; row++) {
    const y = row * plankH;
    const shade = (row % 3 === 0 ? 10 : row % 3 === 1 ? -6 : 3);
    g.fillStyle = `rgb(${94 + shade}, ${54 + Math.round(shade * 0.6)}, ${31 + Math.round(shade * 0.4)})`;
    g.fillRect(0, y + 1, 256, plankH - 2);
    // 미세 목재 결
    g.fillStyle = 'rgba(34, 16, 8, 0.22)';
    g.fillRect(0, y, 256, 2);
    const seamX = ((row * 97) % 210) + 22;
    g.fillRect(seamX, y, 2, plankH);
    g.fillStyle = 'rgba(255, 198, 130, 0.06)';
    g.fillRect(0, y + 3, 256, 4);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createShellMaterials() {
  return {
    carGreen: new THREE.MeshStandardMaterial({
      name: 'mat_diorama_car_green',
      color: DIORAMA_SHELL_PALETTE.carGreen,
      roughness: 0.44,
      metalness: 0.22,
      envMapIntensity: 1.55,
    }),
    carGreenDark: new THREE.MeshStandardMaterial({
      name: 'mat_diorama_car_green_dark',
      color: DIORAMA_SHELL_PALETTE.carGreenDark,
      roughness: 0.56,
      metalness: 0.24,
      envMapIntensity: 1.15,
    }),
    brass: new THREE.MeshStandardMaterial({
      name: 'mat_diorama_brass_trim',
      color: DIORAMA_SHELL_PALETTE.brassTrim,
      roughness: 0.28,
      metalness: 0.88,
      envMapIntensity: 1.55,
    }),
    snowRoof: new THREE.MeshStandardMaterial({
      name: 'mat_diorama_snow_roof',
      color: DIORAMA_SHELL_PALETTE.snowRoof,
      roughness: 0.84,
      metalness: 0.0,
      envMapIntensity: 0.72,
    }),
    darkIron: new THREE.MeshStandardMaterial({
      name: 'mat_diorama_dark_iron',
      color: DIORAMA_SHELL_PALETTE.darkIron,
      roughness: 0.48,
      metalness: 0.72,
      envMapIntensity: 1.15,
    }),
    steelWheel: new THREE.MeshStandardMaterial({
      name: 'mat_diorama_steel_wheel',
      color: DIORAMA_SHELL_PALETTE.steelWheel,
      roughness: 0.34,
      metalness: 0.86,
      envMapIntensity: 1.45,
    }),
    cutawayCore: new THREE.MeshStandardMaterial({
      name: 'mat_diorama_cutaway_core',
      color: DIORAMA_SHELL_PALETTE.cutawayCore,
      roughness: 0.86,
      metalness: 0.08,
      envMapIntensity: 0.28,
    }),
    cutawayWood: new THREE.MeshStandardMaterial({
      name: 'mat_diorama_cutaway_wood',
      color: DIORAMA_SHELL_PALETTE.cutawayWood,
      roughness: 0.58,
      metalness: 0.04,
      envMapIntensity: 0.35,
    }),
    bellows: new THREE.MeshStandardMaterial({
      name: 'mat_diorama_bellows',
      color: DIORAMA_SHELL_PALETTE.bellowsRubber,
      roughness: 0.88,
      metalness: 0.06,
      envMapIntensity: 0.42,
    }),
    windowWest: new THREE.MeshStandardMaterial({
      name: 'mat_diorama_neighbor_win_w',
      color: DIORAMA_SHELL_PALETTE.neighborWindowWest,
      emissive: new THREE.Color(DIORAMA_SHELL_PALETTE.neighborWindowWest),
      emissiveIntensity: 1.65,
      roughness: 0.30,
      metalness: 0.0,
    }),
    windowEast: new THREE.MeshStandardMaterial({
      name: 'mat_diorama_neighbor_win_e',
      color: DIORAMA_SHELL_PALETTE.neighborWindowEast,
      emissive: new THREE.Color(DIORAMA_SHELL_PALETTE.neighborWindowEast),
      emissiveIntensity: 1.45,
      roughness: 0.30,
      metalness: 0.0,
    }),
  };
}

function prepareBatchedInterior(lounge, frostedMat, brassMat, woodMat) {
  const interiorGroup = new THREE.Group();
  interiorGroup.name = 'ne_diorama_interior_batched';

  const hiddenNearNodes = [];
  const buckets = new Map();
  const frostedParts = [];
  const disposables = [];
  const plankTex = createMahoganyPlankTexture();
  disposables.push(plankTex);

  const floorBatchMat = new THREE.MeshStandardMaterial({
    name: 'mat_wood_floor_diorama',
    map: plankTex,
    color: 0xd4a482,
    roughness: 0.54,
    metalness: 0.04,
    envMapIntensity: 0.42,
  });
  disposables.push(floorBatchMat);

  lounge.scene.updateMatrixWorld(true);
  const velvetInfo = applyVelvetSheenToScene(lounge.scene);

  lounge.scene.traverse(obj => {
    const base = normalizeNodeName(obj.userData?.name ?? obj.name);
    if (base.startsWith('nearwall_')) {
      obj.visible = false;
      hiddenNearNodes.push(obj);
      return;
    }
    if (!obj.isMesh || !obj.geometry || !obj.visible) return;
    let ancestor = obj.parent;
    while (ancestor) {
      const ancName = normalizeNodeName(ancestor.userData?.name ?? ancestor.name);
      if (!ancestor.visible || ancName.startsWith('nearwall_') || ancName.startsWith('ref_')) return;
      ancestor = ancestor.parent;
    }
    if (base.startsWith('ref_')) return;

    if (base.startsWith('window_glass')) {
      frostedParts.push(normalizeForMerge(obj.geometry, obj.matrixWorld));
      return;
    }

    const origMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (!origMat) return;

    const useFloorMat = base === 'floor';
    const mat = useFloorMat ? floorBatchMat : origMat;

    if (!useFloorMat && mat.isMeshStandardMaterial && !mat.userData.__dioramaCalibrated) {
      if (/brass|metal/i.test(mat.name || '') || mat.metalness >= 0.7) {
        mat.envMapIntensity = Math.max(mat.envMapIntensity ?? 1.0, 1.50);
      } else if (/emissive_warm/i.test(mat.name || '')) {
        mat.emissiveIntensity = Math.max(mat.emissiveIntensity ?? 1.8, 2.5);
      } else if (/wood_floor|panel|carpet|velvet/i.test(mat.name || '')) {
        mat.envMapIntensity = 0.34;
      } else {
        mat.envMapIntensity = 0.42;
      }
      mat.userData.__dioramaCalibrated = true;
    }

    const key = mat.uuid + ':' + mat.side;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { mat, name: mat.name || 'mat', parts: [], castShadow: false };
      buckets.set(key, bucket);
    }
    bucket.parts.push(normalizeForMerge(obj.geometry, obj.matrixWorld));
    if (base !== 'floor' && base !== 'carpet_runner' && base !== 'ceiling') {
      bucket.castShadow = true;
    }
  });

  const prevLoungeVisible = lounge.scene.visible;
  lounge.scene.visible = false;

  for (const bucket of buckets.values()) {
    const merged = mergeGeometries(bucket.parts, false);
    for (const p of bucket.parts) p.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, bucket.mat);
    mesh.name = 'ne_interior_batch_' + bucket.name;
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = true;
    mesh.userData.final = false;
    interiorGroup.add(mesh);
    disposables.push(merged);
  }

  if (frostedParts.length) {
    const glassMesh = finalizeMerged(frostedParts, frostedMat, 'ne_interior_frosted_windows', {
      castShadow: false,
      receiveShadow: false,
    });
    if (glassMesh) {
      glassMesh.renderOrder = 3;
      interiorGroup.add(glassMesh);
      disposables.push(glassMesh.geometry);
    }
  }

  // 6개 먼 벽 아치 창 상단 곡면 스팬드럴 + 황동 아치 트림 (2 draw calls)
  const archWoodParts = [];
  const archBrassParts = [];
  for (const bx of WINDOW_BAYS_X) {
    addWindowArchHeader(archWoodParts, archBrassParts, bx, 1.0, 1.30, 1.10, -2.44);
  }
  const archWoodMesh = finalizeMerged(archWoodParts, woodMat, 'ne_window_arch_wood');
  const archBrassMesh = finalizeMerged(archBrassParts, brassMat, 'ne_window_arch_brass');
  if (archWoodMesh) { interiorGroup.add(archWoodMesh); disposables.push(archWoodMesh.geometry); }
  if (archBrassMesh) { interiorGroup.add(archBrassMesh); disposables.push(archBrassMesh.geometry); }

  return {
    group: interiorGroup,
    hiddenNearNodes,
    velvetPatchedCount: velvetInfo.count,
    dispose() {
      lounge.scene.visible = prevLoungeVisible;
      for (const n of hiddenNearNodes) n.visible = true;
      for (const d of disposables) d.dispose();
      interiorGroup.removeFromParent();
    },
  };
}

function outerRoofY(z) {
  return archY(z, EXTERIOR_X_BOUNDS.width, EXTERIOR_X_BOUNDS.wallTopY, EXTERIOR_X_BOUNDS.roofApexY);
}

function innerRoofY(z) {
  const cz = THREE.MathUtils.clamp(z, -2.45, 2.45);
  return Math.min(outerRoofY(z) - 0.18, archY(cz, 4.9, 3.20, 3.80));
}

function snowTopY(z) {
  const hw = EXTERIOR_X_BOUNDS.halfWidth;
  const thickness = 0.11 + 0.055 * (1.0 - Math.min(1, Math.abs(z) / hw));
  return outerRoofY(z) + thickness;
}

/**
 * 매끄러운 곡면 아치 지붕 + 적설 덮개 + 절단면 두께 캡을 생성한다.
 */
function addSmoothRoofSection(greenParts, snowParts, cutParts, brassParts, xMin, xMax, zMin, zMax, {
  segs = 10,
  includeCutFace = true,
  includeSnow = true,
  includeGutter = true,
} = {}) {
  const len = xMax - xMin;
  const cx = (xMin + xMax) * 0.5;

  addSmoothArchBand(greenParts, xMin, xMax, zMin, zMax, innerRoofY, outerRoofY, segs);
  if (includeSnow) {
    addSmoothArchBand(snowParts, xMin, xMax, zMin, zMax, z => outerRoofY(z) - 0.015, snowTopY, segs);
  }

  if (includeCutFace) {
    const outerAtCut = outerRoofY(zMax);
    const innerAtCut = innerRoofY(zMax);
    const cutH = Math.max(0.26, outerAtCut - innerAtCut);
    addBoxPart(cutParts, cx, innerAtCut + cutH * 0.5, zMax + 0.014, len, cutH, 0.036);
    addBoxPart(brassParts, cx, innerAtCut - 0.012, zMax + 0.018, len, 0.044, 0.048);
    if (includeSnow) {
      const snowLipH = snowTopY(zMax) - outerAtCut + 0.02;
      addBoxPart(snowParts, cx, outerAtCut + snowLipH * 0.5 - 0.01, zMax + 0.02, len, snowLipH, 0.06);
    }
  }

  if (includeGutter) {
    addBoxPart(brassParts, cx, EXTERIOR_X_BOUNDS.wallTopY + 0.02, -EXTERIOR_X_BOUNDS.halfWidth + 0.025, len, 0.06, 0.05);
  }
}

function buildHeroCutawayShell(mats) {
  const group = new THREE.Group();
  group.name = 'ne_diorama_hero_cutaway_shell';

  const greenParts = [];
  const greenDarkParts = [];
  const brassParts = [];
  const snowParts = [];
  const cutCoreParts = [];
  const cutWoodParts = [];
  const bellowsParts = [];
  const winGlowParts = [];

  const hw = EXTERIOR_X_BOUNDS.halfWidth; // 2.70
  const bodyHalfX = EXTERIOR_X_BOUNDS.bodyLength * 0.5 + EXTERIOR_X_BOUNDS.bulkheadEach; // 10.60
  const bodyLen = bodyHalfX * 2.0; // 21.20
  const vestHalfW = EXTERIOR_X_BOUNDS.width * 0.39; // 2.106
  const vestLen = EXTERIOR_X_BOUNDS.vestibuleEach; // 2.40
  const vestCenterX = bodyHalfX + vestLen * 0.5; // 11.80
  const panelHalfX = EXTERIOR_X_BOUNDS.roofPanelHalfX; // 3.00

  // 1) 바닥 절단면 두께 + 짙은 녹색 하부 스커트 + 황동 벨트 레일
  //    (하단을 y=-0.30에서 깔끔히 마감해 아래쪽 대차·바퀴·레일·침목이 38~43°에서 또렷이 읽히도록 설계)
  addBoxPart(cutWoodParts, 0, -0.075, 2.565, 20.0, 0.13, 0.23);
  addBoxPart(cutCoreParts, 0, -0.085, 2.682, bodyLen, 0.15, 0.032);
  addBoxPart(greenParts, 0, -0.23, 2.575, bodyLen, 0.14, 0.25);
  addBoxPart(brassParts, 0, -0.155, 2.688, bodyLen, 0.036, 0.024);
  addBoxPart(brassParts, 0, -0.295, 2.688, bodyLen, 0.042, 0.024);
  // 내측 언더바디(바닥 아래 y = -0.34..-0.08, floor y=0.0과 0.08 m 여유 → Z-fighting 0)
  addBoxPart(greenDarkParts, 0, -0.21, 0.0, bodyLen, 0.26, 4.30);

  // 2) 좌·우 끝벽 절단면 기둥(x ∈ [-10.60, -10.04] & [+10.04, +10.60]) — 내부 wall_end_W/E(±10.0)와 0.04 m 이격(Z-fighting 0)
  for (const sx of [-1, 1]) {
    const bx = sx * 10.32;
    addBoxPart(greenParts, bx, 1.625, -0.03, 0.56, 3.85, 5.34);
    addBoxPart(cutCoreParts, bx, 1.69, 2.675, 0.50, 3.72, 0.05);
    addBoxPart(brassParts, sx * 10.58, 1.69, 2.68, 0.04, 3.72, 0.04);
    addBoxPart(brassParts, sx * 10.04, 1.69, 2.68, 0.04, 3.72, 0.04);
    addSmoothRoofSection(greenParts, snowParts, cutCoreParts, brassParts,
      sx < 0 ? -10.60 : 10.00,
      sx < 0 ? -10.00 : 10.60,
      -hw, hw,
      { segs: 16, includeCutFace: true, includeSnow: true, includeGutter: true }
    );
  }

  // 3) 먼 쪽 외벽 외피 (z = -2.67, 6개 창 구멍 회피) + 황동 창턱/벨트 트림
  addBoxPart(greenParts, 0, 0.36, -2.67, 20.0, 1.28, 0.06);
  addBoxPart(greenParts, 0, 2.825, -2.67, 20.0, 1.45, 0.06);
  addBoxPart(brassParts, 0, 0.99, -2.69, bodyLen, 0.05, 0.02);
  addBoxPart(brassParts, 0, 3.48, -2.69, bodyLen, 0.06, 0.02);

  // 4) 먼 쪽 매끄러운 지붕 가장자리 단면(z ∈ [-2.70, -1.80]) — 좌/우 고정 + 중앙 파괴 가능 `roof_panel` 분리!
  const roofCutZ = -1.80;
  addSmoothRoofSection(greenParts, snowParts, cutCoreParts, brassParts,
    -10.0, -panelHalfX, -hw, roofCutZ,
    { segs: 8, includeCutFace: true, includeSnow: true, includeGutter: true }
  );
  addSmoothRoofSection(greenParts, snowParts, cutCoreParts, brassParts,
    panelHalfX, 10.0, -hw, roofCutZ,
    { segs: 8, includeCutFace: true, includeSnow: true, includeGutter: true }
  );

  // 5) 중앙 파괴 가능 지붕 패널 별도 노드 `roof_panel` (x ∈ [-3.0, +3.0], WP-4 §1-3, 컷신 s3 전제)
  const roofPanelGroup = new THREE.Group();
  roofPanelGroup.name = 'roof_panel';
  roofPanelGroup.userData = { final: false, destructible: true, role: 'cutscene_s3_roof_panel' };
  const rpGreen = [];
  const rpSnow = [];
  const rpCut = [];
  const rpBrass = [];
  addSmoothRoofSection(rpGreen, rpSnow, rpCut, rpBrass,
    -panelHalfX, panelHalfX, -hw, roofCutZ,
    { segs: 8, includeCutFace: true, includeSnow: true, includeGutter: true }
  );
  for (const sx of [-1, 1]) {
    addBoxPart(rpBrass, sx * (panelHalfX - 0.02), 3.74, -2.20, 0.04, 0.16, 0.72);
  }
  const rpMeshes = [
    finalizeMerged(rpGreen, mats.carGreen, 'roof_panel_shell', { castShadow: true }),
    finalizeMerged(rpSnow, mats.snowRoof, 'roof_panel_snow', { castShadow: false }),
    finalizeMerged(rpCut, mats.cutawayCore, 'roof_panel_cutface', { castShadow: false }),
    finalizeMerged(rpBrass, mats.brass, 'roof_panel_trim', { castShadow: false }),
  ].filter(Boolean);
  for (const m of rpMeshes) roofPanelGroup.add(m);
  group.add(roofPanelGroup);

  // 6) 양 끝 연결부(베스티불 x ∈ [-13.0, -10.6] & [+10.6, +13.0]) + 승강문 + 통로 문 + 주름 연결막
  for (const sx of [-1, 1]) {
    const vx = sx * vestCenterX;
    addBoxPart(greenParts, vx, 1.54, 0.0, vestLen, 3.72, vestHalfW * 2.0);
    // 승강문 오목 프레임 + 황동 몰딩/손잡이
    addBoxPart(greenDarkParts, vx, 1.18, vestHalfW - 0.01, 0.96, 2.24, 0.06);
    addBoxPart(brassParts, vx, 2.31, vestHalfW + 0.015, 1.04, 0.05, 0.04);
    addBoxPart(brassParts, vx, 0.06, vestHalfW + 0.015, vestLen, 0.05, 0.04);
    addBoxPart(brassParts, vx, 0.92, vestHalfW + 0.015, vestLen, 0.04, 0.04);
    addBoxPart(brassParts, vx, 3.34, vestHalfW + 0.015, vestLen, 0.06, 0.04);
    addCylPart(brassParts, vx - 0.58, 1.18, vestHalfW + 0.045, 0.024, 0.024, 1.6, 8);
    addCylPart(brassParts, vx + 0.58, 1.18, vestHalfW + 0.045, 0.024, 0.024, 1.6, 8);
    addBoxPart(winGlowParts, vx, 1.62, vestHalfW + 0.02, 0.54, 0.74, 0.03);
    addBoxPart(brassParts, vx, 2.55, vestHalfW + 0.06, 0.18, 0.26, 0.14);
    // 매끄러운 베스티불 아치 지붕 + 적설
    addSmoothArchBand(greenDarkParts, vx - vestLen * 0.5, vx + vestLen * 0.5, -vestHalfW, vestHalfW,
      () => 3.38,
      z => archY(z, vestHalfW * 2.0, 3.40, 3.84),
      12
    );
    addSmoothArchBand(snowParts, vx - vestLen * 0.5 + 0.03, vx + vestLen * 0.5 - 0.03, -vestHalfW + 0.03, vestHalfW - 0.03,
      z => archY(z, vestHalfW * 2.0, 3.40, 3.84) - 0.01,
      z => archY(z, vestHalfW * 2.0, 3.40, 3.84) + 0.11,
      12
    );
    // 승강 계단 2단 + 연결 주름막 + 완충기
    addBoxPart(bellowsParts, vx, -0.58, vestHalfW + 0.04, 0.96, 0.06, 0.26);
    addBoxPart(bellowsParts, vx, -0.82, vestHalfW + 0.10, 0.96, 0.06, 0.26);
    const gx = sx * (EXTERIOR_X_BOUNDS.length * 0.5);
    for (let r = -1; r <= 1; r++) {
      addBoxPart(bellowsParts, gx + r * 0.12, 1.38, 0.0, 0.09, 2.86, 2.18);
    }
    addBoxPart(brassParts, gx - sx * 0.16, 1.38, 1.11, 0.08, 2.80, 0.05);
    addBoxPart(bellowsParts, gx, -0.52, 0.0, 0.65, 0.24, 0.42);
    addCylPart(bellowsParts, gx, -0.48, 0.95, 0.14, 0.14, 0.50, 10, 'X');
    addCylPart(bellowsParts, gx, -0.48, -0.95, 0.14, 0.14, 0.50, 10, 'X');
  }

  const staticMeshes = [
    finalizeMerged(greenParts, mats.carGreen, 'ne_shell_green_body', { castShadow: true }),
    finalizeMerged(greenDarkParts, mats.carGreenDark, 'ne_shell_green_dark', { castShadow: false }),
    finalizeMerged(brassParts, mats.brass, 'ne_shell_brass_trim', { castShadow: false }),
    finalizeMerged(snowParts, mats.snowRoof, 'ne_shell_snow_roof', { castShadow: false }),
    finalizeMerged(cutCoreParts, mats.cutawayCore, 'ne_shell_cutaway_core', { castShadow: false }),
    finalizeMerged(cutWoodParts, mats.cutawayWood, 'ne_shell_cutaway_wood', { castShadow: false }),
    finalizeMerged(bellowsParts, mats.bellows, 'ne_shell_couplings', { castShadow: false }),
    finalizeMerged(winGlowParts, mats.windowWest, 'ne_shell_vestibule_glass', { castShadow: false }),
  ].filter(Boolean);

  for (const m of staticMeshes) group.add(m);

  return {
    group,
    roofPanel: roofPanelGroup,
    disposables: [...staticMeshes, ...rpMeshes].map(m => m.geometry),
  };
}

/**
 * 대차 프레임·바퀴·스프링·브레이크 빔을 지정 X 오프셋에 추가한다(외형 폭 5.4 m 이내, z = ±2.04 레일 정렬).
 */
function appendBroadGaugeBogies(ironParts, wheelParts, brassParts, offsetX = 0) {
  const gaugeZ = DIORAMA_TRACK_GAUGE_HALF_Z; // 2.04 (외형 ±2.70 안쪽)
  const frameZ = gaugeZ + 0.24;              // 2.28 (38~43°에서 하부 대차·바퀴가 선명히 노출)
  const wheelR = 0.46;                       // 지름 0.92 m (ExteriorSpec X 동일), 하단 y = -1.00 레일 접촉
  const wheelCenterY = -1.00 + wheelR;       // -0.54

  for (const bx of [-8.2, 8.2]) {
    const cx = offsetX + bx;
    // 축(axle) 2개 + 차륜 4개
    for (const dx of [-1.20, 1.20]) {
      addCylPart(ironParts, cx + dx, wheelCenterY, 0, 0.09, 0.09, gaugeZ * 2.0 + 0.30, 8, 'Z');
      for (const sz of [-1, 1]) {
        // 철제 바퀴 플랜지 + 답면
        addCylPart(wheelParts, cx + dx, wheelCenterY, sz * gaugeZ, wheelR, wheelR, 0.16, 16, 'Z');
        addCylPart(ironParts, cx + dx, wheelCenterY, sz * (gaugeZ - 0.06), wheelR + 0.04, wheelR + 0.04, 0.04, 16, 'Z');
        // 황동 액슬 박스 캡
        addCylPart(brassParts, cx + dx, wheelCenterY, sz * (frameZ + 0.08), 0.11, 0.11, 0.09, 10, 'Z');
      }
    }
    // 외측 대차 사이드 프레임 빔 + 중앙 코일 스프링 + 브레이크 슈
    for (const sz of [-1, 1]) {
      addBoxPart(ironParts, cx, wheelCenterY + 0.06, sz * frameZ, 3.45, 0.24, 0.16);
      addBoxPart(ironParts, cx, wheelCenterY - 0.18, sz * frameZ, 1.38, 0.16, 0.18);
      // 코일 스프링 2개
      addCylPart(brassParts, cx - 0.30, wheelCenterY - 0.06, sz * frameZ, 0.10, 0.10, 0.22, 8);
      addCylPart(brassParts, cx + 0.30, wheelCenterY - 0.06, sz * frameZ, 0.10, 0.10, 0.22, 8);
    }
  }
  // 중앙 하부 배터리/스팀 리저버 탱크 (y = -0.78..-0.40, floor y=0.0과 완전 분리)
  addBoxPart(ironParts, offsetX - 2.6, -0.62, 0.0, 2.8, 0.36, 3.6);
  addBoxPart(ironParts, offsetX + 2.6, -0.62, 0.0, 2.8, 0.36, 3.6);
  addCylPart(ironParts, offsetX, -0.70, 1.55, 0.24, 0.24, 2.4, 10, 'X');
}

/**
 * car_exterior_X_BLOCKOUT.glb의 대차·바퀴를 읽고 바닥(y=0) Z-fighting 방지 오프셋(-1.08) +
 * 38~43°에서 읽히는 광궤 외측 대차·바퀴(z=±2.04, 외형 폭 5.4 m 이내)를 결합한다.
 */
function buildHeroBogiesFromGlb(extGltfScene, mats) {
  const group = new THREE.Group();
  group.name = 'ne_diorama_hero_bogies';

  const ironParts = [];
  const wheelParts = [];
  const brassParts = [];

  extGltfScene.updateMatrixWorld(true);
  // 핵심: GLB 언더프레임 상면이 y=1.0이므로 -1.08 시프트로 y=-0.08에 배치(floor y=0.0과 Z-fighting 완전 제거)
  const shiftUnderframe = new THREE.Matrix4().makeTranslation(0, EXTERIOR_X_BOUNDS.floorYOffset - 0.08, 0);
  const shiftWheels = new THREE.Matrix4().makeTranslation(0, EXTERIOR_X_BOUNDS.floorYOffset, 0);
  const tmpMat = new THREE.Matrix4();

  extGltfScene.traverse(obj => {
    if (!obj.isMesh || !obj.geometry) return;
    const nodeName = normalizeNodeName(obj.userData?.name ?? obj.name);
    const parentName = normalizeNodeName(obj.parent?.userData?.name ?? obj.parent?.name);
    if (!nodeName.includes('bogies') && !parentName.includes('bogies')) return;

    const matName = obj.material?.name || '';
    if (/brass/i.test(matName)) {
      tmpMat.multiplyMatrices(shiftWheels, obj.matrixWorld);
      wheelParts.push(normalizeForMerge(obj.geometry, tmpMat));
    } else {
      tmpMat.multiplyMatrices(shiftUnderframe, obj.matrixWorld);
      ironParts.push(normalizeForMerge(obj.geometry, tmpMat));
    }
  });

  // 광폭 객차(5.4 m) 외측 대차 프레임·철제 바퀴·황동 액슬 캡 추가
  appendBroadGaugeBogies(ironParts, wheelParts, brassParts, 0);

  const meshes = [
    finalizeMerged(ironParts, mats.darkIron, 'ne_hero_bogie_iron', { castShadow: true }),
    finalizeMerged(wheelParts, mats.steelWheel, 'ne_hero_bogie_wheels', { castShadow: false }),
    finalizeMerged(brassParts, mats.brass, 'ne_hero_bogie_axle_brass', { castShadow: false }),
  ].filter(Boolean);
  for (const m of meshes) group.add(m);

  return {
    group,
    disposables: meshes.map(m => m.geometry),
  };
}

/**
 * car_exterior_X_BLOCKOUT.glb 기반 좌/우 이웃 객차 각 1칸(같은 외형·다른 장식, 매끄러운 눈 지붕 + 외측 대차).
 */
function buildNeighborCarsFromGlb(extGltfScene, mats) {
  const group = new THREE.Group();
  group.name = 'ne_diorama_neighbor_cars';

  const greenParts = [];
  const greenDarkParts = [];
  const brassParts = [];
  const snowParts = [];
  const ironParts = [];
  const wheelParts = [];
  const winWestParts = [];
  const winEastParts = [];

  const neighborConfigs = [
    { side: 'west', offsetX: -EXTERIOR_X_BOUNDS.length, winBucket: winWestParts },
    { side: 'east', offsetX: EXTERIOR_X_BOUNDS.length, winBucket: winEastParts },
  ];

  extGltfScene.updateMatrixWorld(true);
  const tmpMat = new THREE.Matrix4();
  const offsetMat = new THREE.Matrix4();

  for (const cfg of neighborConfigs) {
    offsetMat.makeTranslation(cfg.offsetX, EXTERIOR_X_BOUNDS.floorYOffset, 0);

    extGltfScene.traverse(obj => {
      if (!obj.isMesh || !obj.geometry) return;
      const nodeName = normalizeNodeName(obj.userData?.name ?? obj.name);
      const parentName = normalizeNodeName(obj.parent?.userData?.name ?? obj.parent?.name);
      const fullName = nodeName + ' ' + parentName;
      const matName = obj.material?.name || '';
      tmpMat.multiplyMatrices(offsetMat, obj.matrixWorld);

      if (fullName.includes('windows')) {
        cfg.winBucket.push(normalizeForMerge(obj.geometry, tmpMat));
      } else if (fullName.includes('roof')) {
        greenDarkParts.push(normalizeForMerge(obj.geometry, tmpMat));
      } else if (fullName.includes('bogies')) {
        if (/brass/i.test(matName)) wheelParts.push(normalizeForMerge(obj.geometry, tmpMat));
        else ironParts.push(normalizeForMerge(obj.geometry, tmpMat));
      } else if (/prop_atlas/i.test(matName)) {
        greenDarkParts.push(normalizeForMerge(obj.geometry, tmpMat));
      } else {
        greenParts.push(normalizeForMerge(obj.geometry, tmpMat));
      }
    });

    const ox = cfg.offsetX;
    appendBroadGaugeBogies(ironParts, wheelParts, brassParts, ox);

    // 공통 황동 벨트 레일 + 매끄러운 곡면 지붕 눈 덮개 + 창틀 황동 몰딩
    addBoxPart(brassParts, ox, 3.48, 2.71, 21.2, 0.06, 0.03);
    addBoxPart(brassParts, ox, 0.04, 2.71, 21.2, 0.06, 0.03);
    addSmoothArchBand(snowParts, ox - 10.55, ox + 10.55, -2.66, 2.66,
      z => outerRoofY(z) - 0.01,
      snowTopY,
      14
    );
    const vestHalfW = EXTERIOR_X_BOUNDS.width * 0.39;
    for (const sx of [-1, 1]) {
      const vx = ox + sx * 11.8;
      addSmoothArchBand(snowParts, vx - 1.15, vx + 1.15, -vestHalfW + 0.04, vestHalfW - 0.04,
        z => archY(z, vestHalfW * 2.0, 3.40, 3.84) - 0.01,
        z => archY(z, vestHalfW * 2.0, 3.40, 3.84) + 0.11,
        10
      );
    }

    for (const bx of WINDOW_BAYS_X) {
      addBoxPart(brassParts, ox + bx, 2.13, 2.72, 1.40, 0.055, 0.04);
      addBoxPart(brassParts, ox + bx, 0.97, 2.72, 1.40, 0.055, 0.04);
    }

    // 객차별 다른 장식 (WP-4 §0: 같은 외형·다른 장식)
    if (cfg.side === 'west') {
      addBoxPart(brassParts, ox, 0.72, 2.71, 21.2, 0.045, 0.03);
      addBoxPart(brassParts, ox, 0.56, 2.71, 21.2, 0.032, 0.03);
      addBoxPart(brassParts, ox + 8.8, 1.55, 2.72, 0.98, 0.46, 0.04);
      for (const vx of [-6.5, -2.2, 2.2, 6.5]) {
        addCylPart(ironParts, ox + vx, 4.38, 0.0, 0.24, 0.20, 0.18, 10);
      }
      addBoxPart(brassParts, ox + 11.8, 2.55, 2.15, 0.18, 0.26, 0.12);
      addBoxPart(winWestParts, ox + 11.8, 1.62, 2.13, 0.52, 0.72, 0.04);
    } else {
      addBoxPart(brassParts, ox, 2.95, 2.71, 21.2, 0.05, 0.03);
      addBoxPart(brassParts, ox, 2.78, 2.71, 21.2, 0.032, 0.03);
      addCylPart(brassParts, ox - 8.8, 1.55, 2.72, 0.36, 0.36, 0.04, 14, 'Z');
      for (const vx of [-5.0, 0.0, 5.0]) {
        addBoxPart(greenDarkParts, ox + vx, 4.37, 0.0, 1.6, 0.14, 1.25);
        addBoxPart(brassParts, ox + vx, 4.44, 0.63, 1.62, 0.03, 0.04);
      }
      addBoxPart(brassParts, ox - 11.8, 2.55, 2.15, 0.18, 0.26, 0.12);
      addBoxPart(winEastParts, ox - 11.8, 1.62, 2.13, 0.52, 0.72, 0.04);
    }
  }

  const meshes = [
    finalizeMerged(greenParts, mats.carGreen, 'ne_neighbors_green'),
    finalizeMerged(greenDarkParts, mats.carGreenDark, 'ne_neighbors_roof_dark'),
    finalizeMerged(brassParts, mats.brass, 'ne_neighbors_brass'),
    finalizeMerged(snowParts, mats.snowRoof, 'ne_neighbors_snow'),
    finalizeMerged(ironParts, mats.darkIron, 'ne_neighbors_bogies_iron'),
    finalizeMerged(wheelParts, mats.steelWheel, 'ne_neighbors_wheels'),
    finalizeMerged(winWestParts, mats.windowWest, 'ne_neighbor_west_windows'),
    finalizeMerged(winEastParts, mats.windowEast, 'ne_neighbor_east_windows'),
  ].filter(Boolean);

  for (const m of meshes) group.add(m);

  return {
    group,
    disposables: meshes.map(m => m.geometry),
  };
}

// -----------------------------------------------------------------------------
// P1 검사: 내부(폭 4.9 m)가 외형 폭(5.4 m)을 넘어 보이는 면적 0 증명 (3D + 2D 투영)
// -----------------------------------------------------------------------------

function cross2D(o, a, b) {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function convexHull2D(points) {
  const pts = [...points].sort((a, b) => (a.x - b.x) || (a.y - b.y));
  if (pts.length <= 2) return pts;
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross2D(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross2D(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function polygonArea2D(poly) {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

function clipPolygonByConvex(subjectPoly, clipPoly) {
  let output = subjectPoly;
  for (let i = 0; i < clipPoly.length; i++) {
    const edgeA = clipPoly[i];
    const edgeB = clipPoly[(i + 1) % clipPoly.length];
    const input = output;
    output = [];
    if (!input.length) break;

    let s = input[input.length - 1];
    for (const e of input) {
      const eInside = cross2D(edgeA, edgeB, e) >= -1e-6;
      const sInside = cross2D(edgeA, edgeB, s) >= -1e-6;
      if (eInside) {
        if (!sInside) {
          const denom = (s.x - e.x) * (edgeA.y - edgeB.y) - (s.y - e.y) * (edgeA.x - edgeB.x);
          if (Math.abs(denom) > 1e-9) {
            const t = ((s.x - edgeA.x) * (edgeA.y - edgeB.y) - (s.y - edgeA.y) * (edgeA.x - edgeB.x)) / denom;
            output.push({ x: s.x + t * (e.x - s.x), y: s.y + t * (e.y - s.y) });
          }
        }
        output.push(e);
      } else if (sInside) {
        const denom = (s.x - e.x) * (edgeA.y - edgeB.y) - (s.y - e.y) * (edgeA.x - edgeB.x);
        if (Math.abs(denom) > 1e-9) {
          const t = ((s.x - edgeA.x) * (edgeA.y - edgeB.y) - (s.y - edgeA.y) * (edgeA.x - edgeB.x)) / denom;
          output.push({ x: s.x + t * (e.x - s.x), y: s.y + t * (e.y - s.y) });
        }
      }
      s = e;
    }
  }
  return output;
}

function projectBoxCorners(min, max, camera, w, h) {
  const pts = [];
  const v = new THREE.Vector3();
  for (const x of [min[0], max[0]]) {
    for (const y of [min[1], max[1]]) {
      for (const z of [min[2], max[2]]) {
        v.set(x, y, z).project(camera);
        pts.push({ x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h });
      }
    }
  }
  return pts;
}

export function measureDioramaP1(interiorRoot, camera, viewportW, viewportH) {
  const intBox = new THREE.Box3();
  if (interiorRoot) {
    interiorRoot.updateMatrixWorld(true);
    intBox.setFromObject(interiorRoot);
  }
  if (intBox.isEmpty()) {
    intBox.min.set(-10, 0, -2.45);
    intBox.max.set(10, 3.8, 2.45);
  }

  const extMin = [-13.0, -1.0, -EXTERIOR_X_BOUNDS.halfWidth];
  const extMax = [13.0, EXTERIOR_X_BOUNDS.roofApexY, EXTERIOR_X_BOUNDS.halfWidth];
  const intMin = [intBox.min.x, intBox.min.y, intBox.min.z];
  const intMax = [intBox.max.x, intBox.max.y, intBox.max.z];

  const eps = 0.005;
  const zOverflowNeg = Math.max(0, extMin[2] - intMin[2] - eps);
  const zOverflowPos = Math.max(0, intMax[2] - extMax[2] - eps);
  const zOverflowM = Number((zOverflowNeg + zOverflowPos).toFixed(4));
  const xOverflowM = Number((Math.max(0, extMin[0] - intMin[0] - eps) + Math.max(0, intMax[0] - extMax[0] - eps)).toFixed(4));

  let screenExcessAreaPx = 0;
  let interiorScreenAreaPx = 0;
  if (camera && viewportW > 0 && viewportH > 0) {
    camera.updateMatrixWorld(true);
    const screenRect = [
      { x: 0, y: 0 },
      { x: viewportW, y: 0 },
      { x: viewportW, y: viewportH },
      { x: 0, y: viewportH },
    ];
    const intHull = clipPolygonByConvex(convexHull2D(projectBoxCorners(intMin, intMax, camera, viewportW, viewportH)), screenRect);
    const extHull = clipPolygonByConvex(convexHull2D(projectBoxCorners(extMin, extMax, camera, viewportW, viewportH)), screenRect);
    const clippedInside = clipPolygonByConvex(intHull, extHull);

    interiorScreenAreaPx = polygonArea2D(intHull);
    const insideAreaPx = polygonArea2D(clippedInside);
    screenExcessAreaPx = Math.max(0, interiorScreenAreaPx - insideAreaPx);
    if (screenExcessAreaPx < 0.5) screenExcessAreaPx = 0;
  }

  return {
    interiorWidthM: EXTERIOR_X_BOUNDS.interiorWidth,
    exteriorWidthM: EXTERIOR_X_BOUNDS.width,
    interiorWorldZ: [Number(intMin[2].toFixed(3)), Number(intMax[2].toFixed(3))],
    exteriorWorldZ: [extMin[2], extMax[2]],
    zOverflowM,
    xOverflowM,
    interiorScreenAreaPx: Number(interiorScreenAreaPx.toFixed(1)),
    screenExcessAreaPx: Number(screenExcessAreaPx.toFixed(2)),
    pass: zOverflowM === 0 && xOverflowM === 0 && screenExcessAreaPx === 0,
  };
}

export async function createDioramaShell(lounge, options = {}) {
  const root = new THREE.Group();
  root.name = 'ne_diorama_shell_root';

  const mats = createShellMaterials();
  const frostedMat = createFrostedWindowMaterial();

  const exteriorUrl = options.exteriorUrl ?? EXTERIOR_X_URL;
  const loader = new GLTFLoader();
  const extGltf = await loader.loadAsync(exteriorUrl);

  const interior = prepareBatchedInterior(lounge, frostedMat, mats.brass, mats.cutawayWood);
  const heroShell = buildHeroCutawayShell(mats);
  const heroBogies = buildHeroBogiesFromGlb(extGltf.scene, mats);
  const neighbors = buildNeighborCarsFromGlb(extGltf.scene, mats);

  root.add(interior.group, heroShell.group, heroBogies.group, neighbors.group);

  let exteriorGlbHasRoofPanel = false;
  extGltf.scene.traverse(obj => {
    if (normalizeNodeName(obj.userData?.name ?? obj.name) === 'roof_panel') {
      exteriorGlbHasRoofPanel = true;
    }
  });

  function setRoofPanelVisible(visible) {
    heroShell.roofPanel.visible = Boolean(visible);
    return heroShell.roofPanel.visible;
  }

  function isRoofPanelVisible() {
    return heroShell.roofPanel.visible;
  }

  function enforceNearwallHidden() {
    for (const node of interior.hiddenNearNodes) {
      node.visible = false;
    }
  }

  function dispose() {
    interior.dispose();
    for (const d of [...heroShell.disposables, ...heroBogies.disposables, ...neighbors.disposables]) {
      d.dispose();
    }
    for (const m of Object.values(mats)) m.dispose();
    frostedMat.dispose();
    root.removeFromParent();
  }

  return {
    root,
    interiorGroup: interior.group,
    roofPanel: heroShell.roofPanel,
    velvetPatchedCount: interior.velvetPatchedCount,
    exteriorGlbHasRoofPanel,
    setRoofPanelVisible,
    isRoofPanelVisible,
    enforceNearwallHidden,
    measureP1: (camera, w, h) => measureDioramaP1(interior.group, camera, w, h),
    dispose,
  };
}
