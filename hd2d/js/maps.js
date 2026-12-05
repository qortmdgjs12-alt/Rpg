import { VILLAGE_BOUNDS, VILLAGE_DISTRICTS, VILLAGE_ROUTES, VILLAGE_STREAM, VILLAGE_BRIDGES, FORGE_FOOTBRIDGE,
  VILLAGE_GROVES, VILLAGE_GARDEN_BEDS, VILLAGE_LANTERNS, FORGE_STREET_PROPS, UPPER_TERRACE, UPPER_STEPS, UPPER_HOMES,
  bridgeSpan, streamSection, villageHeightAt } from './village-layout.js';

/* =========================================================
   HD-2D 데모 — 맵 정의 (논리 + 3D 배치 공통 데이터)
   좌표는 미터(X 오른쪽, Z 카메라 쪽)로 적고, 논리 좌표(본편 픽셀 평면)로 변환한다.
   ========================================================= */
export const PX = 1 / 34;          // 논리 1픽셀 = 1/34 m (스프라이트 1px 도 동일 → 96px 프레임 ≈ 2.8 m)
export const ZK = 1.18;            // 본편의 세로 압축(이동 .85)을 3D 에서 되돌리는 깊이 배율
export const toL = (X, Z) => [X / PX, Z / (PX * ZK)];
export const toW = (x, y) => [x * PX, y * PX * ZK];

const rect = (x0, z0, x1, z1) => { const [a, b] = toL(Math.min(x0, x1), Math.min(z0, z1)), [c, d] = toL(Math.max(x0, x1), Math.max(z0, z1)); return { x: a, y: b, w: c - a, h: d - b }; };
const circ = (X, Z, r) => { const [x, y] = toL(X, Z); return { x, y, r: r / PX, rx: r / PX, ry: r / (PX * ZK) }; };
const pt = (X, Z, ...rest) => [...toL(X, Z), ...rest];
const bounds = (x0, z0, x1, z1) => { const [a, b] = toL(x0, z0), [c, d] = toL(x1, z1); return [a, b, c, d]; };
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- 달빛 마을
const TOWN_BLD = {
  guild: { cx: 0, cz: -12.6, w: 8, d: 4.4, h: 4.2, base: 1.2, door: 'front', name: '모험가 길드', npc: 'guild', tower: true },
  smith: { cx: -10, cz: -5.2, w: 6.4, d: 4.6, h: 3.4, door: 'front', name: '대장간', npc: 'smith', enter: 'smithy', chimney: true },
  shop: { cx: 10, cz: -5.2, w: 6.4, d: 4.6, h: 3.4, door: 'front', name: '잡화점', npc: 'shop', awning: true },
  alch: { cx: -13.6, cz: 6.6, w: 4.6, d: 5, h: 3.2, door: 'east', name: '연금술 공방', npc: 'alch', chimney: true },
  chief: { cx: 13.6, cz: 6.6, w: 4.6, d: 5, h: 3.4, door: 'west', name: '촌장의 집', npc: 'chief' },
};
const doorPos = b => b.door === 'front' ? [b.cx, b.cz + b.d / 2] : b.door === 'east' ? [b.cx + b.w / 2, b.cz] : [b.cx - b.w / 2, b.cz];
const quarterTurn = Math.PI / 2;
const home = { model: 'timber_house', w: 4.2, d: 3.45, doorX: -.56 };
const facing = { front: 0, east: quarterTurn, west: -quarterTurn };
const facadeAtDoor = (id, spec, scale, solids = []) => {
  const b = TOWN_BLD[id], [doorX, doorZ] = doorPos(b), ry = facing[b.door];
  // Native GLB door face, including the timber door's offset from the wall.
  const x = spec.doorX * scale, z = (spec.d / 2 + .20) * scale;
  return { ...spec, id, x: doorX - x * Math.cos(ry) - z * Math.sin(ry),
    z: doorZ + x * Math.sin(ry) - z * Math.cos(ry), scale, ry, solids };
};
/** Round 1 승인 배경 건축 6채 (ASSET_CONTRACT §12.7 — 서비스·입구·NPC 없음, 4×4 m 발자국 충돌) */
export const FORGE_STREET_FACADES = [
  { id: 'FS-E1', model: 'v2/fs_e1_canopy', x: -22.4, z: -17.6, w: 4, d: 4, ry: -quarterTurn, scale: 1, kit: true },
  { id: 'FS-E2', model: 'v2/fs_e2_foundry', x: -22.4, z: -24.2, w: 4, d: 4, ry: -quarterTurn, scale: 1, kit: true },
  { id: 'FS-W1', model: 'v2/fs_w1_canopy', x: -34.2, z: -16.8, w: 4, d: 4, ry: quarterTurn, scale: 1, kit: true },
  { id: 'FS-W2', model: 'v2/fs_w2_smithy', x: -34.6, z: -23.6, w: 4, d: 4, ry: quarterTurn, scale: 1, kit: true },
  { id: 'FS-N1', model: 'v2/fs_n1_smelter', x: -33.8, z: -30.8, w: 4, d: 4, ry: 0, scale: 1, kit: true },
  { id: 'FS-N2', model: 'v2/fs_n2_gatehouse', x: -23.2, z: -30.8, w: 4, d: 4, ry: 0, scale: 1, kit: true },
];
export const TOWN_FACADES = [
  facadeAtDoor('smith', { model: 'smithy_exterior', w: 4.95, d: 3.75, doorX: -.95 }, 1.13,
    [[-.41, 3, .24, .24], [2.09, 3, .24, .24], [.84, 2.14, 1.48, .53]]),
  facadeAtDoor('shop', { model: 'general_store', w: 5.2, d: 3.55, doorX: -1.45 }, 1.01,
    [[-.43, 2.895, .24, .24], [2.20, 2.895, .24, .24], [.88, 2.06, 1.63, .56]]),
  facadeAtDoor('alch', home, 1.06),
  facadeAtDoor('chief', home, 1.06),
  { ...home, x: -10.2, z: -13.45, y: 1.2, scale: .91, ry: 0 },
  { ...home, x: 9.6, z: -13.4, y: 1.2, scale: 1, ry: 0 },
  ...UPPER_HOMES.map(house => ({ ...home, ...house, y: UPPER_TERRACE.height })),
  { model: 'moon_inn', x: 9.9, z: 3.15, w: 5.6, d: 4.05, scale: .87, ry: -quarterTurn },
  ...FORGE_STREET_FACADES,
];
export const TOWN_GARDENS = [
  { x: -3.85, z: 4.35, w: 1.95, d: 1.05, h: .24, ry: -.52 },
  { x: 3.25, z: 5.35, w: 1.45, d: .92, h: .20, ry: .18 },
  { x: -5.10, z: -4.35, w: 2.55, d: 1.18, h: .34, ry: .24 },
  { x: 4.55, z: -5.05, w: 1.65, d: 1.08, h: .30, ry: -.35 },
  { x: -8.35, z: 10.65, w: 3.10, d: 1.35, h: .38, ry: -.18, hedge: true },
  { x: 6.55, z: 11.15, w: 2.15, d: 1.10, h: .30, ry: .08, hedge: true },
];
export const TOWN_FENCES = [[-5.3, -9.55], [5.3, -9.55], [-8.22, -9.55], [8.22, -9.55]];
export const TOWN_INN_SIGN = { x: 7.65, z: 5.55, w: .48, d: .44, ry: .24 };
export const TOWN_ARCHES = [
  { x: 0, z: 13.02, ry: 0 },
  { x: 17, z: .50, ry: -quarterTurn },
];

