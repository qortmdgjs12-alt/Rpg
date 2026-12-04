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

/**
 * 장소별 HD-2D 카메라 프로필 프리셋 (v4.8.2)
 * - town: 옥토패스 스타일 가까운 낮은 사선 구도 + 건물 수직감 + 전경 보케·깊이 DoF
 * - interior: 대장간·상점 등 실내 밀착 사선 구도 (탑뷰·미니어처감 축소)
 * - hunting: 엘리엇 스타일 높은 고정 사선 시점 + 선명한 이동 경로·전투 가독성
 * - boss: 보스 전체·패턴·텔레그래프가 한눈에 들어오는 넓은 전용 구도 (등장·궁극기 시네마틱 확장 지원)
 */
export const PLACE_CAMERA_PROFILES = Object.freeze({
  town: Object.freeze({
    id: 'town',
    pitch: 35,
    minPitch: 18,
    maxPitch: 38,
    fov: 29,
    lookY: 0.0,
    lookZ: -0.15,
    portLookY: 0.05,
    portLookZ: 0.50,
    dofBand: 0.42,
    dofBlur: 0.26,
    dofNearBand: 4.2,
    dofNearRamp: 5.5,
    dofFarBand: 11.0,
    dofFarRamp: 18.0,
    dofNearBlur: 0.48,
    dofFarBlur: 0.34,
  }),
  interior: Object.freeze({
    id: 'interior',
    pitch: 24,
    minPitch: 20,
    maxPitch: 36,
    fov: 30,
    lookY: 0.58,
    lookZ: -0.76,
    portLookY: 0.50,
    portLookZ: -0.22,
    dofBand: 0.40,
    dofBlur: 0.28,
    dofNearBand: 2.2,
    dofNearRamp: 4.6,
    dofFarBand: 5.8,
    dofFarRamp: 13.0,
    dofNearBlur: 0.72,
    dofFarBlur: 0.34,
  }),
  hunting: Object.freeze({
    id: 'hunting',
    pitch: 40,
    minPitch: 35,
    maxPitch: 46,
    fov: 32,
    lookY: 0.15,
    lookZ: -0.30,
    portLookY: 0.12,
    portLookZ: 0.35,
    dofBand: 0.42,
    dofBlur: 0.20,
    dofNearBand: 4.4,
    dofNearRamp: 7.2,
    dofFarBand: 11.5,
    dofFarRamp: 22.0,
    dofNearBlur: 0.46,
    dofFarBlur: 0.24,
  }),
  boss: Object.freeze({
    id: 'boss',
    pitch: 42,
    minPitch: 36,
    maxPitch: 48,
    fov: 33,
    zoomMul: 1.24,
    portZoomMul: 1.16,
    bossFocusWeight: 0.28,
    portBossFocusWeight: 0.20,
    lookY: 0.22,
    lookZ: 0.05,
    portLookY: 0.16,
    portLookZ: 0.65,
    dofBand: 0.44,
    dofBlur: 0.16,
    dofNearBand: 5.5,
    dofNearRamp: 8.5,
    dofFarBand: 14.0,
    dofFarRamp: 26.0,
    dofNearBlur: 0.32,
    dofFarBlur: 0.18,
  }),
});

/** 맵과 전투 상태(보스전 여부)·사용자 각도 설정으로 유효한 카메라 프로필 값을 계산한다. */
export function resolvePlaceCamera(map, { bossActive = false, land = true, userPitch = 'auto' } = {}) {
  const c = map?.cam || {};
  const kind = c.profile || (map?.id === 'town' ? 'town' : map?.safe ? 'interior' : 'hunting');
  const base = PLACE_CAMERA_PROFILES[kind] || PLACE_CAMERA_PROFILES.hunting;
  const merged = { ...base, ...c, profileId: kind };
  const bossSpec = bossActive ? { ...PLACE_CAMERA_PROFILES.boss, ...(c.bossProfile || {}) } : null;
  const active = bossSpec ? { ...merged, ...bossSpec, profileId: 'boss' } : merged;
  const manual = typeof userPitch === 'number' && Number.isFinite(userPitch);
  const basePitch = manual ? clamp(userPitch, 18, 52) : (active.pitch ?? base.pitch);
  return {
    ...active,
    basePitch,
    manualPitch: manual,
    bossZoomMul: bossSpec ? (land ? (bossSpec.zoomMul ?? 1.24) : (bossSpec.portZoomMul ?? 1.16)) : 1,
    bossFocusWeight: bossSpec ? (land ? (bossSpec.bossFocusWeight ?? 0.28) : (bossSpec.portBossFocusWeight ?? 0.20)) : 0,
    lookY: land ? (active.lookY ?? 0) : (active.portLookY ?? active.lookY ?? 0),
    lookZ: land ? (active.lookZ ?? 0) : (active.portLookZ ?? active.lookZ ?? 0),
    dof: {
      band: active.dofBand ?? (land ? 0.38 : 0.34),
      blur: active.dofBlur ?? 0.30,
      nearBand: active.dofNearBand ?? 2.6,
      nearRamp: active.dofNearRamp ?? 6.0,
      farBand: active.dofFarBand ?? 8.0,
      farRamp: active.dofFarRamp ?? 18.0,
      nearBlur: active.dofNearBlur ?? 0.90,
      farBlur: active.dofFarBlur ?? 0.40,
    },
  };
}

