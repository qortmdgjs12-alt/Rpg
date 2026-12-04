import { fenriRadial, fenriStrip, insideFenriArea } from './fenri-geometry.js';

const { BITE_HIT, ROAR_HIT } = globalThis.COMBAT_CORE.T.FENRI;
const EPS = 1e-6;
const RAGE_ATK = 1.3;
const CHARGE_SHEET = { frames: 4, fps: 14 };
const LAND_FRAME = (CHARGE_SHEET.frames - 1) / CHARGE_SHEET.fps;
const PHASES = [
  { title: '늑대왕 펜리', threshold: .65, attacks: ['charge', 'roar', 'combo'] },
  { title: '설원의 지배자', threshold: .30, attacks: ['frost', 'spikes', 'rush', 'summon', 'roar', 'combo'] },
  { title: '설원의 최후', threshold: 0, attacks: ['onslaught', 'leap', 'spikes', 'frost', 'combo'] },
];
const RELEASE = {
  bite: { anim: 'bite', frame: BITE_HIT },
  roar: { anim: 'roar', frame: ROAR_HIT },
  frost: { anim: 'roar', frame: ROAR_HIT },
  spikes: { anim: 'roar', frame: ROAR_HIT },
};
const bite = wind => ({ kind: 'bite', wind, r: 31, damage: .72 });
const roar = (wind, r) => ({ kind: 'roar', wind, r, damage: .82 });
const charge = wind => ({ kind: 'charge', wind, speed: 330, travel: .48, damage: 1.27 });
const frost = wind => ({ kind: 'frost', wind, r: 119, half: .63, damage: 1.05 });
const leap = wind => ({ kind: 'leap', wind, travel: .36, range: 137, r: 53, damage: 1.28 });
const PATTERNS = {
  entrance: { steps: [roar(1.10, 60)], recovery: .55 },
  phase2: { steps: [roar(1.26, 86)], recovery: .62 },
  phase3: { steps: [roar(1.35, 98)], recovery: .72 },
  combo: { name: '연속 물기', cd: 2.6, max: 25, gap: .16, steps: [bite(.46), bite(.43)], recovery: .73 },
  charge: { name: '직선 돌진', cd: 5.7, min: 26, max: 146, steps: [charge(.85)], recovery: 1.36, exposed: true },
  roar: { name: '위협의 포효', cd: 8.8, max: 56, steps: [roar(.92, 83)], recovery: 1.08, exposed: true },
  frost: { name: '서리 숨결', cd: 7.5, max: 77, steps: [frost(.94)], recovery: 1.21, exposed: true },
  spikes: { name: '솟구치는 얼음', cd: 8.6, min: 12, max: 135, steps: [
    { kind: 'spikes', wind: .73, interval: .19, count: 5, spacing: 24, r: 17, damage: .86 },
  ], recovery: 1.27, exposed: true },
  rush: { name: '연속 돌진', cd: 8.8, min: 23, max: 141, gap: .20, steps: [charge(.78), charge(.66)], recovery: 1.86, exposed: true },
  summon: { name: '무리의 포효', cd: 17, max: 83, steps: [roar(.96, 66)], recovery: 1.14, exposed: true },
  leap: { name: '설원 강타', cd: 7.4, max: 121, steps: [leap(.95)], recovery: 1.77, exposed: true },
  onslaught: { name: '한겨울의 사냥', cd: 13, min: 19, max: 138, gap: .22, steps: [charge(.78), frost(.78), leap(.90)], recovery: 2.30, exposed: true },
};
const FIRST_READY = {
  1: { combo: 0, charge: 1.3, roar: 5 },
  2: { combo: 0, frost: 0, spikes: 3, rush: 4, roar: 7, summon: 9 },
  3: { combo: 0, frost: 4, spikes: 3, leap: 0, onslaught: 5 },
};
const DISPEL_SKILLS = {
  hanma: '사방멸격으로', ironblood: '정밀 방어로', arca: '시간 왜곡으로',
};

