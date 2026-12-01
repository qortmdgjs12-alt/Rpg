// HD-2D v4.4.4 — 충돌 안정화 회귀: 고속 넉백·처치 반동·스폰 검증·막힘 우회·벽 너머 공격 차단·보스 스폰.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';

for (const file of ['data', 'arca-data', 'jobs', 'shared/combat-core', 'arca-combat', 'shared/item-rules', 'inv', 'quest']) {
  const p = new URL('../../js/' + file + '.js', import.meta.url);
  runInThisContext(readFileSync(p, 'utf8'), { filename: p.pathname });
}
const { createSim } = await import('../js/sim.js');
const { createProgression, freshCharacter } = await import('../js/progression.js');
const { MAPS } = await import('../js/maps.js');
let seed = 11; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const run = (sim, sec) => { for (let i = 0; i < sec * 60; i++) sim.advance(1 / 60); };
function make(job = 'hanma', map = MAPS.ruins, at = map.start) {
  const c = freshCharacter(job); c.lv = 12;
  const sim = createSim({ character: c, job });
  sim.attachProgression(createProgression(sim, c, () => {}, () => true));
  sim.setMap(map, ...at);
  return { sim, c };
}
// 긴 벽(가로 400px)과 얇은 벽(4px)을 가진 시험 맵
const wallMap = { id: 'ruins', bounds: [0, 0, 800, 600], respawn: [400, 500], npcs: [], exits: [],
  colliders: [{ x: 200, y: 280, w: 400, h: 16 }, { x: 640, y: 0, w: 4, h: 600 }] };

