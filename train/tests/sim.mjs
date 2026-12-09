import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTrainCameraController } from '../js/camera/train-camera.js';
import { createMetrics } from '../js/core/metrics.js';
import { fixtureFor, parseOptions } from '../js/core/options.js';
import { EMPTY_INTENT } from '../js/input/intent.js';
import {
  inspectGlbNodes,
  MANIFEST_URL,
  normalizeNodeName,
  parseIndexedPropName,
  resolveCarSpec,
  validateCarSpec,
} from '../js/loader/manifest.js';
import { createClock, DT } from '../js/sim/clock.js';
import { createDummyBossSpec, createDummyEnemySpec } from '../js/sim/combat-specs.js';
import { createLoungeSim, interpolatePlayer, TARGET } from '../js/sim/lounge.js';

const cases = [['explore', 'story'], ['combat', 'combat'], ['boss', 'boss']];
for (const [mode, tier] of cases) assert.equal(fixtureFor(mode).tier, tier);
assert.equal(parseOptions('?q=stale&pitch=999&cam=stale&t=-1').preset, 'mid');
assert.equal(parseOptions('?t=Infinity').time, 0);
assert.equal(parseOptions('?car=lounge-boss').carId, 'lounge-boss');

// WI-P1-10: 정식 assets/train/manifest.json + CarSpec 검증
const manifest = JSON.parse(readFileSync(MANIFEST_URL, 'utf8'));
for (const [mode, tier] of cases) {
  const spec = resolveCarSpec(manifest, { mode });
  assert.equal(spec.tier, tier);
  assert.equal(validateCarSpec(spec), spec);
  assert(spec.kitModules.length >= 5);
}
assert.equal(normalizeNodeName('prop_sofa_1.001'), 'prop_sofa_1');
assert.deepEqual(parseIndexedPropName('prop_stool_3.002'), { name: 'prop_stool_3', base: 'prop_stool', index: 3 });

// GLB 노드 규약(nearwall_upper, prop_*_N, .001 무시) 및 extras.final 검사
function mockScene(children) {
  const root = { name: 'root', parent: null, userData: {}, children: [], traverse(fn) {
    fn(this);
    for (const c of this.children) c.traverse(fn);
  } };
  for (const c of children) {
    c.parent = root;
    c.traverse = function (fn) { fn(this); };
    root.children.push(c);
  }
  return root;
}
const blockoutScene = mockScene([
  { name: 'floor', userData: { name: 'floor', final: false } },
  { name: 'nearwall_upper.001', userData: { name: 'nearwall_upper.001', final: false } },
  { name: 'prop_sofa_1.002', userData: { name: 'prop_sofa_1.002', final: false } },
  { name: 'prop_sofa_2', userData: { name: 'prop_sofa_2', final: false } },
]);
const inspected = inspectGlbNodes(blockoutScene, { expectedFinal: false });
assert.equal(inspected.upperWall.length, 1);
assert.equal(inspected.propsByBase.get('prop_sofa').length, 2);
assert.throws(() => inspectGlbNodes(blockoutScene, { expectedFinal: true }), /extras\.final/);
const finalScene = mockScene([
  { name: 'floor', userData: { name: 'floor' } },
  { name: 'nearwall_upper', userData: { name: 'nearwall_upper' } },
]);
assert.equal(inspectGlbNodes(finalScene, { expectedFinal: true }).finalCheck.violations.length, 0);
assert.throws(() => inspectGlbNodes(finalScene, { expectedFinal: false }), /extras\.final/);

// 60 Hz 고정 스텝 결정성 + alpha 보간 검증
function simulate(deltas) {
  const sim = createLoungeSim(resolveCarSpec(manifest, { mode: 'explore' }), 123);
  const clock = createClock((dt, tick) => sim.step(dt, { ...EMPTY_INTENT, attack: tick === 1 }));
  for (const delta of deltas) clock.advance(delta);
  assert.equal(clock.tick, 60);
  assert.deepEqual(sim.S.ev.map(e => e.type), ['tele', 'hit']);
  assert(sim.S.targetHp < 100);
  return sim.S;
}
assert.deepEqual(simulate(Array(120).fill(DT / 2)), simulate(Array(30).fill(DT * 2)));

