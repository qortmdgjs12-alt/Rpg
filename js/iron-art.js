'use strict';
/* 임시 중갑 스프라이트. 외부 시트를 제공하면 같은 발 기준점과 애니메이션 행을 사용한다. */
const IRON_ART = (() => {
  const cache = new Map();
  function frame(animation, time, awakened, color, index) {
    const sheet = 'hero.ironblood' + (awakened ? '_t' : '');
    const asset = ASSETS.get(sheet);
    if (asset.src === 'file') return ASSETS.frame(sheet, animation, time, { index });
    const normal = ASSETS.get('hero.ironblood');
    if (normal.src === 'file') return ASSETS.frame('hero.ironblood', animation, time, { index });

    const grid = ASSETS.get('hero').e.grid;
    const row = grid.anims[animation];
    const column = index ?? (Math.floor(time * row.fps) % row.frames);
    const key = [animation, column, awakened, color].join(':');
    if (cache.has(key)) return cache.get(key);
    const img = document.createElement('canvas');
    img.width = img.height = 96;
    const ctx = img.getContext('2d');
    const dir = animation.endsWith('_u') ? 'u' : animation.endsWith('_s') ? 's' : 'd';
    const stride = animation.startsWith('walk') ? Math.round(Math.sin(column / 6 * Math.PI * 2) * 6) : 0;
    const attack = animation.startsWith('atk') || animation === 'skill';
    const swinging = attack && column >= 1 && column <= 3;
    const lean = animation === 'dash' ? 6 : animation === 'hurt' ? -3 : 0;
    ctx.translate(48, 89);
    if (animation === 'death') { ctx.rotate(Math.min(column, 5) * .28); ctx.scale(.73, .73); }
    ctx.translate(lean, 0);
    function rect(x, y, w, h, fill) { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); }
    const body = awakened ? '#a28f55' : '#536573';
    const trim = awakened ? '#f6d991' : '#aabfc4';
    const ink = '#161d29';
    {
      ctx.save(); ctx.translate(dir === 'u' ? -15 : 13, swinging ? -37 : -32);
      ctx.rotate(swinging ? (dir === 's' ? 1.36 : column === 1 ? -.8 : 1.15) : .28);
      rect(-4, -33, 8, 48, ink);
      rect(-3, -32, 6, 35, color || trim);
      rect(-2, -30, 2, 28, '#e4ecdf');
      rect(-8, 1, 16, 5, '#9b7850');
      rect(-2, 6, 4, 8, '#342a29'); ctx.restore();
    }
    for (const sign of [-1, 1]) {
      const x = sign < 0 ? -12 : 3, y = sign * stride - 17;
      rect(x, y, 9, 17, ink); rect(x + 1, y + 1, 7, 10, body);
      rect(x + (dir === 's' ? 2 : 0), y + 11, 9, 4, trim);
    }
    rect(-15, -42, 30, 27, ink); rect(-13, -40, 26, 22, body);
    rect(-12, -22, 24, 4, '#8e623f');
    if (dir === 'u') {
      rect(-11, -40, 22, 25, '#344a62'); rect(-9, -37, 4, 19, '#526382');
    } else {
      rect(-9, -38, 18, 3, trim); rect(-7, -30, 14, 3, trim);
    }
    rect(-21, -41, 10, 12, ink); rect(11, -41, 10, 12, ink);
    rect(-19, -40, 7, 8, trim); rect(12, -40, 7, 8, trim);
    rect(-12, -62, 24, 22, ink); rect(-10, -60, 20, 18, body);
    rect(-7, -63, 14, 5, trim);
    if (dir !== 'u') {
      rect(dir === 's' ? 0 : -8, -52, dir === 's' ? 12 : 16, 5, ink);
      rect(dir === 's' ? 4 : -6, -51, dir === 's' ? 6 : 12, 2, awakened ? '#ffe5a0' : '#9dd4dd');
    } else {
      rect(-1, -59, 3, 15, trim);
    }
    const result = { img, sx: 0, sy: 0, sw: 96, sh: 96, px: 48, py: 90, external: true };
    cache.set(key, result);
    return result;
  }
  return { frame };
})();
