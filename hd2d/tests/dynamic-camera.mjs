import assert from 'node:assert/strict';
import {
  DynamicCameraRig,
  InputBasisLatch,
  createTownCameraProfile,
  makeZone,
  makeBridgeSpline,
  makeStairSpline,
} from '../js/dynamic-camera.js';
import { UPPER_STEPS, VILLAGE_BRIDGES, bridgeSpan, villageHeightAt } from '../js/village-layout.js';

function settle(rig, pos, steps = 90, opts = {}) {
  let out = null;
  for (let i = 0; i < steps; i++) out = rig.update(pos, 1 / 60, opts);
  return out;
}

const profile = createTownCameraProfile();
const rig = new DynamicCameraRig();
rig.setProfile(profile);

// 1. 광장(plaza): 넓은 시야(zoomMul > 1.08), 정면 구도(yaw ≈ 0)
const plaza = settle(rig, { x: 0, y: villageHeightAt(0, 2), z: 2 }, 1, { snap: true });
assert.equal(plaza.activeZone, 'plaza', '광장 구역 활성화');
assert.ok(plaza.zoomMul > 1.08, `광장 줌아웃 기대 (>1.08), 실제=${plaza.zoomMul}`);
assert.ok(Math.abs(plaza.yaw) < 2, `광장 정면 yaw 기대, 실제=${plaza.yaw}`);

// 2. 상업 거리(market): 횡방향 이동감 강화(leadX > 1.2, 밀착 zoomMul < 1.0)
const market = settle(rig, { x: 10.7, y: villageHeightAt(10.7, 0.2), z: 0.2 }, 140);
assert.equal(market.activeZone, 'market', '상업 거리 구역 활성화');
assert.ok(market.leadX > 1.2, `상업 거리 횡방향 리드 기대 (>1.2), 실제=${market.leadX}`);
assert.ok(market.zoomMul < 1.0, `상업 거리 밀착 구도 기대 (<1.0), 실제=${market.zoomMul}`);

// 3. 다리(market-footbridge): 다리 중앙에서 줌아웃되며 개울 조망
const northBridge = VILLAGE_BRIDGES[0];
const [bl, br] = bridgeSpan(northBridge);
const bMidX = (bl + br) / 2;
const bridgePose = settle(rig, { x: bMidX, y: villageHeightAt(bMidX, northBridge.z), z: northBridge.z }, 160);
assert.equal(bridgePose.activeSpline, 'spline-market-footbridge', '다리 스플라인 활성화');
assert.ok(bridgePose.zoomMul > 1.18, `다리 줌아웃 기대 (>1.18), 실제=${bridgePose.zoomMul}`);
assert.ok(bridgePose.yaw < -9, `다리 개울 조망 yaw 기대 (<-9), 실제=${bridgePose.yaw}`);

// 4. 고지대 계단 상승: 가로 접근(음수 yaw) → 세로 오름(양수 yaw > 18°)으로 자연 전환
const approach = settle(rig, { x: 2.0, y: villageHeightAt(2.0, -10.06), z: -10.06 }, 140);
const stairMid = settle(rig, { x: UPPER_STEPS.x, y: villageHeightAt(UPPER_STEPS.x, -16.2), z: -16.2 }, 180);
assert.equal(stairMid.activeSpline, 'spline-upper-steps', '고지대 계단 스플라인 활성화');
assert.ok(approach.yaw < 0 && stairMid.yaw > 18, `가로→세로 구도 전환 실패: approach=${approach.yaw}, stairMid=${stairMid.yaw}`);
assert.ok(stairMid.leadZ > approach.leadZ, '계단 세로 이동 리드 증가 확인');

// 5. 고지대 계단 하행: 내려갈 때 아래쪽 풍경이 먼저 보이도록 lookZ 증가 · lookY 하향 · 높이/피치 보정
let downPose = null;
for (let i = 0; i < 45; i++) {
  const z = -17.35 + (i / 44) * 2.9;
  downPose = rig.update({ x: UPPER_STEPS.x, y: villageHeightAt(UPPER_STEPS.x, z), z }, 1 / 60);
}
assert.ok(downPose.descend > 0.35, `하행 감지 기대 (>0.35), 실제=${downPose.descend}`);
assert.ok(downPose.lookZ > stairMid.lookZ + 0.6, `하행 전방(+Z) 초점 이동 기대: down=${downPose.lookZ}, up=${stairMid.lookZ}`);
assert.ok(downPose.lookY < stairMid.lookY, `하행 아래쪽(lookY) 초점 하향 기대: down=${downPose.lookY}, up=${stairMid.lookY}`);

