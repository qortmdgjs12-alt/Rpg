#!/usr/bin/env node
// Static name-parity check: node names the Blender script can emit vs the Three.js preview scene's named nodes.
// It cannot prove geometry equality (only a real GLB review can) — it catches structural drift cheaply.
// usage: node parity-names.mjs --preview-root <dir> [--py train/tools/blender/build_lounge_blockout.py]
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { previewTable } from './preview-scene.mjs';

const a = process.argv.slice(2);
const opt = k => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
const root = resolve(opt('--preview-root') || '.');
const py = readFileSync(join(root, opt('--py') || 'train/tools/blender/build_lounge_blockout.py'), 'utf8');
const spec = JSON.parse(readFileSync(join(root, 'train/tools/blender/lounge_blockout_spec.json'), 'utf8'));
const { rows } = await previewTable(root);
const known = /^(prop_|ref_|window_|nearwall|wall_|door_|floor|ceiling|carpet|exterior|lounge_blockout)/;
const preview = new Set(rows.map(r => r.name).filter(n => known.test(n)));
// literal names + f-string stems (e.g. f"window_frame_{i}") + ids from the JSON spec the script consumes
const lit = new Set([...py.matchAll(/["'`]((?:prop_|ref_|window_|nearwall|wall_|door_|floor|ceiling|carpet|exterior)[a-z0-9_.]*)["'`]/g)].map(m => m[1]).filter(n => !/_(nodes|ok)$/.test(n) && n !== 'floorlamp' && n !== 'exteriors'));
const stems = [...py.matchAll(/f["']((?:prop_|ref_|window_|wall_end_|door_)[A-Za-z0-9_]*)\{/g)].map(m => m[1]);
const specIds = new Set(JSON.stringify(spec).match(/(?:prop|ref)_[A-Za-z0-9_.]+/g) || []);
const covered = n => lit.has(n) || stems.some(s => n.startsWith(s)) || (specIds.has(n) && /\[["']id["']\]|\.get\(["']id["']\)|\bid\b/.test(py));
const PREVIEW_ONLY = new Set(['lounge_blockout_root', 'exterior_snow_backdrop']); // browser-only scaffolding, expected
const onlyPreview = [...preview].filter(n => !covered(n) && !PREVIEW_ONLY.has(n));
const onlyPy = [...lit].filter(n => !preview.has(n) && !stems.some(s => n.startsWith(s)));
console.log('preview nodes:', preview.size, '| python literal names:', lit.size, '| f-string stems:', stems.join(', ') || '-');
console.log('in preview, not evidently produced by the Blender script:', onlyPreview.length ? onlyPreview.join(', ') : '(none)');
console.log('in Blender script, not in preview:', onlyPy.length ? onlyPy.join(', ') : '(none)');
process.exit(onlyPreview.length || onlyPy.length ? 1 : 0);
