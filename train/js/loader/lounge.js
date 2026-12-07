import { GLTFLoader } from '../../../hd2d/vendor/three/addons/loaders/GLTFLoader.js';

const loungeUrl = new URL('../../../assets/train/cars/lounge_blockout.glb', import.meta.url);

export async function loadLounge() {
  const { scene } = await new GLTFLoader().loadAsync(loungeUrl.href);
  const nodes = new Map();
  scene.traverse(node => {
    if (!node.userData.name) return;
    // GLTFLoader sanitizes Object3D.name and keeps the exported name in userData.
    const name = node.userData.name.replace(/\.\d{3}$/, '');
    const entries = nodes.get(name) ?? [];
    entries.push({ node, final: node.userData.final });
    nodes.set(name, entries);
    if (name.startsWith('ref_')) node.visible = false;
  });
  const upperWall = nodes.get('nearwall_upper');
  if (!nodes.has('floor') || !upperWall?.length) {
    throw new Error('Lounge GLB is missing the floor or cutaway wall');
  }
  if (upperWall.some(({ final }) => final !== false)) {
    throw new Error('Lounge GLB is missing its blockout metadata');
  }
  return { scene, upperWall: upperWall.map(({ node }) => node) };
}
