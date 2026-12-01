/* Character and service ledgers. Transactions run through the existing inventory and quest APIs. */
/* global DATA, ASSETS, ITEM_RULES, JOBS */
import { skillDisplay, AWAKEN_COMBAT } from './skill-display.js';
import { jobArt, paintJobImage, paintMenu } from './ui-art.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const number = value => Number(value).toLocaleString('ko-KR', { maximumFractionDigits: 1 });
const icon = key => {
  const url = ASSETS.url(key);
  return url ? `<img class="itemIcon" alt="" src="${esc(url)}">` : '';
};
const itemIcon = it => icon(it.legend ? 'icon.legend.' + it.legend : 'icon.equip.' + DATA.bases[it.base].icon);
const itemName = it => esc(it.name) + (it.plus > 0 ? ' +' + it.plus : '');
const MENU_ICONS = { bag: 'bag', equipment: 'equipment', forge: 'forge', shop: 'shop', skills: 'skills', journal: 'quest', quest: 'quest' };
const FORGE_ICONS = { enhance: 'forge', craft: 'craft', dismantle: 'salvage' };
const button = (name, action, id = '', disabled = false) =>
  `<button class="btn" data-act="${action}" ${FORGE_ICONS[action] ? 'data-art-menu="' + FORGE_ICONS[action] + '"' : ''} data-id="${esc(id)}" ${disabled ? 'disabled' : ''}>${esc(name)}</button>`;
const itemLabel = it => `<span class="itemName" style="--rarity:${DATA.rarity[it.rar].col};color:var(--rarity)">${itemIcon(it)}${itemName(it)}</span>`;
const rows = list => list.length ? list.join('') : '<p class="sectionNote">표시할 항목이 없어요.</p>';
const row = (content, actions = '') => `<div class="itemRow"><div>${content}</div>${actions ? '<div class="itemActions">' + actions + '</div>' : ''}</div>`;
const questType = q => `<span class="questType">${q.main ? '메인' : '서브'}</span>`;

function statsStrip(stats, resource) {
  return `<div class="statsStrip">${Object.entries(stats).filter(([, value]) => Number.isFinite(value)).map(([key, value]) =>
    `<span>${esc(key === 'tgRegen' ? resource + ' 획득' : DATA.statName[key] || key)} <b>${number(value)}</b></span>`).join('')}</div>`;
}

function legendInfo(item, equipped) {
  if (!item.legend) return '';
  const entry = DATA.legend[item.legend], build = DATA.builds[entry.build], core = DATA.legend[entry.build], set = DATA.legend[entry.build + '_s'];
  const ownsEquipped = legend => equipped.some(it => it.legend === legend);
  return `<p><b>${esc(build.name)}</b><br><small>${esc(build.tag)} · ${[entry.build, entry.build + '_s'].filter(ownsEquipped).length}/2 장착</small></p>
    <p><b>고유 효과</b><br>${esc(core.eff)}</p><p><b>세트 효과</b><br><small>${esc(set?.name)}</small><br>${esc(set?.eff)}</p>`;
}

