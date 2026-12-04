// World-space metres. The same routes feed paving, walkability checks and future camera framing.
export const VILLAGE_BOUNDS = [-41, -34.5, 17, 13];
export const VILLAGE_DISTRICTS = [
  { id: 'plaza', bounds: [-5.5, -4, 5.5, 6], focus: [0, 1] },
  { id: 'market', bounds: [5.5, -7.8, 17, 6], focus: [9.3, .5] },
  { id: 'forge-lane', bounds: [-16.8, -8.5, -5.5, 4], focus: [-9.1, -1.2] },
  { id: 'river-garden', bounds: [-27.5, -9.15, -17.35, 12.8], focus: [-22.6, 5.8] },
  { id: 'upper-homes', bounds: [-17.5, -24.5, 17, -17.35], focus: [3, -19] },
  { id: 'forge-street', bounds: [-40, -33.5, -17.5, -9.1], focus: [-28.5, -21.5] },
];

export const UPPER_TERRACE = { left: -17.5, right: 17.5, front: -17.35, back: -25.45, height: 2.50 };
export const UPPER_STEPS = { x: 5.77, north: UPPER_TERRACE.front, south: -14.38, width: 2.6 };
export const VILLAGE_BRIDGES = [
  { id: 'market-footbridge', z: 2.5, halfWidth: 1.14 },
  { id: 'garden-footbridge', z: 8.9, halfWidth: 1.03 },
];
export const FORGE_FOOTBRIDGE = { id: 'forge-footbridge', z: -7.75, halfWidth: 1.35, stone: true };
export const ALL_VILLAGE_BRIDGES = [FORGE_FOOTBRIDGE, ...VILLAGE_BRIDGES];
export const VILLAGE_STREAM = { north: -10.1, south: 34, water: -.34 };
export const UPPER_HOMES = [
  { x: -11.52, z: -21.9, scale: .90, ry: .20 },
  { x: -3.52, z: -22.45, scale: 1.01, ry: -.19 },
  { x: 10.9, z: -21.58, scale: .96, ry: -.30 },
];
export const VILLAGE_GROVES = [
  [-24.8, -.8, .91], [-25.5, 7.7, 1.06], [-21.7, 11.2, .87],
  [-23.7, -6.3, 1.12], [-15, -22.4, .93], [3.1, -23.1, .79], [14.55, -20.8, .95],
];
export const VILLAGE_GARDEN_BEDS = [
  [-22.4, -.8, 2.45, 1.35, .27], [-25.45, 4.70, 2.48, 1.24, -.44],
  [-21.38, 7.45, 1.80, 1.04, .18], [-21.7, -4.85, 2.26, 1.1, -.33],
  [-8.1, -19.8, 1.82, .94, -.20], [3.42, -20.5, 2, .96, .31],
];
export const VILLAGE_LANTERNS = [[-21.1, 1.16], [-24.3, 8.75], [-17.0, 7.55], [4.1, -18.55], [-7.1, -18.87], [11.1, -18.64]];
export const FORGE_STREET_PROPS = [
  { model: 'torch', x: -31.55, z: -16.65, r: 0.28 },
  { model: 'torch', x: -25.35, z: -16.2, r: 0.28 },
  { model: 'brazier', x: -31.55, z: -21.25, r: 0.56 },
  { model: 'brazier', x: -25.35, z: -20.45, r: 0.56 },
  { model: 'torch', x: -31.55, z: -26.4, r: 0.28 },
  { model: 'torch', x: -25.35, z: -26.4, r: 0.28 },
];
export const PLAZA_CAMPFIRE = { x: 4.95, z: 3.45, scale: 0.65, maxRadius: 0.42, collision: false };

