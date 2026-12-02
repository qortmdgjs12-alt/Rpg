import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CHUNK = 16; // World metres, for outdoor hunting regions with repeated props.
const keyOf = o => [o.material.uuid, o.castShadow, o.receiveShadow, o.layers.mask].join(':');
const layout = g => [!!g.index, ...Object.entries(g.attributes).sort(([a], [b]) => a.localeCompare(b))
  .map(([name, a]) => [name, a.itemSize, a.normalized, a.array?.constructor.name].join(':'))].join('/');
const enqueue = (map, key, object) => {
  let bucket = map.get(key);
  if (!bucket) map.set(key, bucket = []);
  bucket.push(object);
};

export function batchWorldMeshes(W) {
  const skip = new Set();
  for (const moving of [...W.sway, ...W.flags]) moving.traverse(o => skip.add(o));
  const instances = new Map(), merges = new Map();
  W.scene.updateMatrixWorld(true);
  const chunkKey = o => {
    if (!W.map.region) return '';
    const { elements: e } = o.matrixWorld;
    return Math.floor(e[12] / CHUNK) + ',' + Math.floor(e[14] / CHUNK);
  };
  const mergeLater = o => enqueue(merges, [keyOf(o), chunkKey(o), layout(o.geometry)].join(':'), o);

  W.scene.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.morphTargetInfluences ||
        skip.has(o) || o.userData.dynamic || o.userData.occluder || o.renderOrder || o.customDepthMaterial || o.customDistanceMaterial) return;
    const m = o.material;
    if (Array.isArray(m) || m.isShaderMaterial || m.transparent || m.vertexColors || o.parent?.isSprite ||
        !o.geometry.attributes.uv || Object.values(o.geometry.attributes).some(a => a.isInterleavedBufferAttribute)) return;
    if (o.matrixWorld.determinant() <= 0) return; // Let the renderer handle mirrored winding.
    if (m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) {
      // Custom vertex shaders may assume baked world coordinates.
      mergeLater(o);
    } else {
      enqueue(instances, [keyOf(o), chunkKey(o), o.geometry.uuid].join(':'), o);
    }
  });

  const result = { merged: 0, into: 0, instanced: 0, occluderMerged: 0, occluderMeshes: 0 };
  const attach = (replacement, sources) => {
    const source = sources[0];
    replacement.castShadow = source.castShadow;
    replacement.receiveShadow = source.receiveShadow;
    replacement.layers.mask = source.layers.mask;
    replacement.matrixAutoUpdate = false;
    replacement.geometry.computeBoundingSphere();
    for (const mesh of sources) mesh.removeFromParent();
    W.scene.add(replacement);
    result.merged += sources.length; result.into++;
  };
  for (const sources of instances.values()) {
    if (sources.length < 3) { sources.forEach(mergeLater); continue; }
    const mesh = new THREE.InstancedMesh(sources[0].geometry, sources[0].material, sources.length);
    sources.forEach((source, i) => mesh.setMatrixAt(i, source.matrixWorld));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    attach(mesh, sources);
    result.instanced += sources.length;
  }
  for (const sources of merges.values()) {
    if (sources.length === 1) continue;
    const geometries = sources.map(o => o.geometry.clone().applyMatrix4(o.matrixWorld));
    const geometry = mergeGeometries(geometries);
    for (const g of geometries) g.dispose();
    if (geometry) attach(new THREE.Mesh(geometry, sources[0].material), sources);
  }

  // v4.5.3: 가림 그룹(건물·나무·기둥 등)은 그룹 안에서만 재질별로 병합한다 → 그룹 단위 페이드 유지, 드로콜 절감
  const inv = new THREE.Matrix4(), rel = new THREE.Matrix4();
  for (const root of W.occluders || []) {
    root.updateMatrixWorld(true);
    inv.copy(root.matrixWorld).invert();
    const parts = new Map();
    let eligible = 0;
    root.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.morphTargetInfluences ||
          skip.has(o) || o.userData.dynamic || o.renderOrder || o.customDepthMaterial || o.customDistanceMaterial) return;
      const m = o.material;
      if (Array.isArray(m) || m.isShaderMaterial || m.transparent || m.vertexColors || o.parent?.isSprite ||
          !o.geometry.attributes.uv || !o.geometry.attributes.normal ||
          Object.values(o.geometry.attributes).some(a => a.isInterleavedBufferAttribute)) return;
      if (o.matrixWorld.determinant() <= 0) return;
      enqueue(parts, keyOf(o), o);
      eligible++;
    });
    if (eligible < 2) continue;
    for (const sources of parts.values()) {
      if (sources.length < 2) continue;
      const firstLayout = layout(sources[0].geometry);
      const uniform = sources.every(o => layout(o.geometry) === firstLayout);
      const geometries = sources.map(o => {
        const g = uniform
          ? o.geometry.clone()
          : (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone());
        if (!uniform) {
          for (const attr of Object.keys(g.attributes)) {
            if (!['position', 'normal', 'uv'].includes(attr)) g.deleteAttribute(attr);
          }
        }
        return g.applyMatrix4(rel.multiplyMatrices(inv, o.matrixWorld));
      });
      const geometry = mergeGeometries(geometries, false);
      for (const g of geometries) g.dispose();
      if (!geometry) continue;
      geometry.computeBoundingSphere();
      const source = sources[0];
      const merged = new THREE.Mesh(geometry, source.material);
      merged.castShadow = source.castShadow;
      merged.receiveShadow = source.receiveShadow;
      merged.layers.mask = source.layers.mask;
      merged.userData.occluder = true;
      for (const o of sources) o.removeFromParent();
      root.add(merged);
      result.occluderMerged += sources.length;
      result.occluderMeshes++;
    }
  }
  return result;
}
