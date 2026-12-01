/* =========================================================
   뷰 — sim 상태를 읽어 3D 액터·카메라를 갱신한다 (로직 변경 없음)
   ========================================================= */
/* global ASSETS, DATA */
import * as THREE from 'three';
import { PX, toW } from './maps.js';
import { SpriteActor, baseTexture } from './sprites.js';
import { pixelPerson } from './textures.js';
import { HERO_CONST } from './sim.js';

const { BASIC_HIT_TIME, COLLAPSE_HIT_TIME, HERO_HURT_TIME } = HERO_CONST;

/** 본편 heroFrame() 의 외부 시트 분기를 그대로 옮김 (96×96, 기준점 48,90) */
export function heroFrame(H) {
  const sheet = H.T && ASSETS.get('hero_t').src === 'file' ? 'hero_t' : 'hero';
  const frame = (animation, time, index) => ASSETS.frame(sheet, animation, time, { index });
  const dir = H.dir === 'u' ? 'u' : H.dir === 'd' ? 'd' : 's';
  if (H.dead) return frame('death', H.dead);
  if (H.hurt > 0) return frame('hurt', HERO_HURT_TIME - H.hurt);
  if (H.st === 'atk') { const column = H.t < BASIC_HIT_TIME / 2 ? 0 : H.t < BASIC_HIT_TIME ? 1 : H.t < .18 ? 2 : 3; return frame('atk_' + dir, 0, column); }
  if (H.st === 'q' || H.st === 'e') {
    const duration = H.st === 'e' ? .35 : .42;
    let progress = H.t / duration * 5;
    if (H.st === 'q') progress = H.t < COLLAPSE_HIT_TIME ? H.t / COLLAPSE_HIT_TIME * 3 : 3 + (H.t - COLLAPSE_HIT_TIME) / (duration - COLLAPSE_HIT_TIME) * 2;
    return frame('skill', 0, Math.floor(progress));
  }
  if (H.st === 'dash') return frame('dash', 0, Math.floor(H.t / (H.skillDash ? .2 : .16) * 3));
  if (H.st === 'walk') return frame('walk_' + dir, H.t2);
  return frame('idle_' + dir, H.t2);
}
/** 본편 monFrame() 이식: 펜리 일반/광폭 시트 전환, 늑대는 임시 아틀라스 */
export function monFrame(m, tGame) {
  if (m.boss) {
    const a = m.dead ? 'death' : (m.anim || 'idle'), t = m.dead ? m.dead : tGame - (m.animT0 || 0);
    const enr = ASSETS.get('boss.fenri_enrage').src === 'file';
    const sheet = m.rage && enr && !(a === 'enrage' && t < .5) ? 'boss.fenri_enrage' : 'boss.fenri';
    return { f: ASSETS.frame(sheet, a, t), ext: true };
  }
  if (ASSETS.get('wolf').src === 'file') { const a = m.dead ? 'death' : m.hitT > 0 || m.stun > .2 ? 'hurt' : m.tele > 0 ? 'bite' : m.st; return { f: ASSETS.frame('wolf', a, m.t), ext: true }; }
  const anim = m.hitT > 0 || m.stun > .2 ? 'wolf_hurt' : (m.st === 'run' ? 'wolf_run' : 'wolf_idle');
  // 'wolf' 항목은 외부 시트가 없으면 임시 아틀라스(sprites/hero.png 의 wolf_* 프레임)를 가리킨다
  return { f: ASSETS.frame('wolf', null, m.t, { atlasName: anim, fps: 8, px: 24, py: 31 }) };
}

/* ---------------- NPC 모션 공급자 ----------------
   전용 시트(manifest 의 npc.sheet.<id>: grid anims idle/walk/hammer/heat/inspect)가 있으면 그 프레임을 쓰고,
   없으면 단일 전신 이미지에 임시 모션(흔들림·찌그러짐·3D 망치)을 입힌다. */
function npcSource(n) {
  const sheet = ASSETS.get('npc.sheet.' + (n.sheetId || n.kind));
  if (sheet && sheet.src === 'file' && sheet.grid) return { kind: 'sheet', key: 'npc.sheet.' + (n.sheetId || n.kind) };
  const single = ASSETS.get('npc.sprite.' + n.kind);
  if (single && single.img) { const pv = single.e.pivot || [single.img.width / 2, single.img.height - 1]; return { kind: 'single', img: single.img, f: { img: single.img, sx: 0, sy: 0, sw: single.img.width, sh: single.img.height, px: pv[0], py: pv[1] } }; }
  const pp = pixelPerson(n.kind); return { kind: 'pixel', pp, img: pp.canvas };
}

