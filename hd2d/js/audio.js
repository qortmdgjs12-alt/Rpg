/* =========================================================
   HD-2D 오디오
   - 기존 절차 합성음 API(hit·fist·clang·roar·whoosh·awake·quake·duck)는 그대로 유지하고,
     v4.4 음원(assets/hd2d/v44)을 BGM·SFX 버스로 추가한다.
   - BGM: 필요한 곡만 요청 시 받아 디코딩(최대 3곡 캐시), 앞뒤 무음을 잘라 끊김 없는 반복,
     0.8초 크로스페이드(동시 최대 2곡). 같은 곡 재요청은 무시 → 메뉴 여닫기로 재시작하지 않음.
   - SFX: 첫 사용 전에 작은 WAV 를 미리 받아 두고, 동시 12음 제한·같은 음 25ms 중복 방지.
     파일을 아직 못 받았거나 실패하면 해당 호출에 한해 기존 합성음으로 대신한다(동시 재생하지 않음).
   - iOS Safari: 사용자 입력에서 AudioContext 생성·resume, 탭 숨김 시 suspend, 복귀·다음 터치에 resume.
   ========================================================= */
const BASE = 'assets/hd2d/v44/';
const ver = () => '?v=' + (window.HD2D_BUILD || '0');
export const MUSIC = {
  title: { file: 'music/title.mp3', loop: true }, intro: { file: 'music/intro.mp3', loop: false },
  village: { file: 'music/village.mp3', loop: true }, interior: { file: 'music/interior.mp3', loop: true },
  ruins: { file: 'music/ruins.mp3', loop: true }, boss: { file: 'music/boss.mp3', loop: true },
};
export const SFX_IDS = ['arca_awake', 'awakening_blast', 'barrage', 'blink', 'charge', 'charge_impact', 'clap', 'collapse', 'dagger', 'death', 'dodge', 'forge',
  'gravity', 'heal', 'heartbeat', 'iron_awake', 'legendary', 'levelup', 'loot', 'mana_bolt', 'parry', 'punch_left', 'punch_right', 'quest_complete',
  'shadow_awake', 'shadow_step', 'sword_hit', 'sword_swing', 'time_warp', 'ui_click', 'ui_open', 'wolf_roar'];
const MAX_VOICES = 12, MUSIC_CACHE = 3, FADE = .8, SOUND_KEY = 'hd2dDemo.v4.sound';
export const DEFAULT_SOUND = { bgmVol: .7, sfxVol: .9, mute: false, introSeen: false };

