/**
 * Night Express — 라운지 객차 1차 룩(조명 · PMREM 환경맵 · 설원 스크롤 · 벨벳 시스) (Antigravity 소유).
 *
 * 사양 근거:
 * - train/specs/LOUNGE_CAR_SPEC.md §4 (달빛 #7fb2c8 + 호박 #ffb15e/#ffbf70 + 실시간 라이트 ≤ 3)
 * - docs/train/PROJECT_BIBLE.md §5 (모바일 실시간 라이트 ≤ 3, 드로콜 절감)
 * - train/REQUESTS.md REQ-004 (MeshStandardMaterial 벨벳 시스 경량 대체)
 */
import * as THREE from '../../../hd2d/vendor/three/three.module.min.js';
import { applyVelvetSheenToScene } from '../../shaders/velvet-sheen.js';

export const LOUNGE_PALETTE = Object.freeze({
  skyBackdrop: 0x132638,
  fogColor: 0x162b3d,
  hemiSky: 0x2b4a5c,
  hemiGround: 0x1a1410,
  moonLight: 0x7fb2c8,
  amberMain: 0xffb15e,
  amberWarm: 0xffbf70,
  snowGround: 0x456680,
  pineDark: 0x0f2230,
  snowStreak: 0xcbe5f6,
});

/**
 * 경량 절차적 PMREM 환경맵을 생성한다.
 * 황동·마호가니·대리석 재질이 라운지 호박색 샹들리에와 창밖 설원 청록을 반사하도록 구성하며,
 * 베이크 후 임시 씬·지오메트리·PMREMGenerator를 즉시 해제해 런타임 드로콜 0을 유지한다.
 */
export function createLoungeEnvironmentMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x162736);

  const disposables = [];
  function addPanel(w, h, color, pos, rotY = 0, rotX = 0) {
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rotX, rotY, 0);
    envScene.add(mesh);
    disposables.push(geo, mat);
  }

  // 천장 따뜻한 호박색 샹들리에 반사원 3개
  addPanel(4.2, 2.2, 0xffd296, [0, 5.5, 0], 0, Math.PI * 0.5);
  addPanel(2.6, 1.8, 0xffbe72, [-6, 5.2, -0.5], 0, Math.PI * 0.5);
  addPanel(2.6, 1.8, 0xffbe72, [6, 5.2, -0.5], 0, Math.PI * 0.5);

  // 창밖(-Z) 차가운 설원 청록 반사원
  addPanel(16, 4.5, 0x6ea4be, [0, 1.8, -7.5], 0, 0);
  // 바닥(+Y 반사) 따뜻한 마호가니 바운스
  addPanel(18, 10, 0x3b2216, [0, -3.5, 0], 0, -Math.PI * 0.5);
  // 양쪽 끝 벽 어두운 녹청 톤
  addPanel(8, 6, 0x1c3534, [-9, 1.5, 0], Math.PI * 0.5, 0);
  addPanel(8, 6, 0x1c3534, [9, 1.5, 0], -Math.PI * 0.5, 0);

  const renderTarget = pmrem.fromScene(envScene, 0.04);
  for (const d of disposables) d.dispose();
  pmrem.dispose();

  return {
    texture: renderTarget.texture,
    renderTarget,
    dispose() {
      renderTarget.dispose();
    },
  };
}

/**
 * 라운지 실시간 조명 리그 (모바일 실시간 라이트 ≤ 3 엄수).
 * 1) 달빛 방향광 (#7fb2c8, -Z/+X 15° 사선)
 * 2) 메인 호박색 샹들리에 점광원 (#ffb15e)
 * 3) 보조 호박색 바/이벤트 점광원 (#ffbf70 — low 프리셋에서 비활성화해 2개 유지)
 * + 환경 HemisphereLight (실시간 섀도우 없음)
 */
export function createLoungeLighting(scene, preset = 'mid') {
  const group = new THREE.Group();
  group.name = 'ne_lounge_lighting';

  const hemi = new THREE.HemisphereLight(LOUNGE_PALETTE.hemiSky, LOUNGE_PALETTE.hemiGround, 0.92);
  group.add(hemi);

  // 고도 38°, 방위 -Z에서 +X로 15° 틀어 창 빛이 바닥 +Z 쪽으로 떨어짐
  const moon = new THREE.DirectionalLight(LOUNGE_PALETTE.moonLight, 1.55);
  moon.position.set(4.1, 12.2, -15.2);
  moon.shadow.mapSize.set(1024, 1024);
  moon.shadow.camera.left = -13;
  moon.shadow.camera.right = 13;
  moon.shadow.camera.top = 9;
  moon.shadow.camera.bottom = -9;
  moon.shadow.bias = -0.0005;
  group.add(moon);

  const amberMain = new THREE.PointLight(LOUNGE_PALETTE.amberMain, 14.5, 11.5, 1.6);
  amberMain.position.set(0.0, 2.65, 0.0);
  group.add(amberMain);

  const amberAccent = new THREE.PointLight(LOUNGE_PALETTE.amberWarm, 8.8, 9.0, 1.7);
  amberAccent.position.set(-6.0, 2.45, -0.55);
  group.add(amberAccent);

  scene.add(group);

  let currentPreset = preset;
  function setQuality(nextPreset = 'mid') {
    currentPreset = nextPreset;
    const isHigh = nextPreset === 'high';
    const isLow = nextPreset === 'low';
    moon.castShadow = isHigh;
    amberAccent.visible = !isLow;
    // low에서는 보조 점광원을 끄는 대신 메인 샹들리에와 환경광을 미세 보정
    amberMain.intensity = isLow ? 16.0 : 14.5;
    hemi.intensity = isLow ? 1.05 : 0.92;
  }

  setQuality(preset);

  function countActiveRealtimeLights() {
    let count = 0;
    if (moon.visible) count++;
    if (amberMain.visible) count++;
    if (amberAccent.visible) count++;
    return count;
  }

  return {
    group,
    hemi,
    moon,
    amberMain,
    amberAccent,
    setQuality,
    get preset() { return currentPreset; },
    get realtimeLightCount() { return countActiveRealtimeLights(); },
    dispose() {
      group.removeFromParent();
    },
  };
}

