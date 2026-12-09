export const QUALITY = Object.freeze({
  low: Object.freeze({ resScale: 0.65, maxLights: 1, bloom: false, tiltShift: false, particleCap: 0, shadowMode: 'off' }),
  mid: Object.freeze({ resScale: 0.85, maxLights: 2, bloom: false, tiltShift: false, particleCap: 0, shadowMode: 'off' }),
  high: Object.freeze({ resScale: 1, maxLights: 3, bloom: false, tiltShift: false, particleCap: 0, shadowMode: 'off' }),
});

export const CAMERA_TIERS = Object.freeze({ explore: 'story', combat: 'combat', boss: 'boss' });

const FIXTURE = { length: 20, width: 4.9, height: 3.8 };
/** @deprecated 런타임은 assets/train/manifest.json + train/js/loader/manifest.js 를 사용한다. */
export function fixtureFor(mode) {
  return {
    id: 'lounge-fixture-' + CAMERA_TIERS[mode],
    tier: CAMERA_TIERS[mode],
    interior: { size: { l: FIXTURE.length, w: FIXTURE.width, h: FIXTURE.height }, zones: [] },
    spawns: [{ x: 0, z: 0.3 }], doors: [], navGrid: null, cameraProfiles: {},
    lightingProfile: null, outsidePlate: null, kitModules: [],
  };
}

export function parseOptions(search) {
  const query = new URLSearchParams(search);
  const q = query.get('q');
  const cam = query.get('cam');
  const carId = query.get('car') || null;
  const pitch = Number(query.get('pitch'));
  const capture = query.get('capture') || null;
  const t = query.has('t') ? Number(query.get('t')) : capture ? 12 : 0;
  const fov = Number(query.get('fov'));
  const vh = Number(query.get('vh'));
  const diorama = query.get('diorama') === '1';
  const defaultPitch = diorama ? 38 : 43;
  const defaultProj = diorama ? 'persp' : 'ortho';
  const projParam = query.get('proj');
  let seed = 2166136261;
  for (const ch of capture ?? 'live') seed = Math.imul(seed ^ ch.codePointAt(0), 16777619);
  return {
    preset: Object.hasOwn(QUALITY, q) ? q : 'mid',
    mode: Object.hasOwn(CAMERA_TIERS, cam) ? cam : 'explore',
    carId,
    pitch: [18, 22, 38, 40, 43, 48].includes(pitch) ? pitch : defaultPitch,
    projection: projParam === 'persp' ? 'persp' : (projParam === 'ortho' ? 'ortho' : defaultProj),
    fov: fov >= 5 && fov <= 90 ? fov : 24,
    vh: vh >= 1 && vh <= 30 ? vh : null,
    hero: query.get('hero') !== '0',
    capture, seed: /^F[1-8]$/.test(capture) ? 1 : seed >>> 0,
    time: Number.isFinite(t) ? Math.max(0, Math.min(60, t)) : 0,
    fixedTime: Boolean(capture || query.has('t')),
    metrics: query.get('metrics') === '1',
    // ?look=1: PR #62 라운지 룩(조명·PMREM·설원·벨벳 시스)과 전투 FX 레이어를 켠다. 시각 승인 전까지 기본 꺼짐.
    look: query.get('look') === '1',
    // ?look=1&diorama=1: WP-4 스토리 객차 옆 단면 디오라마 렌더를 켠다. 기본 꺼짐.
    diorama,
  };
}
