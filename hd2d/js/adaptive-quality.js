// The requested preset stays fixed. Only the live framebuffer scale is adjusted.
export class AdaptiveQuality {
  constructor() {
    this.scale = 1;
    this.reset(0);
  }

  reset(now) {
    this.nextChange = now + 5000;
    this.last = now;
    this.badMs = 0;
    this.goodMs = 0;
  }

  sample(stats, now, target) {
    const dt = Math.max(0, Math.min(1000, now - this.last));
    this.last = now;
    if (!stats || stats.frames < 60 || now < this.nextChange) return this.scale;
    const budget = 1000 / target;
    const bad = stats.avgFps < target * .9 || stats.p95Ms > budget * 1.25 || stats.low1Fps < target * .6;
    const good = stats.avgFps >= target * .98 && stats.p95Ms < budget * 1.08 && stats.low1Fps > target * .8;
    this.badMs = bad ? this.badMs + dt : 0;
    this.goodMs = good ? this.goodMs + dt : 0;
    const step = this.badMs >= 3000 ? -.1 : this.goodMs >= 12000 ? .05 : 0;
    const next = Math.max(.75, Math.min(1, Math.round((this.scale + step) * 100) / 100));
    if (this.scale !== next) {
      this.scale = next;
      this.reset(now);
    }
    return this.scale;
  }
}
