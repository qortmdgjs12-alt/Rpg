import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';

for (const file of ['data', 'arca-data', 'jobs', 'shared/combat-core', 'arca-combat']) {
  const path = new URL('../../js/' + file + '.js', import.meta.url);
  runInThisContext(readFileSync(path, 'utf8'), { filename: path.pathname });
}
const { createSim, DT } = await import('../js/sim.js');
const { insideFenriArea } = await import('../js/fenri-geometry.js');
const map = { id: 'ruins', bounds: [0, 0, 920, 720], colliders: [], respawn: [150, 300], arena: { x: 430, y: 320 } };
const events = (sim, type) => sim.S.ev.filter(e => e.type === type);
const disabled = m => { for (const id in m.ai.cd) m.ai.cd[id] = Infinity; };
function until(sim, condition, maximum = 600) {
  for (let i = 0; i < maximum && !condition(); i++) sim.advance(DT);
  assert(condition(), '펜리 상태 도달 시간 초과');
}
function at(sim, x, y) {
  Object.assign(sim.H, { x, y, vx: 0, vy: 0, stun: 0, inv: 0 });
}
function scene(job = 'hanma', phase = 1) {
  const sim = createSim({ job });
  sim.setMap({ ...map }, ...map.respawn);
  sim.S.settings.fx = 1;
  const m = sim.startBoss();
  m.spd = 0;
  disabled(m);
  until(sim, () => !m.ai.action);
  for (const p of [.65, .30].slice(0, phase - 1)) {
    m.hp = m.max * p;
    until(sim, () => m.phaseLock);
    disabled(m);
    until(sim, () => !m.phaseLock);
  }
  for (const w of m.ai.adds) w.stun = 120;
  assert.equal(m.ai.phase, phase);
  sim.S.ev.length = 0;
  return { sim, m };
}
function start(sim, m, id, dx, dy = 0) {
  at(sim, m.x + dx, m.y + dy);
  m.ai.cd[id] = 0;
  until(sim, () => m.ai.action?.id === id);
  return m.ai.action;
}

for (const [x, y, hit] of [[108, 0, true], [91, 65, true], [91, 68, false], [34, -32, false]]) {
  const { sim, m } = scene('hanma', 2);
  const a = start(sim, m, 'frost', 128);
  const w = a.warnings[0];
  assert.equal(w.shape, 'cone');
  at(sim, w.x + x, w.y + y);
  assert.equal(insideFenriArea(w, sim.H), hit);
  until(sim, () => w.fired);
  assert.equal(events(sim, 'heroHurt').length, Number(hit));
  if (hit) assert.equal(Math.floor(sim.S.lastBossHit.at * 10), 3, '냉기는 입을 여는 4번째 프레임에 타격');
}

