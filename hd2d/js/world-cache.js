import { HalfFloatType } from 'three';

const MiB = 1024 ** 2;
export const WORLD_BUDGETS = {
  low: { count: 2, bytes: 24 * MiB },
  mid: { count: 3, bytes: 48 * MiB },
  high: { count: 4, bytes: 96 * MiB },
};

export function targetBytes(target) {
  return target.width * target.height * (target.texture.type === HalfFloatType ? 8 : 4) *
    (target.texture.generateMipmaps ? 4 / 3 : 1) +
    (target.depthBuffer ? target.width * target.height * 4 : 0);
}

function resourceBytes(resource) {
  if (resource.isTexture) {
    const images = Array.isArray(resource.image) ? resource.image : [resource.image];
    const pixels = images.reduce((n, image) => n + (image?.width || 0) * (image?.height || 0), 0);
    return pixels * 4 * (resource.generateMipmaps ? 4 / 3 : 1);
  }
  if (!resource.isBufferGeometry) return 0;
  const buffers = new Set();
  for (const attr of [...Object.values(resource.attributes), resource.index]) {
    const array = attr?.array ?? attr?.data?.array;
    if (array) buffers.add(array);
  }
  let bytes = 0;
  for (const array of buffers) bytes += array.byteLength;
  return bytes;
}

function collectTextures(material, into) {
  const add = texture => {
    if (texture?.isTexture && !texture.isRenderTargetTexture) into.add(texture);
  };
  for (const value of Object.values(material)) add(value);
  for (const uniform of Object.values(material.uniforms || {})) {
    if (Array.isArray(uniform.value)) uniform.value.forEach(add);
    else add(uniform.value);
  }
}

export function shadowTargets(shadow) { return [shadow.map, shadow.mapPass].filter(Boolean); }
export function releaseShadow(shadow) {
  for (const target of shadowTargets(shadow)) target.dispose();
  shadow.map = shadow.mapPass = null;
  shadow.needsUpdate = true;
}

export class WorldCache {
  constructor() {
    this.worlds = Object.create(null);
    this.entries = new Map();
    this.refs = new Map();
    this.pinned = new Set();
  }

  pin(resource) { this.pinned.add(resource); }

  get(id, build) {
    let entry = this.entries.get(id);
    if (!entry) {
      const world = build();
      entry = { world, base: new Set(), materials: new Set(), lights: new Set(), reflectors: new Set(), instances: new Set(), resources: new Set() };
      world.scene.traverse(o => {
        if (o.geometry) entry.base.add(o.geometry);
        for (const material of [o.material, o.customDepthMaterial, o.customDistanceMaterial].flat()) {
          if (material) entry.materials.add(material);
        }
        if (o.shadow) entry.lights.add(o);
        if (o.isInstancedMesh) entry.instances.add(o);
      });
      for (const { R } of world.reflectors) {
        if (R.getRenderTarget) entry.reflectors.add(R);
      }
      this.worlds[id] = world;
      this.refreshEntry(entry);
    }
    this.entries.delete(id);
    this.entries.set(id, entry);
    return entry.world;
  }

  refreshEntry(entry) {
    const old = entry.resources;
    const next = new Set([...entry.base, ...entry.materials]);
    const { background, environment } = entry.world.scene;
    for (const t of [background, environment, entry.world.envCube]) if (t?.isTexture) next.add(t);
    for (const material of entry.materials) collectTextures(material, next);
    for (const resource of next) if (!old.has(resource)) {
      const ref = this.refs.get(resource);
      if (ref) ref.count++;
      else this.refs.set(resource, { count: 1, bytes: resourceBytes(resource) });
    }
    for (const resource of old) if (!next.has(resource)) this.release(resource);
    entry.resources = next;
  }

  refresh() { for (const entry of this.entries.values()) this.refreshEntry(entry); }

  release(resource, alreadyDisposed = false) {
    const ref = this.refs.get(resource);
    if (--ref.count > 0) return;
    this.refs.delete(resource);
    if (!alreadyDisposed && !this.pinned.has(resource)) resource.dispose();
  }

  remove(id) {
    const entry = this.entries.get(id);
    for (const o of entry.instances) o.dispose();
    for (const o of entry.lights) releaseShadow(o.shadow);
    // Detach world-owned cube envMap from shared GLB materials before disposal so evicted worlds leave no stale pointer.
    const envCube = entry.world.envCube;
    if (envCube && this.refs.get(envCube)?.count === 1) {
      for (const m of entry.materials) {
        if (m.envMap === envCube) { m.envMap = null; m.needsUpdate = true; }
      }
    }
    // Reflector.dispose() also disposes its material, so release that via the reflector only.
    const reflectorMaterials = new Set();
    for (const r of entry.reflectors) { reflectorMaterials.add(r.material); r.dispose(); }
    for (const resource of entry.resources) this.release(resource, reflectorMaterials.has(resource));
    entry.world.scene.clear();
    this.entries.delete(id);
    delete this.worlds[id];
  }

  // Detach old renderer allocations before the browser restores the GL context.
  // Retain the CPU graph and decoded textures so the next draw can re-upload them.
  resetGraphics(active, pooled) {
    const resources = new Set([...this.refs.keys(), ...this.pinned, ...pooled]);
    const instances = new Set();
    for (const entry of this.entries.values()) {
      for (const o of entry.instances) instances.add(o);
      for (const o of entry.lights) releaseShadow(o.shadow);
      for (const r of entry.reflectors) r.getRenderTarget().dispose();
    }
    active?.scene.traverse(o => {
      if (o.geometry) resources.add(o.geometry);
      if (o.isInstancedMesh) instances.add(o);
      for (const material of [o.material, o.customDepthMaterial, o.customDistanceMaterial].flat()) {
        if (!material) continue;
        resources.add(material);
        collectTextures(material, resources);
      }
    });
    for (const o of instances) o.dispose();
    for (const resource of resources) resource.dispose();
  }

  stats() {
    let estimatedBytes = 0, targets = 0;
    for (const r of this.refs.values()) estimatedBytes += r.bytes;
    for (const entry of this.entries.values()) {
      for (const o of entry.instances) estimatedBytes += o.instanceMatrix.array.byteLength;
      for (const o of entry.lights) for (const target of shadowTargets(o.shadow)) {
        targets++; estimatedBytes += targetBytes(target);
      }
      for (const r of entry.reflectors) if (r.visible) {
        targets++; estimatedBytes += targetBytes(r.getRenderTarget());
      }
    }
    return { worlds: this.entries.size, targets, estimatedBytes };
  }

  breakdown() {
    let textures = 0, envMaps = 0, geometries = 0, instances = 0, shadows = 0, reflections = 0;
    for (const [resource, r] of this.refs) {
      if (resource.isCubeTexture) envMaps += r.bytes;
      else if (resource.isTexture) textures += r.bytes;
      else if (resource.isBufferGeometry) geometries += r.bytes;
    }
    for (const entry of this.entries.values()) {
      for (const o of entry.instances) instances += o.instanceMatrix.array.byteLength;
      for (const o of entry.lights) for (const target of shadowTargets(o.shadow)) shadows += targetBytes(target);
      for (const r of entry.reflectors) if (r.visible) reflections += targetBytes(r.getRenderTarget());
    }
    return { textures, envMaps, geometries, instances, shadows, reflections };
  }

  prune(active, budget) {
    for (const [id, { world }] of this.entries) {
      const { worlds, estimatedBytes } = this.stats();
      if (worlds <= budget.count && estimatedBytes <= budget.bytes) break;
      if (world !== active) this.remove(id);
    }
  }
}
