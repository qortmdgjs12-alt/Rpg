/* HD-2D의 세 지역으로 본편의 퀘스트와 보상 데이터를 연결한다. */
/* global DATA, JOBS, ITEM_RULES, createInventory, createQuests */
import { FOREST_QUESTS, npcDefinition } from './moonshade-forest/content.js';
export const PROFILE_KEY = 'hd2dDemo.v4';
export const LEGACY_KEY = 'hd2dDemo.v1';

const Q = DATA.quests;
export const QUESTS = {
  ...Q,
  ...FOREST_QUESTS,
  m1: { ...Q.m1, desc: '동쪽 문을 지나 옛 신전 폐허로 가게. 들개 다섯 마리를 쫓아내 주게.' },
  m4: { ...Q.m4, reward: { ...Q.m4.reward, exp: 320 }, desc: '옛 신전 폐허의 타락한 늑대 여덟 마리를 처치해 주게.' },
  m5: { ...Q.m5, desc: '옛 신전 폐허에서 광폭한 늑대 둘의 광폭을 꺾어 주세요.' },
  m6: { ...Q.m6, title: '폐허의 우두머리', lv: 6, next: 'vigil', desc: '폐허의 제단으로 가서 늑대 무리의 우두머리를 쓰러뜨려 주게.' },
  vigil: { main: true, giver: 'guild', title: '제단의 그림자', type: 'kill', mon: 'shade', need: 5, lv: 7,
    desc: '제단 주변의 그림자 늑대 다섯 마리를 쫓아 주세요. 각성의 힘을 일깨울 때입니다.',
    done: '이제 폐허의 늑대왕을 마주할 준비가 됐군요. 촌장님을 찾아가세요.',
    reward: { exp: 1050, gold: 220, mats: { potion: 5, ess: 2 } }, next: 'm7' },
  m7: { ...Q.m7, desc: '10레벨에 각성을 열고, 폐허의 늑대를 정리한 뒤 중앙 제단에 올라 펜리를 쓰러뜨려 주게.' },
  s2: { ...Q.s2, desc: '폐허의 그림자 늑대들이 떨어뜨리는 빛나는 광석 네 개를 모아 주세요.' },
};

export function freshCharacter(job) {
  return {
    version: 1, job, lv: 1, exp: 0, gold: 30, tg: null, hp: null,
    map: 'town', position: null, inv: [], eq: {}, uid: 0,
    mats: { potion: 3 }, quests: {}, track: null, boss: { fenriKills: 0 },
    loot: [], stats: { kills: 0, deaths: 0 }, settings: {}, ultUntil: 0,
  };
}

