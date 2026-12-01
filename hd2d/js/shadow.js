/* SHADOW_DESIGN — 흑영의 판정. 스프라이트와 3D 효과는 표현 계층에서 소비한다. */
/* global DATA, JOBS, COMBAT_CORE */
const builds = [
  ['endless_night', '끝없는 밤', '그림자의 의복', 'beads', '#809edf', '지속 각성', '각성 초당 소모 6→4.', '은신 후 첫 적중에 그림자 에너지 12 회복(6초 간격).'],
  ['phantom_blades', '환영의 쌍검', '암영쌍도', 'beads', '#8dbdc8', '연속 베기', '암영 연무에 공격력 45%의 분신 베기 1회 추가.', '분신 베기가 2회로 늘어납니다.'],
  ['moon_execution', '월하의 처형자', '야월의 반지', 'ring', '#c19fe8', '은신 기습', '은신 후 첫 직접 공격에 공격력 130% 추가.', '표식 3개가 있는 적에 대한 기습 치명타 확률 +20%p.'],
  ['shadow_domain', '그림자의 군주', '무영의 표식', 'ring', '#ae79d4', '지속 광역', '그림자 습격 종료 지점에 3초 동안 매초 공격력 35%의 피해.', '영역 반경이 36에서 45로 증가합니다.'],
];
const keys = builds.map(([id]) => id);
DATA.bases.shadowDagger = { slot: 'weapon', job: 'heukyeong', name: '쌍단검', icon: 'heukyeong.daggers', st: lv => ({ atk: 6 + lv * 3, crit: 2 }) };
DATA.bases.shadowCoat = { slot: 'top', job: 'heukyeong', name: '그림자 경갑', icon: 'heukyeong.armor', st: lv => ({ def: 3 + lv, hp: 17 + lv * 10 }) };
for (const [id, name, accessory, base, col, tag, eff, setEff] of builds) {
  DATA.builds[id] = { name, col, tag, keys: [] };
  DATA.legend[id] = { build: id, job: 'heukyeong', name, base: 'shadowDagger', rar: 4, col, eff };
  DATA.legend[id + '_s'] = { build: id, job: 'heukyeong', name: accessory, base, rar: 4, set: true, eff: setEff };
}
const unlock = { Q: 1, W: 3, E: 6, R: 10 };
const ordinary = { gauntlet: 'shadowDagger', gi: 'shadowCoat' };
const hanma = JOBS.get('hanma');
export const SHADOW_JOB = {
  ...JOBS.get('heukyeong'), playable: true, epithet: '달빛의 암살자', resource: '그림자',
  art: 'art.heukyeong', portraits: ['portrait.heukyeong_n', 'portrait.heukyeong_t'],
  base: lv => ({ ...DATA.base(lv), hp: 275 + 63 * (lv - 1), atk: 25 + 6 * (lv - 1), crit: 12, move: 4, aspd: 8 }),
  unlock, scaleSkill: (k, lv) => 1 + .035 * Math.max(0, lv - (unlock[k] || 1)),
  weapon: 'shadowDagger', starter: '낡은 쌍단검', builds: keys, awakenMin: 25,
  recipes: hanma.recipes.map(r => {
    if (r.out.legend) {
      const entry = DATA.legend[r.out.legend];
      const legend = keys[hanma.builds.indexOf(entry.build)] + (entry.set ? '_s' : '');
      return { ...r, id: 'l_' + legend, name: DATA.legend[legend].name, out: { legend } };
    }
    const base = ordinary[r.out.base];
    return base ? { ...r, id: 'c_' + base, name: DATA.bases[base].name, out: { ...r.out, base } } : r;
  }),
  dropBases: hanma.dropBases.map(b => ordinary[b] || b),
  skills: {
    P: { name: '달그림자', desc: '기본 공격으로 6초 표식을 남깁니다. 최대 3중첩에서 다음 직접 공격이 표식을 소비해 65% 추가 피해와 에너지 10을 얻습니다.' },
    A: { name: '쌍월참', desc: '45% / 45% / 80%로 세 번 베고 적중마다 에너지 4를 얻습니다. 마지막 타격은 좁은 범위를 벱니다.' },
    Q: { name: '암영 연무', cost: 20, cd: 5, desc: '전방을 65%씩 세 번 베고 적마다 표식을 한 번 남깁니다.' },
    W: { name: '그림자 습격', cost: 15, cd: 6, desc: '입력 방향으로 빠르게 이동하며 경로의 적에게 한 번 110% 피해를 줍니다.' },
    E: { name: '월하 은신', cost: 25, cd: 12, desc: '2.5초 동안 일반 적의 새로운 추적을 제한합니다. 다음 직접 공격에 80% 피해를 추가합니다.' },
    R: { name: '무월의 그림자', cost: 25, desc: '그림자 25를 소비해 각성합니다. 공격력 +20%, 이동속도 +12%, 기본 공격마다 25%의 분신 타격.' },
  },
};
export const shadowDrain = L => L.endless_night ? 4 : 6;
export const SHADOW_POWER = { A: [.45, .45, .8], Q: [.65, .65, .65], W: [1.10] };
export const SHADOW_TIMES = { A: [.09, .23, .38], Q: [.12, .23, .35, .44, .53] };

