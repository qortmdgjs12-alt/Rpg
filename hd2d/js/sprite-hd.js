/* =========================================================
   HD-2D v4.5.2 — 캐릭터·NPC·몬스터 스프라이트 2× 재구성 (공통 규격: HD2D_SPRITE_SPEC.md)
   - 원본 시트(96×96 등)를 실행 중에 2배 해상도로 다시 그린다. 보간·블러 없음: 출력 색은 모두 원본 이웃 색이다.
     1) 색 허용 오차가 있는 Scale2x(EPX) 규칙으로 윤곽·대각선을 2배 격자에서 다시 그림 (안티에일리어싱된 도트 대응)
     2) 알파 이진화 (반투명 가장자리 제거 → 3D 배경 위에서 또렷한 실루엣)
     3) 두 배가 된 어두운 외곽선을 HD 1px 로 얇게 (안쪽 이웃 색으로 교체)
   - 월드 크기·피벗은 그대로: 프레임 좌표를 2배로, SpriteActor 는 res=2 로 나눠 같은 크기로 그린다.
   - 손으로 다시 그린 시트가 생기면 assets/hd2d/sprites-hd/<원본 파일명>.webp(2배 크기)를 우선 사용한다.
   - 메모리: 화면에 나온 시트만, 한 번에 한 장씩 백그라운드로 처리. 최대 텍스처 크기를 넘으면 원본 유지.
   ========================================================= */
const SCALE = 2;
const TOL = 22, OUTLINE_Y = 38;
const ready = new Map();      // 원본 이미지 → HD 캔버스
const failed = new WeakSet();
const queue = [];
let busy = false, maxTexture = 4096, enabled = true;
export const hdStats = { sheets: 0, frames: 0, pixels: 0, ms: 0 };

export function configureHD({ maxTextureSize, on } = {}) {
  if (maxTextureSize) maxTexture = maxTextureSize;
  if (on !== undefined) enabled = on;
}
export const hdEnabled = () => enabled;

function yuvOf(d, n) {
  const Y = new Float32Array(n), U = new Float32Array(n), V = new Float32Array(n), A = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const r = d[j], g = d[j + 1], b = d[j + 2];
    Y[i] = .299 * r + .587 * g + .114 * b; U[i] = -.169 * r - .331 * g + .5 * b; V[i] = .5 * r - .419 * g - .081 * b; A[i] = d[j + 3];
  }
  return { Y, U, V, A };
}

/** ImageData(w×h) → ImageData(2w×2h) */
export function remasterData(src, w, h) {
  const n = w * h, d = src.data, { Y, U, V, A } = yuvOf(d, n);
  const W = w * 2, H = h * 2, out = new Uint8ClampedArray(W * H * 4);
  const tolC = TOL * .7;
  // -1 = 바깥(투명)
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? -1 : y * w + x;
  const eq = (p, q) => {
    const ta = p < 0 || A[p] < 128, tb = q < 0 || A[q] < 128;
    if (ta || tb) return ta && tb;
    return Math.abs(Y[p] - Y[q]) < TOL && Math.abs(U[p] - U[q]) < tolC && Math.abs(V[p] - V[q]) < tolC;
  };
  const put = (X, Y2, p) => {
    const o = (Y2 * W + X) * 4;
    if (p < 0) { out[o + 3] = 0; return; }
    const s = p * 4;
    out[o] = d[s]; out[o + 1] = d[s + 1]; out[o + 2] = d[s + 2]; out[o + 3] = d[s + 3] >= 128 ? 255 : 0;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const e = y * w + x, b = at(x, y - 1), dd = at(x - 1, y), f = at(x + 1, y), hh = at(x, y + 1);
    const BD = eq(b, dd), BF = eq(b, f), DH = eq(dd, hh), FH = eq(f, hh);
    put(2 * x, 2 * y, BD && !BF && !DH ? b : e);
    put(2 * x + 1, 2 * y, BF && !BD && !FH ? f : e);
    put(2 * x, 2 * y + 1, DH && !BD && !FH ? dd : e);
    put(2 * x + 1, 2 * y + 1, FH && !BF && !DH ? hh : e);
  }
  thinOutline(out, W, H);
  return new ImageData(out, W, H);
}