const interpSim = createLoungeSim(resolveCarSpec(manifest, { mode: 'explore' }), 123);
const interpClock = createClock(dt => interpSim.step(dt, { ...EMPTY_INTENT, move: { x: 1, y: 0 } }));
interpClock.advance(DT * 1.5);
assert.equal(interpClock.tick, 1);
assert(Math.abs(interpClock.alpha - 0.5) < 1e-6, 'Clock exposes alpha = carry / DT');
const mid = interpolatePlayer(interpSim.S, interpClock.alpha);
assert(mid.x > interpSim.S.prevPlayer.x && mid.x < interpSim.S.player.x, 'Interpolated position sits between prev and cur');

// heal 이벤트 v(회복량), 기력(stamina), 쿨다운 검증
const combatSim = createLoungeSim(resolveCarSpec(manifest, { mode: 'explore' }), 123);
combatSim.step(DT, { ...EMPTY_INTENT, heal: true });
assert.equal(combatSim.S.player.hp, 100);
const healEv = combatSim.S.ev.find(e => e.type === 'heal');
assert(healEv && healEv.v === 20, 'heal event includes restored amount v');
combatSim.S.player.hp = 92;
combatSim.S.cooldowns.heal = 0;
combatSim.step(DT, { ...EMPTY_INTENT, heal: true });
assert.equal(combatSim.S.ev.at(-1).v, 8, 'heal event v clamps to actual HP restored');

const staminaBefore = combatSim.S.player.stamina;
combatSim.step(DT, { ...EMPTY_INTENT, skill: true });
assert(combatSim.S.player.stamina < staminaBefore, 'skill consumes stamina');
assert(combatSim.S.cooldowns.skill > 0, 'skill starts cooldown');
// 쿨다운 중 재사용 차단 확인
for (let i = 0; i < 30; i++) combatSim.step(DT, EMPTY_INTENT);
const evCountBefore = combatSim.S.ev.length;
combatSim.step(DT, { ...EMPTY_INTENT, skill: true });
assert.equal(combatSim.S.ev.length, evCountBefore, 'cooldown gates repeated skill use');
// 기력 부족 시 회피 차단 + 대기 후 기력 회복 확인
combatSim.S.player.stamina = 5;
combatSim.S.cooldowns.dodge = 0;
combatSim.step(DT, { ...EMPTY_INTENT, dodge: true });
assert.equal(combatSim.S.ev.length, evCountBefore, 'insufficient stamina gates dodge');
for (let i = 0; i < 90; i++) combatSim.step(DT, EMPTY_INTENT);
assert(combatSim.S.player.stamina > 25, 'stamina regenerates after delay');

// 교체 가능한 더미 EnemySpec / BossSpec 인터페이스 검증 (코드 수정 없이 교체)
const bossSim = createLoungeSim(resolveCarSpec(manifest, { mode: 'boss' }), 123);
assert.equal(bossSim.S.boss.id, 'dummy_boss_01');
assert.equal(bossSim.S.boss.phaseId, 'phase_1');
bossSim.setEncounter({
  boss: createDummyBossSpec({ id: 'dummy_boss_alt', maxHp: 60, def: 0 }),
  enemies: [createDummyEnemySpec({ id: 'dummy_minion_01', pos: { x: 4.0, z: 0 } })],
});
assert.equal(bossSim.S.boss.id, 'dummy_boss_alt');
assert.equal(bossSim.S.enemies[0].id, 'dummy_minion_01');
bossSim.S.boss.hp = 35;
bossSim.S.player.x = 0.2;
bossSim.S.player.z = 0;
for (let i = 0; i < 30; i++) bossSim.step(DT, { ...EMPTY_INTENT, attack: i === 0 });
assert(bossSim.S.boss.hp <= 30 && bossSim.S.boss.phaseId === 'phase_2', 'Boss transitions phase from spec data');
assert(bossSim.S.ev.some(e => e.type === 'bossPhase' && e.bossId === 'dummy_boss_alt' && e.phaseId === 'phase_2'));

