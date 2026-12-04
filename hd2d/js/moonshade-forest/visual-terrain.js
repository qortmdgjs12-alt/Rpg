import { BufferAttribute, BufferGeometry, Group, Mesh } from 'three';
import { forestGroundMaterial, softFoliage } from '../forest-ground.js';
import { CREEK_WINDOW } from './map-runtime.js';
import { sampleMoonshadeStream } from './terrain.js';

const epsilon = 1e-5;
const sameGridPoint = (x, z) => x + ':' + z;
const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = v => Math.min(1, Math.max(0, v));

function spliceGround(legacy, patch, tex) {
  const v1 = legacy.geometry.attributes, v2 = patch.geometry.attributes;
  const [west, north, east, south] = CREEK_WINDOW;
  const byXZ = new Map();
  for (let i = 0; i < v1.position.count; i++) byXZ.set(sameGridPoint(v1.position.getX(i), v1.position.getZ(i)), i);
  const indices = [];
  const index = legacy.geometry.index.array;
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i], b = index[i + 1], c = index[i + 2];
    const x = (v1.position.getX(a) + v1.position.getX(b) + v1.position.getX(c)) / 3;
    const z = (v1.position.getZ(a) + v1.position.getZ(b) + v1.position.getZ(c)) / 3;
    if (x > east || z < north) indices.push(a, b, c);
  }
  const colors = [], weights = [];
  for (let i = 0; i < v2.position.count; i++) {
    const x = v2.position.getX(i), z = v2.position.getZ(i);
    const src = byXZ.get(sameGridPoint(x, z));
    if (src === undefined || Math.abs(v1.position.getY(src) - v2.position.getY(i)) > 0.002) {
      throw new Error('Moonshade terrain grids do not match');
    }
    const weight = clamp01(1 - Math.min(east - x, z - north, x - west, south - z) / 1.5);
    // Identical vertices and normals on the two shared grid borders.
    if (weight === 1) {
      v2.position.setY(i, v1.position.getY(src));
      v2.normal.setXYZ(i, v1.normal.getX(src), v1.normal.getY(src), v1.normal.getZ(src));
    }
    weights.push(weight);
    colors.push(v1.color.getX(src), v1.color.getY(src), v1.color.getZ(src));
  }
  legacy.geometry.setIndex(indices);
  patch.geometry.setAttribute('legacyWeight', new BufferAttribute(new Float32Array(weights), 1));
  patch.geometry.setAttribute('legacyColor', new BufferAttribute(new Float32Array(colors), 3));
  patch.material = forestGroundMaterial(tex, { normal: patch.material.normalMap, legacy: legacy.material.map });
  for (const mesh of [legacy, patch]) mesh.receiveShadow = true;
  return byXZ;
}

function extendBackdrop(data, ground, byXZ, { uvScale = 3.4 } = {}) {
  const [x0, z0, x1, z1] = data.layout.boundsXZ;
  const delta = data.heightfield.cellSize;
  const outside = [0.5, 1.5, 3, 6, 10, 18, 30];
  const axis = (a, b) => [...outside.map(d => a - d).reverse(),
    ...Array.from({ length: Math.round((b - a) / delta) + 1 }, (_, i) => a + i * delta), ...outside.map(d => b + d)];
  const xs = axis(x0, x1), zs = axis(z0, z1);
  const positions = [], colors = [], uvs = [], indices = [], vertices = new Map();
  const attr = ground.geometry.attributes;
  function vertex(i, j) {
    const key = i + j * xs.length;
    if (vertices.has(key)) return vertices.get(key);
    const x = xs[i], z = zs[j], gx = Math.max(x0, Math.min(x, x1)), gz = Math.max(z0, Math.min(z, z1));
    const edge = byXZ.get(sameGridPoint(gx, gz)), distance = Math.hypot(x - gx, z - gz);
    const slope = (1 - Math.exp(-distance / 3)) * (0.16 * Math.sin(x * 0.33 + z * 0.25) - 0.54);
    const index = positions.length / 3;
    vertices.set(key, index);
    positions.push(x, attr.position.getY(edge) + slope, z);
    uvs.push(x / uvScale, z / uvScale);
    colors.push(attr.color.getX(edge), attr.color.getY(edge), attr.color.getZ(edge));
    return index;
  }
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
    if (xs[i] >= x0 && xs[i + 1] <= x1 && zs[j] >= z0 && zs[j + 1] <= z1) continue;
    const a = vertex(i, j), b = vertex(i, j + 1), c = vertex(i + 1, j + 1), d = vertex(i + 1, j);
    indices.push(a, b, c, a, c, d);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  g.setIndex(indices);
  // The splat ground shader reads _splat; the surroundings are plain grass.
  if (ground.geometry.attributes._splat) g.setAttribute('_splat', new BufferAttribute(new Float32Array(positions.length / 3 * 4), 4));
  g.computeVertexNormals();
  for (const [key, i] of vertices) {
    const edge = byXZ.get(sameGridPoint(xs[key % xs.length], zs[Math.floor(key / xs.length)]));
    if (edge !== undefined) g.attributes.normal.setXYZ(i, attr.normal.getX(edge), attr.normal.getY(edge), attr.normal.getZ(edge));
  }
  const backdrop = new Mesh(g, ground.material);
  backdrop.name = 'Moonshade surroundings';
  backdrop.receiveShadow = true;
  return backdrop;
}

