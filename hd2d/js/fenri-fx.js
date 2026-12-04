import * as THREE from 'three';
import { PX, ZK } from './maps.js';

const LIMIT = 16;
const STRIDE = 65 * 8;
const SHARDS = 48;
const TRACES = 2;
const WARN = 0, TRAVEL = 1, IMPACT = 2, PULSE = 3, MARK = 4;
const WARM = new THREE.Color('#ff865b'), ICE = new THREE.Color('#79dbff');
const AMBER = new THREE.Color('#ffda89'), RAGE = new THREE.Color('#fc6e48');
const PALE = new THREE.Color('#c4efff'), STONE = new THREE.Color('#b88a74');
const cold = area => area.kind === 'frost' || area.kind === 'spikes' || area.kind === 'leap' || area.phaseLock;

function groundMaterial(state, color, offsets) {
  return new THREE.ShaderMaterial({
    uniforms: { state: { value: state }, colors: { value: color }, offsets: { value: offsets } },
    side: THREE.DoubleSide, forceSinglePass: true, transparent: true, depthWrite: false,
    vertexShader: `
      attribute vec3 field;
      attribute float slot;
      uniform vec4 state[${LIMIT}], colors[${LIMIT}];
      uniform vec3 offsets[${LIMIT}];
      varying vec3 local;
      varying vec4 params, pigment;
      void main() {
        local = field;
        int id = int(slot + .5);
        params = state[id];
        pigment = colors[id];
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position + offsets[id], 1.);
      }`,
    fragmentShader: `
      varying vec3 local;
      varying vec4 params, pigment;
      void main() {
        vec4 s = params, c = pigment;
        float along = local.x, side = min(local.y, 1. - local.y);
        float border = max(smoothstep(.955, .992, local.z), step(.5, c.a) * (1. - smoothstep(.01, .031, side)));
        float wave = 1. - smoothstep(.024, .095, abs(along - s.x));
        float alpha;
        if (s.z < .5) {
          float fill = 1. - smoothstep(s.x - .02, s.x + .02, along);
          float chevron = 1. - smoothstep(.08, .155, abs(fract(along * 6. + side * 1.5 - s.x) - .5));
          alpha = .092 + border * .67 + fill * .19 + wave * .14 + step(1.5, c.a) * chevron * .13;
        } else if (s.z < 1.5) {
          float body = smoothstep(s.y - .04, s.y, along) * (1. - smoothstep(s.x, s.x + .04, along));
          alpha = .035 + border * .29 + body * .33 + wave * .29;
        } else if (s.z < 2.5) {
          float tail = smoothstep(s.x - .42, s.x - .08, along) * (1. - smoothstep(s.x, s.x + .03, along));
          alpha = .075 + border * .31 + wave * .75 + tail * .30;
        } else if (s.z < 3.5) {
          alpha = wave * .71 + (1. - smoothstep(s.x - .18, s.x, along)) * .09;
        } else {
          float rim = smoothstep(.74, .82, along) * (1. - smoothstep(.94, 1., along));
          float segment = smoothstep(.08, .23, abs(fract(local.y * 12.) - .5));
          alpha = rim * mix(.48, 1., segment);
        }
        gl_FragColor = vec4(mix(c.rgb, vec3(1., .96, .88), .27 * wave), min(.96, alpha * s.w));
        #include <colorspace_fragment>
      }`,
  });
}

