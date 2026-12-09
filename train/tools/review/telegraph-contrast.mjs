// 텔레그래프 대비 계산 — 바닥색 대 경고색의 WCAG 상대휘도 대비와 색각 이상(적/녹) 시뮬레이션 후 대비 (Claude Code 소유).
//   node train/tools/review/telegraph-contrast.mjs [--min 3] [--floor #5a1620,#6b1d2a] [--tele "amber=#ffb15e,gold=#ffd27a"]
// 입력은 '렌더 전 sRGB 색'의 문서 계산이다. 조명·톤매핑·블룸 후 실제 화면 값은 캡처에서 다시 재야 한다(COMBAT_CAR_SPEC §6).
// 색각 시뮬레이션: Machado et al. 2009 (severity 1.0) 선형 RGB 행렬. 진단용 근사이며 의료·접근성 인증이 아니다.
const a = process.argv.slice(2);
const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const MIN = Number(opt('--min', 3));
const FLOORS = opt('--floor', '#5a1620,#6b1d2a,#3a0f18').split(',');
const TELES = Object.fromEntries(opt('--tele', 'red_ff3030=#ff3030,orange_ff8a30=#ff8a30,amber=#ffb15e,gold=#ffd27a,paleGold=#fff1c4').split(',').map((s) => s.split('=')));

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toLin = (rgb) => rgb.map(lin);
const lum = (l) => 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
const ratio = (l1, l2) => { const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1]; return (hi + 0.05) / (lo + 0.05); };
const MATS = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
};
const sim = (l, m) => m.map((r) => Math.min(1, Math.max(0, r[0] * l[0] + r[1] * l[1] + r[2] * l[2])));

let worst = Infinity;
console.log(`최소 대비 기준 ${MIN}:1 (WCAG 비텍스트 대비 3:1을 시험 기준으로 차용)\n`);
console.log('바닥'.padEnd(10), '경고색'.padEnd(16), Object.keys(MATS).map((k) => k.padEnd(8)).join(' '), '판정');
for (const f of FLOORS) {
  for (const [name, h] of Object.entries(TELES)) {
    const rs = Object.values(MATS).map((m) => ratio(lum(sim(toLin(hex(h)), m)), lum(sim(toLin(hex(f)), m))));
    const min = Math.min(...rs); worst = Math.min(worst, min);
    console.log(f.padEnd(10), `${name} ${h}`.padEnd(16), rs.map((r) => r.toFixed(2).padEnd(8)).join(' '), min >= MIN ? '통과' : '미달');
  }
}
process.exit(0);
