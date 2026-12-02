/* =========================================================
   HUD · 터치 입력 · 대화 · 설정 · 성능 표시 (DOM)
   v2: 세로(390×844 기준)·가로(높이 430 기준, 16:9 이상 확장) 두 배치. 버튼은 화면 모서리에 앵커.
   키: 1 기본 공격 · 2 공격 스킬 · 3 이동 스킬 · 4 특수 스킬 · 5 각성 · 6 물약 · WASD/방향키 이동
   ========================================================= */
/* global ASSETS, DATA */
import * as THREE from 'three';
import { toW, toL, PX } from './maps.js';
import { jobView } from './job-views.js';
import { jobInfo, JOB_IDS } from './sim.js';
import { CAMERA_PITCHES, heroFrame } from './view.js';
import { jobArt, paintBackdrop, paintImage, paintJobImage, paintMenu, paintSkill } from './ui-art.js';
import { renderProgress } from './progress-ui.js';
import { configureHD } from './sprite-hd.js';
import { visibleAwake } from './berserker.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** 물리 키 → 논리 키 (Shift 상태와 무관하게 이동 키가 눌린 채 남지 않도록 code 기준) */
// v4.4.4: 한마 유지로의 직업 분류명은 '격투가' (ID·저장·원화·스킬명은 hanma/기존 그대로)
const PICK_NAMES = { hanma: '격투가', ironblood: '철혈', arca: '아르카', heukyeong: '흑영' };
const FIGHT_STYLE = {
  hanma: '연속 근접 타격과 돌진으로 적을 몰아붙이며, 투기를 모아 혈염폭발을 일으킵니다.',
  ironblood: '넓은 대검술로 적을 제압하고 절대방벽의 정밀 방어로 반격합니다.',
  arca: '원거리에서 마력탄을 쏘고, 지면 조준과 시간 왜곡으로 적의 움직임을 제어합니다.',
  heukyeong: '표식을 남기고 소모하는 쌍단검 암살자. 은신과 분신으로 빈틈을 노립니다.',
};
const CODE = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight' };
export const KEYMAP = {
  Digit1: 'A', Numpad1: 'A', Digit2: 'Q', Numpad2: 'Q', Digit3: 'W', Numpad3: 'W', Digit4: 'E', Numpad4: 'E', Digit5: 'R', Numpad5: 'R', Digit6: 'P', Numpad6: 'P',
  KeyZ: 'A', Space: 'A', KeyQ: 'Q', KeyE: 'E', KeyR: 'R', ShiftLeft: 'D', ShiftRight: 'D', KeyF: 'I', Enter: 'I', NumpadEnter: 'I',
};
export const PORTRAIT = { w: 390, h: 844 }, LAND_H = 430;

export class UI {
  constructor(app) {
    this.app = app; this.labels = []; this.bars = new Map(); this.v = new THREE.Vector3();
    this.lootLabels = []; this.aimRay = new THREE.Raycaster();
    this.stage = $('stage'); this.layer = $('labels'); this.W = 390; this.H = 844;
    this.title = document.createElement('div'); this.title.className = 'lb earned-title hero-title'; this.title.textContent = '한림고등학교최고아웃풋'; this.layer.appendChild(this.title);
    this.hint = document.createElement('div'); this.hint.className = 'lb hint'; this.layer.appendChild(this.hint); this.hint.hidden = true;
    const fine = matchMedia('(pointer: fine)'); const pc = () => document.body.classList.toggle('pc', fine.matches || !('ontouchstart' in window));
    pc(); fine.addEventListener && fine.addEventListener('change', pc);
    paintMenu(this.stage);
    this.watchViewport();
  }
  get job() { return this.app.sim.job; }
  get pickerOpen() { return !$("picker").hidden; }
  /** 직업에 맞춰 초상·이름·자원·아이콘 갱신 (본편 manifest 키 규칙: icon.skill.<job>.<k>_<n|t>) */
  icons() {
    const J = this.job, T = this.app.sim.H && this.app.sim.H.T;
    for (const k of ['A', 'Q', 'W', 'E', 'R']) this.paintSkill(document.querySelector(`#b${k} img`), k, T);
    paintImage($('bP').querySelector('img'), ASSETS.url('icon.mat.potion'));
    paintJobImage($('por'), J, 'portraits', T);
    const art = jobArt(J.id);
    if (art) this.stage.style.setProperty('--job-accent', art.accent);
    else this.stage.style.removeProperty('--job-accent');
    $('heroName').textContent = J.name;
    $('resName').textContent = J.resource || '투기';
    for (const id of JOB_IDS) document.body.classList.toggle('job-' + id, id === J.id);
    for (const [k, b] of [['Q', 'bQ'], ['W', 'bW'], ['E', 'bE'], ['R', 'bR']]) $(b).setAttribute('aria-label', `${J.skills[k].name} (${{ Q: 2, W: 3, E: 4, R: 5 }[k]})`);
    $('bA').setAttribute('aria-label', `${J.skills.A.name} (1)`);
  }
  awake(on) {
    document.body.classList.toggle('awake', on);
    this.icons(); $('rTxt').textContent = on ? 'ON' : 'OFF';
  }
  /** 실제 보이는 영역(px). iOS Safari·인앱 브라우저는 회전 직후 innerWidth/Height 가 늦게 바뀌므로 visualViewport 를 우선한다 */
  viewportSize() {
    const vv = window.visualViewport, de = document.documentElement;
    let w = vv && vv.width, h = vv && vv.height;
    if (!w || !h) { w = window.innerWidth || de.clientWidth; h = window.innerHeight || de.clientHeight; }
    return [Math.max(1, Math.round(w)), Math.max(1, Math.round(h))];
  }
  /** 회전·주소창 변화 감지: resize · orientationchange · visualViewport · screen.orientation + 0.4초 폴링(이벤트를 안 주는 인앱 브라우저 대비) */
  watchViewport() {
    const go = () => { if (this._fitRaf) return; this._fitRaf = requestAnimationFrame(() => { this._fitRaf = 0; this.fit(); }); };
    const burst = () => { go(); for (const ms of [80, 250, 500, 900]) setTimeout(go, ms); };   // iOS 회전 애니메이션 동안 값이 여러 번 바뀜
    addEventListener('resize', go); addEventListener('orientationchange', burst); addEventListener('pageshow', burst); addEventListener('focus', go);
    if (window.visualViewport) { visualViewport.addEventListener('resize', go); visualViewport.addEventListener('scroll', go); }
    if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', burst);
    setInterval(() => { const [w, h] = this.viewportSize(); if (w !== this._vw || h !== this._vh) go(); }, 400);
    this.fit();
  }
  /** 안전 영역(노치·홈 인디케이터) px — env() 를 측정용 요소로 읽는다 */
  safeArea() {
    let p = this._probe;
    if (!p) { p = this._probe = document.createElement('div'); p.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; document.body.appendChild(p); }
    const c = getComputedStyle(p), n = v => parseFloat(v) || 0;
    return { t: n(c.paddingTop), r: n(c.paddingRight), b: n(c.paddingBottom), l: n(c.paddingLeft) };
  }
  /** 실제 뷰포트 비율로 논리 스테이지를 다시 만든다 (세로 고정 390×844 를 확대하지 않음).
      세로: 폭 390 기준 / 가로: 높이 430 기준, 폭 = 430 × 화면비 → 16:9 이면 764×430, 19.5:9 이면 932×430. 남는 여백 없이 뷰포트 전체를 채운다. */
  fit() {
    const [iw, ih] = this.viewportSize(), land = iw > ih;
    this._vw = iw; this._vh = ih;
    let W, H;
    if (land) { H = LAND_H; W = Math.round(H * iw / ih); }
    else { W = PORTRAIT.w; H = Math.round(W * ih / iw); if (H > 980) { W = Math.round(W * H / 980); H = 980; } }
    const s = Math.min(iw / W, ih / H);
    this.stage.style.setProperty('--ui-scale', s);
    const wrap = $('wrap'); Object.assign(wrap.style, { width: iw + 'px', height: ih + 'px' });
    const sa = this.safeArea();
    for (const [k, v] of [['--sl', sa.l], ['--sr', sa.r], ['--st', sa.t], ['--sb', sa.b]]) this.stage.style.setProperty(k, (v / s).toFixed(1) + 'px');
    const changed = W !== this.W || H !== this.H || Math.abs(s - (this.scale || 0)) > 1e-4 || land !== this.land;
    const rotated = this.land !== undefined && land !== this.land;
    this.W = W; this.H = H; this.scale = s; this.land = land;
    Object.assign(this.stage.style, { width: W + 'px', height: H + 'px', left: ((iw - W * s) / 2) + 'px', top: ((ih - H * s) / 2) + 'px', transform: `scale(${s})` });
    if (rotated) this.releaseInput?.();   // 회전 직후 남은 이동 입력 제거
    document.body.classList.toggle('land', land);
    this.stage.classList.toggle('hud-compact', W - (sa.l + sa.r) / s < 875);
    this.stage.classList.toggle('picker-wide', iw - sa.l - sa.r >= 1050);
    document.body.classList.toggle('port', !land);
    if (this.pickState && this.pickerOpen) paintBackdrop($('pickBackdrop'), this.pickState.id);
    if (changed && this.app.onResize) this.app.onResize(W, H, s, land);
  }