class GroundBatch {
  constructor(root) {
    this.patches = Array.from({ length: LIMIT }, (_, slot) => ({ slot, live: false }));
    this.state = new Float32Array(4 * LIMIT);
    this.colors = new Float32Array(4 * LIMIT);
    this.offsets = new Float32Array(3 * LIMIT);
    const buffer = (data, size) => new THREE.BufferAttribute(data, size).setUsage(THREE.DynamicDrawUsage);
    const slots = new Float32Array(LIMIT * STRIDE);
    for (let i = 0; i < LIMIT; i++) slots.fill(i, i * STRIDE, (i + 1) * STRIDE);
    this.positions = buffer(new Float32Array(slots.length * 3), 3);
    this.fields = buffer(new Float32Array(slots.length * 3), 3);
    this.indices = buffer(new Uint16Array(LIMIT * 64 * 7 * 6), 1);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.positions);
    geometry.setAttribute('field', this.fields);
    geometry.setAttribute('slot', new THREE.BufferAttribute(slots, 1));
    geometry.setIndex(this.indices);
    geometry.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(geometry, groundMaterial(this.state, this.colors, this.offsets));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
    root.add(this.mesh);
  }

  add(area, map, decorative = false) {
    const patch = this.patches.find(p => !p.live);
    if (!patch) return null;
    const { slot } = patch, cols = area.edge.length - 1;
    const rows = area.kind === 'spikes' || decorative ? 3 : 6;
    const rect = area.shape === 'rect', ux = Math.cos(area.ang), uy = Math.sin(area.ang);
    const start = slot * STRIDE;
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
      const v = i / rows, dx = (area.edge[j].x - area.x) * v, dy = (area.edge[j].y - area.y) * v;
      const X = (area.x + dx) * PX, Z = (area.y + dy) * PX * ZK;
      const k = (start + i * (cols + 1) + j) * 3;
      this.positions.array[k] = X;
      this.positions.array[k + 1] = map.heightAt(X, Z) + .046 + (decorative ? .008 : 0);
      this.positions.array[k + 2] = Z;
      this.fields.array[k] = rect ? (dx * ux + dy * uy) / area.len : v;
      this.fields.array[k + 1] = rect ? .5 + (dy * ux - dx * uy) / area.w : j / cols;
      this.fields.array[k + 2] = v;
    }
    const length = (cols + 1) * (rows + 1) * 3;
    for (const attr of [this.positions, this.fields]) {
      attr.addUpdateRange(start * 3, length);
      attr.needsUpdate = true;
    }
    this.offsets.fill(0, slot * 3, (slot + 1) * 3);
    Object.assign(patch, { live: true, cols, rows, start, until: 0 });
    this.dirty = true;
    return patch;
  }

  paint(p, mode, color, sides, progress, alpha, tail = 0) {
    const i = p.slot * 4;
    this.state[i] = progress; this.state[i + 1] = tail;
    this.state[i + 2] = mode; this.state[i + 3] = alpha;
    this.colors[i] = color.r; this.colors[i + 1] = color.g;
    this.colors[i + 2] = color.b; this.colors[i + 3] = sides;
  }

  move(p, x, y, z) {
    const i = p.slot * 3;
    this.offsets[i] = x; this.offsets[i + 1] = y; this.offsets[i + 2] = z;
  }

  remove(p) { p.live = false; this.dirty = true; }

  flush() {
    if (!this.dirty) return;
    let n = 0;
    const idx = this.indices.array;
    for (const { live, cols, rows, start } of this.patches) if (live) {
      for (let i = 1; i <= rows; i++) for (let j = 1; j <= cols; j++) {
        const v = start + i * (cols + 1) + j;
        idx[n++] = v; idx[n++] = v - 1; idx[n++] = v - cols - 2;
        idx[n++] = v; idx[n++] = v - cols - 2; idx[n++] = v - cols - 1;
      }
    }
    this.mesh.geometry.setDrawRange(0, n);
    if (n) {
      this.indices.clearUpdateRanges();
      this.indices.addUpdateRange(0, n);
      this.indices.needsUpdate = true;
    }
    this.mesh.visible = n > 0;
    this.dirty = false;
  }

  reset() {
    for (const p of this.patches) p.live = false;
    this.positions.clearUpdateRanges();
    this.fields.clearUpdateRanges();
    this.dirty = true;
    this.flush();
  }
}

function instanced(root, geometry, capacity, attributes, shader, order) {
  for (const [name, size] of Object.entries(attributes)) {
    geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(THREE.DynamicDrawUsage));
  }
  const mesh = new THREE.InstancedMesh(geometry, new THREE.ShaderMaterial({
    ...shader, side: THREE.DoubleSide, forceSinglePass: true, transparent: true, depthWrite: false,
  }), capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.renderOrder = order;
  mesh.frustumCulled = false;
  mesh.count = 0;
  root.add(mesh);
  return mesh;
}

const shardShader = {
  vertexShader: `
    attribute vec4 shade;
    varying vec4 pigment;
    void main() {
      pigment = vec4(shade.rgb * (.72 + .28 * abs(normal.x)), shade.a);
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
    }`,
  fragmentShader: `
    varying vec4 pigment;
    void main() {
      gl_FragColor = pigment;
      #include <colorspace_fragment>
    }`,
};

