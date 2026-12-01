/* =========================================================
   절차 생성 텍스처 — 외부 에셋 없이 3D 환경을 꾸미기 위한 임시 재질.
   HD2D_ASSET_SPEC.md 의 규격 파일이 들어오면 world.js 에서 교체된다.
   ========================================================= */
import * as THREE from 'three';

let seed = 1337;
const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const R = (a, b) => a + rand() * (b - a);
const cv = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

function tex(c, { repeat = 1, srgb = true, nearest = false, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (nearest) { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; }
  t.anisotropy = aniso;
  return t;
}
function bumpFrom(c) { const t = tex(c, { srgb: false }); return t; }

const cache = {};
const once = (k, f) => cache[k] || (cache[k] = f());

/** 조약돌 바닥 (색 + 높이) */
export const cobble = () => once('cobble', () => {
  const N = 512, [c, x] = cv(N), [b, y] = cv(N);
  x.fillStyle = '#2a2f3a'; x.fillRect(0, 0, N, N); y.fillStyle = '#000'; y.fillRect(0, 0, N, N);
  seed = 11;
  const rows = 14;
  for (let r = 0; r < rows; r++) {
    const hh = N / rows; let px = (r % 2) * R(8, 20) - 20;
    while (px < N + 20) {
      const w = R(26, 46), cx = px + w / 2, cy = r * hh + hh / 2, l = R(30, 46);
      for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) {
        x.fillStyle = hsl(R(215, 230), R(8, 16), l); x.beginPath(); x.ellipse(cx + dx, cy + dy, w / 2 - 2, hh / 2 - 2.5, R(-.1, .1), 0, 7); x.fill();
        x.fillStyle = hsl(220, 15, l + 8, .35); x.beginPath(); x.ellipse(cx + dx - 3, cy + dy - 3, w / 2 - 8, hh / 2 - 9, 0, 0, 7); x.fill();
        const g = y.createRadialGradient(cx + dx, cy + dy, 2, cx + dx, cy + dy, w / 2); g.addColorStop(0, '#fff'); g.addColorStop(.75, '#999'); g.addColorStop(1, '#000');
        y.fillStyle = g; y.beginPath(); y.ellipse(cx + dx, cy + dy, w / 2 - 2, hh / 2 - 2.5, 0, 0, 7); y.fill();
      }
      px += w + R(1, 4);
    }
  }
  for (let i = 0; i < 260; i++) { x.fillStyle = hsl(R(90, 140), 30, R(18, 28), R(.2, .5)); x.fillRect(R(0, N), R(0, N), R(2, 6), R(1, 3)); }
  return { map: tex(c, { repeat: 6 }), bump: bumpFrom(b) };
});

/** 석조 벽 (청회색 마름돌) */
export const stoneWall = () => once('stone', () => {
  const N = 256, [c, x] = cv(N), [b, y] = cv(N); seed = 21;
  x.fillStyle = '#4b4f5c'; x.fillRect(0, 0, N, N); y.fillStyle = '#333'; y.fillRect(0, 0, N, N);
  const rows = 8, hh = N / rows;
  for (let r = 0; r < rows; r++) {
    let px = (r % 2) ? -hh : 0;
    while (px < N) {
      const w = R(hh * 1.3, hh * 2.3), l = R(50, 64);
      x.fillStyle = hsl(R(210, 225), R(6, 14), l); x.fillRect(px + 1.5, r * hh + 1.5, w - 3, hh - 3);
      x.fillStyle = hsl(40, 10, 80, .12); x.fillRect(px + 2, r * hh + 2, w - 4, 3);
      x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(px + 2, r * hh + hh - 5, w - 4, 3);
      y.fillStyle = '#ddd'; y.fillRect(px + 2, r * hh + 2, w - 4, hh - 4);
      for (let k = 0; k < 6; k++) { x.fillStyle = `rgba(20,20,30,${R(.05, .15)})`; x.fillRect(px + R(2, w - 6), r * hh + R(2, hh - 4), R(2, 6), R(1, 3)); }
      px += w;
    }
  }
  for (let i = 0; i < 40; i++) { x.fillStyle = hsl(R(100, 140), 25, 25, R(.15, .35)); const xx = R(0, N); x.fillRect(xx, N - R(0, 50), R(3, 10), R(2, 8)); }
  return { map: tex(c), bump: bumpFrom(b) };
});

