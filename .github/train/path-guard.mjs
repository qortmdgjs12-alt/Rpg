import { execFileSync } from 'node:child_process';

const baseline = '09236902c049ffe4f065575c810dc7192a587448';
const allowedRoots = ['docs/train/', 'train/', 'assets/train/', '.github/train/', '.claude/skills/'];
const allowedFiles = new Set([
  'AGENTS.md',
  'CLAUDE.md',
  'TEAM_WORKFLOW.md',
  '.github/workflows/train-phase0.yml',
]);

const diffOptions = ['diff', '--name-only', '--no-renames', '-z'];
const refs = process.argv.includes('--staged') ? ['--cached', baseline] : [baseline, 'HEAD'];
const paths = execFileSync('git', [...diffOptions, ...refs, '--'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);
const violations = paths.filter(path =>
  !allowedFiles.has(path) && !allowedRoots.some(prefix => path.startsWith(prefix))
);

if (violations.length) {
  console.error('Night Express touched protected paths:');
  for (const path of violations) console.error(JSON.stringify(path));
  process.exitCode = 1;
} else {
  console.log('Night Express path guard passed against ' + baseline);
}
