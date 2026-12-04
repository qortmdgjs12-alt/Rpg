import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import {
  DynamicCameraRig,
  PLACE_CAMERA_PROFILES,
  resolvePlaceCamera,
  makeZone,
} from '../js/dynamic-camera.js';
import { TOWN, SMITHY, INTERIORS, RUINS, MOONWOOD } from '../js/maps.js';

const threeURL = new URL('../vendor/three/three.module.min.js', import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    return next(specifier === 'three' ? threeURL : specifier, context);
  },
});
const THREE = await import('three');
const { buildMoonshadeScenery } = await import('../js/moonshade-forest/scenery.js');
const { OcclusionFader, patchInstancedOcclusion } = await import('../js/occlusion.js');

// 1. 장소별 카메라 프로필 검증 (마을·실내·사냥터·보스전)
const townCam = resolvePlaceCamera(TOWN, { bossActive: false, land: true, userPitch: 'auto' });
assert.equal(townCam.profileId, 'town');
assert.ok(townCam.basePitch >= 33 && townCam.basePitch <= 38, `마을 광장 기본 사선 각도 기대 (33~38°, 기본 35°), 실제=${townCam.basePitch}`);
assert.equal(townCam.minPitch, 18, '대장간 거리용 구역 최솟값 18° 개방 확인');
assert.ok(townCam.wide <= 14, `마을 가까운 확대 구도 기대 (<=14m), 실제=${townCam.wide}`);
assert.ok(townCam.dof.nearBlur >= 0.4, '마을 전경 보케 유지');

const smithyCam = resolvePlaceCamera(SMITHY, { bossActive: false, land: true, userPitch: 'auto' });
assert.equal(smithyCam.profileId, 'interior');
assert.ok(smithyCam.basePitch >= 22 && smithyCam.basePitch <= 27, `대장간 낮은 사선 각도 기대 (22~27°), 실제=${smithyCam.basePitch}`);
assert.ok(smithyCam.wide <= 8.5, `대장간 밀착 구도 기대 (<=8.5m), 실제=${smithyCam.wide}`);

const shopCam = resolvePlaceCamera(INTERIORS.shop, { bossActive: false, land: true, userPitch: 'auto' });
assert.equal(shopCam.profileId, 'interior');
assert.equal(shopCam.basePitch, 24);

const huntCam = resolvePlaceCamera(MOONWOOD, { bossActive: false, land: true, userPitch: 'auto' });
assert.equal(huntCam.profileId, 'hunting');
assert.ok(huntCam.basePitch >= 35 && huntCam.basePitch <= 45, `사냥터 높은 고정 사선 각도 기대 (35~45°), 실제=${huntCam.basePitch}`);

const bossLand = resolvePlaceCamera(RUINS, { bossActive: true, land: true, userPitch: 'auto' });
const bossPort = resolvePlaceCamera(RUINS, { bossActive: true, land: false, userPitch: 'auto' });
assert.equal(bossLand.profileId, 'boss');
assert.ok(bossLand.basePitch >= 40 && bossLand.basePitch <= 46, `보스전 가독 각도 기대 (40~46°), 실제=${bossLand.basePitch}`);
assert.ok(bossLand.bossZoomMul >= 1.2, `보스전 넓은 가로 시야 배율 기대 (>=1.2), 실제=${bossLand.bossZoomMul}`);
assert.ok(bossLand.bossFocusWeight > 0 && bossPort.bossFocusWeight > 0, '보스전 중간 초점 가중치 활성');

// 수동 각도 오버라이드 vs 장소별 자동 복귀
const manualCam = resolvePlaceCamera(MOONWOOD, { bossActive: false, land: true, userPitch: 35 });
assert.equal(manualCam.manualPitch, true);
assert.equal(manualCam.basePitch, 35);

// 2. 일반 이동·전투 중 yaw=0 유지 및 공격 시 구도 불변 + 보스/궁극기 시네마틱 트랙 검증
const rig = new DynamicCameraRig();
rig.setProfile({
  id: 'hunt-sample',
  defaultLead: [0.38, 0.28],
  zones: [makeZone({ id: 'z1', bounds: [-20, -20, 20, 20], yaw: 15, zoomMul: 1.04, lead: [0.38, 0.28] })],
  splines: [],
});
let poseA = rig.update({ x: 0, y: 0, z: 0 }, 1 / 60, { snap: true, inCombat: false, allowYaw: false });
let poseB = null;
for (let i = 1; i <= 60; i++) poseA = rig.update({ x: i * 0.04, y: 0, z: 0 }, 1 / 60, { inCombat: false, allowYaw: false });
assert.equal(poseA.yaw, 0, '일반 이동 중 카메라 회전 금지');
const leadBefore = poseA.leadX;
for (let i = 1; i <= 30; i++) poseB = rig.update({ x: 2.4 + i * 0.04, y: 0, z: 0 }, 1 / 60, { inCombat: true, allowYaw: false });
assert.equal(poseB.yaw, 0, '전투 중 카메라 회전 금지');
assert.ok(Math.abs(poseB.leadX - leadBefore) < 1e-4, '공격/전투 진입으로 카메라 리드가 튀지 않아야 함');

