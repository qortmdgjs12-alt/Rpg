/* 절차 효과음 (WebAudio) — 외부 음원 없이 타격·망치·포효·회피음을 합성 */
export class Audio {
  constructor(app) { this.app = app; this.ctx = null; }
  unlock() { if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; } try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); this.master = this.ctx.createGain(); this.master.gain.value = .35; this.master.connect(this.ctx.destination); this.ambient = this.ctx.createGain(); this.ambient.connect(this.master); } catch (e) { this.ctx = null; } }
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
    if (!this.ambient || this.ducking === on) return;
    this.ducking = on;
    this.ambient.gain.setTargetAtTime(on ? .23 : 1, this.ctx.currentTime, .06);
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