function traceShader() {
  return {
    uniforms: { sheet: { value: null }, tint: { value: WARM } },
    vertexShader: `
      attribute vec4 frameUv;
      attribute float fade;
      varying vec2 spriteUv;
      varying float opacity;
      void main() {
        spriteUv = frameUv.xy + uv * frameUv.zw;
        opacity = fade;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform sampler2D sheet;
      uniform vec3 tint;
      varying vec2 spriteUv;
      varying float opacity;
      void main() {
        vec4 texel = texture2D(sheet, spriteUv);
        if (texel.a < .5) discard;
        gl_FragColor = vec4(mix(tint, texel.rgb, .42), opacity);
        #include <colorspace_fragment>
      }`,
  };
}

const ring = Array.from({ length: 25 }, (_, i) => [Math.cos(i * Math.PI / 12), Math.sin(i * Math.PI / 12)]);
const sides = area => area.shape === 'rect' ? 2 : Number(area.shape === 'cone');

export class FenriFX {
  constructor(fx) {
    this.fx = fx;
    this.warnings = new Map();
    this.events = [];
    this.fragments = Array.from({ length: SHARDS }, () => ({ end: 0 }));
    this.traces = Array.from({ length: TRACES }, () => ({ end: 0, matrix: new THREE.Matrix4(), uv: new THREE.Vector4() }));
    this.transform = new THREE.Object3D();
    this.frustum = new THREE.Frustum();
    this.clip = new THREE.Matrix4();
    this.bounds = new THREE.Sphere();
  }

  open(boss) {
    this.boss = boss;
    const root = this.root = new THREE.Group();
    this.fx.root.add(root);
    this.ground = new GroundBatch(root);
    this.shards = instanced(root, new THREE.OctahedronGeometry(), SHARDS, { shade: 4 }, shardShader, 7);
    this.ghosts = instanced(root, new THREE.PlaneGeometry().translate(.5, .5, 0), TRACES, { frameUv: 4, fade: 1 }, traceShader(), 3);
    this.reset();
  }

  reset() {
    this.warnings.clear();
    this.marker = null;
    this.ground?.reset();
    for (const p of this.fragments) p.end = 0;
    for (const trace of this.traces) { trace.end = 0; trace.sheet = null; }
    if (this.shards) this.shards.count = this.ghosts.count = 0;
    this.nextTrace = this.traceIndex = 0;
  }

