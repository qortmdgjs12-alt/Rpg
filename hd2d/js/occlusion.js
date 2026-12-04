/* HD-2D v4.8.2 — 앞쪽 가림 페이드 (일반 가림 그룹 + InstancedMesh 개별 나무 가림 해소).
   - 일반 가림 그룹(건물·기둥·랜드마크): 카메라 → 캐릭터 광선이 가로막힐 때 복제 재질로 반투명화 후 복구.
   - InstancedMesh 나무(달그림자 숲 등): 기존 인스턴싱·LOD·모바일 최적화를 유지한 채
     per-instance instanceColor.r(vOccFade) + Interleaved Gradient Noise 디더로 시야를 가리는 개별 나무만
     부드럽게 투명화하고 통과 후 원래 불투명으로 복구한다. 충돌·공격 판정과 무관하다. */
import * as THREE from 'three';

const CHECK_HZ = 8;               // 일반 메시 그룹 레이캐스트 주기
const FADE_SECONDS = .2;          // 일반 메시 보간 시간
const INST_FADE_OUT_SEC = .16;    // 개별 나무 투명화 속도 (빠르고 부드럽게)
const INST_FADE_IN_SEC = .24;     // 통과 후 복구 속도 (자연스럽게 복원)
const INST_DWELL_SEC = .025;      // 나무 진입 반응 지연
const INST_RELEASE_SEC = .06;     // 수관 가장자리 깜빡임 방지 히스테리시스
const _box = new THREE.Box3(), _v = new THREE.Vector3(), _dir = new THREE.Vector3();

// 캐릭터 시야 검사 오프셋 (머리·상체·하체 + 좌우 어깨 여유)
const TREE_TARGETS = [
  [0, 1.55, 0],
  [0, 0.95, 0],
  [0, 0.35, 0],
  [-0.45, 0.95, 0],
  [0.45, 0.95, 0],
];

/**
 * InstancedMesh 개별 나무 가림 페이드용 셰이더 패치.
 * - instanceColor 가 부여된 나무 InstancedMesh(USE_INSTANCING_COLOR)에만 동작한다.
 * - 동일 재질을 공유하는 비인스턴스 메시나 작은 풀(instanceColor 없음)에는 영향이 없다.
 * - softFoliage 등 기존 onBeforeCompile 패치와 안전하게 합성된다.
 */
export function patchInstancedOcclusion(material) {
  if (!material || material.userData._instOccPatched) return material;
  material.userData._instOccPatched = true;
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = (sh, renderer) => {
    prevCompile?.call(material, sh, renderer);
    sh.vertexShader = 'varying float vOccFade;\nvarying float vOccLocalY;\n' +
      sh.vertexShader.replace('#include <color_vertex>', `
        #if defined( USE_COLOR_ALPHA )
          vColor = vec4( 1.0 );
        #elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
          vColor = vec3( 1.0 );
        #endif
        #ifdef USE_COLOR
          vColor *= color;
        #endif
        #ifdef USE_INSTANCING_COLOR
          vOccFade = instanceColor.r;
        #else
          vOccFade = 1.0;
        #endif
        vOccLocalY = position.y;
      `);
    sh.fragmentShader = 'varying float vOccFade;\nvarying float vOccLocalY;\n' +
      sh.fragmentShader.replace('#include <clipping_planes_fragment>', `
        #include <clipping_planes_fragment>
        if (vOccFade < 0.995) {
          float occEff = mix(max(vOccFade, 0.32), vOccFade, smoothstep(0.18, 1.05, vOccLocalY));
          float occNoise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (occNoise >= occEff) discard;
        }
      `);
  };
  material.customProgramCacheKey = () => (prevKey ? prevKey.call(material) : '') + '+inst-occ';
  material.needsUpdate = true;
  return material;
}

/** 선분 A→B 가 AABB [minX,minY,minZ,maxX,maxY,maxZ] 를 관통하는지 검사 (할당 없음, t∈[0, maxT]) */
function segmentIntersectsBox(ax, ay, az, bx, by, bz, b, pad = 0, maxT = 0.995) {
  let tmin = 0, tmax = maxT;
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  // X
  if (Math.abs(dx) < 1e-7) {
    if (ax < b[0] - pad || ax > b[3] + pad) return false;
  } else {
    const inv = 1 / dx;
    let t1 = (b[0] - pad - ax) * inv, t2 = (b[3] + pad - ax) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }
  // Y
  if (Math.abs(dy) < 1e-7) {
    if (ay < b[1] - pad || ay > b[4] + pad) return false;
  } else {
    const inv = 1 / dy;
    let t1 = (b[1] - pad - ay) * inv, t2 = (b[4] + pad - ay) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }
  // Z
  if (Math.abs(dz) < 1e-7) {
    if (az < b[2] - pad || az > b[5] + pad) return false;
  } else {
    const inv = 1 / dz;
    let t1 = (b[2] - pad - az) * inv, t2 = (b[5] + pad - az) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }
  return tmax >= 0 && tmin <= maxT;
}

