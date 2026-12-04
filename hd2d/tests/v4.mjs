import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';

for (const file of ['data', 'arca-data', 'jobs', 'shared/combat-core', 'arca-combat', 'shared/item-rules', 'inv', 'quest']) {
  const p = new URL('../../js/' + file + '.js', import.meta.url);
  runInThisContext(readFileSync(p, 'utf8'), { filename: p.pathname });
}
const { createSim, JOB_IDS, jobInfo, BASE_MOVE_SPEED } = await import('../js/sim.js');
const { createProgression, freshCharacter } = await import('../js/progression.js');
const { MAPS } = await import('../js/maps.js');
const { insideFenriArea } = await import('../js/fenri-geometry.js');
const advance = (sim, n) => { for (let i = 0; i < n; i++) sim.advance(1 / 60); };
function setup(job, lv = 1) {
  const c = freshCharacter(job); c.lv = lv;
  const sim = createSim({ character: c, job });
  const saved = [];
  const p = createProgression(sim, c, () => {}, v => { saved.push(JSON.stringify(v)); return true; });
  sim.attachProgression(p);
  sim.setMap(MAPS.town, ...MAPS.town.start);
  return { c, sim, p, saved };
}
const testMap = { id: 'ruins', bounds: [0, 0, 700, 600], colliders: [], respawn: [100, 300], arena: { x: 165, y: 320, r: 200 }, arenaReady: () => true };
const openField = (sim, map = testMap) => {
  sim.setMap(map, 100, 300); sim.H.dir = 'r';
  sim.dev.god(true);
};
function hunt(sim, kind, lv) {
  const m = sim.spawnMon(kind, lv, sim.H.x + 8, sim.H.y);
  m.hp = 1; m.stun = 100;
  sim.press('A');
  advance(sim, 69);
  assert(m.dead > 0, 'kill through normal combat');
  return m;
}

