/* =========================================================
   렌더 엔진 — WebGL 렌더러, 후처리, 품질 단계, 프레임 측정
   ========================================================= */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GradeShader } from './shaders.js';
import { releaseShadow, targetBytes } from './world-cache.js';

export const PRESETS = {
  low: { label: '저사양', res: .5, shadow: 'off', bloom: false, dof: false, dofMode: 0, reflect: 'off', post: false, particles: .35, lights: 3 },
  mid: { label: '중간', res: .7, shadow: 'mid', bloom: true, dof: true, dofMode: 1, reflect: 'half', post: true, particles: .7, lights: 6 },
  high: { label: '고품질', res: 1, shadow: 'high', bloom: true, dof: true, dofMode: 2, reflect: 'full', post: true, particles: 1, lights: 12 },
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
    this.grade = { uniforms: THREE.UniformsUtils.clone(GradeShader.uniforms) };
    this.grade.uniforms.toneMappingExposure = { value: r.toneMappingExposure };
    this.bloomStrength = .42;
    this.bloomThreshold = .9;
    this.bloomRadius = .4;
    this.q = { ...PRESETS.mid };
    this.renderScale = 1;
    this.renderSerial = 0;
    this.frames = new Float32Array(600); this.fi = 0; this.fcount = 0;
    this.maxDpr = Math.min(2, window.devicePixelRatio || 1);
    this.contextLost = false;
    canvas.addEventListener('webglcontextlost', e => {
      e.preventDefault();
      this.contextLost = true;
      this.resetStats();
      this.releasePost();
      this.onContextLost?.();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      r.info.autoReset = false;
      this.onContextRestored?.();
    });
  }

  get pixelRatio() { return Math.max(.4, this.maxDpr * this.q.res * this.renderScale); }
  setPixelRatio() {
    if (this.renderer.getPixelRatio() !== this.pixelRatio) this.renderer.setPixelRatio(this.pixelRatio);
    if (this.composer) this.composer.setPixelRatio(this.pixelRatio);
  }
  setRenderScale(scale) {
    if (this.renderScale === scale) return;
    this.renderScale = scale;
    this.setPixelRatio();
    this.resize(this.size.w, this.size.h);
    this.resetStats();
  }
  resetStats() { this.fi = this.fcount = 0; }

  preparePost() {
    if (!this.q.post || this.contextLost) { this.releasePost(); return; }
    if (!this.composer) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.renderTarget1.depthBuffer = false;
      if (this.renderer.capabilities.isWebGL2) {
        const rb = this.composer.readBuffer;
        const depthTex = new THREE.DepthTexture(Math.max(1, rb.width), Math.max(1, rb.height), THREE.UnsignedIntType);
        depthTex.minFilter = THREE.NearestFilter;
        depthTex.magFilter = THREE.NearestFilter;
        rb.depthTexture = depthTex;
        this.sceneDepthTex = depthTex;
      }
      this.renderPass = new RenderPass(null, this.camera);
      const { name, vertexShader, fragmentShader } = GradeShader;
      // v4.5.3: 톤 매핑·sRGB 출력은 grade 패스가 직접 한다 (OutputPass 제거 — 전체 화면 패스 1회 절약, 결과 동일)
      const gradeMat = new THREE.ShaderMaterial({
        name, vertexShader, fragmentShader, uniforms: this.grade.uniforms,
        defines: { GRADE_OUTPUT: '', ACES_FILMIC_TONE_MAPPING: '', SRGB_TRANSFER: '' },
      });
      this.gradePass = new ShaderPass(gradeMat);
      this.gradePass.needsSwap = false;   // 마지막 패스(화면 직접 출력)이므로 readBuffer/depthTexture 일관 유지
      for (const pass of [this.renderPass, this.gradePass]) this.composer.addPass(pass);
    }
    if (this.q.bloom && !this.bloom) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), this.bloomStrength, .4, .9);
      for (const target of this.bloomTargets()) target.depthBuffer = false;
      this.composer.insertPass(this.bloom, 1);
    } else if (!this.q.bloom && this.bloom) {
      this.composer.removePass(this.bloom);
      this.releaseBloom();
    }
  }

  bloomTargets() {
    const b = this.bloom;
    return b ? [b.renderTargetBright, ...b.renderTargetsHorizontal, ...b.renderTargetsVertical] : [];
  }

  releaseBloom() {
    if (!this.bloom) return;
    // The bundled pass disposes blur/composite materials but omits its bright extraction material.
    this.bloom.materialHighPassFilter.dispose();
    this.bloom.dispose();
    this.bloom = null;
  }

  releasePost() {
    if (!this.composer) return;
    this.releaseBloom();
    this.gradePass.dispose();
    this.sceneDepthTex?.dispose();
    this.sceneDepthTex = null;
    this.composer.dispose();
    this.composer = this.renderPass = this.bloom = this.gradePass = null;
    this.grade.uniforms.tDiffuse.value = null;
    this.grade.uniforms.tDepth.value = null;
    this.grade.uniforms.uUseDepth.value = 0;
  }

  apply(q, worlds, restored = false) {
    const prevShadow = this.q.shadow;
    this.q = { ...this.q, ...q };
    this.preparePost();
    this.setPixelRatio();
    this.resize(this.size.w, this.size.h);
    const r = this.renderer;
    const sh = SHADOW_SIZES[this.q.shadow];
    r.shadowMap.enabled = sh > 0;
    r.shadowMap.type = this.q.shadow === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.grade.uniforms.uDof.value = this.q.dof ? 1 : 0;
    this.grade.uniforms.uDofMode.value = this.q.dof ? (this.q.dofMode ?? (this.q.res >= .9 ? 2 : 1)) : 0;
    for (const W of worlds) this.applyWorld(W, prevShadow !== this.q.shadow, restored);
  }

  applyReflection(entry, restored) {
    const { R, fb, prio } = entry;
    const on = this.q.reflect === 'full' || (this.q.reflect === 'half' && prio <= 1);
    R.visible = on; fb.visible = !on;
    if (!R.getRenderTarget) {
      // A shared surface must not sample the texture while its reflector is writing to it.
      if (entry.shared) R.layers.set(1);
      return;
    }
    const target = R.getRenderTarget();
    if (!entry.drawReflection) {
      entry.drawReflection = R.onBeforeRender;
      R.onBeforeRender = (renderer, scene, camera, ...args) => {
        if (camera !== this.camera) return;
        const now = performance.now();
        if (now - entry.lastReflection < entry.reflectionInterval - .5) return;
        const previous = entry.reflectionView;
        // Reuse a single frame between captures when the camera pose and lens are stable.
        if (previous && this.renderSerial === previous.frame + 1 &&
            previous.projection.equals(camera.projectionMatrix) &&
            previous.position.distanceToSquared(camera.position) < .35 ** 2 &&
            1 - Math.abs(previous.rotation.dot(camera.quaternion)) < .000018) return;
        entry.drawReflection.call(R, renderer, scene, camera, ...args);
        entry.lastReflection = now;
        const captured = entry.reflectionView ??= {
          projection: new THREE.Matrix4(), position: new THREE.Vector3(), rotation: new THREE.Quaternion(),
        };
        captured.frame = this.renderSerial;
        captured.projection.copy(camera.projectionMatrix);
        captured.position.copy(camera.position);
        captured.rotation.copy(camera.quaternion);
      };
    }
    const size = this.q.reflect === 'full' ? 512 : 256;
    if (entry.reflectionOn && !on) target.dispose();
    if (on && (target.width !== size || !entry.reflectionOn || restored)) {
      target.setSize(size, size);
      entry.lastReflection = -Infinity;
      entry.reflectionView = null;
    }
    entry.reflectionOn = on;
    entry.reflectionInterval = this.q.reflect === 'full' ? 1000 / 60 : 1000 / 15;
  }

  applyWorld(W, shadowChanged, restored = false) {
    const sh = SHADOW_SIZES[this.q.shadow];
    if (W.moon) {
      W.moon.castShadow = sh > 0;
      if (sh && W.moon.shadow.mapSize.x !== sh) {
        releaseShadow(W.moon.shadow);
        W.moon.shadow.mapSize.set(sh, sh);
      }
    }
    if (!sh || restored) W.scene.traverse(o => { if (o.shadow) releaseShadow(o.shadow); });
    // Existing light placement and intensity are preserved.
    const pts = [...W.points].sort((a, b) => a.userData.prio - b.userData.prio);
    pts.forEach((l, i) => { l.visible = i < this.q.lights || l.userData.always; });
    W._lightFocus = null;
    for (const entry of W.reflectors) this.applyReflection(entry, restored);
    for (const p of W.particles) {
      const n = Math.round(p.userData.max * this.q.particles);
      p.geometry.setDrawRange(0, Math.max(4, n));
      if (p.material.uniforms.uPR) p.material.uniforms.uPR.value = this.pixelRatio;
    }
    if (shadowChanged) W.scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
  }

  /** 동적 근거리 점광원 선택 — 활성 개수를 this.q.lights 로 고정해 구역별 가로등·문등을 켠다 */
  updatePointLights(W, pos) {
    if (!W?.points?.length || W.points.length <= this.q.lights) return;
    const prev = W._lightFocus;
    if (prev && prev.distanceToSquared(pos) < 2.25) return;
    W._lightFocus = (prev || new THREE.Vector3()).copy(pos);
    const ranked = W.points.map(l => {
      const d = Math.hypot(l.position.x - pos.x, l.position.z - pos.z);
      const score = d + (l.userData.prio - 2) * 2.5 - (l.userData.prio <= 1 && d < 20 ? 12 : 0);
      return [l, score];
    }).sort((a, b) => a[1] - b[1]);
    ranked.forEach(([l], i) => { l.visible = i < this.q.lights || l.userData.always; });
  }

  resize(w, h) {
    this.size = { w, h };
    this.renderer.setSize(w, h, false); this.composer?.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.bloom?.setSize(Math.round(w * this.pixelRatio / 2), Math.round(h * this.pixelRatio / 2));
    this.grade.uniforms.uRes.value.set(w * this.pixelRatio, h * this.pixelRatio);
  }

  postStats() {
    if (!this.composer) return { count: 0, estimatedBytes: 0 };
    const targets = [this.composer.renderTarget1, this.composer.renderTarget2, ...this.bloomTargets()];
    return { count: targets.length, estimatedBytes: targets.reduce((sum, t) => sum + targetBytes(t), 0) };
  }

  render(scene) {
    if (this.contextLost) return;
    this.renderSerial++;
    this.renderer.info.reset();
    if (this.composer) {
      this.renderPass.scene = scene;
      if (this.bloom) {
        this.bloom.strength = this.bloomStrength;
        this.bloom.threshold = this.bloomThreshold;
        this.bloom.radius = this.bloomRadius;
      }
      const depthTex = this.composer.readBuffer?.depthTexture || null;
      this.grade.uniforms.tDepth.value = depthTex;
      this.grade.uniforms.uUseDepth.value = depthTex ? 1 : 0;
      this.grade.uniforms.uNear.value = this.camera.near;
      this.grade.uniforms.uFar.value = this.camera.far;
      this.composer.render();
    } else this.renderer.render(scene, this.camera);
  }
  /** 프레임 시간 기록 (ms) */
  tick(ms) {
    if (!(ms > 0 && Number.isFinite(ms))) return;
    this.frames[this.fi] = ms;
    this.fi = (this.fi + 1) % this.frames.length;
    this.fcount = Math.min(this.frames.length, this.fcount + 1);
  }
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