// 향후 보스 등장 / 궁극기 시네마틱 훅 검증
rig.playCinematic({
  id: 'fenri-intro',
  kind: 'boss_intro',
  duration: 1.0,
  blendIn: 0.2,
  blendOut: 0.25,
  allowYaw: true,
  yaw: 14,
  pitchOffset: -6,
  zoomMul: 0.90,
  focusPos: [0, -2.6],
  focusWeight: 0.7,
});
assert.equal(rig.isCinematicActive(), true);
let peakYaw = 0, peakPitchOff = 0;
for (let i = 0; i < 45; i++) {
  const p = rig.update({ x: 0, y: 0, z: 4 }, 1 / 60, { allowYaw: false });
  if (p.yaw > peakYaw) peakYaw = p.yaw;
  if (p.pitchOffset < peakPitchOff) peakPitchOff = p.pitchOffset;
}
assert.ok(peakYaw > 6, `시네마틱 중 yaw 연출 동작 기대 (>6°), 실제=${peakYaw}`);
assert.ok(peakPitchOff < -2, `시네마틱 중 pitchOffset 연출 동작 기대 (<-2°), 실제=${peakPitchOff}`);
for (let i = 0; i < 120; i++) rig.update({ x: 0, y: 0, z: 4 }, 1 / 60, { allowYaw: false });
assert.equal(rig.isCinematicActive(), false, '시네마틱 종료 후 비활성화');
const settled = rig.update({ x: 0, y: 0, z: 4 }, 1 / 60, { allowYaw: false });
assert.ok(Math.abs(settled.yaw) < 0.2, `시네마틱 종료 후 yaw=0 복귀 기대, 실제=${settled.yaw}`);

// 3. InstancedMesh 개별 나무 가림 페이드 · 통과 후 복구 · 연속 전후좌우 이동 검증
const trunkGeo = new THREE.BoxGeometry(0.6, 3.0, 0.6);
trunkGeo.translate(0, 1.5, 0);
const canopyGeo = new THREE.BoxGeometry(3.2, 2.8, 3.2);
canopyGeo.translate(0, 3.4, 0);
const barkMat = patchInstancedOcclusion(new THREE.MeshStandardMaterial({ name: 'MS2_bark_oak' }));
const leafMat = patchInstancedOcclusion(new THREE.MeshStandardMaterial({ name: 'MS2_foliage' }));
assert.ok(barkMat.customProgramCacheKey().includes('+inst-occ'));
assert.ok(leafMat.customProgramCacheKey().includes('+inst-occ'));

const treePrefab = new THREE.Group();
treePrefab.name = 'oak_canopy';
const trunkMesh = new THREE.Mesh(trunkGeo, barkMat); trunkMesh.name = 'oak_canopy__bark';
const leafMesh = new THREE.Mesh(canopyGeo, leafMat); leafMesh.name = 'oak_canopy__foliage';
treePrefab.add(trunkMesh, leafMesh);

// 두 그루 나무: 나무 0은 (0, 0, 2.5), 나무 1은 (6, 0, 2.5), 나무 2는 (0, 0, -8) (배경)
const scenery = buildMoonshadeScenery({
  layout: {
    placements: [
      { asset: 'v2/oak_canopy', position: [0, 0, 2.5], yaw: 0, scale: [1, 1, 1] },
      { asset: 'v2/oak_canopy', position: [6, 0, 2.5], yaw: 0, scale: [1, 1, 1] },
      { asset: 'v2/oak_canopy', position: [0, 0, -8.0], yaw: 0, scale: [1, 1, 1] },
    ],
  },
}, {
  prefabs: new Map([['v2/oak_canopy', treePrefab]]),
  occludable: new Set(['oak_canopy']),
});
assert.equal(scenery.instancedOccluders.length, 2);
const frontChunk = scenery.instancedOccluders.find(c => c.items.length === 2);
const backChunk = scenery.instancedOccluders.find(c => c.items.length === 1);
assert.ok(frontChunk && backChunk);
// 공유 BufferGeometry 는 변형하지 않고 각 InstancedMesh 에만 instanceColor 가 할당된다
assert.equal(trunkGeo.attributes.instanceColor, undefined);
assert.ok(frontChunk.meshes.every(m => m.instanceColor && m.instanceColor.count === 2));

const fader = new OcclusionFader();
fader.setWorld({ map: { safe: false }, occluders: [], instancedOccluders: scenery.instancedOccluders });
const cam = new THREE.PerspectiveCamera(32, 16 / 9, 0.5, 200);
const placeCamForHero = (hx, hz) => {
  const pitch = 40 * Math.PI / 180, dist = 16;
  cam.position.set(hx, Math.sin(pitch) * dist, hz + Math.cos(pitch) * dist);
  cam.lookAt(hx, 1, hz);
  cam.updateMatrixWorld(true);
  return new THREE.Vector3(hx, 0, hz);
};

