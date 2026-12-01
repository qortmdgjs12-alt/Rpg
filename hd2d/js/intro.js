/* =========================================================
   v4.4 타이틀 · 오프닝 (HTML/CSS 타임라인)
   - 첫 방문(저장 없음)에만 타이틀 → 「게임 시작」(오디오 잠금 해제) → 30초 오프닝 → 캐릭터 선택.
   - 기존 사용자·lab·bench·job 주소는 기존처럼 바로 캐릭터 선택(강제 오프닝 없음).
   - 건너뛰기(버튼·Esc·Enter), 다시 보기(캐릭터 선택·설정). 게임 상태를 바꾸지 않는다.
   - 시계는 인트로 음악의 재생 위치를 따른다. 음악을 못 쓰면 실제 시간으로 진행.
   ========================================================= */
const BASE = 'assets/hd2d/v44/intro/';
/** 투명 용 원화 파일명. v4.4.1 에서 검은 SVG 실루엣을 제거했으므로 기본은 비표시(null).
    새 원화를 BASE 폴더에 넣고 파일명을 지정하면 독립 레이어에서 비행·낙하 연출로 표시된다. */
export const DRAGON_ART = null;
const FALLBACK_TIMELINE = { duration: 30, scenes: [
  { at: 0, image: 'kingdom.webp', text: '오래전, 대륙은 하나의 왕관 아래 평화를 누렸다.' },
  { at: 5, image: 'darkness.webp', text: '그러나 심연에서 깨어난 고대의 용이 하늘을 불태웠다.', dragon: true },
  { at: 11, image: 'hero.webp', text: '모든 희망이 사라질 때, 이름 없는 용사가 검을 들었다.' },
  { at: 17, image: 'battle.webp', text: '용사는 마지막 일격으로 용을 쓰러뜨렸다. 그러나 심연은 사라지지 않았다.', dragon: true, defeat: true },
  { at: 23, image: 'ruins.webp', text: '오랜 세월이 흐른 지금, 다시 어둠이 움직인다. 이제 너의 이야기가 시작된다.' },
] };
// 장면별 카메라: 시작·끝 배율과 이동(%) — 화면 이동과 확대
const MOVES = [
  { s0: 1.04, s1: 1.16, x0: -2, x1: 2, y0: 1, y1: -2 },
  { s0: 1.18, s1: 1.06, x0: 2, x1: -1, y0: -2, y1: 1 },
  { s0: 1.05, s1: 1.2, x0: 0, x1: -3, y0: 2, y1: -1 },
  { s0: 1.12, s1: 1.22, x0: -3, x1: 3, y0: 0, y1: 1 },
  { s0: 1.2, s1: 1.04, x0: 2, x1: 0, y0: -1, y1: 1 },
];
const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const clamp01 = v => Math.max(0, Math.min(1, v));
const el = (tag, cls, parent, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; parent && parent.appendChild(e); return e; };

export class Intro {
  constructor(app) { this.app = app; this.active = false; this.timeline = null; }
  async loadTimeline() {
    if (this.timeline) return this.timeline;
    try {
      const r = await fetch(BASE + 'timeline.json?v=' + (window.HD2D_BUILD || '0'));
      const t = r.ok ? await r.json() : null;
      this.timeline = t && Array.isArray(t.scenes) && t.scenes.length ? t : FALLBACK_TIMELINE;
    } catch (e) { this.timeline = FALLBACK_TIMELINE; }
    return this.timeline;
  }
  preloadImages() { for (const s of FALLBACK_TIMELINE.scenes) { const i = new Image(); i.decoding = 'async'; i.src = BASE + s.image; } }

  /** 첫 방문 타이틀. 시작 버튼 = 오디오 잠금 해제 */
  title({ onStart, onIntro, showIntroButton }) {
    this.preloadImages();
    const stage = document.getElementById('stage');
    const root = el('section', 'title44', stage); root.id = 'title44';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', '타이틀');
    root.innerHTML = `<div class="t44bg" style="background-image:url('${BASE}kingdom.webp')"></div><div class="i44fog a"></div><div class="i44fog b"></div><canvas class="i44embers"></canvas>
      <div class="t44logo"><h1>픽셀 대륙 RPG</h1><p>Chronicles of the Abyss</p></div>
      <div class="t44menu"><button class="btn gold t44start" id="t44start">게임 시작</button>
      ${showIntroButton ? '<button class="btn t44intro" id="t44intro">오프닝 보기</button>' : ''}
      <small>소리가 켜집니다 · 설정에서 음량을 조절할 수 있어요</small></div>`;
    this.embers(root.querySelector('canvas'), () => !!root.isConnected, .5);
    const done = fn => () => { this.app.audio.unlock(); root.classList.add('out'); setTimeout(() => root.remove(), 420); fn(); };
    root.querySelector('#t44start').onclick = done(onStart);
    if (showIntroButton) root.querySelector('#t44intro').onclick = done(onIntro);
    root.querySelector('#t44start').focus({ preventScroll: true });
    this.titleEl = root;
  }

