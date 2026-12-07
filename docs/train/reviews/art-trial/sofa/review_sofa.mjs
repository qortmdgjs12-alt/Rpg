// Runs the repo's lounge review checks (train/tools/review) against the single-prop GLB.
// The standalone prop sits at the origin, so the spec entry is evaluated at x=0,z=0 (placement is the lounge assembler's job).
// node docs/train/reviews/art-trial/sofa/review_sofa.mjs [prop_sofa_1.glb]
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../../../..');
const { readGlbFile, glbNodeTable } = await import(join(root, 'train/tools/review/glb.mjs'));
const C = await import(join(root, 'train/tools/review/checks.mjs'));
const full = JSON.parse(readFileSync(join(root, 'train/tools/review/lounge-spec.json'), 'utf8'));
const sofa = full.props.find(p => p.id === 'prop_sofa_1');
const spec = { tolerance: full.tolerance, props: [{ ...sofa, x: 0, z: 0 }] };
const glbPath = process.argv[2] || join(here, 'prop_sofa_1.glb');
const glb = readGlbFile(glbPath);
const table = glbNodeTable(glb);
const idx = C.indexNodes(table);
const results = [
  ...C.checkProps(spec, idx),
  ...C.checkUv2(table, 'final'),
  ...C.checkFinalFlag(table, glb, 'blockout'),
];
const tris = table.filter(r => r.hasMesh).reduce((a, r) => a + r.tris, 0);
results.push({ id: 'budget.sofa_tris', status: tris <= 1400 ? 'pass' : 'fail', msg: `${tris} tris vs 1400 (LOUNGE_CAR_SPEC §3 test budget)` });
results.push({ id: 'node.name', status: idx.has('prop_sofa_1') ? 'pass' : 'fail', msg: 'node prop_sofa_1' });
for (const r of results) console.log(r.status.toUpperCase().padEnd(5), r.id.padEnd(20), r.msg);
console.log('\nNote: final.flag is checked with kind=blockout semantics (final:false present) because this is an unapproved art-trial candidate.');
process.exit(results.some(r => r.status === 'fail') ? 1 : 0);
