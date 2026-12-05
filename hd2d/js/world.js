/* =========================================================
   3D 환경 구축 — 달빛 마을 / 바르크의 대장간 / 옛 신전 폐허
   공유 GLB·PBR 텍스처와 절차 생성 폴백.
   ========================================================= */
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './textures.js';
import { batchWorldMeshes } from './world-batching.js';
import { bindSurface, environmentTexture, hasVillageKit, placeModel, placeVillageV2, hasVillageV2Model, pbrMaterial, villageMaterials, villageModelId, applyVillagePixelMaterials, forceNearestTexture } from './environment.js';
import { hasSmithyProps, placeProp, propNode, propAnchor, hotCoalMaterial, smithyMaterials } from './smithy-kit.js';
import { contactShadows, floorDecals, hotBlade } from './smithy-decals.js';
import { buildVillageLandscape, villageTree } from './village-landscape.js';
import { buildVillageBackdrop } from './village-backdrop.js';
import { VILLAGE_FOREGROUND_TREES } from './village-depth-v3.js';
import { VILLAGE_ROUTES, VILLAGE_GROVES, VILLAGE_LANTERNS, VILLAGE_GARDEN_BEDS, FORGE_STREET_PROPS, PLAZA_CAMPFIRE } from './village-layout.js';
import { U, flameMaterial, swayMaterial, WaterReflectorShader, ambientPoints } from './shaders.js';
import { TOWN, TOWN_LEGACY, TOWN_LAMPS, TOWN_REBUILT_LAMPS, TOWN_TREES, TOWN_PROPS, TOWN_REBUILT_PROPS, TOWN_PUDDLES, TOWN_FACADES, TOWN_GARDENS, TOWN_FENCES, TOWN_INN_SIGN, TOWN_ARCHES,
  SMITHY, SMITHY_LEGACY, RUINS, RUIN_COLS, INTERIORS, REGIONS } from './maps.js';

// ---------------------------------------------------------------- 공용 재질·도형
const M = {};
function mats() {
  if (M.ready) return M;
  const st = TX.stoneWall(), rf = TX.roof(), pl = TX.planks('floor'), wd = TX.planks('beam'), dr = TX.planks('door'), cb = TX.cobble(), fl = TX.flagstone();
  M.stone = new THREE.MeshStandardMaterial({ map: st.map, bumpMap: st.bump, bumpScale: 1.2, roughness: .92, color: 0xdcd5c9 });
  M.stoneDark = new THREE.MeshStandardMaterial({ map: st.map, bumpMap: st.bump, bumpScale: 1.2, roughness: .95, color: 0x928b82 });
  M.ruin = new THREE.MeshStandardMaterial({ map: st.map, bumpMap: st.bump, bumpScale: 1.4, roughness: .95, color: 0xc2b9ad });
  M.plaster = new THREE.MeshStandardMaterial({ color: 0xe6dccb, roughness: .9 });
  rf.map.repeat.set(.42, .42); rf.bump.repeat.set(.42, .42);
  M.roof = new THREE.MeshStandardMaterial({ map: rf.map, bumpMap: rf.bump, bumpScale: 2, roughness: .6, metalness: .15, color: 0x9fb0cc });
  M.wood = new THREE.MeshStandardMaterial({ map: wd.map, bumpMap: wd.bump, roughness: .85, color: 0x9a7a5a });
  M.woodDark = new THREE.MeshStandardMaterial({ map: wd.map, roughness: .9, color: 0x5a4030 });
  M.door = new THREE.MeshStandardMaterial({ map: dr.map, bumpMap: dr.bump, roughness: .8, color: 0xb08860 });
  M.floor = new THREE.MeshStandardMaterial({ map: pl.map, bumpMap: pl.bump, bumpScale: 1, roughness: .8, color: 0xc8a888 });
  M.cobble = new THREE.MeshStandardMaterial({ map: cb.map, bumpMap: cb.bump, bumpScale: 2.4, roughness: .74, color: 0xcfc6b8 });
  M.flag = new THREE.MeshStandardMaterial({ map: fl.map, bumpMap: fl.bump, bumpScale: 2.2, roughness: .88, color: 0xccc2b4 });
  M.grass = new THREE.MeshStandardMaterial({ map: TX.grass().map, roughness: 1, color: 0x95a284 });
  M.iron = new THREE.MeshStandardMaterial({ color: 0x5a5e6c, roughness: .42, metalness: .5 });
  M.steel = new THREE.MeshStandardMaterial({ color: 0xd8e0f0, roughness: .3, metalness: .55, emissive: 0x20283a, emissiveIntensity: .4 });
  M.gold = new THREE.MeshStandardMaterial({ color: 0xe8b850, roughness: .35, metalness: .6, emissive: 0x3a2808, emissiveIntensity: .5 });
  M.leaf = treeSway(new THREE.MeshLambertMaterial({ color: 0x35503e, flatShading: true, emissive: 0x0b1410, emissiveIntensity: .6 }));
  M.leaf2 = treeSway(new THREE.MeshLambertMaterial({ color: 0x405e48, flatShading: true, emissive: 0x0e1812, emissiveIntensity: .5 }));
  M.bark = new THREE.MeshLambertMaterial({ color: 0x3a2a24 });
  M.windowLit = new THREE.MeshBasicMaterial({ map: TX.windowTex(), color: new THREE.Color(1.6, 1.25, .9) });
  M.lantern = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.5, .75) });
  M.coal = new THREE.MeshStandardMaterial({ color: 0x1a1414, roughness: .9, emissive: 0xff4a10, emissiveIntensity: 0 });
  M.ember = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, .9, .25) });
  M.cloth = new THREE.MeshStandardMaterial({ color: 0x5a3a7a, roughness: 1, side: THREE.DoubleSide });
  M.clothB = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 1, side: THREE.DoubleSide });
  for (const [id, names] of [
    ['stone_wall', ['stone', 'stoneDark', 'ruin']],
    ['roof_tile_blue', ['roof']], ['wood_plank', ['wood', 'woodDark', 'door', 'floor']],
    ['cobble', ['cobble']], ['flagstone_ruin', ['flag']],
  ]) for (const name of names) bindSurface(M[name], id);
  M.flower = swayMaterial(environmentTexture('flower_moon') || TX.flower(), .05);
  M.ready = true;
  return M;
}
/** 면 크기에 비례해 UV 를 늘린 상자 (텍스처가 늘어나 보이지 않게) */
function boxGeo(w, h, d, tile = 2) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0] / tile, uv.getY(k) * dims[f][1] / tile); }
  return g;
}
const boxGeoT = (w, h, d, tile) => boxGeo(w, h, d, tile);
function mesh(geo, mat, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
  m.castShadow = o.cast !== false; m.receiveShadow = o.receive !== false;
  if (o.ry) m.rotation.y = o.ry; if (o.rx) m.rotation.x = o.rx; if (o.rz) m.rotation.z = o.rz;
  return m;
}
const box = (p, w, h, d, mat, x, y, z, o = {}) => { const m = mesh(boxGeo(w, h, d, o.tile), mat, x, y, z, o); p.add(m); return m; };

function groundPlane(w, d, mat, x, z, y = 0, uvTile = 4) {
  const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / uvTile, uv.getY(i) * d / uvTile);
  const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.receiveShadow = true; return m;
}