  close() {
    if (!this.root) return;
    this.reset();
    this.root.removeFromParent();
    for (const mesh of this.root.children) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      if (mesh.isInstancedMesh) mesh.dispose();
    }
    this.root = this.ground = this.shards = this.ghosts = this.boss = null;
  }

  clear() {
    this.close();
    this.events.length = 0;
  }

  event(e) {
    switch (e.type) {
      case 'bossSpawn':
      case 'bossPhase':
      case 'fenriBreak':
      case 'fenriCancel':
      case 'fenriPlant':
      case 'fenriLaunch':
      case 'fenriChargeEnd':
      case 'fenriImpact':
      case 'enrage':
        this.events.push(e);
        return true;
      default:
        return false;
    }
  }

  patch(area, decorative = false) {
    return this.ground.add(area, this.fx.W.map, decorative);
  }

  pulse(x, y, r, color, life = .29) {
    if (!this.visible(x, y, r)) return;
    const edge = ring.map(([a, b]) => ({ x: x + a * r, y: y + b * r / 1.18 }));
    this.fade(this.patch({ x, y, edge, shape: 'circle' }, true), PULSE, color, 0, life);
  }

  fade(patch, mode, color, sides, life) {
    if (!patch) return;
    Object.assign(patch, { until: this.now + life, life, mode, color, sides });
  }

  visible(x, y, radius) {
    const X = x * PX, Z = y * PX * ZK;
    this.bounds.center.set(X, this.fx.W.map.heightAt(X, Z) + .75, Z);
    this.bounds.radius = radius * PX * ZK + .85;
    return this.frustum.intersectsSphere(this.bounds);
  }

  scatter(x, y, ang, color, n, direction = 0, speedScale = 1) {
    if (!this.visible(x, y, 36)) return;
    const count = Math.max(2, Math.round(n * this.fx.particleScale));
    const X = x * PX, Z = y * PX * ZK, Y = this.fx.W.map.heightAt(X, Z);
    for (let i = 0; i < count; i++) {
      const p = this.fragments.find(p => p.end <= this.now);
      if (!p) return;
      const a = ang + (i / count - .5) * (direction || Math.PI * 2);
      const speed = (i % 3 + 2) * .76 * speedScale, life = .28 + (i % 3) * .06;
      Object.assign(p, {
        x: X, y: Y + .07, z: Z, vx: Math.cos(a) * speed, vz: Math.sin(a) * speed,
        vy: 2 + (i % 4) * .6, life, end: this.now + life,
        size: .075 + i % 3 * .034, color, seed: i, height: 0,
      });
    }
  }

  ice(area) {
    if (!this.visible(area.x, area.y, area.r)) return;
    const X = area.x * PX, Z = area.y * PX * ZK;
    const n = this.fx.particleScale < .6 ? 2 : 3;
    for (let i = 0; i < n; i++) {
      const p = this.fragments.find(p => p.end <= this.now);
      if (!p) break;
      const angle = area.x * .39 + i * 2.4, radius = i ? .26 : 0;
      const x = X + Math.cos(angle) * radius, z = Z + Math.sin(angle) * radius;
      Object.assign(p, {
        x, y: this.fx.W.map.heightAt(x, z), z, size: .14 - i * .018,
        life: .38, end: this.now + .38, color: i ? ICE : PALE, seed: i, height: .72 - i * .16,
      });
    }
    this.scatter(area.x, area.y, 0, ICE, 7);
  }

  consume(e) {
    const { x, y } = e;
    switch (e.type) {
      case 'fenriCancel': this.reset(); break;
      case 'bossSpawn': this.pulse(x, y, 54, WARM); break;
      case 'bossPhase':
      case 'fenriBreak':
        this.pulse(x, y, e.type === 'bossPhase' ? 65 : 49, ICE);
        this.scatter(x, y, 0, PALE, 9);
        break;
      case 'enrage':
        this.pulse(x, y, 75, RAGE, .39);
        this.scatter(x, y, 0, WARM, 14);
        break;
      case 'fenriPlant': this.pulse(x, y, 32, STONE, .20); this.scatter(x, y, e.ang + Math.PI, STONE, 8, 1); break;
      case 'fenriLaunch':
        if (e.kind === 'leap') this.scatter(x, y, e.ang + Math.PI, STONE, 9, 1);
        break;
      case 'fenriChargeEnd':
        this.pulse(x, y, 49, AMBER, .30);
        this.scatter(x, y, e.ang, STONE, 13, 1);
        break;
      case 'fenriImpact': {
        const area = e.area, patch = this.warnings.get(area) ?? this.patch(area);
        this.warnings.delete(area);
        const frost = area.kind === 'frost';
        this.fade(patch, IMPACT, frost ? ICE : cold(area) ? PALE : AMBER, sides(area), frost ? .38 : .25);
        if (frost) {
          const end = area.edge[area.edge.length >> 1];
          this.scatter(area.x + (end.x - area.x) * .26, area.y + (end.y - area.y) * .26, area.ang, PALE, 13, .93, 2.05);
        }
        if (area.kind === 'spikes') this.ice(area);
        if (area.kind === 'leap') this.scatter(area.x, area.y, 0, PALE, 14);
        break;
      }
    }
  }

  drawShards() {
    const out = this.shards, shade = out.geometry.getAttribute('shade');
    let count = 0;
    for (const p of this.fragments) {
      if (p.end <= this.now) { p.height = 0; continue; }
      const age = p.life - (p.end - this.now), k = age / p.life, obj = this.transform;
      if (p.height) {
        const h = p.height * Math.min(1, k * 10) * (1 - Math.max(0, k - .68));
        obj.position.set(p.x, p.y + h * .75, p.z);
        obj.scale.set(p.size, Math.max(.001, h), p.size);
        obj.rotation.set(-.16, p.seed * 2, .13);
      } else {
        obj.position.set(p.x + p.vx * age, p.y + Math.max(0, p.vy * age - 9 * age * age), p.z + p.vz * age);
        obj.scale.setScalar(p.size * (1 - .35 * k));
        obj.rotation.set(age * 6, p.seed, -age * 3);
      }
      obj.updateMatrix();
      out.setMatrixAt(count, obj.matrix);
      shade.setXYZW(count++, p.color.r, p.color.g, p.color.b, (1 - k) * .88);
    }
    out.count = count;
    if (count) { out.instanceMatrix.needsUpdate = true; shade.needsUpdate = true; }
  }

  drawTraces(boss, actor) {
    const ghosts = this.ghosts, a = boss.ai.action;
    const limit = this.fx.particleScale < .6 ? 1 : TRACES;
    if (actor && a?.stage === 'travel' && a.step.kind === 'charge' && this.now >= this.nextTrace &&
        a.elapsed >= .05 && this.visible(boss.x, boss.y, 70)) {
      this.nextTrace = this.now + .075;
      const trace = this.traces[this.traceIndex++ % limit];
      actor.mesh.updateWorldMatrix(true, false);
      trace.matrix.copy(actor.mesh.matrixWorld);
      const { offset, repeat } = actor.texture;
      trace.uv.set(offset.x, offset.y, repeat.x, repeat.y);
      trace.end = this.now + .15;
      trace.sheet = actor.texture;
    }
    let n = 0;
    const uv = ghosts.geometry.getAttribute('frameUv'), fade = ghosts.geometry.getAttribute('fade');
    for (let i = 0; i < limit; i++) {
      const t = this.traces[i];
      if (t.end <= this.now || t.sheet !== actor?.texture) continue;
      ghosts.setMatrixAt(n, t.matrix);
      uv.setXYZW(n, t.uv.x, t.uv.y, t.uv.z, t.uv.w);
      fade.setX(n++, (t.end - this.now) * (this.fx.reduced ? 1.5 : 2.65));
      if (n === limit) break;
    }
    ghosts.count = n;
    ghosts.material.uniforms.sheet.value = n ? actor.texture : null;
    ghosts.material.uniforms.tint.value = boss.rage ? RAGE : ICE;
    if (n) { ghosts.instanceMatrix.needsUpdate = uv.needsUpdate = fade.needsUpdate = true; }
  }

  update(S, view) {
    const boss = S.boss, actor = boss && view.actors.get(boss.id);
    if (actor) actor.tiltG.position.y = boss.leapHeight * PX;
    if (!boss || boss.dead || boss.ai.ended) { if (this.root || this.events.length) this.clear(); return; }
    if (this.boss !== boss) { this.close(); this.open(boss); }
    this.now = S.tGame;
    const camera = this.fx.engine.camera;
    this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.clip);
    for (const e of this.events) {
      this.now = e.at ?? S.tGame;
      this.consume(e);
    }
    this.now = S.tGame;
    this.events.length = 0;

    for (const [area, patch] of this.warnings) if (!S.teles.includes(area)) {
      this.ground.remove(patch);
      this.warnings.delete(area);
    }
    for (const p of this.ground.patches) if (p.live && p.until) {
      if (p.until <= this.now) this.ground.remove(p);
      else {
        const k = 1 - (p.until - this.now) / p.life;
        this.ground.paint(p, p.mode, p.color, p.sides, 1 - (1 - k) ** 1.45, (1 - k) * (this.fx.reduced ? .68 : 1));
      }
    }
    for (const area of S.teles) {
      if (!area.fenri) continue;
      let patch = this.warnings.get(area);
      if (!patch) {
        patch = this.patch(area);
        if (!patch) continue;
        this.warnings.set(area, patch);
      }
      const mode = area.travel && area.shape === 'rect' ? TRAVEL : WARN;
      this.ground.paint(patch, mode, cold(area) ? ICE : WARM, sides(area),
        area.progress ?? Math.min(1, area.t / area.dur), area.travel && mode === WARN ? .77 : 1, area.trail);
    }
    this.drawMarker(boss);
    this.ground.flush();
    this.drawShards();
    this.drawTraces(boss, actor);
  }

  drawMarker(boss) {
    const { x, y, bw, bd, rage } = boss, exposed = boss.ai.exposed;
    if ((!exposed && !rage) || !this.visible(x, y, bw)) {
      if (this.marker) { this.ground.remove(this.marker); this.marker = null; }
      return;
    }
    const height = this.fx.W.map.heightAt(x * PX, y * PX * ZK);
    if (!this.marker) {
      const edge = ring.map(([a, b]) => ({ x: x + a * bw * 1.14, y: y + b * bd * 1.52 / ZK }));
      this.marker = this.patch({ x, y, edge, shape: 'circle' }, true);
      if (!this.marker) return;
      Object.assign(this.marker, { x, y, height });
    }
    const p = this.marker;
    this.ground.move(p, (x - p.x) * PX, height - p.height, (y - p.y) * PX * ZK);
    this.ground.paint(p, MARK, exposed ? AMBER : RAGE, 0, 0, exposed ? .83 : .5 + .12 * Math.sin(this.now * 6));
  }
}
