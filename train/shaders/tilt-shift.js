/**
 * Night Express — 스토리 객차 디오라마 저가형 1패스 틸트시프트 + 미세 비네팅 (Antigravity 소유).
 *
 * 사양 근거 (WP-4 §0, §1-5):
 * - 상·하 약 12% 가장자리 흐림 1패스(풀해상도 다패스 블러 금지).
 * - 중앙 76% 초점 영역은 단일 텍스처 샘플로 즉시 조기 종료(early-out).
 * - ?q=low에서는 오프스크린 렌더타깃을 거치지 않고 직통 렌더(바이패스).
 * - 프레임당 GPU/JS 할당 0, renderer.info.render 드로콜·삼각형 합산을 정직하게 유지.
 */
import * as THREE from '../../hd2d/vendor/three/three.module.min.js';

export const DEFAULT_TILT_SHIFT_CONFIG = Object.freeze({
  topBand: 0.12,
  bottomBand: 0.12,
  feather: 0.075,
  blurRadiusPx: 4.4,
  vignetteStrength: 0.22,
  vignetteSoftness: 0.58,
  highlightBoost: 0.12,
});

const TILT_SHIFT_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const TILT_SHIFT_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform sampler2D uSceneTex;
uniform vec2 uTexelSize;
uniform float uTopBand;
uniform float uBottomBand;
uniform float uFeather;
uniform float uBlurRadiusPx;
uniform float uVignetteStrength;
uniform float uVignetteSoftness;
uniform float uHighlightBoost;

varying vec2 vUv;

