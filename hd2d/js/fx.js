/* =========================================================
   전투 이펙트 (3D) — sim 이벤트를 받아 입자·충격파·파편·데칼·경고를 그린다.
   히트스톱·진동은 sim 이 결정하고, 여기서는 표현만 한다.
   ========================================================= */
import * as THREE from 'three';
import { PX, ZK, toW } from './maps.js';
import * as TX from './textures.js';
import { teleMaterial } from './shaders.js';
import { jobView } from './job-views.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const C = s => new THREE.Color(s);
/** 입자용 색은 캐시해서 재사용 (매 프레임 Color 생성 → GC 끊김 방지). 읽기 전용으로만 쓴다 */
const PC = new Map(), CP = s => { let c = PC.get(s); if (!c) { c = new THREE.Color(s); PC.set(s, c); } return c; };
const TMP = new THREE.Color();
const PARTICLE_DEFAULTS = { t: 0, g: 0, drag: 0, floor: null, c1: null, hdr: 1, a: 1, fadeIn: false, fade: 2, shrink: .5 };

/** CPU 입자 묶음 (Points, 가변 크기·색·알파) */
class Particles {
  constructor(cap, blending, tex) {
    this.cap = cap; this.p = []; this.free = [];
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(cap * 3); this.col = new Float32Array(cap * 4); this.size = new Float32Array(cap);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color4', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('psize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, uPR: { value: 1 } },
      vertexShader: `attribute vec4 color4; attribute float psize; uniform float uPR; varying vec4 vC; void main(){ vC = color4; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_PointSize = psize * uPR * (300. / -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec4 vC; void main(){ vec4 t = texture2D(map, gl_PointCoord); float a = t.a * vC.a; if (a < .01) discard; gl_FragColor = vec4(vC.rgb * ${blending === THREE.AdditiveBlending ? 'a' : '1.'}, a); }`,
      transparent: true, depthWrite: false, blending,
    });
    this.obj = new THREE.Points(g, this.mat); this.obj.visible = false; this.obj.frustumCulled = false; this.obj.renderOrder = 9; this.g = g;
  }
  add(o) {
    const record = this.p.length === this.cap ? this.p.shift() : this.free.pop() || {};
    Object.assign(record, PARTICLE_DEFAULTS, o);
    this.p.push(record);
  }
  clear() {
    for (const item of this.p) this.free.push(item);
    this.p.length = 0;
    this.g.setDrawRange(0, 0);
    this.obj.visible = false;
  }
  update(dt) {
    const P = this.p; let k = 0;
    for (let i = 0; i < P.length; i++) {
      const o = P[i]; o.t += dt; if (o.t >= o.life) { this.free.push(o); continue; }
      o.vy -= (o.g || 0) * dt; if (o.drag) { const d = Math.pow(o.drag, dt * 60); o.vx *= d; o.vy *= d; o.vz *= d; }
      o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
      if (o.floor != null && o.y < o.floor) { o.y = o.floor; o.vy *= -.3; o.vx *= .5; o.vz *= .5; }
      P[k++] = o;
    }
    P.length = k;
    for (let i = 0; i < k; i++) {
      const o = P[i], f = o.t / o.life, c = o.c0 && o.c1 ? TMP.copy(o.c0).lerp(o.c1, f) : o.c0;
      this.pos[i * 3] = o.x; this.pos[i * 3 + 1] = o.y; this.pos[i * 3 + 2] = o.z;
      this.col[i * 4] = c.r * (o.hdr || 1); this.col[i * 4 + 1] = c.g * (o.hdr || 1); this.col[i * 4 + 2] = c.b * (o.hdr || 1); this.col[i * 4 + 3] = (o.a ?? 1) * (o.fadeIn ? Math.min(1, f * 6) : 1) * (1 - Math.pow(f, o.fade || 2));
      this.size[i] = o.s * (1 - f * (o.shrink ?? .5));
    }
    this.g.setDrawRange(0, k);
    this.obj.visible = k > 0;
    if (k) for (const attr of Object.values(this.g.attributes)) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, k * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
}

