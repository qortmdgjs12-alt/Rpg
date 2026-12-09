import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DT, seededRandom } from '../js/sim/clock.js';
import { msToOffsetTicks, msToTicks, normalizeBossSpec } from '../js/sim/boss-spec.js';
import { createBoss, heroOverlaps } from '../js/sim/boss.js';
import { createCutscenePlayer, normalizeCutsceneTrack, resolveCutsceneTrack, sampleCutscene } from '../js/sim/cutscene.js';
import { createBossEncounter } from '../js/sim/boss-encounter.js';
import { MODE_CAMERA_DEFAULTS } from '../js/camera/train-camera.js';

const read = name => JSON.parse(readFileSync(new URL('../specs/boss/' + name, import.meta.url), 'utf8'));
const RAW = read('ironhorse_king.json');
const INTRO = read('ironhorse_king_intro.cutscene.json');
const clone = value => JSON.parse(JSON.stringify(value));
const ms = ticks => ticks * DT * 1000;

// ───────────────────────── 1. 틱 정규화·스펙 검증 ─────────────────────────
assert.equal(msToTicks(900), 54);
assert.equal(msToTicks(1), 1, 'durations never collapse to 0');
assert.equal(msToOffsetTicks(0), 0, 'offsets may be 0');
assert.equal(msToTicks(16.6667), 1);

const spec = normalizeBossSpec(RAW);
assert.equal(spec.id, 'ironhorse_king');
assert.equal(spec.phases.length, 3);
const slam = spec.attacks.get('knuckle_slam');
assert.equal(slam.windupTicks, 54);
assert.equal(slam.activeTicks, 9);
assert.equal(slam.hits[0].startTick, 54);
assert.equal(slam.hits[0].endTick, 63);
assert.equal(slam.opening.startTick, 63);
assert.equal(spec.stagger.groggy.durationTicks, 210);
assert.equal(spec.stagger.groggy.exitInvulnerableTicks, 36);
assert.equal(spec.phases[1].entry.invulnerableTicks, 90);

function mustReject(mutate, pattern) {
  const raw = clone(RAW);
  mutate(raw);
  assert.throws(() => normalizeBossSpec(raw), pattern);
}
mustReject(r => { r.phases[0].attackPool[0].attackId = 'nope'; }, /V2/);
mustReject(r => { r.phases[0].attackPool.forEach(e => { e.weight = 0; }); }, /V2/);
mustReject(r => { r.attacks[0].telegraph.durationMs = 5000; }, /V3/);
mustReject(r => { r.attacks[0].opening.startMs = 100; }, /V4/);
mustReject(r => { Object.assign(r.attacks[0].hits[0], { blockable: false, dodgeable: false }); }, /V6/);
mustReject(r => { r.phases[1].enter.hpBelow = 1.2; }, /V7/);
mustReject(r => { r.phases[2].enter.hpBelow = 0.7; }, /V7/);
mustReject(r => { r.phases[0].enter = { hpBelow: 0.9 }; }, /V7/);
mustReject(r => { r.id = 'ch1_boss_fist'; }, /V9/);
mustReject(r => { r.displayName = '귀왕'; }, /V9/);
mustReject(r => { r.attacks[0].hits[0].endMs = 5000; }, /within windup\+active/);
mustReject(r => { r.schemaVersion = 2; }, /schemaVersion/);
mustReject(r => { r.arena.spawns = []; }, /spawns/);

// ───────────────────────── 보스 시험 도구 ─────────────────────────
function only(attackId, mutate = () => {}) {
  const raw = clone(RAW);
  raw.phases[0].attackPool = [{ attackId, weight: 1 }];
  raw.phases[0].pacing.idleMs = [0, 0];
  mutate(raw);
  return normalizeBossSpec(raw);
}
function heroAt(x, z, extra = {}) {
  return { x, z, radius: 0.32, invulnerable: false, parrying: false, ...extra };
}
function run(boss, ticks, heroFn, log = []) {
  for (let i = 0; i < ticks; i++) {
    const n = boss.tick + 1;
    for (const e of boss.step({ hero: heroFn(n, boss.S) })) log.push({ ...e, n });
  }
  return log;
}
const firstOf = (log, type) => log.find(e => e.type === type);
const allOf = (log, type) => log.filter(e => e.type === type);

// ───────────────────────── 2. 공격 타임라인 정확도 ─────────────────────────
{
  const boss = createBoss(only('knuckle_slam'));
  const log = run(boss, 140, () => heroAt(0, -2.4)); // 보스 (0,-4.4) 기준 2 m
  const start = firstOf(log, 'boss_attack_start');
  const tele = firstOf(log, 'tele');
  const hit = firstOf(log, 'boss_hit_hero');
  assert.equal(start.n, 1);
  assert.equal(tele.n, 1, 'telegraph == windup, starts with the attack');
  assert.equal(tele.unit, 'm');
  assert.equal(tele.shape, 'circle');
  assert.equal(tele.params.radius, 3.4);
  assert(Math.abs(tele.durMs - 900) < 1, 'tele durMs ' + tele.durMs);
  assert.equal(hit.n, 1 + 54, 'hit lands exactly windup ticks after start');
  assert.equal(hit.damage, 14);
  assert.equal(allOf(log, 'boss_hit_hero').length, 1, 'one hit per hit window');
  const open = firstOf(log, 'boss_opening_start');
  assert.equal(open.n, 1 + 63, 'opening starts after active');
  const end = firstOf(log, 'boss_attack_end');
  assert.equal(end.reason, 'complete');
  assert.equal(end.n, Math.max(54 + 9 + 36, 63 + 54), 'attack lasts max(recovery, opening) end ticks');
  assert.equal(boss.S.state, 'idle');
}

