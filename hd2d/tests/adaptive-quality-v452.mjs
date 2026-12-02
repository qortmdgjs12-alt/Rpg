import assert from 'node:assert/strict';
import { AdaptiveQuality } from '../js/adaptive-quality.js';

const quality = new AdaptiveQuality();
const good = { frames: 120, avgFps: 59.9, p95Ms: 17.5, low1Fps: 54 };
const spikes = { ...good, p95Ms: 25 };
const lowTail = { ...good, low1Fps: 34 };
function sample(stats, first, last, expected, target = 60) {
  for (let t = first; t <= last; t += 500) assert.equal(quality.sample(stats, t, target), expected, String(t));
}
sample(spikes, 500, 7000, 1);
assert.equal(quality.sample(spikes, 7500, 60), .9);
sample(lowTail, 8000, 14500, .9);
assert.equal(quality.sample(lowTail, 15000, 60), .8);
sample(good, 15500, 31000, .8);
assert.equal(quality.sample(good, 31500, 60), .85);
quality.scale = 1;
quality.reset(32000);
sample({ ...spikes, frames: 10 }, 32500, 46500, 1);
sample({ ...spikes, low1Fps: 25, avgFps: 30 }, 47000, 55000, 1, 30);
console.log('v4.5.2 automatic quality p95/low1, hysteresis, warmup and 30/60 FPS targets passed');
