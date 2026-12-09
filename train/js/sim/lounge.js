import '../../../js/shared/combat-core.js';
import { seededRandom } from './clock.js';
import {
  createDummyEnemySpec,
  DEFAULT_PLAYER_COMBAT_CONFIG,
  resolveBossPhase,
  validateBossSpec,
  validateEnemySpec,
} from './combat-specs.js';

const { inBox, meleeShape, rollDamage, T, DIRV } = globalThis.COMBAT_CORE;
const PX_PER_METRE = 34;
const RADIUS = 0.32;
const SPEED = 3.5;
export const TARGET = Object.freeze({ x: 1.26, z: 0, radius: 0.32 });
const stats = { atk: 14, crit: 12, critDmg: 150 };
const melee = meleeShape('ironblood', { combo: 1 });

export function interpolatePlayer(state, alpha = 1) {
  const t = Math.min(1, Math.max(0, alpha));
  const prev = state.prevPlayer ?? state.player;
  const cur = state.player;
  return {
    ...cur,
    x: prev.x + (cur.x - prev.x) * t,
    z: prev.z + (cur.z - prev.z) * t,
  };
}

function instantiateEntity(spec) {
  const isBoss = spec.kind === 'boss';
  const validated = isBoss ? validateBossSpec(spec) : validateEnemySpec(spec);
  return {
    id: validated.id,
    kind: validated.kind,
    name: validated.name,
    x: validated.pos.x,
    z: validated.pos.z,
    radius: validated.radius,
    hp: validated.maxHp,
    maxHp: validated.maxHp,
    def: validated.def,
    phaseIndex: 0,
    phaseId: isBoss ? validated.phases[0].id : null,
    introCutsceneId: isBoss ? validated.introCutsceneId : null,
    spec: validated,
  };
}

