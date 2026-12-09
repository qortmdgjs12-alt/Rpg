import '../../../js/shared/combat-core.js';
import { seededRandom } from './clock.js';

const { inBox, meleeShape, rollDamage, T, DIRV } = globalThis.COMBAT_CORE;
const PX_PER_METRE = 34;
const RADIUS = 0.32;
const SPEED = 3.5;
export const TARGET = Object.freeze({ x: 1.26, z: 0, radius: 0.32 });
const stats = { atk: 14, crit: 12, critDmg: 150 };
const melee = meleeShape('ironblood', { combo: 1 });

export function createLoungeSim(car, seed, footprints = []) {
  const { l, w } = car.interior.size;
  const spawn = car.spawns[0];
  const random = seededRandom(seed);
  const player = { x: spawn.x, z: spawn.z, dir: 'r', moving: false, hp: 80 };
  const S = { player, ev: [], targetHp: 100, action: null, actionTime: 0 };
  let dodgeLeft = 0;
  let attack = null;
  let invocations = 0;
  const bounds = { x: l / 2 - RADIUS, z: w / 2 - RADIUS };

  function emit(type, fields) {
    S.ev.push({ type, ...fields });
  }

  function overlapsFurniture(x, z, prop) {
    if (prop.radius !== undefined) return Math.hypot(x - prop.x, z - prop.z) < RADIUS + prop.radius;
    const nearestX = Math.max(prop.minX, Math.min(x, prop.maxX));
    const nearestZ = Math.max(prop.minZ, Math.min(z, prop.maxZ));
    return Math.hypot(x - nearestX, z - nearestZ) < RADIUS;
  }

  function allowed(x, z) {
    return Math.abs(x) <= bounds.x && Math.abs(z) <= bounds.z &&
      Math.hypot(x - TARGET.x, z - TARGET.z) >= RADIUS + TARGET.radius &&
      !footprints.some(prop => overlapsFurniture(x, z, prop));
  }

  function strike(power) {
    const point = { x: TARGET.x * PX_PER_METRE, y: TARGET.z * PX_PER_METRE,
      scale: 1, def: 0, hp: S.targetHp, max: 100 };
    const hero = { x: player.x * PX_PER_METRE, y: player.z * PX_PER_METRE, dir: player.dir };
    if (!inBox(hero, point, melee.reach, melee.width / 2)) return;
    const { dmg, crit } = rollDamage(stats, power, point, true, {}, random);
    S.targetHp = Math.max(0, S.targetHp - dmg);
    const [dx, dy] = DIRV[player.dir];
    emit('hit', { x: point.x, y: point.y, h: 14, dx, dy, power, crit, T: false,
      boss: false, job: 'swordsman', magic: power > 1, meleeBeat: 0 });
  }

  function action(name) {
    S.action = name;
    S.actionTime = 0;
  }

  function step(dt, intent) {
    invocations++;
    S.actionTime += dt;
    const { x, y } = intent.move;
    if (Math.abs(x) + Math.abs(y) > 0.05 && !attack && !dodgeLeft) {
      player.dir = Math.abs(x) >= Math.abs(y) ? (x < 0 ? 'l' : 'r') : (y < 0 ? 'u' : 'd');
    }
    if (!attack && !dodgeLeft) {
      if (intent.dodge) {
        dodgeLeft = T.IRON.DASH_SKILL;
        action('dodge');
        emit('dash', { skill: false });
      } else if (intent.attack || intent.skill) {
        if (!S.targetHp) S.targetHp = 100;
        attack = { power: intent.skill ? 1.5 : 1, landed: false };
        action(intent.skill ? 'skill' : 'attack');
        emit('tele', { tele: { x: player.x * PX_PER_METRE, y: player.z * PX_PER_METRE, t: 0 } });
      } else if (intent.parry) {
        action('parry');
        emit('parry', { x: player.x * PX_PER_METRE, y: player.z * PX_PER_METRE });
      } else if (intent.heal && player.hp < 100) {
        player.hp = Math.min(100, player.hp + 20);
        action('heal');
        emit('heal', { x: player.x * PX_PER_METRE, y: player.z * PX_PER_METRE });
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

  return { S, step, bounds, get ticks() { return invocations; } };
}
