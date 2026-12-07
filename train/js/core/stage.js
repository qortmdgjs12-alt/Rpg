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

export function createFixtureCamera(options, car, shot) {
  const { mode, pitch, projection, fov } = options;
  const defaultVh = { 18: 8.94, 22: 8.88, 38: 8.24, 43: 7.9, 48: 7.5 }[pitch];
  const vh = options.vh ?? { explore: defaultVh, combat: 10.8, boss: 13.8 }[mode];
  const perspective = projection === 'persp';
  const camera = perspective
    ? new THREE.PerspectiveCamera(fov, 1, 0.1, 120)
    : new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 120);
  const angle = THREE.MathUtils.degToRad(pitch);
  const tangent = Math.tan(THREE.MathUtils.degToRad(fov) / 2);
  const distance = perspective ? vh / (2 * tangent) : 32;
  const back = new THREE.Vector3(0, Math.sin(angle), Math.cos(angle));
  const up = new THREE.Vector3(0, Math.cos(angle), -Math.sin(angle));
  const target = new THREE.Vector3();
  const limit = car.interior.size.l / 2;
  let aspect = 1;
  return {
    camera,
    target,
    vh,
    resize(w, h) {
      aspect = w / h;
      if (perspective) camera.aspect = aspect;
      else {
        camera.left = -vh * aspect / 2;
        camera.right = -camera.left;
        camera.top = vh / 2;
        camera.bottom = -camera.top;
      }
      camera.updateProjectionMatrix();
    },
    frame(player) {
      const focus = shot?.focus ?? { x: player.x, y: 0, z: shot?.z ?? 0 };
      const depthMargin = perspective ? car.interior.size.w * Math.cos(angle) * tangent : 0;
      const horizontalLimit = Math.max(0, limit - (vh / 2 + depthMargin) * aspect);
      const x = THREE.MathUtils.clamp(focus.x, -horizontalLimit, horizontalLimit);
      target.set(x, focus.y, focus.z).addScaledVector(up, -vh * 0.08);
      camera.position.copy(target).addScaledVector(back, distance);
      camera.lookAt(target);
      camera.updateMatrixWorld();
    },
  };
}
