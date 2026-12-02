/* =========================================================
   HD-2D v4.7.1 — 업적 카탈로그 및 기록 조회
   - 추후 새로운 업적을 ACHIEVEMENT_CATALOG 또는 registerAchievement()로 쉽게 추가할 수 있다.
   - 기존 획득 기록(HD-2D 저장·본편 쿠폰 기록)은 보존하되, 미획득 상태에서는 절대 자동 해금하지 않는다.
   ========================================================= */

export const ACHIEVEMENT_CATALOG = [
  {
    id: 'hanlim_high',
    name: '한림고등학교',
    desc: '특별 기념 업적',
    hint: '기존 특별 획득 기록이 있을 때 해금됩니다.',
    category: '특별',
    special: true,
    /** 기존 저장·쿠폰 획득 기록만 비파괴적으로 확인한다 (자동 해금 금지) */
    resolveRecord({ save, character, storage }) {
      const direct = save?.achievements?.hanlim_high || character?.achievements?.hanlim_high;
      if (direct) return typeof direct === 'object' ? direct : { unlockedAt: Number(direct) || true };
      if (character?.coupon?.redeemedAt) return { unlockedAt: character.coupon.redeemedAt };
      if (storage) {
        for (const key of ['pxrpg3.save', 'pxrpg3.dev']) {
          try {
            const raw = storage.getItem(key);
            if (!raw) continue;
            const parsed = JSON.parse(raw);
            if (parsed?.coupon?.redeemedAt) return { unlockedAt: parsed.coupon.redeemedAt };
            if (parsed?.achievements?.hanlim_high) {
              const rec = parsed.achievements.hanlim_high;
              return typeof rec === 'object' ? rec : { unlockedAt: Number(rec) || true };
            }
          } catch (e) { /* 손상된 외부 저장 무시 */ }
        }
      }
      return null;
    },
  },
];

/** 추후 새 업적을 등록하는 확장 API */
export function registerAchievement(def) {
  if (!def?.id || ACHIEVEMENT_CATALOG.some(a => a.id === def.id)) return;
  ACHIEVEMENT_CATALOG.push({
    category: '일반',
    special: false,
    ...def,
  });
}

/** 현재 저장 상태를 기준으로 전체 업적 목록과 획득 여부를 평가한다 (자동 해금 없음) */
export function listAchievements({ save = null, character = null, storage = globalThis.localStorage } = {}) {
  return ACHIEVEMENT_CATALOG.map(def => {
    const rec = def.resolveRecord
      ? def.resolveRecord({ save, character, storage })
      : (save?.achievements?.[def.id] || character?.achievements?.[def.id] || null);
    const unlocked = Boolean(rec);
    const unlockedAt = typeof rec === 'object' && typeof rec?.unlockedAt === 'number' ? rec.unlockedAt : null;
    return { ...def, unlocked, unlockedAt };
  });
}
