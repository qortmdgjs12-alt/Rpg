/**
 * Night Express — 스토리 객차 디오라마 FX 레이어 (Antigravity 소유).
 *
 * 사양 근거 (WP-4 §0, §1-5):
 * - 3D 눈송이 파티클: 상한 low 0 / mid 200 / high 400 (외부 공간만 낙하, 실내 관통 방지).
 * - 증기 한두 줄기: 하부 대차/연결부 증기 밸브 2곳에서 선로 위로 낮게 흐르는 달빛 증기(실내 단면 비가림).
 * - 벽등·탁상등·샹들리에·펜던트 가짜 글로 스프라이트 + 호박색 바닥/벽광 풀
 *   (실시간 라이트 ≤ 3 제약을 유지하면서 따뜻한 실내 대비 구현).
 * - 프레임당 GPU/JS 할당 0, fixedTime 결정성 지원, reducedMotion 저감 지원.
 */
import * as THREE from '../../../hd2d/vendor/three/three.module.min.js';

export const SNOWFLAKE_CAPS = Object.freeze({
  low: 0,
  mid: 200,
  high: 400,
});

const MAX_SNOW = SNOWFLAKE_CAPS.high;
const STEAM_COUNT = 26; // 하부/연결부 증기 2줄기 × 13 퍼프

