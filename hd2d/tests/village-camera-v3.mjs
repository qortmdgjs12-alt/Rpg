import assert from 'node:assert/strict';
import { villageExploreFrame } from '../js/village-camera-v3.js';
const town = { profileId: 'town', manualPitch: false };
const plaza = { pitchOffset: 0, fovOffset: 0, zoomMul: 1.06, focusWeight: .12, lookY: -.10 };
const forge = { pitchOffset: -15, fovOffset: 4, zoomMul: 1.12, focusWeight: .08, lookY: 1.9 };
const a = villageExploreFrame(town, plaza, 1.7, true);
const b = villageExploreFrame(town, forge, 1.7, true);
assert.equal(a.pitch, 27);
assert.equal(b.pitch, 21);
assert.ok(a.zoom < 1.7 * 1.06 * .70);
assert.ok(b.zoom < 1.7 * 1.12 * .70);
assert.ok(Math.abs(a.zoom - b.zoom) < .05);
assert.ok(a.focusWeight < plaza.focusWeight);
assert.ok(b.lookY <= .55);
assert.ok(villageExploreFrame(town, plaza, 1.7, false).zoom > a.zoom);
assert.ok(villageExploreFrame(town, plaza, 2, true).zoom > a.zoom);
for (const profileId of ['interior', 'hunting', 'boss']) {
  assert.equal(villageExploreFrame({ profileId }, plaza, 1.7, true), null);
}
assert.equal(villageExploreFrame({ ...town, manualPitch: true }, plaza, 1.7, true), null);
assert.equal(villageExploreFrame(town, { ...plaza, cinematic: true }, 1.7, true), null);
console.log('village-camera-v3: passed');
