import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';

for (const file of ['data', 'arca-data', 'jobs', 'shared/combat-core', 'arca-combat']) {
  const path = new URL('../../js/' + file + '.js', import.meta.url);
  runInThisContext(readFileSync(path, 'utf8'), { filename: path.pathname });
}
const { createSim, BASE_MOVE_SPEED } = await import('../js/sim.js');
const { COMBO, TIMING, ULT_COST, ULT_CUTIN, ULT_REVEAL, visibleAwake } = await import('../js/berserker.js');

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

for (const job of ['hanma', 'ironblood', 'arca', 'heukyeong']) {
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
  sim.S.input.hold = true;
  for (let i = 0; i < COMBO.length; i++) {
    m.x = 128; m.y = 300; m.vx = m.vy = 0;
    const hp = m.hp, n = events(sim, 'fist').length, hits = events(sim, 'num').length;
    if (i !== 1) sim.press('A');
    assert.equal(H.combo, i + 1);
    steps(sim, 1);
    assert.equal(m.hp, hp, 'windup cannot hit');
    if (!i) sim.press('A'); // One buffered press starts the next stage.
    let wave = false;
    for (let j = 0; j < 100 && H.action?.key === 'A' && H.combo === i + 1; j++) {
      steps(sim, 1);
      wave ||= sim.S.waves.some(w => w.physical);
    }
    assert(m.hp < hp);
    assert.deepEqual(events(sim, 'fist').slice(n).map(e => e.hand), [[-1, 1, -1], [-1, 1, -1, 1, -1], [0]][i]);
    if (!i) assert.equal(events(sim, 'num').length - hits, 3);
    if (i === 1) assert(wave, 'max stack adds a shockwave');
    if (i === 2) assert(m.x > 146 && m.squash > .15, 'clap launches and compresses its target');
  }
  steps(sim, 80);
  assert.equal(events(sim, 'fist').length, 9, 'holding one input cannot start another combo');
  sim.press('A');
  assert.equal(H.combo, 1, 'expired combo returns to first stage');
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
  assert.equal(events(sim, 'num').length, 1, 'one blow on a surviving target');
  assert.equal(events(sim, 'berserkImpact').filter(e => e.kind === 'gal').length, 1);
  assert(!hit.crumbled && !hit.squash, 'survivor recovers');
  hit.hp = 1; hit.x = 137; hit.y = 300; hit.vx = hit.vy = 0;
  sim.H.cd.Q = 0; sim.press('Q'); steps(sim, 65);
  assert(hit.crumbled && hit.dead && events(sim, 'collapse').length === 1);
}
{
  const sim = setup();
  const hit = enemy(sim, 135);
  sim.press('W');
  steps(sim, 5);
  assert.equal(hit.hp, hit.max);
  steps(sim, 95);
  const dashes = events(sim, 'berserkDash');
  assert.deepEqual(dashes.map(e => e.stage), [0, 1, 2]);
  assert(dashes[0].x < dashes[1].x && dashes[1].x < dashes[2].x);
  assert(events(sim, 'num').length >= 2 && events(sim, 'num').length <= 3);
}
{
  const sim = setup({}, { colliders: [{ x: 170, y: 270, w: 1, h: 60 }] });
  const hit = enemy(sim, 135), behind = enemy(sim, 190);
  sim.press('W'); steps(sim, 115);
  assert(sim.H.x + 5 <= 170.01 && hit.x + 6 <= 170.01);
  assert.equal(behind.hp, behind.max);
  const wall = events(sim, 'berserkImpact').filter(e => e.kind === 'wall' && e.x === hit.x);
  assert(wall.length <= 1, 'one wall bonus per target');
}
{
  const sim = setup();
  const boss = sim.startBoss({ x: 165, y: 300 });
  boss.hp = boss.max = 10000;
  boss.spd = 0;
  for (const key in boss.ai.cd) boss.ai.cd[key] = 100;
  steps(sim, 120);
  sim.H.stun = 0;
  sim.press('W'); steps(sim, 92);
  assert(boss.hp < boss.max && boss.vx === 0 && boss.vy === 0 && boss.x === 165);
  assert(boss.berserkStunUntil > 0 && boss.stun <= 0);
}
{
  const sim = setup();
  const targets = [enemy(sim, 132), enemy(sim, 100, 332), enemy(sim, 68), enemy(sim, 100, 268)];
  const [m] = targets;
  m.rage = true; m.atk *= 1.25; m.spd *= 1.2;
  sim.press('E'); steps(sim, 7);
  assert(!m.rage && m.hp < m.max && targets.slice(1).every(e => e.hp === e.max));
  steps(sim, 110);
  assert.deepEqual(events(sim, 'fist').map(e => e.dir), ['r', 'd', 'l', 'u'].flatMap(d => [d, d, d]));
  assert.equal(events(sim, 'num').length, 16, 'three per sector and four hits in the final wave');
  assert(m.fear > 0 && m.stun > 0);
}
{
  const sim = setup();
  const { H } = sim;
  const m = enemy(sim, 196);
  H.tg = 100;
  sim.press('R');
  assert.equal(H.tg, 100 - ULT_COST);
  assert(Math.abs(ULT_CUTIN[1] - ULT_CUTIN[0] - .44) < .001);
  steps(sim, 22);
  assert(!H.T && H.x === 100 && m.hp === m.max);
  steps(sim, 18);
  assert(H.x > 100 && m.hp === m.max);
  sim.press('R');
  for (let j = 0; j < 90 && !H.hitDone; j++) steps(sim, 1);
  assert(H.T && H.t < ULT_REVEAL && !visibleAwake(H));
  assert(!events(sim, 'awake').length);
  steps(sim, 80);
  assert(visibleAwake(H) && m.hp < m.max && events(sim, 'awake').length === 1);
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
  const lowResource = setup();
  lowResource.H.tg = 54; lowResource.press('R');
  assert(!lowResource.H.action && lowResource.H.tg === 54);
  const underLevel = setup({ lv: 9 });
  underLevel.dev.tg(); underLevel.press('R');
  assert(!underLevel.H.action);
}
{
  const sim = setup();
  const boss = sim.startBoss({ x: 212, y: 320 });
  boss.hp = boss.max * .65 + 1;
  sim.H.tg = 100;
  sim.press('R');
  steps(sim, 85);
  assert.equal(boss.ai.phase, 2);
  assert(boss.hp === boss.max * .65 && boss.phaseLock && sim.S.gateClosed);
  steps(sim, 150);
  assert(boss.rage && !boss.phaseLock);
  sim.H.x = boss.x - 40; sim.H.y = boss.y; sim.H.cd.E = 0; sim.H.stun = 0;
  sim.press('E'); steps(sim, 102);
  assert(!boss.rage && boss.rageCd > 0 && sim.S.gateClosed, 'only dispellable enrage ends');
  steps(sim, 960);
  assert(boss.rage && !boss.phaseLock && events(sim, 'enrage').length >= 2, 'Fenri can enrage again');
}
{
  const sim = setup();
  const boss = sim.startBoss({ x: 160, y: 320 });
  boss.hp = boss.max * .64;
  steps(sim, 1);
  assert(boss.phaseLock);
  sim.H.inv = 2;
  const hp = boss.hp;
  sim.press('E'); steps(sim, 38);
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
