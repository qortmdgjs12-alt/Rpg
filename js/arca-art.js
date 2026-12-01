'use strict';
const ARCA_ART = (() => {
  const cache = new Map();
  const palette = ['#ede6ff', '#ba92f7', '#7242ba'];
  function frame(animation, t, awake, index) {
    const sheet = 'hero.arca' + (awake ? '_t' : '');
    const loaded = ASSETS.get(sheet).src === 'file' ? sheet : 'hero.arca';
    if (ASSETS.get(loaded).src === 'file') return ASSETS.frame(loaded, animation, t, { index });
    const row = ASSETS.get('hero').e.grid.anims[animation];
    const column = index ?? Math.floor(t * row.fps) % row.frames;
    const key = [animation, column, awake].join(':');
    if (cache.has(key)) return cache.get(key);
    const img = document.createElement('canvas');
    img.width = img.height = 96;
    const ctx = img.getContext('2d');
    const direction = animation.at(-1);
    const back = direction === 'u', side = direction === 's';
    const gait = animation.startsWith('walk') ? Math.round(Math.sin(column * Math.PI / 3) * 4) : 0;
    const casting = animation.startsWith('atk') || animation === 'skill';
    const lift = casting && column >= 1 && column <= 3 ? 10 : 0;
    const cloak = awake ? '#472977' : '#2d1c48', trim = awake ? '#d7befb' : '#9874bf';
    ctx.translate(48, 89);
    if (animation === 'death') { ctx.rotate(Math.min(column, 5) * .27); ctx.scale(.73, .73); }
    if (animation === 'dash' || animation === 'hurt') ctx.translate(animation === 'dash' ? column * 4 : -4, 0);
    function rect(x, y, w, h, color) { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); }
    rect(-12, -12 + gait, 9, 12, '#10101c'); rect(3, -12 - gait, 9, 12, '#191427');
    rect(-14, -43, 28, 22, '#141122'); rect(-12, -41, 24, 24, cloak);
    rect(-16, -18, 32, 12, cloak); rect(-19, -7, 38, 4, '#141122');
    rect(back ? -9 : -1, -34, 3, 24, trim);
    rect(-11, -24, 22, 3, '#6c617e');
    rect(-13, -59, 26, 19, '#151023'); rect(-10, -61, 20, 23, cloak);
    rect(-7, -64, 14, 6, trim);
    if (!back) {
      rect(side ? -1 : -8, -54, side ? 11 : 16, 10, '#c7abb1');
      rect(side ? 6 : -6, -49, side ? 2 : 12, 2, awake ? '#fff4ff' : '#6d467e');
    }
    ctx.save();
    ctx.translate(back ? -19 : 20, -25 - lift);
    ctx.rotate(lift ? .30 : -.13);
    rect(-2, -34, 5, 55, '#292238'); rect(0, -32, 2, 51, '#8d819c');
    rect(-6, -40, 12, 10, '#5d3d8a'); rect(-4, -43, 8, 15, trim); rect(-2, -40, 4, 8, '#fff0ff');
    ctx.restore();
    const result = { img, sx: 0, sy: 0, sw: 96, sh: 96, px: 48, py: 90, external: true };
    cache.set(key, result);
    return result;
  }

  function ellipse(ctx, x, y, w, h, color, alpha, solid = false) {
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    ctx.globalAlpha = alpha;
    if (solid) { ctx.fillStyle = color; ctx.fill(); }
    else { ctx.strokeStyle = color; ctx.stroke(); }
  }

  function draw(ctx, effects, targeting, h, time, lowFx) {
    ctx.save();
    ctx.lineWidth = 1.4;
    for (const z of effects.zones) {
      if (z.kind === 'timeEcho') continue;
      const glow = z.kind === 'time' ? '#92b9e4' : z.kind === 'meteor' ? '#f5bbba' : palette[1];
      const progress = Math.min(1, z.t / z.life);
      ellipse(ctx, z.x, z.y, z.radius, z.radius, glow, .10, true);
      ellipse(ctx, z.x, z.y, z.radius, z.radius, glow, .62);
      if (z.kind === 'blackhole' || z.kind === 'gravity') {
        const r = 6 + 4 * Math.sin(z.t * 5);
        ellipse(ctx, z.x, z.y, r * 1.5, r, '#120d26', .9, true);
        ellipse(ctx, z.x, z.y, r * 1.9, r * 1.25, glow, .76);
      }
      if (z.kind === 'meteor' && z.damageAt !== undefined) {
        const altitude = 105 * (1 - progress), x = z.x + altitude * .45, y = z.y - altitude;
        ctx.globalAlpha = .86; ctx.strokeStyle = '#db8fd4'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(x + 20, y - 39); ctx.lineTo(x, y); ctx.stroke();
        ellipse(ctx, x, y, 11, 10, '#f9d7e7', .96, true);
        ctx.lineWidth = 1.4;
      }
      if (!lowFx) for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4 + time * (z.kind === 'time' ? .6 : 2);
        const radius = z.radius * (.38 + .56 * (i % 3) / 2);
        ctx.globalAlpha = .67; ctx.fillStyle = glow;
        ctx.fillRect(z.x + Math.cos(angle) * radius - 1, z.y + Math.sin(angle) * radius - 1, 2, 2);
      }
    }
    for (const p of effects.orbs) {
      ellipse(ctx, p.x - p.vx * .027, p.y - 15 - p.vy * .027, p.radius, p.radius * .67, palette[2], .57, true);
      ellipse(ctx, p.x, p.y - 15, p.radius, p.radius * .8, palette[1], .91, true);
      ellipse(ctx, p.x, p.y - 15, p.radius * .43, p.radius * .39, palette[0], 1, true);
    }
    for (const f of effects.flashes) {
      const fade = 1 - f.t / f.life;
      if (f.kind === 'blink') {
        ellipse(ctx, f.x, f.y, 9 + 11 * (1 - fade), 6, palette[1], fade);
        ellipse(ctx, f.tx, f.ty, 13, 7, palette[0], fade);
      } else {
        const r = Math.max(2, f.radius * (.35 + (1 - fade) * .65));
        ellipse(ctx, f.x, f.y, r, r, f.meteor ? '#ffbdab' : palette[0], fade);
      }
    }
    if (targeting) {
      const r = ARCA_DATA.skills.Q.range * ARCA_COMBAT.rangeScale(h);
      ctx.setLineDash([4, 5]);
      ellipse(ctx, h.x, h.y, r, r, palette[0], .55);
    }
    ctx.restore();
  }

  return { frame, draw, palette };
})();
