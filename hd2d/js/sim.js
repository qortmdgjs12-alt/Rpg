/* =========================================================
   HD-2D 데모 — 게임 로직 (렌더링과 분리)
   - 수치·판정은 본편 js/game.js 의 전투 코드를 그대로 옮겼다 (DATA 공유).
   - 좌표는 본편과 같은 "논리 픽셀" 평면 (x, y). 렌더러가 3D 월드로 투영한다.
   - Three.js / DOM 을 전혀 참조하지 않는다. 렌더러·UI 는 sim.ev 이벤트를 소비한다.
   ========================================================= */
/* global DATA */
export const DT = 1 / 60;
const BASIC_HIT_TIME = .06, COLLAPSE_HIT_TIME = .12, HERO_HURT_TIME = .25;
const BITE_HIT = 3 / 14, ROAR_HIT = 3 / 10;
const DIRV = { d: [0, 1], u: [0, -1], l: [-1, 0], r: [1, 0] };
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const HERO_CONST = { BASIC_HIT_TIME, COLLAPSE_HIT_TIME, HERO_HURT_TIME };

export function createSim(opts = {}) {
  const S = {
    lv: opts.lv || 12, tGame: 0, hitstop: 0, shake: 0, slowT: 0, dark: 0,
    map: null, mons: [], npcs: [], fx: [], waves: [], teles: [], timers: [], ev: [],
    boss: null, input: { jx: 0, jy: 0, hold: false, keys: {} }, settings: { fx: 2, shake: true },
    stats: { kills: 0, deaths: 0 }, exp: 0, gateClosed: false,
  };
  const V2 = () => S.settings.fx !== 1;
  const emit = (type, o = {}) => { o.type = type; S.ev.push(o); return o; };
  let H = null, STATS = null;
  const LEG = {};   // 전설 빌드는 데모 범위 밖 — 분기 코드는 본편과 같은 형태로 남겨 둔다

  // ---------------- stats ----------------
  function calcStats() { const s = DATA.base(S.lv); STATS = s; if (H) H.max = s.hp; return s; }
  function liveStats() {
    const s = { ...STATS };
    if (H && H.T) { s.atk = s.atk * (1.5 + (LEG.moment ? .8 : 0)); s.aspd += 30; s.move += 20; }
    return s;
  }

  // ---------------- map / collision ----------------
  function setMap(map, x, y) {
    S.map = map; S.mons = []; S.fx = []; S.waves = []; S.teles = []; S.timers = []; S.boss = null; S.gateClosed = false;
    S.npcs = (map.npcs || []).map(n => ({ ...n, x: n.x, y: n.y, vx: 0, vy: 0, face: n.face || 1, t: Math.random() * 3, st: 'idle', wp: 0, wait: rnd(.5, 2), act: null, actT: 0 }));
    if (!H) newHero();
    H.x = x; H.y = y; H.vx = H.vy = 0; H.st = 'idle'; H.dir = map.startDir || 'u';
    if (map.spawns) for (const s of map.spawns) spawnMon(s.kind, s.lv, s.x, s.y, { zone: s });
    emit('map', { id: map.id });
  }
  function blocked(x, y, self) {
    const M = S.map;
    if (x < M.bounds[0] || y < M.bounds[1] || x > M.bounds[2] || y > M.bounds[3]) return true;
    for (const c of M.colliders) {
      if (c.rx) { const dx = (x - c.x) / c.rx, dy = (y - c.y) / c.ry; if (dx * dx + dy * dy < 1) return true; }
      else if (x > c.x && x < c.x + c.w && y > c.y && y < c.y + c.h) return true;
    }
    if (S.gateClosed && M.gate) { const g = M.gate; if (x > g.x && x < g.x + g.w && y > g.y && y < g.y + g.h) return true; }
    if (self === H) for (const n of S.npcs) if (n.solid !== false && Math.hypot(x - n.x, (y - n.y) * 1.4) < 9) return true;
    return false;
  }
  const boxFree = (x, y, hw, hh, self) => !blocked(x - hw, y - hh, self) && !blocked(x + hw, y - hh, self) && !blocked(x - hw, y, self) && !blocked(x + hw, y, self) && !blocked(x, y, self);
  function moveBody(e, dx, dy, hw = 5, hh = 4) {
    if (dx && boxFree(e.x + dx, e.y, hw, hh, e)) e.x += dx; else if (dx) e.vx = 0;
    if (dy && boxFree(e.x, e.y + dy, hw, hh, e)) e.y += dy; else if (dy) e.vy = 0;
  }

  // ---------------- monsters ----------------
  function mkMon(kind, lv, x, y, o = {}) {
    const D = DATA.mons[kind];
    const m = { kind, D, lv, x, y, vx: 0, vy: 0, hp: D.hp(lv), max: D.hp(lv), atk: D.atk(lv), def: D.def(lv), spd: D.spd, scale: D.scale,
      st: 'idle', t: Math.random() * 2, face: -1, flash: 0, stun: 0, press: 0, fear: 0, rage: !!o.rage, dead: 0, tele: 0, biteCd: 1 + Math.random() * 2,
      home: { x, y }, zone: o.zone, aggro: false, wander: 0, wx: x, wy: y, elite: !!D.elite, boss: !!D.boss, hitT: 0, id: ++uid };
    if (m.rage) { m.atk *= 1.25; m.spd *= 1.2; }
    if (m.boss) { m.bw = 50; m.bd = 14; m.headX = 50; m.anim = 'idle'; m.animT0 = 0; }
    return m;
  }
  let uid = 0;
  function spawnMon(kind, lv, x, y, o) { const m = mkMon(kind, lv, x, y, o); S.mons.push(m); return m; }

  // ---------------- hero ----------------
  function newHero() {
    H = { x: 0, y: 0, vx: 0, vy: 0, dir: 'u', face: 1, st: 'idle', t: 0, t2: 0, combo: 0, comboT: 0, stack: 0, stackT: 0, inv: 0, hurt: 0,
      cd: { Q: 0, W: 0, E: 0 }, dashCd: 0, potCd: 0, T: false, tAwake: 0, queue: null, dead: 0, hits: 0, hitDone: false, max: 1, stun: 0, tg: 60, hp: 0 };
    calcStats(); H.max = STATS.hp; H.hp = H.max;
  }
  function aim(range = 90) {
    let b = null, bd = range;
    for (const m of S.mons) { if (m.dead) continue; const d = Math.hypot(m.x - H.x, (m.y - H.y) * 1.3); if (d < bd) { bd = d; b = m; } }
    if (b) { const dx = b.x - H.x, dy = b.y - H.y; if (Math.abs(dx) > Math.abs(dy) * 1.1) { H.dir = dx < 0 ? 'l' : 'r'; } else H.dir = dy < 0 ? 'u' : 'd'; if (H.dir === 'l' || H.dir === 'r') H.face = H.dir === 'l' ? -1 : 1; }
  }
  function press(k) {
    if (!H || H.dead || S.paused) return;
    if (k === 'I') return emit('interact', { target: nearInteract() });
    if (S.map && S.map.safe && 'AQWER'.includes(k)) return;   // 마을·대장간에서는 전투 입력 무시 (본편과 같음)
    if (k === 'R') { toggleR(); return; }
    if (H.st === 'dash' || H.st === 'q') { H.queue = k; return; }
    if (k === 'A') { if (H.st === 'atk') { H.queue = 'A'; return; } startAtk(); return; }
    if (k === 'D') { startDash(false); return; }
    if (H.cd[k] > 0) return;
    if (H.st === 'atk' && H.t < .1) { H.queue = k; return; }
    if (k === 'Q') startQ(); else if (k === 'W') startDash(true); else if (k === 'E') castE();
  }
  function startAtk() { aim(); H.st = 'atk'; H.t = 0; H.hitDone = false; H.hit2 = false; H.combo = (H.comboT > 0 ? H.combo % 3 : 0) + 1; H.comboT = .7; emit('swing', { combo: H.combo }); }
  function cdMul(k) { return (H.T && k !== 'E' ? .75 : 1); }
  function startQ() { aim(); H.st = 'q'; H.t = 0; H.hitDone = false; H.cd.Q = DATA.skills.Q.cd * cdMul('Q'); H.qVariant = LEG.thousand ? 'flurry' : (LEG.moment && H.T ? 'moment' : 'collapse'); H.qHits = 0; emit('skill', { k: 'Q' }); }
  function startDash(skill) {
    if (!skill && H.dashCd > 0) return;
    let dx = S.input.jx, dy = S.input.jy;
    if (skill || (!dx && !dy)) { aim(); [dx, dy] = DIRV[H.dir]; }
    const d = Math.hypot(dx, dy) || 1;
    H.st = 'dash'; H.t = 0; H.ddx = dx / d; H.ddy = dy / d; H.skillDash = skill; H.dashHit = new Set(); H.inv = .26;
    if (skill) H.cd.W = DATA.skills.W.cd * cdMul('W'); else H.dashCd = .6;
    if (Math.abs(dx) > Math.abs(dy)) { H.dir = dx < 0 ? 'l' : 'r'; H.face = dx < 0 ? -1 : 1; } else H.dir = dy < 0 ? 'u' : 'd';
    emit('dash', { skill });
  }
  function castE() {
    H.cd.E = DATA.skills.E.cd; H.st = 'e'; H.t = 0;
    addFx({ k: 'press', x: H.x, y: H.y, t: 0, life: .7 });
    if (V2()) { shakeAdd(5); S.hitstop = Math.max(S.hitstop, 6); S.dark = Math.max(S.dark, .4); }
    emit('skill', { k: 'E' });
    for (const m of S.mons) {
      if (m.dead) continue; const d = m.bw ? edgeDist(m, H.x, H.y) : Math.hypot(m.x - H.x, (m.y - H.y) * 1.3);
      if (d < DATA.skills.E.range) {
        const dx = (m.x - H.x) / (d || 1), dy = (m.y - H.y) / (d || 1);
        damage(m, DATA.skills.E.mult * DATA.skillGrow('E', S.lv), 1, V2() ? 60 : 10, dx, dy, false);
        if (!m.boss || !m.phaseLock) { m.stun = Math.max(m.stun, m.boss ? .6 : 1.4); }
        m.press = V2() ? .8 : 0; m.fear = V2() ? 1.6 : 0;
        if (m.rage) { if (m.boss) dispelBoss(m); else { m.rage = false; m.atk /= 1.25; m.spd /= 1.2; } addFx({ k: 'shatter', x: m.x, y: m.y, t: 0, life: .6 }); label(m.x, m.y, '광폭 해제', 'dispel', 44 * m.scale * (m.boss ? 2.4 : 1)); }
      }
    }
  }
  function toggleR(force) {
    if (H.T) { H.T = false; addFx({ k: 'steam', x: H.x, y: H.y, t: 0, life: .6 }); emit('awake', { on: false }); return; }
    if (force) return;
    if (H.tg < 15) { emit('toast', { text: '투기가 부족해요 (15 이상 필요)' }); return; }
    H.T = true; H.tAwake = 0;
    if (V2()) {
      S.slowT = .35; S.dark = .85; S.hitstop = Math.max(S.hitstop, 4); shakeAdd(7);
      addFx({ k: 'ring', x: H.x, y: H.y, t: 0, life: .45, r0: 6, r1: 90, col: ['#ffd27a', '#e0402a', '#7a0c10'] });
      addFx({ k: 'ring', x: H.x, y: H.y, t: -.08, life: .5, r0: 4, r1: 60, col: ['#ff9a5a', '#a01a14', '#3a0608'] });
      addFx({ k: 'runeflash', t: 0, life: .16 });
      emit('crack', { x: H.x, y: H.y, n: 11, len: 30, T: true, crater: 16 });
      emit('awakeBurst', { x: H.x, y: H.y });
      for (const m of S.mons) { if (m.dead) continue; const d = Math.hypot(m.x - H.x, m.y - H.y); if (d < 70 && !m.boss) { m.vx += (m.x - H.x) / d * 140; m.vy += (m.y - H.y) / d * 90; m.stun = Math.max(m.stun, .5); } }
    }
    emit('awake', { on: true });
  }
  function usePotion() {
    if (H.potCd > 0 || H.dead) return;
    const recovery = Math.min(H.max - H.hp, H.max * .4); H.hp += recovery; H.potCd = 3;
    emit('heal', { x: H.x, y: H.y, v: Math.round(recovery) });
  }

  // ---------------- combat (본편과 동일한 계산) ----------------
  function damage(m, mult, power, kb, dx, dy, canCrit = true, opt = {}) {
    if (m.dead || (m.invuln > 0)) return 0;
    const s = liveStats();
    const crit = canCrit && Math.random() * 100 < s.crit;
    let raw = s.atk * mult * rnd(.92, 1.08) * (crit ? s.critDmg / 100 : 1);
    if (opt.execute && m.hp / m.max < .35) raw *= 2;
    const dmg = Math.max(1, Math.round(raw * 100 / (100 + m.def * 1.5)));
    m.hp -= dmg; m.flash = V2() ? (crit ? .1 : .07) : .04; m.hitT = .2; m.aggro = true;
    if (!m.boss) m.face = dx < 0 ? 1 : -1;
    const heavy = m.boss ? .25 : m.elite ? .5 : 1;
    const k = (V2() ? kb * (crit ? 1.35 : 1) * (H.T ? 1.25 : 1) : kb * .15) * heavy;
    m.vx += dx * k; m.vy += dy * k * .6;
    if (!m.boss || !m.busy) m.stun = Math.max(m.stun, (V2() ? (.12 + power * .1 + (crit ? .15 : 0)) : .05) * heavy);
    if (!m.boss) m.tele = 0;
    if (V2()) {
      S.hitstop = Math.max(S.hitstop, [0, 3, 5, 8, 11][power] + (crit ? 3 : 0) + (H.T ? 1 : 0));
      shakeAdd(power * 1.2 + (crit ? 2.5 : 0) + (H.T ? 1 : 0));
      emit('hit', { x: m.x - dx * 4, y: m.y, h: 14 * m.scale * (m.boss ? 2.2 : 1), dx, dy, power, crit, T: H.T, boss: m.boss });
    }
    emit('num', { x: m.x + rnd(-4, 4), y: m.y, h: 34 * Math.min(1.6, m.scale) * (m.boss ? 2 : 1), v: dmg, tier: crit ? (H.T ? 3 : 2) : (power >= 3 ? 1 : 0), crit });
    if (crit && V2()) label(m.x, m.y, H.T ? '귀신의 치명타' : '치명타', H.T ? 'critT' : 'crit', 34 * Math.min(1.6, m.scale) * (m.boss ? 2 : 1) + 22);
    if (!opt.noStack) {
      H.stack = Math.min(6, H.stack + 1); H.stackT = 1.2;
      if (!H.T) H.tg = Math.min(100, H.tg + (power >= 2 ? 6 : 4));
    }
    if (m.hp <= 0) kill(m, dx, dy);
    return dmg;
  }
  function kill(m, dx, dy) {
    m.dead = .001; m.vx += dx * (V2() ? 120 : 20); m.vy += dy * 60;
    if (V2()) { S.hitstop = Math.max(S.hitstop, m.boss ? 30 : 10); shakeAdd(m.boss ? 10 : 4); emit('dust', { x: m.x, y: m.y, p: 4 }); }
    if (!H.T) H.tg = Math.min(100, H.tg + 10);
    S.stats.kills++; S.exp += m.D.exp(m.lv);
    label(H.x, H.y, `+${Math.round(m.D.exp(m.lv))} EXP`, 'exp', 84);
    emit('kill', { id: m.id, kind: m.kind, boss: m.boss });
    if (m.boss) { S.gateClosed = false; emit('bossbar', { m: null }); emit('banner', { title: '늑대왕 펜리 처치', sub: '폐허에 정적이 돌아왔다' }); }
  }
  function shakeAdd(a) { if (S.settings.shake) S.shake = Math.min(10, Math.max(S.shake, a)); }
  function inBox(m, reach, half, ox = 0, oy = 0) {
    const [dx, dy] = DIRV[H.dir], hx = H.x + ox, hy = H.y + oy;
    let tx = m.x, ty = m.y, big = 8 * (m.scale - 1);
    if (m.bw) { tx = clamp(hx, m.x - m.bw, m.x + m.bw); ty = clamp(hy, m.y - m.bd, m.y + m.bd); big = 4; }
    const rx = tx - hx, ry = ty - hy;
    const f = rx * dx + ry * dy * 1.15, side = Math.abs(rx * dy - ry * dx);
    return f > -6 - big && f < reach + big && side < half + big;
  }
  function hitArc(reach, half, power, mult, kb, once, opt = {}) {
    let n = 0; const [dx, dy] = DIRV[H.dir];
    for (const m of S.mons) { if (m.dead || (once && once.has(m))) continue; if (inBox(m, reach, half)) { damage(m, mult, power, kb, dx || (m.x - H.x) / 40, dy || (m.y - H.y) / 40, true, opt); n++; once && once.add(m); } }
    return n;
  }
  const edgeDist = (m, x, y) => Math.hypot(Math.max(0, Math.abs(x - m.x) - (m.bw || 0)), Math.max(0, Math.abs(y - m.y) - (m.bd || 0)) * 1.1);

  // ---------------- fx (논리 쪽: 타이밍·판정이 있는 것만) ----------------
  const addFx = o => { S.fx.push(o); emit('fx', { fx: o }); return o; };
  const later = (sec, fn) => S.timers.push({ t: sec, fn });
  function label(x, y, text, cls, h = 70) { emit('label', { x, y, h, text, cls }); }
  function shockLine(x, y, str) {
    const [fx, fy] = DIRV[H.dir], T = H.T, n = (T ? 6 : 4) + (LEG.cleave ? 2 : 0), step = T ? 15 : 14;
    const sx = fx, sy = fy * .8;
    for (let i = 0; i < n; i++) addFx({ k: 'col', x: x + sx * i * step, y: y + sy * i * step + rnd(-2, 2), t: -i * .035, life: .42, f: fx || 1, T, i, str });
    addFx({ k: 'qhit', x, y, sx, sy, t: 0, n, step, T, once: new Set(), life: .35, w: (T ? 22 : 17) });
    if (V2()) shakeAdd(4 + str * 1.5);
  }
  function fistFx(small) { const [fx, fy] = DIRV[H.dir]; emit('fist', { x: H.x + fx * 22, y: H.y + fy * 14, dir: H.dir, small, T: H.T, heavy: H.combo === 3 }); }

  // ---------------- update ----------------
  function update(dt) {
    S.tGame += dt;
    for (const tm of S.timers) { tm.t -= dt; if (tm.t <= 0 && !tm.done) { tm.done = true; tm.fn(); } }
    S.timers = S.timers.filter(t => !t.done);
    const M = S.map;
    for (const k in H.cd) H.cd[k] = Math.max(0, H.cd[k] - dt);
    H.dashCd = Math.max(0, H.dashCd - dt); H.potCd = Math.max(0, H.potCd - dt);
    H.comboT -= dt; H.stackT -= dt; if (H.stackT <= 0) H.stack = 0; H.inv -= dt; H.hurt -= dt; H.t2 += dt; H.stun -= dt;
    if (H.T) {
      H.tAwake += dt; H.tg -= 5 * dt;
      if (H.tg <= 0) { H.tg = 0; toggleR(); emit('toast', { text: '투기가 바닥나 해방이 풀렸어요' }); }
    }
    updateNpcs(dt);
    if (H.dead) { H.dead += dt; return updateMons(dt); }
    let mx = S.input.jx, my = S.input.jy; const K = S.input.keys;
    if (K.ArrowLeft || K.a) mx = -1; if (K.ArrowRight || K.d) mx = 1; if (K.ArrowUp) my = -1; if (K.ArrowDown || K.s) my = 1;
    const md = Math.hypot(mx, my); if (md > 1) { mx /= md; my /= md; }
    const s = liveStats(); const spd = 60 * (1 + s.move / 100) * (M.moveMul || 1);
    if (H.stun > 0) { H.vx *= .8; H.vy *= .8; }
    else if (H.st === 'idle' || H.st === 'walk') {
      H.vx = mx * spd; H.vy = my * spd * .85; H.st = md > .15 ? 'walk' : 'idle';
      if (md > .15) { if (Math.abs(mx) > Math.abs(my)) { H.dir = mx < 0 ? 'l' : 'r'; H.face = mx < 0 ? -1 : 1; } else H.dir = my < 0 ? 'u' : 'd'; }
      if (S.input.hold && !M.safe) startAtk();
    } else if (H.st === 'atk') {
      const sp = 1 + (s.aspd + H.stack * 5) / 100; H.t += dt * sp; H.vx *= .7; H.vy *= .7;
      const heavy = H.combo === 3, A = DATA.skills.A;
      if (!H.hitDone && H.t >= BASIC_HIT_TIME) {
        H.hitDone = true; const [fx, fy] = DIRV[H.dir]; H.vx = fx * (heavy ? 50 : 25); H.vy = fy * (heavy ? 40 : 20);
        hitArc(H.T ? 46 : 40, 15, heavy ? 2 : 1, (heavy ? A.heavy : A.mult), heavy ? 95 : 55, null, { basic: true });
        fistFx();
      }
      if (H.t >= .3) { H.st = 'idle'; deq(); }
    } else if (H.st === 'q') {
      H.t += dt; H.vx *= .6; H.vy *= .6;
      const [fx, fy] = DIRV[H.dir];
      if (!H.hitDone && H.t >= COLLAPSE_HIT_TIME) { H.hitDone = true; H.vx = fx * 90; H.vy = fy * 70; shockLine(H.x + fx * 14, H.y + fy * 10, H.T ? 2 : 1.4); }
      if (H.t >= .42) { H.st = 'idle'; deq(); }
    } else if (H.st === 'dash') {
      H.t += dt; const sk = H.skillDash; const v = sk ? 330 : 260; H.vx = H.ddx * v; H.vy = H.ddy * v * .85;
      if (((H.t * 60) | 0) % 2 === 0) emit('ghost', { x: H.x, y: H.y });
      if (sk) hitArc(26, 16, 2, DATA.skills.W.mult * DATA.skillGrow('W', S.lv), 130, H.dashHit);
      if (H.t >= (sk ? .2 : .16)) { H.st = sk ? 'atk' : 'idle'; if (sk) { H.t = .12; H.hitDone = true; H.combo = 3; } H.vx *= .2; H.vy *= .2; deq(); }
    } else if (H.st === 'e') { H.t += dt; H.vx = H.vy = 0; if (H.t > .35) { H.st = 'idle'; deq(); } }
    moveBody(H, H.vx * dt, H.vy * dt);
    if (!H.T && H.hp < H.max) H.hp = Math.min(H.max, H.hp + H.max * (M.safe ? .1 : .006) * dt);
    if (M.safe) H.tg = Math.min(100, H.tg + 4 * dt);   // 데모 편의: 안전 지역에서 투기 서서히 회복
    for (const e of M.exits || []) if (H.x > e.x && H.x < e.x + e.w && H.y > e.y && H.y < e.y + e.h) { if (!S.exitReq) { S.exitReq = e; emit('exit', { exit: e }); } }
    if (M.arena && !S.boss && !S.bossDone && M.arenaReady && M.arenaReady(S)) {
      const a = M.arena; if (Math.hypot(H.x - a.x, (H.y - a.y) * 1.2) < a.r) startBoss();
    }
    updateMons(dt);
    for (const w of S.waves) { w.t += dt; w.x += w.vx * dt; w.y += w.vy * dt; }
    S.waves = S.waves.filter(w => w.t < w.life);
    for (const tl of S.teles) { tl.t += dt; if (tl.t >= tl.dur && !tl.fired) { tl.fired = true; tl.onEnd && tl.onEnd(tl); } }
    S.teles = S.teles.filter(t => t.t < t.dur + .12);
  }
  function deq() { if (H.queue) { const q = H.queue; H.queue = null; press(q); } }
  function stepFx(dt) {
    for (const o of S.fx) {
      o.t += dt;
      if (o.k === 'col' && o.t >= 0 && !o.done) { o.done = true; if (V2()) emit('colBurst', { x: o.x, y: o.y, T: o.T, i: o.i }); }
      if (o.k === 'qhit') {
        for (let i = 0; i < o.n; i++) {
          if (o.t < i * .035) continue; const cx = o.x + o.sx * i * o.step, cy = o.y + o.sy * i * o.step;
          for (const m of S.mons) { if (m.dead || o.once.has(m)) continue; if (m.bw ? (Math.max(0, Math.abs(m.x - cx) - m.bw) < 12 && Math.max(0, Math.abs(m.y - cy) - m.bd) < o.w) : (Math.abs(m.x - cx) < 12 + 6 * (m.scale - 1) && Math.abs(m.y - cy) < o.w + 6 * (m.scale - 1))) { o.once.add(m); damage(m, DATA.skills.Q.mult * DATA.skillGrow('Q', S.lv), 3, 260, o.sx || (m.x - cx) / 30, o.sy || (m.y - cy) / 30, true); } }
        }
      }
    }
    S.fx = S.fx.filter(o => o.t < o.life);
    S.shake *= Math.pow(.0005, dt); if (S.shake < .3) S.shake = 0;
    S.dark = Math.max(0, S.dark - dt * 2.4);
  }
  function updateMons(dt) {
    for (const m of S.mons) {
      m.flash -= dt; m.hitT -= dt; m.press -= dt; m.fear -= dt; m.t += dt; if (m.invuln) m.invuln -= dt;
      if (m.dead) { m.dead += dt; if (m.boss) { m.vx = m.vy = 0; continue; } m.x += m.vx * dt; m.y += m.vy * dt; m.vx *= .9; m.vy *= .9; continue; }
      moveBody(m, m.vx * dt, m.vy * dt, 6, 4);
      m.vx *= Math.pow(.0009, dt); m.vy *= Math.pow(.0009, dt);
      if (m.boss) { bossAI(m, dt); continue; }
      if (m.stun > 0) { m.stun -= dt; continue; }
      const dx = H.x - m.x, dy = H.y - m.y, d = Math.hypot(dx, dy) || 1;
      if (!m.aggro && !H.dead && d < (m.elite ? 120 : 84)) m.aggro = true;
      if (m.aggro && (H.dead || (m.zone && Math.hypot(m.x - m.home.x, m.y - m.home.y) > 240))) { m.aggro = false; m.hp = m.max; }
      const sp = m.spd;
      if (m.tele > 0) {
        m.tele -= dt;
        if (m.tele <= 0) { m.vx += dx / d * 200; m.vy += dy / d * 140; m.biteCd = rnd(1.4, 2.4) * (m.elite ? .7 : 1); emit('lunge', { id: m.id });
          if (d < 30 * m.scale && !H.dead) hurtHero(m.atk, m); }
      } else if (m.aggro) {
        m.face = dx < 0 ? -1 : 1;
        if (d > 22 * m.scale) { moveBody(m, dx / d * sp * dt, dy / d * sp * .8 * dt, 6, 4); m.st = 'run'; }
        else { m.st = 'idle'; m.biteCd -= dt; if (m.biteCd <= 0) m.tele = m.elite ? .55 : .45; }
      } else {
        m.wander -= dt;
        if (m.wander <= 0) { m.wander = rnd(1.5, 4); m.wx = m.home.x + rnd(-40, 40); m.wy = m.home.y + rnd(-30, 30); }
        const wx = m.wx - m.x, wy = m.wy - m.y, wd = Math.hypot(wx, wy);
        if (wd > 4) { moveBody(m, wx / wd * sp * .4 * dt, wy / wd * sp * .3 * dt, 6, 4); m.st = 'run'; m.face = wx < 0 ? -1 : 1; } else m.st = 'idle';
      }
      for (const o of S.mons) { if (o === m || o.dead) continue; const ox = m.x - o.x, oy = m.y - o.y, od = Math.hypot(ox, oy); if (od < 16 && od > 0) moveBody(m, ox / od * 20 * dt, oy / od * 20 * dt, 6, 4); }
    }
    const gone = S.mons.filter(m => m.dead > (m.boss ? 2.4 : 2.2));
    for (const m of gone) emit('despawn', { id: m.id });
    S.mons = S.mons.filter(m => !(m.dead > (m.boss ? 2.4 : 2.2)));
  }
  function hurtHero(raw, src) {
    if (H.inv > 0 || H.dead || S.godMode) return;
    const dmg = Math.max(1, Math.round(raw * rnd(.9, 1.1) * 100 / (100 + STATS.def) * (H.T ? .75 : 1)));
    H.hp -= dmg; H.hurt = HERO_HURT_TIME; H.inv = .35; if (V2()) shakeAdd(3);
    emit('num', { x: H.x, y: H.y, h: 60, v: dmg, tier: -1 }); emit('heroHurt', { src: src && src.kind });
    if (H.hp <= 0) die();
  }
  function die() {
    H.hp = 0; H.dead = .001; if (H.T) { H.T = false; emit('awake', { on: false }); } S.stats.deaths++;
    if (S.boss) { S.gateClosed = false; emit('bossbar', { m: null }); }
    emit('death', {});
  }
  function revive() {
    H.dead = 0; H.st = 'idle'; H.hp = H.max; H.hurt = 0; H.inv = 1;
    if (S.boss && !S.boss.dead) { S.mons = S.mons.filter(m => m !== S.boss && !(m.kind === 'wolf' && !m.zone)); emit('despawn', { id: S.boss.id }); S.boss = null; }
    const r = S.map.respawn; H.x = r[0]; H.y = r[1];
  }

  // ---------------- boss: 늑대왕 펜리 (본편 bossAI 이식) ----------------
  const play = (m, name) => { m.anim = name; m.animT0 = S.tGame; };
  function startBoss(at) {
    const a = at || S.map.arena; const m = mkMon('fenri', 12, a.x, a.y - 20, { zone: null });
    m.aggro = true; m.ai = { cd: { charge: 2.5, combo: 1, roar: 7, summon: 12 }, phase: 1 }; m.rageCd = 0; m.face = H.x < m.x ? -1 : 1;
    S.mons.push(m); S.boss = m; S.gateClosed = true;
    emit('bossbar', { m }); emit('banner', { title: '늑대왕 펜리', sub: '폐허의 문이 닫혔다' }); emit('bossSpawn', { id: m.id, x: m.x, y: m.y });
    S.dark = .5; shakeAdd(6);
    roarAt(m, 60, 1.1);
    return m;
  }
  function tele(o) { o.t = 0; S.teles.push(o); emit('tele', { tele: o }); return o; }
  function roarAt(m, r, dur, then) {
    m.busy = dur + .35; play(m, 'idle');
    later(Math.max(0, dur - ROAR_HIT - 1 / 60), () => { if (!m.dead) play(m, 'roar'); });
    tele({ shape: 'circle', x: m.x, y: m.y, r, dur, onEnd: () => { if (m.dead) return; roarHit(m, r); then && then(); } });
  }
  function roarHit(m, r) {
    addFx({ k: 'ring', x: m.x, y: m.y, t: 0, life: .5, r0: 8, r1: r + 10, col: ['#efe7d2', '#8a7a66', '#3a3028'] }); shakeAdd(6); emit('roar', { x: m.x, y: m.y });
    if (Math.hypot(H.x - m.x, (H.y - m.y) * 1.2) < r && !H.dead && H.inv <= 0) { S.lastBossHit = { kind: 'roar', anim: m.anim, at: S.tGame - m.animT0 }; hurtHero(m.atk * .9, m); H.stun = .7; label(H.x, H.y, '기절', 'dispel', 84); }
  }
  function bossAI(m, dt) {
    const A = m.ai, dx = H.x - m.x, dy = H.y - m.y, d = edgeDist(m, H.x, H.y);
    if (H.dead) { if (m.anim !== 'idle') play(m, 'idle'); return; }
    for (const k in A.cd) A.cd[k] -= dt * (m.rage ? 1.4 : 1);
    if (m.rageCd > 0) { m.rageCd -= dt; if (m.rageCd <= 0 && A.phase === 2 && !m.rage) enrage(m); }
    if (A.phase === 1 && m.hp < m.max * .5) {
      A.phase = 2; m.invuln = 1.6; m.phaseLock = true; m.stun = 0; m.charge = null;
      emit('banner', { title: '펜리가 분노한다', sub: '광폭화 — 위압으로 끌 수 있다' });
      roarAt(m, 80, 1.2, () => { summon(m, 3); enrage(m); m.phaseLock = false; });
      return;
    }
    if (m.stun > 0) { m.stun -= dt; if (m.anim !== 'hurt') play(m, 'hurt'); return; }
    if (m.busy > 0) { m.busy -= dt; if (m.charge) chargeStep(m, dt); return; }
    if (Math.abs(dx) > 12) m.face = dx < 0 ? -1 : 1;
    const spd = m.spd * (m.rage ? 1.35 : 1);
    if (A.cd.summon <= 0 && A.phase === 2 && S.mons.filter(x => !x.dead && !x.boss).length < 3) { A.cd.summon = 16; roarAt(m, 46, .8, () => summon(m, 3)); return; }
    if (A.cd.roar <= 0 && d < 70) { A.cd.roar = 9; roarAt(m, 86, 1.0); return; }
    if (A.cd.charge <= 0 && d > 40) {
      A.cd.charge = 6; m.busy = 1.45; play(m, 'idle');
      const ang = Math.atan2(dy, dx); m.face = Math.cos(ang) < 0 ? -1 : 1;
      tele({ shape: 'rect', x: m.x, y: m.y, ang, len: 190, w: 2 * m.bd + 12, dur: .8, onEnd: () => { if (m.dead) return; m.charge = { ang, t: 0, hit: false }; play(m, 'charge'); } });
      return;
    }
    if (A.cd.combo <= 0 && d < 22) {
      A.cd.combo = 3.4; m.busy = 1.4; play(m, 'idle');
      for (let i = 0; i < 3; i++) later(i * .42, () => {
        if (m.dead || H.dead || m.stun > 0) return;
        if (Math.abs(H.x - m.x) > 8) m.face = H.x < m.x ? -1 : 1;
        const cx = m.x + m.face * m.headX, cy = m.y + clamp(H.y - m.y, -10, 10);
        later(.38 - BITE_HIT, () => { if (!m.dead && m.stun <= 0) play(m, 'bite'); });
        tele({ shape: 'circle', x: cx, y: cy, r: 28, dur: .38, onEnd: () => { if (m.dead || m.stun > 0) return; moveBody(m, m.face * 8, 0, 24, 8); emit('bite', { x: cx, y: cy }); if (Math.hypot(H.x - cx, (H.y - cy) * 1.2) < 30) { S.lastBossHit = { kind: 'bite', anim: m.anim, at: S.tGame - m.animT0 }; hurtHero(m.atk * .7, m); } } });
      });
      return;
    }
    const tx = H.x - m.face * (m.bw - 4), ty = H.y, ex = tx - m.x, ey = ty - m.y, el = Math.hypot(ex, ey);
    if (d > 10 && el > 4) { moveBody(m, ex / el * spd * dt, ey / el * spd * .8 * dt, 24, 8); if (m.anim !== 'run') play(m, 'run'); }
    else if (m.anim !== 'idle') play(m, 'idle');
  }
  function chargeStep(m, dt) {
    const c = m.charge; c.t += dt; const v = 300;
    const ox = m.x, oy = m.y; moveBody(m, Math.cos(c.ang) * v * dt, Math.sin(c.ang) * v * .8 * dt, 24, 8);
    if (((c.t * 60) | 0) % 3 === 0) emit('dust', { x: m.x - m.face * 30, y: m.y, p: 1 });
    if (!c.hit && Math.abs(H.x - m.x) < m.bw && Math.abs(H.y - m.y) < m.bd + 8) { c.hit = true; S.lastBossHit = { kind: 'charge', anim: m.anim, at: S.tGame - m.animT0 }; hurtHero(m.atk * 1.4, m); H.vx += Math.cos(c.ang) * 200; }
    if (c.t > .5 || (Math.abs(m.x - ox) + Math.abs(m.y - oy) < .5)) { m.charge = null; m.busy = .3; play(m, 'idle'); if (V2()) shakeAdd(4); }
  }
  function enrage(m) {
    if (m.dead) return; m.rage = true; m.atk *= 1.3;
    play(m, 'enrage'); m.busy = Math.max(m.busy || 0, .5); m.enrageT = S.tGame;
    label(m.x, m.y, '광폭화', 'dispel', 130); S.dark = Math.max(S.dark, .3); emit('enrage', { id: m.id });
  }
  function dispelBoss(m) { m.rage = false; m.atk /= 1.3; m.rageCd = 15; m.stun = 2; play(m, 'hurt'); emit('dispel', { id: m.id }); }
  function summon(m, n) {
    for (let i = 0; i < n; i++) { const a = i / n * 6.28 + rnd(0, 1); const x = m.x + Math.cos(a) * 80, y = m.y + Math.sin(a) * 40; if (boxFree(x, y, 6, 4)) { const w = mkMon('wolf', 9, x, y, { zone: null }); w.aggro = true; S.mons.push(w); emit('dust', { x, y, p: 3 }); } }
  }

  // ---------------- NPC (순찰·배회·작업) ----------------
  // 행동은 데이터(n.ai)로 지정한다. 렌더러는 n.st / n.act / n.actT 만 읽어 모션을 고른다.
  function updateNpcs(dt) {
    for (const n of S.npcs) {
      n.t += dt;
      const talkLock = S.talking === n;
      if (talkLock) { n.st = 'idle'; n.face = H.x < n.x ? -1 : 1; continue; }
      if (n.ai === 'patrol' || n.ai === 'wander' || n.ai === 'work') {
        if (n.act) { n.actT += dt; if (n.actT >= n.act.dur) { n.act = null; n.actT = 0; } else { n.st = n.act.kind; continue; } }
        if (n.wait > 0) { n.wait -= dt; n.st = 'idle'; continue; }
        let tx, ty;
        if (n.ai === 'wander') { if (!n.goal) { const a = n.area; n.goal = [rnd(a[0], a[2]), rnd(a[1], a[3])]; } [tx, ty] = n.goal; }
        else { const p = n.path[n.wp]; tx = p[0]; ty = p[1]; }
        const dx = tx - n.x, dy = ty - n.y, d = Math.hypot(dx, dy);
        if (d < 2) {
          if (n.ai !== 'wander') {
            const p = n.path[n.wp]; n.wp = (n.wp + 1) % n.path.length; n.wait = p[2] || 0;
            if (p[3]) { n.act = { kind: p[3], dur: p[4] || 2 }; n.actT = 0; if (p[5] != null) n.face = p[5]; }
          } else { n.goal = null; n.wait = rnd(1, 3.5); }
          n.st = 'idle'; continue;
        }
        const sp = (n.speed || 26) * dt;
        const ox = n.x, oy = n.y;
        const nx = n.x + dx / d * sp, ny = n.y + dy / d * sp * .85;
        if (Math.hypot(nx - H.x, (ny - H.y) * 1.4) > 10) { n.x = nx; n.y = ny; }
        n.st = (Math.abs(n.x - ox) + Math.abs(n.y - oy) > 0.01) ? 'walk' : 'idle';
        if (Math.abs(dx) > 1) n.face = dx < 0 ? -1 : 1;
        n.dirY = Math.abs(dy) > Math.abs(dx) ? (dy < 0 ? 'u' : 'd') : 's';
      }
    }
  }
  function nearInteract() {
    const M = S.map; let best = null, bd = 1e9;
    for (const n of S.npcs) { if (!n.talk) continue; const d = Math.hypot(n.x - H.x, (n.y - H.y) * 1.3); if (d < (n.reach || 30) && d < bd) { bd = d; best = { kind: 'npc', npc: n, label: '대화' }; } }
    for (const o of M.interacts || []) { const d = Math.hypot(o.x - H.x, (o.y - H.y) * 1.3); if (d < (o.r || 26) && d < bd) { bd = d; best = { kind: o.kind, obj: o, label: o.label }; } }
    return best;
  }

  // ---------------- loop ----------------
  let acc = 0;
  function advance(elapsed) {
    acc += Math.min(.1, elapsed); let steps = 0;
    while (acc >= DT) {
      acc -= DT; if (S.paused || !S.map) { acc = 0; break; }
      if (S.hitstop > 0) { S.hitstop--; S.shake *= .96; continue; }
      let dt = DT; if (S.slowT > 0) { S.slowT -= DT; dt *= .3; }
      update(dt); stepFx(dt); steps++;
    }
    return steps;
  }

  return {
    S, get H() { return H; }, get STATS() { return STATS; }, liveStats, setMap, press, advance, usePotion, revive, nearInteract,
    startBoss, spawnMon, toggleR, heroDirs: DIRV, edgeDist, blocked,
    clearExit() { S.exitReq = null; },
    dev: { tg: () => { H.tg = 100; }, boss: () => { if (!S.boss && S.map.arena) { S.bossDone = false; startBoss(); } }, god: v => { S.godMode = v; }, hurtBoss: f => { if (S.boss) S.boss.hp = Math.max(1, S.boss.max * f); } },
  };
}
