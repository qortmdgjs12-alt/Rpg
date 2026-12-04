import { Box3, Frustum, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Scene, Vector3 } from 'three';
import { WorldCache } from '../world-cache.js';

const vegetationRange = {
  meadow_grass: 30, wildflowers: 34, fern_cluster: 39, bramble_shrub: 54,
  oak_canopy: 90, silver_birch: 90, moon_cedar: 90, stream_willow: 90, ridge_pine: 90,
};

const isLeafCorePart = part => /leaf_core/i.test((part.name || '') + ' ' + (part.material?.name || ''));
const isFoliagePart = part => /leaf|foliage|crown/i.test((part.name || '') + ' ' + (part.material?.name || ''));
const isBarkPart = part => /bark|birch|trunk/i.test((part.name || '') + ' ' + (part.material?.name || ''));

function prefabOcclusionShape(meshes) {
  const full = new Box3(), core = new Box3(), foliage = new Box3(), bark = new Box3(), tmp = new Box3();
  for (const { part, transform } of meshes) {
    if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
    tmp.copy(part.geometry.boundingBox).applyMatrix4(transform);
    full.union(tmp);
    if (isLeafCorePart(part)) core.union(tmp);
    else if (isFoliagePart(part)) foliage.union(tmp);
    else if (isBarkPart(part)) bark.union(tmp);
  }
  if (full.isEmpty()) return null;
  const canopy = new Box3();
  if (!core.isEmpty()) {
    // v2 나무: leaf_core 는 실제 밀집 수관 중심부. 외곽 잎 카드(+0.75m)만큼만 확장해 지면 풀/가느다란 잔가지 과검출 방지
    canopy.copy(core);
    canopy.min.x -= 0.75; canopy.max.x += 0.75;
    canopy.min.z -= 0.75; canopy.max.z += 0.75;
    canopy.min.y = Math.max(1.2, canopy.min.y - 0.45);
    canopy.max.y += 0.55;
  } else if (!foliage.isEmpty()) {
    canopy.copy(foliage);
    canopy.min.y = Math.max(1.2, canopy.min.y);
  } else {
    canopy.copy(full);
    canopy.min.y = full.min.y + (full.max.y - full.min.y) * 0.28;
  }
  const trunk = new Box3();
  if (!bark.isEmpty()) {
    const cx = (bark.min.x + bark.max.x) * 0.5, cz = (bark.min.z + bark.max.z) * 0.5;
    const rx = Math.max(0.36, Math.min((bark.max.x - bark.min.x) * 0.35, 0.65));
    const rz = Math.max(0.36, Math.min((bark.max.z - bark.min.z) * 0.35, 0.65));
    trunk.set(new Vector3(cx - rx, bark.min.y, cz - rz), new Vector3(cx + rx, bark.max.y, cz + rz));
  } else {
    const cx = (full.min.x + full.max.x) * 0.5, cz = (full.min.z + full.max.z) * 0.5;
    trunk.set(new Vector3(cx - 0.38, full.min.y, cz - 0.38), new Vector3(cx + 0.38, full.min.y + (full.max.y - full.min.y) * 0.65, cz + 0.38));
  }
  const cCenter = canopy.getCenter(new Vector3()), cHalf = canopy.getSize(new Vector3()).multiplyScalar(0.5);
  const tCenter = trunk.getCenter(new Vector3()), tHalf = trunk.getSize(new Vector3()).multiplyScalar(0.5);
  return { cCenter, cHalf, tCenter, tHalf, trunkMinY: trunk.min.y, trunkMaxY: trunk.max.y };
}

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
  prefabs, terrain, lod = new Map(), chunkSize = 12, scene = new Scene(), occludable = null,
} = {}) {
  if (!(prefabs instanceof Map) || !(lod instanceof Map) || !Number.isFinite(chunkSize) || chunkSize <= 0 ||
      (terrain && !terrain.isObject3D)) {
    throw new TypeError('Invalid Moonshade Forest scenery options');
  }

  const variants = new Map();
  const occlusionShapes = new Map();
  const isOccludable = asset => {
    if (!occludable) return false;
    if (occludable.has(asset)) return true;
    const slash = asset.lastIndexOf('/');
    return slash >= 0 && occludable.has(asset.slice(slash + 1));
  };
  for (const { asset } of data.layout.placements) {
    if (variants.has(asset)) continue;
    const root = prefabs.get(asset);
    const levels = lod.get(asset) ?? [{ maxDistance: vegetationRange[asset] ?? Infinity }];
    if (!Array.isArray(levels) || !levels.length) throw new TypeError('Missing Moonshade Forest LOD levels: ' + asset);
    let previous = 0;
    const builtLevels = levels.map(({ maxDistance, prefab = root }) => {
      if (typeof maxDistance !== 'number' || !(maxDistance > previous)) {
        throw new RangeError('Moonshade Forest LOD distances must increase: ' + asset);
      }
      previous = maxDistance;
      return { maxDistance, meshes: prefabMeshes(prefab) };
    });
    variants.set(asset, builtLevels);
    if (isOccludable(asset)) occlusionShapes.set(asset, prefabOcclusionShape(builtLevels[0].meshes));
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
  const instancedOccluders = [];
  const matrix = new Matrix4(), tmpBox = new Box3(), center = new Vector3(), half = new Vector3();
  for (const { asset, base, detail } of cells.values()) {
    const matrices = [...base, ...detail];
    const bounds = new Box3();
    const shape = occlusionShapes.get(asset) || null;
    const chunkMeshes = [];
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
        if (shape) {
          const colors = new Float32Array(matrices.length * 3);
          colors.fill(1);
          mesh.instanceColor = new InstancedBufferAttribute(colors, 3);
          chunkMeshes.push(mesh);
        }
        mesh.computeBoundingBox();
        mesh.computeBoundingSphere();
        bounds.union(mesh.boundingBox);
        scene.add(mesh); // Cache traversal includes invisible LOD meshes.
        return mesh;
      }),
    }));
    placements.push({ bounds, levels, base: base.length, detail: detail.length });
    if (shape && chunkMeshes.length) {
      const items = matrices.map(placement => {
        placement.decompose(pos, rot, scale);
        center.copy(shape.cCenter).applyMatrix4(placement);
        const hScale = Math.max(scale.x, scale.z);
        const canopy = [
          center.x, center.y, center.z,
          Math.max(0.55, shape.cHalf.x * hScale * 0.90),
          Math.max(0.55, shape.cHalf.y * scale.y * 0.92),
          Math.max(0.55, shape.cHalf.z * hScale * 0.90),
        ];
        center.copy(shape.tCenter).applyMatrix4(placement);
        const rx = Math.max(0.36, Math.min(shape.tHalf.x * hScale, 0.68));
        const rz = Math.max(0.36, Math.min(shape.tHalf.z * hScale, 0.68));
        const trunk = [center.x - rx, pos.y + shape.trunkMinY * scale.y, center.z - rz, center.x + rx, pos.y + shape.trunkMaxY * scale.y, center.z + rz];
        return { canopy, trunk };
      });
      instancedOccluders.push({ asset, bounds: bounds.clone(), meshes: chunkMeshes, items });
    }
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
  return { scene, instancedOccluders, updateVisibility, clear: () => { placements.length = 0; instancedOccluders.length = 0; } };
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
