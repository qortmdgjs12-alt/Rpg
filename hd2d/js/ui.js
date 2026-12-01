/* =========================================================
   HUD · 터치 입력 · 대화 · 설정 · 성능 표시 (DOM)
   본편과 같은 390×844 세로 스테이지, 같은 버튼 배치·키 매핑을 따른다.
   ========================================================= */
/* global ASSETS, DATA */
import * as THREE from 'three';
import { toW, PX } from './maps.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class UI {
  constructor(app) {
    this.app = app; this.labels = []; this.bars = new Map(); this.v = new THREE.Vector3();
    this.stage = $('stage'); this.layer = $('labels');
    this.title = document.createElement('div'); this.title.className = 'lb earned-title hero-title'; this.title.textContent = '한림고등학교최고아웃풋'; this.layer.appendChild(this.title);
    this.hint = document.createElement('div'); this.hint.className = 'lb hint'; this.layer.appendChild(this.hint); this.hint.hidden = true;
    this.icons();
    this.fit(); addEventListener('resize', () => this.fit());
  }
  icons() {
    const set = (sel, key) => { const el = document.querySelector(sel); if (el) el.src = ASSETS.url(key); };
    set('#bA img', 'icon.equip.weapon'); set('#bQ img', 'icon.skill.q_n'); set('#bW img', 'icon.skill.w_n'); set('#bE img', 'icon.skill.e_n'); set('#bR img', 'icon.skill.r_n'); set('#bP img', 'icon.mat.potion');
    $('por').src = ASSETS.url('portrait.hero_n');
    $('heroName').textContent = DATA.heroDisplay.name; $('heroEpithet').textContent = DATA.heroDisplay.epithet;
  }
  awake(on) {
    document.body.classList.toggle('awake', on);
    const set = (sel, k) => { document.querySelector(sel).src = ASSETS.url(k); };
    const s = on ? 't' : 'n'; set('#bQ img', 'icon.skill.q_' + s); set('#bW img', 'icon.skill.w_' + s); set('#bE img', 'icon.skill.e_' + s); set('#bR img', 'icon.skill.r_' + s);
    $('por').src = ASSETS.url(on ? 'portrait.hero_t' : 'portrait.hero_n'); $('rTxt').textContent = on ? 'ON' : 'OFF';
  }
  fit() { const s = Math.min(innerWidth / 390, innerHeight / 844); this.scale = s; this.stage.style.transform = `scale(${s})`; this.app.onResize && this.app.onResize(); }

  // ---------------------------------------------------------------- 입력
  bindInput(sim) {
    const IN = sim.S.input, st = this.stage;
    const local = e => { const r = st.getBoundingClientRect(), s = r.width / 390; return [(e.clientX - r.left) / s, (e.clientY - r.top) / s]; };
    const J = [86, 676];
    const moveJoy = ([x, y]) => { let dx = x - J[0], dy = y - J[1]; const d = Math.hypot(dx, dy), m = 40; if (d > m) { dx *= m / d; dy *= m / d; } IN.jx = dx / m; IN.jy = dy / m; $('knob').style.transform = `translate(${dx}px,${dy}px)`; };
    const z = $('joyZone'); let joyId = null;
    z.addEventListener('pointerdown', e => { joyId = e.pointerId; z.setPointerCapture(e.pointerId); moveJoy(local(e)); this.app.audio.unlock(); });
    z.addEventListener('pointermove', e => { if (e.pointerId === joyId) moveJoy(local(e)); });
    const end = e => { if (e.pointerId === joyId) { joyId = null; IN.jx = IN.jy = 0; $('knob').style.transform = ''; } };
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => z.addEventListener(t, end));
    const btn = (id, k) => { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); this.app.audio.unlock(); b.classList.add('p'); if (k === 'A') IN.hold = true; this.app.press(k); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => b.addEventListener(t, () => { b.classList.remove('p'); if (k === 'A') IN.hold = false; })); };
    btn('bA', 'A'); btn('bQ', 'Q'); btn('bW', 'W'); btn('bE', 'E'); btn('bR', 'R'); btn('bD', 'D'); btn('bP', 'P'); btn('bI', 'I');
    addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      this.app.audio.unlock(); IN.keys[e.key] = 1;
      if (this.dlg) { if (['Enter', ' ', 'f', 'F', 'z', 'Z', 'Escape'].includes(e.key)) { e.preventDefault(); this.dlgNext(); } return; }
      const m = { z: 'A', Z: 'A', ' ': 'A', q: 'Q', Q: 'Q', w: 'W', W: 'W', e: 'E', E: 'E', r: 'R', R: 'R', Shift: 'D', f: 'I', F: 'I', Enter: 'I', '1': 'P' }[e.key];
      if (e.key === 'Escape') { this.closeSettings(); return; }
      if (e.key === 'F2' || e.key === '`') { this.app.toggleFps(); return; }
      if (m && !e.repeat) { this.app.press(m); if (m === 'A') IN.hold = true; }
      if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.preventDefault();
    });
    addEventListener('keyup', e => { IN.keys[e.key] = 0; if (['z', 'Z', ' '].includes(e.key)) IN.hold = false; });
    addEventListener('blur', () => { IN.keys = {}; IN.hold = false; IN.jx = IN.jy = 0; });
    document.addEventListener('touchmove', e => { if (!e.target.closest('.scroll')) e.preventDefault(); }, { passive: false });
    addEventListener('contextmenu', e => e.preventDefault());
    $('bSet').onclick = () => this.openSettings();
    $('fpsBox').onclick = () => this.openSettings();
  }

  // ---------------------------------------------------------------- 프레임마다
  project(world, out) {
    const cam = this.app.engine.camera; this.v.copy(world).project(cam);
    out.x = (this.v.x + 1) / 2 * 390; out.y = (1 - this.v.y) / 2 * 844; out.vis = this.v.z < 1; return out;
  }
  lpos(x, y, h, out = {}) { const [X, Z] = toW(x, y); const W = this.app.world; return this.project(this.v.set(X, W.map.heightAt(X, Z) + h * PX, Z), out); }
  tick(sim, dt) {
    const H = sim.H, S = sim.S;
    $('hpf').style.width = (100 * H.hp / H.max).toFixed(1) + '%'; $('hpT').textContent = `${Math.ceil(H.hp)}/${H.max}`;
    $('tgf').style.width = H.tg.toFixed(1) + '%'; $('tgT').textContent = Math.floor(H.tg);
    document.body.classList.toggle('drain', H.T); document.body.classList.toggle('low', H.hp / H.max < .25 && !H.dead);
    $('lvT').textContent = 'Lv.' + S.lv;
    const cdBtn = (k, id) => { const b = $(id), c = H.cd[k], tot = DATA.skills[k].cd * (H.T && k !== 'E' ? .75 : 1); b.classList.toggle('oncd', c > 0); if (c > 0) { b.querySelector('.cd').textContent = Math.ceil(c); b.querySelector('.cd').style.setProperty('--p', (c / tot * 100).toFixed(0) + '%'); } if (b._was && c <= 0) { b.classList.remove('ready'); void b.offsetWidth; b.classList.add('ready'); } b._was = c > 0; };
    cdBtn('Q', 'bQ'); cdBtn('W', 'bW'); cdBtn('E', 'bE');
    // 영웅 칭호 (머리 위 금색)
    const hp = this.lpos(H.x, H.y, 92, {}); this.title.style.left = hp.x + 'px'; this.title.style.top = hp.y + 'px'; this.title.hidden = !hp.vis || H.dead > 0;
    // 상호작용 힌트
    const it = this.app.near; $('bI').classList.toggle('on', !!it);
    if (it) {
      $('bIt').textContent = it.label;
      const o = it.npc || it.obj; const p = this.lpos(o.x, o.y, it.npc ? 96 : 70, {}); this.hint.hidden = false; this.hint.style.left = p.x + 'px'; this.hint.style.top = p.y + 'px';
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
    }
    for (const [m, b] of this.bars) if (!seen.has(m)) { b.remove(); this.bars.delete(m); }
    if (this.boss) { $('bossF').style.width = Math.max(0, 100 * this.boss.hp / this.boss.max) + '%'; $('bossBb').classList.toggle('rage', this.boss.rage); }
  }
  num(e) {
    const cls = e.tier === -1 ? 'hurt' : e.tier === -2 ? 'heal' : e.tier >= 3 ? 'critT' : e.tier >= 2 ? 'crit' : e.tier >= 1 ? 'big' : '';
    this.addLabel(e.x, e.y, e.h, e.v.toLocaleString('en-US'), 'num ' + cls, e.tier >= 2 ? 1.1 : .8, (Math.random() - .5) * 24, true);
  }
  label(e) { this.addLabel(e.x, e.y, e.h, e.text, 'lb2 ' + e.cls, e.cls === 'exp' ? 1.2 : .95, 0, false); }
  addLabel(x, y, h, text, cls, life, vx, num) {
    const e = document.createElement('div'); e.className = 'lb ' + cls; e.textContent = text; this.layer.appendChild(e);
    this.labels.push({ e, x, y, h, t: 0, life, vx, num });
  }
  toast(t, ms = 1800) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(this._tt); this._tt = setTimeout(() => el.classList.remove('on'), ms); }
  banner(title, sub) { $('bnTitle').textContent = title; $('bnSub').textContent = sub || ''; const b = $('banner'); b.classList.remove('go'); void b.offsetWidth; b.classList.add('go'); }
  bossBar(m) { this.boss = m; $('bossBar').classList.toggle('on', !!m); }
  mapName(M) { $('mapName').textContent = M.name; $('mapSub').textContent = M.sub; document.body.classList.toggle('safe', !!M.safe); }
  clearWorldLabels() { for (const l of this.labels) l.e.remove(); this.labels = []; for (const b of this.bars.values()) b.remove(); this.bars.clear(); }

  // ---------------------------------------------------------------- 대화
  dialog({ name, portrait, lines, sub, onEnd, choices }) {
    this.dlg = { lines: lines.slice(), i: 0, onEnd, choices };
    const el = $('dlg'); el.hidden = false;
    $('dlgName').textContent = name; $('dlgSub').textContent = sub || '';
    const pi = $('dlgPor'); if (portrait) { pi.src = portrait; pi.hidden = false; } else pi.hidden = true;
    this.dlgShow();
  }
  dlgShow() {
    const d = this.dlg; $('dlgTxt').textContent = d.lines[d.i];
    const last = d.i >= d.lines.length - 1, ch = $('dlgCh'); ch.innerHTML = '';
    if (last && d.choices) for (const c of d.choices) { const b = document.createElement('button'); b.className = 'opt'; b.textContent = c.label; b.onclick = ev => { ev.stopPropagation(); this.dlgClose(); c.fn && c.fn(); }; ch.appendChild(b); }
    $('dlgMore').textContent = last ? (d.choices ? '' : '닫기 ▸') : '다음 ▸';
  }
  dlgNext() { const d = this.dlg; if (!d) return; if (d.i < d.lines.length - 1) { d.i++; this.dlgShow(); } else if (!d.choices) this.dlgClose(); }
  dlgClose() { const d = this.dlg; this.dlg = null; $('dlg').hidden = true; d && d.onEnd && d.onEnd(); }

  // ---------------------------------------------------------------- 설정·성능
  openSettings() {
    const A = this.app, q = A.engine.q, s = A.save.settings;
    const el = $('settings'); el.hidden = false; A.sim.S.paused = true;
    const sel = (id, opts, v) => `<select id="${id}">${opts.map(([k, l]) => `<option value="${k}"${k === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
    const B = A.save.bench || [];
    $('setBody').innerHTML = `
      <div class="srow"><span>그래픽 품질</span><div class="seg">${['low', 'mid', 'high'].map(k => `<button data-q="${k}" class="${s.preset === k ? 'on' : ''}">${{ low: '저사양', mid: '중간', high: '고품질' }[k]}</button>`).join('')}</div></div>
      <div class="srow"><span>해상도 <b id="resV">${Math.round(q.res * 100)}%</b> <i class="muted">(${A.engine.pixelRatio.toFixed(2)}x)</i></span><input id="sRes" type="range" min="35" max="100" step="5" value="${Math.round(q.res * 100)}"></div>
      <div class="srow"><span>그림자 품질</span>${sel('sSh', [['off', '끄기'], ['low', '낮음 512'], ['mid', '중간 1024'], ['high', '높음 2048']], q.shadow)}</div>
      <div class="srow"><span>수면 반사</span>${sel('sRef', [['off', '끄기'], ['half', '절반'], ['full', '전체']], q.reflect)}</div>
      <div class="srow chk"><label><input type="checkbox" id="sPost" ${q.post ? 'checked' : ''}> 후처리</label><label><input type="checkbox" id="sBloom" ${q.bloom ? 'checked' : ''}> 빛 번짐</label><label><input type="checkbox" id="sDof" ${q.dof ? 'checked' : ''}> 심도</label></div>
      <div class="srow chk"><label><input type="checkbox" id="sFps" ${s.fps ? 'checked' : ''}> FPS 표시</label><label><input type="checkbox" id="sAuto" ${s.auto ? 'checked' : ''}> 자동 품질</label><label><input type="checkbox" id="sSfx" ${s.sfx ? 'checked' : ''}> 효과음</label></div>
      <div class="srow"><button class="btn gold" id="sBench">성능 측정 (15초)</button><button class="btn" id="sClose">닫기</button></div>
      <div class="bench scroll">${B.length ? B.slice(-6).reverse().map(b => `<div><b>${esc(b.map)} · ${esc(b.label)}</b> ${b.w}×${b.h}@${b.pr}x — 평균 <b>${b.avgFps.toFixed(1)}</b> FPS · 1% ${b.low1Fps.toFixed(1)} · p95 ${b.p95Ms.toFixed(1)}ms · 30미만 ${(b.under30 * 100).toFixed(0)}%<br><i class="muted">${esc(b.gpu || '')} · ${esc(b.at)}</i></div>`).join('') : '<i class="muted">측정 기록 없음</i>'}</div>
      <div class="srow dev"><span class="muted">테스트</span><button class="btn" data-go="town">마을</button><button class="btn" data-go="smithy">대장간</button><button class="btn" data-go="ruins">폐허</button><button class="btn" id="sBoss">펜리 소환</button><button class="btn" id="sTg">투기 100</button></div>
      <div class="xs muted" style="margin-top:6px">데모 저장 키 <code>hd2dDemo.v1</code> — 본편 <code>pxrpg3.save</code>/<code>pxrpg3.dev</code> 와 분리. <a href="./" style="color:#e8d49a">본편으로 ▸</a></div>`;
    const upd = () => A.applyQuality({ res: +$('sRes').value / 100, shadow: $('sSh').value, reflect: $('sRef').value, post: $('sPost').checked, bloom: $('sBloom').checked, dof: $('sDof').checked }, 'custom');
    el.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { A.setPreset(b.dataset.q); this.openSettings(); });
    $('sRes').oninput = () => { $('resV').textContent = $('sRes').value + '%'; }; $('sRes').onchange = upd;
    ['sSh', 'sRef', 'sPost', 'sBloom', 'sDof'].forEach(id => $(id).onchange = upd);
    $('sFps').onchange = () => { s.fps = $('sFps').checked; A.persist(); A.toggleFps(s.fps); };
    $('sAuto').onchange = () => { s.auto = $('sAuto').checked; A.persist(); };
    $('sSfx').onchange = () => { s.sfx = $('sSfx').checked; A.persist(); };
    $('sBench').onclick = () => { this.closeSettings(); A.bench(15); };
    $('sClose').onclick = () => this.closeSettings();
    el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { this.closeSettings(); A.go(b.dataset.go); });
    $('sBoss').onclick = () => { this.closeSettings(); A.go('ruins').then(() => { A.sim.S.mons.forEach(m => { m.hp = 0; m.dead = 2.3; }); A.sim.dev.boss(); }); };
    $('sTg').onclick = () => { A.sim.dev.tg(); this.toast('투기 100'); };
  }
  closeSettings() { $('settings').hidden = true; if (!this.dlg) this.app.sim.S.paused = false; }
  fps(st, eng) {
    if (!st) return; const q = eng.q, r = eng.renderer.info.render;
    $('fpsBox').innerHTML = `<b class="${st.avgFps < 30 ? 'bad' : st.avgFps < 50 ? 'mid' : 'ok'}">${st.avgFps.toFixed(0)}</b> FPS · 1% ${st.low1Fps.toFixed(0)} · ${st.avgMs.toFixed(1)}ms<br>DC ${r.calls} · ${(r.triangles / 1000).toFixed(0)}k tri · ${esc(this.app.save.settings.preset === 'custom' ? '사용자' : q.label)} ${eng.pixelRatio.toFixed(2)}x`;
  }
  deathScreen(on, fn) { const d = $('death'); d.hidden = !on; if (on) $('deathBtn').onclick = () => { d.hidden = true; fn(); }; }
  fade(v) { $('fade').style.opacity = v; }
}
