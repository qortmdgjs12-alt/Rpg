/**
 * Night Express — 단일 카메라 컨트롤러 및 프로파일 (Antigravity 소유).
 *
 * 계약: docs/train/CONTRACTS.md (§1 CameraProfile, §3)
 * 사양: train/specs/CAPTURE_SPEC.md (§4 C1~C8 매트릭스, §5 클램프/42% 오프셋/데드존/look-ahead/흔들림)
 *
 * AG-4/AG-5 단일화 인터페이스:
 * - Codex의 stage.js(createFixtureCamera)를 대체할 수 있는 `createTrainCameraController(options, car, shot)` 제공.
 * - `deadzone`, `lookAhead`, `safeInsets`, `shake(reduced 지원)`, 원근 `depthMargin` 반영 `voidExposed`,
 *   피치 기반 `shouldHideNearwallUpper(pitchDeg)`를 모두 구현.
 */
import * as THREE from '../../../hd2d/vendor/three/three.module.min.js';

export const CAMERA_MATRIX = {
  C1: { id: 'C1', projection: 'ortho', pitchDeg: 18, vh: 8.94, fov: null },
  C2: { id: 'C2', projection: 'ortho', pitchDeg: 22, vh: 8.88, fov: null },
  C3: { id: 'C3', projection: 'ortho', pitchDeg: 38, vh: 8.24, fov: null },
  C4: { id: 'C4', projection: 'ortho', pitchDeg: 43, vh: 7.90, fov: null },
  C5: { id: 'C5', projection: 'ortho', pitchDeg: 48, vh: 7.50, fov: null },
  C6: { id: 'C6', projection: 'persp', pitchDeg: 22, vh: 8.88, fov: 24 },
  C7: { id: 'C7', projection: 'persp', pitchDeg: 38, vh: 8.24, fov: 24 },
  C8: { id: 'C8', projection: 'persp', pitchDeg: 43, vh: 7.90, fov: 24 },
};

export const DEFAULT_EXPLORE_PROFILE = {
  mode: 'explore',
  pitchDeg: 43,
  vh: 7.90,
  projection: 'ortho',
  fov: 24,
  deadzone: { x: 0.30, y: 0.15 },
  clampRect: { xMin: -10.0, xMax: 10.0 },
  carWidth: 4.9,
  safeInsets: { l: 0.0, r: 0.0, t: 0.0, b: 0.40 },
  lookAhead: 0.8,
  shake: { amp: 0.01, hz: 2.5, reduced: false },
};

/**
 * 피치에 따른 19% 주인공 화면 높이 정규화 vh 근사값 (CAPTURE_SPEC §4).
 */
export function normalizedVhForPitch(pitchDeg) {
  const rad = THREE.MathUtils.degToRad(Math.max(0, pitchDeg - 15));
  const spriteFactor = Math.cos(rad);
  return Number(((1.7 * spriteFactor) / 0.19).toFixed(2));
}

/**
 * 가까운 벽 상부(nearwall_upper) 절개 여부 판단.
 * - 카메라가 객차 외부(+Z)에서 내부를 바라보므로 정면 투영(pitchDeg >= 10°)에서
 *   nearwall_upper가 내부를 가릴 때만 숨긴다(항상 true 하드코딩 제거, AG-4).
 */
export function shouldHideNearwallUpper(pitchDeg, cameraZ = 20, nearWallZ = 2.45) {
  return cameraZ > nearWallZ && pitchDeg >= 10;
}

/**
 * safeInsets.b(하단 UI 안전 영역)에 따른 수직 타깃 오프셋 비율.
 * 하단 40% UI 회피 -> 주인공 상단 42% 배치(= 중심 대비 -0.08 * vh).
 */
function verticalOffsetRatio(safeInsets) {
  const bottom = safeInsets?.b ?? 0.40;
  return -0.2 * bottom;
}

/**
 * Codex `createFixtureCamera(options, car, shot)`와 호환되는 단일 카메라 컨트롤러 (AG-5).
 */
