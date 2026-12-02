const assetRoot = new URL('../../../assets/hd2d/moonshade-forest/', import.meta.url);
export const point3 = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const pair = value => Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);
const positive = value => Number.isFinite(value) && value > 0;
const same = (a, b) => a.every((value, i) => Math.abs(value - b[i]) < 0.001);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const inside = (bounds, x, z) => x >= bounds[0] && z >= bounds[1] && x <= bounds[2] && z <= bounds[3];
const bounds = value => Array.isArray(value) && value.length === 4 && value.every(Number.isFinite) &&
  value[0] < value[2] && value[1] < value[3];
const line = value => Array.isArray(value) && value.length >= 2 &&
  value.every((point, i) => point3(point) && (!i || distance(point, value[i - 1]) > 0));
const list = (value, valid) => Array.isArray(value) && value.every(item => item && valid(item));
const id = value => typeof value === 'string' && value.length > 0;

function check(ok, field) {
  if (!ok) throw new TypeError('Invalid Moonshade Forest data: ' + field);
}

export async function loadMoonshadeData({ baseURL = assetRoot, signal, fetch: fetchFile = globalThis.fetch } = {}) {
  async function read(name) {
    const response = await fetchFile(new URL(name, baseURL), { signal });
    if (!response.ok) throw new Error(`Moonshade Forest ${name}: HTTP ${response.status}`);
    return response.json();
  }
  const [layout, heightfield] = await Promise.all([read('layout.json'), read('heightfield.json')]);
  return createMoonshadeData(layout, heightfield);
}