const NEUTRAL = Object.freeze({
  yaw: 0,
  pitchOffset: 0,
  fovOffset: 0,
  minPitch: 20,
  fogDensityMul: 1,
  exposureMul: 1,
  satMul: 1,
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
    fovOffset: 0,
    minPitch: 20,
    fogDensityMul: 1,
    exposureMul: 1,
    satMul: 1,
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

/** 다리 전용 스플라인 헬퍼: 회전 없이 최대 5~8% 완만한 줌아웃으로 개울·주변 풍경을 열어준다 */
export function makeBridgeSpline({ id, start, end, yaw = 0, zoomPeak = 1.07, pitchOffset = 0, lookOffset = [0, -0.08, 0.45], corridor = 2.3, feather = 1.6, priority = 3 }) {
  return prepSpline({
    id,
    points: [start, [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2], end],
    corridor,
    feather,
    hysteresis: 0.7,
    priority,
    keyframes: [
      { t: 0.0, yaw: yaw * 0.35, pitchOffset: pitchOffset * 0.4, zoomMul: 1.02, heightOffset: 0.0, lookOffset: [lookOffset[0] * 0.4, lookOffset[1] * 0.4, lookOffset[2] * 0.4], lead: [0.95, 0.22] },
      { t: 0.5, yaw, pitchOffset, zoomMul: zoomPeak, heightOffset: 0.14, lookOffset, lead: [0.85, 0.25] },
      { t: 1.0, yaw: yaw * 0.45, pitchOffset: pitchOffset * 0.5, zoomMul: 1.03, heightOffset: 0.05, lookOffset: [lookOffset[0] * 0.5, lookOffset[1] * 0.5, lookOffset[2] * 0.5], lead: [0.90, 0.25] },
    ],
  });
}

/** 계단 전용 스플라인 헬퍼: 카메라 회전 없이 캐릭터 높이와 상·하행 방향에 맞춰 시선 초점을 부드럽게 이동 */
export function makeStairSpline(spec) {
  return prepSpline({
    corridor: 2.5,
    feather: 1.6,
    hysteresis: 0.7,
    priority: 3,
    ...spec,
  });
}

/** 달빛 마을 v2 구역별 카메라 프로필 (ART_DIRECTION §4.2: plaza 35°, forge-lane 20°, market 30°, river-garden 32°, upper-homes 26°) */
export function createTownCameraProfile() {
  const plaza = districtById('plaza');
  const market = districtById('market');
  const forgeLane = districtById('forge-lane');
  const forgeStreet = districtById('forge-street');
  const riverGarden = districtById('river-garden');
  const upperHomes = districtById('upper-homes');

  const zones = [
    // 1) 중앙 광장 허브: 높은 사선 35°, FOV 29°, 시선 높이 +0.85 m, yaw 0° (주인공 10~12%)
    plaza && makeZone({
      id: 'plaza',
      bounds: plaza.bounds,
      priority: 1,
      feather: 3.4,
      hysteresis: 1.2,
      yaw: 0,
      pitchOffset: 0,
      fovOffset: 0,
      minPitch: 20,
      fogDensityMul: 1.0,
      zoomMul: 1.06,
      heightOffset: 0.08,
      lookOffset: [0, -0.10, 0.12],
      focusBias: [plaza.focus[0], plaza.focus[1], 0.12],
      lead: [0.70, 0.28],
    }),
    // 2) 시장 거리(동쪽 마켓): 피치 30°, FOV 30°, 시선 높이 +1.20 m, 구역 고정 yaw -8°
    market && makeZone({
      id: 'market',
      bounds: market.bounds,
      priority: 1,
      feather: 3.4,
      hysteresis: 1.2,
      yaw: -8,
      pitchOffset: -5,
      fovOffset: 1,
      minPitch: 20,
      fogDensityMul: 1.08,
      zoomMul: 1.06,
      heightOffset: 0.04,
      lookOffset: [0.22, 0.25, -0.10],
      focusBias: [market.focus[0], market.focus[1], 0.06],
      lead: [1.25, 0.22],
    }),
    // 3) 대장간 거리/골목(서쪽 포지 레인): 낮은 사선 20°(minPitch 18°), FOV 33°, 시선 높이 +2.25 m, 줌 근접 금지(1.12)
    forgeLane && makeZone({
      id: 'forge-lane',
      bounds: forgeLane.bounds,
      priority: 1,
      feather: 3.6,
      hysteresis: 1.2,
      yaw: 0,
      pitchOffset: -15,
      fovOffset: 4,
      minPitch: 18,
      fogDensityMul: 1.42,
      zoomMul: 1.12,
      heightOffset: 0.0,
      lookOffset: [-0.25, 1.30, -0.35],
      focusBias: [forgeLane.focus[0], forgeLane.focus[1], 0.05],
      lead: [1.20, 0.22],
    }),
    // 3b) 신규 확장 대장간 거리(forge-street): 20°(minPitch 18°), FOV 33°, lookY +1.9 m, 원경 성탑 축(X=-28.5) 정렬
    forgeStreet && makeZone({
      id: 'forge-street',
      bounds: forgeStreet.bounds,
      priority: 1,
      feather: 3.6,
      hysteresis: 1.2,
      yaw: 0,
      pitchOffset: -15,
      fovOffset: 4,
      minPitch: 18,
      fogDensityMul: 1.30,
      zoomMul: 1.12,
      heightOffset: 0.0,
      lookOffset: [0, 1.90, -0.80],
      focusBias: [forgeStreet.focus[0], forgeStreet.focus[1], 0.08],
      lead: [0.55, 0.65],
    }),
    // 4) 개울 건너 정원: 피치 32°, FOV 29°, 시선 높이 +0.97 m, 구역 고정 yaw +4°, 숲·수면 과어둠 보정(exposureMul 1.24, satMul 0.92)
    riverGarden && makeZone({
      id: 'river-garden',
      bounds: riverGarden.bounds,
      priority: 1,
      feather: 3.4,
      hysteresis: 1.2,
      yaw: 4,
      pitchOffset: -3,
      fovOffset: 0,
      minPitch: 20,
      fogDensityMul: 1.06,
      exposureMul: 1.24,
      satMul: 0.92,
      zoomMul: 1.07,
      heightOffset: 0.06,
      lookOffset: [0.22, 0.02, 0.12],
      focusBias: [riverGarden.focus[0], riverGarden.focus[1], 0.08],
      lead: [0.90, 0.32],
    }),
    // 5) 상층 주택·길드 접근로: 피치 26°, FOV 31°, 시선 높이 +1.55 m, yaw 0°
    upperHomes && makeZone({
      id: 'upper-homes',
      bounds: upperHomes.bounds,
      priority: 1,
      feather: 3.4,
      hysteresis: 1.2,
      yaw: 0,
      pitchOffset: -9,
      fovOffset: 2,
      minPitch: 20,
      fogDensityMul: 1.05,
      zoomMul: 1.09,
      heightOffset: 0.14,
      lookOffset: [0, 0.60, 0.35],
      focusBias: [upperHomes.focus[0], upperHomes.focus[1] + 1.5, 0.06],
      lead: [1.05, 0.32],
    }),
  ].filter(Boolean);

  const marketRoute = routePoints('plaza', 'market').slice(1);
  const forgeRoute = routePoints('plaza', 'forge-lane').slice(1);
  const guildToSteps = routePoints('guild', 'upper-steps');

  const upperStairPoints = [
    ...guildToSteps,
    [UPPER_STEPS.x, (UPPER_STEPS.south + UPPER_STEPS.north) / 2],
    [UPPER_STEPS.x, UPPER_STEPS.north],
    [UPPER_STEPS.x, UPPER_STEPS.north - 1.35],
  ];

  const splines = [
    // 시장 경로: 광장(35°) → 시장 거리(30°, FOV 30°, yaw -8°) 보행 경로 기준 부드러운 전환
    marketRoute.length >= 2 && makeSpline({
      id: 'route-market-street',
      points: marketRoute,
      corridor: 2.3,
      feather: 1.6,
      hysteresis: 0.85,
      priority: 2,
      keyframes: [
        { t: 0.0, yaw: -4, pitchOffset: -2.5, fovOffset: 0.5, minPitch: 20, fogDensityMul: 1.04, zoomMul: 1.06, heightOffset: 0.06, lookOffset: [0.14, 0.10, -0.04], lead: [1.10, 0.24] },
        { t: 0.45, yaw: -8, pitchOffset: -5, fovOffset: 1, minPitch: 20, fogDensityMul: 1.08, zoomMul: 1.06, heightOffset: 0.04, lookOffset: [0.25, 0.25, -0.10], lead: [1.32, 0.20] },
        { t: 1.0, yaw: -8, pitchOffset: -5, fovOffset: 1, minPitch: 20, fogDensityMul: 1.08, zoomMul: 1.06, heightOffset: 0.04, lookOffset: [0.22, 0.25, -0.08], lead: [1.25, 0.22] },
      ],
    }),
    // 대장간 골목 경로: 광장(35°) → 대장간 거리(20°, FOV 33°, minPitch 18°) 경로 기준 전환
    forgeRoute.length >= 2 && makeSpline({
      id: 'route-forge-alley',
      points: forgeRoute,
      corridor: 2.3,
      feather: 1.6,
      hysteresis: 0.85,
      priority: 2,
      keyframes: [
        { t: 0.0, yaw: 0, pitchOffset: -7, fovOffset: 2, minPitch: 18, fogDensityMul: 1.20, zoomMul: 1.09, heightOffset: 0.04, lookOffset: [-0.16, 0.60, -0.16], lead: [1.05, 0.24] },
        { t: 0.50, yaw: 0, pitchOffset: -15, fovOffset: 4, minPitch: 18, fogDensityMul: 1.42, zoomMul: 1.12, heightOffset: 0.0, lookOffset: [-0.26, 1.30, -0.35], lead: [1.28, 0.22] },
        { t: 1.0, yaw: 0, pitchOffset: -15, fovOffset: 4, minPitch: 18, fogDensityMul: 1.42, zoomMul: 1.12, heightOffset: 0.0, lookOffset: [-0.25, 1.30, -0.35], lead: [1.20, 0.22] },
      ],
    }),
    // 신규 석조 다리(forge-footbridge): 대장간 골목(20°) ↔ 대장간 거리(20°, lookY +1.9m) 매끄러운 축 정렬
    forgeStreet && makeSpline({
      id: 'spline-forge-footbridge',
      points: [[-15.25, -5.2], [-16.45, -7.75], [-19.33, -7.75], [-22.65, -7.75], [-24.8, -10.8]],
      corridor: 2.5,
      feather: 1.8,
      hysteresis: 0.85,
      priority: 3,
      keyframes: [
        { t: 0.0, yaw: 0, pitchOffset: -15, fovOffset: 4, minPitch: 18, fogDensityMul: 1.38, exposureMul: 1.0, satMul: 1.0, zoomMul: 1.12, heightOffset: 0.0, lookOffset: [-0.20, 1.35, -0.35], lead: [0.95, 0.35] },
        { t: 0.5, yaw: 0, pitchOffset: -15, fovOffset: 4, minPitch: 18, fogDensityMul: 1.34, exposureMul: 1.04, satMul: 0.99, zoomMul: 1.13, heightOffset: 0.06, lookOffset: [-0.10, 1.55, -0.55], lead: [0.85, 0.45] },
        { t: 1.0, yaw: 0, pitchOffset: -15, fovOffset: 4, minPitch: 18, fogDensityMul: 1.30, exposureMul: 1.0, satMul: 1.0, zoomMul: 1.12, heightOffset: 0.0, lookOffset: [0.0, 1.85, -0.75], lead: [0.60, 0.60] },
      ],
    }),
    // 대장간 거리 ↔ 개울 정원 남서 연결길: 20°(FOV 33°) ↔ 32°(FOV 29°, yaw +4°, exp 1.24) 완만 전환
    forgeStreet && makeSpline({
      id: 'spline-street-to-garden',
      points: [[-24.8, -10.8], [-26.4, -8.2], [-25.54, -5.7]],
      corridor: 2.3,
      feather: 1.7,
      hysteresis: 0.80,
      priority: 3,
      keyframes: [
        { t: 0.0, yaw: 0, pitchOffset: -14, fovOffset: 3.6, minPitch: 18, fogDensityMul: 1.28, exposureMul: 1.02, satMul: 0.99, zoomMul: 1.12, heightOffset: 0.0, lookOffset: [0.0, 1.65, -0.60], lead: [0.65, 0.50] },
        { t: 0.5, yaw: 2, pitchOffset: -8.5, fovOffset: 1.8, minPitch: 19, fogDensityMul: 1.16, exposureMul: 1.13, satMul: 0.95, zoomMul: 1.09, heightOffset: 0.03, lookOffset: [0.12, 0.75, -0.20], lead: [0.80, 0.40] },
        { t: 1.0, yaw: 4, pitchOffset: -3.5, fovOffset: 0.2, minPitch: 20, fogDensityMul: 1.08, exposureMul: 1.22, satMul: 0.93, zoomMul: 1.07, heightOffset: 0.06, lookOffset: [0.20, 0.10, 0.10], lead: [0.90, 0.32] },
      ],
    }),
    // 고지대 계단 스플라인: 길드 하층 → 상층 주택가(26°, FOV 31°) 자연 전환 + 하행 시 아래 풍경 선행 조망
    makeStairSpline({
      id: 'spline-upper-steps',
      points: upperStairPoints,
      corridor: 2.6,
      feather: 1.7,
      hysteresis: 0.85,
      priority: 3,
      keyframes: [
        { t: 0.00, yaw: 0, pitchOffset: -6, fovOffset: 1.2, minPitch: 20, fogDensityMul: 1.03, zoomMul: 1.07, heightOffset: 0.06, lookOffset: [0.30, 0.30, -0.10], lead: [1.10, 0.25] },
        { t: 0.35, yaw: 0, pitchOffset: -7.5, fovOffset: 1.6, minPitch: 20, fogDensityMul: 1.04, zoomMul: 1.08, heightOffset: 0.10, lookOffset: [0.15, 0.42, -0.35], lead: [0.75, 0.55] },
        { t: 0.70, yaw: 0, pitchOffset: -8.5, fovOffset: 1.9, minPitch: 20, fogDensityMul: 1.05, zoomMul: 1.08, heightOffset: 0.16, lookOffset: [0.00, 0.54, -0.55], lead: [0.40, 0.85] },
        { t: 1.00, yaw: 0, pitchOffset: -9, fovOffset: 2.0, minPitch: 20, fogDensityMul: 1.05, zoomMul: 1.09, heightOffset: 0.14, lookOffset: [0.00, 0.60, 0.35], lead: [0.95, 0.38] },
      ],
      descend: {
        dir: [0, 1],
        activeT: [0.30, 1.0],
        yawOffset: 0,
        pitchOffset: 2,
        zoomMul: 1.02,
        heightOffset: 0.22,
        lookOffset: [0.0, -0.68, 1.85],
      },
    }),
    // 길드 테라스 중앙 계단(z: -7.5 ↔ -9.5): 광장(35°) → 길드 앞(28~29°) 자연 전환
    makeStairSpline({
      id: 'spline-guild-steps',
      points: [[0, -6.5], [0, -8.5], [0, -10.5]],
      corridor: 2.4,
      feather: 1.5,
      hysteresis: 0.75,
      priority: 3,
      keyframes: [
        { t: 0.0, yaw: 0, pitchOffset: -2, fovOffset: 0.4, minPitch: 20, fogDensityMul: 1.01, zoomMul: 1.06, heightOffset: 0.08, lookOffset: [0, 0.12, 0.05], lead: [0.65, 0.42] },
        { t: 0.5, yaw: 0, pitchOffset: -5, fovOffset: 1.0, minPitch: 20, fogDensityMul: 1.03, zoomMul: 1.07, heightOffset: 0.12, lookOffset: [0, 0.32, -0.45], lead: [0.45, 0.70] },
        { t: 1.0, yaw: 0, pitchOffset: -7, fovOffset: 1.5, minPitch: 20, fogDensityMul: 1.04, zoomMul: 1.08, heightOffset: 0.12, lookOffset: [0, 0.42, -0.25], lead: [0.70, 0.45] },
      ],
      descend: {
        dir: [0, 1],
        activeT: [0.15, 1.0],
        yawOffset: 0,
        pitchOffset: 2,
        zoomMul: 1.02,
        heightOffset: 0.18,
        lookOffset: [0.0, -0.52, 1.65],
      },
    }),
    // 개울 다리 2곳: 정원(32°)으로 매끄럽게 연결 (노출·채도 동시 보간)
    ...VILLAGE_BRIDGES.map(b => {
      const [left, right] = bridgeSpan(b);
      const isNorth = b.id === 'market-footbridge';
      const midX = (left + right) / 2;
      return makeSpline({
        id: 'spline-' + b.id,
        points: [[right + 1.4, b.z], [midX, b.z], [left - 1.4, b.z]],
        corridor: b.halfWidth + 1.15,
        feather: 1.7,
        hysteresis: 0.75,
        priority: 3,
        keyframes: [
          { t: 0.0, yaw: 0.8, pitchOffset: -1.2, fovOffset: 0, minPitch: 20, fogDensityMul: 1.02, exposureMul: 1.04, satMul: 0.99, zoomMul: 1.04, heightOffset: 0.02, lookOffset: [0.0, 0.01, isNorth ? 0.14 : -0.08], lead: [0.95, 0.22] },
          { t: 0.5, yaw: 2.0, pitchOffset: -3.0, fovOffset: 0, minPitch: 20, fogDensityMul: 1.04, exposureMul: 1.14, satMul: 0.95, zoomMul: 1.08, heightOffset: 0.14, lookOffset: [0.0, 0.02, isNorth ? 0.35 : -0.20], lead: [0.85, 0.25] },
          { t: 1.0, yaw: 3.2, pitchOffset: -3.0, fovOffset: 0, minPitch: 20, fogDensityMul: 1.06, exposureMul: 1.22, satMul: 0.93, zoomMul: 1.07, heightOffset: 0.06, lookOffset: [0.16, 0.02, isNorth ? 0.22 : -0.04], lead: [0.90, 0.28] },
        ],
      });
    }),
  ].filter(Boolean);

  return {
    id: 'town-dynamic',
    zones,
    splines,
    allowZoneYaw: true,
    transitionRate: 2.3,
    combatYawScale: 0,
    maxYawSpeedDeg: 18,
    combatMaxYawSpeedDeg: 10,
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
        fovOffset: mix(a.fovOffset || 0, b.fovOffset || 0, u),
        minPitch: mix(a.minPitch ?? 20, b.minPitch ?? 20, u),
        fogDensityMul: mix(a.fogDensityMul ?? 1, b.fogDensityMul ?? 1, u),
        exposureMul: mix(a.exposureMul ?? 1, b.exposureMul ?? 1, u),
        satMul: mix(a.satMul ?? 1, b.satMul ?? 1, u),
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
    fovOffset: spec.fovOffset || 0,
    minPitch: spec.minPitch ?? 20,
    fogDensityMul: spec.fogDensityMul ?? 1,
    exposureMul: spec.exposureMul ?? 1,
    satMul: spec.satMul ?? 1,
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
    fovOffset: mix(base.fovOffset, target.fovOffset, alpha),
    minPitch: mix(base.minPitch, target.minPitch, alpha),
    fogDensityMul: mix(base.fogDensityMul, target.fogDensityMul, alpha),
    exposureMul: mix(base.exposureMul, target.exposureMul, alpha),
    satMul: mix(base.satMul, target.satMul, alpha),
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
 * Zone·Spline 평가, 하행 감지, 보스/궁극기 시네마틱 트랙, 지수 보간 및 각속도 상한을 일괄 관리한다.
 * 일반 탐험 및 일반 공격 중에는 카메라 회전(yaw)과 공격별 구도 변동을 금지한다.
 */
export class DynamicCameraRig {
  constructor() {
    this.profile = null;
    this.activeIds = new Set();
    this.cinematic = null;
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
    this.cinematic = null;
  }
  /**
   * 보스 등장·궁극기 등 명시적 시네마틱 카메라 연출을 시작한다.
   * @param {{ id?:string, kind?:'boss_intro'|'ultimate'|'event', duration?:number, blendIn?:number, blendOut?:number,
   *           allowYaw?:boolean, yaw?:number, pitchOffset?:number, zoomMul?:number, heightOffset?:number,
   *           lookOffset?:number[], focusPos?:number[]|null, focusWeight?:number, evaluate?:Function }} spec
   */
  playCinematic(spec) {
    if (!spec) { this.cinematic = null; return; }
    const duration = Math.max(0.05, spec.duration ?? 1.6);
    const blendIn = clamp(spec.blendIn ?? 0.25, 0.01, duration * 0.5);
    const blendOut = clamp(spec.blendOut ?? 0.35, 0.01, duration * 0.6);
    this.cinematic = {
      id: spec.id || (spec.kind || 'cinematic'),
      kind: spec.kind || 'event',
      duration,
      blendIn,
      blendOut,
      elapsed: 0,
      allowYaw: !!spec.allowYaw,
      yaw: spec.yaw || 0,
      pitchOffset: spec.pitchOffset || 0,
      zoomMul: spec.zoomMul ?? 1,
      heightOffset: spec.heightOffset || 0,
      lookOffset: spec.lookOffset || [0, 0, 0],
      focusPos: spec.focusPos || null,
      focusWeight: spec.focusWeight ?? 0,
      evaluate: typeof spec.evaluate === 'function' ? spec.evaluate : null,
    };
  }
  stopCinematic() {
    this.cinematic = null;
  }
  isCinematicActive() {
    return !!this.cinematic;
  }
  sampleCinematic(safeDt) {
    const c = this.cinematic;
    if (!c) return null;
    c.elapsed += safeDt;
    if (c.elapsed >= c.duration) {
      this.cinematic = null;
      return null;
    }
    const inW = smoothstep(c.elapsed / c.blendIn);
    const outW = smoothstep((c.duration - c.elapsed) / c.blendOut);
    const weight = clamp01(Math.min(inW, outW));
    const normT = clamp01(c.elapsed / c.duration);
    const sampled = c.evaluate ? { ...c, ...(c.evaluate(normT, c.elapsed) || {}) } : c;
    const lo = sampled.lookOffset || [0, 0, 0];
    const fp = sampled.focusPos || null;
    return {
      id: c.id,
      kind: c.kind,
      weight,
      allowYaw: !!sampled.allowYaw,
      yaw: sampled.yaw || 0,
      pitchOffset: sampled.pitchOffset || 0,
      zoomMul: sampled.zoomMul ?? 1,
      heightOffset: sampled.heightOffset || 0,
      lookX: lo[0] || 0,
      lookY: lo[1] || 0,
      lookZ: lo[2] || 0,
      focusX: fp ? fp[0] : 0,
      focusZ: fp ? fp[1] : 0,
      focusWeight: fp ? clamp01(sampled.focusWeight ?? 0) : 0,
    };
  }
  /**
   * @param {{ x:number, y:number, z:number }} pos  주인공 월드 좌표(m)
   * @param {number} dt                            프레임 간격(초)
   * @param {{ snap?:boolean, inCombat?:boolean, land?:boolean, allowYaw?:boolean }} opts
   */
  update(pos, dt, { snap = false, inCombat = false, land = true, allowYaw = false } = {}) {
    const safeDt = Math.max(1 / 240, Math.min(0.1, dt || 1 / 60));
    const cine = snap ? null : this.sampleCinematic(safeDt);
    if (!this.profile && !cine) {
      this.activeZone = null;
      this.activeSpline = null;
      this.descend = 0;
      return { ...NEUTRAL, yawRad: 0, leadVecX: 0, leadVecZ: 0, descend: 0, activeZone: null, activeSpline: null, cinematic: null };
    }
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
    for (const z of this.profile?.zones || []) {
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
    for (const sp of this.profile?.splines || []) {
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
    if (this.profile?.defaultLead) {
      target.leadX = this.profile.defaultLead[0];
      target.leadZ = this.profile.defaultLead[1];
    }
    for (const prio of [...tiers.keys()].sort((a, b) => a - b)) {
      const items = tiers.get(prio);
      let sumW = 0;
      const acc = { yaw: 0, pitchOffset: 0, fovOffset: 0, minPitch: 0, fogDensityMul: 0, exposureMul: 0, satMul: 0, zoomMul: 0, heightOffset: 0, lookX: 0, lookY: 0, lookZ: 0, focusX: 0, focusZ: 0, focusWeight: 0, leadX: 0, leadZ: 0 };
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
      const dlo = descendSpec.lookOffset || [0, -0.7, 1.9];
      target.yaw += (descendSpec.yawOffset || 0) * d;
      target.pitchOffset += (descendSpec.pitchOffset || 0) * d;
      target.zoomMul *= mix(1, descendSpec.zoomMul ?? 1, d);
      target.heightOffset += (descendSpec.heightOffset || 0) * d;
      target.lookX += dlo[0] * d;
      target.lookY += dlo[1] * d;
      target.lookZ += dlo[2] * d;
    }

    // 3) 전투·사냥터에서는 yaw 회전 금지; 마을 구역 고정 yaw(profile.allowZoneYaw) 또는 시네마틱 allowYaw=true만 허용
    const effectiveAllowYaw = allowYaw || !!cine?.allowYaw || (!inCombat && !!this.profile?.allowZoneYaw);
    if (!effectiveAllowYaw) {
      target.yaw = 0;
    } else if (inCombat && !cine) {
      const scale = this.profile?.combatYawScale ?? 0.30;
      target.yaw = clamp(target.yaw * scale, -8, 8);
    }

    // 명시적 시네마틱 트랙 블렌딩 (보스 등장·궁극기 등)
    if (cine && cine.weight > 0) {
      const w = cine.weight;
      target.yaw = mix(target.yaw, cine.allowYaw ? cine.yaw : 0, w);
      target.pitchOffset = mix(target.pitchOffset, cine.pitchOffset, w);
      target.zoomMul = mix(target.zoomMul, cine.zoomMul, w);
      target.heightOffset = mix(target.heightOffset, cine.heightOffset, w);
      target.lookX = mix(target.lookX, cine.lookX, w);
      target.lookY = mix(target.lookY, cine.lookY, w);
      target.lookZ = mix(target.lookZ, cine.lookZ, w);
      if (cine.focusWeight > 0) {
        target.focusX = mix(target.focusX, cine.focusX, w);
        target.focusZ = mix(target.focusZ, cine.focusZ, w);
        target.focusWeight = mix(target.focusWeight, cine.focusWeight, w);
      }
      target.leadX *= (1 - w);
      target.leadZ *= (1 - w);
    }

    // 세로(모바일 포트레이트)에서는 좌우 오프셋·리드를 절제해 캐릭터가 HUD/가장자리에 몰리지 않게 유지
    if (!land) {
      target.lookX *= 0.55;
      target.leadX *= 0.55;
      target.focusWeight *= 0.6;
    }

    // 4) 부드러운 보간 + 회전 각속도 상한 (마을 구역 전환 0.9~1.3초 목표: transitionRate≈2.3)
    if (snap) {
      this.state = { ...target };
    } else {
      const zRate = this.profile?.transitionRate ?? 3.2;
      const ratePos = cine ? 7.5 : zRate;
      const rateZoom = cine ? 6.5 : Math.min(2.6, zRate);
      const rateYaw = cine ? 6.5 : Math.min(3.0, zRate);
      const kPos = 1 - Math.exp(-ratePos * safeDt);
      const kZoom = 1 - Math.exp(-rateZoom * safeDt);
      const kYaw = 1 - Math.exp(-rateYaw * safeDt);
      const maxYawSpeed = cine ? 72 : (inCombat ? (this.profile?.combatMaxYawSpeedDeg ?? 12) : (this.profile?.maxYawSpeedDeg ?? 38));
      const maxYawStep = maxYawSpeed * safeDt;
      const wantYaw = mix(this.state.yaw, target.yaw, kYaw);
      const yawDelta = clamp(wantYaw - this.state.yaw, -maxYawStep, maxYawStep);
      this.state.yaw += yawDelta;
      this.state.pitchOffset = mix(this.state.pitchOffset, target.pitchOffset, kPos);
      this.state.fovOffset = mix(this.state.fovOffset, target.fovOffset, kPos);
      this.state.minPitch = mix(this.state.minPitch, target.minPitch, kPos);
      this.state.fogDensityMul = mix(this.state.fogDensityMul, target.fogDensityMul, kPos);
      this.state.exposureMul = mix(this.state.exposureMul, target.exposureMul, kPos);
      this.state.satMul = mix(this.state.satMul, target.satMul, kPos);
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
      cinematic: cine ? { id: cine.id, kind: cine.kind, weight: cine.weight } : null,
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
