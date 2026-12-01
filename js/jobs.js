'use strict';
/* 직업 데이터와 보상 변환. 기존 장비 키와 밸런스는 한마 유지로의 기본값이다. */
const JOBS = (() => {
  const defaultId = 'hanma';
  const hanmaBuilds = Object.keys(DATA.builds);
  const ironBuilds = ['holy_sword', 'sword_judgment', 'immortal_guard', 'doomsday'];
  const ordinaryBases = Object.keys(DATA.bases);
  const heavyArmor = { gauntlet: 'greatsword', gi: 'plate' };
  DATA.bases.greatsword = {
    slot: 'weapon', job: 'ironblood', name: '대검', icon: 'ironblood.greatsword', st: l => ({ atk: 8 + l * 3 }),
  };
  DATA.bases.plate = {
    slot: 'top', job: 'ironblood', name: '철혈 판금갑옷', icon: 'ironblood.plate', st: l => ({ def: 6 + l * 1.8, hp: 24 + l * 12 }),
  };
  const ironLegend = [
    ['holy_sword', '영원의 성검', '영원의 인장', 'neck', '#e1c977', '각성 유지 · 회복',
      '각성 전의 소모가 40% 감소하고 매초 최대 체력의 1.2%를 회복합니다.',
      '각성 전의 소모가 추가로 25% 감소하고 회복량이 초당 2%로 증가합니다.',
      [['전의 소모', b => b.full ? '−55%' : '−40%'], ['초당 회복', b => b.full ? '2%' : '1.2%']]],
    ['sword_judgment', '천검의 심판', '심판의 반지', 'ring', '#98cedf', '다중 검기 · 광역',
      '천공참이 부채꼴 3방향으로 갈라집니다. 최대 한 번만 겹쳐 맞습니다.',
      '검기가 5방향으로 늘어나고 대검술 3타에 광역 검기가 추가됩니다.',
      [['천공참', b => b.full ? '5갈래' : '3갈래'], ['3타 검기', b => b.full ? '발동' : '—']]],
    ['immortal_guard', '불멸의 수호자', '수호자의 목걸이', 'neck', '#a8d1b5', '방어 · 반격',
      '절대방벽 지속시간이 1.9초, 정밀 반격 시간이 0.35초로 늘어납니다.',
      '정밀 반격이 광역으로 적중하고 최대 체력의 5%를 회복합니다.',
      [['방벽 지속', () => '1.9초'], ['반격', b => b.full ? '광역 + 회복' : '정밀']]],
    ['doomsday', '종말의 집행자', '종말의 반지', 'ring', '#ef9a6a', '각성 폭딜 · 처형',
      '각성 시 공격력 +70%. 천공참이 체력 35% 미만인 적에게 2배 피해를 줍니다.',
      '각성 상태에서 적을 처치하면 천공참의 재사용 대기시간이 초기화됩니다.',
      [['각성 공격력', () => '+70%'], ['처형', () => '35% 미만 ×2'], ['처치 초기화', b => b.full ? '천공참' : '—']]],
  ];
  for (const [id, name, accessory, slot, col, tag, eff, setEff, keys] of ironLegend) {
    DATA.builds[id] = { name, col, tag, keys };
    DATA.legend[id] = { build: id, job: 'ironblood', name, base: 'greatsword', rar: id === 'doomsday' ? 5 : 4, col, eff };
    DATA.legend[id + '_s'] = { build: id, job: 'ironblood', name: accessory, base: slot === 'neck' ? 'beads' : 'ring', rar: 4, set: true, eff: setEff };
  }
  const ironUnlock = { A: 1, Q: 1, W: 3, E: 6, R: 10 };
  const ironSkills = {
    P: { name: '불굴의 의지', kind: '패시브', desc: '대검 공격을 맞히거나 적의 공격을 받으면 전의가 쌓입니다.' },
    A: { name: '대검술', kind: '기본', mult: 1.05, heavy: 1.75, desc: '넓게 베는 3단 참격. 마지막 참격은 범위가 더 넓고 적을 밀어냅니다.' },
    Q: { name: '천공참', kind: '공격', mult: 2.4, cd: 5, range: 78, desc: '전방 넓은 범위를 관통하는 검기를 발사합니다.' },
    W: { name: '철혈의 돌진', kind: '이동', mult: 1.6, cd: 6.5, range: 72, desc: '전방으로 돌진하며 경로의 적을 한 번 타격하고 밀어냅니다. 돌진 중 무적.' },
    E: { name: '절대방벽', kind: '방어', cd: 9, desc: '1.4초간 받는 피해 55% 감소. 처음 0.22초 안에 공격을 받으면 피해를 막고 반격하며 해제 가능한 광폭을 끊습니다.' },
    R: { name: '불멸의 성기사', kind: '각성 (켜기/끄기)', desc: '전의 20 이상에서 발동하고 초당 6을 소모합니다. 공격력 +35%, 방어력 +20%, 받는 피해 추가 15% 감소.' },
  };
  const ironRecipes = DATA.recipes.map(recipe => {
    const { out } = recipe;
    if (out.legend) {
      const core = ironBuilds[hanmaBuilds.indexOf(DATA.legend[out.legend].build)];
      const legend = DATA.legend[out.legend].set ? core + '_s' : core;
      return { ...recipe, id: 'l_' + legend, name: DATA.legend[legend].name, out: { legend } };
    }
    if (!heavyArmor[out.base]) return recipe;
    const base = heavyArmor[out.base];
    return { ...recipe, id: 'c_' + base, name: base === 'greatsword' ? '강철 대검' : '늑대가죽 안감 판금갑옷', out: { ...out, base } };
  });
  const mageGear = { gauntlet: 'manaStaff', gi: 'astralRobe' };
  DATA.bases.manaStaff = {
    slot: 'weapon', job: 'arca', name: '마력 지팡이', icon: 'arca.staff', st: lv => ({ atk: 7 + lv * 3, tgRegen: 4 }),
  };
  DATA.bases.astralRobe = {
    slot: 'top', job: 'arca', name: '심연의 로브', icon: 'arca.robe', st: lv => ({ def: 2 + lv, hp: 18 + lv * 9, tgRegen: 4 }),
  };
  const arcaBuilds = ARCA_DATA.legendaries.map(([id]) => id);
  for (const [id, name, accessory, base, col, tag, eff, setEff, keys] of ARCA_DATA.legendaries) {
    DATA.builds[id] = { name, col, tag, keys };
    DATA.legend[id] = { build: id, job: 'arca', name, base: 'manaStaff', rar: id === 'starfall' ? 5 : 4, col, eff };
    DATA.legend[id + '_s'] = { build: id, job: 'arca', name: accessory, base, rar: 4, set: true, eff: setEff };
  }
  const arcaRecipes = DATA.recipes.map(recipe => {
    const { out } = recipe;
    if (out.legend) {
      const original = DATA.legend[out.legend];
      const core = arcaBuilds[hanmaBuilds.indexOf(original.build)];
      const legend = original.set ? core + '_s' : core;
      return { ...recipe, id: 'l_' + legend, name: DATA.legend[legend].name, out: { legend } };
    }
    const base = mageGear[out.base];
    if (!base) return recipe;
    return { ...recipe, id: 'c_' + base, name: base === 'manaStaff' ? '강철 마력 지팡이' : '늑대가죽 안감 로브', out: { ...out, base } };
  });
  const catalog = {
    hanma: {
      id: defaultId, playable: true, ...DATA.heroDisplay, role: '격투가', resource: '투기',
      skills: DATA.skills, unlock: DATA.unlock, scaleSkill: DATA.skillGrow, base: DATA.base,
      builds: hanmaBuilds, recipes: DATA.recipes, dropBases: ordinaryBases,
      weapon: 'gauntlet', starter: '낡은 건틀릿', couponWeapon: '한마 유지로 전용 건틀릿',
      art: 'art.gwiwang', portraits: ['portrait.hero_n', 'portrait.hero_t'],
      awakenMin: 15, awakenStats: '공격력 +50% · 공속 +30% · 이속 +20% · 받는 피해 −25%',
    },
    ironblood: {
      id: 'ironblood', playable: true, name: '철혈', epithet: '불멸의 기사', role: '중갑 전사', resource: '전의',
      skills: ironSkills, unlock: ironUnlock,
      scaleSkill: (key, lv) => 1 + .035 * Math.max(0, lv - ironUnlock[key]),
      base: lv => ({ ...DATA.base(lv), hp: 360 + 76 * (lv - 1), atk: 24 + 6 * (lv - 1), def: 14 + 4 * (lv - 1), aspd: -5, move: -4 }),
      builds: ironBuilds, recipes: ironRecipes, dropBases: ordinaryBases.map(base => heavyArmor[base] || base),
      weapon: 'greatsword', starter: '낡은 대검', couponWeapon: '철혈 전용 대검',
      art: 'art.ironblood', portraits: ['portrait.ironblood_n', 'portrait.ironblood_t'],
      awakenMin: 20, awakenStats: '공격력 +35% · 방어력 +20% · 받는 피해 −15%',
    },
    arca: {
      id: 'arca', playable: true, name: '아르카', epithet: '심연의 대마법사', role: '원거리 마법사', resource: '마력',
      skills: ARCA_DATA.skills, unlock: ARCA_DATA.unlock,
      scaleSkill: (key, lv) => 1 + .035 * Math.max(0, lv - ARCA_DATA.unlock[key]),
      base: lv => ({ ...DATA.base(lv), hp: 265 + 63 * (lv - 1), atk: 25 + 6 * (lv - 1), def: 4 + 2.5 * (lv - 1), aspd: 2, move: 2 }),
      builds: arcaBuilds, recipes: arcaRecipes, dropBases: ordinaryBases.map(base => mageGear[base] || base),
      weapon: 'manaStaff', starter: '낡은 마력 지팡이', couponWeapon: '아르카 전용 마력 지팡이',
      art: 'art.arca', portraits: ['portrait.arca_n', 'portrait.arca_t'],
      awakenMin: 24, awakenStats: '마법 위력 +30% · 공격 범위 +22%',
    },
    heukyeong: { id: 'heukyeong', name: '흑영', role: '암살자', playable: false },
  };
  const get = id => Object.hasOwn(catalog, id) ? catalog[id] : null;
  const of = save => get(save?.job) || catalog[defaultId];
  function itemFor(job, item) {
    const base = job.id === 'ironblood' ? heavyArmor[item.base] : job.id === 'arca' ? mageGear[item.base] : null;
    return base ? { ...item, base } : item;
  }
  function canEquip(job, item) {
    const base = DATA.bases[item.base], legend = item.legend && DATA.legend[item.legend];
    if (!base || (item.legend && !legend)) return false;
    if (legend) return (legend.job || defaultId) === job.id;
    if (base.slot === 'weapon') return item.base === job.weapon;
    return !base.job || base.job === job.id;
  }
  function questText(job, q, key) {
    if (q.type !== 'dispel') return q[key];
    if (job.id === 'ironblood') return key === 'desc'
      ? '광폭한 적의 공격을 「절대방벽」으로 정밀 방어해 광폭 상태를 두 번 해제해 주세요.'
      : '정확한 방어가 광폭을 꺾었군요. 촌장님께 보고 드리세요.';
    if (job.id === 'arca') return key === 'desc'
      ? '광폭한 적 가까이에서 「시간 왜곡」을 발동해 광폭 상태를 두 번 해제해 주세요.'
      : '시간 왜곡이 광폭을 가라앉혔군요. 촌장님께 보고 드리세요.';
    return q[key];
  }
  return { defaultId, catalog, get, of, itemFor, canEquip, questText };
})();
