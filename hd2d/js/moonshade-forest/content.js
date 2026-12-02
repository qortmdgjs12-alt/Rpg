// Moonshade gameplay placements are in world metres (X east, Z south).
export const FOREST_NPCS = {
  'moonshade-hunter': { name: '사냥꾼 로한', bld: '숲 입구 쉼터', position: [-14, 20.2], safeRadius: 2.6,
    spriteId: 'guild', portrait: 'npc.guild',
    hello: '이 쉼터에서는 한숨 돌려도 좋네. 입구 동쪽 공터에 어린 늑대 무리가 있고, 다리 너머 고목 지대에는 더 강한 짐승이 있지.' },
  'moonshade-herbalist': { name: '약초 채집가 이레', bld: '달빛 개울', position: [-9.5, 11.7], safeRadius: 1.8,
    spriteId: 'alch', portrait: 'npc.alch',
    hello: '달빛이 닿는 개울가에는 밤에 빛나는 버섯이 자라요. 다리 양쪽 둑을 살펴보세요.' },
  'moonshade-surveyor': { name: '유적 조사원 다온', bld: '고대 수목 지대', position: [-12.8, -8.6], safeRadius: 1.8,
    spriteId: 'chief', portrait: 'npc.chief',
    hello: '고목 뿌리와 북쪽 유적에 같은 무늬가 새겨져 있습니다. 직접 확인해 주실 수 있나요?' },
};

export const FOREST_TARGETS = [
  { id: 'creek-cap-west', position: [-14.4, 13.25], label: '달빛버섯 채집', asset: 'lumen_mushrooms' },
  { id: 'creek-cap-east', position: [-8.1, 10.6], label: '달빛버섯 채집', asset: 'lumen_mushrooms' },
  { id: 'creek-cap-north', position: [-9.6, 4.4], label: '달빛버섯 채집', asset: 'lumen_mushrooms' },
  { id: 'heartwood-runes', position: [-7.2, -6.6], label: '고목 뿌리 조사' },
  { id: 'ruins-inscription', position: [-10.9, -18.3], label: '유적 비문 조사' },
];

export const FOREST_QUESTS = {
  'moonshade-wolves': { giver: 'moonshade-hunter', region: 'moonwood', type: 'kill', mon: 'pup', encounter: 'entrance-pack',
    title: '입구의 늑대 무리', objective: '어린 늑대 처치', lv: 1, need: 5,
    desc: '쉼터 동쪽 공터의 어린 늑대 다섯 마리를 토벌해 주세요.',
    done: '덕분에 이제 이 길을 안심하고 지날 수 있겠군.', reward: { exp: 65, gold: 28, mats: { potion: 2 } } },
  'moonshade-caps': { giver: 'moonshade-herbalist', region: 'moonwood', type: 'interact',
    targets: ['creek-cap-west', 'creek-cap-east', 'creek-cap-north'], title: '개울가의 달빛버섯', objective: '달빛버섯 채집', lv: 1, need: 3,
    desc: '다리 남쪽 둑의 동서 양쪽과 북쪽 둑에서 빛나는 달빛버섯을 하나씩 채집해 주세요.',
    done: '갓에 물기가 맺혀 있네요. 이 정도면 약을 달이기에 충분해요.', reward: { exp: 70, gold: 32, mats: { potion: 2, elixir: 1 } } },
  'moonshade-runes': { giver: 'moonshade-surveyor', region: 'moonwood', type: 'interact',
    targets: ['heartwood-runes', 'ruins-inscription'], title: '뿌리와 돌에 남은 기록', objective: '고목과 유적 조사', lv: 2, need: 2,
    desc: '고목 남쪽의 뿌리와 북쪽 고대 유적의 제단 앞 비문을 조사해 주세요.',
    done: '두 무늬를 맞추니 개울 건너 동굴을 가리키는군요.', reward: { exp: 110, gold: 48, mats: { ore: 1 } }, next: 'moonshade-elite' },
  'moonshade-elite': { giver: 'moonshade-surveyor', region: 'moonwood', type: 'kill', mon: 'boar', encounter: 'cave-elite',
    after: 'moonshade-runes', title: '동굴의 정예 멧돼지', objective: '동굴 정예 멧돼지 처치', lv: 3, need: 1,
    desc: '폭포가 보이는 갈림길에서 남쪽으로 내려가세요. 숨겨진 동굴 입구 동쪽의 정예 멧돼지를 쓰러뜨려 주세요.',
    done: '이제 동굴 안의 유물도 조사할 수 있겠어요.', reward: { exp: 160, gold: 68, mats: { ess: 1, ore: 1 } } },
};

export function npcDefinition(id) {
  return FOREST_NPCS[id] ?? DATA.npcs[id];
}

// Offsets spread the packs across each clearing and stagger their respawns.
export const FOREST_PACKS = [
  { id: 'entrance-pack', center: [-5.8, 17.3], radii: [4.4, 3.35], leash: 1.25, clearRadius: [5.2, 4.2], respawn: 24,
    members: [['pup', 1, -2.8, .2], ['pup', 1, -1.8, -.95], ['pup', 1, .5, -1.55], ['pup', 1, 2.4, -.3], ['pup', 2, .65, 1.6]] },
  { id: 'creek-approach', center: [-3.75, 10.9], radii: [3.5, 2.4], leash: 1.2, clearRadius: [4.2, 3.2], respawn: 24,
    members: [['slime', 2, -2.4, .75], ['pup', 2, -.7, 1.2], ['slime', 2, 1.1, .95], ['slime', 2, 2.35, .1]] },
  { id: 'grove-hunt', center: [-5.5, -3.9], radii: [4.5, 3.4], leash: 1.2, clearRadius: [5.5, 4.5], respawn: 30,
    members: [['pup', 2, -3.1, -.5], ['pup', 2, -1.5, 1.05], ['slime', 3, -2.25, -1.85], ['slime', 3, 0, -1.4],
      ['pup', 3, .25, .55], ['boar', 3, 2.55, -.4], ['slime', 3, 1.7, .95], ['bat', 4, 2.0, -2.2]] },
  { id: 'ruins-pack', center: [-5.4, -16.0], radii: [3.35, 2.9], leash: 1.15, clearRadius: [4.2, 3.7], respawn: 34,
    members: [['wolf', 4, -1.65, .55], ['wolf', 4, -.45, -1.05], ['bat', 4, 1.45, -.9], ['boar', 4, 1.3, 1.1]] },
  { id: 'cave-elite', leash: 1.55, respawn: 65,
    members: [['boar', 4, .75, .85]] },
];
