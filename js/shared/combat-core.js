'use strict';
/* =========================================================
   COMBAT_CORE — 본편(js/game.js)과 HD-2D(hd2d/js/sim.js)가 공유할 수 있는 전투 규칙
   - DOM·캔버스·Three.js·저장을 참조하지 않는 순수 함수와 상수만 둔다.
   - 값은 본편 game.js(main 97c79f3)의 한마 유지로·철혈·아르카 코드와 같다.
   - 일반 <script> 로 불러오면 전역 COMBAT_CORE, ES 모듈에서는 globalThis.COMBAT_CORE 로 쓴다.
   - 본편 game.js 는 아직 이 파일을 쓰지 않는다(HD2D_PROTOTYPE.md §전환 계획 참고).
   ========================================================= */
const COMBAT_CORE = (() => {
  const DIRV = { d: [0, 1], u: [0, -1], l: [-1, 0], r: [1, 0] };
  const T = {
    HERO_HURT: .25,
    HANMA: { HIT: .06, ATK_END: .3, Q_HIT: .12, Q_END: .42, DASH_SKILL: .2, DASH: .16, INV: .26 },
    IRON: { HIT: [.12, .17], ATK_END: [.36, .46], BLADE_RELEASE: .2, Q_END: .48, DASH_SKILL: .24, INV_SKILL: .29, GUARD: 1.4, PARRY: .22 },
    FENRI: { BITE_HIT: 3 / 14, ROAR_HIT: 3 / 10 },
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /** 직업별 근접 판정 형태 (본편 update() 의 reach/width 식) */
  function meleeShape(jobId, H) {
    const heavy = H.combo === 3;
    if (jobId === 'ironblood') return { reach: 49, width: heavy ? 33 : 26, hit: T.IRON.HIT[+heavy], end: T.IRON.ATK_END[+heavy], heavy };
    return { reach: H.T ? 46 : 40, width: 15, hit: T.HANMA.HIT, end: T.HANMA.ATK_END, heavy };
  }
  /** 각성 상태를 반영한 능력치 (본편 liveStats) */
  function liveStats(jobId, base, H, LEG = {}, powerScale) {
    const s = { ...base };
    if (!H) return s;
    if (jobId === 'arca') { s.atk *= powerScale ? powerScale(H) : 1; return s; }
    if (H.T) {
      if (jobId === 'ironblood') { s.atk *= LEG.doomsday ? 1.7 : 1.35; s.def *= 1.2; return s; }
      s.atk = s.atk * (1.5 + (LEG.moment ? .8 : 0)); s.aspd += 30; s.move += 20;
      if (LEG.moment_s && H.tAwake < 5) s.crit += 30;
    }
    return s;
  }
  /** 초당 각성 자원 소모 (본편 awakenDrain) */
  function awakenDrain(jobId, LEG = {}, arcaDrain) {
    if (jobId === 'arca') return arcaDrain ? arcaDrain(LEG) : 7;
    if (jobId === 'ironblood') return 6 * (LEG.holy_sword ? LEG.holy_sword_s ? .45 : .6 : 1);
    return 5 * (LEG.eternal ? .6 : 1) * (LEG.eternal_s ? .5 : 1) * (LEG.moment ? 1.8 : 1);
  }
  function cdMul(jobId, H, key, LEG, arcaCooldown) {
    if (jobId === 'arca') return arcaCooldown ? arcaCooldown(LEG) : 1;
    return jobId !== 'ironblood' && H.T && key !== 'E' ? .75 : 1;
  }
  /** 몬스터에게 주는 피해. rand 는 [0,1) 난수 함수 */
  function rollDamage(stats, mult, m, canCrit, opt = {}, rand = Math.random) {
    const crit = canCrit && rand() * 100 < stats.crit + (opt.critBonus || 0);
    let raw = stats.atk * mult * (.92 + rand() * .16) * (crit ? stats.critDmg / 100 : 1);
    if (opt.execute && m.hp / m.max < .35) raw *= 2;
    return { dmg: Math.max(1, Math.round(raw * 100 / (100 + m.def * 1.5))), crit };
  }
  /** 아르카와 HD-2D 귀왕은 펜리 필수 페이즈(50%)를 한 번의 큰 타격으로 건너뛸 수 없다. */
  function clampPhaseDamage(jobId, m, dmg, protect = jobId === 'hanma' || jobId === 'arca') {
    if (!protect || !m.boss || !m.ai || m.ai.phase !== 1) return dmg;
    if (m.hp < m.max * .5) return 0;
    return Math.min(dmg, Math.max(1, m.hp - Math.ceil(m.max * .5) + 1));
  }
  /** 영웅이 받는 피해 배율·방어 (본편 hurtHero) */
  function heroDefense(jobId, H, stats, live) {
    let defense = stats.def, reduction = H.T && jobId !== 'arca' ? .75 : 1;
    if (jobId === 'ironblood') { defense = live.def; reduction = (H.T ? .85 : 1) * (H.guard > 0 ? .45 : 1); }
    return { defense, reduction };
  }
  function heroDamage(raw, defense, reduction, rand = Math.random) {
    return Math.max(1, Math.round(raw * (.9 + rand() * .2) * 100 / (100 + defense) * reduction));
  }
  /** 적중 시 각성 자원 획득 (아르카는 ARCA_COMBAT.onHit) */
  function resourceOnHit(jobId, H, power, opt, regen = 0) {
    if (opt.noStack) return;
    const g = 1 + regen / 100;
    if (jobId === 'ironblood') { H.tg = Math.min(100, H.tg + (H.T ? 1 : opt.basic ? 6 : 4) * g); return; }
    H.stack = Math.min(6, H.stack + 1); H.stackT = 1.2;
    if (!H.T) H.tg = Math.min(100, H.tg + (power >= 2 ? 6 : 4) * g);
  }
  /** 전방 상자 판정 (본편 inBox). 보스는 몸통 상자의 가장 가까운 점 기준 */
  function inBox(H, m, reach, half, ox = 0, oy = 0) {
    const [dx, dy] = DIRV[H.dir], hx = H.x + ox, hy = H.y + oy;
    let tx = m.x, ty = m.y, big = 8 * (m.scale - 1);
    if (m.bw) { tx = clamp(hx, m.x - m.bw, m.x + m.bw); ty = clamp(hy, m.y - m.bd, m.y + m.bd); big = 4; }
    const rx = tx - hx, ry = ty - hy;
    const f = rx * dx + ry * dy * 1.15, side = Math.abs(rx * dy - ry * dx);
    return f > -6 - big && f < reach + big && side < half + big;
  }
  const edgeDist = (m, x, y) => Math.hypot(Math.max(0, Math.abs(x - m.x) - (m.bw || 0)), Math.max(0, Math.abs(y - m.y) - (m.bd || 0)) * 1.1);
  /** 파동(검기·장풍) 적중 판정 */
  const waveTouches = (m, w) => m.bw ? edgeDist(m, w.x, w.y) < w.w : Math.hypot(m.x - w.x, m.y - w.y) < w.w + 6 * m.scale;

  return { DIRV, T, meleeShape, liveStats, awakenDrain, cdMul, rollDamage, clampPhaseDamage, heroDefense, heroDamage, resourceOnHit, inBox, edgeDist, waveTouches };
})();
if (typeof globalThis !== 'undefined') globalThis.COMBAT_CORE = COMBAT_CORE;