export function createTrainCameraController(options = {}, car = null, shot = null) {
  const pitchDeg = options.pitch ?? options.pitchDeg ?? DEFAULT_EXPLORE_PROFILE.pitchDeg;
  const projection = options.projection ?? options.proj ?? DEFAULT_EXPLORE_PROFILE.projection;
  const mode = options.mode ?? DEFAULT_EXPLORE_PROFILE.mode;
  const fov = options.fov ?? DEFAULT_EXPLORE_PROFILE.fov;
  const defaultVhMap = { 18: 8.94, 22: 8.88, 38: 8.24, 43: 7.90, 48: 7.50 };
  const baseVh = defaultVhMap[pitchDeg] ?? normalizedVhForPitch(pitchDeg);
  const vh = options.vh ?? ({ explore: baseVh, combat: 10.8, boss: 13.8 }[mode] ?? baseVh);

  const carL = car?.interior?.size?.l ?? 20.0;
  const carW = car?.interior?.size?.w ?? 4.9;
  const profile = {
    ...DEFAULT_EXPLORE_PROFILE,
    ...options,
    mode,
    pitchDeg,
    projection,
    fov,
    vh,
    carWidth: carW,
    clampRect: options.clampRect ?? { xMin: -carL * 0.5, xMax: carL * 0.5 },
    deadzone: { ...DEFAULT_EXPLORE_PROFILE.deadzone, ...(options.deadzone || {}) },
    safeInsets: { ...DEFAULT_EXPLORE_PROFILE.safeInsets, ...(options.safeInsets || {}) },
    shake: { ...DEFAULT_EXPLORE_PROFILE.shake, ...(options.shake || {}) },
  };

  const perspective = projection === 'persp';
  const camera = perspective
    ? new THREE.PerspectiveCamera(fov, 1, 0.1, 160)
    : new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 160);
  camera.userData.profile = profile;

  const angle = THREE.MathUtils.degToRad(pitchDeg);
  const tangent = Math.tan(THREE.MathUtils.degToRad(fov) * 0.5);
  const distance = perspective ? vh / (2 * tangent) : 32.0;
  const back = new THREE.Vector3(0, Math.sin(angle), Math.cos(angle));
  const up = new THREE.Vector3(0, Math.cos(angle), -Math.sin(angle));
  const target = new THREE.Vector3();

  let aspect = 1;
  let followX = null;
  let clockSec = 0;

  function resize(w, h) {
    aspect = w / Math.max(1, h);
    if (perspective) {
      camera.aspect = aspect;
      camera.fov = fov;
    } else {
      camera.left = (-vh * aspect) * 0.5;
      camera.right = (vh * aspect) * 0.5;
      camera.top = vh * 0.5;
      camera.bottom = -vh * 0.5;
    }
    camera.updateProjectionMatrix();
  }

  /**
   * player: { x, z, dir?, moving? }, dt?: number (캡처 고정 시 0 또는 생략)
   */
  function frame(player, dt = 0, opts = {}) {
    const focus = shot?.focus ?? { x: player.x, y: 0, z: shot?.z ?? player.z ?? 0 };
    const depthMargin = perspective ? carW * Math.cos(angle) * tangent : 0;
    const halfVis = (vh * 0.5 + depthMargin) * aspect;
    const visibleWidth = halfVis * 2;
    const minX = profile.clampRect.xMin + halfVis;
    const maxX = profile.clampRect.xMax - halfVis;

    // 1) deadzone & lookAhead 추적 (실시간 이동 시 dt > 0, 정지 캡처 시 즉시 위치)
    let desiredX = focus.x;
    if (dt > 0 && !shot?.focus) {
      const dirSign = player.dir === 'l' ? -1 : player.dir === 'r' ? 1 : 0;
      const ahead = player.moving ? dirSign * profile.lookAhead : 0;
      const targetWithAhead = focus.x + ahead;
      if (followX === null) followX = targetWithAhead;
      const dzHalf = visibleWidth * profile.deadzone.x * 0.5;
      const delta = targetWithAhead - followX;
      if (Math.abs(delta) > dzHalf) {
        followX += (delta - Math.sign(delta) * dzHalf) * Math.min(1, dt * 6);
      }
      desiredX = followX;
    } else {
      followX = desiredX;
    }

    // 2) 객차 끝 void 노출 0 클램프
    const clampedX = opts.disableClamp
      ? desiredX
      : (minX > maxX ? 0.0 : THREE.MathUtils.clamp(desiredX, minX, maxX));

    // 3) safeInsets 기반 42% 수직 오프셋 + 열차 미세 흔들림(저감 옵션 존중)
    const vOffset = vh * verticalOffsetRatio(profile.safeInsets);
    target.set(clampedX, focus.y ?? 0, focus.z ?? 0).addScaledVector(up, vOffset);
    camera.position.copy(target).addScaledVector(back, distance);

    if (dt > 0 && profile.shake && !profile.shake.reduced && profile.shake.amp > 0) {
      clockSec += dt;
      const s = Math.sin(clockSec * Math.PI * 2 * profile.shake.hz) * profile.shake.amp;
      camera.position.y += s;
      target.y += s * 0.5;
    }

    camera.lookAt(target);
    camera.updateMatrixWorld(true);

    const carLen = profile.clampRect.xMax - profile.clampRect.xMin;
    const voidExposed = visibleWidth > carLen + 0.01
      || (clampedX - halfVis) < profile.clampRect.xMin - 0.05
      || (clampedX + halfVis) > profile.clampRect.xMax + 0.05;

    return {
      clampedX,
      visibleWidth,
      depthMargin,
      dist: distance,
      voidExposed,
      hideNearwallUpper: shouldHideNearwallUpper(pitchDeg, camera.position.z, carW * 0.5),
    };
  }

  return {
    camera,
    target,
    vh,
    profile,
    resize,
    frame,
    shouldHideNearwallUpper: () => shouldHideNearwallUpper(pitchDeg, camera.position.z, carW * 0.5),
  };
}

/** 하위 호환 래퍼 */
export function createTrainCamera(profile, aspect) {
  const ctrl = createTrainCameraController(profile);
  ctrl.resize(aspect * 1000, 1000);
  return ctrl.camera;
}

/** 하위 호환 래퍼 */
export function applyTrainCameraPose(camera, targetX, targetY, targetZ, aspect, options = {}) {
  const p = camera.userData.profile || DEFAULT_EXPLORE_PROFILE;
  const ctrl = createTrainCameraController(p);
  ctrl.resize(aspect * 1000, 1000);
  const info = ctrl.frame({ x: targetX, z: targetZ }, 0, options);
  camera.position.copy(ctrl.camera.position);
  camera.quaternion.copy(ctrl.camera.quaternion);
  if (camera.isOrthographicCamera) {
    camera.left = ctrl.camera.left;
    camera.right = ctrl.camera.right;
    camera.top = ctrl.camera.top;
    camera.bottom = ctrl.camera.bottom;
  } else {
    camera.aspect = ctrl.camera.aspect;
    camera.fov = ctrl.camera.fov;
  }
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  return {
    ...info,
    shouldHideNearwallUpper: info.hideNearwallUpper,
  };
}
