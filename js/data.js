'use strict';
/* =========================================================
   게임 데이터 — 수치·아이템·몬스터·퀘스트·제작법
   (로직과 분리: 밸런스 조정은 이 파일만 고치면 됩니다)
   ========================================================= */
const DATA = {};
DATA.heroDisplay = { name: '한마 유지로', epithet: '지상 최강의 생물' };

// ---------- 성장 ----------
DATA.maxLv = 50;
DATA.expNeed = lv => Math.round(30 * Math.pow(lv, 1.5) + 20);
DATA.base = lv => ({
  hp: 300 + 70 * (lv - 1),
  atk: 26 + 6 * (lv - 1),
  def: 6 + 3 * (lv - 1),
  crit: 8, critDmg: 180, aspd: 0, move: 0, tgRegen: 0,
});
DATA.unlock = { Q: 1, W: 3, E: 6, R: 10 };

// ---------- 귀왕 스킬 ----------
DATA.skills = {
  P: { name: '강자의 본능', icon: 'p', kind: '패시브', desc: '연속으로 적중할수록 공격속도가 5%씩(최대 30%) 오르고, 일반 상태에서는 적중·처치 시 투기를 얻습니다.' },
  A: { name: '기본 공격', icon: 'weapon', kind: '기본', mult: 1.0, heavy: 1.55, range: 40, desc: '3연타 정권. 3타째는 강타(155%).' },
  Q: { name: '파쇄권', icon: 'q', kind: '공격', mult: 2.6, cd: 4, range: 64, desc: '정권으로 지면을 부숴 전방에 바위 파편을 연속으로 솟구치게 합니다.' },
  W: { name: '귀신보', icon: 'w', kind: '이동', mult: 1.6, cd: 6, range: 66, desc: '순간 돌진해 경로의 적을 타격하고 밀쳐냅니다. 돌진 중 무적.' },
  E: { name: '절대적인 위압', icon: 'e', kind: '제어', mult: 1.2, cd: 10, range: 80, desc: '풍압으로 주변 적을 짓눌러 기절시키고, 해제 가능한 강화(광폭)를 강제로 끝냅니다. 보스의 필수 페이즈는 건너뛰지 못합니다.' },
  R: { name: '귀신의 해방', icon: 'r', kind: '각성 (켜기/끄기)', desc: '변신 중 공격력 +50%, 공격속도 +30%, 이동속도 +20%, 받는 피해 −25%. 투기를 초당 5 소모하며 다시 누르거나 투기가 바닥나면 해제됩니다.' },
};
DATA.skillGrow = (k, lv) => 1 + 0.035 * Math.max(0, lv - DATA.unlock[k]);  // 레벨에 따른 스킬 위력

// ---------- 장비 ----------
DATA.slots = ['weapon', 'head', 'top', 'bottom', 'gloves', 'shoes', 'neck', 'ring1', 'ring2'];
DATA.slotName = { weapon: '무기', head: '투구', top: '상의', bottom: '하의', gloves: '장갑', shoes: '신발', neck: '목걸이', ring1: '반지', ring2: '반지', ring: '반지' };
DATA.rarity = [
  { id: 0, name: '일반', col: '#8a8e98', mul: 1.0, affix: 0 },
  { id: 1, name: '고급', col: '#6aa05a', mul: 1.15, affix: 1 },
  { id: 2, name: '희귀', col: '#5a8ad0', mul: 1.3, affix: 2 },
  { id: 3, name: '영웅', col: '#a86ad0', mul: 1.5, affix: 3 },
  { id: 4, name: '전설', col: '#c9a253', mul: 1.7, affix: 3 },
  { id: 5, name: '신화', col: '#e0563a', mul: 1.9, affix: 4 },
];
// 기본 부위: 슬롯 타입, 아이콘, 기본 능력치(아이템 레벨 함수)
DATA.bases = {
  gauntlet: { slot: 'weapon', name: '건틀릿', icon: 'weapon', st: l => ({ atk: 6 + l * 3 }) },
  headband: { slot: 'head', name: '머리띠', icon: 'head', st: l => ({ def: 2 + l, hp: 10 + l * 6 }) },
  gi: { slot: 'top', name: '무투복', icon: 'top', st: l => ({ def: 4 + l * 1.5, hp: 20 + l * 10 }) },
  hakama: { slot: 'bottom', name: '바지', icon: 'bottom', st: l => ({ def: 3 + l * 1.2, hp: 12 + l * 6 }) },
  wraps: { slot: 'gloves', name: '손싸개', icon: 'wraps', st: l => ({ atk: 2 + l, crit: 1 }) },
  slippers: { slot: 'shoes', name: '신발', icon: 'shoes', st: l => ({ def: 2 + l * .8, move: 3 }) },
  beads: { slot: 'neck', name: '염주', icon: 'neck', st: l => ({ hp: 25 + l * 9 }) },
  ring: { slot: 'ring', name: '반지', icon: 'ring', st: l => ({ crit: 2 + l * .3, atk: 1 + l * .6 }) },
};
DATA.prefix = ['낡은', '단단한', '날선', '피에 젖은', '송곳니', '늑대잡이', '폐허의', '심연의'];
DATA.affixes = [
  { k: 'atk', name: '공격력', v: l => 2 + l * 1.2, int: true },
  { k: 'def', name: '방어력', v: l => 2 + l, int: true },
  { k: 'hp', name: '체력', v: l => 15 + l * 9, int: true },
  { k: 'crit', name: '치명타 확률', v: l => 2 + l * .25, unit: '%' },
  { k: 'critDmg', name: '치명타 피해', v: l => 8 + l * .8, unit: '%' },
  { k: 'aspd', name: '공격 속도', v: l => 3 + l * .3, unit: '%' },
  { k: 'move', name: '이동 속도', v: l => 2 + l * .2, unit: '%' },
  { k: 'tgRegen', name: '투기 획득', v: l => 8 + l * .6, unit: '%' },
];
DATA.statName = { atk: '공격력', def: '방어력', hp: '체력', crit: '치명타 확률', critDmg: '치명타 피해', aspd: '공격 속도', move: '이동 속도', tgRegen: '투기 획득' };
DATA.statUnit = { crit: '%', critDmg: '%', aspd: '%', move: '%', tgRegen: '%' };

