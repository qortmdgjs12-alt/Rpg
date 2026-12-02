import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { runInThisContext } from 'node:vm';
import { createMoonshadeData, loadMoonshadeData } from '../js/moonshade-forest/data.js';
import { createMoonshadeTerrain } from '../js/moonshade-forest/terrain.js';
import { createMoonshadeEncounters, createMoonshadeInteractions } from '../js/moonshade-forest/gameplay.js';
import { createMoonshadeMap } from '../js/moonshade-forest/map-runtime.js';
import { MOONWOOD, toL, toW } from '../js/maps.js';
import { FOREST_NPCS, FOREST_QUESTS, FOREST_TARGETS } from '../js/moonshade-forest/content.js';

const threeURL = new URL('../vendor/three/three.module.min.js', import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    return next(specifier === 'three' ? threeURL : specifier, context);
  },
});
const THREE = await import('three');
const { WorldCache } = await import('../js/world-cache.js');
const { mountMoonshadeScenery } = await import('../js/moonshade-forest/scenery.js');

const assets = new URL('../../assets/hd2d/moonshade-forest/', import.meta.url);
const read = url => JSON.parse(readFileSync(url, 'utf8'));
const layout = read(new URL('layout.json', assets));
const heightfield = read(new URL('heightfield.json', assets));
const data = createMoonshadeData(layout, heightfield);
const terrain = createMoonshadeTerrain(data);
const extra = read(new URL('layout-creek-v2-extra.json', assets));
const close = (actual, expected, tolerance = 0.002) => assert.ok(Math.abs(actual - expected) <= tolerance,
  `${actual} should be within ${tolerance} of ${expected}`);
const at = (x, z) => terrain.inspect(x, z).position;
const walk = (from, to) => terrain.move(from, to[0] - from[0], to[2] - from[2], { slide: false });

test('loads the published data with an abort signal and rejects mismatched or disconnected data', async () => {
  const signal = new AbortController().signal;
  const requests = [];
  const loaded = await loadMoonshadeData({ signal, fetch: async (url, options) => {
    assert.equal(options.signal, signal);
    requests.push(url.href);
    return { ok: true, json: () => read(url) };
  } });
  assert.deepEqual(requests, ['layout.json', 'heightfield.json'].map(name => new URL(name, assets).href));
  assert.deepEqual(loaded.waypoint('town-link'), data.waypoint('town-link'));
  await assert.rejects(loadMoonshadeData({ fetch: async () => ({ ok: false, status: 404 }) }), /HTTP 404/);
  assert.throws(() => createMoonshadeData(layout, { ...heightfield, origin: [0, 0] }), /heightfield coverage/);
  assert.throws(() => createMoonshadeData({ ...layout, routes: layout.routes.slice(1) }, heightfield), /disconnected route/);
});

test('connects all 7 districts and walks all 16 routes in both directions with real props', () => {
  assert.equal(layout.zones.length, 7);
  assert.equal(layout.routes.length, 16);
  for (const zone of layout.zones) assert.equal(data.zoneAt(zone.focus[0], zone.focus[2]).id, zone.id);
  for (const { from, to, centerline } of layout.routes) {
    assert.equal(data.neighbors(from).find(leg => leg.to === to).length > 0, true);
    for (const [start, finish] of [[from, to], [to, from]]) {
      const plan = terrain.planRoute(start, finish);
      assert.ok(plan, start + ' → ' + finish);
      assert.equal(plan.legs.length, 1);
      let pos = plan.points[0];
      for (const next of plan.points.slice(1)) {
        const moved = walk(pos, next);
        assert.equal(moved.blocked, null, start + ' → ' + finish);
        pos = moved.position;
      }
      close(pos[0], data.waypoint(finish)[0]);
      close(pos[2], data.waypoint(finish)[2]);
      if (from === 'cliff-foot' && to === 'cave-mouth') assert.ok(plan.points.length > centerline.length);
    }
  }
  for (const id of Object.keys(layout.waypoints)) assert.ok(terrain.planRoute('town-link', id), id);
  assert.equal(terrain.planRoute('missing', 'town-link'), null);
});