/**
 * 창밖 설원 원경 + 패럴랙스 침엽수(InstancedMesh 1 draw) + 수평 눈발 스트릭(InstancedMesh 1 draw).
 * 매 프레임 할당 0, 열차 속도(speed m/s)에 맞춰 -X 방향으로 스크롤한다.
 */
export function createOutsideSnowPlate(options = {}) {
  const speed = options.speed ?? 14.0;
  const spanX = options.spanX ?? 68;
  const halfSpan = spanX * 0.5;
  const treeCount = options.treeCount ?? 26;
  const snowCount = options.snowCount ?? 84;

  const group = new THREE.Group();
  group.name = 'ne_outside_snow_plate';

  // 설원 지면 & 밤하늘 원경
  const snowGroundGeo = new THREE.PlaneGeometry(spanX + 12, 26);
  snowGroundGeo.rotateX(-Math.PI * 0.5);
  const snowGroundMat = new THREE.MeshStandardMaterial({
    color: LOUNGE_PALETTE.snowGround,
    roughness: 0.94,
    metalness: 0.0,
  });
  const snowGround = new THREE.Mesh(snowGroundGeo, snowGroundMat);
  snowGround.position.set(0, -0.8, -14.5);
  group.add(snowGround);

  const skyGeo = new THREE.PlaneGeometry(spanX + 20, 30);
  const skyMat = new THREE.MeshBasicMaterial({ color: LOUNGE_PALETTE.skyBackdrop });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.position.set(0, 8.5, -26);
  group.add(sky);

  // 패럴랙스 침엽수 (InstancedMesh 1 draw call)
  const treeGeo = new THREE.ConeGeometry(1.15, 4.8, 7);
  const treeMat = new THREE.MeshStandardMaterial({
    color: LOUNGE_PALETTE.pineDark,
    roughness: 0.92,
    metalness: 0.0,
  });
  const trees = new THREE.InstancedMesh(treeGeo, treeMat, treeCount);
  trees.name = 'ne_outside_trees';
  const treeData = [];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < treeCount; i++) {
    const frac = i / treeCount;
    const x = -halfSpan + frac * spanX;
    const depthBand = (i % 3);
    const z = -7.0 - depthBand * 3.8 - ((i * 7) % 5) * 0.45;
    const scale = 0.85 + ((i * 13) % 7) * 0.08;
    const parallax = depthBand === 0 ? 0.85 : depthBand === 1 ? 0.52 : 0.30;
    treeData.push({ x, y: 1.5 * scale, z, scale, parallax });
    dummy.position.set(x, 1.5 * scale, z);
    dummy.scale.set(scale, scale, scale);
    dummy.rotation.set(0, (i * 1.1) % (Math.PI * 2), 0);
    dummy.updateMatrix();
    trees.setMatrixAt(i, dummy.matrix);
  }
  trees.instanceMatrix.needsUpdate = true;
  group.add(trees);

  // 창밖 수평 눈발 스트릭 (InstancedMesh 1 draw call)
  const streakGeo = new THREE.PlaneGeometry(0.62, 0.032);
  const streakMat = new THREE.MeshBasicMaterial({
    color: LOUNGE_PALETTE.snowStreak,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const streaks = new THREE.InstancedMesh(streakGeo, streakMat, snowCount);
  streaks.name = 'ne_outside_snow_streaks';
  const streakData = [];
  for (let i = 0; i < snowCount; i++) {
    const x = -halfSpan + ((i * 19.37) % spanX);
    const y = 0.5 + ((i * 3.17) % 4.4);
    const z = -3.3 - ((i * 2.71) % 7.5);
    const velMul = 0.85 + ((i * 11) % 7) * 0.09;
    const fallSpeed = 0.45 + ((i * 5) % 4) * 0.12;
    streakData.push({ x, y, z, velMul, fallSpeed });
    dummy.position.set(x, y, z);
    dummy.scale.set(velMul, 1, 1);
    dummy.rotation.set(0, 0, -0.08);
    dummy.updateMatrix();
    streaks.setMatrixAt(i, dummy.matrix);
  }
  streaks.instanceMatrix.needsUpdate = true;
  group.add(streaks);

  let reducedMotion = Boolean(options.reducedMotion);

  function update(dt = 0) {
    if (dt <= 0) return;
    const motionMul = reducedMotion ? 0.25 : 1.0;

    for (let i = 0; i < treeData.length; i++) {
      const t = treeData[i];
      t.x -= speed * t.parallax * motionMul * dt;
      if (t.x < -halfSpan) t.x += spanX;
      dummy.position.set(t.x, t.y, t.z);
      dummy.scale.set(t.scale, t.scale, t.scale);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      trees.setMatrixAt(i, dummy.matrix);
    }
    trees.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < streakData.length; i++) {
      const s = streakData[i];
      s.x -= speed * 1.35 * s.velMul * motionMul * dt;
      s.y -= s.fallSpeed * motionMul * dt;
      if (s.x < -halfSpan) s.x += spanX;
      if (s.y < 0.2) s.y += 4.6;
      dummy.position.set(s.x, s.y, s.z);
      dummy.scale.set(s.velMul, 1, 1);
      dummy.rotation.set(0, 0, -0.08);
      dummy.updateMatrix();
      streaks.setMatrixAt(i, dummy.matrix);
    }
    streaks.instanceMatrix.needsUpdate = true;
  }

  function setQuality(preset = 'mid') {
    streaks.count = preset === 'low' ? Math.floor(snowCount * 0.4) : snowCount;
  }

  function setReducedMotion(value) {
    reducedMotion = Boolean(value);
  }

  function dispose() {
    snowGroundGeo.dispose();
    snowGroundMat.dispose();
    skyGeo.dispose();
    skyMat.dispose();
    treeGeo.dispose();
    treeMat.dispose();
    streakGeo.dispose();
    streakMat.dispose();
    group.removeFromParent();
  }

  return {
    group,
    update,
    setQuality,
    setReducedMotion,
    dispose,
  };
}

