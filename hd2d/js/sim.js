/* =========================================================
   HD-2D 데모 — 게임 로직 (렌더링과 분리)
   - 공통 수치·판정은 본편 DATA를 사용한다. 귀왕 리메이크는 berserker.js에서 관리한다.
   - 좌표는 본편과 같은 "논리 픽셀" 평면 (x, y). 렌더러가 3D 월드로 투영한다.
   - Three.js / DOM 을 전혀 참조하지 않는다. 렌더러·UI 는 sim.ev 이벤트를 소비한다.
   - v2: 직업은 본편 JOBS 카탈로그(js/jobs.js)에서 읽고, 공통 수식은 js/shared/combat-core.js,
         아르카 주문은 본편 ARCA_COMBAT(js/arca-combat.js)를 그대로 주입해 쓴다.
   ========================================================= */
/* global DATA, JOBS, COMBAT_CORE, ARCA_COMBAT */
import { SHADOW_JOB, createShadow, shadowDrain } from './shadow.js';
import { createBerserker, hanmaJob, HANMA_BUILDS } from './berserker.js';
import { findRoute, safePoint, segmentFree, walkCache } from './navigation.js';
import { monDef } from './monsters.js';
export const DT = 1 / 60;
const CC = globalThis.COMBAT_CORE;
const { HERO_HURT: HERO_HURT_TIME } = CC.T;
const { BITE_HIT, ROAR_HIT } = CC.T.FENRI;
const DIRV = CC.DIRV;
export const BASE_MOVE_SPEED = 105;
/** v4.4.4 펜리 화면 배율. 기존 시트를 그대로 키우고, 몸통 판정·머리 위치·이동 발자국을 같은 비율로 맞춘다 (체력·공격력·쿨다운은 그대로) */
export const FENRI_SCALE = 1.6;
const BOSS_HW = Math.round(24 * FENRI_SCALE), BOSS_HH = Math.round(8 * FENRI_SCALE);
/** 직업 어댑터: 본편 JOBS 항목에 HD-2D 쪽 플레이 가능 여부·자원 문구를 덧붙인다 */
export const JOB_IDS = ['hanma', 'ironblood', 'arca', 'heukyeong'];
export function jobInfo(id) {
  const j = id === 'hanma' ? hanmaJob() : id === 'heukyeong' ? SHADOW_JOB : JOBS.get(id);
  if (!j) return null;
  return { ...j, playableHere: j.playable };
}
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const HERO_CONST = { HERO_HURT_TIME, IRON: CC.T.IRON };