function townFootprint({ x, z, ry = 0, scale = 1 }, [dx, dz, w, d]) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const cx = x + (dx * c + dz * s) * scale, cz = z + (dz * c - dx * s) * scale;
  const rx = (w * Math.abs(c) + d * Math.abs(s)) * scale / 2;
  const rz = (w * Math.abs(s) + d * Math.abs(c)) * scale / 2;
  return rect(cx - rx, cz - rz, cx + rx, cz + rz);
}
function villageLandscapeColliders() {
  const { left, right, front } = UPPER_TERRACE;
  const { x, width, north, south } = UPPER_STEPS;
  const min = x - width / 2, max = x + width / 2;
  const solid = [
    rect(-28, 12.2, -17.5, 13.5),
    rect(left, front - .36, min, front + .29), rect(max, front - .36, right, front + .29),
    rect(min - .18, north, min + .12, south), rect(max - .12, north, max + .18, south),
  ];
  // ASSET_CONTRACT §12.7: 기존 분할(.56m) 기준으로 바깥 수면과 기존 다리 2곳을 보존하고,
  // forge-footbridge 구간 Z ∈ [-9.10, -6.40]과 겹치는 6개 원본만 잘라낸다.
  const fbN = FORGE_FOOTBRIDGE.z - FORGE_FOOTBRIDGE.halfWidth;
  const fbS = FORGE_FOOTBRIDGE.z + FORGE_FOOTBRIDGE.halfWidth;
  const water = (a, b) => {
    for (let z = a; z < b; z += .56) {
      const end = Math.min(b, z + .56), mid = (z + end) / 2;
      const section = streamSection(mid);
      const x0 = section.x - section.width, x1 = section.x + section.width;
      if (z < fbS && end > fbN) {
        if (z < fbN) solid.push(rect(x0, toW(0, toL(0, z)[1])[1], x1, fbN));
        if (end > fbS) solid.push(rect(x0, fbS, x1, toW(0, toL(0, end)[1])[1]));
        continue;
      }
      solid.push(rect(x0, z, x1, end));
    }
  };
  let z = VILLAGE_STREAM.north;
  for (const bridge of VILLAGE_BRIDGES) {
    const [left, right] = bridgeSpan(bridge), band = bridge.halfWidth;
    water(z, bridge.z - band);
    for (const side of [-1, 1]) {
      const rail = bridge.z + side * band;
      solid.push(rect(left, rail - .09, right, rail + .09));
    }
    z = bridge.z + band;
  }
  water(z, Math.min(VILLAGE_STREAM.south, VILLAGE_BOUNDS[3] + 1));
  for (const [x, z, s] of VILLAGE_GROVES) solid.push(circ(x, z, .39 * s));
  for (const [x, z] of VILLAGE_LANTERNS) solid.push(circ(x, z, .25));
  for (const [x, z, w, d, ry] of VILLAGE_GARDEN_BEDS) solid.push(townFootprint({ x, z, ry }, [0, 0, w, d]));
  // Round 1 승인 외곽·빈 공간·테라스 서측 경계(5), 신규 석조 다리 난간(2), 건물 4×4m 발자국(6), 소품(6)
  solid.push(
    rect(-41, -34.5, -40, 13),
    rect(-40, -34.5, 17, -33.5),
    rect(-17.5, -33.5, 17, -24.5),
    rect(-18.2, -33.5, -17.5, -9.1),
    rect(-40, -9.1, -27.5, 13),
  );
  const [fbL, fbR] = bridgeSpan(FORGE_FOOTBRIDGE);
  solid.push(rect(fbL, -9.28, fbR, -9.1), rect(fbL, -6.4, fbR, -6.22));
  for (const f of FORGE_STREET_FACADES) solid.push(rect(f.x - f.w / 2, f.z - f.d / 2, f.x + f.w / 2, f.z + f.d / 2));
  for (const p of FORGE_STREET_PROPS) solid.push(circ(p.x, p.z, p.r));
  return solid;
}
const legacyTownHeight = (x, z) => z < -9.5 ? 1.2
  : z < -7.5 && Math.abs(x) < 2.25 ? 1.2 * (1 - (z + 9.5) / 2) : 0;

