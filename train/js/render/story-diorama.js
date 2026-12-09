/**
 * Night Express — 스토리 객차 옆 단면 디오라마 통합 렌더러 (Antigravity 소유).
 *
 * 사양 근거 (WP-4 §0, §1):
 * - 원근 FOV 24°, 피치 38° 시작(허용 38~43°), 주인공 화면 높이 13%(허용 12~15%).
 * - 컷신 s1(디오라마 → 3인칭 뒤 0.5 s 이징 전환) 호환용 `getPose()` 제공.
 * - WP-3(`train/js/camera/train-camera.js`)과 충돌을 피하기 위해 디오라마 전용 카메라 컨트롤러를
 *   이 모듈 안에 독립 유지한다(통합 요청은 train/REQUESTS.md에 기록).
 * - 실시간 라이트 ≤ 3 엄수(달빛 방향광 1 + 호박 점광원 2; low에서는 점광원 1로 총 2개, HemisphereLight 미사용).
 * - ?look=1&diorama=1 옵트인 전용(전투·보스 객차 제외). 게임 시뮬레이션/충돌/세이브 무변경.
 */
import * as THREE from '../../../hd2d/vendor/three/three.module.min.js';
import { createTiltShiftPass } from '../../shaders/tilt-shift.js';
import { createDioramaFx } from '../fx/diorama-fx.js';
import { createDioramaEnvironment, DIORAMA_ENV_PALETTE } from './diorama-env.js';
import { createDioramaShell } from './diorama-shell.js';

export const DIORAMA_CAMERA_DEFAULTS = Object.freeze({
  projection: 'persp',
  fov: 24,
  pitchDeg: 38,
  allowedPitches: Object.freeze([38, 40, 43]),
  heroHeightM: 1.7,
  heroBaseY: 0.035,
  heroRefZ: 0.3,
  targetHeroPct: 0.13,
  targetY: 1.12,
  targetZ: 0.0,
  clampHalfX: 9.5,
  shakeAmp: 0.008,
  shakeHz: 2.2,
});

// WP-4 §0 NPC: 이 작업 범위 밖. LOUNGE_CAR_SPEC §3.1 배치 좌표만 유지(최종 스프라이트는 사용자 아트 수령 후 교체).
export const NPC_ANCHORS = Object.freeze({
  npc_bartender: Object.freeze({ x: -6.0, y: 0.0, z: -2.05, height: 1.7, pose: 'stand' }),
  npc_passenger: Object.freeze({ x: 1.0, y: 0.45, z: -1.9, height: 1.7, pose: 'sit' }),
});

/**
 * 1.7 m 주인공 스프라이트가 정확히 `targetHeroPct`(기본 13%) 화면 높이가 되도록
 * 원근 카메라의 기준 수직 가시 높이(vh)를 이분법으로 계산한다.
 */
export function solveDioramaVh({
  pitchDeg = DIORAMA_CAMERA_DEFAULTS.pitchDeg,
  fov = DIORAMA_CAMERA_DEFAULTS.fov,
  targetHeroPct = DIORAMA_CAMERA_DEFAULTS.targetHeroPct,
  targetY = DIORAMA_CAMERA_DEFAULTS.targetY,
  targetZ = DIORAMA_CAMERA_DEFAULTS.targetZ,
  heroBaseY = DIORAMA_CAMERA_DEFAULTS.heroBaseY,
  heroHeightM = DIORAMA_CAMERA_DEFAULTS.heroHeightM,
  heroZ = DIORAMA_CAMERA_DEFAULTS.heroRefZ,
} = {}) {
  const rad = THREE.MathUtils.degToRad(pitchDeg);
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(fov * 0.5));
  const back = new THREE.Vector3(0, Math.sin(rad), Math.cos(rad));
  const cam = new THREE.PerspectiveCamera(fov, 16 / 9, 0.2, 200);
  const target = new THREE.Vector3(0, targetY, targetZ);
  const foot = new THREE.Vector3();
  const head = new THREE.Vector3();

  let lo = 4.0;
  let hi = 28.0;
  for (let i = 0; i < 36; i++) {
    const mid = (lo + hi) * 0.5;
    const dist = mid / (2 * tanHalf);
    cam.position.copy(target).addScaledVector(back, dist);
    cam.lookAt(target);
    cam.updateMatrixWorld(true);
    foot.set(0, heroBaseY, heroZ).project(cam);
    head.set(0, heroBaseY + heroHeightM, heroZ).project(cam);
    const pct = Math.abs(head.y - foot.y) * 0.5;
    if (pct > targetHeroPct) lo = mid;
    else hi = mid;
  }
  return Number(((lo + hi) * 0.5).toFixed(3));
}

