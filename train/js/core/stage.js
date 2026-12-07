import * as THREE from 'three';
import { applyTrainCameraPose, CAMERA_MATRIX, createTrainCamera } from '../camera/train-camera.js';

export function createLounge(lounge, target) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1920);
  scene.add(lounge.scene, new THREE.HemisphereLight(0xe2f5ef, 0x687177, 2.2));
  const light = new THREE.DirectionalLight(0xffdfaf, 1.2);
  light.position.set(-5, 8, 5);
  scene.add(light);

  const marker = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.36, 32), new THREE.MeshBasicMaterial({ color: 0xb3a278, side: THREE.DoubleSide }),
  );
  marker.rotation.x = -Math.PI / 2;
  marker.position.set(target.x, 0.012, target.z);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.76, 0.26), new THREE.MeshBasicMaterial({ color: 0x896a49 }));
  post.position.set(target.x, 0.38, target.z);
  scene.add(marker, post);
  return { scene, reflectors: [], marker };
}

export function createFixtureCamera(options, car, shot, upperWall) {
  const { mode, pitch, projection, fov } = options;
  const defaultVh = Object.values(CAMERA_MATRIX).find(p => p.pitchDeg === pitch).vh;
  const vh = options.vh ?? { explore: defaultVh, combat: 10.8, boss: 13.8 }[mode];
  const { l, w } = car.interior.size;
  const camera = createTrainCamera({
    mode, pitchDeg: pitch, projection, fov, vh, carWidth: w, clampRect: { xMin: -l / 2, xMax: l / 2 },
  }, 1);
  const target = new THREE.Vector3();
  let aspect = 1;
  return {
    camera,
    target,
    vh,
    resize(w, h) {
      aspect = w / h;
    },
    frame(player) {
      const focus = shot?.focus ?? { x: player.x, y: 0, z: shot?.z ?? 0 };
      const pose = applyTrainCameraPose(camera, focus.x, focus.y, focus.z, aspect);
      target.copy(pose.target);
      for (const node of upperWall) node.visible = !pose.shouldHideNearwallUpper;
    },
  };
}