const townColliders = detailed => {
  const c = [];
  for (const [id, b] of Object.entries(TOWN_BLD)) {
    if (!detailed || id === 'guild') c.push(rect(b.cx - b.w / 2 - .1, b.cz - b.d / 2 - .1, b.cx + b.w / 2 + .1, b.cz + b.d / 2 + .05));
  }
  if (detailed) {
    for (const f of TOWN_FACADES) {
      if (f.kit) continue;   // Round 1 배경 건물 6채는 승인된 정확한 4×4m 발자국을 villageLandscapeColliders()에서 1회 등록
      c.push(townFootprint(f, [0, 0, f.w + .05, f.d + .05]));
      for (const solid of f.solids || []) c.push(townFootprint(f, solid));
    }
    for (const bed of [...TOWN_GARDENS, TOWN_INN_SIGN]) c.push(townFootprint(bed, [0, 0, bed.w, bed.d]));
    for (const arch of TOWN_ARCHES) {
      for (const side of [-1, 1]) c.push(townFootprint(arch, [side * 2.53, 0, 1.10, 1.13]));
    }
    for (const [x, z] of TOWN_FENCES) c.push(rect(x - 1.53, z - .13, x + 1.53, z + .13));
    c.push(...villageLandscapeColliders());
  }
  // 테라스 앞 단(계단 구간 제외)과 계단 난간
  c.push(rect(-17.5, -9.9, -2.25, -9.25), rect(2.25, -9.9, 17.5, -9.25));
  const stairRail = detailed ? 1.72 : 2.15;
  c.push(rect(-2.6, -9.6, -stairRail, -7.4), rect(stairRail, -9.6, 2.6, -7.4));
  c.push(circ(0, 1, 2.45));                                       // 분수대
  for (const [x, z] of detailed ? TOWN_REBUILT_LAMPS : TOWN_LAMPS) c.push(circ(x, z, .28));
  for (const [x, z, s] of TOWN_TREES) c.push(circ(x, z, .5 * s));
  for (const p of detailed ? TOWN_REBUILT_PROPS : TOWN_PROPS) if (p.col) c.push(p.r ? circ(p.x, p.z, p.r) : rect(p.x - p.w / 2, p.z - p.d / 2, p.x + p.w / 2, p.z + p.d / 2));
  c.push(rect(-17.5, 12.2, -2.2, 13.6), rect(2.2, 12.2, 17.5, 13.6)); // 남쪽 담장
  return c;
};
export const TOWN_LAMPS = [[-4.2, -2.6], [4.2, -2.6], [-4.2, 5.2], [4.2, 5.2], [-9, 9.6], [9, 9.6], [-1.6, -12.8 + 3.6], [15.6, -1.2]];
export const TOWN_REBUILT_LAMPS = [
  [-4.75, -1.35], [3.85, -2.25], [-5.15, 5.65], [3.75, 4.85],
  [-9.65, 9.15], [8.35, 10.15], [-1.6, -12.8 + 3.6], [15.6, -1.2],
];
export const TOWN_TREES = [[-16, -1.2, 1.1], [-16.2, 11, 1.3], [16.2, 11, 1.2], [-6.5, -8.8, .8], [6.5, -8.8, .8], [-15.8, -11, 1.2], [15.8, -11, 1.2]];
export const TOWN_PROPS = [
  { k: 'barrel', x: -6.2, z: -2.2, r: .38, col: 1 }, { k: 'barrel', x: -6.2, z: -1.4, r: .38, col: 1 }, { k: 'crate', x: 6.3, z: -2.1, w: .8, d: .8, col: 1 },
  { k: 'crate', x: 6.9, z: -1.3, w: .7, d: .7, col: 1, s: .85 }, { k: 'bench', x: -3.8, z: 8.6, w: 1.8, d: .55, col: 1 }, { k: 'bench', x: 3.8, z: 8.6, w: 1.8, d: .55, col: 1 },
  { k: 'cart', x: -10.5, z: 1.2, w: 2.2, d: 1.2, col: 1 }, { k: 'sign', x: 15.2, z: 3.1, r: .2, col: 1, text: '폐허 →' }, { k: 'well', x: 8.6, z: 9.4, r: .9, col: 1 },
  { k: 'anvilSign', x: -12.9, z: -2.1, r: .25, col: 1 },
];
export const TOWN_REBUILT_PROPS = [
  { k: 'barrel', x: -7.48, z: -1.17, r: .38, col: 1 }, { k: 'barrel', x: -8.28, z: -1.28, r: .38, col: 1 },
  { k: 'bench', x: -4.65, z: 9.35, w: 1.8, d: .55, ry: .34, col: 1 },
  { k: 'bench', x: 3.95, z: -3.55, w: 1.8, d: .55, ry: -.52, col: 1 },
  ...TOWN_PROPS.filter(p => p.k !== 'barrel' && p.k !== 'bench'),
];
export const TOWN_PUDDLES = [[-2.8, 4.8, 1.3, .7], [3.4, -1.6, 1.0, .55], [6.8, 3.4, 1.5, .8], [-6.6, 2.6, 1.1, .6], [1.5, 9.2, 1.2, .5], [-1.4, -6.2, .9, .45], [11.8, 0.8, 1.3, .6]];

