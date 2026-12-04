import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';

for (const file of ['data', 'arca-data', 'jobs', 'shared/combat-core', 'arca-combat', 'shared/item-rules', 'inv', 'quest']) {
  const path = new URL('../../js/' + file + '.js', import.meta.url);
  runInThisContext(readFileSync(path, 'utf8'), { filename: path.pathname });
}
const { createSim } = await import('../js/sim.js');
const { freshCharacter } = await import('../js/progression.js');
const room = { id: 'ruins', bounds: [0, 0, 800, 600], respawn: [400, 300], exits: [], colliders: [] };
const gate = { x: 0, y: 270, w: 800, h: 1 };
const pillar = { x: 370, y: 230, w: 60, h: 85 };
const tick = sim => sim.advance(1 / 60);
function until(sim, condition, frames = 600) {
  for (let i = 0; i < frames && !condition(); i++) tick(sim);
  assert(condition(), '기대한 전투 상태에 도달하지 못함');
}
function scene(x, y, changes = {}, job = 'ironblood', character) {
  const sim = createSim({ job, character });
  sim.setMap({ ...room, ...changes }, x, y);
  sim.S.settings.fx = 1;
  sim.H.hp = sim.H.max = 100000;
  return sim;
}
function boss(sim, x, y) {
  const m = sim.startBoss({ x, y: y + 20 });
  until(sim, () => m.busy <= 0);
  Object.assign(m.ai.cd, { charge: 99, combo: 99, roar: 99, summon: 99 });
  sim.H.inv = 0;
  return m;
}

{
  const c = freshCharacter('arca');
  c.lv = 12;
  const sim = scene(300, 300, {}, 'arca', c);
  const tome = ITEM_RULES.makeItem(c, sim.job, { legend: 'infinite_tome' });
  c.inv.push(tome);
  for (const key of ['Q', 'W', 'E']) {
    c.eq.weapon = 0;
    sim.setMap(room, 300, 300);
    sim.calcStats();
    sim.H.tg = ARCA_DATA.skills[key].cost * .8;
    assert.equal(sim.hasSkillResource(key), false);
    sim.press(key, { x: 320, y: 300 });
    assert.equal(sim.H.cd[key], 0);
    c.eq.weapon = tome.uid;
    sim.calcStats();
    assert.equal(sim.hasSkillResource(key), true);
    sim.press(key, { x: 320, y: 300 });
    assert(sim.H.cd[key] > 0);
    assert.equal(sim.H.tg, 0);
    sim.H.cd[key] = 0;
  }
}

{
  const sim = scene(400, 370, { colliders: [pillar] });
  const m = boss(sim, 400, 200);
  sim.dev.god(true);
  let detoured = false;
  for (let i = 0; i < 900 && m.y < 330; i++) {
    tick(sim);
    assert(!(m.x + 38 > 370 && m.x - 38 < 430 && m.y > 230 && m.y - 13 < 315), '펜리 발자국이 기둥에 들어감');
    if (Math.abs(m.x - 400) >= 68) detoured = true;
  }
  assert(detoured && m.y >= 330, '펜리가 발자국 크기에 맞게 기둥을 우회');
}
{
  const sim = scene(500, 340, { colliders: [{ x: 300, y: 194, w: .5, h: 1 }] });
  const m = boss(sim, 250, 200);
  m.stun = 8; m.vx = 4000;
  for (let i = 0; i < 6; i++) tick(sim);
  assert(m.x + 38 <= 300, '중심이 빗나가는 얇은 장애물도 펜리 발자국이 막음');
}

for (const kind of ['charge', 'combo']) {
  const sim = scene(kind === 'charge' ? 650 : 500, 260);
  const m = boss(sim, 400, 260);
  m.ai.cd[kind] = 0;
  until(sim, () => sim.S.teles.some(t => t.owner === m));
  const old = sim.S.teles.find(t => t.owner === m);
  m.hp = m.max * .64;
  tick(sim);
  assert(m.phaseLock && sim.S.teles.some(t => t.owner === m && t.r === 86));
  assert(!sim.S.teles.includes(old));
  for (let i = 0; i < 66; i++) {
    tick(sim);
    assert(!m.charge && m.anim !== 'bite');
  }
  until(sim, () => !m.phaseLock);
  assert(m.rage && m.ai.phase === 2 && sim.S.gateClosed);
}

