/* =========================================================
   렌더 엔진 — WebGL 렌더러, 후처리, 품질 단계, 프레임 측정
   ========================================================= */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GradeShader } from './shaders.js';

export const PRESETS = {
  low: { label: '저사양', res: .5, shadow: 'off', bloom: false, dof: false, reflect: 'off', post: false, particles: .35, lights: 3 },
  mid: { label: '중간', res: .7, shadow: 'mid', bloom: true, dof: true, reflect: 'half', post: true, particles: .7, lights: 6 },
  high: { label: '고품질', res: 1, shadow: 'high', bloom: true, dof: true, reflect: 'full', post: true, particles: 1, lights: 12 },
};
export const SHADOW_SIZES = { off: 0, low: 512, mid: 1024, high: 2048 };

export class Engine {
  constructor(canvas, stage) {
    this.canvas = canvas; this.stage = stage;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.4;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.info.autoReset = false;
    this.camera = new THREE.PerspectiveCamera(30, 390 / 844, .5, 260);
    this.camera.layers.enable(1);   // 레이어 1 = 반사에서 제외되는 장식(입자·꽃)
    this.size = { w: 390, h: 844 };
    this.composer = new EffectComposer(r);
    this.renderPass = new RenderPass(new THREE.Scene(), this.camera);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(195, 422), .42, .4, .9);
    this.grade = new ShaderPass(GradeShader);
    // v4.5.2: 톤 매핑·sRGB 출력은 grade 패스가 직접 한다 (OutputPass 제거 — 전체 화면 패스 1회 절약, 결과 동일)
    this.grade.material.defines.GRADE_OUTPUT = ''; this.grade.material.defines.ACES_FILMIC_TONE_MAPPING = ''; this.grade.material.defines.SRGB_TRANSFER = '';
    this.grade.uniforms.toneMappingExposure = { value: r.toneMappingExposure };
    this.composer.addPass(this.renderPass); this.composer.addPass(this.bloom); this.composer.addPass(this.grade);
    this.q = { ...PRESETS.mid };
    this.frames = new Float32Array(600); this.fi = 0; this.fcount = 0;
    this.maxDpr = Math.min(2, window.devicePixelRatio || 1);
  }
  get pixelRatio() { return Math.max(.4, this.maxDpr * this.q.res); }
  setPixelRatio() { this.renderer.setPixelRatio(this.pixelRatio); this.composer.setPixelRatio(this.pixelRatio); }
  apply(q, worlds) {
    const prevShadow = this.q.shadow;
    this.q = { ...this.q, ...q };
    this.setPixelRatio();
    this.resize(this.size.w, this.size.h);
    const r = this.renderer;
    const sh = SHADOW_SIZES[this.q.shadow];
    r.shadowMap.enabled = sh > 0; r.shadowMap.type = this.q.shadow === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.bloom.enabled = this.q.bloom; this.grade.uniforms.uDof.value = this.q.dof ? 1 : 0;
    for (const W of worlds) this.applyWorld(W, prevShadow !== this.q.shadow);
  }
  applyWorld(W, shadowChanged) {
    const sh = SHADOW_SIZES[this.q.shadow];
    if (W.moon && sh) { W.moon.castShadow = true; if (W.moon.shadow.mapSize.x !== sh) { W.moon.shadow.mapSize.set(sh, sh); if (W.moon.shadow.map) { W.moon.shadow.map.dispose(); W.moon.shadow.map = null; } } }
    else if (W.moon) W.moon.castShadow = false;
    // 점광원 예산 (우선순위 순). 영웅 광원 등 동적 광원은 항상 켜 둔다.
    const pts = [...W.points].sort((a, b) => a.userData.prio - b.userData.prio);
    pts.forEach((l, i) => { l.visible = i < this.q.lights || l.userData.always; });
    for (const { R, fb, prio } of W.reflectors) {
      const on = this.q.reflect === 'full' || (this.q.reflect === 'half' && prio <= 1); R.visible = on; fb.visible = !on;
      const s = this.q.reflect === 'full' ? 1 : .5;
      if (R.getRenderTarget) R.getRenderTarget().setSize(Math.round(512 * s), Math.round(512 * s));   // 공유 수면(분수)은 렌더 타깃이 없다
    }
    for (const p of W.particles) { const n = Math.round(p.userData.max * this.q.particles); p.geometry.setDrawRange(0, Math.max(4, n)); if (p.material.uniforms.uPR) p.material.uniforms.uPR.value = this.pixelRatio; }
    if (shadowChanged) W.scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
  }
  resize(w, h) {
    this.size = { w, h };
    this.renderer.setSize(w, h, false); this.composer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.bloom.setSize(Math.round(w * this.pixelRatio / 2), Math.round(h * this.pixelRatio / 2));
    this.grade.uniforms.uRes.value.set(w * this.pixelRatio, h * this.pixelRatio);
  }
  render(scene) {
    this.renderer.info.reset();
    if (this.q.post) { this.renderPass.scene = scene; this.composer.render(); }
    else this.renderer.render(scene, this.camera);
  }
  /** 프레임 시간 기록 (ms) */
  tick(ms) { this.frames[this.fi] = ms; this.fi = (this.fi + 1) % this.frames.length; this.fcount = Math.min(this.frames.length, this.fcount + 1); }
  stats(windowN = 120) {
    const n = Math.min(this.fcount, windowN); if (!n) return null;
    const arr = []; for (let i = 0; i < n; i++) arr.push(this.frames[(this.fi - 1 - i + this.frames.length) % this.frames.length]);
    return summarize(arr);
  }
}
export function summarize(arr) {
  const s = [...arr].sort((a, b) => a - b), n = s.length, sum = s.reduce((a, b) => a + b, 0);
  const pct = p => s[Math.min(n - 1, Math.floor(p * n))];
  const worst = s.slice(Math.floor(n * .99)); const low1 = 1000 / (worst.reduce((a, b) => a + b, 0) / Math.max(1, worst.length));
  return { frames: n, avgFps: 1000 / (sum / n), avgMs: sum / n, medMs: pct(.5), p95Ms: pct(.95), maxMs: s[n - 1], low1Fps: low1, under30: s.filter(v => v > 1000 / 30 + .5).length / n };
}