export function createSim(opts = {}) {
  const character = opts.character;
  let progress = null;
  const S = {
    lv: character?.lv ?? opts.lv ?? 12, tGame: 0, hitstop: 0, shake: 0, slowT: 0, dark: 0,
    map: null, mons: [], shadowDomain: null, npcs: [], fx: [], waves: [], teles: [], timers: [], ev: [],
    boss: null, input: opts.input || { jx: 0, jy: 0, hold: false, keys: {} }, settings: { fx: 2, shake: true },
    stats: { kills: 0, deaths: 0 }, exp: 0, gateClosed: false,
  };
  const V2 = () => S.settings.fx !== 1;
  const emit = (type, o = {}) => { o.type = type; S.ev.push(o); return o; };
  let H = null, STATS = null;
  const LEG = {};
  const initialJob = jobInfo(opts.job);
  let job = initialJob?.playableHere ? initialJob : jobInfo(JOBS.defaultId);
  let hanmaBuild = HANMA_BUILDS.includes(opts.hanmaBuild) ? opts.hanmaBuild : '';
  function syncBuild() {
    for (const key in LEG) delete LEG[key];
    if (character) Object.assign(LEG, ITEM_RULES.legendFlags(character, job));
    else if (job.id === 'hanma' && hanmaBuild) { LEG[hanmaBuild] = true; LEG[hanmaBuild + '_s'] = true; }
  }
  syncBuild();
  const berserker = createBerserker({
    hero: () => H, state: () => S, flags: () => LEG, stats: liveStats, job: () => job,
    aim, hit: damage, free: (...a) => boxFree(...a), emit, later,
    wave: w => S.waves.push(w), shake: shakeAdd, release: deq,
  });
  const isIron = () => job.id === 'ironblood', isArca = () => job.id === 'arca', isHanma = () => job.id === 'hanma', isShadow = () => job.id === 'heukyeong';
  const shadow = createShadow({ hero: () => H, state: () => S, flags: () => LEG, aim, damage,
    free: (...a) => boxFree(...a), inputDirection: () => {
      const { jx, jy, keys: K } = S.input;
      const x = Number(!!(K.ArrowRight || K.d)) - Number(!!(K.ArrowLeft || K.a));
      const y = Number(!!(K.ArrowDown || K.s)) - Number(!!(K.ArrowUp || K.w));
      return x || y ? [x, y] : [jx, jy];
    }, emit, release: deq });
  // 본편 ARCA_COMBAT 을 그대로 사용 — 판정·이펙트 데이터만 만들고 그리기는 렌더러 몫
  const arca = ARCA_COMBAT.create({
    hero: () => H, world: () => ({ mons: S.mons, map: { exits: S.map ? S.map.exits || [] : [] } }), flags: () => LEG,
    scaleSkill: key => job.scaleSkill(key, S.lv), stats: () => liveStats(),
    damage: (...a) => damage(...a), moveBody: (...a) => moveBody(...a), boxFree: (x, y, hw, hh) => boxFree(x, y, hw, hh), dispel: m => dispel(m),
    direction: dir => DIRV[dir],
    inputDirection: () => { const K = S.input.keys; return [S.input.jx + (+!!(K.ArrowRight || K.d)) - (+!!(K.ArrowLeft || K.a)), S.input.jy + (+!!(K.ArrowDown || K.s)) - (+!!(K.ArrowUp || K.w))]; },
    toast: text => emit('toast', { text }),
    release: () => { H.st = 'idle'; deq(); },
  });
  S.magic = arca.effects;

  // ---------------- stats ----------------
  const awakenDrain = () => isShadow() ? shadowDrain(LEG) : CC.awakenDrain(job.id, LEG, ARCA_COMBAT.drain);
  function calcStats() {
    S.lv = character?.lv ?? S.lv;
    const s = job.base(S.lv);
    if (character) {
      for (const it of ITEM_RULES.equipped(character, job)) for (const [key, n] of Object.entries(ITEM_RULES.itemStats(it))) {
        s[key] = (s[key] || 0) + n;
      }
      for (const key of ['hp', 'atk', 'def']) s[key] = Math.round(s[key]);
      syncBuild();
    }
    STATS = s; if (H) H.max = s.hp; return s;
  }
  function liveStats() {
    if (!isShadow()) return CC.liveStats(job.id, STATS, H, LEG, ARCA_COMBAT.powerScale);
    return { ...STATS, atk: STATS.atk * (H.T ? 1.2 : 1), move: STATS.move + (H.T ? 12 : 0) };
  }
  function setJob(id) {
    const info = jobInfo(id); if (!info || !info.playableHere) return false;
    if (job.id === id && id === 'hanma') return true;
    job = info; syncBuild(); const keep = H ? { x: H.x, y: H.y, dir: H.dir } : null;
    for (const m of S.mons) m.wallImpact = null;
    S.waves = S.waves.filter(w => !w.physical);
    newHero(); if (keep) Object.assign(H, keep);
    arca.reset(); S.magic = arca.effects; emit('job', { id }); emit('awake', { on: false });
    return true;
  }

  // ---------------- map / collision ----------------
  function setMap(map, x, y) {
    S.map = map; S.mons = []; S.shadowDomain = null; S.bossDone = false; S.fx = []; S.waves = []; S.teles = []; S.shots = []; S.timers = []; S.boss = null; S.gateClosed = false;
    S.npcs = (map.npcs || []).map(n => ({ ...n, x: n.x, y: n.y, vx: 0, vy: 0, face: n.face || 1, t: Math.random() * 3, st: 'idle', wp: 0, wait: rnd(.5, 2), act: null, actT: 0 }));
    if (!H) newHero();
    H.x = x; H.y = y;
    { const p = spawnPoint(x, y, 5, 4); if (p) { H.x = p.x; H.y = p.y; } }
    H.safe = { x: H.x, y: H.y }; H.vx = H.vy = 0; H.st = 'idle'; H.dir = map.startDir || 'u'; H.queue = null; H.queuedPoint = null; H.action = null; H.shadowAction = null; H.stealth = 0; S.hitstop = S.slowT = S.shake = S.dark = 0;
    arca.reset();
    if (map.spawns) for (const s of progress ? progress.fieldSpawns(map.spawns, map) : map.spawns) {
      spawnMon(s.kind, s.lv, s.x, s.y, { zone: s, rage: s.rage });
    }
    emit('map', { id: map.id });
  }
  function staticBlocked(x, y) {
    const M = S.map;
    if (x < M.bounds[0] || y < M.bounds[1] || x > M.bounds[2] || y > M.bounds[3]) return true;
    for (const c of M.colliders) {
      if (c.rx) { const dx = (x - c.x) / c.rx, dy = (y - c.y) / c.ry; if (dx * dx + dy * dy < 1) return true; }
      else if (x > c.x && x < c.x + c.w && y > c.y && y < c.y + c.h) return true;
    }
    return false;
  }
  const gateBlocked = (x, y) => { const g = S.map.gate; return S.gateClosed && g && x > g.x && x < g.x + g.w && y > g.y && y < g.y + g.h; };
  function blocked(x, y, self) {
    if (staticBlocked(x, y) || gateBlocked(x, y)) return true;
    if (self === H) for (const n of S.npcs) if (n.solid !== false && Math.hypot(x - n.x, (y - n.y) * 1.4) < 9) return true;
    return false;
  }
  const boxFree = (x, y, hw, hh, self) => !blocked(x - hw, y - hh, self) && !blocked(x + hw, y - hh, self) && !blocked(x - hw, y, self) && !blocked(x + hw, y, self) && !blocked(x, y, self);
  // v4.4.4: 빠른 이동(넉백·돌진·처치 반동)도 2px 이하 구간으로 나눠 검사한다. 축별로 미끄러지며 막힌 축의 속도만 0.
  function moveBody(e, dx, dy, hw = 5, hh = 4) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 2));
    let hitX = false, hitY = false;
    for (let i = 0; i < n; i++) {
      if (dx && !hitX) { if (boxFree(e.x + dx / n, e.y, hw, hh, e)) e.x += dx / n; else hitX = true; }
      if (dy && !hitY) { if (boxFree(e.x, e.y + dy / n, hw, hh, e)) e.y += dy / n; else hitY = true; }
    }
    if (hitX) e.vx = 0;
    if (hitY) e.vy = 0;
    return hitX || hitY;
  }
  // 스폰·맵 진입·실제 침투 복구에만 쓰는 제한된 안전 위치 검색 (정상 이동 중인 적을 벽 너머로 옮기지 않는다)
  function spawnPoint(x, y, hw, hh, self, maxRadius = 80) {
    if (!S.map) return { x, y };
    return safePoint({ point: { x, y }, bounds: S.map.bounds, step: 3, maxRadius, isFree: (px, py) => boxFree(px, py, hw, hh, self) });
  }
  // 이번 프레임에 벽·게이트 안에 들어가 있으면 마지막 정상 위치로 되돌린다
  function keepOut(e, hw, hh) {
    if (boxFree(e.x, e.y, hw, hh, e)) { e.safe = { x: e.x, y: e.y }; e.trapped = 0; return; }
    if (e.safe && boxFree(e.safe.x, e.safe.y, hw, hh, e)) { e.x = e.safe.x; e.y = e.safe.y; e.vx = e.vy = 0; return; }
    const g = S.map.gate, p = spawnPoint(e.x, e.y, hw, hh, e, 48);
    if (p && !(g && gateBlocked(e.x, e.y) && p.y > g.y + g.h / 2 && e !== H)) { e.x = p.x; e.y = p.y; e.vx = e.vy = 0; e.safe = p; }
    else e.trapped = (e.trapped || 0) + 1;
  }
  // 몬스터 길찾기용 정적 충돌 캐시 (맵·발자국 단위로 공유)
  const navCache = new WeakMap();
  function monFree(hw = 6, hh = 4) {
    const M = S.map, key = hw + 'x' + hh;
    let maps = navCache.get(M); if (!maps) navCache.set(M, maps = {});
    const free = maps[key] || (maps[key] = walkCache(M.bounds, (x, y) => !staticBlocked(x - hw, y - hh) && !staticBlocked(x + hw, y - hh) && !staticBlocked(x - hw, y) && !staticBlocked(x + hw, y) && !staticBlocked(x, y)));
    return (x, y) => free(x, y) && !(S.gateClosed && (gateBlocked(x - hw, y) || gateBlocked(x + hw, y) || gateBlocked(x, y - hh)));
  }
  // 근접 공격·피해 판정용 시야: 정적 벽이나 닫힌 게이트가 사이에 있으면 false
  const clearLine = (a, b) => segmentFree(a, b, (x, y) => !staticBlocked(x, y) && !gateBlocked(x, y), 3);
  function planRoute(m) {
    m.routeAt = S.tGame + .6 + Math.random() * .3;
    if (S.navBudget <= 0 || Math.hypot(H.x - m.x, H.y - m.y) > 320) return;
    S.navBudget--;
    const r = findRoute({ bounds: S.map.bounds, isFree: monFree(), start: { x: m.x, y: m.y }, goal: { x: H.x, y: H.y }, step: 10, goalRadius: 18 * m.scale, maxNodes: 900, maxGrid: 60000 });
    if (r.ok && r.points.length > 1) {
      let len = 0; for (let i = 1; i < r.points.length; i++) len += Math.hypot(r.points[i].x - r.points[i - 1].x, r.points[i].y - r.points[i - 1].y);
      m.route = { points: r.points.slice(1), i: 0, until: S.tGame + 1 + 1.6 * len / Math.max(20, m.spd) }; m.routeFail = 0; return;
    }
    m.route = null;
    m.routeFail = (m.routeFail || 0) + 1;
    if (m.routeFail >= 3) { m.aggro = false; m.routeFail = 0; m.reaggroAt = S.tGame + 3; m.wander = 0; }
  }

  // ---------------- monsters ----------------
  function mkMon(kind, lv, x, y, o = {}) {
    const D = monDef(kind);
    const m = { kind, D, lv, x, y, vx: 0, vy: 0, hp: D.hp(lv), max: D.hp(lv), atk: D.atk(lv), def: D.def(lv), spd: D.spd, scale: D.scale,
      st: 'idle', t: Math.random() * 2, face: -1, flash: 0, stun: 0, press: 0, fear: 0, rage: !!o.rage, dead: 0, tele: 0, biteCd: 1 + Math.random() * 2,
      home: { x, y }, zone: o.zone, aggro: false, wander: 0, wx: x, wy: y, elite: !!D.elite, boss: !!D.boss, hitT: 0, id: ++uid };
    if (m.rage) { m.atk *= 1.25; m.spd *= 1.2; }
    if (m.boss) { m.bw = Math.round(50 * FENRI_SCALE); m.bd = Math.round(14 * FENRI_SCALE); m.headX = Math.round(50 * FENRI_SCALE); m.anim = 'idle'; m.animT0 = 0; }
    return m;
  }
  let uid = 0;
  function spawnMon(kind, lv, x, y, o) {
    const p = spawnPoint(x, y, 6, 4); if (!p) return null;
    const m = mkMon(kind, lv, p.x, p.y, o); m.safe = p; S.mons.push(m); return m;
  }

  // ---------------- hero ----------------
  function newHero() {
    H = { x: 0, y: 0, vx: 0, vy: 0, dir: 'u', face: 1, st: 'idle', t: 0, t2: 0, combo: 0, comboT: 0, stack: 0, stackT: 0, inv: 0, hurt: 0,
      cd: { Q: 0, W: 0, E: 0 }, dashCd: 0, potCd: 0, T: false, tAwake: 0, queue: null, dead: 0, hits: 0, guard: 0, parry: 0, hitDone: false, max: 1, stun: 0, tg: character ? character.tg ?? 0 : 60, hp: 0, ultCd: H?.ultCd ?? opts.ultCd ?? 0, action: null, shadowAction: null, stealth: 0 };
    calcStats(); H.hp = clamp(character?.hp ?? H.max, 1, H.max);
  }
  function aim(range = 90) {
    let b = null, bd = range;
    for (const m of S.mons) { if (m.dead) continue; const d = Math.hypot(m.x - H.x, (m.y - H.y) * 1.3); if (d < bd) { bd = d; b = m; } }
    if (b) { const dx = b.x - H.x, dy = b.y - H.y; if (Math.abs(dx) > Math.abs(dy) * 1.1) { H.dir = dx < 0 ? 'l' : 'r'; } else H.dir = dy < 0 ? 'u' : 'd'; if (H.dir === 'l' || H.dir === 'r') H.face = H.dir === 'l' ? -1 : 1; }
  }
  function press(k, requested) {
    if (!H || H.dead || S.paused) return;
    if (k === 'I') return emit('interact', { target: nearInteract() });
    if (S.map && S.map.safe && 'AQWER'.includes(k)) return;   // 마을·대장간에서는 전투 입력 무시 (본편과 같음)
    if (S.lv < (job.unlock[k] || 1)) { emit('toast', { text: `Lv.${job.unlock[k]}에 해금됩니다` }); return; }
    if ('AQWERD'.includes(k)) S.lastActAt = S.tGame;
    if (isShadow() && (k === 'A' || 'QWER'.includes(k))) return shadow.start(k);
    if (isShadow() && H.shadowAction) { if (k === 'D') H.queue = k; return; }
    if (isHanma()) {
      if ('AQWER'.includes(k)) return berserker.start(k);
      if (H.action) { if (k === 'D') H.queue = k; return; }
    }
    if (k === 'R') { toggleR(); return; }
    if (H.st === 'dash' || H.st === 'q' || H.st === 'blink') { H.queue = k; H.queuedPoint = requested; return; }
    if (k === 'A') { if (H.st === 'atk') { H.queue = 'A'; return; } startAtk(); return; }
    if (k === 'D') { startDash(false); return; }
    if (H.cd[k] > 0) return;
    if (H.st === 'atk' && (isArca() ? !H.hitDone : H.t < .1)) { H.queue = k; H.queuedPoint = requested; return; }
    if (isArca() && 'QWE'.includes(k)) { arca.cast(k, requested); if (H.cd[k] > 0) emit('skill', { k, job: 'arca' }); return; }
    if (k === 'Q') startQ(); else if (k === 'W') startDash(true); else if (k === 'E') castE();
  }
  function startAtk() { if (isShadow()) return shadow.start('A'); if (isHanma()) return berserker.start('A'); if (isArca()) { arca.basic(); emit('swing', { combo: 1, job: 'arca' }); return; } aim(); H.st = 'atk'; H.t = 0; H.hitDone = false; H.hit2 = false; H.combo = (H.comboT > 0 ? H.combo % 3 : 0) + 1; H.comboT = .7; emit('swing', { combo: H.combo }); }
  function cdMul(k) { return CC.cdMul(job.id, H, k, LEG, ARCA_COMBAT.cooldown); }
  function startQ() { aim(); H.st = 'q'; H.t = 0; H.hitDone = false; H.cd.Q = job.skills.Q.cd * cdMul('Q'); emit('skill', { k: 'Q' }); }
  function startDash(skill) {
    if (!skill && H.dashCd > 0) return;
    let dx = S.input.jx, dy = S.input.jy;
    if (skill || (!dx && !dy)) { aim(); [dx, dy] = DIRV[H.dir]; }
    const d = Math.hypot(dx, dy) || 1;
    H.st = 'dash'; H.t = 0; H.ddx = dx / d; H.ddy = dy / d; H.skillDash = skill; H.dashHit = new Set(); H.inv = skill && isIron() ? CC.T.IRON.INV_SKILL : CC.T.HANMA.INV;
    if (skill) H.cd.W = job.skills.W.cd * cdMul('W'); else H.dashCd = .6;
    if (Math.abs(dx) > Math.abs(dy)) { H.dir = dx < 0 ? 'l' : 'r'; H.face = dx < 0 ? -1 : 1; } else H.dir = dy < 0 ? 'u' : 'd';
    emit('dash', { skill });
  }
  function castE() {
    H.cd.E = job.skills.E.cd; H.st = 'e'; H.t = 0;
    H.guard = LEG.immortal_guard ? 1.9 : CC.T.IRON.GUARD; H.parry = LEG.immortal_guard ? .35 : CC.T.IRON.PARRY;
    addFx({ k: 'ring', x: H.x, y: H.y, t: 0, life: .36, r0: 14, r1: 36, col: ['#e2d192', '#869f97', '#3c5b63'] });
    emit('guard', { x: H.x, y: H.y, dur: H.guard }); emit('skill', { k: 'E' });
  }
  function dispel(m) {
    if (!m.rage || m.phaseLock || m.invuln > 0) return;
    if (m.boss) dispelBoss(m); else { m.rage = false; m.atk /= 1.25; m.spd /= 1.2; }
    progress?.quest.on('dispel');
    addFx({ k: 'shatter', x: m.x, y: m.y, t: 0, life: .6 }); label(m.x, m.y, '광폭 해제', 'dispel', 44 * m.scale * (m.boss ? 2.4 : 1));
  }
  function ironCounter(source) {   // 본편 ironCounter 이식
    H.parry = 0; H.inv = .18;
    const full = LEG.immortal_guard && LEG.immortal_guard_s;
    const strike = m => {
      if (!m || m.dead || m.phaseLock || m.invuln > 0) return;
      const dx = m.x - H.x, dy = m.y - H.y, distance = m.boss ? edgeDist(m, H.x, H.y) : Math.hypot(dx, dy);
      if (distance > (full ? 78 : 62)) return;
      if (m.rage) dispel(m);
      const length = Math.hypot(dx, dy) || 1;
      damage(m, (full ? 2.5 : 1.9) * job.scaleSkill('E', S.lv), 2, 95, dx / length, dy / length);
    };
    if (full) { for (const m of S.mons) strike(m); H.hp = Math.min(H.max, H.hp + H.max * .05); } else strike(source);
    addFx({ k: 'ring', x: H.x, y: H.y, t: 0, life: .38, r0: 9, r1: full ? 76 : 50, col: ['#fff0b3', '#c9a765', '#6c715a'] });
    label(H.x, H.y, '정밀 반격', 'dispel', 84); emit('parry', { x: H.x, y: H.y });
  }
  function ironBlade(mult, reach, angles, execute = false) {   // 본편 ironBlade 이식 (천공참 검기)
    const [x, y] = DIRV[H.dir], heading = Math.atan2(y, x), speed = 182, once = new Set();
    for (const turn of angles) {
      const dx = Math.cos(heading + turn), dy = Math.sin(heading + turn);
      S.waves.push({ x: H.x + x * 12, y: H.y + y * 12, vx: dx * speed, vy: dy * speed, t: 0, life: reach / speed, blade: true, w: angles.length > 1 ? 16 : 23, mult, once, execute, col: H.T ? '#ffdd83' : '#b9e2e8', holy: H.T, id: ++uid });
    }
    emit('blade', {});
  }
  const AWAKE_FX = {
    hanma: { glow: ['#ffd27a', '#e0402a', '#7a0c10'], trail: ['#ff9a5a', '#a01a14', '#3a0608'] },
    ironblood: { glow: ['#fff1b6', '#e9b652', '#95703b'], trail: ['#fff6d9', '#f1cf79', '#a67d35'] },
    arca: { glow: ['#ede6ff', '#ba92f7', '#7242ba'], trail: ['#ede6ff', '#ba92f7', '#7242ba'] },
  };
  function toggleR(force) {
    if (isShadow()) return force ? shadow.endAwake() : shadow.start('R');
    if (isHanma()) return force ? H.T && berserker.endAwake() : berserker.start('R');
    if (H.T) { H.T = false; addFx({ k: 'steam', x: H.x, y: H.y, t: 0, life: .6 }); emit('awake', { on: false }); return; }
    if (force) return;
    if (H.tg < job.awakenMin) { emit('toast', { text: `${job.resource} 부족 (${job.awakenMin} 이상 필요)` }); return; }
    H.T = true; H.tAwake = 0;
    if (V2()) {
      const P = AWAKE_FX[job.id] || AWAKE_FX.hanma;
      S.slowT = .35; S.dark = .85; S.hitstop = Math.max(S.hitstop, 4); shakeAdd(7);
      addFx({ k: 'ring', x: H.x, y: H.y, t: 0, life: .45, r0: 6, r1: 90, col: P.glow });
      addFx({ k: 'ring', x: H.x, y: H.y, t: -.08, life: .5, r0: 4, r1: 60, col: P.trail });
      addFx({ k: 'runeflash', t: 0, life: .16 });
      emit('crack', { x: H.x, y: H.y, n: 11, len: 30, T: true, crater: 16, job: job.id });
      emit('awakeBurst', { x: H.x, y: H.y, job: job.id });
      if (!isArca()) for (const m of S.mons) { if (m.dead) continue; const d = Math.hypot(m.x - H.x, m.y - H.y); if (d > 0 && d < 70 && !m.boss) { m.vx += (m.x - H.x) / d * 140; m.vy += (m.y - H.y) / d * 90; m.stun = Math.max(m.stun, .5); } }
    }
    emit('awake', { on: true });
  }
  function usePotion() {
    if (H.potCd > 0 || H.dead || S.paused || H.hp >= H.max) return;
    if (character && !character.mats.potion) { emit('toast', { text: '회복 물약이 없어요' }); return; }
    if (character) character.mats.potion--;
    const recovery = Math.min(H.max - H.hp, H.max * .4); H.hp += recovery; H.potCd = 3;
    emit('heal', { x: H.x, y: H.y, v: Math.round(recovery) });
    progress?.checkpoint(true);
  }

  // ---------------- combat (본편과 동일한 계산) ----------------
  function damage(m, mult, power, kb, dx, dy, canCrit = true, opt = {}) {
    if (m.dead || m.invuln > 0 || ((progress || isHanma()) && m.phaseLock)) return 0;
    const s = liveStats();
    if (m.guard > 0 && !m.boss && Math.sign(H.x - m.x) === Math.sign(m.face || 1)) { mult *= .35; m.biteCd = 0; if (Math.random() < .5) label(m.x, m.y, '막음', 'dispel', 46 * m.scale); }   // 서리 갑주병: 정면 방어 후 반격
    const roll = CC.rollDamage(s, mult, m, canCrit, opt), crit = roll.crit;
    const dmg = CC.clampPhaseDamage(job.id, m, roll.dmg, progress ? true : undefined);
    if (!dmg) return 0;
    if (opt.dispelRage && m.rage) dispel(m);
    m.hp -= dmg; m.flash = V2() ? (crit ? .1 : .07) : .04; m.hitT = .2; m.aggro = true;
    if (!m.boss) m.face = dx < 0 ? 1 : -1;
    const heavy = m.boss ? .25 : m.elite ? .5 : 1;
    const k = (V2() ? kb * (crit ? 1.35 : 1) * (H.T ? 1.25 : 1) : kb * .15) * (m.boss && opt.fixedBoss ? 0 : heavy);
    m.vx += dx * k; m.vy += dy * k * .6;
    if (opt.squash) m.squash = Math.max(m.squash || 0, opt.squash * (m.boss ? .36 : 1));
    if (m.boss && opt.fixedBoss) {
      if (opt.bossStun && !m.busy && !m.charge && !m.ccImmune && m.stun <= 0 && !(m.berserkStunUntil > S.tGame)) {
        m.stun = opt.bossStun; m.berserkStunUntil = S.tGame + 1.4;
      }
    } else if (!m.boss || !m.busy) m.stun = Math.max(m.stun, (V2() ? (.12 + power * .1 + (crit ? .15 : 0)) : .05) * heavy);
    if (!m.boss) m.tele = 0;
    if (V2()) {
      S.hitstop = Math.max(S.hitstop, (opt.impactStop ?? ([0, 3, 5, 8, 11][power] + (crit ? 3 : 0) + (H.T ? 1 : 0))));
      if (!opt.meleeBeat) shakeAdd(power * 1.2 + (crit ? 2.5 : 0) + (H.T ? 1 : 0));
      emit('hit', { x: m.x - dx * 4, y: m.y, h: 14 * m.scale * (m.boss ? 2.2 : 1), dx, dy, power, crit, T: H.T, boss: m.boss, job: job.id, magic: !!opt.magic, meleeBeat: opt.meleeBeat });
    }
    emit('num', { x: m.x + rnd(-4, 4), y: m.y, h: 34 * Math.min(1.6, m.scale) * (m.boss ? 2 : 1), v: dmg, tier: crit ? (H.T ? 3 : 2) : (power >= 3 ? 1 : 0), crit });
    if (crit && V2()) label(m.x, m.y, H.T && job.id === 'hanma' ? '귀신의 치명타' : '치명타', H.T ? 'critT' : 'crit', 34 * Math.min(1.6, m.scale) * (m.boss ? 2 : 1) + 22);
    if (isArca()) arca.onHit(opt, STATS.tgRegen || 0);
    else if (isHanma()) berserker.onHit(power, opt);
    else CC.resourceOnHit(job.id, H, power, opt, STATS.tgRegen || 0);
    if (m.hp <= 0) {
      if (opt.collapse && !m.boss) {
        m.crumbled = true;
        emit('collapse', { x: m.x, y: m.y, dx, dy, T: H.T });
      }
      kill(m, dx, dy);
    }
    return dmg;
  }
  function kill(m, dx, dy) {
    m.dead = .001; m.vx += dx * (V2() ? 120 : 20); m.vy += dy * 60;
    if (V2()) { S.hitstop = Math.max(S.hitstop, m.boss ? 30 : 10); shakeAdd(m.boss ? 10 : 4); emit('dust', { x: m.x, y: m.y, p: 4 }); }
    if (!H.T && !isShadow()) H.tg = Math.min(100, H.tg + 10);
    if (isHanma()) berserker.onKill();
    if (isIron() && H.T && LEG.doomsday && LEG.doomsday_s) H.cd.Q = 0;
    S.stats.kills++; S.exp += m.D.exp(m.lv);
    label(H.x, H.y, `+${Math.round(m.D.exp(m.lv))} EXP`, 'exp', 84);
    progress?.onKill(m);
    if (progress && m.zone?.respawn) {
      const s = m.zone;
      later(12, () => spawnMon(s.kind, s.lv, s.x, s.y, { zone: s, rage: s.rage }));
    }
    emit('kill', { id: m.id, kind: m.kind, boss: m.boss });
    if (m.boss) { S.bossDone = true; S.gateClosed = false; emit('bossbar', { m: null }); emit('banner', { title: '늑대왕 펜리 처치', sub: '폐허에 정적이 돌아왔다' }); }
  }
  function shakeAdd(a) { if (S.settings.shake) S.shake = Math.min(10, Math.max(S.shake, a)); }
  const inBox = (m, reach, half, ox, oy) => CC.inBox(H, m, reach, half, ox, oy);
  function hitArc(reach, half, power, mult, kb, once, opt = {}) {
    let n = 0; const [dx, dy] = DIRV[H.dir];
    for (const m of S.mons) { if (m.dead || (once && once.has(m))) continue; if (inBox(m, reach, half)) { damage(m, mult, power, kb, dx || (m.x - H.x) / 40, dy || (m.y - H.y) / 40, true, opt); n++; once && once.add(m); } }
    return n;
  }
  const edgeDist = CC.edgeDist;

  // ---------------- fx (논리 쪽: 타이밍·판정이 있는 것만) ----------------
  const addFx = o => { S.fx.push(o); emit('fx', { fx: o }); return o; };
  function later(sec, fn) { S.timers.push({ t: sec, fn }); }
  function label(x, y, text, cls, h = 70) { emit('label', { x, y, h, text, cls }); }
  // ---------------- update ----------------
  function update(dt) {
    S.tGame += dt; S.navBudget = 1;
    for (const tm of S.timers) { tm.t -= dt; if (tm.t <= 0 && !tm.done) { tm.done = true; tm.fn(); } }
    S.timers = S.timers.filter(t => !t.done);
    const M = S.map;
    for (const k in H.cd) H.cd[k] = Math.max(0, H.cd[k] - dt);
    H.ultCd = Math.max(0, H.ultCd - dt);
    H.dashCd = Math.max(0, H.dashCd - dt); H.potCd = Math.max(0, H.potCd - dt);
    H.comboT -= dt; H.stackT -= dt; if (H.stackT <= 0) H.stack = 0; H.inv -= dt; H.hurt -= dt; H.t2 += dt; H.stun -= dt;
    if (isIron()) { H.guard = Math.max(0, H.guard - dt); H.parry = Math.max(0, H.parry - dt); }
    if (H.T) {
      H.tAwake += dt; H.tg -= awakenDrain() * dt;
      if (H.tg <= 0) { H.tg = 0; toggleR(true); emit('toast', { text: isArca() ? '마력이 바닥나 초월이 풀렸어요' : isIron() ? '전의가 바닥나 각성이 풀렸어요' : '투기가 바닥나 해방이 풀렸어요' }); }
    }
    updateNpcs(dt);
    if (H.dead) { H.dead += dt; return updateMons(dt); }
    let mx = S.input.jx, my = S.input.jy; const K = S.input.keys;
    // v4.4.4 길 안내: 수동 입력이 없을 때만 경로 추종 방향을 쓴다 (수동 입력이 항상 우선)
    if (!mx && !my && S.input.nav) { mx = S.input.nav.jx; my = S.input.nav.jy; }
    // WASD · 방향키 (대각선 포함, 키를 같이 누르면 합산 후 정규화)
    const kx = (+!!(K.ArrowRight || K.d || K.D)) - (+!!(K.ArrowLeft || K.a || K.A)), ky = (+!!(K.ArrowDown || K.s || K.S)) - (+!!(K.ArrowUp || K.w || K.W));
    if (kx || ky) { mx = kx; my = ky; }
    const md = Math.hypot(mx, my); if (md > 1) { mx /= md; my /= md; }
    const s = liveStats(); const spd = BASE_MOVE_SPEED * (1 + s.move / 100) * (M.moveMul || 1);
    if (isShadow()) shadow.tick(dt);
    if (H.shadowAction) shadow.action(dt, s.aspd);
    else if (H.action) berserker.tick(dt);
    else if (H.stun > 0) { H.vx *= .8; H.vy *= .8; }
    else if (H.st === 'idle' || H.st === 'walk') {
      H.vx = mx * spd; H.vy = my * spd * .85; H.st = md > .15 ? 'walk' : 'idle';
      if (md > .15) { if (Math.abs(mx) > Math.abs(my)) { H.dir = mx < 0 ? 'l' : 'r'; H.face = mx < 0 ? -1 : 1; } else H.dir = my < 0 ? 'u' : 'd'; }
      if (S.input.hold && !M.safe && !isHanma()) startAtk();
    } else if (isArca() && ['atk', 'q', 'e', 'blink'].includes(H.st)) {
      arca.action(dt);
    } else if (H.st === 'atk') {
      const sp = 1 + (s.aspd + H.stack * 5) / 100; H.t += dt * sp; H.vx *= .7; H.vy *= .7;
      const A = job.skills.A, shape = CC.meleeShape(job.id, H), heavy = shape.heavy;
      if (!H.hitDone && H.t >= shape.hit) {
        H.hitDone = true; const [fx, fy] = DIRV[H.dir]; H.vx = fx * (heavy ? 50 : 25); H.vy = fy * (heavy ? 40 : 20);
        hitArc(shape.reach, shape.width, heavy ? 2 : 1, (heavy ? A.heavy : A.mult), heavy ? 95 : 55, null, { basic: true });
        if (heavy && LEG.sword_judgment && LEG.sword_judgment_s) ironBlade(.85, 48, [-.35, 0, .35]);
        emit('ironSlash', { x: H.x + fx * 13, y: H.y + fy * 13, angle: Math.atan2(fy, fx), reach: shape.reach - 13, width: shape.width, holy: H.T, heavy });
      }
      if (H.t >= shape.end) { H.st = 'idle'; deq(); }
    } else if (H.st === 'q') {
      H.t += dt; H.vx *= .6; H.vy *= .6;
      if (!H.hitDone && H.t >= CC.T.IRON.BLADE_RELEASE) { H.hitDone = true; ironBlade(job.skills.Q.mult * job.scaleSkill('Q', S.lv), job.skills.Q.range, LEG.sword_judgment ? LEG.sword_judgment_s ? [-.62, -.31, 0, .31, .62] : [-.4, 0, .4] : [0], !!(H.T && LEG.doomsday)); }
      if (H.t >= CC.T.IRON.Q_END) { H.st = 'idle'; deq(); }
    } else if (H.st === 'dash') {
      H.t += dt; const sk = H.skillDash; const v = sk ? 330 : 260; H.vx = H.ddx * v; H.vy = H.ddy * v * .85;
      if (((H.t * 60) | 0) % 2 === 0) emit('ghost', { x: H.x, y: H.y });
      if (sk) hitArc(26, isIron() ? 24 : 16, 2, job.skills.W.mult * job.scaleSkill('W', S.lv), 130, H.dashHit);
      const duration = sk ? (isIron() ? CC.T.IRON.DASH_SKILL : CC.T.HANMA.DASH_SKILL) : CC.T.HANMA.DASH;
      if (H.t >= duration) { H.st = 'idle'; H.vx *= .2; H.vy *= .2; deq(); }
    } else if (H.st === 'e') { H.t += dt; H.vx = H.vy = 0; if (H.t > .35) { H.st = 'idle'; deq(); } }
    const slices = H.st === 'walk' ? Math.max(1, Math.ceil(Math.hypot(H.vx, H.vy) * dt / 2)) : 1;
    for (let i = 0; i < slices; i++) moveBody(H, H.vx * dt / slices, H.vy * dt / slices);
    keepOut(H, 5, 4);
    if (H.T && isIron() && LEG.holy_sword) H.hp = Math.min(H.max, H.hp + H.max * (LEG.holy_sword_s ? .02 : .012) * dt);
    if (!H.T && H.hp < H.max) H.hp = Math.min(H.max, H.hp + H.max * (M.safe ? .1 : .006) * dt);
    if (M.safe && !isShadow()) H.tg = Math.min(100, H.tg + 4 * dt);   // 데모 편의: 안전 지역에서 투기 서서히 회복
    for (const e of M.exits || []) if (H.x > e.x && H.x < e.x + e.w && H.y > e.y && H.y < e.y + e.h) { if (!S.exitReq) { S.exitReq = e; emit('exit', { exit: e }); } }
    if (M.arena && (!progress || progress.canFightBoss()) && !S.boss && !S.bossDone && M.arenaReady && M.arenaReady(S)) {
      const a = M.arena; if (Math.hypot(H.x - a.x, (H.y - a.y) * 1.2) < a.r) startBoss();
    }
    if (isArca()) arca.tick(dt);
    updateMons(dt);
    stepShots(dt);
    for (const w of S.waves) {
      w.t += dt; w.x += w.vx * dt; w.y += w.vy * dt;
      if (w.physical && blocked(w.x, w.y)) { w.t = w.life; continue; }
      if (w.mult) for (const m of S.mons) if (!m.dead && !w.once.has(m) && CC.waveTouches(m, w)) {
        if (damage(m, w.mult, 2, 90, Math.sign(w.vx) || 0, Math.sign(w.vy) * .5, true, { noStack: !isIron(), execute: w.execute })) w.once.add(m);
      }
    }
    S.waves = S.waves.filter(w => w.t < w.life);
    for (const tl of S.teles) { tl.t += dt; if (tl.t >= tl.dur && !tl.fired) { tl.fired = true; tl.onEnd && tl.onEnd(tl); } }
    S.teles = S.teles.filter(t => t.t < t.dur + .12);
  }
  function deq() {
    if (!H.queue) return;
    const q = H.queue, point = H.queuedPoint;
    H.queue = H.queuedPoint = null;
    press(q, point);
  }
  function stepFx(dt) {
    for (const o of S.fx) o.t += dt;
    S.fx = S.fx.filter(o => o.t < o.life);
    S.shake *= Math.pow(.0005, dt); if (S.shake < .3) S.shake = 0;
    S.dark = Math.max(0, S.dark - dt * 2.4);
  }
  function updateMons(frameDt) {
    for (const m of S.mons) {
      const dt = isArca() && !m.dead ? frameDt * arca.tempo(m) : frameDt;   // 시간 왜곡
      if (m.squash > 0) m.squash = Math.max(0, m.squash - dt);
      m.flash -= dt; m.hitT -= dt; m.press -= dt; m.fear -= dt; m.t += dt; if (m.invuln) m.invuln -= dt;
      if (m.dead) { m.dead += dt; if (m.boss) { m.vx = m.vy = 0; continue; } moveBody(m, m.vx * dt, m.vy * dt, 6, 4); m.vx *= .9; m.vy *= .9; continue; }
      const ox = m.x, oy = m.y, sx = m.vx * dt, sy = m.vy * dt;
      const slices = m.wallImpact ? Math.max(1, Math.ceil(Math.hypot(sx, sy) / .8)) : 1;
      for (let i = 0; i < slices; i++) moveBody(m, m.vx * dt / slices, m.vy * dt / slices, 6, 4);
      if (isHanma()) berserker.wallImpact(m, dt, ox, oy, sx, sy);
      if (m.boss) keepOut(m, BOSS_HW, BOSS_HH); else keepOut(m, 6, 4);
      m.vx *= Math.pow(.0009, dt); m.vy *= Math.pow(.0009, dt);
      if (m.boss) { bossAI(m, dt); continue; }
      if (m.stun > 0) { m.stun -= dt; continue; }
      if (isHanma() && m.fear > 0) {
        const dx = m.x - H.x, dy = m.y - H.y, d = Math.hypot(dx, dy) || 1;
        moveBody(m, dx / d * m.spd * .65 * dt, dy / d * m.spd * .5 * dt, 6, 4); m.st = 'run'; continue;
      }
      const dx = H.x - m.x, dy = H.y - m.y, d = Math.hypot(dx, dy) || 1;
      if (!m.aggro && !H.dead && !(H.stealth > 0) && d < (m.elite ? 120 : 84) && S.tGame >= (m.reaggroAt || 0) && clearLine(m, H)) m.aggro = true;
      if (m.aggro && (H.dead || (m.zone && Math.hypot(m.x - m.home.x, m.y - m.home.y) > 240))) { m.aggro = false; m.hp = m.max; }
      const sp = m.spd;
      if (m.guard > 0) m.guard -= dt;
      if (m.dash) { dashStep(m, dt); continue; }
      const style = m.D.attack;
      if (m.tele > 0) {
        m.tele -= dt;
        if (m.tele <= 0 && style && style !== 'bite') release(m, dx, dy, d);
        else if (m.tele <= 0) { m.vx += dx / d * 200; m.vy += dy / d * 140; m.biteCd = rnd(1.4, 2.4) * (m.elite ? .7 : 1); emit('lunge', { id: m.id });
          if (d < 30 * m.scale && !H.dead && clearLine(m, H)) hurtHero(m.atk, m); }
      } else if (m.aggro) {
        m.face = dx < 0 ? -1 : 1;
        const P = ATTACKS[style] || ATTACKS.bite, reach = (m.D.ranged || P.reach) * (m.D.ranged ? 1 : m.scale), see = clearLine(m, H);
        if (d > reach || !see) chase(m, dx, dy, d, sp, dt);
        else if (m.D.ranged && d < reach * .45) { moveBody(m, -dx / d * sp * .6 * dt, -dy / d * sp * .5 * dt, 6, 4); m.st = 'run'; m.biteCd -= dt * .5; }   // 원거리: 너무 가까우면 물러선다
        else { m.route = null; m.stuckT = 0; m.st = 'idle'; m.biteCd -= dt; if (m.biteCd <= 0) windup(m, P, dx, dy, d); }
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
  // ---------------- v4.4.5 신규 몬스터 공격 (경고 → 판정). 모든 판정은 시야(clearLine)와 실제 이동(moveBody)을 거친다
  const ATTACKS = {
    bite: { reach: 22, wind: .45 }, slash: { reach: 24, wind: .32, cd: [1.1, 1.8] },
    hop: { reach: 46, wind: .6, cd: [1.8, 2.6] }, charge: { reach: 110, wind: .7, cd: [2.6, 3.6] }, swoop: { reach: 70, wind: .38, cd: [1.6, 2.4] },
    spit: { reach: 96, wind: .55, cd: [1.8, 2.6] }, orb: { reach: 120, wind: .7, cd: [2.2, 3] },
    slam: { reach: 30, wind: .9, cd: [2.6, 3.4] }, thrust: { reach: 40, wind: .55, cd: [1.6, 2.4] }, shield: { reach: 26, wind: .5, cd: [1.8, 2.6] },
  };
  function windup(m, P, dx, dy, d) {
    const style = m.D.attack, ang = Math.atan2(dy, dx);
    m.tele = P.wind * (m.elite ? 1.2 : 1); m.aim = { ang, x: H.x, y: H.y };
    if (style === 'hop') tele({ shape: 'circle', x: H.x, y: H.y, r: 24, dur: m.tele });
    else if (style === 'charge' || style === 'swoop') tele({ shape: 'rect', x: m.x, y: m.y, ang, len: style === 'charge' ? 120 : 76, w: 18 * m.scale, dur: m.tele });
    else if (style === 'slam') tele({ shape: 'circle', x: m.x, y: m.y, r: 44 * m.scale, dur: m.tele });
    else if (style === 'thrust') tele({ shape: 'rect', x: m.x, y: m.y, ang, len: 44, w: 12, dur: m.tele });
    else if (style === 'shield') { m.guard = m.tele + .9; emit('label', { x: m.x, y: m.y, h: 46 * m.scale, text: '방어', cls: 'dispel' }); }
    emit('monWind', { id: m.id, style });
  }
  function release(m, dx, dy, d) {
    const style = m.D.attack, P = ATTACKS[style], a = m.aim || { ang: Math.atan2(dy, dx), x: H.x, y: H.y };
    m.biteCd = rnd(...(P.cd || [1.4, 2.4])); emit('lunge', { id: m.id, style });
    const hit = (ok, mult = 1) => { if (ok && !H.dead && clearLine(m, H)) hurtHero(m.atk * mult, m); };
    if (style === 'slash' || style === 'shield') hit(d < (P.reach + 8) * m.scale);
    else if (style === 'hop') m.dash = { ang: Math.atan2(a.y - m.y, a.x - m.x), v: Math.min(190, Math.hypot(a.x - m.x, a.y - m.y) / .32), t: 0, dur: .32, land: { x: a.x, y: a.y, r: 24 } };
    else if (style === 'charge') m.dash = { ang: a.ang, v: 240, t: 0, dur: .5, touch: 16 * m.scale };
    else if (style === 'swoop') m.dash = { ang: a.ang, v: 250, t: 0, dur: .3, touch: 14 };
    else if (style === 'slam') { emit('dust', { x: m.x, y: m.y, p: 4 }); shakeAdd(2.5); hit(Math.hypot(H.x - m.x, (H.y - m.y) * 1.2) < 44 * m.scale, 1.3); }
    else if (style === 'thrust') {
      const ux = Math.cos(a.ang), uy = Math.sin(a.ang), rx = H.x - m.x, ry = H.y - m.y, along = rx * ux + ry * uy, side = Math.abs(-rx * uy + ry * ux);
      hit(along > 0 && along < 50 && side < 12, 1.15);
    } else if (style === 'spit' || style === 'orb') {
      const orb = style === 'orb', v = orb ? 95 : 150, ang = Math.atan2(H.y - m.y, H.x - m.x);
      S.shots.push({ x: m.x, y: m.y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, t: 0, life: (m.D.ranged + 40) / v, r: orb ? 9 : 6, dmg: m.atk * (orb ? 1.1 : .85), orb, src: m });
    }
    m.aim = null;
  }
  function dashStep(m, dt) {
    const c = m.dash; c.t += dt;
    const ox = m.x, oy = m.y;
    moveBody(m, Math.cos(c.ang) * c.v * dt, Math.sin(c.ang) * c.v * .85 * dt, 6, 4); m.st = 'run';
    if (c.touch && !c.hit && Math.hypot(H.x - m.x, H.y - m.y) < c.touch + 6 && !H.dead) { c.hit = true; hurtHero(m.atk * 1.2, m); }
    const stopped = Math.abs(m.x - ox) + Math.abs(m.y - oy) < .3 * c.v * dt;
    if (c.t >= c.dur || stopped) {
      if (c.land) { emit('dust', { x: m.x, y: m.y, p: 2 }); if (Math.hypot(H.x - m.x, H.y - m.y) < c.land.r && !H.dead && clearLine(m, H)) hurtHero(m.atk, m); }
      m.dash = null; m.vx = m.vy = 0;
    }
  }
  function stepShots(dt) {
    for (const o of S.shots) {
      o.t += dt; o.x += o.vx * dt; o.y += o.vy * dt;
      if (staticBlocked(o.x, o.y) || gateBlocked(o.x, o.y)) { o.t = o.life; emit('dust', { x: o.x, y: o.y, p: 1 }); continue; }
      if (!H.dead && Math.hypot(H.x - o.x, (H.y - o.y) * 1.2) < o.r + 5) { o.t = o.life; hurtHero(o.dmg, o.src); }
    }
    S.shots = S.shots.filter(o => o.t < o.life);
  }
  // 직선 추적 → 0.8초 이상 실제로 못 움직이면 제한된 A* 우회 (공격 준비·피격·기절·공포·보스는 이 경로를 타지 않는다)
  function chase(m, dx, dy, d, sp, dt) {
    let tx = dx / d, ty = dy / d;
    const R = m.route;
    if (R) {
      while (R.i < R.points.length && Math.hypot(R.points[R.i].x - m.x, R.points[R.i].y - m.y) < 6) R.i++;
      if (R.i >= R.points.length || S.tGame > R.until) m.route = null;
      else { const p = R.points[R.i], pd = Math.hypot(p.x - m.x, p.y - m.y) || 1; tx = (p.x - m.x) / pd; ty = (p.y - m.y) / pd; }
    }
    const bx = m.x, by = m.y;
    moveBody(m, tx * sp * dt, ty * sp * .8 * dt, 6, 4); m.st = 'run';
    if (Math.abs(tx) > .2) m.face = tx < 0 ? -1 : 1;
    const moved = Math.hypot(m.x - bx, m.y - by);
    m.stuckT = moved < sp * dt * .3 ? (m.stuckT || 0) + dt : 0;
    if (m.stuckT >= .8 && S.tGame >= (m.routeAt || 0)) { m.stuckT = 0; planRoute(m); }
  }
  function hurtHero(raw, src) {
    if (H.inv > 0 || H.dead || S.godMode) return;
    if (isIron()) {
      H.tg = Math.min(100, H.tg + (H.guard > 0 ? 10 : 6));
      if (H.parry > 0) { ironCounter(src); return true; }   // 정밀 방어 → 피해 없음
    }
    const { defense, reduction } = CC.heroDefense(job.id, H, STATS, liveStats());
    const dmg = CC.heroDamage(raw, defense, reduction);
    if (isShadow()) H.shadowCombat = 3;
    H.hp -= dmg; S.lastHurtAt = S.tGame; H.hurt = HERO_HURT_TIME; H.inv = .35; if (V2()) shakeAdd(3);
    emit('num', { x: H.x, y: H.y, h: 60, v: dmg, tier: -1 }); emit('heroHurt', { src: src && src.kind });
    if (H.hp <= 0) die();
  }
  function die() {
    arca.reset(); H.guard = H.parry = 0; H.action = null; H.shadowAction = null; H.queue = null; S.shadowDomain = null;
    if (character) {
      character.stats.deaths++; character.map = 'town'; character.position = null; character.hp = null; character.tg = 0;
      progress?.checkpoint();
    }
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
    const a = at || S.map.arena, p = spawnPoint(a.x, a.y - 20, BOSS_HW, BOSS_HH) || { x: a.x, y: a.y - 20 };
    const m = mkMon('fenri', 12, p.x, p.y, { zone: null }); m.safe = p;
    m.aggro = true; m.ai = { cd: { charge: 2.5, combo: 1, roar: 7, summon: 12 }, phase: 1 }; m.rageCd = 0; m.face = H.x < m.x ? -1 : 1;
    S.mons.push(m); S.boss = m; S.gateClosed = true;
    emit('bossbar', { m }); emit('banner', { title: '늑대왕 펜리', sub: '폐허의 문이 닫혔다' }); emit('bossSpawn', { id: m.id, x: m.x, y: m.y });
    S.dark = .5; shakeAdd(6);
    emit('dust', { x: m.x - 30, y: m.y, p: 4 }); emit('dust', { x: m.x + 30, y: m.y, p: 4 });   // 착지 먼지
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
    if (Math.hypot(H.x - m.x, (H.y - m.y) * 1.2) < r && !H.dead && H.inv <= 0) { S.lastBossHit = { kind: 'roar', anim: m.anim, at: S.tGame - m.animT0 }; if (!hurtHero(m.atk * .9, m)) { H.stun = .7; label(H.x, H.y, '기절', 'dispel', 84); } }
  }
  function bossAI(m, dt) {
    const A = m.ai, dx = H.x - m.x, dy = H.y - m.y, d = edgeDist(m, H.x, H.y);
    if (H.dead) { if (m.anim !== 'idle') play(m, 'idle'); return; }
    for (const k in A.cd) A.cd[k] -= dt * (m.rage ? 1.4 : 1);
    if (m.rageCd > 0) { m.rageCd -= dt; if (m.rageCd <= 0 && A.phase === 2 && !m.rage) enrage(m); }
    if (A.phase === 1 && m.hp < m.max * .5) {
      A.phase = 2; m.invuln = 1.6; m.phaseLock = true; m.stun = 0; m.charge = null;
      emit('banner', { title: '펜리가 분노한다', sub: isArca() ? '광폭화 — 시간 왜곡으로 끌 수 있다' : isIron() ? '광폭화 — 정밀 방어로 끌 수 있다' : isHanma() ? '광폭화 — 사방멸격으로 끌 수 있다' : '광폭화 — 위압으로 끌 수 있다' });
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
        tele({ shape: 'circle', x: cx, y: cy, r: 28, dur: .38, onEnd: () => { if (m.dead || m.stun > 0) return; moveBody(m, m.face * 8, 0, BOSS_HW, BOSS_HH); emit('bite', { x: cx, y: cy }); if (Math.hypot(H.x - cx, (H.y - cy) * 1.2) < 30) { S.lastBossHit = { kind: 'bite', anim: m.anim, at: S.tGame - m.animT0 }; hurtHero(m.atk * .7, m); } } });
      });
      return;
    }
    const tx = H.x - m.face * (m.bw - 4), ty = H.y, ex = tx - m.x, ey = ty - m.y, el = Math.hypot(ex, ey);
    if (d > 10 && el > 4) { moveBody(m, ex / el * spd * dt, ey / el * spd * .8 * dt, BOSS_HW, BOSS_HH); if (m.anim !== 'run') play(m, 'run'); }
    else if (m.anim !== 'idle') play(m, 'idle');
  }
  function chargeStep(m, dt) {
    const c = m.charge; c.t += dt; const v = 300;
    const ox = m.x, oy = m.y; moveBody(m, Math.cos(c.ang) * v * dt, Math.sin(c.ang) * v * .8 * dt, BOSS_HW, BOSS_HH);
    if (((c.t * 60) | 0) % 3 === 0) emit('dust', { x: m.x - m.face * 30, y: m.y, p: 1 });
    if (!c.hit && Math.abs(H.x - m.x) < m.bw && Math.abs(H.y - m.y) < m.bd + 8) { c.hit = true; S.lastBossHit = { kind: 'charge', anim: m.anim, at: S.tGame - m.animT0 }; if (!hurtHero(m.atk * 1.4, m)) H.vx += Math.cos(c.ang) * 200; }
    if (c.t > .5 || (Math.abs(m.x - ox) + Math.abs(m.y - oy) < .5)) { m.charge = null; m.busy = .3; play(m, 'idle'); if (V2()) shakeAdd(4); }
  }
  function enrage(m) {
    if (m.dead) return; m.rage = true; m.atk *= 1.3;
    play(m, 'enrage'); m.busy = Math.max(m.busy || 0, .5); m.enrageT = S.tGame;
    label(m.x, m.y, '광폭화', 'dispel', 130); S.dark = Math.max(S.dark, .3); emit('enrage', { id: m.id });
  }
  function dispelBoss(m) { m.rage = false; m.atk /= 1.3; m.rageCd = 15; m.stun = 2; play(m, 'hurt'); emit('dispel', { id: m.id }); }
  function summon(m, n) {
    for (let i = 0; i < n; i++) { const a = i / n * 6.28 + rnd(0, 1); const x = m.x + Math.cos(a) * 80, y = m.y + Math.sin(a) * 40; if (boxFree(x, y, 6, 4) && clearLine(m, { x, y })) { const w = mkMon('wolf', 9, x, y, { zone: null }); w.safe = { x, y }; w.aggro = true; S.mons.push(w); emit('dust', { x, y, p: 3 }); } }
  }

  // ---------------- NPC (순찰·배회·작업) ----------------
  // 행동은 데이터(n.ai)로 지정한다. 렌더러는 n.st / n.act / n.actT 만 읽어 모션을 고른다.
  function updateNpcs(dt) {
    for (const n of S.npcs) {
      n.t += dt;
      const talkLock = S.talking === n;
      if (talkLock) { n.st = 'idle'; n.face = H.x < n.x ? -1 : 1; continue; }
      if (n.ai === 'patrol' || n.ai === 'wander' || n.ai === 'work') {
        if (n.act) { n.actT += dt; if (n.actT >= n.act.dur) { n.act = null; n.actT = 0; if (n.ai === 'work') n.wait = Math.max(n.wait || 0, .3); } else { n.st = n.act.kind; continue; } }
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
          n.st = 'idle'; n.moveT = 0; continue;
        }
        // v4.5.1: 작업 NPC 는 출발 때 천천히 가속하고 목적지 앞에서 감속한다 (경로·충돌은 그대로)
        n.moveT = (n.moveT || 0) + dt;
        const ease = n.ai === 'work' ? Math.min(1, .3 + n.moveT * 2.2) * Math.min(1, .35 + d / 16) : 1;
        const sp = (n.speed || 26) * dt * ease;
        const ox = n.x, oy = n.y;
        const nx = n.x + dx / d * sp, ny = n.y + dy / d * sp * .85;
        const away = (x, y) => Math.hypot(x - H.x, (y - H.y) * 1.4) > 13;
        if (boxFree(nx, ny, 4, 3, n) && away(nx, ny)) { n.x = nx; n.y = ny; }
        else if (away(nx, ny)) {
          if (boxFree(nx, n.y, 4, 3, n) && away(nx, n.y)) n.x = nx;
          if (boxFree(n.x, ny, 4, 3, n) && away(n.x, ny)) n.y = ny;
        }
        n.st = Math.abs(n.x - ox) + Math.abs(n.y - oy) > .01 ? 'walk' : 'idle';
        n.stuck = n.st === 'walk' || !away(nx, ny) ? 0 : (n.stuck || 0) + dt;
        if (n.stuck > .65) {
          if (n.ai === 'wander') n.goal = null;
          else n.wp = (n.wp + 1) % n.path.length;
          n.stuck = 0; n.wait = .4;
        }
        if (Math.abs(dx) > 1) n.face = dx < 0 ? -1 : 1;
        n.dirY = Math.abs(dy) > Math.abs(dx) ? (dy < 0 ? 'u' : 'd') : 's';
      }
    }
    if (S.map.id === 'town') {
      for (const [i, a] of S.npcs.entries()) {
        if (a.ai !== 'wander' || a.act || a.chatAt > S.tGame) continue;
        for (let j = i + 1; j < S.npcs.length; j++) {
          const b = S.npcs[j], d = Math.hypot(a.x - b.x, a.y - b.y);
          if (b.ai !== 'wander' || b.act || b.chatAt > S.tGame || d < 12 || d > 36) continue;
          a.face = a.x < b.x ? 1 : -1; b.face = -a.face;
          for (const n of [a, b]) {
            n.act = { kind: 'chat', dur: 2.5 }; n.actT = 0; n.st = 'chat'; n.chatAt = S.tGame + 12;
          }
          break;
        }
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
    S, attachProgression(value) { progress = value; }, calcStats, get H() { return H; }, get STATS() { return STATS; }, get job() { return job; }, setJob, liveStats, awakenDrain, setMap, press, advance, usePotion, revive, nearInteract,
    startBoss, spawnMon, toggleR, validPosition: (x, y) => boxFree(x, y, 5, 4, H), heroDirs: DIRV, edgeDist, blocked, staticBlocked, clearLine,
    /** 영웅 발자국 기준 읽기 전용 이동 가능 판정 (길 안내용) */ canWalk: (x, y) => boxFree(x, y, 5, 4, H), heroWalkCache: () => monFree(5, 4),
    setHanmaBuild(id) { if (id === '' || HANMA_BUILDS.includes(id)) { hanmaBuild = id; syncBuild(); } },
    clearExit() { S.exitReq = null; },
    dev: { tg: () => { H.tg = 100; }, boss: () => { if (!S.boss && S.map.arena) { S.bossDone = false; startBoss(); } }, god: v => { S.godMode = v; }, hurtBoss: f => { if (S.boss) S.boss.hp = Math.max(1, S.boss.max * f); } },
  };
}
