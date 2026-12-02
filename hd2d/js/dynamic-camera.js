/* =========================================================
   HD-2D v4.7.0 — 다이내믹 카메라 시스템 (Camera Zone · Camera Spline · 입력 기준 안정화)
   - 옥토패스 트래블러 2 스타일의 지형·경로 연동 영화적 카메라 워크.
   - 맵에 종속되지 않도록 설계해 달빛 마을뿐 아니라 향후 달그림자 숲(폭포·절벽·다리·계단·동굴)에도
     camProfile 선언만으로 그대로 재사용할 수 있다.
   - 경계 히스테리시스 + 부드러운 지수 보간 + 각속도 상한 + 전투 중 회전 제한으로 떨림과 멀미를 방지한다.
   ========================================================= */
import {
  VILLAGE_DISTRICTS,
  VILLAGE_ROUTES,
  VILLAGE_BRIDGES,
  UPPER_STEPS,
  bridgeSpan,
} from './village-layout.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const clamp01 = v => clamp(v, 0, 1);
const smoothstep = t => { const u = clamp01(t); return u * u * (3 - 2 * u); };
const mix = (a, b, t) => a + (b - a) * t;
const DEG = Math.PI / 180;

const NEUTRAL = Object.freeze({
  yaw: 0,
  pitchOffset: 0,
  zoomMul: 1,
  heightOffset: 0,
  lookX: 0,
  lookY: 0,
  lookZ: 0,
  focusX: 0,
  focusZ: 0,
  focusWeight: 0,
  leadX: 0.45,
  leadZ: 0.30,
});

function routePoints(from, to) {
  const r = VILLAGE_ROUTES.find(item => item.from === from && item.to === to);
  return r ? r.points.map(p => [p[0], p[1]]) : [];
}

function districtById(id) {
  return VILLAGE_DISTRICTS.find(d => d.id === id) || null;
}

function prepSpline(spec) {
  const pts = spec.points || [];
  const cum = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    cum.push(total);
  }
  const keyframes = (spec.keyframes || [{ t: 0 }]).slice().sort((a, b) => a.t - b.t);
  return {
    type: 'spline',
    priority: 2,
    corridor: 2.4,
    feather: 1.5,
    hysteresis: 0.65,
    ...spec,
    points: pts,
    cum,
    total: Math.max(total, 1e-4),
    keyframes,
  };
}

/** 공용 Zone 생성 헬퍼 (향후 숲·폭포·절벽·동굴 등에서 재사용) */
export function makeZone(spec) {
  return {
    type: 'zone',
    priority: 1,
    feather: 2.2,
    hysteresis: 0.75,
    yaw: 0,
    pitchOffset: 0,
    zoomMul: 1,
    heightOffset: 0,
    lookOffset: [0, 0, 0],
    lead: [0.55, 0.35],
    ...spec,
  };
}

/** 공용 Spline 생성 헬퍼 (경로 포인트 + t∈[0,1] 키프레임) */
export function makeSpline(spec) {
  return prepSpline(spec);
}

/** 다리 전용 스플라인 헬퍼: 중앙부에서 부드럽게 줌아웃하며 개울·주변 풍경을 열어준다 */
export function makeBridgeSpline({ id, start, end, yaw = -13, zoomPeak = 1.24, pitchOffset = -3.2, lookOffset = [0, -0.12, 0.7], corridor = 2.3, feather = 1.6, priority = 3 }) {
  return prepSpline({
    id,
    points: [start, [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2], end],
    corridor,
    feather,
    hysteresis: 0.7,
    priority,
    keyframes: [
      { t: 0.0, yaw: yaw * 0.35, pitchOffset: pitchOffset * 0.4, zoomMul: 1.04, heightOffset: 0.0, lookOffset: [lookOffset[0] * 0.4, lookOffset[1] * 0.4, lookOffset[2] * 0.4], lead: [0.9, 0.25] },
      { t: 0.5, yaw, pitchOffset, zoomMul: zoomPeak, heightOffset: 0.22, lookOffset, lead: [0.75, 0.3] },
      { t: 1.0, yaw: yaw * 0.45, pitchOffset: pitchOffset * 0.5, zoomMul: 1.08, heightOffset: 0.08, lookOffset: [lookOffset[0] * 0.5, lookOffset[1] * 0.5, lookOffset[2] * 0.5], lead: [0.8, 0.3] },
    ],
  });
}