export class FX {
  constructor(engine) {
    this.engine = engine; this.root = new THREE.Group(); this.items = []; this.teles = new Map();
    this.add = new Particles(1400, THREE.AdditiveBlending, TX.softDot());
    this.norm = new Particles(700, THREE.NormalBlending, TX.softDot());
    this.root.add(this.add.obj, this.norm.obj); this.add.obj.layers.set(1); this.norm.obj.layers.set(1);
    // 파편 (실제 3D 돌조각, 그림자 투사)
    this.rockMat = new THREE.MeshStandardMaterial({ color: 0x6a6a78, roughness: .9, flatShading: true });
    this.rockMatT = new THREE.MeshStandardMaterial({ color: 0x5a2a24, roughness: .8, flatShading: true, emissive: 0xff4a1a, emissiveIntensity: .35 });
    this.debris = []; this.debrisMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.1, 0), this.rockMat, 160);
    this.debrisMesh.castShadow = true; this.debrisMesh.count = 0; this.debrisMesh.frustumCulled = false; this.root.add(this.debrisMesh);
    this.debrisMeshT = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.1, 0), this.rockMatT, 100);
    this.debrisMeshT.castShadow = true; this.debrisMeshT.count = 0; this.debrisMeshT.frustumCulled = false; this.root.add(this.debrisMeshT);
    // 공유 도형
    this.ringGeo = new THREE.RingGeometry(.86, 1, 56).rotateX(-Math.PI / 2);
    this.discGeo = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);
    this.planeGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.spikeGeo = new THREE.ConeGeometry(1, 1, 5); this.spikeGeo.translate(0, .5, 0);
    this.domeGeo = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    this.bladeGeo = new THREE.RingGeometry(.35, .62, 20, 1, -1.1, 2.2).rotateX(-Math.PI / 2);
    this.orbGeo = new THREE.SphereGeometry(1, 12, 8);
    this.sharedGeometry = new Set([this.ringGeo, this.discGeo, this.planeGeo, this.spikeGeo, this.domeGeo, this.bladeGeo, this.orbGeo]);
    this.sharedMaterials = new Set([this.rockMat, this.rockMatT]);
    this.pools = { blade: [], orb: [], circleTele: [], rectTele: [] };
    this.debrisTransform = new THREE.Object3D();
    this.burstTex = this.makeBurst(); this.fangTex = this.makeFang();
    this.heroLightPulse = 0; this.flash = 0;
    this.particleScale = 1; this.blades = new Map(); this.magic = new Map(); this.guard = null;
  }
  get particleCount() { return this.add.p.length + this.norm.p.length + this.debris.length; }
  *cachedResources() {
    yield* this.sharedGeometry;
    yield* this.sharedMaterials;
    yield this.burstTex;
    yield this.fangTex;
    for (const pool of Object.values(this.pools)) for (const mesh of pool) yield mesh.material;
  }
  get effectCount() {
    let magic = 0;
    for (const m of this.magic.values()) if (m !== true) magic++;
    return this.teles.size + this.items.length + this.blades.size + magic + Number(!!this.guard);
  }
  acquire(kind, make) {
    const mesh = this.pools[kind].pop() || make();
    mesh.userData.fxPool = kind;
    return mesh;
  }
  release(obj) {
    obj.removeFromParent();
    const pool = this.pools[obj.userData.fxPool];
    if (pool && pool.length < 24) { pool.push(obj); return; }
    obj.traverse(o => {
      if (o.geometry && !o.isSprite && !this.sharedGeometry.has(o.geometry)) o.geometry.dispose();
      if (o.material && !this.sharedMaterials.has(o.material)) o.material.dispose();
    });
  }
  setScene(W) { this.clear(); this.W = W; W.scene.add(this.root); }
  clear() {
    for (const it of this.items) this.release(it.obj);
    this.items.length = 0;
    for (const m of this.teles.values()) this.release(m);
    this.teles.clear();
    this.add.clear(); this.norm.clear();
    this.debris.length = 0;
    this.debrisMesh.count = this.debrisMeshT.count = 0;
    for (const m of this.blades.values()) this.release(m);
    this.blades.clear();
    for (const m of this.magic.values()) if (m !== true) this.release(m);
    this.magic.clear();
    if (this.guard) this.release(this.guard.m);
    this.guard = null;
    this.flash = this.heroLightPulse = 0;
  }
  wpos(x, y, h = 0) { const [X, Z] = toW(x, y); return new THREE.Vector3(X, (this.W ? this.W.map.heightAt(X, Z) : 0) + h * PX, Z); }
  pc(n) { return Math.max(1, Math.round(n * this.particleScale)); }

  makeBurst() {
    const N = 128, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.18, 'rgba(255,255,255,.9)'); g.addColorStop(.4, 'rgba(255,255,255,.15)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, N, N); x.fillStyle = '#fff';
    for (let i = 0; i < 8; i++) { x.save(); x.translate(64, 64); x.rotate(i / 8 * Math.PI * 2 + .2); x.beginPath(); x.moveTo(0, -3); x.lineTo(i % 2 ? 62 : 38, 0); x.lineTo(0, 3); x.fill(); x.restore(); }
    return new THREE.CanvasTexture(c);
  }
  makeFang() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#fff';
    for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(10 + i * 24, 4); x.lineTo(22 + i * 24, 4); x.lineTo(16 + i * 24, 28); x.fill(); x.beginPath(); x.moveTo(10 + i * 24, 60); x.lineTo(22 + i * 24, 60); x.lineTo(16 + i * 24, 36); x.fill(); }
    return new THREE.CanvasTexture(c);
  }
  item(obj, life, update, opts = {}) { this.root.add(obj); const it = { obj, life, t: opts.delay ? -opts.delay : 0, update }; this.items.push(it); if (opts.delay) obj.visible = false; return it; }
  ring(p, r0, r1, cols, life = .45, opts = {}) {
    const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: C(cols[0]), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.position.copy(p); m.position.y += .05; m.renderOrder = 8; const CC = cols.map(C);
    const thick = opts.thick || 1;
    return this.item(m, life, (k) => { const r = r0 + (r1 - r0) * (1 - Math.pow(1 - k, 2.2)); m.scale.set(r, 1, r); m.material.color.copy(CC[Math.min(CC.length - 1, (k * CC.length) | 0)]).multiplyScalar((opts.hdr || 2.2) * (1 - k)); m.material.opacity = 1 - k; m.scale.y = thick; }, opts);
  }
  sprite(p, tex, size, color, life, opts = {}) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: C(color).multiplyScalar(opts.hdr || 2.5), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, rotation: opts.rot || Math.random() * 6 }));
    s.position.copy(p); s.renderOrder = 12; s.scale.set(size, size, 1);
    return this.item(s, life, k => { const z = size * (opts.grow ? 1 + k * opts.grow : 1 - k * .4); s.scale.set(z * (opts.sx || 1), z, 1); s.material.opacity = 1 - k * k; }, opts);
  }
  decal(p, size, tex, life, opts = {}) {
    const m = new THREE.Mesh(this.planeGeo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 1, blending: opts.add ? THREE.AdditiveBlending : THREE.NormalBlending, color: opts.color ? C(opts.color).multiplyScalar(opts.hdr || 1) : 0xffffff, polygonOffset: true, polygonOffsetFactor: -3 }));
    m.position.copy(p); m.position.y += .02 + Math.random() * .005; m.rotation.y = Math.random() * 6; m.scale.set(size, 1, size * .9); m.renderOrder = 3;
    return this.item(m, life, k => { m.material.opacity = (opts.alpha ?? 1) * (k < .7 ? 1 : 1 - (k - .7) / .3) * (opts.pulse ? .6 + .4 * Math.sin(k * 40) : 1); });
  }
  sparks(p, dx, dz, n, cols, speed = 6, opts = {}) {
    const base = Math.atan2(dz, dx); const CC = cols.map(C);
    for (let i = 0; i < this.pc(n); i++) {
      const a = base + rnd(-1.1, 1.1), s = rnd(.5, 1) * speed, up = rnd(.5, 4);
      this.add.add({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * s, vy: up, vz: Math.sin(a) * s * .8, g: 14, life: rnd(.15, .4), s: rnd(.12, .3) * (opts.big || 1), c0: CC[i % CC.length], c1: CC[CC.length - 1], hdr: 3, drag: .9 });
    }
  }
  dust(p, n, opts = {}) {
    for (let i = 0; i < this.pc(n); i++) this.norm.add({ x: p.x + rnd(-.3, .3), y: p.y + .1, z: p.z + rnd(-.2, .2), vx: rnd(-1.4, 1.4), vy: rnd(.2, 1), vz: rnd(-.8, .8), g: -.4, life: rnd(.5, 1.1), s: rnd(.6, 1.2) * (opts.big || 1), c0: CP(opts.col || '#8a8278'), a: .55, drag: .93, shrink: -.8, fade: 1.5 });
  }
  debrisBurst(p, n, T, power = 1) {
    for (let i = 0; i < this.pc(n); i++) this.debris.push({ x: p.x + rnd(-.15, .15), y: p.y + .1, z: p.z + rnd(-.15, .15), vx: rnd(-2, 2) * power, vy: rnd(3, 6.5) * power, vz: rnd(-1.5, 1.5) * power, rx: rnd(0, 6), ry: rnd(0, 6), vr: rnd(-12, 12), s: rnd(.6, 1.8), t: 0, life: rnd(.9, 1.6), floor: p.y, T });
  }
  /** 검붉은 투기 오라 (해방 중 매 프레임) */
  aura(p, dt, intensity = 1, jobId = 'hanma') {
    const V = jobView(jobId);
    const n = Math.random() < dt * 60 * .9 * this.particleScale ? 2 : 0;
    for (let i = 0; i < n; i++) {
      const a = rnd(0, 6.28), r = rnd(.15, .55);
      this.add.add({ x: p.x + Math.cos(a) * r, y: p.y + rnd(0, 1.6), z: p.z + Math.sin(a) * r * .6, vx: rnd(-.2, .2), vy: rnd(.8, 2.2), vz: rnd(-.2, .2), g: -1, life: rnd(.4, .9), s: rnd(.25, .5) * intensity, c0: CP(V.aura[i % 3]), c1: CP(jobId === 'hanma' ? '#3a0606' : V.aura[2]), hdr: 2.4, fadeIn: true });
      this.norm.add({ x: p.x + Math.cos(a) * r * .8, y: p.y + rnd(.1, 1.2), z: p.z + Math.sin(a) * r * .5, vx: rnd(-.3, .3), vy: rnd(.6, 1.6), vz: rnd(-.2, .2), g: -.5, life: rnd(.5, 1), s: rnd(.5, .9), c0: CP(V.smoke), c1: CP('#000000'), a: jobId === 'hanma' ? .55 : .3, shrink: -.6, fadeIn: true });
    }
  }

  /** 철혈 대검 참격: 지면과 평행한 반원 호(3D) — 방향·폭은 본편 판정 값 그대로 */
  slashArc(e) {
    const p = this.wpos(e.x, e.y, 22), r = Math.max(.6, e.reach * PX * 1.1), span = Math.min(2.6, 1.2 + e.width / 18);
    const g = new THREE.RingGeometry(r * .55, r, 28, 1, -span / 2, span); g.rotateX(-Math.PI / 2);
    const col = e.holy ? '#ffdd83' : '#b9e2e8';
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: C(col).multiplyScalar(2.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.position.copy(p); m.rotation.y = -Math.atan2(Math.sin(e.angle) * ZK, Math.cos(e.angle)); m.renderOrder = 13;
    this.item(m, e.heavy ? .26 : .2, k => { m.material.opacity = (1 - k) * (k < .15 ? k / .15 : 1); m.scale.setScalar(.85 + k * .25); m.rotation.z = 0; });
    this.sparks(p, Math.cos(e.angle), Math.sin(e.angle), e.heavy ? 12 : 6, [col, '#ffffff'], 5);
    if (e.heavy) this.ring(this.wpos(e.x, e.y), .2, 1.3, [col, '#6a8a98', '#2a3a44'], .3);
  }
  /** 절대방벽: 반투명 돔 + 정밀 방어 구간(0.22초)은 밝은 테두리 */
  guardDome(e) {
    if (this.guard) this.release(this.guard.m);
    const dome = new THREE.Mesh(this.domeGeo, new THREE.MeshBasicMaterial({ color: C('#a8d8e0').multiplyScalar(1.6), transparent: true, opacity: .3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    dome.renderOrder = 12; this.root.add(dome); this.guard = { m: dome, t: 0, dur: e.dur };
  }
  /** 철혈 검기(천공참)·아르카 주문은 sim 상태를 매 프레임 따라 그린다 */
  syncDynamic(sim, view) {
    const S = sim.S, live = new Set();
    for (const w of S.waves) {
      if (!w.blade && !w.physical) continue; live.add(w);
      const col = w.physical ? (w.awaken ? '#e94227' : '#a88e79') : w.col;
      let m = this.blades.get(w);
      if (!m) {
        m = this.acquire('blade', () => new THREE.Mesh(this.bladeGeo,
          new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
        m.material.color.set(col).multiplyScalar(w.physical ? 1.6 : 3);
        m.renderOrder = 13; m.scale.setScalar(w.w / 23 * 1.6);
        this.root.add(m); this.blades.set(w, m);
      }
      m.position.copy(this.wpos(w.x, w.y, w.physical ? 5 : 20)); m.rotation.y = -Math.atan2(w.vy * ZK, w.vx); m.material.opacity = 1 - Math.pow(w.t / w.life, 2);
      if (w.physical && Math.random() < .4 * this.particleScale) this.dust(m.position, 2);
      else if (!w.physical && Math.random() < .7) this.add.add({ x: m.position.x, y: m.position.y, z: m.position.z, vx: 0, vy: .5, vz: 0, life: .3, s: .25, c0: CP(col), hdr: 2.5 });
    }
    for (const [w, m] of this.blades) if (!live.has(w)) { this.release(m); this.blades.delete(w); }
    // 절대방벽 돔: 영웅을 따라다님
    if (this.guard) {
      const G = this.guard, H = sim.H; G.t += 1 / 60;
      G.m.position.copy(this.wpos(H.x, H.y)); const k = Math.min(1, G.t / .12);
      G.m.scale.set(1.1 * k, 1.5 * k, .9 * k); G.m.material.opacity = H.parry > 0 ? .55 : H.guard > 0 ? .22 : 0;
      if (H.guard <= 0) { this.release(G.m); this.guard = null; }
    }
    // 아르카: 마력탄(구체)·중력장·시간 왜곡(지면 원)·섬광
    const E = S.magic; if (!E) return;
    const seen = new Set();
    const get = (o, make) => { seen.add(o); let m = this.magic.get(o); if (!m) { m = make(); this.root.add(m); this.magic.set(o, m); } return m; };
    for (const o of E.orbs) {
      const m = get(o, () => { const s = this.acquire('orb', () => new THREE.Mesh(this.orbGeo, new THREE.MeshBasicMaterial({ color: C('#c8a8ff').multiplyScalar(3) }))); s.renderOrder = 13; return s; });
      m.position.copy(this.wpos(o.x, o.y, 26)); m.scale.setScalar(o.radius * PX * .8);
      this.add.add({ x: m.position.x, y: m.position.y, z: m.position.z, vx: 0, vy: .3, vz: 0, life: .35, s: .35, c0: CP('#ba92f7'), c1: CP('#3a1a6a'), hdr: 2.5 });
    }
    for (const z of E.zones) {
      const col = z.kind === 'time' || z.kind === 'timeEcho' ? '#8ad8ff' : z.kind === 'meteor' ? '#ffb070' : '#b38bf1';
      const m = get(z, () => { const d = new THREE.Mesh(this.discGeo, teleMaterial(col)); d.renderOrder = 4; return d; });
      const r = z.radius * PX; m.position.copy(this.wpos(z.x, z.y)); m.position.y += .04; m.scale.set(r, 1, r);
      m.material.uniforms.uP.value = z.kind === 'time' ? .5 + .5 * Math.sin(z.t * 6) : Math.min(1, z.t / (z.damageAt || z.life));
      if (z.kind !== 'time' && Math.random() < .6) { const a = rnd(0, 6.28); this.add.add({ x: m.position.x + Math.cos(a) * r, y: m.position.y + .1, z: m.position.z + Math.sin(a) * r, vx: -Math.cos(a) * r * 2, vy: .6, vz: -Math.sin(a) * r * 2, life: .45, s: .25, c0: CP(col), hdr: 2.5 }); }
    }
    for (const f of E.flashes) {
      if (seen.has(f)) continue; seen.add(f);
      if (!this.magic.has(f)) {
        this.magic.set(f, true);
        const p = this.wpos(f.x, f.y, f.kind === 'blink' ? 30 : 10);
        if (f.kind === 'blink') { this.sprite(p, this.burstTex, 1.6, '#c8a8ff', .3, { grow: .8 }); this.sprite(this.wpos(f.tx, f.ty, 30), this.burstTex, 1.4, '#e0c8ff', .3, { grow: .6 }); }
        else { this.sprite(p, this.burstTex, f.radius * PX * 2.5, f.meteor ? '#ffb070' : '#ba92f7', .3, { grow: .5 }); this.ring(this.wpos(f.x, f.y), .2, f.radius * PX * 1.3, f.meteor ? ['#ffe0b0', '#ff7a2a', '#5a1a0a'] : ['#ede6ff', '#ba92f7', '#3a1a6a'], .35); if (f.meteor || f.radius > 20) { this.debrisBurst(p, 10, f.meteor, 1); this.flash = Math.max(this.flash, .12); } }
      }
    }
    for (const [o, m] of this.magic) if (!seen.has(o)) { if (m !== true) this.release(m); this.magic.delete(o); }
  }

  /** 셰이더 예열: 전투 이펙트 재질을 지역 진입 시 미리 컴파일해 첫 타격 때의 끊김을 없앤다 */
  prewarm(W, renderer, camera, x, y) {
    const ev = [
      { type: 'hit', x, y, h: 20, dx: 1, dy: 0, power: 3, crit: true, T: true }, { type: 'fist', x, y, heavy: true, T: true }, { type: 'colBurst', x, y, T: true, i: 0 },
      { type: 'berserkImpact', x, y, radius: 108, kind: 'meteor', T: true },
      { type: 'berserkWindup', x, y, tx: x + 20, ty: y, key: 'R', T: true },
      { type: 'crack', x, y, job: 'hanma' }, { type: 'awakeBurst', x, y, job: 'hanma' }, { type: 'bite', x, y }, { type: 'roar', x, y }, { type: 'parry', x, y },
      { type: 'ironSlash', x, y, angle: 0, reach: 36, width: 26, heavy: true }, { type: 'heal', x, y }, { type: 'bossSpawn', x, y },
      { type: 'tele', tele: { shape: 'circle', x, y, r: 30, t: 0, dur: 1 } }, { type: 'tele', tele: { shape: 'rect', x, y, ang: 0, len: 100, w: 30, t: 0, dur: 1 } },
    ];
    for (const e of ev) this.onEvent(e);
    for (const k of ['ring', 'press', 'shatter', 'steam', 'col']) this.onFx({ k, x, y, t: 0, life: .5, r0: 4, r1: 40, col: ['#fff', '#f80', '#800'], T: true, i: 0, f: 1 });
    this.guardDome({ dur: 1 });
    this.add.add({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, s: 1, c0: CP('#fff') }); this.norm.add({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, s: 1, c0: CP('#fff') });
    for (const it of this.items) { it.obj.visible = true; if (it.t < 0) it.t = 0; it.update(.3); }
    this.debris.forEach(d => { d.t = .1; }); const fake = { S: { teles: [...this.teles.keys()], waves: [], magic: null }, H: { guard: 1, parry: .1, x, y } };
    this.update(0, fake);   // 입자·파편 버퍼 채움 (그려져야 파이프라인이 만들어진다)
    try { renderer.compile(W.scene, camera); renderer.render(W.scene, camera); } catch (e) { /* 일부 드라이버 */ }   // iOS(Metal)·SwiftShader 는 첫 '그리기' 때 파이프라인을 확정
    this.clear();
  }

  // ---------------------------------------------------------- sim 이벤트
  onEvent(e, view) {
    switch (e.type) {
      case 'fx': return this.onFx(e.fx);
      case 'hit': {
        const p = this.wpos(e.x, e.y, e.h); const [dX, dZ] = [e.dx, e.dy * ZK];
        const cols = jobView(e.job).hit[e.T ? 't' : 'n'];
        this.sparks(p, dX, dZ, 8 + e.power * 5 + (e.crit ? 12 : 0), cols, e.crit ? 8 : 6);
        this.sprite(p, this.burstTex, (e.crit ? 1.5 : 1.0) * (e.boss ? 1.4 : 1), e.T ? '#ffb060' : '#ffffff', e.crit ? .16 : .11);
        if (e.power >= 2) this.ring(this.wpos(e.x, e.y), .2, e.crit ? 1.6 : 1.1, e.T ? ['#ffd27a', '#ff5a2a', '#7a0c10'] : ['#ffffff', '#d8d0bc', '#6a6e78'], .3);
        this.dust(this.wpos(e.x, e.y), e.power + 2);
        this.flash = Math.max(this.flash, e.crit ? .12 : .05);
        return;
      }
      case 'berserkWindup': {
        const p = this.wpos(e.x, e.y);
        this.dust(p, e.key === 'R' ? 14 : 6, { col: '#453533' });
        this.ring(p, .12, e.key === 'R' ? 1.65 : .9, ['#b38f72', '#42201c'], .28, { hdr: 1.25 });
        if (e.key === 'R') this.decal(this.wpos(e.tx, e.ty), 2.8, TX.crackGlow(), .7, { add: true, color: '#821b18', alpha: .42, pulse: true });
        return;
      }
      case 'shadowFx': {
        const p = this.wpos(e.x, e.y), r = e.radius * PX;
        const colors = ['#c8cffd', '#6e75b8', '#242644'];
        if (e.kind === 'smoke') this.dust(p, 12, { col: '#4f4863' });
        else if (e.kind === 'domain') {
          this.decal(p, r * 2, TX.softDot(), 3, { color: '#211633', alpha: .88, pulse: true });
          this.ring(p, r * .6, r, colors, .58, { hdr: 1.3 });
        } else {
          this.ring(p, .08, r, colors, e.kind === 'awakening' ? .6 : .27, { hdr: 1.25 });
          if (e.kind === 'clone') this.dust(p, 4, { col: '#504763' });
          else this.sparks(p.clone().add(new THREE.Vector3(0, .42, 0)), 0, 1, 5, colors, 3);
        }
        return;
      }
      case 'berserkImpact': return this.physicalImpact(e);
      case 'berserkDash': {
        const p = this.wpos(e.x, e.y);
        this.dust(p, 5 + e.stage * 2, { big: 1.1 + e.stage * .2 });
        return;
      }
      case 'collapse': {
        const p = this.wpos(e.x, e.y);
        this.debrisBurst(p, 12, true, .8);
        for (let i = 0; i < this.pc(22); i++) {
          this.norm.add({ x: p.x + rnd(-.4, .4), y: p.y + rnd(.1, .8), z: p.z + rnd(-.35, .35),
            vx: e.dx * rnd(1, 4) + rnd(-1, 1), vy: rnd(.8, 3), vz: e.dy * rnd(1, 4) + rnd(-1, 1),
            life: rnd(.5, 1.1), s: rnd(.2, .55), c0: CP('#b6a092'), c1: CP('#493c3a'), a: .72, drag: .95 });
        }
        return;
      }
      case 'fist': {
        const p = this.wpos(e.x, e.y, e.combo === 1 ? 19 : e.combo === 2 ? 33 : 30); const T = e.T;
        this.sprite(p, this.burstTex, e.heavy ? 1.3 : .8, T ? '#ff9a4a' : '#efe7d2', .12, { sx: 1.3 });
        if (e.heavy) { this.ring(this.wpos(e.x, e.y), .2, 1.4, T ? ['#ffd27a', '#e0402a', '#5a0a0a'] : ['#ffffff', '#c7c0ad', '#4a4d56'], .3); this.dust(this.wpos(e.x, e.y), 3); }
        if (T) for (let i = 0; i < this.pc(6); i++) this.norm.add({ x: p.x, y: p.y, z: p.z, vx: rnd(-1, 1), vy: rnd(.3, 1.2), vz: rnd(-1, 1), life: .5, s: .5, c0: CP('#3a0606'), a: .6, shrink: -.5 });
        return;
      }
      case 'colBurst': {
        const p = this.wpos(e.x, e.y);
        this.decal(p, e.T ? 1.4 : 1.1, TX.crack(), 2.2, { alpha: .9 });
        if (e.T) this.decal(p, 1.4, TX.crackGlow(), 1.4, { add: true, color: '#ff5a2a', hdr: 2.5 });
        this.debrisBurst(p, e.T ? 8 : 6, e.T); this.dust(p, 4);
        this.onFx({ k: 'col', x: e.x, y: e.y, t: 0, life: .45, T: e.T, i: Math.min(e.i, 5), f: 1 });
        return;
      }
      case 'crack': {
        const p = this.wpos(e.x, e.y);
        this.decal(p, 3.6, TX.crack(), 2.6, { alpha: 1 });
        this.decal(p, 3.6, TX.crackGlow(), 2.0, { add: true, color: jobView(e.job).crack, hdr: 3, pulse: true });
        this.debrisBurst(p, 16, true, 1.3);
        return;
      }
      case 'awakeBurst': {
        const p = this.wpos(e.x, e.y), V = jobView(e.job), pal = [...V.aura, V.smoke];
        for (let i = 0; i < this.pc(70); i++) { const a = rnd(0, 6.28), s = rnd(1, 4); this.add.add({ x: p.x + rnd(-.25, .25), y: p.y + rnd(0, 1), z: p.z + rnd(-.2, .2), vx: Math.cos(a) * s * .6, vy: rnd(2, 7), vz: Math.sin(a) * s * .4, g: 2, life: rnd(.5, 1.2), s: rnd(.2, .45), c0: CP(pal[i % 4]), c1: CP(V.smoke), hdr: 3 }); }
        for (let i = 0; i < this.pc(26); i++) { const a = rnd(0, 6.28); this.norm.add({ x: p.x, y: p.y + .2, z: p.z, vx: Math.cos(a) * rnd(2, 5), vy: rnd(.2, 1.4), vz: Math.sin(a) * rnd(1.5, 3.5), life: rnd(.6, 1.1), s: rnd(1, 1.8), c0: CP(V.smoke), a: e.job === 'hanma' || !e.job ? .7 : .35, drag: .92, shrink: -1 }); }
        // 검붉은 기둥
        const col = new THREE.Mesh(new THREE.CylinderGeometry(.5, .9, 6, 16, 1, true), new THREE.MeshBasicMaterial({ color: C(V.column).multiplyScalar(2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, map: TX.radial('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 64) }));
        col.position.copy(p); col.position.y += 3; col.renderOrder = 11;
        this.item(col, .6, k => { col.scale.set(1 + k * 1.6, 1 - k * .3, 1 + k * 1.6); col.material.opacity = (1 - k) * .9; });
        this.heroLightPulse = 1;
        return;
      }
      case 'ironSlash': return this.slashArc(e);
      case 'guard': return this.guardDome(e);
      case 'parry': { const p = this.wpos(e.x, e.y, 34); this.sprite(p, this.burstTex, 2.2, '#fff0b3', .22, { grow: .6 }); this.sparks(p, 0, 1, 26, ['#ffffff', '#ffe08a', '#c9a765'], 6); this.flash = Math.max(this.flash, .2); return; }
      case 'dust': return this.dust(this.wpos(e.x, e.y), (e.p || 1) * 2 + 2, { big: e.p >= 3 ? 1.5 : 1 });
      case 'bite': {
        const p = this.wpos(e.x, e.y, 22);
        this.sprite(p, this.fangTex, 1.2, '#efe7d2', .2, { rot: 0, grow: .3 }); this.sparks(p, 0, 1, 8, ['#ffffff', '#c02a1a'], 4);
        return;
      }
      case 'roar': {
        const p = this.wpos(e.x, e.y);
        this.ring(p, .5, 3.4, ['#efe7d2', '#8a7a66', '#3a3028'], .6, { hdr: 1.5 }); this.ring(p, .3, 2.4, ['#ffffff', '#6a5a48'], .45, { delay: .08, hdr: 1.2 });
        this.dust(p, 18, { big: 1.8, col: '#6a6058' });
        return;
      }
      case 'tele': {
        const t = e.tele, rect = t.shape === 'rect';
        const m = this.acquire(rect ? 'rectTele' : 'circleTele', () => {
          const mat = teleMaterial(rect ? '#ff4a2a' : '#ff3a2a');
          mat.uniforms.uRect.value = Number(rect);
          const mesh = new THREE.Mesh(this.planeGeo, mat);
          mesh.matrixAutoUpdate = !rect;
          mesh.renderOrder = 4;
          return mesh;
        });
        const pos = this.wpos(t.x, t.y);
        if (!rect) {
          const diameter = 2 * t.r * PX;
          m.scale.set(diameter, 1, diameter * ZK / (t.yScale ?? 1));
          m.position.set(pos.x, pos.y + .03, pos.z);
        } else {
          const ux = Math.cos(t.ang), uy = Math.sin(t.ang), len = t.len * PX, w = t.w * PX;
          // Transform both logical axes so diagonal strips match their hit geometry.
          m.matrix.set(ux * len, 0, -uy * w, pos.x + ux * len / 2,
            0, 1, 0, pos.y + .03,
            uy * len * ZK, 0, ux * w * ZK, pos.z + uy * len * ZK / 2,
            0, 0, 0, 1);
          m.matrixWorldNeedsUpdate = true;
        }
        this.root.add(m); this.teles.set(t, m);
        return;
      }
      case 'heal': { const p = this.wpos(e.x, e.y); for (let i = 0; i < this.pc(20); i++) this.add.add({ x: p.x + rnd(-.4, .4), y: p.y + rnd(0, 1.5), z: p.z + rnd(-.2, .2), vx: 0, vy: rnd(.6, 1.6), vz: 0, life: .8, s: .25, c0: CP('#9ae08a'), c1: CP('#2a6a2a'), hdr: 2 }); return; }
      case 'kill': return;
      case 'bossSpawn': { const p = this.wpos(e.x, e.y); this.ring(p, .5, 4.5, ['#ff5a3a', '#7a1010', '#200404'], .9, { hdr: 2 }); this.dust(p, 30, { big: 2, col: '#4a3a44' }); this.debrisBurst(p, 20, true, 1.4); return; }
      case 'dispel': return;
    }
  }
  physicalImpact(e) {
    const p = this.wpos(e.x, e.y), r = e.radius * PX;
    const meteor = e.kind === 'meteor', stomp = e.kind === 'stomp', gal = e.kind === 'gal';
    const colors = meteor || gal ? ['#df6b4b', '#aa1e22', '#25060c']
      : e.T ? ['#fba666', '#9c251c', '#2c0b0b'] : ['#e4c7a4', '#9b795f', '#4c342a'];
    this.ring(p, .16, r, colors, meteor ? .73 : .34, { hdr: this.reduced ? 1 : 1.6 });
    this.dust(p, meteor ? 36 : stomp ? 20 : 11, { big: meteor ? 2.8 : 1.3, col: '#675249' });
    this.debrisBurst(p, meteor ? 27 : stomp ? 16 : 8, e.T, meteor ? 1.8 : 1.05);
    this.decal(p, r * 1.65, TX.crack(), meteor ? 4 : 1.8, { alpha: 1 });
    if (e.T || gal) this.decal(p, r * 1.65, TX.crackGlow(), 1.35,
      { add: true, color: '#b72c23', hdr: this.reduced ? 1.25 : 2.1, pulse: meteor && !this.reduced });
    if (gal) {
      this.ring(p, .25, r * 1.3, ['#a42b21', '#55141a'], .45, { hdr: 1.2 });
      this.dust(p, 15, { col: '#572026', big: 1.9 });
    }
    if (!meteor) return;
    // 충돌 표면은 그대로 유지하고 바닥의 어두운 분화구와 갈라진 테두리만 그린다.
    this.decal(p, r * 1.36, TX.softDot(), 4, { color: '#170c0e', alpha: .9 });
    this.ring(p, r * .23, r * 1.32, colors, .54, { delay: .075, hdr: 1.25 });
    this.ring(p, r * .33, r * .88, ['#835546', '#3b2420'], .8, { hdr: 1 });
    const sphere = new THREE.Mesh(this.domeGeo, new THREE.MeshBasicMaterial({
      color: '#71131d', opacity: .62, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    sphere.position.copy(p); sphere.renderOrder = 9;
    this.item(sphere, .71, k => {
      const size = r * (.24 + 1.08 * (1 - Math.pow(1 - k, 4)));
      sphere.scale.set(size, size * 1.06, size);
      sphere.material.opacity = (this.reduced ? .34 : .65) * (1 - k * k);
    });
    for (let i = 0; i < this.pc(23); i++) {
      const angle = rnd(0, Math.PI * 2), speed = rnd(2, 8);
      this.norm.add({ x: p.x, y: p.y + .14, z: p.z, vx: Math.cos(angle) * speed,
        vy: rnd(1.8, 4.8), vz: Math.sin(angle) * speed, life: rnd(.5, 1.05), s: rnd(.8, 1.9),
        c0: CP('#6b4340'), c1: CP('#2c2020'), a: .66, drag: .96, shrink: -1 });
    }
    this.flash = Math.max(this.flash, .35);
    this.heroLightPulse = this.reduced ? .3 : 1;
    const vertices = [];
    const bolts = this.pc(6);
    for (let i = 0; i < bolts; i++) {
      const a = i * Math.PI * 2 / bolts + rnd(-.1, .1);
      let last = [0, .22, 0];
      for (let j = 1; j <= 5; j++) {
        const d = j / 5 * r * .85;
        const next = [Math.cos(a) * d + rnd(-.37, .37), rnd(.16, .8), Math.sin(a) * d + rnd(-.37, .37)];
        vertices.push(...last, ...next); last = next;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    const boltsMesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: C('#e92e21').multiplyScalar(2.1), transparent: true, depthWrite: false }));
    boltsMesh.position.copy(p);
    this.item(boltsMesh, .36, k => { boltsMesh.material.opacity = (1 - k) * (this.reduced ? .42 : .5 + .5 * Math.cos(k * 23) ** 2); });
  }
  onFx(o) {
    if (o.k === 'ring') { const p = this.wpos(o.x, o.y); this.ring(p, o.r0 * PX, o.r1 * PX, o.col, o.life, { delay: Math.max(0, -o.t), hdr: 2.6 }); }
    else if (o.k === 'press') {
      const p = this.wpos(o.x, o.y);
      const dome = new THREE.Mesh(this.domeGeo, new THREE.MeshBasicMaterial({ color: C('#3a0a2a'), transparent: true, opacity: .5, depthWrite: false, side: THREE.DoubleSide }));
      dome.position.copy(p); dome.renderOrder = 10;
      this.item(dome, o.life, k => { const r = .3 + k * 80 * PX; dome.scale.set(r, r * .55, r); dome.material.opacity = .45 * (1 - k); });
      this.ring(p, .3, 80 * PX, ['#c080ff', '#5a0a10', '#07060a'], o.life, { hdr: 2 });
      this.ring(p, .2, 60 * PX, ['#ffffff', '#5a3a6a'], .5, { delay: .05, hdr: 1.5 });
      this.decal(p, 4.5, TX.crack(), 1.6, { alpha: .6 });
      this.dust(p, 14, { big: 1.5, col: '#3a3040' });
    } else if (o.k === 'shatter') {
      const p = this.wpos(o.x, o.y, 30);
      for (let i = 0; i < this.pc(16); i++) { const a = i / 16 * 6.28; this.add.add({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * 3, vy: rnd(-1, 2), vz: Math.sin(a) * 2, g: 4, life: .6, s: .22, c0: CP(i % 2 ? '#ff7a2a' : '#e0e0e8'), hdr: 2.5 }); }
    } else if (o.k === 'steam') {
      const p = this.wpos(o.x, o.y, 30);
      for (let i = 0; i < this.pc(14); i++) this.norm.add({ x: p.x + rnd(-.3, .3), y: p.y, z: p.z, vx: rnd(-.6, .6), vy: rnd(.6, 1.4), vz: rnd(-.3, .3), life: .8, s: .9, c0: CP('#6a6e78'), a: .5, shrink: -1 });
    } else if (o.k === 'runeflash') { this.flash = Math.max(this.flash, .5); }
    else if (o.k === 'col') {
      const T = o.T, p = this.wpos(o.x, o.y), H0 = (T ? 24 : 19) * (1 + o.i * .1) * PX * 1.55;
      const g = new THREE.Group(); g.position.copy(p);
      const mat = T ? this.rockMatT : this.rockMat;
      const shards = [[3, 1, 4], [-2, .85, 4], [-6, .55, 3], [7, .6, 3], [0, .4, 2]];
      for (const [dx, hm, w] of shards.slice(0, this.pc(5))) {
        const s = new THREE.Mesh(this.spikeGeo, mat); s.castShadow = true;
        s.position.set(dx * o.f * PX * 1.2, 0, rnd(-.12, .12)); s.userData.h = H0 * hm; s.userData.w = w * PX * 1.6; s.rotation.set(rnd(-.25, .25), rnd(0, 6), rnd(-.25, .25)); g.add(s);
      }
      this.item(g, o.life, k => {
        const hk = k < .2 ? k / .2 : Math.max(0, 1 - (k - .2) / .8 * 1.15);
        for (const s of g.children) s.scale.set(s.userData.w, Math.max(.001, s.userData.h * hk), s.userData.w);
      }, { delay: Math.max(0, -o.t) });
      this.ring(p, .1, .9, T ? ['#ffb060', '#ff5a2a', '#3a0a0a'] : ['#e6dfcc', '#8a8470'], .35, { delay: Math.max(0, -o.t), hdr: 1.6 });
    }
  }
  update(dt, sim) {
    for (const it of this.items) {
      it.t += dt; if (it.t < 0) continue; it.obj.visible = true;
      const k = Math.min(1, it.t / it.life); it.update(k);
    }
    this.items = this.items.filter(it => { if (it.t >= it.life) { this.release(it.obj); return false; } return true; });
    // 텔레그래프 진행도
    for (const [t, m] of this.teles) {
      m.material.uniforms.uP.value = Math.min(1, t.t / t.dur);
      if (t.t >= t.dur + .1 || !sim.S.teles.includes(t)) { this.release(m); this.teles.delete(t); }
    }
    this.add.update(dt); this.norm.update(dt);
    // 파편
    const D = this.debris, o = this.debrisTransform; let a = 0, b = 0;
    for (const d of D) {
      d.t += dt; d.vy -= 18 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.rx += d.vr * dt;
      if (d.y < d.floor + .05) { d.y = d.floor + .05; d.vy *= -.35; d.vx *= .6; d.vz *= .6; d.vr *= .6; }
      const f = d.t / d.life, s = d.s * (f > .75 ? 1 - (f - .75) / .25 : 1);
      o.position.set(d.x, d.y, d.z); o.rotation.set(d.rx, d.ry, d.rx * .7); o.scale.setScalar(Math.max(.001, s)); o.updateMatrix();
      if (d.T) { if (b < 100) this.debrisMeshT.setMatrixAt(b++, o.matrix); } else if (a < 160) this.debrisMesh.setMatrixAt(a++, o.matrix);
    }
    this.debris = D.filter(d => d.t < d.life);
    this.debrisMesh.count = a; this.debrisMeshT.count = b;
    this.debrisMesh.instanceMatrix.needsUpdate = true; this.debrisMeshT.instanceMatrix.needsUpdate = true;
    this.flash = Math.max(0, this.flash - dt * 3); this.heroLightPulse = Math.max(0, this.heroLightPulse - dt * 1.5);
  }
}
