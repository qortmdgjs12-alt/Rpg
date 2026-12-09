/**
 * BossSpec(JSON, schemaVersion 1) 검증·정규화. DOM·Three.js 독립.
 * 외부 JSON은 정수 ms, 시뮬은 60 Hz 틱. 변환 규칙(BOSS_CONTRACT_DRAFT §0):
 *   - 길이(durationMs 류): Math.max(1, Math.round(ms / (DT * 1000)))
 *   - 시각 오프셋(startMs 류, 0 허용): Math.max(0, Math.round(ms / (DT * 1000)))
 * 신규 보스 = 새 JSON. 이 모듈에 보스 ID·이름을 하드코딩하지 않는다(R1/R2).
 */
import { DT } from './clock.js';

const MS_PER_TICK = DT * 1000;
export const msToTicks = ms => Math.max(1, Math.round(ms / MS_PER_TICK));
export const msToOffsetTicks = ms => Math.max(0, Math.round(ms / MS_PER_TICK));

const SHAPES = new Set(['circle', 'rect', 'cone', 'ring']);
const HIT_SHAPES = new Set(['circle', 'cone', 'ring', 'capsule']);
const PROGRESS = new Set(['fill', 'wipe', 'ring']);
const BANNED = /ch1_boss_fist|귀왕/;

function fail(spec, message) {
  throw new Error('BossSpec ' + (spec?.id ?? '?') + ': ' + message);
}

function num(spec, value, label, { min = -Infinity, positive = false } = {}) {
  if (!Number.isFinite(value) || value < min || (positive && value <= 0)) fail(spec, label + ' must be a finite number' + (positive ? ' > 0' : ''));
  return value;
}

function normalizeAttack(spec, attack) {
  const id = attack.id;
  if (typeof id !== 'string' || !id) fail(spec, 'attack requires id');
  const tl = attack.timeline ?? {};
  const windupMs = num(spec, tl.windupMs, id + '.timeline.windupMs', { min: 0 });
  const activeMs = num(spec, tl.activeMs, id + '.timeline.activeMs', { positive: true });
  const recoveryMs = num(spec, tl.recoveryMs, id + '.timeline.recoveryMs', { min: 0 });
  const t = attack.telegraph;
  if (t) {
    if (!SHAPES.has(t.shape)) fail(spec, id + ' telegraph.shape invalid: ' + t.shape);
    if (!PROGRESS.has(t.progress)) fail(spec, id + ' telegraph.progress invalid: ' + t.progress);
    if (!(t.durationMs > 0) || t.durationMs > windupMs) fail(spec, id + ' V3: telegraph.durationMs must be in (0, windupMs]');
  } else if (typeof attack.telegraphReason !== 'string') {
    fail(spec, id + ' V3: telegraph null requires telegraphReason');
  }
  const hits = (attack.hits ?? []).map((hit, i) => {
    if (!HIT_SHAPES.has(hit.shape?.type)) fail(spec, id + '.hits[' + i + '] shape.type invalid');
    if (hit.blockable === false && hit.dodgeable === false) fail(spec, id + ' V6: blockable and dodgeable both false');
    if (!(hit.endMs > hit.startMs) || hit.startMs < 0) fail(spec, id + '.hits[' + i + '] needs 0 <= startMs < endMs');
    if (hit.endMs > windupMs + activeMs + 1e-6) fail(spec, id + '.hits[' + i + '] must end within windup+active');
    num(spec, hit.damage, id + '.hits[' + i + '].damage', { min: 0 });
    return {
      startTick: msToOffsetTicks(hit.startMs),
      endTick: Math.max(msToOffsetTicks(hit.startMs) + 1, msToOffsetTicks(hit.endMs)),
      shape: { ...hit.shape },
      offset: { x: hit.offset?.x ?? 0, z: hit.offset?.z ?? 0 },
      damage: hit.damage,
      knockback: hit.knockback ?? 0,
      parryable: !!hit.parryable,
      blockable: hit.blockable !== false,
      dodgeable: hit.dodgeable !== false,
      onParry: hit.onParry ? {
        staggerDamage: hit.onParry.staggerDamage ?? 0,
        openingTicks: hit.onParry.openingMs ? msToTicks(hit.onParry.openingMs) : null,
      } : null,
    };
  });
  if (attack.lockAtMs !== undefined && (attack.lockOn !== 'untilActive' || !(attack.lockAtMs >= 0 && attack.lockAtMs <= windupMs))) {
    fail(spec, id + ' lockAtMs requires lockOn untilActive and 0 <= lockAtMs <= windupMs');
  }
  const op = attack.opening;
  if (!op) fail(spec, id + ' requires opening');
  if (op.startMs < windupMs + activeMs - 1e-6) fail(spec, id + ' V4: opening.startMs must be >= windupMs + activeMs');
  const movement = (attack.movement ?? []).map(m => ({
    startTick: msToOffsetTicks(m.startMs),
    endTick: Math.max(msToOffsetTicks(m.startMs) + 1, msToOffsetTicks(m.endMs)),
    curve: m.curve ?? 'linear',
    dist: m.dist ?? 0,
    dir: m.dir ?? 'toTarget',
    trackTarget: m.trackTarget ?? 'none',
  }));
  return {
    id,
    kind: attack.kind ?? 'custom',
    telegraph: t ? {
      shape: t.shape,
      params: { ...t.params },
      anchor: t.anchor ?? 'boss',
      durationMs: t.durationMs,
      durationTicks: msToTicks(t.durationMs),
      progress: t.progress,
    } : null,
    windupTicks: msToOffsetTicks(windupMs),
    activeTicks: msToTicks(activeMs),
    recoveryTicks: msToOffsetTicks(recoveryMs),
    hits,
    movement,
    opening: {
      startTick: msToOffsetTicks(op.startMs),
      durationTicks: msToTicks(op.durationMs),
      damageMult: op.damageMult ?? 1,
      staggerDamageMult: op.staggerDamageMult ?? 1,
    },
    cooldownTicks: msToOffsetTicks(attack.cooldownMs ?? 0),
    lockOn: attack.lockOn ?? 'atStart',
    lockAtTick: attack.lockAtMs === undefined ? null : msToOffsetTicks(attack.lockAtMs),
  };
}

