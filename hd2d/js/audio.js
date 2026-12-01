/* HD-2D music and the existing Web Audio sound effects. */
const audioFile = name => new URL('../../assets/hd2d/v44/' + name, import.meta.url).href;
const HANMA_SFX = ['clap', 'punch_left', 'punch_right', 'charge', 'awakening_blast'];

export class Audio {
  constructor(app) {
    this.app = app;
    this.ctx = null;
    this.music = null;
    this.track = null;
    this.unlocked = false;
    this.sounds = new Map();
    this.voices = 0;
    const activate = e => { if (e.isTrusted) this.unlock(); };
    for (const event of ['pointerup', 'keydown', 'click']) document.addEventListener(event, activate, true);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pauseMusic();
      else if (this.unlocked) { this.resumeContext(); this.playMusic(); }
    });
  }

  unlock() {
    if (!this.ctx) {
      try {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.master = this.ctx.createGain();
        this.master.gain.value = .35;
        this.master.connect(this.ctx.destination);
        this.ambient = this.ctx.createGain();
        this.ambient.connect(this.master);
      } catch (e) { this.ctx = null; }
    }
    this.resumeContext();
    this.unlocked = true;
    this.playMusic();
    if (this.on && this.app.sim?.job.id === 'hanma') this.loadHanmaSfx();
  }

  resumeContext() {
    if (this.ctx && (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted')) {
      this.ctx.resume().catch(() => {});
    }
  }

  get musicVolume() {
    const value = this.app.save.settings.bgmVolume;
    return Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 40;
  }

  selectMusic(track) {
    if (track === this.track) return;
    this.track = track;
    this.failedTrack = null;
    this.pauseMusic();
    this.playMusic();
  }

  createMusic() {
    this.music = document.createElement('audio');
    this.music.loop = true;
    this.music.preload = 'none';
    if (this.ctx?.createMediaElementSource) {
      try {
        // The gain node also controls volume on browsers that ignore HTMLMediaElement.volume.
        const gain = this.ctx.createGain();
        this.ctx.createMediaElementSource(this.music).connect(gain);
        gain.connect(this.ctx.destination);
        this.musicGain = gain;
      } catch (e) { /* Fall back to the media element's volume control. */ }
    }
    this.updateMusicGain();
  }

  updateMusicGain() {
    if (!this.music) return;
    const volume = this.musicVolume / 100;
    const target = volume * (this.ducking ? .23 : 1);
    this.music.muted = volume === 0;
    if (this.musicGain) this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, .045);
    else this.music.volume = target;
  }

  setMusicVolume(value) {
    this.app.save.settings.bgmVolume = value;
    this.updateMusicGain();
    if (this.musicVolume === 0) this.pauseMusic();
    else this.playMusic();
  }

  pauseMusic() {
    this.playRequest = null;
    this.music?.pause();
  }

  playMusic() {
    const track = this.track;
    if (!this.unlocked || !track || document.hidden || this.musicVolume === 0 || this.failedTrack === track) return;
    if (!this.music) this.createMusic();
    if (this.loadedTrack !== track) {
      this.loadedTrack = track;
      this.music.loop = track !== 'intro';
      this.music.src = audioFile('music/' + track + '.mp3');
    }
    if (this.playRequest || !this.music.paused) return;
    const request = this.music.play();
    this.playRequest = request;
    request.then(() => {
      if (this.playRequest === request) this.playRequest = null;
    }, error => {
      // A newer map, mute or backgrounding may have cancelled this request.
      if (this.playRequest !== request) return;
      this.playRequest = null;
      if (error.name === 'NotAllowedError') this.unlocked = false;
      else if (error.name !== 'AbortError') this.failedTrack = track;
    });
  }

  loadHanmaSfx() {
    if (this.sounds.size) return;
    for (const name of HANMA_SFX) {
      this.sounds.set(name, null);
      fetch(audioFile('sfx/' + name + '.wav'))
        .then(response => {
          if (!response.ok) throw new Error('Sound unavailable');
          return response.arrayBuffer();
        })
        .then(data => this.ctx.decodeAudioData(data))
        .then(buffer => this.sounds.set(name, buffer))
        .catch(() => {}); // The existing synthesized effect stays available.
    }
  }

  clip(name) {
    const buffer = this.sounds.get(name);
    if (!this.on || !buffer || this.ctx.state !== 'running') return false;
    if (this.voices >= 8) return true;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.master);
    this.voices++;
    source.onended = () => { source.disconnect(); this.voices--; };
    source.start();
    return true;
  }
  get on() { return this.ctx && this.app.save.settings.sfx; }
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
  duck(on) {
    if (this.ducking === on) return;
    this.ducking = on;
    this.ambient?.gain.setTargetAtTime(on ? .23 : 1, this.ctx.currentTime, .06);
    this.updateMusicGain();
  }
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
