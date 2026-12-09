/**
 * Night Express — 붉은 바닥 대비 경고 텔레그래프 셰이더 (Antigravity 소유).
 *
 * 규약:
 * - train/specs/COMBAT_CAR_SPEC.md §5 (휘도 대비·형태·발광 4층 구조)
 * - train/specs/BOSS_CONTRACT_DRAFT.md §3.4 & REQ-005 총괄 확정안:
 *   shape: 'circle' | 'rect' | 'cone' | 'ring', progress: 'fill' | 'wipe' | 'ring', 단위: 미터(m)
 *
 * 시각 규칙:
 * - ① 채움: 호박 #ffb15e, 불투명도 ≤ 0.25, unlit
 * - ② 외곽 글로: 호박 #ffb15e, 불투명도 ≤ 0.6, 코어 폭의 2배
 * - ③ 외곽 코어: 연금색 #fff1c4, 월드 폭 ≥ 0.06 m (844×390에서도 화면 ≥ 3 px 유지)
 * - ④ 진행 표시: 시간은 색이 아니라 형태(fill / wipe / ring)로 표현
 * - 순수 빨강 금지, 청록(#7fb2c8)은 위험 표시에 사용 금지(안전 구역 전용)
 */
import * as THREE from '../../hd2d/vendor/three/three.module.min.js';

export const TELEGRAPH_SHAPES = Object.freeze({
  circle: 0,
  rect: 1,
  cone: 2,
  ring: 3,
});

export const TELEGRAPH_PROGRESS_MODES = Object.freeze({
  fill: 0,
  wipe: 1,
  ring: 2,
});

export const TELEGRAPH_PALETTE = Object.freeze({
  dangerFill: 0xffb15e,
  dangerCore: 0xfff1c4,
  safeFill: 0x7fb2c8,
  safeCore: 0xd9f2ff,
});

