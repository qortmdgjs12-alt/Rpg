/**
 * Night Express — 스토리 객차 디오라마 설원 · 선로 · 침목 · 시차 침엽수 · 안개 환경 (Antigravity 소유).
 *
 * 사양 근거 (WP-4 §0, §1-2):
 * - 달빛 청백 설원 지면, 선로(광궤 외측 레일 z=±2.04 + 중심 보조 레일, 상면 y=-1.00) + 자갈 도상 + 인스턴싱 침목.
 * - 침엽수 실루엣(5단 슬림 눈 덮인 침엽수, InstancedMesh 2 draw calls, 4겹 시차).
 * - 먼 밤하늘·능선 실루엣 + 원거리 안개.
 * - 객차 속도감은 느리게(기본 4.2 m/s), 프레임당 할당 0, fixedTime 결정성 보장.
 */
import * as THREE from '../../../hd2d/vendor/three/three.module.min.js';
import { mergeGeometries } from '../../../hd2d/vendor/three/addons/utils/BufferGeometryUtils.js';
import { LOUNGE_PALETTE } from './lounge-look.js';

export const DIORAMA_ENV_PALETTE = Object.freeze({
  skyZenith: 0x050c17,
  skyHorizon: 0x102338,
  fogColor: 0x0d1f33,
  snowNear: 0x5c82a4,
  snowMid: 0x395875,
  snowFar: 0x152b42,
  ballast: 0x1b2733,
  railSteel: 0x768fa4,
  sleeperWood: 0x342923,
  pineFoliage: 0x091a28,
  pineSnowCap: 0x6f98b8,
  ridgeSilhouette: 0x0a1929,
});

// 광폭 객차(5.4 m) 하부 대차·바퀴가 38~43°에서 선명히 읽히는 레일 궤간(외형 폭 5.4 m 이내)
export const DIORAMA_TRACK_GAUGE_HALF_Z = 2.04;

function createRng(seed = 842197) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * 5단 슬림 알파인 침엽수(수관 + 줄기)와 부드러운 적설 캡 지오메트리를 생성한다.
 * InstancedMesh 2개로 160그루의 눈 덮인 침엽수림을 단 2드로콜로 렌더한다.
 */
function createConiferGeometries() {
  const foliageParts = [];
  const snowParts = [];

  const trunk = new THREE.CylinderGeometry(0.08, 0.13, 1.15, 6);
  trunk.translate(0, 0.56, 0);
  foliageParts.push(trunk);

  const tiers = [
    { y: 1.45, r: 0.96, h: 1.55 },
    { y: 2.22, r: 0.80, h: 1.42 },
    { y: 2.94, r: 0.64, h: 1.28 },
    { y: 3.60, r: 0.47, h: 1.15 },
    { y: 4.18, r: 0.30, h: 0.98 },
  ];
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    const cone = new THREE.ConeGeometry(t.r, t.h, 9);
    cone.translate(0, t.y, 0);
    foliageParts.push(cone);

    // 위쪽 3~4단 끝에만 자연스럽게 내려앉은 달빛 눈 캡(두꺼운 흰 띠 방지)
    if (i >= 1) {
      const cap = new THREE.ConeGeometry(t.r * 0.64, t.h * 0.48, 9);
      cap.translate(0, t.y + t.h * 0.27, 0);
      snowParts.push(cap);
    }
  }

  const foliageGeo = mergeGeometries(foliageParts, false);
  const snowGeo = mergeGeometries(snowParts, false);
  for (const g of foliageParts) g.dispose();
  for (const g of snowParts) g.dispose();
  return { foliageGeo, snowGeo };
}

/**
 * 완만한 눈밭 기복과 선로 둑을 포함한 달빛 청백 설원 지면을 생성한다.
 */
