import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GROUND_TEXTURES, softFoliage } from '../forest-ground.js';
import { patchInstancedOcclusion } from '../occlusion.js';
import { moonshadeWorldBase } from '../world.js';
import { loadMoonshadeData } from './data.js';
import { createMoonshadeMap, insideCreek, SMALL_PLANTS } from './map-runtime.js';
import { buildMoonshadeScenery } from './scenery.js';
import { mountMoonshadeTerrainV3, spliceMoonshadeTerrain } from './visual-terrain.js';

const assets = new URL('../../../assets/hd2d/moonshade-forest/', import.meta.url);
const trees = new Set(['ancient_heartwood', 'oak_canopy', 'silver_birch', 'moon_cedar', 'stream_willow', 'ridge_pine']);
const instancedTrees = new Set(['oak_canopy', 'silver_birch', 'moon_cedar', 'stream_willow', 'ridge_pine']);
const occluders = new Set(['ancient_heartwood', 'vine_cave_entry', 'temple_threshold']);
const shadowCasters = new Set([...occluders, 'footbridge', 'stone_steps']);

function sceneResources(root, into = new Set()) {
  root.traverse(o => {
    if (o.geometry) into.add(o.geometry);
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
      if (!m) continue;
      into.add(m);
      for (const v of [...Object.values(m), ...Object.values(m.uniforms ?? {}).map(u => u.value)]) {
        if (v?.isTexture) into.add(v);
      }
    }
  });
  return into;
}

function dedupeTextures(resources) {
  const images = new Map();
  const shared = new Map();
  for (const texture of resources) {
    if (!texture.isTexture || !texture.name) continue;
    const image = [texture.name, texture.image.width, texture.image.height].join('/');
    if (images.has(image)) texture.source = images.get(image);
    else images.set(image, texture.source);
    const key = JSON.stringify([image, texture.colorSpace, texture.flipY, texture.channel,
      texture.wrapS, texture.wrapT, texture.minFilter, texture.magFilter, texture.generateMipmaps,
      ...texture.repeat, ...texture.offset, texture.rotation, ...texture.center]);
    if (!shared.has(key)) shared.set(key, texture);
    else shared.set(texture, shared.get(key));
  }
  for (const material of resources) if (material.isMaterial) {
    for (const [key, val] of Object.entries(material)) if (shared.has(val)) material[key] = shared.get(val);
  }
  return name => [...shared.values()].find(tex => tex.name === name);
}

function limitNormalMapSize(resources) {
  for (const texture of resources) {
    if (!texture.isTexture || !texture.name.endsWith('_nor') || Math.max(texture.image.width, texture.image.height) <= 256) continue;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    canvas.getContext('2d').drawImage(texture.image, 0, 0, 256, 256);
    texture.image = canvas;
    texture.needsUpdate = true;
  }
}

function compactFoliage(source) {
  const g = source.geometry;
  const index = g.index;
  if (!index || index.count < 90) return;
  // A card is an isolated connected component. Keep entire cards (also bent,
  // multi-segment cards), so distant silhouettes never show half triangles.
  const parent = Int32Array.from({ length: g.attributes.position.count }, (_, i) => i);
  function find(i) {
    while (i !== parent[i]) { parent[i] = parent[parent[i]]; i = parent[i]; }
    return i;
  }
  for (let i = 0; i < index.count; i += 3) {
    const root = find(index.getX(i));
    parent[find(index.getX(i + 1))] = root;
    parent[find(index.getX(i + 2))] = root;
  }
  const components = new Map(), vertices = new Map(), indices = [];
  for (let i = 0; i < index.count; i += 3) {
    const id = find(index.getX(i));
    if (!components.has(id)) components.set(id, components.size);
    if (components.get(id) % 3) continue;
    for (let j = 0; j < 3; j++) {
      const src = index.getX(i + j);
      if (!vertices.has(src)) vertices.set(src, vertices.size);
      indices.push(vertices.get(src));
    }
  }
  const low = new THREE.BufferGeometry();
  for (const [key, attr] of Object.entries(g.attributes)) {
    const array = new Float32Array(vertices.size * attr.itemSize);
    for (const [src, dst] of vertices) {
      for (let c = 0; c < attr.itemSize; c++) array[dst * attr.itemSize + c] = attr.getComponent(src, c);
    }
    low.setAttribute(key, new THREE.BufferAttribute(array, attr.itemSize));
  }
  low.setIndex(indices);
  source.geometry = low;
}