export const VILLAGE_ROUTES = [
  { from: 'plaza', to: 'south-gate', width: 3.32, surface: 'cobble', points: [[0, 4.42], [.25, 6.8], [.62, 9.3], [.22, 11.1], [0, 13.7]] },
  { from: 'plaza', to: 'guild', width: 3.88, surface: 'cobble', points: [[0, -2.1], [.25, -4.23], [-.12, -6.16], [0, -7.48]] },
  { from: 'plaza', to: 'forge-lane', width: 2.72, surface: 'cobble', points: [[-2.55, .8], [-5.9, 1.30], [-8.6, -.22], [-10.05, -2.52]] },
  { from: 'plaza', to: 'market', width: 3.08, surface: 'cobble', points: [[2.7, .9], [6.2, .45], [10.7, .04], [13.4, .44], [17.6, .5]] },
  { from: 'market', to: 'shop', width: 1.82, surface: 'flag', points: [[8.7, -.02], [9.83, -.91], [10, -2.6]] },
  { from: 'forge-lane', to: 'alch', width: 2.12, surface: 'flag', points: [[-5.85, 1.3], [-7.75, 3.85], [-9.2, 6.45], [-11.15, 6.6]] },
  { from: 'market', to: 'chief', width: 2.22, surface: 'flag', points: [[7.4, .4], [7.34, 3.63], [7.95, 6.85], [11.16, 6.6]] },
  { from: 'forge-lane', to: 'market-footbridge', width: 1.92, surface: 'dirt', points: [[-8, 2.8], [-11.1, 2.52], [-14.2, 2.5], [-16.65, 2.5]] },
  { from: 'south-gate', to: 'garden-footbridge', width: 1.92, surface: 'dirt', points: [[-1.3, 9.44], [-5.1, 9.12], [-8.4, 8.93], [-10.95, 9.10], [-14.3, 9.12], [-16.9, 8.9]] },
  { from: 'market-footbridge', to: 'garden-footbridge', width: 1.65, surface: 'dirt', points: [[-20.6, 2.5], [-22.7, 2.6], [-23.2, 4.24], [-22.68, 6.6], [-22.9, 8.8], [-20.54, 8.9]] },
  { from: 'river-garden', to: 'orchard-lookout', width: 1.43, surface: 'dirt', points: [[-22.7, 2.6], [-23.86, .98], [-24.05, -.9], [-25.26, -3.25], [-25.54, -5.7]] },
  { from: 'guild', to: 'upper-steps', width: 1.92, surface: 'flag', points: [[1.4, -10.06], [4.54, -10.06], [5.77, -11.27], [5.77, -12.2], [5.77, -14.38]] },
  { from: 'upper-steps', to: 'upper-homes', width: 1.92, surface: 'flag', points: [[5.77, -17.35], [4.7, -19.02], [.2, -19.3], [-5.88, -18.41], [-8.7, -18.45], [-12.38, -19.08], [-14.98, -19.2]] },
  { from: 'upper-steps', to: 'east-overlook', width: 1.54, surface: 'dirt', points: [[5.77, -17.35], [8.1, -18.37], [11.4, -17.96], [15.1, -18.65]] },
  // Round 1 승인 확장 보행로 (ASSET_CONTRACT §12.7)
  { from: 'forge-lane', to: 'forge-south-link', width: 1, surface: 'cobble', points: [[-10.05, -2.52], [-10.38, -0.56]] },
  { from: 'forge-south-link', to: 'forge-footbridge', width: 2, surface: 'cobble', points: [[-10.38, -0.56], [-12.3, -0.56], [-14.35, -0.75], [-14.55, -2.9], [-15.25, -5.2], [-16.45, -7.75], [-17.164065436863584, -7.75]] },
  { from: 'forge-footbridge', to: 'forge-street', width: 2.4, surface: 'cobble', points: [[-17.164065436863584, -7.75], [-21.499092939170044, -7.75], [-22.65, -7.75], [-24.8, -10.8]] },
  { from: 'forge-street', to: 'forge-street-north', width: 3.4, surface: 'cobble', points: [[-24.8, -10.8], [-28.5, -15], [-28.5, -20.5], [-28.5, -26.5], [-28.5, -31.5]] },
  { from: 'forge-street', to: 'river-garden', width: 2, surface: 'dirt', points: [[-24.8, -10.8], [-26.4, -8.2], [-25.54, -5.7]] },
];

const clamp01 = x => Math.max(0, Math.min(1, x));
const ease = x => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

export function streamSection(z) {
  return { x: -18.95 + .53 * Math.sin((z + 2.1) * .29) + .16 * Math.sin(z * .66),
    width: 1.03 + .13 * Math.cos(z * .78) + .08 * Math.sin(z * .34) };
}
export function bridgeSpan(bridge) {
  const { x, width } = streamSection(bridge.z);
  return [x - width - 1.05, x + width + 1.05];
}
export function bankHeight(x, z) {
  const ripple = .24 + .17 * Math.sin((z + 2) * .38) + .09 * Math.cos(x * 1.16 + z * .31);
  if (x < -17.5 && z < -9.5) {
    // forge-street 북향 완만한 단조 오르막: river-garden 경계(-9.5)에서 매끄럽게 이어져 북쪽 성탑 방향으로 고르게 상승
    const streetT = ease((-9.5 - z) / 4.5) * ease((-17.5 - x) / 3.2);
    const flatBase = ease((-x - 20) / 5.6) * mix(ripple, .22, streetT);
    const climb = ease((-9.5 - z) / 22.0) * ease((-17.5 - x) / 3.2) * .56;
    return flatBase + climb;
  }
  return ease((-x - 20) / 5.6) * ripple;
}
export function bridgeHeight(bridge, x) {
  const [left, right] = bridgeSpan(bridge);
  const t = clamp01((x - left) / (right - left));
  return mix(bankHeight(left, bridge.z), 0, t) + (bridge.stone ? .32 : .27) * Math.sin(t * Math.PI);
}
export function villageHeightAt(x, z) {
  if (x >= UPPER_TERRACE.left && z <= UPPER_TERRACE.front) return UPPER_TERRACE.height;
  if (Math.abs(x - UPPER_STEPS.x) < UPPER_STEPS.width / 2 && z < UPPER_STEPS.south) {
    return mix(1.2, UPPER_TERRACE.height, clamp01((UPPER_STEPS.south - z) / (UPPER_STEPS.south - UPPER_STEPS.north)));
  }
  if (z < -9.5 && x >= -17.5) return 1.2;
  if (z < -7.5 && Math.abs(x) < 2.25) return 1.2 * (1 - (z + 9.5) / 2);
  for (const bridge of ALL_VILLAGE_BRIDGES) {
    if (Math.abs(z - bridge.z) >= bridge.halfWidth) continue;
    const [left, right] = bridgeSpan(bridge);
    if (x >= left && x <= right) return bridgeHeight(bridge, x);
  }
  return streamBedHeight(x, z) + .025;
}

export function streamBedHeight(x, z) {
  if (z < VILLAGE_STREAM.north || z > VILLAGE_STREAM.south) return bankHeight(x, z) - .025;
  const channel = streamSection(z);
  const shore = ease((Math.abs(x - channel.x) - channel.width * .68) / (channel.width * .47));
  return mix(-.76, bankHeight(x, z) - .025, shore);
}
