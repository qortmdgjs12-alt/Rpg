/* HD-2D v4.4.5 — 신규 몬스터 임시 도트 (절차 생성, 교체용).
   최종 그림이 아니다. 매니페스트에 assetKey(hd2d.mon.<id>) 시트가 들어오면 그 시트를 우선 쓴다.
   종마다 실루엣이 다르게 보이도록 코드로 그린 48×48 프레임: idle 2 · run 4 · attack 2 · hurt 1 · death 1 (한 줄 10칸). */
const FW = 48, FH = 48, PIV = [24, 44];
const ANIMS = { idle: [0, 2, 3], run: [2, 4, 8], attack: [6, 2, 6], hurt: [8, 1, 1], death: [9, 1, 1] };
const sheets = new Map();

// 종별 그리기: px(x, y, w, h, color) 로 도트를 찍는다. f = 프레임 번호, a = 애니메이션 이름
const DRAW = {
  slime(px, f, a) {
    const sq = a === 'attack' ? (f ? -4 : 3) : a === 'run' ? [0, 2, 0, -2][f] : f ? 1 : 0, h = 16 - sq, w = 24 + sq;
    px(24 - w / 2, 44 - h, w, h, '#4f9a3c'); px(24 - w / 2 + 2, 44 - h + 2, w - 4, 4, '#8fd06a'); px(26 - w / 2, 44 - h - 3, w - 10, 3, '#4f9a3c');
    px(18, 44 - h + 6, 3, 3, '#12210e'); px(27, 44 - h + 6, 3, 3, '#12210e'); px(14, 43, 20, 1, '#2c5a22');
  },
  boar(px, f, a) {
    const step = a === 'run' ? [0, 1, 0, -1][f] : 0, lean = a === 'attack' ? 3 : 0;
    px(8 + lean, 26, 26, 12, '#6a4a34'); px(10 + lean, 22, 20, 5, '#4a3020');   // 몸통 · 갈기
    px(32 + lean, 28, 10, 9, '#7a5640'); px(40 + lean, 32, 4, 3, '#c9a98c'); px(38 + lean, 36, 6, 2, '#efe7d2');   // 머리 · 코 · 엄니
    px(35 + lean, 29, 2, 2, '#1a0e08');
    for (const [x, o] of [[10, step], [16, -step], [26, step], [31, -step]]) px(x + lean, 38, 3, 6 + o, '#3a2818');
  },
  bat(px, f, a) {
    const up = a === 'run' || a === 'idle' ? (f % 2 ? -6 : 4) : a === 'attack' ? -8 : 0;
    px(20, 24, 8, 8, '#3c2c4a'); px(21, 22, 2, 3, '#3c2c4a'); px(25, 22, 2, 3, '#3c2c4a'); px(21, 26, 2, 2, '#ff6a5a'); px(25, 26, 2, 2, '#ff6a5a');
    for (const s of [-1, 1]) { px(s < 0 ? 6 : 28, 24 + up / 2, 14, 4, '#5a4470'); px(s < 0 ? 4 : 34, 22 + up, 10, 3, '#5a4470'); }
  },
  spider(px, f, a) {
    const k = a === 'run' ? [0, 2, 0, -2][f] : 0, rear = a === 'attack' ? -3 : 0;
    px(14, 30 + rear, 16, 10, '#3a3a2a'); px(28, 31 + rear, 9, 7, '#55533c'); px(31, 33 + rear, 2, 2, '#e05a3a'); px(34, 33 + rear, 2, 2, '#e05a3a');
    for (let i = 0; i < 4; i++) { const o = (i % 2 ? k : -k); px(12 + i * 6, 38 + rear, 2, 6 + o, '#2a2a1e'); px(10 + i * 6, 42 + o + rear, 4, 2, '#2a2a1e'); }
    px(16, 32 + rear, 10, 2, '#7a8a3a');
  },
  mirewisp(px, f, a) {
    const b = f % 2 ? 1 : 0, big = a === 'attack' ? 3 : 0;
    px(16 - big, 14 + b - big, 16 + big * 2, 18 + big, '#5ac8b4'); px(18, 12 + b, 12, 4, '#9ff0e0'); px(18, 30 + b, 12, 8, '#3a8a80');
    px(20, 34 + b, 3, 6, '#2a6a64'); px(26, 35 + b, 3, 5, '#2a6a64'); px(20, 20 + b, 3, 4, '#0c1a18'); px(26, 20 + b, 3, 4, '#0c1a18');
  },
  goblin(px, f, a) {
    const step = a === 'run' ? [0, 1, 0, -1][f] : 0, arm = a === 'attack' ? (f ? 10 : -4) : 0;
    px(18, 16, 12, 10, '#6aa040'); px(14, 17, 4, 3, '#6aa040'); px(30, 17, 4, 3, '#6aa040'); px(21, 20, 2, 2, '#ffd27a'); px(26, 20, 2, 2, '#ffd27a');   // 머리 · 귀 · 눈
    px(18, 26, 12, 10, '#6a4a2a'); px(17, 36, 4, 8 + step, '#4a3420'); px(27, 36, 4, 8 - step, '#4a3420');
    px(30, 26 - arm / 2, 3, 6, '#6aa040'); px(32, 18 - arm, 2, 12, '#c8c8d0');   // 단검
  },
  golem(px, f, a) {
    const raise = a === 'attack' ? (f ? 0 : -8) : 0, sway = a === 'run' ? [0, 1, 0, -1][f] : 0;
    px(12, 14, 24, 20, '#7a7468'); px(16, 8, 16, 8, '#8a8478'); px(19, 11, 3, 2, '#ff9a3a'); px(26, 11, 3, 2, '#ff9a3a');
    px(4, 16 + raise, 8, 16, '#6a645a'); px(36, 16 + raise, 8, 16, '#6a645a'); px(14, 34, 8, 10 + sway, '#5a544a'); px(26, 34, 8, 10 - sway, '#5a544a');
    px(16, 20, 16, 2, '#4a6a7a'); px(20, 26, 8, 2, '#4a6a7a');   // 철 띠
  },
  skeleton(px, f, a) {
    const step = a === 'run' ? [0, 1, 0, -1][f] : 0, poke = a === 'attack' ? (f ? 12 : -2) : 0;
    px(19, 10, 10, 9, '#e6e0cc'); px(21, 13, 2, 2, '#1a1410'); px(25, 13, 2, 2, '#1a1410');
    for (let i = 0; i < 4; i++) px(19, 20 + i * 3, 10, 1, '#d8d2be'); px(23, 19, 2, 14, '#d8d2be');
    px(20, 33, 2, 11 + step, '#d8d2be'); px(26, 33, 2, 11 - step, '#d8d2be');
    px(28 + poke / 2, 23, 18 + poke / 2, 2, '#8a7a5a'); px(44 + poke, 22, 4, 4, '#c8c8d0');   // 창
  },
  frostguard(px, f, a) {
    const step = a === 'run' ? [0, 1, 0, -1][f] : 0, bash = a === 'attack' ? (f ? 4 : 0) : 0;
    px(17, 8, 14, 10, '#9ab6d0'); px(19, 12, 10, 2, '#1a2430'); px(16, 18, 16, 16, '#7a98b8'); px(18, 20, 12, 3, '#cfe4f4');
    px(17, 34, 5, 10 + step, '#5a7898'); px(26, 34, 5, 10 - step, '#5a7898');
    px(30 + bash, 14, 10, 22, '#b8d4ec'); px(32 + bash, 16, 6, 18, '#86a8c8'); px(34 + bash, 22, 2, 6, '#eef8ff');   // 방패
  },
};

