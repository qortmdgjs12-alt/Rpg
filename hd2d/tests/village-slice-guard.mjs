// Run on the approved BASE to capture stdout with --print, then commit the reviewed JSON.
// The ordinary test never rewrites its expectations.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { runInThisContext } from 'node:vm';

const source = new URL('../../js/data.js', import.meta.url);
runInThisContext(readFileSync(source, 'utf8'), { filename: source.pathname });
const data = runInThisContext('DATA');
const { TOWN, TOWN_FACADES, MAPS, toL, toW, PX, ZK } = await import('../js/maps.js');
const { QUESTS } = await import('../js/progression.js');

const serviceIds = ['chief', 'smith', 'shop', 'alch', 'guild'];
const questIds = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 's1', 's2', 'r1', 'r2', 'vigil'];
const round = n => +n.toFixed(9);
const [fx, fy] = toL(0, 1);
const fountain = TOWN.colliders.find(({ x, y, rx }) => x === fx && y === fy && rx);
assert.ok(fountain, 'Missing fountain collider at plaza center');
const fountainWorld = { center: toW(fountain.x, fountain.y).map(round),
  radii: [round(fountain.rx * PX), round(fountain.ry * PX * ZK)] };
assert.deepEqual(fountainWorld, { center: [0, 1], radii: [2.45, 2.45] });

function questRules(definitions, ids) {
  return Object.fromEntries(ids.map(id => {
    assert.ok(definitions[id], `Missing quest ${id}`);
    // Text differences are audited separately. Preserve all gameplay keys and rewards.
    const { title, desc, done, ...rules } = definitions[id];
    return [id, rules];
  }));
}

const snapshot = JSON.parse(JSON.stringify({
  districts: TOWN.districts,
  routes: TOWN.routeGuides.map(({ from, to, points, width }) => ({ from, to, points, width })),
  buildings: Object.fromEntries(Object.entries(TOWN.BLD).map(([id, b]) => [id, {
    center: [b.cx, b.cz], footprint: [b.w, b.d], door: b.door, position: TOWN.doorPos(b), npc: b.npc, enter: b.enter,
  }])),
  facades: TOWN_FACADES.map(({ model, id, x, y, z, w, d, doorX, scale, ry, solids }) =>
    ({ model, id, x, y, z, w, d, doorX, scale, ry, solids })),
  fountain: fountainWorld,
  bounds: TOWN.bounds,
  start: TOWN.start,
  colliders: TOWN.colliders,
  exits: TOWN.exits,
  doors: TOWN.interacts.filter(i => i.kind === 'enter')
    .map(({ id, x, y, r, to, guideRadius }) => ({ id, x, y, r, to, guideRadius })),
  outdoorNPCs: TOWN.npcs,
  serviceNPCs: Object.fromEntries(serviceIds.map(id => [id, {
    definition: data.npcs[id],
    map: id === 'smith' ? 'smithy' : id,
    actors: MAPS[id === 'smith' ? 'smithy' : id].npcs,
  }])),
  sharedQuests: questRules(data.quests, questIds.filter(id => id !== 'vigil')),
  hd2dQuests: questRules(QUESTS, questIds),
}));

if (process.argv.includes('--print')) console.log(JSON.stringify(snapshot, null, 2));
else {
  const expected = JSON.parse(readFileSync(new URL('./village-slice-base.json', import.meta.url), 'utf8'));
  assert.equal(expected.base, 'ae2a6634f7a7622b9cb30c8eecc251eff9bd0dbd', 'Unexpected approved BASE');
  const approved = JSON.parse(readFileSync(new URL('./village-v2-allow-list.json', import.meta.url), 'utf8'));
  const base = expected.snapshot;
  assert.deepEqual(Object.keys(approved).sort(), [
    'bounds', 'buildings', 'colliders', 'districts', 'facades', 'removedColliders', 'routes',
  ]);
  // Before the environment implementation lands, keep the original BASE runnable.
  if (process.argv.includes('--baseline')) {
    assert.deepEqual(snapshot, base);
    console.log('Village BASE guard passed');
    process.exit(0);
  }

  function consumeRecords(records, entries, matches, message) {
    const remaining = [...entries];
    const retained = records.filter(record => {
      const index = remaining.findIndex(entry => matches(entry, record));
      if (index < 0) return true;
      remaining.splice(index, 1);
      return false;
    });
    assert.equal(remaining.length, 0, message);
    return retained;
  }

  const baselineColliders = consumeRecords(base.colliders, approved.removedColliders, isDeepStrictEqual,
    'Approved collider removals must each match an original BASE collider');
  const retainedBase = { ...base, colliders: baselineColliders };
  for (const { from, to, surface } of approved.routes) {
    assert.equal(TOWN.routeGuides.find(route => route.from === from && route.to === to)?.surface,
      surface, `Route surface ${from} → ${to}`);
  }
  const recordId = {
    districts: r => r.id,
    facades: r => r.id,
    routes: r => JSON.stringify([r.from, r.to]),
  };
  // Match whole approved records once. Order and contents of BASE records stay significant.
  for (const section of ['districts', 'routes', 'facades', 'colliders']) {
    const additions = approved[section];
    const known = [...base[section]];
    for (const entry of additions) {
      const id = recordId[section]?.(entry);
      if (section === 'districts') assert(typeof id === 'string' && id.length, 'New district ID required');
      assert(!known.some(record => isDeepStrictEqual(record, entry) ||
        (id != null && recordId[section](record) === id)), section + ': duplicate addition');
      known.push(entry);
    }
    const matches = (entry, record) => {
      if (section === 'routes') {
        const { surface, ...geometry } = entry;
        return isDeepStrictEqual(geometry, record);
      }
      if (section === 'facades') {
        const { model, ...placement } = record;
        // The approved placement is independent of the final GLB filename.
        return typeof model === 'string' && model.length > 0 && isDeepStrictEqual(entry, placement);
      }
      return isDeepStrictEqual(entry, record);
    };
    snapshot[section] = consumeRecords(snapshot[section], additions, matches, section + ': approved additions missing');
  }
  for (const [id, building] of Object.entries(approved.buildings)) {
    assert(!Object.hasOwn(base.buildings, id), 'Existing footprint: ' + id);
    assert.deepEqual(snapshot.buildings[id], building, id);
    delete snapshot.buildings[id];
  }
  if (approved.bounds !== null) {
    const b = approved.bounds;
    assert(b.length === 4 && b.every(Number.isFinite));
    assert(b[0] <= base.bounds[0] && b[1] <= base.bounds[1] &&
      b[2] >= base.bounds[2] && b[3] >= base.bounds[3], 'Bounds may only expand');
    assert.deepEqual(snapshot.bounds, b, 'Approved map extent');
    snapshot.bounds = base.bounds;
  }
  for (const [section, value] of Object.entries(snapshot)) assert.deepEqual(value, retainedBase[section], section);
  console.log('Village guard passed: routes, footprint, fountain, gates, NPCs and quest rules');
}
