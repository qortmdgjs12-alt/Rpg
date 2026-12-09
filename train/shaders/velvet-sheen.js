/**
 * Night Express — REQ-004 벨벳 시스(KHR_materials_sheen) 경량 대체 셰이더 패치 (Antigravity 소유).
 *
 * 배경 (docs/train/reviews/art-trial/SOFA_BUDGET_REPORT.md, A안 확정):
 * - Batch 2 히어로 프롭은 512급 텍스처(≤ 5~6 MiB) + `MeshStandardMaterial`을 기준으로 한다.
 * - `KHR_materials_sheen` / `KHR_materials_specular` 제거 시 벨벳이 칙칙한 갈적색으로 변하고
 *   평균 밝기가 -3~-6 하락하는 문제를 `MeshPhysicalMaterial` 전환 없이 단일 `onBeforeCompile`
 *   프래그먼트 패치로 해결한다.
 *
 * 기술 설계:
 * - `#include <opaque_fragment>` 직전(선형 공간, ACES 톤매핑·sRGB·안개 이전)에 주입한다.
 * - Three.js r180이 이미 계산한 `geometryNormal`(노멀맵 반영), `geometryViewDir`(직교·원근 공통),
 *   `reflectedLight.directDiffuse`(직광 RGB·그림자·감쇠 반영), `irradiance + iblIrradiance`(반구광·
 *   PMREM·UV1 라이트맵 반영), `ambientOcclusion`을 재사용하므로 추가 텍스처·광원 루프·드로콜이 0이다.
 * - 암부(무광원)에서 발광하지 않으며, 품질 `low`에서는 `sheenIntensity = 0`으로 재컴파일 없이 끌 수 있다.
 */
import * as THREE from '../../hd2d/vendor/three/three.module.min.js';

export const VELVET_SHEEN_CACHE_KEY = 'ne-velvet-sheen-v2';

export const DEFAULT_VELVET_SHEEN_CONFIG = Object.freeze({
  // 와인/버건디 벨벳 가장자리 림 색(sRGB hex -> THREE.Color 선형 변환; V0 sheenColorFactor 보정)
  sheenColor: 0xbc586c,
  // 시스 림 강도 (grazing angle + 완만한 광폭 로브)
  sheenIntensity: 0.40,
  // 림 폭 제어 지수 (Charlie roughness ~0.5에 대응하는 넓은 그레이징 커브)
  sheenPower: 1.9,
  // 정면·쿠션 상면의 벨벳 바디 리프트 비율 (0..0.35)
  baseLift: 0.20,
  // 직광(호박 샹들리에/벽등)·간접광(청록 반구광/PMREM/UV1 라이트맵) 가중치
  directWeight: 1.05,
  indirectWeight: 0.90,
  // 하이라이트 과포화 방지를 위한 경량 에너지 보정 계수
  energyComp: 0.14,
});

/**
 * Batch 2 512급(R1) 벨벳 프롭 텍스처·조명 보정 가이드 (SOFA_BUDGET_REPORT.md §5 병행).
 */
export const VELVET_BASECOLOR_GUIDANCE = Object.freeze({
  textureSpec: Object.freeze({
    velvetBaseColor: [512, 512],
    velvetNormal: [512, 512],
    velvetRoughnessFactor: 0.88,
    velvetMetallicFactor: 0.0,
    mahoganyAtlas: [512, 64],
    brassAtlas: [512, 64],
    dropStandaloneAo: true,
    preserveUv1ForLightmap: true,
    stripExtensions: Object.freeze(['KHR_materials_sheen', 'KHR_materials_specular']),
  }),
  baseColorCompensation: Object.freeze({
    targetSwatchHex: '#6b1d2a',
    srgbValueLiftPct: 6,
    srgbSaturationLiftPct: 8,
    note: '저사양(sheenIntensity=0) 폴백에서도 갈색화를 억제하는 최소 베이스컬러 보정 상한(과포화 금지).',
  }),
  lightingNote: '호박색 주광(2700~3000K)과 창측 청록 반구광/PMREM 대비가 있어야 와인-플럼 그레이징 색 분리가 살아난다.',
});

const UNIFORM_PARS_GLSL = /* glsl */ `
#include <common>
uniform vec3 uNeSheenColor;
uniform float uNeSheenIntensity;
uniform float uNeSheenPower;
uniform float uNeSheenBaseLift;
uniform float uNeSheenDirectWeight;
uniform float uNeSheenIndirectWeight;
uniform float uNeSheenEnergyComp;
`;