/** 잎 흔들림: 병합 후에도 동작하도록 월드 좌표 기준 (높이에 비례) */
function treeSway(m) {
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = U.time;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec4 wp = modelMatrix * vec4(transformed, 1.); float k = clamp(wp.y - 1.2, 0., 3.) * .018;
        transformed.x += sin(uTime * .9 + wp.x * .35 + wp.z * .21) * k; transformed.z += cos(uTime * .7 + wp.x * .2) * k * .6; }`);
  };
  return m;
}
/** 건물·가구 바닥 접지 그림자(AO 띠) — 과한 검은 얼룩을 피하고 부드러운 짙은 청남 접지 음영만 부여 */
let aoMatRect = null, aoMatRound = null;
function groundAO(W, cx, cz, w, d, ry = 0, y = .014, strength = .26, round = false) {
  if (round && !aoMatRound) {
    const N = 64, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), img = x.createImageData(N, N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const u = i / (N - 1) * 2 - 1, v = j / (N - 1) * 2 - 1, e = Math.hypot(u, v);
      const a = Math.pow(Math.max(0, 1 - Math.max(0, (e - .58) / .42)), 1.8);
      img.data.set([16, 17, 24, Math.round(255 * Math.min(1, a))], (j * N + i) * 4);
    }
    x.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c);
    aoMatRound = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: .28, polygonOffset: true, polygonOffsetFactor: -2 });
  }
  if (!round && !aoMatRect) {
    const N = 64, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), img = x.createImageData(N, N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const u = Math.abs(i / (N - 1) * 2 - 1), v = Math.abs(j / (N - 1) * 2 - 1); const e = Math.max(u, v);
      const a = Math.pow(Math.max(0, 1 - Math.max(0, (e - .58) / .42)), 1.8);
      img.data.set([16, 17, 24, Math.round(255 * Math.min(1, a))], (j * N + i) * 4);
    }
    x.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c);
    aoMatRect = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: .30, polygonOffset: true, polygonOffsetFactor: -2 });
  }
  const mat = round ? aoMatRound : aoMatRect;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat); m.position.set(cx, y, cz); m.rotation.y = ry; m.renderOrder = 1; m.userData.ao = true; W.scene.add(m); W.aos.push(m); return m;
}

// ---------------------------------------------------------------- 공용 소품
function lightGlow(color, size) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TX.radial('rgba(255,255,255,.9)', 'rgba(255,255,255,0)', 128), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .32 }));
  s.scale.set(size, size, 1); s.renderOrder = 6; return s;
}
function lampPost(W, x, z, y0 = 0, h = 3.1) {
  const glb = placeModel(W.scene, 'lamp_post', { x, y: y0, z, h: h + .3, w: .85, d: .58 });
  if (glb) {
    const anchor = glb.getObjectByName('light_anchor');
    const p = anchor ? anchor.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(x + .35, y0 + h - .3, z);
    W.addPoint(0xffa556, 13, 8.5, p, 2);
    const glow = lightGlow(0xffb070, 1); glow.position.copy(p); W.scene.add(glow);
    return glb;
  }
  const g = new THREE.Group(); g.position.set(x, y0, z);
  g.add(mesh(new THREE.CylinderGeometry(.07, .11, h, 8), M.iron, 0, h / 2, 0));
  g.add(mesh(new THREE.CylinderGeometry(.2, .26, .25, 8), M.iron, 0, .12, 0));
  g.add(mesh(new THREE.BoxGeometry(.6, .06, .06), M.iron, .22, h - .05, 0));
  const lan = new THREE.Group(); lan.position.set(.46, h - .38, 0); g.add(lan);
  lan.add(mesh(new THREE.CylinderGeometry(.04, .2, .14, 4), M.iron, 0, .36, 0, { ry: Math.PI / 4 }));
  lan.add(mesh(new THREE.BoxGeometry(.22, .32, .22), M.lantern, 0, .14, 0, { cast: false }));
  lan.add(mesh(new THREE.CylinderGeometry(.13, .1, .05, 4), M.iron, 0, -.04, 0, { ry: Math.PI / 4 }));
  const gl = lightGlow(0xffb060, 1.3); gl.position.set(0, .14, 0); lan.add(gl);
  W.scene.add(g);
  W.addPoint(0xffa04a, 15, 10, new THREE.Vector3(x + .46, y0 + h - .3, z), 2);
  return g;
}
function tree(W, x, z, s = 1, y0 = 0, lod = 1, variant = null) {
  if (variant) {
    const glb = placeModel(W.scene, 'tree_moon_' + variant, { x, y: y0, z, scale: s, ry: x * .12 });
    if (glb) { groundAO(W, x, z, 2.4 * s, 2.4 * s, 0, y0 + .016, .4); return glb; }
  }
  const g = new THREE.Group(); g.position.set(x, y0, z); g.scale.setScalar(s);
  g.add(mesh(new THREE.CylinderGeometry(.18, .3, 2.2, 7), M.bark, 0, 1.1, 0));
  groundAO(W, x, z, 2.4 * s, 2.4 * s, 0, y0 + .016, .4);
  const blobs = [[0, 2.6, 0, 1.25], [.7, 2.2, .2, .85], [-.65, 2.3, -.1, .9], [.1, 3.3, -.1, .85], [-.2, 2.0, .55, .7]];
  blobs.forEach(([bx, by, bz, r], i) => g.add(mesh(new THREE.IcosahedronGeometry(r, lod), i % 2 ? M.leaf2 : M.leaf, bx, by, bz)));
  W.scene.add(g); return g;   // 흔들림은 잎 재질의 정점 셰이더(treeSway)가 담당 → 정적 배칭으로 병합된다
}
function barrel(p, x, z, s = 1, y0 = 0) {
  const g = new THREE.Group(); g.position.set(x, y0, z); g.scale.setScalar(s);
  g.add(mesh(new THREE.CylinderGeometry(.34, .34, .9, 12), M.wood, 0, .45, 0));
  for (const y of [.15, .75]) g.add(mesh(new THREE.TorusGeometry(.35, .025, 4, 16), M.iron, 0, y, 0, { rx: Math.PI / 2 }));
  p.add(g); return g;
}
function crate(p, x, z, s = .8, y0 = 0, ry = 0) {
  const g = new THREE.Group(); g.position.set(x, y0 + s / 2, z); g.rotation.y = ry;
  g.add(mesh(boxGeo(s, s, s, 1), M.wood));
  for (const sx of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(.06, s * 1.02, s * 1.02), M.woodDark, sx * s * .48, 0, 0));
  p.add(g); return g;
}
function flowerBed(W, list) {
  // list: [x, z, w, d, n, y]
  const geo = new THREE.PlaneGeometry(.55, .55); geo.translate(0, .27, 0);
  const geo2 = geo.clone().rotateY(Math.PI / 2);
  const merged = mergeTwo(geo, geo2);
  let total = 0; for (const b of list) total += b[4];
  const im = new THREE.InstancedMesh(merged, M.flower, total); im.castShadow = false; im.receiveShadow = true;
  const o = new THREE.Object3D(); let k = 0;
  for (const [x, z, w, d, n, y = 0] of list) for (let i = 0; i < n; i++) {
    o.position.set(x + (Math.random() - .5) * w, y, z + (Math.random() - .5) * d); o.rotation.y = Math.random() * 3; const s = .7 + Math.random() * .6; o.scale.set(s, s * (.8 + Math.random() * .5), s);
    o.updateMatrix(); im.setMatrixAt(k++, o.matrix);
  }
  W.scene.add(im); return im;
}
function mergeTwo(a, b) {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const A = a.attributes[name].array, B = b.attributes[name].array, arr = new Float32Array(A.length + B.length); arr.set(A); arr.set(B, A.length);
    g.setAttribute(name, new THREE.BufferAttribute(arr, a.attributes[name].itemSize));
  }
  const ia = a.index.array, ib = b.index.array, off = a.attributes.position.count, idx = new Uint16Array(ia.length + ib.length);
  idx.set(ia); for (let i = 0; i < ib.length; i++) idx[ia.length + i] = ib[i] + off; g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}
function fire(W, x, y, z, s = 1, o = {}) {
  const g = new THREE.Group(); g.position.set(x, y, z); W.scene.add(g);
  const geo = new THREE.PlaneGeometry(.8 * s, 1.3 * s); geo.translate(0, .62 * s, 0);
  const mats = [flameMaterial(o.c1, o.c2, Math.random() * 9, o.i || 2.2), flameMaterial(o.c1, o.c2, Math.random() * 9, (o.i || 2.2) * .8)];
  const a = new THREE.Mesh(geo, mats[0]), b = new THREE.Mesh(geo, mats[1]); b.rotation.y = Math.PI / 2; b.scale.set(.8, .85, .8);
  a.renderOrder = b.renderOrder = 7; g.add(a, b);
  const gl = lightGlow(o.glow || 0xff8a3a, 2.6 * s); gl.position.y = .5 * s; g.add(gl);
  const light = o.power === 0 ? null : W.addPoint(o.light || 0xff8a3a, (o.power || 14) * s, (o.dist || 9) * s, new THREE.Vector3(x, y + .7 * s, z), o.prio ?? 3);
  W.fires.push({ g, light, base: light ? light.intensity : 0, seed: Math.random() * 10, glow: gl, billboard: a });
  if (o.embers === 0) return g;
  const em = ambientPoints({ count: o.embers || 40, mode: 'ember', box: [.5 * s, 2.6 * s, .5 * s], size: .9, colors: ['#ffb050', '#ff6a20', '#ffd890'], tex: TX.softDot(), origin: new THREE.Vector3(x, y + .3 * s, z) });
  W.scene.add(em); W.particles.push(em);
  return g;
}
function chimneySmoke(W, x, y, z, { count = 20, size = 2.4 } = {}) {
  const sm = ambientPoints({ count, mode: 'ember', box: [.42, 3.8, .42], size, colors: ['#4a6274', '#637d90', '#384c5c'], tex: TX.softDot(), origin: new THREE.Vector3(x, y, z) });
  sm.material.blending = THREE.NormalBlending; sm.material.uniforms.uMode.value = 2.0;
  W.scene.add(sm); W.particles.push(sm);
}

// ---------------------------------------------------------------- 건물
function gableRoof(w, d, rh, overhang = .45) {
  const sh = new THREE.Shape(); const hw = d / 2 + overhang;
  sh.moveTo(-hw, 0); sh.lineTo(hw, 0); sh.lineTo(0, rh); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: w + overhang * 2, bevelEnabled: false });
  g.translate(0, 0, -(w + overhang * 2) / 2); g.rotateY(Math.PI / 2);
  return g;
}
function house(W, b) {
  const rot = b.door === 'east' ? Math.PI / 2 : b.door === 'west' ? -Math.PI / 2 : 0;
  const lw = rot ? b.d : b.w, ld = rot ? b.w : b.d;   // 로컬 폭(정면 너비)·깊이
  const y0 = b.base || 0, h = b.h, lowH = h * .52;
  const g = new THREE.Group(); g.position.set(b.cx, y0, b.cz); g.rotation.y = rot; W.scene.add(g);
  groundAO(W, b.cx, b.cz, b.w + 2.2, b.d + 2.2, 0, y0 + .015, .55);
  const rh = Math.min(2.4, ld * .55), dh = 2.05;
  const model = b.tower ? 'guild_hall' : lw > 5 ? 'house_moonlit_a' : 'house_moonlit_b';
  const ext = placeModel(g, model, { w: lw + .55, d: ld + .55, h: b.tower ? h + 4.9 : h + rh + (b.chimney ? .3 : 0) });
  if (!ext) {
    // 석조 하층 + 회반죽 상층 + 목조 골조
    box(g, lw, lowH, ld, M.stone, 0, lowH / 2, 0, { tile: 2.2 });
    box(g, lw - .1, h - lowH, ld - .1, M.plaster, 0, lowH + (h - lowH) / 2, 0);
    const bw = .16;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, bw, h - lowH + .05, bw, M.woodDark, sx * (lw / 2 - .02), lowH + (h - lowH) / 2, sz * (ld / 2 - .02));
    box(g, lw + .08, bw, ld + .08, M.woodDark, 0, lowH, 0); box(g, lw + .08, bw, ld + .08, M.woodDark, 0, h - .04, 0);
    for (let i = 1; i < 4; i++) { const x = -lw / 2 + lw * i / 4; box(g, bw * .8, h - lowH, .06, M.woodDark, x, lowH + (h - lowH) / 2, ld / 2 + .03, { cast: false }); }
    // 대각 버팀목
    for (const sx of [-1, 1]) { const m = box(g, .1, (h - lowH) * 1.15, .05, M.woodDark, sx * lw * .375, lowH + (h - lowH) / 2, ld / 2 + .04, { cast: false }); m.rotation.z = sx * .55; }
    // 지붕
    const roofG = gableRoof(lw, ld, rh);
    const r = mesh(roofG, [M.plaster, M.roof], 0, h, 0); g.add(r);
    box(g, lw + 1.0, .14, .22, M.woodDark, 0, h + rh + .02, 0);   // 용마루
    // 문
    const dw = 1.15;
    box(g, dw + .3, dh + .25, .12, M.stoneDark, 0, (dh + .25) / 2, ld / 2 + .02);
    box(g, dw, dh, .1, M.door, 0, dh / 2, ld / 2 + .07, { tile: 1.2 });
    box(g, .08, .08, .1, M.gold, dw * .32, dh * .48, ld / 2 + .14, { cast: false });
  }
  // 문 위 등불
  const lan = mesh(new THREE.BoxGeometry(.2, .28, .2), M.lantern, 0, dh + .55, ld / 2 + .32, { cast: false }); g.add(lan);
  const gl = lightGlow(0xffa050, 1.3); gl.position.copy(lan.position); g.add(gl);
  W.addPoint(0xff9a40, 8, 6, g.localToWorld(new THREE.Vector3(0, dh + .5, ld / 2 + .7)), 4);
  // 창문
  if (!ext) {
    const winGeo = new THREE.PlaneGeometry(.75, .95);
    for (const sx of [-1, 1]) {
      const wx = sx * lw * .3; const wm = mesh(winGeo, M.windowLit, wx, lowH + (h - lowH) * .5, ld / 2 + .06, { cast: false }); g.add(wm);
      box(g, .95, .1, .25, M.woodDark, wx, lowH + (h - lowH) * .5 - .55, ld / 2 + .12, { cast: false });
      flowerBox(W, g, wx, lowH + (h - lowH) * .5 - .48, ld / 2 + .18);
      if (lw > 5) { const w2 = mesh(winGeo, M.windowLit, sx * lw * .3, lowH * .5, ld / 2 + .06, { cast: false }); g.add(w2); }
    }
    for (const sx of [-1, 1]) { const ws = mesh(winGeo, M.windowLit, sx * (lw / 2 + .06), lowH + (h - lowH) * .5, 0, { cast: false, ry: sx * Math.PI / 2 }); g.add(ws); }
  }
  // 낮은 문턱과 현판을 실제 인터랙션 좌표 쪽에 맞춘다.
  if (ext) {
    box(g, 1.46, .08, .5, M.stoneDark, 0, .043, ld / 2 + .12);
    if (!b.tower) for (const side of [-1, 1]) flowerBox(W, g, side * lw * .28, h * .57, ld / 2 + .12);
  }
  // 간판
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.4, .52), new THREE.MeshStandardMaterial({ map: TX.signTex(b.name), roughness: .8 }));
  sign.position.set(lw / 2 - .2, dh + .1, ld / 2 + .72); sign.castShadow = true; g.add(sign);
  box(g, .06, .06, .8, M.iron, lw / 2 - .2, dh + .42, ld / 2 + .38, { cast: false });
  // 굴뚝
  if (b.chimney && !ext) { const cx = -lw * .28, cz = -ld * .15; box(g, .7, rh + 1.2, .7, M.stoneDark, cx, h + (rh + 1.2) / 2 - .2, cz); chimneySmoke(W, ...g.localToWorld(new THREE.Vector3(cx, h + rh + 1.1, cz)).toArray()); }
  // 차양
  const smoke = ext?.getObjectByName('smoke_anchor');
  if (smoke) chimneySmoke(W, ...smoke.getWorldPosition(new THREE.Vector3()).toArray());
  if (b.awning) {
    const aw = new THREE.Mesh(new THREE.PlaneGeometry(lw * .8, 1.2, 8, 1), M.cloth); aw.position.set(0, lowH + .15, ld / 2 + .55); aw.rotation.x = -1.0; aw.castShadow = true; g.add(aw);
    const st = aw.geometry.attributes.position; const cols = []; for (let i = 0; i < st.count; i++) cols.push(...(Math.floor((st.getX(i) + lw * .4) / (lw * .1)) % 2 ? [1, 1, 1] : [.6, .72, .69]));
    aw.geometry.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); aw.material = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x617779, side: THREE.DoubleSide, roughness: 1 });
    crate(g, -lw * .3, ld / 2 + .7, .6); barrel(g, lw * .32, ld / 2 + .75, .8);
  }
  // 탑
  if (b.tower && ext) {
    const hook = ext.getObjectByName('flag');
    if (hook) {
      const p = hook.getWorldPosition(new THREE.Vector3());
      const cloth = mesh(new THREE.PlaneGeometry(.85, .46, 6, 1), M.cloth, p.x + .4, p.y, p.z);
      W.scene.add(cloth); W.flags.push(cloth);
    }
  }
  if (b.tower && !ext) {
    const tw = new THREE.Group(); tw.position.set(lw / 2 - .4, 0, -ld * .1); g.add(tw);
    tw.add(mesh(new THREE.CylinderGeometry(1.05, 1.15, h + 2.4, 12), M.stone, 0, (h + 2.4) / 2, 0));
    tw.add(mesh(new THREE.ConeGeometry(1.45, 2.6, 12), M.roof, 0, h + 2.4 + 1.3, 0));
    tw.add(mesh(new THREE.PlaneGeometry(.5, .8), M.windowLit, 0, h + 1.2, 1.07, { cast: false }));
    const flag = mesh(new THREE.PlaneGeometry(.9, .5, 6, 1), M.cloth, .45, h + 4.5, 0, { cast: true }); tw.add(flag); W.flags.push(flag);
    tw.add(mesh(new THREE.CylinderGeometry(.03, .03, 1.4, 5), M.iron, 0, h + 4.3, 0));
    // 길드 문장 배너
    for (const sx of [-1, 1]) { const bn = mesh(new THREE.PlaneGeometry(.7, 1.6, 1, 4), M.cloth, sx * 1.6, lowH + .3, ld / 2 + .08, { cast: false }); g.add(bn); }
  }
  return g;
}
function flowerBox(W, g, x, y, z) {
  box(g, .9, .2, .25, M.wood, x, y, z, { cast: false });
  const p = g.localToWorld(new THREE.Vector3(x, y + .08, z));
  W.flowerBeds.push([p.x, p.z, .8, .2, 6, p.y]);
}

// ---------------------------------------------------------------- 분수대
function fountain(W, x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z); W.scene.add(g);
  const prof = [[0, 0], [2.35, 0], [2.45, .08], [2.45, .62], [2.3, .68], [2.15, .6], [2.1, .22], [0, .22]].map(([a, b]) => new THREE.Vector2(a, b));
  g.add(mesh(new THREE.LatheGeometry(prof, 32), M.stone, 0, 0, 0));
  g.add(mesh(new THREE.CylinderGeometry(.35, .5, 1.6, 10), M.stone, 0, .9, 0));
  const bowl = [[0, 0], [1.05, .05], [1.15, .28], [1.0, .3], [.95, .12], [0, .12]].map(([a, b]) => new THREE.Vector2(a, b));
  g.add(mesh(new THREE.LatheGeometry(bowl, 24), M.stone, 0, 1.65, 0));
  g.add(mesh(new THREE.CylinderGeometry(.12, .2, .8, 8), M.stone, 0, 2.2, 0));
  g.add(mesh(new THREE.SphereGeometry(.26, 12, 8), M.gold, 0, 2.7, 0));
  fountainFlow(W, x, z, 2.75);
  // 수면
  W.waterSpots.push({ x, z, r: 2.13, y: .5, inner: true });
  const fl = lightGlow(0x7aa0ff, 3.5); fl.position.set(x, .7, z); fl.material.opacity = .22; W.scene.add(fl);
  return g;
}

function fountainFlow(W, x, z, y) {
  const jet = ambientPoints({ count: 44, mode: 'ember', box: [.25, -1.4, .25], size: .78, colors: ['#bcd4ef', '#f0e9e0'], tex: TX.softDot(), origin: new THREE.Vector3(x, y, z) });
  jet.material.uniforms.uMode.value = 2.0;
  const drip = ambientPoints({ count: 28, mode: 'ember', box: [1.75, -1.2, 1.75], size: .6, colors: ['#9ab8d8', '#d3dfeb'], tex: TX.softDot(), origin: new THREE.Vector3(x, y - .72, z) });
  W.scene.add(jet, drip); W.particles.push(jet, drip);
}

// ---------------------------------------------------------------- 물 (반사)
function makeWater(W, geo, pos, opts) {
  const R = new Reflector(geo, { clipBias: .003, textureWidth: 512, textureHeight: 512, color: 0x8899bb, shader: WaterReflectorShader, multisample: 0 });
  R.getRenderTarget().texture.type = THREE.UnsignedByteType;   // 모바일 호환: 반정밀 부동소수 RT 미지원 기기 대비
  R.position.copy(pos); R.rotation.x = -Math.PI / 2; R.renderOrder = 2;
  R.material.transparent = true; R.material.depthWrite = false;
  Object.assign(R.material.uniforms.uRipple, { value: opts.ripple ?? .012 });
  R.material.uniforms.uAlpha.value = opts.alpha ?? .92; R.material.uniforms.uMix.value = opts.mix ?? .8; R.material.uniforms.uFreq.value = opts.freq ?? 3;
  if (opts.mask) { R.material.uniforms.tMask.value = opts.mask; R.material.uniforms.uMaskOn.value = 1; }
  if (opts.tint) R.material.uniforms.uTint.value.set(opts.tint);
  if (opts.glintColor) R.material.uniforms.uGlintColor.value.set(opts.glintColor);
  if (opts.pixelWater) {
    R.material.uniforms.uPixelWater.value = 1;
    if (opts.center) R.material.uniforms.uCenter.value.set(opts.center[0], opts.center[1]);
  }
  // 저사양 대체: 반사 없는 광택 재질
  const fb = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: opts.fallback || 0x1a2850, roughness: .08, metalness: .7, transparent: true, opacity: opts.mask ? 0 : .9, alphaMap: opts.mask || null, depthWrite: false }));
  fb.position.copy(pos); fb.rotation.x = -Math.PI / 2; fb.renderOrder = 2; fb.receiveShadow = true;
  if (opts.mask) fb.material.opacity = .85;
  R.camera.layers.set(0);   // 반사 패스는 레이어 0 만 — 입자·꽃·빛기둥(레이어 1)은 제외해 비용 절감
  W.scene.add(R, fb); W.reflectors.push({ R, fb, prio: opts.prio || 1 });
  return R;
}

/** 맵 경계 바깥 띠에 나무·바위를 흩뿌린다 */
function outskirts(W, [x0, z0, x1, z1], n) {
  const rock = new THREE.DodecahedronGeometry(1, 0);
  for (let i = 0; i < n; i++) {
    const side = i % 4, t = Math.random(), m = 1.5 + Math.random() * 3;
    const x = side === 0 ? x0 - m : side === 1 ? x1 + m : x0 + (x1 - x0) * t, z = side === 2 ? z0 - m : side === 3 ? z1 + m : z0 + (z1 - z0) * t;
    if (Math.random() < .72) tree(W, x, z, 1 + Math.random() * .6, 0, 0);   // 외곽은 저폴리(LOD 0)
    else { const r = mesh(rock, M.stoneDark, x, .3, z, { ry: Math.random() * 3 }); r.scale.set(.6 + Math.random(), .4 + Math.random() * .5, .6 + Math.random()); W.scene.add(r); }
  }
}
/** 같은 높이대의 다른 수면(분수)은 바닥 웅덩이 반사 텍스처를 재사용한다 — 장면을 한 번 더 그리지 않는다.
    웅덩이 반사면 기준 좌표로 투영하므로 높이 차(0.5 m)만큼 아주 약간 어긋난다. */
function shareWater(W, geo, pos, src, opts) {
  const sh = WaterReflectorShader, u = THREE.UniformsUtils.clone(sh.uniforms);
  u.uTime = U.time; u.tDiffuse = { value: src.getRenderTarget().texture }; u.textureMatrix = src.material.uniforms.textureMatrix; u.color = { value: new THREE.Color(0x8899bb) };
  u.uRipple.value = opts.ripple ?? .02; u.uMix.value = opts.mix ?? .75; u.uAlpha.value = opts.alpha ?? .94; u.uFreq.value = opts.freq ?? 4; u.uTint.value.set(opts.tint || '#16223a');
  u.uToMirror = { value: new THREE.Matrix4() };
  const mat = new THREE.ShaderMaterial({ name: 'HD2DWaterShared', uniforms: u, transparent: true, depthWrite: false,
    vertexShader: sh.vertexShader.replace('uniform mat4 textureMatrix;', 'uniform mat4 textureMatrix; uniform mat4 uToMirror;').replace('vUvR = textureMatrix * vec4(position, 1.);', 'vUvR = textureMatrix * uToMirror * vec4(position, 1.);'),
    fragmentShader: sh.fragmentShader });
  const m = new THREE.Mesh(geo, mat); m.position.copy(pos); m.rotation.x = -Math.PI / 2; m.renderOrder = 2; m.layers.set(1);
  m.updateMatrixWorld(true); src.updateMatrixWorld(true);
  u.uToMirror.value.copy(src.matrixWorld).invert().multiply(m.matrixWorld);
  const fb = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: opts.fallback || 0x1a2850, roughness: .08, metalness: .7, transparent: true, opacity: .9, depthWrite: false }));
  fb.position.copy(pos); fb.rotation.x = -Math.PI / 2; fb.renderOrder = 2;
  W.scene.add(m, fb); W.reflectors.push({ R: m, fb, prio: 1, shared: true });
  return m;
}

// ---------------------------------------------------------------- 하늘·달
function sky(W, o = {}) {
  W.scene.background = new THREE.Color(o.bg || 0x0c1018);
  W.scene.fog = new THREE.FogExp2(o.fog || 0x1b2029, o.density ?? .0105); W.fogBase = W.scene.fog.density;
  const moon = new THREE.Mesh(new THREE.SphereGeometry(7, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.6, 3.2), fog: false }));
  moon.position.set(-22, 66, -84); W.scene.add(moon);
  const halo = lightGlow(0x9ab8ff, 46); halo.material.opacity = .45; halo.material.fog = false; halo.position.copy(moon.position); W.scene.add(halo);
  // 별 (반사면에 비친다)
  const n = 260, p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, e = .25 + Math.random() * 1.1, r = 140; p.set([Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, -Math.abs(Math.sin(a)) * Math.cos(e) * r - 20], i * 3); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(p, 3));
  W.scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xcfe0ff, size: 1.6, sizeAttenuation: false, fog: false })));
}
function moonLight(W, color = 0x9ab6ff, intensity = 1.6, dir = [-7, 16, -10]) {
  const L = new THREE.DirectionalLight(color, intensity); L.position.set(...dir); L.castShadow = true;
  const c = L.shadow.camera; c.left = -19; c.right = 19; c.top = 19; c.bottom = -19; c.near = 1; c.far = 70;
  L.shadow.bias = -.0006; L.shadow.normalBias = .03; L.shadow.mapSize.set(1024, 1024);
  W.scene.add(L, L.target); W.moon = L; W.moonDir = new THREE.Vector3(...dir);
  return L;
}
function lightShafts(W, list, color = 0x8ab0ff, opacity = .07) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, map: TX.radial('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 64) });
  for (const [x, y, z, w, h, rz, ry] of list) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.set(0, ry || 0, rz || 0); m.renderOrder = 8; W.scene.add(m); W.shafts.push(m); }
}

// ---------------------------------------------------------------- 월드 컨테이너
/** v4.4.4: 캐릭터를 가릴 수 있는 그룹을 등록한다. 정적 배칭에서 빼서 그룹 단위로 페이드할 수 있게 한다 */
function occluder(W, obj) {
  if (!obj) return obj;
  obj.traverse(o => { if (o.isMesh) o.userData.occluder = true; });
  W.occluders.push(obj);
  return obj;
}
function newWorld(map) {
  const W = { map, scene: new THREE.Scene(), points: [], fires: [], particles: [], reflectors: [], sway: [], flags: [], shafts: [], waterSpots: [], flowerBeds: [], anchors: {}, dyn: [], aos: [], occluders: [] };
  /** 점광원: prio 가 낮을수록 저사양에서도 유지 */
  W.addPoint = (color, intensity, dist, pos, prio = 3) => { const l = new THREE.PointLight(color, intensity, dist, 2); l.position.copy(pos); l.userData.prio = prio; l.userData.base = intensity; W.scene.add(l); W.points.push(l); return l; };
  return W;
}

export function moonshadeWorldBase(map) {
  const W = newWorld(map);
  sky(W, { bg: 0x111d2d, fog: 0x25394a, density: .018 });
  W.scene.add(new THREE.HemisphereLight(0x869fcb, 0x62604e, 1.7));
  moonLight(W, 0xa9c5ff, 2.65, [-9, 20, -12]);
  return W;
}

// ================================================================ 달빛 마을
const villageModel = (W, name, options) => placeModel(W.scene, villageModelId(name), options);

function townPath(W, points, width, y, mat) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, y, z)));
  const positions = [], uv = [], edge = [], index = [], segments = 32;
  // 4열 리본([-1, -0.86, 0.86, 1])으로 도로 폭과 중심선은 그대로 유지하면서 양 가장자리만 스플랫 전환대로 자연스럽게 블렌딩
  const cols = [[-1, 0], [-.86, 1], [.86, 1], [1, 0]];
  for (let i = 0; i <= segments; i++) {
    const p = curve.getPointAt(i / segments), t = curve.getTangentAt(i / segments);
    const half = width / 2 + .06 * Math.sin(i * .8);
    for (const [side, alpha] of cols) {
      const x = p.x + half * side * t.z, z = p.z - half * side * t.x;
      positions.push(x, W.map.heightAt(x, z) + y, z);
      uv.push(x / 2.0, z / 2.0);
      edge.push(alpha);
    }
    if (i < segments) {
      const a = i * 4, b = (i + 1) * 4;
      for (let c = 0; c < 3; c++) {
        index.push(a + c, b + c, a + c + 1, a + c + 1, b + c, b + c + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('_edge', new THREE.Float32BufferAttribute(edge, 1));
  geo.setIndex(index); geo.computeVertexNormals();
  W.scene.add(mesh(geo, mat, 0, 0, 0, { cast: false }));
}

function villageStreets(W, roads) {
  const materials = { cobble: roads.cobble, flag: roads.flag, dirt: roads.dirt };
  VILLAGE_ROUTES.forEach(({ width, points, surface }, i) => {
    const yOff = i >= 14
      ? (surface === 'dirt' ? .011 : (.018 + (i - 14) * .0016))
      : (.0035 + i * .00020);
    townPath(W, points, width, yOff, materials[surface]);
  });
  // 광장 원판(r=4.66, (0,1))·링 2개: 64x64 / 2 m = 32 texel/m UV 정렬 (9.32 / 2 = 4.66)
  const plaza = new THREE.CircleGeometry(4.66, 64).rotateX(-Math.PI / 2);
  const uv = plaza.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4.66, uv.getY(i) * 4.66);
  W.scene.add(mesh(plaza, roads.cobblePlaza, 0, .007, 1, { cast: false }));
  for (const [r, width] of [[2.64, .21], [4.35, .14]]) {
    const ring = new THREE.RingGeometry(r, r + width, 56).rotateX(-Math.PI / 2);
    W.scene.add(mesh(ring, roads.curb, 0, .009, 1, { cast: false }));
  }
}

/** Round 1 승인 배경 건축 6채를 Codex 모듈형 키트(v2-round1/modules/*.glb)로 조립·배치 (ASSET_CONTRACT §12.7) */
function buildForgeStreetFacade(W, f) {
  const y0 = W.map.heightAt(f.x, f.z);
  const g = new THREE.Group();
  g.name = 'forge_street:' + f.id;
  g.position.set(f.x, y0, f.z);
  g.rotation.y = f.ry || 0;
  W.scene.add(g);
  groundAO(W, f.x, f.z, 4.9, 4.9, f.ry || 0, y0 + .022, .26);

  const part = (name, o = {}) => placeVillageV2(g, name, { align: false, ...o });
  const isLow = f.id === 'FS-E1' || f.id === 'FS-W1';

  if (isLow) {
    // 남측 저층 개방형 캐노피(FS-E1 야외 화덕·무기 진열 / FS-W1 목조 캐노피, 전체 높이 ≤ 2.45 m ≤ 2.50 m)
    box(g, 3.96, .14, 3.96, M.stoneDark, 0, .07, 0, { tile: 1.8 });
    // 뒤·측면 낮은 석조/목조 기단벽 (h = 1.05 m — 20° 시야 비차단)
    box(g, 3.92, 1.02, .24, M.stone, 0, .58, -1.84, { tile: 1.6 });
    box(g, 3.98, .08, .30, M.stoneDark, 0, 1.12, -1.84, { tile: 1.6 });
    for (const sx of [-1.84, 1.84]) {
      box(g, .22, .72, 2.2, M.stone, sx, .44, -.72, { tile: 1.4 });
    }
    // 4개 모서리 목조 기둥 + 상단 보 (총 높이 2.38 m ≤ 2.50 m)
    for (const sx of [-1.82, 1.82]) for (const sz of [-1.80, 1.78]) {
      box(g, .18, 2.28, .18, M.woodDark, sx, 1.14, sz);
    }
    box(g, 4.02, .14, .18, M.woodDark, 0, 2.28, -1.80);
    box(g, 4.02, .14, .18, M.woodDark, 0, 2.20, 1.78);
    for (const sx of [-1.82, 0, 1.82]) {
      box(g, .14, .14, 3.80, M.woodDark, sx, 2.24, 0);
    }
    // 지붕: 줄무늬 차양(awning) 2열을 저경사로 겹쳐 높이 ≤ 2.44 m, 폭·깊이 ≤ 4.30 m 유지
    for (const sx of [-.98, .98]) {
      part('awning', { x: sx, y: 1.76, z: .92, scale: .96 });
      part('awning', { x: sx, y: 1.84, z: -.68, scale: .96 });
    }
    // 내부 소품(4×4m 발자국 내부, 통행 띠 바깥)
    part('weapon_rack', { x: f.id === 'FS-E1' ? -.85 : .75, y: .14, z: -1.25, scale: .88, ry: 0 });
    if (f.id === 'FS-E1') {
      // FS-E1 야외 화덕(brazier) + 따뜻한 화염 + 모루
      part('brazier', { x: .72, y: .14, z: .28, scale: .85 });
      const hearthPos = g.localToWorld(new THREE.Vector3(.72, 1.05, .28));
      fire(W, hearthPos.x, hearthPos.y, hearthPos.z, .50, {
        c1: '#ffe098', c2: '#f07828', light: 0xf08a38, power: 14, dist: 11.2, prio: 2, embers: 14,
      });
      anvil(g, -.88, .14, .45, .72);
    } else {
      // FS-W1 통·상자·은은한 등불
      villageModel(W, 'barrel', { x: f.x + .55, y: y0 + .14, z: f.z - .65, scale: .85 });
      villageModel(W, 'crate', { x: f.x + .65, y: y0 + .14, z: f.z + .55, scale: .78 });
      const lanPos = g.localToWorld(new THREE.Vector3(0, 2.02, 1.45));
      const gl = lightGlow(0xffb060, 1.15); gl.material.opacity = .30; gl.position.copy(lanPos); W.scene.add(gl);
      W.addPoint(0xf2a452, 10.5, 9.5, lanPos, 3);
    }
    occluder(W, g);
    return g;
  }

  // 상부 공방·제련소·초소 4채 (FS-E2, FS-W2, FS-N1, FS-N2): 2×3.2m 벽 패널 × 8 = 정확한 4×4m 기단
  const isNorth = f.id === 'FS-N1' || f.id === 'FS-N2';
  const groundWall = f.id === 'FS-W2' ? 'wall_timber' : 'wall_stone';
  const sideWall = f.id === 'FS-E2' ? 'wall_stone' : 'wall_plaster';
  for (const sx of [-1, 1]) {
    part(groundWall, { x: sx, y: 0, z: 1.88, ry: 0 });
    part('wall_stone', { x: sx, y: 0, z: -1.88, ry: Math.PI });
    part(sideWall, { x: 1.88, y: 0, z: sx, ry: Math.PI / 2 });
    part(sideWall, { x: -1.88, y: 0, z: sx, ry: -Math.PI / 2 });
  }

  let roofY = 3.16;
  if (isNorth) {
    // 북단 2채(FS-N1 ≤7.20m, FS-N2 ≤7.00m): 목조/회벽 상부 중층으로 수직 밀도·원경 프레임 강화
    const upperWall = f.id === 'FS-N1' ? 'wall_timber' : 'wall_plaster';
    const upperH = f.id === 'FS-N1' ? 1.10 : .92;
    for (const sx of [-1, 1]) {
      part(upperWall, { x: sx, y: 3.16, z: 1.88, ry: 0, h: upperH });
      part(upperWall, { x: sx, y: 3.16, z: -1.88, ry: Math.PI, h: upperH });
      part(upperWall, { x: 1.88, y: 3.16, z: sx, ry: Math.PI / 2, h: upperH });
      part(upperWall, { x: -1.88, y: 3.16, z: sx, ry: -Math.PI / 2, h: upperH });
    }
    roofY = 3.16 + upperH - .04;
    // 발코니(정면 우측, 외연 Z ≤ 2.48 m ≤ 2.58 m)
    part('balcony', { x: .76, y: 2.98, z: 2.02, scale: .84 });
    // 상층 발광 창
    if (f.id === 'FS-N1') {
      part('window_gothic', { x: .82, y: 1.35, z: 2.04, scale: .82 });
      part('window_lit', { x: -.82, y: 3.05, z: 2.04, scale: .76 });
    } else {
      part('window_lit', { x: -.82, y: 2.95, z: 2.04, scale: .78 });
      part('window_lit', { x: .76, y: 3.18, z: 2.04, scale: .74 });
    }
  }

  // 박공지붕(실측 5.23 × 2.89 × 5.15 m) + 도머(발광 다락창) + 굴뚝(상한 높이 준수)
  part('roof_gable', { x: 0, y: roofY, z: 0 });
  part('dormer', { x: f.id === 'FS-N2' ? -.35 : .25, y: roofY + .86, z: 1.18, scale: .86 });

  if (f.id !== 'FS-N2') {
    const chimScale = f.id === 'FS-N1' ? .82 : f.id === 'FS-W2' ? .88 : .94;
    const chimY = roofY + .18;
    part('chimney', { x: 1.18, y: chimY, z: -.72, scale: chimScale });
    const smokePos = g.localToWorld(new THREE.Vector3(1.18, chimY + 3.25 * chimScale, -.72));
    chimneySmoke(W, smokePos.x, smokePos.y, smokePos.z, { count: 16, size: 2.2 });
  }

  // 정면 문·차양·발광 창·해골 간판(FS-W2 전용)
  const doorName = f.id === 'FS-N2' ? 'door_home' : 'door_shop';
  part(doorName, { x: -.86, y: 0, z: 1.98 });
  if (f.id !== 'FS-N2') {
    part('awning', { x: -.86, y: 2.24, z: 2.02, scale: .84 });
  }
  if (f.id !== 'FS-N1') {
    part('window_lit', { x: .88, y: 1.05, z: 2.05 });
  }
  // 남측 카메라 방향 측면 벽에도 따뜻한 발광 창 배치 (FS-E2는 로컬 +X가 남향, FS-W2는 로컬 -X가 남향)
  part(f.id === 'FS-E2' ? 'window_lit' : 'window_arch', { x: 2.06, y: 1.05, z: .25, ry: Math.PI / 2 });
  part(f.id === 'FS-E2' ? 'window_arch' : 'window_lit', { x: -2.06, y: 1.05, z: .25, ry: -Math.PI / 2 });

  if (f.id === 'FS-W2') {
    // 계약 §12.4: 해골 간판은 대장간 거리 외벽 비충돌 1개(광장 금지)
    part('skull_sign', { x: .95, y: 2.38, z: 2.06, scale: .86 });
  }

  // 건물 입구 등불(따뜻한 호박빛, prio 4 — 근거리 점광원 풀 자동 선택)
  const lampPos = g.localToWorld(new THREE.Vector3(-.86, 2.18, 2.48));
  const gl = lightGlow(0xffb464, 1.05); gl.material.opacity = .26; gl.position.copy(lampPos); W.scene.add(gl);
  W.addPoint(0xf2a452, 8.2, 8.5, lampPos, 4);

  occluder(W, g);
  return g;
}

/** Round 2: 마을 전용 NearestFilter 32x32 픽셀 아트 재질 묶음(대장간 실내 M.* PBR 보존) */
function pxMats() {
  const std = (diffId, norId, { color = 0xffffff, rough = .92, metal = .02, nScale = .78, side = THREE.FrontSide, alphaTest = 0 } = {}) => {
    const map = environmentTexture(diffId) || null;
    const normalMap = norId ? (environmentTexture(norId) || null) : null;
    const m = new THREE.MeshStandardMaterial({ map, normalMap, color, roughness: rough, metalness: metal, side, alphaTest });
    if (normalMap) m.normalScale.set(nScale, nScale);
    return m;
  };
  return {
    stone: std('px_stone_wall_diff', 'px_stone_wall_nor', { color: 0xd0d5de, rough: .94, nScale: .74 }),
    stoneDark: std('px_stone_wall_diff', 'px_stone_wall_nor', { color: 0x9aa2b0, rough: .95, nScale: .78 }),
    stoneWarm: std('px_stone_wall_diff', 'px_stone_wall_nor', { color: 0xc8c2b8, rough: .94, nScale: .74 }),
    curb: std('px_curb_stone_diff', 'px_stone_wall_nor', { color: 0xc2c8d2, rough: .92, nScale: .72 }),
    wood: std('px_wood_oak_diff', 'px_wood_oak_nor', { color: 0xc6a888, rough: .91, metal: 0, nScale: .80 }),
    woodDark: std('px_wood_oak_diff', 'px_wood_oak_nor', { color: 0x7c5e46, rough: .93, metal: 0, nScale: .78 }),
    roof: std('px_roof_slate_diff', 'px_roof_slate_nor', { color: 0xbac6dc, rough: .89, metal: .04, nScale: .90 }),
    plaster: std('px_plaster_diff', 'px_plaster_nor', { color: 0xe6ded0, rough: .96, metal: 0, nScale: .65 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x3b404c, roughness: .76, metalness: .32 }),
    terracotta: std('px_terracotta_diff', null, { color: 0xffffff, rough: .92, metal: 0 }),
    clothBurgundy: std('px_cloth_fabric_diff', null, { color: 0x8c4248, rough: .96, metal: 0, side: THREE.DoubleSide }),
    clothCream: std('px_cloth_fabric_diff', null, { color: 0xe2d6be, rough: .96, metal: 0, side: THREE.DoubleSide }),
    clothBlue: std('px_cloth_fabric_diff', null, { color: 0x4c668c, rough: .96, metal: 0, side: THREE.DoubleSide }),
    clothGold: std('px_cloth_fabric_diff', null, { color: 0xc49c54, rough: .94, metal: 0, side: THREE.DoubleSide }),
    pennantBurgundy: std('px_pennant_flag', null, { color: 0x94464e, rough: .95, metal: 0, side: THREE.DoubleSide, alphaTest: .5 }),
    pennantCream: std('px_pennant_flag', null, { color: 0xe6dac4, rough: .95, metal: 0, side: THREE.DoubleSide, alphaTest: .5 }),
    pennantBlue: std('px_pennant_flag', null, { color: 0x526e96, rough: .95, metal: 0, side: THREE.DoubleSide, alphaTest: .5 }),
    pennantGold: std('px_pennant_flag', null, { color: 0xcba258, rough: .94, metal: 0, side: THREE.DoubleSide, alphaTest: .5 }),
    lanternCore: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.05, .52) }),
  };
}

/** Round 2: 좌·우 건물에 돌출 창틀·격자(mullion)·덧창·처마 버팀목·용마루·굴뚝 실루엣 보강 */
function enrichPlazaBuilding(W, g, f, P) {
  // 돌출 창틀 + 십자 격자 + 양옆 각도 덧창 + 꽃받침대
  const addWindowTrim = (x, y, z, w, h, ry = 0, { shutters = true, boxFlower = false } = {}) => {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    wg.rotation.y = ry;
    g.add(wg);
    // 상·하·좌·우 돌출 목재 창틀
    box(wg, w + .18, .09, .14, P.woodDark, 0, h / 2 + .04, .06, { tile: 1, cast: false });
    box(wg, w + .24, .11, .20, P.woodDark, 0, -h / 2 - .05, .09, { tile: 1, cast: false });
    for (const sx of [-1, 1]) {
      box(wg, .09, h + .08, .13, P.woodDark, sx * (w / 2 + .04), 0, .05, { tile: 1, cast: false });
    }
    // 3D 십자 격자(mullion)
    box(wg, .055, h, .09, P.woodDark, 0, 0, .05, { tile: 1, cast: false });
    box(wg, w, .055, .09, P.woodDark, 0, .04, .05, { tile: 1, cast: false });
    // 비스듬히 열린 양쪽 목재 덧창(shutter)
    if (shutters) {
      for (const sx of [-1, 1]) {
        const sh = new THREE.Group();
        sh.position.set(sx * (w / 2 + .08), 0, .08);
        sh.rotation.y = sx * -0.42;
        box(sh, w * .44, h + .02, .05, P.wood, sx * (w * .22), 0, 0, { tile: 1, cast: false });
        box(sh, w * .46, .06, .065, P.woodDark, sx * (w * .22), h * .30, .01, { tile: 1, cast: false });
        box(sh, w * .46, .06, .065, P.woodDark, sx * (w * .22), -h * .30, .01, { tile: 1, cast: false });
        wg.add(sh);
      }
    }
    if (boxFlower) {
      box(wg, w + .10, .18, .22, P.wood, 0, -h / 2 - .16, .14, { tile: 1, cast: false });
      const wp = wg.localToWorld(new THREE.Vector3(0, -h / 2 - .04, .16));
      W.flowerBeds.push([wp.x, wp.z, .65, .18, 6, wp.y]);
    }
  };

  // 처마 목재 버팀목(rafter brackets) + 지붕 용마루 보강 + 계단식 굴뚝 갓
  const hw = f.w / 2, hd = f.d / 2;
  if (f.model === 'moon_inn') {
    // 광장 우측 정면·남향 박공벽(로컬 +X가 남향 카메라 정면, +Z가 광장 서향!)
    addWindowTrim(hw + .02, 1.56, .02, .96, 1.06, Math.PI / 2, { shutters: true, boxFlower: true });
    addWindowTrim(hw + .02, 3.12, .02, .56, .62, Math.PI / 2, { shutters: false });
    // 남향 박공 대각 목재 버팀목(박공 삼각형 내부 정렬) + 처마 돌출 서까래
    for (const sz of [-1, 1]) {
      box(g, .12, 1.25, .12, P.woodDark, hw + .03, 3.48, sz * .72, { rx: sz * .72, tile: 1, cast: false });
      box(g, .18, .14, .42, P.woodDark, hw + .14, 2.52, sz * (hd - .12), { tile: 1, cast: false });
    }
    // 광장 서향(+Z) 2층 창문들에 돌출 창틀·격자·꽃받침대
    for (const wx of [-1.45, -.25, .95]) {
      addWindowTrim(wx, 2.38, hd + .02, .72, .86, 0, { shutters: false, boxFlower: wx === -.25 });
    }
    // 지붕 용마루 목재 보 + 양끝 장식 피니얼 + 굴뚝 캡 보강
    box(g, f.w + .65, .16, .20, P.woodDark, 0, 4.78, 0, { tile: 1.2, cast: false });
    for (const sx of [-1, 1]) {
      box(g, .14, .48, .14, P.woodDark, sx * (hw + .26), 4.94, 0, { tile: 1, cast: false });
    }
    // 측면 석조 굴뚝 테두리 + 연기
    box(g, .86, .16, .86, P.stoneDark, hw - .62, 4.78, -.92, { tile: 1, cast: false });
    const sm = g.localToWorld(new THREE.Vector3(hw - .62, 5.05, -.92));
    chimneySmoke(W, sm.x, sm.y, sm.z, { count: 14, size: 1.9 });
  } else if (f.id === 'alch' || f.id === 'chief') {
    // 광장 좌·우 전면 주택(alch: ry=+pi/2 → +Z 동향, -X 남향 / chief: ry=-pi/2 → +Z 서향, +X 남향)
    const southX = f.id === 'alch' ? -(hw + .02) : (hw + .02);
    const southRy = f.id === 'alch' ? -Math.PI / 2 : Math.PI / 2;
    addWindowTrim(.76, 1.48, hd + .02, .82, .94, 0, { shutters: true, boxFlower: true });
    addWindowTrim(southX, 1.56, -.05, .78, .90, southRy, { shutters: true, boxFlower: false });
    // 출입구 위 돌출 목재 처마 캐노피 + 버팀목
    const dx = f.doorX || -.56;
    box(g, 1.55, .10, .62, P.roof, dx, 2.48, hd + .26, { rx: .28, tile: 1 });
    for (const sx of [-.62, .62]) {
      box(g, .09, .42, .09, P.woodDark, dx + sx, 2.24, hd + .24, { rx: -.55, tile: 1, cast: false });
    }
    // 지붕 용마루 + 처마 서까래 끝단
    box(g, f.w + .55, .14, .18, P.woodDark, 0, 4.38, 0, { tile: 1, cast: false });
    for (let rx = -1.6; rx <= 1.6; rx += .8) {
      box(g, .09, .10, .36, P.woodDark, rx, 2.66, hd + .12, { tile: 1, cast: false });
    }
  } else if (f.model === 'smithy_exterior') {
    // 대장간 정면 처마 서까래·지붕 용마루·목재 까치발 보강
    box(g, f.w + .55, .16, .20, P.woodDark, 0, 4.62, 0, { tile: 1.2, cast: false });
    for (const sx of [-1.8, -.6, .6, 1.8]) {
      box(g, .11, .12, .42, P.woodDark, sx, 2.74, hd + .16, { tile: 1, cast: false });
    }
    addWindowTrim(hw + .02, 1.54, .10, .74, .88, Math.PI / 2, { shutters: true });
  }
}

/** Round 2: 전경 하단 돌 아치 — 블록형 교체, 불규칙 마모 석재 실루엣 + 2D 픽셀 담쟁이덩굴 + 자연스러운 전경 프레임 */
function buildWeatheredStoneArch(W, arch, P) {
  const g = new THREE.Group();
  g.name = 'weathered_stone_arch';
  g.position.set(arch.x, 0, arch.z);
  g.rotation.y = arch.ry || 0;
  W.scene.add(g);

  // 1) 좌·우 불규칙 마모 석조 기둥 (넓은 기단 → 층별 어긋난 석재 블록 → 돌출 주두, 굵은 석재 타일링)
  const pierBlocks = [
    [0, .24, 0, 1.26, .48, 1.24, 0],
    [.03, .66, -.02, 1.12, .40, 1.10, .02],
    [-.03, 1.06, .02, 1.04, .42, 1.02, -.02],
    [.02, 1.48, -.01, .98, .44, .98, .01],
    [-.02, 1.88, .01, .94, .38, .94, -.015],
    [0, 2.16, 0, 1.16, .28, 1.14, 0],
  ];
  for (const side of [-1, 1]) {
    const px = side * 2.66;
    pierBlocks.forEach(([ox, y, oz, w, h, d, ry], idx) => {
      const mat = (idx + (side > 0 ? 1 : 0)) % 3 === 0 ? P.stoneDark : (idx % 2 === 0 ? P.stone : P.stoneWarm);
      box(g, w, h, d, mat, px + ox * side, y, oz, { ry: ry * side, tile: 1.85 });
    });
    // 기둥 하단 깨진 모서리 받침돌
    box(g, .42, .22, .38, P.stoneDark, px - side * .64, .11, .42, { ry: side * .25, tile: 1.6 });
    box(g, .34, .18, .34, P.stoneWarm, px + side * .52, .09, -.46, { ry: side * -.32, tile: 1.6 });
    groundAO(W, arch.x + px, arch.z, 1.85, 1.85, 0, .018, .28, true);
  }

  // 2) 13개의 불규칙 쐐기돌(voussoir) 아치 + 돌출 쐐기석(keystone) — 주인공 발 아래로 자연스럽게 떨어지는 전경 높이(peak 3.72m)
  const nStones = 13;
  const rx = 2.66, ry = 1.46, baseY = 2.18;
  for (let i = 0; i < nStones; i++) {
    const t = (i + .5) / nStones;
    const ang = Math.PI * (1 - t); // π(좌) → 0(우)
    const isKey = i === 6;
    const cx = Math.cos(ang) * rx;
    const cy = baseY + Math.sin(ang) * ry + (isKey ? .08 : ((i % 3) - 1) * .022);
    const tangent = Math.atan2(-Math.cos(ang) * ry, Math.sin(ang) * rx);
    const sw = isKey ? .64 : (.58 + (i % 2) * .06);
    const sh = isKey ? .70 : (.50 + ((i * 5) % 3) * .05);
    const sd = isKey ? 1.10 : (.92 + (i % 3) * .06);
    const mat = isKey ? P.stoneWarm : (i % 3 === 0 ? P.stoneDark : P.stone);
    box(g, sw, sh, sd, mat, cx, cy, ((i % 3) - 1) * .025, { rz: tangent, tile: 1.85 });
  }
  // 아치 어깨 위 마모된 석조 난간턱(좌우 약간 비대칭)
  box(g, .82, .22, .88, P.stoneDark, -2.55, 2.74, 0, { rz: .18, tile: 1.8 });
  box(g, .70, .18, .84, P.stone, 2.58, 2.68, 0, { rz: -.16, tile: 1.8 });

  // 3) 아치 기둥 철제 걸이 등불 (좌우 높이 살짝 비대칭 + 절제된 등심)
  for (const [side, ly] of [[-1, 1.82], [1, 1.94]]) {
    const lx = side * 2.04, lz = .60;
    box(g, .08, .08, .36, P.iron, side * 2.22, ly + .20, .46, { cast: false });
    box(g, .24, .32, .24, P.iron, lx, ly, lz, { cast: false });
    box(g, .16, .20, .16, P.lanternCore, lx, ly, lz, { cast: false });
    const wp = g.localToWorld(new THREE.Vector3(lx, ly, lz + .14));
    const gl = lightGlow(0xffb464, .62); gl.material.opacity = .18; gl.position.copy(wp); W.scene.add(gl);
    W.addPoint(0xf09a4a, 6.2, 6.2, wp, 3);
  }

  // 4) 아치 상단·어깨에 드리운 2D 픽셀 담쟁이덩굴/이끼 빌보드 (px_ivy_vine)
  const ivyTex = environmentTexture('px_ivy_vine');
  if (ivyTex) {
    const ivyMat = new THREE.MeshStandardMaterial({
      map: ivyTex, alphaTest: .45, side: THREE.DoubleSide, roughness: .95, metalness: 0,
    });
    const vines = [
      [-2.18, 2.84, .56, .92, .95, .08],
      [-1.35, 3.48, .54, .84, .88, -.06],
      [-.48, 3.70, .58, .72, .72, .04],
      [1.48, 3.40, .54, .98, .92, -.12],
      [2.32, 2.72, .56, .82, .85, .14],
      [-2.20, 2.78, -.54, .85, .88, -.08],
      [1.75, 3.28, -.54, .88, .85, .10],
    ];
    for (const [vx, vy, vz, vw, vh, vry] of vines) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(vw, vh), ivyMat);
      m.position.set(vx, vy - vh * .42, vz);
      m.rotation.y = vry;
      m.castShadow = false;
      m.receiveShadow = true;
      g.add(m);
    }
  }
  occluder(W, g);
  return g;
}

/** Round 2: 중앙 분수대 2단 석조 디테일 + 픽셀 물보라 스프라이트 + 이끼 장식 (충돌 r=2.45m, 중심 (0,1) 불변) */
function enrichPlazaFountain(W, P) {
  const g = new THREE.Group();
  g.name = 'plaza_fountain_detail';
  g.position.set(0, 0, 1);
  W.scene.add(g);

  // 1) 하단 2단 계단식 석조 기단(16분할 마모 픽셀 석재 블록, r=2.50m)
  const segs = 16;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const mat = i % 3 === 0 ? P.stoneDark : (i % 2 === 0 ? P.curb : P.stone);
    box(g, .32, .22 + (i % 2) * .03, 1.02, mat, Math.cos(a) * 2.48, .11, Math.sin(a) * 2.48, { ry: -a, tile: 1.4 });
  }
  // 2) 분수 외벽 8방향 조각 석조 버팀기둥(buttress) + 상단 2단 갓돌(coping)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const rx = Math.cos(a) * 2.38, rz = Math.sin(a) * 2.38;
    box(g, .36, .66, .34, P.stoneDark, rx, .33, rz, { ry: -a, tile: 1.4 });
    box(g, .42, .12, .40, P.stoneWarm, Math.cos(a) * 2.36, .69, Math.sin(a) * 2.36, { ry: -a, tile: 1.4 });
  }
  // 3) 중앙 기둥 2단 팔각 석조 칼라(수면 아래 자연스럽게 감싸는 형태)
  g.add(mesh(new THREE.CylinderGeometry(.46, .56, .26, 8), P.stone, 0, .44, 0, { cast: false }));

  // 4) 2D 픽셀 물보라 스프라이트 (상단 분출 + 하단 수면 낙수 지점 4곳)
  const splashTex = environmentTexture('px_water_splash');
  if (splashTex) {
    const spMat = new THREE.MeshBasicMaterial({
      map: splashTex, color: 0xd8f0ff, transparent: true, alphaTest: .12, depthWrite: false, side: THREE.DoubleSide, opacity: .94,
    });
    const addSplash = (sx, sy, sz, w, h) => {
      const a = new THREE.Mesh(new THREE.PlaneGeometry(w, h), spMat);
      a.position.set(sx, sy, sz); a.renderOrder = 6;
      const b = a.clone(); b.rotation.y = Math.PI / 2;
      g.add(a, b);
    };
    addSplash(0, 2.70, 0, .86, .78);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + .4;
      addSplash(Math.cos(a) * .72, .74, Math.sin(a) * .72, .62, .54);
    }
  }
  // 5) 분수대 기단 측면 픽셀 이끼/담쟁이 포인트 3곳
  const ivyTex = environmentTexture('px_ivy_vine');
  if (ivyTex) {
    const im = new THREE.MeshStandardMaterial({ map: ivyTex, alphaTest: .45, side: THREE.DoubleSide, roughness: .95 });
    for (const a of [0.85, 2.35, 4.95]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(.58, .54), im);
      m.position.set(Math.cos(a) * 2.54, .42, Math.sin(a) * 2.54);
      m.rotation.y = -a + Math.PI / 2;
      m.castShadow = false;
      g.add(m);
    }
  }
}

/** Round 2: 구역별 생활 소품 밀도 추가 (좌측 대장간·작업대 성격 / 우측 노점·게시판·화분·빨랫줄 성격, NPC 순찰 비침범) */
function buildPlazaLivingProps(W, P) {
  const potBloom = (x, z, s = 1) => {
    const y = W.map.heightAt(x, z);
    const pg = new THREE.Group(); pg.position.set(x, y, z); pg.scale.setScalar(s); W.scene.add(pg);
    pg.add(mesh(new THREE.CylinderGeometry(.22, .16, .28, 7), P.terracotta, 0, .14, 0));
    pg.add(mesh(new THREE.CylinderGeometry(.24, .23, .06, 7), P.terracotta, 0, .28, 0));
    W.flowerBeds.push([x, z, .22 * s, .22 * s, 4, y + .26 * s]);
  };
  const firewoodStack = (x, z, ry = 0) => {
    const y = W.map.heightAt(x, z);
    const fg = new THREE.Group(); fg.position.set(x, y, z); fg.rotation.y = ry; W.scene.add(fg);
    const logG = new THREE.CylinderGeometry(.085, .09, .78, 6); logG.rotateZ(Math.PI / 2);
    const rows = [[4, .09], [3, .22], [2, .35]];
    for (const [cnt, ly] of rows) {
      for (let i = 0; i < cnt; i++) {
        const lz = (i - (cnt - 1) / 2) * .17;
        fg.add(mesh(logG, i % 2 ? P.wood : P.woodDark, (i % 2 - .5) * .04, ly, lz));
      }
    }
    groundAO(W, x, z, 1.1, .95, ry, y + .015, .22);
  };
  const smallBox = (x, z, s = .46, ry = 0) => {
    const y = W.map.heightAt(x, z);
    box(W.scene, s, s * .82, s, P.wood, x, y + s * .41, z, { ry, tile: .8 });
    box(W.scene, s + .04, .06, s + .04, P.woodDark, x, y + s * .80, z, { ry, tile: .8, cast: false });
  };

  // ==================== 좌측 구역 (대장간·공방 작업 성격) ====================
  // 1) 야외 모루 + 참나무 통나무 받침 (대장간 앞 (-6.95, -0.35), 순찰 비침범)
  const stump = new THREE.Group(); stump.position.set(-6.95, 0, -.35); stump.rotation.y = .32; W.scene.add(stump);
  stump.add(mesh(new THREE.CylinderGeometry(.28, .33, .54, 8), P.woodDark, 0, .27, 0));
  anvil(stump, 0, .54, 0, .62);
  groundAO(W, -6.95, -.35, .95, .95, 0, .015, .24, true);

  // 2) 대장간 벽면 무기 거치대(Codex 키트 weapon_rack) + 장작 더미 2곳
  if (hasVillageV2Model('weapon_rack')) {
    placeVillageV2(W.scene, 'weapon_rack', { x: -7.15, y: 0, z: -2.65, scale: .88, ry: .12 });
  }
  firewoodStack(-11.35, -2.35, .18);
  firewoodStack(-10.55, 4.35, 1.42);

  // 3) 좌측 목조 작업대 (연금술 공방 앞 (-10.75, 5.45), 도구·철괴·소형 등불)
  const benchW = new THREE.Group(); benchW.position.set(-10.75, 0, 5.45); benchW.rotation.y = Math.PI / 2 + .06; W.scene.add(benchW);
  box(benchW, 1.55, .10, .68, P.wood, 0, .78, 0, { tile: 1.2 });
  for (const sx of [-.66, .66]) for (const sz of [-.26, .26]) {
    box(benchW, .10, .76, .10, P.woodDark, sx, .38, sz, { tile: 1 });
  }
  box(benchW, 1.42, .06, .56, P.woodDark, 0, .24, 0, { tile: 1 });
  box(benchW, .28, .12, .16, P.iron, -.38, .89, .05, { ry: .22 });
  box(benchW, .24, .10, .14, P.iron, -.12, .88, -.08, { ry: -.35 });
  box(benchW, .16, .22, .16, P.iron, .48, .94, .06);
  box(benchW, .10, .12, .10, P.lanternCore, .48, .94, .06, { cast: false });
  groundAO(W, -10.75, 5.45, 1.15, 1.85, .06, .016, .24);

  // 4) 좌측 나무 통·화물 상자 클러스터 + 걸이 간판
  villageModel(W, 'barrel', { x: -9.55, z: 2.65, scale: .88, ry: .4 });
  villageModel(W, 'crate', { x: -10.25, z: 7.75, scale: .82, ry: .24 });
  smallBox(-9.55, 7.95, .44, -.35);
  smallBox(-6.65, 10.15, .42, .22);
  // 좌측 대장간 걸이 간판
  const lSign = new THREE.Group(); lSign.position.set(-8.65, 0, 3.15); lSign.rotation.y = .45; W.scene.add(lSign);
  box(lSign, .12, 2.35, .12, P.woodDark, 0, 1.18, 0, { tile: 1 });
  box(lSign, .85, .08, .08, P.iron, .38, 2.18, 0, { cast: false });
  box(lSign, .64, .44, .06, P.wood, .46, 1.84, 0, { tile: .9 });

  // ==================== 우측 구역 (주거·시장·광장 생활 성격) ====================
  // 5) 우측 줄무늬 천막 노점 (7.85, 6.35 — guardA X=6.5 바깥, 촌장의 집/여관 사이 생활 거점)
  const stall = new THREE.Group(); stall.position.set(7.85, 0, 6.35); stall.rotation.y = -.24; W.scene.add(stall);
  for (const sx of [-1.05, 1.05]) for (const sz of [-.62, .62]) {
    box(stall, .10, 2.25, .10, P.woodDark, sx, 1.12, sz, { tile: 1 });
  }
  // 카운터 + 천막 지붕 (픽셀 직조 천 6단)
  box(stall, 2.20, .78, .66, P.wood, 0, .39, .32, { tile: 1.1 });
  box(stall, 2.32, .08, .78, P.woodDark, 0, .81, .32, { tile: 1.1 });
  for (let i = 0; i < 6; i++) {
    const sx = -1.02 + i * .408;
    const cm = i % 2 === 0 ? P.clothBurgundy : P.clothCream;
    box(stall, .40, .06, 1.62, cm, sx, 2.26, .06, { rx: .22, cast: true, tile: .8 });
    box(stall, .40, .24, .04, cm, sx, 2.04, .82, { cast: false, tile: .8 });
  }
  // 노점 진열 상자·과일·등불
  box(stall, .44, .28, .38, P.woodDark, -.58, .98, .28, { ry: .12, tile: .8 });
  box(stall, .40, .24, .36, P.wood, .02, .96, .30, { ry: -.08, tile: .8 });
  box(stall, .36, .26, .34, P.terracotta, .62, .97, .26, { ry: .18, tile: .7 });
  box(stall, .14, .20, .14, P.lanternCore, -.96, 1.88, .64, { cast: false });
  const stL = stall.localToWorld(new THREE.Vector3(-.96, 1.88, .64));
  const stG = lightGlow(0xffb464, .65); stG.material.opacity = .18; stG.position.copy(stL); W.scene.add(stG);
  W.addPoint(0xf09c48, 7.0, 6.8, stL, 3);
  groundAO(W, 7.85, 6.35, 2.65, 1.95, -.24, .016, .24);

  // 6) 광장 동남측 마을 게시판 (Codex noticeboard, (4.75, 7.65), 정면 종이 공고문이 카메라·광장을 향하도록 회전!)
  if (hasVillageV2Model('noticeboard')) {
    placeVillageV2(W.scene, 'noticeboard', { x: 4.75, y: 0, z: 7.65, scale: .92, ry: .28 });
    groundAO(W, 4.75, 7.65, 1.35, .75, .28, .016, .22);
  }

  // 7) 우측 손수레 (동측 여관·상점 골목 (7.95, -0.35), 나무 상자·포대 적재)
  const hcart = new THREE.Group(); hcart.position.set(7.95, 0, -.35); hcart.rotation.y = -.58; W.scene.add(hcart);
  box(hcart, 1.45, .42, .88, P.wood, 0, .54, 0, { tile: 1.1 });
  for (const sz of [-.48, .48]) {
    hcart.add(mesh(new THREE.CylinderGeometry(.32, .32, .07, 10), P.woodDark, -.15, .32, sz, { rx: Math.PI / 2 }));
    box(hcart, .88, .06, .06, P.woodDark, 1.05, .44, sz * .65);
  }
  box(hcart, .48, .44, .48, P.woodDark, -.26, .95, .04, { ry: .14, tile: .8 });
  box(hcart, .42, .34, .44, P.clothCream, .26, .90, -.06, { ry: -.22, tile: .7 });
  groundAO(W, 7.95, -.35, 1.9, 1.25, -.58, .016, .24);

  // 8) 화분 클러스터 + 우물 옆 물양동이 + 모닥불 옆 통나무 의자 + 구석 소형 상자
  for (const [px, pz, ps] of [
    [7.75, 4.45, 1.05], [7.95, 4.88, .82], [7.72, 9.65, 1.0], [7.45, 9.25, .78],
    [-3.45, 9.65, .95], [4.95, -3.75, .90], [2.45, 5.65, .85],
  ]) potBloom(px, pz, ps);
  // 우물 옆 나무 양동이 + 장작
  const bucket = new THREE.Group(); bucket.position.set(7.85, 0, 8.85); W.scene.add(bucket);
  bucket.add(mesh(new THREE.CylinderGeometry(.19, .15, .32, 8), P.wood, 0, .16, 0));
  bucket.add(mesh(new THREE.TorusGeometry(.19, .018, 4, 12), P.iron, 0, .24, 0, { rx: Math.PI / 2 }));
  // 모닥불 (4.95, 3.45) 옆 통나무 간이 의자
  const logSeat = new THREE.CylinderGeometry(.19, .20, 1.25, 7); logSeat.rotateZ(Math.PI / 2);
  W.scene.add(mesh(logSeat, P.woodDark, 5.65, .18, 4.02, { ry: -.65 }));
  smallBox(6.85, 2.75, .42, .35);
  smallBox(5.85, 10.65, .44, -.28);

  // 9) 우측 상공 픽셀 제비꼬리 깃발 가랜드 (Y=3.05~3.50m 공중, 단색 사각형 제거 + 바람 흔들림)
  const addGarland = (p0, p1, count, mats) => {
    const a = new THREE.Vector3(...p0), b = new THREE.Vector3(...p1);
    const len = a.distanceTo(b);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(.016, .016, len, 5), P.woodDark);
    rope.position.copy(a).add(b).multiplyScalar(.5);
    rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    rope.castShadow = false;
    W.scene.add(rope);
    const dir = b.clone().sub(a).normalize();
    const ry = Math.atan2(dir.x, dir.z) + Math.PI / 2;
    for (let i = 1; i <= count; i++) {
      const t = i / (count + 1);
      const sag = Math.sin(t * Math.PI) * .28;
      const p = a.clone().lerp(b, t);
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(.36, .48, 3, 2), mats[i % mats.length]);
      fl.position.set(p.x, p.y - sag - .24, p.z);
      fl.rotation.y = ry;
      fl.castShadow = false;
      W.scene.add(fl);
      W.flags.push(fl);
    }
  };
  addGarland([7.85, 3.35, 4.25], [3.85, 2.95, 4.85], 6, [P.pennantBurgundy, P.pennantCream, P.pennantBlue, P.pennantGold]);
  addGarland([7.65, 3.45, -1.65], [3.90, 2.95, -2.25], 5, [P.pennantCream, P.pennantBlue, P.pennantBurgundy]);
}

/** Round 1 승인 광장 모닥불(1안) · 공방 거리 횃불/화로(6) · 비충돌 소품(말·게시판) 배치 */
function buildVillageV2Props(W) {
  // 1) 광장 모닥불 1안 (4.95, 3.45), 배율 0.65(실측 r=0.418m ≤ 0.42m), 비충돌 (ASSET_CONTRACT §12.7)
  if (hasVillageV2Model('campfire_logs')) {
    const cf = PLAZA_CAMPFIRE;
    const cy = W.map.heightAt(cf.x, cf.z);
    placeVillageV2(W.scene, 'campfire_logs', { x: cf.x, y: cy, z: cf.z, scale: cf.scale });
    groundAO(W, cf.x, cf.z, 1.05, 1.05, 0, cy + .015, .24, true);
    fire(W, cf.x, cy + .14, cf.z, .44, {
      c1: '#ffe29c', c2: '#eb7428', glow: 0xff9440, light: 0xf08a38, power: 11.5, dist: 8.2, prio: 2, embers: 16,
    });
  }

  // 2) 공방 거리 승인 소품 6곳 (횃불 4 + 화로 2 — 충돌은 maps.js 등록 완료)
  for (const p of FORGE_STREET_PROPS) {
    const py = W.map.heightAt(p.x, p.z);
    const isBrazier = p.model === 'brazier';
    if (hasVillageV2Model(p.model)) {
      placeVillageV2(W.scene, p.model, { x: p.x, y: py, z: p.z, scale: 1 });
    }
    groundAO(W, p.x, p.z, isBrazier ? 1.55 : .85, isBrazier ? 1.55 : .85, 0, py + .018, .25, true);
    fire(W, p.x, py + (isBrazier ? .96 : 2.34), p.z, isBrazier ? .52 : .30, {
      c1: '#ffdc8c',
      c2: isBrazier ? '#ea6c22' : '#ee822c',
      glow: isBrazier ? 0xf58a36 : 0xf5a24e,
      light: isBrazier ? 0xf08a38 : 0xf09644,
      power: isBrazier ? 16.5 : 11.0,
      dist: isBrazier ? 12.2 : 9.2,
      prio: isBrazier ? 1 : 2,
      embers: isBrazier ? 16 : 8,
    });
  }

  // 3) 승인 비충돌 소품(§12.4): 말(기존 대장간 동측 외곽), 신규 게시판(길드 구역)
  if (hasVillageV2Model('horse')) {
    const hy = W.map.heightAt(-5.65, -6.25);
    placeVillageV2(W.scene, 'horse', { x: -5.65, y: hy, z: -6.25, scale: .88, ry: .38 });
    groundAO(W, -5.65, -6.25, 1.4, 2.2, .38, hy + .018, .22, true);
  }
  if (hasVillageV2Model('noticeboard')) {
    placeVillageV2(W.scene, 'noticeboard', { x: -4.85, y: 1.20, z: -10.75, scale: .92, ry: .16 });
  }
}

function villageFacade(W, f, P) {
  if (f.kit) return buildForgeStreetFacade(W, f);
  const g = villageModel(W, f.model, { x: f.x, y: f.y || 0, z: f.z, scale: f.scale, ry: f.ry, align: false });
  groundAO(W, f.x, f.z, f.w * f.scale + 1.0, f.d * f.scale + 1.0, f.ry, (f.y || 0) + .022, .26);
  if (P) enrichPlazaBuilding(W, g, f, P);
  if (f.id) W.anchors[TOWN.BLD[f.id].npc] = g;
  const name = TOWN.BLD[f.id]?.name || (f.model === 'moon_inn' && '달빛 여관');
  const x = f.doorX || 0, z = f.d / 2;
  if (name) {
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.1, .31),
      new THREE.MeshStandardMaterial({ map: forceNearestTexture(TX.signTex(name)), roughness: .90 }));
    sign.position.set(x, 2.20, z + .19);
    g.add(sign);
  }
  const lamp = g.localToWorld(new THREE.Vector3(x, 2.16, z + .6));
  const isSmithy = f.model === 'smithy_exterior';
  W.addPoint(isSmithy ? 0xf08a38 : 0xf2ae57, isSmithy ? 6.8 : 5.4, isSmithy ? 6.4 : 5.8, lamp, 4);
  if (isSmithy) {
    // 대장간 야외 화덕: 절제된 주황 포인트광(바닥 주황 번짐 방지)
    const forgePos = g.localToWorld(new THREE.Vector3(.84, 1.05, 2.75));
    const forgeLight = W.addPoint(0xf08a38, 18, 11.5, forgePos, 1);
    const forgeGlow = lightGlow(0xffbd6b, 1.55);
    forgeGlow.position.copy(g.localToWorld(new THREE.Vector3(.84, .65, 2.42)));
    forgeGlow.material.opacity = .24;
    W.scene.add(forgeGlow);
    W.fires.push({ g: forgeGlow, light: forgeLight, base: 18, seed: 3.1, glow: forgeGlow });
    const sparkOrigin = g.localToWorld(new THREE.Vector3(.84, .52, 2.34));
    const sparks = ambientPoints({ count: 16, mode: 'ember', box: [.55, 1.8, .35], size: .62, colors: ['#ffbd6b', '#f08a38', '#ff6b22'], tex: TX.softDot(), origin: sparkOrigin });
    W.scene.add(sparks); W.particles.push(sparks);
    const chimPos = g.localToWorld(new THREE.Vector3(1.19, 5.62, -.36));
    chimneySmoke(W, chimPos.x, chimPos.y, chimPos.z, { count: 22, size: 2.5 });
  }
  occluder(W, g);
}

function villageGardens(W, P) {
  const bedTop = environmentTexture('village_grass_diff')
    ? new THREE.MeshStandardMaterial({ map: environmentTexture('village_grass_diff'), roughness: .96, color: 0xc2c8c8 })
    : M.grass;
  const stMat = P?.stone || M.stone;
  for (const { x, z, w, d, h, ry, hedge } of TOWN_GARDENS) {
    box(W.scene, w, h, d, stMat, x, h / 2, z, { ry, tile: 1.0 });
    box(W.scene, w + .08, .06, d + .08, P?.curb || stMat, x, h + .01, z, { ry, tile: 1.0 });
    box(W.scene, w - .13, .075, d - .13, bedTop, x, h + .02, z, { ry, tile: 1.5 });
    villageModel(W, hedge ? 'hedgerow' : 'flowerbed', { x, y: h + .04, z, w: hedge ? undefined : w * .92, d: hedge ? undefined : d * .90, ry, cast: false, reflect: false });
    groundAO(W, x, z, w + .42, d + .38, ry, .02, .24);
  }
  for (const [x, z, w, d, ry] of VILLAGE_GARDEN_BEDS) {
    const y = W.map.heightAt(x, z);
    box(W.scene, w, .21, d, stMat, x, y + .075, z, { ry, tile: 1.0 });
    villageModel(W, 'flowerbed', { x, y: y + .155, z, w: w * .96, d: d * .94, ry, cast: false, reflect: false });
  }
  for (const [x, z] of TOWN_FENCES) villageModel(W, 'timber_fence', { x, y: 1.22, z });
  for (const arch of TOWN_ARCHES) {
    if (arch.x === 0 && P) {
      // 전경 하단 남문 아치: 불규칙 마모 석재 + 담쟁이덩굴 픽셀 빌보드 아치로 교체
      buildWeatheredStoneArch(W, arch, P);
    } else {
      occluder(W, villageModel(W, 'stone_arch', { x: arch.x, z: arch.z, ry: arch.ry, w: 6.28, d: 1.18, h: 4.65 }));
    }
  }
  villageModel(W, 'hanging_sign', { x: TOWN_INN_SIGN.x, z: TOWN_INN_SIGN.z, ry: TOWN_INN_SIGN.ry, align: false });
}

export function buildTown() {
  const detailed = hasVillageKit();
  mats(); const W = newWorld(detailed ? TOWN : TOWN_LEGACY);
  const P = detailed ? pxMats() : null;
  if (detailed) {
    // Round 2: 마을 GLB 공유 재질 전체를 32x32 NearestFilter 픽셀 아트 텍스처로 통일
    applyVillagePixelMaterials();
    // Round 2 조명·블룸: 선명한 차가운 달빛 방향광 + 그림자 대비 강화 + 블룸 축소(창문/등심만 은은하게)
    sky(W, { bg: 0x182536, fog: 0x26374b, density: .0096 });
    buildVillageBackdrop(W);
    W.scene.add(new THREE.HemisphereLight(0x7d98c2, 0x222638, .82));
    W.scene.add(new THREE.AmbientLight(0x23283c, .28));
    moonLight(W, 0xb8ccf0, 2.75, [-11, 19, -9]);
    W.look = {
      exposure: 1.26,
      sat: 1.02,
      vibrance: .0,
      lift: [.004, .005, .009],
      shadowTint: [.94, .96, 1.08],
      highlightTint: [1.04, 1.00, .94],
      vig: .30,
      bloomStrength: .24,
      bloomThreshold: .90,
      bloomRadius: .34,
      protectCenterFg: true,
      tiltShift: true,
    };
    // ASSET_CONTRACT §7 & §12.2: 창문은 픽셀 격자(emissiveMap) 유지하며 절제된 발광
    for (const m of villageMaterials('MAT_amber_glass')) {
      m.emissive.setHex(0xffd088);
      m.emissiveIntensity = 1.25;
    }
    W.emberMats = villageMaterials('MAT_embers');
    for (const m of W.emberMats) {
      m.emissive.setHex(0xf08a38);
      m.emissiveIntensity = 2.6;
    }
  } else {
    sky(W, {});
    W.scene.add(new THREE.HemisphereLight(0x5c6a86, 0x2c2218, .85));
    W.scene.add(new THREE.AmbientLight(0x2c2e36, .35));
    moonLight(W, 0xa4bcff, 2.5);
  }
  // 지면
  if (detailed) villageStreets(W, buildVillageLandscape(W, M));
  else {
    W.scene.add(groundPlane(80, 70, M.grass, 0, 0, -.02, 3));
    W.scene.add(groundPlane(36, 23, M.cobble, 0, 1.6, 0, 5.5));
  }
  // 테라스 (높이 1.2) + 옹벽 + 계단
  const tH = 1.2;
  box(W.scene, 37, tH, 6.2, P?.stone || M.stone, 0, tH / 2, -12.6, { tile: 1.2 });
  if (!detailed) W.scene.add(groundPlane(37, 6.2, M.cobble, 0, -12.6, tH + .005, 5.5));
  if (detailed) {
    for (const side of [-1, 1]) {
      box(W.scene, 16.31, .19, .49, P.stoneDark, side * 10.445, tH + .095, -9.58, { tile: 1.1 });
    }
    villageModel(W, 'timber_steps', { z: -8.52, w: 4.73, h: 2.11, d: 2.17 });
    villageGardens(W, P);
  } else {
    box(W.scene, 37.2, .22, .5, M.stoneDark, 0, tH + .11, -9.62, { tile: 1.5 });
    if (!placeModel(W.scene, 'terrace_stairs', { x: 0, z: -8.5, w: 4.4, h: 1.2, d: 2 })) for (let i = 0; i < 6; i++) { const sh = tH * (6 - i) / 6, z = -9.5 + i * (2 / 6) + 1 / 6; box(W.scene, 4.4, sh, 2 / 6 + .01, M.stoneDark, 0, sh / 2, z, { tile: 1 }); }
    for (const sx of [-1, 1]) { box(W.scene, .4, tH + .5, 2.2, M.stone, sx * 2.4, (tH + .5) / 2, -8.5); box(W.scene, .55, .2, .55, M.stoneDark, sx * 2.4, tH + .6, -7.6); }
  }
  if (!detailed) {
    box(W.scene, 44, 6, 3, M.stoneDark, 0, 3, -17.2, { tile: 3 });
    for (let i = 0; i < 16; i++) tree(W, -21 + i * 2.8 + Math.random(), -17.6 - Math.random() * 2, 1.3 + Math.random() * .5, 6);
    outskirts(W, [-21, -16, 21, 16], 30);
  } else {
    outskirts(W, [-42, -36, 20, 17], 18);
  }
  // 건물
  if (detailed) {
    W.anchors.guild = occluder(W, house(W, TOWN.BLD.guild));
    for (const f of TOWN_FACADES) villageFacade(W, f, P);
    buildVillageV2Props(W);
    buildPlazaLivingProps(W, P);
  } else {
    for (const b of Object.values(TOWN.BLD)) W.anchors[b.npc] = occluder(W, house(W, b));
  }
  // 분수대 (위치 (0,1)·충돌 r=2.45m 유지 + Round 2 2단 석조 디테일·픽셀 물보라 보강)
  const basin = placeModel(W.scene, 'fountain_moon', { z: 1, w: 4.9, d: 4.9 });
  if (!basin) fountain(W, 0, 1);
  else {
    const anchor = basin.getObjectByName('water_level');
    W.anchors.water = anchor?.getWorldPosition(new THREE.Vector3()) || new THREE.Vector3(0, .5, 1);
    groundAO(W, 0, 1, 5.25, 5.25, 0, .014, .24, true);
    const top = new THREE.Box3().setFromObject(basin).max.y;
    fountainFlow(W, W.anchors.water.x, W.anchors.water.z, top + .045);
    if (detailed) enrichPlazaFountain(W, P);
  }
  // 가로등 (Round 2: 좌우 비대칭 배치 + 바닥 주황 번짐 억제를 위한 절제된 포인트광·글로우)
  (detailed ? [...TOWN_REBUILT_LAMPS, ...VILLAGE_LANTERNS] : TOWN_LAMPS).forEach(([x, z]) => {
    const y = W.map.heightAt(x, z);
    if (!detailed) return lampPost(W, x, z, y);
    villageModel(W, 'streetlamp', { x, y, z, scale: .90, reflect: false });
    const inGarden = x <= -16.8 && z > -2;
    const glow = lightGlow(0xffb464, inGarden ? .96 : .72);
    glow.material.opacity = inGarden ? .24 : .16;
    glow.position.set(x, y + 2.53, z); W.scene.add(glow);
    W.addPoint(inGarden ? 0xf2a052 : 0xf09a4a, inGarden ? 14.5 : 9.5, inGarden ? 12.5 : 7.8, glow.position, 2);
  });
  // 나무
  (detailed ? [...TOWN_TREES, ...VILLAGE_GROVES] : TOWN_TREES).forEach(([x, z, s], i) => {
    const y = W.map.heightAt(x, z);
    if (!detailed) return occluder(W, tree(W, x, z, s, y, 1, ['a', 'b', 'c'][i % 3]));
    occluder(W, villageTree(W, x, z, s));
    groundAO(W, x, z, 2.2 * s, 2.2 * s, 0, y + .019, .24, true);
  });
  // Round 3: real world-space foreground canopy behind the south wall.
  // No new gameplay colliders; use the existing local occlusion system.
  if (detailed) {
    for (const { x, z, scale } of VILLAGE_FOREGROUND_TREES) {
      const g = villageTree(W, x, z, scale);
      if (!g) continue;
      g.name = 'v3_foreground_tree';
      occluder(W, g);
      groundAO(W, x, z, 2.2 * scale, 2.2 * scale, 0, W.map.heightAt(x, z) + .019, .24, true);
    }
  }
  // 소품
  for (const p of detailed ? TOWN_REBUILT_PROPS : TOWN_PROPS) {
    if (detailed && (p.k === 'barrel' || p.k === 'crate')) {
      villageModel(W, p.k, { x: p.x, z: p.z, w: p.w || p.r * 2, d: p.d || p.r * 2 });
      continue;
    }
    const model = p.k === 'sign' ? 'signpost' : p.k;
    const dims = { barrel: { w: .68, d: .68 }, crate: { w: p.w, d: p.w }, bench: { w: 1.8, d: .52 }, cart: { w: 2.8, d: 1.3 }, well: { w: 1.9, d: 1.8 }, signpost: {} }[model];
    if (dims) {
      const placed = placeModel(W.scene, 'props_town', { node: model, ...dims, x: p.x, z: p.z, ry: p.ry || 0 });
      if (placed && p.k !== 'sign') continue;
      if (placed) {
        const sign = mesh(new THREE.PlaneGeometry(1.05, .36), new THREE.MeshStandardMaterial({ map: forceNearestTexture(TX.signTex(p.text)) }), p.x, 1.56, p.z + .23, { cast: false });
        W.scene.add(sign); continue;
      }
    }
    if (p.k === 'barrel') barrel(W.scene, p.x, p.z);
    else if (p.k === 'crate') crate(W.scene, p.x, p.z, p.w * (p.s || 1), 0, .3);
    else if (p.k === 'bench') { const g = new THREE.Group(); g.position.set(p.x, 0, p.z); g.rotation.y = p.ry || 0; g.add(mesh(boxGeo(1.8, .08, .5, 1), P?.wood || M.wood, 0, .45, 0)); g.add(mesh(boxGeo(1.8, .4, .06, 1), P?.wood || M.wood, 0, .75, -.24)); for (const sx of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(.08, .45, .45), P?.iron || M.iron, sx * .78, .22, 0)); W.scene.add(g); }
    else if (p.k === 'cart') { const g = new THREE.Group(); g.position.set(p.x, 0, p.z); g.rotation.y = .4; g.add(mesh(boxGeo(2, .5, 1.1, 1), P?.wood || M.wood, 0, .75, 0)); for (const sx of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(.42, .42, .08, 12), P?.woodDark || M.woodDark, sx * .5, .42, .6, { rx: Math.PI / 2 })); g.add(mesh(new THREE.BoxGeometry(1.6, .05, .05), P?.woodDark || M.woodDark, 1.6, .55, 0)); crate(g, -.4, 0, .5, 1.0); barrel(g, .4, -.1, .7, 1.0); W.scene.add(g); }
    else if (p.k === 'sign') { const g = new THREE.Group(); g.position.set(p.x, 0, p.z); g.add(mesh(new THREE.CylinderGeometry(.06, .06, 1.9, 6), P?.woodDark || M.woodDark, 0, .95, 0)); const s = new THREE.Mesh(new THREE.PlaneGeometry(1.1, .4), new THREE.MeshStandardMaterial({ map: TX.signTex(p.text), roughness: .8 })); s.position.set(.35, 1.6, .05); s.castShadow = true; g.add(s); W.scene.add(g); }
    else if (p.k === 'well') { const g = new THREE.Group(); g.position.set(p.x, 0, p.z); g.add(mesh(new THREE.CylinderGeometry(.85, .9, .8, 14, 1, true), P?.stone || M.stone, 0, .4, 0)); g.add(mesh(new THREE.CircleGeometry(.8, 14).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0a1020, roughness: .05, metalness: .8 }), 0, .55, 0)); for (const sx of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(.12, 1.6, .12), P?.woodDark || M.woodDark, sx * .8, 1.1, 0)); g.add(mesh(gableRoof(1.9, 1.3, .6, .1), [P?.woodDark || M.woodDark, P?.roof || M.roof], 0, 1.85, 0)); W.scene.add(g); }
    else if (p.k === 'anvilSign') { const g = new THREE.Group(); g.position.set(p.x, 0, p.z); g.add(mesh(new THREE.BoxGeometry(.35, .5, .3), P?.stoneDark || M.stoneDark, 0, .25, 0)); anvil(g, 0, .5, 0, .55); W.scene.add(g); }
  }
  // 남쪽 담장 (픽셀 석조 벽돌 + 비대칭 덤불)
  for (const side of [-1, 1]) {
    box(W.scene, 14.8, .72, .52, P?.stone || M.stone, side * 10.1, .36, 13.02, { tile: 1.1 });
    box(W.scene, 14.9, .10, .60, P?.curb || M.stoneDark, side * 10.1, .76, 13.02, { tile: 1.0 });
    if (detailed) {
      const xs = side < 0 ? [4.2, 7.6, 11.1, 14.2] : [4.6, 8.9, 13.6];
      for (const x of xs) villageModel(W, 'hedgerow', { x: side * x, y: .60, z: 13.26, scale: .72 + (x % 3) * .06, cast: false, reflect: false });
    } else {
      for (let i = 0; i < 9; i++) W.scene.add(mesh(new THREE.IcosahedronGeometry(.55, 1), M.leaf2, side * (3 + i * 1.65), .9, 12.9));
    }
  }
  if (!detailed) {
    for (const z of [-1.9, 3]) box(W.scene, .7, 3.4, .7, M.stone, 17, 1.7, z);
    box(W.scene, .8, .6, 5.6, M.stone, 17, 3.6, .55);
  }
  // 꽃밭
  const beds = [
    [-10, -2.0, 5.2, .5, 34], [10, -2.0, 5.2, .5, 34], [-6, -9.0, 6, .5, 26], [6, -9.0, 6, .5, 26], [-11, 6.6 - 3, .6, 1.2, 10], [11.1, 9.3, .6, 1.4, 10],
    [-2.8, 3.8, 1, 1, 10], [2.8, 3.8, 1, 1, 10], [-2.8, -1.8, 1, 1, 10], [2.8, -1.8, 1, 1, 10], [-13, 11.6, 6, .8, 30], [13, 11.6, 6, .8, 30],
    [-12, -11, 5, 1.6, 26, tH], [12, -11, 5, 1.6, 26, tH], [-16, 4, 1.2, 4, 18], [16.2, 6.5, .8, 3, 12], [-7.5, 11.4, 2.4, .8, 12], [7.5, 11.4, 2.4, .8, 12],
  ];
  flowerBed(W, (detailed ? beds.slice(10) : beds).concat(W.flowerBeds));
  // 분수 수면 (Round 2: 픽셀 수면 파동 uPixelWater + 달빛 포말)
  if (detailed) {
    makeWater(W, new THREE.CircleGeometry(2.13, 32), W.anchors.water || new THREE.Vector3(0, .5, 1), {
      ripple: .018, mix: .38, alpha: .95, freq: 4.5, tint: '#142333', glintColor: '#8cb4d0', fallback: 0x142333,
      pixelWater: true, center: [0, 1],
    });
  } else {
    const area = [-17, -9.2, 17, 13];
    const pg = new THREE.PlaneGeometry(area[2] - area[0], area[3] - area[1]);
    makeWater(W, pg, new THREE.Vector3((area[0] + area[2]) / 2, .012, (area[1] + area[3]) / 2), { mask: TX.puddleMask(TOWN_PUDDLES, area), ripple: .006, mix: .86, alpha: .95, freq: 5, tint: '#0e1430' });
    shareWater(W, new THREE.CircleGeometry(2.13, 32), W.anchors.water || new THREE.Vector3(0, .5, 1), W.reflectors[0].R, { ripple: .02, mix: .72, alpha: .94, freq: 4, tint: '#16223a', fallback: 0x1c2c4a });
  }
  // 황혼 대기 빛줄기 (절제)
  lightShafts(W, [
    [-7.2, 6.4, -5.2, 2.4, 13, .45, .3], [7.8, 6.4, 2.8, 2.0, 12, .45, -.2], [0, 7.2, -7.8, 3.0, 14, .45, 0],
    [-19.3, 6.2, -7.8, 2.2, 12, .42, .25], [-28.5, 6.8, -21.5, 2.6, 13, .42, .18],
  ], 0x7a96bc, .012);
  // 대기 입자 (절제된 황혼 꽃잎·반딧불)
  const petals = ambientPoints({ count: 18, mode: 'petal', box: [40, 9, 34], size: .38, colors: ['#9aa8bc', '#aeb4c4', '#8694a8'], tex: environmentTexture('petal') || TX.petal() });
  const flies = ambientPoints({ count: 22, mode: 'firefly', box: [40, 2.4, 34], size: .56, colors: ['#f0a250', '#ffd088'], tex: TX.softDot() });
  W.scene.add(petals, flies); W.particles.push(petals, flies); W.follow = [petals, flies];
  return W;
}

// ================================================================ 대장간 실내
function anvil(p, x, y, z, s = 1) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s); p.add(g);
  g.add(mesh(new THREE.BoxGeometry(.7, .35, .5), M.iron, 0, .18, 0));
  g.add(mesh(new THREE.BoxGeometry(.38, .3, .32), M.iron, 0, .5, 0));
  g.add(mesh(new THREE.BoxGeometry(1.0, .22, .4), M.iron, 0, .76, 0));
  const horn = mesh(new THREE.ConeGeometry(.17, .5, 8), M.iron, .72, .78, 0, { rz: Math.PI / 2 }); g.add(horn);
  return g;
}
function sword(p, x, y, z, ry = 0, len = 1.2, rz = 0) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.set(0, ry, rz); p.add(g);
  g.add(mesh(new THREE.BoxGeometry(.09, len, .02), M.steel, 0, len / 2 + .22, 0));
  g.add(mesh(new THREE.BoxGeometry(.34, .05, .06), M.gold, 0, .22, 0));
  g.add(mesh(new THREE.CylinderGeometry(.03, .03, .2, 6), M.woodDark, 0, .1, 0));
  g.add(mesh(new THREE.SphereGeometry(.045, 6, 4), M.gold, 0, -.01, 0));
  return g;
}
function axe(p, x, y, z, ry = 0) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; p.add(g);
  g.add(mesh(new THREE.CylinderGeometry(.035, .035, 1.2, 6), M.woodDark, 0, .6, 0));
  const head = new THREE.Shape(); head.moveTo(0, 0); head.quadraticCurveTo(.35, .1, .36, .32); head.lineTo(.36, -.32); head.quadraticCurveTo(.35, -.1, 0, -.12); head.closePath();
  g.add(mesh(new THREE.ExtrudeGeometry(head, { depth: .03, bevelEnabled: false }), M.steel, .02, 1.05, -.015));
  return g;
}
function buildSmithyLegacy() {
  mats(); const W = newWorld(SMITHY_LEGACY);
  W.scene.background = new THREE.Color(0x07060a);
  W.scene.fog = new THREE.FogExp2(0x120c0a, .012);
  W.scene.add(new THREE.HemisphereLight(0x6a5a8a, 0x2a1810, .55));
  W.scene.add(new THREE.AmbientLight(0x3a2a30, .55));
  // 창으로 드는 달빛 (그림자 없음 — 벽이 막지 않도록)
  const moon = new THREE.DirectionalLight(0x8aa8ff, .5); moon.position.set(-4, 10, -8); W.scene.add(moon, moon.target);
  // 바닥·벽
  W.scene.add(groundPlane(12.4, 9.4, M.floor, 0, 0, .035, 2.2));
  const wallH = 4.2;
  const shell = placeModel(W.scene, 'smithy_shell', { w: 12.8, d: 9.7, h: 4.2, y: -.04 });
  if (!shell) {
    box(W.scene, 12.6, wallH, .4, M.stone, 0, wallH / 2, -4.7, { tile: 2 });
    for (const sx of [-1, 1]) box(W.scene, .4, wallH, 9.6, M.stone, sx * 6.3, wallH / 2, 0, { tile: 2 });
    // 앞벽: 낮은 돌턱만 (카메라 시야 확보) + 문틀
    for (const sx of [-1, 1]) box(W.scene, 5.1, .55, .4, M.stoneDark, sx * 3.6, .27, 4.7, { tile: 1.5 });
    for (const sx of [-1, 1]) box(W.scene, .3, .8, .45, M.woodDark, sx * 1.15, .4, 4.7);   // 문설주(낮게 — 카메라 시야 확보)
  }
  W.scene.add(mesh(boxGeo(2, .04, .9, 1), M.door, 0, .02, 4.75, { cast: false }));        // 문턱 깔개
  // 문 밖 바닥(달빛)
  W.scene.add(groundPlane(3, 2.5, M.cobble, 0, 6.1, -.01, 2));
  // 들보 (뒤쪽만)
  box(W.scene, 12.6, .3, .3, M.woodDark, 0, wallH - .2, -4.35, { cast: false });   // 들보는 뒤쪽 한 줄만 (카메라 시야 확보)
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) box(W.scene, .3, wallH, .3, M.woodDark, sx * 6.05, wallH / 2, -4.4 + i * 3.6);
  // 뒤 창문 (달빛)
  if (!shell) for (const wx of [1.2, 3.6]) { const wm = mesh(new THREE.PlaneGeometry(1.1, 1.3), new THREE.MeshBasicMaterial({ color: new THREE.Color(.5, .65, 1.4) }), wx, 2.7, -4.48, { cast: false }); W.scene.add(wm); box(W.scene, 1.3, .1, .3, M.woodDark, wx, 2.05, -4.4); box(W.scene, .08, 1.3, .12, M.woodDark, wx, 2.7, -4.45); }
  lightShafts(W, [[1.4, 1.6, -2.6, 1.3, 4.6, .55, 0], [3.8, 1.6, -2.6, 1.3, 4.6, .55, 0]], 0x8ab0ff, .09);
  // 화로
  const forge = placeModel(W.scene, 'smithy_forge', { x: -4.3, z: -3.6, w: 3.2, d: 2.1 });
  if (!forge) {
    const F = new THREE.Group(); F.position.set(-4.3, 0, -3.6); W.scene.add(F);
    F.add(mesh(boxGeo(3.2, 1.1, 2.1, 1.2), M.stone, 0, .55, 0));
    F.add(mesh(boxGeo(2.6, .2, 1.6, 1), M.stoneDark, 0, 1.15, 0));
    // 숯불
    const coalMat = M.coal.clone(); coalMat.emissiveIntensity = 2.2; W.coalMat = coalMat;
    for (let i = 0; i < 22; i++) F.add(mesh(new THREE.IcosahedronGeometry(.12 + Math.random() * .08, 0), coalMat, (Math.random() - .5) * 1.8, 1.27, (Math.random() - .5) * 1.0));
    // 후드·굴뚝
    F.add(mesh(new THREE.CylinderGeometry(.5, 1.25, .9, 4, 1, false), M.stoneDark, 0, 3.35, -.55, { ry: Math.PI / 4 }));   // 후드 (높게 — 불꽃이 보이도록)
    F.add(mesh(boxGeo(.8, 1.2, .8, 1), M.stoneDark, 0, 4.3, -.55));
    for (const sx of [-1, 1]) F.add(mesh(boxGeo(.35, 1.0, 1.9, 1), M.stone, sx * 1.42, 1.7, 0));   // 화구 양 옆 돌기둥
  }
  const forgeAnchor = forge?.getObjectByName('fire_anchor');
  W.anchors.forge = forgeAnchor?.getWorldPosition(new THREE.Vector3()) || new THREE.Vector3(-4.3, 1.3, -3.6);
  const fp = W.anchors.forge;
  fire(W, fp.x, fp.y - .1, fp.z + .1, 1.05, { power: 22, dist: 11, prio: 1, embers: 70, i: 2.6 });
  fire(W, -4.9, 1.2, -3.8, .6, { power: 0, prio: 9, embers: 0 });
  fire(W, -3.7, 1.2, -3.4, .55, { power: 0, prio: 9, embers: 0 });
  // 그림자용 스포트 (화로 → 방 안)
  const spot = new THREE.SpotLight(0xff9a50, 30, 18, 1.1, .6, 1.6); spot.position.set(-4.2, 2.4, -3.0); spot.target.position.set(0, 0, 1.5);
  spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -.0008; spot.shadow.normalBias = .02; spot.shadow.camera.near = .5; spot.shadow.camera.far = 18;
  W.scene.add(spot, spot.target); W.moon = spot; W.forgeSpot = spot; W.spotBase = 30;
  // 풀무
  if (!placeModel(W.scene, 'smithy_props', { node: 'bellows', x: -2.2, z: -3.95, w: .88, d: .9 })) {
    const bel = new THREE.Group(); bel.position.set(-2.2, 0, -3.95); W.scene.add(bel);
    bel.add(mesh(boxGeo(.9, .5, .9, 1), M.wood, 0, .25, 0)); bel.add(mesh(new THREE.CylinderGeometry(.35, .45, .45, 4), new THREE.MeshStandardMaterial({ color: 0x5a3020, roughness: 1 }), 0, .72, 0, { ry: Math.PI / 4 }));
  }
  // 석탄 더미
  for (let i = 0; i < 30; i++) W.scene.add(mesh(new THREE.IcosahedronGeometry(.1 + Math.random() * .1, 0), M.coal, -2.3 + (Math.random() - .5) * 1.1, .08 + Math.random() * .25, -4.05 + (Math.random() - .5) * .8));
  // 모루 + 받침
  const importedAnvil = placeModel(W.scene, 'smithy_props', { node: 'anvil', anchor: 'anvil_top', x: -.82, z: -1.3, w: 1.05, d: .58, h: 1.42 });
  if (!importedAnvil) {
    const AN = new THREE.Group(); AN.position.set(-.82, 0, -1.3); W.scene.add(AN);
    AN.add(mesh(new THREE.CylinderGeometry(.42, .5, .55, 10), M.woodDark, 0, .27, 0));
    anvil(AN, 0, .55, 0, 1);
  }
  W.anchors.anvil = importedAnvil?.getObjectByName('anvil_top')?.getWorldPosition(new THREE.Vector3()) || new THREE.Vector3(-.82, 1.42, -1.3);
  // 달군 쇠 (망치질 대상)
  const p = W.anchors.anvil;
  const hot = mesh(new THREE.BoxGeometry(.36, .045, .09), new THREE.MeshBasicMaterial({ color: new THREE.Color(2, .74, .24) }), p.x, p.y + .027, p.z, { cast: false });
  W.scene.add(hot); W.hotIron = hot;
  // 담금질 수조
  if (!placeModel(W.scene, 'smithy_props', { node: 'quench_tub', x: -5.1, z: -.35, w: 1.2, d: 1.8, h: .72 })) {
    const TR = new THREE.Group(); TR.position.set(-5.1, 0, -.35); W.scene.add(TR);
    TR.add(mesh(boxGeo(1.2, .7, 1.8, 1), M.wood, 0, .35, 0));
  }
  W.waterSpots.push({ x: -5.1, z: -.35, w: 1.0, d: 1.6, y: .66 });
  // 무기 진열대 (오른쪽 벽)
  if (!placeModel(W.scene, 'smithy_props', { node: 'weapon_rack', x: 5.6, z: -1.3, w: 4.9, d: .58, ry: -Math.PI / 2 })) {
    const RK = new THREE.Group(); RK.position.set(5.6, 0, -1.3); W.scene.add(RK);
    RK.add(mesh(boxGeo(.3, 2.4, 5.4, 1), M.wood, .25, 1.2, 0));
    for (const y of [.5, 1.9]) RK.add(mesh(new THREE.BoxGeometry(.6, .08, 5.4), M.woodDark, -.05, y, 0));
    for (let i = 0; i < 6; i++) sword(RK, -.05, .5, -2.2 + i * .62, -Math.PI / 2, 1.05 + (i % 3) * .12, 0);
    for (let i = 0; i < 3; i++) axe(RK, -.1, .5, 1.6 + i * .5 - 1.8, -Math.PI / 2);
    for (let i = 0; i < 3; i++) { const sh = mesh(new THREE.CylinderGeometry(.42, .42, .08, 16), i === 1 ? M.gold : M.iron, .0, 3.0, -1.8 + i * 1.3, { rz: Math.PI / 2 }); RK.add(sh); RK.add(mesh(new THREE.SphereGeometry(.1, 8, 6), M.steel, -.06, 3.0, -1.8 + i * 1.3)); }
  }
  // 뒤쪽 선반·갑옷 거치대
  const shelf = placeModel(W.scene, 'smithy_props', { node: 'shelf', x: 2.85, z: -4.1, w: 2.8, d: .52 });
  const armor = placeModel(W.scene, 'smithy_props', { node: 'armor_stand', x: .85, z: -4.1 });
  if (!shelf || !armor) {
  const SH = new THREE.Group(); SH.position.set(2.85, 0, -4.1); W.scene.add(SH);
  if (!shelf) {
  SH.add(mesh(boxGeo(3, 2.3, .5, 1), M.wood, 0, 1.15, -.1));
  for (const y of [.75, 1.45]) for (let i = 0; i < 5; i++) SH.add(mesh(new THREE.BoxGeometry(.35, .12, .18), i % 2 ? M.steel : M.gold, -1.1 + i * .55, y + .06, .2));
  }
  if (!armor) {
  const arm = new THREE.Group(); arm.position.set(-2.0, 0, .1); SH.add(arm);
  arm.add(mesh(new THREE.CylinderGeometry(.04, .04, 1.4, 6), M.woodDark, 0, .7, 0));
  arm.add(mesh(new THREE.CylinderGeometry(.32, .26, .7, 10), M.steel, 0, 1.4, 0)); arm.add(mesh(new THREE.SphereGeometry(.2, 10, 8), M.steel, 0, 1.95, 0));
  }
  }
  // 작업대 + 도구
  const bench = placeModel(W.scene, 'smithy_props', { node: 'workbench', x: 3, z: 2.38, w: 2.2, d: 1.2, h: .92 });
  const TB = new THREE.Group(); TB.position.set(3, 0, 2.38); W.scene.add(TB);
  if (!bench) TB.add(mesh(boxGeo(2.2, .1, 1.2, 1), M.wood, 0, .9, 0)); if (!bench) for (const sx of [-1, 1]) for (const sz of [-1, 1]) TB.add(mesh(new THREE.BoxGeometry(.1, .9, .1), M.woodDark, sx * 1, .45, sz * .5));
  TB.add(mesh(new THREE.BoxGeometry(.5, .08, .12), M.iron, -.4, .99, .1)); TB.add(mesh(new THREE.CylinderGeometry(.03, .03, .5, 6), M.woodDark, -.4, .98, -.15, { rz: Math.PI / 2 }));
  sword(TB, .5, .97, 0, 0, .9, Math.PI / 2);
  const cand = mesh(new THREE.CylinderGeometry(.05, .05, .2, 8), new THREE.MeshBasicMaterial({ color: 0xf0e8d0 }), .8, 1.05, -.35); TB.add(cand);
  fire(W, 3.8, 1.15, 2.03, .16, { power: 2.2, dist: 3.5, prio: 5, embers: 0, glow: 0xffc070 });
  // 통
  barrel(W.scene, -5.0, 3.4); barrel(W.scene, -4.2, 3.7, .9); barrel(W.scene, 5.0, 3.6);
  // 천장 등
  const hang = new THREE.Group(); hang.position.set(1.2, 3.1, .6); W.scene.add(hang);
  hang.add(mesh(new THREE.CylinderGeometry(.01, .01, 1, 4), M.iron, 0, .5, 0)); hang.add(mesh(new THREE.BoxGeometry(.25, .3, .25), M.lantern, 0, 0, 0, { cast: false }));
  const hg = lightGlow(0xffb060, 1.0); hang.add(hg);
  W.addPoint(0xffb070, 6, 7, new THREE.Vector3(1.2, 3.0, .6), 2);
  // 대기
  const motes = ambientPoints({ count: 90, mode: 'mote', box: [12, 4, 9], size: .55, colors: ['#ffcf9a', '#d8b890'], tex: TX.softDot() });
  W.scene.add(motes); W.particles.push(motes);
  for (const s of W.waterSpots) makeWater(W, new THREE.PlaneGeometry(s.w, s.d), new THREE.Vector3(s.x, s.y, s.z), { ripple: .01, mix: .6, alpha: .95, freq: 6, tint: '#140e10', fallback: 0x14101a });
  return W;
}

// ================================================================ v4.5.1 대장간 (품질 기준: 참고 이미지)
// Poly Haven CC0 모델·PBR 재질(assets/hd2d/v451/CREDITS.md) + 세부 형상. 충돌·상호작용·NPC 경로는 maps.js SMITHY 그대로.
// 필수 모델·재질이 없으면 기존 대장간(buildSmithyLegacy)으로 대체한다.
function smithyEnvironment() {
  // 작은 큐브맵: 화로 쪽(+x 뒤) 주황, 창 쪽(-x) 푸른 달빛 — 금속·광택 재질의 반사용
  const face = (top, bottom, glow) => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 32); gr.addColorStop(0, top); gr.addColorStop(1, bottom); g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
    if (glow) { const r = g.createRadialGradient(16, 20, 1, 16, 20, 15); r.addColorStop(0, glow); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); } return c; };
  const warm = face('#3a2416', '#140a06', '#ffb060'), cool = face('#22304a', '#0a0d16', '#8fb0ff'), dark = face('#1a1210', '#0c0806');
  const t = new THREE.CubeTexture([warm, cool, face('#2a2020', '#2a2020'), face('#120c0a', '#120c0a'), dark, warm]);
  t.needsUpdate = true; t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** v4.5.2: 큐브맵 → 2차 구면 조화(SH) 조도. three LightProbeGenerator 와 같은 투영(면 픽셀 · 입체각 가중). 픽셀당 텍스처 샘플 없이 같은 확산 주변광 */
function cubeToProbe(cube, intensity) {
  const sh = new THREE.SphericalHarmonics3(), coord = new THREE.Vector3(), color = new THREE.Color(), basis = new Array(9).fill(0);
  let total = 0;
  cube.image.forEach((canvas, face) => {
    const n = canvas.width, data = canvas.getContext('2d').getImageData(0, 0, n, n).data, step = 2 / n;
    for (let i = 0, k = 0; i < n * n; i++, k += 4) {
      const col = -1 + (i % n + .5) * step, row = 1 - (Math.floor(i / n) + .5) * step;
      if (face === 0) coord.set(1, row, -col); else if (face === 1) coord.set(-1, row, col); else if (face === 2) coord.set(col, 1, -row);
      else if (face === 3) coord.set(col, -1, row); else if (face === 4) coord.set(col, row, 1); else coord.set(-col, row, -1);
      const len = coord.lengthSq(), w = 4 / (Math.sqrt(len) * len); total += w; coord.normalize();
      color.setRGB(data[k] / 255, data[k + 1] / 255, data[k + 2] / 255, THREE.SRGBColorSpace);
      THREE.SphericalHarmonics3.getBasisAt(coord, basis);
      for (let j = 0; j < 9; j++) { sh.coefficients[j].x += basis[j] * color.r * w; sh.coefficients[j].y += basis[j] * color.g * w; sh.coefficients[j].z += basis[j] * color.b * w; }
    }
  });
  const norm = 4 * Math.PI / total;
  for (const c of sh.coefficients) c.multiplyScalar(norm);
  return new THREE.LightProbe(sh, intensity);
}
function rugTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 352; const g = c.getContext('2d');
  g.fillStyle = '#5a1214'; g.fillRect(0, 0, 512, 352);
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${120 + Math.random() * 60},${20 + Math.random() * 20},${20 + Math.random() * 15},.25)`; g.fillRect(Math.random() * 512, Math.random() * 352, 2, 1); }
  const band = (m, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.strokeRect(m, m, 512 - m * 2, 352 - m * 2); };
  band(10, 10, '#c89a52'); band(26, 4, '#2a0a0a'); band(36, 3, '#d8b070');
  g.fillStyle = '#e0bc7a';
  for (let x = 46; x < 470; x += 22) { g.beginPath(); g.moveTo(x, 18); g.lineTo(x + 8, 10); g.lineTo(x + 16, 18); g.lineTo(x + 8, 26); g.fill(); g.beginPath(); g.moveTo(x, 334); g.lineTo(x + 8, 326); g.lineTo(x + 16, 334); g.lineTo(x + 8, 342); g.fill(); }
  g.save(); g.translate(256, 176); g.strokeStyle = '#d8b070'; g.lineWidth = 3;
  for (const s of [1, .7, .42]) { g.beginPath(); g.moveTo(0, -110 * s); g.lineTo(150 * s, 0); g.lineTo(0, 110 * s); g.lineTo(-150 * s, 0); g.closePath(); g.stroke(); }
  g.fillStyle = '#b88a4a'; g.rotate(.7); g.fillRect(-60, -6, 120, 12); g.rotate(-1.4); g.fillRect(-60, -6, 120, 12);   // 교차한 망치 문양
  g.fillRect(40, -18, 26, 36); g.rotate(1.4); g.fillRect(40, -18, 26, 36); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export function buildSmithy() {
  if (!hasSmithyProps() || !environmentTexture('rustic_stone_wall_diff') ||
      !environmentTexture('cobblestone_floor_08_diff') || !environmentTexture('wood_beam_diff') ||
      !environmentTexture('wood_furn_diff')) return buildSmithyLegacy();
  mats();
  const P = { wall: pbrMaterial('rustic_stone_wall', { color: 0xc8b8a4 }), floor: pbrMaterial('cobblestone_floor_08', { color: 0xb8aca0, normal: 1.2 }) };
  { const L = smithyMaterials(); P.wood = L.wood_furn; P.woodDark = L.wood_beam; }   // v4.6.0: 구조목·가구는 소품과 같은 공용 목재 재질
  P.iron = new THREE.MeshStandardMaterial({ color: 0x5c6068, roughness: .45, metalness: .8 });
  P.steel = new THREE.MeshStandardMaterial({ color: 0xb4bcc8, roughness: .28, metalness: .92 });
  P.brass = new THREE.MeshStandardMaterial({ color: 0xc89a4a, roughness: .35, metalness: .85 });
  P.leather = new THREE.MeshStandardMaterial({ color: 0x5a3a26, roughness: .85 });
  P.cloth = new THREE.MeshStandardMaterial({ color: 0x24355a, roughness: .95, side: THREE.DoubleSide });
  const W = newWorld(SMITHY), sc = W.scene;
  sc.background = new THREE.Color(0x07060a);
  sc.fog = new THREE.FogExp2(0x140c0a, .01);
  // v4.5.2: 큐브 환경맵을 장면 전체(모든 PBR 픽셀)에 적용하면 저사양 프레임의 약 25% 를 차지했다.
  // 확산 주변광은 같은 큐브맵에서 계산한 SH 광원 프로브로(텍스처 샘플 없음), 반사(스페큘러)는 금속 재질에만 envMap 으로 준다.
  const envCube = smithyEnvironment(); W.envCube = envCube; W.envIntensity = .55;
  sc.add(cubeToProbe(envCube, .55));
  sc.add(new THREE.HemisphereLight(0x4a5a8a, 0x2a1810, .35));
  sc.add(new THREE.AmbientLight(0x2a2230, .3));
  const pb = (parent, w, h, d, mat, x, y, z, tile = 1.6, o = {}) => box(parent, w, h, d, mat, x, y, z, { tile, ...o });
  // ---------- 셸: 돌바닥 · 석벽 · 목조 골조
  const floorGeo = new THREE.PlaneGeometry(12.6, 9.8); floorGeo.rotateX(-Math.PI / 2);
  { const uv = floorGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 12.6 / 1.7, uv.getY(i) * 9.8 / 1.7); }
  const floor = new THREE.Mesh(floorGeo, P.floor); floor.position.set(0, .03, -.1); floor.receiveShadow = true; sc.add(floor);
  const H = 4.6;
  pb(sc, 12.9, H, .5, P.wall, 0, H / 2, -4.85, 2.2);
  for (const sx of [-1, 1]) pb(sc, .5, H, 9.9, P.wall, sx * 6.25, H / 2, -.1, 2.2);
  sc.add(groundPlane(3.2, 2.4, M.cobble, 0, 6.1, -.01, 2));            // 문 밖
  // 벽 골조: 기둥 · 하단 띠 · 상단 도리
  for (const x of [-5.95, -2.4, 1.1, 4.6, 5.95]) pb(sc, .28, H, .28, P.woodDark, x, H / 2, -4.5, 1.2);
  for (const z of [-1.8, 1.4]) for (const sx of [-1, 1]) pb(sc, .28, H, .28, P.woodDark, sx * 5.92, H / 2, z, 1.2);
  pb(sc, 12.4, .26, .24, P.woodDark, 0, 4.05, -4.5, 1.2); pb(sc, 12.4, .16, .2, P.woodDark, 0, 1.05, -4.56, 1.2);
  for (const sx of [-1, 1]) { pb(sc, .24, .26, 9.4, P.woodDark, sx * 5.95, 4.05, -.1, 1.2); pb(sc, .2, .16, 9.4, P.woodDark, sx * 6.0, 1.05, -.1, 1.2); }
  // 천장 들보 (뒤쪽 절반만 — 카메라 시야)
  for (const z of [-3.9, -2.0]) { const b = pb(sc, 12.4, .34, .34, P.woodDark, 0, 4.35, z, 1.2); occluder(W, b); }
  // ---------- 창문 (왼쪽 벽 · 뒤쪽 벽): 아치 틀 · 격자 · 푸른 유리
  const glass = new THREE.MeshBasicMaterial({ color: new THREE.Color(.42, .58, 1.35), fog: false });
  // 창: 두꺼운 목재 틀 · 마름모 납 격자 · 돌 창턱 (Blender 제작), 유리는 발광 재질 유지(푸른 달빛)
  placeProp(W, sc, 'window_arch', { x: -5.98, y: 1.45, z: -1.0, ry: Math.PI / 2 });
  placeProp(W, sc, 'window_arch', { x: 2.9, y: 2.15, z: -4.58 });
  // 창 화분 · 꽃 (참고 이미지의 보랏빛 꽃)
  const pot = mesh(new THREE.BoxGeometry(.3, .22, 1.1), P.wood, -5.75, 1.42, -1.0); sc.add(pot);
  const flowerMat = new THREE.MeshLambertMaterial({ color: 0xa47ae0, emissive: 0x201030 });
  for (let i = 0; i < 7; i++) sc.add(mesh(new THREE.IcosahedronGeometry(.11 + (i % 3) * .02, 0), flowerMat, -5.72, 1.62 + (i % 2) * .08, -1.45 + i * .15, { cast: false }));
  // 달빛: 왼쪽 창 → 방 안쪽으로 비스듬히 (차가운 색) + 빛기둥
  const moon = new THREE.DirectionalLight(0x7f9cff, 1.9); moon.position.set(-9, 6.5, -1.5); moon.target.position.set(-1, 0, 0); sc.add(moon, moon.target);
  lightShafts(W, [[-4.6, 1.5, -1.0, 1.2, 3.6, .7, -.9], [2.9, 2.0, -3.3, 1.1, 3.4, .5, 0]], 0x8ab0ff, .1);
  W.addPoint(0x6a8cff, 5, 7, new THREE.Vector3(2.9, 2.6, -3.6), 3);    // 뒤 창의 푸른 달빛 (오른쪽 선반·갑옷에 차가운 테두리)
  W.addPoint(0x6a8cff, 4, 6, new THREE.Vector3(-4.9, 2.2, -1.0), 3);   // 왼쪽 창
  // ---------- 화로 (Blender 제작: 내화벽돌 화덕 · 돌 아치 재받이 · 리벳 쇠 후드 · 숯 더미)
  const FX = -4.15, FZ = -3.55;
  W.coalMat = hotCoalMaterial();
  placeProp(W, sc, 'forge', { x: FX, z: FZ });
  W.anchors.forge = new THREE.Vector3(FX, 1.5, FZ + .05);
  fire(W, FX, 1.38, FZ - .05, .85, { power: 13, dist: 10, prio: 1, embers: 60, i: 1.9, light: 0xffa050 });
  fire(W, FX - .6, 1.36, FZ - .1, .42, { power: 0, prio: 9, embers: 0, i: 1.6 }); fire(W, FX + .55, 1.36, FZ + .05, .4, { power: 0, prio: 9, embers: 0, i: 1.6 });
  const spot = new THREE.SpotLight(0xffb070, 22, 20, 1.15, .6, 1.6); spot.position.set(-4.1, 2.1, -2.7); spot.target.position.set(-.6, 0, .4);
  spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -.0006; spot.shadow.normalBias = .025; spot.shadow.radius = 3; spot.shadow.camera.near = .4; spot.shadow.camera.far = 20;
  sc.add(spot, spot.target); W.moon = spot; W.forgeSpot = spot; W.spotBase = 22;
  // 풀무(가죽 주름 · 레버 · 쇠 관) · 담금질 수조(쇠테 목재)
  const bel = placeProp(W, sc, 'bellows', { x: -2.0, z: -3.85, dynamicNodes: ['bellows_body'] });
  W.bellows = propNode(bel, 'bellows_body');
  const tub = placeProp(W, sc, 'quench_tub', { x: -5.1, z: -.35 });
  W.waterSpots.push({ x: -5.1, z: -.35, w: 1.0, d: 1.52, y: .69 });
  placeModel(sc, 'v451/wooden_bucket_01', { x: -4.3, z: .85, scale: 1.25 });
  // ---------- 모루 + 통나무 받침 (Blender 제작). 윗판 중심(anvil_top)이 대장장이 망치질 기준점
  const anv = placeProp(W, sc, 'anvil_set', { x: -.88, z: -1.3 });
  W.anchors.anvil = propAnchor(anv, 'anvil_top') || new THREE.Vector3(-.88, 1.41, -1.3);
  { const p = W.anchors.anvil; const hotMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, .8, .26), vertexColors: true });
    const hot = mesh(hotBlade(), hotMat, p.x, p.y + .012, p.z, { cast: false }); sc.add(hot); W.hotIron = hot;   // 달궈지는 검날(칼끝이 가장 뜨겁다)
    W.strikeLight = W.addPoint(0xffb060, 0, 2.6, new THREE.Vector3(p.x, p.y + .35, p.z - .1), 4); W.strikeLight.userData.base = 0; }
  // ---------- 오른쪽 벽 무기 진열대: 바닥 거치대 · 대표 검(붉은 천) · 방패 3 · 도끼 통
  placeProp(W, sc, 'weapon_wall', { x: 5.55, z: -1.3 });
  // 기존 CC0 무기(Poly Haven)를 낮은 선반에 눕혀 올려 종류·높이·각도를 늘린다
  [['ornate_war_hammer', 1.9, -.78, .0], ['antique_estoc', 1.05, -.12, -.05], ['sledgehammer_01', 1.35, .22, .03], ['hatchet', 3.0, .55, -.04]].forEach(([id, sc_, z, rz]) => {
    const w = placeModel(sc, 'v451/' + id, { x: 5.55 + .08, y: .42, z: -1.3 + z, scale: sc_, ry: -Math.PI / 2, align: false }); if (w) w.rotation.z = rz;
  });
  placeModel(sc, 'v451/wooden_lantern_01', { x: 5.72, y: 2.75, z: -.35, scale: 1.0, ry: -Math.PI / 2, align: true });
  W.addPoint(0xffa860, 4.5, 6, new THREE.Vector3(5.1, 3.0, -.35), 3);   // 진열대 벽등 — 무기·방패가 읽히도록
  // ---------- 뒤쪽 선반 2(내용물 다름) · 갑옷 거치대 2(완성 / 수리 중)
  placeProp(W, sc, 'shelf_a', { x: 2.05, z: -4.32 }); placeProp(W, sc, 'shelf_b', { x: 3.6, z: -4.32 });
  placeProp(W, sc, 'armor_a', { x: .62, z: -3.9 }); placeProp(W, sc, 'armor_b', { x: -.68, z: -3.95, ry: .25 });
  placeProp(W, sc, 'crate_open', { x: 5.05, z: -3.7, ry: .15 });

  // ---------- 작업대 · 소품
  placeProp(W, sc, 'workbench', { x: 3, z: 2.38 });
  const top = 1.3;
  const gs = placeProp(W, sc, 'grindstone', { x: 1.2, z: 2.6, ry: -.62, dynamicNodes: ['grind_wheel'] });
  W.grindWheel = propNode(gs, 'grind_wheel');
  placeModel(sc, 'v451/wooden_lantern_01', { x: 4.0, y: top, z: 2.0, scale: 1.0, align: true });
  fire(W, 4.0, top + .18, 2.0, .14, { power: 5, dist: 5.5, prio: 3, embers: 0, glow: 0xffc070 });
  placeModel(sc, 'v451/wooden_stool_01', { x: 2.2, z: 3.35, scale: 1.4, ry: .4 });
  // ---------- 주문 카운터 · 대기 벤치 · 장작·숯 · 벽 장식 · 바닥 소품
  placeProp(W, sc, 'counter', { x: 2.6, z: -1.3 });
  placeModel(sc, 'v451/wooden_lantern_01', { x: 1.75, y: 1.47, z: -1.2, scale: 1.0, align: true });
  fire(W, 1.75, 1.65, -1.2, .14, { power: 0, prio: 9, embers: 0, glow: 0xffc070 });
  placeProp(W, sc, 'bench_wait', { x: 5.6, z: 2.45, ry: Math.PI / 2 });
  placeProp(W, sc, 'crate_closed', { x: 4.4, z: 3.95, ry: .2 }); placeProp(W, sc, 'crate_small', { x: 4.55, y: .62, z: 3.9, ry: -.3 });
  placeProp(W, sc, 'firewood', { x: -5.42, z: 1.95, ry: Math.PI / 2 });
  placeProp(W, sc, 'charcoal_group', { x: -4.45, z: 1.55, ry: .3 });
  placeProp(W, sc, 'pelt', { x: -3.6, z: 1.3, ry: -.5 });
  placeProp(W, sc, 'coal_scuttle', { x: -3.0, z: -2.3 });
  placeProp(W, sc, 'iron_bundle', { x: -5.75, z: -2.35, ry: .4 });
  placeProp(W, sc, 'scrap_pile', { x: -.55, z: -.7, ry: .5 }); placeProp(W, sc, 'ingot_pile', { x: -1.75, z: -.55, ry: .3 });
  placeProp(W, sc, 'sign_smithy', { x: .02, y: 3.35, z: -4.54 });
  placeProp(W, sc, 'tool_board', { x: -1.75, y: 2.45, z: -4.55 });
  placeProp(W, sc, 'herbs', { x: 1.4, y: 3.3, z: -4.5 });
  placeProp(W, sc, 'banner_moon', { x: -5.9, y: 3.6, z: 1.15, ry: Math.PI / 2 });
  placeProp(W, sc, 'post_brace', { x: 1.14, y: 3.15, z: -4.42 }); placeProp(W, sc, 'post_brace', { x: 4.6, y: 3.15, z: -4.42, ry: Math.PI });
  // ---------- 접지감: 접촉 그림자(합쳐서 2메시) + 사용 흔적 데칼(저사양 숨김)
  contactShadows(W, [[FX, FZ, 3.9, 2.7], [-.88, -1.3, 1.6, 1.15], [-5.1, -.35, 1.5, 2.1], [-2.0, -3.85, 1.5, .95], [3.0, 2.38, 2.9, 1.5], [1.2, 2.6, 1.4, 1.2, -.62],
    [2.6, -1.3, 3.0, 1.2], [2.05, -4.32, 1.8, .9], [3.6, -4.32, 1.8, .9], [.62, -3.9, 1.0, 1.0], [-.68, -3.95, 1.0, 1.0], [5.5, -1.3, 1.4, 5.7], [-5.0, 3.4, 1.1, 1.1], [-4.2, 3.7, 1.1, 1.1],
    [5.0, 3.6, 1.1, 1.1], [5.6, 2.45, .8, 1.9], [5.05, -3.7, 1.2, 1.0], [4.4, 3.95, 1.1, .9], [-5.4, 1.95, 1.3, 1.5], [-4.45, 1.55, 1.2, .9, 0, true], [-3.6, 1.3, 2.0, 1.1, -.5, true]]);
  floorDecals(W, [{ kind: 'soot', x: FX, z: -2.1, w: 3.6, d: 1.5 }, { kind: 'scale', x: -.88, z: -1.05, w: 2.4, d: 1.7, ry: .2 }, { kind: 'dust', x: 3.0, z: 3.0, w: 2.8, d: 1.1 },
    { kind: 'scale', x: -2.3, z: -3.0, w: 1.6, d: 1.0 }, { kind: 'dust', x: -4.8, z: 2.0, w: 1.6, d: 2.0, ry: 1.57 }]);
  // ---------- 카펫 (중앙 앞)
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.3), new THREE.MeshStandardMaterial({ map: rugTexture(), roughness: .95, normalMap: P.wood.normalMap, normalScale: new THREE.Vector2(.15, .15) }));
  rug.rotation.x = -Math.PI / 2; rug.position.set(-.25, .045, 1.55); rug.receiveShadow = true; sc.add(rug);
  // ---------- 통 · 상자 (기존 충돌 위치)
  placeProp(W, sc, 'barrel_water', { x: -5.0, z: 3.4 }); placeProp(W, sc, 'barrel_coal', { x: -4.2, z: 3.7, ry: 1 }); placeProp(W, sc, 'barrel_lid', { x: 5.0, z: 3.6, ry: .5 });
  // ---------- 샹들리에 · 벽등
  const ch = placeModel(sc, 'v451/lantern_chandelier_01', { x: .4, y: 4.5, z: -.9, scale: 1.6, align: false });
  if (ch) occluder(W, ch);
  sc.add(mesh(new THREE.CylinderGeometry(.012, .012, .4, 4), P.iron, .4, 4.7, -.9, { cast: false }));
  W.addPoint(0xffb070, 7, 8, new THREE.Vector3(.4, 3.4, -.9), 2);
  for (const [x, z] of [[-.2, -.9], [1.0, -.9], [.4, -.35], [.4, -1.45]]) fire(W, x, 3.45, z, .13, { power: 0, prio: 9, embers: 0, glow: 0xffc070 });
  placeModel(sc, 'v451/wooden_lantern_01', { x: -5.75, y: 2.6, z: 2.2, scale: 1.1, ry: Math.PI / 2, align: true });
  W.addPoint(0xffa860, 3, 5, new THREE.Vector3(-5.5, 2.9, 2.2), 4);
  // ---------- 앞쪽 난간 (전경 · 가림 페이드 대상)
  for (const sx of [-1, 1]) {   // 한쪽 난간 = 돌턱 1 + 목재 1 메시 (드로콜 절약), 그룹 단위로 페이드
    const G = new THREE.Group(); sc.add(G);
    const at = (g, x, y) => g.translate(x, y, 4.72);
    G.add(mesh(at(boxGeoT(5.0, .45, .45, 1.6), sx * 3.55, .22), P.wall));
    const parts = [at(boxGeoT(5.0, .12, .16, 1.2), sx * 3.55, 1.02)];
    for (let i = 0; i < 6; i++) parts.push(at(boxGeoT(.16, .62, .16, 1), sx * (1.25 + i * .92), .74));
    const railParts = parts.map(g => g.toNonIndexed());
    G.add(mesh(mergeGeometries(railParts, false), P.woodDark));
    for (const g of parts) g.dispose();
    for (const g of railParts) g.dispose();
    occluder(W, G);
  }
  for (const sx of [-1, 1]) pb(sc, .3, 1.2, .5, P.woodDark, sx * 1.15, .6, 4.72, 1);   // 문설주
  sc.add(mesh(boxGeoT(2, .04, .9, 1), M.door, 0, .02, 4.75, { cast: false }));
  // ---------- 대기
  const motes = ambientPoints({ count: 40, mode: 'mote', box: [11, 3.4, 8], size: .16, colors: ['#ffb070', '#e8a060'], tex: TX.softDot() });
  sc.add(motes); W.particles.push(motes);
  // 담금질 물: 반사 패스 없이 광택 재질만 (모바일 비용 — 반사면은 방 전체를 한 번 더 그린다)
  for (const s of W.waterSpots) { const wm = mesh(new THREE.PlaneGeometry(s.w, s.d), new THREE.MeshStandardMaterial({ color: 0x1b2a3f, roughness: .06, metalness: .35 }), s.x, s.y, s.z, { rx: -Math.PI / 2, cast: false }); sc.add(wm); }
  // 금속(금속성 ≥ 0.3 또는 금속성 맵) 재질만 큐브 반사를 받는다 (전역 공용 M.* 재질은 제외해 다른 월드 오염 방지)
  const sharedMats = new Set(Object.values(M));
  sc.traverse(o => {
    for (const m of [].concat(o.material || [])) {
      if (m.isMeshStandardMaterial && !sharedMats.has(m) && (m.metalness >= .3 || m.metalnessMap)) {
        m.envMap = envCube; m.envMapIntensity = m.userData.envI ?? .55; m.needsUpdate = true;
      }
    }
  });
  W.v451 = true;
  return W;
}

