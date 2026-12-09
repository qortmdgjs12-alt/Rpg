/**
 * 교체 가능한 전투·적·보스 데이터 인터페이스 (DOM·Three.js 완전 독립).
 * 모든 거리·반경 단위는 미터(m). 신규 보스/패턴/컷신은 코드 수정 없이 스펙 JSON으로 교체한다.
 */

export const DEFAULT_PLAYER_COMBAT_CONFIG = Object.freeze({
  maxHp: 100,
  startHp: 80,
  healAmount: 20,
  maxStamina: 100,
  staminaRegen: 24,
  staminaRegenDelay: 0.45,
  costs: Object.freeze({
    attack: 12,
    skill: 28,
    dodge: 20,
    parry: 10,
    heal: 0,
  }),
  cooldowns: Object.freeze({
    attack: 0.20,
    skill: 1.60,
    dodge: 0.40,
    parry: 0.50,
    heal: 2.50,
  }),
});

function validatePattern(pattern) {
  if (!pattern || typeof pattern !== 'object') throw new Error('Combat pattern must be an object');
  if (typeof pattern.id !== 'string' || !pattern.id) throw new Error('Combat pattern requires id');
  if (!(pattern.range > 0) || !(pattern.windup >= 0) || !(pattern.cooldown >= 0) || !(pattern.power > 0)) {
    throw new Error('Combat pattern requires numeric range/windup/cooldown/power: ' + pattern.id);
  }
  return {
    id: pattern.id,
    range: pattern.range,
    windup: pattern.windup,
    cooldown: pattern.cooldown,
    power: pattern.power,
    telegraph: pattern.telegraph ?? 'circle',
  };
}

export function validateEnemySpec(spec) {
  if (!spec || typeof spec !== 'object') throw new Error('EnemySpec must be an object');
  if (typeof spec.id !== 'string' || !spec.id) throw new Error('EnemySpec requires id');
  if (!Number.isFinite(spec.pos?.x) || !Number.isFinite(spec.pos?.z)) {
    throw new Error('EnemySpec requires finite pos.x and pos.z: ' + spec.id);
  }
  if (!(spec.radius > 0) || !(spec.maxHp > 0)) {
    throw new Error('EnemySpec requires positive radius and maxHp: ' + spec.id);
  }
  const patterns = Array.isArray(spec.patterns) ? spec.patterns.map(validatePattern) : [];
  return {
    id: spec.id,
    kind: spec.kind === 'boss' ? 'boss' : 'enemy',
    name: typeof spec.name === 'string' && spec.name ? spec.name : spec.id,
    pos: { x: spec.pos.x, z: spec.pos.z },
    radius: spec.radius,
    maxHp: spec.maxHp,
    def: Number.isFinite(spec.def) ? spec.def : 0,
    speed: Number.isFinite(spec.speed) ? spec.speed : 0,
    aggroRange: Number.isFinite(spec.aggroRange) ? spec.aggroRange : 4.0,
    patterns,
  };
}

export function validateBossSpec(spec) {
  const base = validateEnemySpec({ ...spec, kind: 'boss' });
  if (!Array.isArray(spec.phases) || !spec.phases.length) {
    throw new Error('BossSpec requires at least one phase: ' + base.id);
  }
  const phases = spec.phases.map((phase, index) => {
    if (!phase || typeof phase !== 'object') throw new Error('Boss phase must be an object');
    const hpRatio = Number.isFinite(phase.hpRatio) ? phase.hpRatio : 1;
    if (hpRatio <= 0 || hpRatio > 1) throw new Error('Boss phase hpRatio must be in (0, 1]');
    return {
      id: typeof phase.id === 'string' && phase.id ? phase.id : 'phase_' + (index + 1),
      hpRatio,
      patterns: Array.isArray(phase.patterns) ? phase.patterns.map(validatePattern) : [],
    };
  }).sort((a, b) => b.hpRatio - a.hpRatio);

  return {
    ...base,
    kind: 'boss',
    introCutsceneId: typeof spec.introCutsceneId === 'string' ? spec.introCutsceneId : null,
    arenaBounds: spec.arenaBounds ?? null,
    phases,
  };
}

export function resolveBossPhase(bossSpec, hp) {
  const ratio = bossSpec.maxHp > 0 ? Math.max(0, hp) / bossSpec.maxHp : 0;
  let activeIndex = 0;
  for (let i = 0; i < bossSpec.phases.length; i++) {
    if (ratio <= bossSpec.phases[i].hpRatio + 1e-9) activeIndex = i;
  }
  return { index: activeIndex, phase: bossSpec.phases[activeIndex] };
}

export function createDummyEnemySpec(overrides = {}) {
  return validateEnemySpec({
    id: 'dummy_enemy_01',
    kind: 'enemy',
    name: 'Dummy Target',
    pos: { x: 1.26, z: 0 },
    radius: 0.32,
    maxHp: 100,
    def: 0,
    speed: 0,
    aggroRange: 4.0,
    patterns: [{ id: 'dummy_strike', range: 1.4, windup: 0.45, cooldown: 2.0, power: 1.0 }],
    ...overrides,
  });
}

export function createDummyBossSpec(overrides = {}) {
  return validateBossSpec({
    id: 'dummy_boss_01',
    kind: 'boss',
    name: 'Dummy Boss Placeholder',
    pos: { x: 1.26, z: 0 },
    radius: 0.32,
    maxHp: 300,
    def: 2,
    speed: 0,
    aggroRange: 8.0,
    introCutsceneId: 'dummy_boss_intro_01',
    phases: [
      { id: 'phase_1', hpRatio: 1.0, patterns: [{ id: 'dummy_sweep', range: 2.4, windup: 0.65, cooldown: 2.6, power: 1.2 }] },
      { id: 'phase_2', hpRatio: 0.5, patterns: [{ id: 'dummy_charge', range: 4.2, windup: 0.55, cooldown: 2.0, power: 1.5 }] },
    ],
    ...overrides,
  });
}
