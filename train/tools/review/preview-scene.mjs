#!/usr/bin/env node
// Runs the SAME review checks on Antigravity's Three.js blockout scene (no renderer needed) to detect
// divergence between the browser preview and the Blender GLB path.
// usage: node preview-scene.mjs --preview-root <dir containing train/js/render + hd2d/vendor/three> [--json out]
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runAll } from './checks.mjs';
import { printReport } from './lounge-review.mjs';

const here = dirname(fileURLToPath(import.meta.url));

export async function previewTable(root, { specFile = 'train/tools/blender/lounge_blockout_spec.json', sceneFile = 'train/js/render/lounge-blockout-scene.js' } = {}) {
  const THREE = await import(pathToFileURL(join(root, 'hd2d/vendor/three/three.module.min.js')).href);
  const mod = await import(pathToFileURL(join(root, sceneFile)).href);
  const agSpec = JSON.parse(readFileSync(join(root, specFile), 'utf8'));
  const { root: scene } = mod.buildLoungeBlockoutScene(agSpec);
  scene.updateMatrixWorld(true);
  const rows = [];
  const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const walk = (obj, row, parent) => {
    let cur = row;
    if (obj.name) {
      cur = { name: obj.name, parent, extras: obj.userData && 'final' in obj.userData ? { final: obj.userData.final } : null, hasMesh: false, tris: 0, materials: [], uv1: false, faceUp: null, bbox: null, visible: obj.visible };
      const bx = new THREE.Box3().setFromObject(obj);
      if (!bx.isEmpty()) cur.bbox = { min: bx.min.toArray(), max: bx.max.toArray() };
      rows.push(cur);
    }
    if (obj.isMesh) {
      const g = obj.geometry;
      const n = (g.index ? g.index.count : g.attributes.position.count) / 3;
      cur.hasMesh = true; cur.tris += n;
      if (g.attributes.uv1) cur.uv1 = true;
      if (obj.material?.name) cur.materials.push(obj.material.name);
      if (cur.name === 'floor' || cur.name === 'ceiling') {
        let sum = 0; const P = g.attributes.position, I = g.index;
        for (let t = 0; t < n; t++) {
          const i0 = I ? I.getX(t * 3) : t * 3, i1 = I ? I.getX(t * 3 + 1) : t * 3 + 1, i2 = I ? I.getX(t * 3 + 2) : t * 3 + 2;
          a.fromBufferAttribute(P, i0).applyMatrix4(obj.matrixWorld); b.fromBufferAttribute(P, i1).applyMatrix4(obj.matrixWorld); c.fromBufferAttribute(P, i2).applyMatrix4(obj.matrixWorld);
          v.subVectors(b, a).cross(c.sub(a)).normalize(); sum += v.y;
        }
        cur.faceUp = (cur.faceUp ?? 0) + sum;
      }
    }
    for (const ch of obj.children) walk(ch, cur, rows.indexOf(cur));
  };
  walk(scene, null, -1);
  return { rows, agSpec };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = process.argv.slice(2);
  const opt = k => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
  const root = resolve(opt('--preview-root') || '.');
  const spec = JSON.parse(readFileSync(opt('--spec') || join(here, 'lounge-spec.json'), 'utf8'));
  const { rows } = await previewTable(root);
  const results = runAll(spec, { json: {} }, rows, { kind: 'blockout' });
  if (opt('--json')) writeFileSync(opt('--json'), JSON.stringify({ source: 'three-preview', results, nodeNames: rows.map(r => r.name) }, null, 2));
  process.exit(printReport(results, `Three.js preview scene review (${root})`) ? 1 : 0);
}