function createSnowfieldMesh() {
  const geo = new THREE.PlaneGeometry(220, 100, 60, 30);
  geo.rotateX(-Math.PI * 0.5);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cNear = new THREE.Color(DIORAMA_ENV_PALETTE.snowNear);
  const cMid = new THREE.Color(DIORAMA_ENV_PALETTE.snowMid);
  const cFar = new THREE.Color(DIORAMA_ENV_PALETTE.snowFar);
  const cTmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i) - 18.0; // Z in [-68, +32]
    pos.setZ(i, z);

    const absZ = Math.abs(z);
    // 선로·자갈 둑 바깥(|z| > 3.2)부터 완만한 눈 언덕 기복 형성
    const bankBlend = THREE.MathUtils.smoothstep(absZ, 3.2, 6.0);
    const drift = (Math.sin(x * 0.08 + z * 0.13) * 0.26 + Math.cos(x * 0.042 - z * 0.08) * 0.22) * bankBlend;
    const farRise = THREE.MathUtils.smoothstep(-z, 18.0, 58.0) * 3.0;
    const y = -1.20 + drift + farRise;
    pos.setY(i, y);

    const distFactor = THREE.MathUtils.clamp(Math.abs(z - 1.5) / 34.0, 0, 1);
    if (distFactor < 0.42) {
      cTmp.copy(cNear).lerp(cMid, distFactor / 0.42);
    } else {
      cTmp.copy(cMid).lerp(cFar, (distFactor - 0.42) / 0.58);
    }
    // 선로 바로 앞 설원에 미세한 달빛 하이라이트 띠
    const trackEdgeRim = Math.exp(-Math.pow((z - 4.4) / 2.2, 2)) * 0.10;
    colors[i * 3] = Math.min(1, cTmp.r + trackEdgeRim * 0.7);
    colors[i * 3 + 1] = Math.min(1, cTmp.g + trackEdgeRim * 0.85);
    colors[i * 3 + 2] = Math.min(1, cTmp.b + trackEdgeRim);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    name: 'mat_diorama_snowfield',
    vertexColors: true,
    roughness: 0.90,
    metalness: 0.0,
    envMapIntensity: 0.48,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ne_diorama_snowfield';
  mesh.receiveShadow = true;
  return { mesh, geo, mat };
}

