/* Cached 3D assets. Map coordinates remain authoritative for collision and interactions. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { softFoliage } from './forest-ground.js';

const modelIds = [
  'house_moonlit_a', 'house_moonlit_b', 'guild_hall', 'fountain_moon', 'lamp_post',
  'tree_moon_a', 'tree_moon_b', 'tree_moon_c', 'terrace_stairs', 'props_town',
  'smithy_shell', 'smithy_forge', 'smithy_props', 'ruins_set',
];
const villageModels = [
  'timber_house', 'smithy_exterior', 'general_store', 'moon_inn', 'stone_arch',
  'timber_fence', 'timber_steps', 'flowerbed', 'alder_tree', 'hedgerow',
  'streetlamp', 'barrel', 'crate', 'hanging_sign',
];
export const villageModelId = name => 'moonlit/' + name;
export const hasVillageKit = () => villageModels.every(name => hasModel(villageModelId(name)));
/** 마을 v2 Round 1 모듈형 건축 키트 (Codex 제작, assets/hd2d/moonlit-village/v2-round1/) 로더 준비 */
export const VILLAGE_V2_MODULES = Object.freeze([
  'awning', 'balcony', 'brazier', 'campfire_logs', 'chimney',
  'door_home', 'door_shop', 'dormer', 'horse', 'noticeboard',
  'roof_corner', 'roof_gable', 'skull_sign', 'torch',
  'wall_plaster', 'wall_stone', 'wall_timber', 'weapon_rack',
  'window_arch', 'window_gothic', 'window_lit', 'window_plain',
]);
export const VILLAGE_V2_SAMPLES = Object.freeze(['forge_shop', 'smiths_lodging']);
export const villageV2ModuleId = name => 'moonlit/v2-round1/modules/' + name;
export const villageV2SampleId = name => 'moonlit/v2-round1/samples/' + name;
export const villageV2ModelId = (name, kind = 'modules') => kind === 'samples' ? villageV2SampleId(name) : villageV2ModuleId(name);
export const hasVillageV2Model = (name, kind = 'modules') => hasModel(villageV2ModelId(name, kind));
export const hasVillageV2Kit = () => VILLAGE_V2_MODULES.every(name => hasVillageV2Model(name, 'modules'));
const villageTextures = [
  ['village_cobble_diff', 'albedo', true],
  ['village_cobble_nor', 'normal', true],
  ['village_flag_diff', 'albedo', true],
  ['village_flag_nor', 'normal', true],
  ['village_dirt_diff', 'albedo', true],
  ['village_dirt_nor', 'normal', true],
  ['village_grass_diff', 'albedo', true],
  ['village_grass_nor', 'normal', true],
  ['village_moss_diff', 'albedo', true],
  ['village_leaf_card', 'leaf', true],
  // Round 2: 건축·소품·빌보드 픽셀 아트 통일 텍스처 (32x32 / 1 m = 32 texel/m, 무손실 NearestFilter)
  ['px_stone_wall_diff', 'albedo', true],
  ['px_stone_wall_nor', 'normal', true],
  ['px_plaster_diff', 'albedo', true],
  ['px_plaster_nor', 'normal', true],
  ['px_wood_oak_diff', 'albedo', true],
  ['px_wood_oak_nor', 'normal', true],
  ['px_roof_slate_diff', 'albedo', true],
  ['px_roof_slate_nor', 'normal', true],
  ['px_window_pane_diff', 'albedo', true],
  ['px_curb_stone_diff', 'albedo', true],
  ['px_cloth_fabric_diff', 'albedo', true],
  ['px_terracotta_diff', 'albedo', true],
  ['px_pennant_flag', 'leaf', true],
  ['px_grass_tuft', 'leaf', true],
  ['px_weed_flower', 'leaf', true],
  ['px_pebbles_leaves', 'leaf', true],
  ['px_ivy_vine', 'leaf', true],
  ['px_water_splash', 'leaf', true],
  ['px_moss_decal', 'leaf', true],
];
const surfaces = ['cobble', 'stone_wall', 'roof_tile_blue', 'wood_plank', 'flagstone_ruin'];
// v4.5.1 대장간: Poly Haven CC0 모델·PBR 재질 (assets/hd2d/v451/CREDITS.md)
// v4.6.0: 화로·모루·작업대·선반·통·상자를 Blender 소품으로 바꿔, 더는 쓰지 않는 v4.5.1 모델/PBR(벽돌·판자)은 불러오지 않는다
const v451Models = ['antique_estoc', 'hatchet', 'lantern_chandelier_01', 'ornate_war_hammer',
  'sledgehammer_01', 'wooden_bucket_01', 'wooden_lantern_01', 'wooden_stool_01'];
