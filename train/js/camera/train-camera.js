/**
 * Night Express — 카메라 프로파일 및 투영/클램프 컨트롤러 (Antigravity 소유).
 *
 * 계약: docs/train/CONTRACTS.md (§1 CameraProfile, §3)
 * 사양: train/specs/CAPTURE_SPEC.md (§4 C1~C8 매트릭스, §5 클램프/42% 오프셋)
 * Codex stage.js(createFixtureCamera)의 42% 수직 오프셋(-vh*0.08) 및 원근 깊이 여유와 일치시킨다.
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
 * 프로파일에 맞는 Three.js 카메라(직교 또는 원근) 생성.
 */
export function createTrainCamera(profile, aspect) {
  const p = { ...DEFAULT_EXPLORE_PROFILE, ...profile };
  const vh = p.vh ?? normalizedVhForPitch(p.pitchDeg);
  let camera;
  if (p.projection === 'persp') {
    const fov = p.fov || 24;
    camera = new THREE.PerspectiveCamera(fov, aspect, 0.1, 160);
  } else {
    const halfH = vh * 0.5;
    const halfW = halfH * aspect;
    camera = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 160);
  }
  camera.userData.profile = { ...p, vh };
  return camera;
}

/**
 * 객차 끝 void 노출 0을 보장하는 카메라 X 클램프와 42% 수직 오프셋 타깃 배치.
 */
export function applyTrainCameraPose(camera, targetX, targetY, targetZ, aspect, options = {}) {
  const p = camera.userData.profile || DEFAULT_EXPLORE_PROFILE;
  const pitchRad = THREE.MathUtils.degToRad(p.pitchDeg);
  const vh = p.vh || 7.9;
  const carW = p.carWidth || 4.9;
  const tangent = Math.tan(THREE.MathUtils.degToRad((p.fov || 24) * 0.5));
  const depthMargin = p.projection === 'persp' ? carW * Math.cos(pitchRad) * tangent : 0;
  const halfVis = (vh * 0.5 + depthMargin) * aspect;
  const visibleWidth = halfVis * 2;

  let clampedX = targetX;
  if (!options.disableClamp && p.clampRect) {
    const minX = p.clampRect.xMin + halfVis;
    const maxX = p.clampRect.xMax - halfVis;
    clampedX = minX > maxX ? 0.0 : THREE.MathUtils.clamp(targetX, minX, maxX);
  }

  const dist = p.projection === 'persp' ? vh / (2 * tangent) : 32.0;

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

  // Codex createFixtureCamera와 동일한 up 오프셋(-vh*0.08 -> 주인공 상단 42% 위치)
  const back = new THREE.Vector3(0, Math.sin(pitchRad), Math.cos(pitchRad));
  const up = new THREE.Vector3(0, Math.cos(pitchRad), -Math.sin(pitchRad));
  const target = new THREE.Vector3(clampedX, targetY, targetZ).addScaledVector(up, -vh * 0.08);
  camera.position.copy(target).addScaledVector(back, dist);
  camera.lookAt(target);
  camera.updateMatrixWorld(true);

  const carLen = p.clampRect ? (p.clampRect.xMax - p.clampRect.xMin) : 20.0;
  const voidExposed = visibleWidth > carLen + 0.01
    || (clampedX - halfVis) < p.clampRect.xMin - 0.05
    || (clampedX + halfVis) > p.clampRect.xMax + 0.05;

  return {
    clampedX,
    target,
    visibleWidth,
    dist,
    voidExposed,
    shouldHideNearwallUpper: p.pitchDeg >= 16,
  };
}
