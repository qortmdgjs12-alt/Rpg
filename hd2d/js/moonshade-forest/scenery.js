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

/**
 * Mount the preloaded GLB roots. A Map of optional LOD levels uses increasing maxDistance values.
 * The cache owns the mounted GPU references, including each alternate LOD.
 */
export function mountMoonshadeScenery(data, {
  prefabs, terrain, lod = new Map(), chunkSize = 12, cache = new WorldCache(), cacheKey = 'moonshade-forest',
} = {}) {
  if (!(prefabs instanceof Map) || !(lod instanceof Map) || !Number.isFinite(chunkSize) || chunkSize <= 0 ||
      (terrain && !terrain.isObject3D) || typeof cacheKey !== 'string' || !cacheKey) {
    throw new TypeError('Invalid Moonshade Forest scenery options');
  }
  if (cache.entries.has(cacheKey)) throw new Error('Moonshade Forest cache key already mounted: ' + cacheKey);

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
  for (const { asset, position, yaw, scale: size } of data.layout.placements) {
    const key = JSON.stringify([Math.floor(position[0] / chunkSize), Math.floor(position[2] / chunkSize), asset]);
    if (!cells.has(key)) cells.set(key, { asset, matrices: [] });
    cells.get(key).matrices.push(new Matrix4().compose(pos.fromArray(position), rot.setFromAxisAngle(axis, yaw), scale.fromArray(size)));
  }

  const scene = new Scene();
  scene.name = 'Moonshade Forest';
  if (terrain) scene.add(terrain.clone(true));
  const placements = [];
  const matrix = new Matrix4();
  for (const { asset, matrices } of cells.values()) {
    const bounds = new Box3();
    const levels = variants.get(asset).map(({ maxDistance, meshes }, index) => ({
      maxDistance,
      batches: meshes.map(({ part, transform }) => {
        const mesh = new InstancedMesh(part.geometry, part.material, matrices.length);
        mesh.name = asset + ' LOD ' + index;
        mesh.castShadow = part.castShadow;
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
    placements.push({ bounds, levels });
  }

  const world = cache.get(cacheKey, () => ({ scene, reflectors: [] }));
  const frustum = new Frustum(), viewProjection = new Matrix4(), eye = new Vector3();
  const mounted = () => cache.entries.get(cacheKey)?.world === world;

  function updateVisibility(camera) {
    if (!mounted()) return false;
    camera.updateWorldMatrix(true, false);
    eye.setFromMatrixPosition(camera.matrixWorld);
    frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem, camera.reversedDepth);
    for (const { bounds, levels } of placements) {
      const distance = bounds.distanceToPoint(eye);
      const visible = frustum.intersectsBox(bounds) ? levels.find(level => distance <= level.maxDistance) : null;
      for (const level of levels) {
        for (const mesh of level.batches) mesh.visible = level === visible;
      }
    }
    return true;
  }

  function dispose() {
    if (mounted()) cache.remove(cacheKey);
    scene.removeFromParent();
    placements.length = 0;
  }

  return { world, updateVisibility, dispose };
}
