/**
 * Night Express — RenderEvents 시각 피드백 & 텔레그래프 FX 레이어 (Antigravity 소유).
 *
 * 원칙:
 * - 시뮬레이션(train/js/sim/**)의 RenderEvents를 읽기 전용으로 소비한다.
 * - 시각 효과가 게임 로직·충돌·피해·타이밍을 절대 변경하지 않는다.
 * - 매 프레임 GPU 객체/지오메트리/재질 할당 0(사전 할당 풀링 + dispose 지원).
 * - 동시 텔레그래프 상한 6개(COMBAT_CAR_SPEC.md §5.1): 겹치면 후순위 채움 생략(overlapCoreOnly).
 */
import * as THREE from '../../../hd2d/vendor/three/three.module.min.js';
import { createTelegraphMesh, configureTelegraphMesh } from '../../shaders/telegraph.js';

const PX_PER_METRE = 34;
export const MAX_TELEGRAPHS = 6;
const MAX_BURSTS = 16;

function toMetresCoords(event) {
  if (event.unit === 'm' || (Number.isFinite(event.z) && event.y === undefined)) {
    return { x: event.x ?? 0, z: event.z ?? 0 };
  }
  // 구 px 호환 (hd2d/js/sim.js: 1 m = 34 px)
  return {
    x: (event.x ?? 0) / PX_PER_METRE,
    z: (event.z ?? event.y ?? 0) / PX_PER_METRE,
  };
}

function estimateTelegraphRadius(tele) {
  const p = tele.params || {};
  if (tele.shape === 'rect') {
    return Math.hypot((p.length ?? p.len ?? 3.0) * 0.5, (p.width ?? p.w ?? 1.4) * 0.5);
  }
  return p.radius ?? p.r ?? 1.6;
}

/**
 * 씬에 전투 FX 및 텔레그래프 레이어를 부착한다.
 */
