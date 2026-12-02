/* HD-2D 귀왕 전투. 좌표와 판정만 관리하며 시트·카메라·메시는 뷰에서 처리한다. */
/* global JOBS, COMBAT_CORE */
const base = () => JOBS.get('hanma');
export const HANMA_BUILDS = ['eternal', 'thousand', 'cleave', 'moment'];
export const ULT_COST = 40;
export const ULT_CD = 35;
const ULT_MIN = 55;
export const COMBO = [
  { hits: [.07, .14, .21], end: .33, reach: 43, width: 17, mult: 1, kb: 45 },
  { hits: [.05, .105, .16, .215, .27], end: .39, reach: 46, width: 22, mult: 1.2, kb: 75 },
  { hits: [.23], end: .47, reach: 53, width: 24, mult: 1.75, kb: 224 },
];
// Base coefficient before gear effects; shared by damage and the skill ledger.
export const HANMA_POWER = { Q: [2.65, 3.5], W: [1.9, 2.6], E: [1.22, 1.64], R: 4.2 };
export const TIMING = { Q: [.24, .62], W: [.10, .83], E: [.83, 1.05], R: [1.04, 1.58] };
export const ULT_CUTIN = [.04, .48];
export const ULT_LEAP = .50;
export const ULT_REVEAL = 1.25;
export const DASH_STAGES = [[.10, .235, 315], [.31, .455, 375], [.53, .705, 445]];
export const BARRAGE = { start: .11, step: .06 };
const TURNS = ['u', 'r', 'd', 'l'];
export const visibleAwake = H => H.T && (H.action?.key !== 'R' || H.t >= ULT_REVEAL);
export function hanmaJob() {
  const j = base();
  const skill = (key, name, desc, props = {}) => ({ ...j.skills[key], name, desc, ...props });
  return {
    ...j, awakenMin: ULT_MIN,
    skills: {
      P: skill('P', j.epithet, '공격 적중 시 투기와 강타 중첩을 얻습니다. 6중첩에서 기본 공격에 충격파가 추가됩니다.'),
      A: skill('A', '폭쇄연격', '3연타 → 5연타 → 양손 박수. 공격 중 다음 입력을 예약할 수 있습니다.'),
      Q: skill('Q', '붕괴타격 — 갈(喝)', '정권을 한 번 뻗어 전방 지면과 적을 붕괴시킵니다.', { cd: 4.6 }),
      W: skill('W', '귀신삼격', '어깨 → 박치기 → 전신 강타로 세 번 돌진합니다.', { cd: 6 }),
      E: skill('E', '사방멸격', '네 방향에 각각 3연타 후 원형 충격파. 해제 가능한 광폭화를 끕니다.', { cd: 10 }),
      R: skill('R', '혈염폭발', 'Lv.10 · 투기 55 이상(40 소모) · 재사용 35초. 도약해 지면을 강타하고 각성합니다. 다시 눌러 해제.', { cd: ULT_CD }),
    },
  };
}
const { DIRV, edgeDist } = globalThis.COMBAT_CORE;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createBerserker({ hero, state, flags, stats, job, aim, hit, free, emit, later, wave, shake, release }) {
  function start(key) {
    const H = hero(), S = state();
    if (key === 'R') {
      if (H.action?.key === 'R') return;
      if (H.T) { endAwake(); return; }
      if (S.lv < job().unlock.R) return emit('toast', { text: 'Lv.10부터 혈염폭발을 사용할 수 있어요' });
      if (H.ultCd > 0) return emit('toast', { text: `혈염폭발 준비 중 (${Math.ceil(H.ultCd)}초)` });
      if (H.tg < ULT_MIN) return emit('toast', { text: `투기 부족 (${ULT_MIN} 필요)` });
    } else if (H.cd[key] > 0) return;
    if (H.stun > 0) return;
    if (H.action || H.st === 'dash') {
      if (key !== 'R') H.queue = key;
      return;
    }
    aim(key === 'R' ? 160 : key === 'Q' || key === 'W' ? 122 : 90);
    if (key === 'A') {
      H.combo = (H.comboT > 0 ? H.combo % 3 : 0) + 1;
      H.comboT = .95;
    }
    const [dx, dy] = DIRV[H.dir];
    const a = { key, dx, dy, x: H.x, y: H.y, T: H.T || key === 'R', dir: H.dir,
      credited: new Set(), wallsApplied: new Set(), beat: -1, stage: -1, motionStage: 0, empowered: H.stack >= 6 };
    H.action = a; H.st = { A: 'atk', Q: 'q', W: 'chargeHero', E: 'e', R: 'meteor' }[key];
    H.t = 0; H.hitDone = false; H.vx = H.vy = 0;
    if (key === 'A') emit('swing', { combo: H.combo });
    else emit('skill', { k: key, job: 'hanma' });
    if ('QWE'.includes(key)) H.cd[key] = job().skills[key].cd * (H.T && key !== 'E' ? .75 : 1);
    if (key === 'W') emit('berserkWindup', { x: a.x, y: a.y, key, T: a.T });
    if (key === 'R') {
      H.tg -= ULT_COST; H.ultCd = ULT_CD; H.inv = TIMING.R[1] + .05;
      emit('ultCooldown', { seconds: ULT_CD });
      let target = null, nearest = 150;
      for (const m of S.mons) {
        const d = edgeDist(m, a.x, a.y);
        if (!m.dead && d < nearest) { nearest = d; target = m; }
      }
      const tx = target ? target.x - (target.boss ? dx * 30 : 0) : a.x + dx * 64;
      const ty = target ? target.y - (target.boss ? dy * 18 : 0) : a.y + dy * 56;
      const length = Math.hypot(tx - a.x, ty - a.y) || 1;
      const travel = Math.min(92, length);
      for (let d = 0; d <= travel; d = Math.min(d + .8, travel)) {
        const x = a.x + (tx - a.x) * d / length, y = a.y + (ty - a.y) * d / length;
        if (!free(x, y, 5, 4, H)) break;
        a.tx = x; a.ty = y;
        if (d === travel) break;
      }
      a.tx ??= a.x; a.ty ??= a.y;
      S.dark = Math.max(S.dark, .5);
      emit('berserkWindup', { x: a.x, y: a.y, tx: a.tx, ty: a.ty, key, T: true });
    }
  }

  function endAwake() {
    const H = hero();
    H.T = false;
    emit('awake', { on: false });
  }

  function line(a, mult, turn = 0, reach = 90, width = 12, once = new Set(), origin = hero()) {
    const angle = Math.atan2(a.dy, a.dx) + turn;
    const dx = Math.cos(angle), dy = Math.sin(angle), v = 240;
    wave({ x: origin.x + a.dx * 3, y: origin.y + a.dy * 3, vx: dx * v, vy: dy * v,
      t: 0, life: reach / v, w: width, once, mult, physical: true, awaken: a.T }, origin);
  }

  function contact(a, m, mult, power, kb, opt = {}) {
    const H = hero();
    const x = opt.radial ? m.x - H.x : a.dx, y = opt.radial ? m.y - H.y : a.dy;
    const len = Math.hypot(x, y) || 1;
    return hit(m, mult, power, kb, x / len, y / len, true, opt);
  }

  function strikes(a, reach, width, mult, kb, power, opt = {}) {
    const H = hero();
    for (const m of state().mons) {
      if (m.dead || !COMBAT_CORE.inBox(H, m, reach, width)) continue;
      if (opt.sector) {
        const dx = m.x - H.x, dy = m.y - H.y;
        const forward = dx * a.dx + dy * a.dy, lateral = Math.abs(dx * a.dy - dy * a.dx);
        if (forward <= 0 || forward < lateral || (forward === lateral && a.dy !== 0)) continue;
      }
      if (!pathClear(H.x, H.y, m.x, m.y)) continue;
      if (contact(a, m, mult, power, kb, { ...opt, noStack: a.credited.has(m) })) a.credited.add(m);
    }
  }

  function basic(a, index) {
    const H = hero(), b = COMBO[H.combo - 1], L = flags();
    const heavy = H.combo === 3, hand = heavy ? 0 : index % 2 ? 1 : -1;
    const mult = b.mult * (a.T ? 1.12 : 1) * (L.thousand ? 1.6 : 1) / b.hits.length;
    strikes(a, b.reach + (a.T ? 9 : 0), b.width + (a.T ? 5 : 0), mult,
      heavy ? b.kb : b.kb / b.hits.length, heavy ? 2 : 1,
      { basic: true, fixedBoss: true, meleeBeat: true, impactStop: heavy ? 8 : 1, squash: heavy ? .55 : .12 });
    emit('fist', { x: H.x + a.dx * 20 - a.dy * hand * 5, y: H.y + a.dy * 15 + a.dx * hand * 5,
      dir: H.dir, T: a.T, heavy, hand, combo: H.combo });
    if (heavy) impact(a, H.x + a.dx * 21, H.y + a.dy * 16, a.T ? 39 : 30, 'combo');
    if (index === 0 && (a.empowered || (heavy && L.cleave))) {
      line(a, a.empowered ? .83 : .72, 0, a.T ? 102 : 78, L.cleave_s ? 17 : 12);
    }
  }

  function pathClear(x, y, tx, ty) {
    const steps = Math.ceil(Math.hypot(tx - x, ty - y) / .8);
    for (let i = 1; i < steps; i++) {
      if (!free(x + (tx - x) * i / steps, y + (ty - y) * i / steps, 0, 0)) return false;
    }
    return true;
  }

  function fissure(a) {
    const H = hero(), S = state(), L = flags();
    const n = (a.T ? 7 : 5) + (L.cleave ? 3 : 0);
    const width = a.T ? 28 : 19, step = a.T ? 17 : 14;
    const map = S.map, cells = [];
    const flurry = L.thousand, execute = !flurry && L.moment && a.T;
    const hits = flurry ? 8 : execute ? 3 : 1;
    const mult = HANMA_POWER.Q[Number(a.T)] * job().scaleSkill('Q', S.lv) * (execute ? 1.2 : 1) / hits;
    const valid = () => hero() === H && !H.dead && S.map === map;
    impact(a, H.x + a.dx * 16, H.y + a.dy * 14, a.T ? 62 : 47, 'gal');
    for (let i = 0; i < n; i++) {
      const x = H.x + a.dx * (14 + i * step), y = H.y + a.dy * (12 + i * step * .85);
      if (!pathClear(H.x, H.y, x, y) || !free(x, y, 0, 0)) break;
      cells.push({ x, y });
      const crack = () => { if (valid()) emit('colBurst', { x, y, i, T: a.T }); };
      if (i) later(i * .035, crack); else crack();
    }
    for (const m of S.mons) {
      const forward = (m.x - H.x) * a.dx + (m.y - H.y) * a.dy;
      if (m.dead || (!m.boss && forward <= 0) || !cells.some(p => edgeDist(m, p.x, p.y) < width) || !pathClear(H.x, H.y, m.x, m.y)) continue;
      const opt = { execute, collapse: true, fixedBoss: true, squash: .58 };
      if (!contact(a, m, mult, 3, hits === 1 ? 265 : 0, opt)) continue;
      for (let j = 1; j < hits; j++) later(j * (flurry ? .045 : .085), () => {
        if (valid() && S.mons.includes(m) && cells.some(p => edgeDist(m, p.x, p.y) < width + 24 && pathClear(p.x, p.y, m.x, m.y))) {
          const last = j === hits - 1;
          contact(a, m, mult, last ? 3 : 0, last ? 265 : 0, { ...opt, impactStop: last ? 4 : 0, noStack: true });
        }
      });
    }
    if (L.cleave && cells.length) {
      const turns = L.cleave_s ? [-.23, 0, .23] : [0], seen = new Set();
      for (const turn of turns) line(a, 1.05, turn, 138, L.cleave_s ? 17 : 12, seen, cells.at(-1));
    }
  }

  function impact(a, x, y, radius, kind) {
    emit('berserkImpact', { x, y, radius, kind, T: a.T });
    shake(kind === 'meteor' ? 10 : radius > 28 ? 6 : 3);
    if (state().settings.fx !== 1) {
      state().hitstop = Math.max(state().hitstop, kind === 'meteor' ? 14 : kind === 'combo' ? 8 : kind === 'launch' ? 0 : 5);
    }
  }

  function charge(a, dt, stage) {
    const H = hero(), [, , speed] = DASH_STAGES[stage];
    H.inv = Math.max(H.inv, .08);
    const step = speed * dt * (a.T ? 1.14 : 1), slices = Math.ceil(step / .8);
    for (let i = 0; i < slices; i++) {
      const nx = H.x + a.dx * step / slices, ny = H.y + a.dy * step / slices * .85;
      if (!free(nx, ny, 5, 4, H)) {
        impact(a, H.x + a.dx * 7, H.y + a.dy * 7, 22, 'wall');
        a.stopped = true;
        return;
      }
      H.x = nx; H.y = ny;
      for (const m of state().mons) {
        if (m.dead || a.touched.has(m) || !COMBAT_CORE.inBox(H, m, a.T ? 29 : 23, a.T ? 23 : 18)) continue;
        if (!pathClear(H.x, H.y, m.x, m.y)) continue;
        const mult = HANMA_POWER.W[Number(a.T)] * job().scaleSkill('W', state().lv) * [.28, .32, .40][stage];
        const opt = { fixedBoss: true, bossStun: !a.credited.has(m) && .23, noStack: a.credited.has(m), squash: .30 };
        if (!contact(a, m, mult, stage === 2 ? 3 : 2, [110, 150, 250][stage], opt)) continue;
        a.touched.add(m); a.credited.add(m);
        if (!m.boss) m.wallImpact = { a, t: .45, mult: a.T ? 1.2 : .8 };
        impact(a, m.x, m.y, a.T ? 35 : 26, 'charge');
      }
    }
    if (Math.floor(H.t * 30) !== Math.floor((H.t - dt) * 30)) emit('ghost', { x: H.x, y: H.y });
  }

  function wallImpact(m, dt, ox, oy, dx, dy) {
    const w = m.wallImpact;
    if (!w) return;
    w.t -= dt;
    if (w.t <= 0 || m.dead) { m.wallImpact = null; return; }
    if (Math.abs(m.x - ox - dx) + Math.abs(m.y - oy - dy) < .1) return;
    m.wallImpact = null;
    if (w.a.wallsApplied.has(m)) return;
    w.a.wallsApplied.add(m);
    if (contact(w.a, m, w.mult, 2, 0, { noStack: true })) impact(w.a, m.x, m.y, 24, 'wall');
  }

  function barrage(a, beat) {
    const H = hero();
    H.dir = TURNS[(TURNS.indexOf(a.dir) + Math.floor(beat / 3)) % 4];
    [a.dx, a.dy] = DIRV[H.dir];
    const mult = HANMA_POWER.E[Number(a.T)] * job().scaleSkill('E', state().lv) * .72 / 3;
    strikes(a, a.T ? 65 : 51, a.T ? 33 : 29, mult, 0, 1,
      { sector: true, dispelRage: true, fixedBoss: true, meleeBeat: true, impactStop: 1, squash: .13 });
    const hand = beat % 3 === 1 ? 1 : -1;
    emit('fist', { x: H.x + a.dx * 21 - a.dy * hand * 6, y: H.y + a.dy * 17 + a.dx * hand * 6,
      dir: H.dir, T: a.T, hand, combo: 2 });
  }

  function radial(a, meteor) {
    const H = hero(), S = state(), radius = meteor ? 108 : a.T ? 89 : 72;
    if (meteor) {
      H.T = true; H.tAwake = 0;
      S.dark = .8;
      if (S.settings.fx !== 1) S.slowT = .18;
    }
    impact(a, H.x, H.y, radius, meteor ? 'meteor' : 'stomp');
    for (const m of S.mons) {
      if (m.dead || edgeDist(m, H.x, H.y) >= radius || !pathClear(H.x, H.y, m.x, m.y)) continue;
      const mult = meteor ? HANMA_POWER.R : HANMA_POWER.E[Number(a.T)] * job().scaleSkill('E', S.lv) * .28;
      if (!contact(a, m, mult, meteor ? 4 : 2, meteor ? 380 : 90,
        { radial: true, dispelRage: !meteor, fixedBoss: true, noStack: a.credited.has(m), squash: meteor ? .6 : .36 })) continue;
      if (!m.boss && !meteor) {
        m.fear = a.T ? 2.1 : 1.65;
        m.stun = Math.max(m.stun, a.T ? 1.15 : .9);
      }
    }
  }

  function tick(dt) {
    const H = hero(), a = H.action;
    const b = a.key === 'A' ? COMBO[H.combo - 1] : null;
    const [strike, end] = b ? [b.hits[0], b.end] : TIMING[a.key];
    const was = H.t;
    const sp = b ? (1 + (stats().aspd + (flags().thousand ? 25 : 0)) / 100) : 1;
    H.t += dt * sp;
    if (b) {
      while (a.beat + 1 < b.hits.length && H.t >= b.hits[a.beat + 1]) basic(a, ++a.beat);
    } else if (a.key === 'W') {
      const stage = DASH_STAGES.findIndex(([start, stop]) => H.t >= start && H.t < stop);
      a.charging = stage >= 0;
      if (stage >= 0) a.motionStage = stage;
      else if (a.stage < DASH_STAGES.length - 1) {
        const next = a.stage + 1;
        if (H.t >= DASH_STAGES[next][0] - .06) a.motionStage = next;
      }
      if (a.charging) {
        if (a.stage !== stage) {
          a.stage = stage; a.stopped = false; a.touched = new Set();
          if (stage) aim(88);
          [a.dx, a.dy] = DIRV[H.dir];
          emit('berserkDash', { x: H.x, y: H.y, stage, T: a.T });
        }
        if (!a.stopped) charge(a, dt, stage);
      }
    } else if (a.key === 'E') {
      while (a.beat < 11 && H.t >= BARRAGE.start + (a.beat + 1) * BARRAGE.step) barrage(a, ++a.beat);
    } else if (a.key === 'R') {
      if (was < ULT_LEAP && H.t >= ULT_LEAP) impact(a, a.x, a.y, 34, 'launch');
      if (H.t >= ULT_LEAP && !H.hitDone) {
        const p = clamp((H.t - ULT_LEAP) / (strike - ULT_LEAP), 0, 1);
        const nx = a.x + (a.tx - a.x) * p, ny = a.y + (a.ty - a.y) * p;
        if (!a.stopped && free(nx, ny, 5, 4, H)) { H.x = nx; H.y = ny; }
        else a.stopped = true;
        if (Math.floor(H.t * 24) !== Math.floor(was * 24)) emit('ghost', { x: H.x, y: H.y });
      }
      if (was < ULT_REVEAL && H.t >= ULT_REVEAL && H.T) emit('awake', { on: true });
    }
    if (!H.hitDone && H.t >= strike) {
      H.hitDone = true;
      if (a.key === 'Q') fissure(a);
      if (a.key === 'E' || a.key === 'R') radial(a, a.key === 'R');
    }
    if (H.t >= end) {
      if (b) H.comboT = .72;
      H.action = null; H.st = 'idle'; release();
    }
  }

  function onHit(power, opt) {
    if (opt.noStack) return;
    const H = hero(), L = flags();
    H.stack = Math.min(6, H.stack + 1); H.stackT = 4.5;
    const gain = H.T ? (L.eternal && opt.basic ? 3 : 0) : power >= 2 ? 6 : 4;
    H.tg = Math.min(100, H.tg + gain * (1 + (stats().tgRegen || 0) / 100));
    if (L.thousand_s && opt.basic && ++H.hits % 15 === 0) {
      const [dx, dy] = DIRV[H.dir];
      line({ dx, dy, T: H.T }, 1.5, 0, 145);
    }
  }

  function onKill() {
    const H = hero(), L = flags();
    if (H.T && L.eternal_s) H.tg = Math.min(100, H.tg + 10);
    if (H.T && L.moment_s) H.cd.Q = 0;
  }

  return { start, tick, endAwake, wallImpact, onHit, onKill };
}
