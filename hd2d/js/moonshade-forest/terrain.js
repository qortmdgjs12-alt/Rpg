import { point3 } from './data.js';
import { findRoute } from '../navigation.js';

const between = (a, b, t) => a + (b - a) * t;
const clamp01 = value => Math.max(0, Math.min(1, value));
const box = (x, z, width, depth, top, bottom = -0.18) => ({ x, z, width, depth, bottom, top });
const trunk = radius => [box(0, 0, 2 * radius, 2 * radius, 2.4)];
// Local ground footprints from the kit. Canopies and arch openings stay clear.
const footprints = {
  oak_canopy: trunk(0.64), silver_birch: trunk(0.38), moon_cedar: trunk(0.49),
  stream_willow: trunk(0.55), ridge_pine: trunk(0.49), ancient_heartwood: trunk(1.60),
  mossy_boulders: [box(-0.12, 0, 1.9, 1.06, 0.8)],
  cliff_strata: [box(-0.08, 0.12, 4.95, 1.55, 2.72)],
  fallen_log: [box(0, 0.14, 3.90, 0.95, 0.9)],
  timber_fence: [box(0, 0, 3.24, 0.21, 1.08)],
  old_waypost: [box(-0.28, 0, 0.32, 0.32, 2.2)],
  ruined_column: [box(0, 0, 1.27, 1.19, 2.2)],
  lunar_altar: [box(0, 0, 3.19, 2.28, 1.55)],
  ironbound_chest: [box(0, 0, 1.29, 0.82, 0.81)],
  vine_cave_entry: [-1, 1].map(side => box(side * 2.35, -0.12, 1.92, 2.24, 2.9)),
  temple_threshold: [-1, 1].map(side => box(side * 2.06, 0, 1.30, 1.55, 4.1)),
};

function makeSegments(points) {
  return points.slice(1).map((b, i) => {
    const a = points[i], dx = b[0] - a[0], dz = b[2] - a[2];
    return { a, b, dx, dz, lengthSquared: dx * dx + dz * dz, i };
  });
}

function project(segment, x, z, clamp) {
  const { a, dx, dz, lengthSquared } = segment;
  const t = ((x - a[0]) * dx + (z - a[2]) * dz) / lengthSquared;
  if (!clamp && (t < -1e-8 || t > 1 + 1e-8)) return null;
  const u = clamp01(t);
  return { u, distance: Math.hypot(x - a[0] - dx * u, z - a[2] - dz * u), segment };
}

function nearest(segments, x, z, clamp = false) {
  let best = null;
  for (const segment of segments) {
    const hit = project(segment, x, z, clamp);
    if (hit && (!best || hit.distance < best.distance)) best = hit;
  }
  return best;
}

export function sampleMoonshadeStream(centerline) {
  // Match the terrain baker's six Catmull–Rom samples per source segment.
  const points = centerline.slice(1).flatMap((c, i) => {
    const a = centerline[Math.max(0, i - 1)], b = centerline[i], d = centerline[Math.min(i + 2, centerline.length - 1)];
    return Array.from({ length: 6 }, (_, j) => {
      const t = j / 6;
      return b.map((v, axis) => 0.5 * (2 * v + (c[axis] - a[axis]) * t +
        (2 * a[axis] - 5 * v + 4 * c[axis] - d[axis]) * t ** 2 +
        (-a[axis] + 3 * v - 3 * c[axis] + d[axis]) * t ** 3));
    });
  });
  points.push(centerline.at(-1));
  return points;
}

function streamSegments({ centerline, halfWidths }) {
  const source = makeSegments(centerline);
  const points = sampleMoonshadeStream(centerline);
  const widths = points.map(([x, , z]) => {
    const { segment, u } = nearest(source, x, z, true);
    return 1.16 * between(halfWidths[segment.i], halfWidths[segment.i + 1], u);
  });
  return makeSegments(points).map((segment, i) => ({
    ...segment, w0: widths[i], w1: widths[i + 1],
    minX: Math.min(segment.a[0], segment.b[0]) - Math.max(widths[i], widths[i + 1]),
    maxX: Math.max(segment.a[0], segment.b[0]) + Math.max(widths[i], widths[i + 1]),
    minZ: Math.min(segment.a[2], segment.b[2]) - Math.max(widths[i], widths[i + 1]),
    maxZ: Math.max(segment.a[2], segment.b[2]) + Math.max(widths[i], widths[i + 1]),
  }));
}