export class View {
  constructor(engine, fx) {
    this.engine = engine; this.fx = fx; this.actors = new Map(); this.camPos = new THREE.Vector3(); this.camLook = new THREE.Vector3(); this.first = true;
    this.heroLight = new THREE.PointLight(0xff3a1a, 0, 6, 2); this.heroLight.userData.always = true;
    this.fillLight = new THREE.PointLight(0xc8d0ff, 1.2, 4.5, 2); this.fillLight.userData.always = true;   // 캐릭터 가독성용 보조광
    this.ghosts = [];
  }
  setWorld(W, sim) {
    for (const a of this.actors.values()) a.dispose(); this.actors.clear();
    for (const g of this.ghosts) g.m.removeFromParent(); this.ghosts = [];
    this.W = W; W.scene.add(this.heroLight, this.fillLight);
    const hero = ASSETS.get('hero');
    this.hero = new SpriteActor(hero.img, { silhouette: '#e8b860', blob: .42 }); W.scene.add(this.hero.root);
    this.hammer = this.makeHammer();
    this.first = true;
    this.npcActors = new Map();
    for (const n of sim.S.npcs) {
      const src = npcSource(n);
      const sc = src.kind === 'single' ? .78 : 1;
      const a = new SpriteActor(src.img, { silhouette: '#8ab0ff', blob: .36, scale: sc }); a.src = src; W.scene.add(a.root);
      if (src.kind === 'single') a.setFrame(src.f, false);
      if (n.kind === 'smith') { a.root.add(this.hammer); this.hammer.visible = false; }
      this.npcActors.set(n, a);
    }
  }
  makeHammer() {
    const g = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, .7, 6), new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: .8 }));
    handle.position.y = .35; g.add(handle);
    const head = new THREE.Mesh(new THREE.BoxGeometry(.3, .15, .15), new THREE.MeshStandardMaterial({ color: 0x3a3c44, roughness: .4, metalness: .9 }));
    head.position.y = .72; g.add(head); g.traverse(o => { o.castShadow = true; });
    const pivot = new THREE.Group(); pivot.add(g); return pivot;
  }
  wpos(x, y, out = new THREE.Vector3()) { const [X, Z] = toW(x, y); return out.set(X, this.W.map.heightAt(X, Z), Z); }

  update(sim, dt, t) {
    const S = sim.S, H = sim.H, W = this.W;
    // ---------- 영웅
    const hp = this.wpos(H.x, H.y); this.hero.root.position.copy(hp);
    const f = heroFrame(H); this.hero.setFrame(f, H.dir === 'l');
    if (H.hurt > 0 && ((S.tGame * 30) | 0) % 2) this.hero.flash = .016;
    this.hero.update(dt);
    // 해방 시 붉은 광원 + 오라
    const awake = H.T ? 1 : 0;
    this.heroLight.position.set(hp.x, hp.y + 1.2, hp.z + .4);
    this.heroLight.intensity += ((awake ? 6 : 0) + this.fx.heroLightPulse * 30 - this.heroLight.intensity) * Math.min(1, dt * 8);
    this.fillLight.position.set(hp.x, hp.y + 1.6, hp.z + 1.4);
    if (H.T) this.fx.aura(hp, dt);
    // ---------- 몬스터
    const seen = new Set();
    for (const m of S.mons) {
      let a = this.actors.get(m.id);
      if (!a) {
        const img = m.boss ? ASSETS.get('boss.fenri').img : ASSETS.get('wolf').img;
        a = new SpriteActor(img, { silhouette: m.boss ? '#ff6a4a' : '#a05050', blob: m.boss ? 1.6 : .55, scale: m.boss ? 1 : m.scale * 1.15, tilt: m.boss ? -.2 : -.3 });
        W.scene.add(a.root); this.actors.set(m.id, a);
      }
      seen.add(m.id);
      const { f: fr } = monFrame(m, S.tGame);
      a.setFrame(fr, m.face < 0);
      const p = this.wpos(m.x, m.y); a.root.position.copy(p);
      let sx = 1, sy = 1;
      if (m.press > 0) { const k = Math.min(1, m.press / .8); sy *= 1 - .3 * k; sx *= 1 + .18 * k; }
      if (m.flash > 0) { sx *= 1.05; sy *= .95; a.flash = .016; }
      if (m.fear > 0 && !m.dead) a.root.position.x += (((S.tGame * 40) | 0) % 2 ? 1 : -1) * PX;
      if (m.tele > 0) a.root.position.x -= m.face * 2 * PX;
      a.tiltG.scale.set(sx, sy, 1);
      const alpha = m.dead ? (m.boss ? (m.dead < 1.1 ? 1 : Math.max(0, 1 - (m.dead - 1.1) / .8)) : Math.max(0, 1 - m.dead / .9)) : 1;
      if (m.dead && !m.boss) { a.root.position.y += Math.sin(Math.min(1, m.dead * 3) * Math.PI) * .35; a.tiltG.rotation.z = Math.min(1, m.dead * 2) * -m.face * .6; }
      a.setOpacity(alpha);
      a.tint = m.rage && !m.boss ? new THREE.Color(1.4, .6, .5) : null;
      a.baseEmissive = m.boss && m.rage ? .45 : .3;
      a.update(dt);
      if (m.boss && m.rage && !m.dead && Math.random() < dt * 30 * this.fx.particleScale) this.fx.add.add({ x: p.x + (Math.random() - .5) * 3, y: p.y + Math.random() * 2.4, z: p.z + (Math.random() - .5), vx: 0, vy: 1.4, vz: 0, life: .7, s: .3, c0: new THREE.Color('#ff5a2a'), c1: new THREE.Color('#3a0606'), hdr: 2.5 });
    }
    for (const [id, a] of this.actors) if (!seen.has(id)) { a.dispose(); this.actors.delete(id); }
    // ---------- NPC
    for (const [n, a] of this.npcActors) this.updateNpc(n, a, S, dt, t);
    // ---------- 잔상
    for (const g of this.ghosts) { g.t += dt; g.m.material.opacity = .55 * (1 - g.t / .25); }
    this.ghosts = this.ghosts.filter(g => { if (g.t >= .25) { g.m.removeFromParent(); g.m.material.map.dispose(); g.m.material.dispose(); return false; } return true; });
  }
  ghost(H) {
    const f = heroFrame(H); if (!f) return;
    const tex = baseTexture(f.img).clone(); const iw = f.img.width, ih = f.img.height;
    tex.repeat.set(f.sw / iw, f.sh / ih); tex.offset.set(f.sx / iw, 1 - (f.sy + f.sh) / ih);
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: H.T ? new THREE.Color(2.2, .25, .15) : new THREE.Color(.8, .85, 1.2), transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false, alphaTest: .3, side: THREE.DoubleSide });
    const m = new THREE.Mesh(this.hero.mesh.geometry, mat);
    m.matrixAutoUpdate = false; this.hero.mesh.updateWorldMatrix(true, false); m.matrix.copy(this.hero.mesh.matrixWorld); m.renderOrder = 15;
    this.W.scene.add(m); this.ghosts.push({ m, t: 0 });
  }
  updateNpc(n, a, S, dt, t) {
    const p = this.wpos(n.x, n.y); a.root.position.copy(p);
    const walking = n.st === 'walk';
    let bob = 0, rz = 0, sx = 1, sy = 1, flip = n.face < 0;
    if (a.src.kind === 'pixel') {
      const pp = a.src.pp, list = walking ? pp.anims.walk : pp.anims.idle, fps = walking ? 7 : 1.5;
      const idx = list[Math.floor(n.t * fps) % list.length];
      a.setFrame({ sx: idx * pp.frame[0], sy: 0, sw: pp.frame[0], sh: pp.frame[1], px: pp.pivot[0], py: pp.pivot[1] }, flip);
    } else if (a.src.kind === 'sheet') {
      a.setFrame(ASSETS.frame(a.src.key, n.st === 'walk' ? 'walk' : n.act ? n.act.kind : 'idle', n.actT || n.t), flip);
    } else {
      a.setFrame(a.src.f, flip);
      if (walking) { bob = Math.abs(Math.sin(n.t * 9)) * .07; rz = Math.sin(n.t * 9) * .05; }
      else { sy = 1 + Math.sin(n.t * 2.2) * .012; }
    }
    // 작업 모션 (임시) — 망치질·화로 살피기·점검
    if (n.kind === 'smith') this.smithMotion(n, a, p, dt, t);
    if (n.act && n.act.kind === 'look') rz += Math.sin(n.actT * 3) * .03;
    if (n.act && n.act.kind === 'inspect') { sy *= 1 - .03 * Math.abs(Math.sin(n.actT * 4)); }
    if (!a.motion) { a.root.position.y += bob; a.tiltG.rotation.z = rz; a.tiltG.scale.set(sx, sy, 1); }
    a.update(dt);
  }
  smithMotion(n, a, p, dt) {
    const hm = this.hammer; a.motion = false;
    if (n.act && n.act.kind === 'hammer' && a.src.kind !== 'sheet') {
      a.motion = true; hm.visible = true;
      const cyc = (n.actT % .7) / .7;                     // 들기 0~.55 → 내려치기 .55~.68 → 반동
      const up = cyc < .55 ? cyc / .55 : cyc < .68 ? 1 - (cyc - .55) / .13 : 0;
      hm.position.set(.38 * (n.face < 0 ? -1 : 1), 1.15, .15); hm.rotation.set(0, 0, (n.face < 0 ? 1 : -1) * (-.3 + up * 2.0));
      a.tiltG.rotation.z = (n.face < 0 ? 1 : -1) * (-.05 + up * .08); a.tiltG.scale.set(1 + (1 - up) * .03 * (cyc > .55 && cyc < .75 ? 1 : 0), 1 + up * .03, 1);
      const strike = Math.floor((n.actT + .7 - .68 * .7) / .7);
      if (strike !== a.lastStrike && cyc >= .68) {
        a.lastStrike = strike;
        const anv = this.W.anchors.anvil; if (anv) {
          this.fx.sparks(anv, n.face, 0, 22, ['#ffffff', '#ffd27a', '#ff7a2a'], 4.5);
          this.fx.sprite(anv.clone().add(new THREE.Vector3(0, .05, 0)), this.fx.burstTex, .7, '#ffd27a', .1);
          this.onStrike && this.onStrike(anv);
        }
      }
    } else if (n.act && n.act.kind === 'heat' && a.src.kind !== 'sheet') {
      a.motion = true; hm.visible = false; a.tint = new THREE.Color(1.15, .95, .8);
      a.tiltG.rotation.z = Math.sin(n.actT * 2.2) * .03; a.tiltG.scale.set(1, 1 + Math.sin(n.actT * 6) * .01, 1);
      if (Math.random() < dt * 6) { const fp = this.W.anchors.forge; if (fp) this.fx.sparks(fp, 1, .3, 3, ['#ffd27a', '#ff6a20'], 2); }
    } else { hm.visible = false; a.tint = null; }
  }
  /** 카메라: 쿼터뷰 추적 + 맵 경계 + 진동 */
  updateCamera(sim, dt, shakeOn = true) {
    const W = this.W, c = W.map.cam, cam = this.engine.camera, H = sim.H, S = sim.S;
    if (cam.fov !== c.fov) { cam.fov = c.fov; cam.updateProjectionMatrix(); }
    const hp = this.wpos(H.x, H.y);
    const tx = Math.max(c.minX, Math.min(c.maxX, hp.x)), tz = Math.max(c.minZ, Math.min(c.maxZ, hp.z));
    const target = new THREE.Vector3(tx, hp.y * .6 + .9, tz + .6);
    const pitch = c.pitch * Math.PI / 180, yaw = (c.yaw || 0) * Math.PI / 180;
    // 세로 화면에서도 가로 시야 폭(c.width m)을 보장하도록 거리 계산
    const dist = c.dist || (c.width / 2) / (Math.tan(cam.fov * Math.PI / 360) * cam.aspect);
    const off = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist);
    if (this.first) { this.camLook.copy(target); this.first = false; }
    this.camLook.lerp(target, 1 - Math.pow(.001, dt));
    cam.position.copy(this.camLook).add(off);
    if (shakeOn && S.shake > 0) { const k = S.shake * .045; cam.position.x += (Math.random() - .5) * k; cam.position.y += (Math.random() - .5) * k * .7; }
    cam.lookAt(this.camLook);
    // 그림자 카메라를 주인공 주변에 맞춤 (텍셀 단위 스냅으로 떨림 방지)
    if (W.moon && W.moon.isDirectionalLight) {
      const L = W.moon, size = L.shadow.mapSize.x || 1024, texel = 38 / size;
      const fx = Math.round(this.camLook.x / texel) * texel, fz = Math.round(this.camLook.z / texel) * texel;
      L.target.position.set(fx, 0, fz); L.position.set(fx + W.moonDir.x, W.moonDir.y, fz + W.moonDir.z);
    }
    // 심도 초점 = 주인공의 화면 위치
    const sp = hp.clone().add(new THREE.Vector3(0, 1, 0)).project(cam);
    this.focusY = (sp.y + 1) / 2;
    return hp;
  }
}
