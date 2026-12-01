/* Cached 3D assets. Map coordinates remain authoritative for collision and interactions. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const modelIds = [
  'house_moonlit_a', 'house_moonlit_b', 'guild_hall', 'fountain_moon', 'lamp_post',
  'tree_moon_a', 'tree_moon_b', 'tree_moon_c', 'terrace_stairs', 'props_town',
  'smithy_shell', 'smithy_forge', 'smithy_props', 'ruins_set',
];
const surfaces = ['cobble', 'stone_wall', 'roof_tile_blue', 'wood_plank', 'flagstone_ruin'];
const assets = new Map(), models = new Map(), materials = new Map(), surfaceMaterials = [];
const manager = new THREE.LoadingManager();
const addVersion = url => url + (url.includes('?') ? '&' : '?') + 'v=' + encodeURIComponent(window.HD2D_BUILD);
manager.setURLModifier(url => /\/models\/[^/?]+\.webp$/.test(url) ? addVersion(url) : url);
const modelsLoader = new GLTFLoader(manager);
const texturesLoader = new THREE.TextureLoader(manager);
const preset = { particles: 1 };
let loading;

export const environmentStatus = { models: [], textures: [], fallback: [] };

export function loadEnvironment() {
  if (loading) return loading;
  THREE.Cache.enabled = true;
  const loadTexture = async (id, suffix, pngOnly = false) => {
    const root = 'assets/hd2d/tex/' + id;
    let tex;
    if (!pngOnly) tex = await texturesLoader.loadAsync(addVersion(root + '.webp')).catch(() => null);
    if (!tex) tex = await texturesLoader.loadAsync(addVersion(root + '.png')).catch(() => null);
    if (!tex) { environmentStatus.fallback.push(id); return; }
    tex.colorSpace = suffix === 'albedo' || pngOnly ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (!pngOnly) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    assets.set(id, tex); environmentStatus.textures.push(id);
  };
  const loadModel = async id => {
    try {
      const { scene, parser } = await modelsLoader.loadAsync(addVersion('assets/hd2d/models/' + id + '.glb'));
      scene.traverse(o => {
        if (!o.isMesh) return;
        const m = o.material, ref = parser.associations.get(m)?.materials;
        const spec = parser.json.materials?.[ref];
        if (!spec) return;
        const color = spec.pbrMetallicRoughness?.baseColorTexture;
        const texture = color && parser.json.textures[color.index];
        const source = texture?.extensions?.EXT_texture_webp?.source ?? texture?.source;
        const file = parser.json.images?.[source]?.uri;
        const key = JSON.stringify([spec, file]);
        if (materials.has(key)) {
          const cached = materials.get(key);
          if (m !== cached) m.dispose();
          o.material = cached;
        } else {
          if (m.map) m.map.anisotropy = 4;
          materials.set(key, m);
        }
      });
      models.set(id, { scene, nodes: new Map() });
      environmentStatus.models.push(id);
    } catch {
      environmentStatus.fallback.push(id);
    }
  };
  loading = Promise.all([
    ...modelIds.map(loadModel),
    ...surfaces.flatMap(id => ['albedo', 'normal', 'orm'].map(s => loadTexture(id + '_' + s, s))),
    loadTexture('flower_moon', '', true), loadTexture('petal', '', true),
  ]);
  return loading;
}

export const environmentTexture = id => assets.get(id);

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
}

/** Standardize a named prefab by its mesh bounds, with the foot centered on the destination. */
export function placeModel(parent, id, { node, anchor, x = 0, y = 0, z = 0, w, h, d, scale = 1, ry = 0, cast = true, reflect = true, align = true } = {}) {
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