function createRng(seed = 20261209) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function buildBillboardBatch(items) {
  const count = items.length;
  const positions = new Float32Array(count * 4 * 3);
  const corners = new Float32Array(count * 4 * 2);
  const sizes = new Float32Array(count * 4);
  const colors = new Float32Array(count * 4 * 3);
  const alphas = new Float32Array(count * 4);
  const indices = new Uint16Array(count * 6);

  const cornerCoords = [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ];

  for (let i = 0; i < count; i++) {
    const it = items[i];
    const baseV = i * 4;
    const baseI = i * 6;
    for (let k = 0; k < 4; k++) {
      const v = baseV + k;
      positions[v * 3] = it.x;
      positions[v * 3 + 1] = it.y;
      positions[v * 3 + 2] = it.z;
      corners[v * 2] = cornerCoords[k][0];
      corners[v * 2 + 1] = cornerCoords[k][1];
      sizes[v] = it.size;
      colors[v * 3] = it.r;
      colors[v * 3 + 1] = it.g;
      colors[v * 3 + 2] = it.b;
      alphas[v] = it.alpha;
    }
    indices[baseI] = baseV;
    indices[baseI + 1] = baseV + 1;
    indices[baseI + 2] = baseV + 2;
    indices[baseI + 3] = baseV;
    indices[baseI + 4] = baseV + 2;
    indices[baseI + 5] = baseV + 3;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aCorner', new THREE.BufferAttribute(corners, 2));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

const BILLBOARD_GLOW_VERTEX = /* glsl */ `
attribute vec2 aCorner;
attribute float aSize;
attribute vec3 aColor;
attribute float aAlpha;

varying vec2 vLocal;
varying vec3 vColor;
varying float vAlpha;

void main() {
  vLocal = aCorner * 2.0;
  vColor = aColor;
  vAlpha = aAlpha;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  mvPos.xy += aCorner * aSize;
  gl_Position = projectionMatrix * mvPos;
}
`;

const BILLBOARD_GLOW_FRAGMENT = /* glsl */ `
precision highp float;

uniform float uIntensity;
varying vec2 vLocal;
varying vec3 vColor;
varying float vAlpha;

void main() {
  float r2 = dot(vLocal, vLocal);
  if (r2 > 1.0) discard;
  float r = sqrt(r2);
  float core = exp(-r2 * 5.6);
  float halo = pow(max(0.0, 1.0 - r), 2.3) * 0.56;
  float glow = (core * 0.70 + halo) * vAlpha * uIntensity;
  gl_FragColor = vec4(vColor * glow, glow);
}
`;

const STEAM_FRAGMENT = /* glsl */ `
precision highp float;

uniform float uOpacity;
varying vec2 vLocal;
varying vec3 vColor;
varying float vAlpha;

void main() {
  float r2 = dot(vLocal, vLocal);
  if (r2 > 1.0) discard;
  float soft = pow(max(0.0, 1.0 - r2), 2.0);
  float a = soft * vAlpha * uOpacity;
  gl_FragColor = vec4(vColor, a);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const SNOW_VERTEX = /* glsl */ `
attribute float aSize;
attribute float aPhase;

uniform float uPixelRatio;
uniform float uTime;

varying float vAlpha;
varying float vWarm;

void main() {
  vec3 pos = position;
  pos.x += sin(uTime * 1.15 + aPhase) * 0.14;
  pos.z += cos(uTime * 0.85 + aPhase * 1.37) * 0.10;

  float nearCar = smoothstep(5.5, 2.7, abs(pos.z))
    * smoothstep(11.5, 8.5, abs(pos.x))
    * smoothstep(4.2, 2.2, pos.y)
    * smoothstep(-0.7, 0.4, pos.y);
  vWarm = nearCar * 0.45;

  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  float dist = max(1.5, -mvPos.z);
  gl_PointSize = clamp(aSize * uPixelRatio * (24.0 / dist), 1.5, 5.2);
  vAlpha = clamp(1.16 - dist * 0.018, 0.28, 0.90);
  gl_Position = projectionMatrix * mvPos;
}
`;

const SNOW_FRAGMENT = /* glsl */ `
precision highp float;

uniform vec3 uCoolColor;
uniform vec3 uWarmColor;

varying float vAlpha;
varying float vWarm;

void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float soft = pow(1.0 - r2, 1.5);
  vec3 col = mix(uCoolColor, uWarmColor, vWarm);
  gl_FragColor = vec4(col, soft * vAlpha);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const LIGHT_POOL_VERTEX = /* glsl */ `
attribute vec3 aColor;
attribute float aAlpha;

varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;

void main() {
  vUv = uv;
  vColor = aColor;
  vAlpha = aAlpha;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const LIGHT_POOL_FRAGMENT = /* glsl */ `
precision highp float;

uniform float uStrength;
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float falloff = pow(1.0 - r2, 2.0);
  float s = falloff * vAlpha * uStrength;
  gl_FragColor = vec4(vColor * s, s);
}
`;

function buildWarmLightPools() {
  const pools = [
    // 바닥 호박색 웅덩이 (중앙 라운지·바·서재 전체를 고르고 따뜻하게 비춤)
    { kind: 'floor', x: 0.0, y: 0.020, z: 0.05, rx: 4.0, rz: 2.35, color: [1.0, 0.62, 0.24], alpha: 0.26 },
    { kind: 'floor', x: -6.0, y: 0.020, z: 0.0, rx: 3.5, rz: 2.25, color: [1.0, 0.64, 0.26], alpha: 0.24 },
    { kind: 'floor', x: 6.0, y: 0.020, z: 0.0, rx: 3.8, rz: 2.30, color: [1.0, 0.64, 0.28], alpha: 0.30 },
    { kind: 'floor', x: -8.4, y: 0.020, z: -1.45, rx: 1.5, rz: 1.2, color: [1.0, 0.68, 0.32], alpha: 0.18 },
    { kind: 'floor', x: 7.6, y: 0.020, z: -1.45, rx: 1.7, rz: 1.3, color: [1.0, 0.68, 0.32], alpha: 0.24 },
    // 먼 벽 벽등(prop_sconce_1..4) 호박색 벽면 반사 풀
    { kind: 'wall', x: -9.0, y: 2.52, z: -2.41, rx: 1.20, ry: 0.98, color: [1.0, 0.66, 0.28], alpha: 0.30 },
    { kind: 'wall', x: -3.0, y: 2.52, z: -2.41, rx: 1.20, ry: 0.98, color: [1.0, 0.66, 0.28], alpha: 0.30 },
    { kind: 'wall', x: 3.0, y: 2.52, z: -2.41, rx: 1.20, ry: 0.98, color: [1.0, 0.66, 0.28], alpha: 0.30 },
    { kind: 'wall', x: 8.4, y: 2.52, z: -2.41, rx: 1.20, ry: 0.98, color: [1.0, 0.66, 0.28], alpha: 0.30 },
  ];

  const count = pools.length;
  const positions = new Float32Array(count * 4 * 3);
  const uvs = new Float32Array(count * 4 * 2);
  const colors = new Float32Array(count * 4 * 3);
  const alphas = new Float32Array(count * 4);
  const indices = new Uint16Array(count * 6);

  for (let i = 0; i < count; i++) {
    const p = pools[i];
    const baseV = i * 4;
    const baseI = i * 6;
    const verts = p.kind === 'floor'
      ? [
          [p.x - p.rx, p.y, p.z - p.rz],
          [p.x + p.rx, p.y, p.z - p.rz],
          [p.x + p.rx, p.y, p.z + p.rz],
          [p.x - p.rx, p.y, p.z + p.rz],
        ]
      : [
          [p.x - p.rx, p.y - p.ry, p.z],
          [p.x + p.rx, p.y - p.ry, p.z],
          [p.x + p.rx, p.y + p.ry, p.z],
          [p.x - p.rx, p.y + p.ry, p.z],
        ];
    const quadUvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (let k = 0; k < 4; k++) {
      const v = baseV + k;
      positions[v * 3] = verts[k][0];
      positions[v * 3 + 1] = verts[k][1];
      positions[v * 3 + 2] = verts[k][2];
      uvs[v * 2] = quadUvs[k][0];
      uvs[v * 2 + 1] = quadUvs[k][1];
      colors[v * 3] = p.color[0];
      colors[v * 3 + 1] = p.color[1];
      colors[v * 3 + 2] = p.color[2];
      alphas[v] = p.alpha;
    }
    indices[baseI] = baseV;
    indices[baseI + 1] = baseV + 1;
    indices[baseI + 2] = baseV + 2;
    indices[baseI + 3] = baseV;
    indices[baseI + 4] = baseV + 2;
    indices[baseI + 5] = baseV + 3;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));

  const mat = new THREE.ShaderMaterial({
    name: 'ne_diorama_warm_pools',
    vertexShader: LIGHT_POOL_VERTEX,
    fragmentShader: LIGHT_POOL_FRAGMENT,
    uniforms: { uStrength: { value: 1.0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ne_diorama_warm_pools';
  mesh.renderOrder = 2;
  return { mesh, geo, mat };
}

export function createDioramaFx(options = {}) {
  const group = new THREE.Group();
  group.name = 'ne_diorama_fx';

  const rng = createRng(options.seed ?? 20261209);
  const trainSpeed = options.speed ?? 4.2;
  let reducedMotion = Boolean(options.reducedMotion);
  let currentPreset = options.preset ?? 'mid';
  let elapsed = 0;

  // 1) 벽등 · 탁상등 · 스탠드 · 샹들리에 · 펜던트 가짜 글로 스프라이트 (1 draw call)
  const glowItems = [
    { x: 0.0, y: 2.86, z: 0.0, size: 2.40, r: 1.0, g: 0.68, b: 0.28, alpha: 0.68 },
    { x: -6.0, y: 2.74, z: 0.0, size: 1.80, r: 1.0, g: 0.70, b: 0.32, alpha: 0.60 },
    { x: 6.0, y: 2.74, z: 0.0, size: 1.95, r: 1.0, g: 0.70, b: 0.32, alpha: 0.66 },
    { x: -7.0, y: 2.08, z: -1.35, size: 0.84, r: 1.0, g: 0.72, b: 0.34, alpha: 0.56 },
    { x: -6.0, y: 2.08, z: -1.35, size: 0.84, r: 1.0, g: 0.72, b: 0.34, alpha: 0.56 },
    { x: -5.0, y: 2.08, z: -1.35, size: 0.84, r: 1.0, g: 0.72, b: 0.34, alpha: 0.56 },
    { x: -9.0, y: 2.60, z: -2.26, size: 0.94, r: 1.0, g: 0.69, b: 0.30, alpha: 0.66 },
    { x: -3.0, y: 2.60, z: -2.26, size: 0.94, r: 1.0, g: 0.69, b: 0.30, alpha: 0.66 },
    { x: 3.0, y: 2.60, z: -2.26, size: 0.94, r: 1.0, g: 0.69, b: 0.30, alpha: 0.66 },
    { x: 8.4, y: 2.60, z: -2.26, size: 0.94, r: 1.0, g: 0.69, b: 0.30, alpha: 0.66 },
    // 원탁 램프(F1 주인공 머리와 겹치지 않도록 은은한 반경 유지)
    { x: 0.0, y: 0.88, z: -0.60, size: 0.68, r: 1.0, g: 0.70, b: 0.34, alpha: 0.50 },
    { x: -8.4, y: 1.48, z: -2.0, size: 1.05, r: 1.0, g: 0.70, b: 0.32, alpha: 0.62 },
    { x: 7.6, y: 1.48, z: -2.0, size: 1.18, r: 1.0, g: 0.70, b: 0.32, alpha: 0.66 },
    { x: -11.8, y: 2.55, z: 2.20, size: 0.92, r: 1.0, g: 0.68, b: 0.30, alpha: 0.56 },
    { x: 11.8, y: 2.55, z: 2.20, size: 0.92, r: 1.0, g: 0.68, b: 0.30, alpha: 0.56 },
  ];

  const glowGeo = buildBillboardBatch(glowItems);
  const glowMat = new THREE.ShaderMaterial({
    name: 'ne_diorama_lamp_glow',
    vertexShader: BILLBOARD_GLOW_VERTEX,
    fragmentShader: BILLBOARD_GLOW_FRAGMENT,
    uniforms: { uIntensity: { value: 1.0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const glowMesh = new THREE.Mesh(glowGeo, glowMat);
  glowMesh.name = 'ne_diorama_lamp_glows';
  glowMesh.renderOrder = 5;
  group.add(glowMesh);

  // 2) 바닥·벽면 가짜 호박색 조명 웅덩이 (1 draw call)
  const warmPools = buildWarmLightPools();
  group.add(warmPools.mesh);

  // 3) 3D 눈송이 파티클 (Points 1 draw call, 상한 low 0 / mid 200 / high 400)
  const snowPos = new Float32Array(MAX_SNOW * 3);
  const snowSizes = new Float32Array(MAX_SNOW);
  const snowPhases = new Float32Array(MAX_SNOW);
  const snowFall = new Float32Array(MAX_SNOW);
  const snowDrift = new Float32Array(MAX_SNOW);

  const SNOW_SPAN_X = 44.0;
  const SNOW_HALF_X = SNOW_SPAN_X * 0.5;
  const SNOW_MIN_Y = -0.95;
  const SNOW_MAX_Y = 7.4;

  function pickExteriorZ() {
    if (rng() < 0.36) return 3.2 + rng() * 8.5;
    return -3.2 - rng() * 12.0;
  }

  for (let i = 0; i < MAX_SNOW; i++) {
    snowPos[i * 3] = -SNOW_HALF_X + rng() * SNOW_SPAN_X;
    snowPos[i * 3 + 1] = SNOW_MIN_Y + rng() * (SNOW_MAX_Y - SNOW_MIN_Y);
    snowPos[i * 3 + 2] = pickExteriorZ();
    snowSizes[i] = 1.6 + rng() * 2.4;
    snowPhases[i] = rng() * Math.PI * 2;
    snowFall[i] = 0.65 + rng() * 0.72;
    snowDrift[i] = 0.65 + rng() * 0.55;
  }

  const snowGeo = new THREE.BufferGeometry();
  const snowPosAttr = new THREE.BufferAttribute(snowPos, 3);
  snowGeo.setAttribute('position', snowPosAttr);
  snowGeo.setAttribute('aSize', new THREE.BufferAttribute(snowSizes, 1));
  snowGeo.setAttribute('aPhase', new THREE.BufferAttribute(snowPhases, 1));

  const snowMat = new THREE.ShaderMaterial({
    name: 'ne_diorama_snowflakes',
    vertexShader: SNOW_VERTEX,
    fragmentShader: SNOW_FRAGMENT,
    uniforms: {
      uPixelRatio: { value: 1.0 },
      uTime: { value: 0.0 },
      uCoolColor: { value: new THREE.Color(0xdaf0ff) },
      uWarmColor: { value: new THREE.Color(0xffe1ae) },
    },
    transparent: true,
    depthWrite: false,
  });

  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.name = 'ne_diorama_snowflakes';
  snowPoints.frustumCulled = false;
  snowPoints.renderOrder = 6;
  group.add(snowPoints);

  // 4) 하부 대차/연결부 증기 2줄기 (선로·바퀴 쪽으로 낮게 깔리며 실내 단면을 가리지 않음, 1 draw call)
  const steamVents = [
    { x: -7.2, y: -0.92, z: 2.38, trail: 3.1, rise: 0.34 },
    { x: -12.6, y: -0.78, z: 2.05, trail: 3.4, rise: 0.55 },
  ];
  const steamState = [];
  const steamSeedItems = [];
  for (let i = 0; i < STEAM_COUNT; i++) {
    const vent = steamVents[i % steamVents.length];
    const phase = Math.floor(i / steamVents.length) / (STEAM_COUNT / steamVents.length);
    const speedMul = 0.85 + rng() * 0.30;
    const spreadZ = 0.15 + rng() * 0.42;
    steamState.push({ vent, age: phase, life: 2.3 + rng() * 0.8, speedMul, spreadZ });
    steamSeedItems.push({
      x: vent.x,
      y: vent.y,
      z: vent.z,
      size: 0.7,
      r: 0.68,
      g: 0.84,
      b: 0.95,
      alpha: 0.14,
    });
  }

  const steamGeo = buildBillboardBatch(steamSeedItems);
  const steamPosArr = steamGeo.attributes.position.array;
  const steamSizeArr = steamGeo.attributes.aSize.array;
  const steamAlphaArr = steamGeo.attributes.aAlpha.array;

  const steamMat = new THREE.ShaderMaterial({
    name: 'ne_diorama_steam',
    vertexShader: BILLBOARD_GLOW_VERTEX,
    fragmentShader: STEAM_FRAGMENT,
    uniforms: { uOpacity: { value: 0.22 } },
    transparent: true,
    depthWrite: false,
    toneMapped: true,
  });
  const steamMesh = new THREE.Mesh(steamGeo, steamMat);
  steamMesh.name = 'ne_diorama_steam';
  steamMesh.frustumCulled = false;
  steamMesh.renderOrder = 4;
  group.add(steamMesh);

  function syncSteamBuffers(dt, motionMul) {
    if (!steamMesh.visible) return;
    for (let i = 0; i < STEAM_COUNT; i++) {
      const s = steamState[i];
      if (dt > 0) {
        s.age = (s.age + (dt * motionMul) / s.life) % 1.0;
      }
      const p = s.age;
      const x = s.vent.x - p * s.vent.trail * s.speedMul;
      const y = s.vent.y + Math.pow(p, 0.85) * s.vent.rise;
      const z = s.vent.z + s.spreadZ * p + Math.sin(p * 4.5 + i) * 0.06;
      const size = 0.32 + p * 0.92;
      const fadeIn = Math.min(1, p / 0.18);
      const fadeOut = Math.max(0, 1 - Math.max(0, p - 0.32) / 0.68);
      const alpha = fadeIn * fadeOut * 0.70;

      const baseV = i * 4;
      for (let k = 0; k < 4; k++) {
        const v = baseV + k;
        steamPosArr[v * 3] = x;
        steamPosArr[v * 3 + 1] = y;
        steamPosArr[v * 3 + 2] = z;
        steamSizeArr[v] = size;
        steamAlphaArr[v] = alpha;
      }
    }
    steamGeo.attributes.position.needsUpdate = true;
    steamGeo.attributes.aSize.needsUpdate = true;
    steamGeo.attributes.aAlpha.needsUpdate = true;
  }

  let activeSnowCount = SNOWFLAKE_CAPS.mid;

  function setQuality(preset = 'mid') {
    currentPreset = preset;
    activeSnowCount = SNOWFLAKE_CAPS[preset] ?? SNOWFLAKE_CAPS.mid;
    snowGeo.setDrawRange(0, activeSnowCount);
    snowPoints.visible = activeSnowCount > 0;
    steamMesh.visible = preset !== 'low';
    warmPools.mesh.visible = true;
    warmPools.mat.uniforms.uStrength.value = preset === 'low' ? 0.85 : 1.0;
    glowMat.uniforms.uIntensity.value = preset === 'high' ? 1.06 : 0.96;
  }

  function setPixelRatio(dpr = 1) {
    snowMat.uniforms.uPixelRatio.value = Math.max(0.5, dpr);
  }

  function setReducedMotion(value) {
    reducedMotion = Boolean(value);
  }

  function update(dt = 0) {
    const motionMul = reducedMotion ? 0.22 : 1.0;
    if (dt > 0) {
      elapsed += dt * motionMul;
      snowMat.uniforms.uTime.value = elapsed;

      if (activeSnowCount > 0) {
        const windX = trainSpeed * 0.42 * motionMul * dt;
        const fallScale = motionMul * dt;
        for (let i = 0; i < activeSnowCount; i++) {
          let x = snowPos[i * 3] - windX * snowDrift[i];
          let y = snowPos[i * 3 + 1] - snowFall[i] * fallScale;
          if (x < -SNOW_HALF_X) x += SNOW_SPAN_X;
          if (y < SNOW_MIN_Y) y += (SNOW_MAX_Y - SNOW_MIN_Y);
          snowPos[i * 3] = x;
          snowPos[i * 3 + 1] = y;
        }
        snowPosAttr.needsUpdate = true;
      }

      if (!reducedMotion) {
        const flicker = 1.0 + Math.sin(elapsed * 3.1) * 0.032;
        glowMat.uniforms.uIntensity.value = (currentPreset === 'high' ? 1.06 : 0.96) * flicker;
      }
    }
    syncSteamBuffers(dt, motionMul);
  }

  function dispose() {
    glowGeo.dispose();
    glowMat.dispose();
    warmPools.geo.dispose();
    warmPools.mat.dispose();
    snowGeo.dispose();
    snowMat.dispose();
    steamGeo.dispose();
    steamMat.dispose();
    group.removeFromParent();
  }

  setQuality(currentPreset);
  syncSteamBuffers(0, 1.0);

  return {
    group,
    get snowflakeCount() { return activeSnowCount; },
    get steamEnabled() { return steamMesh.visible; },
    setQuality,
    setPixelRatio,
    setReducedMotion,
    update,
    dispose,
  };
}