// 6. 경계 반복 이동 안정화(히스테리시스): 경계 ±0.25m 왕복 시 급격한 튐(프레임당 >1.5°) 없음
let prevYaw = settle(rig, { x: 5.5, y: 0, z: 1.0 }, 90).yaw;
let maxStep = 0;
for (let i = 0; i < 120; i++) {
  const x = 5.5 + Math.sin(i * 0.35) * 0.25;
  const cur = rig.update({ x, y: 0, z: 1.0 }, 1 / 60);
  maxStep = Math.max(maxStep, Math.abs(cur.yaw - prevYaw));
  prevYaw = cur.yaw;
}
assert.ok(maxStep < 0.7, `경계 반복 이동 시 카메라 흔들림 감지: maxStep=${maxStep}`);

// 7. 구역 이탈 복귀: 모든 구역 밖으로 나가면 기본 구도(yaw≈0, zoomMul≈1)로 복귀
const outside = settle(rig, { x: 0, y: 0, z: 22 }, 220);
assert.ok(Math.abs(outside.yaw) < 0.5 && Math.abs(outside.zoomMul - 1) < 0.03, `구역 이탈 복귀 실패: yaw=${outside.yaw}, zoom=${outside.zoomMul}`);

// 8. 전투 중 회전 제한: inCombat=true 시 큰 yaw 구역에서도 ±8° 이내로 제한
const combatRig = new DynamicCameraRig();
combatRig.setProfile(profile);
const combatStair = settle(combatRig, { x: UPPER_STEPS.x, y: 2.0, z: -16.2 }, 180, { inCombat: true });
assert.ok(Math.abs(combatStair.yaw) <= 8.05, `전투 중 회전 제한 초과: yaw=${combatStair.yaw}`);

// 9. 입력 방향 안정화(InputBasisLatch): 카메라 회전 중 같은 키/조이스틱 유지 시 이동 벡터 불변
const latch = new InputBasisLatch();
const v0 = latch.transform(0, -1, 0.0, 1 / 60);
const v1 = latch.transform(0, -1, 0.45, 1 / 60); // 카메라가 25° 회전해도 누르고 있으면 방향 유지
assert.ok(Math.hypot(v1[0] - v0[0], v1[1] - v0[1]) < 1e-6, '카메라 회전 중 지속 입력 방향이 흔들림');
// 입력 해제 후 0.1초 경과 → 새 카메라 yaw(0.45 rad) 기준으로 자연 전환
for (let i = 0; i < 6; i++) latch.transform(0, 0, 0.45, 1 / 60);
const v2 = latch.transform(0, -1, 0.45, 1 / 60);
assert.ok(Math.abs(v2[0] - (-Math.sin(0.45))) < 1e-4 && Math.abs(v2[1] - (-Math.cos(0.45))) < 1e-4, '입력 해제 후 새 카메라 기준 반영 실패');

// 10. 재사용성 검증: 달그림자 숲(폭포·절벽·다리·동굴) 가상 프로필도 동일 리그에서 즉시 동작
const forestRig = new DynamicCameraRig();
forestRig.setProfile({
  id: 'moonwood-sample',
  zones: [makeZone({ id: 'waterfall', bounds: [-10, -10, -2, -2], yaw: -16, zoomMul: 1.2 })],
  splines: [
    makeBridgeSpline({ id: 'forest-bridge', start: [0, 0], end: [6, 0], zoomPeak: 1.25 }),
    makeStairSpline({ id: 'cliff-steps', points: [[8, 0], [8, -6]], keyframes: [{ t: 0, yaw: 0 }, { t: 1, yaw: 22 }] }),
  ],
});
const wf = settle(forestRig, { x: -6, y: 0, z: -6 }, 120);
assert.equal(wf.activeZone, 'waterfall');
assert.ok(wf.zoomMul > 1.15 && wf.yaw < -12);

console.log('HD-2D v4.7.0 dynamic camera unit tests passed');
