// All coordinates are logical pixels. The outline is shared by the floor effect
// and the impact test, including the rays shortened by arena obstacles.
function clipRay(from, end, limit) {
  const scale = limit(from, end);
  return { x: from.x + (end.x - from.x) * scale, y: from.y + (end.y - from.y) * scale };
}

export function fenriRadial(kind, x, y, r, limit, { yScale = 1, ang = 0, half = Math.PI } = {}) {
  const shape = half < Math.PI ? 'cone' : 'circle';
  const segments = shape === 'cone' ? 32 : 64;
  const edge = [];
  const origin = { x, y };
  for (let i = 0; i <= segments; i++) {
    const angle = ang - half + 2 * half * i / segments;
    const end = { x: x + r * Math.cos(angle), y: y + r * Math.sin(angle) / yScale };
    edge.push(clipRay(origin, end, limit));
  }
  return { kind, shape, x, y, r, yScale, ang, edge };
}

export function fenriStrip(area, limit) {
  const ux = Math.cos(area.ang), uy = Math.sin(area.ang);
  const edge = [];
  const sample = (along, side) => {
    const end = { x: area.x + ux * along - uy * side, y: area.y + uy * along + ux * side };
    edge.push(clipRay(area, end, limit));
  };
  const half = area.w / 2;
  for (let i = 0; i <= 24; i++) sample(area.len * i / 24, -half);
  for (let i = 1; i <= 16; i++) sample(area.len, -half + area.w * i / 16);
  for (let i = 23; i >= 0; i--) sample(area.len * i / 24, half);
  return { ...area, kind: 'charge', edge };
}

export function insideFenriArea(area, target) {
  const dx = target.x - area.x, dy = target.y - area.y;
  if (area.shape === 'rect') {
    const ux = Math.cos(area.ang), uy = Math.sin(area.ang);
    const along = dx * ux + dy * uy;
    if (along < 0 || along >= area.len || Math.abs(dy * ux - dx * uy) >= area.w / 2) return false;
  } else if (Math.hypot(dx, dy * area.yScale) >= area.r) return false;

  const { edge } = area;
  const closed = area.shape === 'circle';
  let prev = closed ? edge.at(-1) : area, inside = false;
  for (let i = 0; i <= edge.length; i++) {
    const p = edge[i] || (closed ? edge[0] : area);
    if ((p.y > target.y) !== (prev.y > target.y) &&
        target.x < p.x + (prev.x - p.x) * (target.y - p.y) / (prev.y - p.y)) inside = !inside;
    prev = p;
  }
  return inside;
}
