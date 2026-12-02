import { Box3, Frustum, InstancedMesh, Matrix4, Quaternion, Scene, Vector3 } from 'three';
import { WorldCache } from '../world-cache.js';

const vegetationRange = {
  meadow_grass: 30, wildflowers: 34, fern_cluster: 39, bramble_shrub: 54,
  oak_canopy: 90, silver_birch: 90, moon_cedar: 90, stream_willow: 90, ridge_pine: 90,
};

function prefabMeshes(root) {
  if (!root?.isObject3D) throw new TypeError('Missing Moonshade Forest prefab');
  root.updateWorldMatrix(true, true);
  const inverseParent = root.parent ? root.parent.matrixWorld.clone().invert() : new Matrix4();
  const meshes = [];
  root.traverseVisible(part => {
    if (!part.isMesh) return;
    if (part.isInstancedMesh || part.isSkinnedMesh || part.morphTargetInfluences ||
        !part.geometry?.attributes.position || !part.material) {
      throw new TypeError('Moonshade Forest prefab must contain static meshes: ' + root.name);
    }
    const transform = new Matrix4().multiplyMatrices(inverseParent, part.matrixWorld);
    if (!(transform.determinant() > 0)) throw new TypeError('Invalid Moonshade Forest prefab transform: ' + root.name);
    meshes.push({ part, transform });
  });
  if (!meshes.length) throw new TypeError('Empty Moonshade Forest prefab: ' + root.name);
  return meshes;
}

/** Build chunked instances before the host registers its complete scene with the cache. */
export function buildMoonshadeScenery(data, {
  prefabs, terrain, lod = new Map(), chunkSize = 12, scene = new Scene(),
} = {}) {
  if (!(prefabs instanceof Map) || !(lod instanceof Map) || !Number.isFinite(chunkSize) || chunkSize <= 0 ||
      (terrain && !terrain.isObject3D)) {
    throw new TypeError('Invalid Moonshade Forest scenery options');
  }

  const variants = new Map();
  for (const { asset } of data.layout.placements) {
    if (variants.has(asset)) continue;
    const root = prefabs.get(asset);
    const levels = lod.get(asset) ?? [{ maxDistance: vegetationRange[asset] ?? Infinity }];
    if (!Array.isArray(levels) || !levels.length) throw new TypeError('Missing Moonshade Forest LOD levels: ' + asset);
    let previous = 0;
    variants.set(asset, levels.map(({ maxDistance, prefab = root }) => {
      if (typeof maxDistance !== 'number' || !(maxDistance > previous)) {
        throw new RangeError('Moonshade Forest LOD distances must increase: ' + asset);
      }
      previous = maxDistance;
      return { maxDistance, meshes: prefabMeshes(prefab) };
    }));
  }

  const cells = new Map();
  const axis = new Vector3(0, 1, 0), pos = new Vector3(), scale = new Vector3(), rot = new Quaternion();
  for (const { asset, position, yaw, scale: size, detail } of data.layout.placements) {
    const key = JSON.stringify([Math.floor(position[0] / chunkSize), Math.floor(position[2] / chunkSize), asset]);
    if (!cells.has(key)) cells.set(key, { asset, base: [], detail: [] });
    const cell = cells.get(key);
    const matrix = new Matrix4().compose(pos.fromArray(position), rot.setFromAxisAngle(axis, yaw), scale.fromArray(size));
    (detail ? cell.detail : cell.base).push(matrix);
  }

  scene.name = 'Moonshade Forest';
  if (terrain) scene.add(terrain.clone(true));
  const placements = [];
  const matrix = new Matrix4();
  for (const { asset, base, detail } of cells.values()) {
    const matrices = [...base, ...detail];
    const bounds = new Box3();
    const levels = variants.get(asset).map(({ maxDistance, meshes }, index) => ({
      maxDistance,
      batches: meshes.map(({ part, transform }) => {
        const mesh = new InstancedMesh(part.geometry, part.material, matrices.length);
        mesh.name = asset + ' LOD ' + index;
        mesh.castShadow = part.castShadow;
        mesh.userData.forestShadow = part.castShadow;
        mesh.receiveShadow = part.receiveShadow;
        mesh.layers.mask = part.layers.mask;
        mesh.visible = index === 0;
        matrices.forEach((placement, i) => mesh.setMatrixAt(i, matrix.multiplyMatrices(placement, transform)));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingBox();
        mesh.computeBoundingSphere();
        bounds.union(mesh.boundingBox);
        scene.add(mesh); // Cache traversal includes invisible LOD meshes.
        return mesh;
      }),
    }));
    placements.push({ bounds, levels, base: base.length, detail: detail.length });
  }

  const frustum = new Frustum(), viewProjection = new Matrix4(), eye = new Vector3();

  function updateVisibility(camera, { density = 1, distanceScale = 1, shadowDistance = Infinity } = {}) {
    camera.updateWorldMatrix(true, false);
    eye.setFromMatrixPosition(camera.matrixWorld);
    frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem, camera.reversedDepth);
    for (const { bounds, levels, base, detail } of placements) {
      const distance = bounds.distanceToPoint(eye);
      const visible = frustum.intersectsBox(bounds) ? levels.find(level => distance <= level.maxDistance * distanceScale) : null;
      const count = base + Math.round(detail * density);
      for (const level of levels) {
        for (const mesh of level.batches) {
          mesh.visible = level === visible && count > 0;
          mesh.count = count;
          mesh.castShadow = mesh.userData.forestShadow && distance <= shadowDistance;
        }
      }
    }
    return true;
  }
  return { scene, updateVisibility, clear: () => { placements.length = 0; } };
}

export function mountMoonshadeScenery(data, { cache = new WorldCache(), cacheKey = 'moonshade-forest', ...options } = {}) {
  if (typeof cacheKey !== 'string' || !cacheKey) throw new TypeError('Invalid Moonshade Forest cache key');
  if (cache.entries.has(cacheKey)) throw new Error('Moonshade Forest cache key already mounted: ' + cacheKey);
  const built = buildMoonshadeScenery(data, options);
  const world = cache.get(cacheKey, () => ({ scene: built.scene, reflectors: [] }));
  const mounted = () => cache.entries.get(cacheKey)?.world === world;
  function dispose() {
    if (mounted()) cache.remove(cacheKey);
    built.scene.removeFromParent();
    built.clear();
  }
  return { world, updateVisibility: (camera, quality) => mounted() && built.updateVisibility(camera, quality), dispose };
}
