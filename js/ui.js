'use strict';
/* =========================================================
   UI — HUD, 메뉴(캐릭터·가방·스킬·제작·시스템), 실내/대화, 연출
   ========================================================= */
const UI = (() => {
  const $ = id => document.getElementById(id);
  const G = () => GAME.G;
  const currentJob = () => JOBS.of(G());
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SV = (d, s = 22, c = '#d8d0bc') => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="1.7" aria-hidden="true">${d}</svg>`;
  const BACK = SV('<path d="M15 5l-7 7 7 7"/>', 18);
  let panel = null, modal = null, isDirty = true, hudT = 0;
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const fmtStat = (k, v) => (DATA.statUnit[k] ? (Math.round(v * 10) / 10) + DATA.statUnit[k] : fmt(v));
  const iconOf = it => it.legend ? 'icon.legend.' + it.legend : 'icon.equip.' + DATA.bases[it.base].icon;
  const skIcon = (k, T) => currentJob().id !== JOBS.defaultId
    ? `icon.skill.${currentJob().id}.${k.toLowerCase()}_${T ? 't' : 'n'}`
    : k === 'A' ? 'icon.equip.weapon' : `icon.skill.${DATA.skills[k].icon}_${T ? 't' : 'n'}`;
  const rc = it => DATA.rarity[it.rar].col;

  // ---------------- HUD ----------------
  const POS = { A: [306, 688], Q: [206, 688], W: [229, 624], E: [289, 590], R: [358, 600], D: [258, 752], P: [196, 758], I: [232, 540], J: [86, 676] };
  function layout(job = currentJob()) {
    document.body.classList.toggle('ironblood', job.id === 'ironblood');
    document.body.classList.toggle('arca', job.id === 'arca');
    $('heroName').textContent = job.name;
    $('heroEpithet').textContent = job.epithet;
    $('por').alt = job.name;
    $('resourceName').textContent = job.resource;
    $('drainName').textContent = (job.id === 'arca' ? '▼ 초월 중 · ' : '▼ 해방 중 · ') + job.resource;
    for (const key of 'AQWER') $('b' + key).setAttribute('aria-label', job.skills[key].name);
    $('heroTitle').textContent = COUPON.title;
    const place = (el, [x, y], w, h) => { el.style.left = (x - w / 2) + 'px'; el.style.top = (y - h / 2) + 'px'; };
    place($('bA'), POS.A, 84, 84); place($('bQ'), POS.Q, 56, 56); place($('bW'), POS.W, 56, 56); place($('bE'), POS.E, 56, 56);
    place($('bR'), POS.R, 64, 64); place($('rPill'), [POS.R[0] - 2, POS.R[1] + 43], 52, 18); place($('lockTag'), [32, 32], 40, 30);
    place($('bD'), POS.D, 44, 44); place($('bP'), POS.P, 40, 40); place($('bI'), POS.I, 60, 60);
    let k = ''; for (const n of 'QWE') { const [x, y] = POS[n]; k += `<div class="key" style="left:${x + 14}px;top:${y + 14}px">${n}</div>`; }
    $('keys').innerHTML = k;
    $('pIco').src = ASSETS.url('icon.mat.potion');
  }
  function applyScale() { const s = G().settings.uiScale || 1; $('ctrl').style.transform = s === 1 ? '' : `scale(${s})`; }
  let lastT = null, lastCd = {};
  function hud(el) {
    const g = G(), H = GAME.H; if (!H) return;
    const T = H.T, job = currentJob();
    $('hpf').style.width = Math.max(0, g.hp / H.max * 100) + '%'; $('hpT').textContent = `${Math.max(0, Math.round(g.hp))}/${H.max}`;
    $('tgf').style.width = H.tg + '%'; $('tgT').textContent = H.tg | 0;
    $('lvT').textContent = 'Lv.' + g.lv; $('expf').style.width = (g.lv >= DATA.maxLv ? 100 : g.exp / DATA.expNeed(g.lv) * 100) + '%';
    $('stackTxt').textContent = job.id === 'arca' ? (H.stack && H.stackT > 0 ? `마력 공명 ×${H.stack} · 마법 +${H.stack * 5}%` : '') : job.id === 'ironblood' ? (H.guard > 0 ? (H.parry > 0 ? '정밀 방어' : '절대방벽') : '') : !T && H.stack ? `강자의 본능 ×${H.stack} (공속 +${H.stack * 5}%)` : '';
    const L = GAME.legendFlags(); $('drainV').textContent = '−' + GAME.awakenDrain(L).toFixed(1);
    document.body.classList.toggle('drain', T); document.body.classList.toggle('low', T && H.tg < 25);
    const rLock = !GAME.unlocked('R'); document.body.classList.toggle('locked', rLock);
    $('bR').classList.toggle('lock', rLock); $('rTxt').textContent = rLock ? '잠금' : T ? 'ON' : 'OFF';
    $('lockTag').innerHTML = `⛓<br>Lv.${job.unlock.R}`;
    if (lastT !== T || isDirty) {
      for (const k of 'QWE') $('b' + k).querySelector('img').src = ASSETS.url(qIconKey(k, T));
      $('por').src = ASSETS.url(job.portraits[T ? 1 : 0]); $('porBg').style.background = T ? (job.id === 'arca' ? '#392953' : '#2a0a0c') : '#14161c';
      const core = job.builds.find(b => L[b]);
      $('aIco').src = ASSETS.url(core ? 'icon.legend.' + core : skIcon('A', T)); $('rIco').src = ASSETS.url(L.eternal && !rLock ? 'icon.skill.eternal_r' : skIcon('R', job.id === 'arca' ? T : !rLock));
      lastT = T;
    }
    for (const k of 'QWE') {
      const b = $('b' + k), c = H.cd[k], lock = !GAME.unlocked(k), m = job.skills[k].cd * GAME.cdMul(k), on = c > .05;
      b.classList.toggle('lock', lock); if (lock) b.querySelector('.lk').innerHTML = `⛓<br>Lv.${job.unlock[k]}`;
      if (lastCd[k] && !on) { b.classList.remove('ready'); void b.offsetWidth; b.classList.add('ready'); } lastCd[k] = on;
      b.classList.toggle('oncd', on && !lock);
      if (on) { const cd = b.querySelector('.cd'); cd.style.setProperty('--p', (c / m * 100) + '%'); cd.textContent = c < 3 ? c.toFixed(1) : Math.ceil(c); }
    }
    $('pN').textContent = g.mats.potion || 0; $('bP').style.opacity = H.potCd > 0 ? .5 : 1;
    const it = GAME.nearInteract(); $('bI').classList.toggle('on', !!it); if (it) $('bIt').textContent = it.label.length > 6 ? it.label.split(' ').pop() : it.label;
    const safe = GAME.R.map && GAME.R.map.safe; $('bA').style.opacity = safe ? .45 : 1;
    if (isDirty) { quest(); dots(); isDirty = false; }
    mini(); signs();
    if (GAME.R.boss && !GAME.R.boss.dead) { const b = GAME.R.boss; $('bossF').style.width = Math.max(0, b.hp / b.max * 100) + '%'; $('bossBb').classList.toggle('rage', b.rage); $('bossName').textContent = '늑대왕 펜리' + (b.rage ? ' — 광폭' : '') + (b.ai && b.ai.phase === 2 ? ' · 2페이즈' : ''); }
  }
  function arcaAim(active) {
    $('aimHelp').hidden = !active;
    $('bQ').setAttribute('aria-pressed', String(active));
  }
  function qIconKey(k, T) {
    const L = GAME.legendFlags();
    if (k === 'Q') { if (L.thousand) return 'icon.skill.thousand_q'; if (L.moment && T) return 'icon.skill.moment_q'; if (L.cleave) return 'icon.skill.cleave_q'; }
    return skIcon(k, T);
  }
  function quest() {
    const t = QUEST.tracked(), el = $('qtrack');
    if (!t) { el.innerHTML = ''; return; }
    const g = DATA.npcs[t.q.giver];
    if (t.offer) el.innerHTML = `<div class="row"><span class="tag" style="background:#c9a253">새 의뢰</span><b style="font-size:12px">${esc(t.q.title)}</b></div><div class="xs" style="color:#c7c0ad">${esc(g.bld)}의 ${esc(g.name)}을(를) 찾아가세요</div>`;
    else { const done = t.s.n >= t.q.need && t.q.type !== 'collect' || (t.q.type === 'collect' && (G().mats[t.q.mat] || 0) >= t.q.need);
      el.innerHTML = `<div class="row"><span class="tag" style="background:${t.q.main ? '#3a2a14' : '#22303a'};color:#e8d49a">${t.q.main ? '메인' : t.q.repeat ? '반복' : '서브'}</span><b style="font-size:12px">${esc(t.q.title)}</b></div><div class="sm" style="color:${done ? '#9bd07a' : '#c7c0ad'}">${done ? '완료 — ' + esc(g.name) + '에게 보고' : esc(QUEST.objective(t.q, t.s))}</div>`; }
  }
  function dots() {
    const g = G(); const anyNew = g.inv.some(i => i.isNew);
    document.querySelector('#menu [data-m=bag]').classList.toggle('new', anyNew);
    document.querySelector('#menu [data-m=char]').classList.toggle('new', g.inv.some(i => i.isNew && i.rar >= 3));
  }
  // minimap
  let mm;
  function mini() {
    if (!mm) { mm = $('mm').getContext('2d'); mm.imageSmoothingEnabled = false; }
    const M = GAME.R.map, H = GAME.H; if (!M) return; const img = M.background || ASSETS.get(`map.${M.id}.ground`).img; const span = M.room ? 160 : 240;
    const s = 94 / span, ox = H.x - span / 2, oy = H.y - span / 2;
    mm.fillStyle = '#0e130f'; mm.fillRect(0, 0, 94, 94); if (img) { mm.globalAlpha = .9; if (M.room) mm.drawImage(img, -ox * s, -oy * s, M.w * s, M.h * s); else mm.drawImage(img, ox, oy, span, span, 0, 0, 94, 94); mm.globalAlpha = 1; }
    mm.fillStyle = 'rgba(8,8,12,.3)'; mm.fillRect(0, 0, 94, 94);
    for (const m of GAME.R.mons) { if (m.dead) continue; mm.fillStyle = m.boss ? '#ff3a2a' : m.rage ? '#ff7a2a' : m.elite ? '#c9a253' : '#d0402a'; const z = m.boss ? 5 : 3; mm.fillRect((m.x - ox) * s - z / 2, (m.y - oy) * s - z / 2, z, z); }
    if (M.room) {
      mm.fillStyle = '#efe7d2'; mm.fillRect((M.exit.x - ox) * s - 2, (M.exit.y - oy) * s - 2, 4, 4);
      mm.fillStyle = '#ffd27a'; mm.fillRect((M.npc.x - ox) * s - 2, (M.npc.y - oy) * s - 2, 4, 4);
    }
    for (const e of M.exits) { mm.fillStyle = '#efe7d2'; mm.fillRect((e.x + e.w / 2 - ox) * s - 2, (e.y + e.h / 2 - oy) * s - 2, 4, 4); }
    for (const d of M.doors) { const k = QUEST.npcMark(d.id); mm.fillStyle = k === '?' ? '#9bd07a' : k === '!' ? '#ffd27a' : '#8a8c94'; mm.fillRect((d.x + d.w / 2 - ox) * s - 2, (d.y - oy) * s - 2, 4, 4); }
    for (const n of M.nodes) if (n.type === 'chest' && !G().chests[n.id] && !n.hidden) { mm.fillStyle = '#c9a253'; mm.fillRect((n.x - ox) * s, (n.y - oy) * s, 2, 2); }
    if (M.boss) { mm.fillStyle = '#a01a10'; mm.save(); mm.translate((M.boss.x - ox) * s, (M.boss.y - oy) * s); mm.rotate(.785); mm.fillRect(-3, -3, 6, 6); mm.restore(); }
    mm.fillStyle = '#efe7d2'; mm.beginPath(); mm.moveTo(47, 42); mm.lineTo(51, 50); mm.lineTo(43, 50); mm.fill();
  }
  // door signs (town)
  const signEls = {};
  function signs() {
    const M = GAME.R.map; const cam = GAME.cam; const seen = new Set();
    if (M && M.doors) for (const d of M.doors) {
      const sx = (d.x + d.w / 2 - cam.x) * 390 / 234, sy = (d.y - 36 - cam.y) * 843.3 / 506;
      if (sx < -40 || sx > 430 || sy < 200 || sy > 760) continue; seen.add(d.id);
      let e = signEls[d.id]; if (!e) { e = signEls[d.id] = document.createElement('div'); e.className = 'lb sign'; $('labels').appendChild(e); }
      const mk = QUEST.npcMark(d.id); e.innerHTML = (mk === '!' ? '<span style="color:#ffd27a">! </span>' : mk === '?' ? '<span style="color:#9bd07a">? </span>' : '') + esc(d.name);
      e.style.left = sx + 'px'; e.style.top = sy + 'px';
    }
    for (const k of Object.keys(signEls)) if (!seen.has(k)) { signEls[k].remove(); delete signEls[k]; }
  }
  function mkLabel(x, y, t, c, icon) { const e = document.createElement('div'); e.className = 'lb ' + c; e.textContent = t; if (icon) { const im = document.createElement('img'); im.src = ASSETS.url(icon); im.alt = ''; im.className = 'lbi'; e.prepend(im); } $('labels').appendChild(e); return { e, x, y, t: 0, life: c === 'legend' ? 1.6 : (c === 'exp' || c === 'gold' || c === 'loot') ? 1.1 : .75 }; }
  function placeLabel(l, cam) { l.e.style.left = ((l.x - cam.x) * cam.zoom * 390 / 234) + 'px'; l.e.style.top = ((l.y - l.t * 24 - cam.y) * cam.zoom * 843.3 / 506) + 'px'; l.e.style.opacity = l.t > l.life - .25 ? Math.max(0, (l.life - l.t) / .25) : 1; }
  function placeHeroTitle(x, y, cam, dead) {
    const title = $('heroTitle');
    title.hidden = dead || !COUPON.visibleTitle(G());
    if (title.hidden) return;
    title.style.left = ((x - cam.x) * cam.zoom * 390 / GAME.LW) + 'px';
    title.style.top = ((y - cam.y) * cam.zoom * 843.3 / GAME.LH) + 'px';
  }
  let toastT; function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 1900); }
  function banner(title, sub) { const bi = $('bnIcon'); if (bi) bi.style.display = 'none'; $('bnTitle').textContent = title; $('bnSub').textContent = sub || ''; const b = $('banner'); b.classList.remove('go'); void b.offsetWidth; b.classList.add('go'); }
  function bigBanner(t, s, icon) { banner(t, s); const b = $('bnIcon'); if (b) { if (icon) { b.src = ASSETS.url(icon); b.style.display = 'inline-block'; } else b.style.display = 'none'; } }
  function onMapEnter(M) { $('mapName').textContent = M.name; $('mapSub').textContent = M.room ? '실내 · 안전 지역' : M.safe ? '안전 지역' : M.id === 'field' ? '권장 Lv.1–12' : M.id === 'cave' ? '권장 Lv.7–10' : ''; isDirty = true; }
  function awake(on) {
    if (on) { const f = $('flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); banner(currentJob().skills.R.name, 'AWAKENING'); document.body.classList.remove('rhint'); G().flags.rUsed = 1; }
    document.body.classList.toggle('awake', on); lastT = null;
  }
  function bossBar(m) { $('bossBar').classList.toggle('on', !!m); }
  function saved(r) { if (r === 'manual') toast('저장했어요'); }

  // ---------------- 공통: 패널 ----------------
  function open(html, cls = 'panel') { GAME.cancelArcaAim(); close(); const d = document.createElement('div'); d.className = cls; d.innerHTML = html; $('layer').appendChild(d); panel = d; return d; }
  function close() { if (panel) { panel.remove(); panel = null; } isDirty = true; }
  function head(title, sub, tabs, active) {
    return `<div class="phead"><button class="x" data-a="close" aria-label="닫기">${BACK}</button><div><h2>${esc(title)}</h2><div class="sub">${sub || ''}</div></div>
      ${tabs ? `<div class="tabs">${tabs.map(([k, n]) => `<button data-tab="${k}" class="${k === active ? 'on' : ''}">${n}</button>`).join('')}</div>` : ''}</div>`;
  }
  function itemTile(it, o = {}) {
    if (!it) return `<button class="slot empty" ${o.attr || ''}><div class="in">${esc(o.label || '')}</div></button>`;
    const leg = it.rar >= 4;
    return `<button class="slot ${leg ? 'leg' : ''} ${o.sel ? 'sel' : ''}" style="--rc:${rc(it)}" data-uid="${it.uid}" ${o.attr || ''} aria-label="${esc(it.name)}"><div class="in"><img class="px" src="${ASSETS.url(iconOf(it))}" alt=""></div>
      ${it.plus ? `<span class="pl">+${it.plus}</span>` : ''}${INV.slotOf(it) ? '<span class="e">E</span>' : ''}${it.isNew ? '<span class="nw"></span>' : ''}${it.lock ? '<span class="lt">🔒</span>' : ''}</button>`;
  }
  function matTile(k, n, need) {
    const m = DATA.mats[k], ok = need == null || n >= need;
    return `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;width:56px"><div class="slot" style="--rc:${m.col}"><div class="in"><img class="px" src="${ASSETS.url('icon.mat.' + k)}" alt="${esc(m.name)}"></div></div>
      <div class="xs" style="color:${ok ? '#c7c0ad' : '#e06a5a'};white-space:nowrap">${need == null ? esc(m.name) : `${n}/${need}`}</div></div>`;
  }
  function bind(root, map) {
    root.addEventListener('click', e => {
      const c = e.target.closest('[data-a=close]'); if (c && root.contains(c)) { close(); return; }
      for (const [sel, fn] of Object.entries(map)) { const el = e.target.closest(sel); if (el && root.contains(el)) { fn(el, e); return; } }
    });
  }

  // ---------------- 아이템 상세 시트 ----------------
  function itemSheet(host, it, ctx = {}) {
    host.querySelector('.sheet')?.remove(); if (!it) return;
    it.isNew = false;
    const st = GAME.itemStats(it), cmp = INV.compare(it), slot = INV.slotOf(it), R = DATA.rarity[it.rar];
    const lines = Object.entries(it.stats).map(([k, v]) => `<div class="row sm"><span class="muted">${DATA.statName[k]}</span><span style="margin-left:auto">${fmtStat(k, v * DATA.enhance.mul(it.plus))}</span></div>`).join('');
    const aff = it.affix.map(a => `<div class="row sm" style="color:#9ab0e0"><span>+ ${DATA.statName[a.k]}</span><span style="margin-left:auto">${fmtStat(a.k, a.v)}</span></div>`).join('');
    const diff = !slot ? cmp.rows.filter(r => Math.abs(r.d) > .05).map(r => `<span class="${r.d > 0 ? 'up' : 'dn'}" style="margin-right:8px">${DATA.statName[r.k]} ${r.d > 0 ? '▲' : '▼'}${fmtStat(r.k, Math.abs(r.d))}</span>`).join('') : '';
    let legend = '';
    if (it.legend) {
      const L = DATA.legend[it.legend], B = DATA.builds[L.build];
      const flags = GAME.legendFlags(); const after = { ...flags, [it.legend]: true };
      legend = `<div style="border:1px solid ${B.col};padding:8px;background:#16120c"><div class="row"><b style="color:${B.col};font-size:12px">빌드 · ${B.name}</b><span class="xs muted">${B.tag}</span>${L.set ? '<span class="tag" style="background:#6a5a32;color:#efe7d2;margin-left:auto">세트</span>' : ''}</div>
        <div class="sm" style="line-height:1.55;margin-top:4px">${esc(L.eff)}</div>
        ${!slot ? `<div class="xs" style="color:#ffd27a;margin-top:4px">장착하면 ${after[L.build] && after[L.build + '_s'] ? '빌드 완성 (2/2)' : '세트 1/2'} — ${esc(skillChangeText(it.legend) || L.eff)}</div>` : ''}</div>`;
    }
    const sheet = document.createElement('div'); sheet.className = 'sheet'; sheet.style.setProperty('--rc', R.col);
    sheet.innerHTML = `<div class="row"><span class="tag" style="background:${R.col}">${R.name}</span><b style="font-size:14px;color:#efe7d2">${esc(it.name)}${it.plus ? ' +' + it.plus : ''}</b><span class="xs muted" style="margin-left:auto">Lv.${it.lv} · ${DATA.slotName[it.slot]}</span><button class="x" data-a="shut" aria-label="닫기" style="width:30px;height:30px">✕</button></div>
      ${lines}${aff}${legend}
      ${!slot ? `<div class="xs" style="line-height:1.6">${cmp.cur ? '착용 중: ' + esc(cmp.cur.name) + (cmp.cur.plus ? ' +' + cmp.cur.plus : '') : '빈 슬롯에 장착'}<br>${diff || '<span class="muted">능력치 변화 없음</span>'}</div>` : ''}
      <div class="row" style="margin-top:4px;flex-wrap:wrap">
        ${ctx.sell ? `<button class="btn gold" data-a="sell" style="flex:1">판매 ${DATA.sellPrice(it)}G</button>` : slot ? `<button class="btn" data-a="uneq" style="flex:1">해제</button>` : `<button class="btn gold" data-a="eq" style="flex:1">장착</button>`}
        <button class="btn" data-a="lock">${it.lock ? '잠금 해제' : '잠금'}</button>
        ${!slot && !it.lock && !ctx.sell ? `<button class="btn" data-a="dis">분해</button>` : ''}
      </div>`;
    host.appendChild(sheet);
    sheet.addEventListener('click', e => {
      const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return; e.stopPropagation();
      if (a === 'shut') { sheet.remove(); return; }
      if (a === 'eq') { toast(INV.equip(it) ? `${it.name} 장착` : '이 직업은 장착할 수 없어요'); }
      if (a === 'uneq') INV.unequip(slot);
      if (a === 'lock') it.lock = !it.lock;
      if (a === 'dis') { const got = INV.dismantle([it]); toast('분해: ' + Object.entries(got).map(([k, n]) => `${DATA.mats[k].name} ${n}`).join(', ')); sheet.remove(); }
      if (a === 'sell') { const p = INV.sell(it); if (p) toast(`${p}G에 판매`); sheet.remove(); }
      ctx.refresh && ctx.refresh();
    });
  }
  function skillChangeText(leg) {
    return { eternal: '해방 유지가 훨씬 길어집니다', eternal_s: '해방 소모가 더 줄고 처치 시 투기 회복', thousand: '기본 공격 2연타, 파쇄권 → 백렬권', thousand_s: '15타마다 장풍', cleave: '파쇄권 붕괴 연장 + 관통 충격파', cleave_s: '충격파 3갈래', moment: '해방 중 파쇄권 → 찰나 처형', moment_s: '해방 직후 치명타 +30%' }[leg] || '';
  }

  // ---------------- 캐릭터 · 장비창 ----------------
  function openChar() {
    const { name, epithet, role, art } = currentJob();
    const subtitle = () => `${epithet} · ${role} · Lv.${G().lv}`;
    const d = open(head(name, subtitle(), [['eq', '장비'], ['st', '능력치']], 'eq') + `<div class="pbody" id="cb"></div>`);
    let tab = 'eq', sel = null;
    const draw = () => {
      const g = G(), s = GAME.STATS, b = GAME.buildInfo(), L = GAME.legendFlags();
      d.querySelector('.sub').textContent = subtitle();
      const slotBtn = (s, x, y) => { const it = g.eq[s] && INV.byUid(g.eq[s]); return `<div style="position:absolute;left:${x}px;top:${y}px">${itemTile(it, { label: DATA.slotName[s], attr: `data-slot="${s}"` })}</div>`; };
      const left = ['weapon', 'head', 'top', 'bottom', 'gloves'].map((k, i) => slotBtn(k, 12, 8 + i * 58)).join('');
      const right = ['shoes', 'neck', 'ring1', 'ring2'].map((k, i) => slotBtn(k, 326, 8 + i * 58)).join('');
      const metrics = b ? b.keys.map(([n, f]) => `<div style="padding:6px 8px;background:#121318;border:1px solid #2a2c34"><div class="xs muted">${n}</div><div style="font:15px monospace;color:#e8d49a">${f(b)}</div></div>`).join('') : '';
      const sets = b ? `${(L[b.id] ? 1 : 0) + (L[b.id + '_s'] ? 1 : 0)}/2` : '';
      const html = tab === 'eq' ? `
        <div style="position:relative;height:300px;background:radial-gradient(ellipse at 50% 55%,${b ? b.col + '55' : '#3a1012'} 0%,#1e0a0c 40%,transparent 72%)">
          <img src="${ASSETS.url(art)}" alt="${esc(name)} 원화" class="char-art">
          ${left}${right}
          <div style="position:absolute;left:236px;top:206px;width:84px;height:92px;background:#0c0d11;border:1px solid ${b ? b.col : '#3a3d46'};display:flex;flex-direction:column;align-items:center"><canvas id="mini" width="80" height="80" class="px" style="width:80px;height:80px"></canvas><div class="xs" style="color:#e8d49a;margin-top:-6px">인게임 외형</div></div>
        </div>
        <div style="padding:8px 14px;display:flex;flex-direction:column;gap:8px">
          <div class="row"><span style="width:8px;height:8px;background:${b ? b.col : '#5a5e66'};transform:rotate(45deg)"></span><b style="font-size:14px">${b ? esc(b.name) : '기본 외형'}</b><span class="sm" style="color:#d08a5a">${b ? esc(b.tag) + (b.partial ? ' (핵심 무기 없음)' : '') : '전설 장비 없음'}</span>${b ? `<span class="sm muted" style="margin-left:auto">세트 <b style="color:${b.full ? '#9bd07a' : '#e8d49a'}">${sets}</b>${b.full ? ' 완성' : ''}</span>` : ''}</div>
          ${b ? `<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px">${metrics}</div>` : `<div class="sm muted">전설 장비를 장착하면 스킬의 작동 방식이 바뀌고 빌드가 생깁니다. 펜리의 송곳니로 대장간에서 제작하거나 펜리·상자에서 얻을 수 있어요.</div>`}
          <div class="row" style="gap:6px">${g.presets.map((p, i) => `<div style="flex:1;border:1px solid #2a2c34;padding:4px;display:flex;flex-direction:column;gap:3px"><div class="xs" style="color:#c7c0ad">${esc(p.name)} ${p.eq ? '' : '<span class="muted">(비어 있음)</span>'}</div><div class="row" style="gap:3px"><button class="btn" style="height:28px;font-size:11px;flex:1;padding:0" data-a="pl" data-i="${i}" ${p.eq ? '' : 'disabled'}>장착</button><button class="btn" style="height:28px;font-size:11px;flex:1;padding:0" data-a="ps" data-i="${i}">저장</button></div></div>`).join('')}</div>
          <div class="row"><b style="font-size:13px">가방</b><span class="xs muted">${g.inv.length}/60 · ${fmt(g.gold)}G</span><button class="chip" style="margin-left:auto" data-a="sort">정렬</button></div>
        </div>
        <div class="grid" id="grid">${INV.sorted(g.inv.filter(i => !INV.slotOf(i))).map(it => itemTile(it, { sel: sel === it.uid })).join('')}${Array.from({ length: Math.max(0, 12 - g.inv.length) }, () => itemTile(null)).join('')}</div><div style="height:220px"></div>`
        : statsHtml(s);
      const title = COUPON.visibleTitle(g);
      d.querySelector('#cb').innerHTML = (title ? `<div class="char-title earned-title">${esc(title)}</div>` : '') + html;
      const mini = d.querySelector('#mini'); if (mini) drawMini(mini);
      if (sel) itemSheet(d, INV.byUid(sel), { refresh: () => { draw(); } });
    };
    bind(d, {
      '[data-tab]': el => { tab = el.dataset.tab; d.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b === el)); sel = null; draw(); },
      '[data-a=sort]': () => { INV.sortBag(); draw(); },
      '[data-a=pl]': el => { const r = INV.loadPreset(+el.dataset.i); toast(r || `${G().presets[+el.dataset.i].name} 장착`); draw(); },
      '[data-a=ps]': el => { INV.savePreset(+el.dataset.i); toast(`현재 장비를 ${G().presets[+el.dataset.i].name}에 저장했어요`); draw(); },
      '[data-uid]': el => { sel = +el.dataset.uid; draw(); },
      '[data-slot]': el => { const s = el.dataset.slot, uid = G().eq[s]; if (uid) { sel = uid; draw(); } else toast(`${DATA.slotName[s]} 슬롯이 비어 있어요`); },
    });
    draw();
  }
  function statsHtml(s) {
    const job = currentJob();
    const ls = GAME.liveStats();
    const rows = [['체력', fmt(s.hp)], ['공격력', fmt(s.atk) + (GAME.H.T ? ` → ${fmt(ls.atk)} (해방)` : '')], ['방어력', fmt(s.def) + ` (받는 피해 −${Math.round(100 - 10000 / (100 + s.def))}%)`],
      ['치명타 확률', (Math.round(s.crit * 10) / 10) + '%'], ['치명타 피해', Math.round(s.critDmg) + '%'], ['공격 속도', '+' + Math.round(s.aspd) + '%'], ['이동 속도', '+' + Math.round(s.move) + '%'], [job.resource + ' 획득', '+' + Math.round(s.tgRegen) + '%'],
      ['각성 효과', job.awakenStats]];
    const g = G();
    return `<div style="padding:14px;display:flex;flex-direction:column;gap:2px">${rows.map(([a, b]) => `<div class="row" style="padding:7px 0;border-bottom:1px solid #1e2028;font-size:13px"><span class="muted">${a}</span><span style="margin-left:auto;text-align:right">${b}</span></div>`).join('')}
      <div class="sm muted" style="margin-top:12px;line-height:1.7">경험치 ${fmt(g.exp)} / ${fmt(DATA.expNeed(g.lv))} · 처치 ${fmt(g.stats.kills || 0)} · 사망 ${g.stats.deaths || 0} · 펜리 처치 ${g.boss.fenriKills || 0} · 플레이 ${Math.floor((g.playTime || 0) / 60)}분</div></div>`;
  }
  function drawMini(c) {
    const x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.clearRect(0, 0, 80, 80);
    const f = GAME.heroFrame(true);
    if (f) x.drawImage(f.img, f.sx, f.sy, f.sw, f.sh, 40 - f.px, 78 - f.py, f.sw, f.sh);
  }

  // ---------------- 가방 ----------------
  function openBag(initialTab = 'eq') {
    const d = open(head('가방', '', [['eq', '장비'], ['mat', '재료']], initialTab) + `<div class="pbody" id="bb"></div>`);
    let tab = initialTab, filt = 'all', sel = null;
    const F = { all: () => true, weapon: i => i.slot === 'weapon', armor: i => ['head', 'top', 'bottom', 'gloves', 'shoes'].includes(i.slot), acc: i => ['neck', 'ring'].includes(i.slot), legend: i => i.rar >= 4 };
    const draw = () => {
      const g = G(); d.querySelector('.sub').textContent = `${g.inv.length}/60 · ${fmt(g.gold)}G`;
      let html = '';
      if (tab === 'eq') {
        const list = INV.sorted(g.inv.filter(F[filt]));
        html = `<div class="row" style="padding:8px 12px;flex-wrap:wrap;gap:6px">${[['all', '전체'], ['weapon', '무기'], ['armor', '방어구'], ['acc', '장신구'], ['legend', '전설']].map(([k, n]) => `<button class="chip ${filt === k ? 'on' : ''}" data-f="${k}">${n}</button>`).join('')}
          <button class="chip" data-a="bulk" style="margin-left:auto">일반·고급 일괄 분해</button></div>
          <div class="grid">${list.map(it => itemTile(it, { sel: sel === it.uid })).join('')}${Array.from({ length: Math.max(0, 18 - list.length) }, () => itemTile(null)).join('')}</div><div style="height:240px"></div>`;
      } else {
        html = `<div style="padding:10px 14px;display:flex;flex-direction:column;gap:8px">${g.coupon?.box ? `<div class="row" style="padding:10px;border:1px solid #574125;gap:10px">
          <div style="flex:1"><b>${COUPON.boxName} ×1</b><div class="xs muted">Lv.${COUPON.boxLevel}부터 개봉</div></div>
          <button class="btn gold" data-a="legend-box" ${g.lv < COUPON.boxLevel ? 'disabled' : ''}>선택</button></div>` : ''}${Object.keys(DATA.mats).map(k => { const m = DATA.mats[k], n = g.mats[k] || 0;
          return `<div class="row" style="border-bottom:1px solid #1e2028;padding:6px 0">${matTile(k, n)}<div style="flex:1"><div class="row"><b style="font-size:13px">${esc(m.name)}</b><span style="margin-left:auto;font:14px monospace">×${n}</span></div><div class="xs muted" style="line-height:1.5">${esc(m.desc)}</div></div>${m.use ? `<button class="btn" data-use="${k}" ${n ? '' : 'disabled'}>사용</button>` : ''}</div>`; }).join('')}</div>`;
      }
      d.querySelector('#bb').innerHTML = html;
      if (sel && tab === 'eq') itemSheet(d, INV.byUid(sel), { refresh: draw });
    };
    bind(d, {
      '[data-tab]': el => { tab = el.dataset.tab; d.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b === el)); sel = null; draw(); },
      '[data-f]': el => { filt = el.dataset.f; draw(); },
      '[data-a=bulk]': () => { const list = G().inv.filter(i => i.rar <= 1 && !i.lock && !INV.slotOf(i)); if (!list.length) return toast('분해할 일반·고급 장비가 없어요'); confirmBox(`일반·고급 장비 ${list.length}개를 분해할까요? (잠금·착용 장비 제외)`, () => { const got = INV.dismantle(list); toast('분해: ' + Object.entries(got).map(([k, n]) => `${DATA.mats[k].name} ${n}`).join(', ')); draw(); }); },
      '[data-a=legend-box]': openLegendBox,
      '[data-use]': el => { GAME.useMat(el.dataset.use); draw(); },
      '[data-uid]': el => { sel = +el.dataset.uid; draw(); },
    });
    draw();
  }
  function openLegendBox() {
    const g = G();
    if (!g.coupon?.box || g.lv < COUPON.boxLevel) return;
    const d = open(head(COUPON.boxName, currentJob().name + '의 전설 빌드 무기 1개 선택') + `<div class="pbody" style="padding:14px;display:flex;flex-direction:column;gap:8px">
      ${COUPON.choices().map(k => {
        const gear = DATA.legend[k];
        return `<button class="opt" data-legend="${k}" style="align-items:center;padding:10px;text-align:left">
          <img src="${ASSETS.url('icon.legend.' + k)}" alt="" width="40" height="40" class="px">
          <span><b style="color:#ffd27a">${esc(gear.name)}</b><br><span class="xs muted">${esc(gear.eff)}</span></span>
        </button>`;
      }).join('')}
      <button class="btn" data-a="box-back">가방으로 돌아가기</button>
    </div>`);
    bind(d, {
      '[data-a=box-back]': () => openBag('mat'),
      '[data-legend]': el => {
        const key = el.dataset.legend;
        confirmBox(`${DATA.legend[key].name}을(를) 받으시겠어요?`, async () => {
          const error = await COUPON.openBox(key);
          if (error) return toast(error);
          toast(`${DATA.legend[key].name} 획득`);
          if (d.isConnected) openBag('eq');
        });
      },
    });
  }

  function confirmBox(text, ok) {
    const m = document.createElement('div'); m.className = 'modal'; m.innerHTML = `<div class="card" style="border-color:#3a3d46"><div style="font-size:14px;line-height:1.6">${esc(text)}</div><div class="row" style="width:100%"><button class="btn" style="flex:1" data-n>취소</button><button class="btn gold" style="flex:1" data-y>확인</button></div></div>`;
    $('layer').appendChild(m); m.querySelector('[data-n]').onclick = () => m.remove(); m.querySelector('[data-y]').onclick = () => { m.remove(); ok(); };
  }

  // ---------------- 스킬 트리 ----------------
  function openJobSkills(job) {
    const flags = GAME.legendFlags();
    open(head(job.name + ' 스킬', job.epithet + ' · ' + job.resource) + `<div class="pbody" style="padding:12px 14px">
      ${Object.entries(job.skills).map(([key, skill]) => {
        const level = job.unlock[key] || 1, locked = key !== 'P' && !GAME.unlocked(key);
        return `<div class="row" style="align-items:flex-start;gap:10px;padding:9px 0;border-bottom:1px solid #2a2c34">
          <img class="px" width="40" height="40" src="${ASSETS.url(skIcon(key, GAME.H.T))}" alt="">
          <div><b>${key} · ${esc(skill.name)}</b> <span class="xs muted">${locked ? 'Lv.' + level + ' 해금' : esc(skill.kind)}${skill.cd ? ' · ' + skill.cd + '초' : ''}</span>
          <div class="sm muted" style="margin-top:3px;line-height:1.45">${esc(skill.desc)}</div></div>
        </div>`;
      }).join('')}
      <div style="margin-top:12px"><b>전설 빌드</b>${job.builds.map(id => `<div style="margin-top:6px">
        <span style="color:#ffd27a">${esc(DATA.legend[id].name)}</span> <span class="xs muted">${flags[id] ? (flags[id + '_s'] ? '세트 활성' : '핵심 활성') : '미장착'}</span>
        <div class="xs muted">${esc(DATA.legend[id].eff)}</div></div>`).join('')}</div>
    </div>`);
  }
  function openSkill() {
    if (currentJob().id !== JOBS.defaultId) return openJobSkills(currentJob());
    const d = open(head('스킬', '기본 · 각성 · 전설 변형') + `<div class="pbody" id="sb"></div>`);
    let sel = 'Q';
    const NODES = [ // key, x, y, base, variant(legend key)
      ['P', 195, 40], ['A', 60, 140], ['Q', 150, 140], ['W', 240, 140], ['E', 330, 140], ['R', 195, 250],
      ['A+', 60, 250, 'A', 'thousand', '천수 2연타'], ['Q+1', 100, 350, 'Q', 'thousand', '백렬권'], ['Q+2', 195, 350, 'Q', 'cleave', '붕천 파쇄권'], ['Q+3', 290, 350, 'Q', 'moment', '찰나 처형'], ['R+', 330, 250, 'R', 'eternal', '영겁의 해방']];
    const LINKS = [['P', 'A'], ['P', 'Q'], ['P', 'W'], ['P', 'E'], ['Q', 'R'], ['W', 'R'], ['A', 'A+'], ['Q', 'Q+1'], ['Q', 'Q+2'], ['Q', 'Q+3'], ['R', 'R+'], ['E', 'R+']];
    const info = k => {
      const n = NODES.find(n => n[0] === k); const base = n[3] || k, S = DATA.skills[base], L = GAME.legendFlags();
      if (n[4]) { const lg = DATA.legend[n[4]]; return { name: n[5], icon: n[4] === 'eternal' ? 'icon.skill.eternal_r' : base === 'A' ? 'icon.legend.thousand' : `icon.skill.${n[4]}_q`, active: !!L[n[4]], need: lg.name, desc: lg.eff, kind: '전설 변형' }; }
      const unl = base === 'P' || base === 'A' || GAME.unlocked(base);
      return { name: S.name, icon: k === 'A' ? 'icon.equip.weapon' : `icon.skill.${S.icon}_${GAME.H.T ? 't' : 'n'}`, active: unl, unlockLv: DATA.unlock[base], desc: S.desc, kind: S.kind, S, base };
    };
    const draw = () => {
      const ln = LINKS.map(([a, b]) => { const A = NODES.find(n => n[0] === a), B = NODES.find(n => n[0] === b); const on = info(b).active; return `<line x1="${A[1]}" y1="${A[2]}" x2="${B[1]}" y2="${B[2]}" stroke="${on ? '#c9a253' : '#2e3038'}" stroke-width="${on ? 2 : 1.5}" ${B[4] ? 'stroke-dasharray="4 4"' : ''}/>`; }).join('');
      const nodes = NODES.map(n => { const I = info(n[0]); const v = !!n[4];
        return `<button data-k="${n[0]}" aria-label="${esc(I.name)}" style="position:absolute;left:${n[1] - 28}px;top:${n[2] - 28}px;width:56px;height:56px;padding:0;border:2px solid ${sel === n[0] ? '#efe7d2' : I.active ? (v ? '#c9a253' : '#6a6e78') : '#2e3038'};border-radius:${v ? '4px' : '50%'};background:#0b0c10;overflow:hidden;${v ? 'transform:rotate(45deg)' : ''}">
          <img class="px" src="${ASSETS.url(I.icon)}" alt="" style="width:48px;height:48px;${v ? 'transform:rotate(-45deg)' : ''};${I.active ? '' : 'filter:grayscale(1) brightness(.4)'}"></button>
          <div class="xs" style="position:absolute;left:${n[1] - 50}px;top:${n[2] + 32}px;width:100px;text-align:center;color:${I.active ? '#c7c0ad' : '#5a5e66'}">${esc(I.name)}${!I.active && I.unlockLv ? ` · Lv.${I.unlockLv}` : ''}</div>`; }).join('');
      const I = info(sel), S = I.S, gm = S && S.mult ? DATA.skillGrow(I.base, G().lv) : 1;
      const det = `<div style="margin:0 14px;padding:12px;border:1px solid #2a2c34;background:#111217;display:flex;flex-direction:column;gap:6px">
        <div class="row"><b style="font-size:15px">${esc(I.name)}</b><span class="xs muted">${esc(I.kind)}</span><span class="sm" style="margin-left:auto;color:${I.active ? '#9bd07a' : '#e06a5a'}">${I.active ? (I.need ? '장비 효과 적용 중' : '사용 가능') : I.need ? '필요: ' + esc(I.need) : `Lv.${I.unlockLv} 해금`}</span></div>
        <div class="sm" style="line-height:1.6">${esc(I.desc)}</div>
        ${S && S.mult ? `<div class="row sm" style="gap:14px;flex-wrap:wrap"><span>피해 <b>${Math.round(S.mult * gm * 100)}%</b></span>${S.cd ? `<span>재사용 <b>${S.cd}초</b> <span class="muted">(해방 중 ${I.base === 'E' ? S.cd : S.cd * .75}초)</span></span>` : ''}${S.range ? `<span>범위 <b>${S.range}</b></span>` : ''}${I.base !== 'A' && I.base !== 'P' ? `<span class="muted">레벨 보정 +${Math.round((gm - 1) * 100)}%</span>` : ''}</div>` : ''}
        ${I.base === 'Q' ? `<div class="xs" style="color:#d08a5a">장비 변화: ${['thousand', 'cleave', 'moment'].filter(k => GAME.legendFlags()[k]).map(k => DATA.legend[k].name).join(', ') || '없음'}</div>` : ''}</div>`;
      d.querySelector('#sb').innerHTML = `<div style="position:relative;height:410px;margin-top:6px"><svg width="390" height="410" style="position:absolute;inset:0" aria-hidden="true">${ln}</svg>${nodes}</div>${det}<div style="height:30px"></div>`;
    };
    bind(d, { '[data-k]': el => { sel = el.dataset.k; draw(); } });
    draw();
  }

  // ---------------- 대장간 작업대 ----------------
  function openForge(fromNpc) {
    const recipes = currentJob().recipes;
    const atSmith = fromNpc || (GAME.R.map && GAME.R.map.id === 'town');
    const d = open(head('대장간 작업대', atSmith ? '제작 · 강화 · 분해' : '<span style="color:#e06a5a">마을에서만 제작·강화할 수 있어요 (목록 보기)</span>', [['craft', '제작'], ['enh', '강화'], ['dis', '분해']], 'craft') + `<div class="pbody" id="fb"></div>`);
    let tab = 'craft', rsel = recipes[0].id, isel = null, dsel = new Set(), msg = '';
    const draw = () => {
      const g = G(); let html = '';
      if (tab === 'craft') {
        const r = recipes.find(x => x.id === rsel), c = INV.canCraft(r);
        const out = r.out.legend ? DATA.legend[r.out.legend] : null;
        const icon = r.out.legend ? 'icon.legend.' + r.out.legend : (r.out.base === '*' ? skIcon('A', false) : 'icon.equip.' + DATA.bases[r.out.base].icon);
        html = `<div style="padding:12px 14px;background:linear-gradient(#1a1410,#0c0d11);border-bottom:1px solid #2a2c34">
          <div class="row" style="justify-content:center;gap:6px;flex-wrap:wrap">${Object.entries(r.cost).map(([k, n]) => matTile(k, g.mats[k] || 0, n)).join('')}
            <div style="display:flex;flex-direction:column;align-items:center;width:56px"><div style="font:700 13px monospace;color:${g.gold >= r.gold ? '#e8c060' : '#e06a5a'};height:52px;display:flex;align-items:center">${r.gold}G</div><div class="xs muted">${fmt(g.gold)}</div></div>
            <div style="font-size:20px;color:#c9a253;align-self:center">→</div>
            <div class="slot ${out ? 'leg' : ''}" style="--rc:${out ? '#c9a253' : DATA.rarity[r.out.rar].col};align-self:center"><div class="in"><img class="px" src="${ASSETS.url(icon)}" alt=""></div></div></div>
          <div style="text-align:center;margin-top:8px"><b style="font-size:15px;color:${out ? '#ffd27a' : '#efe7d2'}">${esc(r.name)}</b><div class="sm muted">${out ? `전설 · 빌드 ${DATA.builds[out.build].name}${out.set ? ' (세트)' : ' (핵심)'}` : `${DATA.rarity[r.out.rar].name} · Lv.${g.lv} · 추가 옵션 무작위`}</div>
            ${out ? `<div class="sm" style="line-height:1.55;margin-top:4px;color:#e6dfcc">${esc(out.eff)}</div>` : ''}</div>
          <div class="row" style="margin-top:10px"><button class="btn gold" style="flex:1" data-a="craft" ${c.ok && atSmith ? '' : 'disabled'}>${atSmith ? (c.ok ? '제작' : esc(c.why)) : '마을 대장간에서 제작 가능'}</button></div>
          ${msg ? `<div class="sm" style="text-align:center;margin-top:6px;color:#9bd07a">${msg}</div>` : ''}</div>
          <div style="padding:8px 12px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px">${recipes.map(x => { const ok = INV.canCraft(x).ok; return `<button data-r="${x.id}" class="opt" style="padding:8px;${x.id === rsel ? 'border-color:#c9a253' : ''}"><span class="sm" style="color:${x.legend ? '#ffd27a' : '#e6dfcc'};text-align:left;flex:1">${esc(x.name)}</span><span class="xs" style="color:${g.lv < x.lv ? '#e06a5a' : ok ? '#9bd07a' : '#8a8c94'}">${g.lv < x.lv ? 'Lv.' + x.lv : ok ? '가능' : ''}</span></button>`; }).join('')}</div><div style="height:30px"></div>`;
      } else if (tab === 'enh') {
        const it = isel && INV.byUid(isel);
        let top = `<div class="sm muted" style="text-align:center;padding:30px 0">아래에서 강화할 장비를 고르세요</div>`;
        if (it) { const c = INV.enhanceCost(it), st = GAME.itemStats(it); const m0 = DATA.enhance.mul(it.plus), m1 = DATA.enhance.mul(it.plus + 1);
          top = `<div class="row" style="justify-content:center;gap:14px">${itemTile(it)}<div style="font-size:20px;color:#c9a253">→</div><div style="font:700 22px monospace;color:#ffd27a">+${it.plus + 1}</div></div>
            <div style="text-align:center;margin-top:6px"><b>${esc(it.name)}</b> <span class="muted sm">+${it.plus}</span></div>
            <div style="display:flex;flex-direction:column;gap:2px;margin:8px auto;width:250px">${Object.entries(it.stats).map(([k, v]) => `<div class="row sm"><span class="muted">${DATA.statName[k]}</span><span style="margin-left:auto">${fmtStat(k, v * m0)} → <b class="up">${fmtStat(k, v * m1)}</b></span></div>`).join('')}</div>
            <div class="row sm" style="justify-content:center;gap:12px;flex-wrap:wrap"><span>성공률 <b style="color:${c.rate >= .8 ? '#9bd07a' : c.rate >= .5 ? '#e8d49a' : '#e06a5a'}">${Math.round(c.rate * 100)}%</b></span><span style="color:${g.gold >= c.gold ? '' : '#e06a5a'}">${c.gold}G</span><span style="color:${(g.mats.iron || 0) >= c.iron ? '' : '#e06a5a'}">철 ${c.iron}</span>${c.stones ? `<span>강화석 ${c.stones}</span>` : ''}${c.ess ? `<span style="color:${(g.mats.ess || 0) >= c.ess ? '' : '#e06a5a'}">정수 ${c.ess}</span>` : ''}</div>
            <div class="xs muted" style="text-align:center;margin-top:4px">실패해도 장비는 사라지지 않고 재료만 소모돼요</div>
            <div class="row" style="margin-top:8px"><button class="btn gold" style="flex:1" data-a="enh" ${atSmith ? '' : 'disabled'}>${atSmith ? '강화' : '마을 대장간에서 강화 가능'}</button></div>`; }
        html = `<div style="padding:12px 14px;background:linear-gradient(#1a1410,#0c0d11);border-bottom:1px solid #2a2c34;min-height:220px">${top}${msg ? `<div style="text-align:center;margin-top:6px;font-weight:700;color:${msg.includes('성공') ? '#9bd07a' : '#e06a5a'}">${msg}</div>` : ''}</div>
          <div class="grid">${INV.sorted(g.inv).map(x => itemTile(x, { sel: x.uid === isel })).join('')}</div><div style="height:30px"></div>`;
      } else {
        const list = [...dsel].map(INV.byUid).filter(Boolean); const got = {};
        for (const it of list) for (const [k, n] of Object.entries(DATA.dismantle(it.rar))) if (n) got[k] = (got[k] || 0) + n + Math.floor(it.plus / 3);
        html = `<div style="padding:12px 14px;background:linear-gradient(#1a1410,#0c0d11);border-bottom:1px solid #2a2c34">
          <div class="sm" style="text-align:center">${list.length ? `${list.length}개 선택 → ` + (Object.entries(got).map(([k, n]) => `${DATA.mats[k].name} ${n}`).join(', ') || '재료 없음') : '분해할 장비를 여러 개 고르세요 (착용·잠금 장비 제외)'}</div>
          <div class="row" style="margin-top:8px"><button class="btn" data-a="dclr">선택 해제</button><button class="btn gold" style="flex:1" data-a="dgo" ${list.length && atSmith ? '' : 'disabled'}>${atSmith ? '분해' : '마을 대장간에서 분해 가능'}</button></div>${msg ? `<div class="sm" style="text-align:center;margin-top:6px;color:#9bd07a">${msg}</div>` : ''}</div>
          <div class="grid">${INV.sorted(g.inv.filter(i => !INV.slotOf(i) && !i.lock)).map(x => itemTile(x, { sel: dsel.has(x.uid) })).join('')}</div><div style="height:30px"></div>`;
      }
      d.querySelector('#fb').innerHTML = html;
    };
    bind(d, {
      '[data-tab]': el => { tab = el.dataset.tab; msg = ''; d.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b === el)); draw(); },
      '[data-r]': el => { rsel = el.dataset.r; msg = ''; draw(); },
      '[data-a=craft]': () => { const r = INV.craft(recipes.find(x => x.id === rsel)); msg = r.err || `제작 완료: ${r.it.name}`; if (r.it && r.it.rar >= 4) bigBanner('전설 장비 제작', r.it.name, iconOf(r.it)); draw(); },
      '[data-a=enh]': () => { const it = INV.byUid(isel); const r = INV.enhance(it); msg = r.err || (r.ok ? `강화 성공! +${it.plus}` : '강화 실패…'); if (r.ok) flashOk(); draw(); },
      '[data-a=dclr]': () => { dsel.clear(); draw(); },
      '[data-a=dgo]': () => { const got = INV.dismantle([...dsel].map(INV.byUid).filter(Boolean)); dsel.clear(); msg = '분해: ' + Object.entries(got).map(([k, n]) => `${DATA.mats[k].name} ${n}`).join(', '); draw(); },
      '[data-uid]': el => { const u = +el.dataset.uid; if (tab === 'enh') { isel = u; msg = ''; } else if (tab === 'dis') { dsel.has(u) ? dsel.delete(u) : dsel.add(u); msg = ''; } draw(); },
    });
    draw();
  }
  function flashOk() { const f = $('flash'); f.style.background = 'radial-gradient(circle,rgba(255,220,140,.5),transparent 70%)'; f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); setTimeout(() => f.style.background = '', 500); }

  // ---------------- 건물 실내 · NPC ----------------
  function openBuilding(id) {
    const N = DATA.npcs[id];
    const portrait = ASSETS.get(N.portrait);
    const d = open(`<div style="position:absolute;inset:0;background:#08080b"></div>
      <div style="position:absolute;left:0;right:0;top:0;height:470px;background:url(${ASSETS.url('scene.' + id)}) center/cover no-repeat;image-rendering:pixelated"></div>
      <div style="position:absolute;left:0;right:0;top:0;height:470px;background:linear-gradient(rgba(0,0,0,.35),transparent 30%,transparent 60%,#0c0d11)"></div>
      <div class="phead" style="position:relative;border:0"><button class="x" data-a="close" aria-label="나가기" style="background:rgba(10,10,14,.7)">${BACK}</button><div class="sh"><h2>${esc(N.bld)}</h2><div class="sub" style="color:#e6dfcc">마을 · 안전 지역</div></div></div>
      <img class="npc-portrait" src="${ASSETS.url(N.portrait)}" alt="${esc(N.name)}" style="position:absolute;left:14px;top:220px;width:${portrait.src === 'file' ? 180 : 150}px;height:auto;max-height:225px;object-fit:contain;filter:drop-shadow(0 4px 8px #000)">
      <div class="dlg" id="dlg"></div>`, 'panel');
    let view = 'root', qid = null;
    const draw = () => {
      const el = d.querySelector('#dlg'), qs = QUEST.forNpc(id);
      let text = N.hello, opts = '';
      if (view === 'root') {
        opts = qs.map(x => { const q = DATA.quests[x.id]; const mk = x.kind === 'turnin' ? '<span class="mk" style="color:#9bd07a">?</span>' : x.kind === 'offer' ? '<span class="mk" style="color:#ffd27a">!</span>' : '<span class="mk muted">…</span>';
          return `<button class="opt" data-q="${x.id}">${mk}<b>${esc(q.title)}</b><span class="xs muted" style="margin-left:auto">${x.kind === 'turnin' ? '보고' : x.kind === 'offer' ? '의뢰' : '진행 중'}</span></button>`; }).join('');
        const locked = Object.entries(DATA.quests).filter(([k, q]) => q.giver === id && !QUEST.state(k) && QUEST.lockedReason(k)).map(([k, q]) => `<div class="xs muted" style="padding:2px 4px">🔒 ${esc(q.title)} — ${QUEST.lockedReason(k)}</div>`).join('');
        if (N.forge) opts += `<button class="opt" data-a="forge"><span class="mk">⚒</span><b>제작 · 강화 · 분해</b></button>`;
        if (N.shop) opts += `<button class="opt" data-a="shop"><span class="mk">◆</span><b>거래하기</b></button>`;
        opts += locked + `<button class="opt" data-a="close"><span class="mk">←</span><b>나가기</b></button>`;
      } else if (view === 'quest') {
        const q = DATA.quests[qid], s = QUEST.state(qid), kind = qs.find(x => x.id === qid)?.kind;
        const rw = q.reward; const rwTxt = [rw.exp || rw.expLv ? `경험치 ${rw.exp || rw.expLv * G().lv}` : '', rw.gold ? `${rw.gold}G` : '', ...(rw.mats ? Object.entries(rw.mats).map(([k, n]) => `${DATA.mats[k].name} ×${n}`) : []), rw.item ? `${DATA.rarity[rw.item.rar].name} ${DATA.bases[JOBS.itemFor(currentJob(), rw.item).base].name}` : ''].filter(Boolean).join(' · ');
        if (kind === 'turnin') { text = JOBS.questText(currentJob(), q, 'done'); opts = `<button class="opt" data-a="complete" style="border-color:#9bd07a"><span class="mk" style="color:#9bd07a">✓</span><b>완료 보고</b><span class="xs" style="margin-left:auto;color:#e8d49a">${esc(rwTxt)}</span></button>`; }
        else if (kind === 'offer') { text = JOBS.questText(currentJob(), q, 'desc'); opts = `<div class="xs" style="color:#e8d49a">목표: ${esc(QUEST.objective(q, null))} · 보상: ${esc(rwTxt)}</div><button class="opt" data-a="accept" style="border-color:#c9a253"><span class="mk" style="color:#ffd27a">!</span><b>수락</b></button>`; }
        else { text = JOBS.questText(currentJob(), q, 'desc'); opts = `<div class="sm" style="color:#c7c0ad">진행: ${esc(QUEST.objective(q, s))}</div>`; }
        opts += `<button class="opt" data-a="back"><span class="mk">←</span><b>돌아가기</b></button>`;
      } else if (view === 'shop') {
        const items = DATA.shops[N.shop];
        text = '무엇을 드릴까요? 팔 장비가 있으면 아래에서 골라 주세요.';
        opts = items.map(s => `<button class="opt" data-buy="${s.mat}" data-p="${s.price}"><img src="${ASSETS.url('icon.mat.' + s.mat)}" alt="" style="width:32px;height:32px"><b>${esc(DATA.mats[s.mat].name)}</b><span class="xs muted">보유 ${G().mats[s.mat] || 0}</span><span style="margin-left:auto;color:#e8c060">${s.price}G</span></button>`).join('')
          + `<button class="opt" data-a="sellv"><span class="mk">◇</span><b>장비 판매</b><span class="xs muted" style="margin-left:auto">${fmt(G().gold)}G</span></button><button class="opt" data-a="back"><span class="mk">←</span><b>돌아가기</b></button>`;
      } else if (view === 'sell') {
        text = '판매할 장비를 고르세요. (착용·잠금 장비는 팔 수 없어요)';
        opts = `<div class="grid" style="max-height:220px;overflow-y:auto;touch-action:pan-y">${INV.sorted(G().inv.filter(i => !INV.slotOf(i) && !i.lock)).map(it => itemTile(it)).join('') || '<div class="sm muted">팔 수 있는 장비가 없어요</div>'}</div><button class="opt" data-a="shop"><span class="mk">←</span><b>돌아가기</b></button>`;
      }
      el.innerHTML = `<div class="row"><b style="color:#e8d49a;font-size:14px">${esc(N.name)}</b></div><div class="txt">${esc(text)}</div><div style="display:flex;flex-direction:column;gap:6px">${opts}</div>`;
    };
    bind(d, {
      '[data-q]': el => { qid = el.dataset.q; view = 'quest'; draw(); },
      '[data-a=accept]': () => { QUEST.accept(qid); view = 'root'; draw(); },
      '[data-a=complete]': () => { if (QUEST.complete(qid)) { view = 'root'; draw(); } else toast('아직 조건을 채우지 못했어요'); },
      '[data-a=back]': () => { view = 'root'; draw(); },
      '[data-a=forge]': () => { openForge(true); },
      '[data-a=shop]': () => { view = 'shop'; draw(); },
      '[data-a=sellv]': () => { view = 'sell'; draw(); },
      '[data-buy]': el => { if (INV.buy(el.dataset.buy, +el.dataset.p)) toast(`${DATA.mats[el.dataset.buy].name} 구매`); else toast('골드가 부족해요'); draw(); },
      '[data-uid]': el => { const it = INV.byUid(+el.dataset.uid); itemSheet(d, it, { sell: true, refresh: draw }); },
    });
    draw();
  }

  // ---------------- 시스템 메뉴 ----------------
  function openSys() {
    const d = open(head('메뉴', SAVE.isDev() ? '<span style="color:#ffb0e0">개발자 모드 — 일반 저장과 분리됨</span>' : '', [['q', '퀘스트'], ['set', '설정'], ['save', '저장']], 'q') + `<div class="pbody" id="sy"></div>`);
    let tab = 'q';
    const draw = () => {
      const g = G(), s = g.settings; let html = '';
      if (tab === 'q') {
        const act = Object.entries(g.quests).filter(([k, v]) => v.st === 'active'), done = Object.entries(g.quests).filter(([k, v]) => v.st === 'done');
        const card = ([k, v]) => { const q = DATA.quests[k], rw = q.reward;
          return `<div style="border:1px solid ${g.track === k ? '#c9a253' : '#2a2c34'};padding:10px;display:flex;flex-direction:column;gap:4px"><div class="row"><span class="tag" style="background:${q.main ? '#3a2a14' : '#22303a'};color:#e8d49a">${q.main ? '메인' : q.repeat ? '반복' : '서브'}</span><b style="font-size:13px">${esc(q.title)}</b><span class="xs muted" style="margin-left:auto">${esc(DATA.npcs[q.giver].name)}</span></div>
            <div class="sm" style="color:#c7c0ad">${esc(QUEST.objective(q, v))}</div>
            <div class="row" style="gap:6px">${rw.gold ? `<span class="xs" style="color:#e8c060">${rw.gold}G</span>` : ''}${rw.exp || rw.expLv ? `<span class="xs" style="color:#b8d0ff">EXP ${rw.exp || rw.expLv * g.lv}</span>` : ''}${rw.mats ? Object.entries(rw.mats).map(([m, n]) => `<img src="${ASSETS.url('icon.mat.' + m)}" alt="${DATA.mats[m].name}" style="width:24px;height:24px"><span class="xs">×${n}</span>`).join('') : ''}${rw.item ? `<img src="${ASSETS.url('icon.equip.' + DATA.bases[JOBS.itemFor(currentJob(), rw.item).base].icon)}" alt="" style="width:24px;height:24px"><span class="xs" style="color:${DATA.rarity[rw.item.rar].col}">${DATA.rarity[rw.item.rar].name}</span>` : ''}
            ${v.st === 'active' ? `<button class="chip" style="margin-left:auto" data-track="${k}">${g.track === k ? '추적 중' : '추적'}</button>` : ''}</div></div>`; };
        const nxt = QUEST.tracked();
        html = `<div style="padding:12px 14px;display:flex;flex-direction:column;gap:8px">${nxt && nxt.offer ? `<div class="sm" style="color:#ffd27a">새 의뢰: ${esc(nxt.q.title)} — ${esc(DATA.npcs[nxt.q.giver].bld)}</div>` : ''}<b class="sm muted">진행 중</b>${act.map(card).join('') || '<div class="sm muted">진행 중인 퀘스트가 없어요</div>'}<b class="sm muted" style="margin-top:8px">완료</b>${done.map(([k]) => `<div class="sm muted">✓ ${esc(DATA.quests[k].title)}${g.quests[k].times > 1 ? ' ×' + g.quests[k].times : ''}</div>`).join('') || '<div class="sm muted">—</div>'}</div>`;
      } else if (tab === 'set') {
        const seg = (k, opts) => `<div class="row" style="gap:0">${opts.map(([v, n]) => `<button class="chip ${s[k] === v ? 'on' : ''}" data-set="${k}" data-v="${v}">${n}</button>`).join('')}</div>`;
        html = `<div style="padding:12px 14px;display:flex;flex-direction:column;gap:2px">${[['피해량 표시', seg('dmgNum', [[1, '켬'], [0, '끔']])], ['화면 진동', seg('shake', [[1, '켬'], [0, '끔']])], ['실내 환경음', seg('ambient', [[1, '켬'], [0, '끔']])], ['칭호 표시', seg('showTitle', [[1, '켬'], [0, '끔']])], ['버튼 크기', seg('uiScale', [[.9, '작게'], [1, '보통'], [1.1, '크게']])]]
          .map(([a, b]) => `<div class="row" style="padding:10px 0;border-bottom:1px solid #1e2028"><span style="font-size:14px">${a}</span><span style="margin-left:auto">${b}</span></div>`).join('')}
          <form class="coupon-form">
            <b>쿠폰 등록</b>
            ${g.coupon ? '<div class="sm muted">이 저장 슬롯에서 등록 완료</div>' : `<div class="row">
              <input id="couponInput" name="code" type="text" aria-label="쿠폰 코드" placeholder="쿠폰 코드" required maxlength="80" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done">
              <button class="btn gold" type="submit">등록</button>
            </div>`}
            <output class="sm" role="status"></output>
          </form>
          <div class="xs muted" style="margin-top:10px;line-height:1.6">배경음·효과음은 아직 구현되지 않았어요. 그래픽 품질 설정과 스킬 버튼 위치 변경도 다음 버전 항목입니다.</div></div>`;
      } else {
        html = `<div style="padding:12px 14px;display:flex;flex-direction:column;gap:10px">
          <div class="sm muted">자동 저장: 30초마다, 지역 이동·레벨업·퀘스트·제작·장비 변경 시. ${SAVE.isDev() ? '<b style="color:#ffb0e0">지금은 개발자 저장 슬롯을 쓰고 있어요.</b>' : ''}</div>
          <button class="btn gold" data-a="save">지금 저장</button>
          <button class="btn" data-a="roster">캐릭터 선택으로 돌아가기</button>
          <div class="row"><button class="btn" style="flex:1" data-a="exp">JSON 내보내기</button><button class="btn" style="flex:1" data-a="imp">JSON 불러오기</button></div>
          <div id="io"></div>
          <button class="btn" data-a="dev">${SAVE.isDev() ? '개발자 모드 끄기 (일반 저장으로)' : '개발자 모드 켜기 (별도 저장)'}</button>
          <button class="btn" data-a="wipe" style="color:#e06a5a">${SAVE.isDev() ? '개발자 데이터 초기화' : '처음부터 다시 시작'}</button></div>`;
      }
      d.querySelector('#sy').innerHTML = html;
    };
    d.addEventListener('submit', async event => {
      const form = event.target;
      if (!form.matches('.coupon-form')) return;
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      if (!button || button.disabled) return;
      button.disabled = true;
      const error = await COUPON.redeem(form.elements.code.value);
      if (error) {
        form.querySelector('output').textContent = error;
        button.disabled = false;
        return;
      }
      if (form.isConnected) {
        draw();
        d.querySelector('.coupon-form output').textContent = '쿠폰 보상을 받았어요. 선택 상자는 가방 → 재료에 있어요.';
      }
      toast('쿠폰 보상 획득');
    });
    bind(d, {
      '[data-tab]': el => { tab = el.dataset.tab; d.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b === el)); draw(); },
      '[data-track]': el => { G().track = el.dataset.track; isDirty = true; draw(); },
      '[data-set]': el => { const k = el.dataset.set; G().settings[k] = +el.dataset.v; if (k === 'ambient') { if (G().settings.ambient && GAME.R.map?.room) INTERIORS.unlockSound(); GAME.syncRoomSound(); } applyScale(); SAVE.auto('settings'); draw(); },
      '[data-a=save]': () => { toast(SAVE.write('manual') ? '저장했어요' : '저장하지 못했어요. 다른 화면의 변경이나 저장 공간을 확인해 주세요.'); },
      '[data-a=roster]': () => {
        if (SAVE.write('manual')) MAIN.showRoster();
        else toast('저장하지 못했어요. 저장 상태를 확인해 주세요.');
      },
      '[data-a=exp]': () => { const j = SAVE.exportJson(); const io = d.querySelector('#io');
        try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([j], { type: 'application/json' })); a.download = `pixelrpg_save_Lv${G().lv}.json`; a.click(); } catch (e) {}
        io.innerHTML = `<div class="xs muted">다운로드가 막힌 환경이면 아래 내용을 복사해 보관하세요.</div><textarea readonly>${esc(j)}</textarea><button class="btn" data-a="copy">복사</button>`; },
      '[data-a=copy]': () => { const t = d.querySelector('textarea'); t.select(); try { navigator.clipboard.writeText(t.value).then(() => toast('복사했어요'), () => toast('직접 선택해 복사하세요')); } catch (e) { toast('직접 선택해 복사하세요'); } },
      '[data-a=imp]': () => { d.querySelector('#io').innerHTML = `<input type="file" accept=".json,application/json" id="imf" style="font-size:12px"><div class="xs muted">또는 JSON을 붙여 넣기</div><textarea id="imt"></textarea><button class="btn gold" data-a="impgo">불러오기 (다시 시작됨)</button>`;
        d.querySelector('#imf').onchange = e => { const f = e.target.files[0]; if (f) f.text().then(t => d.querySelector('#imt').value = t); }; },
      '[data-a=impgo]': () => { const err = SAVE.importJson(d.querySelector('#imt').value); if (err) toast(err); else { toast('불러왔어요 — 다시 시작합니다'); setTimeout(() => location.reload(), 600); } },
      '[data-a=dev]': () => { SAVE.write('switch'); MAIN.setMode(!SAVE.isDev()); },
      '[data-a=wipe]': () => confirmBox(SAVE.isDev() ? '개발자 데이터를 지울까요?' : '모든 진행을 지우고 처음부터 시작할까요? (되돌릴 수 없어요)', () => { SAVE.wipe(); location.reload(); }),
    });
    draw();
  }

  // ---------------- 개발자 패널 ----------------
  function openDev() {
    const d = open(head('개발자 모드', '테스트 데이터는 일반 저장과 분리돼요') + `<div class="pbody" style="padding:12px 14px;display:flex;flex-direction:column;gap:8px" id="dv"></div>`);
    const draw = () => {
      const g = G();
      d.querySelector('#dv').innerHTML = `
        <div class="row"><span>레벨</span><input id="lvIn" type="number" min="1" max="50" value="${g.lv}" style="width:70px;height:36px;font-size:16px;background:#08080b;color:#e6dfcc;border:1px solid #3a3d46"><button class="btn" data-a="lv">적용</button></div>
        <div class="row" style="flex-wrap:wrap;gap:6px"><span style="width:100%">적 소환</span>${['pup', 'wolf', 'shade', 'alpha'].map(k => `<button class="chip" data-sp="${k}">${DATA.mons[k].name}</button>`).join('')}<button class="chip" data-a="boss">펜리 소환 (사냥터로 이동)</button></div>
        <div class="row" style="flex-wrap:wrap;gap:6px"><button class="chip" data-a="tg">투기 100</button><button class="chip" data-a="heal">체력 회복</button><button class="chip" data-a="gold">골드 +2000</button><button class="chip" data-a="mats">재료 +20</button></div>
        <div class="row" style="flex-wrap:wrap;gap:6px"><span style="width:100%">전설 장비 지급</span>${currentJob().builds.flatMap(k => [k, k + '_s']).map(k => `<button class="chip" data-lg="${k}">${esc(DATA.legend[k].name)}</button>`).join('')}</div>
        <div class="row"><span>타격감</span><div class="row" style="gap:0;margin-left:auto"><button class="chip ${g.settings.fx === 1 ? 'on' : ''}" data-fx="1">v1 (이전)</button><button class="chip ${g.settings.fx !== 1 ? 'on' : ''}" data-fx="2">v2</button></div></div>
        <div class="row"><span>스킬 전체 해금 (레벨 무시)</span><button class="chip ${g.devAll ? 'on' : ''}" data-a="all" style="margin-left:auto">${g.devAll ? '켬' : '끔'}</button></div>
        <div class="xs muted" style="line-height:1.6">에셋 상태: ${ASSETS.report().filter(r => r.src === 'file').length}개 외부 파일 적용 · ${ASSETS.report().filter(r => r.src !== 'file').length}개 임시/대체</div>`;
    };
    bind(d, {
      '[data-a=lv]': () => { const v = Math.max(1, Math.min(50, +d.querySelector('#lvIn').value || 1)); G().lv = v; G().exp = 0; GAME.calcStats(); G().hp = GAME.H.max; toast('Lv.' + v); isDirty = true; draw(); },
      '[data-sp]': el => { close(); GAME.dev.spawn(el.dataset.sp, el.dataset.sp === 'alpha' ? 10 : Math.max(1, G().lv)); },
      '[data-a=boss]': () => { close(); GAME.dev.boss(); },
      '[data-a=tg]': () => { GAME.dev.tg(); toast('투기 100'); },
      '[data-a=heal]': () => { G().hp = GAME.H.max; toast('회복'); },
      '[data-a=gold]': () => { G().gold += 2000; toast('+2000G'); },
      '[data-a=mats]': () => { for (const k of Object.keys(DATA.mats)) G().mats[k] = (G().mats[k] || 0) + 20; toast('재료 +20'); },
      '[data-lg]': el => { G().inv.push(GAME.makeItem({ legend: el.dataset.lg })); toast(DATA.legend[el.dataset.lg].name + ' 지급'); isDirty = true; },
      '[data-fx]': el => { G().settings.fx = +el.dataset.fx; draw(); },
      '[data-a=all]': () => { G().devAll = !G().devAll; draw(); },
    });
    draw();
  }

  // ---------------- 연출 · 모달 ----------------
  function levelUp(lv, unl) {
    banner(`LEVEL ${lv}`, '레벨 업'); toast(`Lv.${lv} — 체력·공격력·방어력 상승, 스킬 위력 +3.5%`);
    isDirty = true;
    if (!unl) return;
    if (unl === 'R' && currentJob().id === 'hanma') return awakenUnlock();
    const S = currentJob().skills[unl];
    const m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = `<div class="card"><div class="xs" style="letter-spacing:3px;color:#c9a253">새 스킬 해금</div><img class="px" src="${ASSETS.url(skIcon(unl, false))}" alt="" style="width:96px;height:96px;border:2px solid #c9a253"><b style="font-size:20px">${esc(S.name)}</b><div class="sm" style="line-height:1.6;color:#c7c0ad">${esc(S.desc)}</div><div class="xs muted">${unl} 버튼에서 사용할 수 있어요</div><button class="btn gold" style="width:100%">확인</button></div>`;
    $('layer').appendChild(m); modal = m; m.querySelector('button').onclick = () => { m.remove(); modal = null; };
  }
  function awakenUnlock() {
    const m = document.createElement('div'); m.className = 'modal'; m.style.background = 'radial-gradient(circle at 50% 45%,rgba(120,10,10,.55),rgba(4,2,4,.95) 70%)';
    m.innerHTML = `<div class="card" style="border-color:#c02a1a;background:#140808">
      <div class="xs" style="letter-spacing:5px;color:#ff8a4a">AWAKENING UNLOCKED</div>
      <div style="position:relative;width:120px;height:120px"><img class="px" src="${ASSETS.url('icon.skill.r_t')}" alt="" style="width:120px;height:120px;filter:drop-shadow(0 0 18px #ff3a1a)"></div>
      <b style="font-size:24px;font-family:'Gowun Batang',serif;color:#ffd27a">귀신이 깨어났다</b>
      <div class="sm" style="line-height:1.7;color:#e6dfcc">이제 <b>R · 귀신의 해방</b>을 쓸 수 있어요.<br>누르면 변신, 다시 누르면 해제되는 <b>켜기/끄기</b> 기술입니다.</div>
      <div class="xs" style="line-height:1.7;color:#c7c0ad;text-align:left;width:100%;border-top:1px solid #3a1414;padding-top:8px">· 투기 15 이상에서 발동, 변신 중 초당 5 소모<br>· 공격력 +50% · 공속 +30% · 이속 +20% · 받는 피해 −25%<br>· 일반 상태에서 때리고 처치해 투기를 모으세요</div>
      <button class="btn gold" style="width:100%">해방을 시험해 본다</button></div>`;
    $('layer').appendChild(m); modal = m;
    const f = $('flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
    m.querySelector('button').onclick = () => { m.remove(); modal = null; document.body.classList.add('rhint'); if (GAME.H.tg < 30) GAME.H.tg = 60; toast('빛나는 R 버튼을 눌러 보세요'); };
  }
  function questDone(q, exp, r) { banner('퀘스트 완료', q.title); }
  function death() {
    const m = document.createElement('div'); m.className = 'modal'; m.style.background = 'rgba(20,0,0,.8)';
    m.innerHTML = `<div class="card" style="border-color:#6a1a1a;background:#0e0808"><b style="font-size:26px;font-family:'Gowun Batang',serif;color:#e06a5a">쓰러졌다</b><div class="sm muted" style="line-height:1.6">마을의 신전에서 다시 깨어납니다.<br>가진 골드의 10%를 잃어요. 장비와 경험치는 그대로예요.</div><button class="btn gold" style="width:100%">마을에서 부활</button></div>`;
    $('layer').appendChild(m); modal = m; m.querySelector('button').onclick = () => { m.remove(); modal = null; GAME.respawn(); };
  }

  function tick(el) { hudT += el; if (hudT > .05) { hudT = 0; hud(); } SAVE.auto('tick'); }
  return {
    layout, applyScale, arcaAim, tick, toast, banner, bigBanner, onMapEnter, awake, bossBar, saved, mkLabel, placeLabel, placeHeroTitle, levelUp, questDone, death, openBuilding,
    openChar, openBag, openSkill, openForge, openSys, openDev, close,
    dirty: () => { isDirty = true; }, blocking: () => !!panel || !!modal, paused: () => !!panel || !!modal,
  };
})();