/** Compile the versioned asset data once. Positions remain in world metres, in GLTF [x, y, z] order. */
export function createMoonshadeData(layout, heightfield) {
  check(layout?.format === 1 && bounds(layout.boundsXZ), 'layout format/bounds');
  const grid = heightfield;
  check(pair(grid?.origin) && positive(grid.cellSize) &&
    Number.isInteger(grid.columns) && grid.columns >= 2 && Number.isInteger(grid.rows) && grid.rows >= 2 &&
    Array.isArray(grid.samples) && grid.samples.length === grid.rows &&
    grid.samples.every(row => Array.isArray(row) && row.length === grid.columns && row.every(Number.isFinite)), 'heightfield');
  const [x0, z0, x1, z1] = layout.boundsXZ;
  check(same([x0, z0, x1, z1], [...grid.origin, grid.origin[0] + (grid.columns - 1) * grid.cellSize,
    grid.origin[1] + (grid.rows - 1) * grid.cellSize]), 'heightfield coverage');

  check(list(layout.zones, zone => id(zone.id) && bounds(zone.bounds) && point3(zone.focus) &&
    Number.isFinite(zone.priority) && inside(zone.bounds, zone.focus[0], zone.focus[2])), 'zones');
  check(layout.zones.length && new Set(layout.zones.map(zone => zone.id)).size === layout.zones.length, 'zone IDs');
  check(layout.waypoints && typeof layout.waypoints === 'object' && !Array.isArray(layout.waypoints), 'waypoints');
  const waypoints = new Map(Object.entries(layout.waypoints));
  const onMap = p => point3(p) && inside(layout.boundsXZ, p[0], p[2]);
  check(waypoints.size > 0 && [...waypoints.values()].every(onMap), 'waypoint position');

  check(list(layout.routes, route => waypoints.has(route.from) && waypoints.has(route.to) && route.from !== route.to &&
    positive(route.width) && ['stone', 'dirt', 'bridge'].includes(route.surface) && line(route.centerline) &&
    route.centerline.every(onMap) && same(route.centerline[0], waypoints.get(route.from)) &&
    same(route.centerline.at(-1), waypoints.get(route.to))), 'routes');

  const adjacency = new Map([...waypoints.keys()].map(key => [key, []]));
  const edges = new Set();
  for (const route of layout.routes) {
    const edge = JSON.stringify([route.from, route.to].sort());
    check(!edges.has(edge), 'duplicate route');
    edges.add(edge);
    const forward = route.centerline;
    const length = forward.slice(1).reduce((total, point, i) => total + distance(forward[i], point), 0);
    adjacency.get(route.from).push({ ...route, length });
    adjacency.get(route.to).push({ ...route, from: route.to, to: route.from, centerline: [...forward].reverse(), length });
  }

  check(list(layout.bridges, bridge => id(bridge.asset) && positive(bridge.clearWidth) && line(bridge.deck) &&
    bridge.deck.every(onMap) && adjacency.get(bridge.from)?.some(route => route.to === bridge.to &&
      route.surface === 'bridge' && route.centerline.length === bridge.deck.length &&
      route.centerline.every((point, i) => same(point, bridge.deck[i])))), 'bridges');
  const crossings = new Set(layout.bridges.map(b => JSON.stringify([b.from, b.to].sort())));
  check(crossings.size === layout.bridges.length && crossings.size === layout.routes.filter(r => r.surface === 'bridge').length, 'bridge route coverage');
  check(list(layout.stairs, stair => id(stair.asset) && onMap(stair.lower) && onMap(stair.upper) &&
    stair.upper[1] > stair.lower[1] && distance(stair.lower, stair.upper) > 0 && positive(stair.width) &&
    Number.isInteger(stair.flights) && stair.flights > 0 && point3(stair.ascentVector) &&
    (stair.upper[0] - stair.lower[0]) * stair.ascentVector[0] +
    (stair.upper[2] - stair.lower[2]) * stair.ascentVector[2] > 0), 'stairs');
  const water = layout.watercourses;
  check(line(water?.centerline) && Array.isArray(water.halfWidths) && water.centerline.length === water.halfWidths.length &&
    water.halfWidths.every(positive), 'watercourses');
  check(list(layout.placements, prop => id(prop.asset) && onMap(prop.position) && Number.isFinite(prop.yaw) &&
    point3(prop.scale) && prop.scale.every(positive)), 'placements');
  check(list(layout.reservedEncounters, area => id(area.id) && id(area.role) && onMap(area.center) &&
    pair(area.radii) && area.radii.every(positive)), 'encounter areas');
  check(new Set(layout.reservedEncounters.map(area => area.id)).size === layout.reservedEncounters.length, 'duplicate encounter');
  check(list(layout.connections, link => waypoints.has(link.waypoint) && id(link.to)), 'connections');

  const zones = [...layout.zones].sort((a, b) => b.priority - a.priority);
  function routeBetween(from, to) {
    if (!waypoints.has(from) || !waypoints.has(to)) return null;
    const costs = new Map([[from, 0]]);
    const incoming = new Map();
    const open = new Set([from]);
    while (open.size) {
      const current = [...open].reduce((a, b) => costs.get(a) <= costs.get(b) ? a : b);
      if (current === to) {
        const legs = [];
        for (let node = to; node !== from;) {
          const leg = incoming.get(node);
          legs.unshift(leg);
          node = leg.from;
        }
        return { legs, points: [waypoints.get(from), ...legs.flatMap(leg => leg.centerline.slice(1))] };
      }
      open.delete(current);
      for (const leg of adjacency.get(current)) {
        const cost = costs.get(current) + leg.length;
        if (cost >= (costs.get(leg.to) ?? Infinity)) continue;
        costs.set(leg.to, cost);
        incoming.set(leg.to, leg);
        open.add(leg.to);
      }
    }
    return null;
  }
  const first = waypoints.keys().next().value;
  check([...waypoints.keys()].every(key => routeBetween(first, key)), 'disconnected route graph');

  return {
    layout,
    heightfield,
    zoneAt: (x, z) => zones.find(zone => inside(zone.bounds, x, z)) ?? null,
    waypoint: key => waypoints.get(key) ?? null,
    neighbors: key => [...(adjacency.get(key) ?? [])],
    routeBetween,
  };
}