test('follows sampled grades, both stairs and bridge decks and blocks creek entry, rails and steep terrain', () => {
  const [x0, z0] = heightfield.origin;
  close(terrain.heightAt(x0 + 1.5, z0 + 1), heightfield.samples[2][3]);
  close(terrain.heightAt(x0 + 1.75, z0 + 1),
    (heightfield.samples[2][3] + heightfield.samples[2][4]) / 2);
  assert.equal(terrain.heightAt(x0 - 1, z0), null);
  for (const { lower, upper } of layout.stairs) {
    const x = (lower[0] + upper[0]) / 2, z = (lower[2] + upper[2]) / 2;
    const middle = terrain.inspect(x, z);
    assert.equal(middle.surface, 'stairs');
    close(middle.position[1], (lower[1] + upper[1]) / 2);
    for (const [start, finish] of [[lower, upper], [upper, lower]]) {
      const moved = walk(start, finish);
      assert.equal(moved.blocked, null);
      close(moved.position[1], finish[1], 0.01);
    }
  }
  for (const bridge of layout.bridges) {
    const [a, middle, b] = bridge.deck;
    const deck = terrain.inspect(middle[0], middle[2]);
    assert.equal(deck.surface, 'bridge');
    close(deck.position[1], middle[1]);
    assert.ok(deck.position[1] > terrain.heightAt(middle[0], middle[2]));
    assert.equal(walk(a, b).blocked, null);
    assert.equal(walk(b, a).blocked, null);
  }
  assert.equal(terrain.move(at(-8, 10), 0, -6).blocked, 'water');
  assert.equal(terrain.move(at(-11.8, 7.23), 4, 0).blocked, 'bridge-rail');
  assert.equal(terrain.move(at(10, -12), 0, -2).blocked, 'grade');
  assert.equal(terrain.move(at(-12, 23), 0, 8).blocked, 'boundary');
});

test('applies rotated prop footprints, sweeps long movement and leaves the upper shelf and cave approach open', () => {
  assert.equal(terrain.inspect(-20.98, 14.86).asset, 'oak_canopy');
  assert.equal(terrain.inspect(8.428, 3.5121).asset, 'mossy_boulders');
  assert.equal(terrain.inspect(9.75, -13.9).asset, 'cliff_strata');
  assert.ok(at(24, -16.9), 'a cliff module below the shelf does not block the shelf');
  assert.ok(at(18.96, 15.73), 'the open cave entrance is outside the side colliders');
  const crossed = terrain.move(at(-14, 15), -11, 0);
  assert.equal(crossed.blocked, 'prop');
  assert.ok(crossed.position[0] > -19);

  const position = at(-12, 21);
  const placed = { asset: 'fallen_log', position, scale: [1, 1, 1], yaw: Math.PI / 2 };
  const rotated = createMoonshadeTerrain({ ...data, layout: { ...layout, placements: [placed] } });
  assert.equal(rotated.inspect(-12, 22.6).asset, 'fallen_log');
  assert.equal(rotated.inspect(-10.4, 21).surface, 'ground');
});

test('opens corridors and combat clearings while preserving all playable routes and landmark models', () => {
  const prepared = createMoonshadeMap(data, extra);
  const { map, extraPlacements } = prepared;
  assert.equal(map.id, MOONWOOD.id);
  assert.deepEqual(map.exits[0].at, MOONWOOD.exits[0].at);
  assert.ok(extraPlacements.size > 0 && extraPlacements.size < extra.placements.length);
  const removed = layout.placements.filter(prop => !prepared.layout.placements.includes(prop));
  assert.ok(removed.some(prop => prop.asset === 'oak_canopy' && prop.position[2] > 20));
  for (const prop of removed) {
    assert.match(prop.asset, /oak_canopy|silver_birch|moon_cedar|stream_willow|ridge_pine/);
    assert.notEqual(map.forest.terrain.inspect(prop.position[0], prop.position[2]).asset, prop.asset);
  }
  for (const asset of ['ancient_heartwood', 'lunar_altar', 'vine_cave_entry', 'temple_threshold']) {
    assert.equal(prepared.layout.placements.filter(prop => prop.asset === asset).length,
      layout.placements.filter(prop => prop.asset === asset).length);
  }
  for (const { from, to } of layout.routes) {
    assert.ok(map.forest.terrain.planRoute(from, to), from + ' → ' + to);
    assert.ok(map.forest.terrain.planRoute(to, from), to + ' → ' + from);
  }
  assert.deepEqual(map.camProfile.splines.map(s => s.id), layout.bridges.map(b => b.from));
});

