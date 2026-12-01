/* Base skill coefficients and the actual current build's cooldowns for the skill ledger. */
/* global ITEM_RULES, ARCA_COMBAT, COMBAT_CORE */
import { COMBO, HANMA_POWER } from './berserker.js';
import { SHADOW_POWER } from './shadow.js';

export const AWAKEN_COMBAT = {
  hanma: '공격력 +50%, 공속 +30%, 이동 보너스 +20, 받는 피해 −25%. 투기 소모. 공격 범위와 충격파가 강화됩니다.',
  ironblood: '공격력 +35%, 방어력 +20%, 받는 피해 추가 15% 감소. 전의 소모.',
  arca: '마법 위력 +30%, 범위 +22%. 마력 소모.',
  heukyeong: '공격력 +20%, 이동 보너스 +12. 기본 공격에 분신 타격이 추가되며 그림자를 소모합니다.',
};

export function skillDisplay(sim, character, key, awake) {
  const { job, STATS } = sim;
  const skill = job.skills[key], jobId = job.id;
  const flags = ITEM_RULES.legendFlags(character, job);
  const growth = job.scaleSkill(key, character.lv);
  const phase = Number(awake);
  const view = { damage: '', detail: '', cooldown: skill.cd || 0 };
  let coefficients;
  if (jobId === 'hanma') {
    if (key === 'A') {
      coefficients = COMBO.map(b => b.mult * (awake ? 1.12 : 1));
      view.detail = '각 단계 합계 · 3타 → 5타 → 박수';
    }
    if ('QWE'.includes(key)) coefficients = [HANMA_POWER[key][phase] * growth];
    if (key === 'W') view.detail = '돌진 3회의 합계 · 벽 충돌 추가 피해 별도';
    if (key === 'E') view.detail = '한 방향 3타와 마지막 충격파 합계';
    if (key === 'R') coefficients = [HANMA_POWER.R];
    if ((key === 'Q' || key === 'W') && awake) view.cooldown *= .75;
  } else if (jobId === 'ironblood') {
    if (key === 'A') coefficients = [skill.mult, skill.mult, skill.heavy];
    if (key === 'Q' || key === 'W') coefficients = [skill.mult * growth];
    if (key === 'E') {
      coefficients = [(flags.immortal_guard && flags.immortal_guard_s ? 2.5 : 1.9) * growth];
      view.detail = '정밀 방어 반격';
    }
  } else if (jobId === 'arca') {
    if (skill.mult) coefficients = [skill.mult * growth];
    view.cooldown *= ARCA_COMBAT.cooldown(flags);
  } else if (jobId === 'heukyeong') {
    if (SHADOW_POWER[key]) coefficients = SHADOW_POWER[key].map(x => x * growth);
    if (key === 'E') view.detail = '은신 후 첫 직접 공격에 추가 피해';
  }
  if (coefficients) {
    // Use awake attack whenever the skill lands after transformation.
    const projected = { ...sim.H, T: awake || jobId === 'hanma' && key === 'R', stack: 0 };
    const atk = jobId === 'heukyeong' ? STATS.atk * (awake ? 1.2 : 1)
      : COMBAT_CORE.liveStats(jobId, STATS, projected, flags, ARCA_COMBAT.powerScale).atk;
    const hits = coefficients.map(mult => Math.round(atk * mult).toLocaleString('ko-KR'));
    view.damage = hits.join(' / ');
  }
  return view;
}