  /** 30초 오프닝 재생. onEnd(skipped) */
  async play(onEnd) {
    if (this.active) return;
    this.active = true;
    const A = this.app.audio, tl = await this.loadTimeline(), reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stage = document.getElementById('stage');
    const root = el('section', 'intro44' + (reduce ? ' reduce' : ''), stage); root.id = 'intro44';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', '오프닝');
    root.innerHTML = `<div class="i44shot"><div class="i44img"></div></div><div class="i44shot"><div class="i44img"></div></div>
      <img class="i44dragon" id="openingDragon" alt="" hidden>
      <div class="i44fog a"></div><div class="i44fog b"></div><canvas class="i44embers"></canvas>
      <div class="i44flash"></div><div class="i44bar top"></div><div class="i44bar bot"></div>
      <p class="i44sub" aria-live="polite"></p>
      <div class="i44card"><h1>픽셀 대륙 RPG</h1><p>Chronicles of the Abyss</p></div>
      <div class="i44black"></div>
      <button class="btn i44skip" id="i44skip">건너뛰기 ▸</button>`;
    const shots = [...root.querySelectorAll('.i44shot')], sub = root.querySelector('.i44sub'), black = root.querySelector('.i44black');
    const dragon = root.querySelector('.i44dragon'), flash = root.querySelector('.i44flash'), card = root.querySelector('.i44card');
    if (DRAGON_ART) { dragon.onload = () => { dragon.hidden = false; }; dragon.onerror = () => { dragon.hidden = true; }; dragon.src = BASE + DRAGON_ART; }
    const scenes = tl.scenes.map((s, i) => ({ ...s, end: i + 1 < tl.scenes.length ? tl.scenes[i + 1].at : tl.duration, i }));
    const D = tl.duration || 30;
    let ember = 0.4;
    this.embers(root.querySelector('canvas'), () => this.active, () => ember, reduce);
    // 음악을 시계로 사용 (최대 1.5초 대기 후 실제 시간으로 대체)
    A.music('intro');
    const t0 = performance.now();
    let clockStart = null, useMusic = false;
    const finish = skipped => {
      if (!this.active) return; this.active = false;
      removeEventListener('keydown', onKey, true);
      root.classList.add('out'); setTimeout(() => root.remove(), 500);
      this.played = { skipped, at: this.time };
      onEnd && onEnd(skipped);
    };
    const onKey = e => { if (['Escape', 'Enter', 'Space'].includes(e.code)) { e.preventDefault(); e.stopPropagation(); finish(true); } };
    addEventListener('keydown', onKey, true);
    root.querySelector('#i44skip').onclick = () => finish(true);
    this.skip = () => finish(true);
    let shown = -1, front = 0;
    const frame = () => {
      if (!this.active) return;
      const mt = A.cur && A.cur.id === 'intro' ? A.musicTime() : null;
      if (clockStart === null) {
        if (mt !== null) { useMusic = true; clockStart = 0; }
        else if (performance.now() - t0 > 1500) clockStart = performance.now();
      } else if (useMusic && mt === null) {   // 곡이 먼저 끝나거나 멈추면 마지막 위치에서 실제 시간으로 이어간다
        useMusic = false; clockStart = performance.now() - (this.time || 0) * 1000;
      }
      const t = clockStart === null ? 0 : useMusic ? Math.max(0, mt ?? 0) : (performance.now() - clockStart) / 1000;
      this.time = t; this.clock = useMusic ? 'music' : 'wall';
      if (t >= D) return finish(false);
      const s = scenes.find(x => t >= x.at && t < x.end) || scenes[scenes.length - 1];
      if (s.i !== shown) {   // 장면 전환: 앞뒤 레이어 교차
        shown = s.i; front = 1 - front;
        shots[front].querySelector('.i44img').style.backgroundImage = `url('${BASE}${s.image}')`;
        sub.textContent = s.text || '';
        ember = s.dragon ? 1 : s.i === scenes.length - 1 ? .7 : .35;
      }
      const len = s.end - s.at, p = clamp01((t - s.at) / len), m = MOVES[s.i % MOVES.length];
      const k = reduce ? 0 : ease(p), sc = m.s0 + (m.s1 - m.s0) * k;
      shots[front].style.opacity = 1; shots[1 - front].style.opacity = 0;
      shots[front].querySelector('.i44img').style.transform = `scale(${sc.toFixed(4)}) translate(${(m.x0 + (m.x1 - m.x0) * k).toFixed(2)}%,${(m.y0 + (m.y1 - m.y0) * k).toFixed(2)}%)`;
      // 암전: 장면 시작 0.9초 페이드 인, 끝 0.6초 페이드 아웃 (첫 장면은 1.6초 페이드 인)
      const fin = s.i === 0 ? 1.6 : .9, fout = .6;
      let b = Math.max(1 - (t - s.at) / fin, (t - (s.end - fout)) / fout);
      if (t > D - 1.2) b = Math.max(b, (t - (D - 1.2)) / 1.2);
      black.style.opacity = clamp01(b).toFixed(3);
      // 자막: 장면 시작 0.7초 뒤 등장, 끝 0.8초 전 퇴장
      const so = clamp01(Math.min((t - s.at - .7) / .6, (s.end - .8 - t) / .5));
      sub.style.opacity = so.toFixed(3); sub.style.transform = `translateY(${((1 - so) * 8).toFixed(1)}px)`;
      // 용 실루엣: 하늘을 가로지르고, 쓰러지는 장면에서는 추락하며 사라진다
      if (s.dragon) {
        const q = reduce ? .5 : p;
        let x = -30 + q * 70, y = 6 + Math.sin(q * 6.28) * 3, r = -4 + q * 6, o = clamp01(Math.min(q * 4, (1 - q) * 4));
        if (s.defeat) { const hitT = .32; x = 48 + q * 14; y = -2 + Math.sin(q * 6.28) * 2; if (q > hitT) { const f = (q - hitT) / (1 - hitT); y += f * f * 70; r += f * 38; o *= 1 - f; } }
        dragon.style.opacity = o.toFixed(3); dragon.style.transform = `translate(${x.toFixed(1)}%,${y.toFixed(1)}%) rotate(${r.toFixed(1)}deg) scale(${(1 + q * .25).toFixed(3)})`;
      } else dragon.style.opacity = 0;
      // 마지막 일격의 섬광
      const fl = s.defeat ? Math.max(0, 1 - Math.abs((t - (s.at + len * .32)) / .18)) : 0;
      flash.style.opacity = (fl * (reduce ? .25 : .8)).toFixed(3);
      // 마지막 장면 끝 무렵 제목
      const co = clamp01(Math.min((t - (D - 3.6)) / 1, (D - .4 - t) / .6));
      card.style.opacity = co.toFixed(3);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  /** 불씨: 가벼운 2D 캔버스 입자 */
  embers(canvas, alive, amount, reduce) {
    if (reduce) { canvas.style.display = 'none'; return; }
    const ctx = canvas.getContext('2d'), parts = [];
    const loop = () => {
      if (!alive()) return;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      const want = Math.round((typeof amount === 'function' ? amount() : amount) * 70);
      while (parts.length < want) parts.push({ x: Math.random() * w, y: h + Math.random() * h * .3, v: 12 + Math.random() * 30, s: .6 + Math.random() * 1.8, ph: Math.random() * 6.28, a: .4 + Math.random() * .6 });
      if (parts.length > want) parts.length = want;
      ctx.clearRect(0, 0, w, h); ctx.globalCompositeOperation = 'lighter';
      for (const p of parts) {
        p.y -= p.v / 60; p.ph += .03; p.x += Math.sin(p.ph) * .35;
        if (p.y < -10) { p.y = h + 5; p.x = Math.random() * w; }
        const f = Math.min(1, p.y / h * 1.4) * p.a;
        ctx.fillStyle = `rgba(255,${120 + (p.s * 40 | 0)},60,${f.toFixed(3)})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, 6.283); ctx.fill();
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}