void main() {
  // 상단 12%(vUv.y > 0.88) 및 하단 12%(vUv.y < 0.12) 가장자리 블러 마스크
  float topMask = smoothstep(1.0 - uTopBand - uFeather, 1.0 - uTopBand * 0.15, vUv.y);
  float bottomMask = smoothstep(uBottomBand + uFeather, uBottomBand * 0.15, vUv.y);
  float blurWeight = max(topMask, bottomMask);

  vec4 center = texture2D(uSceneTex, vUv);
  vec3 color = center.rgb;

  // 중앙 초점 대역(약 76%)은 추가 탭 없이 즉시 통과
  if (blurWeight > 0.002 && uBlurRadiusPx > 0.01) {
    vec2 stepUv = uTexelSize * (uBlurRadiusPx * blurWeight);
    // 1패스 9탭 원형 보케 커널(할당 0, 수직·대각 균형 가중치)
    vec3 acc = color * 0.22;
    float wSum = 0.22;

    vec2 offsets[8];
    offsets[0] = vec2( 1.0,  0.0);
    offsets[1] = vec2(-1.0,  0.0);
    offsets[2] = vec2( 0.0,  1.0);
    offsets[3] = vec2( 0.0, -1.0);
    offsets[4] = vec2( 0.707,  0.707);
    offsets[5] = vec2(-0.707,  0.707);
    offsets[6] = vec2( 0.707, -0.707);
    offsets[7] = vec2(-0.707, -0.707);

    for (int i = 0; i < 8; i++) {
      vec2 sampleUv = clamp(vUv + offsets[i] * stepUv, vec2(0.001), vec2(0.999));
      vec3 s = texture2D(uSceneTex, sampleUv).rgb;
      float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
      float w = (i < 4 ? 0.115 : 0.08) * (1.0 + uHighlightBoost * min(lum, 2.0));
      acc += s * w;
      wSum += w;
    }

    // 외곽 강도 보강용 2차 소폭 수직 탭(틸트시프트 렌즈 방향성)
    vec2 outerStep = stepUv * vec2(0.45, 1.55);
    vec3 sUp = texture2D(uSceneTex, clamp(vUv + vec2(0.0, outerStep.y), vec2(0.001), vec2(0.999))).rgb;
    vec3 sDn = texture2D(uSceneTex, clamp(vUv - vec2(0.0, outerStep.y), vec2(0.001), vec2(0.999))).rgb;
    acc += (sUp + sDn) * 0.065;
    wSum += 0.13;

    color = mix(color, acc / wSum, blurWeight);
  }

  // 미세 HD-2D 가장자리 비네팅 (중앙 호박색 내부 대비 보존)
  vec2 centered = (vUv - 0.5) * vec2(1.12, 1.0);
  float dist = length(centered);
  float vig = smoothstep(uVignetteSoftness, 0.96, dist);
  color *= 1.0 - vig * uVignetteStrength;

  gl_FragColor = vec4(color, 1.0);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function pickRenderTargetType(renderer) {
  const gl = renderer.getContext();
  if (renderer.capabilities.isWebGL2) {
    if (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')) {
      return THREE.HalfFloatType;
    }
  }
  return THREE.UnsignedByteType;
}

/**
 * 1패스 틸트시프트 합성기 생성.
 * - `preset === 'low'`이면 오프스크린 렌더타깃을 완전히 우회해 직통 렌더한다.
 * - `renderer.info.autoReset = false`를 관리해 metrics()의 drawCalls/triangles가
 *   씬 패스 + 틸트시프트 패스의 실제 합계를 보고하도록 보장한다.
 */
export function createTiltShiftPass(renderer, options = {}) {
  const cfg = { ...DEFAULT_TILT_SHIFT_CONFIG, ...options };
  const rtType = pickRenderTargetType(renderer);

  let width = Math.max(1, renderer.domElement.width || 1);
  let height = Math.max(1, renderer.domElement.height || 1);
  let currentPreset = options.preset ?? 'mid';
  let enabled = currentPreset !== 'low';

  const renderTarget = new THREE.WebGLRenderTarget(width, height, {
    type: rtType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    depthBuffer: true,
    stencilBuffer: false,
  });
  renderTarget.texture.name = 'ne_diorama_tiltshift_rt';

  const postScene = new THREE.Scene();
  const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const uniforms = {
    uSceneTex: { value: renderTarget.texture },
    uTexelSize: { value: new THREE.Vector2(1 / width, 1 / height) },
    uTopBand: { value: cfg.topBand },
    uBottomBand: { value: cfg.bottomBand },
    uFeather: { value: cfg.feather },
    uBlurRadiusPx: { value: cfg.blurRadiusPx },
    uVignetteStrength: { value: cfg.vignetteStrength },
    uVignetteSoftness: { value: cfg.vignetteSoftness },
    uHighlightBoost: { value: cfg.highlightBoost },
  };

  const quadMat = new THREE.ShaderMaterial({
    name: 'ne_tilt_shift_pass',
    vertexShader: TILT_SHIFT_VERTEX_SHADER,
    fragmentShader: TILT_SHIFT_FRAGMENT_SHADER,
    uniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped: true,
  });

  const quad = new THREE.Mesh(quadGeo, quadMat);
  quad.frustumCulled = false;
  postScene.add(quad);

  const prevAutoReset = renderer.info.autoReset;
  renderer.info.autoReset = false;

  // 재사용 벡터 (프레임 할당 0)
  const drawSize = new THREE.Vector2();

  function syncBufferSize() {
    renderer.getDrawingBufferSize(drawSize);
    const nextW = Math.max(1, Math.round(drawSize.x));
    const nextH = Math.max(1, Math.round(drawSize.y));
    if (nextW !== width || nextH !== height) {
      width = nextW;
      height = nextH;
      renderTarget.setSize(width, height);
    }
    uniforms.uTexelSize.value.set(1 / width, 1 / height);
  }

  function setQuality(preset = 'mid') {
    currentPreset = preset;
    enabled = preset !== 'low';
    uniforms.uBlurRadiusPx.value = preset === 'high' ? cfg.blurRadiusPx * 1.15 : cfg.blurRadiusPx;
    syncBufferSize();
  }

  function resize() {
    syncBufferSize();
  }

  function render(scene, camera) {
    renderer.info.reset();
    if (!enabled) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      return;
    }
    syncBufferSize();
    renderer.setRenderTarget(renderTarget);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCamera);
  }

  function dispose() {
    renderer.info.autoReset = prevAutoReset;
    renderTarget.dispose();
    quadGeo.dispose();
    quadMat.dispose();
    postScene.clear();
  }

  setQuality(currentPreset);

  return {
    renderTarget,
    uniforms,
    get enabled() { return enabled; },
    get preset() { return currentPreset; },
    setEnabled(value) { enabled = Boolean(value) && currentPreset !== 'low'; },
    setQuality,
    resize,
    render,
    dispose,
  };
}