// ================================================================ 옛 신전 폐허
export function buildRuins() {
  mats(); const W = newWorld(RUINS);
  sky(W, { bg: 0x0d0c12, fog: 0x1e1b22, density: .016 });
  W.scene.add(new THREE.HemisphereLight(0x666e88, 0x2c1c16, .95));
  W.scene.add(new THREE.AmbientLight(0x302c34, .4));
  moonLight(W, 0xb4c4ff, 2.9, [-6, 16, -11]);
  W.addPoint(0x9aa8ff, 6, 16, new THREE.Vector3(0, 5, -2.6), 2);   // 제단 위 달빛 고임
  W.scene.add(groundPlane(90, 80, M.grass, 0, 0, -.02, 3));
  W.scene.add(groundPlane(29, 25, M.flag, 0, -1.2, 0, 5));
  outskirts(W, [-18, -15.5, 18, 13.5], 26);
  // 제단 (높이 .42)
  if (!placeModel(W.scene, 'ruins_set', { node: 'altar', z: -2.6, w: 9.8, d: 9.8, h: .42, cast: false })) {
    const dais = mesh(new THREE.CylinderGeometry(4.9, 5.1, .42, 40), M.ruin, 0, .21, -2.6); W.scene.add(dais);
    const top = mesh(new THREE.CircleGeometry(4.9, 40).rotateX(-Math.PI / 2), M.flag, 0, .425, -2.6, { cast: false }); W.scene.add(top);
  }
  const runeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, .25, .2), transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false });
  const rune = mesh(new THREE.RingGeometry(3.6, 3.75, 48).rotateX(-Math.PI / 2), runeMat, 0, .44, -2.6, { cast: false }); W.scene.add(rune);
  const rune2 = mesh(new THREE.RingGeometry(2.3, 2.36, 6).rotateX(-Math.PI / 2), runeMat, 0, .44, -2.6, { cast: false }); W.scene.add(rune2);
  W.rune = { mat: runeMat, a: rune, b: rune2 };
  // 기둥 고리
  for (const [x, z, h] of RUIN_COLS) {
    const node = h > .9 ? 'pillar_full' : h > .48 ? 'pillar_broken_mid' : 'pillar_broken_low';
    const model = placeModel(W.scene, 'ruins_set', { node, x, z, w: 1.28, d: 1.28, h: .38 + 5.2 * h, cast: h >= .48, reflect: h >= .48 });
    if (model) { if (h >= .48) occluder(W, model); continue; }
    const H = 5.2 * h, g = new THREE.Group(); g.position.set(x, 0, z); W.scene.add(g); if (h >= .48) occluder(W, g);
    g.add(mesh(boxGeo(1.3, .35, 1.3, 1), M.ruin, 0, .17, 0));
    g.add(mesh(new THREE.CylinderGeometry(.5, .56, H, 12), M.ruin, 0, .35 + H / 2, 0));
    if (h > .9) g.add(mesh(boxGeo(1.4, .4, 1.4, 1), M.ruin, 0, .35 + H + .2, 0));
    else for (let i = 0; i < 5; i++) g.add(mesh(new THREE.DodecahedronGeometry(.18 + Math.random() * .2, 0), M.ruin, (Math.random() - .5) * 2.2, .15, (Math.random() - .5) * 2.2));
    if (Math.random() < .6) { const iv = mesh(new THREE.IcosahedronGeometry(.45, 0), M.leaf, .3, .35 + H * .6, .3); iv.scale.set(.7, 1.6, .5); g.add(iv); }
  }
  // 아치 (뒤쪽)
  if (!placeModel(W.scene, 'ruins_set', { node: 'arch', z: -11.8, w: 7.2, d: 1.1 })) {
    for (const sx of [-1, 1]) box(W.scene, 1.1, 6, 1.1, M.ruin, sx * 3, 3, -11.8);
    const arch = mesh(new THREE.TorusGeometry(3, .55, 6, 18, Math.PI), M.ruin, 0, 6, -11.8); W.scene.add(arch);
  }
  // 무너진 벽 조각
  for (const [x, z, w, h] of [[-4.95, -11.8, 3.1, 2.4], [5.4, -11.85, 3.6, 1.4]]) {
    if (!placeModel(W.scene, 'ruins_set', { node: 'broken_wall', x, z, w, h, d: 1, cast: false, reflect: false })) box(W.scene, w, h, 1, M.ruin, x, h / 2, z);
  }
  box(W.scene, 30, 3.2, 1.2, M.stoneDark, 0, 1.6, -13.9, { tile: 2.5 });
  for (const sx of [-1, 1]) { box(W.scene, 1.2, 2.6, 24, M.stoneDark, sx * 14.7, 1.3, -1.4, { tile: 2.5 }); box(W.scene, 12.6, 1.2, 1, M.ruin, sx * 8, .6, 10.95, { tile: 2 }); box(W.scene, 1, 3, 1, M.ruin, sx * 2, 1.5, 10.95); }
  // 쓰러진 기둥
  for (const [x, z, ry] of [[-11, 3.7, .15], [10.8, -5.9, -.3]]) {
    if (!placeModel(W.scene, 'ruins_set', { node: 'fallen_pillar', x, z, ry, w: 3.2, h: 1, d: 1, cast: false, reflect: false }))
      W.scene.add(mesh(new THREE.CylinderGeometry(.5, .56, 3.2, 12), M.ruin, x, .5, z, { rz: Math.PI / 2, ry }));
  }
  // 오벨리스크
  if (!placeModel(W.scene, 'ruins_set', { node: 'obelisk', z: -9.6, w: 1.4, d: 1.4, h: 4.2 })) W.scene.add(mesh(new THREE.CylinderGeometry(.35, .7, 4.2, 4), M.stoneDark, 0, 2.1, -9.6, { ry: Math.PI / 4 }));
  // 화로 4기
  for (const [x, z] of [[-11.2, -8.4], [11.4, 6.6], [-11.4, 7.8], [11.3, -10.2]]) {
    if (!placeModel(W.scene, 'ruins_set', { node: 'brazier', x, z, w: 1.1, d: 1.1, h: 1.38, cast: false, reflect: false })) {
    const g = new THREE.Group(); g.position.set(x, 0, z); W.scene.add(g);
    g.add(mesh(new THREE.CylinderGeometry(.18, .3, 1.1, 8), M.iron, 0, .55, 0));
    g.add(mesh(new THREE.CylinderGeometry(.55, .3, .35, 10), M.iron, 0, 1.25, 0));
    }
    fire(W, x, 1.35, z, .75, { power: 12, dist: 9, prio: 2, embers: 30 });
  }
  // 입구 결계 (보스 중 활성)
  const barMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, .2, .15), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3, 1, 1), barMat); bar.position.set(0, 1.5, 10.9); W.scene.add(bar); W.barrier = bar;
  // 석판
  if (!placeModel(W.scene, 'ruins_set', { node: 'slab', x: -4.2, z: 7.2, w: 1, d: .3, h: 1.4, ry: .2 })) W.scene.add(mesh(boxGeo(1.0, 1.4, .3, 1), M.ruin, -4.2, .7, 7.2, { ry: .2 }));
  const tg = lightGlow(0xff5040, 1.2); tg.position.set(-4.2, 1.1, 7.45); W.scene.add(tg); W.tabletGlow = tg;
  // 웅덩이
  const area = [-14, -13, 14, 11];
  makeWater(W, new THREE.PlaneGeometry(28, 24), new THREE.Vector3(0, .012, -1), { mask: TX.puddleMask([[-6.5, 5.5, 1.4, .7], [7.4, 3.6, 1.6, .8], [-8.4, -6.5, 1.2, .6], [6.5, -8.6, 1.4, .6], [-1.8, 8.2, 1.0, .5]], area), ripple: .006, mix: .85, alpha: .95, freq: 5, tint: '#120a20' });
  // 풀
  const grassBeds = [];
  for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, r = 7 + Math.random() * 5.5; grassBeds.push([Math.cos(a) * r, -2.6 + Math.sin(a) * r * .85, 1.5, 1.2, 6]); }
  flowerBed(W, grassBeds);
  lightShafts(W, [[-4, 6, -5, 3, 14, .4, .2], [4.5, 6, -1, 2.4, 13, .4, -.1]], 0xb0a0ff, .055);
  const ash = ambientPoints({ count: 180, mode: 'ash', box: [40, 8, 34], size: .7, colors: ['#8a7a9a', '#c08070', '#5a4a6a'], tex: TX.softDot() });
  const red = ambientPoints({ count: 50, mode: 'firefly', box: [36, 2, 30], size: .7, colors: ['#ff5a3a', '#ff9a5a'], tex: TX.softDot() });
  const pet = ambientPoints({ count: 12, mode: 'petal', box: [40, 8, 34], size: .45, colors: ['#bbb1aa', '#cbbdbd'], tex: environmentTexture('petal') || TX.petal() });
  W.scene.add(ash, red, pet); W.particles.push(ash, red, pet); W.follow = [ash, red, pet];
  return W;
}

