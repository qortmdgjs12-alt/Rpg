#!/usr/bin/env node
// Runs Antigravity's build_lounge_blockout.py under fake_bpy.py (no Blender), converts the dump to a GLB the same way the glTF
// exporter would (Blender Z-up → glTF Y-up, objects keep pivots) and reviews it with the standard checks.
// This validates the *script's geometry logic*; it does NOT replace reviewing the real Blender-exported GLB.
// usage: node emulated-blender.mjs --script <build_lounge_blockout.py> [--out dir] [--json report.json]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeGlb } from './glb.mjs';
import { review, printReport } from './lounge-review.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const a = process.argv.slice(2);
const opt = k => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
const script = resolve(opt('--script') || 'train/tools/blender/build_lounge_blockout.py');
const out = resolve(opt('--out') || join(process.env.TMPDIR || '/tmp', 'ne-emul'));
mkdirSync(out, { recursive: true });
const py = spawnSync('python3', ['-I', join(here, 'fake_bpy.py'), script, out], { encoding: 'utf8' });
if (py.status !== 0) { console.error(py.stdout, py.stderr); process.exit(2); }

const g = ([x, y, z]) => [x, z, -y]; // Blender (Z up) → glTF (Y up), proper rotation
export function emulToGlb(file) {
  const d = JSON.parse(readFileSync(file, 'utf8'));
  const objects = d.objects.map(o => {
    const positions = o.vertices.flatMap(v => g(v));
    const indices = o.polygons.flatMap(p => { const t = []; for (let i = 1; i + 1 < p.length; i++) t.push(p[0], p[i], p[i + 1]); return t; });
    return { name: o.name, positions, indices, translation: g(o.location), material: o.materials[0] || 'mat_default', uv1: o.uv.includes('UVMap_Lightmap'), extras: o.props };
  });
  return writeGlb(objects, { generator: 'emulated-blender (fake_bpy.py)' });
}

const glbPath = join(out, 'lounge_blockout.emulated.glb');
writeFileSync(glbPath, emulToGlb(join(out, 'lounge_blockout.emul.json')));
const { results } = review(glbPath, { kind: 'blockout' });
if (opt('--json')) writeFileSync(opt('--json'), JSON.stringify({ source: 'emulated-blender', note: 'script logic only; real Blender export not exercised', results }, null, 2));
process.exit(printReport(results, `Blender script (fake_bpy emulation) → ${glbPath}`) ? 1 : 0);