// ---------- 전설 장비: 빌드 4종 (핵심 무기 + 세트 장신구) ----------
DATA.legend = {
  eternal: { build: 'eternal', name: '영겁의 귀신 건틀릿', base: 'gauntlet', rar: 4, col: '#c02a1a',
    eff: '해방 중 투기 소모 −40%. 해방 중 기본 공격 적중마다 투기 +3.' },
  eternal_s: { build: 'eternal', name: '영겁의 염주', base: 'beads', rar: 4, set: true,
    eff: '해방 중 투기 소모 추가 −50%. 해방 중 적 처치 시 투기 +10.' },
  thousand: { build: 'thousand', name: '천수나한 손싸개 건틀릿', base: 'gauntlet', rar: 4, col: '#e0b050',
    eff: '기본 공격이 한 번에 2연타로 바뀌고(2타 60%) 공격속도 +25%. 파쇄권이 전방 8연타 「백렬권」으로 바뀝니다.' },
  thousand_s: { build: 'thousand', name: '나한의 반지', base: 'ring', rar: 4, set: true,
    eff: '기본 공격 15회 적중마다 관통하는 장풍(150%)을 발사합니다.' },
  cleave: { build: 'cleave', name: '붕천파 건틀릿', base: 'gauntlet', rar: 4, col: '#d8c8a8',
    eff: '파쇄권 붕괴 거리 +50%, 끝에서 관통 충격파 발사. 3타째 강타가 전방 충격파를 일으킵니다.' },
  cleave_s: { build: 'cleave', name: '붕천의 목걸이', base: 'beads', rar: 4, set: true,
    eff: '충격파 폭 +40%, 파쇄권 충격파가 부채꼴 3갈래로 퍼집니다.' },
  moment: { build: 'moment', name: '찰나의 악귀 건틀릿', base: 'gauntlet', rar: 5, col: '#ff5a2a',
    eff: '해방 중 투기 소모 ×1.8, 해방 중 공격력 +80%. 해방 중 파쇄권이 3연타 「찰나 처형」(체력 35% 미만 적에게 2배)으로 바뀝니다.' },
  moment_s: { build: 'moment', name: '악귀의 반지', base: 'ring', rar: 4, set: true,
    eff: '해방 후 5초간 치명타 확률 +30%. 해방 중 처치 시 파쇄권 재사용 대기 초기화.' },
};
DATA.builds = {
  eternal: { name: '영겁의 귀신', tag: '무한 변신 유지형', col: '#c02a1a',
    keys: [['해방 투기 소모', b => b.full ? '−70%' : '−40%'], ['적중 투기', () => '+3'], ['처치 투기', b => b.full ? '+10' : '—']] },
  thousand: { name: '천수나한', tag: '기본 공격 연타형', col: '#e0b050',
    keys: [['기본 공격', () => '2연타'], ['공격 속도', () => '+25%'], ['장풍', b => b.full ? '15타마다' : '—']] },
  cleave: { name: '붕천파', tag: '관통 충격파 사냥형', col: '#d8c8a8',
    keys: [['붕괴 거리', () => '+50%'], ['관통 충격파', b => b.full ? '3갈래' : '1갈래'], ['충격파 폭', b => b.full ? '+40%' : '—']] },
  moment: { name: '찰나의 악귀', tag: '짧은 해방 극딜형', col: '#ff5a2a',
    keys: [['해방 공격력', () => '+80%'], ['투기 소모', () => '×1.8'], ['찰나 처형', () => '35% 미만 2배']] },
};

