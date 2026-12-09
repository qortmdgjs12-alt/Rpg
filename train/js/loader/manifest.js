const VALID_TIERS = new Set(['story', 'combat', 'boss']);
const INDEXED_PROP_RE = /^(prop_[a-z0-9_]+)_(\d+)$/;

export const MANIFEST_URL = new URL('../../../assets/train/manifest.json', import.meta.url);

export function normalizeNodeName(rawName) {
  if (typeof rawName !== 'string') return '';
  return rawName.trim().replace(/\.\d{3}$/, '');
}

export function parseIndexedPropName(rawName) {
  const name = normalizeNodeName(rawName);
  const match = INDEXED_PROP_RE.exec(name);
  if (!match) return { name, base: name, index: null };
  return { name, base: match[1], index: Number(match[2]) };
}

export function validateCarSpec(car) {
  if (!car || typeof car !== 'object') throw new Error('CarSpec must be an object');
  if (typeof car.id !== 'string' || !car.id) throw new Error('CarSpec is missing id');
  if (!VALID_TIERS.has(car.tier)) throw new Error('Invalid CarSpec tier: ' + car.tier);
  const size = car.interior?.size;
  if (!size || !(size.l > 0) || !(size.w > 0) || !(size.h > 0)) {
    throw new Error('CarSpec interior.size must define positive l, w, h');
  }
  if (!Array.isArray(car.interior.zones)) throw new Error('CarSpec interior.zones must be an array');
  if (!Array.isArray(car.spawns) || !car.spawns.length) {
    throw new Error('CarSpec spawns must define at least one spawn point');
  }
  for (const spawn of car.spawns) {
    if (!Number.isFinite(spawn?.x) || !Number.isFinite(spawn?.z)) {
      throw new Error('CarSpec spawn must have finite x and z');
    }
  }
  if (!Array.isArray(car.doors)) throw new Error('CarSpec doors must be an array');
  if (!Array.isArray(car.kitModules)) throw new Error('CarSpec kitModules must be an array');
  if (typeof car.cameraProfiles !== 'object' || car.cameraProfiles === null) {
    throw new Error('CarSpec cameraProfiles must be an object');
  }
  if (!car.assets?.glb) throw new Error('CarSpec assets.glb is required');
  return car;
}

export function resolveCarSpec(manifest, { carId = null, mode = 'explore' } = {}) {
  if (!manifest || typeof manifest !== 'object' || !manifest.cars) {
    throw new Error('Invalid train manifest');
  }
  const targetId = carId && Object.hasOwn(manifest.cars, carId)
    ? carId
    : (manifest.modeCarMap?.[mode] ?? manifest.defaultCar);
  const car = manifest.cars[targetId];
  if (!car) throw new Error('Unknown car id in manifest: ' + targetId);
  return validateCarSpec(car);
}

/**
 * GLB 씬 그래프를 노드 이름 규약(nearwall_upper, prop_*_N, .001 무시)과
 * extras.final 계약에 따라 인덱싱·검증한다.
 */
export function inspectGlbNodes(root, { expectedFinal = false } = {}) {
  const nodes = new Map();
  const propsByBase = new Map();
  const finalViolations = [];

  root.traverse(node => {
    const raw = node.userData?.name ?? node.name;
    if (!raw || node === root) return;
    const name = normalizeNodeName(raw);
    if (!name) return;

    const list = nodes.get(name) ?? [];
    list.push(node);
    nodes.set(name, list);

    if (name.startsWith('prop_')) {
      const { base } = parseIndexedPropName(name);
      const group = propsByBase.get(base) ?? [];
      group.push(node);
      propsByBase.set(base, group);
    }

    if (node.parent === root) {
      const hasFinalFalse = node.userData?.final === false;
      if (expectedFinal === false && !hasFinalFalse) finalViolations.push(name);
      if (expectedFinal === true && hasFinalFalse) finalViolations.push(name);
    }
  });

  const upperWall = nodes.get('nearwall_upper') ?? [];
  if (!nodes.has('floor') || !upperWall.length) {
    throw new Error('Car GLB is missing required floor or nearwall_upper node');
  }
  if (finalViolations.length) {
    const label = expectedFinal ? 'unexpected blockout final:false' : 'missing blockout final:false';
    throw new Error('Car GLB extras.final violation (' + label + '): ' + finalViolations.slice(0, 6).join(', '));
  }

  return {
    nodes,
    upperWall,
    propsByBase,
    finalCheck: { expectedFinal, violations: finalViolations },
  };
}

export async function loadManifest(url = MANIFEST_URL) {
  const href = url instanceof URL ? url.href : String(url);
  const response = await fetch(href);
  if (!response.ok) throw new Error('Missing train manifest: ' + response.status);
  const manifest = await response.json();
  if (!manifest?.cars || typeof manifest.cars !== 'object') {
    throw new Error('Malformed train manifest');
  }
  return { manifest, baseUrl: new URL(href) };
}
