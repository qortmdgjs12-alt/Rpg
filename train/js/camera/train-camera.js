/**
 * Night Express — 카메라 프로파일 및 투영/클램프 컨트롤러 (Antigravity 소유).
 *
 * 계약: docs/train/CONTRACTS.md (§1 CameraProfile, §3)
 * 사양: train/specs/CAPTURE_SPEC.md (§4 C1~C8 매트릭스, §5 클램프/오프셋)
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
  deadzone: { x: 0.3, y: 0.15 },
  clampRect: { xMin: -10.0, xMax: 10.0 },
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
  // 1.7m 캐릭터 / 0.19 = 8.947m (수평 기준), 피치 투영 계수 반영
  return Number(((1.7 * spriteFactor) / 0.19).toFixed(2));
}

/**
 * 프로파일에 맞는 Three.js 카메라(직교 또는 원근) 생성 및 배치.
 */
export function createTrainCamera(profile, aspect) {
  const p = { ...DEFAULT_EXPLORE_PROFILE, ...profile };
  const vh = p.vh ?? normalizedVhForPitch(p.pitchDeg);
  let camera;
  if (p.projection === 'persp') {
    const fov = p.fov || 24;
    camera = new THREE.PerspectiveCamera(fov, aspect, 0.2, 220);
  } else {
    const halfH = vh * 0.5;
    const halfW = halfH * aspect;
    camera = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.2, 220);
  }
  camera.userData.profile = { ...p, vh };
  return camera;
}

/**
 * 객차 끝 void 노출 0을 보장하는 카메라 X 클램프와 타깃 배치.
 */
export function applyTrainCameraPose(camera, targetX, targetY, targetZ, aspect, options = {}) {
  const p = camera.userData.profile || DEFAULT_EXPLORE_PROFILE;
  const pitchRad = THREE.MathUtils.degToRad(p.pitchDeg);
  const vh = p.vh || 7.9;
  const visibleWidth = vh * aspect;

  let clampedX = targetX;
  if (!options.disableClamp && p.clampRect) {
    const halfVis = visibleWidth * 0.5;
    const minX = p.clampRect.xMin + halfVis;
    const maxX = p.clampRect.xMax - halfVis;
    clampedX = minX > maxX ? 0.0 : THREE.MathUtils.clamp(targetX, minX, maxX);
  }

  // 원근 카메라는 vh가 타깃 거리에서 일치하도록 거리 d = (vh/2) / tan(fov/2) 계산
  const dist = p.projection === 'persp'
    ? (vh * 0.5) / Math.tan(THREE.MathUtils.degToRad((p.fov || 24) * 0.5))
    : 28.0;

  if (p.projection === 'ortho') {
    const halfH = vh * 0.5;
    const halfW = halfH * aspect;
    camera.left = -halfW;
    camera.right = halfW;
    camera.top = halfH;
    camera.bottom = -halfH;
    camera.updateProjectionMatrix();
  } else {
    camera.aspect = aspect;
    camera.fov = p.fov || 24;
    camera.updateProjectionMatrix();
  }

  // +Z(카메라 쪽)에서 -Z(먼 창 벽) 방향으로 pitchDeg 내려다봄
  const camY = targetY + Math.sin(pitchRad) * dist;
  const camZ = targetZ + Math.cos(pitchRad) * dist;
  camera.position.set(clampedX, camY, camZ);
  camera.lookAt(clampedX, targetY, targetZ);
  camera.updateMatrixWorld(true);

  const voidExposed = visibleWidth > (p.clampRect.xMax - p.clampRect.xMin) + 0.01
    || (clampedX - visibleWidth * 0.5) < p.clampRect.xMin - 0.05
    || (clampedX + visibleWidth * 0.5) > p.clampRect.xMax + 0.05;

  return {
    clampedX,
    visibleWidth,
    dist,
    voidExposed,
    shouldHideNearwallUpper: p.pitchDeg >= 16,
  };
}