export async function loadMoonshadeWorld(version) {
  const gltf = new GLTFLoader(), textureLoader = new THREE.TextureLoader();
  const url = name => new URL(name, assets).href + '?v=' + encodeURIComponent(version);
  const owned = new Set();
  const model = async file => {
    const { scene } = await gltf.loadAsync(url(file));
    sceneResources(scene, owned);
    return scene;
  };
  const items = [
    loadMoonshadeData(),
    fetch(url('layout-creek-v2-extra.json')).then(r => { if (!r.ok) throw new Error('Missing creek placements'); return r.json(); }),
    ...['forest-kit.glb', 'forest-kit-v2.glb', 'forest-terrain.glb', 'forest-terrain-v2-creek.glb'].map(model),
  ];
  try {
    // Wait for the batch to settle before claiming its exclusively owned resources.
    const loaded = await Promise.allSettled(items);
    const failure = loaded.find(result => result.status === 'rejected');
    if (failure) throw failure.reason;
    const [data, extra, kit1, kit2, ground1, ground2] = loaded.map(result => result.value);
    // v3 (whole-map ground, falls, ruins/cave/temple props) is optional: if it fails, v1+v2 still open.
    const [kit3, ground3] = (await Promise.allSettled(['forest-kit-v3.glb', 'forest-terrain-v3.glb'].map(model)))
      .map(result => result.status === 'fulfilled' ? result.value : null);
    const existing = dedupeTextures(owned);
    limitNormalMapSize(owned);
    const textures = {};
    const terrainTextures = await Promise.allSettled(GROUND_TEXTURES.filter(key => key !== 'grass').map(async key => {
      const texture = existing(key + '_diff') ?? await textureLoader.loadAsync(url('tex/' + key + '_diff.webp'));
      owned.add(texture);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = 4;
      textures[key] = texture;
    }));
    const textureFailure = terrainTextures.find(result => result.status === 'rejected');
    if (textureFailure) throw textureFailure.reason;

    let terrainParts = null;
    if (ground3) {
      try { terrainParts = mountMoonshadeTerrainV3(data, ground3, textures); } catch (error) { console.warn(error); }
    }
    const { root: ground, mist, flow = [] } = terrainParts ?? spliceMoonshadeTerrain(data, ground1, ground2, textures);
    const runtime = createMoonshadeMap(data, extra);
    const W = moonshadeWorldBase(runtime.map);
    W.scene.add(ground);
    // Include all generated resources in cleanup if later construction fails.
    sceneResources(W.scene, owned);
    const prefabs = new Map(), lod = new Map();
    const foliage = new Set();
    for (const [prefix, kit] of [['v1', kit1], ['v2', kit2], ['v3', kit3]]) if (kit) for (const root of kit.children) {
      const key = prefix + '/' + root.name;
      prefabs.set(key, root);
      const isInstancedTree = instancedTrees.has(root.name);
      root.traverse(mesh => {
        if (!mesh.isMesh) return;
        const m = mesh.material;
        if (m.name === 'MS2_foliage' && !foliage.has(m)) { softFoliage(m); foliage.add(m); }
        if (isInstancedTree) patchInstancedOcclusion(m);
        mesh.castShadow = shadowCasters.has(root.name) && m.name !== 'MS2_foliage';
        mesh.receiveShadow = true;
      });
      if (prefix !== 'v1' && (trees.has(root.name) || SMALL_PLANTS.has(root.name))) {
        const reduced = root.clone(true);
        reduced.traverse(mesh => { if (mesh.material?.name === 'MS2_foliage') compactFoliage(mesh); });
        sceneResources(reduced, owned);
        lod.set(key, [{ maxDistance: trees.has(root.name) ? 16 : 10 },
          { maxDistance: trees.has(root.name) ? 74 : 34, prefab: reduced }]);
      } else if (trees.has(root.name) || SMALL_PLANTS.has(root.name)) {
        lod.set(key, [{ maxDistance: trees.has(root.name) ? 74 : 34 }]);
      }
    }
    const placements = [];
    for (const prop of runtime.layout.placements) {
      // Newest look first. With the v3 whole-map ground, v2 vegetation is used everywhere, not only at the creek.
      const versions = ground3 ? ['v3', 'v2'] : insideCreek(prop.position) ? ['v3', 'v2'] : ['v3'];
      const key = versions.map(v => v + '/' + prop.asset).find(k => prefabs.has(k)) ?? 'v1/' + prop.asset;
      const detail = SMALL_PLANTS.has(prop.asset) && runtime.extraPlacements.has(prop);
      if (occluders.has(prop.asset)) {
        const root = prefabs.get(key).clone(true);
        root.position.fromArray(prop.position);
        root.rotation.y = prop.yaw;
        root.scale.fromArray(prop.scale);
        W.scene.add(root);
        W.occluders.push(root);
      } else placements.push({ ...prop, asset: key, detail });
      if (prop.asset === 'footbridge' || prop.asset === 'old_waypost') {
        const [x, y, z] = prop.position;
        W.addPoint(0xffab60, prop.asset === 'footbridge' ? 20 : 13, 8, new THREE.Vector3(x + 0.7, y + 1.8, z), 1);
      }
    }
    const scenery = buildMoonshadeScenery({ layout: { placements } }, { prefabs, lod, scene: W.scene, occludable: instancedTrees });
    W.instancedOccluders = scenery.instancedOccluders;
    W.updateForestVisibility = (camera, quality, scale = 1) => {
      const cost = quality.res * scale;
      scenery.updateVisibility(camera, { density: cost < 0.6 ? 0.30 : cost < 0.9 ? 0.62 : 1,
        distanceScale: cost < 0.6 ? 0.66 : cost < 0.9 ? 0.86 : 1,
        shadowDistance: cost < 0.6 ? 0 : cost < 0.9 ? 14 : 19 });
      for (const mesh of mist) mesh.visible = cost >= 0.65;
      // Waterfall sheets, creek ripples and bank foam drift downstream (texture offsets only, no allocation).
      const t = performance.now() / 1000;
      for (const { texture, speed } of flow) texture.offset.y = -((t * speed) % 1);
    };
    const kept = sceneResources(W.scene);
    for (const resource of owned) if (!kept.has(resource)) resource.dispose();
    return W;
  } catch (error) {
    for (const resource of owned) resource.dispose();
    throw error;
  }
}
