/* 달그림자 숲 v2 지면 스플랫 재질 (표준 MeshStandardMaterial 에 셰이더 조각만 끼운다 — 엔진/카메라/입력 코드는 건드리지 않는다).
   forest-terrain-v2-creek.glb 의 지면은 `_splat`(vec4: 길·자갈·낙엽·암석 가중치, 나머지는 풀)과 `color`(거시 색 변화)를 가진다.
   UV 는 월드 좌표/3.2 m (풀 텍스처 한 번). 같은 규칙을 Blender 프리뷰(preview_moonshade_v2.py ground_material)가 쓴다.
   반복 격자 제거: 풀·흙·낙엽·길은 서로 다른 배율·회전의 같은 텍스처를 값 노이즈로 섞는다. 풀밭에는 흙 얼룩이 노이즈로 번진다. */
import * as THREE from 'three';

export const GROUND_TEXTURES = ['grass', 'soil', 'litter', 'gravel', 'path', 'rock'];

export function forestGroundMaterial(tex, { normal = null, normalScale = .7, legacy = null } = {}) {
  const m = new THREE.MeshStandardMaterial({ map: tex.grass, roughness: .95, metalness: 0, vertexColors: true, normalMap: normal });
  if (normal) m.normalScale.set(normalScale, normalScale);
  m.name = 'forest_ground_splat';
  // WorldCache sees the uniform textures before the first shader compilation.
  m.uniforms = Object.fromEntries(GROUND_TEXTURES.filter(k => k !== 'grass').map(k => ['t_' + k, { value: tex[k] }]));
  if (legacy) m.uniforms.t_legacy = { value: legacy };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, m.uniforms);
    sh.vertexShader = 'attribute vec4 _splat;\nvarying vec4 vSplat;\nvarying vec2 vGuv;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSplat = _splat; vGuv = uv;');
    sh.fragmentShader = `
      uniform sampler2D t_soil, t_litter, t_gravel, t_path, t_rock;
      varying vec4 vSplat; varying vec2 vGuv;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
      vec3 anti(sampler2D t, vec2 uv, float s){
        float n = smoothstep(.35, .65, vn(uv * .8));
        return mix(texture2D(t, uv * s).rgb, texture2D(t, mat2(.8, .6, -.6, .8) * uv * s * .37 + vec2(.31, .17)).rgb, n); }
    ` + sh.fragmentShader.replace('#include <map_fragment>', `
      vec3 g = mix(texture2D(map, vGuv).rgb * .5 + .5 * texture2D(map, mat2(.8, .6, -.6, .8) * vGuv * .37 + vec2(.31, .17)).rgb,
                   texture2D(map, vGuv).rgb, smoothstep(.35, .65, vn(vGuv * .8)));
      vec3 soil = anti(t_soil, vGuv, 1.05);
      vec3 c = mix(g, soil, smoothstep(.55, .8, vn(vGuv * .35 + 3.)));
      c = mix(c, anti(t_litter, vGuv, 1.45), vSplat.b * smoothstep(.25, .6, vn(vGuv * .9 + 5.)));
      c = mix(c, texture2D(t_gravel, vGuv * 1.45).rgb, smoothstep(.1, .8, vSplat.g));
      c = mix(c, anti(t_path, vGuv, 1.23), smoothstep(.25, .7, vSplat.r));
      c = mix(c, texture2D(t_rock, vGuv * 1.6).rgb, smoothstep(.15, .6, vSplat.a));
      diffuseColor.rgb *= c;`);
    if (legacy) {
      sh.vertexShader = 'attribute vec3 legacyColor; attribute float legacyWeight; varying vec3 vLegacyColor; varying float vLegacyWeight;\n' +
        sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLegacyColor = legacyColor; vLegacyWeight = legacyWeight;');
      sh.fragmentShader = 'uniform sampler2D t_legacy; varying vec3 vLegacyColor; varying float vLegacyWeight;\n' +
        sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
          if (vLegacyWeight > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb,
            texture2D(t_legacy, vGuv * (3.2 / 3.4)).rgb * vLegacyColor, vLegacyWeight);`)
          .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(mix(normal, nonPerturbedNormal, vLegacyWeight));');
    }
  };
  m.customProgramCacheKey = () => legacy ? 'forest-ground-v2-seam' : 'forest-ground-v2';
  return m;
}

/** 잎 카드(양면 + 정점 노멀 전이) 재질 패치. three 는 양면 재질의 뒷면에서 노멀을 뒤집는다 — 전이한 부드러운 노멀이 아래를 향해 뒷면이 새까맣게 된다.
 *  카드는 앞뒤 구분 없이 같은 노멀로 밝혀야 하므로 뒤집기를 끈다(MS2_foliage · MS2_mist 에 적용). */
export function softFoliage(material) {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (sh, r) => { prev?.call(material, sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n normal *= faceDirection; nonPerturbedNormal = normal;   // 카드: 뒷면도 앞면과 같은 노멀(뒤집기 되돌림)\n#endif'); };
  material.customProgramCacheKey = () => 'soft-foliage';
  material.needsUpdate = true;
  return material;
}