function makeCollisionIndex(placements) {
  const size = 4, cells = new Map();
  const key = (x, z) => x + ',' + z;
  for (const prop of placements) {
    const [px, py, pz] = prop.position, [sx, sy, sz] = prop.scale;
    const sin = Math.sin(prop.yaw), cos = Math.cos(prop.yaw);
    const shapes = Object.hasOwn(footprints, prop.asset) ? footprints[prop.asset] : [];
    for (const shape of shapes) {
      const x = px + cos * shape.x * sx + sin * shape.z * sz;
      const z = pz - sin * shape.x * sx + cos * shape.z * sz;
      const hw = shape.width * sx / 2, hd = shape.depth * sz / 2;
      const bx = Math.abs(cos) * hw + Math.abs(sin) * hd;
      const bz = Math.abs(sin) * hw + Math.abs(cos) * hd;
      const collider = { asset: prop.asset, x, z, cos, sin, hw, hd, bottom: py + shape.bottom * sy, top: py + shape.top * sy };
      for (let i = Math.floor((x - bx) / size); i <= Math.floor((x + bx) / size); i++) {
        for (let j = Math.floor((z - bz) / size); j <= Math.floor((z + bz) / size); j++) {
          const cell = key(i, j);
          if (!cells.has(cell)) cells.set(cell, []);
          cells.get(cell).push(collider);
        }
      }
    }
  }
  return (x, y, z, radius, height) => {
    for (let i = Math.floor((x - radius) / size); i <= Math.floor((x + radius) / size); i++) {
      for (let j = Math.floor((z - radius) / size); j <= Math.floor((z + radius) / size); j++) {
        for (const c of cells.get(key(i, j)) ?? []) {
          if (y + height <= c.bottom || y >= c.top) continue;
          const dx = x - c.x, dz = z - c.z;
          const gapX = Math.max(0, Math.abs(c.cos * dx - c.sin * dz) - c.hw);
          const gapZ = Math.max(0, Math.abs(c.sin * dx + c.cos * dz) - c.hd);
          if (gapX ** 2 + gapZ ** 2 <= radius ** 2) return c.asset;
        }
      }
    }
    return null;
  };
}

