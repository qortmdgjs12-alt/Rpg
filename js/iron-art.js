'use strict';
/* 철혈 시트의 무기 색상과 잘린 이펙트를 합성하며, 파일이 없으면 중갑 임시 스프라이트를 사용한다. */
const IRON_ART = (() => {
  const cache = new Map();
  // Artwork masks in local 96×96 frame coordinates. Only the visible weapon is recolored.
  const weapons = {
    '6:1': [[12,56],[41,24],[51,22],[49,35],[22,59]],
    '6:2': [[11,23],[41,22],[47,29],[42,37],[12,33]],
    '6:3': [[53,57],[87,63],[88,76],[61,73],[54,68]],
    '7:1': [[61,47],[86,52],[87,66],[64,59]],
    '7:2': [[63,44],[87,35],[89,48],[66,57]],
    '8:2': [[61,57],[94,57],[94,68],[61,68]],
    '9:0': [[54,68],[87,79],[88,89],[67,85],[53,75]],
    '9:1': [[62,58],[88,45],[90,55],[64,72]],
    '9:2': [[60,64],[84,53],[87,61],[64,73]],
  };
  // The shallow slash is rendered in world space. These masks remove the cut-off
  // embedded tails without repainting the armor or modifying the supplied sheets.
  const clipped = {
    '7:3': [[66,70],[87,70],[87,86],[71,86],[69,80]],
    '8:3': [[65,31],[96,31],[96,79],[66,79],[61,69],[64,57]],
    '9:2': [[68,31],[96,31],[96,60],[82,56],[74,59],[75,49]],
    '9:4': [[65,72],[81,67],[83,92],[71,93],[65,84]],
  };
  function polygon(ctx, points) {
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    ctx.fill();
  }
  function finishExternal(f, color) {
    const cell = f.sy / f.sh + ':' + f.sx / f.sw;
    const cut = clipped[cell], blade = color && weapons[cell];
    if (!cut && !blade) return f;
    const key = [f.img.src, cell, color].join(':');
    if (cache.has(key)) return cache.get(key);
    const img = document.createElement('canvas');
    img.width = f.sw; img.height = f.sh;
    const ctx = img.getContext('2d');
    ctx.drawImage(f.img, f.sx, f.sy, f.sw, f.sh, 0, 0, f.sw, f.sh);
    if (cut) {
      ctx.globalCompositeOperation = 'destination-out';
      polygon(ctx, cut);
    }
    if (blade) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.globalAlpha = .74;
      ctx.fillStyle = color;
      polygon(ctx, blade);
    }
    const result = { ...f, img, sx: 0, sy: 0 };
    cache.set(key, result);
    return result;
  }
  function frame(animation, time, awakened, color, index) {
    const sheet = 'hero.ironblood' + (awakened ? '_t' : '');
    const external = ASSETS.get(sheet).src === 'file' ? sheet : 'hero.ironblood';
    if (ASSETS.get(external).src === 'file') {
      return finishExternal(ASSETS.frame(external, animation, time, { index }), color);
    }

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