function createNightSkyBackdrop() {
  const geo = new THREE.PlaneGeometry(240, 64);
  const mat = new THREE.ShaderMaterial({
    name: 'mat_diorama_night_sky',
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uMoonGlow;
      varying vec2 vUv;
      void main() {
        float h = smoothstep(0.06, 0.80, vUv.y);
        vec3 col = mix(uHorizon, uZenith, h);
        vec2 moonPos = vec2(0.66, 0.70);
        float d = length((vUv - moonPos) * vec2(2.6, 1.0));
        col += uMoonGlow * exp(-d * 4.6) * 0.30;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    uniforms: {
      uZenith: { value: new THREE.Color(DIORAMA_ENV_PALETTE.skyZenith) },
      uHorizon: { value: new THREE.Color(DIORAMA_ENV_PALETTE.skyHorizon) },
      uMoonGlow: { value: new THREE.Color(LOUNGE_PALETTE.moonLight) },
    },
    depthWrite: false,
    fog: false,
    toneMapped: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ne_diorama_sky';
  mesh.position.set(0, 19.0, -64.0);
  return { mesh, geo, mat };
}

export function createDioramaEnvironment(options = {}) {
  const speed = options.speed ?? 4.2;
  const spanX = options.spanX ?? 124;
  const halfSpan = spanX * 0.5;
  const maxTrees = options.maxTrees ?? 176;
  const sleeperCount = 156;
  const sleeperSpacing = 0.68;
  const sleeperSpan = sleeperCount * sleeperSpacing;
  const sleeperHalf = sleeperSpan * 0.5;

  const group = new THREE.Group();
  group.name = 'ne_diorama_environment';

  const disposables = [];
  const rng = createRng(options.seed ?? 842197);

  // 1) 달빛 설원 지면
  const snowfield = createSnowfieldMesh();
  group.add(snowfield.mesh);
  disposables.push(snowfield.geo, snowfield.mat);

  // 2) 밤하늘 원경
  const sky = createNightSkyBackdrop();
  group.add(sky.mesh);
  disposables.push(sky.geo, sky.mat);

  // 3) 자갈 도상(ballast embankment, 상면 y=-1.08, 경사 둑 z ∈ [-3.5, +3.5])
  const ballastParts = [];
  const bTop = new THREE.BoxGeometry(136, 0.10, 5.5);
  bTop.translate(0, -1.13, 0);
  ballastParts.push(bTop);
  const bBase = new THREE.BoxGeometry(136, 0.08, 6.7);
  bBase.translate(0, -1.19, 0);
  ballastParts.push(bBase);
  const ballastGeo = mergeGeometries(ballastParts, false);
  for (const p of ballastParts) p.dispose();
  const ballastMat = new THREE.MeshStandardMaterial({
    name: 'mat_diorama_ballast',
    color: DIORAMA_ENV_PALETTE.ballast,
    roughness: 0.96,
    metalness: 0.02,
    envMapIntensity: 0.35,
  });
  const ballast = new THREE.Mesh(ballastGeo, ballastMat);
  ballast.name = 'ne_diorama_ballast';
  ballast.receiveShadow = true;
  group.add(ballast);
  disposables.push(ballastGeo, ballastMat);

  // 4) 쌍철로(rails: 외측 광궤 z=±2.04, 상면 y=-1.00 — 38~43°에서 달빛 반사 철로가 선명히 보임)
  const railParts = [];
  for (const rz of [-DIORAMA_TRACK_GAUGE_HALF_Z, DIORAMA_TRACK_GAUGE_HALF_Z]) {
    const head = new THREE.BoxGeometry(136, 0.085, 0.11);
    head.translate(0, -1.042, rz);
    railParts.push(head);
    const foot = new THREE.BoxGeometry(136, 0.03, 0.19);
    foot.translate(0, -1.078, rz);
    railParts.push(foot);
  }
  const railGeo = mergeGeometries(railParts, false);
  for (const p of railParts) p.dispose();
  const railMat = new THREE.MeshStandardMaterial({
    name: 'mat_diorama_rails',
    color: DIORAMA_ENV_PALETTE.railSteel,
    roughness: 0.30,
    metalness: 0.85,
    envMapIntensity: 1.45,
  });
  const rails = new THREE.Mesh(railGeo, railMat);
  rails.name = 'ne_diorama_rails';
  group.add(rails);
  disposables.push(railGeo, railMat);

  // 5) 인스턴싱 목재 침목 (1 draw call, z ∈ [-2.90, +2.90]로 선로 바깥 끝단이 설원 위에 또렷이 읽힘)
  const sleeperGeo = new THREE.BoxGeometry(0.24, 0.08, 5.85);
  const sleeperMat = new THREE.MeshStandardMaterial({
    name: 'mat_diorama_sleepers',
    color: DIORAMA_ENV_PALETTE.sleeperWood,
    roughness: 0.90,
    metalness: 0.04,
    envMapIntensity: 0.35,
  });
  const sleepers = new THREE.InstancedMesh(sleeperGeo, sleeperMat, sleeperCount);
  sleepers.name = 'ne_diorama_sleepers';
  const dummy = new THREE.Object3D();
  const sleeperX = new Float32Array(sleeperCount);
  for (let i = 0; i < sleeperCount; i++) {
    const x = -sleeperHalf + i * sleeperSpacing;
    sleeperX[i] = x;
    dummy.position.set(x, -1.08, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    sleepers.setMatrixAt(i, dummy.matrix);
  }
  sleepers.instanceMatrix.needsUpdate = true;
  group.add(sleepers);
  disposables.push(sleeperGeo, sleeperMat);

  // 6) 4겹 시차 침엽수 숲 (수관 1 draw + 눈 캡 1 draw = 총 2 draw calls)
  const { foliageGeo, snowGeo } = createConiferGeometries();
  const foliageMat = new THREE.MeshStandardMaterial({
    name: 'mat_diorama_pines',
    color: DIORAMA_ENV_PALETTE.pineFoliage,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.32,
  });
  const snowCapMat = new THREE.MeshStandardMaterial({
    name: 'mat_diorama_pine_snow',
    color: DIORAMA_ENV_PALETTE.pineSnowCap,
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: 0.46,
  });

  const pines = new THREE.InstancedMesh(foliageGeo, foliageMat, maxTrees);
  pines.name = 'ne_diorama_pines';
  const pineSnow = new THREE.InstancedMesh(snowGeo, snowCapMat, maxTrees);
  pineSnow.name = 'ne_diorama_pine_snow';

  const treeData = [];
  // 4겹 시차 밴드: 근경(×0.90, z -8.4..-13.0), 중경(×0.56), 원경(×0.28), 최원경(×0.14)
  const bands = [
    { zMin: -8.4, zMax: -13.0, scaleMin: 0.88, scaleMax: 1.38, parallax: 0.90 },
    { zMin: -14.2, zMax: -21.5, scaleMin: 1.15, scaleMax: 1.72, parallax: 0.56 },
    { zMin: -23.0, zMax: -34.0, scaleMin: 1.48, scaleMax: 2.15, parallax: 0.28 },
    { zMin: -36.0, zMax: -49.0, scaleMin: 1.85, scaleMax: 2.65, parallax: 0.14 },
  ];

  for (let i = 0; i < maxTrees; i++) {
    const b = bands[i % bands.length];
    const frac = (i + rng() * 0.85) / maxTrees;
    const x = -halfSpan + frac * spanX;
    const z = b.zMin + rng() * (b.zMax - b.zMin);
    const scale = b.scaleMin + rng() * (b.scaleMax - b.scaleMin);
    const scaleY = scale * (0.98 + rng() * 0.30);
    const rotY = rng() * Math.PI * 2;
    const baseY = -1.20 + THREE.MathUtils.smoothstep(-z, 18.0, 58.0) * 2.6;

    treeData.push({ x, y: baseY, z, scale, scaleY, rotY, parallax: b.parallax });
    dummy.position.set(x, baseY, z);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(scale, scaleY, scale);
    dummy.updateMatrix();
    pines.setMatrixAt(i, dummy.matrix);
    pineSnow.setMatrixAt(i, dummy.matrix);
  }
  pines.instanceMatrix.needsUpdate = true;
  pineSnow.instanceMatrix.needsUpdate = true;
  group.add(pines, pineSnow);
  disposables.push(foliageGeo, foliageMat, snowGeo, snowCapMat);

  // 7) 원경 설산 능선 실루엣 (1 draw call)
  const ridgeGeo = new THREE.PlaneGeometry(230, 14, 48, 1);
  const rPos = ridgeGeo.attributes.position;
  for (let i = 0; i < rPos.count; i++) {
    const x = rPos.getX(i);
    const y = rPos.getY(i);
    if (y > 0) {
      const peak = Math.abs(Math.sin(x * 0.032)) * 5.2
        + Math.abs(Math.cos(x * 0.071 + 1.1)) * 2.8
        + Math.sin(x * 0.14) * 0.9;
      rPos.setY(i, 3.0 + peak);
    }
  }
  ridgeGeo.computeVertexNormals();
  const ridgeMat = new THREE.MeshBasicMaterial({
    name: 'mat_diorama_ridge',
    color: DIORAMA_ENV_PALETTE.ridgeSilhouette,
  });
  const ridge = new THREE.Mesh(ridgeGeo, ridgeMat);
  ridge.name = 'ne_diorama_ridge';
  ridge.position.set(0, 3.2, -55.0);
  group.add(ridge);
  disposables.push(ridgeGeo, ridgeMat);

  let reducedMotion = Boolean(options.reducedMotion);
  let activeTrees = maxTrees;
  let sleeperOffset = 0;

  function setQuality(preset = 'mid') {
    activeTrees = preset === 'low' ? Math.floor(maxTrees * 0.45)
      : preset === 'mid' ? Math.floor(maxTrees * 0.78)
      : maxTrees;
    pines.count = activeTrees;
    pineSnow.count = activeTrees;
  }

  function setReducedMotion(value) {
    reducedMotion = Boolean(value);
  }

  function update(dt = 0) {
    if (dt <= 0) return;
    const motionMul = reducedMotion ? 0.22 : 1.0;

    sleeperOffset = (sleeperOffset + speed * motionMul * dt) % sleeperSpacing;
    for (let i = 0; i < sleeperCount; i++) {
      const x = sleeperX[i] - sleeperOffset;
      dummy.position.set(x, -1.08, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      sleepers.setMatrixAt(i, dummy.matrix);
    }
    sleepers.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < activeTrees; i++) {
      const t = treeData[i];
      t.x -= speed * t.parallax * motionMul * dt;
      if (t.x < -halfSpan) t.x += spanX;
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.set(t.scale, t.scaleY, t.scale);
      dummy.updateMatrix();
      pines.setMatrixAt(i, dummy.matrix);
      pineSnow.setMatrixAt(i, dummy.matrix);
    }
    pines.instanceMatrix.needsUpdate = true;
    pineSnow.instanceMatrix.needsUpdate = true;
  }

  function dispose() {
    for (const d of disposables) d.dispose();
    group.removeFromParent();
  }

  setQuality(options.preset ?? 'mid');

  return {
    group,
    get speed() { return speed; },
    get activeTrees() { return activeTrees; },
    setQuality,
    setReducedMotion,
    update,
    dispose,
  };
}
