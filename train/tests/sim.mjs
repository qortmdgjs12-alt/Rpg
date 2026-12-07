import assert from 'node:assert/strict';
import { createTrainCameraController } from '../js/camera/train-camera.js';
import { createMetrics } from '../js/core/metrics.js';
import { fixtureFor, parseOptions } from '../js/core/options.js';
import { EMPTY_INTENT } from '../js/input/intent.js';
import { createClock, DT } from '../js/sim/clock.js';
import { createLoungeSim, TARGET } from '../js/sim/lounge.js';

const cases = [['explore', 'story'], ['combat', 'combat'], ['boss', 'boss']];
for (const [mode, tier] of cases) assert.equal(fixtureFor(mode).tier, tier);
assert.equal(parseOptions('?q=stale&pitch=999&cam=stale&t=-1').preset, 'mid');
assert.equal(parseOptions('?t=Infinity').time, 0);

function simulate(deltas) {
  const sim = createLoungeSim(fixtureFor('explore'), 123);
  const clock = createClock((dt, tick) => sim.step(dt, { ...EMPTY_INTENT, attack: tick === 1 }));
  for (const delta of deltas) clock.advance(delta);
  assert.equal(clock.tick, 60);
  assert.deepEqual(sim.S.ev.map(e => e.type), ['tele', 'hit']);
  assert(sim.S.targetHp < 100);
  return sim.S;
}
assert.deepEqual(simulate(Array(120).fill(DT / 2)), simulate(Array(30).fill(DT * 2)));

const sim = createLoungeSim(fixtureFor('explore'), 123);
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
const car = fixtureFor('explore');
const move = (sim, x, y, ticks) => {
  for (let tick = 0; tick < ticks; tick++) sim.step(DT, { ...EMPTY_INTENT, move: { x, y } });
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

const metrics = createMetrics({
  getContext: () => ({ getExtension: () => null }),
  info: { render: {}, memory: {} }, domElement: { width: 1, height: 1 },
}, { traverseVisible() {} });
assert.equal(metrics.report('mid').fpsP95, null);
const report = metrics.report('mid', [...Array(94).fill(16.7), ...Array(6).fill(100)]);
assert.equal(report.frameMsP95, 100);
assert.equal(report.fpsP95, 10);
assert.equal(report.fpsP50, 1000 / 16.7);
console.log('Fixed-step timing, seeded combat events, target and car collision passed.');
