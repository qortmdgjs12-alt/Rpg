/* Character and service ledgers. Transactions run through the existing inventory and quest APIs. */
/* global DATA, ASSETS, ITEM_RULES, JOBS */
import { skillDisplay, AWAKEN_COMBAT } from './skill-display.js';
import { jobArt, paintJobImage, paintMenu } from './ui-art.js';
import { listAchievements } from './achievements.js';
import { npcDefinition } from './moonshade-forest/content.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const number = value => Number(value).toLocaleString('ko-KR', { maximumFractionDigits: 1 });
const icon = key => {
  const url = ASSETS.url(key);
  return url ? `<img class="itemIcon" alt="" src="${esc(url)}">` : '';
};
const itemIcon = it => icon(it.legend ? 'icon.legend.' + it.legend : 'icon.equip.' + DATA.bases[it.base].icon);
const itemName = it => esc(it.name) + (it.plus > 0 ? ' +' + it.plus : '');
const MENU_ICONS = { bag: 'bag', equipment: 'equipment', forge: 'forge', shop: 'shop', skills: 'skills', journal: 'quest', quest: 'quest', achievements: 'achievement' };
const FORGE_ICONS = { enhance: 'forge', craft: 'craft', dismantle: 'salvage' };
const button = (name, action, id = '', disabled = false) =>
  `<button class="btn" data-act="${action}" ${FORGE_ICONS[action] ? 'data-art-menu="' + FORGE_ICONS[action] + '"' : ''} data-id="${esc(id)}" ${disabled ? 'disabled' : ''}>${esc(name)}</button>`;
const itemLabel = it => `<span class="itemName" style="--rarity:${DATA.rarity[it.rar].col};color:var(--rarity)">${itemIcon(it)}${itemName(it)}</span>`;
const rows = list => list.length ? list.join('') : '<p class="sectionNote">표시할 항목이 없어요.</p>';
const row = (content, actions = '') => `<div class="itemRow"><div>${content}</div>${actions ? '<div class="itemActions">' + actions + '</div>' : ''}</div>`;
const rewardText = q => [q.reward.exp ? q.reward.exp + ' EXP' : '', q.reward.gold ? q.reward.gold + ' G' : '',
  ...Object.entries(q.reward.mats || {}).map(([id, n]) => DATA.mats[id].name + ' ×' + n), q.reward.item ? '장비 1개' : ''].filter(Boolean).join(' · ');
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

const ledger = (title, list, detail, cls = '') =>
  `<div class="ledger ${cls}"><section class="ledgerList scroll">${title}${list}</section><section class="itemDetail scroll">${detail}</section></div>`;
const pick = (selected, act, id, content, aside = '', style = '') =>
  `<button class="itemPick" ${style ? `style="${style}"` : ''} aria-pressed="${selected}" data-act="${act}" data-id="${esc(id)}"><span>${content}</span>${aside ? `<em>${aside}</em>` : ''}</button>`;