/**
 * 스토리 디오라마 전용 원근 카메라 컨트롤러.
 * - `getPose()`로 컷신 s1 0.5 s 이징 전환의 시작 포즈를 읽을 수 있다.
 * - 프레임당 벡터 할당 0.
 */
export function createDioramaCameraController(options = {}, shot = null) {
  const pitchDeg = Number.isFinite(options.pitchDeg)
    ? THREE.MathUtils.clamp(options.pitchDeg, 30, 48)
    : DIORAMA_CAMERA_DEFAULTS.pitchDeg;
  const fov = Number.isFinite(options.fov) ? options.fov : DIORAMA_CAMERA_DEFAULTS.fov;
  const targetHeroPct = options.targetHeroPct ?? DIORAMA_CAMERA_DEFAULTS.targetHeroPct;
  const targetY = options.targetY ?? DIORAMA_CAMERA_DEFAULTS.targetY;
  const targetZ = options.targetZ ?? DIORAMA_CAMERA_DEFAULTS.targetZ;
  const vh = Number.isFinite(options.vh) && options.vh > 0
    ? options.vh
    : solveDioramaVh({ pitchDeg, fov, targetHeroPct, targetY, targetZ });

  const camera = new THREE.PerspectiveCamera(fov, 16 / 9, 0.25, 220);
  const target = new THREE.Vector3(0, targetY, targetZ);
  const rad = THREE.MathUtils.degToRad(pitchDeg);
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(fov * 0.5));
  const distance = vh / (2 * tanHalf);
  const back = new THREE.Vector3(0, Math.sin(rad), Math.cos(rad));

  let followX = null;
  let clockSec = 0;
  let reducedMotion = Boolean(options.reducedMotion);

  function resize(w, h) {
    camera.aspect = Math.max(1, w) / Math.max(1, h);
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  function frame(player, dt = 0, opts = {}) {
    if (opts.reducedMotion !== undefined) reducedMotion = Boolean(opts.reducedMotion);
    const rawX = shot?.focus?.x ?? player?.x ?? 0;
    const clampedWantedX = THREE.MathUtils.clamp(rawX, -DIORAMA_CAMERA_DEFAULTS.clampHalfX, DIORAMA_CAMERA_DEFAULTS.clampHalfX);

    if (dt > 0 && !opts.fixedTime && !shot?.focus) {
      if (followX === null) followX = clampedWantedX;
      const blend = Math.min(1, dt * 4.5);
      followX += (clampedWantedX - followX) * blend;
    } else {
      followX = clampedWantedX;
    }

    let swayY = 0;
    if (dt > 0 && !opts.fixedTime && !reducedMotion) {
      clockSec += dt;
      swayY = Math.sin(clockSec * Math.PI * 2 * DIORAMA_CAMERA_DEFAULTS.shakeHz) * DIORAMA_CAMERA_DEFAULTS.shakeAmp;
    }

    target.set(followX, targetY + swayY * 0.5, targetZ);
    camera.position.copy(target).addScaledVector(back, distance);
    camera.position.y += swayY;
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
  }

  /**
   * 컷신 s1(디오라마 → 3인칭 뒤 0.5 s 이징)에서 소비하는 표준 카메라 포즈 스냅샷.
   */
  function getPose() {
    camera.updateMatrixWorld(true);
    return {
      projection: 'persp',
      position: camera.position.toArray(),
      target: target.toArray(),
      quaternion: camera.quaternion.toArray(),
      fov: camera.fov,
      pitchDeg,
      vh,
      distance: Number(distance.toFixed(3)),
      aspect: Number(camera.aspect.toFixed(4)),
      near: camera.near,
      far: camera.far,
    };
  }

  return {
    camera,
    target,
    get vh() { return vh; },
    get pitchDeg() { return pitchDeg; },
    get fov() { return fov; },
    get distance() { return distance; },
    resize,
    frame,
    getPose,
  };
}

/**
 * 디오라마 전용 경량 PMREM 환경맵(달빛 청색 외광 + 호박색 실내 반사원).
 * HemisphereLight 없이도 짙은 녹색 외피·황동 트림·설원·실내 목재가 자연스럽게 읽히도록 구성한다.
 */
function createDioramaEnvironmentMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x13263a);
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

  // 천장 따뜻한 호박색 샹들리에 반사원 3개(중앙·바·서재)
  addPanel(4.6, 2.5, 0xffd08c, [0, 5.5, 0], 0, Math.PI * 0.5);
  addPanel(3.4, 2.0, 0xffbc68, [-6, 5.2, -0.4], 0, Math.PI * 0.5);
  addPanel(3.4, 2.0, 0xffbc68, [6, 5.2, -0.4], 0, Math.PI * 0.5);

  // 앞(+Z)과 뒤(-Z) 차가운 달빛 설원 반사원 (외형 짙은 녹색 #1f3a2e·황동·철제 대차가 선명히 읽힘)
  addPanel(22, 7.0, 0x6ba6cf, [0, 2.6, -8.0], 0, 0);
  addPanel(22, 6.8, 0x6296bc, [0, 2.4, 8.2], Math.PI, 0);

  // 하단 따뜻한 마호가니/설원 혼합 바운스
  addPanel(20, 12, 0x2d241d, [0, -4.0, 0], 0, -Math.PI * 0.5);

  const renderTarget = pmrem.fromScene(envScene, 0.04);
  for (const d of disposables) d.dispose();
  pmrem.dispose();

  return {
    texture: renderTarget.texture,
    dispose() {
      renderTarget.dispose();
    },
  };
}