function equipment(ui, bag, inv, c, fighting) {
  const panel = ui.progressPanel, isBag = panel.type === 'bag';
  const equipped = DATA.slots.map(s => inv.byUid(c.eq[s])).filter(Boolean);
  const carried = bag.filter(it => !inv.slotOf(it));
  const selected = inv.byUid(panel.item) || (isBag ? carried[0] : equipped[0]) || bag[0];
  panel.item = selected?.uid;
  const slot = selected && inv.slotOf(selected);
  const equipOK = selected && JOBS.canEquip(ui.job, selected) && !(selected.legend && c.lv < 10);
  const slots = DATA.slots.map(s => {
    const it = inv.byUid(c.eq[s]);
    return it
      ? `<button class="slot" style="--rarity:${DATA.rarity[it.rar].col}" aria-pressed="${it === selected}" title="${esc(DATA.slotName[s] + ' · ' + it.name)}" aria-label="${esc(DATA.slotName[s] + ' · ' + it.name)}" data-act="inspect" data-id="${it.uid}">${itemIcon(it)}<span><small>${DATA.slotName[s]}</small>${itemName(it)}</span></button>`
      : `<div class="slot"><span><small>${DATA.slotName[s]}</small>빈 슬롯</span></div>`;
  }).join('');
  const list = carried.map(it =>
    `<button class="itemPick" style="--rarity:${DATA.rarity[it.rar].col}" aria-pressed="${it === selected}" data-act="inspect" data-id="${it.uid}">
    ${itemIcon(it)}<span>${itemName(it)}<small>${DATA.rarity[it.rar].name} · ${DATA.slotName[inv.targetSlot(it)]}</small></span></button>`);
  const compare = selected && inv.compare(selected);
  const stats = compare ? compare.rows.map(({ k, a, b, d }) => {
    const change = slot ? 0 : d;
    return `<tr><td>${esc(DATA.statName[k] || k)}</td><td>${number(slot ? a : b)}</td><td>${number(a)}</td><td class="${change > 0 ? 'up' : change < 0 ? 'down' : ''}">${change > 0 ? '+' : ''}${number(change)}</td></tr>`;
  }).join('') : '';
  return `${statsStrip(ui.app.sim.STATS, ui.job.resource)}<div class="ledger">
    <section><h3>착용 장비</h3>${jobArt(ui.job.id) && !isBag ?
      `<div class="equipmentDoll"><img class="equipmentArt" alt="${esc(ui.job.name)} 전신 원화">${slots}</div>` : slots}</section>
    <section><h3>보유 장비 <small>${bag.length}/60</small></h3>${rows(list)}</section>
    <section class="itemDetail"><h3>장비 상세</h3>
    ${selected ? `${itemLabel(selected)}
      <p class="sectionNote">${DATA.rarity[selected.rar].name} · Lv.${selected.lv} · ${slot ? '착용 중' : DATA.slotName[inv.targetSlot(selected)]}</p>
      <p>${slot ? '현재 착용 중' : '교체 대상 · ' + (compare.cur ? itemName(compare.cur) : '빈 슬롯')}</p>
      <table class="statTable"><thead><tr><th>능력치</th><th>착용</th><th>선택</th><th>차이</th></tr></thead><tbody>${stats}</tbody></table>
      ${legendInfo(selected, equipped)}
      ${fighting ? '<p class="sectionNote">전투가 끝나면 장비를 바꿀 수 있어요.</p>' : ''}
      ${!slot && selected.legend && c.lv < 10 ? '<p class="sectionNote">착용 조건 Lv.10</p>' : ''}
      <div class="detailActions">${slot ? button('장비 해제', 'unequip', slot, fighting) : button('장비 착용', 'equip', selected.uid, fighting || !equipOK)}</div>`
      : '<p class="sectionNote">선택할 장비가 없어요.</p>'}
    </section></div>`;
}