/**
 * 선분 A(카메라)→B(캐릭터) 가 수관 타원체 [cx,cy,cz,rx,ry,rz] 를 가로막는지 검사한다.
 * 캐릭터 뒤쪽(카메라보다 먼 쪽) 나무는 건드리지 않고, 시선 경로 위 또는 직전 상단 수관만 검출한다.
 */
function segmentHitsEllipsoid(ax, ay, az, bx, by, bz, e) {
  const rx = e[3], ry = e[4], rz = e[5];
  if (rx <= 1e-4 || ry <= 1e-4 || rz <= 1e-4) return false;
  const ocx = (ax - e[0]) / rx, ocy = (ay - e[1]) / ry, ocz = (az - e[2]) / rz;
  const dx = (bx - ax) / rx, dy = (by - ay) / ry, dz = (bz - az) / rz;
  const a = dx * dx + dy * dy + dz * dz;
  if (a < 1e-8) return false;
  const halfB = ocx * dx + ocy * dy + ocz * dz;
  const c = ocx * ocx + ocy * ocy + ocz * ocz - 1;
  const disc = halfB * halfB - a * c;
  if (disc < 0) return false;
  const sqrtD = Math.sqrt(disc);
  const tEnter = (-halfB - sqrtD) / a;
  const tExit = (-halfB + sqrtD) / a;
  // 진입점이 캐릭터 앞쪽(tEnter < 0.985)이고 출구점이 카메라 앞(tExit > 0.02)이면 실제로 시선을 가린다.
  return tEnter < 0.985 && tExit > 0.02;
}

const LOCAL_CUTOUT_RADIUS = 2.5;  // ART_DIRECTION §4: 캐릭터 중심 반경 2.5m 국소 디더 컷아웃

/**
 * 마을 건물 등 일반 가림 그룹용 국소 디더 컷아웃 패치.
 * 건물 전체를 반투명 유령화하는 대신, 카메라→캐릭터 시선 상의 캐릭터 앞쪽 반경 ~2.5m만
 * Interleaved Gradient Noise 디더로 열어 건물 외벽의 불투명 질감과 깊이 버퍼를 유지한다.
 */
