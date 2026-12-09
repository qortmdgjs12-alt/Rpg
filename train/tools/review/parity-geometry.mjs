#!/usr/bin/env node
// Per-node bbox / triangle comparison: Three.js preview scene vs Blender-script (emulated) GLB.
// usage: node parity-geometry.mjs --preview-root <dir> --emulated-glb <file.glb> [--tol 0.03]
import { resolve } from 'node:path';
import { readGlbFile, glbNodeTable } from './glb.mjs';
import { previewTable } from './preview-scene.mjs';

const a = process.argv.slice(2);
const opt = (k, d = null) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const tol = parseFloat(opt('--tol', '0.03'));
const { rows } = await previewTable(resolve(opt('--preview-root', '.')));
const glb = glbNodeTable(readGlbFile(resolve(opt('--emulated-glb'))));
const byName = t => new Map(t.map(r => [r.name.replace(/\.\d{3}$/, ''), r]));
const P = byName(rows), G = byName(glb);
const diffs = [];
for (const [n, g] of G) {
  const p = P.get(n);
  if (!p) { diffs.push({ n, why: 'only in Blender script' }); continue; }
  if (!p.bbox || !g.bbox) continue;
  const d = Math.max(...[0, 1, 2].flatMap(i => [Math.abs(p.bbox.min[i] - g.bbox.min[i]), Math.abs(p.bbox.max[i] - g.bbox.max[i])]));
  const tp = p.tris, tg = g.trisDeep;
  if (d > tol) diffs.push({ n, why: `bbox Δ${d.toFixed(2)} m`, d });
  else if (tg > 0 && Math.abs(tp - tg) / tg > 0.5) diffs.push({ n, why: `tris ${tp} (preview) vs ${tg} (blender)`, tris: true });
}
const onlyPreview = [...P.keys()].filter(n => !G.has(n) && !/^(lounge_blockout_root|exterior_snow_backdrop)$/.test(n));
const tot = (m, f) => [...m.values()].reduce((s, r) => s + f(r), 0);
console.log(`nodes compared: ${G.size}; bbox mismatches > ${tol} m: ${diffs.filter(d => d.d).length}; tris-only mismatches: ${diffs.filter(d => d.tris).length}`);
for (const d of diffs) console.log(' ', d.n.padEnd(26), d.why);
if (onlyPreview.length) console.log('  only in preview:', onlyPreview.join(', '));
console.log(`triangle totals: preview ${Math.round(tot(P, r => r.hasMesh ? r.tris : 0))} / blender ${Math.round(tot(G, r => r.tris))}`);
process.exit(diffs.some(d => d.d) || onlyPreview.length ? 1 : 0);
