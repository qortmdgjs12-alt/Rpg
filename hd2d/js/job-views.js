/* =========================================================
   직업별 표현 어댑터 (HD-2D 쪽) — 로직은 sim.js, 수치는 본편 JOBS.
   새 직업(예: 흑영)은 여기 항목 하나 + sim 의 직업 분기(또는 본편식 *_COMBAT 모듈)로 확장한다.
   ========================================================= */
/* global JOBS, DATA */
const C = { };
export const JOB_VIEW = {
  hanma: {
    aura: ['#ffd27a', '#ff6a2a', '#c02a1a'], smoke: '#2a0406', light: 0xff3a1a, ghost: [2.2, .25, .15], ghostN: [.8, .85, 1.2],
    sil: '#e8b860', crack: '#ff4a1a', column: '#ff3a1a', hit: { n: ['#ffffff', '#ffd27a', '#c08a44'], t: ['#fff0c0', '#ff7a2a', '#c02a1a'] },
    icon: (k, T) => k === 'A' ? 'icon.equip.weapon' : `icon.skill.${k.toLowerCase()}_${T ? 't' : 'n'}`,
    bar: ['#7a1a10', '#e0562a'], awakeWord: '해방', edge: [.45, .03, .02],
  },
  ironblood: {
    aura: ['#fff3bb', '#f1c66c', '#c99e48'], smoke: '#3a2a10', light: 0xffd27a, ghost: [2.2, 1.8, .9], ghostN: [.9, 1.1, 1.2],
    sil: '#bfe0ea', crack: '#e8b656', column: '#ffd27a', hit: { n: ['#ffffff', '#b9e2e8', '#6a8a98'], t: ['#fff6d9', '#f1cf79', '#a67d35'] },
    icon: (k, T) => `icon.skill.ironblood.${k.toLowerCase()}_${T ? 't' : 'n'}`,
    bar: ['#3a5a6a', '#9dd4dd'], barT: ['#a67d35', '#ffe08a'], awakeWord: '각성', edge: [.2, .15, .04],
  },
  arca: {
    aura: ['#ede6ff', '#ba92f7', '#7242ba'], smoke: '#1a0a2a', light: 0xa070ff, ghost: [1.2, .8, 2.4], ghostN: [.9, .8, 1.4],
    sil: '#c8a8ff', crack: '#b38bf1', column: '#a070ff', hit: { n: ['#ffffff', '#c8a8ff', '#7242ba'], t: ['#ffffff', '#e0c8ff', '#9a62ea'] },
    icon: (k, T) => `icon.skill.arca.${k.toLowerCase()}_${T ? 't' : 'n'}`,
    bar: ['#3a1a6a', '#b38bf1'], awakeWord: '초월', edge: [.22, .08, .38],
  },
  // 흑영: 본편 카탈로그에 준비 중으로 등록됨. 시트·스킬이 들어오면 이 항목과 sim 분기를 채운다.
  heukyeong: {
    aura: ['#c0c8d8', '#4a5a7a', '#0a0e18'], smoke: '#05070c', light: 0x6a7aa0, ghost: [.4, .5, .9], ghostN: [.4, .5, .9],
    sil: '#8a9ab8', crack: '#4a5a7a', column: '#4a5a7a', hit: { n: ['#ffffff', '#a0b0d0', '#2a3450'], t: ['#ffffff', '#c0c8e8', '#4a5a7a'] },
    icon: () => 'icon.equip.weapon', bar: ['#1a2030', '#6a7aa0'], awakeWord: '각성', edge: [.06, .08, .16],
  },
};
export const jobView = id => JOB_VIEW[id] || JOB_VIEW.hanma;
void C;