const v451Surfaces = ['rustic_stone_wall', 'cobblestone_floor_08'];
// v460 대장간 소품(Blender 제작): GLB 한 개 + 모든 소품이 공유하는 재질 텍스처 한 벌(d 확산·n 노멀·a ARM·e 발광)
const v460Textures = { wood_beam: 'dna', wood_furn: 'dna', bark: 'dna', iron: 'dna', steel: 'da', leather: 'dna', burlap: 'dna', cloth: 'dn', firebrick: 'dna', sand: 'dna', coal: 'dna', endgrain: 'd', coal_hot: 'e' };
const v460Suffix = { d: ['diff', 'albedo'], n: ['nor', 'normal'], a: ['arm', 'orm'], e: ['emi', 'albedo'] };
export const surfaceHooks = new Set();
const assets = new Map(), models = new Map(), materials = new Map(), surfaceMaterials = [];
const manager = new THREE.LoadingManager();
const addVersion = url => url + (url.includes('?') ? '&' : '?') + 'v=' + encodeURIComponent(window.HD2D_BUILD);
manager.setURLModifier(url => (/\/models\/[^/?]+\.webp$/.test(url) || /\/v2-round1\/textures\/[^/?]+\.png$/.test(url)) ? addVersion(url) : url);
const modelsLoader = new GLTFLoader(manager);
const texturesLoader = new THREE.TextureLoader(manager);
const preset = { particles: 1 };
let loading, loadingV2;

export const environmentStatus = { models: [], textures: [], fallback: [] };

/** 텍스처에 Nearest-Neighbor 필터링 강제 (선형 보간·블러·밉맵 흐림 완전 제거) */
export function forceNearestTexture(t) {
  if (!t) return t;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.anisotropy = 1;
  t.needsUpdate = true;
  return t;
}

const VILLAGE_GLB_IDS = new Set(['fountain_moon', 'props_town', 'guild_hall', 'house_moonlit_a', 'house_moonlit_b', 'lamp_post', 'terrace_stairs']);

async function loadModelAsset(id, file = 'assets/hd2d/models/' + id + '.glb', { optional = false } = {}) {
  if (models.has(id)) return true;
  try {
    const { scene, parser } = await modelsLoader.loadAsync(addVersion(file));
    const isVillageAsset = id.startsWith('moonlit/') || VILLAGE_GLB_IDS.has(id);
    scene.traverse(o => {
      if (!o.isMesh) return;
      const m = o.material, ref = parser.associations.get(m)?.materials;
      const spec = parser.json.materials?.[ref];
      if (!spec) return;
      const color = spec.pbrMetallicRoughness?.baseColorTexture;
      const texture = color && parser.json.textures[color.index];
      const source = texture?.extensions?.EXT_texture_webp?.source ?? texture?.source;
      const image = parser.json.images?.[source];
      // The village kit embeds the same named palette across independent GLBs;
      // v2-round1 shares relative ../textures/*.png via image.uri.
      const key = id.startsWith('moonlit/')
        ? JSON.stringify(['moonlit', { ...spec, pbrMetallicRoughness: {
            ...spec.pbrMetallicRoughness, baseColorTexture: color && { ...color, index: 0 },
          } }, image?.name ?? image?.uri])
        : JSON.stringify([spec, image?.uri]);
      if (materials.has(key)) {
        const cached = materials.get(key);
        if (m !== cached) m.dispose();
        o.material = cached;
      } else {
        if (isVillageAsset) {
          for (const slot of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) {
            if (m[slot]) forceNearestTexture(m[slot]);
          }
          if (typeof m.roughness === 'number' && !/iron|brass|steel|gold/i.test(m.name || '')) {
            m.roughness = Math.max(m.roughness, 0.86);
          }
        } else if (m.map) {
          m.map.anisotropy = 4;
        }
        if (id.startsWith('moonlit/') && m.alphaTest >= .4 && m.side === THREE.DoubleSide) {
          softFoliage(m);
        }
        materials.set(key, m);
      }
    });
    // v4.5.1: 유리 등 transmission 재질은 장면 전체를 한 번 더 그리는 투과 패스를 만든다 → 반투명으로 대체 (모바일 비용)
    scene.traverse(o => { const m = o.material; if (o.isMesh && m?.transmission > 0) { m.transmission = 0; m.transparent = true; m.opacity = .45; m.depthWrite = false; } });
    models.set(id, { scene, nodes: new Map() });
    environmentStatus.models.push(id);
    return true;
  } catch {
    if (!optional) environmentStatus.fallback.push(id);
    return false;
  }
}