export function monSheet(kind) {
  if (sheets.has(kind)) return sheets.get(kind);
  const draw = DRAW[kind]; if (!draw) return null;
  const cv = document.createElement('canvas'); cv.width = FW * 10; cv.height = FH;
  const g = cv.getContext('2d');
  for (const [name, [start, n]] of Object.entries(ANIMS)) for (let f = 0; f < n; f++) {
    const ox = (start + f) * FW;
    const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(ox + Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
    if (name === 'death') { g.save(); g.translate(ox + 24, 44); g.rotate(Math.PI / 2 * .9); g.translate(-ox - 24, -44); }
    draw(px, f, name);
    if (name === 'death') g.restore();
    if (name === 'hurt') { g.globalCompositeOperation = 'source-atop'; g.fillStyle = '#ffffff70'; g.fillRect(ox, 0, FW, FH); g.globalCompositeOperation = 'source-over'; }
    // 어두운 배경에서도 읽히도록 1px 외곽선
    const img = g.getImageData(ox, 0, FW, FH), d = img.data, out = new Uint8ClampedArray(d);
    for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
      const i = (y * FW + x) * 4; if (d[i + 3]) continue;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const X = x + dx, Y = y + dy; return X >= 0 && Y >= 0 && X < FW && Y < FH && d[(Y * FW + X) * 4 + 3]; })) { out[i] = 10; out[i + 1] = 8; out[i + 2] = 12; out[i + 3] = 255; }
    }
    g.putImageData(new ImageData(out, FW, FH), ox, 0);
  }
  const sheet = { canvas: cv, frame(anim, t) { const [s, n, fps] = ANIMS[anim] || ANIMS.idle; const i = n > 1 ? Math.floor(t * fps) % n : 0; return { img: cv, sx: (s + i) * FW, sy: 0, sw: FW, sh: FH, px: PIV[0], py: PIV[1] }; } };
  sheets.set(kind, sheet);
  return sheet;
}