/** 푸른 기와 지붕 */
export const roof = () => once('roof', () => {
  const W = 256, [c, x] = cv(W), [b, y] = cv(W); seed = 31;
  x.fillStyle = '#16203c'; x.fillRect(0, 0, W, W); y.fillStyle = '#000'; y.fillRect(0, 0, W, W);
  const rows = 10, hh = W / rows, tw = 21.33;
  for (let r = 0; r < rows; r++) for (let i = -1; i < 13; i++) {
    const cx = i * tw + (r % 2) * tw / 2, cy = r * hh;
    const g = x.createLinearGradient(0, cy, 0, cy + hh); const L = R(30, 40);
    g.addColorStop(0, hsl(R(218, 228), 52, L + 14)); g.addColorStop(1, hsl(225, 55, L - 8));
    x.fillStyle = g; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + tw, cy); x.lineTo(cx + tw, cy + hh * .7); x.quadraticCurveTo(cx + tw / 2, cy + hh * 1.15, cx, cy + hh * .7); x.closePath(); x.fill();
    x.fillStyle = 'rgba(200,220,255,.12)'; x.fillRect(cx + 3, cy + 2, tw - 8, 2);
    const gy = y.createLinearGradient(0, cy, 0, cy + hh); gy.addColorStop(0, '#333'); gy.addColorStop(1, '#fff'); y.fillStyle = gy; y.fillRect(cx, cy, tw - 1, hh);
  }
  return { map: tex(c), bump: bumpFrom(b) };
});

/** 나무 판재 (바닥·문·가구) */
export const planks = (tone = 'floor') => once('planks' + tone, () => {
  const N = 256, [c, x] = cv(N), [b, y] = cv(N); seed = tone === 'floor' ? 41 : 43;
  const base = tone === 'floor' ? [26, 34, 26] : tone === 'door' ? [20, 40, 22] : [24, 30, 18];
  const n = tone === 'floor' ? 8 : 6, w = N / n;
  y.fillStyle = '#000'; y.fillRect(0, 0, N, N);
  for (let i = 0; i < n; i++) {
    const L = base[2] + R(-5, 5);
    x.fillStyle = hsl(base[0] + R(-4, 4), base[1], L); x.fillRect(i * w, 0, w, N);
    for (let k = 0; k < 18; k++) { x.strokeStyle = hsl(base[0], base[1], L + R(-7, 5), .5); x.lineWidth = R(.5, 1.5); x.beginPath(); const xx = i * w + R(2, w - 2); x.moveTo(xx, 0); x.bezierCurveTo(xx + R(-3, 3), N / 3, xx + R(-3, 3), N * 2 / 3, xx, N); x.stroke(); }
    x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(i * w, 0, 2, N);
    y.fillStyle = '#bbb'; y.fillRect(i * w + 2, 0, w - 2, N);
    if (tone === 'floor') { const cut = R(0, N); x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(i * w, cut, w, 2); y.fillStyle = '#000'; y.fillRect(i * w, cut, w, 2); }
    for (let k = 0; k < 2; k++) { x.fillStyle = 'rgba(30,20,10,.5)'; x.beginPath(); x.ellipse(i * w + R(6, w - 6), R(0, N), 2.5, 4, 0, 0, 7); x.fill(); }
  }
  return { map: tex(c), bump: bumpFrom(b) };
});

/** 폐허 바닥 판석 (금·이끼) */
export const flagstone = () => once('flag', () => {
  const N = 512, [c, x] = cv(N), [b, y] = cv(N); seed = 51;
  x.fillStyle = '#1c1d22'; x.fillRect(0, 0, N, N); y.fillStyle = '#000'; y.fillRect(0, 0, N, N);
  const s = 64;
  for (let gy = 0; gy < N / s; gy++) for (let gx = 0; gx < N / s; gx++) {
    if (rand() < .06) continue;
    const L = R(26, 38), ox = gx * s, oy = gy * s;
    x.fillStyle = hsl(R(230, 260), R(4, 10), L); x.fillRect(ox + 2, oy + 2, s - 4, s - 4);
    x.fillStyle = 'rgba(255,240,220,.05)'; x.fillRect(ox + 3, oy + 3, s - 6, 4);
    y.fillStyle = hsl(0, 0, R(70, 90)); y.fillRect(ox + 3, oy + 3, s - 6, s - 6);
    if (rand() < .45) { x.strokeStyle = 'rgba(0,0,0,.6)'; x.lineWidth = 1.2; x.beginPath(); let px = ox + R(5, s - 5), py = oy + 3; x.moveTo(px, py); for (let k = 0; k < 6; k++) { px += R(-9, 9); py += R(6, 12); x.lineTo(px, py); } x.stroke(); }
  }
  for (let i = 0; i < 700; i++) { x.fillStyle = hsl(R(95, 140), R(20, 40), R(16, 30), R(.25, .7)); x.fillRect(R(0, N), R(0, N), R(2, 7), R(1, 4)); }
  return { map: tex(c, { repeat: 5 }), bump: bumpFrom(b) };
});

