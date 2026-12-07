import * as THREE from 'three';
import { seededRandom } from '../sim/clock.js';

export function createLounge(spec, seed, target) {
  const { l, w } = spec.interior.size;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1920);
  scene.add(new THREE.HemisphereLight(0xe2f5ef, 0x687177, 2.2));

  const addBox = (color, length, height, width, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(length, height, width), new THREE.MeshBasicMaterial({ color }));
    mesh.position.set(x, y, z);
    scene.add(mesh);
    return mesh;
  };
  addBox(0x32474c, l, 0.32, w, 0, -0.19, 0);
  for (const side of [-1, 1]) {
    addBox(0x9e8459, l, 0.025, 0.035, 0, 0.005, side * (w / 2 - 0.22));
    addBox(0x182c33, l, 0.16, 0.12, 0, 0.01, side * w / 2);
  }
  for (const end of [-1, 1]) addBox(0x182c33, 0.14, 0.07, w, end * l / 2, 0, 0);

  const random = seededRandom(seed);
  const panel = new THREE.MeshBasicMaterial({ color: 0x31454b });
  for (let i = 0; i < 20; i++) {
    const plank = new THREE.Mesh(new THREE.PlaneGeometry(l / 20 - 0.035, w - 0.55), panel.clone());
    plank.material.color.multiplyScalar(0.89 + 0.15 * random());
    plank.rotation.x = -Math.PI / 2;
    plank.position.set((i - 9.5) * l / 20, -0.026, 0);
    scene.add(plank);
  }
  const marker = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.36, 32), new THREE.MeshBasicMaterial({ color: 0xb3a278, side: THREE.DoubleSide }),
  );
  marker.rotation.x = -Math.PI / 2;
  marker.position.set(target.x, 0.012, target.z);
  scene.add(marker);
  addBox(0x896a49, 0.26, 0.76, 0.26, target.x, 0.38, target.z);
  return { scene, reflectors: [], marker };
}

export function createFixtureCamera(mode, pitch) {
  // These are neutral test framings. A later CameraProfile may supply the production rig.
  const span = { explore: 25, combat: 27, boss: 30 }[mode];
  const camera = new THREE.OrthographicCamera();
  const angle = THREE.MathUtils.degToRad(pitch);
  const azimuth = 0.16;
  const ground = 32 * Math.cos(angle);
  camera.position.set(ground * Math.sin(azimuth), 32 * Math.sin(angle), ground * Math.cos(azimuth));
  camera.lookAt(0, 0, 0);
  const origin = camera.position.clone();
  let portrait = false;
  return {
    camera,
    resize(w, h) {
      const aspect = w / h;
      portrait = aspect < 0.82;
      const width = Math.max(portrait ? span * 0.48 : span, 8 * aspect);
      camera.left = -width / 2;
      camera.right = width / 2;
      camera.top = width / aspect / 2;
      camera.bottom = -camera.top;
      camera.near = 0.1;
      camera.far = 90;
      camera.updateProjectionMatrix();
    },
    frame(player) {
      camera.position.copy(origin);
      if (portrait) {
        camera.position.x += player.x;
        camera.position.z += player.z;
      }
    },
  };
}