/** v2 Round 1 건축 키트 온디맨드 로더 — 공통 BASE 통합 후 buildTown()에서 활성화한다 */
export function loadVillageV2Kit({ modules = VILLAGE_V2_MODULES, samples = VILLAGE_V2_SAMPLES, optional = true } = {}) {
  const baseDir = 'assets/hd2d/moonlit-village/v2-round1/';
  const jobs = [
    ...modules.map(name => loadModelAsset(villageV2ModuleId(name), baseDir + 'modules/' + name + '.glb', { optional })),
    ...samples.map(name => loadModelAsset(villageV2SampleId(name), baseDir + 'samples/' + name + '.glb', { optional })),
  ];
  loadingV2 = Promise.all(jobs).then(results => ({
    loaded: results.filter(Boolean).length,
    total: results.length,
    ready: hasVillageV2Kit(),
  }));
  return loadingV2;
}

export function loadEnvironment() {
  if (loading) return loading;
  THREE.Cache.enabled = true;
  const loadTexture = async (id, suffix, pngOnly = false, dir = 'assets/hd2d/tex/', nearest = false) => {
    const root = dir + id;
    let tex;
    if (!pngOnly) tex = await texturesLoader.loadAsync(addVersion(root + '.webp')).catch(() => null);
    if (!tex) tex = await texturesLoader.loadAsync(addVersion(root + '.png')).catch(() => null);
    if (!tex) { environmentStatus.fallback.push(id); return; }
    tex.colorSpace = suffix === 'albedo' || suffix === 'leaf' || pngOnly ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (!pngOnly && suffix !== 'leaf') tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    if (nearest) {
      // Round 2: 마을 3D 배경·빌보드 전체 NearestFilter 강제 (선형 보간·블러 제거, 32 texel/m 픽셀 통일)
      forceNearestTexture(tex);
    } else {
      tex.anisotropy = 4;
    }
    assets.set(id, tex); environmentStatus.textures.push(id);
  };
  loading = Promise.all([
    ...modelIds.map(id => loadModelAsset(id)),   // map 이 (id, index) 를 넘기면 index 가 file 인자가 되어 로딩이 실패한다
    ...villageModels.map(name => loadModelAsset(villageModelId(name), 'assets/hd2d/moonlit-village/models/' + name + '.glb')),
    ...VILLAGE_V2_MODULES.map(name => loadModelAsset(villageV2ModuleId(name), 'assets/hd2d/moonlit-village/v2-round1/modules/' + name + '.glb', { optional: true })),
    ...villageTextures.map(([id, suffix, nearest]) => loadTexture(id, suffix, false, 'assets/hd2d/moonlit-village/tex/', nearest)),
    ...surfaces.flatMap(id => ['albedo', 'normal', 'orm'].map(s => loadTexture(id + '_' + s, s))),
    loadTexture('flower_moon', '', true, 'assets/hd2d/tex/', true), loadTexture('petal', '', true),
    ...v451Models.map(id => loadModelAsset('v451/' + id, 'assets/hd2d/v451/models/' + id + '.glb')),
    ...v451Surfaces.flatMap(id => [['diff', 'albedo'], ['nor', 'normal'], ['arm', 'orm']].map(([f, s]) => loadTexture(id + '_' + f, s, false, 'assets/hd2d/v451/tex/'))),
    loadModelAsset('v460/smithy_v460', 'assets/hd2d/v460/models/smithy_v460.glb'),
    ...Object.entries(v460Textures).flatMap(([id, keys]) => [...keys].map(k => loadTexture(id + '_' + v460Suffix[k][0], v460Suffix[k][1], false, 'assets/hd2d/v460/tex/'))),
  ]);
  return loading;
}

export const environmentTexture = id => assets.get(id);
/** 마을 키트(moonlit/*) 공유 재질을 이름으로 조회한다 (ASSET_CONTRACT §7 & §12.2 발광 인터페이스 제어용) */
export function villageMaterials(name) {
  const out = [];
  for (const [key, m] of materials.entries()) {
    if (key.startsWith('["moonlit"') && m.name === name) out.push(m);
  }
  return out;
}