// 판정 형상: 원·링·부채꼴·캡슐
{
  const b = { x: 0, z: 0, facing: 0 }; // +x 방향
  const H = (x, z) => ({ x, z, radius: 0.32 });
  assert(heroOverlaps({ type: 'circle', radius: 3.4 }, { x: 0, z: 0 }, b, null, H(3.5, 0)));
  assert(!heroOverlaps({ type: 'circle', radius: 3.4 }, { x: 0, z: 0 }, b, null, H(3.8, 0)));
  const ring = { type: 'ring', innerRadius: 2.4, radius: 6.5 };
  assert(!heroOverlaps(ring, { x: 0, z: 0 }, b, null, H(0, 0)), 'center of ring is safe');
  assert(!heroOverlaps(ring, { x: 0, z: 0 }, b, null, H(2.0, 0)), 'inside hole (d + r <= inner)');
  assert(heroOverlaps(ring, { x: 0, z: 0 }, b, null, H(4, 0)));
  assert(!heroOverlaps(ring, { x: 0, z: 0 }, b, null, H(7.0, 0)));
  const cone = { type: 'cone', radius: 4.4, angleDeg: 110 };
  assert(heroOverlaps(cone, { x: 0, z: 0 }, b, null, H(3, 0)));
  assert(heroOverlaps(cone, { x: 0, z: 0 }, b, null, H(3 * Math.cos(0.9), 3 * Math.sin(0.9))), 'inside 55° half angle');
  assert(!heroOverlaps(cone, { x: 0, z: 0 }, b, null, H(-3, 0)), 'behind the boss is safe');
  assert(!heroOverlaps(cone, { x: 0, z: 0 }, b, null, H(0, 4)), 'perpendicular outside 55°');
  assert(!heroOverlaps(cone, { x: 0, z: 0 }, b, null, H(5.0, 0)));
  const cap = { type: 'capsule', radius: 1.0 };
  assert(heroOverlaps(cap, { x: 0, z: 0 }, { x: 5, z: 0, facing: 0 }, { x: 4, z: 0 }, H(4.5, 1.2)), 'swept segment catches the hero');
  assert(!heroOverlaps(cap, { x: 0, z: 0 }, { x: 5, z: 0, facing: 0 }, { x: 4, z: 0 }, H(4.5, 1.5)));
}

// 회피(무적 프레임)와 거리 밖
{
  const dodge = run(createBoss(only('knuckle_slam')), 140, (n) => heroAt(0, -2.4, { invulnerable: n >= 50 && n <= 70 }));
  assert.equal(allOf(dodge, 'boss_hit_hero').length, 0, 'i-frames over the whole hit window avoid the hit');
  const far = run(createBoss(only('knuckle_slam')), 140, () => heroAt(0, 3));
  assert.equal(allOf(far, 'boss_hit_hero').length, 0);
}

// ───────────────────────── 3. 패링 → 그로기 ─────────────────────────
{
  const boss = createBoss(only('steam_sweep'));
  const log = run(boss, 140, (n) => heroAt(0, -2.4, { parrying: n >= 40 && n <= 80 }));
  assert.equal(allOf(log, 'boss_hit_hero').length, 0, 'parry cancels the hit');
  const parried = firstOf(log, 'boss_parried');
  assert.equal(parried.n, 1 + 48, 'parry resolves on the first overlapping hit tick');
  const st = log.filter(e => e.type === 'boss_stagger').pop();
  assert.equal(st.gauge, 35);
  const end = firstOf(log, 'boss_attack_end');
  assert.equal(end.reason, 'parried');
  assert(boss.S.stagger > 0 && boss.S.stagger <= 35);
}
{
  // 파리 불가 공격은 패링 자세여도 맞는다
  const log = run(createBoss(only('knuckle_slam')), 140, () => heroAt(0, -2.4, { parrying: true }));
  assert.equal(allOf(log, 'boss_hit_hero').length, 1);
  assert.equal(allOf(log, 'boss_parried').length, 0);
}
{
  // 돌진 패링: 빈틈 1400ms로 연장
  const boss = createBoss(only('ice_charge'));
  const log = run(boss, 200, (n) => heroAt(0, 3.0, { parrying: n >= 60 && n <= 110 }));
  const open = firstOf(log, 'boss_opening_start');
  assert(firstOf(log, 'boss_parried'), 'ice_charge parried');
  assert(Math.abs(open.durationMs - 1400) < 1, 'parry extends the opening to 1400 ms (' + open.durationMs + ')');
}
{
  // 패링 3회 → 그로기(105 ≥ 100), 공격 취소, ×1.5 피해, 종료 후 무적 600 ms, 게이지 0
  const raw = clone(RAW);
  raw.phases[0].attackPool = [{ attackId: 'steam_sweep', weight: 1 }];
  raw.phases[0].pacing.idleMs = [0, 0];
  const boss = createBoss(normalizeBossSpec(raw));
  const log = [];
  let groggyAt = 0;
  for (let n = 1; n <= 700 && !groggyAt; n++) {
    const hero = heroAt(boss.S.x, boss.S.z + 2.4, { parrying: true });
    for (const e of boss.step({ hero })) { log.push({ ...e, n }); if (e.type === 'boss_groggy_start') groggyAt = n; }
  }
  assert(groggyAt, 'three parries reach groggy');
  assert.equal(allOf(log, 'boss_parried').length, 3);
  assert(Math.abs(firstOf(log, 'boss_groggy_start').durationMs - 3500) < 1);
  assert.equal(boss.S.state, 'groggy');
  assert.equal(boss.S.groggy, true);
  const res = boss.applyDamage(100);
  assert.equal(res.dealt, 150, 'groggy damage x1.5');
  const groggyLog = [];
  for (let i = 0; i < 215; i++) for (const e of boss.step({ hero: heroAt(0, 0) })) groggyLog.push(e);
  assert(groggyLog.some(e => e.type === 'boss_groggy_end' && e.interrupted === false));
  assert.equal(boss.S.stagger, 0, 'gaugeAfter 0');
  assert.equal(boss.S.invulnerable, true, 'exit invulnerability right after groggy');
  assert.equal(boss.applyDamage(50).blocked, true);
  for (let i = 0; i < 40; i++) boss.step({ hero: heroAt(0, 0) });
  assert.equal(boss.S.invulnerable, false);
}