function buildRoom(map) {
  mats();
  const W = newWorld(map), scene = W.scene, { color, furniture } = map.room;
  scene.background = new THREE.Color(0x0b0c10);
  scene.fog = new THREE.FogExp2(0x151416, .014);
  scene.add(new THREE.HemisphereLight(0x8d9fbd, 0x513524, 1.05));
  moonLight(W, 0xc5d7f7, 1.1, [-7, 12, -5]);
  W.addPoint(0xffaf69, 12, 9, new THREE.Vector3(-2.9, 2.5, .1), 1);
  W.addPoint(0xffc18d, 7, 7, new THREE.Vector3(3.5, 2.1, -1.3), 2);
  scene.add(groundPlane(11.65, 9.1, M.floor, 0, -.06, 0, 2.6));
  scene.add(groundPlane(2.1, 1.1, M.cobble, 0, 4.95, -.025, 1.6));
  const rug = new THREE.MeshStandardMaterial({ color, roughness: 1 });
  box(scene, 1.55, .018, 3.04, M.woodDark, 0, .01, 2.3, { cast: false });
  box(scene, 1.44, .018, 2.92, rug, 0, .018, 2.3, { cast: false });
  for (const sx of [-1, 1]) box(scene, .027, .008, 2.7, M.clothB, sx * .62, .029, 2.3, { cast: false });
  // Cutaway foreground and short side-wall sections keep the whole play area visible.
  box(scene, 11.82, 3.8, .42, M.stone, 0, 1.9, -4.63);
  for (const side of [-1, 1]) {
    box(scene, .32, 2.15, 6.1, M.stone, side * 5.78, 1.075, -1.5);
    box(scene, .32, .59, 2.9, M.stoneDark, side * 5.78, .295, 2.98);
    box(scene, 4.75, .44, .38, M.stoneDark, side * 3.44, .22, 4.47);
    box(scene, .22, 3.7, .26, M.woodDark, side * 5.22, 1.85, -4.37);
    box(scene, .19, .54, .38, M.wood, side * .98, .27, 4.49);
  }
  box(scene, 11.5, .19, .26, M.woodDark, 0, 3.22, -4.35);
  for (const x of [-3.1, 3.1]) {
    const panel = mesh(new THREE.PlaneGeometry(1.05, 1.24), M.windowLit, x, 2.77, -4.404, { cast: false });
    scene.add(panel);
    box(scene, 1.3, .13, .22, M.woodDark, x, 2.1, -4.38);
    box(scene, .065, 1.23, .10, M.woodDark, x, 2.77, -4.37);
    box(scene, 1.03, .065, .10, M.woodDark, x, 2.77, -4.37);
    const lamp = mesh(new THREE.BoxGeometry(.17, .25, .16), M.lantern, x, 2.36, .15, { cast: false });
    scene.add(lamp, mesh(new THREE.ConeGeometry(.15, .17, 4), M.iron, x, 2.56, .15));
    box(scene, .026, 1.08, .025, M.iron, x, 3, .15);
  }
  if (map.id === 'guild' || map.id === 'chief') {
    const pos = map.id === 'guild' ? 0 : -2.1;
    box(scene, 1.45, 1.32, .055, rug, pos, 2.63, -4.38, { cast: false });
    box(scene, 1.52, .07, .1, M.gold, pos, 3.29, -4.34, { cast: false });
    const seal = mesh(new THREE.CylinderGeometry(.24, .24, .025, 8), M.gold, pos, 2.72, -4.33, { rx: Math.PI / 2, cast: false });
    scene.add(seal);
  }
  lightShafts(W, [[-3.1, 2.3, -2.4, .8, 3.4, .49, 0], [3.1, 2.3, -2.4, .8, 3.4, .49, 0]], 0xa9c5e8, .038);
  const hues = [rug, M.wood, M.steel, M.gold];
  const book = (x, y, z, i) => box(scene, .17, .23 + .065 * (i % 3), .28, hues[i % hues.length], x, y, z, { cast: false });
  const vial = (x, y, z, i) => {
    scene.add(mesh(new THREE.CylinderGeometry(.075, .12, .27, 7), hues[i % hues.length], x, y + .14, z, { cast: false }));
    scene.add(mesh(new THREE.CylinderGeometry(.067, .08, .065, 7), M.woodDark, x, y + .29, z, { cast: false }));
  };
  for (const [kind, x, z, w, d] of furniture) {
    groundAO(W, x, z, w + .45, d + .43, 0, .017, .42);
    if (kind === 'shelves') {
      box(scene, w, 2.35, d * .52, M.woodDark, x, 1.17, z - d * .2);
      for (const y of [.28, .85, 1.42, 2.02]) {
        box(scene, w, .085, d, M.wood, x, y, z);
        if (y > 2) continue;
        for (let i = 0; i < Math.floor(w / .27); i++) {
          const ox = x - w * .46 + i * .27;
          if (map.id === 'alch' || map.id === 'shop' && i % 3 === 0) vial(ox, y + .05, z + d * .25, i);
          else book(ox, y + .2, z + d * .23, i);
        }
      }
      continue;
    }
    if (kind === 'cauldron') {
      scene.add(mesh(new THREE.SphereGeometry(.65, 14, 10), M.iron, x, .81, z));
      scene.add(mesh(new THREE.TorusGeometry(.57, .056, 5, 20), M.iron, x, 1.17, z, { rx: Math.PI / 2 }));
      const liquid = new THREE.MeshStandardMaterial({ color: 0x4d7e6b, roughness: .32, emissive: 0x315345, emissiveIntensity: .13 });
      scene.add(groundPlane(1.05, 1.05, liquid, x, z, 1.18));
      W.anchors.brew = new THREE.Vector3(x, 1.28, z);
      W.addPoint(0x9fc7a7, 2.5, 3.8, new THREE.Vector3(x, 1.45, z), 4);
      fire(W, x, .08, z, .25, { power: 2.4, dist: 3.6, prio: 3, embers: 0 });
      continue;
    }
    if (kind === 'hearth') {
      for (const side of [-1, 1]) box(scene, .33, 1.28, d, M.stoneDark, x + side * (w / 2 - .16), .64, z);
      box(scene, w, .25, d, M.stone, x, 1.41, z);
      box(scene, .72, 2.1, .72, M.stone, x, 2.54, z - .26);
      fire(W, x, .08, z + .1, .57, { power: 7, dist: 5, prio: 2, embers: 12 });
      continue;
    }
    if (kind === 'crates') {
      if (!placeModel(scene, 'props_town', { node: 'crate', x, z, w: w * .85, d: d * .84, ry: .12 })) crate(scene, x, z, .86);
      crate(scene, x + .12, z, .48, .84, -.12);
      continue;
    }
    if (kind === 'weapons' && placeModel(scene, 'smithy_props', { node: 'weapon_rack', x, z, w, d })) continue;
    const y = kind === 'counter' ? 1 : .87;
    box(scene, w, .15, d, M.wood, x, y, z);
    for (const side of [-1, 1]) box(scene, .2, y, d * .82, M.woodDark, x + side * (w / 2 - .15), y / 2, z);
    if (kind === 'counter') {
      box(scene, w - .33, .72, .1, M.woodDark, x, .46, z + d * .36);
      box(scene, w - .37, .058, .038, M.gold, x, .82, z + d * .42, { cast: false });
    }
    for (let i = 0; i < 3; i++) {
      const ox = x + (i - 1) * .25;
      if (map.id === 'alch' || kind === 'goods') vial(ox, y + .08, z, i);
      else if (map.id === 'shop' && kind === 'counter') {
        const goods = box(scene, .19, .18, .2, i === 1 ? M.wood : rug, ox, y + .17, z, { ry: .14 * i, cast: false });
        if (i === 1) { goods.userData.dynamic = true; goods.userData.baseY = goods.position.y; W.anchors.stock = goods; }
      } else box(scene, .21, .035, .23, M.clothB, ox, y + .09, z + .08, { ry: .1 * i, cast: false });
    }
  }
  return W;
}

