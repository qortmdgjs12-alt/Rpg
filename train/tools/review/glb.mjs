// Minimal dependency-free GLB reader/writer for Night Express review tooling (Claude Code owned).
import { readFileSync } from 'node:fs';

const TYPE_N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export function parseGlb(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('Not a GLB (magic mismatch)');
  let off = 12;
  let json = null;
  let bin = null;
  while (off < buf.length) {
    const len = buf.readUInt32LE(off);
    const type = buf.readUInt32LE(off + 4);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8'));
    else if (type === 0x004e4942) bin = data;
    off += 8 + len;
  }
  if (!json) throw new Error('GLB has no JSON chunk');
  return { json, bin };
}

export function readGlbFile(path) { return parseGlb(readFileSync(path)); }

function mat4(n) {
  const m = new Array(16).fill(0);
  if (n.matrix) return n.matrix.slice();
  const [qx, qy, qz, qw] = n.rotation || [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale || [1, 1, 1];
  const [tx, ty, tz] = n.translation || [0, 0, 0];
  const xx = qx * qx, yy = qy * qy, zz = qz * qz, xy = qx * qy, xz = qx * qz, yz = qy * qz, wx = qw * qx, wy = qw * qy, wz = qw * qz;
  m[0] = (1 - 2 * (yy + zz)) * sx; m[1] = 2 * (xy + wz) * sx; m[2] = 2 * (xz - wy) * sx;
  m[4] = 2 * (xy - wz) * sy; m[5] = (1 - 2 * (xx + zz)) * sy; m[6] = 2 * (yz + wx) * sy;
  m[8] = 2 * (xz + wy) * sz; m[9] = 2 * (yz - wx) * sz; m[10] = (1 - 2 * (xx + yy)) * sz;
  m[12] = tx; m[13] = ty; m[14] = tz; m[15] = 1;
  return m;
}
function mul(a, b) {
  const r = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let rr = 0; rr < 4; rr++) {
    for (let k = 0; k < 4; k++) r[c * 4 + rr] += a[k * 4 + rr] * b[c * 4 + k];
  }
  return r;
}
const apply = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

function accessorArray(doc, bin, index) {
  const acc = doc.accessors[index];
  const view = doc.bufferViews[acc.bufferView];
  const n = TYPE_N[acc.type];
  const Ctor = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[acc.componentType];
  const stride = view.byteStride || n * Ctor.BYTES_PER_ELEMENT;
  const base = (view.byteOffset || 0) + (acc.byteOffset || 0) + bin.byteOffset;
  const out = new Ctor(acc.count * n);
  const dv = new DataView(bin.buffer);
  const get = { 5126: 'getFloat32', 5125: 'getUint32', 5123: 'getUint16', 5121: 'getUint8' }[acc.componentType];
  for (let i = 0; i < acc.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = dv[get](base + i * stride + k * Ctor.BYTES_PER_ELEMENT, true);
  return out;
}

/** Returns a node table: [{ name, parent, bbox:{min,max}|null (deep, world), tris, extras, hasMesh, world:[x,y,z], materials[] , normalsUp }] */
export function glbNodeTable({ json: doc, bin }, { windingNormals = [] } = {}) {
  const scene = doc.scenes?.[doc.scene ?? 0];
  const rows = [];
  const walk = (idx, parentMat, parent) => {
    const n = doc.nodes[idx];
    const world = mul(parentMat, mat4(n));
    const row = { name: n.name || ('node' + idx), parent, extras: n.extras ?? null, hasMesh: n.mesh !== undefined, tris: 0, own: null, materials: [],
      world: [world[12], world[13], world[14]], scale: n.scale || [1, 1, 1], uv1: false, faceUp: null, children: [] };
    if (n.mesh !== undefined) {
      for (const prim of doc.meshes[n.mesh].primitives) {
        const pos = doc.accessors[prim.attributes.POSITION];
        const lo = pos.min, hi = pos.max;
        if (lo && hi) {
          const corners = [];
          for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) corners.push(apply(world, [x, y, z]));
          const mn = [0, 1, 2].map(a => Math.min(...corners.map(c => c[a])));
          const mx = [0, 1, 2].map(a => Math.max(...corners.map(c => c[a])));
          row.own = row.own ? { min: row.own.min.map((v, a) => Math.min(v, mn[a])), max: row.own.max.map((v, a) => Math.max(v, mx[a])) } : { min: mn, max: mx };
        }
        const mode = prim.mode ?? 4;
        if (mode === 4) row.tris += (prim.indices !== undefined ? doc.accessors[prim.indices].count : pos.count) / 3;
        if (prim.attributes.TEXCOORD_1 !== undefined) row.uv1 = true;
        if (prim.material !== undefined) row.materials.push(doc.materials[prim.material]?.name ?? ('material' + prim.material));
        if (windingNormals.includes(row.name) && bin) {
          const P = accessorArray(doc, bin, prim.attributes.POSITION);
          const I = prim.indices !== undefined ? accessorArray(doc, bin, prim.indices) : Array.from({ length: pos.count }, (_, i) => i);
          let sum = 0;
          for (let t = 0; t + 2 < I.length; t += 3) {
            const v = [0, 1, 2].map(k => apply(world, [P[I[t + k] * 3], P[I[t + k] * 3 + 1], P[I[t + k] * 3 + 2]]));
            const e1 = v[1].map((c, a) => c - v[0][a]);
            const e2 = v[2].map((c, a) => c - v[0][a]);
            const ny = e1[2] * e2[0] - e1[0] * e2[2];
            const nx = e1[1] * e2[2] - e1[2] * e2[1];
            const nz = e1[0] * e2[1] - e1[1] * e2[0];
            const len = Math.hypot(nx, ny, nz) || 1;
            sum += ny / len;
          }
          row.faceUp = (row.faceUp ?? 0) + sum;
        }
      }
    }
    rows.push(row);
    const rowIndex = rows.length - 1;
    for (const c of n.children || []) row.children.push(...walk(c, world, rowIndex));
    return [rowIndex];
  };
  const ident = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const r of scene.nodes) walk(r, ident, -1);
  // deep bbox
  const deep = i => {
    const row = rows[i];
    let box = row.own ? { min: [...row.own.min], max: [...row.own.max] } : null;
    for (const c of row.children) {
      const b = deep(c);
      if (b) box = box ? { min: box.min.map((v, a) => Math.min(v, b.min[a])), max: box.max.map((v, a) => Math.max(v, b.max[a])) } : b;
    }
    row.bbox = box;
    return box;
  };
  rows.forEach((r, i) => { if (r.parent === -1) deep(i); });
  for (const r of rows) r.childTris = 0;
  const totalTris = i => rows[i].tris + rows[i].children.reduce((s, c) => s + totalTris(c), 0);
  rows.forEach((r, i) => { r.trisDeep = totalTris(i); });
  return rows.map(({ children, own, ...r }) => r);
}

