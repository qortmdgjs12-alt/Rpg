#!/usr/bin/env node
// Night Express lounge-car GLB review CLI (Claude Code owned).
// usage: node train/tools/review/lounge-review.mjs <car.glb> [--kind blockout|final] [--spec lounge-spec.json] [--json out.json]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGlbFile, glbNodeTable } from './glb.mjs';
import { runAll } from './checks.mjs';

const here = dirname(fileURLToPath(import.meta.url));

export function review(glbPath, { kind = 'blockout', specPath = join(here, 'lounge-spec.json') } = {}) {
  const spec = JSON.parse(readFileSync(specPath, 'utf8'));
  const glb = readGlbFile(glbPath);
  const table = glbNodeTable(glb, { windingNormals: ['floor', 'ceiling'] });
  return { spec, results: runAll(spec, glb, table, { kind }), table };
}

export function printReport(results, title) {
  const icon = { pass: 'PASS', fail: 'FAIL', warn: 'WARN', skip: 'SKIP' };
  console.log(`\n== ${title} ==`);
  for (const r of results) console.log(`${icon[r.status]}  ${r.id.padEnd(24)} ${r.msg}`);
  const f = results.filter(r => r.status === 'fail').length, w = results.filter(r => r.status === 'warn').length;
  console.log(`\n${results.filter(r => r.status === 'pass').length} pass / ${f} fail / ${w} warn / ${results.filter(r => r.status === 'skip').length} skip`);
  return f;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = process.argv.slice(2);
  const opt = k => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
  const glb = a.find(x => !x.startsWith('--') && x.endsWith('.glb'));
  if (!glb) { console.error('usage: lounge-review.mjs <car.glb> [--kind blockout|final] [--spec file] [--json out]'); process.exit(2); }
  if (!existsSync(glb)) { console.error(`NOT RUN: ${glb} does not exist (real-asset review not executed)`); process.exit(3); }
  const kind = opt('--kind') || 'blockout';
  const { results } = review(glb, { kind, specPath: opt('--spec') || undefined });
  if (opt('--json')) writeFileSync(opt('--json'), JSON.stringify({ glb, kind, results }, null, 2));
  process.exit(printReport(results, `lounge review: ${glb} [${kind}]`) ? 1 : 0);
}