export const TOWN = {
  id: 'town', name: '달빛 마을', sub: 'Moonlit Hamlet', safe: true, moveMul: 1.3,   // v4.4.4: 마을 걷기만 1.3배 (실내·전투 지역·스킬 속도는 그대로)
  bounds: bounds(...VILLAGE_BOUNDS), BLD: TOWN_BLD, doorPos,
  districts: VILLAGE_DISTRICTS, routeGuides: VILLAGE_ROUTES,
  get colliders() { return this._c || (this._c = townColliders(true)); },
  exits: [{ ...rect(16.2, -1.6, 17.5, 2.6), to: 'ruins', at: [0, 8.6], label: '폐허 전투 구역' }],
  interacts: Object.entries(TOWN_BLD).map(([id, b]) => { const [X, Z] = doorPos(b); const off = b.door === 'front' ? [0, .55] : b.door === 'east' ? [.55, 0] : [-.55, 0]; const [x, y] = toL(X + off[0], Z + off[1]); return { id, kind: 'enter', x, y, r: 30, guideRadius: id === 'guild' ? 14 : undefined, label: b.name + ' 들어가기', bld: b, to: b.enter || id }; })
    .concat([{ id: 'sign', kind: 'read', ...(([x, y]) => ({ x, y }))(toL(15.2, 3.4)), r: 26, label: '읽기', text: '동쪽 길 — 옛 신전 폐허. 늑대의 울음이 그치지 않는다.' }]),
  respawn: toL(0, 6.5), start: toL(0, 6.5), startDir: 'u',
  npcs: [
    { id: 'guardA', kind: 'guard', name: '마을 경비병', ai: 'patrol', speed: 24, path: [pt(-6.9, -1.4, 1.2), pt(-6.9, -2.5, 0), pt(5.6, -2.5, 0), pt(5.6, -.55, 0), pt(6.5, -.55, 0), pt(6.5, 3.4, 1.5, 'look', 1.5), pt(6.5, 8.2, 0), pt(-6.5, 8.2, 1.2), pt(-6.5, 3.4, 0)], talk: true, lines: ['밤에도 순찰은 계속된다. 폐허 쪽 늑대가 심상치 않아.', '분수대 물은 달빛을 머금는다더군. 미신이지만.'], ...(([x, y]) => ({ x, y }))(toL(-6.9, -1.4)) },
    { id: 'guardB', kind: 'guard', name: '테라스 경비병', ai: 'patrol', speed: 22, path: [pt(-14.5, -11.2, 2), pt(-6, -11.2, 0), pt(-6, -11.2, 2.5, 'look', 2.5), pt(-14.5, -11.2, 0)], talk: true, lines: ['길드 앞은 내가 지킨다.', '계단 조심하게. 이끼가 미끄럽거든.'], ...(([x, y]) => ({ x, y }))(toL(-14.5, -11.2)) },
    { id: 'guardC', kind: 'guard', name: '동문 경비병', ai: 'patrol', speed: 20, path: [pt(13.6, -0.2, 3, 'look', 3, 1), pt(13.6, 2.2, 3, 'look', 3, -1)], talk: true, lines: ['동쪽 폐허는 위험하다. 늑대왕의 울음이 들린다면 돌아오게.'], ...(([x, y]) => ({ x, y }))(toL(13.6, -0.2)) },
    { id: 'villA', kind: 'villagerA', name: '꽃 파는 소녀', ai: 'wander', speed: 18, area: [...toL(-9, 3.3), ...toL(-3.2, 10.8)], talk: true, lines: ['보랏빛 달맞이꽃이에요. 밤에만 피어요.'], ...(([x, y]) => ({ x, y }))(toL(-6, 7)) },
    { id: 'villB', kind: 'villagerB', name: '늙은 어부', ai: 'wander', speed: 14, area: [...toL(3.2, 5.8), ...toL(8, 10.8)], talk: true, lines: ['이 마을 물웅덩이는 마르질 않아. 달이 비칠 때 보게.'], ...(([x, y]) => ({ x, y }))(toL(6, 7)) },
    { id: 'villC', kind: 'villagerC', name: '수습 연금술사', ai: 'wander', speed: 20, area: [...toL(-9, -1.6), ...toL(-5.2, 5.2)], talk: true, lines: ['세라 선생님은 공방 안에 계세요. 문을 두드려 보세요.'], ...(([x, y]) => ({ x, y }))(toL(-7, 0)) },
  ],
  heightAt: villageHeightAt,
  cam: { profile: 'town', fov: 29, pitch: 35, minPitch: 18, maxPitch: 38, width: 5.2, wide: 13.8, lookY: 0.0, lookZ: -.15, portLookY: .05, portLookZ: .50, area: [-44, 20], areaZ: [-38.5, 16], minX: -12.4, maxX: 12.4, minZ: -11, maxZ: 8.2, dofBand: .42, dofBlur: .26, dofNearBand: 4.2, dofNearRamp: 5.5, dofFarBand: 11.0, dofFarRamp: 18.0, dofNearBlur: .48, dofFarBlur: .34 },
  env: 'town',
};
// Copy property descriptors so the rebuilt collision cache stays lazy and independent.
export const TOWN_LEGACY = Object.defineProperties({}, {
  ...Object.getOwnPropertyDescriptors(TOWN),
  colliders: { enumerable: true, get() { return this._c || (this._c = townColliders(false)); } },
  bounds: { enumerable: true, value: bounds(-17, -15.2, 17, 13) },
  heightAt: { enumerable: true, value: legacyTownHeight },
  districts: { enumerable: true, value: [] },
  routeGuides: { enumerable: true, value: [] },
  cam: { enumerable: true, value: { ...TOWN.cam, area: [-20, 20], areaZ: [-20, 16] } },
});

