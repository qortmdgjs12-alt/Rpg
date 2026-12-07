// Synthetic lounge GLB generator for review-tool self tests (NOT an asset; derived purely from lounge-spec.json).
import { writeGlb } from './glb.mjs';

function box(name, min, max, { pivot = null, uv1 = false, material = 'mat_' + name.split('_')[0], extras = { final: false } } = {}) {
  const [x0, y0, z0] = min, [x1, y1, z1] = max;
  const off = pivot || [0, 0, 0];
  const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const positions = v.flatMap(p => [p[0] - off[0], p[1] - off[1], p[2] - off[2]]);
  // outward CCW quads: -Z, +Z, -X, +X, -Y, +Y
  const q = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 4, 7, 3], [1, 2, 6, 5], [0, 1, 5, 4], [3, 7, 6, 2]];
  const indices = q.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]);
  return { name, positions, indices, translation: pivot ? [...pivot] : undefined, uv1, material, extras };
}
function plane(name, x0, x1, z0, z1, y, up, opts = {}) {
  const positions = [x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1];
  const indices = up ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
  return { name, positions, indices, material: 'mat_' + name, extras: { final: false }, ...opts };
}

export function buildFixture(spec, mutate = null) {
  const L = spec.interior.length / 2, W = spec.interior.width / 2;
  const objs = [];
  const sh = spec.shell;
  objs.push(plane('floor', -L, L, -W, W, 0, true));
  for (const k of ['wall_far', 'wall_end_W', 'wall_end_E', 'nearwall_low', 'nearwall_upper', 'door_W', 'door_E']) objs.push(box(k, sh[k].min, sh[k].max));
  objs.push(plane('ceiling', -L, L, -W, W, sh.ceiling.max[1], false));
  for (const b of spec.windows.bays) {
    const y0 = spec.windows.sill, y1 = y0 + spec.windows.height;
    objs.push(box(`window_frame_${spec.windows.bays.indexOf(b) + 1}`, [b - 0.65, y0, -2.52], [b + 0.65, y1, -2.45]));
    objs.push(box(`window_glass_${spec.windows.bays.indexOf(b) + 1}`, [b - 0.6, y0 + 0.05, -2.5], [b + 0.6, y1 - 0.05, -2.48]));
  }
  for (const p of spec.props) {
    const h = (p.h[0] + p.h[1]) / 2;
    const min = [p.x - p.sx / 2, p.base, p.z - p.sz / 2], max = [p.x + p.sx / 2, p.base + h, p.z + p.sz / 2];
    // alternate pivot placement to prove world-space handling of node translations
    objs.push(box(p.id, min, max, { pivot: [p.x, p.base, p.z] }));
  }
  for (const w of spec.wallAttachments) {
    const sx = w.sx ?? w.d ?? 1.2, sy = w.sy ?? w.d ?? 1.2, sz = w.sz ?? 0.06;
    objs.push(box(w.id, [w.cx - sx / 2, w.cy - sy / 2, w.cz - sz / 2], [w.cx + sx / 2, w.cy + sy / 2, w.cz + sz / 2]));
  }
  for (const l of spec.ceilingLights) objs.push(box(l.id, [l.x - l.d / 2, l.minY, l.z - l.d / 2], [l.x + l.d / 2, l.minY + 0.4, l.z + l.d / 2]));
  const hh = spec.references.hero.height;
  objs.push(box(spec.references.hero.id, [-8.8 - 0.25, 0, -0.25], [-8.8 + 0.25, hh, 0.25], { extras: { final: false } }));
  objs.push(box(spec.references.ruler.id, [-10, 0, 2.6], [10, 0.02, 2.62]));
  mutate?.(objs);
  return writeGlb(objs);
}
export { box, plane };