function itemDetail(ui, inv, c, selected, equipped, fighting, actions) {
  if (!selected) return '<p class="sectionNote">선택할 장비가 없어요.</p>';
  const slot = inv.slotOf(selected);
  const compare = inv.compare(selected);
  const stats = compare.rows.map(({ k, a, b, d }) => {
    const change = slot ? 0 : d;
    return `<tr><td>${esc(DATA.statName[k] || k)}</td><td>${number(slot ? a : b)}</td><td>${number(a)}</td><td class="${change > 0 ? 'up' : change < 0 ? 'down' : ''}">${change > 0 ? '+' : ''}${number(change)}</td></tr>`;
  }).join('');
  return `<small class="eyebrow" style="--rarity:${DATA.rarity[selected.rar].col}">${DATA.rarity[selected.rar].name} · ${DATA.slotName[slot || inv.targetSlot(selected)]}</small>
    <h3 class="detailName">${itemLabel(selected)}</h3>
    <p class="sectionNote">Lv.${selected.lv}${selected.plus > 0 ? ' · 강화 +' + selected.plus : ''} · ${slot ? '착용 중' : '교체 대상 · ' + (compare.cur ? itemName(compare.cur) : '빈 슬롯')}</p>
    <table class="statTable"><thead><tr><th>능력치</th><th>착용</th><th>선택</th><th>차이</th></tr></thead><tbody>${stats}</tbody></table>
    ${legendInfo(selected, equipped)}
    ${fighting ? '<p class="sectionNote">전투가 끝나면 장비를 바꿀 수 있어요.</p>' : ''}
    ${!slot && selected.legend && c.lv < 10 ? '<p class="sectionNote">착용 조건 Lv.10</p>' : ''}
    ${actions ? `<div class="detailActions">${actions}</div>` : ''}`;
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
      : `<div class="slot empty"><span><small>${DATA.slotName[s]}</small>빈 슬롯</span></div>`;
  }).join('');
  const list = carried.map(it => pick(it === selected, 'inspect', it.uid,
    `${itemIcon(it)}<span>${itemName(it)}<small>${DATA.slotName[inv.targetSlot(it)]} · Lv.${it.lv}</small></span>`,
    `<i style="color:${DATA.rarity[it.rar].col}">${DATA.rarity[it.rar].name}</i>`, `--rarity:${DATA.rarity[it.rar].col}`));
  const actions = selected && (slot ? button('장비 해제', 'unequip', slot, fighting) : button('장비 착용', 'equip', selected.uid, fighting || !equipOK));
  const detail = itemDetail(ui, inv, c, selected, equipped, fighting, actions) +
    `<h4>현재 능력치</h4>${statsStrip(ui.app.sim.STATS, ui.job.resource)}`;
  const art = jobArt(ui.job.id) ? `<img class="equipmentArt" alt="${esc(ui.job.name)} 전신 원화">` : '';
  const center = isBag
    ? `<h3>소지품 <small>${bag.length} / 60</small></h3>${rows(list)}`
    : `<h3>착용 장비 <small>${esc(ui.job.name)}</small></h3><div class="equipmentDoll">${art}${slots}</div>
       <h3>보유 장비 <small>${carried.length}</small></h3>${rows(list)}`;
  return ledger('', center, detail, isBag ? 'bagLedger' : 'gearLedger');
}

const TITLES = { bag: '가방', equipment: '장비', forge: '대장간', shop: '상점', journal: '퀘스트', quest: '의뢰', skills: '스킬', achievements: '업적' };
const CHARACTER_VIEWS = ['equipment', 'bag', 'skills', 'journal', 'achievements'];