/** Round 2: 마을 GLB 공유 재질(벽·지붕·목재·석재·창문)을 32x32 NearestFilter 픽셀 텍스처로 일괄 통일 */
export function applyVillagePixelMaterials() {
  const stoneD = assets.get('px_stone_wall_diff'), stoneN = assets.get('px_stone_wall_nor');
  const plasterD = assets.get('px_plaster_diff'), plasterN = assets.get('px_plaster_nor');
  const woodD = assets.get('px_wood_oak_diff'), woodN = assets.get('px_wood_oak_nor');
  const roofD = assets.get('px_roof_slate_diff'), roofN = assets.get('px_roof_slate_nor');
  const winD = assets.get('px_window_pane_diff');
  if (!stoneD || !plasterD || !woodD || !roofD) return;

  const cloneRepeat = (tex, rx, ry) => {
    if (!tex) return null;
    const t = tex.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    return forceNearestTexture(t);
  };

  const rules = {
    MAT_ash_stone: { d: stoneD, n: stoneN, rep: [2.2, 2.2], color: 0xd0d5de, rough: .94, metal: .02, nScale: .88 },
    MAT_limestone: { d: stoneD, n: stoneN, rep: [2.0, 2.0], color: 0xddd8ce, rough: .92, metal: .02, nScale: .84 },
    MAT_parchment_plaster: { d: plasterD, n: plasterN, rep: [2.4, 2.4], color: 0xeae2d2, rough: .96, metal: 0, nScale: .65 },
    MAT_rose_plaster: { d: plasterD, n: plasterN, rep: [2.4, 2.4], color: 0xd9c2ba, rough: .96, metal: 0, nScale: .65 },
    MAT_sage_plaster: { d: plasterD, n: plasterN, rep: [2.4, 2.4], color: 0xc2cec2, rough: .96, metal: 0, nScale: .65 },
    MAT_oak: { d: woodD, n: woodN, rep: [2.0, 2.0], color: 0xd8c2a8, rough: .91, metal: 0, nScale: .82 },
    MAT_indigo_slate: { d: roofD, n: roofN, rep: [2.6, 2.6], color: 0xc4cee4, rough: .89, metal: .04, nScale: .95 },
    MAT_soot_slate: { d: roofD, n: roofN, rep: [2.6, 2.6], color: 0x9aa4b4, rough: .92, metal: .03, nScale: .95 },
    MAT_wine_slate: { d: roofD, n: roofN, rep: [2.6, 2.6], color: 0xc4a4b4, rough: .89, metal: .04, nScale: .95 },
    MAT_teal_slate: { d: roofD, n: roofN, rep: [2.6, 2.6], color: 0x9cbcb8, rough: .89, metal: .04, nScale: .95 },
  };

  for (const [key, m] of materials.entries()) {
    if (!key.startsWith('["moonlit"')) continue;
    const rule = rules[m.name];
    if (rule) {
      m.map = cloneRepeat(rule.d, rule.rep[0], rule.rep[1]);
      if (rule.n) {
        m.normalMap = cloneRepeat(rule.n, rule.rep[0], rule.rep[1]);
        m.normalScale?.set(rule.nScale, rule.nScale);
      }
      m.roughnessMap = null;
      m.metalnessMap = null;
      m.roughness = rule.rough;
      m.metalness = rule.metal;
      m.color.setHex(rule.color);
      m.needsUpdate = true;
    } else if (m.name === 'MAT_amber_glass' && winD) {
      // 평면 노란 사각형 제거: 픽셀 격자 창살·내부 등불 그라데이션을 map/emissiveMap 양쪽에 적용
      const wt = cloneRepeat(winD, 1, 1);
      m.map = wt;
      m.emissiveMap = wt;
      m.emissive.setHex(0xffd088);
      m.emissiveIntensity = 1.25;
      m.roughness = .75;
      m.metalness = 0;
      m.needsUpdate = true;
    } else if (m.name === 'MAT_ironwork') {
      m.roughness = .80;
      m.metalness = .24;
      m.needsUpdate = true;
    } else if (m.name === 'MAT_brasswork') {
      m.roughness = .68;
      m.metalness = .35;
      m.needsUpdate = true;
    }
  }
}
/** v4.5.1 PBR 재질: albedo · normal · ARM(AO/거칠기/금속성). 저사양은 normal·ARM 생략은 configure 가 아닌 호출 측 품질로 결정 */
export function pbrMaterial(id, o = {}) {
  const map = assets.get(id + '_diff');
  if (!map) return null;
  const m = new THREE.MeshStandardMaterial({ map, color: o.color ?? 0xffffff, roughness: 1, metalness: 0 });
  const nor = assets.get(id + '_nor'), arm = assets.get(id + '_arm');
  if (nor) { m.normalMap = nor; m.normalScale.set(o.normal ?? .9, o.normal ?? .9); }
  if (arm) { m.roughnessMap = arm; m.aoMap = arm; m.aoMapIntensity = o.ao ?? .8; }
  m.userData.pbr = id;
  return m;
}

