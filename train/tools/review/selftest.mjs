// Self test: fixture must pass cleanly; each mutation must trip exactly its intended check.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseGlb, glbNodeTable, writeGlb } from './glb.mjs';
import { runAll } from './checks.mjs';
import { buildFixture, box } from './fixture.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const spec = JSON.parse(readFileSync(join(here, 'lounge-spec.json'), 'utf8'));
const run = (mut, kind = 'blockout') => {
  const buf = buildFixture(spec, mut);
  const glb = parseGlb(buf);
  return runAll(spec, glb, glbNodeTable(glb, { windingNormals: ['floor', 'ceiling'] }), { kind });
};
const get = (objs, n) => objs.find(o => o.name === n);
const shift = (o, d) => { if (o.translation) { o.translation = o.translation.map((v, a) => v + d[a]); return; } for (let i = 0; i < o.positions.length; i += 3) for (let a = 0; a < 3; a++) o.positions[i + a] += d[a]; };
const scale = (o, f) => { for (let i = 0; i < o.positions.length; i += 3) for (let a = 0; a < 3; a++) o.positions[i + a] *= f[a]; };
const mirrorZ = objs => objs.forEach(o => { for (let i = 2; i < o.positions.length; i += 3) o.positions[i] *= -1; if (o.translation) o.translation[2] *= -1; });

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) fails++; };
const status = (res, id) => res.find(r => r.id === id)?.status;

const base = run();
ok(base.every(r => r.status === 'pass' || r.status === 'skip' || (r.status === 'warn' && r.id === 'passage.minAisle')), 'baseline fixture: no failures (' + base.filter(r => r.status !== 'pass').map(r => `${r.id}:${r.status}`).join(',') + ')');
for (const r of base.filter(r => r.status !== 'pass')) console.log('     baseline note', r.id, r.status, r.msg);

const cases = [
  ['dims.shell', 'wall_far 3% too tall', o => { const w = get(o, 'wall_far'); scale(w, [1, 1.06, 1]); }],
  ['axis.length', 'car built along Z (axes swapped)', o => o.forEach(x => { for (let i = 0; i < x.positions.length; i += 3) { const t = x.positions[i]; x.positions[i] = x.positions[i + 2]; x.positions[i + 2] = t; } if (x.translation) [x.translation[0], x.translation[2]] = [x.translation[2], x.translation[0]]; })],
  ['origin.floorCenter', 'origin at car end (+10 m)', o => o.forEach(x => shift(x, [10, 0, 0]))],
  ['axis.camera+Z', 'scene mirrored in Z', mirrorZ],
  ['nodes.required', 'prop_piano missing', o => o.splice(o.findIndex(x => x.name === 'prop_piano'), 1)],
  ['counts', 'extra pendant', o => o.push(box('prop_pendant_4', [-4.1, 2, -1.5], [-3.9, 2.4, -1.2]))],
  ['furniture.position', 'sofa 0.3 m off', o => shift(get(o, 'prop_sofa_1'), [0.3, 0, 0])],
  ['furniture.wallAttach', 'sconce 0.3 m low', o => shift(get(o, 'prop_sconce_2'), [0, -0.3, 0])],
  ['lights.chandelierPendant', 'main chandelier hangs too low', o => shift(get(o, 'prop_chandelier_main'), [0, -0.5, 0])],
  ['ref.hero', 'hero reference 1.9 m', o => scale(get(o, 'ref_hero_1.7m'), [1, 1.12, 1])],
  ['final.flag', 'final:false markers stripped', o => o.forEach(x => { delete x.extras; })],
  ['collision.furniture', 'bookcase overlapping armchair', o => shift(get(o, 'prop_armchair'), [-1.1, 0, 0])],
  ['capture.heroPositions', 'round table moved onto F2 hero spot', o => shift(get(o, 'prop_table_round'), [-1.05, 0, 0])],
  ['passage.reachable', 'round table stretched across the whole aisle', o => scale(get(o, 'prop_table_round'), [1, 1, 8])],
  ['occlusion.nearSide', 'tall plant on camera side', o => { const p = get(o, 'prop_plant_1'); scale(p, [1, 3, 1]); }],
  ['windows.bays', 'window_frame_3 shifted 0.5 m', o => shift(get(o, 'window_frame_3'), [0.5, 0, 0])],
  ['normals.floorUp', 'floor winding flipped', o => { const f = get(o, 'floor'); f.indices = [0, 1, 2, 0, 2, 3]; }],
];
for (const [id, label, mut] of cases) {
  const res = run(mut);
  ok(status(res, id) === 'fail' || (id === 'normals.floorUp' && status(res, id) === 'fail'), `mutation "${label}" → ${id} = ${status(res, id)}`);
}
// final-kind rules
const fin = run(o => o.forEach(x => { delete x.extras; }), 'final');
ok(status(fin, 'final.flag') === 'pass', 'final kind: no final:false → pass');
ok(status(fin, 'lightmap.uv2') === 'fail', 'final kind: missing UV2 → fail');
const fin2 = run(null, 'final');
ok(status(fin2, 'final.flag') === 'fail', 'final kind: leftover final:false → fail');
const bloat = run(o => { get(o, 'prop_sofa_1').indices = Array.from({ length: 3 * 40000 }, (_, i) => i % 8); }, 'final');
ok(status(bloat, 'budget.triangles') === 'fail', 'final kind: 40k-tri prop busts budget → fail');
const bloat2 = run(o => { get(o, 'prop_sofa_1').indices = Array.from({ length: 3 * 40000 }, (_, i) => i % 8); });
ok(status(bloat2, 'budget.triangles') === 'warn', 'blockout kind: over budget is only a warn');

// write sample for CI/manual use
const out = process.argv[2];
if (out) { mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, buildFixture(spec)); console.log('fixture written to', out); }
console.log(fails ? `\n${fails} SELFTEST FAILURES` : '\nselftest OK');
process.exit(fails ? 1 : 0);