// ---------------------------------------------------------------- 프레임 갱신 (환경 애니메이션)
export function animateWorld(W, t, dt, focus) {
  for (const f of W.fires) {
    const n = Math.sin(t * 13 + f.seed) * .5 + Math.sin(t * 7.3 + f.seed * 2) * .35 + Math.sin(t * 23 + f.seed * 3) * .15;
    if (f.light) f.light.intensity = f.base * (1 + n * .18);
    f.glow.material.opacity = .45 + n * .08;
  }
  if (W.forgeSpot) { const n = Math.sin(t * 11) * .5 + Math.sin(t * 6.7) * .5; W.forgeSpot.intensity = W.spotBase * (1 + n * .12); }
  if (W.coalMat) W.coalMat.emissiveIntensity = (W.coalBoost ?? 2) + Math.sin(t * 2.3) * .5;   // v4.5.1: 대장장이가 데울 때 coalBoost ↑
  if (W.emberMats?.length) {
    const pulse = 2.85 + Math.sin(t * 5.2) * .35 + Math.sin(t * 11.3) * .18;
    for (const m of W.emberMats) m.emissiveIntensity = pulse;
  }
  if (W.bellows) {   // v4.6.0: 대장장이가 데울수록 풀무가 빠르고 깊게 펌프질한다
    const heat = Math.min(1, Math.max(0, ((W.coalBoost ?? 2) - 2.1) / 1.1));
    W.bellowsPh = (W.bellowsPh || 0) + dt * (1.6 + 3.4 * heat);
    W.bellows.scale.y = 1 - (.035 + .11 * heat) * (.5 + .5 * Math.sin(W.bellowsPh));
  }
  if (W.grindWheel) {   // 숫돌 바퀴: 대장장이가 날을 살필 때(inspect) 돌고, 멈추면 관성으로 서서히 선다
    W.grindSpin = (W.grindSpin || 0) + ((W.smithAct === 'inspect' ? 5 : 0) - (W.grindSpin || 0)) * (1 - Math.exp(-dt * 1.6));
    W.grindWheel.rotation.x += (W.grindSpin || 0) * dt;
  }
  for (const f of W.flags) { const p = f.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) + .45; p.setZ(i, Math.sin(t * 5 + x * 6) * .08 * x); } p.needsUpdate = true; }
  for (const s of W.shafts) s.material.opacity = (s.userData.o ??= s.material.opacity) * (.8 + .2 * Math.sin(t * .6 + s.position.x));
  if (W.follow && focus) for (const p of W.follow) p.material.uniforms.uCenter.value.copy(focus);
  if (W.rune) { const r = W.rune; r.a.rotation.y += dt * .1; r.b.rotation.y -= dt * .25; }
}
/* ---------------------------------------------------------------- 정적 배칭
   움직이지 않는 메시를 재질·그림자 설정별로 하나로 합쳐 드로콜을 줄인다 (모바일 대응). */
