import assert from 'node:assert/strict';
import {
  DynamicCameraRig,
  InputBasisLatch,
  createTownCameraProfile,
  resolveCameraProfile,
  makeZone,
  makeBridgeSpline,
  makeStairSpline,
} from '../js/dynamic-camera.js';
import { listAchievements, registerAchievement } from '../js/achievements.js';
import { UPPER_STEPS, VILLAGE_BRIDGES, VILLAGE_DISTRICTS, VILLAGE_ROUTES, bridgeSpan, villageHeightAt } from '../js/village-layout.js';

function settle(rig, pos, steps = 90, opts = {}) {
  let out = null;
  for (let i = 0; i < steps; i++) out = rig.update(pos, 1 / 60, opts);
  return out;
}

const profile = createTownCameraProfile();
const rig = new DynamicCameraRig();
rig.setProfile(profile);

// 1. 광장(plaza): 피치 35°(offset 0), FOV 29°(offset 0), yaw 0°
const plaza = settle(rig, { x: 0, y: villageHeightAt(0, 2), z: 2 }, 1, { snap: true });
assert.equal(plaza.activeZone, 'plaza', '광장 구역 활성화');
assert.equal(plaza.yaw, 0, '광장 yaw=0 유지');
assert.equal(plaza.pitchOffset, 0, '광장 기본 피치 오프셋 0 (35°)');
assert.equal(plaza.fovOffset, 0, '광장 기본 FOV 오프셋 0 (29°)');
assert.ok(plaza.zoomMul >= 1.03 && plaza.zoomMul <= 1.09, `광장 완만한 시야 기대 (1.03~1.09), 실제=${plaza.zoomMul}`);

// 2. 대장간 거리/골목(forge-lane): 피치 20°(offset -15), minPitch 18°, FOV 33°(offset +4), 줌 근접 금지(>=1.08)
const forge = settle(rig, { x: -9.1, y: villageHeightAt(-9.1, -1.2), z: -1.2 }, 180);
assert.equal(forge.activeZone, 'forge-lane', '대장간 골목 구역 활성화');
assert.ok(forge.pitchOffset <= -14 && forge.pitchOffset >= -16, `대장간 골목 낮은 사선 오프셋 기대 (-15° → 20°), 실제=${forge.pitchOffset}`);
assert.ok(forge.minPitch <= 18.2, `대장간 골목 minPitch 18° 개방 기대, 실제=${forge.minPitch}`);
assert.ok(forge.fovOffset >= 3.5 && forge.fovOffset <= 4.5, `대장간 골목 FOV 33°(+4) 기대, 실제=${forge.fovOffset}`);
assert.ok(forge.zoomMul >= 1.08, `낮은 시점 줌 근접 금지 기대 (>=1.08), 실제=${forge.zoomMul}`);
assert.ok(forge.fogDensityMul >= 1.30, `대장간 거리 안개 밀도 상승 기대, 실제=${forge.fogDensityMul}`);

// 2b. 신규 확장 대장간 거리(forge-street): 20°(minPitch 18°), FOV 33°(+4), lookY +1.9m, 줌 근접 금지
const street = settle(rig, { x: -28.5, y: villageHeightAt(-28.5, -21.5), z: -21.5 }, 180);
assert.equal(street.activeZone, 'forge-street', '확장 대장간 거리 구역 활성화');
assert.ok(street.pitchOffset <= -14 && street.pitchOffset >= -16, `forge-street 20°(-15) 기대, 실제=${street.pitchOffset}`);
assert.ok(street.minPitch <= 18.2, `forge-street minPitch 18° 기대, 실제=${street.minPitch}`);
assert.ok(street.fovOffset >= 3.5 && street.fovOffset <= 4.5, `forge-street FOV 33°(+4) 기대, 실제=${street.fovOffset}`);
assert.ok(street.lookY >= 1.75 && street.lookY <= 2.05, `forge-street lookY +1.9m 기대, 실제=${street.lookY}`);
assert.ok(street.zoomMul >= 1.08, `forge-street 줌 근접 금지 기대, 실제=${street.zoomMul}`);

