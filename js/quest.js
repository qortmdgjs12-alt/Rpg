'use strict';
/* 퀘스트 진행 — 상태: G.quests[id] = {st:'active'|'done', n, times, targets?} */
function createQuests(api, Q = DATA.quests) {
  const G = () => api.game().G;
  const npc = api.npcDefinition ?? (id => DATA.npcs[id]);
  function state(id) { return G().quests[id] || null; }
  function prevMain(id) { return Object.keys(Q).find(k => Q[k].next === id); }
  /** can be offered now? */
  function available(id) {
    const q = Q[id], s = state(id), g = G();
    if (g.lv < q.lv) return false;
    if (s && s.st === 'active') return false;
    if (s && s.st === 'done' && !q.repeat) return false;
    if (q.after && !(state(q.after) && state(q.after).st === 'done')) return false;
    if (q.main) { const p = prevMain(id); if (p && !(state(p) && state(p).st === 'done')) return false; }
    return true;
  }
  function lockedReason(id) {
    const q = Q[id], g = G();
    if (q.main) { const p = prevMain(id); if (p && !(state(p) && state(p).st === 'done')) return null; }
    if (g.lv < q.lv) return `${q.lv}레벨 이상`;
    return null;
  }
  function accept(id) {
    if (api.requireAvailable && (!Q[id] || !available(id))) return false;
    G().quests[id] = { st: 'active', n: 0, times: (state(id) && state(id).times) || 0 };
    const q = Q[id];
    if (q.type === 'collect') progressCollect(id);
    if (q.type === 'talk' && q.npc === 'smith' && false) {}
    api.ui.toast(`퀘스트 수락: ${q.title}`); G().track = id; api.save('quest'); api.ui.dirty();
  }
  function progressCollect(id) { const q = Q[id], s = state(id); if (s && s.st === 'active') s.n = Math.min(q.need, G().mats[q.mat] || 0); }
  function complete(id) {
    const q = Q[id], s = state(id); if (!s || s.st !== 'active') return false;
    if (q.reward.item && !api.hasSpace()) { api.ui.toast('장비 보상을 받으려면 가방을 한 칸 비워 주세요.'); return false; }
    if (q.type === 'collect') { progressCollect(id); if (s.n < q.need) return false; G().mats[q.mat] -= q.need; }
    if (s.n < q.need) return false;
    s.st = 'done'; s.times = (s.times || 0) + 1;
    const r = q.reward, g = G();
    if (r.gold) g.gold += r.gold;
    if (r.mats) for (const [k, n] of Object.entries(r.mats)) g.mats[k] = (g.mats[k] || 0) + n;
    if (r.item) { const it = api.game().makeItem(r.item); g.inv.push(it); api.ui.toast(`보상: ${it.name}`); }
    const exp = (r.exp || 0) + (r.expLv ? r.expLv * g.lv : 0);
    api.ui.questDone(q, exp, r);
    if (exp) api.game().gainExp(exp);
    if (g.track === id) g.track = q.next || null;
    if (q.repeat) { /* 반복 퀘스트는 다시 수락 가능 */ }
    api.save('quest'); api.ui.dirty();
    return true;
  }
  function on(ev, arg, context) {
    const g = G(); let changed = false;
    for (const [id, s] of Object.entries(g.quests)) {
      const q = Q[id]; if (s.st !== 'active' || !q) continue;
      if (q.region && q.region !== context?.region) continue;
      if (q.encounter && q.encounter !== context?.encounter) continue;
      const kill = ev === 'kill' && q.type === 'kill' && (q.mon === arg || q.mon === '*');
      const target = ev === 'interact' && q.type === 'interact' && q.targets.includes(arg) && !s.targets?.includes(arg);
      if ((kill || target) && s.n < q.need) {
        if (target) (s.targets ??= []).push(arg);
        s.n++;
        changed = true;
        if (s.n === q.need) api.ui.toast(`「${q.title}」 완료 — ${npc(q.giver).name}에게 보고하세요`);
      }
      if (ev === 'talk' && q.type === 'talk' && q.npc === arg) { s.n = q.need; changed = true; }
      if (ev === 'enhance' && q.type === 'enhance') { s.n = q.need; changed = true; api.ui.toast(`「${q.title}」 완료 — ${npc(q.giver).name}에게 보고하세요`); }
      if (ev === 'dispel' && q.type === 'dispel') { s.n = Math.min(q.need, s.n + 1); changed = true; }
    }
    if (changed) api.ui.dirty();
    return changed;
  }
  /** quests relevant to an npc: [{id, kind:'turnin'|'offer'|'active'}] */
  function forNpc(npc) {
    const out = [];
    for (const [id, q] of Object.entries(Q)) {
      const s = state(id);
      // talk-type quests are turned in at the target npc
      if (s && s.st === 'active' && q.type === 'talk' && q.npc === npc) { out.push({ id, kind: 'turnin' }); continue; }
      if (q.giver !== npc) continue;
      if (s && s.st === 'active') { if (q.type === 'collect') progressCollect(id); out.push({ id, kind: s.n >= q.need ? 'turnin' : 'active' }); }
      else if (available(id)) out.push({ id, kind: 'offer' });
    }
    return out;
  }
  function tracked() {
    const g = G(); let id = g.track;
    if (!Q[id] || state(id)?.st !== 'active') id = Object.keys(g.quests).find(k => g.quests[k].st === 'active' && Q[k]?.main) || Object.keys(g.quests).find(k => g.quests[k].st === 'active' && Q[k]);
    if (id) { const q = Q[id], s = state(id); if (q.type === 'collect') progressCollect(id); return { id, q, s }; }
    const next = Object.keys(Q).find(k => Q[k].main && available(k));
    if (next) return { id: next, q: Q[next], s: null, offer: true };
    return null;
  }
  function npcMark(npc) { const l = forNpc(npc); if (l.some(x => x.kind === 'turnin')) return '?'; if (l.some(x => x.kind === 'offer' && Q[x.id].main)) return '!'; if (l.some(x => x.kind === 'offer')) return '·'; return ''; }
  function objective(q, s) {
    const n = s ? s.n : 0;
    if (q.objective) return `${q.objective} ${n} / ${q.need}`;
    if (q.type === 'kill') return `${q.mon === '*' ? '몬스터' : DATA.mons[q.mon].name} 처치 ${n} / ${q.need}`;
    if (q.type === 'talk') return `${npc(q.npc).name}와 대화`;
    if (q.type === 'enhance') return '장비 1회 강화';
    if (q.type === 'dispel') return `${{ ironblood: '반격으로', arca: '시간 왜곡으로' }[api.jobs.of(G()).id] || '위압으로'} 광폭 해제 ${n} / ${q.need}`;
    if (q.type === 'collect') return `${DATA.mats[q.mat].name} ${n} / ${q.need}`;
    return '';
  }
  return { available, accept, complete, on, forNpc, tracked, npcMark, objective, state, lockedReason };
}

const QUEST = createQuests({
  game: () => GAME, jobs: JOBS, hasSpace: () => INV.hasSpace(),
  ui: { dirty: () => UI.dirty(), toast: text => UI.toast(text), questDone: (...args) => UI.questDone(...args) },
  save: reason => SAVE.auto(reason),
});