export function normalizeBossSpec(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('BossSpec must be an object');
  if (raw.schemaVersion !== 1) fail(raw, 'schemaVersion must be 1');
  if (typeof raw.id !== 'string' || !raw.id) fail(raw, 'requires id');
  if (BANNED.test(raw.id) || BANNED.test(raw.displayName ?? '')) fail(raw, 'V9: discarded concept id/name');
  const body = raw.body ?? {};
  const hurtR = num(raw, body.hurtbox?.radius, 'body.hurtbox.radius', { positive: true });
  const pushR = num(raw, body.pushbox?.radius, 'body.pushbox.radius', { positive: true });
  const hp = num(raw, body.hp, 'body.hp', { positive: true });
  const size = raw.arena?.size;
  num(raw, size?.l, 'arena.size.l', { positive: true });
  num(raw, size?.w, 'arena.size.w', { positive: true });
  const spawns = Object.fromEntries((raw.arena.spawns ?? []).map(s => [s.id, { x: s.x, z: s.z }]));
  if (!spawns.boss || !spawns.hero) fail(raw, 'arena.spawns needs boss and hero');

  const attacks = new Map();
  for (const attack of raw.attacks ?? []) {
    if (attacks.has(attack.id)) fail(raw, 'duplicate attack id ' + attack.id);
    attacks.set(attack.id, normalizeAttack(raw, attack));
  }
  if (!attacks.size) fail(raw, 'requires attacks');

  const st = raw.stagger ?? {};
  const stagger = {
    gaugeMax: num(raw, st.gaugeMax, 'stagger.gaugeMax', { positive: true }),
    decayPerSec: st.decayPerSec ?? 0,
    decayDelayTicks: msToOffsetTicks(st.decayDelayMs ?? 0),
    sources: { parry: 0, counterInOpening: 0, ...(st.sources ?? {}) },
    groggy: {
      durationTicks: msToTicks(st.groggy?.durationMs ?? 3000),
      damageMult: st.groggy?.damageMult ?? 1,
      exitInvulnerableTicks: msToOffsetTicks(st.groggy?.exitInvulnerableMs ?? 0),
      gaugeAfter: st.groggy?.gaugeAfter ?? 0,
    },
  };

  if (!Array.isArray(raw.phases) || !raw.phases.length) fail(raw, 'requires phases');
  let lastBelow = 2;
  const phases = raw.phases.map((phase, index) => {
    if (typeof phase.id !== 'string' || !phase.id) fail(raw, 'phase requires id');
    const hpBelow = phase.enter?.hpBelow ?? null;
    if (index === 0 && hpBelow !== null) fail(raw, 'V7: first phase must not have enter');
    if (index > 0) {
      if (!(hpBelow > 0 && hpBelow < 1)) fail(raw, 'V7: phase ' + phase.id + ' needs enter.hpBelow in (0,1)');
      if (hpBelow >= lastBelow) fail(raw, 'V7: phase hpBelow must strictly decrease');
      lastBelow = hpBelow;
    }
    const pool = (phase.attackPool ?? []).map(e => {
      if (!attacks.has(e.attackId)) fail(raw, 'V2: unknown attackId ' + e.attackId + ' in ' + phase.id);
      return { attackId: e.attackId, weight: num(raw, e.weight, 'weight', { min: 0 }), conditions: { ...(e.conditions ?? {}) } };
    });
    if (!(pool.reduce((s, e) => s + e.weight, 0) > 0)) fail(raw, 'V2: phase ' + phase.id + ' attackPool weight sum must be > 0');
    const idle = phase.pacing?.idleMs ?? [800, 1200];
    return {
      id: phase.id,
      hpBelow,
      entry: {
        invulnerableTicks: msToOffsetTicks(phase.entry?.invulnerableMs ?? 0),
        cutscene: phase.entry?.cutscene ?? null,
        resetStagger: !!phase.entry?.resetStagger,
      },
      attackPool: pool,
      pacing: {
        idleTicks: [msToOffsetTicks(idle[0]), Math.max(msToOffsetTicks(idle[0]), msToOffsetTicks(idle[1]))],
        speedMult: phase.pacing?.speedMult ?? 1,
        cooldownMult: phase.pacing?.cooldownMult ?? 1,
      },
      damageTakenMult: phase.vulnerability?.damageMult ?? 1,
    };
  });

  const ai = { walkSpeed: raw.ai?.walkSpeed ?? 2.4, preferredDist: raw.ai?.preferredDist ?? 3.2 };
  return Object.freeze({
    schemaVersion: 1,
    id: raw.id,
    displayName: raw.displayName ?? raw.id,
    arena: { l: size.l, w: size.w, spawns },
    body: { hurtRadius: hurtR, pushRadius: pushR, hp, visual: body.visual ?? null },
    stagger,
    phases,
    attacks,
    ai,
    cutscenes: raw.cutscenes ?? {},
    seed: raw.rng?.seed ?? 1,
  });
}
