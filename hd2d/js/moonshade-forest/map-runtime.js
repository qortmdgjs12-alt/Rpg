import { MOONWOOD, toL, toW } from '../maps.js';
import { makeBridgeSpline, makeZone } from '../dynamic-camera.js';
import { createMoonshadeEncounters, createMoonshadeInteractions } from './gameplay.js';
import { createMoonshadeTerrain } from './terrain.js';

export const CREEK_WINDOW = [-31, -16, 9, 25];
export const insideCreek = ([x, , z]) => x >= CREEK_WINDOW[0] && x <= CREEK_WINDOW[2] &&
  z >= CREEK_WINDOW[1] && z <= CREEK_WINDOW[3];

export const SMALL_PLANTS = new Set(['meadow_grass', 'wildflowers', 'fern_cluster', 'bramble_shrub']);
const treeTypes = new Set(['oak_canopy', 'silver_birch', 'moon_cedar', 'stream_willow', 'ridge_pine']);
const segmentDistance = ([x, , z], [ax, , az], [bx, , bz]) => {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
};

export function createMoonshadeMap(data, extra) {
  const original = createMoonshadeTerrain(data);
  const routes = data.layout.routes.flatMap(route => {
    const plan = original.planRoute(route.from, route.to);
    return [route.centerline, ...(plan ? [plan.points] : [])].flatMap(points =>
      points.slice(1).map((end, i) => ({ start: points[i], end, half: route.width / 2 })));
  });
  const placements = extra.placements.filter(({ asset, position, scale }) => {
    if (!insideCreek(position) || original.inspect(position[0], position[2]).blocked) return false;
    const clearance = (SMALL_PLANTS.has(asset) ? 0.32 : treeTypes.has(asset) ? 1.1 : 2.3) * Math.max(scale[0], scale[2]);
    return routes.every(({ start, end, half }) => segmentDistance(position, start, end) >= half + clearance);
  });
  const layout = { ...data.layout, placements: [...data.layout.placements, ...placements] };
  const terrain = createMoonshadeTerrain({ ...data, layout });
  const interaction = createMoonshadeInteractions(data, terrain);
  const [x0, z0, x1, z1] = layout.boundsXZ;
  const [entryX, , entryZ] = data.waypoint('town-link');
  const [gx, gy] = toL(entryX - 1.5, entryZ + 0.65);
  const [ex, ey] = toL(entryX + 1.5, z1);
  const [lx, lz] = toL(x0, z0), [rx, rz] = toL(x1, z1);
  const start = toL(entryX, entryZ);
  const encounterData = { ...data, layout: { ...layout, reservedEncounters: [
    ...layout.reservedEncounters,
    { id: 'creek-approach', role: 'hunt', center: [-7, terrain.heightAt(-7, 12), 12], radii: [4, 2.3] },
  ] } };
  const monsterSpawns = MOONWOOD.spawns;
  const offsets = [[-1.5, 0.8], [1.6, -0.9], [-2.45, 0.55], [1.75, -0.35], [1.2, 1.8]];
  const slots = monsterSpawns.map((spawn, i) => ({
    id: 'moonwood-' + i, areaId: i < 2 ? 'creek-approach' : 'grove-hunt',
    monsterId: spawn.kind, respawnSeconds: 12, offsetXZ: offsets[i],
  }));
  const bySlot = new Map(slots.map((slot, i) => [slot.id, monsterSpawns[i]]));
  const specials = {
    creek: { zoomMul: 1.10, focusBias: [-11.8, 7.23, 0.12], lookOffset: [0, 0.12, -0.7] },
    heartwood: { zoomMul: 1.13, focusBias: [-6.1, -8.72, 0.12], lookOffset: [0, 0.55, -1.0] },
  };

  const map = {
    ...MOONWOOD, bounds: [lx, lz, rx, rz], boundsM: layout.boundsXZ, colliders: [], spawns: [],
    start, respawn: start, exits: [{ x: gx, y: gy, w: ex - gx, h: ey - gy, to: 'town',
      at: MOONWOOD.exits[0].at, dir: 'u', label: '달빛 마을로' }],
    heightAt: (x, z) => terrain.inspect(x, z).position?.[1] ?? terrain.heightAt(x, z) ?? 0,
    cam: { ...MOONWOOD.cam, wide: 16.1, width: 7.9, portMaxH: 25, lookZ: -0.8, portLookZ: -0.2,
      area: [x0 - 3, x1 + 3], areaZ: [z0 - 6, z1 + 10], dofNearBand: 3.2, dofNearRamp: 5.1, dofFarBand: 8.5 },
    camProfile: {
      zones: layout.zones.map(zone => makeZone({ id: zone.id, bounds: zone.bounds, priority: zone.priority,
        ...specials[zone.id] })),
      splines: layout.bridges.map(({ from, deck }) => makeBridgeSpline({ id: from,
        start: [deck[0][0], deck[0][2]], end: [deck.at(-1)[0], deck.at(-1)[2]], zoomPeak: 1.08 })),
    },
    interacts: interaction.targets.map(({ id, point, reach }) => {
      const [x, y] = toL(point[0], point[2]);
      return { id, x, y, r: reach * 30, kind: 'forest', label: id === 'hidden-cave' ? '숨겨진 동굴 조사' : '보물상자 열기' };
    }),
    forest: { terrain, interaction, routes: layout.routes, water: layout.watercourses,
      createEncounters: now => createMoonshadeEncounters(encounterData, terrain, { slots, startedAt: now }),
      spawn: claim => ({ ...bySlot.get(claim.id), ...logicalPoint(claim.position) }) },
  };
  // Validate the runtime spawn sites before the app changes maps.
  map.forest.createEncounters(0);
  return { map, layout, extraPlacements: new Set(placements) };
}

function logicalPoint([x, , z]) {
  const [lx, ly] = toL(x, z);
  return { x: lx, y: ly };
}

export function forestPosition(map, x, y) {
  const [wx, wz] = toW(x, y);
  return [wx, map.heightAt(wx, wz), wz];
}