// 3. 상업 거리(market): 피치 30°(offset -5), FOV 30°(+1), 구역 고정 yaw -8°, 좌우 스크롤(leadX > 1.2)
const market = settle(rig, { x: 10.7, y: villageHeightAt(10.7, 0.2), z: 0.2 }, 180);
assert.equal(market.activeZone, 'market', '상업 거리 구역 활성화');
assert.ok(market.yaw <= -6 && market.yaw >= -10, `상업 거리 구역 고정 yaw -8° 기대, 실제=${market.yaw}`);
assert.ok(market.pitchOffset <= -4 && market.pitchOffset >= -6, `상업 거리 피치 30°(-5) 기대, 실제=${market.pitchOffset}`);
assert.ok(market.leadX > 1.2, `상업 거리 횡방향 스크롤 리드 기대 (>1.2), 실제=${market.leadX}`);

// 4. 다리(market-footbridge): 정원(32°)으로 부드럽게 연결, 완만한 줌아웃
const northBridge = VILLAGE_BRIDGES[0];
const [bl, br] = bridgeSpan(northBridge);
const bMidX = (bl + br) / 2;
const bridgePose = settle(rig, { x: bMidX, y: villageHeightAt(bMidX, northBridge.z), z: northBridge.z }, 180);
assert.equal(bridgePose.activeSpline, 'spline-market-footbridge', '다리 스플라인 활성화');
assert.ok(bridgePose.zoomMul >= 1.05 && bridgePose.zoomMul <= 1.10, `다리 완만한 줌아웃 기대, 실제=${bridgePose.zoomMul}`);

// 5. 고지대 계단 상승 → 상층 주택가(26°, FOV 31°) 자연 전환
const approach = settle(rig, { x: 2.0, y: villageHeightAt(2.0, -10.06), z: -10.06 }, 160);
const stairMid = settle(rig, { x: UPPER_STEPS.x, y: villageHeightAt(UPPER_STEPS.x, -16.2), z: -16.2 }, 200);
assert.equal(stairMid.activeSpline, 'spline-upper-steps', '고지대 계단 스플라인 활성화');
assert.ok(stairMid.pitchOffset <= -7 && stairMid.pitchOffset >= -10, `계단·상층 주택 피치 전환 기대 (26~28°), 실제=${stairMid.pitchOffset}`);
assert.ok(stairMid.leadZ > approach.leadZ, '계단 세로 이동 시선 리드 증가 확인');

// 6. 고지대 계단 하행: 아래쪽 풍경이 먼저 보이도록 lookZ 증가 · lookY 하향
let downPose = null;
for (let i = 0; i < 45; i++) {
  const z = -17.35 + (i / 44) * 2.9;
  downPose = rig.update({ x: UPPER_STEPS.x, y: villageHeightAt(UPPER_STEPS.x, z), z }, 1 / 60);
}
assert.ok(downPose.descend > 0.35, `하행 감지 기대 (>0.35), 실제=${downPose.descend}`);
assert.ok(downPose.lookZ > stairMid.lookZ + 0.5, `하행 전방(+Z) 초점 이동 기대: down=${downPose.lookZ}, up=${stairMid.lookZ}`);
assert.ok(downPose.lookY < stairMid.lookY, `하행 아래쪽(lookY) 초점 하향 기대: down=${downPose.lookY}, up=${stairMid.lookY}`);

// 7. 개울 정원(river-garden): 과어둠 보정(exposureMul > 1.15, satMul < 1)이 광장(1.0)에 영향 없이 작동
const garden = settle(rig, { x: -22.6, y: villageHeightAt(-22.6, 5.8), z: 5.8 }, 200);
assert.equal(garden.activeZone, 'river-garden', '개울 정원 구역 활성화');
assert.ok(garden.exposureMul >= 1.18 && garden.exposureMul <= 1.30, `정원 밝기 보정 기대 (1.18~1.30), 실제=${garden.exposureMul}`);
assert.ok(garden.satMul >= 0.88 && garden.satMul <= 0.96, `정원 채도 억제 기대 (0.88~0.96), 실제=${garden.satMul}`);
assert.ok(Math.abs(plaza.exposureMul - 1) < 1e-4 && Math.abs(plaza.satMul - 1) < 1e-4, '광장 노출·채도 배율 1.0 불변');

