/* HD-2D 귀왕 전투. 좌표와 판정만 관리하며 시트·카메라·메시는 뷰에서 처리한다. */
/* global JOBS, COMBAT_CORE */
const base = () => JOBS.get('hanma');
export const HANMA_BUILDS = ['eternal', 'thousand', 'cleave', 'moment'];
export const ULT_COST = 40;
export const ULT_CD = 35;
const ULT_MIN = 55;
export const COMBO = [
  { hit: .105, end: .30, reach: 43, width: 17, mult: 1, kb: 45 },
  { hit: .135, end: .34, reach: 46, width: 22, mult: 1.2, kb: 75 },
  { hit: .195, end: .44, reach: 53, width: 24, mult: 1.75, kb: 224 },
];
export const TIMING = { Q: [.24, .62], W: [.15, .48], E: [.28, .55], R: [.64, .96] };
export function hanmaJob() {
  const j = base();
  const skill = (key, name, desc, props = {}) => ({ ...j.skills[key], name, desc, ...props });
  return {
    ...j, awakenMin: ULT_MIN,
    skills: {
      P: skill('P', j.epithet, '공격 적중 시 투기와 강타 중첩을 얻습니다. 6중첩에서 기본 공격에 충격파가 추가됩니다.'),
      A: skill('A', '폭쇄격', '복부 강타 · 팔꿈치 · 주먹. 세 번째 타격으로 적을 날립니다.'),
      Q: skill('Q', '천붕파쇄권', '전방을 연쇄 파괴하고 적을 날립니다. 해방 중 균열이 넓고 깊어집니다.', { cd: 4.6 }),
      W: skill('W', '귀신충각', '경로의 적을 박치기로 압축해 날립니다. 벽에 부딪힌 적에게 추가 피해.', { cd: 6 }),
      E: skill('E', '절대강자의 위압', '지면을 내리찍어 공포와 기절을 부여하고 해제 가능한 광폭화를 끕니다.', { cd: 10 }),
      R: skill('R', '귀신강림: 천지멸살', 'Lv.10 · 투기 55 이상(40 소모) · 재사용 35초. 도약 후 지면을 강타하고 해방을 유지합니다. 다시 눌러 해제.', { cd: ULT_CD }),
    },
  };
}
const { DIRV, edgeDist } = globalThis.COMBAT_CORE;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createBerserker({ hero, state, flags, stats, job, aim, hit, free, dispel, emit, later, wave, shake, release }) {
  function start(key) {
    const H = hero(), S = state();
    if (key === 'R') {
      if (H.action?.key === 'R') return;
      if (H.T) { endAwake(); return; }
      if (S.lv < job().unlock.R) return emit('toast', { text: 'Lv.10부터 귀신강림을 사용할 수 있어요' });
      if (H.ultCd > 0) return emit('toast', { text: `귀신강림 준비 중 (${Math.ceil(H.ultCd)}초)` });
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
    const a = { key, dx, dy, x: H.x, y: H.y, T: H.T || key === 'R', once: new Set() };
    H.action = a; H.st = { A: 'atk', Q: 'q', W: 'chargeHero', E: 'e', R: 'meteor' }[key];
    H.t = 0; H.hitDone = false; H.vx = H.vy = 0;
    if (key === 'A') emit('swing', { combo: H.combo });
    else emit('skill', { k: key, job: 'hanma' });
    if ('QWE'.includes(key)) H.cd[key] = job().skills[key].cd * (H.T && key !== 'E' ? .75 : 1);
    if (key === 'W') emit('berserkWindup', { x: a.x, y: a.y, key, T: a.T });
    if (key === 'R') {
      H.tg -= ULT_COST; H.ultCd = ULT_CD; H.inv = 1.05;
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
      for (let d = 0; d <= travel; d = Math.min(d + 3, travel)) {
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
      t: 0, life: reach / v, w: width, once, mult, physical: true, awaken: a.T });
  }

  function contact(a, m, mult, power, kb, opt = {}) {
    const H = hero();
    const x = opt.radial ? m.x - H.x : a.dx, y = opt.radial ? m.y - H.y : a.dy;
    const len = Math.hypot(x, y) || 1;
    return hit(m, mult, power, kb, x / len, y / len, true, opt);
  }

  function basic(a) {
    const H = hero(), b = COMBO[H.combo - 1], L = flags();
    const heavy = H.combo === 3, empowered = H.stack >= 6;
    const reach = b.reach + (a.T ? 9 : 0), width = b.width + (a.T ? 5 : 0);
    for (const m of state().mons) {
      if (!COMBAT_CORE.inBox(H, m, reach, width)) continue;
      const mult = b.mult * (a.T ? 1.12 : 1);
      if (!contact(a, m, mult, heavy ? 2 : 1, b.kb, { basic: true })) continue;
      if (!m.boss) m.press = Math.max(m.press, heavy ? .43 : .18);
      if (L.thousand) contact(a, m, mult * .6, 1, 0, { basic: true });
    }
    emit('fist', { x: H.x + a.dx * 20, y: H.y + a.dy * 15, dir: H.dir, T: a.T, heavy, combo: H.combo });
    if (heavy) impact(a, H.x + a.dx * 21, H.y + a.dy * 16, a.T ? 29 : 22, 'combo');
    if (empowered || (heavy && L.cleave)) line(a, empowered ? .83 : .72, 0, a.T ? 102 : 78, L.cleave_s ? 17 : 12);
  }

  function fissure(a) {
    const H = hero(), L = flags(), s = job().scaleSkill('Q', state().lv);
    const n = (a.T ? 7 : 5) + (L.cleave ? 3 : 0);
    const width = a.T ? 28 : 19, step = a.T ? 17 : 14;
    const x = H.x, y = H.y, actionMap = state().map;
    const variant = L.thousand ? 'flurry' : L.moment && a.T ? 'execute' : null;
    for (let i = 0; i < n; i++) {
      const cx = x + a.dx * (14 + i * step), cy = y + a.dy * (12 + i * step * .85);
      if (!free(cx, cy, 0, 0)) break;
      const edge = i === n - 1 || !free(cx + a.dx * step, cy + a.dy * step * .85, 0, 0);
      const erupt = () => {
        if (hero() !== H || H.dead || state().map !== actionMap) return;
        emit('colBurst', { x: cx, y: cy, i, T: a.T });
        shake(a.T ? 5 : 3.5);
        if (edge && L.cleave) {
          const turns = L.cleave_s ? [-.23, 0, .23] : [0], seen = new Set();
          for (const turn of turns) line(a, 1.05, turn, 138, L.cleave_s ? 17 : 12, seen, { x: cx, y: cy });
        }
        for (const m of state().mons) {
          if (m.dead || a.once.has(m) || edgeDist(m, cx, cy) >= width) continue;
          const hits = variant === 'flurry' ? 8 : variant === 'execute' ? 3 : 1;
          const mult = (a.T ? 3.5 : 2.65) * s * (variant === 'execute' ? 1.2 : 1) / hits;
          if (!contact(a, m, mult, 3, hits === 1 ? 265 : 0, { execute: variant === 'execute' })) continue;
          a.once.add(m);
          for (let j = 1; j < hits; j++) later(j * (hits === 8 ? .045 : .085), () => {
            if (hero() === H && !H.dead && state().mons.includes(m) && edgeDist(m, cx, cy) < width + 24) {
              contact(a, m, mult, j === hits - 1 ? 3 : 0, j === hits - 1 ? 265 : 0, { execute: variant === 'execute', noStack: true });
            }
          });
        }
      };
      if (i) later(i * .05, erupt); else erupt();
    }
  }

  function impact(a, x, y, radius, kind) {
    emit('berserkImpact', { x, y, radius, kind, T: a.T });
    shake(kind === 'meteor' ? 10 : radius > 28 ? 6 : 3);
    if (state().settings.fx !== 1) {
      state().hitstop = Math.max(state().hitstop, kind === 'meteor' ? 14 : kind === 'combo' ? 4 : 6);
    }
  }

  function charge(a, dt) {
    const H = hero(), speed = a.T ? 460 : 395;
    H.inv = Math.max(H.inv, .08);
    const step = speed * dt, slices = Math.ceil(step / 3);
    for (let i = 0; i < slices; i++) {
      const nx = H.x + a.dx * step / slices, ny = H.y + a.dy * step / slices * .85;
      if (!free(nx, ny, 5, 4, H)) {
        impact(a, H.x + a.dx * 7, H.y + a.dy * 7, 22, 'wall');
        a.stopped = true; return;
      }
      H.x = nx; H.y = ny;
      for (const m of state().mons) {
        if (a.once.has(m) || !COMBAT_CORE.inBox(H, m, a.T ? 29 : 22, a.T ? 23 : 18)) continue;
        if (!contact(a, m, (a.T ? 2.6 : 1.9) * job().scaleSkill('W', state().lv), 3, 320)) continue;
        a.once.add(m);
        if (!m.boss) { m.press = .68; m.wallImpact = { a, t: .45, mult: a.T ? 1.2 : .8 }; }
        impact(a, m.x, m.y, a.T ? 37 : 27, 'charge');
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
    if (contact(w.a, m, w.mult, 2, 0, { noStack: true })) impact(w.a, m.x, m.y, 24, 'wall');
  }

  function radial(a, meteor) {
    const H = hero(), S = state(), radius = meteor ? 108 : a.T ? 89 : 72;
    if (meteor) {
      H.T = true; H.tAwake = 0;
      emit('awake', { on: true });
      S.dark = .8; if (S.settings.fx !== 1) S.slowT = .18;
    }
    impact(a, H.x, H.y, radius, meteor ? 'meteor' : 'stomp');
    for (const m of S.mons) {
      if (edgeDist(m, H.x, H.y) >= radius || m.phaseLock || m.invuln > 0) continue;
      const mult = (meteor ? 4.2 : a.T ? 1.64 : 1.22) * (meteor ? 1 : job().scaleSkill('E', S.lv));
      if (!contact(a, m, mult, meteor ? 4 : 2, meteor ? 380 : 90, { radial: true })) continue;
      if (!meteor && m.rage && !m.dead) dispel(m);
      if (!m.boss && !meteor) {
        m.press = .8; m.fear = a.T ? 2.1 : 1.65;
        m.stun = Math.max(m.stun, a.T ? 1.15 : .9);
      }
    }
  }

  function tick(dt) {
    const H = hero(), a = H.action;
    const b = a.key === 'A' ? COMBO[H.combo - 1] : null;
    const [strike, end] = b ? [b.hit, b.end] : TIMING[a.key];
    const was = H.t;
    const sp = b ? (1 + (stats().aspd + (flags().thousand ? 25 : 0)) / 100) : 1;
    H.t += dt * sp;
    if (a.key === 'W' && H.t >= strike && H.t < end - .065 && !a.stopped) charge(a, dt);
    if (a.key === 'R' && H.t < strike) {
      const p = clamp((H.t - .17) / (strike - .17), 0, 1);
      const nx = a.x + (a.tx - a.x) * p, ny = a.y + (a.ty - a.y) * p;
      if (free(nx, ny, 5, 4, H)) { H.x = nx; H.y = ny; }
      if (Math.floor(H.t * 24) !== Math.floor(was * 24)) emit('ghost', { x: H.x, y: H.y });
    }
    if (!H.hitDone && H.t >= strike) {
      H.hitDone = true;
      if (b) basic(a);
      else if (a.key === 'Q') fissure(a);
      else if (a.key === 'E' || a.key === 'R') radial(a, a.key === 'R');
    }
    if (H.t >= end) { H.action = null; H.st = 'idle'; release(); }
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