// 빈틈 반격: 피해 배율과 그로기 게이지 +10
{
  const boss = createBoss(only('knuckle_slam'));
  run(boss, 70, () => heroAt(0, 3)); // 빈틈 진입 (tick 64 이후)
  assert(boss.S.opening, 'opening active');
  const r = boss.applyDamage(10, { counter: true });
  assert.equal(r.dealt, 13, 'opening damage x1.3');
  assert.equal(boss.S.stagger, 10, 'counterInOpening adds 10');
  const noCounter = createBoss(only('knuckle_slam'));
  run(noCounter, 5, () => heroAt(0, 3));
  assert.equal(noCounter.applyDamage(10, { counter: true }).dealt, 10);
  assert.equal(noCounter.S.stagger, 0, 'no stagger outside the opening');
}

// 게이지 감쇠: 지연 후 감소
{
  const b2 = createBoss(only('knuckle_slam'));
  run(b2, 70, () => heroAt(0, 3));
  b2.applyDamage(5, { counter: true });
  const g0 = b2.S.stagger;
  run(b2, 100, () => heroAt(0, 3)); // decayDelay 2500 ms = 150 ticks 이내
  assert.equal(b2.S.stagger, g0, 'no decay inside the delay');
  run(b2, 150, () => heroAt(0, 3));
  assert(b2.S.stagger < g0, 'decays after delay');
}

// ───────────────────────── 4. 페이즈·우선순위·사망 ─────────────────────────
{
  const boss = createBoss(spec);
  assert.equal(boss.S.state, 'idle');
  const r1 = boss.applyDamage(1800 * 0.41 + 1); // 1800 → 1061 (<60%)
  const phase = r1.events.find(e => e.type === 'boss_phase');
  assert(phase, 'phase change at <60%');
  assert.equal(phase.from, 'p1');
  assert.equal(phase.to, 'p2');
  assert.equal(phase.cutsceneId, 'ironhorse_king_p2_vent');
  assert(Math.abs(phase.invulnerableMs - 1500) < 1);
  assert.equal(boss.S.state, 'phaseEntry');
  assert.equal(boss.applyDamage(500).blocked, true, 'invulnerable during phase entry');
  const log = [];
  for (let i = 0; i < 95; i++) log.push(...boss.step({ hero: heroAt(0, 2.4) }));
  assert.notEqual(boss.S.state, 'phaseEntry');
  assert.equal(boss.S.phaseId, 'p2');
  // 한 번에 25% 아래로 떨어뜨리면 p2 → p3를 순서대로(전환 생략 없음)
  const boss2 = createBoss(spec);
  boss2.applyDamage(1800 * 0.8);
  assert.equal(boss2.S.phaseId, 'p2');
  const seen = [];
  for (let i = 0; i < 200; i++) for (const e of boss2.step({ hero: heroAt(0, 2.4) })) if (e.type === 'boss_phase') seen.push(e.to);
  assert.deepEqual(seen, ['p3'], 'p2 entry then immediately p3');
  assert.equal(boss2.S.phaseId, 'p3');
  // p3: 받는 피해 ×1.1
  for (let i = 0; i < 100; i++) boss2.step({ hero: heroAt(0, 2.4) });
  const openMult = boss2.S.opening?.damageMult ?? 1;
  assert.equal(boss2.applyDamage(100).dealt, Math.round(100 * 1.1 * openMult), 'p3 vulnerability x1.1 (times opening mult if any)');
}
{
  // 우선순위 사망 > 페이즈 전환
  const boss = createBoss(spec);
  boss.applyDamage(1799);
  assert.equal(boss.S.phaseId, 'p2');
  const b = createBoss(spec);
  const r = b.applyDamage(99999);
  const types = r.events.map(e => e.type);
  assert(types.includes('boss_defeated'));
  assert(!types.includes('boss_phase'), 'death wins over phase change on the same hit');
  assert.equal(b.S.state, 'defeated');
  assert.equal(b.applyDamage(10).blocked, true);
  assert.deepEqual(b.step({ hero: heroAt(0, 0) }), [], 'defeated boss emits nothing');
}
{
  // 우선순위 페이즈 전환 > 그로기: 같은 타격으로 전환과 그로기 조건이 겹치면 전환만
  const boss = createBoss(only('knuckle_slam', raw => { raw.stagger.sources.counterInOpening = 200; }));
  run(boss, 70, () => heroAt(0, 3));
  assert(boss.S.opening);
  boss.S.hp = 1800 * 0.6 + 5; // 한 번 맞으면 60% 아래
  const r = boss.applyDamage(20, { counter: true });
  const types = r.events.map(e => e.type);
  assert(types.includes('boss_phase'), 'phase wins');
  assert(!types.includes('boss_groggy_start'), 'groggy suppressed on the same hit');
  assert.notEqual(boss.S.state, 'groggy');
}
{
  // 그로기 중 사망: 그로기 종료(interrupted) 후 사망
  const raw = clone(RAW);
  raw.stagger.sources.counterInOpening = 200;
  raw.phases[0].attackPool = [{ attackId: 'knuckle_slam', weight: 1 }];
  raw.phases[0].pacing.idleMs = [0, 0];
  const boss = createBoss(normalizeBossSpec(raw));
  run(boss, 70, () => heroAt(0, 3));
  boss.applyDamage(1, { counter: true });
  assert.equal(boss.S.state, 'groggy');
  const r = boss.applyDamage(99999);
  const types = r.events.map(e => e.type);
  assert.deepEqual(types.filter(t => t !== 'boss_damaged'), ['boss_groggy_end', 'boss_defeated']);
}