export function renderProgress(ui) {
  const panel = ui.progressPanel, { type, options } = panel;
  const { app } = ui, { inv, quest, character: c, definitions } = app.progress;
  const body = document.getElementById('progressBody');
  const scroll = body.closest('.card'), oldTop = scroll.scrollTop;
  const title = document.getElementById('progressTitle');
  title.dataset.artMenu = MENU_ICONS[type];
  title.textContent = { bag: '가방', equipment: '장비', forge: '대장간', shop: '상점', journal: '퀘스트 기록', quest: '의뢰', skills: '스킬과 능력치' }[type];
  const bag = inv.sorted(c.inv);
  const fighting = app.progress.inCombat();
  const materials = Object.entries(c.mats).filter(([, n]) => n > 0)
    .map(([id, n]) => `<span>${icon('icon.mat.' + id)}${esc(DATA.mats[id]?.name || id)} ×${n} ${type === 'bag' && id === 'elixir' ? button('사용', 'elixir', '', app.sim.H.tg >= 100) : ''}</span>`).join('');
  const contents = {
    bag: () => equipment(ui, bag, inv, c, fighting),
    equipment: () => equipment(ui, bag, inv, c, fighting),
    forge: () => {
      const modes = { enhance: '강화', craft: '제작', dismantle: '분해' };
      const mode = panel.mode || 'enhance';
      let list;
      if (mode === 'craft') list = app.sim.job.recipes.map(r => {
        const cost = Object.entries(r.cost).map(([k, v]) => DATA.mats[k].name + ' ' + v).join(' · ');
        return row(esc(r.name) + `<small>Lv.${r.lv} · ${r.gold} G · ${esc(cost)}</small>`, button('제작', 'craft', r.id, !inv.canCraft(r).ok));
      });
      else if (mode === 'dismantle') list = bag.filter(it => !inv.slotOf(it) && !it.lock).map(it =>
        row(itemLabel(it), button('분해', 'dismantle', it.uid)));
      else list = bag.map(it => {
        const cost = inv.enhanceCost(it);
        const price = `${cost.gold} G · 철 ${cost.iron}` + (cost.stones ? ' · 강화석 ' + cost.stones : '') + (cost.ess ? ' · 정수 ' + cost.ess : '');
        return row(itemLabel(it) + `<small>${price} · 성공 ${Math.round(cost.rate * 100)}%</small>`, button('강화', 'enhance', it.uid, it.plus >= 15));
      });
      return `<nav class="skillMode" aria-label="대장간 작업">${Object.entries(modes).map(([id, name]) =>
        `<button class="btn" aria-pressed="${mode === id}" data-act="forge-mode" data-art-menu="${FORGE_ICONS[id]}" data-id="${id}">${name}</button>`).join('')}</nav>${rows(list)}`;
    },
    shop: () => {
      const stock = DATA.shops[options.shop] || [];
      const buys = stock.map(({ mat, price }) => row(icon('icon.mat.' + mat) + esc(DATA.mats[mat].name) + ` · ${price} G`, button('구매', 'buy', mat, c.gold < price)));
      const sells = bag.filter(it => !inv.slotOf(it) && !it.lock).map(it => row(itemLabel(it) + ' · ' + DATA.sellPrice(it) + ' G', button('판매', 'sell', it.uid)));
      return `<div class="progressColumns"><section><h3>구매</h3>${rows(buys)}</section><section><h3>판매</h3>${rows(sells)}</section></div>`;
    },
    journal: () => {
      const tracked = quest.tracked();
      const journal = main => Object.entries(c.quests).filter(([id]) => definitions[id] && !!definitions[id].main === main).map(([id, st]) => {
        const q = definitions[id];
        return row(esc(q.title) + '<small>' + (st.st === 'done' ? '완료' : '진행 중 · ' + esc(quest.objective(q, st))) + '</small>');
      });
      return `${tracked?.offer ? '<p>' + questType(tracked.q) + ' · 다음 의뢰 · ' + esc(tracked.q.title) + ' · ' + esc(DATA.npcs[tracked.q.giver].name) + '</p>' : ''}
        <div class="progressColumns"><section><h3>메인 퀘스트</h3>${rows(journal(true))}</section><section><h3>서브 퀘스트</h3>${rows(journal(false))}</section></div>`;
    },
    quest: () => {
      const q = definitions[options.id], st = quest.state(options.id);
      const text = options.kind === 'turnin' ? q.done : q.desc;
      const reward = [q.reward.exp ? q.reward.exp + ' EXP' : '', q.reward.gold ? q.reward.gold + ' G' : '',
        ...Object.entries(q.reward.mats || {}).map(([id, n]) => DATA.mats[id].name + ' ×' + n),
        q.reward.item ? '장비 1개' : ''].filter(Boolean).join(' · ');
      return `${questType(q)}<h3>${esc(q.title)}</h3><p>${esc(text)}</p><p>${esc(quest.objective(q, st))}</p><p>보상 · ${esc(reward)}</p>
        ${options.kind === 'offer' ? button('수락', 'accept', options.id) : options.kind === 'turnin' ? button('완료 보고', 'turnin', options.id) : ''}`;
    },
    skills: () => {
      const awake = panel.awake ?? app.sim.H.T;
      const skills = Object.entries(app.sim.job.skills).map(([key, skill]) => {
        const level = app.sim.job.unlock[key] || 1;
        const hotkey = { A: '1', Q: '2', W: '3', E: '4', R: '5', P: '패시브' }[key];
        const data = skillDisplay(app.sim, c, key, awake);
        const desc = skill.desc.replace('키보드 Q는', '키보드 2는');
        return row(`<div class="skillRowTitle"><img class="itemIcon" data-skill-art="${key}" alt=""><b>${hotkey} · ${esc(skill.name)}</b>
          <em>${key === 'P' ? '' : c.lv < level ? '잠김 · Lv.' + level : 'Lv.' + level + ' 해금'}</em></div>
          <small>${esc(desc)}</small><small>${data.damage ? '기본 피해 ' + data.damage : '직접 피해 없음'}${data.cooldown ? ' · 재사용 ' + number(data.cooldown) + '초' : ''}${skill.cost ? ' · ' + ui.job.resource + ' ' + skill.cost : ''}</small>
          ${data.detail ? '<small>' + esc(data.detail) + '</small>' : ''}`);
      }).join('');
      const gear = ITEM_RULES.equipped(c, app.sim.job).filter(it => it.legend);
      return `${statsStrip(app.sim.liveStats(), ui.job.resource)}<div class="skillMode" aria-label="스킬 상태">${[false, true].map(on =>
        `<button class="btn" aria-pressed="${awake === on}" data-act="skill-mode" data-id="${Number(on)}">${on ? '각성' : '일반'}</button>`).join('')}</div>
        <p class="sectionNote">${esc(AWAKEN_COMBAT[app.sim.job.id])} 기본 피해는 방어력·치명타·특수 효과 적용 전 추정치입니다.</p>
        <div class="skillLedger">${skills}</div>
        ${gear.length ? '<h3>장착 전설 효과</h3>' + gear.map(it => row(itemLabel(it) + '<small>' + esc(DATA.legend[it.legend].eff) + '</small>')).join('') : ''}`;
    },
  };
  body.innerHTML = (['bag', 'equipment', 'forge', 'shop'].includes(type) ?
    `<div class="progressWallet"><b>${number(c.gold)} G</b><div>${materials}</div></div>` : '') + contents[type]();
  const art = body.querySelector('.equipmentArt');
  if (art) paintJobImage(art, ui.job, 'art', app.sim.H.T);
  for (const img of body.querySelectorAll('[data-skill-art]')) ui.paintSkill(img, img.dataset.skillArt, panel.awake ?? app.sim.H.T);
  paintMenu(body.parentElement);
  scroll.scrollTop = oldTop;

  body.onclick = ev => {
    const el = ev.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const { act, id } = el.dataset, it = inv.byUid(+id);
    const flash = message => { if (message) ui.toast(message); };
    let result;
    if (act === 'inspect' && it) panel.item = it.uid;
    if (act === 'forge-mode') { panel.mode = id; scroll.scrollTop = 0; }
    if (act === 'skill-mode') panel.awake = id === '1';
    if (act === 'equip' && it && !fighting) inv.equip(it);
    if (act === 'unequip' && DATA.slots.includes(id) && !fighting) inv.unequip(id);
    if (act === 'elixir' && app.progress.useElixir()) { flash(app.sim.job.resource + ' 회복'); ui.refreshProgress(); }
    if (act === 'enhance' && it && type === 'forge') {
      result = inv.enhance(it);
      flash(result.err || (result.ok ? '강화 성공' : '강화 실패 · 장비 유지'));
      if (!result.err) app.audio.sfx('forge', { rate: result.ok ? 1 : .85 });   // v4.4 장비 강화음
    }
    if (act === 'dismantle' && it && type === 'forge') {
      const got = inv.dismantle([it]); flash(Object.keys(got).length ? '재료를 획득했어요' : '');
    }
    if (act === 'craft' && type === 'forge') {
      const recipe = app.sim.job.recipes.find(r => r.id === id);
      if (recipe) { result = inv.craft(recipe); flash(result.err || result.it.name + ' 제작'); if (!result.err) app.audio.sfx('forge'); }
    }
    if (act === 'buy' && type === 'shop') {
      const stock = DATA.shops[options.shop].find(r => r.mat === id);
      if (stock && inv.buy(id, stock.price)) { app.progress.checkpoint(true); flash('구매 완료'); }
    }
    if (act === 'sell' && it && type === 'shop' && inv.sell(it)) { app.progress.checkpoint(true); flash('판매 완료'); }
    if (act === 'accept' && quest.available(id)) { quest.accept(id); ui.closeProgress(); return; }
    if (act === 'turnin' && quest.complete(id)) { ui.closeProgress(); return; }
    renderProgress(ui);
    if (ev.detail === 0) Array.from(body.querySelectorAll('[data-act]')).find(btn => btn.dataset.act === act && btn.dataset.id === id)?.focus({ preventScroll: true });
  };
}
