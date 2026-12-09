// 트라이얼 GLB 공정 비교 실행기 — 예산 측정 + 계약 검수 + 같은 하네스 렌더 + 픽셀 차이를 한 번에 돌리고 표를 채운다 (Claude Code 소유).
//   node train/tools/review/prop-compare/compare.mjs --out <dir> --glb claude=<a.glb> --glb antigravity=<b.glb> [--alias antigravity=prop_sofa] [--id prop_sofa_1]
// 산출: <dir>/compare.md(채워진 표), <dir>/compare.json, <dir>/renders/*.png, renders/stats.json, renders/diff.json
// 이 도구는 사실·측정값만 채운다. '어느 쪽이 더 낫다'는 판정·시각 평가·승인 칸은 비워 둔다(제작자 자기 판정 금지, ChatGPT→사용자).
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { measureGlb, judge } from '../glb-budget.mjs';
import { reviewProp } from './prop-review.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const a = process.argv.slice(2);
const out = resolve(a[a.indexOf('--out') + 1] || '.');
const pairs = (flag) => a.flatMap((x, i) => (x === flag ? [a[i + 1].split(/=(.*)/s).slice(0, 2)] : []));
const glbs = pairs('--glb'); const aliases = Object.fromEntries(pairs('--alias'));
const id = a.includes('--id') ? a[a.indexOf('--id') + 1] : 'prop_sofa_1';
if (glbs.length < 1 || a.indexOf('--out') < 0) { console.error('사용법: compare.mjs --out <dir> --glb 라벨=경로 [--glb 라벨=경로 ...] [--alias 라벨=노드명] [--id prop_sofa_1]'); process.exit(2); }
for (const [, p] of glbs) if (!existsSync(p)) { console.error(`NOT RUN: GLB 없음 ${p}`); process.exit(3); }
const dup = glbs.map(([, p]) => p.replace(/^.*\//, '')).filter((n, i, arr) => arr.indexOf(n) !== i);
if (dup.length) { console.error(`파일 이름이 겹침(캡처 태그 충돌): ${dup.join(', ')} — 이름을 바꿔 복사한 뒤 실행`); process.exit(2); }
const rend = join(out, 'renders'); mkdirSync(rend, { recursive: true });

const rows = glbs.map(([label, p]) => {
  const m = measureGlb(resolve(p)); const verdicts = judge(m, { gpuMb: 6, tris: 1400, draws: 3 });
  const review = reviewProp(resolve(p), { id, alias: aliases[label] });
  return { label, path: p, m, verdicts, review };
});
// 렌더(같은 하네스) — 소프트웨어 GL, 외형 확인용
const cap = spawnSync('node', [join(here, 'capture.cjs'), '--out', rend, ...glbs.map(([l, p]) => { return resolve(p); })], { stdio: 'inherit' });
const tags = glbs.map(([, p]) => p.replace(/^.*\//, '').replace(/\.glb$/, ''));
let diff = null;
if (cap.status === 0 && glbs.length > 1) {
  const dj = join(rend, 'diff.json');
  spawnSync('python3', ['-I', join(here, 'image-diff.py'), rend, ...tags, '--json', dj, '--board', join(out, 'board.png')], { stdio: 'inherit' });
  if (existsSync(dj)) diff = JSON.parse(await import('node:fs').then((f) => f.readFileSync(dj, 'utf8')));
}
const stats = existsSync(join(rend, 'stats.json')) ? JSON.parse((await import('node:fs')).readFileSync(join(rend, 'stats.json'), 'utf8')) : {};

const f = (r) => `${r.m.fileBytes ? (r.m.fileBytes / 1e6).toFixed(2) : '?'} MB`;
const verdict = (r, k) => { const v = r.verdicts.find((x) => x.id === k); return `${v.status === 'pass' ? '통과' : v.status === 'fail' ? '**초과**' : '해당없음'} — ${v.msg}`; };
const lines = [];
lines.push(`# 트라이얼 공정 비교 (자동 채움 — 측정값만)\n\n소품 ID \`${id}\` · 하네스 \`prop-preview.html\`(소프트웨어 GL: **FPS·GPU 미검증**) · 모든 수치 시험값\n`);
lines.push(`| 항목 | ${rows.map((r) => r.label).join(' | ')} |\n| --- | ${rows.map(() => '---').join(' | ')} |`);
const row = (name, fn) => lines.push(`| ${name} | ${rows.map(fn).join(' | ')} |`);
row('GLB', (r) => `\`${r.path.replace(/^.*\//, '')}\` (${f(r)})`);
row('삼각형', (r) => verdict(r, 'tris'));
row('프리미티브(드로콜/개체)', (r) => verdict(r, 'draws'));
row('비압축 GPU 텍스처', (r) => verdict(r, 'gpu'));
row('재질 등급(Three 로드 후 실측)', (r) => { const t = stats[r.path.replace(/^.*\//, '').replace(/\.glb$/, '')]?.game_1080_pitch43?.materials; return t ? t.map((x) => `${x.name.replace('mat_', '')}:${x.type.replace('Mesh', '').replace('Material', '')}`).join(', ') : '(렌더 미실행)'; });
row('Standard 전환 가능', (r) => verdict(r, 'standard'));
row('UV1(라이트맵)', (r) => verdict(r, 'uv1'));
row('텍스처 목록', (r) => r.m.images.map((i) => `${i.name} ${i.w}×${i.h}`).join('<br>'));
row('계약 검수(위치·크기·UV2·final 표기)', (r) => { const bad = r.review.filter((x) => x.status === 'fail'); const warn = r.review.filter((x) => x.status === 'warn'); return `${bad.length ? `**실패 ${bad.length}**: ${bad.map((x) => x.id).join(', ')}` : '통과'}${warn.length ? ` · 경고 ${warn.map((x) => x.id).join(', ')}` : ''}`; });
if (diff) {
  lines.push(`\n## 기준(${tags[0]}) 대비 픽셀 차이 — '다름'의 크기이며 품질 점수가 아니다\n\n| 샷 | 대상 | MAE(/255) | PSNR dB | \\|Δ\\|>16 % | 평균 밝기 Δ |\n| --- | --- | ---: | ---: | ---: | ---: |`);
  for (const [t, per] of Object.entries(diff)) for (const [s, v] of Object.entries(per)) lines.push(`| ${s} | ${t} | ${v.mae} | ${v.psnr_db} | ${v.pct_gt16} | ${v.dL} |`);
}
lines.push('\n## 비워 둔 칸 (검수자가 채우지 않는다)\n\n- 시각·디자인 평가(실루엣, 벨벳 질감, 황동, 터프팅 가독성, 야행열차 톤 일치): 총괄·ChatGPT\n- 최종 승인·채택: 사용자\n');
writeFileSync(join(out, 'compare.md'), lines.join('\n'));
writeFileSync(join(out, 'compare.json'), JSON.stringify({ id, rows: rows.map((r) => ({ label: r.label, path: r.path, measure: r.m, verdicts: r.verdicts, review: r.review })), diff }, null, 1));
console.log(`\nwrote ${join(out, 'compare.md')}`);
process.exit(cap.status === 0 ? 0 : 1);