/** Writes a Blender-like GLB: one node per object, mesh in local space, pivot as node translation. */
export function writeGlb(objects, { generator = 'night-express-review-fixture' } = {}) {
  const chunks = [];
  const bufferViews = [], accessors = [], meshes = [], nodes = [], materials = [];
  let byteLength = 0;
  const addBuf = (arr, target) => {
    const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    const pad = (4 - (b.length % 4)) % 4;
    bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: b.length, target });
    chunks.push(b, Buffer.alloc(pad));
    byteLength += b.length + pad;
    return bufferViews.length - 1;
  };
  const matIdx = new Map();
  for (const o of objects) {
    const m = o.material || 'mat_default';
    if (!matIdx.has(m)) { matIdx.set(m, materials.length); materials.push({ name: m }); }
    const P = new Float32Array(o.positions);
    const I = new Uint16Array(o.indices);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i += 3) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], P[i + a]); hi[a] = Math.max(hi[a], P[i + a]); }
    accessors.push({ bufferView: addBuf(P, 34962), componentType: 5126, count: P.length / 3, type: 'VEC3', min: lo, max: hi });
    const pa = accessors.length - 1;
    accessors.push({ bufferView: addBuf(I, 34963), componentType: 5123, count: I.length, type: 'SCALAR' });
    const attributes = { POSITION: pa };
    if (o.uv1) {
      const U = new Float32Array((P.length / 3) * 2);
      accessors.push({ bufferView: addBuf(U, 34962), componentType: 5126, count: U.length / 2, type: 'VEC2' });
      attributes.TEXCOORD_1 = accessors.length - 1;
    }
    meshes.push({ name: o.name, primitives: [{ attributes, indices: pa + 1, material: matIdx.get(m) }] });
    const node = { name: o.name, mesh: meshes.length - 1 };
    if (o.translation) node.translation = o.translation;
    if (o.extras) node.extras = o.extras;
    nodes.push(node);
  }
  const json = { asset: { version: '2.0', generator }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, materials, accessors, bufferViews, buffers: [{ byteLength }] };
  let js = Buffer.from(JSON.stringify(json), 'utf8');
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks);
  const total = 12 + 8 + js.length + 8 + bin.length;
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(total, 8);
  const h1 = Buffer.alloc(8); h1.writeUInt32LE(js.length, 0); h1.writeUInt32LE(0x4e4f534a, 4);
  const h2 = Buffer.alloc(8); h2.writeUInt32LE(bin.length, 0); h2.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, h1, js, h2, bin]);
}
