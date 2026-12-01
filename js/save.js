'use strict';
/* 저장 — 자동/수동, JSON 내보내기/불러오기, 이전 버전 호환, 개발자 모드 분리 */
const SAVE = (() => {
  const KEY = 'pxrpg3.save', DEVKEY = 'pxrpg3.dev', OLD = 'pxrpg2', VERSION = 3;
  let dev = false, lastAuto = 0, selected = JOBS.defaultId;
  const store = {
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
    del: k => { try { localStorage.removeItem(k); } catch (e) {} },
  };
  function fresh(job = selected) {
    const g = {
      v: VERSION, job, created: Date.now(), ts: 0, lv: 1, exp: 0, gold: 30, hp: null, tg: 0, map: 'town', x: 184, y: 262,
      inv: [], mats: { potion: 3 }, eq: {}, presets: [{ name: '프리셋 1', eq: null }, { name: '프리셋 2', eq: null }, { name: '프리셋 3', eq: null }],
      uid: 0, coupon: null, quests: {}, track: null, chests: {}, nodes: {}, kills: {}, boss: {}, flags: {}, stats: { kills: 0, deaths: 0 }, playTime: 0,
      settings: { dmgNum: 1, shake: 1, fx: 2, uiScale: 1, ambient: 1, showTitle: 1, lowFx: 0 },
    };
    return g;
  }
  function migrate(g) {
    if (!g || typeof g !== 'object') return null;
    if (g.v === VERSION) { const job = g.job === undefined ? JOBS.defaultId : g.job; if (!JOBS.get(job)?.playable) return null; const f = fresh(job); for (const k of Object.keys(f)) if (g[k] === undefined) g[k] = f[k]; for (const k of Object.keys(f.settings)) if (g.settings[k] === undefined) g.settings[k] = f.settings[k]; return g; }
    if (g.v === 2) {   // 이전 프로젝트(pxrpg2) → 골드·물약만 이어받음
      const f = fresh(JOBS.defaultId); f.gold = Math.min(5000, (g.gold | 0) + 30); f.mats.potion = 3 + Math.min(20, ((g.inv && g.inv['작은 물약']) | 0)); f.flags.migratedFrom = 2; return f;
    }
    return null;
  }
  const slotKey = (job = selected) => (dev ? DEVKEY : KEY) + (job === JOBS.defaultId ? '' : '.' + job);
  function load(job = selected) {
    const g = migrate(readSlot(slotKey(job)));
    if (g?.job === job) return g;
    if (!dev && job === JOBS.defaultId) return migrate(readSlot(OLD));
    return null;
  }
  function select(job) {
    if (!JOBS.get(job)?.playable) return false;
    selected = job;
    return true;
  }
  function readSlot(key) {
    try { return JSON.parse(store.get(key)); } catch (e) { return null; }
  }
  function sameCoupon(stored, g) {
    return stored?.coupon?.redeemedAt === g.coupon?.redeemedAt && stored?.coupon?.box === g.coupon?.box;
  }
  function persist(key, g) {
    g.ts = Date.now(); g.v = VERSION; if (dev) g.dev = true;
    return store.set(key, JSON.stringify(g));
  }
  function write(reason) {
    const key = slotKey(), g = GAME.snapshot(), stored = readSlot(key);
    // A stale tab must not overwrite a newly redeemed coupon or opened box.
    if (g.job !== selected || (stored?.created === g.created && !sameCoupon(stored, g))) return false;
    return persist(key, g);
  }
  async function commitCoupon(update) {
    const key = slotKey(), live = GAME.G;
    const commit = () => {
      const g = GAME.snapshot(), stored = readSlot(key);
      if (live !== g || g.job !== selected || key !== slotKey() || (stored && (stored.created !== g.created || !sameCoupon(stored, g)))) {
        return '다른 화면에서 저장이 변경됐어요. 새로고침한 뒤 다시 시도해 주세요.';
      }
      const next = { ...g, inv: [...g.inv], mats: { ...g.mats } };
      const previousUid = g.uid;
      let error;
      try {
        error = update(next);
        next.uid = g.uid;
      } finally {
        g.uid = previousUid;
      }
      if (error) return error;
      if (!persist(key, next)) return '보상을 저장하지 못했어요. 저장 공간을 확인한 뒤 다시 시도해 주세요.';
      Object.assign(g, next);
      lastAuto = Date.now();
      UI.dirty();
      return null;
    };
    try {
      return navigator.locks ? await navigator.locks.request(key + '.coupon', commit) : commit();
    } catch (e) {
      return '쿠폰 보상을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
    }
  }
  function auto(reason) { const now = Date.now(); if (reason === 'tick' && now - lastAuto < 30000) return; lastAuto = now; if (write(reason)) UI.saved && UI.saved(reason); }
  function exportJson() { const g = GAME.snapshot(); return JSON.stringify({ ...g, exportedAt: new Date().toISOString(), game: '픽셀 대륙 RPG' }, null, 1); }
  function importJson(text) {
    let g; try { g = JSON.parse(text); } catch (e) { return '올바른 JSON이 아니에요'; }
    const m = migrate(g); if (!m) return '알 수 없는 세이브 형식이에요';
    if (m.job !== selected) return `이 저장은 ${JOBS.get(m.job).name} 슬롯에서 불러올 수 있어요.`;
    m.dev = dev ? true : undefined;
    return store.set(slotKey(), JSON.stringify(m)) ? null : '저장 공간에 파일을 기록하지 못했어요.';
  }
  function wipe() { store.del(slotKey()); }
  function setDev(v) { dev = v; } const isDev = () => dev;
  return { fresh, load, select, write, auto, commitCoupon, exportJson, importJson, wipe, setDev, isDev, KEY, DEVKEY, hasOld: () => !dev && !store.get(KEY) && !!store.get(OLD) };
})();