/** 거친 흙/풀 (마을 외곽·폐허 외곽) */
export const grass = () => once('grass', () => {
  const N = 256, [c, x] = cv(N); seed = 61;
  x.fillStyle = '#1b2a2a'; x.fillRect(0, 0, N, N);
  for (let i = 0; i < 2600; i++) { x.fillStyle = hsl(R(150, 200), R(15, 35), R(12, 30), R(.4, .9)); x.fillRect(R(0, N), R(0, N), 1.5, R(2, 6)); }
  for (let i = 0; i < 60; i++) { x.fillStyle = hsl(R(260, 290), 40, R(40, 60), .7); x.fillRect(R(0, N), R(0, N), 2, 2); }
  return { map: tex(c, { repeat: 10 }) };
});

/** 원형 그라디언트 (발밑 그림자·광원 번짐·입자) */
export const radial = (inner = 'rgba(0,0,0,.75)', outer = 'rgba(0,0,0,0)', N = 64) => once('rad' + inner + outer, () => {
  const [c, x] = cv(N); const g = x.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
  g.addColorStop(0, inner); g.addColorStop(1, outer); x.fillStyle = g; x.fillRect(0, 0, N, N);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
});
export const glow = () => radial('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 128);
export const softDot = () => once('softdot', () => {
  const N = 64, [c, x] = cv(N); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,255,255,.8)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, N, N);
  return new THREE.CanvasTexture(c);
});
export const petal = () => once('petal', () => {
  const N = 32, [c, x] = cv(N); x.fillStyle = '#fff'; x.beginPath(); x.ellipse(16, 16, 7, 13, .5, 0, 7); x.fill();
  x.fillStyle = 'rgba(0,0,0,.15)'; x.fillRect(15, 6, 2, 20); return new THREE.CanvasTexture(c);
});
/** 균열·크레이터 데칼 */
export const crack = () => once('crack', () => {
  const N = 256, [c, x] = cv(N); seed = 71; x.clearRect(0, 0, N, N);
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 60); g.addColorStop(0, 'rgba(0,0,0,.85)'); g.addColorStop(.6, 'rgba(0,0,0,.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, N, N);
  for (let i = 0; i < 11; i++) {
    let a = i / 11 * 6.28 + R(-.2, .2), px = 128, py = 128; x.beginPath(); x.moveTo(px, py);
    const L = R(70, 120); for (let s = 0; s < L; s += 6) { a += R(-.4, .4); px += Math.cos(a) * 6; py += Math.sin(a) * 6; x.lineTo(px, py); }
    x.strokeStyle = 'rgba(0,0,0,.9)'; x.lineWidth = R(2, 4); x.stroke();
  }
  return new THREE.CanvasTexture(c);
});
export const crackGlow = () => once('crackGlow', () => {
  const N = 256, [c, x] = cv(N); seed = 71;
  for (let i = 0; i < 11; i++) {
    let a = i / 11 * 6.28 + R(-.2, .2), px = 128, py = 128; x.beginPath(); x.moveTo(px, py);
    const L = R(70, 120); for (let s = 0; s < L; s += 6) { a += R(-.4, .4); px += Math.cos(a) * 6; py += Math.sin(a) * 6; x.lineTo(px, py); }
    x.strokeStyle = 'rgba(255,255,255,1)'; x.lineWidth = R(1, 2); x.stroke();
  }
  return new THREE.CanvasTexture(c);
});
/** 꽃 (보랏빛 달맞이꽃) — 교차 쿼드용 알파 텍스처 */
export const flower = () => once('flower', () => {
  const W = 64, H = 64, [c, x] = cv(W, H); seed = 81;
  for (let i = 0; i < 7; i++) { x.strokeStyle = hsl(R(140, 170), 35, R(22, 32)); x.lineWidth = 2; x.beginPath(); const bx = R(8, 56); x.moveTo(bx, 64); x.quadraticCurveTo(bx + R(-6, 6), 40, bx + R(-8, 8), R(10, 34)); x.stroke(); }
  for (let i = 0; i < 9; i++) {
    const fx = R(8, 56), fy = R(6, 34), r = R(3, 6), h = R(262, 292);
    for (let p = 0; p < 5; p++) { const a = p / 5 * 6.28; x.fillStyle = hsl(h, 60, R(55, 72)); x.beginPath(); x.ellipse(fx + Math.cos(a) * r * .7, fy + Math.sin(a) * r * .7, r * .6, r * .45, a, 0, 7); x.fill(); }
    x.fillStyle = '#ffe9a8'; x.fillRect(fx - 1, fy - 1, 2, 2);
  }
  for (let i = 0; i < 10; i++) { x.fillStyle = hsl(R(130, 160), 40, R(25, 35)); x.beginPath(); x.ellipse(R(6, 58), R(40, 62), 5, 2, R(-1, 1), 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
});
/** 불꽃 텍스처 (셰이더 마스크) */
export const flameMask = () => once('flame', () => {
  const W = 64, H = 128, [c, x] = cv(W, H);
  const g = x.createRadialGradient(32, 100, 2, 32, 90, 60); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.5, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.beginPath(); x.moveTo(32, 0); x.bezierCurveTo(64, 60, 60, 124, 32, 126); x.bezierCurveTo(4, 124, 0, 60, 32, 0); x.fill();
  return new THREE.CanvasTexture(c);
});
/** 창문 (따뜻한 실내광) */
export const windowTex = () => once('window', () => {
  const W = 64, H = 80, [c, x] = cv(W, H);
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#ffd890'); g.addColorStop(1, '#ff9a40'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = '#2a1a12'; x.fillRect(0, 0, W, 4); x.fillRect(0, H - 4, W, 4); x.fillRect(0, 0, 4, H); x.fillRect(W - 4, 0, 4, H); x.fillRect(W / 2 - 2, 0, 4, H); x.fillRect(0, H / 2 - 2, W, 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
});
/** 간판 텍스트 */
export function signTex(text, w = 256, h = 96, col = '#f0d896') {
  const [c, x] = cv(w, h); x.fillStyle = '#3a2618'; x.fillRect(0, 0, w, h); x.strokeStyle = '#a07a3a'; x.lineWidth = 6; x.strokeRect(5, 5, w - 10, h - 10);
  x.fillStyle = col; x.font = `bold ${h * .42}px 'Gowun Batang', serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** 물웅덩이 마스크 (반사 셰이더 알파) */
export function puddleMask(list, area) {
  const N = 1024, [c, x] = cv(N); x.fillStyle = '#000'; x.fillRect(0, 0, N, N); seed = 91;
  const [x0, z0, x1, z1] = area, sx = N / (x1 - x0), sz = N / (z1 - z0);
  for (const [px, pz, rx, rz] of list) {
    for (let k = 0; k < 5; k++) {
      const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.7, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.save(); x.translate((px - x0 + R(-.3, .3) * rx) * sx, (pz - z0 + R(-.3, .3) * rz) * sz); x.scale(rx * sx * R(.6, 1), rz * sz * R(.6, 1)); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, 7); x.fill(); x.restore();
    }
  }
  const t = new THREE.CanvasTexture(c); return t;
}

/* ---------- 절차 픽셀 캐릭터 (경비병·주민 임시 스프라이트) ----------
   48×64 프레임, 기준점 (24, 62). 0~1 대기, 2~5 걷기. HD2D_ASSET_SPEC.md 의 npc.town.* 로 교체 가능. */
const PAL = {
  guard: { skin: '#e8b890', hair: '#3a2a20', body: '#3a5288', trim: '#c9a253', leg: '#2a2a38', helm: '#9aa2b4', cape: '#7a1c22', spear: true },
  villagerA: { skin: '#f0c8a0', hair: '#8a4aa0', body: '#c8b8e0', trim: '#7a5aa8', leg: '#5a4a6a', apron: '#f0e8ff', basket: true },
  villagerB: { skin: '#d8a880', hair: '#c8c8c8', body: '#4a6a5a', trim: '#2a3a32', leg: '#3a3028', hat: '#6a5a3a', beard: true },
  villagerC: { skin: '#f0c8a0', hair: '#2a4a3a', body: '#2a6a5a', trim: '#e0c070', leg: '#2a2a32', robe: true },
};
export function pixelPerson(kind) {
  return once('pp' + kind, () => {
    const P = PAL[kind] || PAL.villagerA, FW = 48, FH = 64, N = 6;
    const [c, x] = cv(FW * N, FH);
    const px = (fx, X, Y, w, h, col) => { x.fillStyle = col; x.fillRect(fx * FW + X, Y, w, h); };
    for (let f = 0; f < N; f++) {
      const walk = f >= 2, ph = walk ? (f - 2) : 0, bob = walk ? (ph % 2 ? -1 : 0) : (f === 1 ? -1 : 0);
      const lA = walk ? [0, 2, 0, -2][ph] : 0, lB = -lA;
      const ox = 16, top = 18 + bob;
      // 그림자 윤곽
      x.fillStyle = '#0a0a10';
      // 다리
      px(f, ox + 4 + lA, top + 30, 4, 14 - Math.abs(lA) / 2, P.leg); px(f, ox + 9 + lB, top + 30, 4, 14 - Math.abs(lB) / 2, P.leg);
      px(f, ox + 3 + lA, top + 43, 6, 2, '#1a1418'); px(f, ox + 8 + lB, top + 43, 6, 2, '#1a1418');
      if (P.cape) px(f, ox + 1, top + 12, 14, 20, P.cape);
      // 몸통
      px(f, ox + 2, top + 13, 13, 18, P.body); px(f, ox + 2, top + 28, 13, 3, P.trim);
      if (P.robe) { px(f, ox + 1, top + 26, 15, 12, P.body); px(f, ox + 1, top + 36, 15, 2, P.trim); }
      if (P.apron) px(f, ox + 4, top + 18, 9, 13, P.apron);
      px(f, ox + 7, top + 13, 3, 16, P.trim);
      // 팔
      const aSw = walk ? [1, 0, -1, 0][ph] : 0;
      px(f, ox - 1, top + 14 + aSw, 3, 12, P.body); px(f, ox + 15, top + 14 - aSw, 3, 12, P.body);
      px(f, ox - 1, top + 26 + aSw, 3, 3, P.skin); px(f, ox + 15, top + 26 - aSw, 3, 3, P.skin);
      // 머리
      px(f, ox + 3, top + 2, 11, 11, P.skin); px(f, ox + 3, top + 1, 11, 4, P.hair); px(f, ox + 2, top + 2, 2, 7, P.hair);
      px(f, ox + 10, top + 6, 2, 2, '#1a1418'); px(f, ox + 6, top + 6, 2, 2, '#1a1418');
      if (P.beard) px(f, ox + 4, top + 9, 9, 4, '#d8d8d8');
      if (P.hat) { px(f, ox + 1, top - 1, 15, 3, P.hat); px(f, ox + 4, top - 4, 9, 4, P.hat); }
      if (P.helm) { px(f, ox + 2, top - 1, 13, 6, P.helm); px(f, ox + 8, top - 4, 2, 3, '#c02a2a'); px(f, ox + 2, top + 4, 13, 1, '#5a6070'); }
      if (P.spear) { px(f, ox + 19, top - 14 - aSw, 2, 46, '#6a4a2a'); px(f, ox + 18, top - 20 - aSw, 4, 7, '#d8dce8'); px(f, ox + 19, top - 23 - aSw, 2, 3, '#ffffff'); }
      if (P.basket) { px(f, ox - 4, top + 24 + aSw, 7, 5, '#a07a3a'); px(f, ox - 3, top + 22 + aSw, 5, 2, '#b080e0'); }
      // 외곽선 (1px 어둡게)
    }
    // 외곽선 패스
    const img = x.getImageData(0, 0, FW * N, FH), d = img.data, out = new Uint8ClampedArray(d);
    for (let y = 1; y < FH - 1; y++) for (let xx = 1; xx < FW * N - 1; xx++) {
      const i = (y * FW * N + xx) * 4; if (d[i + 3]) continue;
      const nb = [i - 4, i + 4, i - FW * N * 4, i + FW * N * 4].some(j => d[j + 3] > 0);
      if (nb) { out[i] = 10; out[i + 1] = 8; out[i + 2] = 14; out[i + 3] = 255; }
    }
    x.putImageData(new ImageData(out, FW * N, FH), 0, 0);
    return { canvas: c, frame: [FW, FH], pivot: [24, 62], anims: { idle: [0, 1], walk: [2, 3, 4, 5] } };
  });
}