// ---------------------------------------------------------------- 대장간 실내
const smithyFrontWall = [rect(-6, 4.25, -1.05, 5), rect(1.05, 4.25, 6, 5)];
export const SMITHY = {
  id: 'smithy', name: '바르크의 대장간', sub: 'Smithy of Bark', safe: true, moveMul: .9,
  bounds: bounds(-5.55, -4.05, 5.55, 4.4),
  colliders: [
    rect(-5.8, -4.65, -2.5, -2.42),          // 화로
    rect(-1.5, -1.77, .05, -.82),            // 모루
    rect(-5.73, -1.31, -4.47, .61),          // 담금질 수조
    rect(4.84, -4.08, 6.18, 1.52),           // 무기 진열대
    rect(1.29, -4.59, 4.36, -4.05),          // 선반
    rect(.01, -4.27, 1.23, -3.53), rect(-1.45, -4.32, .27, -3.39),   // 갑옷 거치대
    rect(1.84, 1.84, 4.16, 3.0),             // 작업대
    rect(1.8, 2.94, 2.6, 3.76),              // 작업용 의자
    circ(-5, 3.4, .45), circ(-4.2, 3.7, .44), circ(5, 3.6, .45),     // 통
    rect(-2.83, -4.19, -1.49, -3.5),          // 풀무 받침
    rect(1.25, -1.74, 3.95, -.81),           // 주문 카운터
    rect(.68, 2.08, 1.72, 3.12),             // 숫돌 받침
    rect(5.35, 1.59, 5.85, 3.31),            // 대기 벤치
    rect(-5.93, 1.31, -4.91, 2.59),          // 장작 더미
    rect(4.53, -4.13, 5.57, -3.27), rect(3.93, 3.55, 4.93, 4.35),   // 상자
    rect(-4.84, 1.26, -4, 2.09),             // 숯 자루
    circ(-3, -2.3, .22), circ(-4.3, .85, .23),                       // 석탄통·양동이
    ...smithyFrontWall,
  ],
  exits: [{ ...rect(-1, 4.3, 1, 5), to: 'town', at: [-10, -1.75], dir: 'd', label: '마을로' }],
  interacts: [],
  respawn: toL(0, 3.4), start: toL(0, 3.5), startDir: 'u',
  npcs: [
    { id: 'bark', kind: 'smith', name: DATA_NAME('smith'), ai: 'work', speed: 24, talk: true, reach: 40, portrait: 'npc.smith',
      path: [pt(-2.2, -1.9, .4, 'heat', 2.6, -1), pt(-1.95, -1.15, .2, 'hammer', 4.2, 1), pt(-2.2, -1.9, .3, 'heat', 1.8, -1), pt(-1.95, -1.15, .2, 'hammer', 3.4, 1), pt(-1.95, .2, 0), pt(.7, .2, 0), pt(.7, -2.35, 0), pt(3.2, -2.9, .2, 'inspect', 2.2, 1), pt(.7, -2.35, 0), pt(.7, .2, 0), pt(-1.95, .2, .6)],
      ...(([x, y]) => ({ x, y }))(toL(-2.2, -1.9)) },
  ],
  heightAt: () => 0,
  cam: { fov: 30, pitch: 44, width: 8.6, wide: 12.8, area: [-7, 7], areaZ: [-6, 7.5], maxView: 19.5,  minX: -2.0, maxX: 1.7, minZ: -1.6, maxZ: 1.6 },
  env: 'smithy',
};
export const SMITHY_LEGACY = {
  ...SMITHY,
  colliders: [
    rect(-6, -4.65, -2.7, -2.55),            // 화로
    rect(-1.35, -1.6, -.29, -1),             // 모루
    rect(-5.7, -1.25, -4.5, .55),            // 담금질 수조
    rect(5.25, -4.0, 6, 1.4),                // 무기 진열대
    rect(1.35, -4.45, 4.35, -3.85), rect(.45, -4.5, 1.25, -3.7),   // 선반·갑옷 거치대
    rect(1.9, 1.78, 4.1, 2.98),              // 작업대
    circ(-5, 3.4, .38), circ(-4.2, 3.7, .34), circ(5, 3.6, .38),     // 통
    rect(-3.05, -4.65, -1.55, -3.4),         // 풀무·석탄 더미
    ...smithyFrontWall,
  ],
};
function DATA_NAME(id) { return (typeof DATA !== 'undefined' && DATA.npcs[id] && DATA.npcs[id].name) || id; }