// ---------- 재료·소모품 ----------
DATA.mats = {
  iron: { name: '철 조각', short: '철', col: '#9aa0ae', desc: '장비 강화와 제작의 기본 재료. 분해·광석 채집으로 얻습니다.' },
  hide: { name: '늑대 가죽', short: '가죽', col: '#a07a5a', desc: '늑대에게서 얻는 질긴 가죽.' },
  ore: { name: '빛나는 광석', short: '광석', col: '#6ad0c8', desc: '동굴과 들판의 광맥에서 캐는 광석.' },
  ess: { name: '심연의 정수', short: '정수', col: '#b07ae0', desc: '희귀 이상 장비를 분해하거나 강한 적에게서 얻습니다.' },
  fang: { name: '펜리의 송곳니', short: '송곳니', col: '#f0e0b0', desc: '늑대왕 펜리의 전용 재료. 전설 장비 제작에 쓰입니다.' },
  potion: { name: '회복 물약', short: '물약', col: '#e05050', desc: '체력을 40% 회복합니다. (재사용 3초)' , use: true },
  largePotion: { name: '대형 체력 물약', short: '대형', col: '#ee755a', desc: '체력을 최대 체력의 80%만큼 회복합니다. 일반 물약과 재사용 대기시간을 공유합니다.', use: true },
  upgradeStone: { name: '강화석', short: '강화', col: '#e1bb76', desc: '장비 강화에 철 조각이 부족할 때 부족한 수만큼 대신 사용합니다.' },
  elixir: { name: '해방의 영약', short: '영약', col: '#ff8a3a', desc: '투기를 60 회복합니다.', use: true },
};

// ---------- 몬스터 ----------
DATA.mons = {
  pup: { name: '들개', scale: .82, tint: null, hp: l => 40 + l * 30, atk: l => 6 + l * 3, def: l => l * 2, spd: 44, exp: l => 10 + l * 8,
    gold: l => 2 + l * 2, drop: { hide: .3, gear: .1 } },
  wolf: { name: '타락한 늑대', scale: 1, tint: null, hp: l => 60 + l * 45, atk: l => 8 + l * 5, def: l => l * 3, spd: 46, exp: l => 10 + l * 8,
    gold: l => 3 + l * 3, drop: { hide: .35, gear: .14, iron: .15 } },
  shade: { name: '그림자 늑대', scale: 1, tint: '#7088c0', hp: l => 70 + l * 52, atk: l => 10 + l * 6, def: l => l * 3.5, spd: 52, exp: l => 12 + l * 9,
    gold: l => 4 + l * 3, drop: { hide: .25, gear: .18, ore: .2, iron: .2 } },
  alpha: { name: '동굴 우두머리', scale: 1.4, tint: '#c07070', elite: true, hp: () => 2600, atk: () => 62, def: () => 30, spd: 54, exp: () => 420,
    gold: () => 160, drop: { ess: 1, gear: 1, setChance: .3 } },
  fenri: { name: '늑대왕 펜리', scale: 2.1, tint: '#b8a0b0', boss: true, hp: () => 16000, atk: () => 74, def: () => 40, spd: 58, exp: () => 1400,
    gold: () => 600, drop: { fang: [2, 3], ess: 3, coreChance: .35, setChance: .2 } },
};