for (const job of JOB_IDS) {
  const { c, sim, p } = setup(job);
  assert(jobInfo(job).playableHere);
  assert.equal(c.inv[0].base, jobInfo(job).weapon);
  assert.equal(sim.S.lv, 1);
  assert.equal(BASE_MOVE_SPEED, 105);
  assert.equal(p.inv.slotOf(c.inv[0]), 'weapon');
  const atk = sim.STATS.atk;
  p.inv.unequip('weapon'); assert(sim.STATS.atk < atk);
  p.inv.equip(c.inv[0]); assert.equal(sim.STATS.atk, atk);
  openField(sim);
  sim.dev.tg();
  sim.press('W'); sim.press('E'); sim.press('R');
  assert.equal(sim.H.cd.W, 0); assert.equal(sim.H.cd.E, 0); assert.equal(sim.H.T, false);
  const gold = c.gold;
  hunt(sim, 'pup', 1);
  assert(c.exp >= 18 && c.gold > gold && c.mats.iron >= 1);
  sim.H.hp /= 2; sim.usePotion();
  assert.equal(c.mats.potion, 2);
  assert(sim.H.hp > sim.H.max / 2);
}
{
  const { c, sim, p, saved } = setup('hanma');
  const q = p.quest;
  assert(!q.accept('m7') && q.available('m1'));
  q.accept('m1'); openField(sim);
  for (let i = 0; i < 5; i++) hunt(sim, 'pup', 1);
  sim.setMap(MAPS.town, ...MAPS.town.start);
  assert(q.complete('m1'));
  assert.equal(c.inv[1].base, 'wraps');
  q.accept('m2'); q.on('talk', 'smith'); assert(q.complete('m2'));
  q.accept('m3');
  const weapon = p.inv.byUid(c.eq.weapon);
  assert(p.inv.enhance(weapon).ok && weapon.plus === 1);
  assert(q.complete('m3') && c.lv >= 3);
  const gold = c.gold, pots = c.mats.potion;
  assert(p.inv.buy('potion', 30));
  assert.equal(c.gold, gold - 30); assert.equal(c.mats.potion, pots + 1);
  const item = p.makeItem({ base: 'gi', rar: 1, lv: 2 });
  c.inv.push(item); const postGold = c.gold;
  assert(p.inv.sell(item) > 0 && c.gold > postGold && !c.inv.includes(item));
  assert(q.available('m4')); q.accept('m4');
  assert(p.fieldSpawns(MAPS.ruins.spawns).every(m => m.kind === 'wolf' && m.lv === 4));
  openField(sim);
  for (let i = 0; i < 8; i++) hunt(sim, 'wolf', 4);
  assert(q.complete('m4') && c.lv >= 6); assert(q.available('m5')); q.accept('m5');
  assert.equal(p.fieldSpawns(MAPS.ruins.spawns).filter(m => m.rage).length, 2);
  for (let i = 0; i < 2; i++) {
    const raging = sim.spawnMon('wolf', 6, sim.H.x + 21, sim.H.y, { rage: true });
    sim.H.cd.E = 0; sim.press('E'); advance(sim, 100);
    assert(!raging.rage);
    sim.S.mons = [];
  }
  assert(q.complete('m5')); q.accept('m6');
  hunt(sim, 'alpha', 8); assert(q.complete('m6')); q.accept('vigil');
  for (let i = 0; i < 5; i++) hunt(sim, 'shade', 8);
  assert(q.complete('vigil') && c.lv >= 10);
  assert(q.available('m7') && !p.canFightBoss());
  q.accept('m7'); assert(p.canFightBoss());
  openField(sim);
  advance(sim, 1);
  const boss = sim.S.boss;
  assert(boss && sim.S.gateClosed);
  boss.hp = Math.ceil(boss.max * .65) + 1;
  sim.H.stun = 0;
  sim.dev.tg(); sim.press('R'); advance(sim, 115);
  assert.equal(boss.ai.phase, 2);
  assert(sim.H.T && boss.hp > boss.max * .40);
  advance(sim, 150);
  assert(boss.rage && !boss.phaseLock);
  boss.hp = boss.max * .30;
  advance(sim, 250);
  assert.equal(boss.ai.phase, 3);
  assert(!boss.phaseLock);
  boss.hp = 1;
  sim.H.x = boss.x - 35; sim.H.y = boss.y; sim.H.stun = 0;
  sim.press('A'); advance(sim, 90);
  assert(boss.dead && !sim.S.gateClosed && c.boss.fenriKills === 1);
  assert(c.mats.fang >= 2 && c.mats.ess >= 3 && q.state('m7').n === 1);
  assert(c.loot.some(d => d.item.legend) || c.inv.some(it => it.legend));
  sim.H.x = boss.x; sim.H.y = boss.y; p.tick();
  const legend = c.inv.find(it => sim.job.builds.includes(it.legend));
  assert(legend && p.inv.equip(legend) === 'weapon');
  assert(q.complete('m7'));
  const latest = JSON.parse(saved.at(-1));
  assert.equal(latest.eq.weapon, legend.uid);
  assert.equal(latest.job, 'hanma'); assert.equal(latest.quests.m7.st, 'done');
  assert(latest.lv >= 10 && latest.boss.fenriKills === 1);
}