/** 계단 전용 스플라인 헬퍼: 가로 접근 → 세로 상승 구도 전환 + 하행 시 아래 풍경 선행 조망 */
export function makeStairSpline(spec) {
  return prepSpline({
    corridor: 2.5,
    feather: 1.6,
    hysteresis: 0.7,
    priority: 3,
    ...spec,
  });
}

/** 달빛 마을 다이내믹 카메라 프로필 (VILLAGE_DISTRICTS · VILLAGE_ROUTES · UPPER_STEPS · VILLAGE_BRIDGES 연동) */
export function createTownCameraProfile() {
  const plaza = districtById('plaza');
  const market = districtById('market');
  const forgeLane = districtById('forge-lane');
  const riverGarden = districtById('river-garden');
  const upperHomes = districtById('upper-homes');

  const zones = [
    // 1) 중앙 광장: 넓은 시야로 분수·주변 건물·아치를 한눈에 조망
    plaza && makeZone({
      id: 'plaza',
      bounds: plaza.bounds,
      priority: 1,
      feather: 2.5,
      hysteresis: 0.85,
      yaw: 0,
      pitchOffset: -2.0,
      zoomMul: 1.12,
      heightOffset: 0.12,
      lookOffset: [0, 0.10, 0.25],
      focusBias: [plaza.focus[0], plaza.focus[1], 0.20],
      lead: [0.65, 0.38],
    }),
    // 2) 상업 거리(동쪽 마켓): 횡방향 이동감과 상점가 파사드 강조
    market && makeZone({
      id: 'market',
      bounds: market.bounds,
      priority: 1,
      feather: 2.2,
      hysteresis: 0.8,
      yaw: -7.5,
      pitchOffset: -3.6,
      zoomMul: 0.94,
      heightOffset: -0.05,
      lookOffset: [0.35, 0.05, -0.15],
      focusBias: [market.focus[0], market.focus[1], 0.10],
      lead: [1.35, 0.28],
    }),
    // 3) 대장간·공방 골목(서쪽 포지 레인): 밀착감 있는 횡방향 골목 구도
    forgeLane && makeZone({
      id: 'forge-lane',
      bounds: forgeLane.bounds,
      priority: 1,
      feather: 2.2,
      hysteresis: 0.8,
      yaw: 8.0,
      pitchOffset: -3.2,
      zoomMul: 0.92,
      heightOffset: -0.04,
      lookOffset: [-0.30, 0.06, -0.10],
      focusBias: [forgeLane.focus[0], forgeLane.focus[1], 0.10],
      lead: [1.28, 0.30],
    }),
    // 4) 개울 건너 정원: 개울·등불·나무 풍경이 열리는 여유로운 시야
    riverGarden && makeZone({
      id: 'river-garden',
      bounds: riverGarden.bounds,
      priority: 1,
      feather: 2.4,
      hysteresis: 0.85,
      yaw: -8.5,
      pitchOffset: -2.2,
      zoomMul: 1.09,
      heightOffset: 0.10,
      lookOffset: [0.45, 0.0, 0.25],
      focusBias: [riverGarden.focus[0], riverGarden.focus[1], 0.14],
      lead: [0.85, 0.45],
    }),
    // 5) 고지대 주택가 테라스: 높은 지대에서 아래 마을을 내려다보는 조망 구도
    upperHomes && makeZone({
      id: 'upper-homes',
      bounds: upperHomes.bounds,
      priority: 1,
      feather: 2.4,
      hysteresis: 0.85,
      yaw: 7.0,
      pitchOffset: -2.5,
      zoomMul: 1.15,
      heightOffset: 0.20,
      lookOffset: [0, -0.32, 1.55],
      focusBias: [upperHomes.focus[0], upperHomes.focus[1] + 2.5, 0.12],
      lead: [1.05, 0.45],
    }),
  ].filter(Boolean);

  const marketRoute = routePoints('plaza', 'market').slice(1);
  const forgeRoute = routePoints('plaza', 'forge-lane').slice(1);
  const guildToSteps = routePoints('guild', 'upper-steps');

  // 고지대 계단 전체 동선: 길드 앞 가로 접근 → 코너 회전 → UPPER_STEPS 세로 상승 → 고지대 테라스
  const upperStairPoints = [
    ...guildToSteps,
    [UPPER_STEPS.x, (UPPER_STEPS.south + UPPER_STEPS.north) / 2],
    [UPPER_STEPS.x, UPPER_STEPS.north],
    [UPPER_STEPS.x, UPPER_STEPS.north - 1.35],
  ];

  const splines = [
    // 상업 거리 메인 가로 경로: 횡방향 리드 강화
    marketRoute.length >= 2 && makeSpline({
      id: 'route-market-street',
      points: marketRoute,
      corridor: 2.3,
      feather: 1.5,
      hysteresis: 0.65,
      priority: 2,
      keyframes: [
        { t: 0.0, yaw: -2.5, pitchOffset: -2.4, zoomMul: 1.03, heightOffset: 0.04, lookOffset: [0.25, 0.05, 0.05], lead: [1.05, 0.30] },
        { t: 0.45, yaw: -8.5, pitchOffset: -4.0, zoomMul: 0.92, heightOffset: -0.06, lookOffset: [0.45, 0.06, -0.20], lead: [1.50, 0.22] },
        { t: 1.0, yaw: -6.0, pitchOffset: -3.2, zoomMul: 0.98, heightOffset: 0.0, lookOffset: [0.35, 0.04, -0.10], lead: [1.35, 0.28] },
      ],
    }),
    // 대장간 골목 경로: 횡방향 골목 추적
    forgeRoute.length >= 2 && makeSpline({
      id: 'route-forge-alley',
      points: forgeRoute,
      corridor: 2.2,
      feather: 1.5,
      hysteresis: 0.65,
      priority: 2,
      keyframes: [
        { t: 0.0, yaw: 2.5, pitchOffset: -2.2, zoomMul: 1.02, heightOffset: 0.04, lookOffset: [-0.20, 0.05, 0.05], lead: [1.05, 0.30] },
        { t: 0.55, yaw: 9.0, pitchOffset: -3.8, zoomMul: 0.91, heightOffset: -0.05, lookOffset: [-0.40, 0.06, -0.15], lead: [1.45, 0.24] },
        { t: 1.0, yaw: 6.5, pitchOffset: -3.0, zoomMul: 0.94, heightOffset: -0.02, lookOffset: [-0.30, 0.08, -0.25], lead: [1.20, 0.30] },
      ],
    }),
    // 고지대 계단 스플라인: 가로 이동 구도(t=0..0.35) → 세로 계단 오름 구도(t=0.45..0.95) + 하행 시 아래 마을 선행 조망
    makeStairSpline({
      id: 'spline-upper-steps',
      points: upperStairPoints,
      corridor: 2.6,
      feather: 1.7,
      hysteresis: 0.75,
      priority: 3,
      keyframes: [
        { t: 0.00, yaw: -9.0, pitchOffset: -2.2, zoomMul: 0.96, heightOffset: 0.00, lookOffset: [0.65, 0.05, -0.10], lead: [1.25, 0.25] },
        { t: 0.34, yaw: 4.0,  pitchOffset: -3.2, zoomMul: 0.99, heightOffset: 0.14, lookOffset: [0.35, 0.18, -0.55], lead: [0.75, 0.55] },
        { t: 0.62, yaw: 21.0, pitchOffset: -4.8, zoomMul: 1.07, heightOffset: 0.34, lookOffset: [-0.25, 0.32, -1.05], lead: [0.35, 0.95] },
        { t: 0.88, yaw: 26.0, pitchOffset: -5.4, zoomMul: 1.12, heightOffset: 0.46, lookOffset: [-0.45, 0.36, -1.15], lead: [0.35, 0.95] },
        { t: 1.00, yaw: 14.0, pitchOffset: -3.2, zoomMul: 1.15, heightOffset: 0.28, lookOffset: [-0.15, -0.15, 0.85], lead: [0.85, 0.55] },
      ],
      // 계단 하행(+Z 방향) 시 아래쪽 풍경이 먼저 보이도록 초점·높이·시야 보정
      descend: {
        dir: [0, 1],
        activeT: [0.32, 1.0],
        yawOffset: -10.0,
        pitchOffset: 5.5,
        zoomMul: 1.10,
        heightOffset: 0.55,
        lookOffset: [0.0, -0.95, 2.75],
      },
    }),
    // 길드 테라스 중앙 계단(z: -7.5 ↔ -9.5): 하행 시 광장 분수대 풍경이 먼저 열림
    makeStairSpline({
      id: 'spline-guild-steps',
      points: [[0, -6.5], [0, -8.5], [0, -10.5]],
      corridor: 2.4,
      feather: 1.4,
      hysteresis: 0.6,
      priority: 3,
      keyframes: [
        { t: 0.0, yaw: 0.0, pitchOffset: -2.0, zoomMul: 1.08, heightOffset: 0.05, lookOffset: [0, 0.05, 0.15], lead: [0.55, 0.55] },
        { t: 0.5, yaw: 6.0, pitchOffset: -3.5, zoomMul: 1.04, heightOffset: 0.20, lookOffset: [0, 0.20, -0.75], lead: [0.40, 0.85] },
        { t: 1.0, yaw: 3.0, pitchOffset: -2.5, zoomMul: 1.05, heightOffset: 0.15, lookOffset: [0, 0.10, -0.45], lead: [0.65, 0.55] },
      ],
      descend: {
        dir: [0, 1],
        activeT: [0.15, 1.0],
        yawOffset: -4.0,
        pitchOffset: 4.5,
        zoomMul: 1.09,
        heightOffset: 0.42,
        lookOffset: [0.0, -0.75, 2.30],
      },
    }),
    // 개울 다리 2곳: 다리 위를 건널 때 부드럽게 줌아웃해 개울과 주변 풍경 연출
    ...VILLAGE_BRIDGES.map(b => {
      const [left, right] = bridgeSpan(b);
      const isNorth = b.id === 'market-footbridge';
      return makeBridgeSpline({
        id: 'spline-' + b.id,
        start: [right + 1.4, b.z],
        end: [left - 1.4, b.z],
        yaw: isNorth ? -14.0 : -11.5,
        zoomPeak: isNorth ? 1.24 : 1.22,
        pitchOffset: -3.4,
        lookOffset: [0.0, -0.14, isNorth ? 0.75 : -0.45],
        corridor: b.halfWidth + 1.15,
        feather: 1.7,
        priority: 3,
      });
    }),
  ].filter(Boolean);

  return {
    id: 'town-dynamic',
    zones,
    splines,
    combatYawScale: 0.30,
    maxYawSpeedDeg: 38,
    combatMaxYawSpeedDeg: 12,
  };
}