test('spawns level-appropriate packs and keeps their pursuit away from NPCs, bridges and stairs', () => {
  const { map } = createMoonshadeMap(data, extra), { forest } = map;
  const encounters = forest.createEncounters(9);
  const spawns = encounters.ready(9).map(id => encounters.claim(id, 9));
  assert.equal(spawns.length, 22);
  assert.equal(spawns.filter(spawn => spawn.areaId === 'entrance-pack' && spawn.monsterId === 'pup').length, 5);
  assert.equal(spawns.filter(spawn => spawn.areaId === 'grove-hunt').length, 8);
  assert.equal(spawns.filter(spawn => spawn.kind === 'elite').length, 1);
  const protectedPoints = [...map.npcs.map(({ x, y }) => toW(x, y)),
    ...layout.bridges.flatMap(({ deck }) => deck.map(([x, , z]) => [x, z])),
    ...layout.stairs.flatMap(({ lower, upper }) => [lower, upper].map(([x, , z]) => [x, z]))];
  assert.equal(map.npcs.length, 3);
  for (const claim of spawns) {
    const spawn = forest.spawn(claim);
    assert.equal(forest.terrain.inspect(...toW(spawn.x, spawn.y)).surface, 'ground');
    assert.ok(protectedPoints.every(point => !spawn.permits(...point)));
  }
  const [first] = spawns;
  assert.ok(encounters.defeat(first, 10));
  assert.equal(encounters.claim(first.id, 33.9), null);
  assert.ok(encounters.claim(first.id, 34));
});

function questSim(character) {
  const sim = createSim({ character, job: character.job });
  let saved;
  const progress = createProgression(sim, character, () => {}, c => { saved = JSON.stringify(c); return true; });
  sim.attachProgression(progress);
  return { sim, progress, saved: () => JSON.parse(saved) };
}

for (const file of ['data', 'arca-data', 'jobs', 'shared/combat-core', 'arca-combat', 'shared/item-rules', 'inv', 'quest']) {
  const source = new URL('../../js/' + file + '.js', import.meta.url);
  runInThisContext(readFileSync(source, 'utf8'), { filename: source.pathname });
}
const { createSim } = await import('../js/sim.js');
const { createProgression, freshCharacter } = await import('../js/progression.js');

test('wakes nearby packs, leaves distant monsters idle and lets the grove group up for combat', () => {
  const { map } = createMoonshadeMap(data, extra), { sim } = questSim(freshCharacter('hanma'));
  sim.setMap(map, ...map.start);
  sim.dev.god(true);
  const step = seconds => { for (let i = 0; i < seconds * 60; i++) sim.advance(1 / 60); };
  step(.25);
  const cave = sim.S.mons.find(m => m.elite);
  assert.ok(cave.dormant && !cave.aggro);
  const group = sim.S.mons.filter(m => m.encounter.areaId === 'grove-hunt');
  [sim.H.x, sim.H.y] = toL(-5.6, -4.3);
  step(3);
  assert.ok(group.filter(m => m.aggro).length >= 5);
  const shelter = sim.S.npcs.find(npc => npc.kind === 'moonshade-surveyor');
  Object.assign(sim.H, { x: shelter.x, y: shelter.y });
  step(4);
  assert.equal(sim.nearInteract().npc, shelter);
  assert.ok(group.every(m => !m.aggro && m.zone.permits(...toW(m.x, m.y))));
});

