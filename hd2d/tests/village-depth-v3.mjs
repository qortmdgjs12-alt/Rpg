import assert from 'node:assert/strict';
import { VILLAGE_FOREGROUND_TREES, VILLAGE_FOREGROUND_BEDS } from '../js/village-depth-v3.js';
import { VILLAGE_BOUNDS } from '../js/village-layout.js';
import { TOWN_GARDENS } from '../js/maps.js';
assert.equal(VILLAGE_FOREGROUND_TREES.length, 4);
for (const t of VILLAGE_FOREGROUND_TREES) {
  assert.ok(t.z > VILLAGE_BOUNDS[3] + 1.5, 'trunk outside south playable boundary');
  assert.ok(Math.abs(t.x) > 2.2 + t.scale, 'south gate corridor stays clear');
}
for (const p of VILLAGE_FOREGROUND_BEDS) {
  assert.ok(TOWN_GARDENS.some(b => b.x === p.x && b.z === p.z && b.ry === p.yaw),
    'foliage anchored within an existing flowerbed collider');
}
console.log('village-depth-v3: passed');