for (const kind of ['charge', 'combo']) {
  const sim = scene(kind === 'charge' ? 630 : 512, 257, { gate });
  const m = boss(sim, 420, 256);
  sim.S.gateClosed = false;
  m.ai.cd[kind] = 0;
  until(sim, () => sim.S.teles.some(t => t.owner === m));
  const warning = sim.S.teles.find(t => t.owner === m);
  if (kind === 'charge') {
    sim.H.x = warning.x + 100; sim.H.y = 280;
  } else {
    sim.H.x = warning.x; sim.H.y = 276;
  }
  sim.S.gateClosed = true;
  for (let i = 0; i < 82; i++) tick(sim);
  assert.equal(sim.H.hp, 100000, '펜리 ' + kind + ' 닫힌 관문 너머 피해 차단');
}
for (const [pattern, impact, targetX] of [['charge', 'charge', 560], ['combo', 'bite', 500], ['roar', 'roar', 450]]) {
  const sim = scene(650, 260);
  const m = boss(sim, 400, 260);
  sim.H.x = targetX;
  m.ai.cd[pattern] = 0;
  until(sim, () => sim.S.teles.some(t => t.owner === m));
  until(sim, () => sim.S.lastBossHit?.kind === impact);
  assert(sim.H.hp < 100000, '펜리의 실제 ' + impact + ' 타격');
  assert.equal(sim.S.lastBossHit.anim, impact, '피해 시점이 타격 모션과 일치');
}

for (const wall of [{ x: 400, y: 0, w: .2, h: 600 }, { x: 400, y: 300, rx: .2, ry: 50 }, null]) {
  const sim = scene(415, 300, { colliders: wall ? [wall] : [] });
  sim.S.shots.push({ x: 390, y: 300, vx: 2400, vy: 0, t: 0, life: 1, r: 6, dmg: 50 });
  tick(sim);
  assert.equal(sim.H.hp < 100000, !wall, '연속 투사체 검사와 얇은 벽 차단');
  assert.equal(sim.S.shots.length, 0);
}

function warningScene(kind, x, y, changes) {
  const sim = scene(x, y, changes);
  const m = sim.spawnMon(kind, 8, 400, 300);
  m.aggro = true; m.biteCd = 0;
  until(sim, () => !!m.warning);
  return { sim, m, w: m.warning };
}
for (const [offset, hit] of [[11.9, true], [12.1, false]]) {
  const { sim, w, m } = warningScene('skeleton', 432, 300);
  assert.deepEqual([w.shape, w.len, w.w], ['rect', 50, 24]);
  sim.H.x = w.x + 49.9; sim.H.y = w.y + offset;
  until(sim, () => !sim.S.teles.includes(w));
  assert.equal(sim.H.hp < 100000, hit);
  assert.equal(m.warning, null);
}
{
  const { sim, w, m } = warningScene('slime', 438, 300);
  until(sim, () => !!m.dash);
  sim.S.map.colliders = [{ x: 420, y: 280, w: 2, h: 40 }];
  sim.H.x = w.x - 24.1;
  until(sim, () => !m.dash);
  assert.equal(sim.H.hp, 100000, '슬라임은 예고 밖에서 조기 착지 피해를 주지 않음');
}
{
  const { sim, w, m } = warningScene('slime', 438, 325);
  sim.H.x = w.x; sim.H.y = w.y;
  until(sim, () => !!m.dash);
  until(sim, () => !m.dash);
  assert(Math.hypot(m.x - w.x, m.y - w.y) < .01 && sim.H.hp < 100000, '도약의 예고·착지·타격 중심이 일치');
}
{
  const { sim, w, m } = warningScene('boar', 490, 300);
  sim.S.map.colliders = [{ x: 420, y: 280, w: .2, h: 40 }];
  sim.H.x = 424;
  until(sim, () => !sim.S.teles.includes(w));
  until(sim, () => !m.dash);
  assert.equal(sim.H.hp, 100000, '일반 돌진이 벽 너머 플레이어를 타격하지 않음');
}
{
  const { sim, w, m } = warningScene('skeleton', 432, 300);
  sim.H.x = m.x - 10; sim.H.dir = 'r';
  sim.press('A');
  until(sim, () => m.hitT > 0 || m.dead);
  assert(!sim.S.teles.includes(w), '공격이 끊기면 남은 경고도 취소');
}
console.log('HD-2D v4.4.7 combat: equipped spell costs, Fenri footprint/detour/phase, wall impacts, warning bounds and interruption passed');
