/**
 * 데이터 구동 보스 상태머신 (DOM·Three.js 독립, 고정 틱, 시드 RNG).
 *   dormant → idle → windup → active → recovery(+opening) → idle …
 *   어느 때든 → groggy / phaseEntry / defeated   (같은 프레임 우선순위: 사망 > 페이즈 전환 > 그로기)
 * 좌표는 미터. `facing`은 atan2(dz, dx) 라디안. 이벤트는 snake_case, tele는 미터 직접 전달(unit:'m').
 * 호출자가 영웅 상태를 ctx로 넘기고(ctx.hero: x, z, radius, invulnerable, parrying) 반환된 이벤트를 소비한다.
 * 영웅 피해 적용은 호출자 몫이다(`boss_hit_hero`); 보스 피해는 applyDamage()로 들어온다.
 */
import { DT, seededRandom } from './clock.js';

const HERO_RADIUS = 0.32;
const MS_PER_TICK = DT * 1000;
const EASE = {
  linear: p => p,
  easeOut: p => 1 - (1 - p) * (1 - p),
  easeIn: p => p * p,
};

function scaleTicks(n, speedMult) {
  if (n <= 0) return 0;
  return Math.max(1, Math.round(n / speedMult));
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function segmentDistance(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/** 타격 형상과 영웅 원판의 겹침. prev는 직전 틱 보스 위치(돌진 관통 방지). */
export function heroOverlaps(shape, offset, boss, prev, hero) {
  const hr = hero.radius ?? HERO_RADIUS;
  const c = Math.cos(boss.facing);
  const s = Math.sin(boss.facing);
  const ox = offset.x * c - offset.z * s;
  const oz = offset.x * s + offset.z * c;
  const cx = boss.x + ox;
  const cz = boss.z + oz;
  const dx = hero.x - cx;
  const dz = hero.z - cz;
  const d = Math.hypot(dx, dz);
  switch (shape.type) {
    case 'circle':
      return d <= shape.radius + hr;
    case 'ring':
      return d + hr > shape.innerRadius && d - hr < shape.radius;
    case 'cone': {
      if (d - hr > shape.radius) return false;
      if (d <= hr) return true;
      const diff = Math.abs(wrapAngle(Math.atan2(dz, dx) - boss.facing));
      const tol = Math.asin(Math.min(1, hr / d));
      return diff <= (shape.angleDeg * Math.PI / 360) + tol;
    }
    case 'capsule': {
      const ax = (prev?.x ?? boss.x) + ox;
      const az = (prev?.z ?? boss.z) + oz;
      return segmentDistance(hero.x, hero.z, ax, az, cx, cz) <= shape.radius + hr;
    }
    default:
      return false;
  }
}

export function createBoss(spec, options = {}) {
  const random = seededRandom(options.seed ?? spec.seed);
  const halfL = spec.arena.l / 2 - spec.body.pushRadius;
  const halfW = spec.arena.w / 2 - spec.body.pushRadius;
  const spawn = spec.arena.spawns.boss;
  const S = {
    id: spec.id,
    x: spawn.x,
    z: spawn.z,
    facing: Math.PI / 2,
    hp: spec.body.hp,
    maxHp: spec.body.hp,
    phaseIndex: 0,
    phaseId: spec.phases[0].id,
    state: options.dormant ? 'dormant' : 'idle',
    attackId: null,
    lastAttackId: null,
    opening: null,
    stagger: 0,
    invulnerable: false,
    groggy: false,
  };
  let tick = 0;
  let idleLeft = 0;
  let invulnLeft = 0;
  let phaseLeft = 0;
  let groggyLeft = 0;
  let staggerGrace = 0;
  let lastStaggerShown = 0;
  let rt = null;
  let prev = { x: S.x, z: S.z };
  const cooldowns = new Map();

  const phase = () => spec.phases[S.phaseIndex];

  function rollIdle() {
    const [lo, hi] = phase().pacing.idleTicks;
    idleLeft = lo + Math.floor(random() * (hi - lo + 1));
  }

  function clampArena() {
    S.x = Math.max(-halfL, Math.min(halfL, S.x));
    S.z = Math.max(-halfW, Math.min(halfW, S.z));
  }

  function faceHero(hero) {
    S.facing = Math.atan2(hero.z - S.z, hero.x - S.x);
  }

  function refreshFlags() {
    S.invulnerable = invulnLeft > 0 || S.state === 'phaseEntry' || S.state === 'defeated' || S.state === 'dormant';
    S.groggy = S.state === 'groggy';
  }

  function conditionsOk(entry, dist) {
    const c = entry.conditions;
    if (c.distMin !== undefined && dist < c.distMin) return false;
    if (c.distMax !== undefined && dist > c.distMax) return false;
    if (c.afterAttack !== undefined && S.lastAttackId !== c.afterAttack) return false;
    if (c.notAfter !== undefined && S.lastAttackId === c.notAfter) return false;
    return true;
  }

  function pickAttack(dist) {
    const pool = phase().attackPool;
    let candidates = pool.filter(e => e.weight > 0 && conditionsOk(e, dist) && !(cooldowns.get(e.attackId) > 0));
    if (!candidates.length) return null;
    const total = candidates.reduce((sum, e) => sum + e.weight, 0);
    let roll = random() * total;
    for (const entry of candidates) {
      roll -= entry.weight;
      if (roll < 0) return entry.attackId;
    }
    return candidates[candidates.length - 1].attackId;
  }

  function startAttack(attackId, ev) {
    const attack = spec.attacks.get(attackId);
    const { speedMult, cooldownMult } = phase().pacing;
    const k = n => scaleTicks(n, speedMult);
    rt = {
      attack,
      t: 0,
      windup: k(attack.windupTicks),
      active: Math.max(1, k(attack.activeTicks)),
      recovery: k(attack.recoveryTicks),
      hits: attack.hits.map(h => ({ def: h, start: k(h.startTick), end: Math.max(k(h.startTick) + 1, k(h.endTick)), done: false })),
      movement: attack.movement.map(m => ({ ...m, start: k(m.startTick), end: Math.max(k(m.startTick) + 1, k(m.endTick)) })),
      opening: { ...attack.opening, start: k(attack.opening.startTick), duration: Math.max(1, k(attack.opening.durationTicks)) },
      teleAt: attack.telegraph ? Math.max(0, k(attack.windupTicks) - k(attack.telegraph.durationTicks)) : -1,
      teleId: S.id + ':' + attack.id + ':' + tick,
      teleSent: false,
      locked: false,
      lockAt: attack.lockAtTick === null ? k(attack.windupTicks) : Math.min(k(attack.windupTicks), k(attack.lockAtTick)),
      parried: false,
      blocked: false,
      parryEnd: 0,
      openingOn: false,
    };
    S.attackId = attackId;
    S.state = rt.windup > 0 ? 'windup' : 'active';
    cooldowns.set(attackId, Math.round(attack.cooldownTicks * cooldownMult));
    ev.push({ type: 'boss_attack_start', bossId: S.id, attackId });
  }

  function endAttack(reason, ev) {
    if (!rt) return;
    if (rt.openingOn) ev.push({ type: 'boss_opening_end', bossId: S.id, attackId: rt.attack.id });
    ev.push({ type: 'boss_attack_end', bossId: S.id, attackId: rt.attack.id, reason });
    S.lastAttackId = rt.attack.id;
    S.attackId = null;
    S.opening = null;
    rt = null;
  }

  function emitStagger(ev, force = false) {
    const shown = Math.round(S.stagger);
    if (force || shown !== lastStaggerShown) {
      lastStaggerShown = shown;
      ev.push({ type: 'boss_stagger', bossId: S.id, gauge: S.stagger, max: spec.stagger.gaugeMax });
    }
  }

  function addStagger(amount, ev) {
    if (amount <= 0 || S.state === 'groggy' || S.state === 'phaseEntry' || S.state === 'defeated' || S.state === 'dormant') return false;
    S.stagger = Math.min(spec.stagger.gaugeMax, S.stagger + amount);
    staggerGrace = spec.stagger.decayDelayTicks;
    emitStagger(ev, true);
    if (S.stagger < spec.stagger.gaugeMax) return false;
    endAttack('groggy', ev);
    S.state = 'groggy';
    groggyLeft = spec.stagger.groggy.durationTicks;
    ev.push({ type: 'boss_groggy_start', bossId: S.id, durationMs: Math.round(groggyLeft * MS_PER_TICK) });
    return true;
  }

  function enterNextPhase(ev) {
    const from = S.phaseIndex;
    const next = spec.phases[from + 1];
    if (S.state === 'groggy') ev.push({ type: 'boss_groggy_end', bossId: S.id, interrupted: true });
    endAttack('phase', ev);
    S.phaseIndex = from + 1;
    S.phaseId = next.id;
    S.state = 'phaseEntry';
    phaseLeft = next.entry.invulnerableTicks;
    if (next.entry.resetStagger) {
      S.stagger = 0;
      emitStagger(ev, true);
    }
    ev.push({
      type: 'boss_phase',
      bossId: S.id,
      from: spec.phases[from].id,
      to: next.id,
      invulnerableMs: Math.round(phaseLeft * MS_PER_TICK),
      cutsceneId: next.entry.cutscene,
    });
  }

  function die(ev) {
    if (S.state === 'groggy') ev.push({ type: 'boss_groggy_end', bossId: S.id, interrupted: true });
    endAttack('defeat', ev);
    S.state = 'defeated';
    S.hp = 0;
    ev.push({ type: 'boss_defeated', bossId: S.id });
  }

  function nextPhaseDue() {
    const next = spec.phases[S.phaseIndex + 1];
    return !!next && S.hp / S.maxHp < next.hpBelow;
  }

  /**
   * 보스 피해. 무적·사망·휴면이면 무시. 우선순위: 사망 > 페이즈 전환 > 그로기.
   * opts.counter=true 이면 빈틈 중 반격으로 보고 그로기 게이지를 올린다.
   */
  function applyDamage(amount, opts = {}) {
    const ev = [];
    if (S.state === 'defeated' || S.state === 'dormant' || S.invulnerable) return { dealt: 0, blocked: true, events: ev };
    let mult = phase().damageTakenMult;
    if (S.opening) mult *= S.opening.damageMult;
    if (S.state === 'groggy') mult *= spec.stagger.groggy.damageMult;
    const dealt = Math.max(1, Math.round(amount * mult));
    S.hp = Math.max(0, S.hp - dealt);
    ev.push({ type: 'boss_damaged', bossId: S.id, amount: dealt, hp: S.hp, maxHp: S.maxHp, mult });
    const staggerGain = opts.counter && S.opening ? spec.stagger.sources.counterInOpening * S.opening.staggerDamageMult : 0;
    if (S.hp <= 0) {
      die(ev);
    } else if (nextPhaseDue()) {
      enterNextPhase(ev);
    } else if (staggerGain > 0) {
      addStagger(staggerGain, ev);
    }
    refreshFlags();
    return { dealt, blocked: false, events: ev };
  }

  function activate(opts = {}) {
    if (S.state !== 'dormant') return;
    S.state = 'idle';
    invulnLeft = opts.invulnerableTicks ?? 0;
    rollIdle();
    refreshFlags();
  }

  function setInvulnerable(ticks) {
    invulnLeft = Math.max(invulnLeft, ticks);
    refreshFlags();
  }

  function stepAttack(ctx, ev) {
    const hero = ctx.hero;
    const a = rt.attack;
    const t = rt.t;
    const windupEnd = rt.windup;
    const activeEnd = rt.windup + rt.active;
    // 방향 고정: atStart는 시작 틱에 한 번, untilActive는 lockAt(기본 활성 시작) 틱까지 추적, none은 활성 끝까지 추적
    if (!rt.locked && !rt.parried) {
      const track = a.lockOn === 'none' ? t < activeEnd : a.lockOn === 'untilActive' ? t <= rt.lockAt : t === 0;
      if (track) faceHero(hero);
      if (a.lockOn === 'atStart' || (a.lockOn === 'untilActive' && t >= rt.lockAt)) rt.locked = true;
    }
    // 예고
    if (a.telegraph && !rt.teleSent && t >= rt.teleAt) {
      rt.teleSent = true;
      ev.push({
        type: 'tele', id: rt.teleId, bossId: S.id, attackId: a.id, x: S.x, z: S.z, ang: S.facing,
        shape: a.telegraph.shape, params: a.telegraph.params,
        durMs: Math.round((rt.windup - rt.teleAt) * MS_PER_TICK), progress: a.telegraph.progress, unit: 'm',
        follows: a.lockOn === 'untilActive',
      });
    } else if (a.telegraph && rt.teleSent && a.lockOn === 'untilActive' && !rt.locked) {
      ev.push({ type: 'tele_update', id: rt.teleId, ang: S.facing });
    }
    // 상태 라벨
    if (!rt.parried) S.state = t < windupEnd ? 'windup' : t < activeEnd ? 'active' : 'recovery';
    // 이동
    if (!rt.parried) {
      for (const m of rt.movement) {
        if (t < m.start || t >= m.end) continue;
        const ease = EASE[m.curve] ?? EASE.linear;
        const span = m.end - m.start;
        const step = m.dist * (ease((t + 1 - m.start) / span) - ease((t - m.start) / span));
        let ang = S.facing;
        if (m.dir === 'toTarget') ang = Math.atan2(hero.z - S.z, hero.x - S.x);
        else if (m.dir === 'away') ang = Math.atan2(S.z - hero.z, S.x - hero.x);
        const wantX = S.x + Math.cos(ang) * step;
        const wantZ = S.z + Math.sin(ang) * step;
        S.x = wantX;
        S.z = wantZ;
        clampArena();
        // 벽에 막힌 돌진: 남은 판정을 취소해, 벽에 붙은 보스가 영웅을 계속 겹쳐 때리지 않게 한다
        if (!rt.blocked && Math.hypot(S.x - wantX, S.z - wantZ) > 1e-6 && step > 0) {
          rt.blocked = true;
          for (const h of rt.hits) h.done = true;
          ev.push({ type: 'boss_blocked', bossId: S.id, attackId: a.id });
        }
      }
    }
    // 판정
    if (!rt.parried) {
      for (let i = 0; i < rt.hits.length; i++) {
        const h = rt.hits[i];
        if (h.done || t < h.start || t >= h.end) continue;
        if (!heroOverlaps(h.def.shape, h.def.offset, S, prev, hero)) continue;
        if (hero.invulnerable) continue;
        h.done = true;
        if (h.def.parryable && hero.parrying) {
          ev.push({ type: 'boss_parried', bossId: S.id, attackId: a.id, hitIndex: i });
          rt.parried = true;
          const openTicks = h.def.onParry?.openingTicks ?? rt.opening.duration;
          rt.parryEnd = t + 1 + openTicks;
          rt.opening.duration = openTicks;
          S.state = 'recovery';
          S.opening = { damageMult: rt.opening.damageMult, staggerDamageMult: rt.opening.staggerDamageMult };
          rt.openingOn = true;
          ev.push({ type: 'boss_opening_start', bossId: S.id, attackId: a.id, durationMs: Math.round(openTicks * MS_PER_TICK) });
          addStagger(h.def.onParry?.staggerDamage ?? spec.stagger.sources.parry, ev);
          break;
        }
        const dist = Math.hypot(hero.x - S.x, hero.z - S.z) || 1;
        ev.push({
          type: 'boss_hit_hero', bossId: S.id, attackId: a.id, hitIndex: i,
          damage: h.def.damage, knockback: h.def.knockback, dx: (hero.x - S.x) / dist, dz: (hero.z - S.z) / dist,
        });
      }
    }
    if (S.state === 'groggy' || !rt) return;
    // 빈틈
    if (!rt.parried) {
      const inOpening = t >= rt.opening.start && t < rt.opening.start + rt.opening.duration;
      if (inOpening && !rt.openingOn) {
        rt.openingOn = true;
        S.opening = { damageMult: rt.opening.damageMult, staggerDamageMult: rt.opening.staggerDamageMult };
        ev.push({ type: 'boss_opening_start', bossId: S.id, attackId: a.id, durationMs: Math.round(rt.opening.duration * MS_PER_TICK) });
      } else if (!inOpening && rt.openingOn) {
        rt.openingOn = false;
        S.opening = null;
        ev.push({ type: 'boss_opening_end', bossId: S.id, attackId: a.id });
      }
    }
    const end = rt.parried ? rt.parryEnd : Math.max(activeEnd + rt.recovery, rt.opening.start + rt.opening.duration);
    rt.t += 1;
    if (rt.t >= end) {
      endAttack(rt.parried ? 'parried' : 'complete', ev);
      S.state = 'idle';
      rollIdle();
    }
  }

  function step(ctx) {
    const ev = [];
    const hero = ctx.hero;
    if (S.state === 'defeated' || S.state === 'dormant') {
      refreshFlags();
      return ev;
    }
    prev = { x: S.x, z: S.z };
    tick += 1;
    if (invulnLeft > 0) invulnLeft -= 1;
    for (const [id, left] of cooldowns) if (left > 0) cooldowns.set(id, left - 1);
    if (S.stagger > 0 && S.state !== 'groggy' && S.state !== 'phaseEntry') {
      if (staggerGrace > 0) staggerGrace -= 1;
      else {
        S.stagger = Math.max(0, S.stagger - spec.stagger.decayPerSec * DT);
        emitStagger(ev);
      }
    }

    if (S.state === 'phaseEntry') {
      phaseLeft -= 1;
      if (phaseLeft <= 0) {
        S.state = 'idle';
        rollIdle();
        if (nextPhaseDue()) enterNextPhase(ev);
      }
    } else if (S.state === 'groggy') {
      groggyLeft -= 1;
      if (groggyLeft <= 0) {
        S.state = 'idle';
        S.stagger = spec.stagger.groggy.gaugeAfter * spec.stagger.gaugeMax;
        invulnLeft = Math.max(invulnLeft, spec.stagger.groggy.exitInvulnerableTicks);
        rollIdle();
        ev.push({ type: 'boss_groggy_end', bossId: S.id, interrupted: false });
        emitStagger(ev, true);
      }
    } else if (rt) {
      stepAttack(ctx, ev);
    } else {
      // idle: 영웅 쪽을 보고 선호 거리까지 접근, 대기 시간이 끝나면 공격 선택
      faceHero(hero);
      const dist = Math.hypot(hero.x - S.x, hero.z - S.z);
      if (dist > spec.ai.preferredDist) {
        const walk = Math.min(dist - spec.ai.preferredDist, spec.ai.walkSpeed * phase().pacing.speedMult * DT);
        S.x += Math.cos(S.facing) * walk;
        S.z += Math.sin(S.facing) * walk;
        clampArena();
      }
      if (idleLeft > 0) idleLeft -= 1;
      if (idleLeft <= 0) {
        const attackId = pickAttack(dist);
        if (attackId) {
          startAttack(attackId, ev);
          stepAttack(ctx, ev);
        } else {
          idleLeft = 6;
        }
      }
    }
    refreshFlags();
    return ev;
  }

  rollIdle();
  refreshFlags();
  return { S, spec, step, applyDamage, activate, setInvulnerable, get tick() { return tick; } };
}