export function patchLocalCutout(material, uniforms) {
  if (!material || material.userData._localCutoutPatched) return material;
  material.userData._localCutoutPatched = true;
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = (sh, renderer) => {
    prevCompile?.call(material, sh, renderer);
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = 'varying vec3 vCutWorld;\n' +
      sh.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vCutWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
      `);
    sh.fragmentShader = 'uniform vec3 uCutHero;\nuniform vec3 uCutCam;\nuniform float uCutRadius;\nuniform float uCutStrength;\nvarying vec3 vCutWorld;\n' +
      sh.fragmentShader.replace('#include <clipping_planes_fragment>', `
        #include <clipping_planes_fragment>
        if (uCutStrength > 0.005) {
          vec3 camToHero = uCutHero - uCutCam;
          float rayLen = max(0.001, length(camToHero));
          vec3 rayDir = camToHero / rayLen;
          float proj = dot(vCutWorld - uCutCam, rayDir);
          // 카메라와 캐릭터 사이(캐릭터 앞쪽)에 있는 프래그먼트만 국소 컷아웃
          if (proj > 0.25 && proj < rayLen + 0.35) {
            vec3 closest = uCutCam + rayDir * clamp(proj, 0.0, rayLen);
            float rayDist = length(vCutWorld - closest);
            float heroDist = length(vCutWorld - uCutHero);
            float r = min(heroDist, rayDist * 1.12);
            float mask = (1.0 - smoothstep(uCutRadius * 0.48, uCutRadius, r)) * uCutStrength;
            if (mask > 0.01) {
              float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
              if (dither < mask * 0.92) discard;
            }
          }
        }
      `);
  };
  material.customProgramCacheKey = () => (prevKey ? prevKey.call(material) : '') + '+local-cutout';
  material.needsUpdate = true;
  return material;
}

export class OcclusionFader {
  constructor() {
    this.ray = new THREE.Raycaster();
    this.groups = [];
    this.instancedChunks = [];
    this.t = 0;
    this.minAlpha = .38;
    this.safeMap = true;
    this._instancedFading = 0;
    this.cutHero = new THREE.Vector3();
    this.cutCam = new THREE.Vector3();
  }

  setWorld(W) {
    this.reset();
    this.safeMap = !!W?.map?.safe;
    this.groups = (W?.occluders || []).map(root => {
      const meshes = []; root.traverse(o => { if (o.isMesh && !o.isInstancedMesh) meshes.push(o); });
      root.updateMatrixWorld(true);
      return {
        root, meshes, box: new THREE.Box3().setFromObject(root),
        alpha: 1, hit: false, blockTime: 0, swapped: false,
        cutUniforms: {
          uCutHero: { value: this.cutHero },
          uCutCam: { value: this.cutCam },
          uCutRadius: { value: LOCAL_CUTOUT_RADIUS },
          uCutStrength: { value: 0 },
        },
      };
    });
    this.instancedChunks = (W?.instancedOccluders || []).map(chunk => {
      const b = chunk.bounds;
      return {
        boxArr: [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z],
        meshes: chunk.meshes,
        items: chunk.items.map(it => ({
          canopy: it.canopy,
          trunk: it.trunk,
          alpha: 1,
          blockTime: 0,
          clearTime: 1,
          hit: false,
        })),
        activeCount: 0,
      };
    });
  }

  /** 맵 전환 시: 원래 재질 및 인스턴스 불투명도 복구 + 복제 재질 해제 */
  reset() {
    for (const g of this.groups) this.restore(g, true);
    this.groups = [];
    for (const chunk of this.instancedChunks) {
      let dirty = false;
      for (let i = 0; i < chunk.items.length; i++) {
        if (chunk.items[i].alpha < 0.999) {
          chunk.items[i].alpha = 1;
          for (const m of chunk.meshes) {
            if (m.instanceColor) m.instanceColor.array[i * 3] = 1;
          }
          dirty = true;
        }
      }
      if (dirty) {
        for (const m of chunk.meshes) if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
    }
    this.instancedChunks = [];
    this._instancedFading = 0;
  }

  swap(g) {
    const useCutout = this.safeMap;
    for (const m of g.meshes) {
      const src = m.userData.fadeSource || m.material;
      if (Array.isArray(src)) continue;
      m.userData.fadeSource = src;
      if (!m.userData.fadeMat) {
        const c = src.clone();
        c.onBeforeCompile = src.onBeforeCompile;
        c.customProgramCacheKey = src.customProgramCacheKey;
        if (useCutout) {
          // 불투명 외벽 유지 + 캐릭터 반경 2.5m만 국소 디더 컷아웃
          patchLocalCutout(c, g.cutUniforms);
        } else {
          c.transparent = true; c.depthWrite = false;   // 원본은 그대로 둔다
        }
        m.userData.fadeMat = c;
      }
      m.material = m.userData.fadeMat;
    }
    g.swapped = true;
  }

  restore(g, dispose = false) {
    if (g.cutUniforms) g.cutUniforms.uCutStrength.value = 0;
    for (const m of g.meshes) {
      if (m.userData.fadeSource) m.material = m.userData.fadeSource;
      if (dispose && m.userData.fadeMat) { m.userData.fadeMat.dispose(); delete m.userData.fadeMat; delete m.userData.fadeSource; }
    }
    g.swapped = false;
  }

  updateInstanced(dt, cam, focus, low, inCombat) {
    if (!this.instancedChunks.length) { this._instancedFading = 0; return; }
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
    const fx = focus.x, fy = focus.y, fz = focus.z;
    const minAlpha = low ? 0.24 : (inCombat ? 0.15 : 0.18);
    const outRate = Math.min(1, dt / INST_FADE_OUT_SEC);
    const inRate = Math.min(1, dt / INST_FADE_IN_SEC);
    let totalFading = 0;

    for (const chunk of this.instancedChunks) {
      const chunkNear = segmentIntersectsBox(cx, cy, cz, fx, fy + 1.0, fz, chunk.boxArr, 0.75, 1.02);
      if (!chunkNear && chunk.activeCount === 0) continue;

      let dirty = false;
      let active = 0;
      const items = chunk.items;

      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        let hit = false;
        if (chunkNear) {
          for (let k = 0; k < TREE_TARGETS.length; k++) {
            const off = TREE_TARGETS[k];
            const tx = fx + off[0], ty = fy + off[1], tz = fz + off[2];
            if ((it.canopy && segmentHitsEllipsoid(cx, cy, cz, tx, ty, tz, it.canopy)) ||
                (it.trunk && segmentIntersectsBox(cx, cy, cz, tx, ty, tz, it.trunk, 0.14, 0.985))) {
              hit = true;
              break;
            }
          }
        }
        it.hit = hit;
        if (hit) {
          it.clearTime = 0;
          it.blockTime = Math.min(2, it.blockTime + dt);
        } else {
          it.blockTime = Math.max(0, it.blockTime - dt * 4);
          it.clearTime = Math.min(2, it.clearTime + dt);
        }
        const wantFade = hit ? (it.blockTime >= INST_DWELL_SEC) : (it.alpha < 0.99 && it.clearTime < INST_RELEASE_SEC);
        const want = wantFade ? minAlpha : 1;
        const diff = want - it.alpha;
        if (Math.abs(diff) > 0.001) {
          const rate = diff < 0 ? outRate : inRate;
          let next = it.alpha + diff * Math.min(1, rate * 1.45) + Math.sign(diff) * Math.min(Math.abs(diff), rate * 0.25);
          if (Math.abs(want - next) < 0.004) next = want;
          next = Math.max(minAlpha, Math.min(1, next));
          if (next !== it.alpha) {
            it.alpha = next;
            for (const m of chunk.meshes) {
              if (m.instanceColor) m.instanceColor.array[i * 3] = next;
            }
            dirty = true;
          }
        }
        if (it.alpha < 0.995) { active++; totalFading++; }
      }

      chunk.activeCount = active;
      if (dirty) {
        for (const m of chunk.meshes) if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
    }
    this._instancedFading = totalFading;
  }

  /**
   * cam: 카메라, focus: 캐릭터 발밑 world 좌표, low: 저사양, inCombat: 전투 중 여부
   * - 안전 지역(마을·실내): 건물 전체 반투명화를 금지하고 캐릭터 반경 2.5m 국소 디더 컷아웃 적용.
   * - 전투 지역(사냥터·폐허): 시야를 가리는 나무·기둥을 즉각 부드럽게 투명화해 액션 가독성 확보.
   */
  update(dt, cam, focus, low = false, inCombat = false, pitchDeg = 28) {
    if (!focus) return;
    this.updateInstanced(dt, cam, focus, low, inCombat);
    if (!this.groups.length) return;
    this.cutHero.set(focus.x, focus.y + .95, focus.z);
    this.cutCam.copy(cam.position);
    const cutRadius = pitchDeg <= 22 ? 2.15 : LOCAL_CUTOUT_RADIUS;
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 1 / CHECK_HZ;
      for (const g of this.groups) g.hit = false;
      const heights = this.safeMap ? [1.42, .88] : [1.48, .92, .42];
      for (const h of heights) {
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
    const dwell = !this.safeMap ? .04 : (inCombat ? .08 : .14);
    const min = this.safeMap ? 0 : (low ? .68 : .34);
    const k = Math.min(1, dt / FADE_SECONDS);
    for (const g of this.groups) {
      if (g.hit) g.blockTime = Math.min(2, (g.blockTime || 0) + dt);
      else g.blockTime = Math.max(0, (g.blockTime || 0) - dt * 3);
      const want = (g.hit && g.blockTime >= dwell) ? min : 1;
      if (Math.abs(g.alpha - want) < .002 && !g.swapped && want === 1) continue;
      g.alpha += (want - g.alpha) * k + Math.sign(want - g.alpha) * Math.min(Math.abs(want - g.alpha), k * .05);
      if (g.alpha < .995) {
        if (!g.swapped) this.swap(g);
        if (this.safeMap) {
          g.cutUniforms.uCutRadius.value = cutRadius;
          g.cutUniforms.uCutStrength.value = Math.max(0, Math.min(1, 1 - g.alpha));
        } else {
          for (const m of g.meshes) if (m.userData.fadeMat) m.userData.fadeMat.opacity = (m.userData.fadeSource.opacity ?? 1) * g.alpha;
        }
      } else if (g.swapped) { g.alpha = 1; this.restore(g); }
    }
  }

  get instancedFading() { return this._instancedFading; }
  get fading() { return this.groups.filter(g => g.swapped).length + this._instancedFading; }
}
