import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { placeModel, villageModelId } from './environment.js';
import { U } from './shaders.js';
import { toL } from './maps.js';
import { VILLAGE_BRIDGES, VILLAGE_STREAM, VILLAGE_ROUTES,
  UPPER_TERRACE, UPPER_STEPS, streamSection, streamBedHeight, bankHeight, bridgeSpan, bridgeHeight } from './village-layout.js';

const clamp = THREE.MathUtils.clamp;
const bell = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
const noise = (x, z) => .50 + .23 * Math.sin(x * .83 + z * .77) + .14 * Math.sin(x * 2.13 - z * 1.43)
  + .095 * Math.sin(x * 5.61 + z * 3.99);
function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function grainTexture(kind) {
  const size = 256, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d'), image = ctx.createImageData(size, size), rand = random(1804);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const a = x / size * Math.PI * 2, b = y / size * Math.PI * 2;
    const area = Math.sin(7 * a + 3 * b) * Math.cos(4 * a - 9 * b);
    const detail = Math.sin(33 * a - 51 * b) * Math.sin(72 * a + 39 * b);
    const fleck = rand();
    const level = 218 + area * 19 + detail * 19 + (fleck - .5) * 42 + (fleck > .96 ? 21 : 0);
    const i = (y * size + x) * 4;
    image.data.set(kind === 'soil' ? [level, level * .95, level * .86, 255] : [level, level, level * .91, 255], i);
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function surface(parent, geometry, material, x = 0, y = 0, z = 0, shadow = true) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function gridGeometry(xs, zs, vertex) {
  const pos = [], colors = [], uv = [], indices = [];
  for (let zi = 0; zi < zs.length; zi++) for (let xi = 0; xi < xs.length; xi++) {
    const x = xs[xi], z = zs[zi];
    const [vx, y, vz, color, u, v] = vertex(x, z);
    pos.push(vx, y, vz);
    uv.push(u ?? vx / 3.25, v ?? vz / 3.25);
    if (color) colors.push(color.r, color.g, color.b);
    if (xi + 1 === xs.length || zi + 1 === zs.length) continue;
    const a = zi * xs.length + xi, b = a + xs.length;
    indices.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (colors.length) geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => THREE.MathUtils.lerp(a, b, i / n));

function terrain(W, grass) {
  const xs = [...range(-44, -22, 14).slice(0, -1), ...range(-22, -16.65, 26).slice(0, -1), ...range(-16.65, 38, 47)];
  const zs = [...range(-42, -10.5, 19).slice(0, -1), ...range(-10.5, 14.5, 58).slice(0, -1), ...range(14.5, 35, 23)];
  const dark = new THREE.Color(0x49714c), sun = new THREE.Color(0x8eaa60), sand = new THREE.Color(0x9e864e);
  const silt = new THREE.Color(0x60786c), rock = new THREE.Color(0x3e6760), color = new THREE.Color();
  const geo = gridGeometry(xs, zs, (x, z) => {
    const n = noise(x, z);
    color.copy(dark).lerp(sun, bell(.15, .85, n));
    color.lerp(sand, .35 * bell(.54, .92, noise(x * .51 + 38, z * .51)));
    const channel = streamSection(z);
    if (z >= VILLAGE_STREAM.north && z <= VILLAGE_STREAM.south) {
      const dist = Math.abs(x - channel.x) / channel.width;
      const edge = 1 - bell(.95, 1.64, dist);
      color.lerp(silt, edge * .84).lerp(rock, 1 - bell(.47, .84, dist));
    }
    return [x, streamBedHeight(x, z), z, color];
  });
  const ground = surface(W.scene, geo, grass, 0, 0, 0, false);
  ground.name = 'Village meadow and cut stream bed';
}

function stream(W) {
  const { north, south, water } = VILLAGE_STREAM;
  const geo = gridGeometry([-1, -.81, -.54, 0, .54, .81, 1], range(north, south, 154), (side, z) => {
    const section = streamSection(z);
    return [section.x + side * section.width * 1.05, water, z, null, (side + 1) / 2, z];
  });
  const material = new THREE.ShaderMaterial({
    name: 'Village stream',
    uniforms: { time: U.time, deep: { value: new THREE.Color(0x1f535c) }, shallows: { value: new THREE.Color(0x4b938c) },
      glint: { value: new THREE.Color(0x9acde0) } },
    vertexShader: `
      varying vec2 vStream;
      #include <fog_pars_vertex>
      void main() {
        vStream = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform float time;
      uniform vec3 deep, shallows, glint;
      varying vec2 vStream;
      #include <fog_pars_fragment>
      void main() {
        float t = vStream.y - time * .47;
        float side = abs(vStream.x - .5) * 2.0;
        float waves = sin(t * 16.0 + sin(vStream.x * 19.0 + t * 1.4) * 1.28);
        float shimmer = smoothstep(.80, 1.0, waves)
          * smoothstep(.15, .72, sin(t * 2.6 + vStream.x * 31.0)) * .24;
        float foam = smoothstep(.83, .96, side) * smoothstep(.25, .85, sin(t * 7.0 + vStream.x * 16.0));
        vec3 color = mix(deep, shallows, side * side + .07 * waves);
        gl_FragColor = vec4(mix(color, glint, shimmer + .38 * foam), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    fog: true,
  });
  material.uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...material.uniforms };
  const waterMesh = surface(W.scene, geo, material, 0, 0, 0, false);
  waterMesh.layers.set(1);
  waterMesh.name = 'Creek current and bank foam';
}

function instances(W, name, geometry, material, placements, { shadow = false, reflect = false } = {}) {
  if (!placements.length) { geometry.dispose(); return; }
  const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
  const pivot = new THREE.Object3D();
  placements.forEach(({ x, y, z, sx, sy, sz, ry = 0, rz = 0, color }, i) => {
    pivot.position.set(x, y, z);
    pivot.scale.set(sx, sy, sz);
    pivot.rotation.set(0, ry, rz);
    pivot.updateMatrix();
    mesh.setMatrixAt(i, pivot.matrix);
    if (color) mesh.setColorAt(i, color);
  });
  mesh.name = name;
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  if (!reflect) mesh.layers.set(1);
  mesh.computeBoundingSphere();
  W.scene.add(mesh);
}

function bridges(W, M) {
  const planks = [], posts = [], rails = [], stones = [];
  for (const bridge of VILLAGE_BRIDGES) {
    const [left, right] = bridgeSpan(bridge), { z, halfWidth } = bridge;
    const count = 16, step = (right - left) / count;
    for (let i = 0; i < count; i++) {
      const x = left + (i + .5) * step, y = bridgeHeight(bridge, x);
      const slope = Math.atan2(bridgeHeight(bridge, x + .07) - bridgeHeight(bridge, x - .07), .14);
      planks.push({ x, y: y - .065, z, sx: step - .013, sy: .13, sz: halfWidth * 2 + .18, rz: slope,
        color: new THREE.Color().setScalar(.76 + .24 * noise(x * 2, z)) });
    }
    for (const side of [-1, 1]) {
      const edge = z + side * halfWidth;
      for (let i = 0; i <= 4; i++) {
        const x = THREE.MathUtils.lerp(left + .13, right - .13, i / 4), y = bridgeHeight(bridge, x);
        posts.push({ x, y: y + .36, z: edge, sx: .135, sy: .82, sz: .14 });
        if (i === 4) continue;
        const nextX = THREE.MathUtils.lerp(left + .13, right - .13, (i + 1) / 4);
        const delta = bridgeHeight(bridge, nextX) - y;
        rails.push({ x: (x + nextX) / 2, y: y + delta * .5 + .69, z: edge,
          sx: Math.hypot(nextX - x, delta) + .05, sy: .094, sz: .11, rz: Math.atan2(delta, nextX - x) });
      }
    }
    for (const x of [left + .52, right - .52]) {
      stones.push({ x, y: (bridgeHeight(bridge, x) + VILLAGE_STREAM.water) / 2 - .11, z,
        sx: .39, sy: bridgeHeight(bridge, x) - VILLAGE_STREAM.water + .10, sz: halfWidth * 1.95 });
    }
  }
  instances(W, 'Footbridge boards', new THREE.BoxGeometry(), M.wood, planks, { shadow: true, reflect: true });
  instances(W, 'Footbridge rails', new THREE.BoxGeometry(), M.woodDark, [...posts, ...rails], { shadow: true, reflect: true });
  instances(W, 'Stone bridge abutments', new THREE.BoxGeometry(), M.stone, stones, { reflect: true });
}

function brickWall(W, M, from, to, y, h, z, depth) {
  const rand = random(Math.floor(Math.abs(from) * 30 + h * 17));
  const bricks = [], moss = [], courses = Math.ceil(h / .31), course = h / courses;
  for (let j = 0; j < courses; j++) {
    for (let x = from; x < to - .035;) {
      const w = Math.min(to - x, (j % 2 && x === from) ? .44 : .60 + rand() * .37);
      const center = x + w / 2, cy = y + course * (j + .5);
      bricks.push({ x: center, y: cy, z: z + (rand() - .5) * .13, sx: Math.max(.03, w - .027), sy: course - .028, sz: depth,
        color: new THREE.Color().setHSL(.12 + rand() * .11, .12 + rand() * .16, .54 + rand() * .27) });
      if (rand() < .23) moss.push({ x: center, y: cy - .044, z: z + depth / 2 + .042, sx: w * .44, sy: course * .26, sz: .092,
        ry: rand(), color: new THREE.Color(rand() > .65 ? 0x718656 : 0x405d3d) });
      x += w;
    }
  }
  instances(W, 'Staggered retaining masonry', new THREE.BoxGeometry(), M.stone, bricks, { reflect: true });
  instances(W, 'Retaining wall moss', new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial(), moss);
}

function terraces(W, M, grass) {
  const { left, right, front, back, height } = UPPER_TERRACE;
  const { x, south, width } = UPPER_STEPS;
  const min = x - width / 2, max = x + width / 2;
  const plane = (a, b, near, far, y) => surface(W.scene, gridGeometry([a, b], [far, near],
    (x, z) => [x, y, z, new THREE.Color(0x789364)]), grass, 0, 0, 0, false);
  plane(left, right, front, back, height);
  plane(-18.5, 18.5, -9.50, front, 1.201);
  brickWall(W, M, left, min, 1.15, height - 1.15, front - .20, .53);
  brickWall(W, M, max, right, 1.15, height - 1.15, front - .20, .53);
  brickWall(W, M, -18.35, -2.24, .02, 1.19, -9.49, .48);
  brickWall(W, M, 2.24, 18.35, .02, 1.19, -9.49, .48);
  placeModel(W.scene, villageModelId('timber_steps'), {
    x, y: 1.20, z: (south + front) / 2, w: width + .15, h: 2.28, d: south - front + .14,
  });
  // Post-and-cap edging follows the silhouettes of the two retaining tiers.
  for (const [a, b] of [[left, min], [max, right]]) {
    const cap = new THREE.BoxGeometry(b - a, .12, .61);
    surface(W.scene, cap, M.stoneDark, (a + b) / 2, height + .056, front - .18);
  }
  const soil = surface(W.scene, new THREE.BoxGeometry(right - left, 1.3, .7), M.stoneDark,
    (left + right) / 2, height - .64, back);
  soil.name = 'Upper terrace rear cut';
}

function clusterGeometry(centres, colors, seed) {
  const rand = random(seed);
  const pieces = centres.map(([x, y, z, sx, sy, sz], index) => {
    const g = new THREE.IcosahedronGeometry(1, index % 3 === 0 ? 2 : 1);
    const p = g.attributes.position, uv = g.attributes.uv, rgb = [];
    const base = new THREE.Color(colors[index % colors.length]);
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
      const ripple = 1 + .09 * Math.sin(vx * 18 + vy * 15 + vz * 22) + .06 * Math.cos(vx * 32 - vy * 17 + vz * 13);
      p.setXYZ(i, vx * ripple, vy * ripple, vz * ripple);
      uv.setXY(i, uv.getX(i) * 2.25, uv.getY(i) * 1.6);
      const shade = .76 + .23 * (vy * .5 + .5) + .13 * noise(vx * 1.8 + index, vz * 2.1 - index);
      const color = base.clone().multiplyScalar(shade);
      rgb.push(color.r, color.g, color.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
    g.scale(sx, sy, sz).rotateY(rand() * Math.PI * 2).translate(x, y, z);
    return g;
  });
  const result = mergeGeometries(pieces);
  for (const g of pieces) g.dispose();
  return result;
}

function foliage(W, grain) {
  const material = new THREE.MeshStandardMaterial({ map: grain, roughness: .93, vertexColors: true });
  const palette = [0x527c45, 0x63874b, 0x477747, 0x6f8e4c, 0x577d51];
  const crown = clusterGeometry([
    [-.81, 3.05, -.18, .87, .76, .73], [.76, 3.20, .31, .88, .74, .76], [.04, 3.04, .68, .91, .65, .74],
    [.44, 3.76, -.64, .78, .82, .73], [-.65, 3.71, .45, .81, .75, .76], [.71, 3.74, .51, .56, .64, .59],
    [-.68, 4.17, -.37, .67, .69, .57], [.07, 4.40, .03, .79, .83, .71], [.52, 4.22, .18, .64, .59, .57],
    [-1.14, 3.34, .27, .52, .57, .44], [.08, 3.63, 1.02, .58, .55, .63],
  ], palette, 47);
  W.villageFoliage = { crown, material };
  const shrub = clusterGeometry([
    [-.60, .38, .13, .58, .44, .51], [-.10, .57, -.14, .65, .57, .54],
    [.50, .42, .19, .56, .47, .58], [.79, .28, -.20, .38, .35, .38],
  ], palette, 809);
  const rand = random(771);
  const placements = [
    ...Array.from({ length: 23 }, (_, i) => {
      const z = -8.7 + i * .91, channel = streamSection(z);
      const side = i % 3 ? -1 : 1;
      return [channel.x + side * (channel.width + .52 + rand() * .63), z, .40 + rand() * .38];
    }).filter(([, z]) => VILLAGE_BRIDGES.every(b => Math.abs(z - b.z) > 1.55)),
    [-5.8, 5.7, .65], [-4.6, 4.7, .57], [4.95, 5.92, .62], [8.25, 7.2, .52],
    [-4.2, -5.1, .60], [-5.1, -4.48, .53], [4.96, -4.7, .44], [-10.45, 8.1, .46],
    [-25.35, 10.6, .92], [-24.55, -6.55, .94], [-26.45, 4.4, .81],
    [-14, -16.02, .71], [-9.5, -16.72, .63], [-2.38, -16.74, .53], [10.3, -16.37, .78],
    [-15.92, -19.42, .61], [13.9, -22.45, .70], [-24.4, -8.25, 1.2],
  ].map(([x, z, s]) => ({ x, y: W.map.heightAt(x, z), z, ry: rand() * 6.28, sx: s, sy: s * (.81 + rand() * .35), sz: s }));
  instances(W, 'Layered hedge and riverside shrubs', shrub, material, placements, { shadow: true });
}

export function villageTree(W, x, z, scale) {
  const group = placeModel(W.scene, villageModelId('alder_tree'), {
    node: 'alder_tree__oak', x, y: W.map.heightAt(x, z), z, scale,
    ry: x * .41 + z * .18, align: false, reflect: false,
  });
  const { crown, material } = W.villageFoliage;
  const leaves = surface(group, crown, material);
  leaves.scale.set(1 + .13 * Math.sin(z), .91 + .17 * Math.cos(x), 1 + .13 * Math.sin(x));
  leaves.layers.set(1);
  return group;
}

function pathDistance(x, z, points) {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = points[i - 1], [c, d] = points[i], dx = c - a, dz = d - b;
    const t = clamp(((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz), 0, 1);
    best = Math.min(best, Math.hypot(x - a - dx * t, z - b - dz * t));
  }
  return best;
}

function groundDetail(W) {
  const rand = random(983), tufts = [], stones = [], petals = [];
  const clusters = [
    [-5, 3.2, 5, 5.0, 75], [4.6, 5.2, 5.2, 5.1, 90], [-5.8, -4.4, 6, 5, 90], [5.3, -5.1, 6, 5.5, 88],
    [-10.9, 3.5, 8, 7.0, 105], [10.8, 8.2, 7, 6.0, 100], [-13, 9.3, 8, 6.0, 115], [1.2, 9, 8, 5.0, 96],
    [-22.7, 3.9, 9.4, 17, 350], [-22.4, -5.8, 7.8, 6.4, 145], [-6.8, -19.7, 18, 7.2, 202],
    [9.1, -20.2, 14, 7, 168], [-10.7, -11.75, 12, 5, 105], [10.7, -12.8, 11, 4.4, 94],
  ];
  const plant = new THREE.Color();
  for (const [cx, cz, w, d, n] of clusters) for (let i = 0; i < n; i++) {
    const radius = Math.sqrt(rand()), angle = rand() * Math.PI * 2;
    const x = cx + Math.cos(angle) * w * .5 * radius, z = cz + Math.sin(angle) * d * .5 * radius;
    // Buildings, walls, raised beds and bridge rails use the authoritative town colliders.
    const [lx, lz] = toL(x, z);
    if (W.map.colliders.some(c => c.rx ? Math.hypot((lx - c.x) / c.rx, (lz - c.y) / c.ry) < 1
      : lx > c.x && lx < c.x + c.w && lz > c.y && lz < c.y + c.h)) continue;
    const plaza = Math.hypot(x, z - 1), s = .52 + rand() * .95;
    if (plaza < 4.58 || VILLAGE_ROUTES.some(r => pathDistance(x, z, r.points) < r.width * .51)) continue;
    const y = W.map.heightAt(x, z) - .013;
    const ry = rand() * 6.28;
    if (rand() < .18) {
      stones.push({ x, y: y + .028, z, sx: .10 * s, sy: .065 * s, sz: .07 * s, ry,
        color: new THREE.Color(rand() < .5 ? 0x9d9b7c : 0x6d7974) });
    } else {
      plant.setHex(rand() < .27 ? 0xa3ad5e : rand() < .55 ? 0x71894d : 0x53744b);
      tufts.push({ x, y, z, sx: s, sy: s * (.65 + rand() * .5), sz: s, ry, color: plant.clone() });
      if (rand() < .13) petals.push({ x: x + .032, y: y + .163 * s, z, sx: s * .047, sy: s * .041, sz: s * .047, ry,
        color: new THREE.Color(rand() < .47 ? 0xd9baed : rand() < .55 ? 0xe0bd64 : 0xe2ddc3) });
    }
  }
  const blades = new THREE.BufferGeometry();
  blades.setAttribute('position', new THREE.Float32BufferAttribute([
    -.084, 0, .018, -.016, 0, .012, -.082, .157, .046,
    -.028, 0, 0, .043, 0, 0, .057, .256, -.029,
    .02, 0, .043, .075, 0, .038, .127, .149, .066,
    .009, 0, -.045, .046, 0, .028, -.013, .193, -.058,
  ], 3));
  blades.computeVertexNormals();
  instances(W, 'Instanced meadow grasses', blades, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, emissive: 0x162213 }), tufts);
  instances(W, 'Loose stones', new THREE.DodecahedronGeometry(1), new THREE.MeshLambertMaterial(), stones);
  instances(W, 'Wildflower heads', new THREE.IcosahedronGeometry(1), new THREE.MeshLambertMaterial({ emissive: 0x211913 }), petals);
}

function woodlandEdge(W, M) {
  const rand = random(27844), slopes = [], grove = [], trunks = [];
  for (let i = 0; i < 48; i++) {
    const north = i < 23;
    const x = north ? -28 + i * 2.24 + rand() : -32.1 - rand() * 3.6;
    const z = north ? -28.15 - rand() * 3.3 : -25.3 + (i - 23) * 1.65;
    const height = north ? 2.6 + rand() * 2.2 : .45 + rand() * 1.45;
    const s = .95 + rand() * .53, shade = .65 + rand() * .3;
    slopes.push({ x, y: height - 1.16, z, sx: 2.4 + rand() * 2, sy: 1.65 + rand() * 1.65, sz: 2.15 + rand(), ry: rand() * 6,
      color: new THREE.Color(0x6f8479).multiplyScalar(shade) });
    if (i % 5 === 0) continue;
    grove.push({ x, y: height, z, sx: s, sy: s * (1.05 + rand() * .35), sz: s, ry: rand() * 6,
      color: new THREE.Color().setScalar(shade) });
    trunks.push({ x, y: height + 1.27 * s, z, sx: .31 * s, sy: 2.85 * s, sz: .31 * s });
  }
  instances(W, 'Woodland rock slopes', new THREE.IcosahedronGeometry(1, 1), M.stone, slopes, { reflect: true });
  instances(W, 'Woodland trunks', new THREE.CylinderGeometry(.45, 1, 1, 6), M.woodDark, trunks);
  const crowns = clusterGeometry([
    [-.61, 3.1, .18, .87, .88, .86], [.67, 3.35, -.07, .77, 1, .77], [.10, 4.28, .03, .83, 1.05, .69],
  ], [0x42674c, 0x52764c, 0x6f8953], 1083);
  instances(W, 'Woodland crowns', crowns, W.villageFoliage.material, grove);
}

export function buildVillageLandscape(W, M) {
  const grass = new THREE.MeshStandardMaterial({ map: grainTexture('grass'), vertexColors: true, roughness: .96 });
  const dirt = new THREE.MeshStandardMaterial({ map: grainTexture('soil'), color: 0xa88b61, roughness: .96 });
  terrain(W, grass);
  terraces(W, M, grass);
  stream(W);
  bridges(W, M);
  foliage(W, grass.map);
  woodlandEdge(W, M);
  groundDetail(W);
  return dirt;
}