const phaseFloor = m => Math.ceil(m.max * PHASES[m.ai.phase - 1].threshold);
const facing = (m, dx) => { if (Math.abs(dx) > 1) m.face = dx < 0 ? -1 : 1; };
const pointAt = (m, ang, d) => ({ x: m.x + Math.cos(ang) * d, y: m.y + Math.sin(ang) * d });
const footprint = (m, ang) => Math.hypot(Math.cos(ang) * m.bw, Math.sin(ang) * m.bd);

export function createFenri({
  state: S, hero, job, emit, label, shake, clearLine, groundReach, groundFree,
  dashPlan, stepDash, edgeDist, chase, spawnWolf, cancelWolf, hurtHero,
}) {
  const animate = (m, name, at = 0) => { m.anim = name; m.animT0 = S.tGame - at; };
  const idle = (m, name = 'idle') => { if (m.anim !== name) animate(m, name); };

  function clearAction(m) {
    S.teles = S.teles.filter(t => t.owner !== m);
    m.ai.action = null;
    m.ai.exposed = false;
    m.charge = null;
    m.leapHeight = 0;
    m.busy = 0;
    m.vx = m.vy = 0;
  }

  function end(m) {
    if (m.ai.ended) return;
    clearAction(m);
    m.phaseLock = false;
    m.ai.ended = true;
    if (hero().dead && m.rage) {
      m.rage = false;
      m.atk /= RAGE_ATK;
    }
    emit('fenriCancel');
    m.ai.adds.forEach(cancelWolf);
    m.ai.adds.length = 0;
    S.lastBossHit = null;
  }

  function alert(m, action, area, dur) {
    const warning = { ...area, dur, t: 0, owner: m, fenri: true, phase: m.ai.phase, phaseLock: m.phaseLock };
    action.warnings.push(warning);
    S.teles.push(warning);
    return warning;
  }

  function prepare(m, action) {
    const step = action.step = action.pattern.steps[action.index];
    const H = hero(), dx = H.x - m.x, dy = H.y - m.y;
    const ang = Math.hypot(dx, dy) > 1 ? Math.atan2(dy, dx) : m.face < 0 ? Math.PI : 0;
    const reach = footprint(m, ang);
    const radial = (x, y, r, options) => fenriRadial(step.kind, x, y, r, groundReach, options);
    const warning = (area, dur = step.wind) => alert(m, action, area, dur);
    facing(m, dx);
    Object.assign(action, { stage: 'windup', elapsed: 0, warnings: [], dash: null, next: 0 });
    idle(m);

    if (step.kind === 'charge') {
      const front = reach * .69 + 6;
      const dash = dashPlan(m, ang, step.speed, step.travel, 1, 2 * (footprint(m, ang + Math.PI / 2) * .72 + 6), front);
      if (!dash.length || dash.area.len <= EPS) return false;
      action.dash = dash;
      action.dash.area = warning(fenriStrip(dash.area, groundReach));
    } else if (step.kind === 'leap') {
      const speed = Math.min(step.range, Math.hypot(dx, dy)) / step.travel;
      const dash = action.dash = speed > 0 ? dashPlan(m, ang, speed, step.travel, 1, 0) : null;
      const x = m.x + (dash ? dash.ux * dash.length : 0), y = m.y + (dash ? dash.uy * dash.length : 0);
      warning(radial(x, y, step.r, { yScale: 1.18 }));
    } else if (step.kind === 'spikes') {
      for (let i = 0; i < step.count; i++) {
        const p = pointAt(m, ang, reach + 15 + i * step.spacing);
        if (!groundFree(p) || !clearLine(m, p)) break;
        warning(radial(p.x, p.y, step.r), step.wind + i * step.interval);
      }
      if (!action.warnings.length) return false;
    } else if (step.kind === 'frost' || step.kind === 'bite') {
      const mouth = pointAt(m, ang, step.kind === 'bite' ? reach : Math.min(36, reach * .6));
      if (!clearLine(m, mouth)) return false;
      warning(radial(mouth.x, mouth.y, step.r, step.half ? { ang, half: step.half } : { yScale: 1.2 }));
    } else {
      warning(radial(m.x, m.y, step.r, { yScale: 1.2 }));
    }
    return true;
  }

  function begin(m, id) {
    const pattern = PATTERNS[id], action = { id, pattern, index: 0, avoided: false };
    if (!prepare(m, action)) return false;
    m.ai.action = action;
    m.busy = 1;
    m.vx = m.vy = 0;
    m.route = null;
    m.stuckT = 0;
    if (pattern.name) emit('fenriPattern', { id, name: pattern.name, phase: m.ai.phase });
    return true;
  }

  function start(m) {
    m.ai = { cd: { ...FIRST_READY[1] }, phase: 1, adds: [], action: null, exposed: false };
    m.rageCd = 0;
    S.lastBossHit = null;
    emit('bossbar', { m });
    emit('banner', { title: PHASES[0].title, sub: '폐허의 문이 닫혔다' });
    emit('bossSpawn', { id: m.id, x: m.x, y: m.y, phase: 1, at: S.tGame });
    shake(3);
    begin(m, 'entrance');
  }

  function limitDamage(m, damage) {
    if (m.phaseLock) return 0;
    return m.ai.phase === PHASES.length ? damage : Math.min(damage, Math.max(0, m.hp - phaseFloor(m)));
  }

  function phase(m) {
    const A = m.ai;
    if (A.phase === PHASES.length || m.phaseLock || m.hp > phaseFloor(m)) return;
    clearAction(m);
    emit('fenriCancel');
    A.phase++;
    A.cd = { ...FIRST_READY[A.phase] };
    A.last = null;
    m.phaseLock = true;
    m.stun = 0;
    m.rageCd = 0;
    const { title } = PHASES[A.phase - 1];
    const dispelSkill = DISPEL_SKILLS[job().id];
    emit('bossPhase', { id: m.id, x: m.x, y: m.y, phase: A.phase, hpRatio: PHASES[A.phase - 2].threshold, title, at: S.tGame });
    emit('banner', {
      title,
      sub: A.phase === 3 ? '마지막 페이즈 · 강타 후 그로기'
        : dispelSkill ? `광폭화 · ${dispelSkill} 해제` : '광폭화 · 큰 공격을 피한 뒤 반격',
    });
    begin(m, A.phase === 2 ? 'phase2' : 'phase3');
  }

  function enrage(m) {
    if (!m.rage) {
      m.rage = true;
      m.atk *= RAGE_ATK;
      label(m.x, m.y, '광폭화', 'dispel', 130);
      emit('enrage', { id: m.id, at: S.tGame, x: m.x, y: m.y });
    }
    animate(m, 'enrage');
  }

  function dispel(m) {
    clearAction(m);
    emit('fenriCancel');
    m.rage = false;
    m.atk /= RAGE_ATK;
    m.rageCd = 15;
    m.stun = 2.45;
    m.ai.exposed = true;
    animate(m, 'hurt');
    shake(3.2);
    emit('fenriBreak', { x: m.x, y: m.y, phase: m.ai.phase, at: S.tGame });
    emit('dispel', { id: m.id });
  }

  function summon(m) {
    const adds = m.ai.adds = m.ai.adds.filter(w => !w.dead && !w.retired);
    const H = hero(), targetAngle = Math.atan2(H.y - m.y, H.x - m.x);
    for (const offset of [2.1, -2.1, 2.85, -2.85, 1.45, -1.45]) {
      if (adds.length >= 2) break;
      const ang = targetAngle + offset;
      const p = pointAt(m, ang, footprint(m, ang) + 43);
      if (Math.hypot(H.x - p.x, H.y - p.y) < 34 || !clearLine(m, p) ||
          adds.some(w => !w.dead && Math.hypot(w.x - p.x, w.y - p.y) < 35)) continue;
      const wolf = spawnWolf(p);
      if (!wolf) continue;
      adds.push(wolf);
      emit('dust', { ...p, p: 2 });
    }
  }

  function strike(m, action, warning) {
    const H = hero(), { step } = action;
    if (H.dead || !clearLine(warning.shape === 'rect' ? m : warning, H)) return;
    if (H.inv > 0) {
      if (!action.avoided && (H.st === 'blink' || (H.st === 'dash' && !H.skillDash))) {
        action.avoided = true;
        label(H.x, H.y, '정밀 회피', 'dispel', 80);
        emit('fenriEvade', { id: m.id, kind: step.kind });
      }
      return;
    }
    if (hurtHero(m.atk * step.damage, m) !== 'hit') return;
    const age = S.tGame - m.animT0;
    if (!H.dead) S.lastBossHit = { kind: step.kind, anim: m.anim, at: age };
    if (S.settings.fx !== 1) S.hitstop = Math.max(S.hitstop, step.kind === 'bite' ? 2 : 4);
    if (!H.dead && step.kind === 'roar') {
      H.stun = Math.max(H.stun, .46);
      label(H.x, H.y, '기절', 'dispel', 84);
    }
  }

  function impact(m, action, warning) {
    warning.fired = true;
    const { kind } = action.step;
    emit('fenriImpact', { area: warning, phase: m.ai.phase, at: S.tGame });
    shake({ bite: 1.4, roar: 4, frost: 2.6, spikes: 1.45, leap: 4.4 }[kind]);
    if (insideFenriArea(warning, hero())) strike(m, action, warning);
  }

  function recover(m, action) {
    action.stage = 'recovery';
    action.elapsed = 0;
    const transition = m.phaseLock;
    if (transition) {
      if (m.ai.phase === 2) summon(m);
      enrage(m);
    } else if (action.id === 'summon') summon(m);
    m.ai.exposed = !transition && (action.pattern.exposed || action.avoided);
    if (m.ai.exposed) {
      label(m.x, m.y, '그로기', 'dispel', 108);
    }
  }

  function nextStep(m, action) {
    if (m.ai.action !== action) return; // A parry or death can cancel during impact.
    if (action.index + 1 === action.pattern.steps.length) recover(m, action);
    else {
      action.stage = 'gap';
      action.elapsed = 0;
      action.index++;
    }
  }

  function updateAction(m, dt) {
    const a = m.ai.action, step = a.step;
    a.elapsed += dt;
    if (a.stage === 'recovery') {
      if (a.elapsed + EPS >= a.pattern.recovery + (a.avoided ? .36 : 0)) {
        clearAction(m);
        m.phaseLock = false;
        idle(m);
      } else if (m.ai.exposed && (step?.kind === 'charge' || step?.kind === 'leap')) {
        if (a.elapsed < .11) animate(m, 'charge', LAND_FRAME + EPS);
        else idle(m, 'hurt');
      }
      return;
    }
    if (a.stage === 'gap') {
      if (a.elapsed + EPS >= a.pattern.gap && !prepare(m, a)) recover(m, a);
      return;
    }
    if (a.stage === 'travel') {
      const charge = step.kind === 'charge', dash = a.dash;
      const frame = Math.min(CHARGE_SHEET.frames - .01, a.elapsed / step.travel * CHARGE_SHEET.frames);
      animate(m, 'charge', frame / CHARGE_SHEET.fps);
      const done = !dash || stepDash(m, dash, dt,
        charge ? () => strike(m, a, dash.area) : null, insideFenriArea);
      if (m.ai.action !== a) return;
      if (charge) {
        dash.area.progress = Math.min(1, (dash.along + dash.front) / dash.area.len);
        dash.area.trail = Math.max(0, (dash.along - dash.front) / dash.area.len);
      } else {
        m.leapHeight = 39 * Math.sin(Math.PI * Math.min(1, a.elapsed / step.travel));
      }
      if (done && (charge || a.elapsed + EPS >= step.travel)) {
        m.charge = null;
        m.leapHeight = 0;
        if (charge) {
          dash.area.fired = true;
          emit('fenriChargeEnd', { x: m.x, y: m.y, ang: dash.area.ang, phase: m.ai.phase, at: S.tGame });
          shake(2.8);
        } else {
          const warning = a.warnings[0];
          if (Math.hypot(m.x - warning.x, m.y - warning.y) < 1) {
            // The final charge-sheet frame is the grounded landing pose.
            animate(m, 'charge', LAND_FRAME + EPS);
            impact(m, a, warning);
          } else warning.fired = true;
        }
        nextStep(m, a);
      }
      return;
    }
    const release = RELEASE[step.kind];
    if (step.kind === 'leap' || step.kind === 'charge') {
      if (a.elapsed >= step.wind - .14) {
        if (step.kind === 'charge' && a.elapsed - dt < step.wind - .14) {
          emit('fenriPlant', { x: m.x, y: m.y, ang: a.dash.area.ang, at: S.tGame });
        }
        animate(m, 'charge');
      }
      if (a.elapsed + EPS >= step.wind) {
        a.stage = 'travel';
        a.elapsed = 0;
        a.warnings[0].travel = true;
        if (step.kind === 'charge') a.dash.area.progress = Math.min(1, a.dash.front / a.dash.area.len);
        m.charge = a.dash;
        animate(m, 'charge');
        emit('fenriLaunch', { kind: step.kind, x: m.x, y: m.y, ang: a.dash?.area.ang ?? 0, phase: m.ai.phase, at: S.tGame });
        return;
      }
    } else {
      const age = a.elapsed - (step.wind - release.frame);
      if (age >= 0) animate(m, release.anim, age + EPS);
    }
    for (const warning of a.warnings) warning.t = Math.min(a.elapsed, warning.dur);
    const warning = a.warnings[a.next];
    if (a.elapsed + EPS < warning.dur) return;
    if (a.next === 0) animate(m, release.anim, release.frame + EPS);
    impact(m, a, warning);
    a.next++;
    if (a.next === a.warnings.length) nextStep(m, a);
  }

  function tick(m, dt) {
    const A = m.ai, H = hero();
    if (H.dead) return idle(m);
    phase(m);
    for (const k in A.cd) A.cd[k] -= dt * (m.rage ? 1.25 : 1);
    m.rageCd = Math.max(0, m.rageCd - dt);
    if (m.stun > 0 && !m.phaseLock) {
      if (A.action) { clearAction(m); emit('fenriCancel'); }
      m.stun = Math.max(0, m.stun - dt);
      if (!m.stun) A.exposed = false;
      return idle(m, 'hurt');
    }
    if (A.action) return updateAction(m, dt);

    if (A.phase > 1 && !m.rage && m.rageCd <= 0) {
      enrage(m);
      A.action = { stage: 'recovery', elapsed: 0, pattern: { recovery: .5 } };
      m.busy = 1;
      return;
    }

    const dx = H.x - m.x, dy = H.y - m.y, d = edgeDist(m, H.x, H.y);
    const see = clearLine(m, H);
    if (see) for (const id of PHASES[A.phase - 1].attacks) {
      const P = PATTERNS[id];
      if (A.cd[id] > 0 || d < (P.min || 0) || d > P.max ||
          (id === 'summon' && A.adds.filter(w => !w.dead).length >= 2)) continue;
      // Leave room for a different attack when the last heavy pattern comes off cooldown.
      if (id === A.last && P.exposed && S.tGame - A.lastAt < P.cd + 1.4) continue;
      if (!begin(m, id)) continue;
      A.last = id;
      A.lastAt = S.tGame;
      A.cd[id] = P.cd;
      return;
    }
    facing(m, dx);
    if (!see || d > 11) {
      const tx = see ? dx - Math.sign(dx) * Math.min(Math.abs(dx), m.bw - 4) : dx;
      chase(m, tx, dy, Math.hypot(tx, dy) || 1, m.spd * (m.rage ? 1.23 : 1), dt);
      idle(m, 'run');
    } else {
      m.route = null;
      m.stuckT = 0;
      idle(m);
    }
  }

  return { start, tick, phase, limitDamage, dispel, end };
}