export function createProgression(sim, character, notify, persist) {
  const active = id => character.quests[id]?.st === 'active';
  const done = id => character.quests[id]?.st === 'done';
  const jobs = {
    ...JOBS, of: () => sim.job,
    itemFor(job, item) {
      if (job.id !== 'heukyeong') return JOBS.itemFor(job, item);
      const base = { gauntlet: 'shadowDagger', gi: 'shadowCoat' }[item.base];
      return base ? { ...item, base } : item;
    },
  };
  const makeItem = spec => ITEM_RULES.makeItem(character, sim.job, spec, jobs);
  const inCombat = () => sim.S.gateClosed || sim.S.mons.some(m => !m.dead && m.aggro && Math.hypot(m.x - sim.H.x, m.y - sim.H.y) < 118);
  const game = {
    G: character, get H() { return sim.H; }, makeItem, itemStats: ITEM_RULES.itemStats,
    calcStats: () => sim.calcStats(),
    getHp: () => sim.H.hp, setHp: hp => { sim.H.hp = hp; },
    inCombat,
  };
  const dirty = () => notify('dirty');
  const toast = text => notify('toast', { text });
  const ui = { dirty, toast, questDone: (q, exp) => notify('banner', { title: '퀘스트 완료', sub: q.title + ' · EXP ' + exp }) };
  function checkpoint(position = false) {
    if (position && sim.H && sim.S.map && !sim.H.dead) {
      const h = sim.H, map = sim.S.map;
      character.map = map.id;
      character.position = { x: h.x, y: h.y, dir: h.dir };
      if (map.forest) character.position.forest = 2;
      // Keep uncollected drops reachable when switching between the two terrain layouts.
      if (map.id === 'moonwood') {
        const forest = map.forest ? 2 : 1;
        for (const drop of character.loot) {
          if (drop.map !== map.id || (drop.forest ?? 1) === forest) continue;
          [drop.x, drop.y] = map.start;
          drop.forest = forest;
        }
      }
      character.hp = h.hp; character.tg = h.tg;
    }
    return persist(character);
  }
  const api = { game: () => game, jobs, ui, save: () => checkpoint(true) };
  const inv = createInventory({ ...api, questEvent: (...args) => quest.on(...args) });
  const definitions = sim.job.id === 'heukyeong' ? {
    ...QUESTS, m5: { ...QUESTS.m5, type: 'kill', mon: 'wolf', need: 2, desc: '광폭한 무리가 있는 폐허에서 타락한 늑대 둘을 처치해 주세요.', done: '암습으로 무리를 무너뜨렸군요. 촌장님께 가세요.' },
  } : QUESTS;
  const quest = createQuests({ ...api, npcDefinition, requireAvailable: true, hasSpace: () => inv.hasSpace() }, definitions);
  game.gainExp = gainExp;
  let savedAt = 0;

  if (!character.uid) {
    const weapon = makeItem({ base: sim.job.weapon, lv: 1 });
    weapon.name = sim.job.starter;
    character.inv.push(weapon); character.eq.weapon = weapon.uid;
  }

  function gainExp(amount) {
    if (character.lv >= DATA.maxLv) return;
    character.exp += Math.round(amount);
    const previous = character.lv;
    while (character.lv < DATA.maxLv && character.exp >= DATA.expNeed(character.lv)) {
      character.exp -= DATA.expNeed(character.lv++);
    }
    if (character.lv === DATA.maxLv) character.exp = 0;
    if (character.lv === previous) return;
    sim.calcStats();
    sim.H.hp = sim.H.max;
    const unlocked = Object.entries(sim.job.unlock).filter(([, lv]) => lv > previous && lv <= character.lv).map(([key]) => sim.job.skills[key].name);
    notify('banner', { title: 'Lv. ' + character.lv, kind: 'landmark', sub: unlocked.length ? unlocked.join(' · ') + ' 해금' : '레벨 상승' });
  }

  function loot(m) {
    const map = sim.S.map.id;
    const drop = (kind, value) => {
      if (kind === 'gold') character.gold += value;
      else if (kind === 'mat') character.mats[value.k] = (character.mats[value.k] || 0) + value.n;
      else character.loot.push({ map, x: m.x, y: m.y, item: value, ...(sim.S.map.forest && { forest: 2 }) });
    };
    ITEM_RULES.rollLoot(m, sim.job, makeItem, drop);
    if (m.boss && !character.boss.fenriKills && !character.loot.some(d => d.item.legend && sim.job.builds.includes(d.item.legend))) {
      drop('item', makeItem({ legend: ITEM_RULES.pick(sim.job.builds) }));
    }
    if (m.boss) character.boss.fenriKills++;
    // 초반에 원하는 무기를 제작하거나 한 번 강화할 수 있게 철을 보충한다.
    if (m.kind === 'pup') drop('mat', { k: 'iron', n: 1 });
  }

  function onKill(m) {
    gainExp(m.D.exp(m.lv));
    quest.on('kill', m.kind, { region: sim.S.map.id, encounter: m.encounter?.areaId });
    loot(m);
    character.stats.kills++;
    dirty();
    checkpoint(true);
  }

  function takeDrops() {
    const H = sim.H, map = sim.S.map?.id;
    if (!H || H.dead || sim.S.paused || !inv.hasSpace()) return;
    let taken = false;
    character.loot = character.loot.filter(d => {
      if (d.map !== map || Math.hypot(d.x - H.x, d.y - H.y) > 36 || !inv.hasSpace()) return true;
      character.inv.push(d.item); notify('loot', { name: d.item.name, legend: !!d.item.legend }); taken = true; return false;
    });
    if (taken) { dirty(); checkpoint(true); }
  }

  function fieldSpawns(base, map) {
    if (map && map.id !== 'ruins') return base.map(s => ({ ...s }));   // v4.4.5 사냥터는 각자 정의를 쓴다 (폐허의 퀘스트 단계별 대체는 그대로)
    if (active('m7') || done('m7')) return base.map(s => ({ ...s, lv: 9 }));
    if (active('vigil') || done('m6')) return base.map(s => ({ ...s, kind: 'shade', lv: 8, respawn: true }));
    if (active('m6')) return [{ ...base[0], kind: 'alpha', lv: 8 }];
    if (active('m5')) return base.map((s, i) => ({ ...s, lv: 6, rage: i < 2, respawn: true }));
    if (active('m4') || done('m4')) return base.map(s => ({ ...s, lv: 4, respawn: true }));
    return base.map(s => ({ ...s, kind: 'pup', lv: 1, respawn: true }));
  }
  const canFightBoss = () => character.lv >= 10 && (active('m7') || done('m7'));

  function useElixir() {
    if (!character.mats.elixir || sim.H.tg >= 100 || sim.H.dead) return false;
    character.mats.elixir--;
    sim.H.tg = Math.min(100, sim.H.tg + 60);
    checkpoint(true); return true;
  }
  return {
    character, definitions, useElixir, inCombat, quest, inv, makeItem, gainExp, onKill, fieldSpawns, canFightBoss, checkpoint,
    tick() {
      if (!sim.S.map || sim.H.dead) return;
      if (character.loot.length) takeDrops();
      if (sim.S.tGame - savedAt >= 10 || sim.S.tGame < savedAt) { savedAt = sim.S.tGame; checkpoint(true); }
    },
  };
}