test('region quests accept, save unique objectives, require the right elite and award once', () => {
  const { map } = createMoonshadeMap(data, extra), { forest } = map;
  const char = freshCharacter('hanma'); char.lv = 3;
  const initial = questSim(char);
  initial.sim.setMap(map, ...map.start);
  const giver = key => FOREST_QUESTS[key].giver;
  const offer = (p, id, kind) => p.quest.forNpc(giver(id)).some(q => q.id === id && q.kind === kind);
  for (const id of ['moonshade-wolves', 'moonshade-caps', 'moonshade-runes']) {
    assert.ok(offer(initial.progress, id, 'offer'));
    initial.progress.quest.accept(id);
  }
  const gather = (p, id) => {
    const target = forest.interaction.targets.find(t => t.id === id);
    assert.equal(forest.interaction.interact(id, target.point).status, 'objective');
    const changed = p.quest.on('interact', id, { region: 'moonwood' });
    p.checkpoint(true);
    return changed;
  };
  assert.ok(gather(initial.progress, FOREST_TARGETS[0].id));
  assert.equal(initial.progress.quest.on('kill', 'pup', { region: 'ruins', encounter: 'entrance-pack' }), false);
  assert.equal(initial.progress.quest.on('kill', 'pup', { region: 'moonwood', encounter: 'grove-hunt' }), false);
  const resumed = questSim(initial.saved()), p = resumed.progress;
  const { sim } = resumed;
  sim.setMap(map, ...map.start);
  sim.dev.god(true);
  assert.equal(gather(p, FOREST_TARGETS[0].id), false);
  for (const target of FOREST_TARGETS.slice(1)) assert.ok(gather(p, target.id));
  const before = p.character.gold;
  for (const id of ['moonshade-caps', 'moonshade-runes']) {
    assert.ok(offer(p, id, 'turnin'));
    assert.equal(p.quest.complete(id), true);
    assert.equal(p.quest.complete(id), false);
  }
  assert.equal(p.character.gold - before, 80);
  assert.ok(offer(p, 'moonshade-elite', 'offer'));
  p.quest.accept('moonshade-elite');
  assert.equal(p.quest.on('kill', 'boar', { region: 'moonwood', encounter: 'grove-hunt' }), false);
  const elite = sim.S.mons.find(m => m.encounter.areaId === 'cave-elite');
  const { x, y } = elite;
  Object.assign(sim.H, { x: x + 12, y, dir: 'l' });
  assert.ok(sim.clearLine(sim.H, elite));
  elite.hp = 1; elite.stun = 4;
  sim.press('A');
  for (let i = 0; i < 60; i++) sim.advance(1 / 60);
  assert.ok(elite.dead);
  assert.ok(offer(p, 'moonshade-elite', 'turnin'));
  sim.setMap(MOONWOOD, ...MOONWOOD.start);
  sim.setMap(map, ...map.start);
  assert.ok(!sim.S.mons.some(m => m.encounter.areaId === 'cave-elite'));
  assert.ok(p.quest.complete('moonshade-elite'));
  assert.equal(resumed.saved().mats.ess, 1);
  assert.equal(resumed.saved().quests['moonshade-elite'].times, 1);
  assert.equal(Object.keys(FOREST_NPCS).length, map.npcs.length);
});

test('uses caller-defined spawn slots, safe placement, delay, respawn and single-use encounter lifecycle', () => {
  assert.deepEqual(createMoonshadeEncounters(data, terrain).ready(0), []);
  const encounters = createMoonshadeEncounters(data, terrain, {
    startedAt: 100,
    slots: [
      { id: 'grove-a', areaId: 'grove-hunt', monsterId: 'test-normal', initialDelay: 3, respawnSeconds: 10 },
      { id: 'grove-b', areaId: 'grove-hunt', monsterId: 'test-normal', initialDelay: 3 },
      { id: 'elite', areaId: 'cave-elite', monsterId: 'test-elite' },
      { id: 'rakan', areaId: 'blackfang-rakan', monsterId: 'test-boss' },
    ],
  });
  assert.deepEqual(encounters.areas.map(area => [area.kind, area.zoneId]),
    [['normal', 'heartwood'], ['miniboss', 'ruins'], ['elite', 'cave']]);
  assert.deepEqual(encounters.ready(102), ['elite', 'rakan']);
  const elite = encounters.claim('elite', 102);
  assert.ok(at(elite.position[0], elite.position[2]));
  assert.equal(encounters.areasAt(elite.position[0], elite.position[2])[0].id, 'cave-elite');
  assert.equal(encounters.release(elite), true);
  const a = encounters.claim('grove-a', 103);
  const b = encounters.claim('grove-b', 103);
  assert.ok(Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]) >= 2 * terrain.radius);
  assert.equal(encounters.claim('grove-a', 104), null);
  assert.equal(encounters.defeat(a, 105), true);
  assert.equal(encounters.claim('grove-a', 114.99), null);
  const next = encounters.claim('grove-a', 115);
  assert.ok(next);
  assert.equal(encounters.release(a), false);
  const boss = encounters.claim('rakan', 116);
  assert.equal(encounters.defeat(boss, 120), true);
  assert.equal(encounters.claim('rakan', 1000), null);
});

