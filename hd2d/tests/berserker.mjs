import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';

for (const file of ['data', 'arca-data', 'jobs', 'shared/combat-core', 'arca-combat']) {
  const path = new URL('../../js/' + file + '.js', import.meta.url);
  runInThisContext(readFileSync(path, 'utf8'), { filename: path.pathname });
}
const { createSim, BASE_MOVE_SPEED } = await import('../js/sim.js');
const { COMBO, TIMING, ULT_COST } = await import('../js/berserker.js');

const map = { id: 'test', bounds: [0, 0, 800, 600], colliders: [], respawn: [100, 300], arena: { x: 240, y: 320 } };
const steps = (sim, n) => { for (let i = 0; i < n; i++) sim.advance(1 / 60); };
const setup = (opts, overrides) => {
  const sim = createSim(opts);
  sim.setMap({ ...map, ...overrides }, 100, 300);
  sim.H.dir = 'r';
  sim.dev.god(true);
  return sim;
};
const enemy = (sim, x, y = 300) => {
  const m = sim.spawnMon('wolf', 10, x, y);
  m.hp = m.max = 10000;
  m.stun = 100;
  return m;
};
const events = (sim, kind) => sim.S.ev.filter(e => e.type === kind);
const near = (a, b) => Math.abs(a - b) < 1e-6;

for (const job of ['hanma', 'ironblood', 'arca']) {
  const sim = setup({ job });
  sim.S.input.keys.d = true;
  steps(sim, 60);
  assert(near(sim.H.x - 100, BASE_MOVE_SPEED * (1 + sim.STATS.move / 100)), job);
}
{
  const sim = setup({}, { colliders: [{ x: 122, y: 280, w: 1, h: 45 }] });
  sim.S.input.keys.d = true;
  steps(sim, 60);
  assert(sim.H.x + 5 <= 122.01, 'walking cannot tunnel through a thin wall');
}
{
  const sim = setup();
  const { H } = sim;
  const m = enemy(sim, 128);
  H.stack = 5; H.stackT = 4;
  for (let i = 0; i < COMBO.length; i++) {
    m.x = 128; m.y = 300; m.vx = m.vy = 0;
    const hp = m.hp;
    sim.press('A');
    assert.equal(H.combo, i + 1);
    steps(sim, Math.ceil(COMBO[i].hit * 60) - 1);
    assert.equal(m.hp, hp, 'windup cannot hit');
    steps(sim, 1);
    assert(m.hp < hp);
    if (i === 1) assert(sim.S.waves.some(w => w.physical), 'max stack adds a shockwave');
    if (i === 2) assert(m.vx > 100, 'third strike launches');
    steps(sim, 40);
  }
}
{
  const sim = setup();
  const hit = enemy(sim, 154), miss = enemy(sim, 155, 375);
  sim.press('Q');
  steps(sim, 12);
  assert.equal(hit.hp, hit.max);
  steps(sim, 100);
  assert(hit.hp < hit.max && miss.hp === miss.max);
  assert.deepEqual(events(sim, 'colBurst').map(e => e.i), [0, 1, 2, 3, 4]);
  assert(events(sim, 'colBurst').every(e => e.T === false));
}
{
  const sim = setup({}, { colliders: [{ x: 170, y: 270, w: 2, h: 60 }] });
  const hit = enemy(sim, 135);
  sim.press('W');
  steps(sim, 7);
  assert.equal(hit.hp, hit.max);
  steps(sim, 80);
  assert.equal(events(sim, 'num').filter(e => e.tier >= 0).length, 2, 'one ram and one wall impact');
  assert(sim.H.x + 5 <= 170.01 && hit.x + 6 <= 170.01);
}
{
  const sim = setup();
  const m = enemy(sim, 145);
  m.rage = true; m.atk *= 1.25; m.spd *= 1.2;
  sim.press('E');
  steps(sim, Math.ceil(TIMING.E[0] * 60) - 1);
  assert(m.rage && m.hp === m.max);
  steps(sim, 2);
  assert(!m.rage && m.press > 0 && m.fear > 0 && m.stun > 0);
}
{
  const sim = setup();
  const { H } = sim;
  const m = enemy(sim, 196);
  H.tg = 100;
  sim.press('R');
  assert.equal(H.tg, 100 - ULT_COST);
  steps(sim, 22);
  assert(!H.T && H.x > 100 && m.hp === m.max);
  sim.press('R');
  steps(sim, 100);
  assert(H.T && m.hp < m.max);
  assert.equal(events(sim, 'berserkImpact').filter(e => e.kind === 'meteor').length, 1);
  sim.press('R');
  assert(!H.T);
  sim.dev.tg();
  sim.press('R');
  assert(!H.action, 'cannot cast after toggling awakening off');
  sim.setJob('arca');
  sim.setJob('hanma');
  sim.dev.tg();
  sim.press('R');
  assert(!sim.H.action, 'cannot reset cooldown by switching class');
  const underLevel = setup({ lv: 9 });
  underLevel.dev.tg(); underLevel.press('R');
  assert(!underLevel.H.action);
}
{
  const sim = setup();
  const boss = sim.startBoss({ x: 212, y: 320 });
  boss.hp = boss.max * .5 + 1;
  sim.H.tg = 100;
  sim.press('R');
  steps(sim, 120);
  assert.equal(boss.ai.phase, 2);
  assert(boss.hp > boss.max * .45 && boss.phaseLock && sim.S.gateClosed);
  steps(sim, 150);
  assert(boss.rage && !boss.phaseLock);
  sim.H.x = boss.x - 40; sim.H.y = boss.y; sim.H.cd.E = 0; sim.H.stun = 0;
  sim.press('E'); steps(sim, 40);
  assert(!boss.rage && boss.rageCd > 0 && sim.S.gateClosed, 'only dispellable enrage ends');
}
{
  const sim = setup();
  const boss = sim.startBoss({ x: 160, y: 320 });
  boss.hp = boss.max * .49;
  steps(sim, 1);
  assert(boss.phaseLock);
  sim.H.inv = 2;
  const hp = boss.hp;
  sim.press('E'); steps(sim, 34);
  assert(boss.phaseLock && boss.hp === hp && !events(sim, 'dispel').length);
}
for (const hanmaBuild of ['eternal', 'thousand', 'cleave', 'moment']) {
  const sim = setup({ hanmaBuild });
  const { H } = sim;
  const m = enemy(sim, 128);
  H.T = true;
  if (hanmaBuild === 'eternal') {
    assert.equal(sim.awakenDrain(), 1.5);
    H.tg = 45; sim.press('A'); steps(sim, 65);
    assert(H.tg > 45, 'eternal restores resource on basic hit');
  } else {
    if (hanmaBuild === 'moment') m.hp = m.max * .34;
    sim.press('Q'); steps(sim, 180);
    if (hanmaBuild === 'thousand') assert.equal(events(sim, 'num').length, 8);
    if (hanmaBuild === 'cleave') assert.equal(events(sim, 'colBurst').length, 10);
    if (hanmaBuild === 'moment') assert.equal(events(sim, 'num').length, 3);
  }
}
for (const job of ['ironblood', 'arca']) {
  const sim = setup({ job });
  enemy(sim, 130);
  sim.press('Q'); steps(sim, 30);
  assert(job === 'ironblood' ? events(sim, 'blade').length : sim.S.magic.zones.length, job);
  sim.dev.tg(); sim.press('R'); steps(sim, 30);
  assert(sim.H.T && !events(sim, 'ultCooldown').length, job);
}
console.log('HD-2D regression checks passed');