const sim = createLoungeSim(resolveCarSpec(manifest, { mode: 'explore' }), 123);
sim.S.player.z = TARGET.z;
for (let i = 0; i < 120; i++) sim.step(DT, { ...EMPTY_INTENT, move: { x: 1, y: 0 } });
assert(sim.S.player.x > 0 && sim.S.player.x <= TARGET.x - 0.64);
for (let i = 0; i < 120; i++) sim.step(DT, { ...EMPTY_INTENT, move: { x: 0, y: -1 } });
assert(sim.S.player.z <= -sim.bounds.z + 0.06 && sim.S.player.z >= -sim.bounds.z);
for (let i = 0; i < 300; i++) sim.step(DT, { ...EMPTY_INTENT, move: { x: 1, y: 0 } });
assert(sim.S.player.x >= sim.bounds.x - 0.06 && sim.S.player.x <= sim.bounds.x);
sim.step(DT, { ...EMPTY_INTENT, dodge: true });
assert.deepEqual(sim.S.ev.at(-1), { type: 'dash', skill: false });
assert(sim.S.player.x <= sim.bounds.x);

// The runtime supplies these shapes from GLB world bounds. Exercise the solver at fixed ticks.
const car = resolveCarSpec(manifest, { mode: 'explore' });
const move = (targetSim, x, y, ticks) => {
  for (let tick = 0; tick < ticks; tick++) targetSim.step(DT, { ...EMPTY_INTENT, move: { x, y } });
};
const table = { x: 0, z: -0.6, radius: 0.45 };
const bar = { minX: -7.8, maxX: -4.2, minZ: -1.7, maxZ: -1 };
const furniture = createLoungeSim(car, 123, [table, bar]);
move(furniture, 0, -1, 30);
assert(furniture.S.player.z >= 0.17 && furniture.S.player.z < 0.23, 'The radius stops the player in front of the round table');
furniture.step(DT, { ...EMPTY_INTENT, dodge: true });
move(furniture, 0, 0, 30);
assert(furniture.S.player.z >= 0.17 && furniture.S.player.z < 0.23, 'A dodge cannot pass through the round table');
Object.assign(furniture.S.player, { x: -6, z: -0.4 });
move(furniture, 0, -1, 30);
assert(furniture.S.player.z >= bar.maxZ + 0.32, 'The rectangular footprint blocks penetration');
const diagonal = Math.SQRT1_2;
move(furniture, diagonal, -diagonal, 20);
assert(furniture.S.player.x > -5.3 && furniture.S.player.z >= bar.maxZ + 0.32, 'Diagonal input slides along furniture');
Object.assign(furniture.S.player, { x: -8.8, z: 2.1 });
move(furniture, diagonal, diagonal, 20);
assert(furniture.S.player.x > -8.1 && furniture.S.player.z <= furniture.bounds.z, 'Diagonal input slides along the car wall');
Object.assign(furniture.S.player, { x: -8.8, z: 0 });
move(furniture, 0, 1, 16);
move(furniture, 1, 0, 340);
assert(furniture.S.player.x > 9.4 && furniture.S.player.z > 0.85, 'The player can navigate the aisle from entrance to exit');

