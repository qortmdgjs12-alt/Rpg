/* 가방·장비·상점·퀘스트 패널. 기존 UI의 대화와 일시정지 흐름에 연결한다. */
/* global DATA, ASSETS, ITEM_RULES */
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const icon = key => {
  const url = ASSETS.url(key);
  return url ? `<img class="itemIcon" alt="" src="${esc(url)}">` : '';
};
const itemIcon = it => icon(it.legend ? 'icon.legend.' + it.legend : 'icon.equip.' + DATA.bases[it.base].icon);
const itemName = it => esc(it.name) + (it.plus > 0 ? ' +' + it.plus : '');
const button = (name, action, id = '', disabled = false) => `<button class="btn" data-act="${action}" data-id="${esc(id)}" ${disabled ? 'disabled' : ''}>${esc(name)}</button>`;
const itemLabel = it => `<span class="itemName" style="color:${DATA.rarity[it.rar].col}">${itemIcon(it)}${itemName(it)}</span>`;
const rows = list => list.length ? list.join('') : '<p class="muted">표시할 항목이 없어요.</p>';
const row = (content, actions = '') => `<div class="itemRow"><div>${content}</div><div class="itemActions">${actions}</div></div>`;

export function renderProgress(ui) {
  const { type, options } = ui.progressPanel;
  const { app } = ui, { inv, quest, character: c, definitions } = app.progress;
  const body = document.getElementById('progressBody');
  document.getElementById('progressTitle').textContent = { bag: '장비 · 가방', forge: '대장간', shop: '상점', journal: '퀘스트', quest: '퀘스트', skills: '스킬' }[type];
  const bag = inv.sorted(c.inv);
  const fighting = app.progress.inCombat();
  const materials = Object.entries(c.mats).filter(([, n]) => n > 0)
    .map(([id, n]) => `<span>${icon('icon.mat.' + id)}${esc(DATA.mats[id]?.name || id)} ×${n} ${type === 'bag' && id === 'elixir' ? button('사용', 'elixir', '', app.sim.H.tg >= 100) : ''}</span>`).join('');
  const contents = {
    bag: () => {
      const eq = DATA.slots.map(slot => {
        const it = inv.byUid(c.eq[slot]);
        return row(`${esc(DATA.slotName[slot])} ${it ? itemLabel(it) : '· 빈 슬롯'}`, it ? button('해제', 'unequip', slot, fighting) : '');
      });
      const items = bag.map(it => {
        const eqSlot = inv.slotOf(it);
        const stats = Object.entries(ITEM_RULES.itemStats(it)).map(([k, v]) => esc(DATA.statName[k] || k) + ' +' + Math.round(v * 10) / 10).join(' · ');
        const effect = it.legend ? '<small>' + esc(DATA.legend[it.legend].eff) + '</small>' : '';
        return row(itemLabel(it) + '<small>' + stats + '</small>' + effect,
          button(eqSlot ? '착용 중' : '착용', 'equip', it.uid, !!eqSlot || fighting || c.lv < (it.legend ? 10 : 1)));
      });
      const s = app.sim.STATS;
      return `<div class="progressColumns"><section><h3>장착 장비</h3><p>공격 ${s.atk} · 방어 ${s.def} · 최대 체력 ${s.hp}</p>${eq.join('')}</section>
        <section><h3>가방 ${bag.length}/60</h3>${fighting ? '<small>전투가 끝나면 장비를 바꿀 수 있어요.</small>' : ''}${rows(items)}</section></div>`;
    },
    forge: () => {
      const gear = bag.map(it => {
        const cost = inv.enhanceCost(it);
        const price = `${cost.gold} G · 철 ${cost.iron}` + (cost.stones ? ' · 강화석 ' + cost.stones : '') + (cost.ess ? ' · 정수 ' + cost.ess : '');
        return row(itemLabel(it) + `<small>${price} · 성공 ${Math.round(cost.rate * 100)}%</small>`,
          button('강화', 'enhance', it.uid, it.plus >= 15) + (!inv.slotOf(it) && !it.lock ? button('분해', 'dismantle', it.uid) : ''));
      });
      const recipes = app.sim.job.recipes.map(r => {
        const cost = Object.entries(r.cost).map(([k, v]) => DATA.mats[k].name + ' ' + v).join(' · ');
        return row(esc(r.name) + `<small>Lv.${r.lv} · ${r.gold} G · ${esc(cost)}</small>`, button('제작', 'craft', r.id, !inv.canCraft(r).ok));
      });
      return `<div class="progressColumns"><section><h3>강화 · 분해</h3>${rows(gear)}</section><section><h3>제작</h3>${rows(recipes)}</section></div>`;
    },
    shop: () => {
      const stock = DATA.shops[options.shop] || [];
      const buys = stock.map(({ mat, price }) => row(icon('icon.mat.' + mat) + esc(DATA.mats[mat].name) + ` · ${price} G`, button('구매', 'buy', mat, c.gold < price)));
      const sells = bag.filter(it => !inv.slotOf(it) && !it.lock).map(it => row(itemLabel(it) + ' · ' + DATA.sellPrice(it) + ' G', button('판매', 'sell', it.uid)));
      return `<div class="progressColumns"><section><h3>구매</h3>${rows(buys)}</section><section><h3>판매</h3>${rows(sells)}</section></div>`;
    },
    journal: () => {
      const tracked = quest.tracked();
      const active = Object.entries(c.quests).filter(([, st]) => st.st === 'active').map(([id, st]) =>
        row(esc(definitions[id].title) + '<small>' + esc(quest.objective(definitions[id], st)) + '</small>'));
      const done = Object.entries(c.quests).filter(([, st]) => st.st === 'done').map(([id]) => row(esc(definitions[id].title)));
      return `<p>${tracked?.offer ? '다음 의뢰 · ' + esc(tracked.q.title) + ' · ' + esc(DATA.npcs[tracked.q.giver].name) : ''}</p>
        <div class="progressColumns"><section><h3>진행 중</h3>${rows(active)}</section><section><h3>완료</h3>${rows(done)}</section></div>`;
    },
    quest: () => {
      const q = definitions[options.id], st = quest.state(options.id);
      const text = options.kind === 'turnin' ? q.done : q.desc;
      const reward = [q.reward.exp ? q.reward.exp + ' EXP' : '', q.reward.gold ? q.reward.gold + ' G' : '',
        ...Object.entries(q.reward.mats || {}).map(([id, n]) => DATA.mats[id].name + ' ×' + n),
        q.reward.item ? '장비 1개' : ''].filter(Boolean).join(' · ');
      return `<h3>${esc(q.title)}</h3><p>${esc(text)}</p><p>${esc(quest.objective(q, st))}</p><p>보상 · ${esc(reward)}</p>
        ${options.kind === 'offer' ? button('수락', 'accept', options.id) : options.kind === 'turnin' ? button('완료 보고', 'turnin', options.id) : ''}`;
    },
    skills: () => Object.entries(app.sim.job.skills).map(([key, skill]) => {
      const level = app.sim.job.unlock[key] || 1;
      const hotkey = { A: '1', Q: '2', W: '3', E: '4', R: '5', P: '패시브' }[key];
      return row(icon(ui.skillIcon(key)) + `<b>${hotkey} · ${esc(skill.name)}</b><small>${c.lv < level ? 'Lv.' + level + ' 해금 · ' : ''}${esc(skill.desc)}</small>`);
    }).join(''),
  };
  body.innerHTML = `<div class="progressWallet"><b>${c.gold.toLocaleString('ko-KR')} G</b><div>${materials}</div></div>` + contents[type]();

  body.onclick = ev => {
    const el = ev.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const { act, id } = el.dataset, it = inv.byUid(+id);
    const flash = message => { if (message) ui.toast(message); };
    let result;
    if (act === 'equip' && it && !fighting) inv.equip(it);
    if (act === 'unequip' && DATA.slots.includes(id) && !fighting) inv.unequip(id);
    if (act === 'elixir' && app.progress.useElixir()) flash(app.sim.job.resource + ' 회복');
    if (act === 'enhance' && it && type === 'forge') {
      result = inv.enhance(it);
      flash(result.err || (result.ok ? '강화 성공' : '강화 실패 · 장비 유지'));
    }
    if (act === 'dismantle' && it && type === 'forge') {
      const got = inv.dismantle([it]); flash(Object.keys(got).length ? '재료를 획득했어요' : '');
    }
    if (act === 'craft' && type === 'forge') {
      const recipe = app.sim.job.recipes.find(r => r.id === id);
      if (recipe) { result = inv.craft(recipe); flash(result.err || result.it.name + ' 제작'); }
    }
    if (act === 'buy' && type === 'shop') {
      const stock = DATA.shops[options.shop].find(r => r.mat === id);
      if (stock && inv.buy(id, stock.price)) { app.progress.checkpoint(true); flash('구매 완료'); }
    }
    if (act === 'sell' && it && type === 'shop' && inv.sell(it)) { app.progress.checkpoint(true); flash('판매 완료'); }
    if (act === 'accept' && quest.available(id)) { quest.accept(id); ui.closeProgress(); return; }
    if (act === 'turnin' && quest.complete(id)) { ui.closeProgress(); return; }
    renderProgress(ui);
  };
}