// ───────────────────────── 5. 이동·방향 고정·조건 ─────────────────────────
{
  // ice_charge: lockAtMs(500 ms = 30틱)까지 영웅을 추적하고, 이후에는 방향 고정 → 활성(60틱)에 고정 방향으로 7 m 돌진(easeOut)
  const boss = createBoss(only('ice_charge'));
  assert.equal(spec.attacks.get('ice_charge').lockAtTick, 30);
  const log = [];
  let heroZ = 3.0;
  let heroX = 0;
  for (let n = 1; n <= 20; n++) {
    for (const e of boss.step({ hero: heroAt(heroX, heroZ) })) log.push({ ...e, n });
  }
  const tele = firstOf(log, 'tele');
  assert.equal(tele.shape, 'rect');
  assert.equal(tele.follows, true);
  assert(allOf(log, 'tele_update').length > 0, 'tele_update while tracking');
  for (let n = 21; n <= 31; n++) { heroX = 2.5; for (const e of boss.step({ hero: heroAt(heroX, heroZ) })) log.push({ ...e, n }); } // t=30에서 마지막 추적 후 잠금
  const lockedFacing = boss.S.facing;
  for (let n = 32; n <= 59; n++) { heroX = -3; for (const e of boss.step({ hero: heroAt(heroX, heroZ) })) log.push({ ...e, n }); }
  const startX = boss.S.x;
  const startZ = boss.S.z;
  for (let n = 60; n <= 100; n++) { heroX = -3; for (const e of boss.step({ hero: heroAt(heroX, heroZ) })) log.push({ ...e, n }); }
  assert(allOf(log, 'tele_update').every(e => e.n <= 31), 'no tele_update after the lock');
  assert.equal(boss.S.facing, lockedFacing, 'direction locked at lockAtMs');
  const travelled = Math.hypot(boss.S.x - startX, boss.S.z - startZ);
  assert(Math.abs(travelled - 7) < 0.05, 'dash travelled 7 m (' + travelled + ')');
}
{
  // 아레나 밖으로 나가지 않는다
  const boss = createBoss(only('ice_charge'));
  boss.S.x = 8.0;
  boss.S.z = 0;
  run(boss, 120, () => heroAt(6, 0));
  assert(Math.abs(boss.S.x) <= 9 - 1.5 + 1e-6 && Math.abs(boss.S.z) <= 8 - 1.5 + 1e-6, 'boss stays inside arena');
}
{
  // 조건: ice_charge는 거리 3 m 미만이면 선택되지 않고, shard_burst는 연속되지 않는다
  const raw = clone(RAW);
  raw.phases[0].attackPool = [{ attackId: 'ice_charge', weight: 1, conditions: { distMin: 3 } }];
  raw.phases[0].pacing.idleMs = [0, 0];
  raw.ai = { walkSpeed: 0, preferredDist: 99 };
  const near = createBoss(normalizeBossSpec(raw));
  const log = run(near, 300, () => heroAt(near.S.x, near.S.z + 2));
  assert.equal(allOf(log, 'boss_attack_start').length, 0, 'distMin respected');
  const raw2 = clone(RAW);
  raw2.phases[0].attackPool = [{ attackId: 'shard_burst', weight: 5, conditions: { notAfter: 'shard_burst' } }, { attackId: 'steam_sweep', weight: 1 }];
  raw2.phases[0].pacing.idleMs = [0, 0];
  const b2 = createBoss(normalizeBossSpec(raw2), { seed: 7 });
  const l2 = run(b2, 5000, () => heroAt(b2.S.x, b2.S.z + 8));
  const seq = allOf(l2, 'boss_attack_start').map(e => e.attackId);
  assert(seq.length > 10);
  for (let i = 1; i < seq.length; i++) assert(!(seq[i] === 'shard_burst' && seq[i - 1] === 'shard_burst'), 'notAfter respected at ' + i);
}
{
  // 쿨다운: 같은 공격이 쿨다운 안에 재선택되지 않는다
  const boss = createBoss(only('knuckle_slam'));
  const log = run(boss, 600, () => heroAt(0, 0));
  const starts = allOf(log, 'boss_attack_start').map(e => e.n);
  assert(starts.length >= 2);
  for (let i = 1; i < starts.length; i++) assert(starts[i] - starts[i - 1] >= 156, 'cooldown 2600 ms between starts (' + (starts[i] - starts[i - 1]) + ')');
}