// ---------- 퀘스트 ----------
// type: kill(mon) | talk(npc) | enhance | dispel | collect(mat) | boss
DATA.quests = {
  m1: { main: true, giver: 'chief', title: '늑대의 울음', type: 'kill', mon: 'pup', need: 5, lv: 1,
    desc: '마을 북쪽 들판에 들개가 몰려들고 있네. 다섯 마리만 쫓아내 주게.', done: '역시 소문대로군. 대장장이에게 가 보게. 자네 주먹에 맞는 걸 내줄 걸세.',
    reward: { exp: 90, gold: 60, item: { base: 'wraps', rar: 1, lv: 2 } }, next: 'm2' },
  m2: { main: true, giver: 'chief', title: '대장장이를 찾아서', type: 'talk', npc: 'smith', need: 1, lv: 1,
    desc: '대장간의 바르크를 찾아가 보게.', done: '그래, 촌장이 보냈군. 이 철 조각으로 장비를 다듬어 보게.',
    reward: { exp: 60, mats: { iron: 8 } }, next: 'm3' },
  m3: { main: true, giver: 'smith', title: '강철을 두드려라', type: 'enhance', need: 1, lv: 1,
    desc: '아무 장비나 하나 골라 +1로 강화해 보게. 대장간에서 「강화」를 누르면 되네.', done: '손맛이 있군. 촌장에게 돌아가 보게. 제단 쪽이 심상치 않다더군.',
    reward: { exp: 80, gold: 40 }, next: 'm4' },
  m4: { main: true, giver: 'chief', title: '폐허의 제단', type: 'kill', mon: 'wolf', need: 8, lv: 3,
    desc: '옛 제단에 타락한 늑대들이 들끓고 있네. 여덟 마리를 처치해 주게.', done: '제단의 피가 마르지 않는군… 길드에서 숲의 일을 맡아 주게.',
    reward: { exp: 280, gold: 120, mats: { potion: 3 } }, next: 'm5' },
  m5: { main: true, giver: 'guild', title: '숲의 광폭', type: 'dispel', need: 2, lv: 6,
    desc: '서쪽 숲의 늑대들이 붉게 미쳐 날뛰고 있습니다. 「절대적인 위압」으로 광폭 상태를 두 번 꺾어 주세요.', done: '위압 앞에선 짐승도 정신을 차리는군요. 촌장님께 보고 드리세요.',
    reward: { exp: 420, gold: 150, item: { base: 'gi', rar: 3, lv: 7 } }, next: 'm6' },
  m6: { main: true, giver: 'chief', title: '울음 동굴의 우두머리', type: 'kill', mon: 'alpha', need: 1, lv: 7,
    desc: '들판 동쪽 동굴 깊은 곳에 무리의 우두머리가 있네. 그것을 쓰러뜨려야 펜리에게 닿을 수 있어.', done: '이제 남은 건 늑대왕뿐일세.',
    reward: { exp: 650, gold: 200, mats: { ess: 4 } }, next: 'm7' },
  m7: { main: true, giver: 'chief', title: '늑대왕 펜리', type: 'kill', mon: 'fenri', need: 1, lv: 10,
    desc: '북쪽 사냥터의 늑대왕 펜리. 해방의 힘 없이는 상대하기 어려울 걸세. 10레벨 이후를 권하네.', done: '해냈군! 그 송곳니로 대장장이가 전설을 벼려 줄 걸세.',
    reward: { exp: 1400, gold: 500 }, next: null },
  s1: { giver: 'shop', title: '가죽 납품', type: 'collect', mat: 'hide', need: 6, lv: 2,
    desc: '늑대 가죽 여섯 장만 구해 주세요. 값은 넉넉히 쳐 드릴게요.', done: '좋은 가죽이네요. 약속한 물약이에요.',
    reward: { exp: 100, gold: 150, mats: { potion: 5 } } },
  s2: { giver: 'alch', title: '빛나는 광석', type: 'collect', mat: 'ore', need: 4, lv: 5,
    desc: '들판 동쪽과 동굴의 광맥에서 빛나는 광석 네 개를 캐 와 주세요.', done: '이 빛… 영약을 만들 수 있겠어요. 받으세요.',
    reward: { exp: 220, mats: { elixir: 3 } } },
  r1: { giver: 'guild', title: '[반복] 사냥 의뢰', type: 'kill', mon: '*', need: 12, lv: 1, repeat: true,
    desc: '아무 몬스터나 열두 마리. 들판의 안전을 위한 상시 의뢰입니다.', done: '수고하셨습니다. 보수입니다.',
    reward: { exp: 0, expLv: 35, gold: 80 } },
  r2: { giver: 'guild', title: '[반복] 펜리 토벌', type: 'kill', mon: 'fenri', need: 1, lv: 10, repeat: true, after: 'm7',
    desc: '늑대왕이 다시 나타났습니다. 토벌해 주세요.', done: '토벌 보수입니다.',
    reward: { exp: 600, gold: 300, mats: { ess: 3 } } },
};