/**
 * 디오라마 실시간 조명 리그 (씬 전체 isLight ≤ 3 엄수!).
 * 1) 달빛 방향광(청색 #84bde4) — 설원·지붕 눈·침엽수·짙은 녹색 외피·대차·레일
 * 2) 메인 샹들리에 호박 점광원(#ffa844) — 중앙 라운지·주인공·소파·서재
 * 3) 보조 호박 점광원(#ffba62) — 바·좌측 라운지 (low에서 꺼서 총 2개 유지)
 * (HemisphereLight 없음 → window.NightExpress.metrics().lights ≤ 3 보장!)
 */
function createDioramaLighting(scene, preset = 'mid') {
  const group = new THREE.Group();
  group.name = 'ne_diorama_lighting';

  const moon = new THREE.DirectionalLight(0x84bde4, 1.65);
  moon.position.set(8.0, 16.5, 11.0);
  moon.shadow.mapSize.set(1024, 1024);
  moon.shadow.camera.left = -16;
  moon.shadow.camera.right = 16;
  moon.shadow.camera.top = 10;
  moon.shadow.camera.bottom = -10;
  moon.shadow.camera.near = 2;
  moon.shadow.camera.far = 48;
  moon.shadow.bias = -0.0005;
  group.add(moon);

  // 메인 샹들리에 호박 점광원
  const amberMain = new THREE.PointLight(0xffa844, 24.0, 16.0, 1.42);
  amberMain.position.set(0.6, 2.60, -0.05);
  group.add(amberMain);

  // 보조 호박 점광원 (바/좌측 구간)
  const amberAccent = new THREE.PointLight(0xffba62, 16.0, 13.0, 1.42);
  amberAccent.position.set(-6.0, 2.45, -0.20);
  group.add(amberAccent);

  scene.add(group);

  let currentPreset = preset;
  function setQuality(nextPreset = 'mid') {
    currentPreset = nextPreset;
    const isHigh = nextPreset === 'high';
    const isLow = nextPreset === 'low';
    moon.castShadow = isHigh;
    amberAccent.visible = !isLow;
    amberMain.intensity = isLow ? 27.0 : 24.0;
    moon.intensity = isLow ? 1.75 : 1.65;
  }

  function countActiveLights() {
    let n = 0;
    if (moon.visible) n++;
    if (amberMain.visible) n++;
    if (amberAccent.visible) n++;
    return n;
  }

  setQuality(preset);

  return {
    group,
    moon,
    amberMain,
    amberAccent,
    setQuality,
    get realtimeLightCount() { return countActiveLights(); },
    dispose() {
      group.removeFromParent();
    },
  };
}

/**
 * 스토리 객차 옆 단면 디오라마 원클릭 적용기 (`?look=1&diorama=1`).
 */
