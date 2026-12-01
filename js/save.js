'use strict';
/* 저장 — 자동/수동, JSON 내보내기/불러오기, 이전 버전 호환, 개발자 모드 분리 */
const SAVE = (() => {
  const KEY = 'pxrpg3.save', DEVKEY = 'pxrpg3.dev', OLD = 'pxrpg2', VERSION = 3;
  let dev = false, lastAuto = 0;
  const store = {
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
    del: k => { try { localStorage.removeItem(k); } catch (e) {} },
  };
  function fresh() {
    const g = {
      v: VERSION, created: Date.now(), ts: 0, lv: 1, exp: 0, gold: 30, hp: null, tg: 0, map: 'town', x: 184, y: 262,
      inv: [], mats: { potion: 3 }, eq: {}, presets: [{ name: '프리셋 1', eq: null }, { name: '프리셋 2', eq: null }, { name: '프리셋 3', eq: null }],
      uid: 0, quests: {}, track: null, chests: {}, nodes: {}, kills: {}, boss: {}, flags: {}, stats: { kills: 0, deaths: 0 }, playTime: 0,
      settings: { dmgNum: 1, shake: 1, fx: 2, uiScale: 1, ambient: 1, lowFx: 0 },
    };
    return g;
  }
  function migrate(g) {
    if (!g || typeof g !== 'object') return null;
    if (g.v === VERSION) { const f = fresh(); for (const k of Object.keys(f)) if (g[k] === undefined) g[k] = f[k]; for (const k of Object.keys(f.settings)) if (g.settings[k] === undefined) g.settings[k] = f.settings[k]; return g; }
    if (g.v === 2) {   // 이전 프로젝트(pxrpg2) → 골드·물약만 이어받음
      const f = fresh(); f.gold = Math.min(5000, (g.gold | 0) + 30); f.mats.potion = 3 + Math.min(20, ((g.inv && g.inv['작은 물약']) | 0)); f.flags.migratedFrom = 2; return f;
    }
    return null;
  }
  function load() {
    const raw = store.get(dev ? DEVKEY : KEY);
    if (raw) { try { const g = migrate(JSON.parse(raw)); if (g) return g; } catch (e) {} }
    if (!dev) { const old = store.get(OLD); if (old) { try { const g = migrate(JSON.parse(old)); if (g) return g; } catch (e) {} } }
    return null;
  }
  function write(reason) {
    const g = GAME.snapshot(); g.ts = Date.now(); g.v = VERSION; if (dev) g.dev = true;
    const ok = store.set(dev ? DEVKEY : KEY, JSON.stringify(g));
    return ok;
  }
  function auto(reason) { const now = Date.now(); if (reason === 'tick' && now - lastAuto < 30000) return; lastAuto = now; if (write(reason)) UI.saved && UI.saved(reason); }
  function exportJson() { const g = GAME.snapshot(); return JSON.stringify({ ...g, exportedAt: new Date().toISOString(), game: '픽셀 대륙 RPG' }, null, 1); }
  function importJson(text) {
    let g; try { g = JSON.parse(text); } catch (e) { return '올바른 JSON이 아니에요'; }
    const m = migrate(g); if (!m) return '알 수 없는 세이브 형식이에요';
    m.dev = dev ? true : undefined;
    store.set(dev ? DEVKEY : KEY, JSON.stringify(m)); return null;
  }
  function wipe() { store.del(dev ? DEVKEY : KEY); }
  function setDev(v) { dev = v; } const isDev = () => dev;
  return { fresh, load, write, auto, exportJson, importJson, wipe, setDev, isDev, KEY, DEVKEY, hasSave: () => !!store.get(KEY) || !!store.get(OLD), hasOld: () => !store.get(KEY) && !!store.get(OLD) };
})();