const VERTEX_SHADER = /* glsl */ `
varying vec2 vLocal;

void main() {
  // PlaneGeometry(1, 1)의 local XY (-0.5..+0.5)
  vLocal = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform int uShape;           // 0: circle, 1: rect, 2: cone, 3: ring
uniform int uProgressMode;    // 0: fill, 1: wipe, 2: ring
uniform float uProgress;      // 0..1
uniform vec2 uSize;           // plane world size (width, height) in metres
uniform float uInnerRatio;    // ring innerRadius / outerRadius (0..0.95)
uniform float uHalfAngle;     // cone half angle in radians
uniform float uCoreWidth;     // core border width in metres (>= 0.06)
uniform vec3 uFillColor;      // #ffb15e
uniform vec3 uCoreColor;      // #fff1c4
uniform float uFillAlpha;     // <= 0.25
uniform float uGlowAlpha;     // <= 0.60
uniform float uPriorityBoost; // 먼저 발동하는 텔레그래프 코어 강조 (1.0..1.35)
uniform float uOverlapCoreOnly; // 1.0이면 채움 생략(겹침 대비 유지)
uniform float uReducedMotion;   // 1.0이면 펄스/번쩍임 제거
uniform float uTime;

varying vec2 vLocal;

float sdBox(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

// +X 방향(+local.x)을 향하는 부채꼴(cone) SDF
float sdConeSector(vec2 p, float radius, float halfAngle) {
  float r = length(p);
  float dCircle = r - radius;
  vec2 q = vec2(p.x, abs(p.y));
  vec2 dir = vec2(cos(halfAngle), sin(halfAngle));
  float proj = clamp(dot(q, dir), 0.0, radius);
  float dEdge = length(q - dir * proj);
  float ang = atan(q.y, q.x);
  float insideAngle = step(ang, halfAngle);
  if (insideAngle > 0.5) {
    return max(dCircle, -dEdge);
  }
  return max(dEdge, dCircle);
}

void main() {
  // 월드 미터 좌표 (평면 중심 기준)
  vec2 p = vLocal * uSize;
  float halfW = uSize.x * 0.5;
  float halfH = uSize.y * 0.5;
  float outerR = min(halfW, halfH) - uCoreWidth * 2.5;
  outerR = max(outerR, 0.1);

  float sdf = 1.0;
  float radialNorm = 0.0; // 0(중심/시작) -> 1(외곽/끝)

  if (uShape == 0) {
    // circle
    float r = length(p);
    sdf = r - outerR;
    radialNorm = clamp(r / outerR, 0.0, 1.0);
  } else if (uShape == 1) {
    // rect: 길이는 X(-rectHalfL..+rectHalfL), 폭은 Y(-rectHalfW..+rectHalfW)
    vec2 halfExt = max(vec2(halfW, halfH) - vec2(uCoreWidth * 2.5), vec2(0.08));
    sdf = sdBox(p, halfExt);
    // 진행 방향은 -X(시전자) -> +X(전방)
    radialNorm = clamp((p.x + halfExt.x) / max(0.001, halfExt.x * 2.0), 0.0, 1.0);
  } else if (uShape == 2) {
    // cone: 원점에서 +X로 뻗는 부채꼴
    sdf = sdConeSector(p, outerR, uHalfAngle);
    radialNorm = clamp(length(p) / outerR, 0.0, 1.0);
  } else {
    // ring: innerR..outerR
    float innerR = clamp(uInnerRatio, 0.05, 0.92) * outerR;
    float r = length(p);
    sdf = max(r - outerR, innerR - r);
    radialNorm = clamp((r - innerR) / max(0.001, outerR - innerR), 0.0, 1.0);
  }

  float aa = max(0.012, fwidth(sdf) * 1.25);
  float inside = 1.0 - smoothstep(-aa, aa, sdf);

  // ② 외곽 글로 (코어 폭의 2배 번짐)
  float glowBand = 1.0 - smoothstep(0.0, uCoreWidth * 2.2, abs(sdf));
  // ③ 외곽 코어 (연금색 #fff1c4, 폭 >= 0.06m)
  float coreBand = 1.0 - smoothstep(uCoreWidth * 0.45, uCoreWidth * 0.45 + aa * 1.5, abs(sdf));

  // ④ 진행 표시 (색이 아니라 형태)
  float prog = clamp(uProgress, 0.0, 1.0);
  float progMask = 0.0;
  float progFront = 0.0;
  if (uProgressMode == 0) {
    // fill: 중심/시작에서 바깥으로 차오름
    progMask = inside * (1.0 - smoothstep(prog - aa * 2.0, prog + aa * 2.0, radialNorm));
    progFront = inside * (1.0 - smoothstep(0.0, 0.045, abs(radialNorm - prog)));
  } else if (uProgressMode == 1) {
    // wipe: 시작에서 끝으로 선형 훑기
    float wipeCoord = (uShape == 1)
      ? radialNorm
      : clamp((p.x + outerR) / max(0.001, outerR * 2.0), 0.0, 1.0);
    progMask = inside * (1.0 - smoothstep(prog - aa * 2.0, prog + aa * 2.0, wipeCoord));
    progFront = inside * (1.0 - smoothstep(0.0, 0.04, abs(wipeCoord - prog)));
  } else {
    // ring: 외곽으로 수축/확장하는 선명한 진행 링
    float ringPos = mix(0.15, 0.98, prog);
    progFront = inside * (1.0 - smoothstep(0.0, 0.05, abs(radialNorm - ringPos)));
    progMask = inside * (1.0 - smoothstep(ringPos - aa * 2.0, ringPos + aa * 2.0, radialNorm)) * 0.55;
  }

  // reducedMotion이 꺼져 있을 때만 2 Hz 이하 절제된 숨결(광과민 방지 <= 3 Hz)
  float gentlePulse = (uReducedMotion > 0.5) ? 1.0 : (0.94 + 0.06 * sin(uTime * 10.0));

  float fillAllowed = 1.0 - step(0.5, uOverlapCoreOnly);
  float fillA = inside * fillAllowed * (uFillAlpha * 0.55 + uFillAlpha * 0.45 * progMask);
  float glowA = glowBand * uGlowAlpha * (0.65 + 0.35 * prog) * gentlePulse;
  float coreA = max(coreBand, progFront * 0.85) * 0.98;

  vec3 col = vec3(0.0);
  col += uFillColor * fillA;
  col += uFillColor * glowA * 0.85;
  col += uCoreColor * coreA * uPriorityBoost;

  float alpha = clamp(max(max(fillA, glowA * 0.72), coreA), 0.0, 1.0);
  if (alpha < 0.01) discard;

  gl_FragColor = vec4(col, alpha);
}
`;

/**
 * 텔레그래프 1개용 단일 쿼드 메시를 생성한다(2 tris, 1 draw call).
 */