const VELVET_SHEEN_GLSL = /* glsl */ `
{
  if ( uNeSheenIntensity > 0.0001 ) {
    float neNdotV = clamp( dot( geometryNormal, geometryViewDir ), 0.0, 1.0 );
    float neGrazing = pow( 1.0 - neNdotV, max( uNeSheenPower, 0.25 ) );
    float neLobe = mix( uNeSheenBaseLift, 1.0, neGrazing );
    // directDiffuse에서 직광 RGB 색온도(호박 주광·청록 달빛)를 노이즈 없이 복원
    vec3 neSafeAlbedo = max( diffuseColor.rgb, vec3( 0.015 ) );
    float neAlbedoPeak = max( max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) ), 0.04 );
    float neDirectPeak = max( reflectedLight.directDiffuse.r, max( reflectedLight.directDiffuse.g, reflectedLight.directDiffuse.b ) ) / neAlbedoPeak;
    vec3 neDirect = min( reflectedLight.directDiffuse / neSafeAlbedo, vec3( neDirectPeak * 1.5 ) );
    vec3 neIndirect = ( irradiance + iblIrradiance ) * RECIPROCAL_PI;
    #ifdef USE_AOMAP
      neIndirect *= ambientOcclusion;
    #endif
    vec3 neIncident = neDirect * uNeSheenDirectWeight + neIndirect * uNeSheenIndirectWeight;
    vec3 neSheen = uNeSheenColor * neIncident * ( neLobe * uNeSheenIntensity );
    outgoingLight = outgoingLight * ( 1.0 - clamp( uNeSheenEnergyComp * uNeSheenIntensity, 0.0, 0.35 ) ) + neSheen;
  }
}
#include <opaque_fragment>
`;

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
    uNeSheenDirectWeight: { value: cfg.directWeight },
    uNeSheenIndirectWeight: { value: cfg.indirectWeight },
    uNeSheenEnergyComp: { value: cfg.energyComp },
  };

  const prevOnBeforeCompile = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const prevCacheKey = Object.hasOwn(material, 'customProgramCacheKey')
    && typeof material.customProgramCacheKey === 'function'
    ? material.customProgramCacheKey.bind(material)
    : null;

  material.customProgramCacheKey = () => {
    const base = prevCacheKey ? prevCacheKey() : '';
    return base ? `${base}|${VELVET_SHEEN_CACHE_KEY}` : VELVET_SHEEN_CACHE_KEY;
  };

  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prevOnBeforeCompile === 'function') {
      prevOnBeforeCompile(shader, renderer);
    }
    Object.assign(shader.uniforms, uniforms);
    if (!shader.fragmentShader.includes('uNeSheenColor')) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', UNIFORM_PARS_GLSL)
        .replace('#include <opaque_fragment>', VELVET_SHEEN_GLSL);
    }
  };

  material.userData = {
    ...(material.userData || {}),
    velvetSheenPatched: true,
    velvetSheenConfig: { ...cfg },
    velvetSheenUniforms: uniforms,
  };
  material.needsUpdate = true;

  return { patched: true, material, uniforms };
}

/** 이미 패치된 재질의 시스 파라미터를 런타임에 조정한다. */
export function updateVelvetSheen(material, options = {}) {
  const u = material?.userData?.velvetSheenUniforms;
  const cfg = material?.userData?.velvetSheenConfig;
  if (!u) return false;
  if (options.sheenColor !== undefined) {
    u.uNeSheenColor.value.set(options.sheenColor);
    if (cfg) cfg.sheenColor = options.sheenColor;
  }
  if (options.sheenIntensity !== undefined) {
    u.uNeSheenIntensity.value = options.sheenIntensity;
    if (cfg) cfg.sheenIntensity = options.sheenIntensity;
  }
  if (options.sheenPower !== undefined) {
    u.uNeSheenPower.value = options.sheenPower;
    if (cfg) cfg.sheenPower = options.sheenPower;
  }
  if (options.baseLift !== undefined) {
    u.uNeSheenBaseLift.value = options.baseLift;
    if (cfg) cfg.baseLift = options.baseLift;
  }
  if (options.directWeight !== undefined) {
    u.uNeSheenDirectWeight.value = options.directWeight;
    if (cfg) cfg.directWeight = options.directWeight;
  }
  if (options.indirectWeight !== undefined) {
    u.uNeSheenIndirectWeight.value = options.indirectWeight;
    if (cfg) cfg.indirectWeight = options.indirectWeight;
  }
  if (options.energyComp !== undefined) {
    u.uNeSheenEnergyComp.value = options.energyComp;
    if (cfg) cfg.energyComp = options.energyComp;
  }
  return true;
}

/** 품질 low 등에서 셰이더 재컴파일 없이 벨벳 시스를 즉시 켜거나 끈다. */
export function setVelvetSheenEnabled(material, enabled) {
  const u = material?.userData?.velvetSheenUniforms;
  const cfg = material?.userData?.velvetSheenConfig;
  if (!u) return false;
  u.uNeSheenIntensity.value = enabled ? (cfg?.sheenIntensity ?? DEFAULT_VELVET_SHEEN_CONFIG.sheenIntensity) : 0;
  return true;
}

/**
 * 씬/GLB 트리에서 벨벳 재질(`mat_velvet*`, `curtain` 등)을 찾아 일괄 패치한다.
 */
export function applyVelvetSheenToScene(root, options = {}) {
  const matcher = options.matcher || (mat => /velvet|curtain/i.test(mat?.name || '') || mat?.userData?.velvetSheenTarget === true);
  const patchedMaterials = new Set();
  if (!root || typeof root.traverse !== 'function') return { count: 0, materials: [] };

  root.traverse(obj => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat || patchedMaterials.has(mat)) continue;
      if (!matcher(mat, obj)) continue;
      const res = patchVelvetSheen(mat, options);
      if (res.patched) patchedMaterials.add(mat);
    }
  });

  return { count: patchedMaterials.size, materials: [...patchedMaterials] };
}