// A) 나무 0 뒤(북쪽, z=0)에 서면 나무 0만 투명화되고 나무 1·2는 불투명(1.0) 유지
let hero = placeCamForHero(0, 0);
for (let i = 0; i < 40; i++) fader.update(1 / 60, cam, hero, false, false);
const fFront = fader.instancedChunks.find(c => c.items.length === 2);
const fBack = fader.instancedChunks.find(c => c.items.length === 1);
assert.ok(fFront.items[0].alpha < 0.25, `가리는 나무 0 투명화 기대 (<0.25), 실제=${fFront.items[0].alpha}`);
assert.equal(fFront.items[1].alpha, 1, '옆 나무 1은 불투명 유지');
assert.equal(fBack.items[0].alpha, 1, '뒤쪽 나무 2는 불투명 유지');
assert.equal(fader.instancedFading, 1);
assert.ok(fFront.meshes[0].instanceColor.array[0] < 0.25, 'instanceColor 버퍼에 투명도 반영');
assert.equal(fFront.meshes[0].instanceColor.array[3], 1, '다른 인스턴스 버퍼 불변');

// B) 동쪽으로 이동해 나무 1 뒤(x=6, z=0)로 연속 이동 → 나무 0 복구, 나무 1 투명화
for (let step = 1; step <= 60; step++) {
  hero = placeCamForHero((step / 60) * 6, 0);
  fader.update(1 / 60, cam, hero, false, false);
}
for (let i = 0; i < 40; i++) fader.update(1 / 60, cam, hero, false, false);
assert.ok(fFront.items[0].alpha > 0.98, `지나온 나무 0 복구 기대 (>0.98), 실제=${fFront.items[0].alpha}`);
assert.ok(fFront.items[1].alpha < 0.25, `새로 가리는 나무 1 투명화 기대 (<0.25), 실제=${fFront.items[1].alpha}`);
assert.equal(fBack.items[0].alpha, 1, '배경 나무 2 불투명 유지');

// C) 남쪽으로 빠져나오면(x=6, z=6) 모든 나무가 완전히 불투명(1.0)으로 복구
hero = placeCamForHero(6, 6);
for (let i = 0; i < 50; i++) fader.update(1 / 60, cam, hero, false, false);
assert.equal(fader.instancedFading, 0, '가림 해제 후 모든 나무 복구');
assert.ok(fFront.items.every(it => it.alpha === 1), '모든 나무 alpha=1.0 복원');

// D) reset() 시 즉시 복구
hero = placeCamForHero(0, 0);
for (let i = 0; i < 30; i++) fader.update(1 / 60, cam, hero, false, false);
assert.ok(fader.instancedFading >= 1);
fader.reset();
assert.equal(fader.instancedFading, 0);
assert.equal(frontChunk.meshes[0].instanceColor.array[0], 1, 'reset 후 instanceColor=1 복구');

// E) 마을(safeMap) 건물 가림: 건물 전체 반투명화 금지, 불투명 재질 + 반경 2.5m 국소 디더 컷아웃 검증
const houseMesh = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 4), new THREE.MeshStandardMaterial({ color: 0x888888 }));
houseMesh.position.set(0, 2.5, 4);
const houseGroup = new THREE.Group();
houseGroup.add(houseMesh);
houseGroup.updateMatrixWorld(true);
const townFader = new OcclusionFader();
townFader.setWorld({ map: { safe: true }, occluders: [houseGroup], instancedOccluders: [] });
const townHero = placeCamForHero(0, 0);
for (let i = 0; i < 40; i++) townFader.update(1 / 60, cam, townHero, false, false);
assert.equal(townFader.fading, 1, '가리는 건물 국소 컷아웃 활성');
assert.equal(houseMesh.material.transparent, false, '건물 전체 반투명화 금지 (불투명 유지)');
assert.ok(houseMesh.material.customProgramCacheKey().includes('+local-cutout'), '국소 디더 컷아웃 셰이더 적용');
assert.ok(townFader.groups[0].cutUniforms.uCutStrength.value > 0.7, '컷아웃 강도 활성화');
assert.equal(townFader.groups[0].cutUniforms.uCutRadius.value, 2.5, '컷아웃 반경 2.5m');
const clearHero = placeCamForHero(0, 10);
for (let i = 0; i < 60; i++) townFader.update(1 / 60, cam, clearHero, false, false);
assert.equal(townFader.fading, 0, '건물 뒤에서 벗어나면 원래 재질 복구');

console.log('HD-2D v4.8.2 camera profiles, cinematics, local building cutout & InstancedMesh tree occlusion unit tests passed');