const live = createTrainCameraController({ lookAhead: 0.8, shake: { reduced: true } }, car);
const player = { x: 0, z: 0, dir: 'r', moving: true };
live.resize(1280, 720);
const origin = live.frame(player, DT);
assert.equal(origin.clampedX, 0.8, 'Live movement leads the player');
assert.equal(origin.hideNearwallUpper, true);
const z = live.target.z;
live.frame({ ...player, x: 0.1, z: 0.1 }, DT);
assert.equal(live.target.x, 0.8, 'Small lateral moves stay in the deadzone');
assert.equal(live.target.z, z, 'Small depth moves stay in the deadzone');
live.frame({ ...player, x: 6, z: 2 }, DT);
assert(live.target.x > 0.8 && live.target.z > z, 'The camera follows outside the deadzone');
const shake = createTrainCameraController({ shake: { reduced: false } }, car);
const stand = { x: 0, z: 0, moving: false };
shake.frame(stand, 0);
const stillY = shake.camera.position.y;
shake.frame(stand, DT);
assert.notEqual(shake.camera.position.y, stillY);
shake.profile.shake.reduced = true;
shake.frame(stand, DT);
assert.equal(shake.camera.position.y, stillY);
const inside = createTrainCameraController({ projection: 'persp', pitch: 43, vh: 1 }, car);
assert.equal(inside.frame(stand).hideNearwallUpper, false, 'The upper wall remains visible from inside');
assert(inside.frame(stand).depthMargin > 0, 'Perspective includes a depth margin');

// COMBAT_CAR_SPEC §3.1/P3: 암전 교체 프레임에서만 explore→combat 스냅을 허용하고, 그 밖에서는 ≤ 8%/s로 이징한다.
{
  const combatCar = resolveCarSpec(manifest, { mode: 'combat' });
  const makeView = () => {
    const v = createTrainCameraController({ projection: 'persp', pitch: 43, vh: 8 }, car);
    v.resize(1920, 1080);
    return v;
  };
  const hero = { x: 0, z: 0, moving: false };
  const RATE_EPS = 0.08 + 1e-6;

  // 1) 암전 밖 snap:true는 차단되고 vh가 즉시 바뀌지 않는다.
  const eased = makeView();
  const before = eased.vh;
  const blocked = eased.setMode('combat', { car: combatCar, snap: true });
  assert.equal(blocked.snapped, false);
  assert.equal(blocked.reason, 'blocked_outside_blackout');
  assert.equal(eased.vh, before, 'Outside blackout the zoom must not jump');
  assert.notEqual(blocked.targetVh, before, 'Combat target zoom differs from explore so the test is meaningful');
  let maxRate = 0;
  for (let i = 0; i < 90; i++) {
    const f = eased.frame(hero, DT);
    assert.equal(f.snapped, false);
    maxRate = Math.max(maxRate, f.zoomRateRatio);
  }
  assert(maxRate > 0, 'Zoom eases toward the combat target');
  assert(maxRate <= RATE_EPS, 'Zoom change rate stays within 8%/s outside blackout (got ' + maxRate + ')');

  // 2) 암전 중 교체 프레임은 즉시 스냅하고, 스냅 플래그는 정확히 1프레임만 켜진다.
  for (const flag of ['blackout', 'inBlackout']) {
    const swap = makeView();
    const r = swap.setMode('combat', { car: combatCar, [flag]: true, snap: true, focus: { x: 1, z: 0 } });
    assert.equal(r.snapped, true);
    assert.equal(r.reason, 'blackout_car_swap');
    assert.equal(swap.vh, r.targetVh, 'Blackout swap lands on the combat zoom immediately');
    assert.equal(swap.frame(hero, DT).snapped, true);
    assert.equal(swap.frame(hero, DT).snapped, false);
  }

  // 3) snap:false는 암전 중이어도 스냅하지 않는다.
  const noSnap = makeView();
  const kept = noSnap.vh;
  assert.equal(noSnap.setMode('combat', { car: combatCar, blackout: true, snap: false }).snapped, false);
  assert.equal(noSnap.vh, kept);
}

const metrics = createMetrics({
  getContext: () => ({ getExtension: () => null }),
  info: { render: {}, memory: {} }, domElement: { width: 1, height: 1 },
}, { traverseVisible() {} });
assert.equal(metrics.report('mid').fpsP95, null);
const report = metrics.report('mid', [...Array(94).fill(16.7), ...Array(6).fill(100)]);
assert.equal(report.frameMsP95, 100);
assert.equal(report.fpsP95, 10);
assert.equal(report.fpsP50, 1000 / 16.7);
console.log('Manifest CarSpec, GLB node/final checks, interpolation, stamina/cooldowns, heal.v, replaceable enemy/boss specs, and collision passed.');