// ───────────────────────── 6. 결정성·무적·시드 ─────────────────────────
{
  function playthrough(seed) {
    const boss = createBoss(spec, { seed });
    const out = [];
    for (let n = 1; n <= 3000; n++) {
      const t = n * DT;
      const hero = heroAt(2 * Math.sin(t * 0.7), 2.4 + Math.cos(t * 0.5), { parrying: n % 97 < 10, invulnerable: n % 211 < 15 });
      for (const e of boss.step({ hero })) out.push(n + ':' + e.type + ':' + (e.attackId ?? ''));
      if (n % 41 === 0) for (const e of boss.applyDamage(30, { counter: true }).events) out.push(n + ':' + e.type);
    }
    return out.join('|');
  }
  assert.equal(playthrough(5), playthrough(5), 'same seed, same inputs => identical log');
  assert.notEqual(playthrough(5), playthrough(6), 'different seed changes choices');
}
{
  const dormant = createBoss(spec, { dormant: true });
  assert.equal(dormant.S.invulnerable, true);
  assert.deepEqual(dormant.step({ hero: heroAt(0, 0) }), []);
  assert.equal(dormant.applyDamage(100).blocked, true);
  dormant.activate({ invulnerableTicks: 36 });
  assert.equal(dormant.S.invulnerable, true);
  for (let i = 0; i < 37; i++) dormant.step({ hero: heroAt(0, 2.4) });
  assert.equal(dormant.S.invulnerable, false);
}

// ───────────────────────── 7. 공정성: 반응 봇은 4패턴을 모두 피할 수 있다 ─────────────────────────
{
  // 예고 최소 시간(시험값 V10 하한): 700 ms
  for (const attack of spec.attacks.values()) {
    assert(attack.telegraph.durationMs >= 700, attack.id + ' telegraph >= 700 ms');
  }
  const HERO_SPEED = 3.5;
  const BOUND_X = 9 - 0.32;
  const BOUND_Z = 8 - 0.32;
  const clampHero = (x, z) => [Math.max(-BOUND_X, Math.min(BOUND_X, x)), Math.max(-BOUND_Z, Math.min(BOUND_Z, z))];
  // 예고 영역(미터)을 보스 사양의 실제 판정 형상으로 평가해, 남은 시간 안에 안전한 방향을 고른다
  function unsafe(e, pos) {
    const hit = spec.attacks.get(e.attackId).hits[0];
    const boss = { x: e.x, z: e.z, facing: e.ang };
    if (hit.shape.type === 'capsule') {
      const end = { x: e.x + Math.cos(e.ang) * 7, z: e.z + Math.sin(e.ang) * 7 };
      return heroOverlaps(hit.shape, hit.offset, { ...boss, x: end.x, z: end.z }, boss, { ...pos, radius: 0.32 + 0.15 });
    }
    return heroOverlaps(hit.shape, hit.offset, boss, null, { ...pos, radius: 0.32 + 0.15 });
  }
  function bestDirection(e, hero, ticksLeft, speed = HERO_SPEED) {
    let best = null;
    for (let k = 0; k < 16; k++) {
      const ang = k * Math.PI / 8;
      let x = hero.x;
      let z = hero.z;
      for (let i = 0; i < ticksLeft; i++) [x, z] = clampHero(x + Math.cos(ang) * speed * DT, z + Math.sin(ang) * speed * DT);
      const ok = !unsafe(e, { x, z });
      const score = (ok ? 1000 : 0) - Math.hypot(x - hero.x, z - hero.z) * 0; // 안전한 도착점이면 충분
      if (ok && (!best || score > best.score)) best = { ang, score };
    }
    return best;
  }
  // 걷기 봇(reaction 틱 후 회피 방향 선택) / 회피 봇(reaction 후 i-frame 대시 8 m/s × 0.24 s, 무적 0.29 s)
  function bot(mode, reaction) {
    const hero = heroAt(0, 2.4);
    let plan = null;
    let dash = null;
    return {
      hero,
      act(events, boss) {
        hero.invulnerable = false;
        for (const e of events) {
          if (e.type === 'tele') plan = { at: boss.tick + reaction, e: { ...e }, end: boss.tick + Math.round(e.durMs / (DT * 1000)) };
          if (e.type === 'tele_update' && plan) plan.e.ang = e.ang;
        }
        if (mode === 'dodge') {
          // 판정 창 길이에 맞춰 무적(17틱)을 정렬: 창이 17틱 이하면 창 중앙, 더 길면(돌진) 시작 8틱 전에 옆으로 피한다
          if (plan && !dash) {
            const hit = spec.attacks.get(plan.e.attackId).hits[0];
            const len = hit.endTick - hit.startTick;
            const lead = len <= 17 ? Math.floor((17 - len) / 2) : 8;
            if (boss.tick >= plan.end - lead) {
              const dir = bestDirection(plan.e, hero, 14, 8) ?? { ang: 0 };
              dash = { ang: dir.ang, left: 14, inv: 17 };
              plan = null;
            }
          }
          if (dash) {
            if (dash.left > 0) { [hero.x, hero.z] = clampHero(hero.x + Math.cos(dash.ang) * 8 * DT, hero.z + Math.sin(dash.ang) * 8 * DT); dash.left -= 1; }
            if (dash.inv > 0) { hero.invulnerable = true; dash.inv -= 1; }
            if (dash.left <= 0 && dash.inv <= 0) dash = null;
          }
          return;
        }
        if (!plan || boss.tick < plan.at || boss.tick >= plan.end) return;
        if (!unsafe(plan.e, hero) && plan.e.shape !== 'rect') return;
        const dir = bestDirection(plan.e, hero, plan.end - boss.tick);
        if (!dir) return;
        [hero.x, hero.z] = clampHero(hero.x + Math.cos(dir.ang) * HERO_SPEED * DT, hero.z + Math.sin(dir.ang) * HERO_SPEED * DT);
      },
    };
  }
  function simulate(attackId, mode, reaction) {
    const boss = createBoss(only(attackId, raw => { raw.phases[0].pacing.idleMs = [300, 300]; }), { seed: 3 });
    const b = bot(mode, reaction);
    let hits = 0;
    let started = 0;
    for (let n = 1; n <= 60 * 40; n++) {
      b.hero.parrying = false;
      const ev = boss.step({ hero: b.hero });
      for (const e of ev) { if (e.type === 'boss_hit_hero') hits += 1; if (e.type === 'boss_attack_start') started += 1; }
      b.act(ev, boss);
    }
    return { hits, started };
  }
  const attackIds = ['knuckle_slam', 'steam_sweep', 'ice_charge', 'shard_burst'];
  const table = [];
  for (const attackId of attackIds) {
    const row = { attackId };
    for (const [mode, reaction] of [['walk', 15], ['walk', 24], ['dodge', 15]]) {
      const r = simulate(attackId, mode, reaction);
      row[mode + reaction] = r.hits + '/' + r.started;
      assert(r.started >= 8, attackId + ' started enough times (' + r.started + ')');
      if (mode === 'dodge') assert.equal(r.hits, 0, attackId + ' avoidable with an i-frame dodge (' + r.hits + ' hits in ' + r.started + ')');
    }
    table.push(row);
  }
  console.log('INFO 회피 봇 피격/공격 수 (walk15=걷기·반응 250 ms, walk24=걷기·반응 400 ms, dodge15=무적 대시)');
  console.table(table);
  // 걷기만으로 피할 수 있어야 하는 기본 패턴(원형 슬램). 나머지는 회피(무적)·패링 전제의 패턴이라 INFO로만 기록
  assert.equal(table.find(r => r.attackId === 'knuckle_slam').walk15.split('/')[0], '0', 'knuckle_slam is walkable at 250 ms reaction');
  // 가만히 서 있는 영웅(HP 100)은 패턴 믹스에서 유한 시간 안에 쓰러진다(보스가 실제로 위협적이다)
  const boss = createBoss(spec, { seed: 11 });
  let hp = 100;
  let deadAt = 0;
  for (let n = 1; n <= 60 * 120 && !deadAt; n++) {
    for (const e of boss.step({ hero: heroAt(0, 2.4) })) if (e.type === 'boss_hit_hero') { hp -= e.damage; if (hp <= 0) deadAt = n; }
  }
  assert(deadAt > 0 && deadAt < 60 * 60, 'a standing hero dies within a minute (' + (deadAt / 60).toFixed(1) + ' s)');
  console.log('INFO standing hero (HP 100) dies at ' + (deadAt / 60).toFixed(1) + ' s');
}