export class Audio {
  constructor(app) {
    this.app = app; this.ctx = null; this.unlocked = false;
    const stored = readPrefs();
    this.prefs = { ...DEFAULT_SOUND, ...(stored || {}) };
    // v4.4.0(main)은 BGM 음량을 hd2dDemo.v4 설정의 bgmVolume(0–100)에 저장했다 → 새 사운드 저장으로 한 번 이전
    const legacy = app.save?.settings?.bgmVolume;
    if (!stored && Number.isFinite(legacy)) { this.prefs.bgmVol = Math.min(100, Math.max(0, legacy)) / 100; writePrefs(this.prefs); this.migrated = true; }
    this.musicCache = new Map(); this.musicLoads = new Map(); this.sfxCache = new Map(); this.sfxLoads = new Map();
    this.voices = []; this.lastPlay = new Map(); this.want = null; this.cur = null; this.old = null; this.token = 0;
    this.log = []; this.lastFile = 0; this.failed = new Set();
    // 탭 숨김·화면 잠금 → 정지, 복귀 → 재개 (사용자가 잠금 해제한 뒤에만)
    const sleep = () => { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {}); };
    document.addEventListener('visibilitychange', () => document.hidden ? sleep() : this.resume());
    addEventListener('pagehide', sleep); addEventListener('pageshow', () => this.resume());
    // iOS 는 전화·다른 앱 소리 뒤 'interrupted' 가 되므로 다음 터치에서 다시 깨운다
    for (const t of ['pointerdown', 'touchend', 'keydown']) document.addEventListener(t, () => { if (this.unlocked) this.resume(); }, { capture: true, passive: true });
  }
  /** 사용자 입력 안에서 호출해야 한다 (iOS 자동재생 제한) */
  unlock() {
    if (!this.ctx) {
      try {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        const c = this.ctx;
        this.out = c.createGain(); this.out.connect(c.destination);
        this.musicBus = c.createGain(); this.musicBus.connect(this.out);
        this.musicDuck = c.createGain(); this.musicDuck.connect(this.musicBus);
        this.sfxBus = c.createGain(); this.sfxBus.connect(this.out);
        this.master = c.createGain(); this.master.gain.value = .35; this.master.connect(this.sfxBus);   // 기존 합성음 경로
        this.ambient = c.createGain(); this.ambient.connect(this.master);
        this.applyVolume();
        const b = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0);   // iOS 잠금 해제용 무음
      } catch (e) { this.ctx = null; return; }
    }
    this.unlocked = true; this.resume();
    if (this.want && (!this.cur || this.cur.id !== this.want)) this.music(this.want, true);
  }
  resume() { if (this.ctx && this.unlocked && !document.hidden && this.ctx.state !== 'running' && this.ctx.state !== 'closed') this.ctx.resume().catch(() => {}); }
  get on() { return this.ctx && this.app.save?.settings?.sfx !== false && !this.prefs.mute; }

  // ---------------------------------------------------------------- 설정
  setPref(k, v) { this.prefs[k] = v; writePrefs(this.prefs); this.applyVolume(); }
  applyVolume() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, p = this.prefs, mute = p.mute ? 0 : 1;
    this.musicBus.gain.setTargetAtTime(p.bgmVol * mute * .8, t, .05);
    this.sfxBus.gain.setTargetAtTime(p.sfxVol * mute, t, .05);
  }

  // ---------------------------------------------------------------- BGM
  /** 원하는 곡을 지정한다. 같은 곡이면 아무것도 하지 않는다(재시작 없음). null 이면 페이드 아웃 */
  music(id, force) {
    if (!force && this.want === id) return;
    this.want = id;
    if (!this.ctx || !this.unlocked) return;
    if (!force && this.cur && this.cur.id === id) return;
    const token = ++this.token;
    if (!id) { this.fadeOut(); return; }
    this.loadMusic(id).then(m => {
      if (token !== this.token || this.want !== id) return;
      if (!m) { this.fadeOut(); return; }   // 로드 실패: 무음으로 (게임 진행에는 영향 없음)
      this.startMusic(id, m);
    });
  }
  startMusic(id, m, offset = 0) {
    const c = this.ctx, t = c.currentTime, def = MUSIC[id];
    if (this.old) { try { this.old.src.stop(); } catch (e) { /* 이미 정지 */ } this.old = null; }   // 동시 최대 2곡
    if (this.cur) { const o = this.cur; o.g.gain.cancelScheduledValues(t); o.g.gain.setValueAtTime(o.g.gain.value, t); o.g.gain.linearRampToValueAtTime(0, t + FADE); try { o.src.stop(t + FADE + .05); } catch (e) { /* 무시 */ } this.old = o; }
    const src = c.createBufferSource(), g = c.createGain();
    src.buffer = m.buffer;
    if (def.loop) { src.loop = true; src.loopStart = m.start; src.loopEnd = m.end; }   // 인코더 앞뒤 무음 제외 → 이음새 최소화
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + FADE);
    src.connect(g).connect(this.musicDuck);
    src.start(t, m.start + offset);
    const entry = { id, src, g, startedAt: t - offset, start: m.start };
    src.onended = () => { if (this.cur === entry) { this.cur = null; if (this.onMusicEnd) this.onMusicEnd(id); } if (this.old === entry) this.old = null; };
    this.cur = entry; this.touch(id);
    this.log.push({ t: performance.now(), music: id });
  }
  fadeOut(sec = FADE) {
    if (!this.cur || !this.ctx) return;
    const o = this.cur, t = this.ctx.currentTime; this.cur = null;
    o.g.gain.cancelScheduledValues(t); o.g.gain.setValueAtTime(o.g.gain.value, t); o.g.gain.linearRampToValueAtTime(0, t + sec);
    try { o.src.stop(t + sec + .05); } catch (e) { /* 무시 */ }
    if (this.old) { try { this.old.src.stop(); } catch (e) { /* 무시 */ } }
    this.old = o;
  }
  /** 현재 곡의 재생 위치(초) — 인트로 타임라인 동기화용 */
  musicTime() { return this.cur && this.ctx ? this.ctx.currentTime - this.cur.startedAt : null; }
  touch(id) { const m = this.musicCache.get(id); if (m) { this.musicCache.delete(id); this.musicCache.set(id, m); } }
  loadMusic(id) {
    if (this.musicCache.has(id)) return Promise.resolve(this.musicCache.get(id));
    if (this.musicLoads.has(id)) return this.musicLoads.get(id);
    const p = this.fetchDecode(MUSIC[id].file).then(buffer => {
      this.musicLoads.delete(id);
      if (!buffer) { this.failed.add('music:' + id); return null; }
      const m = { buffer, ...trim(buffer) };
      this.musicCache.set(id, m);
      for (const k of this.musicCache.keys()) {   // 디코딩된 곡은 최대 3곡만 유지
        if (this.musicCache.size <= MUSIC_CACHE) break;
        if (k !== id && k !== this.cur?.id && k !== this.old?.id) this.musicCache.delete(k);
      }
      return m;
    });
    this.musicLoads.set(id, p); return p;
  }
  /** 컷인 동안 BGM·환경음 감쇠 (기존 duck 와 같은 신호) */
  duck(on) {
    if (!this.ambient || this.ducking === on) return;
    this.ducking = on;
    const t = this.ctx.currentTime;
    this.ambient.gain.setTargetAtTime(on ? .23 : 1, t, .06);
    this.musicDuck.gain.setTargetAtTime(on ? .18 : 1, t, on ? .05 : .35);
  }

  // ---------------------------------------------------------------- SFX
  preload(ids) { if (!this.ctx) return; for (const id of ids) this.loadSfx(id); }
  loadSfx(id) {
    if (this.sfxCache.has(id) || this.sfxLoads.has(id) || !SFX_IDS.includes(id)) return;
    this.sfxLoads.set(id, this.fetchDecode('sfx/' + id + '.wav').then(b => { this.sfxCache.set(id, b || null); this.sfxLoads.delete(id); if (!b) this.failed.add('sfx:' + id); }));
  }
  /** 파일 효과음 재생. 준비되지 않았거나 실패하면 fallback(기존 합성음)을 대신 실행. 파일 재생 여부를 돌려준다 */
  sfx(id, { vol = 1, rate = 1, fallback, gap = .025 } = {}) {
    if (!this.on) return false;
    const b = this.sfxCache.get(id);
    if (!b) { if (b === undefined) this.loadSfx(id); if (fallback) fallback(); this.log.push({ t: performance.now(), sfx: id, src: fallback ? 'synth' : 'none' }); return false; }
    const c = this.ctx, now = c.currentTime;
    if (now - (this.lastPlay.get(id) ?? -1) < gap) return true;   // 같은 음 연타 방지
    this.lastPlay.set(id, now);
    this.voices = this.voices.filter(v => !v.done);
    if (this.voices.length >= MAX_VOICES) { const v = this.voices.shift(); try { v.src.stop(); } catch (e) { /* 무시 */ } }
    const src = c.createBufferSource(), g = c.createGain();
    src.buffer = b; src.playbackRate.value = rate; g.gain.value = vol;
    src.connect(g).connect(this.sfxBus); src.start(now);
    const v = { src, done: false }; src.onended = () => { v.done = true; }; this.voices.push(v);
    this.lastFile = performance.now(); this.log.push({ t: this.lastFile, sfx: id, src: 'file' });
    if (this.log.length > 400) this.log.splice(0, 200);
    return true;
  }
  fetchDecode(file) {
    return fetch(BASE + file + ver()).then(r => r.ok ? r.arrayBuffer() : null).then(a => a && decode(this.ctx, a)).catch(() => null);
  }

  // ---------------------------------------------------------------- v4.4.0(main) API 호환
  get track() { return this.want; }
  selectMusic(track) { this.music(track); }
  clip(name) { return this.sfx(name); }
  get musicVolume() { return Math.round(this.prefs.bgmVol * 100); }
  setMusicVolume(value) { this.setPref('bgmVol', Math.min(100, Math.max(0, +value || 0)) / 100); }

  // ---------------------------------------------------------------- 기존 합성음 (변경 없음)
  noise(dur, f0, f1, gain = .5, q = 1, type = 'lowpass', ambient = false) {
    if (!this.on) return; const c = this.ctx, n = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    const s = c.createBufferSource(); s.buffer = b; const f = c.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, c.currentTime); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), c.currentTime + dur);
    const g = c.createGain(); g.gain.value = gain; s.connect(f).connect(g).connect(ambient ? this.ambient : this.master); s.start();
  }
  tone(freq, dur, gain = .3, type = 'sine', slide = 1, ambient = false) {
    if (!this.on) return; const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(freq, c.currentTime); o.frequency.exponentialRampToValueAtTime(freq * slide, c.currentTime + dur);
    g.gain.setValueAtTime(gain, c.currentTime); g.gain.exponentialRampToValueAtTime(.0001, c.currentTime + dur); o.connect(g).connect(ambient ? this.ambient : this.master); o.start(); o.stop(c.currentTime + dur);
  }
  hit(power = 1, crit) { this.noise(.12 + power * .03, 2400, 200, .45 + power * .1); this.tone(110 - power * 10, .14, .45, 'sine', .5); if (crit) this.tone(880, .12, .12, 'triangle', .6); }
  fist(hand, heavy) {
    if (heavy) {
      this.noise(.15, 7000, 900, .65, 1, 'highpass');
      this.tone(85, .26, .6, 'sine', .48);
    } else {
      this.noise(.065, hand > 0 ? 2000 : 2700, 260, .39);
      this.tone(hand > 0 ? 104 : 124, .09, .28, 'sine', .52);
    }
  }
  clang(ambient = false) { for (const [f, g] of [[1180, .14], [1730, .08], [2610, .05]]) this.tone(f, .5, g, 'sine', .995, ambient); this.noise(.06, 6000, 2000, .2, 1, 'highpass', ambient); }
  roar() { this.noise(1.0, 400, 90, .7, 6, 'bandpass', true); this.tone(70, .9, .35, 'sawtooth', .7, true); }
  whoosh() { this.noise(.22, 600, 3000, .25, 2, 'bandpass'); }
  awake() { this.tone(55, 1.0, .5, 'sawtooth', .5); this.noise(.8, 3000, 80, .5); }
  quake() { this.noise(.5, 300, 40, .8); this.tone(48, .5, .5, 'sine', .6); }
}

/** Safari 구버전은 decodeAudioData 가 콜백만 지원 */
function decode(ctx, data) {
  return new Promise(res => { try { const p = ctx.decodeAudioData(data, res, () => res(null)); if (p && p.then) p.then(res, () => res(null)); } catch (e) { res(null); } });
}
/** MP3 인코더 지연·패딩으로 생긴 앞뒤 무음을 찾아 반복 구간을 정한다 */
export function trim(buffer) {
  const d = buffer.getChannelData(0), n = d.length, th = 1e-3;
  let a = 0, b = n - 1;
  while (a < n && Math.abs(d[a]) < th) a++;
  while (b > a && Math.abs(d[b]) < th) b--;
  const sr = buffer.sampleRate;
  if (b - a < sr) return { start: 0, end: buffer.duration };
  return { start: a / sr, end: (b + 1) / sr };
}
function readPrefs() { try { return JSON.parse(localStorage.getItem(SOUND_KEY)); } catch (e) { return null; } }
function writePrefs(p) { try { localStorage.setItem(SOUND_KEY, JSON.stringify(p)); } catch (e) { /* 사생활 보호 모드 등 */ } }
export { SOUND_KEY };
