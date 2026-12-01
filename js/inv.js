'use strict';
/* 장비·가방·제작 로직 (UI와 분리) */
function createInventory(api) {
  const G = () => api.game().G;
  const hasSpace = (g = G()) => g.inv.length < 60;
  const byUid = uid => G().inv.find(i => i.uid === uid);
  const slotOf = it => Object.keys(G().eq).find(s => G().eq[s] === it.uid) || null;
  function targetSlot(it) {
    if (it.slot !== 'ring') return it.slot;
    const eq = G().eq; if (!eq.ring1) return 'ring1'; if (!eq.ring2) return 'ring2'; return 'ring1';
  }
  function equip(it) {
    if (!api.jobs.canEquip(api.jobs.of(G()), it)) return null;
    const s = targetSlot(it); const prev = slotOf(it); if (prev) delete G().eq[prev];
    G().eq[s] = it.uid; it.isNew = false; after(); return s;
  }
  function unequip(slot) { delete G().eq[slot]; after(); }
  function after() {
    const game = api.game(), H = game.H, g = G();
    const ratio = H ? (game.getHp ? game.getHp() : g.hp) / H.max : 1;
    game.calcStats();
    if (H) {
      const hp = Math.min(H.max, Math.max(1, ratio * H.max));
      if (game.setHp) game.setHp(hp); else g.hp = hp;
    }
    api.ui.dirty(); api.save('equip');
  }
  /** stat diff if `it` replaced what is in its target slot */
  function compare(it) {
    const cur = slotOf(it) ? null : byUid(G().eq[targetSlot(it)]);
    const a = api.game().itemStats(it), b = cur ? api.game().itemStats(cur) : {};
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
    return { cur, rows: keys.map(k => ({ k, a: a[k] || 0, b: b[k] || 0, d: (a[k] || 0) - (b[k] || 0) })) };
  }
  function dismantle(list) {
    const got = {};
    for (const it of list) {
      if (slotOf(it) || it.lock) continue;
      const m = DATA.dismantle(it.rar); for (const [k, n] of Object.entries(m)) if (n) got[k] = (got[k] || 0) + n + Math.floor(it.plus / 3);
      G().inv.splice(G().inv.indexOf(it), 1);
    }
    for (const [k, n] of Object.entries(got)) G().mats[k] = (G().mats[k] || 0) + n;
    api.ui.dirty(); api.save('dismantle'); return got;
  }
  function enhanceCost(it) {
    const totalIron = DATA.enhance.iron(it.plus);
    const mats = G().mats;
    const stones = Math.min(mats.upgradeStone || 0, Math.max(0, totalIron - (mats.iron || 0)));
    return {
      gold: DATA.enhance.gold(it.plus, it.lv), iron: totalIron - stones, stones,
      ess: DATA.enhance.ess(it.plus), rate: DATA.enhance.rate(it.plus),
    };
  }
  function enhance(it) {
    if (it.plus >= 15) return { err: '최대 강화(+15)예요' };
    const c = enhanceCost(it), g = G();
    if (g.gold < c.gold || (g.mats.iron || 0) < c.iron || (g.mats.ess || 0) < c.ess) return { err: '재료가 부족해요' };
    g.gold -= c.gold;
    if (c.iron) g.mats.iron -= c.iron;
    if (c.stones) g.mats.upgradeStone -= c.stones;
    if (c.ess) g.mats.ess -= c.ess;
    const ok = Math.random() < c.rate;
    if (ok) { it.plus++; api.questEvent('enhance'); }
    after(); return { ok };
  }
  function canCraft(r) {
    const g = G(); if (!api.jobs.of(g).recipes.includes(r)) return { ok: false, why: '이 직업의 제작법이 아니에요' };
    if (g.lv < r.lv) return { ok: false, why: `${r.lv}레벨 필요` };
    for (const [k, n] of Object.entries(r.cost)) if ((g.mats[k] || 0) < n) return { ok: false, why: `${DATA.mats[k].name} 부족` };
    if (g.gold < r.gold) return { ok: false, why: '골드 부족' };
    if (!hasSpace(g)) return { ok: false, why: '가방이 가득 참' };
    return { ok: true };
  }
  function craft(r) {
    const c = canCraft(r); if (!c.ok) return { err: c.why };
    const g = G(); for (const [k, n] of Object.entries(r.cost)) g.mats[k] -= n; g.gold -= r.gold;
    const o = r.out.legend ? { legend: r.out.legend } : { base: r.out.base, rar: r.out.rar, lv: g.lv };
    const it = api.game().makeItem(o); g.inv.push(it); api.ui.dirty(); api.save('craft'); return { it };
  }
  function sell(it) { if (slotOf(it) || it.lock) return 0; const p = DATA.sellPrice(it); G().gold += p; G().inv.splice(G().inv.indexOf(it), 1); api.ui.dirty(); return p; }
  function buy(mat, price, n = 1) { const g = G(); if (g.gold < price * n) return false; g.gold -= price * n; g.mats[mat] = (g.mats[mat] || 0) + n; api.ui.dirty(); return true; }
  function savePreset(i) { G().presets[i].eq = { ...G().eq }; api.save('preset'); }
  function loadPreset(i) {
    const p = G().presets[i]; if (!p.eq) return '저장된 프리셋이 없어요';
    if (api.game().inCombat()) return '전투 중에는 프리셋을 바꿀 수 없어요';
    const eq = {}; let missing = 0;
    for (const [s, uid] of Object.entries(p.eq)) { const item = byUid(uid); if (item && api.jobs.canEquip(api.jobs.of(G()), item)) eq[s] = uid; else missing++; }
    G().eq = eq; after(); return missing ? `없어진 장비 ${missing}개는 비워 두었어요` : null;
  }
  function sorted(list) { return list.slice().sort((a, b) => (b.legend ? 1 : 0) - (a.legend ? 1 : 0) || b.rar - a.rar || b.lv - a.lv || b.plus - a.plus); }
  function sortBag() { const g = G(); g.inv = sorted(g.inv); api.ui.dirty(); }
  return { hasSpace, byUid, slotOf, equip, unequip, compare, dismantle, enhance, enhanceCost, canCraft, craft, sell, buy, savePreset, loadPreset, sorted, sortBag, targetSlot };
}

const INV = createInventory({
  game: () => GAME, jobs: JOBS,
  ui: { dirty: () => UI.dirty() }, save: reason => SAVE.auto(reason),
  questEvent: (...args) => QUEST.on(...args),
});