// ───────────────────────── 8. 컷신: 정규화·샘플·스킵 동치 ─────────────────────────
const track = normalizeCutsceneTrack(INTRO);
assert.equal(track.durationTicks, 600);
assert.equal(track.skipAfterTicks, 48);
assert.equal(track.inputLock, 'full');
assert.equal(track.shots.length, 5);
assert(track.shots.every(s => s.method === 'realtime'), 'no video shots: everything is real-time');
{
  const cue = track.cues.find(c => c.lane === 'actors' && c.entry.actor === 'prop:roof_panel');
  assert.equal(cue.tick, 378, '6300 ms -> tick 378');
  // 샘플
  const s0 = sampleCutscene(track, 0);
  assert.deepEqual([s0.camera.from, s0.camera.to, s0.camera.u], ['gameplay_current', 'behind_hero_story', 0]);
  const s29 = sampleCutscene(track, 29);
  assert.deepEqual([s29.camera.from, s29.camera.to], ['gameplay_current', 'behind_hero_story']);
  assert(s29.camera.u > 0.99 && s29.camera.u < 1, 'smooth ease nearly complete just before 500 ms');
  const s30 = sampleCutscene(track, 30);
  assert.deepEqual([s30.camera.from, s30.camera.to, s30.camera.u], ['behind_hero_story', 'behind_hero_story', 1], 'held after 500 ms');
  const sMid = sampleCutscene(track, 15);
  assert(sMid.camera.u > 0 && sMid.camera.u < 1, 'smooth ease in progress');
  const cutBefore = sampleCutscene(track, msToOffsetTicks(7350) - 1);
  assert.equal(cutBefore.camera.from, 'exterior_impact_follow');
  const cutAfter = sampleCutscene(track, msToOffsetTicks(7350));
  assert.equal(cutAfter.camera.from, 'arena_low_start', 'cut switches rig instantly at 7350 ms');
  const endS = sampleCutscene(track, track.durationTicks);
  assert.deepEqual([endS.camera.from, endS.camera.to, endS.camera.u], ['boss_profile_43', 'boss_profile_43', 1]);
  assert.deepEqual(endS.screen, { letterbox: 0, fade: 0, flash: 0 }, 'screen fully restored at the end');
  assert(sampleCutscene(track, 200).screen.letterbox === 1, 'letterbox open mid-scene');
  assert(sampleCutscene(track, 6300 / (DT * 1000)).screen.flash > 0.9, 'flash at impact');
  // 가림 규칙: 교체(teleport)는 전부 완전 암전 동안
  const teleports = track.cues.filter(c => c.lane === 'actors' && c.entry.action === 'teleport');
  assert(teleports.length >= 3);
  for (const c of teleports) assert.equal(sampleCutscene(track, c.tick).screen.fade, 1, 'teleport at full black (tick ' + c.tick + ')');
  let blackTicks = 0;
  for (let t = 0; t < track.durationTicks; t++) if (sampleCutscene(track, t).screen.fade === 1) blackTicks += 1;
  const blackMs = blackTicks * DT * 1000;
  assert(blackMs >= 300 && blackMs <= 600, 'blackout length within BIBLE 0.3–0.6 s (' + blackMs + ' ms)');
}