function clipPolygon(poly, signedDistance) {
  const clipped = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = signedDistance(a.position), db = signedDistance(b.position);
    if (da >= 0) clipped.push(a);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
      const t = da / (da - db);
      clipped.push(Object.fromEntries(Object.entries(a).map(([name, values]) =>
        [name, values.map((value, j) => mix(value, b[name][j], t))])));
    }
  }
  return clipped;
}

/** Split along real geometry planes, interpolating UVs, alpha and all other attributes. */
function clipMesh(mesh, planes, outside = false, adjust = null) {
  const g = mesh.geometry;
  const entries = Object.entries(g.attributes);
  const result = Object.fromEntries(entries.map(([key]) => [key, []]));
  const read = i => Object.fromEntries(entries.map(([key, attr]) =>
    [key, Array.from({ length: attr.itemSize }, (_, c) => attr.getComponent(i, c))]));
  for (let i = 0, length = g.index?.count ?? g.attributes.position.count; i < length; i += 3) {
    let remainder = [0, 1, 2].map(j => read(g.index ? g.index.getX(i + j) : i + j));
    const polygons = [];
    for (const plane of planes) {
      if (outside) polygons.push(clipPolygon(remainder, p => -plane(p)));
      remainder = clipPolygon(remainder, plane);
      if (!remainder.length) break;
    }
    if (!outside) polygons.push(remainder);
    for (const poly of polygons) for (let j = 1; j + 1 < poly.length; j++) {
      for (const vertex of [poly[0], poly[j], poly[j + 1]]) {
        const actual = adjust ? adjust(vertex) : vertex;
        for (const [key] of entries) result[key].push(...actual[key]);
      }
    }
  }
  if (!result.position.length) return null;
  const clipped = new BufferGeometry();
  for (const [key, attr] of entries) {
    clipped.setAttribute(key, new BufferAttribute(new Float32Array(result[key]), attr.itemSize));
  }
  mesh.geometry = clipped;
  return mesh;
}

function creekSeam(data) {
  const points = sampleMoonshadeStream(data.layout.watercourses.centerline);
  // The tenth authored section is present as a complete row in both strips.
  const i = 9 * 6, [x, , z] = points[i], a = points[i - 1], b = points[i + 1];
  const dx = b[0] - a[0], dz = b[2] - a[2], length = Math.hypot(dx, dz);
  const ux = dx / length, uz = dz / length;
  const downstream = ([px, , pz]) => {
    const d = (px - x) * ux + (pz - z) * uz;
    return Math.abs(d) <= epsilon ? 0 : d;
  };
  const align = vertex => {
    const [px, py, pz] = vertex.position;
    const weight = clamp01(1 - downstream(vertex.position) / 1.6);
    const inset = ((px - x) * uz - (pz - z) * ux) * (1 - 1.16 / 1.18) * weight;
    return { ...vertex, position: [px - inset * uz, py - 0.012 * weight, pz + inset * ux] };
  };
  const fade = vertex => {
    const color = [...vertex.color];
    color[3] *= clamp01(downstream(vertex.position) / 1.3);
    return { ...vertex, color };
  };
  return { downstream, align, fade };
}

