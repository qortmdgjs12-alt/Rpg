/* HD-2D v4.4.4 — 앞쪽 가림 페이드.
   world.js 가 등록한 가림 그룹(건물·나무·기둥)만 대상으로, 카메라 → 캐릭터 머리/몸통 광선이 실제로 가로막힐 때만
   그 그룹을 반투명하게 만든다. 공유 재질은 바꾸지 않고 메시별 복제 재질로 바꿔 끼운 뒤, 불투명으로 돌아오면 원래 재질을 되돌린다.
   충돌·공격 판정과 무관하다. */
import * as THREE from 'three';

const CHECK_HZ = 8;          // 5~10Hz
const FADE_SECONDS = .2;     // 0.15~0.25초 보간
const _box = new THREE.Box3(), _v = new THREE.Vector3(), _dir = new THREE.Vector3();

export class OcclusionFader {
  constructor() { this.ray = new THREE.Raycaster(); this.groups = []; this.t = 0; this.minAlpha = .38; }
  setWorld(W) {
    this.reset();
    this.groups = (W?.occluders || []).map(root => {
      const meshes = []; root.traverse(o => { if (o.isMesh && !o.isInstancedMesh) meshes.push(o); });
      root.updateMatrixWorld(true);
      return { root, meshes, box: new THREE.Box3().setFromObject(root), alpha: 1, hit: false, blockTime: 0, swapped: false };
    });
  }
  /** 맵 전환 시: 원래 재질 복구 + 복제 재질 해제 */
  reset() {
    for (const g of this.groups) this.restore(g, true);
    this.groups = [];
  }
  swap(g) {
    for (const m of g.meshes) {
      const src = m.userData.fadeSource || m.material;
      if (Array.isArray(src)) continue;
      m.userData.fadeSource = src;
      if (!m.userData.fadeMat) {
        const c = src.clone();
        c.onBeforeCompile = src.onBeforeCompile;
        c.customProgramCacheKey = src.customProgramCacheKey;
        c.transparent = true; c.depthWrite = false;   // 원본은 그대로 둔다
        m.userData.fadeMat = c;
      }
      m.material = m.userData.fadeMat;
    }
    g.swapped = true;
  }
  restore(g, dispose = false) {
    for (const m of g.meshes) {
      if (m.userData.fadeSource) m.material = m.userData.fadeSource;
      if (dispose && m.userData.fadeMat) { m.userData.fadeMat.dispose(); delete m.userData.fadeMat; delete m.userData.fadeSource; }
    }
    g.swapped = false;
  }
  /**
   * cam: 카메라, focus: 캐릭터 발밑 world 좌표, low: 저사양, inCombat: 전투 중 여부
   * v4.7.1: 전경 벽·지붕·기둥·나무가 발·바닥·짧은 통과를 자연스럽게 가리도록 허용(실루엣 패스로 가독성 유지).
   *         상반신이 장시간(0.55초) 가려지거나 전투 중(0.08초) 가려질 때만 부분 투명 처리한다.
   */
  update(dt, cam, focus, low = false, inCombat = false) {
    if (!this.groups.length || !focus) return;
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 1 / CHECK_HZ;
      for (const g of this.groups) g.hit = false;
      for (const h of [1.42, .88]) {   // 머리·상체 중심 검사 (발·바닥 일부 가림은 전경 연출로 허용)
        _v.set(focus.x, focus.y + h, focus.z);
        _dir.subVectors(_v, cam.position); const far = _dir.length(); _dir.normalize();
        this.ray.set(cam.position, _dir); this.ray.far = far - .35;
        for (const g of this.groups) {
          if (g.hit || !this.ray.ray.intersectBox(_box.copy(g.box), _v)) continue;
          if (_v.distanceTo(cam.position) > far) continue;
          if (this.ray.intersectObjects(g.meshes, false).length) g.hit = true;
        }
      }
    }
    const dwell = inCombat ? .08 : .55;
    const min = low ? .72 : (inCombat ? .42 : .54), k = Math.min(1, dt / FADE_SECONDS);
    for (const g of this.groups) {
      if (g.hit) g.blockTime = Math.min(2, (g.blockTime || 0) + dt);
      else g.blockTime = Math.max(0, (g.blockTime || 0) - dt * 3);
      const want = (g.hit && g.blockTime >= dwell) ? min : 1;
      if (Math.abs(g.alpha - want) < .002 && !g.swapped && want === 1) continue;
      g.alpha += (want - g.alpha) * k + Math.sign(want - g.alpha) * Math.min(Math.abs(want - g.alpha), k * .05);
      if (g.alpha < .995) {
        if (!g.swapped) this.swap(g);
        for (const m of g.meshes) if (m.userData.fadeMat) m.userData.fadeMat.opacity = (m.userData.fadeSource.opacity ?? 1) * g.alpha;
      } else if (g.swapped) { g.alpha = 1; this.restore(g); }
    }
  }
  get fading() { return this.groups.filter(g => g.swapped).length; }
}