/** 맵 객체에서 다이내믹 카메라 프로필을 가져온다 (선언된 camProfile 우선, 확장 마을은 districts·routeGuides 존재 시만 적용) */
export function resolveCameraProfile(map) {
  if (!map) return null;
  if (map.camProfile !== undefined) return map.camProfile;
  if (map.id === 'town' && map.districts?.length && map.routeGuides?.length) return createTownCameraProfile();
  return null;
}

// ---------------- 수학 헬퍼 ----------------
function zoneWeight(zone, x, z, wasActive) {
  const [x0, z0, x1, z1] = zone.bounds;
  const h = wasActive ? zone.hysteresis : 0;
  const dx = Math.max((x0 - h) - x, 0, x - (x1 + h));
  const dz = Math.max((z0 - h) - z, 0, z - (z1 + h));
  const dist = Math.hypot(dx, dz);
  const insideCore = x >= x0 && x <= x1 && z >= z0 && z <= z1;
  const w = dist <= 0 ? 1 : dist < zone.feather ? smoothstep(1 - dist / zone.feather) : 0;
  const nextActive = insideCore || (wasActive && dist <= zone.feather * 0.45);
  return { w, nextActive };
}

function projectSpline(sp, x, z) {
  let bestD2 = Infinity, bestS = 0, bestTx = 1, bestTz = 0;
  const pts = sp.points;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
    const vx = bx - ax, vz = bz - az;
    const len2 = vx * vx + vz * vz;
    const u = len2 > 1e-6 ? clamp01(((x - ax) * vx + (z - az) * vz) / len2) : 0;
    const px = ax + vx * u, pz = az + vz * u;
    const d2 = (x - px) ** 2 + (z - pz) ** 2;
    if (d2 < bestD2) {
      bestD2 = d2;
      const len = Math.sqrt(len2) || 1;
      bestS = sp.cum[i] + u * len;
      bestTx = vx / len;
      bestTz = vz / len;
    }
  }
  return { dist: Math.sqrt(bestD2), t: clamp01(bestS / sp.total), tx: bestTx, tz: bestTz };
}

