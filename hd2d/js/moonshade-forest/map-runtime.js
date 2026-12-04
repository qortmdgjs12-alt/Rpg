import { MOONWOOD, toL, toW } from '../maps.js';
import { makeBridgeSpline, makeZone } from '../dynamic-camera.js';
import { createMoonshadeEncounters, createMoonshadeInteractions } from './gameplay.js';
import { createMoonshadeTerrain } from './terrain.js';
import { FOREST_NPCS, FOREST_PACKS, FOREST_TARGETS } from './content.js';

export const CREEK_WINDOW = [-31, -16, 9, 25];
export const insideCreek = ([x, , z]) => x >= CREEK_WINDOW[0] && x <= CREEK_WINDOW[2] &&
  z >= CREEK_WINDOW[1] && z <= CREEK_WINDOW[3];

export const SMALL_PLANTS = new Set(['meadow_grass', 'wildflowers', 'fern_cluster', 'bramble_shrub']);
const treeTypes = new Set(['oak_canopy', 'silver_birch', 'moon_cedar', 'stream_willow', 'ridge_pine']);
const shelters = Object.values(FOREST_NPCS);
const segmentDistance = (x, z, [ax, , az], [bx, , bz]) => {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
};
const inEllipse = (x, z, [cx, cz], [rx, rz], scale = 1) =>
  ((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2 <= scale ** 2;
const inShelter = (x, z) => shelters.some(({ position: [nx, nz], safeRadius }) =>
  (x - nx) ** 2 + (z - nz) ** 2 < safeRadius ** 2);

function thinCanopy(layout, routes, placements) {
  const sightlines = [
    ...routes,
    ...layout.viewpoints.map(({ at, lookAt }) => ({ start: at, end: lookAt, half: 2.1 })),
    { start: [19, 0, 21.5], end: layout.waypoints['cave-mouth'], half: 2.4 },
    { start: layout.waypoints['arena-center'], end: [-11.13, 0, -20.32], half: 2.5 },
  ];
  return placements.filter(({ asset, position, scale }) => {
    if (!treeTypes.has(asset)) return true;
    const [x, , z] = position;
    // v2 crowns (used across the whole map since v3) are wider than the v1 ones; keep paths and combat clearings readable.
    const canopy = ({ oak_canopy: 3.1, stream_willow: 3.0, ridge_pine: 2.5, moon_cedar: 2.3, silver_birch: 2.0 })[asset] * Math.max(scale[0], scale[2]);
    if (inShelter(x, z) || FOREST_PACKS.some(pack => pack.clearRadius &&
        inEllipse(x, z - .9, pack.center, pack.clearRadius.map(r => r + canopy * .6)))) return false;
    // The fixed camera looks north. Thin the south side of routes more deeply to clear foreground crowns.
    return sightlines.every(({ start, end, half }) =>
      segmentDistance(x, z, start, end) >= half + canopy &&
      segmentDistance(x, z - 2.8, start, end) >= half + canopy);
  });
}

export function createMoonshadeMap(data, extra) {
  const original = createMoonshadeTerrain(data);
  const routes = data.layout.routes.flatMap(route => {
    const plan = original.planRoute(route.from, route.to);
    return [route.centerline, ...(plan ? [plan.points] : [])].flatMap(points =>
      points.slice(1).map((end, i) => ({ start: points[i], end, half: route.width / 2 })));
  });
  const placements = extra.placements.filter(({ asset, position, scale }) => {
    const [x, , z] = position;
    if (!insideCreek(position) || original.inspect(x, z).blocked) return false;
    const clearance = (SMALL_PLANTS.has(asset) ? 0.32 : treeTypes.has(asset) ? 1.1 : 2.3) * Math.max(scale[0], scale[2]);
    return routes.every(({ start, end, half }) => segmentDistance(x, z, start, end) >= half + clearance);
  });
  const vegetation = thinCanopy(data.layout, routes, [...data.layout.placements, ...placements]);
  const questPlants = FOREST_TARGETS.filter(target => target.asset).map(({ asset, position: [x, z] }) =>
    ({ asset, position: [x, original.heightAt(x, z), z], yaw: 0, scale: [1, 1, 1] }));
  const layout = { ...data.layout, placements: [...vegetation, ...questPlants] };
  const terrain = createMoonshadeTerrain({ ...data, layout });
  const targets = FOREST_TARGETS.map(target => {
    const point = terrain.inspect(...target.position).position;
    if (!point) throw new RangeError('Blocked Moonshade quest target: ' + target.id);
    return { ...target, point, reach: 1.45 };
  });
  const interaction = createMoonshadeInteractions(data, terrain, targets);
  const npcs = Object.entries(FOREST_NPCS).map(([id, npc]) => {
    const point = terrain.inspect(...npc.position).position;
    if (!point) throw new RangeError('Blocked Moonshade NPC: ' + id);
    return { ...logicalPoint(point), id, kind: id, name: npc.name, spriteId: npc.spriteId,
      talk: true, reach: 43, face: 1, solid: false };
  });
  const [x0, z0, x1, z1] = layout.boundsXZ;
  const [entryX, , entryZ] = data.waypoint('town-link');
  const [gx, gy] = toL(entryX - 1.5, entryZ + 0.65);
  const [ex, ey] = toL(entryX + 1.5, z1);
  const [lx, lz] = toL(x0, z0), [rx, rz] = toL(x1, z1);
  const start = toL(entryX, entryZ);
  const areas = new Map(layout.reservedEncounters.map(area => [area.id, area]));
  const narrow = [
    ...layout.bridges.map(({ deck, clearWidth }) => ({ start: deck[0], end: deck.at(-1), half: clearWidth / 2 + .55 })),
    ...layout.stairs.map(({ lower, upper, width }) => ({ start: lower, end: upper, half: width / 2 + .55 })),
  ];
  const bySlot = new Map();
  const slots = FOREST_PACKS.flatMap(pack => {
    if (pack.center) {
      const [x, z] = pack.center;
      areas.set(pack.id, { id: pack.id, role: 'hunt', center: [x, terrain.heightAt(x, z), z], radii: pack.radii });
    }
    const area = areas.get(pack.id), [x, , z] = area.center, center = [x, z];
    const permits = (px, pz) => inEllipse(px, pz, center, area.radii, pack.leash) && !inShelter(px, pz) &&
      narrow.every(({ start, end, half }) => segmentDistance(px, pz, start, end) > half);
    return pack.members.map(([kind, lv, dx, dz], i) => {
      const id = pack.id + '-' + i;
      if (!permits(x + dx, z + dz)) throw new RangeError('Spawn in a protected Moonshade area: ' + id);
      bySlot.set(id, { kind, lv, permits, movement: { permits }, elite: area.role === 'elite-reserved' });
      return { id, areaId: pack.id, monsterId: kind, offsetXZ: [dx, dz], respawnSeconds: pack.respawn + i * 1.5 };
    });
  });
  const encounterData = { ...data, layout: { ...layout, reservedEncounters: [...areas.values()] } };
  const specials = {
    creek: { zoomMul: 1.05, focusBias: [-11.8, 7.23, 0.08], lookOffset: [0, 0.08, -0.35], lead: [0.38, 0.28] },
    heartwood: { zoomMul: 1.07, focusBias: [-6.1, -8.72, 0.08], lookOffset: [0, 0.22, -0.45], lead: [0.38, 0.28] },
  };

  const map = {
    ...MOONWOOD, bounds: [lx, lz, rx, rz], boundsM: layout.boundsXZ, colliders: [], spawns: [], npcs,
    start, respawn: start, exits: [{ x: gx, y: gy, w: ex - gx, h: ey - gy, to: 'town',
      at: MOONWOOD.exits[0].at, dir: 'u', label: '달빛 마을로' }],
    heightAt: (x, z) => terrain.inspect(x, z).position?.[1] ?? terrain.heightAt(x, z) ?? 0,
    cam: { ...MOONWOOD.cam, profile: 'hunting', fov: 32, pitch: 40, wide: 14.8, width: 7.2, portMaxH: 24,
      lookY: 0.16, lookZ: -0.35, portLookY: 0.12, portLookZ: 0.25,
      area: [x0 - 3, x1 + 3], areaZ: [z0 - 6, z1 + 10],
      dofNearBand: 4.5, dofNearRamp: 7.2, dofFarBand: 11.5, dofFarRamp: 22.0, dofNearBlur: 0.44, dofFarBlur: 0.22, dofBlur: 0.20 },
    camProfile: {
      defaultLead: [0.38, 0.28],
      zones: layout.zones.map(zone => makeZone({ id: zone.id, bounds: zone.bounds, priority: zone.priority,
        lead: [0.38, 0.28], ...specials[zone.id] })),
      splines: layout.bridges.map(({ from, deck }) => makeBridgeSpline({ id: from,
        start: [deck[0][0], deck[0][2]], end: [deck.at(-1)[0], deck.at(-1)[2]], zoomPeak: 1.05, lookOffset: [0, -0.04, 0.25] })),
    },
    interacts: interaction.targets.map(({ id, point, reach, label, objective }) => {
      const [x, y] = toL(point[0], point[2]);
      return { id, x, y, r: reach * 30, kind: 'forest', objective, label };
    }),
    forest: { terrain, interaction, routes: layout.routes, water: layout.watercourses,
      createEncounters: now => createMoonshadeEncounters(encounterData, terrain, { slots, startedAt: now }),
      spawn: claim => ({ ...bySlot.get(claim.id), ...logicalPoint(claim.position) }) },
  };
  // Validate the runtime spawn sites before the app changes maps.
  map.forest.createEncounters(0);
  const extras = new Set(placements);
  return { map, layout, extraPlacements: new Set(layout.placements.filter(prop => extras.has(prop))) };
}

function logicalPoint([x, , z]) {
  const [lx, ly] = toL(x, z);
  return { x: lx, y: ly };
}

export function forestPosition(map, x, y) {
  const [wx, wz] = toW(x, y);
  return [wx, map.heightAt(wx, wz), wz];
}