// ---------------------------------------------------------------- 폐허 전투 구역
export const RUIN_COLS = (() => { const a = []; for (let i = 0; i < 10; i++) { const ang = i / 10 * Math.PI * 2 + .2; a.push([Math.cos(ang) * 7.6, -2.6 + Math.sin(ang) * 6.4, [1, .35, 1, .7, 1, .2, 1, 1, .5, 1][i]]); } return a; })();
export const RUINS = {
  id: 'ruins', name: '옛 신전 폐허', sub: 'Ruined Sanctum', safe: false,
  bounds: bounds(-14, -13.2, 14, 10.9),
  get colliders() {
    if (this._c) return this._c;
    const c = [];
    for (const [x, z, h] of RUIN_COLS) if (Math.abs(z - 9) > 2 || Math.abs(x) > 2) c.push(circ(x, z, .62));
    c.push(rect(-6.5, -12.4, -3.4, -11.2), rect(3.6, -12.4, 7.2, -11.3));        // 무너진 벽 조각
    c.push(rect(-12.4, 3.2, -9.6, 4.2), rect(9.4, -6.4, 12.2, -5.4));            // 쓰러진 기둥
    c.push(circ(-11.2, -8.4, .55), circ(11.4, 6.6, .55), circ(-11.4, 7.8, .55), circ(11.3, -10.2, .55)); // 화로
    c.push(rect(-14.5, 10.4, -1.6, 11.5), rect(1.6, 10.4, 14.5, 11.5));          // 입구 벽
    return (this._c = c);
  },
  gate: rect(-1.7, 9.7, 1.7, 10.5),
  exits: [{ ...rect(-1.5, 10.35, 1.5, 11.4), to: 'town', at: [15.4, 0.6], dir: 'l', label: '마을로' }],
  interacts: [{ id: 'tablet', kind: 'tablet', ...(([x, y]) => ({ x, y }))(toL(-4.2, 7.6)), r: 30, label: '석판 조사' }],
  respawn: toL(0, 8.4), start: toL(0, 8.6), startDir: 'u',
  spawns: [[-5, 3], [5, 2.6], [-3.4, -6.5], [4, -7]].map(([X, Z]) => { const [x, y] = toL(X, Z); return { kind: 'wolf', lv: 9, x, y, n: 1 }; }),
  monsters: ['pup', 'wolf', 'shade', 'alpha'],   // 기존 퀘스트 처치 대상의 지역 (지도 목적지 표시용)
  arena: (() => { const [x, y] = toL(0, -2.6); return { x, y, r: 3.2 / PX }; })(),
  arenaReady: S => !S.mons.some(m => !m.dead && m.zone),
  npcs: [],
  heightAt(X, Z) { const d = Math.hypot(X, (Z + 2.6) * 1.0); return .42 * (1 - smooth(4.6, 5.2, d)); },
  cam: {
    profile: 'hunting', fov: 32, pitch: 40, width: 7.4, wide: 15.8, lookY: .15, lookZ: -.10, portLookY: .12, portLookZ: .85,
    bossZoom: .24, portBossZoom: .16,
    bossProfile: {
      pitch: 42, fov: 33, zoomMul: 1.24, portZoomMul: 1.18,
      bossFocusWeight: .28, portBossFocusWeight: .22,
      lookY: .22, lookZ: .05, portLookY: .16, portLookZ: .65,
      dofBand: .44, dofBlur: .16, dofNearBand: 5.5, dofNearRamp: 8.5, dofFarBand: 14.0, dofFarRamp: 26.0, dofNearBlur: .32, dofFarBlur: .18,
    },
    area: [-17, 17], areaZ: [-16, 13], minX: -8.6, maxX: 8.6, minZ: -8, maxZ: 6.2,
    dofBand: .42, dofBlur: .20, dofNearBand: 4.4, dofNearRamp: 7.2, dofFarBand: 11.5, dofFarRamp: 22.0, dofNearBlur: .44, dofFarBlur: .22,
  },
  env: 'ruins',
};