function sampleKeyframes(kfs, t) {
  if (t <= kfs[0].t) return kfs[0];
  const last = kfs[kfs.length - 1];
  if (t >= last.t) return last;
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i], b = kfs[i + 1];
    if (t >= a.t && t <= b.t) {
      const u = smoothstep((t - a.t) / Math.max(1e-4, b.t - a.t));
      const la = a.lookOffset || [0, 0, 0], lb = b.lookOffset || [0, 0, 0];
      const da = a.lead || [0.55, 0.35], db = b.lead || [0.55, 0.35];
      return {
        yaw: mix(a.yaw || 0, b.yaw || 0, u),
        pitchOffset: mix(a.pitchOffset || 0, b.pitchOffset || 0, u),
        zoomMul: mix(a.zoomMul ?? 1, b.zoomMul ?? 1, u),
        heightOffset: mix(a.heightOffset || 0, b.heightOffset || 0, u),
        lookOffset: [mix(la[0], lb[0], u), mix(la[1], lb[1], u), mix(la[2], lb[2], u)],
        lead: [mix(da[0], db[0], u), mix(da[1], db[1], u)],
      };
    }
  }
  return last;
}

function poseFromSpec(spec) {
  const lo = spec.lookOffset || [0, 0, 0];
  const ld = spec.lead || [0.55, 0.35];
  const fb = spec.focusBias || null;
  return {
    yaw: spec.yaw || 0,
    pitchOffset: spec.pitchOffset || 0,
    zoomMul: spec.zoomMul ?? 1,
    heightOffset: spec.heightOffset || 0,
    lookX: lo[0] || 0,
    lookY: lo[1] || 0,
    lookZ: lo[2] || 0,
    focusX: fb ? fb[0] : 0,
    focusZ: fb ? fb[1] : 0,
    focusWeight: fb ? fb[2] : 0,
    leadX: ld[0] ?? 0.55,
    leadZ: ld[1] ?? 0.35,
  };
}

