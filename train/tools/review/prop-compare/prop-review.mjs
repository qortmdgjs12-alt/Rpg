// 단일 소품 GLB 계약 검수 (review_sofa.mjs와 같은 검사, 임의 소품 ID·노드 별칭 지원) — Claude Code 소유.
//   node train/tools/review/prop-compare/prop-review.mjs <glb> [--id prop_sofa_1] [--alias prop_sofa] [--tris 1400]
// 소품은 원점에 놓인 단독 GLB이므로 사양 항목을 x=0,z=0 으로 평가한다(배치는 객차 조립 단계의 일).
// 시험 후보는 final:false 가 있어야 통과한다(자체 승인 금지). --alias: 트라이얼이 `prop_sofa`처럼 접미사 없는 이름을 쓸 때의 임시 허용이며,
// 조립 객차에서는 `prop_sofa_1..2`여야 한다(LOUNGE_CAR_SPEC §3 노드 이름 규칙) — 결과에 경고로 남긴다.
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { readGlbFile, glbNodeTable } from '../glb.mjs';
import * as C from '../checks.mjs';

const here = dirname(fileURLToPath(import.meta.url));

export function reviewProp(glbPath, { id = 'prop_sofa_1', alias = null, trisMax = 1400 } = {}) {
  const full = JSON.parse(readFileSync(join(here, '../lounge-spec.json'), 'utf8'));
  const entry = full.props.find((p) => p.id === id);
  if (!entry) throw new Error(`lounge-spec.json 에 ${id} 없음`);
  const spec = { tolerance: full.tolerance, props: [{ ...entry, x: 0, z: 0 }] };
  const glb = readGlbFile(glbPath);
  const table = glbNodeTable(glb);
  const out = [];
  if (alias) {
    const hit = table.find((r) => r.name === alias);
    if (hit) { hit.name = id; out.push({ id: 'node.alias', status: 'warn', msg: `노드 '${alias}' 를 '${id}' 로 간주(조립 시 이름 규칙 준수 필요)` }); }
  }
  const idx = C.indexNodes(table);
  out.push(...C.checkProps(spec, idx), ...C.checkUv2(table, 'final'), ...C.checkFinalFlag(table, glb, 'blockout'));
  const tris = table.filter((r) => r.hasMesh).reduce((a, r) => a + r.tris, 0);
  out.push({ id: 'budget.tris', status: tris <= trisMax ? 'pass' : 'fail', msg: `${tris} tris vs ${trisMax} (LOUNGE_CAR_SPEC §3 시험 예산)` });
  out.push({ id: 'node.name', status: idx.has(id) ? 'pass' : 'fail', msg: `노드 ${id}` });
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = process.argv.slice(2); const file = a.find((x) => !x.startsWith('--'));
  const opt = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
  if (!file) { console.error('사용법: prop-review.mjs <glb> [--id prop_sofa_1] [--alias prop_sofa] [--tris 1400]'); process.exit(2); }
  const res = reviewProp(resolve(file), { id: opt('--id'), alias: opt('--alias'), trisMax: opt('--tris') ? Number(opt('--tris')) : undefined });
  for (const r of res) console.log(r.status.toUpperCase().padEnd(5), r.id.padEnd(16), r.msg);
  process.exit(res.some((r) => r.status === 'fail') ? 1 : 0);
}