export function createTelegraphMesh(options = {}) {
  const isSafe = options.kind === 'safe';
  const coreWidth = Math.max(0.06, options.coreWidth ?? 0.065);
  const fillAlpha = Math.min(0.25, options.fillAlpha ?? 0.22);
  const glowAlpha = Math.min(0.60, options.glowAlpha ?? 0.56);

  const uniforms = {
    uShape: { value: TELEGRAPH_SHAPES.circle },
    uProgressMode: { value: TELEGRAPH_PROGRESS_MODES.fill },
    uProgress: { value: 0 },
    uSize: { value: new THREE.Vector2(2, 2) },
    uInnerRatio: { value: 0.5 },
    uHalfAngle: { value: Math.PI / 4 },
    uCoreWidth: { value: coreWidth },
    uFillColor: { value: new THREE.Color(isSafe ? TELEGRAPH_PALETTE.safeFill : TELEGRAPH_PALETTE.dangerFill) },
    uCoreColor: { value: new THREE.Color(isSafe ? TELEGRAPH_PALETTE.safeCore : TELEGRAPH_PALETTE.dangerCore) },
    uFillAlpha: { value: fillAlpha },
    uGlowAlpha: { value: glowAlpha },
    uPriorityBoost: { value: 1.0 },
    uOverlapCoreOnly: { value: 0.0 },
    uReducedMotion: { value: options.reducedMotion ? 1.0 : 0.0 },
    uTime: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    // 바닥 위에 떠 있으면서 스프라이트를 가리지 않도록 depthTest 유지 + polygonOffset
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    side: THREE.DoubleSide,
  });

  const geometry = new THREE.PlaneGeometry(1, 1);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = -Math.PI * 0.5;
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.name = 'ne_telegraph_mesh';

  return { mesh, material, geometry, uniforms };
}

/**
 * 텔레그래프 스펙(미터 단위)을 메시에 적용한다.
 * spec: { x, z, shape, params, progress, progressMode, yaw?, priorityBoost?, overlapCoreOnly?, reducedMotion?, time? }
 */
export function configureTelegraphMesh(entry, spec) {
  const { mesh, uniforms } = entry;
  const shapeKey = Object.hasOwn(TELEGRAPH_SHAPES, spec.shape) ? spec.shape : 'circle';
  const modeKey = Object.hasOwn(TELEGRAPH_PROGRESS_MODES, spec.progressMode ?? spec.progressType)
    ? (spec.progressMode ?? spec.progressType)
    : 'fill';
  const params = spec.params || {};
  const pad = uniforms.uCoreWidth.value * 5.0;

  let width = 2.0;
  let height = 2.0;
  let offsetX = 0;

  if (shapeKey === 'rect') {
    const len = Math.max(0.4, params.length ?? params.len ?? 3.0);
    const w = Math.max(0.4, params.width ?? params.w ?? 1.4);
    width = len + pad;
    height = w + pad;
    // anchor가 시전자 기준 전방 직사각이면 length/2 만큼 +X 오프셋 가능
    if (spec.forwardOrigin) offsetX = len * 0.5;
  } else if (shapeKey === 'cone') {
    const r = Math.max(0.4, params.radius ?? params.r ?? 2.4);
    const angleDeg = THREE.MathUtils.clamp(params.angleDeg ?? 75, 10, 340);
    uniforms.uHalfAngle.value = THREE.MathUtils.degToRad(angleDeg * 0.5);
    width = r * 2 + pad;
    height = r * 2 + pad;
  } else if (shapeKey === 'ring') {
    const r = Math.max(0.5, params.radius ?? params.r ?? 2.6);
    const inner = Math.max(0.1, params.innerRadius ?? r * 0.5);
    uniforms.uInnerRatio.value = THREE.MathUtils.clamp(inner / r, 0.05, 0.92);
    width = r * 2 + pad;
    height = r * 2 + pad;
  } else {
    const r = Math.max(0.35, params.radius ?? params.r ?? 1.6);
    width = r * 2 + pad;
    height = r * 2 + pad;
  }

  uniforms.uShape.value = TELEGRAPH_SHAPES[shapeKey];
  uniforms.uProgressMode.value = TELEGRAPH_PROGRESS_MODES[modeKey];
  uniforms.uSize.value.set(width, height);
  uniforms.uProgress.value = THREE.MathUtils.clamp(spec.progress ?? 0, 0, 1);
  uniforms.uPriorityBoost.value = spec.priorityBoost ?? 1.0;
  uniforms.uOverlapCoreOnly.value = spec.overlapCoreOnly ? 1.0 : 0.0;
  if (spec.reducedMotion !== undefined) {
    uniforms.uReducedMotion.value = spec.reducedMotion ? 1.0 : 0.0;
  }
  if (spec.time !== undefined) {
    uniforms.uTime.value = spec.time;
  }

  const yaw = spec.yaw ?? spec.angle ?? 0;
  mesh.scale.set(width, height, 1);
  mesh.position.set(
    (spec.x ?? 0) + Math.cos(yaw) * offsetX,
    spec.y ?? 0.025,
    (spec.z ?? 0) - Math.sin(yaw) * offsetX,
  );
  // 바닥 평면(rotation.x = -PI/2) 기준 회전은 rotation.z = yaw (+X -> -Z 기준)
  mesh.rotation.set(-Math.PI * 0.5, 0, yaw);
  mesh.visible = true;
}