function blendPose(base, target, alpha) {
  return {
    yaw: mix(base.yaw, target.yaw, alpha),
    pitchOffset: mix(base.pitchOffset, target.pitchOffset, alpha),
    zoomMul: mix(base.zoomMul, target.zoomMul, alpha),
    heightOffset: mix(base.heightOffset, target.heightOffset, alpha),
    lookX: mix(base.lookX, target.lookX, alpha),
    lookY: mix(base.lookY, target.lookY, alpha),
    lookZ: mix(base.lookZ, target.lookZ, alpha),
    focusX: mix(base.focusX, target.focusX, alpha),
    focusZ: mix(base.focusZ, target.focusZ, alpha),
    focusWeight: mix(base.focusWeight, target.focusWeight, alpha),
    leadX: mix(base.leadX, target.leadX, alpha),
    leadZ: mix(base.leadZ, target.leadZ, alpha),
  };
}

/**
 * 다이내믹 카메라 리그:
 * Zone·Spline 평가, 하행 감지, 전투 회전 제한, 지수 보간 및 각속도 상한을 일괄 관리한다.
 */
export class DynamicCameraRig {
  constructor() {
    this.profile = null;
    this.activeIds = new Set();
    this.reset();
  }
  setProfile(profile) {
    this.profile = profile || null;
    this.reset();
  }
  reset() {
    this.activeIds.clear();
    this.state = { ...NEUTRAL };
    this.descend = 0;
    this.vel = { x: 0, y: 0, z: 0 };
    this.lastPos = null;
    this.activeZone = null;
    this.activeSpline = null;
    this.splineT = 0;
  }
  /**
   * @param {{ x:number, y:number, z:number }} pos  주인공 월드 좌표(m)
   * @param {number} dt                            프레임 간격(초)
   * @param {{ snap?:boolean, inCombat?:boolean, land?:boolean }} opts
   */
  update(pos, dt, { snap = false, inCombat = false, land = true } = {}) {
    if (!this.profile) {
      this.activeZone = null;
      this.activeSpline = null;
      this.descend = 0;
      return { ...NEUTRAL, yawRad: 0, leadVecX: 0, leadVecZ: 0, descend: 0, activeZone: null, activeSpline: null };
    }
    const safeDt = Math.max(1 / 240, Math.min(0.1, dt || 1 / 60));
    if (snap || !this.lastPos) {
      this.vel.x = this.vel.y = this.vel.z = 0;
      this.lastPos = { x: pos.x, y: pos.y, z: pos.z };
    } else {
      const vx = (pos.x - this.lastPos.x) / safeDt;
      const vy = (pos.y - this.lastPos.y) / safeDt;
      const vz = (pos.z - this.lastPos.z) / safeDt;
      const vk = 1 - Math.exp(-5.0 * safeDt);
      this.vel.x = mix(this.vel.x, clamp(vx, -8, 8), vk);
      this.vel.y = mix(this.vel.y, clamp(vy, -5, 5), vk);
      this.vel.z = mix(this.vel.z, clamp(vz, -8, 8), vk);
      this.lastPos.x = pos.x; this.lastPos.y = pos.y; this.lastPos.z = pos.z;
    }

    // 1) 우선순위별 Zone / Spline 기여도 수집
    const tiers = new Map();
    const push = (prio, w, pose) => {
      if (w <= 1e-4) return;
      let list = tiers.get(prio);
      if (!list) { list = []; tiers.set(prio, list); }
      list.push({ w, pose });
    };

    let bestZone = null, bestZoneW = 0;
    for (const z of this.profile.zones || []) {
      const was = this.activeIds.has(z.id);
      const { w, nextActive } = zoneWeight(z, pos.x, pos.z, was);
      if (nextActive) this.activeIds.add(z.id); else this.activeIds.delete(z.id);
      if (w > 0) {
        push(z.priority ?? 1, w, poseFromSpec(z));
        if (w > bestZoneW) { bestZoneW = w; bestZone = z.id; }
      }
    }

    let bestSpline = null, bestSplineW = 0, bestSplineT = 0;
    let wantDescend = 0, descendSpec = null;
    for (const sp of this.profile.splines || []) {
      const was = this.activeIds.has(sp.id);
      const proj = projectSpline(sp, pos.x, pos.z);
      const eff = was ? sp.corridor + sp.hysteresis : sp.corridor;
      const w = proj.dist <= eff ? 1 : proj.dist < eff + sp.feather ? smoothstep(1 - (proj.dist - eff) / sp.feather) : 0;
      const nextActive = proj.dist <= sp.corridor || (was && proj.dist <= eff + sp.feather * 0.45);
      if (nextActive) this.activeIds.add(sp.id); else this.activeIds.delete(sp.id);
      if (w > 0) {
        const kf = sampleKeyframes(sp.keyframes, proj.t);
        const pose = poseFromSpec(kf);
        push(sp.priority ?? 2, w, pose);
        if (w > bestSplineW) { bestSplineW = w; bestSpline = sp.id; bestSplineT = proj.t; }
        if (sp.descend) {
          const [tLo, tHi] = sp.descend.activeT || [0, 1];
          if (proj.t >= tLo && proj.t <= tHi) {
            const [dx, dz] = sp.descend.dir || [0, 1];
            const dirVel = this.vel.x * dx + this.vel.z * dz;
            const goingDown = this.vel.y < -0.18 || dirVel > 0.45;
            const goingUp = this.vel.y > 0.18 || dirVel < -0.45;
            if (goingDown) { wantDescend = Math.max(wantDescend, w); descendSpec = sp.descend; }
            else if (!goingUp && this.descend > 0.05) { wantDescend = Math.max(wantDescend, this.descend * w); descendSpec = sp.descend; }
          }
        }
      }
    }

    // 하행 보간 (내려갈 때 빠르게 열고, 멈춰 있으면 천천히 유지, 올라가면 부드럽게 복귀)
    const dRate = wantDescend > this.descend ? 3.8 : (bestSpline ? 0.85 : 2.6);
    this.descend = snap ? 0 : mix(this.descend, wantDescend, 1 - Math.exp(-dRate * safeDt));
    if (this.descend < 0.005) this.descend = 0;

    // 2) 낮은 우선순위 → 높은 우선순위 순으로 계층 블렌딩 (구역 이탈 시 자연스럽게 NEUTRAL 복귀)
    let target = { ...NEUTRAL };
    for (const prio of [...tiers.keys()].sort((a, b) => a - b)) {
      const items = tiers.get(prio);
      let sumW = 0;
      const acc = { yaw: 0, pitchOffset: 0, zoomMul: 0, heightOffset: 0, lookX: 0, lookY: 0, lookZ: 0, focusX: 0, focusZ: 0, focusWeight: 0, leadX: 0, leadZ: 0 };
      for (const { w, pose } of items) {
        sumW += w;
        for (const k in acc) acc[k] += pose[k] * w;
      }
      if (sumW > 0) {
        for (const k in acc) acc[k] /= sumW;
        target = blendPose(target, acc, clamp01(sumW));
      }
    }

    // 하행 조망 오프셋 적용
    if (descendSpec && this.descend > 0) {
      const d = this.descend;
      const dlo = descendSpec.lookOffset || [0, -0.8, 2.2];
      target.yaw += (descendSpec.yawOffset || 0) * d;
      target.pitchOffset += (descendSpec.pitchOffset || 0) * d;
      target.zoomMul *= mix(1, descendSpec.zoomMul ?? 1, d);
      target.heightOffset += (descendSpec.heightOffset || 0) * d;
      target.lookX += dlo[0] * d;
      target.lookY += dlo[1] * d;
      target.lookZ += dlo[2] * d;
    }

    // 3) 전투 중 급격한 카메라 회전·리드 제한
    if (inCombat) {
      const scale = this.profile.combatYawScale ?? 0.30;
      target.yaw = clamp(target.yaw * scale, -8, 8);
      target.leadX *= 0.5;
      target.leadZ *= 0.5;
    }

    // 세로(모바일 포트레이트)에서는 좌우 오프셋·리드를 절제해 캐릭터가 HUD/가장자리에 몰리지 않게 유지
    if (!land) {
      target.lookX *= 0.55;
      target.leadX *= 0.55;
      target.focusWeight *= 0.6;
    }

    // 4) 부드러운 보간 + 회전 각속도 상한
    if (snap) {
      this.state = { ...target };
    } else {
      const kPos = 1 - Math.exp(-3.2 * safeDt);
      const kZoom = 1 - Math.exp(-2.6 * safeDt);
      const kYaw = 1 - Math.exp(-3.0 * safeDt);
      const maxYawStep = (inCombat ? (this.profile.combatMaxYawSpeedDeg ?? 12) : (this.profile.maxYawSpeedDeg ?? 38)) * safeDt;
      const wantYaw = mix(this.state.yaw, target.yaw, kYaw);
      const yawDelta = clamp(wantYaw - this.state.yaw, -maxYawStep, maxYawStep);
      this.state.yaw += yawDelta;
      this.state.pitchOffset = mix(this.state.pitchOffset, target.pitchOffset, kPos);
      this.state.zoomMul = mix(this.state.zoomMul, target.zoomMul, kZoom);
      this.state.heightOffset = mix(this.state.heightOffset, target.heightOffset, kPos);
      this.state.lookX = mix(this.state.lookX, target.lookX, kPos);
      this.state.lookY = mix(this.state.lookY, target.lookY, kPos);
      this.state.lookZ = mix(this.state.lookZ, target.lookZ, kPos);
      this.state.focusX = mix(this.state.focusX, target.focusX, kPos);
      this.state.focusZ = mix(this.state.focusZ, target.focusZ, kPos);
      this.state.focusWeight = mix(this.state.focusWeight, target.focusWeight, kPos);
      this.state.leadX = mix(this.state.leadX, target.leadX, kPos);
      this.state.leadZ = mix(this.state.leadZ, target.leadZ, kPos);
    }

    this.activeZone = bestZone;
    this.activeSpline = bestSpline;
    this.splineT = bestSplineT;

    // 이동 속도 기반 선행 초점 (정규화해 과도한 튐 방지)
    const speed = Math.hypot(this.vel.x, this.vel.z);
    const moveRatio = clamp01(speed / 3.8);
    const dirX = speed > 0.12 ? this.vel.x / speed : 0;
    const dirZ = speed > 0.12 ? this.vel.z / speed : 0;

    return {
      ...this.state,
      yawRad: this.state.yaw * DEG,
      leadVecX: dirX * this.state.leadX * moveRatio,
      leadVecZ: dirZ * this.state.leadZ * moveRatio,
      descend: this.descend,
      activeZone: this.activeZone,
      activeSpline: this.activeSpline,
      splineT: this.splineT,
    };
  }
}

