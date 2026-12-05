import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { environmentTexture, placeModel, villageModelId } from './environment.js';
import { softFoliage } from './forest-ground.js';
import { VILLAGE_FOREGROUND_BEDS } from './village-depth-v3.js';
import { U } from './shaders.js';
import { toL } from './maps.js';
import { VILLAGE_BRIDGES, ALL_VILLAGE_BRIDGES, VILLAGE_STREAM, VILLAGE_ROUTES,
  UPPER_TERRACE, UPPER_STEPS, streamSection, streamBedHeight, bankHeight, bridgeSpan, bridgeHeight } from './village-layout.js';

const clamp = THREE.MathUtils.clamp;
const bell = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
const noise = (x, z) => .50 + .23 * Math.sin(x * .83 + z * .77) + .14 * Math.sin(x * 2.13 - z * 1.43)
  + .095 * Math.sin(x * 5.61 + z * 3.99);
function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function grainTexture(kind) {
  const size = 256, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d'), image = ctx.createImageData(size, size), rand = random(1804);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const a = x / size * Math.PI * 2, b = y / size * Math.PI * 2;
    const area = Math.sin(7 * a + 3 * b) * Math.cos(4 * a - 9 * b);
    const detail = Math.sin(33 * a - 51 * b) * Math.sin(72 * a + 39 * b);
    const fleck = rand();
    const level = 218 + area * 19 + detail * 19 + (fleck - .5) * 42 + (fleck > .96 ? 21 : 0);
    const i = (y * size + x) * 4;
    image.data.set(kind === 'soil' ? [level, level * .95, level * .86, 255] : [level, level, level * .91, 255], i);
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function surface(parent, geometry, material, x = 0, y = 0, z = 0, shadow = true) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function pathDistance(x, z, points) {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = points[i - 1], [c, d] = points[i], dx = c - a, dz = d - b;
    const t = clamp(((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz), 0, 1);
    best = Math.min(best, Math.hypot(x - a - dx * t, z - b - dz * t));
  }
  return best;
}

/** 길·광장·개울·옹벽 기준 지면 스플랫 가중치 계산 (r=흙/자갈 전환대, g=이끼, b=개울 습토, a=돌길 인접 자갈) */
function computeSplat(x, z) {
  let shoulder = 0, pebble = 0;
  const plazaDist = Math.hypot(x, z - 1);
  if (plazaDist < 5.65) {
    const s = 1 - bell(4.45, 5.55, plazaDist);
    shoulder = Math.max(shoulder, s * .92);
    pebble = Math.max(pebble, (1 - bell(4.35, 5.05, plazaDist)) * .72);
  }
  for (const r of VILLAGE_ROUTES) {
    const d = pathDistance(x, z, r.points);
    const half = r.width * .5;
    if (d < half + .85) {
      const s = 1 - bell(half - .12, half + .62, d);
      shoulder = Math.max(shoulder, s * (r.surface === 'dirt' ? .95 : .88));
      if (r.surface !== 'dirt') {
        pebble = Math.max(pebble, (1 - bell(half - .10, half + .34, d)) * .62);
      }
    }
  }
  // 옹벽·건물 주변 습기 이끼 + 자연 노이즈 분포
  let moss = bell(.42, .84, noise(x * .46 + 17, z * .46 - 9)) * .75;
  if (Math.abs(z + 9.5) < 1.35 && Math.abs(x) > 2.2) moss = Math.max(moss, (1 - Math.abs(z + 9.5) / 1.35) * .85);
  if (Math.abs(z + 17.35) < 1.35) moss = Math.max(moss, (1 - Math.abs(z + 17.35) / 1.35) * .80);
  // 개울 둑·바닥 습토
  let silt = 0;
  if (z >= VILLAGE_STREAM.north - 1.5 && z <= VILLAGE_STREAM.south) {
    const channel = streamSection(z);
    const dist = Math.abs(x - channel.x) / channel.width;
    silt = 1 - bell(.82, 1.72, dist);
    moss = Math.max(moss, (1 - bell(1.05, 2.25, dist)) * .85);
  }
  return [clamp(shoulder, 0, 1), clamp(moss, 0, 1), clamp(silt, 0, 1), clamp(pebble, 0, 1)];
}

/** 달빛 마을 다층 스플랫 지면 재질 (돌길/자갈·흙·이끼·야간 잔디, 64x64 / 2 m = 32 texel/m, NearestFilter) */
function villageGroundMaterial() {
  const grass = environmentTexture('village_grass_diff');
  const grassNor = environmentTexture('village_grass_nor');
  const moss = environmentTexture('village_moss_diff');
  const dirt = environmentTexture('village_dirt_diff');
  const cobble = environmentTexture('village_cobble_diff');
  if (!grass || !moss || !dirt || !cobble) {
    return new THREE.MeshStandardMaterial({ map: grainTexture('grass'), vertexColors: true, roughness: .96 });
  }
  const m = new THREE.MeshStandardMaterial({
    map: grass,
    normalMap: grassNor || null,
    normalScale: new THREE.Vector2(.85, .85),
    roughness: .96,
    metalness: 0,
    vertexColors: true,
  });
  m.name = 'village_ground_splat';
  m.uniforms = {
    t_moss: { value: moss },
    t_dirt: { value: dirt },
    t_cobble: { value: cobble },
  };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, m.uniforms);
    sh.vertexShader = 'attribute vec4 _splat;\nvarying vec4 vSplat;\nvarying vec2 vGuv;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSplat = _splat; vGuv = uv;');
    sh.fragmentShader = `
      uniform sampler2D t_moss, t_dirt, t_cobble;
      varying vec4 vSplat; varying vec2 vGuv;
      float vh21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vvn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(vh21(i), vh21(i + vec2(1, 0)), f.x), mix(vh21(i + vec2(0, 1)), vh21(i + vec2(1, 1)), f.x), f.y); }
    ` + sh.fragmentShader.replace('#include <map_fragment>', `
      // Round 2: 32 texel/m 픽셀 그리드 정렬 샘플링 + 픽셀 디더 전환(안티앨리어싱/회전 블러 제거)
      vec2 pCell = floor(vGuv * 64.0);
      vec2 pWorld = pCell / 64.0;
      float macro = vvn(pWorld * .52 + vec2(7.3, 2.9));
      float micro = vvn(pWorld * 2.4 + vec2(3.1, 1.7));
      float bayer = fract(dot(mod(pCell, 4.0), vec2(0.31, 0.17)));
      vec3 col = texture2D(map, vGuv).rgb * (0.90 + 0.18 * macro);
      // 잔디 + 이끼 패치 (픽셀 계단 전환)
      float mossW = clamp(vSplat.g * .82 + smoothstep(.46, .80, macro) * .30, 0.0, 0.92);
      if (mossW > 0.12 && step(bayer * 0.72, mossW) > 0.5) {
        col = mix(col, texture2D(t_moss, vGuv).rgb, smoothstep(0.12, 0.72, mossW));
      }
      // 흙·자갈 전환대(길·광장 경계) + 자연스러운 픽셀 경계 부수기
      float dirtW = clamp(vSplat.r * (.85 + .30 * micro) + smoothstep(.74, .92, vvn(pWorld * .82 + vec2(11.0, 5.0))) * .24, 0.0, 0.96);
      if (dirtW > 0.10) {
        float dMask = smoothstep(0.18, 0.65, dirtW + (bayer - 0.5) * 0.28);
        col = mix(col, texture2D(t_dirt, vGuv).rgb, dMask);
      }
      // 보행로 인접 자갈·돌 조각 전환
      float pebW = clamp(vSplat.a * smoothstep(.30, .70, micro) * .68, 0.0, 0.65);
      if (pebW > 0.14) {
        col = mix(col, texture2D(t_cobble, vGuv).rgb * .90, smoothstep(0.18, 0.62, pebW + (bayer - 0.5) * 0.22));
      }
      // 개울 둑·바닥 습토/암석
      if (vSplat.b > 0.04) {
        vec3 siltCol = texture2D(t_dirt, vGuv).rgb * .56;
        col = mix(col, siltCol, vSplat.b * .88);
      }
      diffuseColor.rgb *= col;
    `);
  };
  m.customProgramCacheKey = () => 'village-ground-splat-px-r2';
  return m;
}

