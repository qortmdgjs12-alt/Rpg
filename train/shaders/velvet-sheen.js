/**
 * Night Express — REQ-004 벨벳 시스(KHR_materials_sheen) 경량 대체 셰이더 패치 (Antigravity 소유).
 *
 * 배경 (docs/train/reviews/art-trial/SOFA_BUDGET_REPORT.md):
 * - 소파 GLB를 모바일 예산(≤ 5~6 MiB)에 맞추기 위해 MeshPhysicalMaterial(sheen/specular)을
 *   MeshStandardMaterial로 전환하면 평균 밝기가 -3~-6 내려가고 칙칙한 갈적색으로 변한다.
 * - 이 모듈은 MeshStandardMaterial 등급과 드로콜을 그대로 유지하면서 onBeforeCompile로
 *   초경량 view-dependent 벨벳 림(sheen)과 미세 채도/명도 보정을 주입한다.
 */
import * as THREE from '../../hd2d/vendor/three/three.module.min.js';

export const DEFAULT_VELVET_SHEEN_CONFIG = Object.freeze({
  // 와인/버건디 벨벳 가장자리 림 색(선형 변환은 THREE.Color가 처리)
  sheenColor: 0xb84664,
  // 시스 림 강도 (grazing angle에서 가장 강하게 작동)
  sheenIntensity: 0.42,
  // 림 폭 제어 지수 (낮을수록 넓은 벨벳 부드러움, 2.2~2.8 권장)
  sheenPower: 2.35,
  // 정면·반사면의 칙칙함 완화용 미세 diffuse lift (과노출 방지 상한 0.12)
  baseLift: 0.08,
  // 샹들리에 호박광 아래에서 보랏빛-와인 톤을 유지하도록 림의 최소 환경 기여
  ambientFloor: 0.28,
});

const SHEEN_PATCH_TAG = 'ne-velvet-sheen-v1';

/**
 * 단일 MeshStandardMaterial에 경량 벨벳 시스 림 패치를 적용한다.
 * MeshPhysicalMaterial이나 이미 패치된 재질은 중복 패치하지 않는다.
 */
export function patchVelvetSheen(material, options = {}) {
  if (!material || !material.isMeshStandardMaterial || material.isMeshPhysicalMaterial) {
    return { patched: false, material };
  }
  if (material.userData?.velvetSheenUniforms) {
    updateVelvetSheen(material, options);
    return { patched: true, material, uniforms: material.userData.velvetSheenUniforms };
  }

  const cfg = { ...DEFAULT_VELVET_SHEEN_CONFIG, ...options };
  const uniforms = {
    uNeSheenColor: { value: new THREE.Color(cfg.sheenColor) },
    uNeSheenIntensity: { value: cfg.sheenIntensity },
    uNeSheenPower: { value: cfg.sheenPower },
    uNeSheenBaseLift: { value: cfg.baseLift },
    uNeSheenAmbientFloor: { value: cfg.ambientFloor },
  };

  const prevOnBeforeCompile = material.onBeforeCompile;
  const prevCacheKey = typeof material.customProgramCacheKey === 'function'
    ? material.customProgramCacheKey.bind(material)
    : null;

  material.customProgramCacheKey = () => (prevCacheKey ? prevCacheKey() + '|' : '') + SHEEN_PATCH_TAG;

  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prevOnBeforeCompile === 'function') {
      prevOnBeforeCompile(shader, renderer);
    }
    shader.uniforms.uNeSheenColor = uniforms.uNeSheenColor;
    shader.uniforms.uNeSheenIntensity = uniforms.uNeSheenIntensity;
    shader.uniforms.uNeSheenPower = uniforms.uNeSheenPower;
    shader.uniforms.uNeSheenBaseLift = uniforms.uNeSheenBaseLift;
    shader.uniforms.uNeSheenAmbientFloor = uniforms.uNeSheenAmbientFloor;

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uNeSheenColor;
uniform float uNeSheenIntensity;
uniform float uNeSheenPower;
uniform float uNeSheenBaseLift;
uniform float uNeSheenAmbientFloor;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `{
  // Three.js r180 standard fragment: normal(view-space, normalMap 적용 후)과 vViewPosition 사용
  vec3 neViewDir = normalize( vViewPosition );
  vec3 neNormal = normalize( normal );
  float neNdotV = clamp( dot( neNormal, neViewDir ), 0.0, 1.0 );
  float neRim = pow( 1.0 - neNdotV, uNeSheenPower );
  float neLuma = dot( outgoingLight, vec3( 0.2126, 0.7152, 0.0722 ) );
  float neLightScale = clamp( uNeSheenAmbientFloor + neLuma * 2.2, 0.0, 1.35 );
  vec3 neSheen = uNeSheenColor * ( neRim * uNeSheenIntensity + uNeSheenBaseLift * ( 0.35 + 0.65 * neNdotV ) );
  gl_FragColor.rgb += neSheen * neLightScale;
}
#include <dithering_fragment>`,
      );
  };

  material.userData = {
    ...(material.userData || {}),
    velvetSheenPatched: true,
    velvetSheenUniforms: uniforms,
  };
  material.needsUpdate = true;

  return { patched: true, material, uniforms };
}

/** 이미 패치된 재질의 시스 파라미터를 런타임에 조정한다. */
export function updateVelvetSheen(material, options = {}) {
  const u = material?.userData?.velvetSheenUniforms;
  if (!u) return false;
  if (options.sheenColor !== undefined) u.uNeSheenColor.value.set(options.sheenColor);
  if (options.sheenIntensity !== undefined) u.uNeSheenIntensity.value = options.sheenIntensity;
  if (options.sheenPower !== undefined) u.uNeSheenPower.value = options.sheenPower;
  if (options.baseLift !== undefined) u.uNeSheenBaseLift.value = options.baseLift;
  if (options.ambientFloor !== undefined) u.uNeSheenAmbientFloor.value = options.ambientFloor;
  return true;
}

/**
 * 씬/GLB 트리에서 벨벳 재질(`mat_velvet*` 또는 `velvet` 포함)을 찾아 일괄 패치한다.
 */
export function applyVelvetSheenToScene(root, options = {}) {
  const matcher = options.matcher || (mat => /velvet/i.test(mat?.name || ''));
  const patchedMaterials = new Set();
  if (!root) return { count: 0, materials: [] };

  root.traverse(obj => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (patchedMaterials.has(mat)) continue;
      if (!matcher(mat)) continue;
      const res = patchVelvetSheen(mat, options);
      if (res.patched) patchedMaterials.add(mat);
    }
  });

  return { count: patchedMaterials.size, materials: [...patchedMaterials] };
}