export const surfaceQuality = () => preset.particles;
export function bindSurface(material, id) {
  if (!assets.has(id + '_albedo')) return material;
  surfaceMaterials.push({ material, id });
  configureSurface(material, id);
  return material;
}
function configureSurface(m, id) {
  const normal = preset.particles > .35, high = preset.particles >= 1;
  m.map = assets.get(id + '_albedo');
  m.normalMap = normal ? assets.get(id + '_normal') || null : null;
  m.normalScale.set(.48, .48);
  m.bumpMap = null;
  const orm = assets.get(id + '_orm') || null;
  m.roughnessMap = normal ? orm : null;
  m.metalnessMap = high ? orm : null;
  m.aoMap = high ? orm : null;
  m.aoMapIntensity = .65;
  m.needsUpdate = true;
}
export function setSurfaceQuality(q) {
  if (!Number.isFinite(q.particles) || preset.particles === q.particles) return;
  preset.particles = q.particles;
  for (const { material, id } of surfaceMaterials) configureSurface(material, id);
  for (const hook of surfaceHooks) hook(preset.particles);
}

function modelPrefab(id, node) {
  const entry = models.get(id);
  if (!entry) return null;
  let prefab = entry.nodes.get(node);
  if (!prefab) {
    const source = node ? entry.scene.getObjectByName(node) : entry.scene;
    if (!source) return null;
    const group = source.clone(true);
    if (node) group.position.set(0, 0, 0);
    const bounds = new THREE.Box3().setFromObject(group);
    if (bounds.isEmpty()) return null;
    prefab = { group, bounds, size: bounds.getSize(new THREE.Vector3()), center: bounds.getCenter(new THREE.Vector3()) };
    entry.nodes.set(node, prefab);
  }
  return prefab;
}

export function hasModel(id, node, child) {
  const prefab = modelPrefab(id, node);
  return !!prefab && (!child || !!prefab.group.getObjectByName(child));
}

/** Standardize a named prefab by its mesh bounds, with the foot centered on the destination. */
export function placeModel(parent, id, { node, anchor, x = 0, y = 0, z = 0, w, h, d, scale = 1, ry = 0, cast = true, reflect = true, align = true } = {}) {
  const prefab = modelPrefab(id, node);
  if (!prefab) return null;
  const entry = models.get(id);
  const g = new THREE.Group(), instance = prefab.group.clone(true);
  g.add(instance); g.name = 'environment:' + id + (node ? '/' + node : '');
  if (node && anchor) {
    const marker = entry.scene.getObjectByName(anchor);
    const original = entry.scene.getObjectByName(node);
    if (marker && original) {
      const dot = new THREE.Object3D(); dot.name = anchor;
      dot.position.copy(original.worldToLocal(marker.getWorldPosition(new THREE.Vector3())));
      instance.add(dot);
    }
  }
  if (align) instance.position.sub(new THREE.Vector3(prefab.center.x, prefab.bounds.min.y, prefab.center.z));
  const { size } = prefab;
  g.scale.set(w && size.x > 0 ? w / size.x : scale, h && size.y > 0 ? h / size.y : scale, d && size.z > 0 ? d / size.z : scale);
  g.position.set(x, y, z); g.rotation.y = ry;
  g.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = cast;
    o.receiveShadow = true;
    if (!reflect) o.layers.set(1);
  });
  parent.add(g);
  return g;
}

/** v2 Round 1 모듈형 키트 배치 헬퍼 (원점=바닥 중앙·정면=+Z 규약 align=false 기본, maxRadius 지정 시 외연 반경 기준 균일 배율 제한) */
export function placeVillageV2(parent, name, { kind = 'modules', align = false, maxRadius, scale = 1, ...opts } = {}) {
  const id = villageV2ModelId(name, kind);
  const prefab = modelPrefab(id, opts.node);
  if (!prefab) return null;
  let effScale = scale;
  if (Number.isFinite(maxRadius) && maxRadius > 0) {
    const { min, max } = prefab.bounds;
    const rx = Math.max(Math.abs(min.x), Math.abs(max.x));
    const rz = Math.max(Math.abs(min.z), Math.abs(max.z));
    const outerR = Math.hypot(rx, rz);
    if (outerR > 1e-4) effScale = Math.min(effScale, maxRadius / outerR);
  }
  return placeModel(parent, id, { ...opts, align, scale: effScale });
}