export function renderProgress(ui) {
  const panel = ui.progressPanel, { type, options } = panel;
  const { app } = ui, { inv, quest, character: c, definitions } = app.progress;
  const body = document.getElementById('progressBody');
  const sheet = document.getElementById('progressPanel');
  const scrolls = [...body.querySelectorAll('.scroll')].map(el => el.scrollTop);
  const title = document.getElementById('progressTitle');
  title.dataset.artMenu = MENU_ICONS[type];
  title.textContent = TITLES[type];
  const character = CHARACTER_VIEWS.includes(type);
  sheet.classList.toggle('npcSheet', !character);
  document.getElementById('progressCrumb').textContent = character
    ? 'CHARACTER / ' + ui.job.name
    : [document.getElementById('mapName')?.textContent, type === 'quest' ? npcDefinition(definitions[options.id]?.giver)?.name : ''].filter(Boolean).join(' / ');
  for (const nav of sheet.querySelectorAll('[data-nav]')) nav.setAttribute('aria-current', nav.dataset.nav === type ? 'page' : 'false');
  const bag = inv.sorted(c.inv);
  const fighting = app.progress.inCombat();
  const equipped = DATA.slots.map(s => inv.byUid(c.eq[s])).filter(Boolean);
  const materials = Object.entries(c.mats).filter(([, n]) => n > 0)
    .map(([id, n]) => `<span>${icon('icon.mat.' + id)}${esc(DATA.mats[id]?.name || id)} ×${n} ${type === 'bag' && id === 'elixir' ? button('사용', 'elixir', '', app.sim.H.tg >= 100) : ''}</span>`).join('');
  const contents = {
    bag: () => equipment(ui, bag, inv, c, fighting),
    equipment: () => equipment(ui, bag, inv, c, fighting),
    forge: () => {
      const modes = { enhance: '강화', craft: '제작', dismantle: '분해' };
      const mode = panel.mode || 'enhance';
      const tabs = `<nav class="skillMode" aria-label="대장간 작업">${Object.entries(modes).map(([id, name]) =>
        `<button class="btn" aria-pressed="${mode === id}" data-act="forge-mode" data-art-menu="${FORGE_ICONS[id]}" data-id="${id}">${name}</button>`).join('')}</nav>`;
      if (mode === 'craft') {
        const recipes = app.sim.job.recipes;
        const chosen = recipes.find(r => r.id === panel.recipe) || recipes[0];
        panel.recipe = chosen?.id;
        const list = recipes.map(r => `<div class="itemRow${r === chosen ? ' on' : ''}">${pick(r === chosen, 'recipe', r.id, `${esc(r.name)}<small>Lv.${r.lv} · ${r.gold} G</small>`)}<div class="itemActions">${button('제작', 'craft', r.id, !inv.canCraft(r).ok)}</div></div>`);
        const check = chosen && inv.canCraft(chosen);
        const detail = chosen ? `<small class="eyebrow">제작법</small><h3 class="detailName">${esc(chosen.name)}</h3>
          <p class="sectionNote">요구 레벨 ${chosen.lv} · ${chosen.gold} G${check.ok ? '' : ' · ' + esc(check.why)}</p>
          <table class="statTable"><thead><tr><th>재료</th><th>필요</th><th>보유</th></tr></thead><tbody>${Object.entries(chosen.cost).map(([k, v]) =>
            `<tr><td>${esc(DATA.mats[k].name)}</td><td>${v}</td><td class="${(c.mats[k] || 0) >= v ? 'up' : 'down'}">${c.mats[k] || 0}</td></tr>`).join('')}</tbody></table>
          <div class="detailActions">${button('제작', 'craft', chosen.id, !check.ok)}</div>` : '<p class="sectionNote">제작법이 없어요.</p>';
        return ledger(tabs, rows(list), detail, 'forgeLedger');
      }
      const items = mode === 'dismantle' ? bag.filter(it => !inv.slotOf(it) && !it.lock) : bag;
      const chosen = items.find(it => it.uid === panel.item) || items[0];
      panel.item = chosen?.uid;
      const list = items.map(it => {
        let info = `${DATA.rarity[it.rar].name} · Lv.${it.lv}`, action;
        if (mode === 'enhance') {
          const cost = inv.enhanceCost(it);
          info = `${cost.gold} G · 철 ${cost.iron}` + (cost.stones ? ' · 강화석 ' + cost.stones : '') + (cost.ess ? ' · 정수 ' + cost.ess : '') + ` · 성공 ${Math.round(cost.rate * 100)}%`;
          action = button('강화', 'enhance', it.uid, it.plus >= 15);
        } else action = button('분해', 'dismantle', it.uid);
        return `<div class="itemRow${it === chosen ? ' on' : ''}">${pick(it === chosen, 'inspect', it.uid, `${itemIcon(it)}<span>${itemName(it)}<small>${info}</small></span>`, '', `--rarity:${DATA.rarity[it.rar].col}`)}<div class="itemActions">${action}</div></div>`;
      });
      const action = chosen && (mode === 'enhance' ? button('강화', 'enhance', chosen.uid, chosen.plus >= 15) : button('분해', 'dismantle', chosen.uid));
      return ledger(tabs, rows(list), itemDetail(ui, inv, c, chosen, equipped, false, '') + (action ? `<div class="detailActions">${action}</div>` : ''), 'forgeLedger');
    },
    shop: () => {
      const stock = DATA.shops[options.shop] || [];
      const buys = stock.map(({ mat, price }) => row(`<span class="itemName">${icon('icon.mat.' + mat)}<span>${esc(DATA.mats[mat].name)}<small>${price} G · 보유 ${c.mats[mat] || 0}</small></span></span>`, button('구매', 'buy', mat, c.gold < price)));
      const sells = bag.filter(it => !inv.slotOf(it) && !it.lock).map(it => row(`<span class="itemName" style="--rarity:${DATA.rarity[it.rar].col}">${itemIcon(it)}<span style="color:var(--rarity)">${itemName(it)}<small>${DATA.rarity[it.rar].name} · ${DATA.sellPrice(it)} G</small></span></span>`, button('판매', 'sell', it.uid)));
      return ledger('<h3>구매</h3>', rows(buys), '<h3>판매</h3>' + rows(sells), 'shopLedger');
    },
    journal: () => {
      const tracked = quest.tracked();
      const ids = Object.keys(c.quests).filter(id => definitions[id]).sort((x, y) => (!!definitions[y].main - !!definitions[x].main) || (c.quests[x].st === 'done') - (c.quests[y].st === 'done'));
      const chosen = ids.includes(panel.quest) ? panel.quest : (tracked && !tracked.offer && ids.find(id => definitions[id] === tracked.q)) || ids[0];
      panel.quest = chosen;
      const list = ids.map(id => {
        const q = definitions[id], st = c.quests[id];
        return pick(id === chosen, 'quest-pick', id, `${tracked?.q === q && !tracked.offer ? '◆ ' : ''}${esc(q.title)}<small>${st.st === 'done' ? '완료' : '진행 중'}</small>`, q.main ? '메인' : '서브');
      });
      const q = definitions[chosen], st = chosen && c.quests[chosen];
      const detail = q ? `<small class="eyebrow">${q.main ? '메인' : '서브'} 퀘스트 · ${esc(npcDefinition(q.giver)?.name || '')}</small><h3 class="detailName">${esc(q.title)}</h3>
        <p>${esc(st.st === 'done' ? q.done || q.desc : q.desc)}</p>
        <p class="objective">${st.st === 'done' ? '완료' : '목표 · ' + esc(quest.objective(q, st))}</p>
        <p class="sectionNote">보상 · ${esc(rewardText(q))}</p>` : '<p class="sectionNote">진행 중인 퀘스트가 없어요.</p>';
      const offer = tracked?.offer ? `<p class="sectionNote">${questType(tracked.q)} 다음 의뢰 · ${esc(tracked.q.title)} · ${esc(npcDefinition(tracked.q.giver).name)}</p>` : '';
      return ledger('<h3>기록</h3>' + offer, rows(list), detail, 'questLedger');
    },
    quest: () => {
      const q = definitions[options.id], st = quest.state(options.id);
      const text = options.kind === 'turnin' ? q.done : q.desc;
      return `<div class="ledger questOffer"><section class="itemDetail scroll"><small class="eyebrow">${q.main ? '메인' : '서브'} 의뢰</small><h3 class="detailName">${esc(q.title)}</h3><p>${esc(text)}</p><p class="objective">${esc(quest.objective(q, st))}</p><p class="sectionNote">보상 · ${esc(rewardText(q))}</p>
        <div class="detailActions">${options.kind === 'offer' ? button('수락', 'accept', options.id) : options.kind === 'turnin' ? button('완료 보고', 'turnin', options.id) : ''}</div></section></div>`;
    },
    skills: () => {
      const awake = panel.awake ?? app.sim.H.T;
      const keys = ['A', 'Q', 'W', 'E', 'R', 'P'].filter(k => app.sim.job.skills[k]);
      const chosen = keys.includes(panel.skill) ? panel.skill : keys[0];
      panel.skill = chosen;
      const hotkeys = { A: '1', Q: '2', W: '3', E: '4', R: '5', P: '패시브' };
      const list = keys.map(key => {
        const skill = app.sim.job.skills[key], level = app.sim.job.unlock[key] || 1;
        return pick(key === chosen, 'skill-pick', key, `<img class="itemIcon" data-skill-art="${key}" alt="">${esc(skill.name)}`,
          key !== 'P' && c.lv < level ? '잠김 · Lv.' + level : hotkeys[key]);
      }).join('');
      const skill = app.sim.job.skills[chosen], level = app.sim.job.unlock[chosen] || 1;
      const data = skillDisplay(app.sim, c, chosen, awake);
      const desc = skill.desc.replace('키보드 Q는', '키보드 2는');
      const facts = [['피해', data.damage ? '기본 ' + data.damage : '없음'], ['재사용', data.cooldown ? number(data.cooldown) + '초' : '—'],
        ['소모', skill.cost ? ui.job.resource + ' ' + skill.cost : '—'], ['해금', chosen === 'P' ? '패시브' : c.lv < level ? 'Lv.' + level + ' 필요' : 'Lv.' + level]];
      const gear = ITEM_RULES.equipped(c, app.sim.job).filter(it => it.legend);
      const modes = `<div class="skillMode" aria-label="스킬 상태">${[false, true].map(on =>
        `<button class="btn" aria-pressed="${awake === on}" data-act="skill-mode" data-id="${Number(on)}">${on ? '각성' : '일반'}</button>`).join('')}</div>`;
      return `<div class="ledger skillLedger"><section class="ledgerList scroll"><h3>${esc(ui.job.name)}의 전투 기술</h3>${modes}${list}</section>
        <section class="itemDetail scroll"><small class="eyebrow">${awake ? '각성' : '일반'} · ${chosen === 'P' ? '패시브' : '키 ' + hotkeys[chosen]}</small>
        <h3 class="detailName"><img class="itemIcon large" data-skill-art="${chosen}" alt="">${esc(skill.name)}</h3>
        <p>${esc(desc)}</p>${data.detail ? '<p class="sectionNote">' + esc(data.detail) + '</p>' : ''}
        <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
        <p class="sectionNote">${esc(AWAKEN_COMBAT[app.sim.job.id])} 기본 피해는 방어력·치명타·특수 효과 적용 전 추정치입니다.</p>
        <h4>현재 능력치</h4>${statsStrip(app.sim.liveStats(), ui.job.resource)}
        ${gear.length ? '<h4>장착 전설 효과</h4>' + gear.map(it => row(itemLabel(it) + '<small>' + esc(DATA.legend[it.legend].eff) + '</small>')).join('') : ''}</section></div>`;
    },
    achievements: () => {
      const items = listAchievements({ save: app.save, character: c });
      const earned = items.filter(a => a.unlocked).length;
      const cards = items.map(a => {
        const cls = ['achCard', a.special ? 'special' : '', a.unlocked ? 'unlocked' : 'locked'].filter(Boolean).join(' ');
        const date = a.unlockedAt ? new Date(a.unlockedAt).toLocaleDateString('ko-KR') : '';
        const badge = a.unlocked ? (date ? `획득 · ${date}` : '획득 완료') : '잠금';
        return `<article class="${cls}" data-ach="${esc(a.id)}">
          <div class="achHead"><span class="achCat">${esc(a.category)}</span><span class="achBadge">${esc(badge)}</span></div>
          <h3 class="achName">${esc(a.name)}</h3>
          <p class="achDesc">${esc(a.desc)}</p>
          ${!a.unlocked && a.hint ? `<small class="achHint">${esc(a.hint)}</small>` : ''}
        </article>`;
      }).join('');
      return `<div class="achWrap scroll">
        <div class="achSummary"><span>달성한 업적</span><b>${earned} / ${items.length}</b></div>
        <div class="achGrid">${cards}</div>
      </div>`;
    },
  };
  body.innerHTML = (['bag', 'forge', 'shop'].includes(type) ?
    `<div class="progressWallet"><b>${number(c.gold)} G</b><div>${materials}</div></div>` : '') + contents[type]();
  const art = body.querySelector('.equipmentArt');
  if (art) paintJobImage(art, ui.job, 'art', app.sim.H.T);
  for (const img of body.querySelectorAll('[data-skill-art]')) ui.paintSkill(img, img.dataset.skillArt, panel.awake ?? app.sim.H.T);
  paintMenu(sheet);
  body.querySelectorAll('.scroll').forEach((el, i) => { el.scrollTop = scrolls[i] || 0; });

  body.onclick = ev => {
    const el = ev.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const { act, id } = el.dataset, it = inv.byUid(+id);
    const flash = message => { if (message) ui.toast(message); };
    let result;
    if (act === 'inspect' && it) panel.item = it.uid;
    if (act === 'forge-mode') { panel.mode = id; panel.item = null; body.querySelectorAll('.scroll').forEach(el => { el.scrollTop = 0; }); }
    if (act === 'skill-mode') panel.awake = id === '1';
    if (act === 'skill-pick') panel.skill = id;
    if (act === 'quest-pick') panel.quest = id;
    if (act === 'recipe') panel.recipe = id;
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
