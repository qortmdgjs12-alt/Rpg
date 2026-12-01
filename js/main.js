'use strict';
/* 부트·입력·타이틀 */
const INPUT = { jx: 0, jy: 0, joyId: null, hold: false, keys: {} };
const MAIN = (() => {
  const $ = id => document.getElementById(id);
  const MODE_KEY = 'pxrpg3.mode';
  function fit() { const s = Math.min(innerWidth / 390, innerHeight / 844); $('stage').style.transform = `scale(${s})`; }
  function setMode(dev) { try { localStorage.setItem(MODE_KEY, dev ? 'dev' : 'play'); } catch (e) {} location.reload(); }
  function initInput() {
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
    btn('bA', 'A'); btn('bQ', 'Q'); btn('bW', 'W'); btn('bE', 'E'); btn('bR', 'R'); btn('bD', 'D'); btn('bP', 'P'); btn('bI', 'I');
    addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      INPUT.keys[e.key] = 1;
      const m = { z: 'A', Z: 'A', ' ': 'A', q: 'Q', Q: 'Q', w: 'W', W: 'W', e: 'E', E: 'E', r: 'R', R: 'R', Shift: 'D', f: 'I', F: 'I', Enter: 'I', '1': 'P' }[e.key];
      if (e.key === 'Escape') { UI.close(); return; }
      if (e.key === 'c' || e.key === 'C') { UI.openChar(); return; } if (e.key === 'i' || e.key === 'I' || e.key === 'b' || e.key === 'B') { UI.openBag(); return; } if (e.key === 'k' || e.key === 'K') { UI.openSkill(); return; }
      if (m && !e.repeat) { GAME.press(m); if (m === 'A') INPUT.hold = true; }
      if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.preventDefault();
    });
    addEventListener('keyup', e => { INPUT.keys[e.key] = 0; if (['z', 'Z', ' '].includes(e.key)) INPUT.hold = false; });
    addEventListener('blur', () => { INPUT.keys = {}; INPUT.hold = false; INPUT.jx = INPUT.jy = 0; });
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
        <div class="story"><p>오래전, 이름 없는 용사가 세계를 삼키려던 고룡을 쓰러뜨렸다.</p><p>그 피가 스민 땅 아래 심연은 봉인되었고, 사람들은 전설을 잊었다.</p><p>수백 년이 흐른 지금 — 봉인이 갈라지고, 늑대들이 울기 시작했다.</p><p style="color:#ffd27a">그리고 ${DATA.heroDisplay.name}가 잿빛 갈대 마을에 닿는다.</p></div>
        <div class="logo">픽셀 대륙 RPG</div><div style="position:relative;font-size:11px;letter-spacing:3px;color:#a7a294;margin-bottom:10px">CHRONICLES OF THE ABYSS</div>
        ${hasSave ? `<button class="btn gold bt" data-c>${SAVE.isDev() ? '개발자 모드로 계속' : '이어하기'}</button>` : ''}
        <button class="btn ${hasSave ? '' : 'gold'} bt" data-n>${hasSave ? '처음부터' : '모험 시작'}</button>
        ${migrated ? '<div class="xs" style="position:relative;color:#c7c0ad">이전 버전 저장을 찾았어요 — 골드·물약을 이어받습니다</div>' : ''}
        <button class="btn bt" data-s style="height:30px;font-size:11px;opacity:.7">프롤로그 건너뛰기</button>`;
      $('stage').appendChild(t);
      const ps = t.querySelectorAll('.story p'); ps.forEach((p, i) => setTimeout(() => p.classList.add('on'), 400 + i * 1400));
      t.querySelector('[data-s]').onclick = () => ps.forEach(p => p.classList.add('on'));
      const go = v => { t.remove(); res(v); };
      t.querySelector('[data-c]')?.addEventListener('click', () => go('continue'));
      const nb = t.querySelector('[data-n]'); let armed = false;
      nb.addEventListener('click', () => { if (hasSave && !armed) { armed = true; nb.textContent = '기존 진행이 지워져요 — 한 번 더 누르면 시작'; nb.style.color = '#e06a5a'; return; } go('new'); });
    });
  }
  async function boot() {
    fit(); addEventListener('resize', fit);
    let dev = false; try { dev = localStorage.getItem(MODE_KEY) === 'dev'; } catch (e) {}
    if (new URLSearchParams(location.search).get('dev') === '1') dev = true;
    SAVE.setDev(dev); document.body.classList.toggle('dev', dev);
    await ASSETS.load(p => $('loadBar').style.width = (p * 100) + '%');
    $('load').remove();
    UI.layout(); initInput();
    const auto = new URLSearchParams(location.search).get('auto');   // 자동 테스트용: ?auto=new|continue
    const existing = SAVE.load();
    const choice = auto || await title(!!existing, SAVE.hasOld());
    let g = (choice === 'continue' && existing) ? existing : (existing && existing.flags.migratedFrom && choice !== 'new' ? existing : SAVE.fresh());
    if (choice === 'new' && existing && existing.flags && existing.flags.migratedFrom) g = SAVE.fresh();
    if (!g.inv.length) {   // 시작 장비
      await GAME.start(g); const it = GAME.makeItem({ base: 'gauntlet', rar: 0, lv: 1 }); it.name = '낡은 건틀릿'; it.isNew = false; g.inv.push(it); INV.equip(it);
      g.quests.m1 = undefined; delete g.quests.m1;
    } else await GAME.start(g);
    UI.applyScale(); UI.dirty();
    if (!g.flags.welcome) { g.flags.welcome = 1; UI.toast('촌장의 집(! 표시)에 들어가 이야기를 들어 보세요'); }
    if (g.lv >= DATA.unlock.R && !g.flags.rUsed) document.body.classList.add('rhint');
    SAVE.write('boot');
  }
  window.addEventListener('error', e => { const t = document.getElementById('toast'); if (t) { t.textContent = '오류: ' + e.message; t.classList.add('on'); } });
  boot();
  return { setMode };
})();