// 최종 카메라 포즈 = 보스 프로파일 포즈
{
  const profile = track.rigProfiles[sampleCutscene(track, track.durationTicks).camera.to];
  assert.equal(track.endState.camera, 'boss');
  assert.equal(profile.mode, track.endState.camera);
  assert.equal(profile.pitchDeg, MODE_CAMERA_DEFAULTS.boss.pitchDeg, 'cutscene final rig pitch == gameplay boss profile pitch');
  assert.equal(MODE_CAMERA_DEFAULTS.boss.pitchDeg, 43);
  assert.deepEqual(track.endState.heroPos, spec.arena.spawns.hero, 'endState hero == arena hero spawn');
}

function playTrack(skipAtTick = null, extra = 20) {
  const player = createCutscenePlayer(track);
  const log = [...player.start()];
  for (let i = 0; i < track.durationTicks + extra; i++) {
    if (skipAtTick === i) log.push(...player.skip());
    log.push(...player.step());
  }
  return { player, log };
}
{
  const normal = playTrack();
  const ends = normal.log.filter(e => e.type === 'cutscene_end');
  assert.equal(ends.length, 1, 'exactly one endState handoff');
  assert.equal(ends[0].skipped, false);
  const lastCue = normal.log.filter(e => e.type === 'cutscene_cue').pop();
  assert(lastCue.tick <= track.durationTicks);
  assert.equal(normal.log.filter(e => e.type === 'cutscene_start').length, 1);
  // 스킵: skipAfter 이전에는 무시
  const early = createCutscenePlayer(track);
  early.start();
  for (let i = 0; i < 10; i++) early.step();
  assert.deepEqual(early.skip(), [], 'skip ignored before skipAfter');
  assert.equal(early.canSkip, false);
  // 스킵 동치: endState와 finalSample이 정상 종료와 같다
  for (const at of [48, 100, 378, 450, 599]) {
    const skipped = playTrack(at);
    const e = skipped.log.filter(x => x.type === 'cutscene_end');
    assert.equal(e.length, 1, 'one end at skip tick ' + at);
    assert.equal(e[0].skipped, true);
    assert.deepEqual(e[0].endState, ends[0].endState, 'skip endState == normal endState');
    assert.deepEqual(e[0].finalSample, ends[0].finalSample, 'skip finalSample == normal finalSample');
    assert.equal(skipped.player.done, true);
    assert.deepEqual(skipped.player.skip(), [], 'no second handoff');
  }
  // 종료 후 step/skip은 아무것도 내지 않는다
  assert.deepEqual(normal.player.step(), []);
  assert.deepEqual(normal.player.skip(), []);
  // 큐 발사 시점: 실제 틱과 정확히 일치
  const roof = normal.log.find(e => e.type === 'cutscene_cue' && e.actor === 'prop:roof_panel');
  assert.equal(roof.tick, 378);
  // skippable:false
  const locked = normalizeCutsceneTrack({ ...clone(INTRO), skippable: false });
  const lp = createCutscenePlayer(locked);
  lp.start();
  for (let i = 0; i < 100; i++) lp.step();
  assert.deepEqual(lp.skip(), []);
}
{
  // 검증: video/hybrid는 videoRef·fallback 필수, 범위 밖 tMs 거부, endState 필수
  const bad1 = clone(INTRO); bad1.shots[2] = { id: 'v', startMs: 4500, endMs: 6800, method: 'video' };
  assert.throws(() => normalizeCutsceneTrack(bad1), /videoRef/);
  const bad2 = clone(INTRO); bad2.tracks.fx[0].tMs = 99999;
  assert.throws(() => normalizeCutsceneTrack(bad2), /out of range/);
  const bad3 = clone(INTRO); delete bad3.endState;
  assert.throws(() => normalizeCutsceneTrack(bad3), /endState/);
  const bad4 = clone(INTRO); bad4.tracks.camera[0].tMs = 10;
  assert.throws(() => normalizeCutsceneTrack(bad4), /start at 0/);
  // 접근성: 대체 트랙이 있으면 그것을, 없으면 흔들림·플래시 제거
  const reduced = resolveCutsceneTrack(INTRO, { reducedMotion: true });
  assert(!reduced.cues.some(c => c.lane === 'fx' && /shake/.test(c.entry.fxId)), 'shake removed');
  assert(!reduced.cues.some(c => c.lane === 'screen' && c.entry.op === 'flash'), 'flash removed');
  assert.deepEqual(reduced.endState, track.endState, 'reduced motion still hands off the same endState');
  const alt = clone(INTRO); alt.id = 'alt_reduced'; alt.durationMs = 5000; alt.shots = []; alt.tracks = { camera: [{ tMs: 0, rig: 'boss_profile_43' }] };
  alt.reducedMotion = null;
  const viaLibrary = resolveCutsceneTrack(INTRO, { reducedMotion: true, library: { ironhorse_king_intro_reduced: alt } });
  assert.equal(viaLibrary.id, 'alt_reduced');
}

