/* v4.6.0 대장간 소품 공용 재질 + 배치 도우미.
   Blender 로 만든 GLB(assets/hd2d/v460/models/smithy_v460.glb)의 재질 이름 → 공용 재질(텍스처 한 벌 공유).
   재질 수가 적어야 batchStatic 이 소품 전체를 재질별로 병합한다(드로콜 절약). */
import * as THREE from 'three';
import { environmentTexture, hasModel, placeModel, pbrMaterial, surfaceHooks, surfaceQuality } from './environment.js';

const MODEL = 'v460/smithy_v460';
const requiredProps = [
  ['forge'], ['anvil_set', 'anvil_top'], ['bellows', 'bellows_body'], ['quench_tub'], ['weapon_wall'],
  ['shelf_a'], ['shelf_b'], ['armor_a'], ['armor_b'], ['workbench'], ['grindstone', 'grind_wheel'],
  ['counter'], ['bench_wait'], ['firewood'], ['barrel_water'], ['barrel_coal'], ['barrel_lid'], ['window_arch'],
  ['crate_open'], ['crate_closed'], ['charcoal_group'], ['coal_scuttle'],
];
export const hasSmithyProps = () => requiredProps.every(([node, child]) => hasModel(MODEL, node, child)) &&
  hasModel('v451/wooden_bucket_01') && hasModel('v451/wooden_stool_01');

const tex = id => environmentTexture(id) || null;
let lib = null;

// 이름 → 설정. map 은 텍스처 id(접미사 _diff/_nor/_arm), 나머지는 단색 재질.
const DEFS = {
  wood_beam: { map: 'wood_beam', normal: .7, metal: 0 }, wood_furn: { map: 'wood_furn', normal: .6, metal: 0 }, bark: { map: 'bark', normal: .9, metal: 0 },
  iron: { map: 'iron', normal: .7, metal: .8, rough: 1.0, env: true, envI: .8 }, steel: { map: 'steel', metal: .78, rough: 1, env: true, envI: 1.0 },
  leather: { map: 'leather', normal: .5, metal: 0 }, burlap: { map: 'burlap', normal: .8, metal: 0 },
  firebrick: { map: 'firebrick', normal: 1.0, metal: 0 }, sand: { map: 'sand', normal: .6, metal: 0 }, coal: { map: 'coal', normal: .8, metal: 0 },
  endgrain: { map: 'endgrain', metal: 0, rough: .9 },
};
const FLAT = {   // 텍스처 없는 재질
  brass: { color: 0xc89a4a, rough: .34, metal: .85, env: true }, paper: { color: 0xd8c8a0, rough: 1 }, ceramic: { color: 0x7a4e34, rough: .55 },
  water: { color: 0x1b2a3f, rough: .06, metal: .35, env: true }
};

function build() {
  const L = {};
  for (const [name, d] of Object.entries(DEFS)) {
    const m = new THREE.MeshStandardMaterial({ map: tex(d.map + '_diff'), roughness: d.rough ?? 1, metalness: d.metal ?? 0 });
    m.name = name; m.userData.v460 = { id: d.map, normal: d.normal ?? .7 }; if (d.envI) m.userData.envI = d.envI; L[name] = m;
  }
  for (const [name, d] of Object.entries(FLAT)) {
    L[name] = new THREE.MeshStandardMaterial({ color: d.color, roughness: d.rough, metalness: d.metal ?? 0 }); L[name].name = name;
  }
  L.fur = L.burlap.clone(); L.fur.color.set(0x4a4540); L.fur.name = 'fur'; L.fur.userData.v460 = { id: 'burlap', normal: .6 };   // 늑대 가죽: 자루 직조 텍스처에 회색 곱
  // 천: 회색조 린넨에 색을 곱한다 (같은 텍스처 공유)
  for (const [name, color] of [['cloth_red', 0x8c1a16], ['cloth_blue', 0x1f3a6e]]) {
    const m = new THREE.MeshStandardMaterial({ map: tex('cloth_diff'), color, roughness: .95, side: THREE.DoubleSide }); m.name = name;
    m.userData.v460 = { id: 'cloth', normal: .5 }; L[name] = m;
  }
  // 석재: 기존 v4.5.1 석벽 PBR 을 재사용 (추가 메모리 없음)
  const stone = pbrMaterial('rustic_stone_wall', { color: 0xb8a898 });
  L.stone = stone || new THREE.MeshStandardMaterial({ color: 0x8a8076, roughness: .92 }); L.stone.name = 'stone';
  L.hot_metal = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, .8, .26) }); L.hot_metal.name = 'hot_metal';
  L.glass = new THREE.MeshBasicMaterial({ color: new THREE.Color(.42, .58, 1.35), fog: false }); L.glass.name = 'glass';
  lib = L; configure(surfaceQuality());
  return L;
}
/** 품질별 노멀/ARM: 저사양은 확산만, 중간은 노멀+거칠기, 고사양은 전부 */
function configure(q) {
  if (!lib) return;
  const normal = q > .35, high = q >= 1;
  for (const m of Object.values(lib)) {
    const u = m.userData.v460; if (!u) continue;
    m.normalMap = normal ? tex(u.id + '_nor') : null; m.normalScale.set(u.normal, u.normal);
    const arm = tex(u.id + '_arm');
    m.roughnessMap = normal ? arm : null; m.metalnessMap = high && m.metalness > 0 ? arm : null; m.aoMap = high ? arm : null; m.aoMapIntensity = .7;
    m.needsUpdate = true;
  }
}
surfaceHooks.add(configure);

/** 화로 석탄 재질: 석탄 확산 + 갈라진 틈 발광 맵. 월드마다 하나(animateWorld 가 emissiveIntensity 를 움직인다) */
export function hotCoalMaterial() {
  const L = smithyMaterials(), m = L.coal.clone();
  m.emissiveMap = tex('coal_hot_emi'); m.emissive = new THREE.Color(.42, .16, .05); m.emissiveIntensity = 0; m.name = 'coal_hot';
  return m;
}
export function smithyMaterials() { return lib || (lib = build()); }

/** GLB 노드를 놓고 재질을 공용 재질로 바꾼다. 석탄 발광 재질(coal_hot)은 월드가 가진 W.coalMat 를 쓴다. */
export function placeProp(W, parent, node, o = {}) {
  const L = smithyMaterials();
  const g = placeModel(parent, MODEL, { node, align: false, ...o });
  if (!g) return null;
  g.traverse(m => {
    if (!m.isMesh) return;
    const n = m.material?.name;
    if (n === 'coal_hot') m.material = W.coalMat || L.coal;
    else if (L[n]) m.material = L[n];
    if (o.dynamicNodes?.some(k => { let p = m; while (p && p !== g) { if (p.name === k) return true; p = p.parent; } return false; })) m.userData.dynamic = true;
  });
  g.userData.prop = node;
  return g;
}
export const propNode = (g, name) => g?.getObjectByName(name) || null;
export const propAnchor = (g, name) => { const a = g?.getObjectByName(name); if (!a) return null; g.updateMatrixWorld(true); return a.getWorldPosition(new THREE.Vector3()); };
