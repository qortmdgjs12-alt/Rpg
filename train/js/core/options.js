export const QUALITY = Object.freeze({
  low: Object.freeze({ resScale: 0.65, maxLights: 1, bloom: false, tiltShift: false, particleCap: 0, shadowMode: 'off' }),
  mid: Object.freeze({ resScale: 0.85, maxLights: 2, bloom: false, tiltShift: false, particleCap: 0, shadowMode: 'off' }),
  high: Object.freeze({ resScale: 1, maxLights: 3, bloom: false, tiltShift: false, particleCap: 0, shadowMode: 'off' }),
});

export const CAMERA_TIERS = Object.freeze({ explore: 'story', combat: 'combat', boss: 'boss' });

const FIXTURE = { length: 20, width: 4.9, height: 3.8 };
export function fixtureFor(mode) {
  return {
    id: 'lounge-fixture-' + CAMERA_TIERS[mode],
    tier: CAMERA_TIERS[mode],
    interior: { size: { l: FIXTURE.length, w: FIXTURE.width, h: FIXTURE.height }, zones: [] },
    spawns: [{ x: 0, z: 0 }], doors: [], navGrid: null, cameraProfiles: {},
    lightingProfile: null, outsidePlate: null, kitModules: [],
  };
}

export function parseOptions(search) {
  const query = new URLSearchParams(search);
  const q = query.get('q');
  const cam = query.get('cam');
  const pitch = Number(query.get('pitch'));
  const capture = query.get('capture') || null;
  const t = Number(query.get('t'));
  let seed = 2166136261;
  for (const ch of capture ?? 'live') seed = Math.imul(seed ^ ch.codePointAt(0), 16777619);
  return {
    preset: Object.hasOwn(QUALITY, q) ? q : 'mid',
    mode: Object.hasOwn(CAMERA_TIERS, cam) ? cam : 'explore',
    pitch: [38, 43, 48].includes(pitch) ? pitch : 43,
    capture, seed: seed >>> 0, time: Number.isFinite(t) ? Math.max(0, Math.min(60, t)) : 0,
    fixedTime: Boolean(capture || query.has('t')),
    metrics: query.get('metrics') === '1',
  };
}