export function createShadow({ hero, state, flags, aim, damage, free, inputDirection, emit, release }) {
  const { inBox, edgeDist, DIRV } = COMBAT_CORE;
  const pulse = (x, y, radius, kind, extra) => emit('shadowFx', { x, y, radius, kind, ...extra });
  function gain(n) {
    const h = hero(); h.tg = Math.min(100, h.tg + n * (h.T ? .5 : 1));
  }
  function hit(m, dx, dy, mult, power, critBonus = 0, canCrit = true) {
    return damage(m, mult, power, 12 + power * 13, dx, dy, canCrit, { noStack: true, critBonus });
  }
  function direct(a, m, mult, power, mark) {
    const h = hero(), L = flags(), marked = m.mark === 3, lurk = a.ambush;
    const crit = lurk && marked && L.moon_execution && L.moon_execution_s ? 20 : 0;
    const growth = SHADOW_JOB.scaleSkill(a.key, state().lv);
    if (!hit(m, a.dx, a.dy, mult * growth + (lurk ? (L.moon_execution ? 1.3 : .8) : 0), power, crit)) return false;
    if (lurk) {
      a.ambush = false;
      pulse(m.x, m.y, 34, 'ambush');
      if (L.endless_night && L.endless_night_s && h.nightCd <= 0) {
        gain(12); h.nightCd = 6;
      }
    }
    if (marked) {
      m.mark = 0; m.markT = 0;
      if (!m.dead) hit(m, a.dx, a.dy, .65, 1, 0, false);
      gain(10);
      pulse(m.x, m.y, 30, 'mark');
    } else if (mark && !m.dead) { m.mark = Math.min(3, (m.mark || 0) + 1); m.markT = 6; }
    h.shadowCombat = 3;
    return true;
  }
  function endAwake() {
    const h = hero();
    h.T = false; h.shadowR = 2;
    emit('awake', { on: false });
  }
  function start(key) {
    const h = hero();
    if (key === 'R' && h.T) { endAwake(); return; }
    if (h.stun > 0 || h.cd[key] > 0 || (key === 'R' && h.shadowR > 0)) return;
    if (h.shadowAction || h.st === 'dash') { h.queue = key; return; }
    const sk = SHADOW_JOB.skills[key];
    if (h.tg < (sk.cost || 0)) { emit('toast', { text: '그림자 에너지 부족' }); return; }
    h.tg -= sk.cost || 0;
    if (sk.cd) h.cd[key] = sk.cd;
    if (key === 'R') { h.T = true; h.tAwake = 0; pulse(h.x, h.y, 56, 'awakening'); emit('awake', { on: true }); return; }
    if (key === 'E') { h.stealth = 2.5; pulse(h.x, h.y, 26, 'smoke'); return; }
    let dx, dy;
    if (key === 'W') {
      [dx, dy] = inputDirection();
      if (Math.hypot(dx, dy) < .15) [dx, dy] = DIRV[h.dir];
      const d = Math.hypot(dx, dy); dx /= d; dy /= d;
      h.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'l' : 'r') : (dy < 0 ? 'u' : 'd');
    } else { aim(key === 'Q' ? 100 : 64); [dx, dy] = DIRV[h.dir]; }
    h.vx = h.vy = h.t = 0; h.st = key === 'A' ? 'atk' : key === 'Q' ? 'q' : 'shadowDash';
    h.shadowAction = { key, dx, dy, ambush: h.stealth > 0, step: 0, once: new Set() };
    h.stealth = 0;
  }
  function nearby(h, reach, width) {
    return state().mons.filter(m => !m.dead && inBox(h, m, reach, width))
      .sort((a, b) => edgeDist(a, h.x, h.y) - edgeDist(b, h.x, h.y));
  }
  function clone(a, mult, target = null) {
    const h = hero();
    const x = h.x + a.dx * 16, y = h.y + a.dy * 15;
    pulse(x, y, 35, 'clone', { dir: h.dir });
    const targets = target ? [target] : nearby(h, 64, 26);
    for (const m of targets) if (!m.dead) hit(m, a.dx, a.dy, mult, 1);
  }
  function attack(a) {
    const h = hero(), L = flags(), basic = a.key === 'A';
    if (!basic && a.step >= 3) { clone(a, .45); return; }
    const area = !basic || a.step === 2;
    pulse(h.x + a.dx * 23, h.y + a.dy * 19, area ? 28 : 18, 'slash');
    for (const m of nearby(h, basic ? 43 : 61, area ? 24 : 16)) {
      if (!direct(a, m, basic ? SHADOW_POWER.A[area ? 2 : 0] : SHADOW_POWER.Q[0], area ? 2 : 1, basic || !a.once.has(m))) continue;
      a.once.add(m);
      if (basic) {
        gain(4);
        if (h.T) clone(a, .25, m);
        if (!area) break;
      }
    }
  }
  function finish() {
    const h = hero();
    h.shadowAction = null; h.st = 'idle'; release();
  }
  function dash(a, dt) {
    const h = hero(), S = state(), L = flags();
    const av = { x: h.x, y: h.y, dir: h.dir };
    const step = dt * 355 / 3;
    for (let i = 0; i < 3; i++) {
      const x = h.x + a.dx * step, y = h.y + a.dy * step * .85;
      if (!free(x, y, 5, 4, h) || (S.map.exits || []).some(e => x > e.x && x < e.x + e.w && y > e.y && y < e.y + e.h)) return endDash();
      h.x = x; h.y = y;
      for (const m of nearby(h, 17, 18)) if (!a.once.has(m) && direct(a, m, SHADOW_POWER.W[0], 2, false)) a.once.add(m);
    }
    if (Math.floor(h.t * 30) > Math.floor((h.t - dt) * 30)) pulse(av.x, av.y, 20, 'clone', { dir: av.dir });
    if (h.t >= .20) endDash();

    function endDash() {
      if (L.shadow_domain) {
        S.shadowDomain = { x: h.x, y: h.y, r: L.shadow_domain_s ? 45 : 36, t: 0, next: 1 };
        pulse(h.x, h.y, S.shadowDomain.r, 'domain');
      }
      finish();
    }
  }
  function action(dt, aspd) {
    const h = hero(), a = h.shadowAction, L = flags();
    h.t += dt * (a.key === 'A' ? 1 + aspd / 100 : 1);
    if (a.key === 'W') { dash(a, dt); return; }
    const n = a.key === 'A' ? 3 : L.phantom_blades ? L.phantom_blades_s ? 5 : 4 : 3;
    const timing = SHADOW_TIMES[a.key];
    while (a.step < n && h.t >= timing[a.step]) { attack(a); a.step++; }
    if (h.t >= timing[n - 1] + .11) finish();
  }
  function tick(dt) {
    const h = hero(), S = state();
    for (const k of ['stealth', 'shadowR', 'nightCd', 'shadowCombat']) h[k] = Math.max(0, (h[k] || 0) - dt);
    if (!h.T && !h.shadowCombat && !S.mons.some(m => !m.dead && (m.boss || m.aggro))) h.tg = Math.min(100, h.tg + dt * 8);
    for (const m of S.mons) if (m.markT > 0) {
      m.markT -= dt;
      if (m.markT <= 0) m.mark = 0;
    }
    const d = S.shadowDomain;
    if (!d) return;
    d.t += dt;
    if (d.t >= d.next && d.next <= 3) {
      d.next++;
      for (const m of S.mons) if (!m.dead && edgeDist(m, d.x, d.y) <= d.r) hit(m, 0, 0, .35, 0, 0, false);
    }
    if (d.t >= 3.05) S.shadowDomain = null;
  }
  return { start, endAwake, action, tick };
}