export function createMoonshadeTerrain(data, { radius = 0.22, actorHeight = 1.65, maxGrade = 1.0 } = {}) {
  if (![radius, actorHeight, maxGrade].every(value => Number.isFinite(value) && value > 0)) {
    throw new RangeError('Invalid Moonshade Forest actor footprint');
  }
  const { layout, heightfield: grid } = data;
  const [x0, z0, x1, z1] = layout.boundsXZ;
  const bridges = layout.bridges.map(bridge => ({ width: bridge.clearWidth, segments: makeSegments(bridge.deck) }));
  const stairs = layout.stairs.map(stair => ({ width: stair.width, segments: makeSegments([stair.lower, stair.upper]) }));
  const stream = streamSegments(layout.watercourses);
  const collisionAt = makeCollisionIndex(layout.placements);
  const stride = Math.min(0.10, grid.cellSize / 3, radius / 2);

  function heightAt(x, z) {
    if (![x, z].every(Number.isFinite) || x < x0 || z < z0 || x > x1 || z > z1) return null;
    const gx = clamp01((x - grid.origin[0]) / ((grid.columns - 1) * grid.cellSize)) * (grid.columns - 1);
    const gz = clamp01((z - grid.origin[1]) / ((grid.rows - 1) * grid.cellSize)) * (grid.rows - 1);
    const i = Math.min(grid.columns - 2, Math.floor(gx)), j = Math.min(grid.rows - 2, Math.floor(gz));
    const [a, b] = [grid.samples[j], grid.samples[j + 1]];
    return between(between(a[i], a[i + 1], gx - i), between(b[i], b[i + 1], gx - i), gz - j);
  }

  function inspect(x, z) {
    if (x - radius < x0 || z - radius < z0 || x + radius > x1 || z + radius > z1 || ![x, z].every(Number.isFinite)) {
      return { blocked: 'boundary' };
    }
    let surface = 'ground', y = heightAt(x, z);
    for (const bridge of bridges) {
      const hit = nearest(bridge.segments, x, z);
      if (!hit || hit.distance >= bridge.width / 2 + radius) continue;
      if (hit.distance > bridge.width / 2 - radius) return { blocked: 'bridge-rail' };
      y = between(hit.segment.a[1], hit.segment.b[1], hit.u);
      surface = 'bridge';
      break;
    }
    if (surface !== 'bridge') {
      for (const segment of stream) {
        if (x + radius < segment.minX || x - radius > segment.maxX ||
            z + radius < segment.minZ || z - radius > segment.maxZ) continue;
        const hit = project(segment, x, z, true);
        if (hit.distance < between(segment.w0, segment.w1, hit.u) + radius) return { blocked: 'water' };
      }
      for (const stair of stairs) {
        const hit = nearest(stair.segments, x, z);
        if (!hit || hit.distance > stair.width / 2 - radius) continue;
        y = between(hit.segment.a[1], hit.segment.b[1], hit.u);
        surface = 'stairs';
        break;
      }
    }
    const obstacle = collisionAt(x, y, z, radius, actorHeight);
    return obstacle ? { blocked: 'prop', asset: obstacle } : { position: [x, y, z], surface };
  }

  function move(start, dx, dz, { slide = true, permits } = {}) {
    if (!point3(start) || ![dx, dz].every(Number.isFinite)) return { position: start, blocked: 'invalid' };
    let current = inspect(start[0], start[2]);
    if (current.blocked) return { position: start, ...current };
    const count = Math.max(1, Math.ceil(Math.hypot(dx, dz) / stride));
    // Per-update bound, independent of the caller's frame rate.
    if (count > 1024) return { ...current, blocked: 'step-budget' };
    const sx = dx / count, sz = dz / count;
    let blocked = null;
    function attempt(x, z) {
      const [px, py, pz] = current.position;
      if (permits && !permits(px + x, pz + z)) return 'territory';
      const next = inspect(px + x, pz + z);
      if (next.blocked) return next.blocked;
      const onBuiltSurface = current.surface !== 'ground' || next.surface !== 'ground';
      const tolerance = current.surface !== next.surface ? 0.11 : 0.004;
      const grade = onBuiltSurface ? Math.max(maxGrade, 1.0) : maxGrade;
      if (Math.abs(next.position[1] - py) > grade * Math.hypot(x, z) + tolerance) return 'grade';
      current = next;
      return null;
    }
    for (let i = 0; i < count; i++) {
      const reason = attempt(sx, sz);
      if (!reason) continue;
      blocked = reason;
      if (!slide) break;
      if (sx && sz) {
        attempt(sx, 0);
        attempt(0, sz);
      }
    }
    return { ...current, blocked };
  }

  function planRoute(from, to) {
    const route = data.routeBetween(from, to);
    const points = route?.points;
    if (!points) return null;
    const start = inspect(points[0][0], points[0][2]);
    if (start.blocked) return null;
    const positions = [start.position];
    for (const [x, , z] of points.slice(1)) {
      const previous = positions.at(-1);
      const direct = move(previous, x - previous[0], z - previous[2], { slide: false });
      if (!direct.blocked) {
        positions.push(direct.position);
        continue;
      }
      // Search a local detour in the existing navigator's 2D grid units.
      const units = 20, margin = 3.5;
      const [a, , b] = previous;
      const searchBounds = [Math.max(x0, Math.min(a, x) - margin), Math.max(z0, Math.min(b, z) - margin),
        Math.min(x1, Math.max(a, x) + margin), Math.min(z1, Math.max(b, z) + margin)].map(value => value * units);
      const detour = findRoute({ bounds: searchBounds, start: { x: a * units, y: b * units },
        goal: { x: x * units, y: z * units }, step: 5,
        isFree: (u, v) => !inspect(u / units, v / units).blocked });
      if (!detour.ok) return null;
      for (const p of detour.points.slice(1)) {
        const at = positions.at(-1);
        const step = move(at, p.x / units - at[0], p.y / units - at[2], { slide: false });
        if (step.blocked) return null;
        positions.push(step.position);
      }
    }
    return { legs: route.legs, points: positions };
  }

  return { radius, heightAt, inspect, move, planRoute };
}
