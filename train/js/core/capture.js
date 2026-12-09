import * as THREE from 'three';

const frames = {
  F1: { x: 0, z: 0.3 },
  F2: { x: -1.05, z: -0.6, dir: 'd' },
  F3: { x: 1, z: -1.1 },
  F4: { x: 0, z: 0.3, focus: { x: 0, y: 1.8, z: 0 } },
  F5: { x: -6, z: -0.2 },
  F7: { x: 0, z: 0.3 },
  F8: { x: 0, z: 0.3 },
};

export function captureFrame(id, time) {
  if (id === 'F6') {
    const x = Math.min(9.4, -8.8 + 3.09 * time);
    return { x, z: 0, dir: 'r', moving: x < 9.4 };
  }
  return frames[id] ?? null;
}

function project(point, camera, w, h) {
  const p = point.clone().project(camera);
  return { x: (p.x + 1) * w / 2, y: (1 - p.y) * h / 2 };
}

export function screenBox(points, camera, w, h) {
  if (!points.length) return { x: 0, y: 0, w: 0, h: 0 };
  const polygon = points.map(p => project(p, camera, w, h));
  const left = THREE.MathUtils.clamp(Math.min(...polygon.map(p => p.x)), 0, w);
  const right = THREE.MathUtils.clamp(Math.max(...polygon.map(p => p.x)), 0, w);
  const top = THREE.MathUtils.clamp(Math.min(...polygon.map(p => p.y)), 0, h);
  const bottom = THREE.MathUtils.clamp(Math.max(...polygon.map(p => p.y)), 0, h);
  return { x: left, y: top, w: right - left, h: bottom - top };
}

function clip(points, axis, edge, sign) {
  const result = [];
  for (let index = 0; index < points.length; index++) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    const inside = p => (p[axis] - edge) * sign >= 0;
    if (inside(a)) result.push(a);
    if (inside(a) !== inside(b)) {
      const t = (edge - a[axis]) / (b[axis] - a[axis]);
      result.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
    }
  }
  return result;
}

export function carCoverage(car, camera, w, h) {
  const { l, w: width } = car.interior.size;
  const polygon = [[-l / 2, -width / 2], [l / 2, -width / 2], [l / 2, width / 2], [-l / 2, width / 2]]
    .map(([x, z]) => project(new THREE.Vector3(x, 0, z), camera, w, h));
  const clipped = [['x', 0, 1], ['x', w, -1], ['y', 0, 1], ['y', h, -1]]
    .reduce((points, [axis, edge, sign]) => clip(points, axis, edge, sign), polygon);
  const area = Math.abs(clipped.reduce((sum, point, index) => {
    const next = clipped[(index + 1) % clipped.length];
    return sum + point.x * next.y - point.y * next.x;
  }, 0)) / 2;
  const visibleEnd = points => {
    const range = axis => [Math.min(...points.map(p => p[axis])), Math.max(...points.map(p => p[axis]))];
    const [left, right] = range('x');
    const [top, bottom] = range('y');
    return right > 0.5 && left < w - 0.5 && bottom > 0 && top < h;
  };
  return {
    carFill: area / (w * h),
    voidExposed: visibleEnd([polygon[0], polygon[3]]) || visibleEnd([polygon[1], polygon[2]]),
  };
}