{ // 1. 처치 반동·대량 넉백이 실제 폐허 벽을 통과하지 않는다 (재현: v4.4.3 에서 프레임당 최대 ~350회)
  for (const job of ['hanma', 'ironblood', 'arca', 'heukyeong']) {
    const { sim } = make(job); const S = sim.S; sim.dev.god(true);
    for (let i = 0; i < 10; i++) sim.spawnMon('wolf', 9, S.map.start[0] + (Math.random() - .5) * 300, S.map.start[1] - 40 - Math.random() * 300);
    let inside = 0;
    for (let f = 0; f < 60 * 12; f++) {
      S.input.jx = Math.cos(f / 50); S.input.jy = Math.sin(f / 70);
      if (f % 7 === 0) sim.press(['A', 'Q', 'W', 'E', 'A', 'D'][f % 6]);
      if (f % 40 === 0) for (const m of S.mons) { const a = Math.random() * 6.28; m.vx += Math.cos(a) * 1500; m.vy += Math.sin(a) * 900; }
      if (f % 90 === 0) for (const m of S.mons) if (Math.random() < .4) m.hp = 1;
      sim.advance(1 / 60);
      for (const m of S.mons) if (sim.blocked(m.x, m.y)) inside++;
      if (sim.blocked(sim.H.x, sim.H.y)) inside++;
    }
    assert.equal(inside, 0, job + ' entities inside colliders');
  }
}
{ // 2. 고속(프레임당 50px) 넉백도 4px 두께의 벽을 넘지 못한다
  const { sim } = make('hanma', wallMap, [100, 500]);
  const m = sim.spawnMon('wolf', 1, 620, 100); m.stun = 10; m.vx = 3000;
  run(sim, .2);
  assert(m.x < 640, 'thin wall crossed: ' + m.x);
  const d = sim.spawnMon('wolf', 1, 620, 150); d.hp = 0; d.dead = .001; d.vx = 3000;
  run(sim, .2);
  assert(d.x < 640, 'dead body crossed thin wall');
}
{ // 3. 스폰 검증: 벽 안 좌표는 가까운 빈 곳으로, 막힌 영역은 생성 거부
  const { sim } = make('hanma', wallMap, [100, 500]);
  const m = sim.spawnMon('wolf', 1, 300, 288);
  assert(m && !sim.blocked(m.x, m.y) && Math.hypot(m.x - 300, m.y - 288) < 40);
  const sealed = { ...wallMap, colliders: [{ x: 0, y: 0, w: 800, h: 600 }] };
  const t = make('hanma', wallMap, [100, 500]); t.sim.S.map = sealed;
  assert.equal(t.sim.spawnMon('wolf', 1, 400, 300), null);
}
{ // 4. 긴 벽 뒤의 늑대는 막힘 감지 후 우회해 접근하고, 벽 너머로 물지 않는다
  const { sim } = make('hanma', wallMap, [400, 330]);
  sim.dev.god(false); sim.H.hp = sim.H.max = 99999;
  const m = sim.spawnMon('wolf', 1, 400, 250); m.aggro = true;
  const hp0 = sim.H.hp; let hitThroughWall = false;
  for (let f = 0; f < 60 * 8; f++) {
    const before = sim.H.hp; sim.advance(1 / 60);
    if (sim.H.hp < before && m.y < 280) hitThroughWall = true;
    if (m.y > 296) break;
  }
  assert(!hitThroughWall, 'bite through wall');
  assert(m.y > 296, 'wolf did not route around the wall: ' + m.x + ',' + m.y);
  assert(sim.H.hp <= hp0);
}
{ // 5. 경로가 없으면 무한 반복하지 않고 추적을 멈춘다
  const box = { ...wallMap, colliders: [{ x: 300, y: 260, w: 200, h: 8 }, { x: 300, y: 340, w: 200, h: 8 }, { x: 300, y: 260, w: 8, h: 88 }, { x: 492, y: 260, w: 8, h: 88 }] };
  const { sim } = make('hanma', box, [400, 300]); sim.dev.god(true);
  const m = sim.spawnMon('wolf', 1, 400, 150); m.aggro = true;
  run(sim, 8);
  assert(!m.aggro || m.y < 255, 'wolf should give up or stay outside');
  assert(!sim.blocked(m.x, m.y));
}
{ // 6. 펜리 소환과 하수인은 충돌 없는 위치, 게이트 닫힘 유지
  const { sim } = make('hanma'); sim.dev.god(true);
  sim.S.mons = [];
  const b = sim.startBoss();
  assert(sim.validPosition && !sim.blocked(b.x, b.y) && sim.S.gateClosed);
  b.hp = b.max * .45; run(sim, 4);
  for (const m of sim.S.mons) assert(!sim.blocked(m.x, m.y), 'summon inside collider');
  assert(sim.S.gateClosed);
}
{ // 7. 마을 걷기만 1.3배, 실내·폐허·스킬 속도는 그대로
  const walk = (map, job = 'hanma') => { const { sim } = make(job, map); sim.S.input.jx = 1; const x = sim.H.x; run(sim, .5); sim.S.input.jx = 0; return sim.H.x - x; };
  const town = walk(MAPS.town), ruins = walk(MAPS.ruins);
  assert(Math.abs(town / ruins - 1.3) < .03, 'town walk ratio ' + town / ruins);
  assert.equal(MAPS.smithy.moveMul, .9); assert.equal(MAPS.ruins.moveMul, undefined);
}
{ // 8. 방문 기록 이관: 확실한 진행만 (현재 맵·처치 퀘스트 진행·펜리 처치), 다른 직업과 공유하지 않는 슬롯 필드
  const { migrateVisited } = await import('../js/travel.js');
  assert.deepEqual(migrateVisited({ map: 'town', quests: {} }), ['town']);
  assert.deepEqual(migrateVisited({ map: 'smithy', quests: { m1: { st: 'active', n: 0 } } }), ['town', 'smithy']);
  assert.deepEqual(migrateVisited({ map: 'town', quests: { m1: { st: 'active', n: 2 } } }), ['town', 'ruins']);
  assert.deepEqual(migrateVisited({ map: 'town', quests: {}, boss: { fenriKills: 1 } }), ['town', 'ruins']);
}
console.log('HD-2D v4.4.4 collision: knockback/death drift, thin wall, spawn validation, detour, no bite through wall, give-up, boss spawn, town speed, visited migration passed');