/**
 * 라운지 객차 1차 룩 원클릭 통합 어댑터.
 * - 배경색/안개 + 톤매핑(ACES) + 경량 PMREM 환경맵 + 실시간 라이트 ≤ 3
 * - REQ-004 벨벳 시스 경량 패치(applyVelvetSheenToScene) + 황동 환경 반사 강도 조정
 * - 창밖 설원 스크롤 플레이트
 */
export function applyLoungeLook(scene, renderer, loungeRoot, options = {}) {
  const preset = options.preset ?? 'mid';
  scene.background = new THREE.Color(LOUNGE_PALETTE.skyBackdrop);

  if (options.configureRenderer !== false) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = options.exposure ?? 1.14;
    renderer.shadowMap.enabled = preset === 'high';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  const envMap = createLoungeEnvironmentMap(renderer);
  scene.environment = envMap.texture;

  const lighting = createLoungeLighting(scene, preset);
  const outsidePlate = options.includeOutsidePlate !== false
    ? createOutsideSnowPlate({ reducedMotion: options.reducedMotion })
    : null;
  if (outsidePlate) scene.add(outsidePlate.group);

  let velvetPatched = { count: 0, materials: [] };
  if (loungeRoot) {
    velvetPatched = applyVelvetSheenToScene(loungeRoot, options.velvetSheen);
    loungeRoot.traverse(obj => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat.isMeshStandardMaterial) continue;
        // 황동/금속은 PMREM 환경맵 반사를 강조해 어둡게 죽지 않도록 보정
        if (/brass|metal/i.test(mat.name || '') || mat.metalness >= 0.7) {
          mat.envMapIntensity = Math.max(mat.envMapIntensity ?? 1.0, 1.35);
        } else if (/emissive_warm/i.test(mat.name || '')) {
          mat.emissiveIntensity = Math.max(mat.emissiveIntensity ?? 1.8, 2.2);
        } else {
          // 비금속(마호가니 바닥·카펫·벽)은 환경맵 반사를 절제해 따뜻한 호박색 웅덩이 대비 유지
          mat.envMapIntensity = 0.22;
        }
      }
    });
  }

  function setQuality(nextPreset) {
    lighting.setQuality(nextPreset);
    if (outsidePlate) outsidePlate.setQuality(nextPreset);
    if (options.configureRenderer !== false) {
      renderer.shadowMap.enabled = nextPreset === 'high';
    }
  }

  function update(dt) {
    if (outsidePlate) outsidePlate.update(dt);
  }

  function dispose() {
    scene.environment = null;
    envMap.dispose();
    lighting.dispose();
    if (outsidePlate) outsidePlate.dispose();
  }

  return {
    envMap,
    lighting,
    outsidePlate,
    velvetPatchedCount: velvetPatched.count,
    setQuality,
    update,
    dispose,
  };
}
