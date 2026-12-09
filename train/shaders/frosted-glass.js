/**
 * Night Express — 서리 낀 아치 창 유리 경량 셰이더 (Antigravity 소유).
 *
 * 사양 근거 (WP-4 §0):
 * - 먼 벽 아치 창 가장자리와 상단 아치 코너에 차가운 얼음 서리(frost rime)를 절차적으로 표현하고
 *   중앙 유리는 투명하게 열어 창밖 어두운 달빛 설원·침엽수 시차 스크롤이 선명하게 읽히도록 한다.
 * - 추가 텍스처 0, 6개 창 병합 시 단일 드로콜.
 */
import * as THREE from '../../hd2d/vendor/three/three.module.min.js';

const FROSTED_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FROSTED_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform vec3 uFrostColor;
uniform vec3 uGlassTint;
uniform vec3 uWarmReflect;
uniform float uBaseOpacity;
uniform float uFrostOpacity;

varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

void main() {
  // 창틀 사방 경계 거리 + 상단 아치 코너 서리 결정
  vec2 edge = min(vUv, 1.0 - vUv);
  float borderDist = min(edge.x, edge.y);

  vec2 archPos = vec2((vUv.x - 0.5) * 2.0, max(0.0, (vUv.y - 0.56) / 0.44));
  float archCorner = smoothstep(0.68, 1.12, length(archPos));

  float crystal = valueNoise(vUv * vec2(26.0, 22.0)) * 0.62
    + valueNoise(vUv * vec2(56.0, 48.0)) * 0.38;

  float edgeMask = 1.0 - smoothstep(0.02, 0.21 + crystal * 0.08, borderDist);
  float cornerFrost = archCorner * (0.48 + 0.52 * crystal);
  float frost = clamp(max(edgeMask, cornerFrost) * (0.62 + 0.55 * crystal), 0.0, 1.0);

  // 창 하단 미세 실내 호박색 결로 반사
  float warmHint = (1.0 - smoothstep(0.0, 0.36, vUv.y)) * (0.10 + 0.14 * edgeMask);
  vec3 col = mix(uGlassTint, uFrostColor, frost);
  col = mix(col, uWarmReflect, warmHint * 0.38);

  // 미세 유리 대각 반사선
  float diag = smoothstep(0.94, 0.995, 1.0 - abs((vUv.x * 0.78 + vUv.y * 0.62) - 0.74));
  col += vec3(0.28, 0.44, 0.58) * diag * 0.24;

  float alpha = clamp(uBaseOpacity + frost * uFrostOpacity + diag * 0.06, 0.04, 0.76);
  gl_FragColor = vec4(col, alpha);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createFrostedWindowMaterial(options = {}) {
  return new THREE.ShaderMaterial({
    name: 'mat_window_frosted_diorama',
    vertexShader: FROSTED_VERTEX_SHADER,
    fragmentShader: FROSTED_FRAGMENT_SHADER,
    uniforms: {
      uFrostColor: { value: new THREE.Color(options.frostColor ?? 0xa8d2ee) },
      uGlassTint: { value: new THREE.Color(options.glassTint ?? 0x2a4e68) },
      uWarmReflect: { value: new THREE.Color(options.warmReflect ?? 0xffb866) },
      uBaseOpacity: { value: options.baseOpacity ?? 0.05 },
      uFrostOpacity: { value: options.frostOpacity ?? 0.58 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: true,
  });
}