/** 투명에 닿지 않았지만 투명에서 2px 안인 아주 어두운 픽셀 = 두꺼워진 외곽선의 안쪽 절반 → 가장 밝은 안쪽 이웃 색 */
function thinOutline(px, W, H) {
  const n = W * H, op = new Uint8Array(n), Y = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) { op[i] = px[j + 3] ? 1 : 0; Y[i] = .299 * px[j] + .587 * px[j + 1] + .114 * px[j + 2]; }
  const o = (x, y) => x >= 0 && y >= 0 && x < W && y < H && op[y * W + x];
  const src = new Uint8ClampedArray(px);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!op[i] || Y[i] >= OUTLINE_Y) continue;
    if (!o(x - 1, y) || !o(x + 1, y) || !o(x, y - 1) || !o(x, y + 1)) continue;      // 바깥 1px 외곽선은 유지
    let near = false;
    for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.abs(dx) + Math.abs(dy) <= 2 && !o(x + dx, y + dy)) { near = true; break; }
    if (!near) continue;
    let best = -1, bi = -1;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = (y + dy) * W + (x + dx);
      if (Y[q] >= OUTLINE_Y && Y[q] > best) { best = Y[q]; bi = q; }
    }
    if (bi >= 0) { const a = i * 4, b = bi * 4; px[a] = src[b]; px[a + 1] = src[b + 1]; px[a + 2] = src[b + 2]; }
  }
}

function canvasOf(img, sy = 0, sh = null) {
  const w = img.naturalWidth || img.width, fullH = img.naturalHeight || img.height;
  const h = sh ?? fullH;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, sy, w, h, 0, 0, w, h);
  return { c, g, w, h };
}
function remasterImage(img, sy = 0, sh = null) {
  const t0 = performance.now();
  const { c: src, g, w, h } = canvasOf(img, sy, sh);
  const hd = remasterData(g.getImageData(0, 0, w, h), w, h);
  src.width = 0; src.height = 0;
  const c = document.createElement('canvas'); c.width = hd.width; c.height = hd.height;
  c.getContext('2d').putImageData(hd, 0, 0);
  hdStats.ms += performance.now() - t0; hdStats.pixels += hd.width * hd.height;
  return c;
}
/** 2× 세로 높이가 maxTexture(4096 등)를 넘는 시트를 프레임 높이(rowH) 배수로 분할해 HD 파트 배열로 재구성한다. */
function splitRemasterImage(img, rowH = 96) {
  const h = img.naturalHeight || img.height;
  const step = Math.max(rowH, Math.floor(maxTexture / SCALE / rowH) * rowH);
  const parts = [];
  for (let y0 = 0; y0 < h; y0 += step) {
    const sh = Math.min(step, h - y0);
    parts.push({ img: remasterImage(img, y0, sh), y0, y1: y0 + sh });
  }
  return { split: true, parts };
}
let authoredMeta = null;   // assets/hd2d/sprites-hd/index.json 의 sheets / splitSheets (없는 파일은 요청하지 않음 → 404 없음)
function authoredIndex() {
  return authoredMeta ??= fetch('assets/hd2d/sprites-hd/index.json?v=' + encodeURIComponent(window.HD2D_BUILD || ''))
    .then(r => r.ok ? r.json() : null)
    .then(j => ({ sheets: new Set(j?.sheets || []), splitSheets: j?.splitSheets || {} }))
    .catch(() => ({ sheets: new Set(), splitSheets: {} }));
}
function loadWebp(name) {
  return new Promise(res => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => res(null);
    i.src = 'assets/hd2d/sprites-hd/' + name + '.webp?v=' + encodeURIComponent(window.HD2D_BUILD || '');
  });
}
async function authored(img, w, h) {   // 손으로 그린 HD 시트 (단일 또는 splitSheets 우선)
  const src = img.currentSrc || img.src || '';
  const m = src.match(/assets\/(?:external|hd2d)\/(?:[^?]*\/)?([^/?]+)\.(?:png|webp)/);
  if (!m) return null;
  const meta = await authoredIndex();
  const splitSpec = meta.splitSheets[m[1]];
  if (splitSpec && Array.isArray(splitSpec.parts) && Array.isArray(splitSpec.heights) && splitSpec.parts.length === splitSpec.heights.length) {
    const imgs = await Promise.all(splitSpec.parts.map(loadWebp));
    let y0 = 0;
    const parts = [];
    for (let k = 0; k < imgs.length; k++) {
      const partImg = imgs[k], sdH = splitSpec.heights[k];
      if (!partImg || partImg.width !== w * SCALE || partImg.height !== sdH * SCALE || partImg.height > maxTexture) return null;
      parts.push({ img: partImg, y0, y1: y0 + sdH });
      y0 += sdH;
    }
    return y0 === h ? { split: true, parts } : null;
  }
  if (!meta.sheets.has(m[1]) || h * SCALE > maxTexture) return null;
  const hand = await loadWebp(m[1]);
  return hand && hand.width === w * SCALE && hand.height === h * SCALE ? hand : null;
}
function pump() {
  if (busy || !queue.length) return;
  busy = true;
  const item = queue.shift();
  const img = item.img, rowH = item.rowH;
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  authored(img, w, h).then(hand => {
    try {
      if (ready.has(img)) {
        if (hand) ready.set(img, hand);
        else if (h * SCALE > maxTexture) ready.set(img, splitRemasterImage(img, rowH));
        else ready.set(img, remasterImage(img));
        hdStats.sheets++;
      }
    } catch (e) { failed.add(img); ready.delete(img); console.warn('HD sprite remaster failed', e); }
    busy = false;
    setTimeout(pump, 16);   // 다음 시트는 다음 프레임 이후 (끊김 방지)
  });
}