// ───────────────────────── 9. 조우: 컷신 → 전투 인계, 스킵 동치 ─────────────────────────
{
  function playEncounter(skipAt) {
    const enc = createBossEncounter({ boss: RAW, intro: INTRO, seed: 21 });
    const events = [];
    events.push(...enc.start().map(e => ({ ...e, n: 0 })));
    assert.equal(enc.S.phase, 'intro');
    assert.equal(enc.boss.S.state, 'dormant');
    let handoffTick = null;
    for (let n = 1; n <= 1500; n++) {
      const hero = heroAt(0, 2.4);
      const batch = enc.step(hero);
      if (skipAt === n) batch.push(...enc.skipIntro()); // 입력은 그 틱의 갱신이 끝난 뒤 처리
      for (const e of batch) {
        events.push({ ...e, n });
        if (e.type === 'encounter_handoff' && handoffTick === null) handoffTick = n;
      }
    }
    return { enc, events, handoffTick };
  }
  const normal = playEncounter(null);
  assert.equal(normal.handoffTick, 600, 'handoff when the 10 s cutscene ends');
  assert.equal(normal.events.filter(e => e.type === 'encounter_handoff').length, 1);
  assert.deepEqual(normal.events.find(e => e.type === 'encounter_handoff').endState, normalizeCutsceneTrack(INTRO).endState);
  const skipped = playEncounter(100);
  assert.equal(skipped.handoffTick, 100);
  assert.equal(skipped.events.filter(e => e.type === 'encounter_handoff').length, 1);
  // 인계 이후 보스 이벤트열이 상대 틱 기준으로 동일(시드·영웅 입력 동일)
  const rel = (r) => r.events.filter(e => e.type.startsWith('boss_') || e.type === 'tele').map(e => (e.n - r.handoffTick) + ':' + e.type + ':' + (e.attackId ?? '')).slice(0, 25);
  assert(rel(normal).length > 5);
  assert.deepEqual(rel(normal), rel(skipped), 'skip == normal after handoff');
  // 인계 직후 600 ms 무적
  const enc = createBossEncounter({ boss: RAW, intro: INTRO, seed: 21 });
  enc.start();
  for (let n = 1; n <= 600; n++) enc.step(heroAt(0, 2.4));
  assert.equal(enc.S.phase, 'fight');
  assert.equal(enc.boss.S.invulnerable, true);
  assert.equal(enc.hitBoss(50).blocked, true, 'hitBoss ignored during handoff invulnerability');
  for (let n = 0; n < 40; n++) enc.step(heroAt(0, 2.4));
  assert.equal(enc.hitBoss(50).blocked, false);
  // 컷신 중에는 보스를 칠 수 없다
  const enc2 = createBossEncounter({ boss: RAW, intro: INTRO });
  enc2.start();
  assert.equal(enc2.hitBoss(50).blocked, true);
  // 컷신이 없으면 즉시 전투
  const noIntro = createBossEncounter({ boss: RAW });
  assert.equal(noIntro.start().some(e => e.type === 'encounter_handoff'), true);
  assert.equal(noIntro.S.phase, 'fight');
  // 승리: 사망 이벤트가 phase를 victory로 바꾼다
  const win = createBossEncounter({ boss: RAW });
  win.start();
  win.boss.setInvulnerable(0);
  win.step(heroAt(0, 2.4));
  win.hitBoss(99999);
  assert.equal(win.S.phase, 'victory');
  assert(win.step(heroAt(0, 2.4)).some(e => e.type === 'boss_defeated'));
  // 일관성: endState가 어긋나면 생성 시 실패
  const badIntro = clone(INTRO); badIntro.endState.heroPos = { x: 1, z: 1 };
  assert.throws(() => createBossEncounter({ boss: RAW, intro: badIntro }), /hero spawn/);
  const badPhase = clone(INTRO); badPhase.endState.bossPhase = 'p3';
  assert.throws(() => createBossEncounter({ boss: RAW, intro: badPhase }), /first phase/);
}

// 참고(검증 아님): 지금 영웅 타격으로 보스 HP를 깎는 데 필요한 타격 수
{
  await import('../../js/shared/combat-core.js');
  const { rollDamage } = globalThis.COMBAT_CORE;
  const rand = seededRandom(1);
  let sum = 0;
  for (let i = 0; i < 2000; i++) sum += rollDamage({ atk: 14, crit: 12, critDmg: 150 }, 1, { hp: 1800, max: 1800, def: 0 }, true, {}, rand).dmg;
  const avg = sum / 2000;
  console.log('INFO 평균 타격 피해 ' + avg.toFixed(1) + ' → 보스 HP ' + spec.body.hp + ' 소진에 약 ' + Math.ceil(spec.body.hp / avg) + '타 (빈틈 배율 제외)');
}

// R1~R3: 보스 모듈에 보스 ID/이름 하드코딩 없음
for (const file of ['boss-spec.js', 'boss.js', 'cutscene.js', 'boss-encounter.js']) {
  const text = readFileSync(new URL('../js/sim/' + file, import.meta.url), 'utf8');
  assert(!/ironhorse|placeholder_boss|철마왕/.test(text), file + ' must stay data-driven');
}

console.log('Boss spec/state machine, telegraphs, parry/stagger/groggy, phases and priorities, cutscene player (skip equivalence, blackout rule, end pose) and encounter handoff passed.');
