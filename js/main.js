'use strict';
/* 부트·입력·타이틀 */
const INPUT = { jx: 0, jy: 0, joyId: null, hold: false, keys: {} };
const MAIN = (() => {
  const $ = id => document.getElementById(id);
  const MODE_KEY = 'pxrpg3.mode';
  function fit() { const s = Math.min(innerWidth / 390, innerHeight / 844); $('stage').style.transform = `scale(${s})`; }
  function showRoster() {
    const url = new URL(location.href);
    for (const key of ['auto', 'job']) url.searchParams.delete(key);
    location.href = url.href;
  }
  function setMode(dev) {
    try { localStorage.setItem(MODE_KEY, dev ? 'dev' : 'play'); } catch (e) {}
    const url = new URL(location.href);
    url.searchParams.delete('dev');
    url.searchParams.delete('auto');
    url.searchParams.delete('job');
    location.href = url.href;
  }
  function initInput(job) {
    const st = $('stage');
    const local = e => { const r = st.getBoundingClientRect(), s = r.width / 390; return [(e.clientX - r.left) / s, (e.clientY - r.top) / s]; };
    const J = [86, 676];
    const moveJoy = ([x, y]) => { let dx = x - J[0], dy = y - J[1]; const d = Math.hypot(dx, dy), m = 40; if (d > m) { dx *= m / d; dy *= m / d; } INPUT.jx = dx / m; INPUT.jy = dy / m; $('knob').style.transform = `translate(${dx}px,${dy}px)`; };
    const z = $('joyZone');
    z.addEventListener('pointerdown', e => { INPUT.joyId = e.pointerId; z.setPointerCapture(e.pointerId); moveJoy(local(e)); });
    z.addEventListener('pointermove', e => { if (e.pointerId === INPUT.joyId) moveJoy(local(e)); });
    const end = e => { if (e.pointerId === INPUT.joyId) { INPUT.joyId = null; INPUT.jx = INPUT.jy = 0; $('knob').style.transform = ''; } };
    z.addEventListener('pointerup', end); z.addEventListener('pointercancel', end); z.addEventListener('lostpointercapture', end);
    const btn = (id, k) => { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); b.classList.add('p'); if (k === 'A') INPUT.hold = true; GAME.press(k); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => b.addEventListener(t, () => { b.classList.remove('p'); if (k === 'A') INPUT.hold = false; })); };
    btn('bA', 'A');
    if (job.id === 'arca') {
      $('bQ').addEventListener('pointerdown', event => {
        event.preventDefault();
        GAME.toggleArcaAim();
      });
      $('g').addEventListener('pointerdown', event => {
        if (!GAME.arcaTargeting) return;
        event.preventDefault();
        const bounds = event.currentTarget.getBoundingClientRect();
        GAME.castArcaAim((event.clientX - bounds.left) / bounds.width * GAME.LW,
          (event.clientY - bounds.top) / bounds.height * GAME.LH);
      });
    } else btn('bQ', 'Q');
    btn('bW', 'W'); btn('bE', 'E'); btn('bR', 'R'); btn('bD', 'D'); btn('bP', 'P'); btn('bI', 'I');
    addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      INPUT.keys[e.key] = 1;
      const m = { z: 'A', Z: 'A', ' ': 'A', q: 'Q', Q: 'Q', w: 'W', W: 'W', e: 'E', E: 'E', r: 'R', R: 'R', Shift: 'D', f: 'I', F: 'I', Enter: 'I', '1': 'P' }[e.key];
      if (e.key === 'Escape') { GAME.cancelArcaAim(); UI.close(); return; }
      if (e.key === 'c' || e.key === 'C') { UI.openChar(); return; } if (e.key === 'i' || e.key === 'I' || e.key === 'b' || e.key === 'B') { UI.openBag(); return; } if (e.key === 'k' || e.key === 'K') { UI.openSkill(); return; }
      if (m && !e.repeat) { GAME.press(m); if (m === 'A') INPUT.hold = true; }
      if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.preventDefault();
    });
    addEventListener('keyup', e => { INPUT.keys[e.key] = 0; if (['z', 'Z', ' '].includes(e.key)) INPUT.hold = false; });
    addEventListener('blur', () => { GAME.cancelArcaAim(); INPUT.keys = {}; INPUT.hold = false; INPUT.jx = INPUT.jy = 0; });
    document.querySelectorAll('#menu button').forEach(b => b.addEventListener('click', () => ({ char: UI.openChar, bag: UI.openBag, skill: UI.openSkill, forge: () => UI.openForge(false), sys: UI.openSys })[b.dataset.m]()));
    $('devBtn').addEventListener('click', () => UI.openDev());
    document.addEventListener('gesturestart', e => e.preventDefault());
    document.addEventListener('touchmove', e => { if (!e.target.closest('.pbody,.grid,textarea')) e.preventDefault(); }, { passive: false });
    addEventListener('contextmenu', e => e.preventDefault());
    const resumeRoomAudio = () => {
      if (GAME.R.map?.room && GAME.G.settings.ambient) INTERIORS.unlockSound();
    };
    document.addEventListener('pointerdown', resumeRoomAudio, { capture: true, passive: true });
    document.addEventListener('keydown', resumeRoomAudio, { capture: true });
    document.addEventListener('visibilitychange', () => {
      GAME.syncRoomSound();
      if (document.hidden && GAME.G) SAVE.write('hide');
    });
  }
  function title(hasSave, migrated) {
    return new Promise(res => {
      const t = document.createElement('div'); t.id = 'title';
      t.innerHTML = `<div class="bg" style="background-image:url(${ASSETS.url('scene.title')})"></div>
        <div class="story"><p>오래전, 이름 없는 용사가 세계를 삼키려던 고룡을 쓰러뜨렸다.</p><p>그 피가 스민 땅 아래 심연은 봉인되었고, 사람들은 전설을 잊었다.</p><p>수백 년이 흐른 지금 — 봉인이 갈라지고, 늑대들이 울기 시작했다.</p><p style="color:#ffd27a">그리고 새로운 모험가가 잿빛 갈대 마을에 닿는다.</p></div>
        <div class="logo">픽셀 대륙 RPG</div><div style="position:relative;font-size:11px;letter-spacing:3px;color:#a7a294;margin-bottom:10px">CHRONICLES OF THE ABYSS</div>
        ${hasSave ? `<button class="btn gold bt" data-c>${SAVE.isDev() ? '개발자 모드로 계속' : '이어하기'}</button>` : ''}
        <button class="btn ${hasSave ? '' : 'gold'} bt" data-n>모험 시작</button>
        ${migrated ? '<div class="xs" style="position:relative;color:#c7c0ad">이전 버전 저장을 찾았어요 — 골드·물약을 이어받습니다</div>' : ''}
        <button class="btn bt" data-s style="height:30px;font-size:11px;opacity:.7">프롤로그 건너뛰기</button>`;
      $('stage').appendChild(t);
      const ps = t.querySelectorAll('.story p'); ps.forEach((p, i) => setTimeout(() => p.classList.add('on'), 400 + i * 1400));
      t.querySelector('[data-s]').onclick = () => ps.forEach(p => p.classList.add('on'));
      const go = v => { t.remove(); res(v); };
      t.querySelector('[data-c]')?.addEventListener('click', () => go('continue'));
      t.querySelector('[data-n]').onclick = () => go('new');
    });
  }
  function chooseJob(mode, slots) {
    return new Promise(resolve => {
      const roster = document.createElement('section');
      roster.id = 'roster';
      roster.innerHTML = `<h2>캐릭터 선택</h2><div class="roster-grid">${Object.values(JOBS.catalog).map(job => {
        const saved = slots[job.id];
        const disabled = !job.playable || (mode === 'continue' ? !saved : !!saved);
        const label = !job.playable ? '준비 중' : saved ? `Lv.${saved.lv} · 저장됨` : '새 캐릭터';
        return `<button class="roster-card" data-job="${job.id}" ${disabled ? 'disabled' : ''}>
          ${job.playable ? `<img src="${ASSETS.url(job.art)}" alt="">` : ''}
          <b>${job.name}</b><span>${job.role}</span><small>${label}</small></button>`;
      }).join('')}</div>
      <p class="sm muted">${mode === 'new' ? '진행 중인 캐릭터는 이어하기에서 선택할 수 있어요.' : '이어갈 캐릭터의 저장 슬롯을 선택하세요.'}</p>
      <button class="btn" data-roster-back>돌아가기</button>`;
      $('stage').appendChild(roster);
      roster.addEventListener('click', event => {
        const target = event.target.closest('button');
        if (!target || target.disabled) return;
        roster.remove();
        resolve(target.dataset.job || null);
      });
    });
  }
  async function boot() {
    fit(); addEventListener('resize', fit);
    let dev = false; try { dev = localStorage.getItem(MODE_KEY) === 'dev'; } catch (e) {}
    if (new URLSearchParams(location.search).get('dev') === '1') dev = true;
    SAVE.setDev(dev); document.body.classList.toggle('dev', dev);
    await ASSETS.load(p => $('loadBar').style.width = (p * 100) + '%');
    $('load').remove();
    const params = new URLSearchParams(location.search);
    const auto = params.get('auto'); // 자동 테스트용: ?auto=new|continue&job=ironblood
    let id = JOBS.get(params.get('job'))?.playable ? params.get('job') : JOBS.defaultId;
    let g;
    if (auto === 'new' || auto === 'continue') {
      SAVE.select(id);
      g = (auto === 'continue' && SAVE.load()) || SAVE.fresh();
    } else {
      const slots = Object.fromEntries(Object.values(JOBS.catalog).filter(job => job.playable)
        .map(job => [job.id, SAVE.load(job.id)]));
      let mode;
      do {
        mode = await title(Object.values(slots).some(Boolean), SAVE.hasOld());
        id = await chooseJob(mode, slots);
      } while (!id);
      SAVE.select(id);
      g = mode === 'continue' ? slots[id] : SAVE.fresh();
    }
    const job = JOBS.of(g);
    UI.layout(job); initInput(job);
    await GAME.start(g);
    if (!g.inv.length && !g.flags.starterGiven) {
      const it = GAME.makeItem({ base: job.weapon, rar: 0, lv: 1 });
      it.name = job.starter; it.isNew = false; g.inv.push(it);
      INV.equip(it);
    }
    g.flags.starterGiven = 1;
    UI.applyScale(); UI.dirty();
    if (!g.flags.welcome) { g.flags.welcome = 1; UI.toast('촌장의 집(! 표시)에 들어가 이야기를 들어 보세요'); }
    if (g.lv >= job.unlock.R && !g.flags.rUsed) document.body.classList.add('rhint');
    SAVE.write('boot');
  }
  window.addEventListener('error', e => { const t = document.getElementById('toast'); if (t) { t.textContent = '오류: ' + e.message; t.classList.add('on'); } });
  boot();
  return { setMode, showRoster };
})();
