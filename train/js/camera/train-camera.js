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

export const MAX_ZOOM_RATE_PER_SEC = 0.08; // CONTRACTS.md §3: 암전 없는 전환 줌 변화율 ≤ 8%/s

export const MODE_CAMERA_DEFAULTS = Object.freeze({
  explore: Object.freeze({
    targetHeightPct: 0.19,
    minHeightPct: 0.16,
    maxHeightPct: 0.22,
    deadzone: Object.freeze({ x: 0.30, y: 0.15 }),
    lookAhead: 0.8,
    shake: Object.freeze({ amp: 0.01, hz: 2.5 }),
  }),
  combat: Object.freeze({
    targetHeightPct: 0.145,
    minHeightPct: 0.12,
    maxHeightPct: 0.17,
    deadzone: Object.freeze({ x: 0.18, y: 0.18 }),
    lookAhead: 0.4,
    shake: Object.freeze({ amp: 0.03, hz: 6.0 }),
  }),
  boss: Object.freeze({
    targetHeightPct: 0.125,
    minHeightPct: 0.11,
    maxHeightPct: 0.15,
    deadzone: Object.freeze({ x: 0.16, y: 0.16 }),
    lookAhead: 0.35,
    shake: Object.freeze({ amp: 0.03, hz: 6.0 }),
  }),
});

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

/** View height for a 1.7 m upright sprite targeting targetHeightPct (default 19%). */
export function normalizedVhForPitch(pitchDeg, projection = 'ortho', fov = 24, bottomInset = 0.4, targetHeightPct = 0.19) {
  const angle = THREE.MathUtils.degToRad(pitchDeg);
  const height = 1.7 * Math.cos(angle);
  const depth = projection === 'persp'
    ? 2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)) * 1.7 * Math.sin(angle)
    : 0;
  // Perspective magnifies the head relative to the feet. Include the vertical framing offset.
  return Number(((height + depth * 0.2 * bottomInset) / targetHeightPct + depth).toFixed(2));
}

/**
 * CONTRACTS.md §3 줌 변화율 제한(≤ 8%/s) 적용.
 * 암전(0.6s) 중 객차 교체 프레임의 명시적 스냅 예외를 제외한 모든 줌 변화는 이 제한을 따른다.
 */
