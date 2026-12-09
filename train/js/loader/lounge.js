import { Box3 } from '../../../hd2d/vendor/three/three.module.min.js';
import { inspectGlbNodes, loadManifest, MANIFEST_URL, resolveCarSpec } from './manifest.js';

const loungeUrl = new URL('../../../assets/train/cars/lounge_blockout.glb', import.meta.url);
const specUrl = new URL('../../tools/blender/lounge_blockout_spec.json', import.meta.url);

export async function loadLoungeGlb(url = loungeUrl.href, { expectedFinal = false } = {}) {
  const { GLTFLoader } = await import('../../../hd2d/vendor/three/addons/loaders/GLTFLoader.js');
  const { scene } = await new GLTFLoader().loadAsync(url);
  const inspected = inspectGlbNodes(scene, { expectedFinal });
  return { scene, ...inspected };
}

function extractFootprints(spec, nodes) {
  return spec.props.filter(prop => prop.collision).map(prop => {
    const matched = nodes.get(prop.id);
    if (!matched?.length) throw new Error('Missing car collider node: ' + prop.id);
    const box = new Box3();
    for (const node of matched) box.expandByObject(node, true);
    if (box.isEmpty()) throw new Error('Empty car collider node: ' + prop.id);
    const { min, max } = box;
    if (prop.diameter) {
      return {
        id: prop.id,
        x: (min.x + max.x) / 2,
        z: (min.z + max.z) / 2,
        radius: Math.max(max.x - min.x, max.z - min.z) / 2,
      };
    }
    return { id: prop.id, minX: min.x, maxX: max.x, minZ: min.z, maxZ: max.z };
  });
}

export async function loadCarAssets(car, baseUrl = MANIFEST_URL) {
  const glbUrl = new URL(car.assets.glb, baseUrl).href;
  const expectedFinal = car.assets.expectedFinal === true;
  const specHref = car.assets.collisionSpec ? new URL(car.assets.collisionSpec, baseUrl).href : null;
  const [glb, specResp] = await Promise.all([
    loadLoungeGlb(glbUrl, { expectedFinal }),
    specHref ? fetch(specHref) : Promise.resolve(null),
  ]);

  let footprints = [];
  if (specResp) {
    if (!specResp.ok) throw new Error('Missing car collision specification: ' + specResp.status);
    footprints = extractFootprints(await specResp.json(), glb.nodes);
  }
  for (const [name, list] of glb.nodes) {
    if (name.startsWith('ref_')) for (const node of list) node.visible = false;
  }
  return {
    scene: glb.scene,
    nodes: glb.nodes,
    propsByBase: glb.propsByBase,
    upperWall: glb.upperWall,
    finalCheck: glb.finalCheck,
    footprints,
  };
}

export async function loadCarFromManifest(options = {}) {
  const { manifest, baseUrl } = await loadManifest(options.manifestUrl ?? MANIFEST_URL);
  const car = resolveCarSpec(manifest, { carId: options.carId, mode: options.mode });
  const assets = await loadCarAssets(car, baseUrl);
  return { manifest, car, assets };
}

export async function loadLounge() {
  const [lounge, response] = await Promise.all([loadLoungeGlb(loungeUrl.href, { expectedFinal: false }), fetch(specUrl)]);
  if (!response.ok) throw new Error('Missing lounge collision specification');
  const footprints = extractFootprints(await response.json(), lounge.nodes);
  for (const [name, nodes] of lounge.nodes) {
    if (name.startsWith('ref_')) for (const node of nodes) node.visible = false;
  }
  return { scene: lounge.scene, upperWall: lounge.upperWall, propsByBase: lounge.propsByBase, footprints };
}
