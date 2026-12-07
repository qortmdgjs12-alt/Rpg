import assert from 'node:assert/strict';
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
for (let i = 0; i < 120; i++) sim.step(DT, { ...EMPTY_INTENT, move: { x: 1, y: 0 } });
assert(sim.S.player.x > 0 && sim.S.player.x <= TARGET.x - 0.64);
for (let i = 0; i < 120; i++) sim.step(DT, { ...EMPTY_INTENT, move: { x: 0, y: -1 } });
assert(sim.S.player.z <= -sim.bounds.z + 0.06 && sim.S.player.z >= -sim.bounds.z);
for (let i = 0; i < 300; i++) sim.step(DT, { ...EMPTY_INTENT, move: { x: 1, y: 0 } });
assert(sim.S.player.x >= sim.bounds.x - 0.06 && sim.S.player.x <= sim.bounds.x);
sim.step(DT, { ...EMPTY_INTENT, dodge: true });
assert.deepEqual(sim.S.ev.at(-1), { type: 'dash', skill: false });
assert(sim.S.player.x <= sim.bounds.x);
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