/** 마을 보행로·광장 전용 픽셀 재질(32 texel/m NearestFilter + 반복감 완화 + 분수 물웅덩이 + 픽셀 경계 디더) */
export function villageRoadMaterials(M) {
  const cobD = environmentTexture('village_cobble_diff');
  const cobN = environmentTexture('village_cobble_nor');
  const flgD = environmentTexture('village_flag_diff');
  const flgN = environmentTexture('village_flag_nor');
  const drtD = environmentTexture('village_dirt_diff');
  const drtN = environmentTexture('village_dirt_nor');
  const curbD = environmentTexture('px_curb_stone_diff') || flgD;

  const patchRoad = (mat, { wetSpots = false, edgeFade = true, cobbleVar = false } = {}) => {
    const prevCompile = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, renderer) => {
      prevCompile?.call(mat, sh, renderer);
      if (edgeFade || wetSpots || cobbleVar) {
        sh.vertexShader = 'varying vec3 vRoadWorld;\n' +
          sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vRoadWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = `varying vec3 vRoadWorld;
          float rh21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float rvn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
            return mix(mix(rh21(i), rh21(i + vec2(1, 0)), f.x), mix(rh21(i + vec2(0, 1)), rh21(i + vec2(1, 1)), f.x), f.y); }
        ` + sh.fragmentShader;
      }
      if (edgeFade) {
        sh.vertexShader = 'attribute float _edge;\nvarying float vRoadEdge;\n' +
          sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vRoadEdge = _edge;');
        sh.fragmentShader = 'varying float vRoadEdge;\n' +
          sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
            if (vRoadEdge < 0.995) {
              // Round 2: 16 px/m 픽셀 단위로 깨지는 돌길-잔디 경계(직선 절단 느낌 제거)
              vec2 ep = floor(vRoadWorld.xz * 16.0) / 16.0;
              float wBreak = (rvn(ep * 1.8 + vec2(4.2, 1.9)) - 0.5) * 0.42 + (rvn(ep * 4.5) - 0.5) * 0.22;
              float bayer = fract(dot(mod(floor(vRoadWorld.xz * 32.0), 4.0), vec2(0.31, 0.17)));
              if (vRoadEdge + wBreak < 0.28 + bayer * 0.48) discard;
            }
          `);
      }
      if (cobbleVar) {
        sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
            // Round 2: 광장 돌바닥 반복감 완화(돌 단위 명도/색조 편차 + 균열 어두움 + 틈새 이끼 + 분수 물웅덩이)
            vec2 pGrid = floor(vRoadWorld.xz * 32.0) / 32.0;
            vec2 tileCell = floor(vRoadWorld.xz * 2.5);
            float tileHash = rh21(tileCell);
            float macroTone = rvn(pGrid * 0.65 + vec2(5.1, 2.3));
            float stain = smoothstep(0.62, 0.92, rvn(pGrid * 1.45 + vec2(13.7, 8.2)));
            float mossCrev = smoothstep(0.74, 0.94, rvn(pGrid * 2.8 + vec2(2.4, 9.1))) * smoothstep(0.20, 0.55, 1.0 - dot(diffuseColor.rgb, vec3(0.33)));
            vec3 tintVar = mix(vec3(0.88, 0.90, 0.96), vec3(1.06, 1.02, 0.96), tileHash);
            diffuseColor.rgb *= tintVar * (0.86 + 0.24 * macroTone) * (1.0 - stain * 0.14);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.27, 0.19), mossCrev * 0.55);
            // 분수 주변 비대칭 젖은 돌·물웅덩이 4엽
            vec2 fRel = vRoadWorld.xz - vec2(0.0, 1.0);
            float fRad = length(fRel);
            float fAng = atan(fRel.y, fRel.x);
            float fLobe = 0.45 * sin(fAng * 3.0 + 0.9) + 0.30 * cos(fAng * 2.0 - 0.6);
            float fPuddle = (1.0 - smoothstep(2.45, 3.65 + fLobe, fRad)) * smoothstep(2.10, 2.42, fRad);
            float fPudPool = smoothstep(0.42, 0.78, fPuddle * (0.68 + 0.55 * rvn(pGrid * 2.2)));
            diffuseColor.rgb *= (1.0 - fPuddle * 0.22);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.31, 0.44), fPudPool * 0.36);
          `);
      }
      if (wetSpots) {
        sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
            // 분수 주변 물웅덩이·대장간 화로 앞·광장 모닥불·공방 거리 화로 젖은 돌 반사 변조
            vec2 fRelR = vRoadWorld.xz - vec2(0.0, 1.0);
            float fRadR = length(fRelR);
            float fLobeR = 0.45 * sin(atan(fRelR.y, fRelR.x) * 3.0 + 0.9) + 0.30 * cos(atan(fRelR.y, fRelR.x) * 2.0 - 0.6);
            float wetFount = (1.0 - smoothstep(2.45, 3.80 + fLobeR, fRadR)) * smoothstep(2.05, 2.40, fRadR);
            float dForge = length(vRoadWorld.xz - vec2(-9.5, -2.1));
            float wetForge = (1.0 - smoothstep(1.2, 4.0, dForge)) * 0.55;
            float dCamp = length(vRoadWorld.xz - vec2(4.95, 3.45));
            float wetCamp = (1.0 - smoothstep(0.6, 2.5, dCamp)) * 0.50;
            float inStreet = (1.0 - smoothstep(1.8, 3.6, abs(vRoadWorld.x + 28.5))) * smoothstep(-10.5, -14.5, vRoadWorld.z) * smoothstep(-32.5, -29.0, vRoadWorld.z);
            float dBrz = min(length(vRoadWorld.xz - vec2(-31.55, -21.25)), length(vRoadWorld.xz - vec2(-25.35, -20.45)));
            float wetStreet = max(inStreet * 0.45, (1.0 - smoothstep(1.4, 4.8, dBrz)) * 0.68);
            float wet = clamp(max(max(wetForge, wetFount), max(wetCamp, wetStreet)), 0.0, 1.0);
            roughnessFactor = mix(roughnessFactor, 0.24, wet);
          `);
      }
    };
    mat.customProgramCacheKey = () => `village-road-px-r2-${wetSpots ? 'wet' : 'dry'}-${edgeFade ? 'dither' : 'solid'}-${cobbleVar ? 'var' : 'plain'}`;
    return mat;
  };

  const cobble = cobD ? patchRoad(new THREE.MeshStandardMaterial({
    map: cobD,
    normalMap: cobN || null,
    normalScale: new THREE.Vector2(.95, .95),
    roughness: .90,
    metalness: .02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  }), { wetSpots: true, edgeFade: true, cobbleVar: true }) : M.cobble;

  const cobblePlaza = cobD ? patchRoad(new THREE.MeshStandardMaterial({
    map: cobD,
    normalMap: cobN || null,
    normalScale: new THREE.Vector2(.95, .95),
    roughness: .90,
    metalness: .02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  }), { wetSpots: true, edgeFade: false, cobbleVar: true }) : M.cobble;

  const flag = flgD ? patchRoad(new THREE.MeshStandardMaterial({
    map: flgD,
    normalMap: flgN || null,
    normalScale: new THREE.Vector2(.88, .88),
    roughness: .91,
    metalness: .02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  }), { wetSpots: false, edgeFade: true, cobbleVar: true }) : M.flag;

  const dirt = drtD ? patchRoad(new THREE.MeshStandardMaterial({
    map: drtD,
    normalMap: drtN || null,
    normalScale: new THREE.Vector2(.78, .78),
    roughness: .96,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  }), { wetSpots: false, edgeFade: true, cobbleVar: false }) : new THREE.MeshStandardMaterial({ map: grainTexture('soil'), color: 0x736253, roughness: .96 });

  const curb = curbD ? new THREE.MeshStandardMaterial({
    map: curbD,
    normalMap: flgN || null,
    normalScale: new THREE.Vector2(.80, .80),
    color: 0xc2c8d2,
    roughness: .92,
    metalness: .02,
  }) : M.stoneDark;

  return { cobble, cobblePlaza, flag, dirt, curb };
}

function gridGeometry(xs, zs, vertex) {
  const pos = [], colors = [], splats = [], uv = [], indices = [];
  for (let zi = 0; zi < zs.length; zi++) for (let xi = 0; xi < xs.length; xi++) {
    const x = xs[xi], z = zs[zi];
    const [vx, y, vz, color, u, v, splat] = vertex(x, z);
    pos.push(vx, y, vz);
    uv.push(u ?? vx / 2.0, v ?? vz / 2.0);
    if (color) colors.push(color.r, color.g, color.b);
    if (splat) splats.push(splat[0], splat[1], splat[2], splat[3]);
    if (xi + 1 === xs.length || zi + 1 === zs.length) continue;
    const a = zi * xs.length + xi, b = a + xs.length;
    indices.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (colors.length) geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  if (splats.length) geometry.setAttribute('_splat', new THREE.Float32BufferAttribute(splats, 4));
  geometry.computeVertexNormals();
  return geometry;
}
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => THREE.MathUtils.lerp(a, b, i / n));

function terrain(W, grass) {
  const xs = [...range(-44, -22, 26).slice(0, -1), ...range(-22, -16.65, 24).slice(0, -1), ...range(-16.65, 38, 54)];
  const zs = [...range(-42, -10.5, 32).slice(0, -1), ...range(-10.5, 14.5, 56).slice(0, -1), ...range(14.5, 35, 20)];
  const color = new THREE.Color();
  const geo = gridGeometry(xs, zs, (x, z) => {
    const n = noise(x * .7, z * .7);
    // 텍스처 알베도가 ART_DIRECTION §3.3 기준을 따르므로 버텍스 색은 완만한 거시 명암(0.86~1.08)만 부여
    const shade = .86 + .20 * bell(.15, .85, n);
    color.setRGB(shade * .96, shade, shade * 1.02);
    const splat = computeSplat(x, z);
    if (splat[2] > .2) color.multiplyScalar(1 - splat[2] * .22);
    let y = streamBedHeight(x, z);
    // 비플레이 북측 외곽(Z < -33.7, 공방 거리 난간 너머)은 계곡 절벽 사면으로 자연 하강
    if (z < -33.7 && x < -17.0) {
      const drop = clamp((-33.7 - z) / 6.8, 0, 1);
      y -= drop * drop * 5.6;
      color.multiplyScalar(1 - drop * .38);
    }
    return [x, y, z, color, x / 2.0, z / 2.0, splat];
  });
  const ground = surface(W.scene, geo, grass, 0, 0, 0, false);
  ground.name = 'Village meadow and cut stream bed';
}

function stream(W) {
  const { north, south, water } = VILLAGE_STREAM;
  const geo = gridGeometry([-1, -.81, -.54, 0, .54, .81, 1], range(north, south, 154), (side, z) => {
    const section = streamSection(z);
    return [section.x + side * section.width * 1.05, water, z, null, (side + 1) / 2, z];
  });
  // ART_DIRECTION v2.0 §2.4 수면: 회청 황혼 짙은 남색(#142333) + 달빛·화염 반사 스파클(#7A9EB8)
  const material = new THREE.ShaderMaterial({
    name: 'Village stream',
    uniforms: {
      time: U.time,
      deep: { value: new THREE.Color(0x0c1624) },
      shallows: { value: new THREE.Color(0x142333) },
      glint: { value: new THREE.Color(0x7a9eb8) },
    },
    vertexShader: `
      varying vec2 vStream;
      #include <fog_pars_vertex>
      void main() {
        vStream = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform float time;
      uniform vec3 deep, shallows, glint;
      varying vec2 vStream;
      #include <fog_pars_fragment>
      float shHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float shNoise(vec2 p){
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(shHash(i), shHash(i + vec2(1.0, 0.0)), f.x), mix(shHash(i + vec2(0.0, 1.0)), shHash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        float t = vStream.y - time * .38;
        float side = abs(vStream.x - .5) * 2.0;
        float flow = shNoise(vec2(vStream.x * 6.0, t * 2.2));
        float fineA = shNoise(vec2(vStream.x * 18.0, t * 6.5));
        float fineB = shNoise(vec2(vStream.x * 26.0 + 4.3, t * 9.2 - time * .45));
        float wave = sin(t * 11.0 + sin(vStream.x * 12.0 + t * .9) * .9) * .5 + .5;
        vec3 base = mix(deep, shallows, clamp(side * side * .68 + flow * .22 + wave * .06, 0.0, 1.0));
        // 미세하고 얇은 달빛 반사 스파클 (큰 흰 얼룩 방지)
        float sparkle = smoothstep(.62, .94, fineA * fineB * 1.48) * (1.0 - side * .45) * .48;
        float streak = smoothstep(.90, 1.0, sin(t * 16.0 + vStream.x * 28.0) * .5 + .5) * smoothstep(.58, .92, fineB) * .22;
        float bankRipple = smoothstep(.85, .98, side) * smoothstep(.42, .90, flow) * .15;
        vec3 col = base + glint * (sparkle + streak + bankRipple);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    fog: true,
  });
  material.uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...material.uniforms };
  const waterMesh = surface(W.scene, geo, material, 0, 0, 0, false);
  waterMesh.layers.set(1);
  waterMesh.name = 'Creek current and bank foam';
}

function instances(W, name, geometry, material, placements, { shadow = false, reflect = false } = {}) {
  if (!placements.length) { geometry.dispose(); return; }
  const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
  const pivot = new THREE.Object3D();
  placements.forEach(({ x, y, z, sx, sy, sz, ry = 0, rz = 0, color }, i) => {
    pivot.position.set(x, y, z);
    pivot.scale.set(sx, sy, sz);
    pivot.rotation.set(0, ry, rz);
    pivot.updateMatrix();
    mesh.setMatrixAt(i, pivot.matrix);
    if (color) mesh.setColorAt(i, color);
  });
  mesh.name = name;
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  if (!reflect) mesh.layers.set(1);
  mesh.computeBoundingSphere();
  W.scene.add(mesh);
}

function bridges(W, M) {
  const planks = [], posts = [], rails = [], stones = [];
  const stoneDecks = [], stoneParapets = [], stoneCaps = [];
  for (const bridge of ALL_VILLAGE_BRIDGES) {
    const [left, right] = bridgeSpan(bridge), { z, halfWidth } = bridge;
    const count = 16, step = (right - left) / count;
    if (bridge.stone) {
      // 신규 석조 아치 다리 (forge-footbridge, 통행 폭 2.70m, 난간 외곽 Z=[-9.28,-9.10] / [-6.40,-6.22])
      for (let i = 0; i < count; i++) {
        const x = left + (i + .5) * step, y = bridgeHeight(bridge, x);
        const slope = Math.atan2(bridgeHeight(bridge, x + .07) - bridgeHeight(bridge, x - .07), .14);
        const shade = .74 + .16 * noise(x * 2.4, z);
        stoneDecks.push({ x, y: y - .12, z, sx: step + .02, sy: .24, sz: halfWidth * 2 + .36, rz: slope,
          color: new THREE.Color(shade * .90, shade * .92, shade * .98) });
        // 아치 하부 석조 지지대(개울 양단 경사)
        const archDepth = Math.max(.18, y - VILLAGE_STREAM.water - .05);
        if (i <= 3 || i >= count - 4) {
          stones.push({ x, y: (y + VILLAGE_STREAM.water) / 2 - .12, z, sx: step + .03, sy: archDepth, sz: halfWidth * 2 + .24 });
        }
      }
      for (const side of [-1, 1]) {
        const edge = z + side * (halfWidth + .09);
        for (let i = 0; i < 8; i++) {
          const x = THREE.MathUtils.lerp(left + .24, right - .24, (i + .5) / 8), y = bridgeHeight(bridge, x);
          const slope = Math.atan2(bridgeHeight(bridge, x + .1) - bridgeHeight(bridge, x - .1), .2);
          const blockW = (right - left - .48) / 8;
          stoneParapets.push({ x, y: y + .26, z: edge, sx: blockW - .02, sy: .52, sz: .18, rz: slope,
            color: new THREE.Color().setScalar(.72 + .14 * noise(x * 3, edge)) });
          stoneCaps.push({ x, y: y + .55, z: edge, sx: blockW + .02, sy: .09, sz: .24, rz: slope });
        }
        // 양 끝 4개 석조 기둥 볼라드
        for (const bx of [left + .16, right - .16]) {
          const by = bridgeHeight(bridge, bx);
          stoneParapets.push({ x: bx, y: by + .42, z: edge, sx: .30, sy: .84, sz: .28,
            color: new THREE.Color(0x8a929e) });
          stoneCaps.push({ x: bx, y: by + .88, z: edge, sx: .36, sy: .10, sz: .34 });
        }
      }
      continue;
    }
    for (let i = 0; i < count; i++) {
      const x = left + (i + .5) * step, y = bridgeHeight(bridge, x);
      const slope = Math.atan2(bridgeHeight(bridge, x + .07) - bridgeHeight(bridge, x - .07), .14);
      planks.push({ x, y: y - .065, z, sx: step - .013, sy: .13, sz: halfWidth * 2 + .18, rz: slope,
        color: new THREE.Color().setScalar(.72 + .22 * noise(x * 2, z)) });
    }
    for (const side of [-1, 1]) {
      const edge = z + side * halfWidth;
      for (let i = 0; i <= 4; i++) {
        const x = THREE.MathUtils.lerp(left + .13, right - .13, i / 4), y = bridgeHeight(bridge, x);
        posts.push({ x, y: y + .36, z: edge, sx: .135, sy: .82, sz: .14 });
        if (i === 4) continue;
        const nextX = THREE.MathUtils.lerp(left + .13, right - .13, (i + 1) / 4);
        const delta = bridgeHeight(bridge, nextX) - y;
        rails.push({ x: (x + nextX) / 2, y: y + delta * .5 + .69, z: edge,
          sx: Math.hypot(nextX - x, delta) + .05, sy: .094, sz: .11, rz: Math.atan2(delta, nextX - x) });
      }
    }
    for (const x of [left + .52, right - .52]) {
      stones.push({ x, y: (bridgeHeight(bridge, x) + VILLAGE_STREAM.water) / 2 - .11, z,
        sx: .39, sy: bridgeHeight(bridge, x) - VILLAGE_STREAM.water + .10, sz: halfWidth * 1.95 });
    }
  }
  instances(W, 'Footbridge boards', new THREE.BoxGeometry(), M.wood, planks, { shadow: true, reflect: true });
  instances(W, 'Footbridge rails', new THREE.BoxGeometry(), M.woodDark, [...posts, ...rails], { shadow: true, reflect: true });
  instances(W, 'Stone bridge deck', new THREE.BoxGeometry(), M.flag, stoneDecks, { shadow: true, reflect: true });
  instances(W, 'Stone bridge parapets', new THREE.BoxGeometry(), M.stone, stoneParapets, { shadow: true, reflect: true });
  instances(W, 'Stone bridge caps', new THREE.BoxGeometry(), M.stoneDark, stoneCaps, { shadow: true, reflect: true });
  instances(W, 'Stone bridge abutments', new THREE.BoxGeometry(), M.stone, stones, { reflect: true });
}

function brickWall(W, M, from, to, y, h, z, depth) {
  const rand = random(Math.floor(Math.abs(from) * 30 + h * 17));
  const bricks = [], moss = [], courses = Math.ceil(h / .31), course = h / courses;
  for (let j = 0; j < courses; j++) {
    for (let x = from; x < to - .035;) {
      const w = Math.min(to - x, (j % 2 && x === from) ? .44 : .60 + rand() * .37);
      const center = x + w / 2, cy = y + course * (j + .5);
      bricks.push({ x: center, y: cy, z: z + (rand() - .5) * .13, sx: Math.max(.03, w - .027), sy: course - .028, sz: depth,
        color: new THREE.Color().setHSL(.58 + rand() * .05, .08 + rand() * .08, .44 + rand() * .18) });
      if (rand() < .23) moss.push({ x: center, y: cy - .044, z: z + depth / 2 + .042, sx: w * .44, sy: course * .26, sz: .092,
        ry: rand(), color: new THREE.Color(rand() > .65 ? 0x3a543c : 0x283e2d) });
      x += w;
    }
  }
  instances(W, 'Staggered retaining masonry', new THREE.BoxGeometry(), M.stone, bricks, { reflect: true });
  instances(W, 'Retaining wall moss', new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial(), moss);
}

/** Z축 방향 서측 석조 옹벽 (중층·상층 테라스 서쪽 측면 마감 — forge-street 동측 배경) */
function brickWallZ(W, M, zFrom, zTo, y, h, x, depth) {
  const rand = random(Math.floor(Math.abs(zFrom) * 29 + h * 19));
  const bricks = [], moss = [], courses = Math.ceil(h / .31), course = h / courses;
  for (let j = 0; j < courses; j++) {
    for (let z = zFrom; z < zTo - .035;) {
      const w = Math.min(zTo - z, (j % 2 && z === zFrom) ? .46 : .62 + rand() * .36);
      const center = z + w / 2, cy = y + course * (j + .5);
      bricks.push({ x: x + (rand() - .5) * .11, y: cy, z: center, sx: depth, sy: course - .028, sz: Math.max(.03, w - .027),
        color: new THREE.Color().setHSL(.58 + rand() * .05, .08 + rand() * .07, .42 + rand() * .16) });
      if (rand() < .22) moss.push({ x: x - depth / 2 - .04, y: cy - .04, z: center, sx: .09, sy: course * .26, sz: w * .42,
        ry: rand(), color: new THREE.Color(rand() > .65 ? 0x3a543c : 0x283e2d) });
      z += w;
    }
  }
  instances(W, 'West terrace retaining masonry', new THREE.BoxGeometry(), M.stone, bricks, { reflect: true });
  instances(W, 'West terrace moss', new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial(), moss);
}

function terraces(W, M, grass) {
  const { left, right, front, back, height } = UPPER_TERRACE;
  const { x, south, width } = UPPER_STEPS;
  const min = x - width / 2, max = x + width / 2;
  const color = new THREE.Color();
  const splatPlane = (a, b, near, far, y, nx, nz) => surface(W.scene, gridGeometry(range(a, b, nx), range(far, near, nz), (px, pz) => {
    const shade = .88 + .16 * bell(.15, .85, noise(px * .7, pz * .7));
    color.setRGB(shade * .96, shade, shade * 1.02);
    return [px, y, pz, color, px / 4.0, pz / 4.0, computeSplat(px, pz)];
  }), grass, 0, 0, 0, false);
  splatPlane(left, right, front, back, height, 28, 12);
  splatPlane(-18.5, 18.5, -9.50, front, 1.201, 28, 10);
  brickWall(W, M, left, min, 1.15, height - 1.15, front - .20, .53);
  brickWall(W, M, max, right, 1.15, height - 1.15, front - .20, .53);
  brickWall(W, M, -18.35, -2.24, .02, 1.19, -9.49, .48);
  brickWall(W, M, 2.24, 18.35, .02, 1.19, -9.49, .48);
  // forge-street 동측 테라스 측면 옹벽(중층 Z=-17.35..-9.5, 상층 Z=-25.45..-17.35) + 상단 석조 두겁
  brickWallZ(W, M, front, -9.45, .02, 1.24, -17.88, .54);
  brickWallZ(W, M, back, front, .20, height - .18, -17.85, .58);
  surface(W.scene, new THREE.BoxGeometry(.64, .12, Math.abs(front - (-9.45))), M.stoneDark, -17.88, 1.27, (front - 9.45) / 2);
  surface(W.scene, new THREE.BoxGeometry(.68, .12, Math.abs(back - front)), M.stoneDark, -17.85, height + .056, (back + front) / 2);
  // forge-street 북단 원경 성탑 개방 난간 (Z=-33.15, X=-31.8..-25.2, 낮은 0.92m 석조·철책으로 원경 시야 확보)
  const northY = W.map.heightAt(-28.5, -33.1);
  surface(W.scene, new THREE.BoxGeometry(6.6, .52, .36), M.stone, -28.5, northY + .24, -33.15);
  surface(W.scene, new THREE.BoxGeometry(6.7, .09, .42), M.stoneDark, -28.5, northY + .52, -33.15);
  for (const px of [-31.5, -29.8, -27.2, -25.5]) {
    surface(W.scene, new THREE.BoxGeometry(.28, .96, .34), M.stoneDark, px, northY + .48, -33.15);
  }
  surface(W.scene, new THREE.BoxGeometry(6.2, .06, .06), M.iron, -28.5, northY + .86, -33.15);
  for (let i = 0; i < 19; i++) {
    const rx = -31.3 + i * (5.6 / 18);
    surface(W.scene, new THREE.BoxGeometry(.045, .36, .045), M.iron, rx, northY + .70, -33.15, false);
  }
  placeModel(W.scene, villageModelId('timber_steps'), {
    x, y: 1.20, z: (south + front) / 2, w: width + .15, h: 2.28, d: south - front + .14,
  });
  // Post-and-cap edging follows the silhouettes of the two retaining tiers.
  for (const [a, b] of [[left, min], [max, right]]) {
    const cap = new THREE.BoxGeometry(b - a, .12, .61);
    surface(W.scene, cap, M.stoneDark, (a + b) / 2, height + .056, front - .18);
  }
  const soil = surface(W.scene, new THREE.BoxGeometry(right - left, 1.3, .7), M.stoneDark,
    (left + right) / 2, height - .64, back);
  soil.name = 'Upper terrace rear cut';
}

/** 알파 카드 잎 클러스터 지오메트리(구면 바깥쪽 부드러운 노멀 + 버텍스 음영) */
function cardClusterGeometry(centres, cardsPerLobe, sizeRange, tints, seed) {
  const rand = random(seed);
  const pos = [], nor = [], uv = [], rgb = [], idx = [];
  let cxSum = 0, cySum = 0, czSum = 0;
  for (const [x, y, z] of centres) { cxSum += x; cySum += y; czSum += z; }
  const centerX = cxSum / Math.max(1, centres.length);
  const centerY = cySum / Math.max(1, centres.length);
  const centerZ = czSum / Math.max(1, centres.length);
  const nVec = new THREE.Vector3(), col = new THREE.Color(), tmp = new THREE.Vector3();
  const euler = new THREE.Euler(), quat = new THREE.Quaternion();

  centres.forEach(([lx, ly, lz, sx, sy, sz], lIdx) => {
    const baseCol = new THREE.Color(tints[lIdx % tints.length]);
    for (let k = 0; k < cardsPerLobe; k++) {
      const u = (k + .5) / cardsPerLobe;
      const theta = Math.acos(1 - 2 * u) + (rand() - .5) * .35;
      const phi = k * 2.3999632 + (rand() - .5) * .45;
      const rad = .45 + rand() * .50;
      const dx = Math.sin(theta) * Math.cos(phi), dy = Math.cos(theta), dz = Math.sin(theta) * Math.sin(phi);
      const px = lx + dx * sx * rad, py = ly + dy * sy * rad, pz = lz + dz * sz * rad;
      const s = THREE.MathUtils.lerp(sizeRange[0], sizeRange[1], rand());
      const hw = s * (.46 + rand() * .12), hh = s * (.44 + rand() * .12);
      euler.set((rand() - .5) * 1.1, Math.atan2(dx, dz) + (rand() - .5) * 1.3, (rand() - .5) * .8, 'YXZ');
      quat.setFromEuler(euler);
      const flip = rand() < .5 ? 1 : 0;
      const base = pos.length / 3;
      const corners = [
        [-hw, -hh, 0, 1 - flip, 0],
        [hw, -hh, 0, flip, 0],
        [hw, hh, 0, flip, 1],
        [-hw, hh, 0, 1 - flip, 1],
      ];
      for (const [cx, cy, cz, u0, v0] of corners) {
        tmp.set(cx, cy, cz).applyQuaternion(quat);
        const wx = px + tmp.x, wy = py + tmp.y, wz = pz + tmp.z;
        pos.push(wx, wy, wz);
        nVec.set(wx - centerX, (wy - centerY) * 1.15 + .45, wz - centerZ).normalize();
        nor.push(nVec.x, nVec.y, nVec.z);
        uv.push(u0, v0);
        const shade = .78 + .26 * clamp((wy - centerY) / 1.5 + .5, 0, 1) + (rand() - .5) * .08;
        col.copy(baseCol).multiplyScalar(shade);
        rgb.push(col.r, col.g, col.b);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  g.setIndex(idx);
  return g;
}

function foliage(W) {
  const leafTex = environmentTexture('village_leaf_card');
  const material = leafTex
    ? softFoliage(new THREE.MeshStandardMaterial({
        map: leafTex,
        alphaTest: .5,
        side: THREE.DoubleSide,
        roughness: .92,
        metalness: 0,
        vertexColors: true,
      }))
    : new THREE.MeshStandardMaterial({ map: grainTexture('grass'), roughness: .93, vertexColors: true });

  // ART_DIRECTION §3.3 식생: 알파 카드 클러스터 + 어두운 야간 녹색
  const tints = [0xc2d4c2, 0xd4e2d0, 0xb2c8b6, 0xdce6d4];
  const crown = cardClusterGeometry([
    [-.81, 3.05, -.18, .92, .78, .78], [.76, 3.20, .31, .92, .78, .80], [.04, 3.04, .68, .95, .68, .78],
    [.44, 3.76, -.64, .82, .82, .76], [-.65, 3.71, .45, .85, .78, .78], [.07, 4.35, .03, .88, .84, .76],
  ], 14, [.95, 1.32], tints, 47);
  W.villageFoliage = { crown, material };

  const shrub = cardClusterGeometry([
    [-.56, .38, .12, .56, .42, .48], [-.08, .54, -.12, .62, .50, .52],
    [.48, .40, .16, .54, .44, .54], [.74, .28, -.18, .38, .34, .38],
  ], 12, [.52, .78], tints, 809);

  const rand = random(771);
  const placements = [
    ...Array.from({ length: 23 }, (_, i) => {
      const z = -8.7 + i * .91, channel = streamSection(z);
      const side = i % 3 ? -1 : 1;
      return [channel.x + side * (channel.width + .52 + rand() * .63), z, .40 + rand() * .38];
    }).filter(([, z]) => ALL_VILLAGE_BRIDGES.every(b => Math.abs(z - b.z) > 1.75)),
    [-5.8, 5.7, .65], [-4.6, 4.7, .57], [4.95, 5.92, .62], [8.25, 7.2, .52],
    [-4.2, -5.1, .60], [-5.1, -4.48, .53], [4.96, -4.7, .44], [-10.45, 8.1, .46],
    [-25.35, 10.6, .92], [-24.55, -6.55, .94], [-26.45, 4.4, .81],
    [-14, -16.02, .71], [-9.5, -16.72, .63], [-2.38, -16.74, .53], [10.3, -16.37, .78],
    [-15.92, -19.42, .61], [13.9, -22.45, .70], [-24.1, -6.05, .85],
    // forge-street 외곽 옹벽·건물 뒤편 덤불(통행 띠 X∈[-30.95,-26.05] 바깥)
    [-19.2, -13.2, .78], [-19.4, -20.8, .72], [-19.2, -28.0, .82],
    [-38.4, -13.8, .85], [-38.5, -20.2, .80], [-38.2, -27.5, .84],
  ].map(([x, z, s]) => ({ x, y: W.map.heightAt(x, z), z, ry: rand() * 6.28, sx: s, sy: s * (.81 + rand() * .35), sz: s }));
  // Round 3: silhouette overlap at the plaza edges, inside existing flowerbeds.
  // Reuse the same instanced draw call and alpha card texture.
  if (leafTex) {
    for (const { x, z, scale, yaw } of VILLAGE_FOREGROUND_BEDS) {
      placements.push({ x, z, y: W.map.heightAt(x, z) + .24, ry: yaw,
        sx: scale, sy: scale * 1.65, sz: scale });
    }
  }
  instances(W, 'Layered hedge and riverside shrubs', shrub, material, placements, { shadow: false });
}

export function villageTree(W, x, z, scale) {
  // 알파 카드 수관이 내장된 alder_tree.glb 전체를 그대로 배치해 GLB 감사 규격과 인게임 외형을 일치시킨다
  const group = placeModel(W.scene, villageModelId('alder_tree'), {
    x, y: W.map.heightAt(x, z), z, scale,
    ry: x * .41 + z * .18, align: false, reflect: false,
  });
  if (group) {
    group.scale.multiply(new THREE.Vector3(1 + .06 * Math.sin(z), .95 + .08 * Math.cos(x), 1 + .06 * Math.sin(x)));
  }
  return group;
}

function groundDetail(W) {
  const rand = random(983), tufts = [], stones = [], petals = [];
  const clusters = [
    [-5, 3.2, 5, 5.0, 75], [4.6, 5.2, 5.2, 5.1, 90], [-5.8, -4.4, 6, 5, 90], [5.3, -5.1, 6, 5.5, 88],
    [-10.9, 3.5, 8, 7.0, 105], [10.8, 8.2, 7, 6.0, 100], [-13, 9.3, 8, 6.0, 115], [1.2, 9, 8, 5.0, 96],
    [-22.7, 3.9, 9.4, 17, 350], [-22.4, -5.8, 7.8, 6.4, 145], [-6.8, -19.7, 18, 7.2, 202],
    [9.1, -20.2, 14, 7, 168], [-10.7, -11.75, 12, 5, 105], [10.7, -12.8, 11, 4.4, 94],
    // forge-street 외곽 풀·돌멩이 (충돌체·보행로 자동 제외)
    [-28.5, -13.5, 14, 7, 110], [-22.5, -20.8, 6, 12, 80], [-34.5, -20.5, 6, 12, 80], [-28.5, -29.5, 14, 7, 90],
  ];
  const plant = new THREE.Color();
  for (const [cx, cz, w, d, n] of clusters) for (let i = 0; i < n; i++) {
    const radius = Math.sqrt(rand()), angle = rand() * Math.PI * 2;
    const x = cx + Math.cos(angle) * w * .5 * radius, z = cz + Math.sin(angle) * d * .5 * radius;
    // Buildings, walls, raised beds and bridge rails use the authoritative town colliders.
    const [lx, lz] = toL(x, z);
    if (W.map.colliders.some(c => c.rx ? Math.hypot((lx - c.x) / c.rx, (lz - c.y) / c.ry) < 1
      : lx > c.x && lx < c.x + c.w && lz > c.y && lz < c.y + c.h)) continue;
    const plaza = Math.hypot(x, z - 1), s = .52 + rand() * .95;
    if (plaza < 4.72 || VILLAGE_ROUTES.some(r => pathDistance(x, z, r.points) < r.width * .54)) continue;
    const y = W.map.heightAt(x, z) - .013;
    const ry = rand() * 6.28;
    if (rand() < .18) {
      stones.push({ x, y: y + .028, z, sx: .10 * s, sy: .065 * s, sz: .07 * s, ry,
        color: new THREE.Color(rand() < .5 ? 0x626a74 : 0x4f5760) });
    } else {
      // ART_DIRECTION §3.3 식생 알베도 범위(#283D2D ~ #4A664C)
      plant.setHex(rand() < .27 ? 0x466048 : rand() < .58 ? 0x354e39 : 0x283c2c);
      tufts.push({ x, y, z, sx: s, sy: s * (.65 + rand() * .5), sz: s, ry, color: plant.clone() });
      if (rand() < .11) petals.push({ x: x + .032, y: y + .163 * s, z, sx: s * .045, sy: s * .040, sz: s * .045, ry,
        color: new THREE.Color(rand() < .47 ? 0x9b8ec4 : rand() < .55 ? 0xc2a25c : 0xb4bab2) });
    }
  }
  const blades = new THREE.BufferGeometry();
  blades.setAttribute('position', new THREE.Float32BufferAttribute([
    -.084, 0, .018, -.016, 0, .012, -.082, .157, .046,
    -.028, 0, 0, .043, 0, 0, .057, .256, -.029,
    .02, 0, .043, .075, 0, .038, .127, .149, .066,
    .009, 0, -.045, .046, 0, .028, -.013, .193, -.058,
  ], 3));
  blades.computeVertexNormals();
  instances(W, 'Instanced meadow grasses', blades, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), tufts);
  instances(W, 'Loose stones', new THREE.DodecahedronGeometry(1), new THREE.MeshLambertMaterial(), stones);
  instances(W, 'Wildflower heads', new THREE.IcosahedronGeometry(1), new THREE.MeshLambertMaterial(), petals);
}

function woodlandEdge(W, M) {
  const rand = random(27844), slopes = [], grove = [], trunks = [];
  const pushEdge = (x, z, height, withTree = true, withRock = true) => {
    const s = .95 + rand() * .53, shade = .62 + rand() * .28;
    if (withRock) {
      slopes.push({ x, y: height - 1.16, z, sx: 2.4 + rand() * 1.8, sy: 1.65 + rand() * 1.55, sz: 2.15 + rand(), ry: rand() * 6,
        color: new THREE.Color(0x495b63).multiplyScalar(shade) });
    }
    if (!withTree) return;
    grove.push({ x, y: height, z, sx: s, sy: s * (1.05 + rand() * .35), sz: s, ry: rand() * 6,
      color: new THREE.Color().setScalar(shade) });
    trunks.push({ x, y: height + 1.27 * s, z, sx: .31 * s, sy: 2.85 * s, sz: .31 * s });
  };
  // 북동 상층 주택 뒤편(X ∈ [-16.5..+21], Z ∈ [-28.5..-31.8])
  for (let i = 0; i < 18; i++) {
    pushEdge(-16.5 + i * 2.15 + rand(), -28.2 - rand() * 3.1, 2.6 + rand() * 2.1, i % 5 !== 0);
  }
  // forge-street 북측 좌·우 능선(X=-28.5 원경 성탑 시야 통로 [-32.5..-24.5]는 완전 개방!)
  for (let i = 0; i < 10; i++) {
    const x = i < 5 ? (-43.5 + i * 2.2 + rand() * .6) : (-23.2 + (i - 5) * 1.6 + rand() * .5);
    pushEdge(x, -36.5 - rand() * 3.2, 1.8 + rand() * 1.6, i % 4 !== 0);
  }
  // 북측 전망 난간 아래 계곡 사면 수림대(성탑 아래 지평선을 감싸는 낮은 수관 — 좌·우 쌍둥이 성탑 시야 완전 개방)
  for (let i = 0; i < 7; i++) {
    const vx = -33.8 + i * 1.78 + (rand() - .5) * .6;
    const vz = -38.4 - rand() * 2.6;
    pushEdge(vx, vz, -5.2 + rand() * .6, true, false);
  }
  // forge-street 서측 외곽 숲(X ∈ [-44.5..-41.2], Z ∈ [-34..-9.5])
  for (let i = 0; i < 14; i++) {
    pushEdge(-41.2 - rand() * 3.2, -33.5 + i * 1.78, .9 + rand() * 1.4, i % 5 !== 0);
  }
  // 개울 정원 서측 외곽 숲(X ∈ [-34.5..-30.8], Z ∈ [-7.5..+14])
  for (let i = 0; i < 13; i++) {
    pushEdge(-31.2 - rand() * 3.4, -7.2 + i * 1.72, .45 + rand() * 1.4, i % 5 !== 0);
  }
  instances(W, 'Woodland rock slopes', new THREE.IcosahedronGeometry(1, 1), M.stone, slopes, { reflect: true });
  instances(W, 'Woodland trunks', new THREE.CylinderGeometry(.45, 1, 1, 6), M.woodDark, trunks);
  const crowns = cardClusterGeometry([
    [-.65, 3.1, .18, .92, .88, .86], [.68, 3.35, -.08, .84, .96, .80], [.08, 4.25, .04, .88, .98, .76],
  ], 10, [1.05, 1.48], [0xb6cab8, 0xc4d4c2, 0xd0dcc8], 1083);
  instances(W, 'Woodland crowns', crowns, W.villageFoliage.material, grove);
}

/** Round 2: 돌바닥-잔디 경계 연석·이끼 데칼·돌길 가장자리를 덮는 2D 픽셀 잔디 다발 및 여백 픽셀 빌보드 소품 */
function plazaBordersAndMicroClutter(W, roads) {
  const rand = random(9207);
  const crossCard = (w, h) => {
    const a = new THREE.PlaneGeometry(w, h);
    a.translate(0, h * .5, 0);
    const b = a.clone().rotateY(Math.PI / 2);
    return mergeGeometries([a, b], false);
  };
  const cardMat = tex => tex ? new THREE.MeshStandardMaterial({
    map: tex,
    alphaTest: .5,
    side: THREE.DoubleSide,
    roughness: .95,
    metalness: 0,
  }) : null;

  const tuftTex = environmentTexture('px_grass_tuft');
  const weedTex = environmentTexture('px_weed_flower');
  const pebTex = environmentTexture('px_pebbles_leaves');
  const mossTex = environmentTexture('px_moss_decal');

  // 1) 광장 주요 보행로 경계 연석(curb stone): 직선 절단을 부수는 불규칙 석재 연석 블록
  const curbs = [];
  const addCurbLine = (x0, z0, x1, z1, step = .68) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const cnt = Math.max(2, Math.round(len / step));
    const ang = Math.atan2(x1 - x0, z1 - z0);
    for (let i = 0; i < cnt; i++) {
      const t = (i + .5) / cnt;
      const x = THREE.MathUtils.lerp(x0, x1, t) + (rand() - .5) * .05;
      const z = THREE.MathUtils.lerp(z0, z1, t) + (rand() - .5) * .05;
      const y = W.map.heightAt(x, z);
      curbs.push({
        x, y: y + .032 + rand() * .018, z,
        sx: .20 + rand() * .04, sy: .09 + rand() * .035, sz: step * (.86 + rand() * .10),
        ry: ang + (rand() - .5) * .08,
        color: new THREE.Color().setScalar(.84 + rand() * .26),
      });
    }
  };
  // 남문 진입로 좌·우 연석
  addCurbLine(-1.42, 5.75, -1.42, 11.45, .64);
  addCurbLine(1.42, 5.75, 1.42, 11.45, .64);
  // 서측 대장간 진입로 남·북 연석
  addCurbLine(-4.65, 2.32, -8.55, 2.55, .66);
  addCurbLine(-4.65, -.52, -7.85, -.82, .66);
  // 동측 여관·상점길 남·북 연석
  addCurbLine(4.65, 2.38, 7.35, 2.55, .66);
  addCurbLine(4.65, -.45, 7.65, -.55, .66);
  // 중앙 원형 광장 외곽 분할 연석 (진입로 개구부 제외)
  for (let i = 0; i < 40; i++) {
    const ang = (i / 40) * Math.PI * 2;
    const x = Math.cos(ang) * 4.66;
    const z = 1.0 + Math.sin(ang) * 4.66;
    // 남/북/동/서 4개 도로 개구부는 비워 자연스럽게 연결
    if (Math.abs(x) < 1.55 || Math.abs(z - 1.0) < 1.45) continue;
    curbs.push({
      x, y: .036 + rand() * .016, z,
      sx: .24, sy: .095 + rand() * .03, sz: .62,
      ry: -ang + (rand() - .5) * .07,
      color: new THREE.Color().setScalar(.84 + rand() * .24),
    });
  }
  instances(W, 'Plaza curb stones', new THREE.BoxGeometry(1, 1, 1), roads.curb, curbs, { shadow: false });

  // 2) 돌바닥 가장자리를 살짝 덮는 2D 픽셀 잔디 다발 (px_grass_tuft)
  const grassTufts = [];
  const pushTuft = (x, z, sMin = .36, sMax = .64) => {
    const y = W.map.heightAt(x, z);
    const s = sMin + rand() * (sMax - sMin);
    grassTufts.push({
      x, y: y - .01, z,
      sx: s, sy: s * (.85 + rand() * .35), sz: s,
      ry: rand() * Math.PI,
      color: new THREE.Color().setScalar(.82 + rand() * .32),
    });
  };
  // 남문 도로·동서 도로·광장 외곽 경계를 따라 돌길 가장자리에 걸치도록 밀집 배치
  for (let z = 5.4; z <= 12.1; z += .46) {
    for (const side of [-1, 1]) {
      if (rand() < .82) pushTuft(side * (1.30 + (rand() - .35) * .42), z + (rand() - .5) * .25);
    }
  }
  for (let i = 0; i < 64; i++) {
    const ang = (i / 64) * Math.PI * 2 + (rand() - .5) * .06;
    const r = 4.48 + (rand() - .35) * .55;
    const x = Math.cos(ang) * r, z = 1.0 + Math.sin(ang) * r;
    if (Math.abs(x) < 1.25 || Math.abs(z - 1.0) < 1.15) continue;
    pushTuft(x, z, .34, .58);
  }
  for (let x = -10.8; x <= 10.2; x += .58) {
    if (Math.abs(x) < 4.5) continue;
    for (const dz of [-.58, 2.38]) {
      if (rand() < .74) pushTuft(x + (rand() - .5) * .25, dz + (rand() - .5) * .35, .36, .62);
    }
  }
  // 남쪽 담장·화단·가로등·건물 모서리 주변 잡초/잔디 다발
  const hotspots = [
    [-4.75, -1.35], [3.85, -2.25], [-5.15, 5.65], [3.75, 4.85], [-9.65, 9.15], [8.35, 10.15],
    [-3.85, 4.35], [3.25, 5.35], [-5.10, -4.35], [4.55, -5.05], [-8.35, 10.65], [6.55, 11.15],
    [-2.8, 12.35], [2.8, 12.35], [-5.5, 12.3], [5.5, 12.3], [-10.8, 7.6], [8.6, 9.4],
    [-7.6, -2.4], [7.8, 2.8], [7.8, 5.2], [-4.55, 8.35], [5.65, -1.55],
  ];
  const weeds = [], pebs = [], mossDecals = [];
  for (const [hx, hz] of hotspots) {
    for (let k = 0; k < 5; k++) {
      const a = rand() * Math.PI * 2, rad = .35 + rand() * 1.05;
      const x = hx + Math.cos(a) * rad, z = hz + Math.sin(a) * rad;
      if (Math.hypot(x, z - 1) < 2.55) continue;
      if (k < 2) pushTuft(x, z, .38, .66);
      else if (k < 4) {
        const s = .40 + rand() * .28;
        weeds.push({ x, y: W.map.heightAt(x, z) - .01, z, sx: s, sy: s, sz: s, ry: rand() * Math.PI, color: new THREE.Color().setScalar(.86 + rand() * .24) });
      } else {
        const s = .46 + rand() * .26;
        pebs.push({ x, y: W.map.heightAt(x, z) + .01, z, sx: s, sy: s * .75, sz: s, ry: rand() * Math.PI, color: new THREE.Color().setScalar(.86 + rand() * .24) });
      }
    }
  }
  // 광장 가장자리·분수 외연·남문 아치 기단 이끼 데칼 (px_moss_decal)
  const mossSpots = [
    [-2.52, 12.55, 1.35], [2.52, 12.55, 1.25], [-1.52, 8.9, .95], [1.55, 7.6, .85],
    [-1.48, 6.2, .80], [1.52, 10.3, .95], [-2.55, 1.85, .95], [2.45, .35, .90],
    [-1.85, 3.15, .85], [1.95, 2.75, .92], [-4.65, 2.45, 1.05], [4.55, -1.25, .95],
    [-4.85, 5.55, .95], [3.65, 4.95, .85], [8.55, 9.35, 1.15], [-8.2, 10.5, 1.15],
  ];
  for (const [mx, mz, ms] of mossSpots) {
    mossDecals.push({
      x: mx, y: W.map.heightAt(mx, mz) + .018, z: mz,
      sx: ms, sy: 1, sz: ms * (.82 + rand() * .32),
      ry: rand() * Math.PI * 2,
      color: new THREE.Color().setScalar(.84 + rand() * .22),
    });
  }

  const tuftMat = cardMat(tuftTex);
  if (tuftMat && grassTufts.length) {
    instances(W, 'Pixel road-edge grass tufts', crossCard(.58, .48), tuftMat, grassTufts, { shadow: false });
  }
  const weedMat = cardMat(weedTex);
  if (weedMat && weeds.length) {
    instances(W, 'Pixel weeds and wildflowers', crossCard(.60, .54), weedMat, weeds, { shadow: false });
  }
  const pebMat = cardMat(pebTex);
  if (pebMat && pebs.length) {
    instances(W, 'Pixel pebbles and fallen leaves', crossCard(.58, .38), pebMat, pebs, { shadow: false });
  }
  if (mossTex && mossDecals.length) {
    const mGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mMat = new THREE.MeshStandardMaterial({
      map: mossTex,
      transparent: true,
      alphaTest: .15,
      depthWrite: false,
      roughness: .96,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    instances(W, 'Pixel moss decals', mGeo, mMat, mossDecals, { shadow: false });
  }
}

export function buildVillageLandscape(W, M) {
  const grass = villageGroundMaterial();
  const roads = villageRoadMaterials(M);
  terrain(W, grass);
  terraces(W, M, grass);
  stream(W);
  bridges(W, M);
  foliage(W);
  woodlandEdge(W, M);
  groundDetail(W);
  plazaBordersAndMicroClutter(W, roads);
  return roads;
}