/** Replace the creek window while keeping the high falls, outskirts and roads beyond it. */
export function spliceMoonshadeTerrain(data, legacy, creek, textures) {
  const v1 = legacy.children;
  const oldGround = v1.find(mesh => mesh.name.startsWith('Forest_soil'));
  const patch = creek.getObjectByName('ground__ground');
  if (!oldGround || !patch?.geometry.attributes._splat) throw new Error('Missing Moonshade splat terrain');
  const byXZ = spliceGround(oldGround, patch, { ...textures, grass: patch.material.map });

  const result = new Group();
  result.name = 'Moonshade terrain';
  result.add(extendBackdrop(data, oldGround, byXZ));
  const mist = [];
  const [, north, east] = CREEK_WINDOW;
  const { downstream, align, fade } = creekSeam(data);
  for (const mesh of [...v1]) {
    if (mesh.name === 'Terrain_cutaway_rim') continue;
    let retained = mesh;
    if (mesh.name.includes('--')) {
      retained = clipMesh(mesh, [p => east - p[0], p => p[2] - north], true);
    } else if (['Meandering_creek_and_waterfall_sheets', 'Creek_cascade', 'Cliff_waterfall', 'Falls_surface_foam'].includes(mesh.name)) {
      retained = clipMesh(mesh, [p => -downstream(p)]);
    }
    if (retained) { mesh.receiveShadow = true; result.add(mesh); }
  }
  result.add(patch);
  for (const name of ['water', 'foam', 'mist']) {
    const mesh = creek.getObjectByName('creek__' + name);
    if (!mesh) throw new Error('Missing Moonshade creek ' + name);
    if (!clipMesh(mesh, [downstream], false, name === 'water' ? align : fade)) continue;
    mesh.material.depthWrite = false;
    mesh.renderOrder = name === 'water' ? 2 : name === 'foam' ? 3 : 4;
    if (name === 'mist') { softFoliage(mesh.material); mist.push(mesh); }
    result.add(mesh);
  }
  return { root: result, mist };
}

/** v3: one splat ground for the whole map, stone paving, the full watercourse and both waterfalls.
 *  Heights come from the same authored height function, so walking (terrain.js) and visuals stay aligned.
 *  Returns the scene root, mist cards (hidden on low quality) and textures whose UVs flow each frame. */
export function mountMoonshadeTerrainV3(data, terrain, textures) {
  const ground = terrain.getObjectByName('ground__ground');
  if (!ground?.geometry.attributes._splat) throw new Error('Missing Moonshade v3 splat terrain');
  const attr = ground.geometry.attributes, byXZ = new Map();
  for (let i = 0; i < attr.position.count; i++) byXZ.set(sameGridPoint(attr.position.getX(i), attr.position.getZ(i)), i);
  ground.material = forestGroundMaterial({ ...textures, grass: ground.material.map }, { normal: ground.material.normalMap });
  const result = new Group();
  result.name = 'Moonshade terrain v3';
  result.add(extendBackdrop(data, ground, byXZ, { uvScale: 3.2 }));
  const mist = [], flow = [];
  // Each flowing layer gets its own texture object (shared image) so the speeds differ.
  const flowing = (mesh, speed, key = 'map') => {
    const texture = mesh.material[key];
    if (!texture) return;
    mesh.material[key] = texture.clone();
    flow.push({ texture: mesh.material[key], speed });
  };
  for (const mesh of [...terrain.children].flatMap(root => root.isMesh ? [root] : root.children)) {
    if (!mesh.isMesh) continue;
    mesh.receiveShadow = true;
    const name = mesh.name;
    if (/(water|foam|mist|falls)$/.test(name)) {
      mesh.material.depthWrite = false;
      mesh.renderOrder = name.endsWith('water') ? 2 : name.endsWith('mist') ? 4 : 3;
      if (name.endsWith('mist')) { softFoliage(mesh.material); mist.push(mesh); }
      if (name === 'creek__water') flowing(mesh, 0.05, 'normalMap');
      if (name === 'creek__foam') flowing(mesh, 0.08);
      if (name === 'falls__falls') flowing(mesh, 0.55);
      if (name === 'falls__falls_fast') flowing(mesh, 0.95);
    }
    result.add(mesh);
  }
  return { root: result, mist, flow };
}