/** 원본 이미지의 HD 판(단일 이미지/캔버스 또는 { split: true, parts })을 돌려준다. 아직 없으면 예약하고 null (그동안 원본 사용) */
export function hdImage(img, rowH = 96) {
  if (!enabled || !img || failed.has(img)) return null;
  const hd = ready.get(img);
  if (hd) return hd;
  if (ready.has(img)) return null;
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  if (!w || !h || w * SCALE > maxTexture) { failed.add(img); return null; }
  const stepH = Math.max(1, rowH || 96);
  if (h * SCALE > maxTexture && stepH * SCALE > maxTexture) { failed.add(img); return null; }
  ready.set(img, null);
  if (w * h <= 128 * 128) {   // 프레임 단위 합성 캔버스(철혈 무기 색 등)는 즉시 처리
    try { ready.set(img, remasterImage(img)); hdStats.frames++; return ready.get(img); } catch (e) { failed.add(img); return null; }
  }
  queue.push({ img, rowH: stepH }); pump();
  return null;
}
/** 단일·분할 HD 시트 공통 프레임 해석기. 준비 전이면 null 반환(원본 SD 폴백). */
export function resolveHD(img, f) {
  if (!f) return null;
  const hd = hdImage(img, f.sh || 96);
  if (!hd) return null;
  if (!hd.split) return { img: hd, frame: hdFrame(f) };
  const part = hd.parts.find(p => f.sy >= p.y0 && f.sy + f.sh <= p.y1);
  if (!part) return null;
  return { img: part.img, frame: { ...hdFrame(f), sy: (f.sy - part.y0) * SCALE } };
}
function releaseHDEntry(hd, onRelease) {
  if (!hd) return;
  if (hd.split) {
    for (const p of hd.parts) releaseHDEntry(p.img, onRelease);
    return;
  }
  onRelease?.(hd);
  if (hd instanceof HTMLCanvasElement) { hd.width = 0; hd.height = 0; }
}
/** 맵 전환 시: 남길 원본 이미지(현재 플레이어 시트)를 뺀 HD 판과 GPU 텍스처를 버린다. 필요하면 다시 만든다 */
export function pruneHD(keep = [], onRelease) {
  const k = new Set(keep.filter(Boolean));
  for (let i = queue.length - 1; i >= 0; i--) if (!k.has(queue[i].img)) queue.splice(i, 1);
  for (const [img, hd] of [...ready]) {
    if (k.has(img)) continue;
    ready.delete(img);
    if (!hd) continue;
    releaseHDEntry(hd, onRelease);
    hdStats.released = (hdStats.released || 0) + 1;
  }
}
export function hdMemoryMB() {
  let px = 0;
  for (const hd of ready.values()) {
    if (!hd) continue;
    if (hd.split) { for (const p of hd.parts) px += p.img.width * p.img.height; }
    else px += hd.width * hd.height;
  }
  return +(px * 4 / 1048576).toFixed(1);
}
/** 프레임 좌표를 HD 시트 좌표로 */
export function hdFrame(f, k = SCALE) {
  return { ...f, sx: f.sx * k, sy: f.sy * k, sw: f.sw * k, sh: f.sh * k, px: f.px * k, py: f.py * k, res: (f.res || 1) * k };
}
export const HD_SCALE = SCALE;
