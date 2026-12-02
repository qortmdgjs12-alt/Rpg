import { safePoint } from '../navigation.js';
import { point3 } from './data.js';

const encounterKind = {
  hunt: 'normal',
  'elite-reserved': 'elite',
  'miniboss-reserved': 'miniboss',
  'boss-reserved': 'boss',
};
const seconds = value => Number.isFinite(value) && value >= 0;

function contains(area, x, z) {
  return ((x - area.center[0]) / area.radii[0]) ** 2 + ((z - area.center[2]) / area.radii[1]) ** 2 <= 1;
}

/** The host supplies roster IDs, spawn slots and respawn settings. Time is simulation seconds. */
export function createMoonshadeEncounters(data, terrain, { slots = [], startedAt = 0 } = {}) {
  if (!Array.isArray(slots) || !seconds(startedAt)) throw new TypeError('Invalid Moonshade Forest spawn schedule');
  const areas = data.layout.reservedEncounters.map(area => ({
    ...area, kind: Object.hasOwn(encounterKind, area.role) ? encounterKind[area.role] : null,
    zoneId: data.zoneAt(area.center[0], area.center[2])?.id ?? null,
  }));
  const byArea = new Map(areas.map(area => [area.id, area]));
  const records = new Map();

  for (const rule of slots) {
    if (!rule || typeof rule !== 'object') throw new TypeError('Invalid Moonshade Forest spawn slot');
    const area = byArea.get(rule.areaId);
    const { id, monsterId, respawnSeconds = null, initialDelay = 0, offsetXZ } = rule;
    if (!area?.kind || typeof id !== 'string' || !id || records.has(id) ||
        typeof monsterId !== 'string' || !monsterId || !seconds(initialDelay) ||
        !Number.isFinite(startedAt + initialDelay) || (respawnSeconds !== null && !seconds(respawnSeconds))) {
      throw new TypeError('Invalid Moonshade Forest spawn slot: ' + id);
    }
    const [cx, , cz] = area.center;
    const [rx, rz] = area.radii;
    const isFree = (x, z) => contains(area, x, z) && !terrain.inspect(x, z).blocked &&
      [...records.values()].every(({ position: [px, , pz] }) => Math.hypot(x - px, z - pz) >= terrain.radius * 2);
    let point;
    if (offsetXZ !== undefined) {
      if (!Array.isArray(offsetXZ) || offsetXZ.length !== 2 || !offsetXZ.every(Number.isFinite)) {
        throw new TypeError('Invalid Moonshade Forest spawn offset: ' + id);
      }
      const [x, z] = [cx + offsetXZ[0], cz + offsetXZ[1]];
      if (isFree(x, z)) point = { x, y: z };
    } else {
      point = safePoint({ point: { x: cx, y: cz }, isFree, bounds: [cx - rx, cz - rz, cx + rx, cz + rz],
        step: 0.25, maxRadius: Math.max(rx, rz) });
    }
    if (!point) throw new RangeError('No walkable point for Moonshade Forest spawn slot: ' + id);
    const position = terrain.inspect(point.x, point.y).position;
    records.set(id, { id, area, monsterId, position, respawnSeconds, readyAt: startedAt + initialDelay, active: null });
  }

  const canSpawn = (record, now) => record && !record.active && seconds(now) && now >= record.readyAt;
  function claim(id, now) {
    const record = records.get(id);
    if (!canSpawn(record, now)) return null;
    const active = Object.freeze({
      id, areaId: record.area.id, kind: record.area.kind, monsterId: record.monsterId,
      position: Object.freeze([...record.position]), spawnedAt: now,
    });
    record.active = active;
    return active;
  }

  function release(active) {
    const record = records.get(active?.id);
    if (!active || record?.active !== active) return false;
    record.active = null;
    return true;
  }

  function defeat(active, now) {
    const record = records.get(active?.id);
    if (!active || record?.active !== active || !seconds(now) || now < active.spawnedAt) return false;
    record.readyAt = record.respawnSeconds === null ? Infinity : now + record.respawnSeconds;
    record.active = null;
    return true;
  }

  return {
    areas,
    areasAt: (x, z) => areas.filter(area => contains(area, x, z)),
    ready: now => [...records.values()].filter(record => canSpawn(record, now)).map(record => record.id),
    claim,
    release,
    defeat,
  };
}

export function createMoonshadeInteractions(data, terrain, objectives = []) {
  const cave = data.waypoint('cave-mouth');
  const cache = data.waypoint('cave-cache');
  const chest = data.layout.placements.find(prop => prop.asset === 'ironbound_chest' &&
    data.zoneAt(prop.position[0], prop.position[2])?.id === 'cave');
  if (!cave || !cache || !chest) throw new TypeError('Missing Moonshade Forest cave interaction anchors');

  const targets = [
    { id: 'hidden-cave', point: cave, objectPosition: cave, reach: 1.45, label: '숨겨진 동굴 조사' },
    { id: 'cave-chest', point: cache, objectPosition: chest.position, reach: 1.20, label: '보물상자 열기' },
    ...objectives.map(target => ({ ...target, objective: true })),
  ];
  const initialState = saved => ({
    caveDiscovered: saved?.caveDiscovered === true || saved?.chestOpened === true,
    chestOpened: saved?.chestOpened === true,
  });

  function reachable(target, actor) {
    if (!point3(actor)) return false;
    const [x, , z] = target.point, dx = x - actor[0], dz = z - actor[2];
    const from = terrain.inspect(actor[0], actor[2]);
    return Math.hypot(dx, dz) <= target.reach && !from.blocked &&
      Math.abs(from.position[1] - actor[1]) <= 0.45 &&
      !terrain.move(actor, dx, dz, { slide: false }).blocked;
  }

  function interact(id, actor, saved) {
    const state = initialState(saved);
    const target = targets.find(item => item.id === id);
    if (!target || !reachable(target, actor)) return { status: 'unreachable', state };
    if (target.objective) return { status: 'objective', state };
    if (id === 'hidden-cave') {
      if (state.caveDiscovered) return { status: 'already-used', state };
      return { status: 'discovered', state: { ...state, caveDiscovered: true },
        event: { id: 'moonshade-forest:hidden-cave', type: 'cave-discovered' } };
    }
    if (state.chestOpened) return { status: 'already-used', state };
    if (!state.caveDiscovered) return { status: 'hidden', state };
    return { status: 'opened', state: { ...state, chestOpened: true },
      event: { id: 'moonshade-forest:cave-chest', type: 'chest-opened' } };
  }

  return { targets, initialState, interact };
}
