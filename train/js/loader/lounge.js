import { Box3 } from '../../../hd2d/vendor/three/three.module.min.js';

const loungeUrl = new URL('../../../assets/train/cars/lounge_blockout.glb', import.meta.url);
const specUrl = new URL('../../tools/blender/lounge_blockout_spec.json', import.meta.url);

export async function loadLoungeGlb(url = loungeUrl.href) {
  const { GLTFLoader } = await import('../../../hd2d/vendor/three/addons/loaders/GLTFLoader.js');
  const { scene } = await new GLTFLoader().loadAsync(url);
  const nodes = new Map();
  scene.traverse(node => {
    if (!node.userData.name) return;
    // GLTFLoader sanitizes Object3D.name and keeps the exported name in userData.
    const name = node.userData.name.replace(/\.\d{3}$/, '');
    const entries = nodes.get(name) ?? [];
    entries.push(node);
    nodes.set(name, entries);
  });
  const upperWall = nodes.get('nearwall_upper');
  if (!nodes.has('floor') || !upperWall?.length) {
    throw new Error('Lounge GLB is missing the floor or cutaway wall');
  }
  if (upperWall.some(node => node.userData.final !== false)) {
    throw new Error('Lounge GLB is missing its blockout metadata');
  }
  return { scene, nodes, upperWall };
}

export async function loadLounge() {
  const [lounge, response] = await Promise.all([loadLoungeGlb(), fetch(specUrl)]);
  if (!response.ok) throw new Error('Missing lounge collision specification');
  const spec = await response.json();
  const footprints = spec.props.filter(prop => prop.collision).map(prop => {
    const nodes = lounge.nodes.get(prop.id);
    if (!nodes) throw new Error('Missing lounge collider: ' + prop.id);
    const box = new Box3();
    for (const node of nodes) box.expandByObject(node, true);
    if (box.isEmpty()) throw new Error('Empty lounge collider: ' + prop.id);
    const { min, max } = box;
    if (prop.diameter) {
      return { x: (min.x + max.x) / 2, z: (min.z + max.z) / 2,
        radius: Math.max(max.x - min.x, max.z - min.z) / 2 };
    }
    return { minX: min.x, maxX: max.x, minZ: min.z, maxZ: max.z };
  });
  for (const [name, nodes] of lounge.nodes) {
    if (name.startsWith('ref_')) for (const node of nodes) node.visible = false;
  }
  return { scene: lounge.scene, upperWall: lounge.upperWall, footprints };
}