// ---------- NPC ----------
DATA.npcs = {
  chief: { name: '촌장 에드릭', bld: '촌장의 집', portrait: 'npc.chief', scene: 'chief',
    hello: '오래전 용사가 고룡을 쓰러뜨린 땅일세. 심연이 다시 열린 지금, 자네 같은 주먹이 필요하네.' },
  smith: { name: '대장장이 바르크', bld: '대장간', portrait: 'npc.smith', scene: 'smith', forge: true,
    hello: '쇳물이 식기 전에 말하게. 제작이든 강화든 분해든 다 해 주지.' },
  shop: { name: '잡화상 리네', bld: '잡화점', portrait: 'npc.shop', scene: 'shop', shop: 'general',
    hello: '물약 필요하세요? 쓸모없는 장비도 사 드려요.' },
  alch: { name: '연금술사 세라', bld: '연금술 공방', portrait: 'npc.alch', scene: 'alch', shop: 'alch',
    hello: '투기를 끌어올리는 영약이라면 여기가 제일이에요.' },
  guild: { name: '길드 교관 하론', bld: '모험가 길드', portrait: 'npc.guild', scene: 'guild',
    hello: '의뢰판을 확인하게. 실력에 맞는 일을 고르는 것도 실력이지.' },
};
DATA.shops = {
  general: [{ mat: 'potion', price: 30 }],
  alch: [{ mat: 'elixir', price: 80 }, { mat: 'potion', price: 32 }],
};

// ---------- 제작 (대장간) ----------
DATA.recipes = [
  { id: 'c_gaunt', name: '강철 건틀릿', out: { base: 'gauntlet', rar: 2, lvFrom: 'player' }, cost: { iron: 12, hide: 4 }, gold: 120, lv: 3 },
  { id: 'c_gi', name: '늑대가죽 무투복', out: { base: 'gi', rar: 2, lvFrom: 'player' }, cost: { iron: 6, hide: 8 }, gold: 100, lv: 3 },
  { id: 'c_wraps', name: '가죽 손싸개', out: { base: 'wraps', rar: 1, lvFrom: 'player' }, cost: { hide: 5 }, gold: 50, lv: 1 },
  { id: 'c_ring', name: '광석 반지', out: { base: 'ring', rar: 2, lvFrom: 'player' }, cost: { ore: 3, iron: 4 }, gold: 90, lv: 5 },
  { id: 'c_beads', name: '광석 염주', out: { base: 'beads', rar: 2, lvFrom: 'player' }, cost: { ore: 3, hide: 3 }, gold: 90, lv: 5 },
  { id: 'c_hero', name: '정수 제련 장비 (무작위 부위)', out: { base: '*', rar: 3, lvFrom: 'player' }, cost: { ess: 4, iron: 10 }, gold: 220, lv: 8 },
  { id: 'l_eternal', name: '영겁의 귀신 건틀릿', out: { legend: 'eternal' }, cost: { fang: 3, ess: 8 }, gold: 500, lv: 10, legend: true },
  { id: 'l_thousand', name: '천수나한 손싸개 건틀릿', out: { legend: 'thousand' }, cost: { fang: 3, ess: 8 }, gold: 500, lv: 10, legend: true },
  { id: 'l_cleave', name: '붕천파 건틀릿', out: { legend: 'cleave' }, cost: { fang: 3, ess: 8 }, gold: 500, lv: 10, legend: true },
  { id: 'l_moment', name: '찰나의 악귀 건틀릿', out: { legend: 'moment' }, cost: { fang: 4, ess: 10 }, gold: 650, lv: 10, legend: true },
  { id: 'l_eternal_s', name: '영겁의 염주', out: { legend: 'eternal_s' }, cost: { fang: 2, ess: 5 }, gold: 300, lv: 10, legend: true },
  { id: 'l_thousand_s', name: '나한의 반지', out: { legend: 'thousand_s' }, cost: { fang: 2, ess: 5 }, gold: 300, lv: 10, legend: true },
  { id: 'l_cleave_s', name: '붕천의 목걸이', out: { legend: 'cleave_s' }, cost: { fang: 2, ess: 5 }, gold: 300, lv: 10, legend: true },
  { id: 'l_moment_s', name: '악귀의 반지', out: { legend: 'moment_s' }, cost: { fang: 2, ess: 5 }, gold: 300, lv: 10, legend: true },
];
DATA.enhance = {
  rate: p => p < 3 ? 1 : p < 6 ? .85 : p < 9 ? .65 : p < 12 ? .45 : .3,
  gold: (p, lv) => Math.round(20 * (p + 1) * (1 + lv / 5)),
  iron: p => p + 1,
  ess: p => p >= 9 ? p - 7 : 0,
  mul: p => 1 + .08 * p,
};
DATA.dismantle = r => ({ iron: [1, 2, 3, 4, 6, 8][r], ess: [0, 0, 1, 2, 4, 6][r] });
DATA.sellPrice = it => Math.round((8 + it.lv * 3) * [1, 1.6, 2.6, 4, 8, 12][it.rar]);
