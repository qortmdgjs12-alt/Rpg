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

export const CAMERA_MATRIX = Object.fromEntries([
  ['C1', 'ortho', 18], ['C2', 'ortho', 22], ['C3', 'ortho', 38], ['C4', 'ortho', 43],
  ['C5', 'ortho', 48], ['C6', 'persp', 22], ['C7', 'persp', 38], ['C8', 'persp', 43],
].map(([id, projection, pitchDeg]) => [
  id, { id, projection, pitchDeg, fov: projection === 'persp' ? 24 : null,
    vh: normalizedVhForPitch(pitchDeg, projection) },
]));

export const DEFAULT_EXPLORE_PROFILE = {
  mode: 'explore',
  pitchDeg: 43,
  vh: CAMERA_MATRIX.C4.vh,
  projection: 'ortho',
  fov: 24,
  deadzone: { x: 0.30, y: 0.15 },
  clampRect: { xMin: -10.0, xMax: 10.0 },
  carWidth: 4.9,
  safeInsets: { l: 0.0, r: 0.0, t: 0.0, b: 0.40 },
  lookAhead: 0.8,
  shake: { amp: 0.01, hz: 2.5, reduced: false },
};

/** View height for a 1.7 m upright sprite at the F1 focus, targeting 19% of the viewport. */
export function normalizedVhForPitch(pitchDeg, projection = 'ortho', fov = 24, bottomInset = 0.4) {
  const angle = THREE.MathUtils.degToRad(pitchDeg);
  const height = 1.7 * Math.cos(angle);
  const depth = projection === 'persp'
    ? 2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)) * 1.7 * Math.sin(angle)
    : 0;
  // Perspective magnifies the head relative to the feet. Include the vertical framing offset.
  return Number(((height + depth * 0.2 * bottomInset) / 0.19 + depth).toFixed(2));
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
function followDeadzone(current, target, halfWidth, blend) {
  const delta = target - current;
  return current + Math.sign(delta) * Math.max(0, Math.abs(delta) - halfWidth) * blend;
}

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
  const baseVh = normalizedVhForPitch(pitchDeg, projection, fov, options.safeInsets?.b);
  const vh = options.vh ?? ({ explore: baseVh, combat: 10.8, boss: 13.8 }[mode] ?? baseVh);

  const carL = car?.interior?.size?.l ?? 20.0;
  const carW = car?.interior?.size?.w ?? options.carWidth ?? 4.9;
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
  let followZ = null;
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

    // Follow only the part of the target movement outside the deadzone on each axis.
    const tracking = dt > 0 && !shot?.focus;
    const facing = player.dir === 'l' ? -1 : player.dir === 'r' ? 1 : 0;
    const ahead = tracking && player.moving ? facing * profile.lookAhead : 0;
    const wantedX = focus.x + ahead;
    const wantedZ = focus.z ?? 0;
    if (tracking) {
      const blend = Math.min(1, dt * 6);
      followX = followDeadzone(followX ?? wantedX, wantedX, visibleWidth * profile.deadzone.x / 2, blend);
      const groundProjection = Math.sin(angle);
      const deadDepth = groundProjection > 0 ? vh * profile.deadzone.y / (2 * groundProjection) : Infinity;
      followZ = followDeadzone(followZ ?? wantedZ, wantedZ, deadDepth, blend);
    } else {
      followX = wantedX;
      followZ = wantedZ;
    }

    // 2) 객차 끝 void 노출 0 클램프
    const clampedX = opts.disableClamp
      ? followX
      : (minX > maxX ? (minX + maxX) / 2 : THREE.MathUtils.clamp(followX, minX, maxX));
    followX = clampedX;

    // 3) safeInsets 기반 42% 수직 오프셋 + 열차 미세 흔들림(저감 옵션 존중)
    const vOffset = vh * verticalOffsetRatio(profile.safeInsets);
    target.set(clampedX, focus.y ?? 0, followZ).addScaledVector(up, vOffset);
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
  const ctrl = createTrainCameraController(p, null, { focus: { x: targetX, y: targetY, z: targetZ } });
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