// ================================================================ v4.4.5 사냥터 4곳
// 기존 재질·나무·바위·불·안개를 재사용하고, 없는 재질은 단색 임시 재질로 시작한다 (교체 가능).
// 충돌은 maps.js 의 obstacles/extra/관문 벽과 같은 좌표에 같은 크기로 그린다.
const RM = {};
function regionMats() {
  if (RM.ready) return RM;
  RM.dirt = new THREE.MeshStandardMaterial({ map: TX.grass().map, roughness: 1, color: 0x6a5a44 });
  RM.mud = new THREE.MeshStandardMaterial({ map: TX.grass().map, roughness: 1, color: 0x3c4232 });
  RM.water = new THREE.MeshStandardMaterial({ color: 0x14282a, roughness: .06, metalness: .5, transparent: true, opacity: .88, depthWrite: false });
  RM.moss = new THREE.MeshLambertMaterial({ color: 0x4f6e3c, flatShading: true });
  RM.reed = new THREE.MeshLambertMaterial({ color: 0x6a7a4a, side: THREE.DoubleSide });
  RM.rockFloor = new THREE.MeshStandardMaterial({ map: TX.grass().map, roughness: 1, color: 0x4a4440 });
  RM.snow = new THREE.MeshStandardMaterial({ map: TX.grass().map, roughness: .95, color: 0xdce6ee });
  RM.packed = new THREE.MeshStandardMaterial({ map: TX.grass().map, roughness: .95, color: 0x8a98a6 });
  RM.ice = new THREE.MeshStandardMaterial({ color: 0xa8d0e8, roughness: .2, metalness: .1, emissive: 0x16304a, emissiveIntensity: .35 });
  RM.pine = new THREE.MeshLambertMaterial({ color: 0x2a4a44, flatShading: true });
  RM.pineSnow = new THREE.MeshLambertMaterial({ color: 0xe4eef4, flatShading: true });
  RM.ore = new THREE.MeshBasicMaterial({ color: new THREE.Color(.6, 1.9, 1.8) });
  RM.rail = new THREE.MeshStandardMaterial({ color: 0x4a4a52, roughness: .4, metalness: .6 });
  RM.ready = true; return RM;
}
const ROCK = new THREE.DodecahedronGeometry(1, 0);
function rock(W, x, z, r, mat = M.stoneDark, h = .7) { const m = mesh(ROCK, mat, x, r * h * .55, z, { ry: x * 1.3 + z }); m.scale.set(r, r * h, r * .85); W.scene.add(m); return m; }
function pine(W, x, z, s = 1, snow = false) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s);
  g.add(mesh(new THREE.CylinderGeometry(.14, .2, 1.2, 6), M.bark, 0, .6, 0));
  for (let i = 0; i < 3; i++) g.add(mesh(new THREE.ConeGeometry(1.1 - i * .28, 1.3, 7), snow && i === 2 ? RM.pineSnow : RM.pine, 0, 1.4 + i * .75, 0));
  if (snow) g.add(mesh(new THREE.ConeGeometry(.5, .5, 7), RM.pineSnow, 0, 3.4, 0));
  W.scene.add(g); return g;
}
function deadTree(W, x, z, s = 1) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s);
  g.add(mesh(new THREE.CylinderGeometry(.16, .3, 2.6, 6), M.bark, 0, 1.3, 0));
  for (const [a, h] of [[.6, 1.8], [-.8, 2.2], [2.4, 1.5]]) { const b = mesh(new THREE.CylinderGeometry(.05, .09, 1.1, 5), M.bark, Math.cos(a) * .35, h, Math.sin(a) * .35, { rz: Math.cos(a) * .9, rx: Math.sin(a) * .9 }); g.add(b); }
  W.scene.add(g); return g;
}
function regionGate(W, R, wall) {
  // 남쪽 관문: 양옆 벽(충돌과 같은 위치) + 기둥 두 개 + 등불
  const [, , x1, z1] = R.boundsM, [ex0, ez0, ex1] = R.exitM;
  for (const [a, b] of [[R.boundsM[0] - .6, ex0], [ex1, x1 + .6]]) wall(a, b, ez0, z1 + .6);
  for (const x of [ex0 - .25, ex1 + .25]) box(W.scene, .5, 2.4, .5, M.stoneDark, x, 1.2, ez0 + .4);
  lampPost(W, ex0 - .9, ez0 - .3); lampPost(W, ex1 + .9, ez0 - .3);
}
function buildRegion(R) {
  mats(); regionMats();
  const W = newWorld(R), theme = R.theme;
  const [x0, z0, x1, z1] = R.boundsM, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, wx = x1 - x0, wz = z1 - z0;
  const look = { forest: [0x0b1410, .011, 0x7a90b0, 0x3a4a34], marsh: [0x0c1212, .017, 0x7a9a9a, 0x2e3a32], mine: [0x0c0a0a, .014, 0x8a7a6a, 0x3a2e24], snow: [0x101820, .011, 0x9ab0d0, 0x4a5460] }[theme];
  sky(W, { bg: look[0], fog: R.fog, density: look[1] });
  W.scene.add(new THREE.HemisphereLight(look[2], look[3], theme === 'snow' ? 1.15 : 1.35));
  W.scene.add(new THREE.AmbientLight(0x3a3c46, .6));
  moonLight(W, theme === 'mine' ? 0xc0a890 : theme === 'snow' ? 0xc8dcff : 0xa4bcff, theme === 'mine' ? 2.2 : 2.8);
  const floor = { forest: M.grass, marsh: RM.mud, mine: RM.rockFloor, snow: RM.snow }[theme];
  W.scene.add(groundPlane(wx + 40, wz + 36, floor, cx, cz, -.02, 3));
  // 남쪽 관문에서 북쪽으로 난 길 (길과 랜드마크로 방향을 잡는다)
  const path = theme === 'snow' ? RM.packed : theme === 'mine' ? M.flag : RM.dirt;
  W.scene.add(groundPlane(3.2, wz - 1, path, 0, cz + .5, .004, 3));
  W.scene.add(groundPlane(wx - 6, 2.6, path, 0, -1, .003, 3));
  const wall = (a, b, za, zb) => {
    const w = b - a, mx = (a + b) / 2, d = zb - za;
    if (theme === 'forest') { for (let x = a + .6; x < b; x += 1.6) tree(W, x, za + .7 + (x * 7 % 3) * .2, .9 + (x * 13 % 5) * .08, 0, 0); }
    else if (theme === 'marsh') { box(W.scene, w, .7, d, M.woodDark, mx, .35, za + d / 2); for (let x = a + .4; x < b; x += 1.3) deadTree(W, x, za + .4, .7); }
    else if (theme === 'mine') box(W.scene, w, 3.2, d, M.stoneDark, mx, 1.6, za + d / 2, { tile: 2 });
    else { box(W.scene, w, 1.1, d, RM.snow, mx, .55, za + d / 2); for (let x = a + .8; x < b; x += 2.2) pine(W, x, za + .6, .8, true); }
  };
  regionGate(W, R, wall);
  // 장애물 (충돌 원과 같은 중심·반경)
  for (const [x, z, r] of R.obstacles) {
    if (theme === 'forest') { occluder(W, tree(W, x, z, r * 1.05, 0, 1, ['a', 'b', 'c'][Math.abs(Math.round(x + z)) % 3])); rock(W, x + r * .6, z + r * .5, .35); }
    else if (theme === 'marsh') {
      const pool = new THREE.Mesh(new THREE.CircleGeometry(r, 28).rotateX(-Math.PI / 2), RM.water); pool.position.set(x, .02, z); pool.renderOrder = 2; W.scene.add(pool);
      const rim = mesh(new THREE.TorusGeometry(r, .16, 5, 24).rotateX(Math.PI / 2), RM.moss, x, .03, z, { cast: false }); W.scene.add(rim);
      for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + x, rd = mesh(new THREE.PlaneGeometry(.25, .9), RM.reed, x + Math.cos(a) * (r + .15), .45, z + Math.sin(a) * (r + .15), { ry: a, cast: false }); W.scene.add(rd); }
    } else if (theme === 'mine') {
      rock(W, x, z, r * .95, M.stoneDark, 1.6);
      for (const s of [-1, 1]) box(W.scene, .22, 2.6, .22, M.woodDark, x + s * r * .9, 1.3, z + r * .7);
      box(W.scene, r * 2.1, .22, .26, M.woodDark, x, 2.62, z + r * .7);
    } else { rock(W, x, z, r * .95, M.stone, 1.1); const cap = mesh(ROCK, RM.pineSnow, x, r * 1.05, z); cap.scale.set(r * .7, r * .25, r * .6); W.scene.add(cap); }
  }
  // 지역별 추가 지형 · 랜드마크 (extra 충돌과 같은 위치)
  if (theme === 'forest') {
    box(W.scene, 4, .55, .7, M.woodDark, -11.5, .3, -2.8, { rz: .04 }); box(W.scene, 4, .55, .7, M.woodDark, 12.5, .3, .95, { rz: -.05 });
    occluder(W, tree(W, 11, -9.5, 1.6, 0, 1, 'a')); occluder(W, tree(W, -12, 10, 1.5, 0, 1, 'b'));
    flowerBed(W, [[-3, 4, 4, 2, 18], [5, -2, 3, 2, 12], [-8, -10, 3, 2, 12]]);
    W.addPoint(0x9ab8ff, 4, 14, new THREE.Vector3(2, 4, -9), 2);   // 고목 위 달빛
    outskirts(W, [x0, z0, x1, z1], 34);
  } else if (theme === 'marsh') {
    for (const [x, z, r] of [[12, -9, .7], [-13, -10, .8], [13, 8, .6]]) deadTree(W, x, z, r * 1.6);
    for (const [x, z] of [[-11, 1], [10, -2], [0, -11]]) { const st = box(W.scene, .7, 1.6, .5, M.ruin, x, .8, z, { rz: .12 }); st.rotation.y = x; }   // 무너진 비석
    fire(W, -1.2, .2, -11.6, .5, { c1: 0x6affd0, c2: 0x2a8a7a, light: 0x6affd0, glow: 0x6affd0, power: 9, embers: 12 });
    outskirts(W, [x0, z0, x1, z1], 22);
  } else if (theme === 'mine') {
    box(W.scene, 32, 5, 2, M.stoneDark, 0, 2.5, -14.6, { tile: 3 });   // 갱도 안쪽 벽
    box(W.scene, 2.2, .9, .9, M.iron, -11.4, .45, -.8); box(W.scene, 2.4, .9, .9, M.iron, 11.1, .45, -1.2);   // 광차
    for (const z of [-12, -6, 0, 6]) for (const x of [-.6, .6]) box(W.scene, .08, .06, 6, RM.rail, x, .03, z);   // 레일
    for (let z = -13; z < 10; z += 1.1) box(W.scene, 1.6, .05, .18, M.woodDark, 0, .02, z);
    for (const [x, z] of [[-6, 9], [6, 9], [-12, -6], [12, -6], [0, -12.6]]) fire(W, x, 2.2, z, .45, { power: 10, dist: 9, embers: 0 });
    const crystal = mesh(new THREE.OctahedronGeometry(.9, 0), RM.ore, 4, 1.4, -13.2); crystal.scale.set(.6, 1.6, .6); W.scene.add(crystal);
    W.addPoint(0x6affee, 6, 9, new THREE.Vector3(4, 2, -12.6), 2);
    for (let i = 0; i < 18; i++) rock(W, (i % 2 ? x1 + 1.6 : x0 - 1.6) + Math.sin(i) * .8, z0 + i * (wz / 17), 1.4 + (i % 3) * .4, M.stoneDark, 1.8);
  } else {
    for (const [x, z, r] of [[-14, -11, 1.2], [14, -12, 1.1], [-14.5, 9, 1], [14.5, 10, 1]]) pine(W, x, z, r * 1.4, true);
    const ob = box(W.scene, 1.1, 3.8, 1.1, RM.ice, 1, 1.9, -11); ob.rotation.y = .5;   // 얼어붙은 비석 (충돌 원 반경 1)
    for (let i = 0; i < 26; i++) { const t = i / 26, side = i % 2; pine(W, side ? x1 + 2 + (i % 3) : x0 - 2 - (i % 3), z0 + t * wz, 1 + (i % 4) * .2, true); }
    for (let i = 0; i < 10; i++) pine(W, x0 + (i + .5) * wx / 10, z0 - 2.5, 1.3, true);
  }
  for (const s of W.scene.children) if (s.isMesh && s.material === RM.water) s.castShadow = false;
  return W;
}

export function batchStatic(W) {
  W.batched = batchWorldMeshes(W);
  // 반사 제외 레이어: 입자·식생 인스턴스·빛기둥
  const shafts = new Set(W.shafts);
  W.scene.traverse(o => { if (o.isPoints || (o.isInstancedMesh && o.material === M.flower) || shafts.has(o)) o.layers.set(1); });
  return W;
}
export const BUILDERS = {
  town: () => batchStatic(buildTown()), smithy: () => batchStatic(buildSmithy()), ruins: () => batchStatic(buildRuins()),
  ...Object.fromEntries(Object.entries(INTERIORS).map(([id, map]) => [id, () => batchStatic(buildRoom(map))])),
  // v4.4.5: 사냥터는 들어갈 때 처음 만든다 (부팅 예열 대상 아님)
  ...Object.fromEntries(REGIONS.map(R => [R.id, () => batchStatic(buildRegion(R))])),
};