test('discovers the cave and opens the chest once with a persistent, idempotent event key', () => {
  const interactions = createMoonshadeInteractions(data, terrain);
  const cave = data.waypoint('cave-mouth'), chest = data.waypoint('cave-cache');
  assert.equal(interactions.interact('hidden-cave', data.waypoint('town-link')).status, 'unreachable');
  assert.equal(interactions.interact('hidden-cave', [cave[0], cave[1] + 4, cave[2]]).status, 'unreachable');
  assert.equal(interactions.interact('cave-chest', chest).status, 'hidden');
  const found = interactions.interact('hidden-cave', cave);
  assert.equal(found.status, 'discovered');
  const opened = interactions.interact('cave-chest', chest, found.state);
  assert.equal(opened.event.id, 'moonshade-forest:cave-chest');
  assert.equal(opened.status, 'opened');
  const reopened = interactions.interact('cave-chest', chest, JSON.parse(JSON.stringify(opened.state)));
  assert.equal(reopened.status, 'already-used');
  assert.equal(reopened.event, undefined);
});

test('instances repeated meshes with world placement, switches LODs and culls by view and distance', () => {
  const geom = new THREE.BoxGeometry(1, 1, 1), mat = new THREE.MeshBasicMaterial();
  const near = new THREE.Group();
  const child = new THREE.Mesh(geom, mat);
  child.position.x = 0.25;
  near.add(child);
  const far = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), mat);
  const layout = { placements: [[0, 0], [1, 0], [40, 40]].map(([x, z]) => ({
    asset: 'fern_cluster', position: [x, 0, z], yaw: 0, scale: [1, 1, 1],
  })) };
  const handle = mountMoonshadeScenery({ layout }, {
    prefabs: new Map([['fern_cluster', near]]),
    lod: new Map([['fern_cluster', [{ maxDistance: 10 }, { maxDistance: 30, prefab: far }]]]),
  });
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 500);
  const visible = () => handle.world.scene.children.filter(mesh => mesh.visible);
  camera.position.set(0, 1, 5);
  camera.lookAt(0, 0, 0);
  assert.equal(handle.updateVisibility(camera), true);
  assert.equal(visible().length, 1);
  assert.equal(visible()[0].count, 2);
  assert.equal(visible()[0].geometry, geom);
  const matrix = new THREE.Matrix4();
  visible()[0].getMatrixAt(1, matrix);
  close(matrix.elements[12], 1.25);
  camera.position.z = 20;
  camera.lookAt(0, 0, 0);
  handle.updateVisibility(camera);
  assert.equal(visible().length, 1);
  assert.equal(visible()[0].geometry, far.geometry);
  camera.position.z = 37;
  camera.lookAt(0, 0, 0);
  handle.updateVisibility(camera);
  assert.equal(visible().length, 0);
  handle.dispose();
});

test('releases cached texture, geometry and instance buffers once, preserving another world’s shared resources', () => {
  const cache = new WorldCache();
  const texture = new THREE.Texture(), geom = new THREE.BoxGeometry(), mat = new THREE.MeshBasicMaterial({ map: texture });
  const worldScene = new THREE.Scene();
  const part = new THREE.Mesh(geom, mat);
  worldScene.add(part);
  cache.get('other', () => ({ scene: worldScene, reflectors: [] }));
  const subset = { layout: { placements: [{ asset: 'oak_canopy', position: [0, 0, 0], scale: [1, 1, 1], yaw: 0 }] } };
  const options = { cache, prefabs: new Map([['oak_canopy', part]]) };
  const first = mountMoonshadeScenery(subset, options);
  const counts = new Map();
  const objects = [texture, geom, mat, first.world.scene.children[0]];
  for (const object of objects) object.addEventListener('dispose', () => counts.set(object, (counts.get(object) ?? 0) + 1));
  assert.throws(() => mountMoonshadeScenery(subset, options), /already mounted/);
  first.dispose();
  first.dispose();
  assert.equal(first.updateVisibility(new THREE.PerspectiveCamera()), false);
  assert.equal(first.world.scene.children.length, 0);
  assert.equal(counts.size, 1);
  assert.equal(counts.get(objects.at(-1)), 1);
  const next = mountMoonshadeScenery(subset, options);
  first.dispose();
  assert.ok(cache.entries.has('moonshade-forest'));
  cache.prune(cache.entries.get('other').world, { count: 1, bytes: Infinity });
  assert.equal(next.updateVisibility(new THREE.PerspectiveCamera()), false);
  next.dispose();
  cache.remove('other');
  assert.deepEqual(objects.map(o => counts.get(o)), [1, 1, 1, 1]);
  assert.deepEqual(cache.stats(), { worlds: 0, targets: 0, estimatedBytes: 0 });
});
