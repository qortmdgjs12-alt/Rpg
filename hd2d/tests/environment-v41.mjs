import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { runInThisContext } from 'node:vm';

for (const file of ['data', 'arca-data', 'jobs', 'shared/combat-core', 'arca-combat']) {
  const path = new URL('../../js/' + file + '.js', import.meta.url);
  runInThisContext(readFileSync(path, 'utf8'), { filename: path.pathname });
}
const { MAPS, TOWN, INTERIORS, toL } = await import('../js/maps.js');
const { createSim } = await import('../js/sim.js');
const steps = (sim, n) => { for (let i = 0; i < n; i++) sim.advance(1 / 60); };
const npcs = ['smith', 'chief', 'shop', 'alch', 'guild', 'guard', 'villagerA', 'villagerB', 'villagerC'];
const manifest = JSON.parse(readFileSync(new URL('../../assets/manifest.json', import.meta.url)));

for (const id of npcs) {
  const entry = manifest.images['npc.sheet.' + id];
  assert(entry);
  const png = readFileSync(new URL('../../assets/' + entry.file, import.meta.url));
  const [w, h] = entry.grid.frame;
  assert.equal(png.readUInt32BE(20), h * Object.keys(entry.grid.anims).length);
  assert(png.readUInt32BE(16) >= w * Math.max(...Object.values(entry.grid.anims).map(a => a.frames)));
}

for (const map of [TOWN, MAPS.smithy, ...Object.values(INTERIORS)]) {
  const sim = createSim();
  sim.setMap(map, ...map.start);
  assert(sim.validPosition(sim.H.x, sim.H.y), map.id + ' spawn');
  const moves = new Set(), actions = new Set();
  for (let i = 0; i < 90; i++) {
    steps(sim, 60);
    for (const n of sim.S.npcs) {
      assert(!sim.blocked(n.x, n.y), map.id + " " + n.id + " " + n.x + "," + n.y);
      if (n.st === 'walk') moves.add(n.kind);
      if (n.act) actions.add(n.act.kind);
    }
  }
  assert(moves.size, map.id + ' has a moving actor');
  if (map.id === 'smithy') assert(actions.has('hammer'), 'hammer on patrol route');
  if (map.room) assert(actions.has(map.room.act));
  if (map !== TOWN) {
    sim.H.x = 0; sim.H.y = toL(0, 3.4)[1];
    sim.S.input.keys.s = 1;
    steps(sim, 60);
    const e = sim.S.ev.find(e => e.type === 'exit')?.exit;
    assert.equal(e?.to, 'town', map.id + ' exit');
    sim.setMap(TOWN, ...toL(...e.at));
    assert(sim.validPosition(sim.H.x, sim.H.y), map.id + ' return spawn');
  }
}

for (const id of ['chief', 'smith', 'shop', 'alch', 'guild']) {
  const door = TOWN.interacts.find(o => o.id === id);
  const sim = createSim();
  sim.setMap(TOWN, door.x, door.y);
  assert.equal(sim.nearInteract()?.obj?.to, id === 'smith' ? 'smithy' : id);
}
const folder = new URL('../../assets/hd2d/models/', import.meta.url);
const models = readdirSync(folder).filter(n => n.endsWith('.glb'));
assert.equal(models.length, 14);
const atlases = new Set();
for (const file of models) {
  const glb = readFileSync(new URL(file, folder));
  assert.equal(glb.toString('ascii', 0, 4), 'glTF');
  assert.equal(glb.readUInt32LE(4), 2);
  assert.equal(glb.readUInt32LE(8), glb.length);
  const data = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  assert(data.extensionsRequired.includes('EXT_texture_webp'));
  for (const img of data.images) {
    if (file === 'guild_hall.glb') {
      assert.equal(img.mimeType, 'image/webp');
      const { byteOffset = 0, byteLength } = data.bufferViews[img.bufferView];
      const start = 28 + glb.readUInt32LE(12) + byteOffset;
      assert(byteLength >= 12);
      assert.equal(glb.toString('ascii', start, start + 4), 'RIFF');
      assert.equal(glb.toString('ascii', start + 8, start + 12), 'WEBP');
    } else {
      assert.match(img.uri, /^atlas-[0-9a-f]+[.]webp$/);
      atlases.add(img.uri);
    }
  }
}
assert.equal(atlases.size, 2);
for (const atlas of atlases) assert.equal(readFileSync(new URL(atlas, folder)).toString('ascii', 8, 12), 'WEBP');
console.log('HD-2D v4.1 NPC sheets, routes and room collision regression checks passed');
