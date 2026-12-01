/* HD-2D v4.4.5 사냥터 몬스터 등록부.
   기존 2D DATA.mons(들개·늑대·그림자 늑대·우두머리·펜리)는 바꾸지 않고, HD-2D 전용 신규 9종을 같은 형식으로 더한다.
   수치는 기존 늑대 곡선(체력 60+45L, 공격 8+5L)을 기준으로 역할에 맞게 조정했다. 드롭은 기존 재료(가죽·철·광석·정수)만 쓴다.
   attack: 개별 공격 패턴 (sim.js monsterAttack). assetKey: 최종 도트가 생기면 교체할 매니페스트 키 (지금은 임시 절차 도트). */
/* global DATA */
const mk = o => ({ tint: null, scale: 1, ...o });
export const HD_MONS = {
  slime: mk({ name: '독액 슬라임', scale: .9, hp: l => 50 + l * 36, atk: l => 6 + l * 4, def: l => l * 1.5, spd: 30, exp: l => 9 + l * 8, gold: l => 2 + l * 2,
    drop: { gear: .1, iron: .12 }, attack: 'hop', assetKey: 'hd2d.mon.slime' }),
  boar: mk({ name: '숲 멧돼지', scale: 1.1, hp: l => 70 + l * 48, atk: l => 9 + l * 5, def: l => l * 3, spd: 40, exp: l => 11 + l * 9, gold: l => 3 + l * 3,
    drop: { hide: .35, gear: .12 }, attack: 'charge', assetKey: 'hd2d.mon.boar' }),
  bat: mk({ name: '동굴 박쥐', scale: .85, fly: true, hp: l => 34 + l * 26, atk: l => 6 + l * 4, def: l => l, spd: 60, exp: l => 9 + l * 7, gold: l => 2 + l * 2,
    drop: { gear: .08, ore: .08 }, attack: 'swoop', assetKey: 'hd2d.mon.bat' }),
  spider: mk({ name: '늪 거미', scale: 1, hp: l => 46 + l * 34, atk: l => 7 + l * 4, def: l => l * 2, spd: 36, exp: l => 11 + l * 8, gold: l => 3 + l * 2,
    drop: { hide: .2, gear: .12 }, attack: 'spit', ranged: 96, assetKey: 'hd2d.mon.spider' }),
  mirewisp: mk({ name: '늪지 망령', scale: 1, fly: true, hp: l => 40 + l * 32, atk: l => 9 + l * 5, def: l => l * 2, spd: 34, exp: l => 12 + l * 9, gold: l => 3 + l * 3,
    drop: { gear: .14, ore: .1, ess: .04 }, attack: 'orb', ranged: 120, assetKey: 'hd2d.mon.mirewisp' }),
  goblin: mk({ name: '광산 고블린', scale: .9, hp: l => 55 + l * 42, atk: l => 8 + l * 5, def: l => l * 3, spd: 50, exp: l => 11 + l * 9, gold: l => 4 + l * 3,
    drop: { iron: .3, gear: .14, ore: .1 }, attack: 'slash', assetKey: 'hd2d.mon.goblin' }),
  golem: mk({ name: '석철 골렘', scale: 1.45, hp: l => 120 + l * 80, atk: l => 12 + l * 6, def: l => l * 6, spd: 24, exp: l => 20 + l * 14, gold: l => 6 + l * 4,
    drop: { ore: .4, iron: .4, gear: .2 }, attack: 'slam', assetKey: 'hd2d.mon.golem' }),
  skeleton: mk({ name: '해골 병사', scale: 1, hp: l => 60 + l * 44, atk: l => 10 + l * 6, def: l => l * 4, spd: 40, exp: l => 13 + l * 10, gold: l => 4 + l * 3,
    drop: { iron: .2, gear: .16 }, attack: 'thrust', assetKey: 'hd2d.mon.skeleton' }),
  frostguard: mk({ name: '서리 갑주병', scale: 1.15, hp: l => 90 + l * 60, atk: l => 11 + l * 6, def: l => l * 6, spd: 32, exp: l => 16 + l * 12, gold: l => 5 + l * 4,
    drop: { ore: .3, gear: .2, ess: .05 }, attack: 'shield', assetKey: 'hd2d.mon.frostguard' }),
};
/** 기존 종 + 신규 종 정의 (기존 2D 정의 우선) */
export const monDef = kind => DATA.mons[kind] || HD_MONS[kind];
export const NEW_KINDS = Object.keys(HD_MONS);