// Furniture dimensions are read by the renderer and the collision grid alike.
const ROOM_LAYOUTS = {
  shop: { sub: 'Linne’s General Store', color: 0xa68a5e, act: 'stock', furniture: [
    ['counter', 0, -1.4, 3.9, .72], ['goods', -3.9, -2.85, 1.65, 1.1], ['goods', 3.9, -2.85, 1.65, 1.1],
    ['shelves', 0, -4.0, 5.2, .65], ['crates', -3.8, 1.4, 1.2, 1.3], ['crates', 3.8, 2.05, 1.3, 1.15],
  ] },
  alch: { sub: 'Sera’s Apothecary', color: 0x587e78, act: 'brew', furniture: [
    ['counter', 0, -1.4, 3.6, .72], ['shelves', 0, -4.0, 5.1, .65], ['goods', -3.85, -2.9, 1.65, 1.05],
    ['cauldron', 2.8, -1.7, 1.7, 1.5], ['crates', -3.8, 2.1, 1.25, 1.12],
  ] },
  guild: { sub: 'Adventurers’ Guild', color: 0x71414d, act: 'read', furniture: [
    ['counter', 0, -1.4, 3.6, .7], ['shelves', -2.8, -4.0, 3.35, .65], ['weapons', 3.15, -3.8, 3.0, 1.0],
    ['table', -3.55, .95, 1.5, 2.6], ['table', 3.55, .95, 1.5, 2.6],
  ] },
  chief: { sub: 'Edrik’s House', color: 0x775843, act: 'read', furniture: [
    ['desk', 0, -1.4, 3.5, .75], ['shelves', 0, -4.0, 5.0, .65], ['hearth', -4.2, -2.2, 1.55, 1.4],
    ['table', 3.55, 1.55, 1.65, 1.25], ['goods', -3.6, 2.4, 1.1, .95],
  ] },
};
export const INTERIORS = Object.fromEntries(Object.entries(ROOM_LAYOUTS).map(([id, layout]) => {
  const door = TOWN.interacts.find(o => o.id === id);
  const [outX, outZ] = toW(door.x, door.y);
  const dir = { front: 'd', east: 'r', west: 'l' }[door.bld.door];
  const outside = [outX + (dir === 'r' ? .43 : dir === 'l' ? -.43 : 0), outZ + (dir === 'd' ? .43 : 0)];
  const exit = { ...rect(-.83, 3.86, .83, 4.45), to: 'town', at: outside, dir, label: '마을로' };
  const [x, y] = toL(0, -2.4);
  const right = id === 'alch' ? 1.7 : 2.0;
  return [id, {
    id, name: door.bld.name, sub: layout.sub, safe: true, env: 'smithy', moveMul: .9, room: layout,
    bounds: bounds(-5.5, -4.3, 5.5, 4.35),
    colliders: layout.furniture.map(([, X, Z, w, d]) => rect(X - w / 2, Z - d / 2, X + w / 2, Z + d / 2)),
    exits: [exit], interacts: [], start: toL(0, 3.3), respawn: toL(0, 3.3), startDir: 'u',
    npcs: [{ id, kind: id, x, y, name: DATA_NAME(id), ai: 'work', talk: true, reach: 64, face: 1, speed: 17,
      path: [pt(0, -2.4, .35, layout.act, 3.6, 1), pt(right, -2.45, .55, layout.act, 2.6, -1), pt(0, -2.4, .35), pt(-right, -2.43, .55, layout.act, 2.4, 1)] }],
    cam: { profile: 'interior', fov: 30, pitch: 24, minPitch: 20, wide: 7.9, width: 3.65, maxView: 14.0, portMaxH: 14.4, lookZ: -.72, lookY: .55, portLookZ: -.20, portLookY: .48, area: [-6.6, 6.6], areaZ: [-6.0, 6.8], minX: -2.0, maxX: 1.7, minZ: -1.6, maxZ: 1.6, dofBand: .40, dofBlur: .28, dofNearBand: 2.2, dofNearRamp: 4.6, dofFarBand: 5.8, dofFarRamp: 13.0, dofNearBlur: .70, dofFarBlur: .34 },
    heightAt: () => 0,
  }];
}));
// ---------------------------------------------------------------- v4.4.5 사냥터 (world-plan.json 시작 배치)
// start · obstacles · spawns 는 world metre(X/Z) → toL. exit.at 은 App.go 규약대로 metre.
// 각 지역은 남쪽 관문 하나로 마을 남문과 이어진다. 관문 양옆은 벽/덤불로 막아 보이는 길과 판정을 맞춘다.
const TOWN_SOUTH = [0, 10.7, 'u'];
function region({ id, name, sub, level, theme, bounds: [x0, z0, x1, z1], start, exit: [ex0, ez0, ex1, ez1], obstacles, extra = [], spawns, unlock, monsters, fog }) {
  const gateWall = [rect(x0 - .6, ez0, ex0, z1 + .6), rect(ex1, ez0, x1 + .6, z1 + .6)];
  return {
    id, name, sub, safe: false, region: true, level, theme, unlock, monsters, boundsM: [x0, z0, x1, z1], exitM: [ex0, ez0, ex1, ez1],
    bounds: bounds(x0, z0, x1, z1),
    colliders: [...obstacles.map(([X, Z, r]) => circ(X, Z, r)), ...extra, ...gateWall],
    obstacles, exits: [{ ...rect(ex0, ez0 + .25, ex1, ez1 + .5), to: 'town', at: TOWN_SOUTH, dir: 'u', label: '달빛 마을로' }],
    interacts: [], npcs: [],
    respawn: toL(start[0], start[1]), start: toL(start[0], start[1] - .4), startDir: 'u',
    spawns: spawns.map(([kind, lv, X, Z]) => { const [x, y] = toL(X, Z); return { kind, lv, x, y, n: 1, respawn: true }; }),
    heightAt: () => 0, fog,
    cam: { profile: 'hunting', fov: 32, pitch: 40, width: 7.4, wide: 15.4, lookY: .15, lookZ: -.25, portLookY: .12, portLookZ: .45, area: [x0 - 3, x1 + 3], areaZ: [z0 - 3, z1 + 2], minX: x0 + 5, maxX: x1 - 5, minZ: z0 + 5, maxZ: z1 - 5, dofBand: .42, dofBlur: .20, dofNearBand: 4.4, dofNearRamp: 7.2, dofFarBand: 11.5, dofFarRamp: 22.0, dofNearBlur: .46, dofFarBlur: .24 },
    env: theme,
  };
}
export const MOONWOOD = region({ id: 'moonwood', name: '달그림자 숲', sub: 'Moonshade Wood', level: [1, 4], theme: 'forest', unlock: 1,
  bounds: [-15, -13, 15, 13], start: [0, 10], exit: [-1.6, 11.7, 1.6, 13], monsters: ['pup', 'slime', 'boar', 'bat'], fog: 0x1a2620,
  obstacles: [[-8, -7, 1.1], [7, -4, 1.3], [-5, 1, 1.1], [7, 5, 1.0], [-10, 7, 1.5], [2, -9, 1.0]],
  extra: [rect(-13.5, -3.2, -9.5, -2.4), rect(10.5, 0.6, 14.5, 1.3), circ(11, -9.5, .8), circ(-12, 10, .9)],   // 쓰러진 통나무 · 큰 나무
  spawns: [['pup', 2, -6, 7], ['slime', 2, 4, 6], ['boar', 3, -9, -2], ['slime', 3, 5, -6], ['bat', 4, 0, -8]] });