function armorCase(job, build, fn) {
  const { c, sim, p } = setup(job, 12);
  for (const legend of [build, build + '_s']) { const it = p.makeItem({ legend }); c.inv.push(it); assert(p.inv.equip(it)); }
  openField(sim);
  sim.dev.tg();
  return fn(c, sim, p);
}
armorCase('ironblood', 'sword_judgment', (_, sim) => {
  sim.press('Q'); advance(sim, 13);
  assert.equal(sim.S.waves.length, 5);
});
armorCase('arca', 'event_horizon', (_, sim) => {
  sim.press('Q', { x: 155, y: 300 }); advance(sim, 20);
  assert(sim.S.magic.zones.some(z => z.kind === 'blackhole'));
});
armorCase('heukyeong', 'endless_night', (_, sim) => {
  assert.equal(sim.awakenDrain(), 4);
  sim.press('R'); assert(sim.H.T && sim.H.tg === 75);
  assert.equal(sim.liveStats().move, sim.STATS.move + 12);
  sim.press('R'); sim.press('R'); assert(!sim.H.T);
  advance(sim, 124); sim.press('R'); assert(sim.H.T);
});
armorCase('heukyeong', 'phantom_blades', (_, sim) => {
  const m = sim.spawnMon('wolf', 6, 129, 300); m.hp = m.max = 5000; m.stun = 100;
  sim.press('Q'); advance(sim, 75);
  assert.equal(sim.S.ev.filter(x => x.type === 'num').length, 5);
  assert.equal(m.mark, 1);
});
armorCase('heukyeong', 'moon_execution', (_, sim) => {
  const m = sim.spawnMon('wolf', 6, 127, 300); m.hp = m.max = 5000; m.stun = 100;
  m.mark = 3; m.markT = 5;
  sim.press('E'); assert(sim.H.stealth > 0 && sim.H.inv <= 0);
  sim.press('A'); assert.equal(sim.H.stealth, 0);
  advance(sim, 22);
  assert(m.mark < 3);
  assert(sim.S.ev.some(x => x.kind === 'ambush') && sim.S.ev.some(x => x.kind === 'mark'));
});
armorCase('heukyeong', 'shadow_domain', (_, sim) => {
  sim.S.map = { ...sim.S.map, colliders: [{ x: 139, y: 275, w: 2, h: 55 }] };
  sim.press('W'); advance(sim, 20);
  assert(sim.H.x + 5 <= 139 && sim.S.shadowDomain && sim.H.inv <= 0);
  const m = sim.spawnMon('wolf', 6, 126, 316); m.hp = m.max = 5000; m.stun = 100;
  advance(sim, 190);
  assert(m.hp < m.max && sim.S.shadowDomain === null && !m.mark);
});
// Run Fenri from full health through all three phases with each job's actual attacks.
for (const job of JOB_IDS) {
  const { c, sim } = setup(job, 11);
  c.quests.m7 = { st: 'active', n: 0 };
  sim.setMap(testMap, 100, 300);
  const boss = sim.startBoss({ x: 350, y: 320 });
  sim.dev.tg();
  for (let n = 0; n < 18000 && !boss.dead && !sim.H.dead; n++) {
    if (n % 12 === 0) {
      const side = boss.x > 350 ? -1 : 1;
      const offsets = [[side * (boss.bw + 14), 0], [-side * (boss.bw + 14), 0], [0, -40], [0, 40], [side * 135, 0]];
      const imminent = sim.S.teles.filter(w => w.fenri && (w.travel || w.dur - w.t <= .27));
      // Position the test character to react to the locked warning. Skills and
      // health still go through the normal combat path with starter gear.
      const target = offsets.map(([dx, dy]) => ({ x: boss.x + dx, y: boss.y + dy }))
        .find(p => sim.validPosition(p.x, p.y) && imminent.every(w => !insideFenriArea(w, p)));
      if (target) Object.assign(sim.H, target);
      if (sim.H.hp < sim.H.max * .57) sim.usePotion();
      sim.H.dir = Math.abs(sim.H.x - boss.x) > 15 ? (sim.H.x < boss.x ? 'r' : 'l') : (sim.H.y < boss.y ? 'd' : 'u');
      if (!sim.H.T && n % 60 === 0) sim.press('R');
      if (n % 36 === 0) sim.press('Q', { x: boss.x + side * (boss.bw - 2), y: boss.y });
      if (n % 48 === 0 && boss.rage) sim.press('E');
      sim.press('A');
    }
    sim.advance(1 / 60);
  }
  assert(boss.dead && boss.ai.phase === 3 && c.boss.fenriKills === 1 && !sim.S.gateClosed, job);
}
const manifest = JSON.parse(readFileSync(new URL('../../assets/manifest.json', import.meta.url)));
for (const prefix of ['arca', 'shadow']) {
  const found = Object.values(manifest.images).filter(o => o.file?.split('/').at(-1).startsWith(prefix + '_'));
  assert.equal(found.length, 27);
  for (const entry of found) {
    const data = readFileSync(new URL('../../assets/' + entry.file, import.meta.url));
    const size = [data.readUInt32BE(16), data.readUInt32BE(20)];
    if (entry.grid) assert.deepEqual(size, [576, 1248]);
    else if (entry.file.includes('/icons/')) assert.deepEqual(size, [48, 48]);
    else if (entry.file.includes('portrait')) assert.deepEqual(size, [256, 256]);
    else assert.equal(size[0] * 4, size[1] * 3);
  }
}
console.log('HD-2D v4 progression, equipment, bosses and class regression checks passed');
