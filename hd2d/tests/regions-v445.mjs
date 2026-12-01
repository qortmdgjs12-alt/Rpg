// HD-2D v4.4.5 — 신규 사냥터 4곳과 신규 몬스터 9종: 맵 데이터·스폰·충돌·공격(경고→판정)·피격·사망·보상·퀘스트 보존.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';

for (const file of ['data', 'arca-data', 'jobs', 'shared/combat-core', 'arca-combat', 'shared/item-rules', 'inv', 'quest']) {
  const p = new URL('../../js/' + file + '.js', import.meta.url);
  runInThisContext(readFileSync(p, 'utf8'), { filename: p.pathname });
}
const before = JSON.stringify(Object.keys(DATA.mons));
const { createSim } = await import('../js/sim.js');
const { createProgression, freshCharacter } = await import('../js/progression.js');
const { MAPS, REGIONS, TOWN, toL } = await import('../js/maps.js');
const { HD_MONS, NEW_KINDS } = await import('../js/monsters.js');
let seed = 5; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const run = (sim, sec) => { for (let i = 0; i < sec * 60; i++) sim.advance(1 / 60); };
function make(map, lv = 12, job = 'hanma', quests = {}) {
  const c = freshCharacter(job); c.lv = lv; c.quests = quests;
  const sim = createSim({ character: c, job }); const p = createProgression(sim, c, () => {}, () => true);
  sim.attachProgression(p); sim.setMap(map, ...map.start);
  return { sim, c, p };
}
assert.equal(JSON.stringify(Object.keys(DATA.mons)), before, '2D DATA.mons untouched');
assert.equal(NEW_KINDS.length, 9);
assert.equal(new Set(Object.keys(MAPS)).size, Object.keys(MAPS).length);
for (const R of REGIONS) {   // 1. 맵 데이터: 시작·출구·스폰이 충돌 없는 곳, 출구는 마을 남문 안쪽으로
  const { sim } = make(R);
  assert(!sim.blocked(sim.H.x, sim.H.y) && sim.validPosition(sim.H.x, sim.H.y), R.id + ' start');
  assert.equal(sim.S.mons.length, R.spawns.length, R.id + ' spawns');
  for (const m of sim.S.mons) assert(!sim.blocked(m.x, m.y), R.id + ' spawn ' + m.kind);
  assert.deepEqual(new Set(sim.S.mons.map(m => m.kind)), new Set(R.spawns.map(s => s.kind)));
  const e = R.exits[0]; assert.equal(e.to, 'town');
  const [tx, ty] = toL(e.at[0], e.at[1]);
  const t = make(TOWN); assert(t.sim.validPosition(tx, ty), 'town landing free');
  assert(!TOWN.exits.some(x => tx > x.x && tx < x.x + x.w && ty > x.y && ty < x.y + x.h), 'landing outside exit');
  // 남쪽 관문까지 실제로 걸어서 나갈 수 있다 (시작점 → 출구)
  sim.dev.god(true); sim.S.mons = []; sim.S.input.jy = 1; let left = false;
  for (let i = 0; i < 60 * 3 && !left; i++) { sim.advance(1 / 60); left = !!sim.S.exitReq; }
  assert(left, R.id + ' south gate reachable');
}
{ // 2. 마을 남문 출구가 기존 담장 틈과 맞고, 걸어서 닿는다
  const { sim } = make(TOWN); sim.H.x = 0; sim.H.y = toL(0, 10.7)[1]; sim.S.input.jy = 1;
  let req = null; for (let i = 0; i < 120 && !req; i++) { sim.advance(1 / 60); req = sim.S.exitReq; }
  assert.equal(req?.to, 'regions');
}
for (const kind of NEW_KINDS) {   // 3. 종별: 경고 → 판정, 피해, 사망·보상, 벽 침투 없음
  const R = REGIONS.find(r => r.monsters.includes(kind));
  const { sim, c } = make(R);
  sim.S.mons = []; sim.H.hp = sim.H.max = 1e6;
  const m = sim.spawnMon(kind, 8, sim.H.x + 40, sim.H.y - 30); m.aggro = true;
  let warned = false, hurt = false, inside = 0;
  for (let i = 0; i < 60 * 10 && !hurt; i++) {
    sim.advance(1 / 60);
    if (sim.S.ev.some(e => e.type === 'monWind')) warned = true;
    if (sim.H.hp < 1e6) hurt = true;
    sim.S.ev.length = 0;
    for (const o of sim.S.mons) if (sim.blocked(o.x, o.y)) inside++;
    sim.H.inv = 0;
  }
  assert(warned, kind + ' telegraphs'); assert(hurt, kind + ' hits'); assert.equal(inside, 0, kind + ' inside wall');
  assert(HD_MONS[kind].assetKey.startsWith('hd2d.mon.'));
  const exp = c.exp, gold = c.gold;
  m.hp = 1; m.stun = 5; m.tele = 0; m.dash = null; sim.H.x = m.x - 14; sim.H.y = m.y; sim.H.dir = 'r'; sim.press('A'); run(sim, 1.2);
  assert(m.dead > 0 || !sim.S.mons.includes(m), kind + ' dies');
  assert(c.exp > exp && c.gold > gold, kind + ' reward');
}
{ // 4. 원거리 탄은 벽에 막힌다
  const R = REGIONS[1]; const { sim } = make(R);
  sim.S.mons = []; sim.H.hp = sim.H.max = 1e6;
  const [wx, wy] = toL(-7, -5);   // 깊은 물웅덩이 중심
  sim.H.x = wx; sim.H.y = wy + 90;
  sim.S.shots.push({ x: wx, y: wy - 90, vx: 0, vy: 150, t: 0, life: 2, r: 6, dmg: 50, src: null });
  run(sim, 1.5);
  assert.equal(sim.H.hp, 1e6, 'shot crossed water/obstacle');
}
{ // 5. 폐허는 기존 퀘스트 단계별 스폰 유지, 신규 맵은 자체 스폰 (메인 퀘스트 강제 이전 없음)
  const { sim } = make(MAPS.ruins, 1);
  assert(sim.S.mons.every(m => m.kind === 'pup'));
  const w = make(REGIONS[0], 1, 'hanma', { m1: { st: 'active', n: 0 } });
  assert(w.sim.S.mons.some(m => m.kind === 'slime'));
  assert.equal(MAPS.ruins.monsters.includes('pup'), true);
}
console.log('HD-2D v4.4.5 regions: 4 maps (start/spawn/exit/walk out), town south gate, 9 species telegraph→hit/death/reward, shots blocked, ruins quest spawns kept passed');
