/* v4.6.0 대장간 접지감·사용 흔적.
   - contactShadows: 가구·소품 밑 접촉 그림자를 사각 데칼 하나의 메시로 합쳐 그린다(드로콜 1~2, 실시간 그림자 추가 없음)
   - floorDecals: 화로 앞 검댕, 모루 둘레 쇳가루·쇠비늘, 작업대 밑 톱밥·쇳가루 (투명 평면 한 장씩, 깊이 쓰기 끔)
   - hotBlade: 모루 위에서 달궈지는 검날(끝으로 갈수록 뜨겁게) — view.js 가 material.color 로 온도를 곱한다 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceHooks, surfaceQuality } from './environment.js';

// 저사양에서는 사용 흔적 데칼(userData.lod === 'detail')을 숨긴다
const detail = new Set();
surfaceHooks.add(q => { for (const m of detail) m.visible = q > .35; });

let aoTex = null;
function softBoxTexture() {
  if (aoTex) return aoTex;
  const N = 64, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), img = g.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = Math.abs(i / (N - 1) * 2 - 1), v = Math.abs(j / (N - 1) * 2 - 1), e = Math.max(u, v);
    const a = Math.pow(1 - Math.max(0, (e - .5) / .5), 1.8); img.data.set([0, 0, 0, Math.round(255 * Math.min(1, a))], (j * N + i) * 4);
  }
  g.putImageData(img, 0, 0); aoTex = new THREE.CanvasTexture(c); return aoTex;
}
/** rects: [cx, cz, w, d, ry?, soft?]  (soft=true 면 옅은 쪽 메시) */
export function contactShadows(W, rects, y = .052) {
  const groups = [[], []];
  for (const [cx, cz, w, d, ry = 0, soft = false] of rects) {
    const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.rotateY(ry); g.translate(cx, y, cz);
    groups[soft ? 1 : 0].push(g);
  }
  [[.55, 0], [.3, 1]].forEach(([opacity, k]) => {
    if (!groups[k].length) return;
    const geo = mergeGeometries(groups[k]); groups[k].forEach(g => g.dispose());
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: softBoxTexture(), transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, fog: false }));
    m.renderOrder = 1; m.userData.ao = true; W.scene.add(m); W.aos.push(m);
  });
}

function speckle(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
const rnd = (seed => () => (seed = seed * 16807 % 2147483647) / 2147483647)(46001);

/** 바닥 데칼: [{kind:'soot'|'scale'|'dust', x, z, w, d, ry}] */
export function floorDecals(W, list, y = .056) {
  const tex = {
    soot: speckle(256, 128, (g, w, h) => {
      const r = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(8,5,4,.78)'); r.addColorStop(.6, 'rgba(10,6,5,.4)'); r.addColorStop(1, 'rgba(10,6,5,0)');
      g.save(); g.scale(1, h / w); g.translate(0, (w - h) / 2 * (w / h)); g.fillStyle = r; g.fillRect(0, -w / 2, w, w * 2); g.restore();
      for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(6,4,3,${.15 + rnd() * .3})`; const a = rnd() * 6.28, d = rnd() * w * .42; g.fillRect(w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d * .45, 2 + rnd() * 5, 1 + rnd() * 3); }
    }),
    scale: speckle(256, 256, (g, w, h) => {   // 쇠비늘(검은 조각) + 반짝이는 쇳가루
      const r = g.createRadialGradient(w / 2, h / 2, 6, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(12,10,10,.5)'); r.addColorStop(1, 'rgba(12,10,10,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 320; i++) { const a = rnd() * 6.28, d = Math.pow(rnd(), .8) * w * .46; g.fillStyle = rnd() > .82 ? 'rgba(210,190,150,.8)' : `rgba(18,15,14,${.5 + rnd() * .4})`; g.fillRect(w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d, 1 + rnd() * 3, 1 + rnd() * 2); }
    }),
    dust: speckle(256, 128, (g, w, h) => {    // 톱밥·부스러기
      for (let i = 0; i < 200; i++) { const a = rnd() * 6.28, d = Math.pow(rnd(), .7) * w * .45; g.fillStyle = `rgba(${150 + rnd() * 50},${110 + rnd() * 40},${70 + rnd() * 30},${.25 + rnd() * .4})`; g.fillRect(w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d * .45, 1 + rnd() * 3, 1 + rnd() * 2); }
    }),
  };
  const mats = {};
  for (const { kind, x, z, w, d, ry = 0 } of list) {
    mats[kind] ||= new THREE.MeshBasicMaterial({ map: tex[kind], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, fog: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mats[kind]);
    m.position.set(x, y + (kind === 'soot' ? 0 : .002), z); m.rotation.y = ry; m.renderOrder = 2; m.userData.lod = 'detail'; m.visible = surfaceQuality() > .35; detail.add(m); W.scene.add(m);
  }
}

/** 모루 위 달궈지는 검날. 길이 방향이 +X, 끝(칼끝)이 가장 뜨겁다 */
export function hotBlade() {
  const s = new THREE.Shape();
  s.moveTo(-.4, -.018); s.lineTo(-.22, -.022); s.lineTo(-.2, -.05); s.lineTo(.26, -.044); s.lineTo(.38, 0); s.lineTo(.26, .044); s.lineTo(-.2, .05); s.lineTo(-.22, .022); s.lineTo(-.4, .018); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: .02, bevelEnabled: false });
  g.rotateX(-Math.PI / 2); g.translate(0, 0, 0);
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp((pos.getX(i) + .4) / .78, 0, 1);          // 0 자루쪽 → 1 칼끝
    const h = t * t;                                                           // 칼끝으로 갈수록 급격히 뜨겁게
    col.set([.55 + .45 * h, .22 + .7 * h * h, .12 + .5 * h * h * h], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