export function createCombatFxLayer(scene, options = {}) {
  const root = new THREE.Group();
  root.name = 'ne_combat_fx_layer';
  scene.add(root);

  let reducedMotion = Boolean(options.reducedMotion);
  let elapsed = 0;

  // 1) 텔레그래프 풀 (최대 6개)
  const telegraphPool = [];
  for (let i = 0; i < MAX_TELEGRAPHS; i++) {
    const entry = createTelegraphMesh({ reducedMotion });
    root.add(entry.mesh);
    telegraphPool.push({
      entry,
      active: false,
      id: null,
      x: 0,
      z: 0,
      yaw: 0,
      shape: 'circle',
      params: {},
      progressMode: 'fill',
      age: 0,
      duration: 0.75,
      radiusEst: 1.5,
      forwardOrigin: false,
    });
  }

  // 2) 공용 바닥 링 / 히트 버스트 풀 (16개 사전 할당)
  const ringGeo = new THREE.RingGeometry(0.68, 1.0, 28);
  ringGeo.rotateX(-Math.PI * 0.5);
  const sparkGeo = new THREE.OctahedronGeometry(0.14, 0);

  const bursts = [];
  for (let i = 0; i < MAX_BURSTS; i++) {
    const isRing = i < 10;
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffd491,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(isRing ? ringGeo : sparkGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 6;
    root.add(mesh);
    bursts.push({
      mesh,
      mat,
      isRing,
      active: false,
      age: 0,
      duration: 0.35,
      startScale: 0.3,
      endScale: 1.4,
      baseY: 0.05,
      riseY: 0,
    });
  }

  function spawnBurst({ x, z, color, duration = 0.32, startScale = 0.35, endScale = 1.4, isRing = true, baseY = 0.05, riseY = 0 }) {
    let slot = bursts.find(b => !b.active && b.isRing === isRing);
    if (!slot) slot = bursts.find(b => b.isRing === isRing);
    if (!slot) return;

    slot.active = true;
    slot.age = 0;
    slot.duration = Math.max(0.08, duration);
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.baseY = baseY;
    slot.riseY = riseY;
    slot.mat.color.setHex(color);
    slot.mat.opacity = 0.92;
    slot.mesh.position.set(x, baseY, z);
    slot.mesh.scale.setScalar(startScale);
    slot.mesh.visible = true;
  }

  function upsertTelegraph(raw) {
    const payload = raw.tele && typeof raw.tele === 'object' ? raw.tele : raw;
    const coords = toMetresCoords(payload);
    const id = payload.id ?? null;

    let slot = id ? telegraphPool.find(t => t.active && t.id === id) : null;
    if (!slot) slot = telegraphPool.find(t => !t.active);
    if (!slot) {
      // 풀이 가득 차면 가장 오래된 슬롯 재사용
      slot = telegraphPool.reduce((oldest, cur) => (cur.age > oldest.age ? cur : oldest), telegraphPool[0]);
    }

    const durSec = Number.isFinite(payload.durMs)
      ? payload.durMs / 1000
      : Number.isFinite(payload.dur)
        ? payload.dur
        : 0.75;

    slot.active = true;
    slot.id = id;
    slot.x = coords.x;
    slot.z = coords.z;
    slot.yaw = payload.yaw ?? payload.ang ?? payload.angle ?? 0;
    slot.shape = payload.shape ?? 'circle';
    slot.params = payload.params ?? {
      radius: payload.r !== undefined ? (payload.unit === 'm' ? payload.r : payload.r / PX_PER_METRE) : 1.5,
      length: payload.len !== undefined ? (payload.unit === 'm' ? payload.len : payload.len / PX_PER_METRE) : undefined,
      width: payload.w !== undefined ? (payload.unit === 'm' ? payload.w : payload.w / PX_PER_METRE) : undefined,
      angleDeg: payload.angleDeg,
      innerRadius: payload.innerRadius,
    };
    slot.progressMode = payload.progress ?? payload.progressMode ?? 'fill';
    slot.age = Number.isFinite(payload.t) ? payload.t : 0;
    slot.duration = Math.max(0.12, durSec);
    slot.radiusEst = estimateTelegraphRadius(slot);
    slot.forwardOrigin = Boolean(payload.forwardOrigin);
  }

  /**
   * RenderEvents 배열을 소비하고 FX 상태를 dt(초)만큼 갱신한다.
   */
  function consume(events = [], dt = 0, opts = {}) {
    if (opts.reducedMotion !== undefined) reducedMotion = Boolean(opts.reducedMotion);
    elapsed += Math.max(0, dt);

    for (const ev of events) {
      if (!ev || !ev.type) continue;
      const pos = toMetresCoords(ev);

      if (ev.type === 'tele') {
        upsertTelegraph(ev);
      } else if (ev.type === 'hit') {
        spawnBurst({
          x: pos.x,
          z: pos.z,
          color: ev.crit ? 0xfff1c4 : 0xffb15e,
          duration: ev.crit ? 0.34 : 0.24,
          startScale: 0.45,
          endScale: ev.crit ? 1.8 : 1.25,
          isRing: false,
          baseY: 0.85,
          riseY: 0.25,
        });
      } else if (ev.type === 'parry') {
        spawnBurst({
          x: pos.x,
          z: pos.z,
          color: 0xfff1c4,
          duration: 0.38,
          startScale: 0.35,
          endScale: 1.85,
          isRing: true,
          baseY: 0.06,
        });
      } else if (ev.type === 'dash') {
        spawnBurst({
          x: pos.x,
          z: pos.z,
          color: ev.skill ? 0xffb15e : 0x9ecbe0,
          duration: 0.26,
          startScale: 0.3,
          endScale: 0.95,
          isRing: true,
          baseY: 0.04,
        });
      } else if (ev.type === 'heal') {
        const strength = Math.min(1.4, 0.7 + ((ev.v ?? 20) / 40));
        spawnBurst({
          x: pos.x,
          z: pos.z,
          color: 0x8de0b8,
          duration: 0.45,
          startScale: 0.35,
          endScale: 1.15 * strength,
          isRing: true,
          baseY: 0.06,
          riseY: 0.7,
        });
      } else if (ev.type === 'boss_phase' || ev.type === 'boss_groggy_start') {
        spawnBurst({
          x: pos.x,
          z: pos.z,
          color: ev.type === 'boss_groggy_start' ? 0xfff1c4 : 0xffb15e,
          duration: 0.55,
          startScale: 0.5,
          endScale: 2.8,
          isRing: true,
          baseY: 0.05,
        });
      }
    }

    // 활성 텔레그래프를 남은 시간 순으로 정렬해 우선순위·겹침 규칙 적용
    const activeTeles = [];
    for (const t of telegraphPool) {
      if (!t.active) continue;
      t.age += Math.max(0, dt);
      if (t.age >= t.duration) {
        t.active = false;
        t.entry.mesh.visible = false;
      } else {
        activeTeles.push(t);
      }
    }

    activeTeles.sort((a, b) => (a.duration - a.age) - (b.duration - b.age));
    for (let i = 0; i < activeTeles.length; i++) {
      const t = activeTeles[i];
      let overlapsEarlier = false;
      for (let j = 0; j < i; j++) {
        const prev = activeTeles[j];
        if (Math.hypot(t.x - prev.x, t.z - prev.z) < (t.radiusEst + prev.radiusEst) * 0.85) {
          overlapsEarlier = true;
          break;
        }
      }
      configureTelegraphMesh(t.entry, {
        x: t.x,
        z: t.z,
        y: 0.025 + i * 0.002,
        yaw: t.yaw,
        shape: t.shape,
        params: t.params,
        progress: t.age / t.duration,
        progressMode: t.progressMode,
        priorityBoost: i === 0 ? 1.25 : 1.0,
        overlapCoreOnly: overlapsEarlier,
        reducedMotion,
        time: elapsed,
        forwardOrigin: t.forwardOrigin,
      });
    }

    // 버스트/링 업데이트
    for (const b of bursts) {
      if (!b.active) continue;
      b.age += Math.max(0, dt);
      if (b.age >= b.duration) {
        b.active = false;
        b.mesh.visible = false;
        continue;
      }
      const k = b.age / b.duration;
      const easeOut = 1 - (1 - k) * (1 - k);
      b.mesh.scale.setScalar(b.startScale + (b.endScale - b.startScale) * easeOut);
      b.mesh.position.y = b.baseY + b.riseY * easeOut;
      if (!b.isRing && !reducedMotion) {
        b.mesh.rotation.y += dt * 8;
        b.mesh.rotation.x += dt * 5;
      }
      b.mat.opacity = (1 - k) * 0.92;
    }
  }

  /** 데모·검수용 정적/고정 진행도 텔레그래프 배치 헬퍼 */
  function setStaticTelegraphs(list = []) {
    clear();
    const count = Math.min(MAX_TELEGRAPHS, list.length);
    for (let i = 0; i < count; i++) {
      const item = list[i];
      const slot = telegraphPool[i];
      slot.active = true;
      slot.id = item.id ?? `static_${i}`;
      slot.x = item.x ?? 0;
      slot.z = item.z ?? 0;
      slot.yaw = item.yaw ?? 0;
      slot.shape = item.shape ?? 'circle';
      slot.params = item.params ?? {};
      slot.progressMode = item.progressMode ?? item.progressType ?? 'fill';
      slot.duration = 1;
      slot.age = THREE.MathUtils.clamp(item.progress ?? 0.55, 0, 0.99);
      slot.radiusEst = estimateTelegraphRadius(slot);
      slot.forwardOrigin = Boolean(item.forwardOrigin);
    }
    consume([], 0);
  }

  function clear() {
    for (const t of telegraphPool) {
      t.active = false;
      t.entry.mesh.visible = false;
    }
    for (const b of bursts) {
      b.active = false;
      b.mesh.visible = false;
    }
  }

  function stats() {
    return {
      activeTelegraphs: telegraphPool.filter(t => t.active).length,
      activeBursts: bursts.filter(b => b.active).length,
      maxTelegraphs: MAX_TELEGRAPHS,
    };
  }

  function dispose() {
    clear();
    for (const t of telegraphPool) {
      t.entry.geometry.dispose();
      t.entry.material.dispose();
    }
    ringGeo.dispose();
    sparkGeo.dispose();
    for (const b of bursts) {
      b.mat.dispose();
    }
    root.removeFromParent();
  }

  return {
    root,
    consume,
    setStaticTelegraphs,
    clear,
    stats,
    dispose,
  };
}