export function applyZoomRateLimit(currentVh, targetVh, dt, maxRatePerSec = MAX_ZOOM_RATE_PER_SEC) {
  if (!(dt > 0) || !(currentVh > 0) || !(targetVh > 0) || Math.abs(targetVh - currentVh) < 1e-6) {
    return currentVh;
  }
  const maxFactor = Math.pow(1 + Math.max(0, maxRatePerSec), dt);
  return THREE.MathUtils.clamp(targetVh, currentVh / maxFactor, currentVh * maxFactor);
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

function defaultVhForMode(mode, pitchDeg, projection, fov, bottomInset, car = null) {
  const carProfileVh = car?.cameraProfiles?.[mode]?.vh;
  if (Number.isFinite(carProfileVh) && carProfileVh > 0) return carProfileVh;
  if (mode === 'explore') return normalizedVhForPitch(pitchDeg, projection, fov, bottomInset, 0.19);
  if (mode === 'combat') return normalizedVhForPitch(pitchDeg, projection, fov, bottomInset, 0.145);
  if (mode === 'boss') return normalizedVhForPitch(pitchDeg, projection, fov, bottomInset, 0.125);
  return normalizedVhForPitch(pitchDeg, projection, fov, bottomInset, 0.19);
}

/**
 * Codex `createFixtureCamera(options, car, shot)`와 호환되는 단일 카메라 컨트롤러 (AG-5).
 * - CONTRACTS.md §3: 암전 없는 모드 전환/자동 줌 변화율 ≤ 8%/s 이징
 * - COMBAT_CAR_SPEC.md §3.1·§3.2 P3: 암전(0.6s) 객차 교체 프레임(`blackout: true` 또는 `inBlackout: true`)에 한해
 *   `explore → combat` 즉시 스냅을 허용한다. 암전 플래그 없는 `snap: true`는 차단하고 ≤ 8%/s로 이징한다.
 */
export function createTrainCameraController(options = {}, car = null, shot = null) {
  const pitchDeg = options.pitch ?? options.pitchDeg ?? DEFAULT_EXPLORE_PROFILE.pitchDeg;
  const projection = options.projection ?? options.proj ?? DEFAULT_EXPLORE_PROFILE.projection;
  const initialMode = Object.hasOwn(MODE_CAMERA_DEFAULTS, options.mode) ? options.mode : DEFAULT_EXPLORE_PROFILE.mode;
  const fov = options.fov ?? DEFAULT_EXPLORE_PROFILE.fov;
  const modeCfg = MODE_CAMERA_DEFAULTS[initialMode];
  const initialBottomInset = options.safeInsets?.b ?? DEFAULT_EXPLORE_PROFILE.safeInsets.b;
  const initialVh = options.vh ?? defaultVhForMode(initialMode, pitchDeg, projection, fov, initialBottomInset, car);

  let carL = car?.interior?.size?.l ?? 20.0;
  let carW = car?.interior?.size?.w ?? options.carWidth ?? 4.9;
  const profile = {
    ...DEFAULT_EXPLORE_PROFILE,
    ...options,
    mode: initialMode,
    pitchDeg,
    projection,
    fov,
    vh: initialVh,
    carWidth: carW,
    clampRect: options.clampRect ?? { xMin: -carL * 0.5, xMax: carL * 0.5 },
    deadzone: { ...modeCfg.deadzone, ...(options.deadzone || {}) },
    lookAhead: options.lookAhead ?? modeCfg.lookAhead,
    safeInsets: { ...DEFAULT_EXPLORE_PROFILE.safeInsets, ...(options.safeInsets || {}) },
    shake: { ...modeCfg.shake, reduced: false, ...(options.shake || {}) },
  };

  const perspective = projection === 'persp';
  const camera = perspective
    ? new THREE.PerspectiveCamera(fov, 1, 0.1, 160)
    : new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 160);
  camera.userData.profile = profile;

  const angle = THREE.MathUtils.degToRad(pitchDeg);
  const tangent = Math.tan(THREE.MathUtils.degToRad(fov) * 0.5);
  const back = new THREE.Vector3(0, Math.sin(angle), Math.cos(angle));
  const up = new THREE.Vector3(0, Math.cos(angle), -Math.sin(angle));
  const target = new THREE.Vector3();

  let currentVh = initialVh;
  let targetVh = initialVh;
  let distance = perspective ? currentVh / (2 * tangent) : 32.0;
  let aspect = 1;
  let viewportW = 1;
  let viewportH = 1;
  let followX = null;
  let followZ = null;
  let clockSec = 0;
  let snappedPending = false;

  function syncProjection() {
    distance = perspective ? currentVh / (2 * tangent) : 32.0;
    profile.vh = currentVh;
    if (perspective) {
      camera.aspect = aspect;
      camera.fov = fov;
    } else {
      camera.left = (-currentVh * aspect) * 0.5;
      camera.right = (currentVh * aspect) * 0.5;
      camera.top = currentVh * 0.5;
      camera.bottom = -currentVh * 0.5;
    }
    camera.updateProjectionMatrix();
  }

  function resize(w, h) {
    viewportW = Math.max(1, w);
    viewportH = Math.max(1, h);
    aspect = viewportW / viewportH;
    syncProjection();
  }

  /**
   * 카메라 모드 전환 (explore | combat | boss).
   * - 암전 교체 프레임(`blackout: true` 또는 `inBlackout: true`, `snap !== false`) → 즉시 스냅 허용(COMBAT_CAR_SPEC §3.1).
   * - 암전 밖에서는 `snap: true`가 들어와도 스냅을 차단(P3)하고 frame()에서 초당 ≤ 8% 이징 적용.
   */
  function setMode(nextMode, opts = {}) {
    const resolvedMode = Object.hasOwn(MODE_CAMERA_DEFAULTS, nextMode) ? nextMode : 'explore';
    const nextDefaults = MODE_CAMERA_DEFAULTS[resolvedMode];
    profile.mode = resolvedMode;
    profile.deadzone = { ...nextDefaults.deadzone, ...(opts.deadzone || {}) };
    profile.lookAhead = opts.lookAhead ?? nextDefaults.lookAhead;
    profile.shake = {
      ...nextDefaults.shake,
      reduced: Boolean(profile.shake?.reduced),
      ...(opts.shake || {}),
    };

    if (opts.car?.interior?.size) {
      carL = opts.car.interior.size.l;
      carW = opts.car.interior.size.w;
      profile.carWidth = carW;
      profile.clampRect = { xMin: -carL * 0.5, xMax: carL * 0.5 };
    } else if (opts.clampRect) {
      profile.clampRect = { ...opts.clampRect };
    }

    targetVh = opts.vh ?? defaultVhForMode(resolvedMode, pitchDeg, projection, fov, profile.safeInsets.b, opts.car ?? null);

    const inBlackout = Boolean(opts.inBlackout || opts.blackout);
    const allowSnap = inBlackout && opts.snap !== false;
    const reason = allowSnap
      ? 'blackout_car_swap'
      : (opts.snap ? 'blocked_outside_blackout' : 'eased');

    if (allowSnap) {
      currentVh = targetVh;
      followX = opts.focus?.x ?? null;
      followZ = opts.focus?.z ?? null;
      snappedPending = true;
      syncProjection();
    }
    return { mode: resolvedMode, currentVh, targetVh, snapped: allowSnap, reason };
  }

  /**
   * player: { x, z, dir?, moving? }, dt?: number (캡처 고정 시 0 또는 생략)
   * opts?: { disableClamp?, enemies?: [{x, z}], blackout?, inBlackout?, snap? }
   */
  function frame(player, dt = 0, opts = {}) {
    const focus = shot?.focus ?? { x: player.x, y: 0, z: shot?.z ?? player.z ?? 0 };
    const modeSpec = MODE_CAMERA_DEFAULTS[profile.mode] || MODE_CAMERA_DEFAULTS.explore;

    // 1) 전투/보스 모드 멀티 타깃(주인공 + 활성 적 전원) 프레이밍 및 자동 줌 목표 산출
    let desiredX = focus.x;
    let desiredZ = focus.z ?? 0;
    let desiredVh = targetVh;
    const enemies = Array.isArray(opts.enemies) ? opts.enemies : null;

    if (profile.mode !== 'explore' && enemies && enemies.length > 0 && !shot?.focus) {
      let minX = focus.x;
      let maxX = focus.x;
      let minZ = desiredZ;
      let maxZ = desiredZ;
      for (const e of enemies) {
        if (!Number.isFinite(e?.x) || !Number.isFinite(e?.z)) continue;
        minX = Math.min(minX, e.x);
        maxX = Math.max(maxX, e.x);
        minZ = Math.min(minZ, e.z);
        maxZ = Math.max(maxZ, e.z);
      }
      desiredX = (minX + maxX) * 0.5;
      desiredZ = (minZ + maxZ) * 0.5;

      // 안전 사각형(좌우 8% 여백 = 가시폭 84%, 상 10% + 하 40% UI = 가시높이 50%)
      const spanX = (maxX - minX) + 2.2;
      const spanZ = (maxZ - minZ) * Math.sin(angle) + 2.2;
      const vhForX = spanX / Math.max(0.5, 0.84 * aspect);
      const vhForZ = spanZ / 0.50;
      const minVh = normalizedVhForPitch(pitchDeg, projection, fov, profile.safeInsets.b, modeSpec.maxHeightPct);
      const maxVh = normalizedVhForPitch(pitchDeg, projection, fov, profile.safeInsets.b, modeSpec.minHeightPct);
      desiredVh = THREE.MathUtils.clamp(Math.max(targetVh, vhForX, vhForZ), minVh, maxVh);
    }

    // 2) 줌 이징(≤ 8%/s) 또는 암전 스냅 예외 적용(P3: 암전 밖 스냅 금지)
    const prevVh = currentVh;
    const inBlackout = Boolean(opts.inBlackout || opts.blackout);
    const snapNow = inBlackout && opts.snap !== false;
    const snapped = snapNow || snappedPending;
    snappedPending = false;

    if (snapNow) {
      currentVh = desiredVh;
      followX = null;
      followZ = null;
    } else if (dt > 0 && Math.abs(desiredVh - currentVh) > 1e-4) {
      currentVh = applyZoomRateLimit(currentVh, desiredVh, dt, MAX_ZOOM_RATE_PER_SEC);
    }
    if (Math.abs(currentVh - prevVh) > 1e-6) {
      syncProjection();
    }
    const zoomRateRatio = dt > 0 && prevVh > 0
      ? Math.abs(currentVh - prevVh) / (prevVh * dt)
      : 0;

    const depthMargin = perspective ? carW * Math.cos(angle) * tangent : 0;
    const halfVis = (currentVh * 0.5 + depthMargin) * aspect;
    const visibleWidth = halfVis * 2;
    const minX = profile.clampRect.xMin + halfVis;
    const maxX = profile.clampRect.xMax - halfVis;

    // 3) 데드존 추적 + lookAhead
    const tracking = dt > 0 && !shot?.focus && !snapped;
    const facing = player.dir === 'l' ? -1 : player.dir === 'r' ? 1 : 0;
    const ahead = tracking && player.moving ? facing * profile.lookAhead : 0;
    const wantedX = desiredX + ahead;
    const wantedZ = desiredZ;
    if (tracking) {
      const blend = Math.min(1, dt * 6);
      followX = followDeadzone(followX ?? wantedX, wantedX, visibleWidth * profile.deadzone.x / 2, blend);
      const groundProjection = Math.sin(angle);
      const deadDepth = groundProjection > 0 ? currentVh * profile.deadzone.y / (2 * groundProjection) : Infinity;
      followZ = followDeadzone(followZ ?? wantedZ, wantedZ, deadDepth, blend);
    } else {
      followX = wantedX;
      followZ = wantedZ;
    }

    // 4) 객차 끝 void 노출 0 클램프
    const clampedX = opts.disableClamp
      ? followX
      : (minX > maxX ? (minX + maxX) / 2 : THREE.MathUtils.clamp(followX, minX, maxX));
    followX = clampedX;

    // 5) safeInsets 기반 42% 수직 오프셋 + 열차 미세 흔들림(저감 옵션 존중)
    const vOffset = currentVh * verticalOffsetRatio(profile.safeInsets);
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
      mode: profile.mode,
      clampedX,
      visibleWidth,
      depthMargin,
      dist: distance,
      currentVh,
      targetVh: desiredVh,
      zoomRateRatio,
      snapped,
      voidExposed,
      hideNearwallUpper: shouldHideNearwallUpper(pitchDeg, camera.position.z, carW * 0.5),
    };
  }

  return {
    camera,
    target,
    get vh() { return currentVh; },
    get targetVh() { return targetVh; },
    profile,
    resize,
    setMode,
    transitionMode: setMode,
    getMode: () => profile.mode,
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