/**
 * 카메라 회전 중 입력 방향 안정화기 (Input Basis Latching).
 * - 키보드(WASD/방향키)나 모바일 조이스틱을 일정 방향으로 계속 누르는 동안에는
 *   카메라가 회전하더라도 이동 기준각(latchedYaw)을 고정해 캐릭터가 갑자기 휘지 않게 한다.
 * - 입력을 떼거나(0.06초 이상) 입력 각도를 크게 바꿀 때(>24°)만 새 카메라 각도로 부드럽게 동기화한다.
 */
export class InputBasisLatch {
  constructor() {
    this.reset(0);
  }
  reset(camYaw = 0) {
    this.yaw = camYaw || 0;
    this.lastAngle = null;
    this.idleTime = 1;
    this.syncing = false;
  }
  /**
   * 화면 기준 수동 입력 (ix, iy)를 월드 이동 벡터 [mx, my]로 변환한다.
   * @param {number} ix      화면 좌우 입력 (-1..1)
   * @param {number} iy      화면 상하 입력 (-1..1, 아래가 +1)
   * @param {number} camYaw  현재 카메라 yaw (라디안)
   * @param {number} dt      프레임 간격(초)
   */
  transform(ix, iy, camYaw = 0, dt = 1 / 60) {
    const mag = Math.hypot(ix, iy);
    if (mag <= 0.12) {
      this.idleTime += dt;
      if (this.idleTime >= 0.06) {
        this.yaw = camYaw;
        this.lastAngle = null;
        this.syncing = false;
      }
      return [ix, iy];
    }
    const ang = Math.atan2(iy, ix);
    if (this.lastAngle === null) {
      this.yaw = camYaw;
      this.lastAngle = ang;
      this.syncing = false;
    } else {
      let diff = ang - this.lastAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > 0.42) {
        // 사용자가 의도적으로 방향을 크게 꺾었을 때 새 카메라 기준각으로의 부드러운 동기화를 시작한다
        this.syncing = true;
        this.lastAngle = ang;
      }
      if (this.syncing) {
        const k = 1 - Math.exp(-8 * dt);
        this.yaw = mix(this.yaw, camYaw, k);
        if (Math.abs(this.yaw - camYaw) < 0.005) {
          this.yaw = camYaw;
          this.syncing = false;
        }
      }
    }
    this.idleTime = 0;
    if (Math.abs(this.yaw) < 1e-4) return [ix, iy];
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    return [ix * c + iy * s, -ix * s + iy * c];
  }
}