export async function applyStoryDiorama(scene, renderer, lounge, options = {}) {
  const preset = options.preset ?? 'mid';
  const reducedMotion = Boolean(options.reducedMotion);
  const queryOpts = options.options ?? {};

  // 기존 임시/lounge-look 조명·배경판을 정리해 실시간 라이트 ≤ 3 및 드로콜 중복을 방지한다
  if (options.look?.outsidePlate?.group) {
    options.look.outsidePlate.group.visible = false;
  }
  if (options.look?.lighting?.group) {
    options.look.lighting.group.removeFromParent();
  }
  for (const child of scene.children.filter(c => c.isLight)) {
    scene.remove(child);
  }

  // 렌더러 톤매핑·색공간 설정
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = options.exposure ?? 1.18;
  renderer.shadowMap.enabled = preset === 'high';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // 배경·원거리 선형 안개(카메라→객차 24~28 m 구간은 0% 안개, 객차 뒤 침엽수 30~82 m만 안개 처리)
  const prevBackground = scene.background;
  const prevFog = scene.fog;
  const prevEnv = scene.environment;
  scene.background = new THREE.Color(DIORAMA_ENV_PALETTE.skyZenith);
  scene.fog = new THREE.Fog(DIORAMA_ENV_PALETTE.fogColor, 30, 82);

  const envMap = createDioramaEnvironmentMap(renderer);
  scene.environment = envMap.texture;

  const lighting = createDioramaLighting(scene, preset);

  // 단면 쉘 + car_exterior_X_BLOCKOUT.glb 대차·이웃 객차·roof_panel
  const shell = await createDioramaShell(lounge, { exteriorUrl: options.exteriorUrl });
  scene.add(shell.root);

  // 설원 + 선로 + 침목 + 4겹 시차 침엽수 + 밤하늘
  const env = createDioramaEnvironment({
    speed: options.speed ?? 4.2,
    preset,
    reducedMotion,
    seed: queryOpts.seed ?? 842197,
  });
  scene.add(env.group);

  // 눈송이(mid 200 / high 400 / low 0) + 증기 2줄기 + 램프 글로 + 호박 빛 웅덩이
  const fx = createDioramaFx({
    speed: options.speed ?? 4.2,
    preset,
    reducedMotion,
    seed: queryOpts.seed ?? 20261209,
  });
  scene.add(fx.group);

  // 디오라마 전용 원근 카메라 (FOV 24°, 피치 38° 시작, 주인공 13%, getPose() 제공)
  const camCtrl = createDioramaCameraController({
    pitchDeg: queryOpts.pitch ?? DIORAMA_CAMERA_DEFAULTS.pitchDeg,
    fov: queryOpts.fov ?? DIORAMA_CAMERA_DEFAULTS.fov,
    vh: queryOpts.vh ?? null,
    targetHeroPct: DIORAMA_CAMERA_DEFAULTS.targetHeroPct,
    reducedMotion,
  }, options.shot ?? null);

  // 저가형 1패스 틸트시프트 (?q=low에서는 자동 바이패스)
  const tiltShift = createTiltShiftPass(renderer, { preset });

  let currentPreset = preset;
  let lastViewportW = Math.max(1, renderer.domElement.clientWidth || 1366);
  let lastViewportH = Math.max(1, renderer.domElement.clientHeight || 768);

  function setQuality(nextPreset = 'mid') {
    currentPreset = nextPreset;
    lighting.setQuality(nextPreset);
    env.setQuality(nextPreset);
    fx.setQuality(nextPreset);
    tiltShift.setQuality(nextPreset);
    renderer.shadowMap.enabled = nextPreset === 'high';
  }

  function resize(w, h, pixelRatio = renderer.getPixelRatio()) {
    lastViewportW = Math.max(1, w);
    lastViewportH = Math.max(1, h);
    camCtrl.resize(lastViewportW, lastViewportH);
    fx.setPixelRatio(pixelRatio);
    tiltShift.resize();
  }

  function update(dt = 0, player = null, opts = {}) {
    if (opts.reducedMotion !== undefined) {
      env.setReducedMotion(opts.reducedMotion);
      fx.setReducedMotion(opts.reducedMotion);
    }
    shell.enforceNearwallHidden();
    const simDt = opts.fixedTime ? 0 : dt;
    env.update(simDt);
    fx.update(simDt);
    camCtrl.frame(player, dt, opts);
  }

  function render() {
    tiltShift.render(scene, camCtrl.camera);
  }

  function measureP1(w = lastViewportW, h = lastViewportH) {
    return shell.measureP1(camCtrl.camera, w, h);
  }

  function stats() {
    return {
      active: true,
      preset: currentPreset,
      pitchDeg: camCtrl.pitchDeg,
      fov: camCtrl.fov,
      vh: camCtrl.vh,
      realtimeLightCount: lighting.realtimeLightCount,
      snowflakeCount: fx.snowflakeCount,
      steamEnabled: fx.steamEnabled,
      tiltShiftEnabled: tiltShift.enabled,
      roofPanelVisible: shell.isRoofPanelVisible(),
      exteriorGlbHasRoofPanel: shell.exteriorGlbHasRoofPanel,
      velvetPatchedCount: shell.velvetPatchedCount,
      activeTrees: env.activeTrees,
      npcAnchors: NPC_ANCHORS,
    };
  }

  function dispose() {
    tiltShift.dispose();
    fx.dispose();
    env.dispose();
    shell.dispose();
    lighting.dispose();
    envMap.dispose();
    scene.background = prevBackground;
    scene.fog = prevFog;
    scene.environment = prevEnv;
  }

  return {
    camera: camCtrl.camera,
    target: camCtrl.target,
    get vh() { return camCtrl.vh; },
    get pitchDeg() { return camCtrl.pitchDeg; },
    getPose: camCtrl.getPose,
    roofPanel: shell.roofPanel,
    setRoofPanelVisible: shell.setRoofPanelVisible,
    isRoofPanelVisible: shell.isRoofPanelVisible,
    npcAnchors: NPC_ANCHORS,
    measureP1,
    setQuality,
    resize,
    update,
    render,
    stats,
    dispose,
  };
}