export function createLoungeSim(car, seed, footprints = [], options = {}) {
  const { l, w } = car.interior.size;
  const spawn = car.spawns[0];
  const random = seededRandom(seed);
  const cfg = {
    ...DEFAULT_PLAYER_COMBAT_CONFIG,
    ...(options.combatConfig ?? {}),
    costs: { ...DEFAULT_PLAYER_COMBAT_CONFIG.costs, ...(options.combatConfig?.costs ?? {}) },
    cooldowns: { ...DEFAULT_PLAYER_COMBAT_CONFIG.cooldowns, ...(options.combatConfig?.cooldowns ?? {}) },
  };
  const player = {
    x: spawn.x,
    z: spawn.z,
    dir: spawn.dir ?? 'r',
    moving: false,
    hp: cfg.startHp,
    maxHp: cfg.maxHp,
    stamina: cfg.maxStamina,
    maxStamina: cfg.maxStamina,
  };
  const cooldowns = { attack: 0, skill: 0, dodge: 0, parry: 0, heal: 0 };
  const S = {
    player,
    prevPlayer: { x: spawn.x, z: spawn.z },
    cooldowns,
    enemies: [],
    boss: null,
    ev: [],
    targetHp: 100,
    action: null,
    actionTime: 0,
  };
  let dodgeLeft = 0;
  let attack = null;
  let invocations = 0;
  let staminaRegenWait = 0;
  const bounds = { x: l / 2 - RADIUS, z: w / 2 - RADIUS };

  function syncPrimaryTargetHp() {
    const primary = S.boss ?? S.enemies[0] ?? null;
    S.targetHp = primary ? primary.hp : 0;
  }

  function setEncounter(encounter = {}) {
    const rawEnemies = Array.isArray(encounter.enemies) ? encounter.enemies : [];
    const bossSpec = encounter.boss ? validateBossSpec(encounter.boss) : null;
    S.boss = bossSpec ? instantiateEntity(bossSpec) : null;
    S.enemies = rawEnemies.map(instantiateEntity);
    if (!S.boss && !S.enemies.length) {
      S.enemies.push(instantiateEntity(createDummyEnemySpec({ pos: { x: TARGET.x, z: TARGET.z }, radius: TARGET.radius })));
    }
    syncPrimaryTargetHp();
  }

  setEncounter(options.encounter ?? car.encounter ?? {});

  function emit(type, fields) {
    S.ev.push({ type, ...fields });
  }

  function activeEntities() {
    return S.boss ? [S.boss, ...S.enemies] : S.enemies;
  }

  function overlapsFurniture(x, z, prop) {
    if (prop.radius !== undefined) return Math.hypot(x - prop.x, z - prop.z) < RADIUS + prop.radius;
    const nearestX = Math.max(prop.minX, Math.min(x, prop.maxX));
    const nearestZ = Math.max(prop.minZ, Math.min(z, prop.maxZ));
    return Math.hypot(x - nearestX, z - nearestZ) < RADIUS;
  }

  function allowed(x, z) {
    if (Math.abs(x) > bounds.x || Math.abs(z) > bounds.z) return false;
    for (const entity of activeEntities()) {
      if (Math.hypot(x - entity.x, z - entity.z) < RADIUS + entity.radius) return false;
    }
    return !footprints.some(prop => overlapsFurniture(x, z, prop));
  }

  function spendAction(name) {
    const cost = cfg.costs[name] ?? 0;
    if (cooldowns[name] > 0 || player.stamina < cost) return false;
    player.stamina = Math.max(0, player.stamina - cost);
    if (cost > 0) staminaRegenWait = cfg.staminaRegenDelay;
    cooldowns[name] = cfg.cooldowns[name] ?? 0;
    return true;
  }

  function strike(power) {
    const hero = { x: player.x * PX_PER_METRE, y: player.z * PX_PER_METRE, dir: player.dir };
    const [dx, dy] = DIRV[player.dir];
    for (const entity of activeEntities()) {
      if (entity.hp <= 0) entity.hp = entity.maxHp;
      const point = {
        x: entity.x * PX_PER_METRE,
        y: entity.z * PX_PER_METRE,
        scale: 1,
        def: entity.def,
        hp: entity.hp,
        max: entity.maxHp,
      };
      if (!inBox(hero, point, melee.reach, melee.width / 2)) continue;
      const { dmg, crit } = rollDamage(stats, power, point, true, {}, random);
      entity.hp = Math.max(0, entity.hp - dmg);
      if (entity.kind === 'boss') {
        const next = resolveBossPhase(entity.spec, entity.hp);
        if (next.index !== entity.phaseIndex) {
          entity.phaseIndex = next.index;
          entity.phaseId = next.phase.id;
          emit('bossPhase', { bossId: entity.id, phaseIndex: next.index, phaseId: next.phase.id });
        }
      }
      emit('hit', {
        x: point.x,
        y: point.y,
        h: 14,
        dx,
        dy,
        power,
        crit,
        T: false,
        boss: entity.kind === 'boss',
        targetId: entity.id,
        job: 'swordsman',
        magic: power > 1,
        meleeBeat: 0,
      });
    }
    syncPrimaryTargetHp();
  }

  function action(name) {
    S.action = name;
    S.actionTime = 0;
  }

  function step(dt, intent) {
    invocations++;
    S.prevPlayer.x = player.x;
    S.prevPlayer.z = player.z;
    S.actionTime += dt;

    for (const key of Object.keys(cooldowns)) {
      if (cooldowns[key] > 0) cooldowns[key] = Math.max(0, cooldowns[key] - dt);
    }
    if (staminaRegenWait > 0) {
      staminaRegenWait = Math.max(0, staminaRegenWait - dt);
    } else if (!attack && !dodgeLeft && player.stamina < player.maxStamina) {
      player.stamina = Math.min(player.maxStamina, player.stamina + cfg.staminaRegen * dt);
    }

    const { x, y } = intent.move;
    if (Math.abs(x) + Math.abs(y) > 0.05 && !attack && !dodgeLeft) {
      player.dir = Math.abs(x) >= Math.abs(y) ? (x < 0 ? 'l' : 'r') : (y < 0 ? 'u' : 'd');
    }
    if (!attack && !dodgeLeft) {
      if (intent.dodge && spendAction('dodge')) {
        dodgeLeft = T.IRON.DASH_SKILL;
        action('dodge');
        emit('dash', { skill: false });
      } else if (intent.skill && spendAction('skill')) {
        for (const entity of activeEntities()) if (!entity.hp) entity.hp = entity.maxHp;
        syncPrimaryTargetHp();
        attack = { power: 1.5, landed: false };
        action('skill');
        emit('tele', { tele: { x: player.x * PX_PER_METRE, y: player.z * PX_PER_METRE, t: 0 } });
      } else if (intent.attack && spendAction('attack')) {
        for (const entity of activeEntities()) if (!entity.hp) entity.hp = entity.maxHp;
        syncPrimaryTargetHp();
        attack = { power: 1, landed: false };
        action('attack');
        emit('tele', { tele: { x: player.x * PX_PER_METRE, y: player.z * PX_PER_METRE, t: 0 } });
      } else if (intent.parry && spendAction('parry')) {
        action('parry');
        emit('parry', { x: player.x * PX_PER_METRE, y: player.z * PX_PER_METRE });
      } else if (intent.heal && player.hp < player.maxHp && spendAction('heal')) {
        const before = player.hp;
        player.hp = Math.min(player.maxHp, player.hp + cfg.healAmount);
        const healed = player.hp - before;
        action('heal');
        emit('heal', { x: player.x * PX_PER_METRE, y: player.z * PX_PER_METRE, v: healed });
      }
    }

    if (attack && !attack.landed && S.actionTime >= melee.hit) {
      attack.landed = true;
      strike(attack.power);
    }
    if (attack && S.actionTime >= melee.end) attack = null;
    if (!attack && !dodgeLeft && S.actionTime >= T.IRON.PARRY) S.action = null;

    const [dx, dz] = dodgeLeft ? DIRV[player.dir] : attack ? [0, 0] : [x, y];
    const speed = dodgeLeft ? 8 : SPEED;
    const nx = player.x + dx * speed * dt;
    const nz = player.z + dz * speed * dt;
    const oldX = player.x;
    const oldZ = player.z;
    if (allowed(nx, player.z)) player.x = nx;
    if (allowed(player.x, nz)) player.z = nz;
    player.moving = player.x !== oldX || player.z !== oldZ;
    dodgeLeft = Math.max(0, dodgeLeft - dt);
  }

  return { S, step, bounds, setEncounter, get ticks() { return invocations; } };
}