{
  const { sim, m } = scene('hanma', 2);
  const a = start(sim, m, 'spikes', 158), warnings = a.warnings.slice();
  assert.equal(warnings.length, 5);
  assert(warnings.every((w, i) => !i || w.x - warnings[i - 1].x === 24));
  for (const [i, w] of warnings.entries()) {
    at(sim, w.x, w.y);
    until(sim, () => w.fired);
    assert.equal(events(sim, 'fenriImpact').length, i + 1);
    assert.equal(events(sim, 'heroHurt').length, i + 1);
  }
  assert(m.ai.exposed && a.stage === 'recovery');
}
{
  const { sim, m } = scene('hanma', 2);
  const a = start(sim, m, 'spikes', 158);
  const [first, second] = a.warnings;
  at(sim, first.x + 12, first.y);
  assert(insideFenriArea(first, sim.H) && insideFenriArea(second, sim.H));
  until(sim, () => second.fired);
  assert.equal(events(sim, 'heroHurt').length, 1, '인접 가시의 동시 범위에서 피격 무적을 적용한다');
  assert(sim.H.stun <= 0);
}
{
  const { sim, m } = scene('hanma', 2);
  const a = start(sim, m, 'spikes', 158), warnings = a.warnings.slice();
  until(sim, () => warnings[0].fired);
  m.stun = 1;
  until(sim, () => !m.ai.action);
  assert(warnings.every(w => !sim.S.teles.includes(w)));
  assert.equal(events(sim, 'fenriImpact').length, 1);
  assert.equal(events(sim, 'fenriCancel').length, 1);
  assert(!m.charge);
}
{
  const { sim, m } = scene('hanma', 2);
  const a = start(sim, m, 'rush', 156);
  const first = a.warnings[0];
  at(sim, first.x + 125, first.y + first.w / 2 + 1);
  until(sim, () => a.index === 1);
  assert.equal(events(sim, 'heroHurt').length, 0);
  assert(!m.ai.exposed);
  until(sim, () => a.index === 1 && a.stage === 'windup');
  assert.notEqual(a.warnings[0], first);
  until(sim, () => a.stage === 'recovery');
  const began = sim.S.tGame;
  assert(m.ai.exposed);
  until(sim, () => !m.ai.action);
  assert(sim.S.tGame - began >= 1.85);
}
{
  const { sim, m } = scene();
  const a = start(sim, m, 'charge', 160);
  const w = a.warnings[0];
  until(sim, () => a.stage === 'travel');
  const [plant] = events(sim, 'fenriPlant'), [launch] = events(sim, 'fenriLaunch');
  assert(launch.at - plant.at >= .12 && launch.at - plant.at <= .16);
  at(sim, w.x + 80, w.y);
  sim.S.input.jx = -1;
  sim.press('D');
  until(sim, () => events(sim, 'fenriEvade').length === 1);
  assert.equal(events(sim, 'heroHurt').length, 0);
  assert(a.avoided);
  until(sim, () => a.stage === 'recovery');
  const began = sim.S.tGame;
  until(sim, () => !m.ai.action);
  assert(sim.S.tGame - began >= 1.71);
}
{
  const { sim, m } = scene('hanma', 3);
  const a = start(sim, m, 'onslaught', 180);
  assert.equal(a.step.kind, 'charge');
  until(sim, () => a.index === 1 && a.stage === 'windup');
  assert.equal(a.step.kind, 'frost');
  at(sim, 700, 420);
  until(sim, () => a.index === 2 && a.stage === 'windup');
  const landing = a.warnings[0];
  assert.equal(landing.kind, 'leap');
  at(sim, landing.x, landing.y);
  until(sim, () => m.leapHeight > 10);
  assert.equal(events(sim, 'fenriImpact').filter(e => e.area.kind === 'leap').length, 0);
  until(sim, () => a.stage === 'recovery');
  assert(m.ai.exposed && m.leapHeight === 0);
  assert.equal(sim.S.lastBossHit.kind, 'leap');
  assert.equal(Math.floor(sim.S.lastBossHit.at * 14), 3);
  assert(Math.hypot(m.x - landing.x, m.y - landing.y) < 1);
}

for (const [job, pattern] of [['hanma', 'frost'], ['arca', 'frost'], ['ironblood', 'frost']]) {
  const { sim, m } = scene(job, 2);
  assert(m.rage && m.ai.adds.length === 2);
  const a = start(sim, m, pattern, 100);
  const w = a.warnings[0];
  sim.dev.tg();
  sim.H.dir = 'l';
  if (job === 'ironblood') until(sim, () => w.dur - w.t < .18);
  sim.press('E');
  until(sim, () => !m.rage);
  assert(m.ai.exposed && m.stun > 1.5 && m.rageCd > 14);
  assert(!m.ai.action && !sim.S.teles.includes(w));
  assert.equal(events(sim, 'dispel').length, 1);
  if (job === 'ironblood') assert.equal(events(sim, 'heroHurt').length, 0);
}
{
  const { sim, m } = scene('hanma', 3);
  const a = start(sim, m, 'leap', 172), landing = a.warnings[0];
  at(sim, landing.x, landing.y);
  sim.H.hp = 1;
  until(sim, () => sim.H.dead);
  assert(!sim.S.gateClosed && !m.ai.action && !m.ai.exposed);
  assert(!sim.S.teles.some(w => w.owner === m || w.owner.retired));
  assert(m.ai.ended && !m.rage && events(sim, 'fenriCancel').length === 1);
  assert.equal(m.ai.adds.length, 0);
  sim.revive();
  sim.dev.boss();
  const retry = sim.S.boss;
  assert(retry !== m && retry.hp === retry.max && retry.ai.phase === 1 && !retry.rage);
  assert(sim.S.gateClosed && sim.S.teles.length === 1 && sim.S.teles[0].owner === retry);
  sim.setMap({ ...map, arena: null }, ...map.respawn);
  assert(!sim.S.boss && !sim.S.gateClosed && sim.S.teles.length === 0);
}

console.log('Fenri: cone bounds, sequential ice, interruption, charge and combo recovery, dodge, class dispels, death and retry passed');
