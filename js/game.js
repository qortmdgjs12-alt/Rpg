'use strict';
/* =========================================================
   GAME — 월드·전투·성장 엔진 (전투 시연 v2 의 타격감 코드를 계승)
   ========================================================= */
const GAME = (() => {
  const LW = 234, LH = 506, DT = 1 / 60;
  const IRON_SLASH_HIT = [.12, .17], IRON_BLADE_RELEASE = .2;
  const BASIC_HIT_TIME = .06, COLLAPSE_HIT_TIME = .12, HERO_HURT_TIME = .25;
  let cv, ctx;
  let G = null;                  // 저장 데이터
  const R = { timers: [], map: null, maps: {}, mons: [], drops: [], fx: [], parts: [], nums: [], decals: [], ghosts: [], teles: [], waves: [], labels: [], boss: null };
  let H = null;                  // 플레이어 런타임
  let cam = { x: 0, y: 0, zoom: 1 }, loadingMap = false, shake = 0, hitstop = 0, slowT = 0, dark = 0, tGame = 0, fade = 0, fadeTo = null;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const DIRV = { d: [0, 1], u: [0, -1], l: [-1, 0], r: [1, 0] };
  const st = () => G.settings;
  const V2 = () => st().fx !== 1;
  const IMG = {};
  let job = JOBS.get(JOBS.defaultId);
  const isIron = () => job.id === 'ironblood';

  const isArca = () => job.id === 'arca';
  let arcaTargeting = false;
  const arca = ARCA_COMBAT.create({
    hero: () => H, world: () => R, flags: () => LEG, scaleSkill: key => job.scaleSkill(key, G.lv), stats: liveStats,
    damage, moveBody, boxFree, dispel,
    direction: dir => DIRV[dir],
    inputDirection: () => [
      INPUT.jx + Number(!!(INPUT.keys.ArrowRight || INPUT.keys.d)) - Number(!!(INPUT.keys.ArrowLeft || INPUT.keys.a)),
      INPUT.jy + Number(!!(INPUT.keys.ArrowDown || INPUT.keys.s)) - Number(!!INPUT.keys.ArrowUp),
    ],
    toast: message => UI.toast(message),
    release: () => { H.st = 'idle'; deq(); },
  });
  function cancelArcaAim() {
    if (!arcaTargeting) return;
    arcaTargeting = false;
    UI.arcaAim(false);
  }
  function toggleArcaAim() {
    if (!isArca() || !H || H.dead || loadingMap || UI.blocking()) return;
    if (arcaTargeting) return cancelArcaAim();
    if (H.cd.Q > 0) return;
    arcaTargeting = true;
    UI.arcaAim(true);
  }
  function castArcaAim(x, y) {
    if (!arcaTargeting) return;
    cancelArcaAim();
    press('Q', { x: cam.x + x / cam.zoom, y: cam.y + y / cam.zoom });
  }

  // ---------------- items & stats ----------------
  function makeItem(o) {
    // o: {base, rar, lv, legend}
    let base = o.base, rar = o.rar ?? 0, lv = Math.max(1, o.lv ?? G.lv), legend = o.legend || null;
    if (legend) { const L = DATA.legend[legend]; base = L.base; rar = L.rar; lv = Math.max(lv, 10); }
    if (base === '*') base = pick(job.dropBases);
    else if (!legend) base = JOBS.itemFor(job, { base }).base;
    const B = DATA.bases[base], RR = DATA.rarity[rar];
    const stats = {};
    for (const [k, v] of Object.entries(B.st(lv))) stats[k] = Math.round(v * RR.mul * 10) / 10;
    const affix = [];
    const pool = DATA.affixes.slice();
    for (let i = 0; i < RR.affix; i++) {
      const a = pool.splice((Math.random() * pool.length) | 0, 1)[0];
      let v = a.v(lv) * rnd(.7, 1.15) * (1 + rar * .08); v = a.int ? Math.round(v) : Math.round(v * 10) / 10;
      affix.push({ k: a.k, v });
    }
    const name = legend ? DATA.legend[legend].name : `${rar >= 2 ? pick(DATA.prefix) + ' ' : ''}${B.name}`;
    return { uid: ++G.uid, base, slot: B.slot, rar, lv, plus: 0, stats, affix, legend, name, lock: false, isNew: true };
  }
  const pick = a => a[(Math.random() * a.length) | 0];
  function itemStats(it) {
    const m = DATA.enhance.mul(it.plus), s = {};
    for (const [k, v] of Object.entries(it.stats)) s[k] = (s[k] || 0) + v * m;
    for (const a of it.affix) s[a.k] = (s[a.k] || 0) + a.v;
    return s;
  }
  const equipped = () => DATA.slots.map(s => G.eq[s] && G.inv.find(i => i.uid === G.eq[s])).filter(it => it && JOBS.canEquip(job, it));
  function legendFlags() {
    const f = {};
    for (const it of equipped()) if (it.legend) f[it.legend] = true;
    return f;
  }
  function buildInfo() {
    const f = legendFlags();
    for (const b of job.builds) if (f[b]) return { id: b, full: !!f[b + '_s'], ...DATA.builds[b] };
    for (const b of job.builds) if (f[b + '_s']) return { id: b, full: false, partial: true, ...DATA.builds[b] };
    return null;
  }
  let STATS = null, LEG = {};
  function calcStats() {
    const s = job.base(G.lv);
    for (const it of equipped()) for (const [k, v] of Object.entries(itemStats(it))) s[k] = (s[k] || 0) + v;
    LEG = legendFlags();
    if (LEG.thousand) s.aspd += 25;
    s.hp = Math.round(s.hp); s.atk = Math.round(s.atk); s.def = Math.round(s.def);
    STATS = s;
    if (H) H.max = s.hp;
    return s;
  }
  function liveStats() {   // with transformation
    const s = { ...STATS };
    if (H && isArca()) { s.atk *= ARCA_COMBAT.powerScale(H); return s; }
    if (H && H.T) {
      if (isIron()) {
        s.atk *= LEG.doomsday ? 1.7 : 1.35;
        s.def *= 1.2;
        return s;
      }
      s.atk = s.atk * (1.5 + (LEG.moment ? .8 : 0));
      s.aspd += 30; s.move += 20;
      if (LEG.moment_s && H.tAwake < 5) s.crit += 30;
    }
    return s;
  }

  // ---------------- map ----------------
  async function loadMapData(id) {
    if (R.maps[id]) return R.maps[id];
    if (id.startsWith('interior_')) return (R.maps[id] = INTERIORS.map(id.slice('interior_'.length)));
    const response = await fetch(`assets/maps/${id}/map.json`);
    if (!response.ok) throw new Error('맵을 불러오지 못했어요');
    const j = await response.json();
    j.grid = j.coll.map(r => Array.from(r, c => c === '1'));
    R.maps[id] = j; return j;
  }
  async function enterMap(id, x, y, opt = {}) {
    if (loadingMap) return;
    loadingMap = true;
    try {
      let M = await loadMapData(id);
      if (!M) {
        const room = id.slice('interior_'.length);
        id = 'town'; M = await loadMapData(id);
        const door = M.doors.find(d => d.id === room);
        [x, y] = door ? [door.sx, door.sy + 14] : M.respawn;
      }
      const fromRoom = R.map?.room;
      if (id === 'town' && fromRoom && x === undefined) {
        const door = M.doors.find(d => d.id === fromRoom);
        [x, y] = door ? [door.sx, door.sy + 14] : M.respawn;
      }
      R.map = M; G.map = id; H.x = x; H.y = y; H.vx = H.vy = 0;
      if (M.room) {
        if (!Number.isFinite(x) || !Number.isFinite(y) || !boxFree(x, y, 5, 4)) [H.x, H.y] = M.respawn;
        H.dir = 'u'; H.face = 1;
      } else if (fromRoom) H.dir = 'd';
      if (M.room || fromRoom || isArca()) { H.st = 'idle'; H.queue = null; }
      if (isArca()) { arca.reset(); cancelArcaAim(); R.magic = arca.effects; }
      const density = M.room ? 2 : 1;
      if (cv.width !== LW * density) {
        cv.width = LW * density; cv.height = LH * density;
        ctx.imageSmoothingEnabled = false;
      }
      R.timers = []; R.mons = []; R.drops = []; R.fx = []; R.parts = []; R.nums = []; R.decals = []; R.ghosts = []; R.teles = []; R.waves = []; R.boss = null;
      clearLabels();
      IMG.ground = M.background || ASSETS.get(`map.${id}.ground`).img;
      IMG.props = ASSETS.get(`map.${id}.props`).img;
      if (!M.safe) for (const s of M.spawns) for (let i = 0; i < s.n; i++) spawnInZone(s);
      if (M.elite && !recently('alpha', 120)) R.mons.push(mkMon('alpha', 10, M.elite.x, M.elite.y, { rage: true, zone: null }));
      R.bossDef = M.boss || null;
      R.gateClosed = false;
      UI.onMapEnter(M);
      syncRoomSound();
      if (!opt.silent) { fade = 1; UI.banner(M.name, M.safe ? '안전 지역' : ''); }
      SAVE.auto('map');
    } finally {
      loadingMap = false;
    }
  }
  function syncRoomSound() {
    INTERIORS.syncSound(!document.hidden && G?.settings.ambient ? R.map?.room : null);
  }
  function travel(id, x, y) {
    enterMap(id, x, y).catch(error => UI.toast(error.message));
  }
  function recently(key, sec) { const t = G.boss[key]; return t && (Date.now() - t) / 1000 < sec; }
  function blocked(x, y) {
    const M = R.map, c = M.cell;
    if (x < 0 || y < 0 || x >= M.w || y >= M.h) return true;
    if (M.blocked) return M.blocked(x, y);
    const gx = (x / c) | 0, gy = (y / c) | 0;
    if (M.grid[gy] && M.grid[gy][gx]) return true;
    if (R.gateClosed && R.bossDef) { const g = R.bossDef.gate; if (x > g[0] && x < g[0] + g[2] && y > g[1] - 4 && y < g[1] + g[3]) return true; }
    return false;
  }
  function boxFree(x, y, hw, hh) { return !blocked(x - hw, y - hh) && !blocked(x + hw, y - hh) && !blocked(x - hw, y) && !blocked(x + hw, y) && !blocked(x, y); }
  function moveBody(e, dx, dy, hw = 5, hh = 4) {
    if (dx && boxFree(e.x + dx, e.y, hw, hh)) e.x += dx; else if (dx) e.vx = 0;
    if (dy && boxFree(e.x, e.y + dy, hw, hh)) e.y += dy; else if (dy) e.vy = 0;
  }

  // ---------------- monsters ----------------
  function spawnInZone(s) {
    for (let k = 0; k < 20; k++) {
      const x = s.x + Math.random() * s.w, y = s.y + Math.random() * s.h;
      if (boxFree(x, y, 6, 4) && Math.hypot(x - H.x, y - H.y) > 90) {
        const lv = s.lv[0] + ((Math.random() * (s.lv[1] - s.lv[0] + 1)) | 0);
        R.mons.push(mkMon(s.mon, lv, x, y, { rage: Math.random() < (s.rage || 0), zone: s })); return;
      }
    }
  }
  function mkMon(kind, lv, x, y, o = {}) {
    const D = DATA.mons[kind];
    const m = { kind, D, lv, x, y, vx: 0, vy: 0, hp: D.hp(lv), max: D.hp(lv), atk: D.atk(lv), def: D.def(lv), spd: D.spd, scale: D.scale,
      st: 'idle', t: Math.random() * 2, face: -1, flash: 0, stun: 0, press: 0, fear: 0, rage: !!o.rage, dead: 0, tele: 0, biteCd: 1 + Math.random() * 2,
      home: { x, y }, zone: o.zone, aggro: false, wander: 0, wx: x, wy: y, elite: !!D.elite, boss: !!D.boss, hitT: 0 };
    if (m.rage) { m.atk *= 1.25; m.spd *= 1.2; }
    if (m.boss) { m.bw = 50; m.bd = 14; m.headX = 50; m.anim = 'idle'; m.animT0 = 0; }
    return m;
  }

  // ---------------- hero ----------------
  function newHero() {
    H = { x: 0, y: 0, vx: 0, vy: 0, dir: 'd', face: 1, st: 'idle', t: 0, t2: 0, combo: 0, comboT: 0, stack: 0, stackT: 0, inv: 0, hurt: 0,
      cd: { Q: 0, W: 0, E: 0 }, dashCd: 0, potCd: 0, T: false, tAwake: 0, queue: null, dead: 0, hits: 0, guard: 0, parry: 0, hitDone: false, max: 1, stun: 0, mineT: 0 };
    calcStats(); H.max = STATS.hp; G.hp = Math.min(G.hp ?? H.max, H.max);
  }
  const unlocked = k => G.lv >= job.unlock[k] || G.dev && G.devAll;
  function aim(range = 90) {
    let b = null, bd = range;
    for (const m of R.mons) { if (m.dead) continue; const d = Math.hypot(m.x - H.x, (m.y - H.y) * 1.3); if (d < bd) { bd = d; b = m; } }
    if (b) { const dx = b.x - H.x, dy = b.y - H.y; if (Math.abs(dx) > Math.abs(dy) * 1.1) { H.dir = dx < 0 ? 'l' : 'r'; } else H.dir = dy < 0 ? 'u' : 'd'; if (H.dir === 'l' || H.dir === 'r') H.face = H.dir === 'l' ? -1 : 1; }
  }
  function press(k, target) {
    if (!H || H.dead || loadingMap || UI.blocking()) return;
    if (isArca() && k !== 'A') cancelArcaAim();
    if (k === 'I') return interact();
    if (k === 'P') return usePotion();
    if (k === 'R') { if (!unlocked('R')) { UI.toast(`${job.skills.R.name}은 ${job.unlock.R}레벨에 해금돼요`); return; } toggleR(); return; }
    if (H.st === 'dash' || H.st === 'q' || H.st === 'blink') { H.queue = target ? { key: k, target } : k; return; }
    if (k === 'A') { if (H.st === 'atk') { H.queue = 'A'; return; } startAtk(); return; }
    if (k === 'D') { startDash(false); return; }
    if (!unlocked(k)) { UI.toast(`${job.skills[k].name}: ${job.unlock[k]}레벨에 해금돼요`); return; }
    if (H.cd[k] > 0) return;
    if (H.st === 'atk' && (isArca() ? !H.hitDone : H.t < .1)) { H.queue = target ? { key: k, target } : k; return; }
    if (isArca() && ['Q','W','E'].includes(k)) return arca.cast(k, target);
    if (k === 'Q') startQ(); else if (k === 'W') startDash(true); else if (k === 'E') castE();
  }
  function startAtk() { if (isArca()) return arca.basic(); aim(); H.st = 'atk'; H.t = 0; H.hitDone = false; H.hit2 = false; H.combo = (H.comboT > 0 ? H.combo % 3 : 0) + 1; H.comboT = .7; }
  function cdMul(k) {
    if (isArca()) return ARCA_COMBAT.cooldown(LEG);
    return !isIron() && H.T && k !== 'E' ? .75 : 1;
  }
  function startQ() { aim(); H.st = 'q'; H.t = 0; H.hitDone = false; H.cd.Q = job.skills.Q.cd * cdMul('Q'); H.qVariant = LEG.thousand ? 'flurry' : (LEG.moment && H.T ? 'moment' : 'collapse'); H.qHits = 0; }
  function startDash(skill) {
    if (!skill && H.dashCd > 0) return;
    let dx = INPUT.jx, dy = INPUT.jy;
    if (skill || (!dx && !dy)) { aim(); [dx, dy] = DIRV[H.dir]; }
    const d = Math.hypot(dx, dy) || 1;
    H.st = 'dash'; H.t = 0; H.ddx = dx / d; H.ddy = dy / d; H.skillDash = skill; H.dashHit = new Set(); H.inv = skill && isIron() ? .29 : .26;
    if (skill) H.cd.W = job.skills.W.cd * cdMul('W'); else H.dashCd = .6;
    if (Math.abs(dx) > Math.abs(dy)) { H.dir = dx < 0 ? 'l' : 'r'; H.face = dx < 0 ? -1 : 1; } else H.dir = dy < 0 ? 'u' : 'd';
  }
  function castE() {
    H.cd.E = job.skills.E.cd; H.st = 'e'; H.t = 0;
    if (isIron()) {
      H.guard = LEG.immortal_guard ? 1.9 : 1.4;
      H.parry = LEG.immortal_guard ? .35 : .22;
      addFx({ k: 'ring', x: H.x, y: H.y, t: 0, life: .36, r0: 14, r1: 36, col: ['#e2d192', '#869f97', '#3c5b63'] });
      return;
    }
    addFx({ k: 'press', x: H.x, y: H.y, t: 0, life: .7 });
    if (V2()) { shakeAdd(5); hitstop = Math.max(hitstop, 6); dark = Math.max(dark, .4); }
    for (const m of R.mons) {
      if (m.dead) continue; const d = m.bw ? edgeDist(m, H.x, H.y) : Math.hypot(m.x - H.x, (m.y - H.y) * 1.3);
      if (d < DATA.skills.E.range) {
        const dx = (m.x - H.x) / (d || 1), dy = (m.y - H.y) / (d || 1);
        damage(m, DATA.skills.E.mult * DATA.skillGrow('E', G.lv), 1, V2() ? 60 : 10, dx, dy, false);
        if (!m.boss || !m.phaseLock) { m.stun = Math.max(m.stun, m.boss ? .6 : 1.4); }
        m.press = V2() ? .8 : 0; m.fear = V2() ? 1.6 : 0;
        if (m.rage) dispel(m);
      }
    }
  }
  function dispel(m) {
    if (m.boss) dispelBoss(m);
    else { m.rage = false; m.atk /= 1.25; m.spd /= 1.2; }
    addFx({ k: 'shatter', x: m.x, y: m.y - 14 * m.scale, t: 0, life: .6 });
    label(m.x, m.y - 44 * m.scale, '광폭 해제', 'dispel');
    QUEST.on('dispel');
  }
  function ironCounter(source) {
    H.parry = 0;
    H.inv = .18;
    const full = LEG.immortal_guard && LEG.immortal_guard_s;
    const strike = m => {
      if (!m || m.dead || m.phaseLock || m.invuln > 0) return;
      const dx = m.x - H.x, dy = m.y - H.y;
      const distance = m.boss ? edgeDist(m, H.x, H.y) : Math.hypot(dx, dy);
      if (distance > (full ? 78 : 62)) return;
      if (m.rage) dispel(m);
      const length = Math.hypot(dx, dy) || 1;
      damage(m, (full ? 2.5 : 1.9) * job.scaleSkill('E', G.lv), 2, 95, dx / length, dy / length);
    };
    if (full) {
      for (const m of R.mons) strike(m);
      G.hp = Math.min(H.max, G.hp + H.max * .05);
    } else strike(source);
    addFx({ k: 'ring', x: H.x, y: H.y, t: 0, life: .38, r0: 9, r1: full ? 76 : 50, col: ['#fff0b3', '#c9a765', '#6c715a'] });
    label(H.x, H.y - 70, '정밀 반격', 'dispel');
  }
  function awakenDrain(flags = LEG) {
    if (isArca()) return ARCA_COMBAT.drain(flags);
    if (isIron()) return 6 * (flags.holy_sword ? flags.holy_sword_s ? .45 : .6 : 1);
    return 5 * (flags.eternal ? .6 : 1) * (flags.eternal_s ? .5 : 1) * (flags.moment ? 1.8 : 1);
  }
  function ironWeaponColor() {
    return DATA.legend[job.builds.find(id => LEG[id])]?.col;
  }
  const ironSlashColor = () => ironWeaponColor() || (H.T ? '#ffdd83' : '#b9e2e8');
  function toggleR(force) {
    if (H.T) { H.T = false; addFx({ k: 'steam', x: H.x, y: H.y, t: 0, life: .6 }); UI.awake(false); return; }
    if (force) return;
    if (H.tg < job.awakenMin) { UI.toast(`${job.resource} 부족 (${job.awakenMin} 이상 필요)`); return; }
    H.T = true; H.tAwake = 0;
    if (V2()) {
      const glow = isArca() ? ARCA_ART.palette : isIron() ? ['#fff1b6', '#e9b652', '#95703b'] : ['#ffd27a', '#e0402a', '#7a0c10'];
      const trail = isArca() ? ARCA_ART.palette : isIron() ? ['#fff6d9', '#f1cf79', '#a67d35'] : ['#ff9a5a', '#a01a14', '#3a0608'];
      slowT = .35; dark = .85; hitstop = Math.max(hitstop, 4); shakeAdd(7);
      addFx({ k: 'ring', x: H.x, y: H.y, t: 0, life: .45, r0: 6, r1: 90, col: glow });
      addFx({ k: 'ring', x: H.x, y: H.y, t: -.08, life: .5, r0: 4, r1: 60, col: trail });
      addFx({ k: 'runeflash', t: 0, life: .16 });
      crackBurst(H.x, H.y, 11, 30, '#140404', isArca() ? '#b38bf1' : isIron() ? '#e8b656' : '#ff6a2a'); R.decals.push({ crater: 1, x: H.x, y: H.y, r: 16, t: 0, life: 2.4, T: 1, pts: [] });
      for (let i = 0; i < 46; i++) { const a = rnd(0, 6.28), s = rnd(30, 110); R.parts.push({ x: H.x + rnd(-8, 8), y: H.y - rnd(0, 30), vx: Math.cos(a) * s * .6, vy: -rnd(30, 120), g: -40, life: rnd(.4, 1), t: 0, col: isIron() ? trail : ['#ffd27a', '#ff7a2a', '#c02a1a', '#5a0a0a'], sz: Math.random() < .3 ? 2 : 1 }); }
      if (!isArca()) for (const m of R.mons) { if (m.dead) continue; const d = Math.hypot(m.x - H.x, m.y - H.y); if (d < 70 && !m.boss) { m.vx += (m.x - H.x) / d * 140; m.vy += (m.y - H.y) / d * 90; m.stun = Math.max(m.stun, .5); } }
    }
    UI.awake(true);
  }
  function usePotion(key = 'potion') {
    if (H.potCd > 0) return;
    if (!G.mats[key]) { UI.toast('회복 물약이 없어요'); return; }
    const recovery = Math.min(H.max - G.hp, H.max * (key === 'largePotion' ? .8 : .4));
    G.mats[key]--; G.hp += recovery; H.potCd = 3;
    if (key === 'largePotion') SAVE.auto('potion');
    for (let i = 0; i < 14; i++) R.parts.push({ x: H.x + rnd(-10, 10), y: H.y - rnd(0, 40), vx: 0, vy: -rnd(20, 50), g: 0, life: .7, t: 0, col: ['#9ae08a', '#4a8a3a'], sz: 1 });
    addNum(H.x, H.y - 66, Math.round(recovery), -2);
  }
  function useMat(k) {
    if (!G.mats[k]) return;
    if (k === 'potion' || k === 'largePotion') return usePotion(k);
    if (k === 'elixir') { G.mats.elixir--; H.tg = Math.min(100, H.tg + 60); UI.toast(job.resource + ' +60'); }
  }

  // ---------------- combat ----------------
  function damage(m, mult, power, kb, dx, dy, canCrit = true, opt = {}) {
    if (m.dead || (m.invuln > 0)) return 0;
    const s = liveStats();
    const crit = canCrit && Math.random() * 100 < s.crit;
    let raw = s.atk * mult * rnd(.92, 1.08) * (crit ? s.critDmg / 100 : 1);
    if (opt.execute && m.hp / m.max < .35) raw *= 2;
    let dmg = Math.max(1, Math.round(raw * 100 / (100 + m.def * 1.5)));
    if (isArca() && m.boss && m.ai.phase === 1) {
      if (m.hp < m.max * .5) return 0;
      dmg = Math.min(dmg, Math.max(1, m.hp - Math.ceil(m.max * .5) + 1));
    }
    m.hp -= dmg; m.flash = V2() ? (crit ? .1 : .07) : .04; m.hitT = .2; m.aggro = true;
    if (!m.boss) m.face = dx < 0 ? 1 : -1;
    const heavy = m.boss ? .25 : m.elite ? .5 : 1;
    const k = (V2() ? kb * (crit ? 1.35 : 1) * (H.T ? 1.25 : 1) : kb * .15) * heavy;
    m.vx += dx * k; m.vy += dy * k * .6;
    if (!m.boss || !m.busy) m.stun = Math.max(m.stun, (V2() ? (.12 + power * .1 + (crit ? .15 : 0)) : .05) * heavy);
    if (!m.boss) m.tele = 0;
    if (V2()) {
      hitstop = Math.max(hitstop, [0, 3, 5, 8, 11][power] + (crit ? 3 : 0) + (H.T ? 1 : 0));
      shakeAdd(power * 1.2 + (crit ? 2.5 : 0) + (H.T ? 1 : 0));
      sparks(m.x - dx * 4, m.y - 14 * m.scale, dx, dy, power, crit); dust(m.x, m.y, power + (crit ? 1 : 0));
    }
    addNum(m.x + rnd(-4, 4), m.y - 34 * Math.min(1.6, m.scale), dmg, crit ? (H.T ? 3 : 2) : (power >= 3 ? 1 : 0), crit);
    if (crit && V2() && R.nums.length) { const n = R.nums[R.nums.length - 1]; label(n.x, n.y - 4, H.T ? '귀신의 치명타' : '치명타', H.T ? 'critT' : 'crit'); }
    if (isArca()) arca.onHit(opt, STATS.tgRegen || 0);
    else if (isIron()) {
      if (!opt.noStack) H.tg = Math.min(100, H.tg + (H.T ? 1 : opt.basic ? 6 : 4) * (1 + (STATS.tgRegen || 0) / 100));
    } else if (!opt.noStack) {
      H.stack = Math.min(6, H.stack + 1); H.stackT = 1.2;
      const g = 1 + (STATS.tgRegen || 0) / 100;
      if (!H.T) H.tg = Math.min(100, H.tg + (power >= 2 ? 6 : 4) * g);
      else if (LEG.eternal && opt.basic) H.tg = Math.min(100, H.tg + 3);
      if (opt.basic && LEG.thousand_s) { H.hits++; if (H.hits % 15 === 0) palmWave(); }
    }
    if (m.hp <= 0) kill(m, dx, dy);
    return dmg;
  }
  function kill(m, dx, dy) {
    m.dead = .001; m.vx += dx * (V2() ? 120 : 20); m.vy += dy * 60;
    if (V2()) { hitstop = Math.max(hitstop, m.boss ? 30 : 10); shakeAdd(m.boss ? 10 : 4); dust(m.x, m.y, 4); }
    if (!H.T) H.tg = Math.min(100, H.tg + 10);
    if (H.T && LEG.eternal_s) H.tg = Math.min(100, H.tg + 10);
    if (H.T && (LEG.moment_s || (LEG.doomsday && LEG.doomsday_s))) H.cd.Q = 0;
    const D = m.D;
    gainExp(D.exp(m.lv));
    G.kills[m.kind] = (G.kills[m.kind] || 0) + 1; G.stats.kills = (G.stats.kills || 0) + 1;
    QUEST.on('kill', m.kind);
    dropLoot(m);
    if (m.boss) { G.boss.fenri = Date.now(); G.boss.fenriKills = (G.boss.fenriKills || 0) + 1; R.gateClosed = false; UI.bossBar(null); UI.bigBanner('늑대왕 펜리 처치', '사냥터의 문이 열렸다'); SAVE.auto('boss'); }
    if (m.kind === 'alpha') G.boss.alpha = Date.now();
  }
  function gainExp(v) {
    if (G.lv >= DATA.maxLv) return;
    G.exp += Math.round(v); label(H.x, H.y - 70, `+${Math.round(v)} EXP`, 'exp');
    while (G.lv < DATA.maxLv && G.exp >= DATA.expNeed(G.lv)) {
      G.exp -= DATA.expNeed(G.lv); G.lv++;
      calcStats(); G.hp = H.max;
      addFx({ k: 'ring', x: H.x, y: H.y, t: 0, life: .6, r0: 4, r1: 50, col: ['#fff0c0', '#e8d49a', '#8a6a32'] });
      for (let i = 0; i < 30; i++) R.parts.push({ x: H.x + rnd(-14, 14), y: H.y - rnd(0, 50), vx: 0, vy: -rnd(20, 70), g: 0, life: rnd(.6, 1.2), t: 0, col: ['#fff0c0', '#e8d49a', '#a07636'], sz: 1 });
      const unl = Object.entries(job.unlock).find(([k, l]) => l === G.lv && k !== 'Q');
      UI.levelUp(G.lv, unl && unl[0]);
      SAVE.auto('level');
    }
  }
  function shakeAdd(a) { if (st().shake) shake = Math.min(10, Math.max(shake, a)); }
  function inBox(m, reach, half, ox = 0, oy = 0) {
    const [dx, dy] = DIRV[H.dir], hx = H.x + ox, hy = H.y + oy;
    let tx = m.x, ty = m.y, big = 8 * (m.scale - 1);
    if (m.bw) { tx = clamp(hx, m.x - m.bw, m.x + m.bw); ty = clamp(hy, m.y - m.bd, m.y + m.bd); big = 4; }   // 큰 몸통: 가장 가까운 몸통 지점까지
    const rx = tx - hx, ry = ty - hy;
    const f = rx * dx + ry * dy * 1.15, side = Math.abs(rx * dy - ry * dx);
    return f > -6 - big && f < reach + big && side < half + big;
  }
  function hitArc(reach, half, power, mult, kb, once, opt = {}) {
    let n = 0; const [dx, dy] = DIRV[H.dir];
    for (const m of R.mons) { if (m.dead || (once && once.has(m))) continue; if (inBox(m, reach, half)) { damage(m, mult, power, kb, dx || (m.x - H.x) / 40, dy || (m.y - H.y) / 40, true, opt); n++; once && once.add(m); } }
    return n;
  }

  // ---------------- fx ----------------
  const addFx = o => R.fx.push(o);
  const later = (sec, fn) => R.timers.push({ t: sec, fn });
  function addNum(x, y, v, tier, crit) {
    if (!st().dmgNum) return;
    let top = 1e9; for (const n of R.nums) { const ny = n.y - n.t * 28; if (n.t < .4 && Math.abs(n.x - x) < 30 && ny < y + 18 && ny > y - 40) top = Math.min(top, ny); }
    if (top < 1e9) y = Math.min(y, top - 18);
    R.nums.push({ x, y, v: String(typeof v === 'number' ? v.toLocaleString('en-US') : v), tier: V2() ? tier : (tier < 0 ? tier : 0), crit: crit && V2(), t: 0, vx: rnd(-12, 12) });
  }
  function sparks(x, y, dx, dy, p, crit) { const n = 6 + p * 4 + (crit ? 10 : 0); const T = H.T; for (let i = 0; i < n; i++) { const a = Math.atan2(dy * .3, dx) + rnd(-1, 1), s = rnd(50, 140) * (crit ? 1.4 : 1); R.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 20, g: 200, life: rnd(.15, .35), t: 0, col: T ? ['#fff0c0', '#ff7a2a', '#c02a1a'] : ['#ffffff', '#ffd27a', '#c08a44'], sz: i < 3 ? 2 : 1 }); } addFx({ k: 'burst', x, y, t: 0, life: crit ? .16 : .1, r: crit ? 9 : 6, T }); }
  function dust(x, y, p) { for (let i = 0; i < 4 + p * 3; i++) R.parts.push({ x: x + rnd(-6, 6), y: y + rnd(-2, 2), vx: rnd(-40, 40), vy: rnd(-25, -5), g: 15, life: rnd(.35, .7), t: 0, col: ['#b0a088', '#7a6a58', '#4a3e34'], sz: 2, drag: .9 }); }
  function debris(x, y, n, T) { for (let i = 0; i < n; i++) R.parts.push({ x: x + rnd(-4, 4), y, vx: rnd(-50, 50), vy: rnd(-130, -50), g: 380, life: rnd(.4, .8), t: 0, col: T ? ['#6a2a20', '#3a1410'] : ['#6a6a74', '#3a3a44'], sz: Math.random() < .5 ? 2 : 1, floor: y + rnd(0, 6) }); }
  function crackBurst(x, y, n, len, c1, c2) { for (let i = 0; i < n; i++) { const a = i / n * 6.28 + rnd(-.3, .3); R.decals.push({ pts: walk(x, y, a, len * rnd(.6, 1.1)), t: 0, life: 2.2, c1, c2 }); } }
  function walk(x, y, a, L) { const p = [[x | 0, y | 0]]; let cx = x, cy = y; for (let i = 0; i < L; i += 2) { a += rnd(-.5, .5); cx += Math.cos(a) * 2; cy += Math.sin(a) * 1.4; p.push([cx | 0, cy | 0]); } return p; }
  // labels (DOM, game-time)
  function label(x, y, t, c, icon) { if (!st().dmgNum && c !== 'dispel' && c !== 'exp' && c !== 'loot' && c !== 'legend' && c !== 'gold') return;
    if (c === 'loot' || c === 'legend' || c === 'gold' || c === 'exp') { const n = R.labels.filter(l => l.stack && l.t < .6).length; y -= n * 15; }
    const l = UI.mkLabel(x, y, t, c, icon); l.stack = c === 'loot' || c === 'legend' || c === 'gold' || c === 'exp'; R.labels.push(l); }
  function clearLabels() { for (const l of R.labels) l.e.remove(); R.labels = []; }

  // collapse (Q) generalised to 4 directions
  function shockLine(x, y, str, opt = {}) {
    const [fx, fy] = DIRV[H.dir], T = H.T, n = (T ? 6 : 4) + (LEG.cleave ? 2 : 0), step = T ? 15 : 14;
    const sx = fx, sy = fy * .8;
    for (let i = 0; i < n; i++) addFx({ k: 'col', x: x + sx * i * step, y: y + sy * i * step + rnd(-2, 2), t: -i * .035, life: .42, f: fx || 1, T, i, str });
    addFx({ k: 'qhit', x, y, sx, sy, t: 0, n, step, T, once: new Set(), life: .35, w: (T ? 22 : 17) * (LEG.cleave_s ? 1.4 : 1) });
    if (LEG.cleave) {
      const ex = x + sx * n * step, ey = y + sy * n * step;
      const angs = LEG.cleave_s ? [-.35, 0, .35] : [0];
      const base = Math.atan2(sy, sx);
      later(n * .035, () => { for (const a of angs) R.waves.push({ x: ex, y: ey, vx: Math.cos(base + a) * 190, vy: Math.sin(base + a) * 150, t: 0, life: .65, w: LEG.cleave_s ? 16 : 11, mult: 1.1 * DATA.skillGrow('Q', G.lv), once: new Set(), col: T ? '#ff8a4a' : '#e6dfcc' }); });
    }
    if (V2()) shakeAdd(4 + str * 1.5);
  }
  function ironBlade(mult, reach, angles, execute = false) {
    const [x, y] = DIRV[H.dir], heading = Math.atan2(y, x);
    const speed = 182, once = new Set();
    for (const turn of angles) {
      const dx = Math.cos(heading + turn), dy = Math.sin(heading + turn);
      R.waves.push({ x: H.x + x * 12, y: H.y + y * 12, vx: dx * speed, vy: dy * speed,
        t: 0, life: reach / speed, blade: true, w: angles.length > 1 ? 16 : 23, mult, once, execute, col: ironSlashColor(), holy: H.T });
    }
  }
  function palmWave() {
    const [fx, fy] = DIRV[H.dir];
    R.waves.push({ x: H.x + fx * 14, y: H.y - 16 + fy * 10, vx: fx * 200, vy: fy * 170, t: 0, life: .7, w: 12, mult: 1.5, once: new Set(), col: '#ffe0a0', palm: true });
    label(H.x, H.y - 70, '장풍', 'loot');
  }

  // ---------------- update ----------------
  function update(dt) {
    tGame += dt; G.playTime = (G.playTime || 0) + dt;
    if (!R.map) return;
    for (const tm of R.timers) { tm.t -= dt; if (tm.t <= 0 && !tm.done) { tm.done = true; tm.fn(); } }
    R.timers = R.timers.filter(t => !t.done);
    const M = R.map;
    for (const k in H.cd) H.cd[k] = Math.max(0, H.cd[k] - dt);
    H.dashCd = Math.max(0, H.dashCd - dt); H.potCd = Math.max(0, H.potCd - dt);
    H.comboT -= dt; H.stackT -= dt; if (H.stackT <= 0) H.stack = 0; H.inv -= dt; H.hurt -= dt; H.t2 += dt; H.stun -= dt;
    if (isIron()) { H.guard = Math.max(0, H.guard - dt); H.parry = Math.max(0, H.parry - dt); }
    if (H.T) {
      H.tAwake += dt;
      H.tg -= awakenDrain() * dt;
      if (isIron() && LEG.holy_sword && !H.dead) {
        G.hp = Math.min(H.max, G.hp + H.max * (LEG.holy_sword_s ? .02 : .012) * dt);
      }
      if (Math.random() < .6) R.parts.push({ x: H.x + rnd(-16, 16), y: H.y - rnd(4, 50), vx: rnd(-6, 6), vy: -rnd(18, 45), g: -10, life: rnd(.4, .9), t: 0, col: isArca() ? ARCA_ART.palette : isIron() ? ['#fff3bb', '#f1c66c', '#c99e48'] : ['#ffd27a', '#ff7a2a', '#a01a10', '#3a0606'], sz: 1 });
      if (H.tg <= 0) { H.tg = 0; toggleR(); UI.toast(isArca() ? '마력이 바닥나 초월이 풀렸어요' : isIron() ? '전의가 바닥나 각성이 풀렸어요' : '투기가 바닥나 해방이 풀렸어요'); }
    }
    if (H.dead) { H.dead += dt; return updateMons(dt); }
    // input
    let mx = INPUT.jx, my = INPUT.jy; const K = INPUT.keys;
    if (K.ArrowLeft || K.a) mx = -1; if (K.ArrowRight || K.d) mx = 1; if (K.ArrowUp) my = -1; if (K.ArrowDown || K.s) my = 1;
    const md = Math.hypot(mx, my); if (md > 1) { mx /= md; my /= md; }
    const iron = isIron();
    const s = liveStats(); const spd = 60 * (1 + s.move / 100);
    if (H.stun > 0) { H.vx *= .8; H.vy *= .8; }
    else if (H.st === 'idle' || H.st === 'walk') {
      H.vx = mx * spd; H.vy = my * spd * .85; H.st = md > .15 ? 'walk' : 'idle';
      if (md > .15) { if (Math.abs(mx) > Math.abs(my)) { H.dir = mx < 0 ? 'l' : 'r'; H.face = mx < 0 ? -1 : 1; } else H.dir = my < 0 ? 'u' : 'd'; }
      if (INPUT.hold && !M.safe) startAtk();
    } else if (isArca() && ['atk','q','e','blink'].includes(H.st)) {
      arca.action(dt);
    } else if (H.st === 'atk') {
      const sp = 1 + (s.aspd + H.stack * 5) / 100; H.t += dt * sp; H.vx *= .7; H.vy *= .7;
      const heavy = H.combo === 3, A = job.skills.A;
      const hitTime = iron ? IRON_SLASH_HIT[Number(heavy)] : BASIC_HIT_TIME;
      if (!H.hitDone && H.t >= hitTime) {
        H.hitDone = true; const [fx, fy] = DIRV[H.dir]; H.vx = fx * (heavy ? 50 : 25); H.vy = fy * (heavy ? 40 : 20);
        const reach = iron ? 49 : (H.T ? 46 : 40), width = iron ? (heavy ? 33 : 26) : 15;
        hitArc(reach, width, heavy ? 2 : 1, heavy ? A.heavy : A.mult, heavy ? 95 : 55, null, { basic: true });
        if (LEG.cleave && heavy) shockLine(H.x + fx * 20, H.y + fy * 16, 1);
        if (iron) {
          addFx({ k: 'ironSlash', x: H.x + fx * 13, y: H.y - 16 + fy * 13, angle: Math.atan2(fy, fx),
            t: 0, life: .22, reach: reach - 13, width, col: ironSlashColor(), holy: H.T });
          if (heavy && LEG.sword_judgment && LEG.sword_judgment_s) ironBlade(.85, 48, [-.35, 0, .35]);
        } else fistFx();
      }
      if (LEG.thousand && !H.hit2 && H.t >= .13) { H.hit2 = true; hitArc(H.T ? 46 : 40, 15, 1, A.mult * .6, 30, null, { basic: true }); fistFx(true); }
      const duration = iron ? (heavy ? .46 : .36) : .3;
      if (H.t >= duration) { H.st = 'idle'; deq(); }
    } else if (H.st === 'q') {
      H.t += dt; H.vx *= .6; H.vy *= .6;
      const [fx, fy] = DIRV[H.dir], gm = job.scaleSkill('Q', G.lv);
      if (iron) {
        if (!H.hitDone && H.t >= IRON_BLADE_RELEASE) {
          H.hitDone = true;
          let angles = [0];
          if (LEG.sword_judgment) angles = LEG.sword_judgment_s ? [-.62, -.31, 0, .31, .62] : [-.4, 0, .4];
          ironBlade(job.skills.Q.mult * gm, job.skills.Q.range, angles, !!(H.T && LEG.doomsday));
        }
        if (H.t >= .48) { H.st = 'idle'; deq(); }
      } else if (H.qVariant === 'flurry') {      // 천수나한: 백렬권
        const want = Math.min(8, Math.floor(H.t / .055));
        while (H.qHits < want) { H.qHits++; hitArc(46, 18, 1, 0.45 * DATA.skills.Q.mult * gm / 2.6 * 2.2, 40, null, { noStack: H.qHits % 2 === 0 }); fistFx(H.qHits % 2 === 0); }
        if (H.t >= .5) { H.st = 'idle'; deq(); }
      } else if (H.qVariant === 'moment') { // 찰나의 악귀: 찰나 처형
        const want = Math.min(3, Math.floor((H.t + .04) / .11));
        while (H.qHits < want) { H.qHits++; H.vx = fx * 120; H.vy = fy * 100; hitArc(50, 20, 3, DATA.skills.Q.mult * gm * .7, 90, null, { execute: true }); fistFx(); addFx({ k: 'slash', x: H.x + fx * 26, y: H.y - 20 + fy * 18, t: 0, life: .2, i: H.qHits }); }
        if (H.t >= .45) { H.st = 'idle'; deq(); }
      } else {
        if (!H.hitDone && H.t >= COLLAPSE_HIT_TIME) { H.hitDone = true; H.vx = fx * 90; H.vy = fy * 70; shockLine(H.x + fx * 14, H.y + fy * 10, H.T ? 2 : 1.4); }
        if (H.t >= .42) { H.st = 'idle'; deq(); }
      }
    } else if (H.st === 'dash') {
      H.t += dt; const sk = H.skillDash; const v = sk ? 330 : 260; H.vx = H.ddx * v; H.vy = H.ddy * v * .85;
      if (((H.t * 60) | 0) % 2 === 0) R.ghosts.push({ x: H.x, y: H.y, fr: heroFrame(), flip: H.dir === 'l', awakened: H.T, t: 0 });
      if (sk) hitArc(26, iron ? 24 : 16, 2, job.skills.W.mult * job.scaleSkill('W', G.lv), 130, H.dashHit);
      const duration = sk ? (iron ? .24 : .2) : .16;
      if (H.t >= duration) {
        const followThrough = sk && !iron;
        H.st = followThrough ? 'atk' : 'idle';
        if (followThrough) { H.t = .12; H.hitDone = true; H.combo = 3; }
        H.vx *= .2; H.vy *= .2; deq();
      }
    } else if (H.st === 'e') { H.t += dt; H.vx = H.vy = 0; if (H.t > .35) { H.st = 'idle'; deq(); } }
    else if (H.st === 'mine') { H.t += dt; H.vx = H.vy = 0; if (H.t > .5) { H.st = 'idle'; finishMine(); } }
    moveBody(H, H.vx * dt, H.vy * dt);
    if (!H.T && G.hp < H.max && M.safe) G.hp = Math.min(H.max, G.hp + H.max * .1 * dt);
    else if (!H.T && G.hp < H.max) G.hp = Math.min(H.max, G.hp + H.max * .006 * dt);
    // triggers
    for (const e of M.exits) if (H.x > e.x && H.x < e.x + e.w && H.y > e.y && H.y < e.y + e.h + 4) { if (!fadeTo) { fadeTo = e; } }
    // boss arena
    if (R.bossDef && !R.boss) {
      const a = R.bossDef.arena;
      if (H.x > a[0] && H.x < a[0] + a[2] && H.y > a[1] && H.y < a[1] + a[3] - 4 && !recently('fenri', G.dev ? 5 : 180)) startBoss();
    }
    if (isArca()) arca.tick(dt);
    updateMons(dt);
    // respawn trash
    if (!M.safe) for (const s of M.spawns) { const alive = R.mons.filter(m => m.zone === s && !m.dead).length; if (alive < s.n && Math.random() < dt * .25) spawnInZone(s); }
    // drops
    for (const d of R.drops) {
      d.t += dt; d.x += d.vx * dt; d.y += d.vy * dt; d.vx *= .9; d.vy *= .9;
      const dist = Math.hypot(H.x - d.x, H.y - 10 - d.y);
      if (d.t > .45 && dist < 70) { d.x += (H.x - d.x) * dt * 8; d.y += (H.y - 10 - d.y) * dt * 8; }
      if (d.t > .45 && dist < 10) { d.done = true; pickup(d); }
    }
    R.drops = R.drops.filter(d => !d.done);
    for (const w of R.waves) {
      w.t += dt; w.x += w.vx * dt; w.y += w.vy * dt;
      for (const m of R.mons) if (!m.dead && !w.once.has(m) && (m.bw ? edgeDist(m, w.x, w.y) < w.w : Math.hypot(m.x - w.x, m.y - w.y) < w.w + 6 * m.scale)) { w.once.add(m); damage(m, w.mult, 2, 90, Math.sign(w.vx) || 0, Math.sign(w.vy) * .5, true, { noStack: !isIron(), execute: w.execute }); }
    }
    R.waves = R.waves.filter(w => w.t < w.life);
    for (const tl of R.teles) { tl.t += dt; if (tl.t >= tl.dur && !tl.fired) { tl.fired = true; tl.onEnd && tl.onEnd(tl); } }
    R.teles = R.teles.filter(t => t.t < t.dur + .12);
  }
  function deq() {
    const q = H.queue;
    if (!q) return;
    H.queue = null;
    if (typeof q === 'string') press(q);
    else press(q.key, q.target);
  }
  function fistFx(small) {
    const [fx, fy] = DIRV[H.dir];
    if (H.dir === 'u' || H.dir === 'd') { const x = H.x + fx * 30, y = H.y - 22 + fy * 22; addFx({ k: 'fist', x, y, t: 0, life: small ? .1 : .14, dir: H.dir, T: H.T }); }
  }
  function updateMons(frameDt) {
    const M = R.map;
    for (const m of R.mons) {
      const dt = isArca() && !m.dead ? frameDt * arca.tempo(m) : frameDt;
      m.flash -= dt; m.hitT -= dt; m.press -= dt; m.fear -= dt; m.t += dt; if (m.invuln) m.invuln -= dt;
      if (m.dead) { m.dead += dt; if (m.boss) { m.vx = m.vy = 0; continue; } m.x += m.vx * dt; m.y += m.vy * dt; m.vx *= .9; m.vy *= .9; continue; }
      moveBody(m, m.vx * dt, m.vy * dt, 6, 4);
      m.vx *= Math.pow(.0009, dt); m.vy *= Math.pow(.0009, dt);
      if (m.boss) { bossAI(m, dt); continue; }
      if (m.stun > 0) { m.stun -= dt; continue; }
      const dx = H.x - m.x, dy = H.y - m.y, d = Math.hypot(dx, dy);
      if (!m.aggro && !H.dead && d < (m.elite ? 120 : 84)) m.aggro = true;
      if (m.aggro && (H.dead || (m.zone && Math.hypot(m.x - m.home.x, m.y - m.home.y) > 240))) { m.aggro = false; m.hp = m.max; }
      const sp = m.spd;
      if (m.tele > 0) {
        m.tele -= dt;
        if (m.tele <= 0) { m.vx += dx / d * 200; m.vy += dy / d * 140; m.biteCd = rnd(1.4, 2.4) * (m.elite ? .7 : 1);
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
      for (const o of R.mons) { if (o === m || o.dead) continue; const ox = m.x - o.x, oy = m.y - o.y, od = Math.hypot(ox, oy); if (od < 16 && od > 0) moveBody(m, ox / od * 20 * dt, oy / od * 20 * dt, 6, 4); }
    }
    R.mons = R.mons.filter(m => !(m.dead > (m.boss ? 2.4 : 2.2)));
  }
  function hurtHero(raw, src) {
    if (H.inv > 0 || H.dead) return;
    let defense = STATS.def, reduction = H.T && !isArca() ? .75 : 1;
    if (isIron()) {
      H.tg = Math.min(100, H.tg + (H.guard > 0 ? 10 : 6));
      if (H.parry > 0) { ironCounter(src); return true; }
      defense = liveStats().def;
      reduction = (H.T ? .85 : 1) * (H.guard > 0 ? .45 : 1);
    }
    const dmg = Math.max(1, Math.round(raw * rnd(.9, 1.1) * 100 / (100 + defense) * reduction));
    G.hp -= dmg; H.hurt = HERO_HURT_TIME; H.inv = .35; if (V2()) shakeAdd(3);
    addNum(H.x, H.y - 60, dmg, -1);
    if (G.hp <= 0) die();
  }
  function die() {
    if (isArca()) { arca.reset(); cancelArcaAim(); }
    G.hp = 0; H.guard = H.parry = 0; H.dead = .001; H.T = false; UI.awake(false); G.stats.deaths = (G.stats.deaths || 0) + 1;
    if (R.boss) { R.gateClosed = false; UI.bossBar(null); }
    setTimeout(() => UI.death(), 1100);
  }
  async function respawn() {
    const lost = Math.floor(G.gold * .1); G.gold -= lost;
    calcStats(); G.hp = H.max; H.dead = 0; H.st = 'idle'; H.tg = Math.min(H.tg, 50);
    const town = await loadMapData('town');
    await enterMap('town', town.respawn[0], town.respawn[1]);
    UI.toast(lost ? `마을에서 깨어났다. 골드 ${lost} 를 잃었다` : '마을에서 깨어났다');
    SAVE.auto('respawn');
  }

  // ---------------- boss: 늑대왕 펜리 ----------------
  // 애니메이션: play()로 시작 시점을 기록 → 1회성 동작(bite·roar·hurt·enrage)은 각자의 시계로 재생
  const play = (m, name) => { m.anim = name; m.animT0 = tGame; };
  const bossExt = () => ASSETS.get('boss.fenri').src === 'file';
  // 시트 타이밍(ASSET_SPEC): bite 5f@14 → 3번째 프레임(입 벌림) = 0.21s, roar 5f@10 → 3번째 프레임(포효 파동) = 0.30s
  const BITE_HIT = 3 / 14, ROAR_HIT = 3 / 10;
  function startBoss() {
    const b = R.bossDef; const m = mkMon('fenri', 12, b.x, b.y + 30, { zone: null });
    m.aggro = true; m.ai = { cd: { charge: 2.5, combo: 1, roar: 7, summon: 12 }, phase: 1 }; m.rageCd = 0; m.face = 1;
    R.mons.push(m); R.boss = m; R.gateClosed = true;
    UI.bossBar(m); UI.bigBanner('늑대왕 펜리', '사냥터의 문이 닫혔다');
    dark = .5; shakeAdd(6);
    roarAt(m, 60, 1.1);
  }
  function tele(o) { o.t = 0; R.teles.push(o); return o; }
  function roarAt(m, r, dur, then) {   // 경고 dur초 → 포효. 포효 프레임이 판정 순간에 맞도록 미리 재생 시작
    m.busy = dur + .35; play(m, 'idle');
    later(Math.max(0, dur - ROAR_HIT - 1 / 60), () => { if (!m.dead) play(m, 'roar'); });
    tele({ shape: 'circle', x: m.x, y: m.y, r, dur, onEnd: () => { if (m.dead) return; roarHit(m, r); then && then(); } });
  }
  function roarHit(m, r) {
    addFx({ k: 'ring', x: m.x, y: m.y, t: 0, life: .5, r0: 8, r1: r + 10, col: ['#efe7d2', '#8a7a66', '#3a3028'] }); shakeAdd(6);
    if (Math.hypot(H.x - m.x, (H.y - m.y) * 1.2) < r && !H.dead && H.inv <= 0) { R.lastBossHit = { kind: 'roar', anim: m.anim, at: tGame - m.animT0 }; if (!hurtHero(m.atk * .9, m)) { H.stun = .7; label(H.x, H.y - 70, '기절', 'dispel'); } }
  }
  const edgeDist = (m, x, y) => Math.hypot(Math.max(0, Math.abs(x - m.x) - (m.bw || 0)), Math.max(0, Math.abs(y - m.y) - (m.bd || 0)) * 1.1);
  function bossAI(m, dt) {
    const A = m.ai, dx = H.x - m.x, dy = H.y - m.y, d = edgeDist(m, H.x, H.y);
    if (H.dead) { if (m.anim !== 'idle') play(m, 'idle'); return; }
    for (const k in A.cd) A.cd[k] -= dt * (m.rage ? 1.4 : 1);
    if (m.rageCd > 0) { m.rageCd -= dt; if (m.rageCd <= 0 && A.phase === 2 && !m.rage) enrage(m); }
    // 50% 페이즈 전환 — 필수 페이즈: 위압으로 건너뛸 수 없음 (무적·기절 무시)
    if (A.phase === 1 && m.hp < m.max * .5) {
      A.phase = 2; m.invuln = 1.6; m.phaseLock = true; m.stun = 0; m.charge = null;
      UI.bigBanner('펜리가 분노한다', isArca() ? '광폭화 — 시간 왜곡으로 끌 수 있다' : isIron() ? '광폭화 — 정밀 방어로 끌 수 있다' : '광폭화 — 위압으로 끌 수 있다');
      roarAt(m, 80, 1.2, () => { summon(m, 3); enrage(m); m.phaseLock = false; });
      return;
    }
    if (m.stun > 0) { m.stun -= dt; if (m.anim !== 'hurt') play(m, 'hurt'); return; }
    if (m.busy > 0) { m.busy -= dt; if (m.charge) chargeStep(m, dt); return; }
    if (Math.abs(dx) > 12) m.face = dx < 0 ? -1 : 1;
    const spd = m.spd * (m.rage ? 1.35 : 1);
    if (A.cd.summon <= 0 && A.phase === 2 && R.mons.filter(x => !x.dead && !x.boss).length < 3) { A.cd.summon = 16; roarAt(m, 46, .8, () => summon(m, 3)); return; }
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
        tele({ shape: 'circle', x: cx, y: cy, r: 28, dur: .38, onEnd: () => { if (m.dead || m.stun > 0) return; moveBody(m, m.face * 8, 0, 24, 8); addFx({ k: 'bite', x: cx, y: cy - 12, t: 0, life: .18 }); if (Math.hypot(H.x - cx, (H.y - cy) * 1.2) < 30) { R.lastBossHit = { kind: 'bite', anim: m.anim, at: tGame - m.animT0 }; hurtHero(m.atk * .7, m); } } });
      });
      return;
    }
    // 머리가 플레이어 쪽을 향하도록 접근
    const tx = H.x - m.face * (m.bw - 4), ty = H.y, ex = tx - m.x, ey = ty - m.y, el = Math.hypot(ex, ey);
    if (d > 10 && el > 4) { moveBody(m, ex / el * spd * dt, ey / el * spd * .8 * dt, 24, 8); if (m.anim !== 'run') play(m, 'run'); }
    else if (m.anim !== 'idle') play(m, 'idle');
  }
  function chargeStep(m, dt) {
    const c = m.charge; c.t += dt; const v = 300;
    const ox = m.x, oy = m.y; moveBody(m, Math.cos(c.ang) * v * dt, Math.sin(c.ang) * v * .8 * dt, 24, 8);
    if (((c.t * 60) | 0) % 3 === 0) dust(m.x - m.face * 30, m.y, 1);
    if (!c.hit && Math.abs(H.x - m.x) < m.bw && Math.abs(H.y - m.y) < m.bd + 8) { c.hit = true; R.lastBossHit = { kind: 'charge', anim: m.anim, at: tGame - m.animT0 }; if (!hurtHero(m.atk * 1.4, m)) H.vx += Math.cos(c.ang) * 200; }
    if (c.t > .5 || (Math.abs(m.x - ox) + Math.abs(m.y - oy) < .5)) { m.charge = null; m.busy = .3; play(m, 'idle'); if (V2()) shakeAdd(4); }
  }
  function enrage(m) {
    if (m.dead) return; m.rage = true; m.atk *= 1.3;
    play(m, 'enrage'); m.busy = Math.max(m.busy || 0, .5); m.enrageT = tGame;   // 일반 시트의 enrage 행(변신) → 이후 광폭 시트
    label(m.x, m.y - 80, '광폭화', 'dispel'); dark = Math.max(dark, .3);
  }
  function dispelBoss(m) { m.rage = false; m.atk /= 1.3; m.rageCd = 15; m.stun = 2; play(m, 'hurt'); }
  function summon(m, n) {
    for (let i = 0; i < n; i++) { const a = i / n * 6.28 + rnd(0, 1); const x = m.x + Math.cos(a) * 80, y = m.y + Math.sin(a) * 40; if (boxFree(x, y, 6, 4)) { const w = mkMon('wolf', 9, x, y, { zone: null }); w.aggro = true; R.mons.push(w); dust(x, y, 3); } }
  }

  // ---------------- loot ----------------
  function dropLoot(m) {
    const D = m.D, dr = D.drop, lv = m.lv;
    const put = (kind, val) => R.drops.push({ x: m.x, y: m.y - 8, vx: rnd(-60, 60), vy: rnd(-50, 10), t: 0, kind, val });
    put('gold', Math.round(D.gold(lv) * rnd(.8, 1.2)));
    for (const [k, p] of Object.entries(dr)) {
      if (k === 'gear') { if (Math.random() < p) put('item', makeItem({ base: '*', rar: rollRarity(lv, m.elite || m.boss), lv })); }
      else if (k === 'fang') put('mat', { k: 'fang', n: p[0] + ((Math.random() * (p[1] - p[0] + 1)) | 0) });
      else if (k === 'coreChance') { if (Math.random() < p) put('item', makeItem({ legend: pick(job.builds) })); }
      else if (k === 'setChance') { if (Math.random() < p) put('item', makeItem({ legend: pick(job.builds) + '_s' })); }
      else if (DATA.mats[k]) { if (p >= 1) put('mat', { k, n: p }); else if (Math.random() < p) put('mat', { k, n: 1 }); }
    }
  }
  function rollRarity(lv, elite) {
    const r = Math.random() * 100 - (elite ? 35 : 0) - lv * .8;
    return r < 1 ? 4 : r < 6 ? 3 : r < 22 ? 2 : r < 55 ? 1 : 0;
  }
  function pickup(d) {
    if (d.kind === 'gold') { G.gold += d.val; label(H.x, H.y - 56, `+${d.val} G`, 'gold'); }
    else if (d.kind === 'mat') { G.mats[d.val.k] = (G.mats[d.val.k] || 0) + d.val.n; label(H.x, H.y - 56, `${DATA.mats[d.val.k].name} ×${d.val.n}`, 'loot', 'icon.mat.' + d.val.k); }
    else if (d.kind === 'item') {
      if (G.inv.length >= 60) { UI.toast('가방이 가득 찼어요 — 장비를 분해하거나 판매하세요'); d.done = false; d.t = 0; return; }
      G.inv.push(d.val); const R2 = DATA.rarity[d.val.rar];
      label(H.x, H.y - 62, d.val.name, d.val.rar >= 4 ? 'legend' : 'loot', dropKey(d));
      if (d.val.rar >= 4) { UI.bigBanner(d.val.legend ? '전설 장비 획득' : '전설 등급 획득', d.val.name, dropKey(d)); hitstop = Math.max(hitstop, 8); }
    }
    UI.dirty();
  }

  // ---------------- interactables ----------------
  function nearInteract() {
    if (!R.map || H.dead || loadingMap) return null;
    if (R.map.room) {
      const { exit, npc } = R.map;
      if (Math.abs(H.x - exit.x) < 19 && H.y > exit.y - 14) return { kind: 'leave', label: '마을로 나가기' };
      if (Math.hypot(H.x - npc.x, H.y - npc.y) < 24) return { kind: 'npc', npc, label: '대화' };
    }
    for (const d of R.map.doors) if (H.x > d.x - 6 && H.x < d.x + d.w + 6 && H.y > d.y - 4 && H.y < d.y + d.h + 14) return { kind: 'door', d, label: d.name + ' 들어가기' };
    for (const n of R.map.nodes) {
      const dist = Math.hypot(H.x - (n.x + 9), H.y - (n.y + 14));
      if (dist > 24) continue;
      if (n.type === 'chest' && !G.chests[n.id]) return { kind: 'chest', n, label: '상자 열기' };
      if (n.type === 'ore' && !(G.nodes[n.id] > Date.now())) return { kind: 'ore', n, label: '광석 캐기' };
    }
    return null;
  }
  function interact() {
    const it = nearInteract(); if (!it) return;
    if (it.kind === 'door') {
      const id = it.d.id;
      const room = INTERIORS.map(id);
      if (room) {
        if (G.settings.ambient) INTERIORS.unlockSound();
        travel(room.id, ...room.respawn);
      } else {
        talkToNpc(id);
      }
      return;
    }
    if (it.kind === 'npc') { talkToNpc(it.npc.id); return; }
    if (it.kind === 'leave') {
      travel('town');
      return;
    }
    if (it.kind === 'chest') openChest(it.n);
    if (it.kind === 'ore') { H.st = 'mine'; H.t = 0; H.mineNode = it.n; H.dir = H.x < it.n.x + 9 ? 'r' : 'l'; H.face = H.dir === 'l' ? -1 : 1; }
  }
  function talkToNpc(id) {
    UI.openBuilding(id); QUEST.on('talk', id);
  }
  function finishMine() {
    const n = H.mineNode; if (!n) return;
    G.nodes[n.id] = Date.now() + 90000;
    const ore = 1 + (Math.random() < .5), iron = 1 + (Math.random() < .5);
    G.mats.ore = (G.mats.ore || 0) + ore; G.mats.iron = (G.mats.iron || 0) + iron;
    debris(n.x + 11, n.y + 12, 8, false); shakeAdd(2);
    label(n.x + 11, n.y - 6, `광석 ×${ore}  철 ×${iron}`, 'loot'); UI.dirty();
  }
  function openChest(n) {
    if (G.chests[n.id]) return;
    if (n.reward) {
      const { gold, mats, item } = n.reward;
      if (item && G.inv.length >= 60) { UI.toast('가방이 가득 찼어요'); return; }
      if (gold) pickup({ kind: 'gold', val: gold });
      for (const [k, count] of Object.entries(mats || {})) pickup({ kind: 'mat', val: { k, n: count } });
      if (item) pickup({ kind: 'item', val: makeItem(item) });
      G.chests[n.id] = Date.now();
      UI.toast('숨겨진 상자를 열었어요');
      SAVE.auto('chest');
      return;
    }
    G.chests[n.id] = Date.now();
    const tier = n.tier || 1;
    const drop = (kind, val) => R.drops.push({ x: n.x + 9, y: n.y + 4, vx: rnd(-60, 60), vy: rnd(-70, -20), t: 0, kind, val });
    drop('gold', 40 * tier + ((Math.random() * 40 * tier) | 0));
    drop('item', makeItem({ base: '*', rar: tier >= 2 ? 3 : 2, lv: Math.max(G.lv, 2 + tier * 2) }));
    drop('mat', { k: 'iron', n: 3 * tier });
    if (tier >= 2) drop('mat', { k: 'ess', n: tier });
    if (tier >= 3 && Math.random() < .5) drop('item', makeItem({ legend: pick(job.builds) + '_s' }));
    if (n.hidden) UI.bigBanner('숨겨진 공간 발견', '숲속 공터의 상자');
    for (let i = 0; i < 20; i++) R.parts.push({ x: n.x + 9, y: n.y + 4, vx: rnd(-30, 30), vy: -rnd(30, 90), g: 80, life: rnd(.4, .9), t: 0, col: ['#ffe0a0', '#c9a253'], sz: 1 });
    SAVE.auto('chest');
  }

  // ---------------- render ----------------
  const FONT = { '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111', '4': '101101111001001', '5': '111100111001111', '6': '111100111101111', '7': '111001010010010', '8': '111101111101111', '9': '111101111001111', ',': '000000000010100', '+': '000010111010000' };
  function pnum(str, x, y, s, col, out) {
    let w = 0; for (const ch of str) w += (ch === ',' ? 2 : 4) * s; let cx = Math.round(x - w / 2);
    for (const ch of str) { const g = FONT[ch]; if (!g) continue; const gw = ch === ',' ? 2 : 3;
      for (let i = 0; i < 15; i++) if (g[i] === '1') { const gx = i % 3 - (ch === ',' ? 1 : 0), gy = (i / 3) | 0; ctx.fillStyle = out; ctx.fillRect(cx + gx * s - 1, y + gy * s - 1, s + 2, s + 2); }
      for (let i = 0; i < 15; i++) if (g[i] === '1') { const gx = i % 3 - (ch === ',' ? 1 : 0), gy = (i / 3) | 0; ctx.fillStyle = col; ctx.fillRect(cx + gx * s, y + gy * s, s, s); }
      cx += (gw + 1) * s; }
  }
  function pell(cx, cy, rx, ry, col, a = 1) { ctx.globalAlpha = a; ctx.fillStyle = col; for (let y = -ry; y <= ry; y++) { const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry)))); ctx.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2, 1); } ctx.globalAlpha = 1; }
  function ring(cx, cy, r, col, thick = 1, squash = .62, gap = 0) { ctx.fillStyle = col; const n = Math.max(12, r * 5 | 0); for (let i = 0; i < n; i++) { if (gap && (i % gap === 0)) continue; const a = i / n * 6.283; ctx.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r * squash), thick, thick); } }
  // sprite drawing helpers
  const tintCache = new WeakMap();
  function tinted(img, col) {
    let variants = tintCache.get(img);
    if (!variants) { variants = new Map(); tintCache.set(img, variants); }
    if (variants.has(col)) return variants.get(col);
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    if (col === 'white') { x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
    else if (col.startsWith('ghost')) { x.globalCompositeOperation = 'source-in'; x.fillStyle = col === 'ghostGold' ? '#e3b550' : col === 'ghostT' ? '#b02018' : '#8a8c94'; x.fillRect(0, 0, c.width, c.height); }
    else { x.globalCompositeOperation = 'multiply'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'destination-in'; x.drawImage(img, 0, 0); }
    variants.set(col, c);
    return c;
  }
  function drawFrame(f, x, y, flip, sx = 1, sy = 1, alpha = 1, img) {
    if (!f) return; ctx.save(); ctx.globalAlpha = alpha; ctx.translate(Math.round(x), Math.round(y)); ctx.scale(flip ? -sx : sx, sy);
    ctx.drawImage(img || f.img, f.sx, f.sy, f.sw, f.sh, -f.px, -f.py, f.sw, f.sh); ctx.restore();
  }
  // Gauntlet centers in each 96×96 cell, in the same row order as the hero grid.
  const heroHands = [
    [[30,64,64,64],[31,64,65,64],[31,65,65,65],[31,64,65,64]],
    [[29,64,66,64],[29,64,66,64],[29,64,66,64],[29,64,66,64]],
    [[45,60],[46,60],[46,60],[46,60]],
    [[30,64,65,63],[34,64,62,53],[35,54,63,64],[34,62,63,54],[35,54,63,63],[31,64,65,63]],
    [[30,62,65,62],[32,59,62,61],[33,62,63,58],[34,58,62,62],[32,62,64,59],[30,62,65,62]],
    [[48,60],[45,58],[58,56],[47,58],[48,57],[50,59]],
    [[31,61,63,61],[47,55,64,61],[70,53,42,62],[34,60,63,59]],
    [[31,64,63,60],[32,62,65,55],[75,47,37,65],[32,61,63,61]],
    [[43,64,60,57],[45,58,62,56],[81,55,51,56],[44,63,61,57]],
    [[29,66,67,66],[40,53,56,53],[40,66,55,66],[22,55,67,55],[30,63,66,64]],
    [[31,60,64,59],[39,55,63,51],[40,58,67,53]],
    [[32,59,66,63],[26,59,64,51]],
    [[30,62,65,62],[30,65,63,64],[39,76,56,67],[39,82,60,79],[30,84,62,83],[26,85,61,85]],
  ];
  const gauntletFrames = new Map();
  function heroGridFrame(sheet, animation, time, index) {
    const f = ASSETS.frame(sheet, animation, time, { index });
    const legend = G.inv.find(item => item.uid === G.eq.weapon)?.legend;
    const color = DATA.legend[legend]?.col;
    if (!color) return f;
    const key = `${sheet}/${legend}/${f.sx}/${f.sy}`;
    if (!gauntletFrames.has(key)) {
      const canvas = document.createElement('canvas');
      canvas.width = f.sw; canvas.height = f.sh;
      const paint = canvas.getContext('2d');
      paint.drawImage(f.img, f.sx, f.sy, f.sw, f.sh, 0, 0, f.sw, f.sh);
      paint.globalCompositeOperation = 'source-atop';
      paint.fillStyle = color;
      paint.globalAlpha = .72;
      const hands = heroHands[f.sy / f.sh][f.sx / f.sw];
      for (let i = 0; i < hands.length; i += 2) {
        paint.beginPath();
        paint.ellipse(hands[i], hands[i + 1], 4, 3, 0, 0, 2 * Math.PI);
        paint.fill();
      }
      gauntletFrames.set(key, { ...f, img: canvas, sx: 0, sy: 0 });
    }
    return gauntletFrames.get(key);
  }
  function heroFrame(preview = false) {
    if (isArca()) {
      const dir = preview || H.dir === 'd' ? 'd' : H.dir === 'u' ? 'u' : 's';
      const frame = (name, time, column) => ARCA_ART.frame(name, time, !preview && H.T, column);
      if (preview) return frame('idle_d', 0);
      if (H.dead) return frame('death', H.dead, Math.min(5, Math.floor(H.dead * 8)));
      if (H.st === 'atk') return frame('atk_' + dir, 0, H.hitDone ? H.t > .24 ? 3 : 2 : H.t > .055 ? 1 : 0);
      if (H.st === 'q' || H.st === 'e' || H.st === 'mine') return frame('skill', 0, Math.min(4, Math.floor(H.t * 12)));
      if (H.st === 'dash' || H.st === 'blink') return frame('dash', 0, Math.min(2, Math.floor(H.t * 18)));
      if (H.hurt > 0) return frame('hurt', 0, H.hurt > .15 ? 0 : 1);
      return frame((H.st === 'walk' ? 'walk_' : 'idle_') + dir, H.t2);
    }
    if (isIron()) {
      const dir = preview || H.dir === 'd' ? 'd' : H.dir === 'u' ? 'u' : 's';
      const frame = (name, time, column) => IRON_ART.frame(name, time, !preview && H.T, ironWeaponColor(), column);
      if (preview) return frame('idle_d', 0);
      if (H.dead) return frame('death', H.dead, Math.min(5, Math.floor(H.dead * 8)));
      if (H.st === 'atk') {
        const hit = IRON_SLASH_HIT[Number(H.combo === 3)];
        // Front extends the blade on column 3; rear/side extend on column 2.
        let column = H.t < hit / 2 ? 0 : 1;
        if (dir === 'd' && H.t >= hit * .78) column = 2;
        if (H.hitDone) column = dir === 'd' || H.t >= hit + .12 ? 3 : 2;
        return frame('atk_' + dir, 0, column);
      }
      if (H.st === 'q') {
        const released = H.hitDone;
        if (dir !== 's') {
          const column = released ? (dir === 'd' || H.t >= .32 ? 3 : 2) : H.t < .10 ? 0 : 1;
          return frame('atk_' + dir, 0, column);
        }
        // Skill column 3 contains an embedded slash cut through the silhouette.
        // Use a clean recovery pose while the existing world-space blade finishes.
        if (H.t >= .31) return frame('skill', 0, 4);
        return frame('skill', 0, released ? 2 : H.t < .1 ? 0 : 1);
      }
      if (H.st === 'dash') {
        const column = Math.min(2, Math.floor(H.t * 14));
        return dir === 's' ? frame('dash', 0, column) : frame('walk_' + dir, 0, column * 2);
      }
      if (H.hurt > 0) return frame('hurt', HERO_HURT_TIME - H.hurt, H.hurt > .15 ? 0 : 1);
      if (H.st === 'mine') return frame('skill', 0, H.t < .18 ? 0 : 1);
      if (H.st === 'e') return dir === 's' ? frame('skill', 0, 0) : frame('idle_' + dir, 0);
      return frame((H.st === 'walk' ? 'walk_' : 'idle_') + dir, H.t2);
    }
    const normal = ASSETS.get('hero').src === 'file';
    const awakened = !preview && H.T;
    const externalAwakened = awakened && ASSETS.get('hero_t').src === 'file';
    const core = LEG.eternal || LEG.thousand || LEG.cleave || LEG.moment;
    if (normal || externalAwakened) {
      const sheet = externalAwakened ? 'hero_t' : 'hero';
      const frame = (animation, time, index) => heroGridFrame(sheet, animation, time, index);
      if (preview) return frame('idle_d', 0);
      const dir = H.dir === 'u' ? 'u' : H.dir === 'd' ? 'd' : 's';
      if (H.dead) return frame('death', H.dead);
      if (H.hurt > 0) return frame('hurt', HERO_HURT_TIME - H.hurt);
      if (H.st === 'atk') {
        // Column 2 is the extended fist. Hold it from the existing hit through follow-through.
        const column = H.t < BASIC_HIT_TIME / 2 ? 0 : H.t < BASIC_HIT_TIME ? 1 : H.t < .18 ? 2 : 3;
        return frame('atk_' + dir, 0, column);
      }
      if (H.st === 'q' || H.st === 'e') {
        const duration = H.st === 'e' ? .35 : H.qVariant === 'flurry' ? .5 : H.qVariant === 'moment' ? .45 : .42;
        let progress = H.t / duration * 5;
        if (H.st === 'q' && H.qVariant === 'collapse') {
          progress = H.t < COLLAPSE_HIT_TIME
            ? H.t / COLLAPSE_HIT_TIME * 3
            : 3 + (H.t - COLLAPSE_HIT_TIME) / (duration - COLLAPSE_HIT_TIME) * 2;
        }
        return frame('skill', 0, Math.floor(progress));
      }
      if (H.st === 'mine') return frame('skill', 0, Math.floor(H.t / .5 * 5));
      if (H.st === 'dash') return frame('dash', 0, Math.floor(H.t / (H.skillDash ? .2 : .16) * 3));
      if (H.st === 'walk') return frame('walk_' + dir, H.t2);
      return frame('idle_' + dir, H.t2);
    }
    const suf = (awakened ? 't' : 'n') + (core ? 'L' : '');
    const P = { px: 40, py: 76 };
    if (preview) return ASSETS.frame('hero', null, 0, { atlasName: 'idle_d_' + suf, index: 0, ...P });
    const side = H.dir === 'l' || H.dir === 'r';
    if ((H.st === 'atk' || H.st === 'q' || H.st === 'dash' || H.st === 'mine') && side) {
      const t = H.st === 'q' ? H.t - .06 : H.st === 'mine' ? (H.t % .25) : H.t;
      return ASSETS.frame('hero', null, 0, { atlasName: 'punch_' + suf, index: H.st === 'dash' ? 1 : (t < .06 ? 0 : t < .18 ? 1 : 2), ...P });
    }
    const dv = H.dir === 'u' ? 'u' : 'd';
    if (H.st === 'atk' || H.st === 'q' || H.st === 'dash' || H.st === 'e' || H.st === 'mine') return ASSETS.frame('hero', null, 0, { atlasName: `idle_${dv}_${suf}`, index: 1, ...P });
    if (H.st === 'walk') return ASSETS.frame('hero', null, H.t2, { atlasName: `walk_${dv}_${suf}`, fps: H.T ? 9 : 7, ...P });
    return ASSETS.frame('hero', null, H.t2, { atlasName: `idle_${dv}_${suf}`, fps: 2.2, ...P });
  }
  function monFrame(m) {
    if (m.boss && bossExt()) {
      // 시트 선택: 변신 동작(enrage 행)은 일반 시트에서 재생 → 광폭 중에는 광폭 시트 → 위압으로 해제되면 즉시 일반 시트
      const a = m.dead ? 'death' : (m.anim || 'idle');
      const t = m.dead ? m.dead : tGame - (m.animT0 || 0);
      const enr = ASSETS.get('boss.fenri_enrage').src === 'file';
      const sheet = m.rage && enr && !(a === 'enrage' && t < .5) ? 'boss.fenri_enrage' : 'boss.fenri';
      return { f: ASSETS.frame(sheet, a, t), ext: true, sheet };
    }
    const ext = ASSETS.get('wolf').src === 'file';
    if (ext) { const a = m.dead ? 'death' : m.hitT > 0 || m.stun > .2 ? 'hurt' : m.tele > 0 ? 'bite' : m.st; return { f: ASSETS.frame('wolf', a, m.t), ext: true }; }
    const anim = m.hitT > 0 || m.stun > .2 ? 'wolf_hurt' : (m.st === 'run' || m.anim === 'run' || m.anim === 'charge' ? 'wolf_run' : 'wolf_idle');
    return { f: ASSETS.frame('hero', null, m.t, { atlasName: anim, fps: m.anim === 'charge' ? 16 : 8, px: 24, py: 31 }) };
  }
  function render() {
    const M = R.map; if (!M || !IMG.ground) return;
    const density = M.room ? 2 : 1;
    const zoom = M.room ? 1.15 : 1;
    ctx.setTransform(density, 0, 0, density, 0, 0);
    ctx.fillStyle = '#050507'; ctx.fillRect(0, 0, LW, LH);
    cam.zoom = zoom;
    cam.x = clamp(H.x - LW / (2 * zoom), 0, Math.max(0, M.w - LW / zoom));
    cam.y = M.room ? M.h / 2 - 234 / zoom : clamp(H.y - LH * .56, -110, Math.max(0, M.h - LH) + 60);
    if (R.boss && (!R.boss.dead || R.boss.dead < 2.4)) cam.y = Math.max(-150, Math.min(cam.y, R.boss.y - 232, H.y - 150));
    let sx = 0, sy = 0; if (shake > 0) { sx = Math.round(rnd(-shake, shake)); sy = Math.round(rnd(-shake, shake) * .7); }
    const ox = Math.round(-cam.x * zoom + sx), oy = Math.round(-cam.y * zoom + sy);
    const worldScale = density * zoom;
    const projectWorld = () => ctx.setTransform(worldScale, 0, 0, worldScale, density * ox, density * oy);
    projectWorld();
    if (M.room) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(IMG.ground, 0, 0, M.w, M.h);
      ctx.imageSmoothingEnabled = false;
      INTERIORS.drawEffects(ctx, M.effects, tGame, st().lowFx);
    } else ctx.drawImage(IMG.ground, 0, 0);
    // decals
    for (const d of R.decals) { const a = Math.min(1, (d.life - d.t) / .6);
      if (d.crater) { pell(d.x, d.y, d.r, d.r * .45, '#0a0606', .55 * a); ring(d.x, d.y - 1, d.r, d.T ? '#5a1a10' : '#4a3a2a', 1, .45); if (d.T && d.t < 1) { ctx.globalAlpha = a * (1 - d.t); ring(d.x, d.y, d.r * .6, '#ff5a2a', 1, .45, 2); ctx.globalAlpha = 1; } continue; }
      const grow = Math.min(d.pts.length, (d.t / .12 * d.pts.length) | 0); ctx.globalAlpha = a;
      for (let i = 0; i < grow; i++) { const p = d.pts[i]; ctx.fillStyle = d.c1; ctx.fillRect(p[0], p[1], 2, 1); if (d.t < .9) { ctx.globalAlpha = a * Math.max(0, 1 - d.t / .9); ctx.fillStyle = d.c2; ctx.fillRect(p[0], p[1], 1, 1); ctx.globalAlpha = a; } }
      ctx.globalAlpha = 1; }
    // telegraphs (danger zones)
    for (const tl of R.teles) {
      const k = Math.min(1, tl.t / tl.dur), a = tl.fired ? .6 : .22 + .25 * k;
      if (tl.shape === 'circle') { pell(tl.x, tl.y, tl.r, tl.r * .62, '#a01010', a); pell(tl.x, tl.y, tl.r * k, tl.r * .62 * k, '#ff3a2a', .25); ring(tl.x, tl.y, tl.r, '#ff5a3a', 1, .62); }
      else if (tl.shape === 'rect') {
        ctx.save(); ctx.translate(tl.x, tl.y); ctx.scale(1, .8); ctx.rotate(tl.ang);
        ctx.globalAlpha = a; ctx.fillStyle = '#a01010'; ctx.fillRect(0, -tl.w / 2, tl.len, tl.w);
        ctx.globalAlpha = .3; ctx.fillStyle = '#ff3a2a'; ctx.fillRect(0, -tl.w / 2, tl.len * k, tl.w);
        ctx.globalAlpha = 1; ctx.fillStyle = '#ff5a3a'; ctx.fillRect(0, -tl.w / 2, tl.len, 1); ctx.fillRect(0, tl.w / 2 - 1, tl.len, 1); ctx.restore();
      }
    }
    for (const m of R.mons) if (m.tele > 0 && !m.dead) { const k = 1 - m.tele / .45; pell(m.x + m.face * 10 * m.scale, m.y, 14 * m.scale, 6 * m.scale, '#7a0c10', .25 + k * .35); ring(m.x + m.face * 10 * m.scale, m.y, 13 * m.scale * k + 1, '#ff5a3a', 1, .45); }
    // gate
    if (R.gateClosed && R.bossDef) { const g = R.bossDef.gate; for (let x = g[0]; x < g[0] + g[2]; x += 3) { const h = 10 + Math.sin(tGame * 8 + x) * 2; ctx.fillStyle = '#5a0a10'; ctx.fillRect(x, g[1] - h, 1, h); ctx.fillStyle = '#ff5a3a'; ctx.fillRect(x, g[1] - h, 1, 1); } }
    // y-sorted world
    const ents = [];
    for (const m of R.mons) ents.push({ y: m.y, m });
    ents.push({ y: H.y, h: 1 });
    if (M.npc) ents.push({ y: M.npc.y, npc: M.npc });
    for (const p of M.props) {
      const building = p[7];
      const exterior = building ? ASSETS.get('bld.' + building).img : null;
      const height = exterior?.height ?? p[3];
      const top = exterior ? p[6] - height : p[5];
      if (top < cam.y + LH + 20 && top + height > cam.y - 20) ents.push({ y: p[6], p, exterior, top });
    }
    for (const n of M.nodes) ents.push({ y: n.y + 14, n });
    for (const d of R.drops) ents.push({ y: d.y + 6, d });
    ents.sort((a, b) => a.y - b.y);
    for (const m of R.mons) if (!m.dead || m.dead < (m.bw ? 1.6 : .5)) { if (m.bw && bossExt()) pell(m.x - m.face * 4, m.y, m.bw + 8, 7, '#000', .42); else pell(m.x, m.y, 11 * m.scale, 3 * m.scale, '#000', .4); }
    const heroScale = M.room ? .58 : 1;
    pell(H.x, H.y, 17 * heroScale, 4 * heroScale, '#000', .45);
    if (H.T) pell(H.x, H.y, 22 * heroScale, 6 * heroScale, isArca() ? '#8762cc' : isIron() ? '#987448' : '#5a0a0a', .35 + Math.sin(tGame * 14) * .08);
    if (isArca()) ARCA_ART.draw(ctx, arca.effects, arcaTargeting, H, tGame, st().lowFx);
    if (H.guard > 0) ring(H.x, H.y, 19 * heroScale, H.parry > 0 ? '#ffe6a0' : '#8ab5b8', 1, .5, 2);
    for (const g of R.ghosts) drawFrame(g.fr, g.x, g.y, g.flip, heroScale, heroScale, .45 * (1 - g.t / .22), tinted(g.fr.img, g.awakened ? (isIron() ? 'ghostGold' : 'ghostT') : 'ghostN'));
    for (const e of ents) {
      if (e.p) {
        const [sx, sy, width, height, x] = e.p;
        if (e.exterior) {
          // Align the centered exterior doorway and base with the original prop.
          ctx.drawImage(e.exterior, x + (width - e.exterior.width) / 2, e.top);
        } else {
          ctx.drawImage(IMG.props, sx, sy, width, height, x, e.top, width, height);
        }
        continue;
      }
      if (e.n) { drawNode(e.n); continue; }
      if (e.d) { drawDrop(e.d); continue; }
      if (e.h) { drawHero(); continue; }
      if (e.npc) { INTERIORS.drawNpc(ctx, e.npc, QUEST.npcMark(e.npc.id)); continue; }
      drawMon(e.m);
    }
    // waves
    for (const w of R.waves) {
      if (w.blade) drawIronArc(w.x, w.y - 8, Math.atan2(w.vy, w.vx), 8, w.w * .73, w.col, 1 - w.t / w.life, w.holy);
      else {
        const k = w.t / w.life;
        ctx.globalAlpha = 1 - k;
        ring(w.x, w.y, w.w * (.6 + k * .4), w.col, 2, .5);
        ring(w.x, w.y, w.w * .5, w.palm ? '#ffffff' : '#8a7a66', 1, .5);
        ctx.globalAlpha = 1;
        for (let i = 0; i < 3; i++) R.parts.push({ x: w.x + rnd(-w.w, w.w) * .5, y: w.y + rnd(-3, 3), vx: 0, vy: -20, g: 0, life: .2, t: 0, col: [w.col], sz: 1 });
      }
    }
    drawFx();
    for (const p of R.parts) { const c = p.col[Math.min(p.col.length - 1, (p.t / p.life * p.col.length) | 0)]; ctx.fillStyle = c; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.sz, p.sz); }
    // lights
    ctx.globalCompositeOperation = 'lighter';
    for (const l of M.lights) { if (Math.abs(l.x - H.x) > 220 || Math.abs(l.y - H.y) > 330) continue; const f = 1 + Math.sin(tGame * 9 + l.x) * .04 + Math.sin(tGame * 23 + l.y) * .03; const r = l.r * f; ctx.globalAlpha = l.col[0] < .9 ? .14 : .22; ctx.drawImage(LS, l.x - r, l.y - r * .87, r * 2, r * 2 * .87); }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    if (dark > 0) {
      ctx.setTransform(density, 0, 0, density, 0, 0); ctx.fillStyle = `rgba(4,2,4,${dark * .75})`; ctx.fillRect(0, 0, LW, LH); projectWorld();
      drawHero(); for (const o of R.fx) if (o.k === 'ring' && o.t >= 0) { const k = o.t / o.life, r = o.r0 + (o.r1 - o.r0) * (1 - Math.pow(1 - k, 2.2)); ring(o.x, o.y, r, o.col[Math.min(2, (k * 3) | 0)], 2); }
      if (R.boss && !R.boss.dead) drawMon(R.boss);
    }
    for (const o of R.fx) if (o.k === 'runeflash') { const k = o.t / o.life; const f = heroFrame(); if (f) drawFrame(f, H.x, H.y, H.dir === 'l', heroScale, heroScale, (1 - k) * .6, tinted(f.img, 'white')); }
    // numbers
    for (const n of R.nums) { const k = n.t / (n.tier >= 2 ? 1.1 : .8); let y = n.y - n.t * (n.tier >= 2 ? 18 : 28), x = n.x + n.vx * n.t;
      let s = [2, 2, 3, 3][Math.max(0, n.tier)] || 2, col = ['#efe7d2', '#ffe0a0', '#ffd27a', '#ffb060'][Math.max(0, n.tier)];
      if (n.tier === -1) { s = 2; col = '#ff5a4a'; } if (n.tier === -2) { s = 2; col = '#9ae08a'; }
      if (!V2() && n.tier >= 0) { s = 1; col = '#d8d0bc'; }
      if (n.crit) { if (n.t < .08) s += 1; if (n.t < .25) { ctx.fillStyle = H.T ? '#a01a10' : '#8a5a20'; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + n.t * 4; for (let j = 6; j < 12; j++) ctx.fillRect(Math.round(x + Math.cos(a) * j * 1.6), Math.round(y + 7 + Math.sin(a) * j), 1, 1); } } }
      ctx.globalAlpha = k > .75 ? (1 - k) / .25 : 1; pnum(n.v, x, Math.round(y), s, col, n.crit && H.T ? '#3a0404' : '#07060a'); ctx.globalAlpha = 1; }
    // fade
    if (fade > 0) { ctx.setTransform(density, 0, 0, density, 0, 0); ctx.fillStyle = `rgba(0,0,0,${fade})`; ctx.fillRect(0, 0, LW, LH); }
    for (const l of R.labels) UI.placeLabel(l, cam);
    UI.placeHeroTitle(H.x, H.y - 75 * heroScale, cam, H.dead);
  }
  function drawHero() {
    const f = heroFrame(); if (!f) return;
    const side = H.dir === 'l' || H.dir === 'r';
    const flip = H.dir === 'l';
    const scale = R.map.room ? .58 : 1;
    const offsetY = !f.external && !side && (H.st === 'atk' || H.st === 'q') ? (H.dir === 'u' ? -3 : 3) : 0;
    if (H.dead && !f.external) {
      const k = Math.min(1, H.dead / .6);
      drawFrame(f, H.x, H.y, false, 1, 1 - .5 * k, 1 - k * .5, tinted(f.img, '#704040'));
      return;
    }
    if (isIron() && H.T && !H.dead && !st().lowFx) {
      const y = H.y - 29 * scale;
      const r = 52 * scale;
      const halo = ctx.createRadialGradient(H.x, y, 5 * scale, H.x, y, r);
      halo.addColorStop(0, `rgba(246,194,78,${.20 + Math.sin(tGame * 7) * .045})`);
      halo.addColorStop(1, 'rgba(246,194,78,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(H.x - r, y - r, r * 2, r * 2);
    }
    const flash = H.hurt > 0 && ((tGame * 30) | 0) % 2;
    drawFrame(f, H.x, H.y + offsetY, flip, scale, scale, 1, flash ? tinted(f.img, 'white') : undefined);
    if (H.st === 'mine' && H.mineNode) { if (((H.t * 8) | 0) % 2 === 0) sparks(H.mineNode.x + 11, H.mineNode.y + 6, H.face, 0, 1, false); }
  }
  function drawMon(m) {
    const { f, ext } = monFrame(m); if (!f) return;
    const big = m.boss && ext;              // 전용 보스 시트는 1:1로 그림 (임시 늑대만 2.1배 확대)
    let sxx = big ? 1 : m.scale, syy = big ? 1 : m.scale, ox = 0;
    if (m.press > 0) { const k = Math.min(1, m.press / .8); syy *= 1 - .4 * k; sxx *= 1 + .22 * k; }
    if (m.flash > 0 && V2()) { sxx *= 1.08; syy *= .92; }
    if (m.fear > 0 && V2()) ox = ((tGame * 40) | 0) % 2 ? 1 : -1;
    if (m.tele > 0) ox += m.face * -2;
    if (m.boss && m.anim === 'roar' && !big) { syy *= 1 + Math.sin(tGame * 30) * .02; }
    if (big && m.flash > 0 && V2()) { sxx = 1.03; syy = .97; }
    const a = m.dead ? (big ? (m.dead < 1.1 ? 1 : Math.max(0, 1 - (m.dead - 1.1) / .8)) : Math.max(0, 1 - m.dead / .9)) : 1;
    if (m.dead && V2() && !ext) { syy *= .8; sxx *= 1.15; }
    const wy = m.y - (m.dead && V2() && !big ? Math.sin(Math.min(1, m.dead * 3) * 3.14) * 10 : 0);
    const flip = ext ? m.face < 0 : m.face < 0;
    const tint = !ext && m.D.tint ? tinted(f.img, m.D.tint) : null;
    drawFrame(f, m.x + ox, wy, flip, sxx, syy, a, tint || undefined);
    if (m.flash > 0) drawFrame(f, m.x + ox, wy, flip, sxx, syy, .5 * a, tinted(f.img, 'white'));
    if (m.boss && !ext && !m.dead) {   // temp boss: red eyes + mane embers to read as "king"
      for (let i = 0; i < 6; i++) { const t = (tGame * 2 + i * .17) % 1; ctx.fillStyle = i % 2 ? '#3a0a10' : '#8a1a1a'; ctx.fillRect(Math.round(m.x - 14 + i * 5 - m.face * 6), Math.round(m.y - 52 - t * 10), 2, 2); }
    }
    if (m.rage && !m.dead && !big) for (let i = 0; i < 5; i++) { const t = (tGame * 3 + i * .2) % 1; ctx.fillStyle = i % 2 ? '#ff5a2a' : '#a01a10'; ctx.fillRect(Math.round(m.x - 8 * m.scale + i * 4 * m.scale), Math.round(m.y - 22 * m.scale - t * 12), 1, 2); }
    if (m.press > 0 && V2() && !m.dead) for (let i = 0; i < 4; i++) { const t = ((tGame * 5 + i * .27) % 1); ctx.fillStyle = i % 2 ? '#2a1a30' : '#5a4a66'; ctx.fillRect(Math.round(m.x - 9 + i * 6), Math.round(m.y - 46 * m.scale + t * 18), 1, 5); }
    if (m.fear > 0 && V2() && !m.dead) { ctx.fillStyle = '#07060a'; ctx.fillRect(m.x - 2, m.y - 40 * m.scale, 4, 9); ctx.fillStyle = '#ffd27a'; ctx.fillRect(m.x - 1, m.y - 40 * m.scale + 1, 2, 5); ctx.fillRect(m.x - 1, m.y - 40 * m.scale + 7, 2, 1); }
    if (!m.dead && !m.boss && (m.hp < m.max || m.aggro)) { const w = 20 * Math.min(1.4, m.scale); ctx.fillStyle = '#07060a'; ctx.fillRect(m.x - w / 2, m.y - 30 * m.scale, w, 3); ctx.fillStyle = m.rage ? '#e0562a' : m.elite ? '#c9a253' : '#a02a24'; ctx.fillRect(m.x - w / 2 + 1, m.y - 30 * m.scale + 1, Math.max(0, (w - 2) * m.hp / m.max), 1); }
  }
  function drawNode(n) {
    if (n.type === 'chest') { const o = G.chests[n.id]; const im = ASSETS.get(o ? 'prop.chest_open' : 'prop.chest').img; if (im) ctx.drawImage(im, n.x, n.y); if (!o && ((tGame * 2) | 0) % 2 === 0) { ctx.fillStyle = '#fff0c0'; ctx.fillRect(n.x + 9 + Math.round(Math.sin(tGame * 3) * 6), n.y - 2, 1, 1); } }
    else if (n.type === 'ore') { const ready = !(G.nodes[n.id] > Date.now()); const im = ASSETS.get('prop.ore').img; if (!im) return; ctx.globalAlpha = ready ? 1 : .35; ctx.drawImage(im, n.x, n.y); ctx.globalAlpha = 1; if (ready && ((tGame * 3 + n.x) | 0) % 3 === 0) { ctx.fillStyle = '#e0fff8'; ctx.fillRect(n.x + 6 + ((tGame * 7) | 0) % 10, n.y + 2, 1, 1); } }
  }
  const dropIconCache = {};
  function dropIcon(key, size = 16) {
    if (dropIconCache[key]) return dropIconCache[key];
    const o = ASSETS.get(key); if (!o.img) return null;
    const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d');
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    const r = o.rect || [0, 0, o.img.width, o.img.height];
    x.drawImage(o.img, r[0], r[1], r[2], r[3], 0, 0, size, size);
    return (dropIconCache[key] = c);
  }
  const dropKey = d => d.kind === 'item' ? (d.val.legend ? 'icon.legend.' + d.val.legend : 'icon.equip.' + DATA.bases[d.val.base].icon) : 'icon.mat.' + d.val.k;
  function drawDrop(d) {
    const bob = Math.sin(tGame * 6 + d.x) * 1.5;
    if (d.kind !== 'gold') {
      const ic = dropIcon(dropKey(d));
      if (ic) {
        const col = d.kind === 'item' ? DATA.rarity[d.val.rar].col : '#e6dfcc';
        const by = Math.round(d.y - 10 + bob);
        pell(d.x, d.y + 3, 6, 2, '#000', .45);
        if (d.kind === 'item' && d.val.rar >= 2) { ctx.globalAlpha = .35 + .15 * Math.sin(tGame * 5); pell(d.x, by + 8, 10, 9, col, .35); ctx.globalAlpha = 1; }
        ctx.drawImage(ic, Math.round(d.x - 8), by);
        if (d.kind === 'item' && d.val.rar >= 3) { for (let i = 0; i < 4; i++) { const t = (tGame * 2 + i * .25) % 1; ctx.fillStyle = col; ctx.fillRect(Math.round(d.x - 6 + i * 4), Math.round(by - 2 - t * 16), 1, 3); } }
        return;
      }
    }
    if (d.kind === 'gold') { ctx.fillStyle = '#07060a'; ctx.fillRect(d.x - 2, d.y - 2 + bob, 5, 5); ctx.fillStyle = '#e8c060'; ctx.fillRect(d.x - 1, d.y - 1 + bob, 3, 3); ctx.fillStyle = '#fff0c0'; ctx.fillRect(d.x - 1, d.y - 1 + bob, 1, 1); return; }
    const col = d.kind === 'item' ? DATA.rarity[d.val.rar].col : DATA.mats[d.val.k].col;
    ctx.fillStyle = '#07060a'; ctx.fillRect(d.x - 3, d.y - 3 + bob, 7, 7); ctx.fillStyle = col; ctx.fillRect(d.x - 2, d.y - 2 + bob, 5, 5);
    if (d.kind === 'item' && d.val.rar >= 3) { for (let i = 0; i < 4; i++) { const t = (tGame * 2 + i * .25) % 1; ctx.fillStyle = col; ctx.fillRect(d.x - 3 + i * 2, d.y - 4 - t * 16, 1, 3); } }
  }
  function drawIronArc(x, y, angle, reach, width, color, alpha, holy) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(0, 0, reach, width, 0, -Math.PI * .40, Math.PI * .40);
    if (!st().lowFx) {
      ctx.globalAlpha = alpha * (holy ? .48 : .30);
      ctx.lineWidth = holy ? 9 : 6;
      ctx.strokeStyle = holy ? '#f6bd52' : color;
      ctx.stroke();
    }
    ctx.globalAlpha = alpha * .88;
    ctx.lineWidth = 3;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.globalAlpha = alpha * .53;
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#fff6d6';
    ctx.stroke();
    ctx.restore();
  }
  function drawFx() {
    for (const o of R.fx) { if (o.t < 0) continue; const k = o.t / o.life;
      if (o.k === 'ring') { const r = o.r0 + (o.r1 - o.r0) * (1 - Math.pow(1 - k, 2.2)); ring(o.x, o.y, r, o.col[Math.min(2, (k * 3) | 0)], k < .4 ? 2 : 1); ring(o.x, o.y, r * .82, o.col[2], 1, .62, 3); }
      else if (o.k === 'ironSlash') drawIronArc(o.x, o.y, o.angle, o.reach * (.78 + k * .22), o.width,
        o.col, 1 - k, o.holy);
      else if (o.k === 'burst') { const r = o.r * (1 - k * .4); ctx.fillStyle = o.T ? '#ffd27a' : '#ffffff'; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + .2, L = i % 2 ? r : r * .5; for (let j = 1; j < L; j++) ctx.fillRect(Math.round(o.x + Math.cos(a) * j), Math.round(o.y + Math.sin(a) * j), 1, 1); } ctx.fillRect(o.x - 1, o.y - 1, 3, 3); }
      else if (o.k === 'fist') { const r = 4 + k * 9; ring(o.x, o.y, r, o.T ? '#ffb060' : '#efe7d2', k < .4 ? 2 : 1, o.dir === 'u' || o.dir === 'd' ? .55 : 1); ctx.fillStyle = o.T ? '#ff7a2a' : '#d8d0bc'; for (let i = 0; i < 4; i++) ctx.fillRect(o.x - 6 + i * 4, o.y + (o.dir === 'u' ? 6 : -6) + k * (o.dir === 'u' ? 10 : -10), 1, 3); }
      else if (o.k === 'slash') { ctx.fillStyle = '#ffd27a'; for (let j = -10; j < 10; j++) ctx.fillRect(Math.round(o.x + j), Math.round(o.y + j * (o.i % 2 ? .6 : -.6)), 2, 1); ctx.globalAlpha = 1 - k; ring(o.x, o.y, 6 + k * 10, '#ff5a2a', 1, .8); ctx.globalAlpha = 1; }
      else if (o.k === 'bite') { ctx.fillStyle = '#efe7d2'; for (let i = 0; i < 5; i++) { ctx.fillRect(o.x - 8 + i * 4, o.y - 6 + k * 4, 1, 4); ctx.fillRect(o.x - 8 + i * 4, o.y + 6 - k * 4, 1, -4); } }
      else if (o.k === 'col') {
        if (!V2()) { if (k < .5) ring(o.x, o.y, 4 + k * 10, '#8a8470', 1, .45); continue; }
        const Hh = (o.T ? 24 : 19) * (1 + o.i * .1) * (k < .2 ? k / .2 : Math.max(0, 1 - (k - .2) / .8 * 1.15));
        pell(o.x, o.y + 1, 7 + k * 7, 3 + k * 2.5, o.T ? '#2a0606' : '#0a0806', .75 * (1 - k * .6));
        for (const [dx, hm, w] of [[-6, .55, 3], [-2, .85, 4], [3, 1, 4], [7, .6, 3], [0, .4, 2]]) { const hh = Math.round(Hh * hm); if (hh < 1) continue; const bx = Math.round(o.x + dx * o.f), by = Math.round(o.y + 2);
          ctx.fillStyle = '#07060a'; for (let yy = -1; yy <= hh; yy++) { const ww = Math.max(1, Math.round(w * (1 - yy / (hh + 1)))) + 1; ctx.fillRect(bx - ww, by - yy, ww * 2, 1); }
          for (let yy = 0; yy < hh; yy++) { const ww = Math.max(1, Math.round(w * (1 - yy / (hh + 1)))); ctx.fillStyle = o.T ? (yy > hh * .7 ? '#a04030' : '#5a2a24') : (yy > hh * .7 ? '#9a9aa6' : '#5e5e6a'); ctx.fillRect(bx - ww, by - yy, ww, 1); ctx.fillStyle = o.T ? '#3a1410' : '#3a3a46'; ctx.fillRect(bx, by - yy, ww, 1); }
          ctx.fillStyle = o.T ? '#ffb060' : '#d8d8e0'; ctx.fillRect(bx - 1, by - hh + 1, 1, 1); }
        if (k < .45) { ctx.globalAlpha = 1 - k / .45; ring(o.x, o.y + 2, 5 + k * 22, o.T ? '#ffb060' : '#e6dfcc', k < .15 ? 2 : 1, .42); ctx.globalAlpha = 1; }
      }
      else if (o.k === 'press') { const r = 8 + k * 80; ring(o.x, o.y, r, '#07060a', 2, .62); ring(o.x, o.y, r - 3, '#5a0a10', 1, .62, 2); pell(o.x, o.y, r, r * .62, '#000', .22 * (1 - k)); }
      else if (o.k === 'shatter') { for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, dd = 4 + k * 18; ctx.fillStyle = i % 2 ? '#ff7a2a' : '#e0e0e8'; ctx.fillRect(Math.round(o.x + Math.cos(a) * dd), Math.round(o.y + Math.sin(a) * dd), 2, 1); } }
      else if (o.k === 'steam') { for (let i = 0; i < 12; i++) { const a = i * .9; ctx.globalAlpha = 1 - k; ctx.fillStyle = '#6a6e78'; ctx.fillRect(Math.round(o.x + Math.cos(a) * (6 + k * 14)), Math.round(o.y - 30 - k * 20 + Math.sin(a) * 8), 2, 2); } ctx.globalAlpha = 1; }
    }
  }
  function stepFx(dt) {
    for (const o of R.fx) { o.t += dt;
      if (o.k === 'col' && o.t >= 0 && !o.done) { o.done = true; if (V2()) { R.decals.push({ crater: 1, x: o.x, y: o.y, r: o.T ? 8 : 6, t: 0, life: 2.2, T: o.T, pts: [] }); R.decals.push({ pts: walk(o.x, o.y, rnd(0, 6.28), 16), t: 0, life: 2, c1: o.T ? '#1a0606' : '#0e0a08', c2: o.T ? '#ff6a2a' : '#a08a6a' }); debris(o.x, o.y, o.T ? 7 : 5, o.T); dust(o.x, o.y, 2); } }
      if (o.k === 'qhit') { for (let i = 0; i < o.n; i++) { if (o.t < i * .035) continue; const cx = o.x + o.sx * i * o.step, cy = o.y + o.sy * i * o.step;
        for (const m of R.mons) { if (m.dead || o.once.has(m)) continue; if (m.bw ? (Math.max(0, Math.abs(m.x - cx) - m.bw) < 12 && Math.max(0, Math.abs(m.y - cy) - m.bd) < o.w) : (Math.abs(m.x - cx) < 12 + 6 * (m.scale - 1) && Math.abs(m.y - cy) < o.w + 6 * (m.scale - 1))) { o.once.add(m); damage(m, DATA.skills.Q.mult * DATA.skillGrow('Q', G.lv), 3, 260, o.sx || (m.x - cx) / 30, o.sy || (m.y - cy) / 30, true); } } } }
    }
    R.fx = R.fx.filter(o => o.t < o.life);
    for (const p of R.parts) { p.t += dt; p.vy += p.g * dt; if (p.drag) { p.vx *= p.drag; p.vy *= p.drag; } p.x += p.vx * dt; p.y += p.vy * dt; if (p.floor && p.y > p.floor) { p.y = p.floor; p.vy *= -.3; p.vx *= .5; } }
    R.parts = R.parts.filter(p => p.t < p.life); if (R.parts.length > 600) R.parts.splice(0, R.parts.length - 600);
    for (const n of R.nums) n.t += dt; R.nums = R.nums.filter(n => n.t < (n.tier >= 2 ? 1.1 : .8));
    for (const d of R.decals) d.t += dt; R.decals = R.decals.filter(d => d.t < d.life);
    for (const g of R.ghosts) g.t += dt; R.ghosts = R.ghosts.filter(g => g.t < .22);
    for (const l of R.labels) l.t += dt; R.labels = R.labels.filter(l => { if (l.t > (l.life || .75)) { l.e.remove(); return false; } return true; });
    shake *= Math.pow(.0005, dt); if (shake < .3) shake = 0;
    dark = Math.max(0, dark - dt * 2.4); fade = Math.max(0, fade - dt * 3);
  }
  let LS; function buildLight() { LS = document.createElement('canvas'); LS.width = LS.height = 160; const x = LS.getContext('2d'); for (let i = 4; i >= 1; i--) { x.fillStyle = `rgba(255,${90 + i * 18},${30 + i * 8},${.05 * (5 - i)})`; x.beginPath(); x.ellipse(80, 80, 80 * i / 4, 80 * i / 4 * .87, 0, 0, 6.29); x.fill(); } }

  // ---------------- loop ----------------
  let acc = 0, last = 0, frozen = false;
  function frame(now) {
    const el = Math.min(.1, (now - last) / 1000); last = now; acc += el;
    while (acc >= DT) {
      acc -= DT; if (frozen || loadingMap || UI.paused()) { acc = 0; break; }
      if (hitstop > 0) { hitstop--; shake *= .96; continue; }
      let dt = DT; if (slowT > 0) { slowT -= DT; dt *= .3; }
      update(dt); stepFx(dt);
      if (fadeTo) { const e = fadeTo; fadeTo = null; travel(e.to, e.tx, e.ty); }
    }
    render(); UI.tick(el);
    requestAnimationFrame(frame);
  }
  function start(save) {
    G = save; job = JOBS.of(save); newHero(); cv = document.getElementById('g'); ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = false; buildLight();
    H.tg = G.tg ?? 0;
    return enterMap(G.map || 'town', G.x ?? 184, G.y ?? 300, { silent: false }).then(() => { last = performance.now(); requestAnimationFrame(frame); });
  }
  function snapshot() { G.x = Math.round(H.x); G.y = Math.round(H.y); G.tg = Math.round(H.tg); return G; }
  function inCombat() { return R.boss && !R.boss.dead || R.mons.some(m => m.aggro && !m.dead && Math.hypot(m.x - H.x, m.y - H.y) < 140); }

  return {
    start, press, toggleArcaAim, castArcaAim, cancelArcaAim, get arcaTargeting() { return arcaTargeting; }, syncRoomSound, useMat, respawn, snapshot, calcStats, liveStats, itemStats, makeItem, equipped, buildInfo, legendFlags, inCombat, nearInteract, gainExp, toggleR, enterMap,
    get G() { return G; }, get H() { return H; }, get R() { return R; }, get cam() { return cam; }, get STATS() { return STATS; },
    LW, LH, unlocked, awakenDrain, cdMul, heroFrame, freeze: v => frozen = v, step: n => { for (let i = 0; i < n; i++) { update(DT); stepFx(DT); } render(); },
    dev: { spawn: (k, lv) => { const m = mkMon(k, lv, H.x + 60, H.y); m.aggro = true; R.mons.push(m); }, boss: () => { if (G.map !== 'field') return UI.toast('펜리는 풀잎 들판 북쪽 사냥터에 있어요'); delete G.boss.fenri; H.x = 240; H.y = 190; }, tg: () => H.tg = 100 },
  };
})();