  // ---------------------------------------------------------------- 입력
  bindInput(sim) {
    const IN = sim.S.input, st = this.stage;
    const local = e => { const r = st.getBoundingClientRect(), s = r.width / this.W; return [(e.clientX - r.left) / s, (e.clientY - r.top) / s]; };
    let J = [0, 0];
    // v4.4.6 모바일 입력 복구: 손가락 수(e.touches)를 따로 추적해 pointerup 이 빠져도 입력이 남지 않게 한다
    this.touches = 0;
    const capture = (el, id) => { try { el.setPointerCapture(id); } catch (e) { /* iOS·인앱 브라우저에서 실패해도 문서 단위 해제가 처리 */ } };
    const moveJoy = ([x, y]) => { let dx = x - J[0], dy = y - J[1]; const d = Math.hypot(dx, dy), m = 40; if (d > m) { dx *= m / d; dy *= m / d; } IN.jx = dx / m; IN.jy = dy / m; $('knob').style.transform = `translate(${dx}px,${dy}px)`; };
    const z = $('joyZone'); let joyId = null;
    z.addEventListener('pointerdown', e => {
      const r = $('joy').getBoundingClientRect(), sr = st.getBoundingClientRect(), s = sr.width / this.W;
      J = [(r.left + r.width / 2 - sr.left) / s, (r.top + r.height / 2 - sr.top) / s];
      if (joyId !== null) return;
      joyId = e.pointerId; joyType = e.pointerType; lastJoy = [e.clientX, e.clientY]; capture(z, e.pointerId); moveJoy(local(e)); this.app.audio.unlock();
      this.app.travel?.stop();
    });
    let joyType = null, lastJoy = [0, 0];
    const releaseJoy = () => { if (joyId !== null && z.hasPointerCapture?.(joyId)) try { z.releasePointerCapture(joyId); } catch (e) { /* 무시 */ } joyId = null; joyType = null; IN.jx = IN.jy = 0; $('knob').style.transform = ''; };
    // 캡처가 실패해 이벤트가 다른 요소로 가도 문서 단위에서 받는다
    document.addEventListener('pointermove', e => { if (e.pointerId === joyId) { lastJoy = [e.clientX, e.clientY]; moveJoy(local(e)); } }, { passive: true });
    const end = e => { if (e.pointerId === joyId) releaseJoy(); };
    ['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, end, true));
    z.addEventListener('lostpointercapture', end);
    const attackKeys = new Set();
    let touchAttack = null;
    const updateHold = () => { IN.hold = touchAttack !== null || attackKeys.size > 0; };
    const buttons = [];
    const btn = (id, k) => {
      const b = $(id);
      let pointer = null;
      b.addEventListener('pointerdown', e => {
        if (e.button !== 0 || pointer !== null) return;
        e.preventDefault(); this.app.audio.unlock();
        pointer = e.pointerId; capture(b, pointer); b.classList.add('p');
        if (k === 'A') { touchAttack = pointer; updateHold(); }
        if (k === 'Q' && this.job.id === 'arca') this.toggleAim();
        else this.app.press(k);
      });
      const clear = () => { pointer = null; b.classList.remove('p'); if (k === 'A') { touchAttack = null; updateHold(); } };
      const release = e => { if (e.pointerId === pointer) clear(); };
      b.addEventListener('lostpointercapture', release);
      for (const name of ['pointerup', 'pointercancel']) document.addEventListener(name, release, true);
      buttons.push({ clear, get held() { return pointer !== null; } });
    };
    btn('bA', 'A'); btn('bQ', 'Q'); btn('bW', 'W'); btn('bE', 'E'); btn('bR', 'R'); btn('bD', 'D'); btn('bP', 'P');
    $('bI').onclick = () => { this.app.audio.unlock(); this.app.press('I'); };
    addEventListener('keydown', e => {
      if (e.key !== 'Escape' && (e.target.closest?.('input,select,textarea') ||
          ((e.key === ' ' || e.key === 'Enter') && e.target.closest?.('button')))) return;
      this.app.audio.unlock();
      const mk = CODE[e.code]; if (mk) IN.keys[mk] = 1;
      if (this.dlg) { if (['Enter', 'Space', 'KeyF', 'KeyZ', 'Digit1', 'Escape'].includes(e.code)) { e.preventDefault(); this.dlgNext(); } return; }
      if (e.key === 'Escape') {
        this.cancelAim(); this.closeProgress(); this.closeSettings(); this.closePicker(); this.app.travel?.close(); this.app.travel?.stop(); return;
      }
      if (e.key === 'F2' || e.key === '`') { this.app.toggleFps(); return; }
      if (!$('settings').hidden || !$('picker').hidden || this.progressPanel) return;
      if (e.code === 'KeyM' && !e.repeat) { e.preventDefault(); if (this.app.travel.isOpen) this.app.travel.close(); else this.app.travel.open(); return; }
      if (!$('mapPanel').hidden) return;
      if (e.code === 'KeyB' || e.code === 'KeyJ' || e.code === 'KeyK') {
        e.preventDefault(); this.openProgress({ KeyB: 'bag', KeyJ: 'journal', KeyK: 'skills' }[e.code]); return;
      }
      if (this.aiming) this.cancelAim();
      const m = KEYMAP[e.code];
      if (m && !e.repeat) { this.app.press(m); if (m === 'A') { attackKeys.add(e.code); updateHold(); } }
      if (m || mk || e.code === 'Space') e.preventDefault();
    });
    addEventListener('keyup', e => { const mk = CODE[e.code]; if (mk) IN.keys[mk] = 0; if (attackKeys.delete(e.code)) updateHold(); });
    // v4.4.4: 탭 전환·포인터 취소에서 이동 입력이 남지 않도록 같은 정리를 한다
    document.addEventListener('visibilitychange', () => { if (document.hidden) dispatchEvent(new Event('blur')); });
    /** 모든 이동·공격 유지 입력을 0 으로 (blur · 탭 숨김 · 회전 · 메뉴/대화 열기 · 맵 전환 · 손가락 0개) */
    this.releaseInput = () => {
      releaseJoy();
      for (const b of buttons) b.clear();
      attackKeys.clear(); touchAttack = null; updateHold(); IN.keys = {}; IN.jx = IN.jy = 0;
      pinch = null; this.cancelAim();
    };
    addEventListener('blur', () => this.releaseInput());
    addEventListener('orientationchange', () => this.releaseInput());
    addEventListener('pagehide', () => this.releaseInput());
    // 손가락 수 추적: pointer 이벤트가 빠지는 브라우저(구형 WKWebView, 가장자리 제스처)에서도 손을 떼면 해제
    const touchSync = e => {
      this.touches = e.touches.length;
      if (!this.touches) { if (joyType !== 'mouse') releaseJoy(); for (const b of buttons) if (b.held) b.clear(); return; }
      if (joyId !== null && joyType === 'touch' && e.type !== 'touchstart') {   // 남은 손가락 중 조이스틱 손가락(마지막 위치 근처)이 없으면 조이스틱만 해제
        const r = z.getBoundingClientRect();
        const near = [...e.touches].some(t => Math.hypot(t.clientX - lastJoy[0], t.clientY - lastJoy[1]) < 56 ||
          (t.clientX >= r.left && t.clientX <= r.right && t.clientY >= r.top && t.clientY <= r.bottom));
        if (!near) releaseJoy();
      }
    };
    for (const t of ['touchstart', 'touchend', 'touchcancel']) document.addEventListener(t, touchSync, { capture: true, passive: true });
    document.addEventListener('touchmove', e => { if (!e.target.closest('.scroll,.card')) e.preventDefault(); }, { passive: false });
    addEventListener('contextmenu', e => e.preventDefault());
    // WebKit의 브라우저 제스처를 막고, 아래의 두 손가락 카메라 제스처는 그대로 받는다.
    for (const name of ['dblclick', 'gesturestart', 'gesturechange']) {
      st.addEventListener(name, e => e.preventDefault(), { passive: false });
    }
    $('bSet').onclick = () => this.openSettings();
    // 메뉴·대화·선택창 버튼 선택음 (전투 버튼 제외)
    document.addEventListener('click', e => { const b = e.target.closest('.panel button, #dlg button, #pickerIntro'); if (b && !b.disabled && b.id !== 'sIntro') this.app.audio.sfx('ui_click', { vol: .8 }); }, true);
    if ($('pickerIntro')) $('pickerIntro').onclick = () => { this.app.replayIntro(); };
    $('bBag').onclick = () => this.openProgress('bag');
    $('bGear').onclick = () => this.openProgress('equipment');
    $('pickerClose').onclick = () => this.closePicker();
    $('dlgMore').onclick = () => this.dlgNext();
    $('bJournal').onclick = () => this.openProgress('journal');
    $('bSkills').onclick = () => this.openProgress('skills');
    $('progressClose').onclick = () => this.closeProgress();
    // v4.4.3 좌측 메뉴: 장비·가방·스킬·퀘스트·설정·캐릭터 선택 사이를 바로 이동
    for (const nav of document.querySelectorAll('[data-nav]')) nav.onclick = () => this.navigate(nav.dataset.nav);
    const gl = $('gl');
    this.releaseAimPointer = () => {
      const id = this.aimPointer;
      this.aimPointer = null;
      if (id != null && gl.hasPointerCapture(id)) gl.releasePointerCapture(id);
    };
    gl.addEventListener('pointerdown', e => {
      if (!this.aiming || pinch || this.aimPointer != null || e.button !== 0) return;
      this.aimPointer = e.pointerId; capture(gl, e.pointerId);
    });
    const cancelGround = e => { if (e.pointerId === this.aimPointer) this.releaseAimPointer(); };
    document.addEventListener('pointercancel', cancelGround, true);
    gl.addEventListener('lostpointercapture', cancelGround);
    document.addEventListener('pointerup', e => {
      if (e.pointerId !== this.aimPointer) return;
      this.releaseAimPointer();
      if (this.aiming && document.elementFromPoint(e.clientX, e.clientY) === gl) this.castAim(e);
    }, true);
    $('fpsBox').onclick = () => this.openSettings();
    $('porBtn').onclick = () => this.openPicker();
    // 시야 줌: PC 휠 · 모바일 핀치(게임 화면 위 두 손가락, 조이스틱·버튼 제외) · ＋/－ 버튼
    const A = this.app;
    st.addEventListener('wheel', e => { if (e.target.closest('.panel,#dlg,#death')) return; e.preventDefault(); A.setZoom(A.view.userZoom * Math.exp(e.deltaY * .0012)); }, { passive: false });
    $('zIn').onclick = () => A.setZoom(A.view.userZoom - .1); $('zOut').onclick = () => A.setZoom(A.view.userZoom + .1);
    let pinch = null;
    const onGame = t => { const el = document.elementFromPoint(t.clientX, t.clientY); return el && (el.id === 'gl' || el.id === 'labels' || el.id === 'hud' || el.closest('#labels')); };
    st.addEventListener('touchstart', e => { if (e.touches.length === 2 && onGame(e.touches[0]) && onGame(e.touches[1])) { this.cancelAim(); const [a, b] = e.touches; pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z: A.view.userZoom }; } }, { passive: true });
    st.addEventListener('touchmove', e => { if (!pinch || e.touches.length !== 2 || this.progressPanel || this.dlg || !$('settings').hidden || !$('picker').hidden) return; const [a, b] = e.touches, d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); A.setZoom(pinch.z * pinch.d / Math.max(20, d)); e.preventDefault(); }, { passive: false });
    const clearPinch = e => { if (e.touches.length < 2) pinch = null; };
    st.addEventListener('touchend', clearPinch, { passive: true });
    st.addEventListener('touchcancel', clearPinch, { passive: true });
  }

  paintSkill(img, key, awake = this.app.sim.H.T, id = this.job.id) {
    paintSkill(img, id, key, awake, jobView(id).icon(key, awake));
  }
  toggleAim() {
    const sim = this.app.sim, { S, H } = sim;
    if (S.map.safe) { this.app.press('Q'); return; }
    if (this.aiming) return this.cancelAim();
    if (S.paused || H.dead || H.cd.Q || S.lv < (this.job.unlock.Q || 1) || !sim.hasSkillResource('Q')) return;
    this.aiming = true; $('aimHint').hidden = false; $('gl').classList.add('aiming');
  }
  cancelAim() { this.releaseAimPointer?.(); this.aiming = false; $('aimHint').hidden = true; $('gl').classList.remove('aiming'); }
  castAim(e) {
    const r = $('gl').getBoundingClientRect(), cam = this.app.engine.camera;
    this.aimRay.setFromCamera({ x: (e.clientX - r.left) / r.width * 2 - 1, y: 1 - (e.clientY - r.top) / r.height * 2 }, cam);
    const { origin, direction } = this.aimRay.ray;
    this.cancelAim();
    if (direction.y >= -.001) return;
    const map = this.app.sim.S.map;
    let height = 0, x, z;
    for (let i = 0; i < 3; i++) {
      const d = (height - origin.y) / direction.y;
      x = origin.x + direction.x * d; z = origin.z + direction.z * d;
      height = map.heightAt(x, z);
    }
    const [lx, ly] = toL(x, z); this.app.press('Q', { x: lx, y: ly });
  }
  openProgress(type, options = {}) {
    if (this.app.busy || !this.app.sim.H || this.app.sim.H.dead) return;
    this.cancelAim();
    this.progressPanel = { type, options };
    this.app.sim.S.paused = true;
    if ($('progressPanel').hidden) this.app.audio.sfx('ui_open', { vol: .7 });
    $('progressBody').replaceChildren();
    $('progressPanel').hidden = false;
    paintBackdrop($('progressBackdrop'), this.job.id);
    renderProgress(this);
    this.syncOverlay();
  }
  navigate(to) {
    if (to === 'picker') { this.closeProgress(); this.closeSettings(); this.openPicker(); return; }
    if (to === 'settings') { this.closeProgress(); this.openSettings(); return; }
    if (!$('settings').hidden) this.closeSettings();
    this.openProgress(to);
  }
  closeProgress() {
    if (!this.progressPanel) return;
    this.progressPanel = null; $('progressPanel').hidden = true; this.syncOverlay();
    if (!this.dlg && $('settings').hidden && $('picker').hidden) this.app.sim.S.paused = false;
  }
  refreshProgress() {
    const P = this.app.progress, sim = this.app.sim;
    if (!P || !sim.S.map) return;
    const q = P.quest.tracked(), c = P.character;
    const hint = q ? q.offer ? `${DATA.npcs[q.q.giver].name} · ${q.q.title}` : `${q.q.title} · ${P.quest.objective(q.q, q.s)}` : '';
    $('questLine').textContent = hint;
    const need = DATA.expNeed(c.lv);
    $('xpFill').style.width = (c.lv >= DATA.maxLv ? 100 : 100 * c.exp / need) + '%';
    $('xpValue').textContent = c.lv >= DATA.maxLv ? 'MAX' : `${c.exp} / ${need}`;
    $('bP').setAttribute('aria-label', `회복 물약 (6) · ${c.mats.potion || 0}개`);
    $('potCount').textContent = c.mats.potion || 0;
    for (const l of this.lootLabels) l.el.remove();
    this.lootLabels = c.loot.filter(d => d.map === sim.S.map.id).slice(-24).map(d => {
      const el = document.createElement('div'); el.className = 'lb lootLabel';
      el.textContent = d.item.name; el.style.color = DATA.rarity[d.item.rar].col;
      this.layer.appendChild(el); return { d, el };
    });
  }

  // ---------------------------------------------------------------- 캐릭터 선택
  syncOverlay() {
    const modal = !$('picker').hidden || !$('settings').hidden || !$('progressPanel').hidden || !$('death').hidden || !$('mapPanel').hidden || !!this.dlg;
    // HUD 가 inert 가 되면 눌린 조이스틱·버튼의 pointerup 이 오지 않는다 → 열기 전에 입력을 비운다
    if (modal && !$('hud').inert) this.releaseInput?.();
    $('hud').inert = modal;
  }

  openPicker() {
    const A = this.app;
    if (A.busy || A.sim.H.dead) return;
    this.cancelAim(); A.sim.S.paused = true;
    this.pickState = { id: A.sim.job.id, awake: false, key: 'A' };
    $('pickerClose').hidden = A.pendingSelection;
    if ($('picker').hidden) A.audio.sfx('ui_open', { vol: .7 });
    $('picker').hidden = false;
    this.renderPicker();
    this.syncOverlay();
    $('pickBody').querySelector('[data-j][aria-pressed="true"]')?.focus({ preventScroll: true });
  }

  renderPicker(restoreFocus) {
    const A = this.app, { id, awake, key } = this.pickState;
    const j = jobInfo(id), slot = A.lab ? null : A.inspectSlot(id), V = jobView(id);
    const art = jobArt(id);
    const shell = $('picker').querySelector('.pickerShell');
    shell.classList.toggle('withJobArt', !!art);
    paintBackdrop($('pickBackdrop'), id);
    if (art) shell.style.setProperty('--picker-accent', art.accent);
    else shell.style.removeProperty('--picker-accent');
    const stats = j.base(1), quest = slot?.track && A.progress.definitions[slot.track];
    const progress = slot ? `Lv.${slot.lv} · ${(slot.boss?.fenriKills || 0) ? '펜리 ' + slot.boss.fenriKills + '회 토벌' : quest?.title || '완료한 의뢰 ' + Object.values(slot.quests).filter(q => q.st === 'done').length + '개'}` : 'Lv.1 · 새 캐릭터';
    const detail = $('pickBody').querySelector('.pickDetail')?.scrollTop || 0;
    const skill = j.skills[key];
    // v4.4.3: 좌측 이름·소개·능력치 / 중앙 원화 / 우측 전투 기술·외형 / 하단 직업과 시작
    $('pickBody').innerHTML = `<div class="pickLayout" data-house="${id}">
      <aside class="pickIdentity scroll">${art ? `<div class="pickPortrait"><img alt="${esc(j.name)} 초상화"></div>` : ''}
        <small class="epithet">${esc(j.epithet)}</small>
        <h3>${PICK_NAMES[id]}</h3>
        <div class="pickRole">${awake ? esc(V.awakeWord) : '일반'} · ${esc(j.name === PICK_NAMES[id] ? j.role : j.role === PICK_NAMES[id] ? j.name : j.name + ' · ' + j.role)}</div>
        <p>${FIGHT_STYLE[id]}</p>
        <div class="pickTraits" aria-label="1레벨 기본 능력치"><div>체력<b>${stats.hp}</b></div><div>공격력<b>${stats.atk}</b></div><div>방어력<b>${stats.def}</b></div><div>무기<b>${esc(DATA.bases[j.weapon].name)}</b></div></div>
        <p class="pickProgress">${esc(progress)}</p></aside>
      <div class="pickExhibit">${art ? '' : '<img class="pickFace" alt="">'}<img class="pickFull" alt="${esc(j.name)} 전신 원화"></div>
      <section class="pickDetail scroll" aria-label="선택 직업 정보">
        <h4>전투 기술</h4>
        <div class="pickSkills" aria-label="전투 스킬">${['A','Q','W','E','R'].map(k => `<button data-skill="${k}" aria-label="${esc(j.skills[k].name)}" aria-pressed="${key === k}"><img alt=""><i>${k === 'A' ? '1' : { Q: 2, W: 3, E: 4, R: 5 }[k]}</i></button>`).join('')}</div>
        <div class="pickSkillName">${esc(skill.name)} <small>Lv.${j.unlock[key] || 1}</small></div>
        <p class="pickSkillDesc">${esc((skill.desc || '').replace('키보드 Q는', '키보드 2는'))}</p>
        <div class="pickForms" role="group" aria-label="외형">${[false, true].map(form => `<button class="btn" data-form="${Number(form)}" aria-pressed="${awake === form}">
          <canvas ${awake === form ? 'id="pickSprite"' : ''} data-preview="${Number(form)}" width="96" height="96" aria-hidden="true"></canvas>
          <span>${form ? V.awakeWord : '일반'}</span></button>`).join('')}</div>
      </section>
      <div class="pickFooter">
        <nav class="pickTabs" aria-label="직업">${JOB_IDS.map(k => {
          return `<button data-j="${k}" data-house="${k}" aria-pressed="${id === k}"><img alt=""><span>${PICK_NAMES[k]}</span></button>`;
        }).join('')}</nav>
        <div class="pickActions"><button class="btn ${slot ? 'gold' : ''}" data-launch="resume" ${slot ? '' : 'disabled'}>이어하기</button><button class="btn ${slot ? '' : 'gold'}" data-launch="new" ${slot ? 'disabled' : ''}>게임 시작</button></div>
      </div></div>`;
    const body = $('pickBody');
    paintJobImage(body.querySelector('.pickPortrait img, .pickFace'), j, 'portraits', awake);
    paintJobImage(body.querySelector('.pickFull'), j, 'art', awake);
    for (const btn of body.querySelectorAll('[data-skill]')) this.paintSkill(btn.querySelector('img'), btn.dataset.skill, awake, id);
    for (const btn of body.querySelectorAll('[data-j]')) paintJobImage(btn.querySelector('img'), jobInfo(btn.dataset.j), 'portraits');
    const configuredHanma = id === 'hanma' && A.save.settings.hanmaLook === 'candidate';
    const preview = configuredHanma && !A.hanmaAssetsReady && ASSETS.get('hd2d.gwiwang.preview').img;
    for (const canvas of body.querySelectorAll('[data-preview]')) {
      const T = canvas.dataset.preview === '1';
      const p = preview ? { img: preview, sx: 0, sy: T ? 96 : 0, sw: 96, sh: 96 }
        : heroFrame({ dir: 'd', T, t2: 0, st: 'idle' }, id, configuredHanma && A.hanmaAssetsReady);
      if (p) canvas.getContext('2d').drawImage(p.img, p.sx, p.sy, p.sw, p.sh, 0, 0, 96, 96);
    }
    if (restoreFocus) $('pickBody').querySelector('.pickDetail').scrollTop = detail;
    $('pickBody').querySelectorAll('[data-j],[data-form],[data-skill]').forEach(btn => btn.onclick = () => {
      const { j: next, form, skill } = btn.dataset;
      if (next) this.pickState = { id: next, awake: false, key: 'A' };
      if (form !== undefined) this.pickState.awake = form === '1';
      if (skill) this.pickState.key = skill;
      this.renderPicker(next ? `[data-j="${next}"]` : skill ? `[data-skill="${skill}"]` : `[data-form="${form}"]`);
    });
    $('pickBody').querySelectorAll('[data-launch]').forEach(b => b.onclick = () => A.setJob(id, b.dataset.launch));
    if (restoreFocus) $('pickBody').querySelector(restoreFocus)?.focus({ preventScroll: true });
  }

  closePicker() {
    if ($('picker').hidden || this.app.pendingSelection) return;
    $('picker').hidden = true; this.syncOverlay();
    if (!this.dlg && !this.progressPanel && $('settings').hidden) this.app.sim.S.paused = false;
  }

  // ---------------------------------------------------------------- 프레임마다
  project(world, out) {
    const cam = this.app.engine.camera; this.v.copy(world).project(cam);
    out.x = (this.v.x + 1) / 2 * this.W; out.y = (1 - this.v.y) / 2 * this.H; out.vis = this.v.z < 1; return out;
  }
  lpos(x, y, h, out = {}) { const [X, Z] = toW(x, y); const W = this.app.world; return this.project(this.v.set(X, W.map.heightAt(X, Z) + h * PX, Z), out); }
  tick(sim, dt) {
    const H = sim.H, S = sim.S;
    $('hpf').style.width = (100 * H.hp / H.max).toFixed(1) + '%'; $('hpT').textContent = `${Math.ceil(H.hp)}/${H.max}`;
    $('tgf').style.width = H.tg.toFixed(1) + '%'; $('tgT').textContent = Math.floor(H.tg);
    const J = sim.job;
    $('drainTxt').textContent = H.T ? `▼ ${jobView(J.id).awakeWord} 중 · ${J.resource} −${Math.round(sim.awakenDrain() * 10) / 10}/s ` : '';
    $('stateTxt').textContent = J.id === 'ironblood' && H.guard > 0 ? (H.parry > 0 ? '정밀 방어' : '절대방벽') : J.id === 'arca' && H.stack && H.stackT > 0 ? `마력 공명 ×${H.stack}` : J.id === 'hanma' && H.stack > 0 ? (H.stack >= 6 ? '강타 충격파 준비' : `지상 최강의 생물 ×${H.stack}/6`) : '';
    if (J.id === 'heukyeong') $('stateTxt').textContent = H.stealth > 0 ? `은신 ${H.stealth.toFixed(1)}초` : '';
    document.body.classList.toggle('drain', H.T); document.body.classList.toggle('low', H.hp / H.max < .25 && !H.dead);
    $('lvT').textContent = 'Lv.' + S.lv;
    if (this.comboUntil < S.tGame) this.comboHits = 0;
    $('comboHud').hidden = (this.comboHits || 0) < 2;
    if (!$('comboHud').hidden) $('comboCount').textContent = this.comboHits;
    const cdBtn = (k, id) => {
      const b = $(id), current = H.cd[k], active = current > 0, wasActive = b.cooldown > 0;
      b.classList.toggle('oncd', active);
      if (active) {
        if (!wasActive || current > b.cooldown) b.cooldownStart = current;
        const overlay = b.querySelector('.cd');
        const seconds = String(Math.ceil(current));
        if (overlay.textContent !== seconds) overlay.textContent = seconds;
        overlay.style.setProperty('--p', (100 * current / b.cooldownStart).toFixed(0) + '%');
      } else if (wasActive) {
        b.classList.remove('ready'); void b.offsetWidth; b.classList.add('ready');
      }
      b.cooldown = current;
    };
    cdBtn('Q', 'bQ'); cdBtn('W', 'bW'); cdBtn('E', 'bE');
    // 비활성: 안전 지역 · 쓰러짐 · 자원 부족(각성 최소치, 아르카 주문 비용)
    const safe = !!S.map.safe || H.dead > 0;
    const ult = J.id === 'hanma' && !H.T && H.ultCd > 0;
    $('rTxt').textContent = visibleAwake(H) ? 'ON' : H.action?.key === 'R' ? '강림' : ult ? Math.ceil(H.ultCd) + '초' : S.lv < J.unlock.R ? '잠김' : !sim.hasSkillResource('R') ? '자원 부족' : '준비';
    for (const [k, id] of [['A', 'bA'], ['Q', 'bQ'], ['W', 'bW'], ['E', 'bE'], ['R', 'bR']]) {
      const lack = !sim.hasSkillResource(k) || (k === 'R' && ult);
      const locked = S.lv < (J.unlock[k] || 1);
      $(id).classList.toggle('off', safe || lack || locked);
      $(id).classList.toggle('locked', locked);
      $(id).querySelector('.lk').textContent = locked ? 'Lv.' + J.unlock[k] : '';
      $(id).setAttribute('aria-disabled', safe || lack || locked || H.cd[k] > 0 ? 'true' : 'false');
    }
    // 영웅 칭호 (머리 위 금색)
    const hp = this.lpos(H.x, H.y, this.app.view.heroLabelH(), {}); this.title.style.left = hp.x + 'px'; this.title.style.top = hp.y + 'px'; this.title.hidden = !this.app.lab || !hp.vis || H.dead > 0;
    for (const { d, el } of this.lootLabels) {
      const p = this.lpos(d.x, d.y, 8, {});
      el.hidden = !p.vis;
      el.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-100%)`;
    }
    // 상호작용 힌트
    const it = this.app.near; $('bI').classList.toggle('on', !!it);
    if (it) {
      $('bIt').textContent = it.label;
      const o = it.npc || it.obj; const p = this.lpos(o.x, o.y, it.npc ? this.app.view.npcLabelH(it.npc) : 70, {}); this.hint.hidden = false; this.hint.style.left = p.x + 'px'; this.hint.style.top = p.y + 'px';
      this.hint.innerHTML = `<b>${esc(it.npc ? it.npc.name : (o.bld ? o.bld.name : it.label))}</b><span>${esc(it.label)} · F</span>`;
    } else this.hint.hidden = true;
    // 부유 텍스트
    for (const l of this.labels) {
      l.t += dt; const p = this.lpos(l.x, l.y, l.h, {}); const rise = l.t * (l.num ? 34 : 22);
      l.e.style.transform = `translate(${(p.x + (l.vx || 0) * l.t).toFixed(1)}px,${(p.y - rise).toFixed(1)}px) translate(-50%,-100%) scale(${l.num && l.t < .08 ? 1.5 - l.t * 6 : 1})`;
      l.e.style.opacity = l.t > l.life * .6 ? (1 - (l.t - l.life * .6) / (l.life * .4)).toFixed(2) : 1;
    }
    this.labels = this.labels.filter(l => { if (l.t > l.life) { l.e.remove(); return false; } return true; });
    // 몬스터 체력바
    const seen = new Set();
    for (const m of S.mons) {
      if (m.boss || m.dead || !(m.hp < m.max || m.aggro)) continue; seen.add(m);
      let b = this.bars.get(m); if (!b) { b = document.createElement('div'); b.className = 'mbar'; b.innerHTML = '<i></i>'; this.layer.appendChild(b); this.bars.set(m, b); }
      const p = this.lpos(m.x, m.y, 46 * m.scale, {}); b.style.transform = `translate(${p.x - 18}px,${p.y}px)`; b.firstChild.style.width = (100 * m.hp / m.max) + '%'; b.classList.toggle('rage', m.rage);
      if (m.mark) b.dataset.mark = '◆'.repeat(m.mark); else delete b.dataset.mark;
    }
    for (const [m, b] of this.bars) if (!seen.has(m)) { b.remove(); this.bars.delete(m); }
    if (this.boss) {
      const { hp, max, ai, rage, phaseLock } = this.boss;
      $('bossF').style.width = Math.max(0, 100 * hp / max) + '%';
      $('bossBb').classList.toggle('rage', rage);
      $('bossPhase').textContent = `페이즈 ${ai.phase}${phaseLock ? ' · 전환 중' : rage ? ' · 광폭화' : ''}`;
      $('bossHp').textContent = `${Math.max(0, Math.ceil(hp)).toLocaleString('ko-KR')} / ${max.toLocaleString('ko-KR')}`;
    }
  }
  num(e) {
    if (e.tier >= 0) {
      const now = this.app.sim.S.tGame;
      this.comboHits = (this.comboUntil >= now ? this.comboHits || 0 : 0) + 1;
      this.comboUntil = now + 1.6;
    }
    const cls = e.tier === -1 ? 'hurt' : e.tier === -2 ? 'heal' : e.tier >= 3 ? 'critT' : e.tier >= 2 ? 'crit' : e.tier >= 1 ? 'big' : '';
    this.addLabel(e.x, e.y, e.h, e.v.toLocaleString('en-US'), 'num ' + cls, e.tier >= 2 ? 1.1 : .8, (Math.random() - .5) * 24, true);
  }
  label(e) { this.addLabel(e.x, e.y, e.h, e.text, 'lb2 ' + e.cls, e.cls === 'exp' ? 1.2 : .95, 0, false); }
  addLabel(x, y, h, text, cls, life, vx, num) {
    const e = document.createElement('div'); e.className = 'lb ' + cls; e.textContent = text; this.layer.appendChild(e);
    this.labels.push({ e, x, y, h, t: 0, life, vx, num });
  }
  toast(t, ms = 1800) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(this._tt); this._tt = setTimeout(() => el.classList.remove('on'), ms); }
  banner(title, sub, kind = '') { $('banner').dataset.kind = kind; $('bnTitle').textContent = title; $('bnSub').textContent = sub || ''; const b = $('banner'); b.classList.remove('go'); void b.offsetWidth; b.classList.add('go'); }
  bossBar(m) { this.boss = m; $('bossBar').classList.toggle('on', !!m); }
  mapName(M) {
    $('mapName').textContent = M.name; $('mapSub').textContent = M.sub;
    $('safeCombatHint').hidden = !M.safe;
    document.body.classList.toggle('safe', !!M.safe);
  }
  clearWorldLabels() { this.comboHits = 0; this.comboUntil = 0; for (const l of this.labels) l.e.remove(); this.labels = []; for (const b of this.bars.values()) b.remove(); this.bars.clear(); }

  // ---------------------------------------------------------------- 대화
  dialog({ name, portrait, lines, sub, onEnd, choices }) {
    this.releaseInput?.();
    this.dlg = { lines: lines.slice(), i: 0, onEnd, choices };
    const el = $('dlg'); el.hidden = false; this.syncOverlay();
    $('dlgName').textContent = name; $('dlgSub').textContent = sub || '';
    const pi = $('dlgPor'); if (portrait) { pi.src = portrait; pi.hidden = false; } else pi.hidden = true;
    this.dlgShow();
  }
  dlgShow() {
    const d = this.dlg; $('dlgTxt').textContent = d.lines[d.i];
    const last = d.i >= d.lines.length - 1, ch = $('dlgCh'); ch.innerHTML = '';
    if (last && d.choices) for (const c of d.choices) { const b = document.createElement('button'); b.className = 'opt'; b.textContent = c.label; b.onclick = ev => { ev.stopPropagation(); this.dlgClose(); c.fn && c.fn(); }; ch.appendChild(b); }
    $('dlgMore').hidden = last && !!d.choices;
    $('dlgMore').textContent = last ? '닫기' : '다음';
  }
  dlgNext() { const d = this.dlg; if (!d) return; if (d.i < d.lines.length - 1) { d.i++; this.dlgShow(); } else if (!d.choices) this.dlgClose(); }
  dlgClose() { const d = this.dlg; this.dlg = null; $('dlg').hidden = true; this.syncOverlay(); d && d.onEnd && d.onEnd(); }

  // ---------------------------------------------------------------- 설정·성능
  openSettings() {
    const A = this.app, q = A.engine.q, s = A.save.settings;
    const el = $('settings'); this.cancelAim(); if (el.hidden) A.audio.sfx('ui_open', { vol: .7 }); el.hidden = false; A.sim.S.paused = true; this.syncOverlay();
    paintBackdrop($('settingsBackdrop'), this.job.id);
    $('settingsCrumb').textContent = 'CHARACTER / ' + this.job.name;
    for (const nav of el.querySelectorAll('[data-nav]')) nav.setAttribute('aria-current', nav.dataset.nav === 'settings' ? 'page' : 'false');
    paintMenu(el);
    const sel = (id, opts, v) => `<select id="${id}">${opts.map(([k, l]) => `<option value="${k}"${k === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
    const B = A.save.bench || [];
    $('setBody').innerHTML = `
      <fieldset><legend>사운드</legend>
      <div class="srow sound-row"><label for="sBgm">배경음악 <b id="sBgmV">${Math.round(A.audio.prefs.bgmVol * 100)}</b></label><input id="sBgm" type="range" min="0" max="100" step="1" value="${Math.round(A.audio.prefs.bgmVol * 100)}"></div>
      <div class="srow sound-row"><label for="sSfxVol">효과음 <b id="sSfxV">${Math.round(A.audio.prefs.sfxVol * 100)}</b></label><input id="sSfxVol" type="range" min="0" max="100" step="1" value="${Math.round(A.audio.prefs.sfxVol * 100)}"></div>
      <div class="srow chk"><label><input type="checkbox" id="sMute" ${A.audio.prefs.mute ? 'checked' : ''}> 음소거</label><label><input type="checkbox" id="sSfx" ${s.sfx ? 'checked' : ''}> 효과음</label><button class="btn" id="sIntro">오프닝 다시 보기</button></div></fieldset>
      <fieldset><legend>조작</legend>
      <div class="srow"><span>시야 <b id="zoomV">${A.view.userZoom.toFixed(2)}×</b></span><div class="seg">${[['1.3', '근거리'], ['1.7', '기본'], ['2.0', '원거리']].map(([v, l]) => `<button data-z="${v}" class="${Math.abs(A.view.userZoom - +v) < .02 ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="srow"><span>카메라 각도</span><div class="seg">${CAMERA_PITCHES.map(v => `<button data-pitch="${v}" class="${A.view.userPitch === v ? 'on' : ''}">${v}°</button>`).join('')}</div></div>
      <p class="sectionNote">이동 WASD / 방향키 · 공격과 스킬 1–5 · 물약 6 · 회피 Shift · 상호작용 F · 두 손가락으로 시야 조절</p></fieldset>
      <fieldset><legend>그래픽</legend><div class="srow"><span>그래픽 품질</span><div class="seg">${['low', 'mid', 'high'].map(k => `<button data-q="${k}" class="${s.preset === k ? 'on' : ''}">${{ low: '저사양', mid: '중간', high: '고품질' }[k]}</button>`).join('')}</div></div>
      <div class="srow"><span>해상도 <b id="resV">${Math.round(q.res * 100)}%</b> <i class="muted">(${A.engine.pixelRatio.toFixed(2)}x)</i></span><input id="sRes" type="range" min="35" max="100" step="5" value="${Math.round(q.res * 100)}"></div>
      <div class="srow"><span>그림자 품질</span>${sel('sSh', [['off', '끄기'], ['low', '낮음 512'], ['mid', '중간 1024'], ['high', '높음 2048']], q.shadow)}</div>
      <div class="srow"><span>수면 반사</span>${sel('sRef', [['off', '끄기'], ['half', '절반'], ['full', '전체']], q.reflect)}</div>
      <div class="srow chk"><label><input type="checkbox" id="sPost" ${q.post ? 'checked' : ''}> 후처리</label><label><input type="checkbox" id="sBloom" ${q.bloom ? 'checked' : ''}> 빛 번짐</label><label><input type="checkbox" id="sDof" ${q.dof ? 'checked' : ''}> 심도</label></div>
      <div class="srow chk"><label><input type="checkbox" id="sFps" ${s.fps ? 'checked' : ''}> FPS 표시</label><label><input type="checkbox" id="sAuto" ${s.auto ? 'checked' : ''}> 자동 품질</label></div></fieldset>
      <fieldset><legend>기타</legend>
      <div class="srow chk"><label><input type="checkbox" id="sCutin" ${s.cutin ? 'checked' : ''}> 격투가 컷인</label><label><input type="checkbox" id="sShake" ${s.shake ? 'checked' : ''}> 카메라 진동</label><label><input type="checkbox" id="sReduceFlash" ${s.reduceFlash ? 'checked' : ''}> 섬광 줄이기</label><label><input type="checkbox" id="sHdSprites" ${s.hdSprites !== false ? 'checked' : ''}> HD 캐릭터 도트</label></div>
      ${A.sim.job.id === 'hanma' ? `<div class="srow"><label for="sHanmaLook">격투가 외형</label>${sel('sHanmaLook', [['legacy', '기존 외형'], ['candidate', '신규 외형']], s.hanmaLook)}</div>` : ''}
      ${A.sim.job.id === 'hanma' && ASSETS.url('hd2d.gwiwang.preview') ? `<details class="gwiPreview"><summary>격투가 신규 외형 미리보기</summary><img src="${ASSETS.url('hd2d.gwiwang.preview')}" width="288" height="192" loading="lazy" alt="귀왕 일반 및 각성 상태의 정면, 후면, 측면 도트"><div class="xs muted">위 일반 · 아래 각성 / 정면 · 후면 · 측면</div><a href="assets/hd2d/gwiwang/approved_design.png" target="_blank" rel="noopener">승인 원화 보기</a></details>` : ''}
      <div class="srow"><button class="btn gold" id="sBench">성능 측정 (15초)</button></div>
      <div class="bench scroll">${B.length ? B.slice(-6).reverse().map(b => `<div><b>${esc(b.map)} · ${esc(b.label)}</b> ${b.w}×${b.h}@${b.pr}x — 평균 <b>${b.avgFps.toFixed(1)}</b> FPS · 1% ${b.low1Fps.toFixed(1)} · p95 ${b.p95Ms.toFixed(1)}ms · 30미만 ${(b.under30 * 100).toFixed(0)}%<br><i class="muted">${esc(b.gpu || '')} · ${esc(b.at)}</i></div>`).join('') : '<i class="muted">측정 기록 없음</i>'}</div>
      ${A.lab ? `<div class="srow dev"><span class="muted">테스트</span><button class="btn" data-go="town">마을</button><button class="btn" data-go="smithy">대장간</button><button class="btn" data-go="ruins">폐허</button><button class="btn" id="sBoss">펜리 소환</button><button class="btn" id="sTg">자원 100</button><button class="btn" id="sJob">캐릭터</button></div>` : ''}
      <div class="xs muted" style="margin-top:6px">직업별 저장 <code>hd2dDemo.v4.*</code> — 본편 <code>pxrpg3.save</code>/<code>pxrpg3.dev</code> 와 분리. <a href="./" style="color:#e8d49a">본편으로 ▸</a></div></fieldset>`;
    const upd = () => A.applyQuality({ res: +$('sRes').value / 100, shadow: $('sSh').value, reflect: $('sRef').value, post: $('sPost').checked, bloom: $('sBloom').checked, dof: $('sDof').checked }, 'custom');
    el.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { A.setPreset(b.dataset.q); this.openSettings(); });
    $('sRes').oninput = () => { $('resV').textContent = $('sRes').value + '%'; }; $('sRes').onchange = upd;
    ['sSh', 'sRef', 'sPost', 'sBloom', 'sDof'].forEach(id => $(id).onchange = upd);
    el.querySelectorAll('[data-z]').forEach(b => b.onclick = () => { A.setZoom(+b.dataset.z); this.openSettings(); });
    el.querySelectorAll('[data-pitch]').forEach(b => b.onclick = () => { A.setPitch(+b.dataset.pitch); this.openSettings(); });
    $('sFps').onchange = () => { s.fps = $('sFps').checked; A.persist(); A.toggleFps(s.fps); };
    $('sAuto').onchange = () => A.setAutoQuality($('sAuto').checked);
    $('sSfx').onchange = () => { s.sfx = $('sSfx').checked; A.persist(); };
    // 음량·음소거는 hd2dDemo.v4.sound 에 즉시 저장 (캐릭터 선택 전에도 유지)
    $('sBgm').oninput = () => { $('sBgmV').textContent = $('sBgm').value; A.audio.setPref('bgmVol', +$('sBgm').value / 100); };
    $('sSfxVol').oninput = () => { $('sSfxV').textContent = $('sSfxVol').value; A.audio.setPref('sfxVol', +$('sSfxVol').value / 100); };
    $('sSfxVol').onchange = () => A.audio.sfx('ui_click');
    $('sMute').onchange = () => A.audio.setPref('mute', $('sMute').checked);
    $('sIntro').onclick = () => { this.closeSettings(); A.replayIntro(); };
    $('sHdSprites').onchange = () => { s.hdSprites = $('sHdSprites').checked; configureHD({ on: s.hdSprites }); A.persist(); };
    for (const [id, key] of [['sCutin', 'cutin'], ['sShake', 'shake'], ['sReduceFlash', 'reduceFlash']]) {
      $(id).onchange = () => { s[key] = $(id).checked; A.persist(); };
    }
    const look = $('sHanmaLook');
    if (look) look.onchange = async () => {
      const choice = look.value;
      look.disabled = true;
      await A.setHanmaLook(choice);
      const current = $('sHanmaLook');
      if (current) {
        current.value = s.hanmaLook;
        current.disabled = false;
      }
    };
    $('sBench').onclick = () => { this.closeSettings(); A.bench(15); };
    $('sClose').onclick = () => this.closeSettings();
    el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { this.closeSettings(); A.go(b.dataset.go); });
    if ($('sJob')) $('sJob').onclick = () => { this.closeSettings(); this.openPicker(); };
    if ($('sBoss')) $('sBoss').onclick = () => { this.closeSettings(); A.go('ruins').then(() => { A.sim.S.mons.forEach(m => { m.hp = 0; m.dead = 2.3; }); A.sim.dev.boss(); }); };
    if ($('sTg')) $('sTg').onclick = () => { A.sim.dev.tg(); this.toast(A.sim.job.resource + ' 100'); };
  }
  closeSettings() { $('settings').hidden = true; this.syncOverlay(); if (!this.dlg && !this.progressPanel && $('picker').hidden) this.app.sim.S.paused = false; }
  fps(st, eng) {
    if (!st) return; const q = eng.q, r = eng.renderer.info.render;
    $('fpsBox').innerHTML = `<b class="${st.avgFps < 30 ? 'bad' : st.avgFps < 50 ? 'mid' : 'ok'}">${st.avgFps.toFixed(0)}</b> FPS · 1% ${st.low1Fps.toFixed(0)} · ${st.avgMs.toFixed(1)}ms<br>DC ${r.calls} · ${(r.triangles / 1000).toFixed(0)}k tri · ${esc(this.app.save.settings.preset === 'custom' ? '사용자' : q.label)} ${eng.pixelRatio.toFixed(2)}x`;
    if (this.app.lab) {
      const p = this.app.performanceStats();
      $('fpsBox').innerHTML += `<br>p95 ${st.p95Ms.toFixed(1)} ms · 자동 ${p.renderScale.toFixed(2)}×<br>Geo ${p.geometries} · Tex ${p.textures} · RT ${p.renderTargets} · 월드 ${p.worlds}<br>입자 ${p.particles} · FX ${p.effects} · 월드/RT 추정 ${(p.estimatedBytes / 1048576).toFixed(1)} MiB`;
    }
  }
  deathScreen(on, fn) {
    $('death').hidden = !on; this.syncOverlay();
    if (on) {
      $('deathReturn').textContent = this.app.lab ? '이 지역의 입구에서 다시 시작합니다.' : '달빛 마을에서 다시 시작합니다.';
      $('deathBtn').onclick = () => { $('death').hidden = true; this.syncOverlay(); fn(); };
    }
  }
  fade(v) { $('fade').style.opacity = v; }
}