// 7b. 광장 ↔ 대장간 연속 이동 시 프레임당 피치·줌 급변 없음(0.9~1.3초 부드러운 전환)
let prevPose = settle(rig, { x: 0, y: 0, z: 2 }, 1, { snap: true });
let maxStepPitch = 0, maxStepZoom = 0;
for (let i = 1; i <= 180; i++) {
  const t = Math.min(1, i / 120);
  const px = -9.1 * t, pz = 2 + (-1.2 - 2) * t;
  const cur = rig.update({ x: px, y: villageHeightAt(px, pz), z: pz }, 1 / 60);
  maxStepPitch = Math.max(maxStepPitch, Math.abs(cur.pitchOffset - prevPose.pitchOffset));
  maxStepZoom = Math.max(maxStepZoom, Math.abs(cur.zoomMul - prevPose.zoomMul));
  prevPose = cur;
}
assert.ok(maxStepPitch < 0.45, `프레임당 피치 급변 금지 (<0.45°), 실제=${maxStepPitch}`);
assert.ok(maxStepZoom < 0.005, `프레임당 줌 급변 금지 (<0.005), 실제=${maxStepZoom}`);

// 7c. 경계 반복 이동 안정화(히스테리시스) + 구역 이탈 복귀
const outside = settle(rig, { x: 0, y: 0, z: 22 }, 260);
assert.ok(Math.abs(outside.yaw) < 0.05 && Math.abs(outside.zoomMul - 1) < 0.03 && Math.abs(outside.exposureMul - 1) < 0.03,
  `구역 이탈 복귀 실패: yaw=${outside.yaw}, zoom=${outside.zoomMul}, exp=${outside.exposureMul}`);

// 7. 추후 궁극기·보스 시네마틱용 회전 기능(allowYaw=true)은 엔진 레벨에서 보존
const cineRig = new DynamicCameraRig();
cineRig.setProfile({
  id: 'cinematic-sample',
  zones: [makeZone({ id: 'boss-cine', bounds: [-10, -10, 10, 10], yaw: 18, zoomMul: 1.06 })],
  splines: [],
});
const explPose = settle(cineRig, { x: 0, y: 0, z: 0 }, 100, { allowYaw: false });
assert.equal(explPose.yaw, 0, '일반 탐험/전투에서는 회전 비활성');
const cinePose = settle(cineRig, { x: 0, y: 0, z: 0 }, 160, { allowYaw: true });
assert.ok(cinePose.yaw > 14, `시네마틱(allowYaw=true) 회전 기능 보존 기대, 실제=${cinePose.yaw}`);

// 8. InputBasisLatch 다중 프레임 수렴 및 지속 입력 고정 보존
const latch = new InputBasisLatch();
const v0 = latch.transform(0, -1, 0.0, 1 / 60);
const v1 = latch.transform(0, -1, 0.45, 1 / 60);
assert.ok(Math.hypot(v1[0] - v0[0], v1[1] - v0[1]) < 1e-6, '지속 입력 방향 고정 유지');
latch.transform(1, 0, 0.45, 1 / 60);
for (let i = 0; i < 60; i++) latch.transform(1, 0, 0.45, 1 / 60);
assert.ok(Math.abs(latch.yaw - 0.45) < 1e-4 && !latch.syncing, '의도적 방향 변경 후 다중 프레임 수렴');

// 9. 기존 마을 폴백(TOWN_LEGACY) 시 확장 마을 전용 프로필 차단
assert.ok(resolveCameraProfile({ id: 'town', districts: VILLAGE_DISTRICTS, routeGuides: VILLAGE_ROUTES }) !== null);
assert.equal(resolveCameraProfile({ id: 'town', districts: [], routeGuides: [] }), null);

// 10. 업적 시스템: '한림고등학교' 특별 업적 — 미획득 시 잠금(자동 해금 없음), 기존 기록 존재 시 보존, 확장 가능
const emptyStorage = { getItem: () => null };
const lockedList = listAchievements({ save: {}, character: {}, storage: emptyStorage });
const hanlimLocked = lockedList.find(a => a.id === 'hanlim_high');
assert.equal(hanlimLocked.name, '한림고등학교');
assert.equal(hanlimLocked.special, true);
assert.equal(hanlimLocked.unlocked, false, '미획득 상태에서 자동 해금 금지');

const earnedStorage = { getItem: k => k === 'pxrpg3.save' ? JSON.stringify({ coupon: { redeemedAt: 1700000000000 } }) : null };
const unlockedList = listAchievements({ save: {}, character: {}, storage: earnedStorage });
assert.equal(unlockedList.find(a => a.id === 'hanlim_high').unlocked, true, '기존 획득 기록 보존');

registerAchievement({ id: 'test_ext', name: '확장 테스트', desc: '확장 확인' });
assert.ok(listAchievements({ storage: emptyStorage }).some(a => a.id === 'test_ext' && !a.unlocked), '새 업적 확장 등록 확인');

console.log('HD-2D v4.7.1 camera & achievement unit tests passed');