export const MISTMARSH = region({ id: 'mistmarsh', name: '안개 늪지', sub: 'Mistmire Marsh', level: [4, 7], theme: 'marsh', unlock: 4,
  bounds: [-16, -14, 16, 13], start: [0, 10], exit: [-1.6, 11.7, 1.6, 13], monsters: ['spider', 'slime', 'mirewisp', 'bat'], fog: 0x1c2624,
  obstacles: [[-7, -5, 2.1], [7, 2, 2], [-9, 6, 1.4], [3, -8, 1.8], [-5, 0, 1]],   // 깊은 물웅덩이와 고목 (지날 수 없음)
  extra: [circ(12, -9, .7), circ(-13, -10, .8), circ(13, 8, .6)],
  spawns: [['spider', 5, -8, -1], ['slime', 5, 4, 5], ['mirewisp', 6, 8, -7], ['bat', 5, -3, -8], ['spider', 7, 0, 1]] });
export const IRONMINE = region({ id: 'ironmine', name: '잿빛 광산', sub: 'Ashen Mine', level: [7, 10], theme: 'mine', unlock: 7,
  bounds: [-15, -15, 15, 13], start: [0, 10], exit: [-1.6, 11.7, 1.6, 13], monsters: ['goblin', 'bat', 'golem', 'skeleton'], fog: 0x221d1a,
  obstacles: [[-7, -5, 1.4], [6, -6, 1.8], [-7, 4, 1.4], [7, 5, 1.5], [2, -10, 1.1]],
  extra: [rect(-15.6, -15.6, 15.6, -13.6), rect(-12.6, -1.2, -10.2, -.4), rect(9.8, -1.6, 12.4, -.8)],   // 갱도 안쪽 벽 · 광차
  spawns: [['goblin', 7, -4, 6], ['bat', 8, 4, 2], ['golem', 9, -5, -8], ['goblin', 8, 8, -1], ['skeleton', 10, 0, -6]] });
export const FROSTPASS = region({ id: 'frostpass', name: '서리바람 고개', sub: 'Frostwind Pass', level: [10, 12], theme: 'snow', unlock: 10,
  bounds: [-17, -15, 17, 14], start: [0, 11], exit: [-1.6, 12.7, 1.6, 14], monsters: ['wolf', 'shade', 'frostguard', 'golem'], fog: 0x26303a,
  obstacles: [[-8, -6, 1.6], [8, -7, 1.7], [-10, 4, 1.5], [10, 5, 1.8], [1, -11, 1]],
  extra: [circ(-14, -11, 1.2), circ(14, -12, 1.1), circ(-14.5, 9, 1), circ(14.5, 10, 1)],
  spawns: [['wolf', 10, -5, 6], ['shade', 10, 5, 4], ['frostguard', 11, -5, -7], ['golem', 11, 7, -2], ['frostguard', 12, 1, -7]] });
export const REGIONS = [MOONWOOD, MISTMARSH, IRONMINE, FROSTPASS];
// 마을 남문: 지나가면 여행 안내(지역 선택). 기존 남쪽 담장 틈(-2.2~2.2 m)과 일치한다.
TOWN.exits.push({ ...rect(-2.1, 12.45, 2.1, 13.4), to: 'regions', at: null, label: '남문 · 사냥터 길' });

// v4.8.2 대장간 실내 카메라: 낮은 사선 밀착 구도로 화로·모루·벽면 수직감과 캐릭터 조화를 강조
SMITHY.spriteEmissive = .16;   // v4.5.2: 화로의 주황·창의 푸른빛이 캐릭터 명암에 드러나도록 자체 발광을 낮춤
SMITHY_LEGACY.spriteEmissive = SMITHY.spriteEmissive;
Object.assign(SMITHY.cam, { profile: 'interior', pitch: 24, minPitch: 20, lookZ: -.78, lookY: .62, portLookZ: -.25, portLookY: .52, fov: 30, wide: 7.6, width: 3.55, maxView: 13.6, portMaxH: 14.0, area: [-6.8, 6.8], areaZ: [-5.8, 7.2], dofBand: .40, dofBlur: .28, dofNearBand: 2.2, dofNearRamp: 4.5, dofFarBand: 5.8, dofFarRamp: 13.0, dofNearBlur: .72, dofFarBlur: .34 });
export const MAPS = { town: TOWN, smithy: SMITHY, ...INTERIORS, ruins: RUINS, moonwood: MOONWOOD, mistmarsh: MISTMARSH, ironmine: IRONMINE, frostpass: FROSTPASS };
