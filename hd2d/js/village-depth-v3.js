// Round 3: fixed world-space foliage frames, never attached to the camera.
// Keep all trunks beyond the south playable wall; leave the gate approach open.
export const VILLAGE_FOREGROUND_TREES = Object.freeze([
  Object.freeze({ x: -8.2, z: 15.4, scale: 1.35 }),
  Object.freeze({ x: -4.8, z: 14.9, scale: 1.14 }),
  Object.freeze({ x: 5.6, z: 15.2, scale: 1.28 }),
  Object.freeze({ x: 10.8, z: 16.7, scale: 1.50 }),
]);

// Fill only the already occupied stone flowerbed footprints, not walkable paths.
export const VILLAGE_FOREGROUND_BEDS = Object.freeze([
  Object.freeze({ x: -3.85, z: 4.35, scale: 0.42, yaw: -0.52 }),
  Object.freeze({ x: 3.25, z: 5.35, scale: 0.34, yaw: 0.18 }),
]);
