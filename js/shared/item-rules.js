'use strict';
/* 본편과 HD-2D가 함께 쓰는 장비 생성, 능력치, 드롭 표. */
const ITEM_RULES = (() => {
  const rnd = (a, b) => a + Math.random() * (b - a);
  function makeItem(G, job, o, jobs = JOBS) {
    // o: {base, rar, lv, legend}
    let base = o.base, rar = o.rar ?? 0, lv = Math.max(1, o.lv ?? G.lv), legend = o.legend || null;
    if (legend) { const L = DATA.legend[legend]; base = L.base; rar = L.rar; lv = Math.max(lv, 10); }
    if (base === '*') base = pick(job.dropBases);
    else if (!legend) base = jobs.itemFor(job, { base }).base;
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
  const equipped = (G, job, jobs = JOBS) => DATA.slots.map(s => G.eq[s] && G.inv.find(i => i.uid === G.eq[s])).filter(it => it && jobs.canEquip(job, it));
  function legendFlags(G, job, jobs = JOBS) {
    const f = {};
    for (const it of equipped(G, job, jobs)) if (it.legend) f[it.legend] = true;
    return f;
  }
  function rollLoot(m, job, makeItem, put) {
    const D = m.D, dr = D.drop, lv = m.lv;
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
  return { pick, makeItem, itemStats, equipped, legendFlags, rollLoot };
})();
