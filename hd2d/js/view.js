/* =========================================================
   뷰 — sim 상태를 읽어 3D 액터·카메라를 갱신한다 (로직 변경 없음)
   ========================================================= */
/* global ASSETS, DATA, IRON_ART, ARCA_ART */
import * as THREE from 'three';
import { PX, toW } from './maps.js';
import { SpriteActor, baseTexture, spriteLook, releaseBaseTexture, cachedBaseTextures } from './sprites.js';
import { pixelPerson } from './textures.js';
import { HERO_CONST, FENRI_SCALE } from './sim.js';
import { OcclusionFader } from './occlusion.js';
import { monSheet } from './mon-art.js';
import { pruneHD } from './sprite-hd.js';
import { HD_MONS } from './monsters.js';
import { jobView } from './job-views.js';
import { COMBO, DASH_STAGES, BARRAGE, TIMING, ULT_LEAP, ULT_REVEAL, visibleAwake } from './berserker.js';
import { SHADOW_TIMES } from './shadow.js';
import { DynamicCameraRig, resolveCameraProfile, resolvePlaceCamera } from './dynamic-camera.js';
import { villageExploreFrame } from './village-camera-v3.js';

export const CAMERA_PITCHES = ['auto', 24, 35, 42];

// v4.6.1 시각적 비율: 환경·가구 대비 자연스러운 HD-2D 디오라마 스케일 (이동·충돌·공격 판정 및 몬스터·펜리 크기 불변)
// 한마 유지로 70%(0.84)를 기준 축으로 삼고, 직업·NPC별 실제 도트 키와 체격 차이를 보존한다.
export const HERO_SCALE = { hanma: .84, hanmaCandidate: .70, ironblood: .80, arca: .72, heukyeong: .78 };
const HERO_LABEL_PX = { hanma: 66, hanmaCandidate: 66, ironblood: 63, arca: 63, heukyeong: 60 };
const NPC_SHEET_SCALE = { smith: .72, guild: .66, chief: .66, shop: .63, alch: .63 };
const NPC_PIXEL_SCALE = { guard: .94, villagerA: .95, villagerB: .95, villagerC: .95 };

function heroVisualScale(jobId, candidate) {
  if (jobId === 'hanma' && candidate) return HERO_SCALE.hanmaCandidate;
  return HERO_SCALE[jobId] ?? .78;
}
function npcVisualScale(n, src) {
  if (src.kind === 'single') return .60;
  if (src.kind === 'sheet') return NPC_SHEET_SCALE[n.spriteId || n.kind] ?? (src.img.width >= 576 ? .66 : .78);
  return NPC_PIXEL_SCALE[n.kind] ?? .95;
}

const { HERO_HURT_TIME } = HERO_CONST;
const RAGE_TINT = new THREE.Color(1.4, .6, .5), HEAT_TINT = new THREE.Color(1.15, .95, .8), EMBER_A = new THREE.Color('#ff5a2a'), EMBER_B = new THREE.Color('#3a0606');
const FOREST_ELITE_TINT = new THREE.Color(1.35, .86, .52);

const HANMA_BASE = ['hd2d.gwiwang.base_candidate', 'hd2d.gwiwang.base_candidate_t'];
const HANMA_MOTION = ['hd2d.gwiwang.motion', 'hd2d.gwiwang.motion_t'];
export const HANMA_CANDIDATE_SHEETS = [...HANMA_BASE, ...HANMA_MOTION];
export function hanmaCandidateAvailable(maxTextureSize) {
  return maxTextureSize >= 2592 && HANMA_CANDIDATE_SHEETS.every((key, i) => {
    const { src, img, grid } = ASSETS.get(key);
    const height = i < 2 ? 1248 : 2592;
    return src === 'file' && img?.naturalWidth === 576 && img.naturalHeight === height &&
      grid?.frame?.[0] === 96 && grid.frame[1] === 96 && grid.pivot?.[0] === 48 && grid.pivot[1] === 90 &&
      Object.keys(grid.anims || {}).length === (i < 2 ? 13 : 27);
  });
}

/** 직업별 프레임 공급자. 철혈·아르카는 본편 IRON_ART / ARCA_ART 를 그대로 호출한다 */
export function heroFrame(H, jobId = 'hanma', candidate = false) {
  if (jobId === 'ironblood') return ironFrame(H);
  if (jobId === 'arca') return arcaFrame(H);
  if (jobId === 'heukyeong') return shadowFrame(H);
  return hanmaFrame(H, candidate);
}
/** 본편 heroFrame() 철혈 분기 이식 — 대검 타격 프레임(정면 4번째, 후면·측면 3번째 칸) */
function ironFrame(H) {
  const IRON = HERO_CONST.IRON;
  const dir = H.dir === 'd' ? 'd' : H.dir === 'u' ? 'u' : 's';
  const frame = (name, time, column) => IRON_ART.frame(name, time, H.T, undefined, column);
  if (H.dead) return frame('death', H.dead, Math.min(5, Math.floor(H.dead * 8)));
  if (H.st === 'atk') {
    const hit = IRON.HIT[Number(H.combo === 3)];
    let column = H.t < hit / 2 ? 0 : 1;
    if (dir === 'd' && H.t >= hit * .78) column = 2;
    if (H.hitDone) column = dir === 'd' || H.t >= hit + .12 ? 3 : 2;
    return frame('atk_' + dir, 0, column);
  }
  if (H.st === 'q') {
    const released = H.hitDone;
    if (dir !== 's') return frame('atk_' + dir, 0, released ? (dir === 'd' || H.t >= .32 ? 3 : 2) : H.t < .10 ? 0 : 1);
    if (H.t >= .31) return frame('skill', 0, 4);
    return frame('skill', 0, released ? 2 : H.t < .1 ? 0 : 1);
  }
  if (H.st === 'dash') { const column = Math.min(2, Math.floor(H.t * 14)); return dir === 's' ? frame('dash', 0, column) : frame('walk_' + dir, 0, column * 2); }
  if (H.hurt > 0) return frame('hurt', HERO_HURT_TIME - H.hurt, H.hurt > .15 ? 0 : 1);
  if (H.st === 'e') return dir === 's' ? frame('skill', 0, 0) : frame('idle_' + dir, 0);
  return frame((H.st === 'walk' ? 'walk_' : 'idle_') + dir, H.t2);
}
/** 본편 heroFrame() 아르카 분기 이식 (전용 시트가 없으면 ARCA_ART 의 임시 픽셀 프레임) */
function arcaFrame(H) {
  const dir = H.dir === 'd' ? 'd' : H.dir === 'u' ? 'u' : 's';
  const frame = (name, time, column) => ARCA_ART.frame(name, time, H.T, column);
  if (H.dead) return frame('death', H.dead, Math.min(5, Math.floor(H.dead * 8)));
  if (H.st === 'atk') return frame('atk_' + dir, 0, H.hitDone ? H.t > .24 ? 3 : 2 : H.t > .055 ? 1 : 0);
  if (H.st === 'q' || H.st === 'e') return frame('skill', 0, Math.min(4, Math.floor(H.t * 12)));
  if (H.st === 'dash' || H.st === 'blink') return frame('dash', 0, Math.min(2, Math.floor(H.t * 18)));
  if (H.hurt > 0) return frame('hurt', 0, H.hurt > .15 ? 0 : 1);
  return frame((H.st === 'walk' ? 'walk_' : 'idle_') + dir, H.t2);
}
function shadowFrame(H) {
  const normal = 'hero.heukyeong';
  const sheet = H.T && !ASSETS.isTemp(normal + '_t') ? normal + '_t' : normal;
  if (ASSETS.isTemp(sheet)) return hanmaFrame(H);
  const dir = H.dir === 'u' ? 'u' : H.dir === 'd' ? 'd' : 's';
  const frame = (name, t, index) => ASSETS.frame(sheet, name, t, { index });
  if (H.dead) return frame('death', H.dead);
  if (H.st === 'dash' || H.st === 'shadowDash') return frame('dash', 0, Math.min(2, Math.floor(H.t * 15)));
  const a = H.shadowAction;
  if (a?.key === 'A' || a?.key === 'Q') {
    const impacts = SHADOW_TIMES[a.key];
    const column = impacts.slice(0, 3).filter(t => H.t >= t).length;
    return a.key === 'A' || dir !== 's' ? frame('atk_' + dir, 0, column) : frame('skill', 0, column);
  }
  if (H.hurt > 0) return frame('hurt', 0, H.hurt > .15 ? 0 : 1);
  return frame((H.st === 'walk' ? 'walk_' : 'idle_') + dir, H.t2);
}
/** 본편 heroFrame() 의 외부 시트 분기를 그대로 옮김 (96×96, 기준점 48,90) */
function motionColumn(H, a) {
  const t = H.t;
  switch (a.key) {
    case 'A': {
      const hits = COMBO[H.combo - 1].hits, first = hits[0];
      if (H.combo === 3) {
        if (t < first) return Math.floor(t / first * 3);
        return t < first + .06 ? 3 : t < first + .15 ? 4 : 5;
      }
      const next = a.beat + 1;
      if (a.beat >= 0 && t - hits[a.beat] < .028) return a.beat % 2 ? 4 : 2;
      if (next >= hits.length) return 5;
      return t < first / 2 ? 0 : next % 2 ? 3 : 1;
    }
    case 'Q': {
      const [hit, end] = TIMING.Q;
      return t < hit ? Math.floor(t / hit * 3) : Math.min(5, 3 + Math.floor((t - hit) / (end - hit) * 3));
    }
    case 'W': {
      const [start, stop] = DASH_STAGES[a.motionStage];
      if ((a.stopped && t >= start) || t >= stop) return 5;
      if (t < start) return t < start - .035 ? 0 : 1;
      return Math.min(4, 2 + Math.floor((t - start) / (stop - start) * 3));
    }
    case 'E':
      if (H.hitDone) return t < TIMING.E[0] + .08 ? 4 : 5;
      if (a.beat < 0) return 0;
      if (t - (BARRAGE.start + a.beat * BARRAGE.step) >= .028) return 0;
      return 1 + a.beat % 3;
    case 'R':
      if (t < ULT_LEAP) return t < ULT_LEAP - .09 ? 0 : 1;
      if (t < TIMING.R[0]) return t < (ULT_LEAP + TIMING.R[0]) / 2 ? 2 : 3;
      return t < ULT_REVEAL ? 4 : 5;
    default: return 0;
  }
}

function hanmaFrame(H, candidate = false) {
  const awake = visibleAwake(H);
  const phase = Number(awake);
  const sheet = candidate ? HANMA_BASE[phase] : awake && ASSETS.get('hero_t').src === 'file' ? 'hero_t' : 'hero';
  const frame = (animation, time, index) => ASSETS.frame(sheet, animation, time, { index });
  const dir = H.dir === 'u' ? 'u' : H.dir === 'd' ? 'd' : 's';
  if (H.dead) return frame('death', H.dead);
  const a = H.action, key = a?.key;
  if (a && candidate) {
    const clip = (key === 'A' ? 'a' + H.combo : key === 'W' ? 'w' + (a.motionStage + 1) : key.toLowerCase()) + '_' + dir;
    return ASSETS.frame(HANMA_MOTION[phase], clip, 0, { index: motionColumn(H, a) });
  }
  if (key === 'A') {
    const hits = COMBO[H.combo - 1].hits;
    const recent = H.t - (hits[a.beat] ?? -1);
    const column = H.combo === 3 && a.beat < 0 ? 1 : recent < .038 ? 2 : a.beat < hits.length - 1 ? 0 : 3;
    return frame('atk_' + dir, 0, column);
  }
  if (key === 'E') {
    const recent = a.beat >= 0 ? H.t - (BARRAGE.start + a.beat * BARRAGE.step) : 1;
    return frame('atk_' + dir, 0, H.hitDone ? 3 : recent < .035 ? 2 : 1);
  }
  if (key === 'Q' || key === 'R') {
    const [hit, end] = TIMING[key];
    const column = H.t < hit ? Math.floor(H.t / hit * 3) : Math.min(4, 3 + Math.floor((H.t - hit) / (end - hit) * 2));
    return dir === 's' || key === 'R' ? frame('skill', 0, column) : frame('atk_' + dir, 0, Math.min(3, column));
  }
  if (key === 'W') {
    if (!a.charging || a.stopped) return frame('atk_' + dir, 0, a.stage < 0 ? 0 : 3);
    const phase = H.t - DASH_STAGES[a.stage][0];
    return frame('dash', 0, Math.min(2, Math.floor(phase * 22)));
  }
  if (H.hurt > 0) return frame('hurt', HERO_HURT_TIME - H.hurt);
  if (H.st === 'dash') return frame('dash', 0, Math.floor(H.t / .16 * 3));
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
  const hd = HD_MONS[m.kind];
  if (hd) {   // v4.4.5 신규 종: 매니페스트 시트(assetKey)가 있으면 그것, 없으면 임시 절차 도트
    const a = m.dead ? 'death' : m.hitT > 0 || m.stun > .2 ? 'hurt' : m.tele > 0 || m.dash ? 'attack' : m.st === 'run' ? 'run' : 'idle';
    const ext = ASSETS.get?.(hd.assetKey);
    if (ext && ext.src === 'file') return { f: ASSETS.frame(hd.assetKey, a, m.t), ext: true };
    return { f: monSheet(m.kind).frame(a, m.t) };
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
  const sprite = n.spriteId || n.kind, key = 'npc.sheet.' + (n.sheetId || sprite);
  const sheet = ASSETS.get(key);
  if (sheet && sheet.src === 'file' && sheet.grid) return { kind: 'sheet', img: sheet.img, key };
  const single = ASSETS.get('npc.sprite.' + sprite);
  if (single && single.img) { const pv = single.e.pivot || [single.img.width / 2, single.img.height - 1]; return { kind: 'single', img: single.img, f: { img: single.img, sx: 0, sy: 0, sw: single.img.width, sh: single.img.height, px: pv[0], py: pv[1] } }; }
  const pp = pixelPerson(sprite); return { kind: 'pixel', pp, img: pp.canvas };
}

export class View {
  constructor(engine, fx) {
    this.engine = engine; this.fx = fx; this.actors = new Map(); this.npcActors = new Map(); this.camPos = new THREE.Vector3(); this.camLook = new THREE.Vector3(); this.first = true;
    this.camRig = new DynamicCameraRig(); this.camYaw = 0; this.camDyn = null;
    this.heroLight = new THREE.PointLight(0xff3a1a, 0, 6, 2); this.heroLight.userData.always = true;
    this.fillLight = new THREE.PointLight(0xe6ddd0, 1.0, 4.5, 2); this.fillLight.userData.always = true;   // 캐릭터 가독성용 보조광
    this.ghosts = []; this.userZoom = 1.7; this.bossZoom = .24; this.zoom = 0; this.userPitch = 'auto'; this.pitch = 20; this.focusDist = 18;
    this.bossBlend = 0; this.activeProfile = 'town'; this.activeDof = null;
  }
  playCinematic(spec) { this.camRig.playCinematic(spec); }
  stopCinematic() { this.camRig.stopCinematic(); }
  /** v4.4.5 몬스터 탄 (거미 독액 · 망령 마력탄): 작은 발광 구체 풀 */
  syncShots(S, W, t) {
    const pool = this.shotPool ||= [];
    const shots = S.shots || [];
    while (pool.length > Math.max(shots.length, 32)) pool.pop().removeFromParent();
    if (shots.length && !this.shotGeo) {
      this.shotGeo = new THREE.SphereGeometry(1, 10, 8);
      this.shotMats = [[.8, 1.8, .4], [1.1, .7, 2.2]].map(rgb => new THREE.MeshBasicMaterial({ color: new THREE.Color(...rgb) }));
    }
    while (pool.length < shots.length) {
      const m = new THREE.Mesh(this.shotGeo, this.shotMats[0]);
      m.renderOrder = 6; pool.push(m);
    }
    pool.forEach((m, i) => {
      const o = shots[i];
      if (!o) { if (m.parent) m.removeFromParent(); return; }
      if (m.parent !== W.scene) W.scene.add(m);
      const p = this.wpos(o.x, o.y); m.position.set(p.x, p.y + (o.orb ? 1.1 : .6) + Math.sin(t * 12 + i) * .05, p.z);
      m.scale.setScalar((o.orb ? .26 : .16) * (1 + Math.sin(t * 20) * .1));
      m.material = this.shotMats[Number(!!o.orb)];
    });
  }
  *cachedResources() {
    if (this.shotGeo) { yield this.shotGeo; yield* this.shotMats; }
    yield* cachedBaseTextures();
    for (const actor of [this.hero, ...this.actors.values(), ...this.npcActors.values()]) {
      if (actor?.texCache) yield* actor.texCache.values();
    }
  }
  setWorld(W, sim) {
    for (const shot of this.shotPool || []) shot.removeFromParent();
    for (const a of this.actors.values()) a.dispose(); this.actors.clear();
    this.hammer?.removeFromParent();
    for (const a of this.npcActors.values()) a.dispose(); this.npcActors.clear();
    this.hero?.dispose();
    for (const g of this.ghosts) this.removeGhost(g); this.ghosts = [];
    this.W = W; W._lightFocus = null; W.scene.add(this.heroLight, this.fillLight);
    this.fillLight.intensity = W.map.id === 'town' ? .72 : 1.0;
    (this.occlusion ||= new OcclusionFader()).setWorld(W);
    spriteLook.emissive = W.map.spriteEmissive ?? .24;   // v4.5.3: 실내는 낮춰 주변 광원의 색·명암이 캐릭터에 더 드러나게
    // v4.5.3: 이전 맵의 NPC·몬스터 HD 시트와 GPU 텍스처를 버린다 (플레이어 시트만 유지) → 모바일 메모리 관리
    pruneHD(['hero', 'hero_t', 'hero.ironblood', 'hero.ironblood_t', 'hero.arca', 'hero.arca_t', 'hero.heukyeong', 'hero.heukyeong_t', 'hd2d.gwiwang.base_candidate', 'hd2d.gwiwang.base_candidate_t'].map(k => ASSETS.get(k)?.img), releaseBaseTexture);
    const hero = ASSETS.get('hero');
    this.hero = new SpriteActor(hero.img, { silhouette: '#e8b860', readable: true, blob: .34 }); W.scene.add(this.hero.root);
    this.hammer ??= this.makeHammer();
    this.first = true; this.zoom = 0; this.focusY = .5; this.bossBlend = 0; this.activeDof = null;
    this.camRig.setProfile(resolveCameraProfile(W.map));
    this.camYaw = (W.map.cam?.yaw || 0) * Math.PI / 180;
    this.camDyn = null;
    if (sim?.S?.input) sim.S.input.camYaw = this.camYaw;
    for (const n of sim.S.npcs) {
      const src = npcSource(n);
      const sc = npcVisualScale(n, src);
      const blob = src.kind === 'pixel' ? .30 * sc : .38 * sc;
      const a = new SpriteActor(src.img, { silhouette: W.map.id === 'town' ? null : '#8ab0ff', blob, scale: sc }); a.src = src; W.scene.add(a.root);
      if (src.kind === 'single') a.setFrame(src.f, false);
      if (n.kind === 'smith') { a.root.add(this.hammer); this.hammer.visible = false; }
      this.npcActors.set(n, a);
    }
  }
  heroLabelH() {
    const key = this.jobId === 'hanma' && this.hanmaCandidate ? 'hanmaCandidate' : this.jobId;
    return HERO_LABEL_PX[key] ?? 64;
  }
  npcLabelH(npc) {
    const a = this.npcActors.get(npc);
    if (!a) return 68;
    if (a.src.kind === 'pixel') return Math.round((npc.kind === 'guard' ? 58 : 54) * a.scale);
    return Math.round(84 * a.scale + 8);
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
    this.engine.updatePointLights?.(W, hp);
    this.jobId = sim.job.id;
    const hScale = heroVisualScale(this.jobId, this.hanmaCandidate);
    this.hero.scale = hScale;
    this.hero.setBlob(.42 * (this.jobId === 'hanma' && this.hanmaCandidate ? HERO_SCALE.hanma : hScale));
    const f = heroFrame(H, this.jobId, this.hanmaCandidate); this.hero.setFrame(f, H.dir === 'l');
    if (!this.fx.reduced && H.hurt > 0 && ((S.tGame * 30) | 0) % 2) this.hero.flash = .016;
    const a = H.action;
    let lift = 0, lean = 0, stretch = 1;
    if (a?.key === 'R') {
      const p = Math.max(0, Math.min(1, (H.t - ULT_LEAP) / (TIMING.R[0] - ULT_LEAP)));
      lift = 6 * Math.sin(Math.PI * Math.pow(p, .67));
      lean = a.dx * -.26 * Math.sin(Math.PI * p);
      if (H.hitDone) stretch = 1 + .09 * Math.max(0, 1 - (H.t - TIMING.R[0]) * 8);
    } else if (a?.key === 'W') {
      lean = a.dx * (a.charging && !a.stopped ? [-.22, -.33, -.4][a.stage] : .14);
      stretch = a.charging && !a.stopped ? 1 + a.stage * .05 : 1;
    } else if (a?.key === 'A') {
      const hits = COMBO[H.combo - 1].hits;
      if (H.combo === 3) {
        const progress = H.t / hits[0];
        stretch = H.t < hits[0] ? 1 + .16 * Math.sin(progress * Math.PI / 2) : 1 - .12 * Math.max(0, 1 - (H.t - hits[0]) * 11);
        lean = a.dx * (H.t < hits[0] ? .1 : -.18);
      } else {
        const beat = H.t - (hits[a.beat] ?? -1);
        lean = a.dx * -.08 + (a.beat % 2 ? 1 : -1) * .10 * Math.max(0, 1 - beat * 17);
      }
    } else if (a?.key === 'E') {
      lean = a.dx * -.15 + (a.beat % 3 === 1 ? .08 : -.08);
    } else if (a?.key === 'Q') {
      lean = a.dx * (H.hitDone ? -.23 * Math.max(0, 1 - (H.t - TIMING.Q[0]) * 3) : .1);
    }
    this.hero.tiltG.scale.x = stretch;
    this.heroLift = lift;
    this.hero.tiltG.position.y = lift;
    this.hero.tiltG.rotation.z = lean;
    this.hero.setOpacity(H.stealth > 0 ? .45 : 1);
    this.hero.update(dt);
    // 해방 시 붉은 광원 + 오라
    const awake = visibleAwake(H);
    this.heroLight.position.set(hp.x, hp.y + .95, hp.z + .4);
    this.heroLight.intensity += ((awake ? 6 : 0) + this.fx.heroLightPulse * 30 - this.heroLight.intensity) * Math.min(1, dt * 8);
    this.fillLight.position.set(hp.x, hp.y + 1.3, hp.z + 1.4);
    const JV = jobView(this.jobId); this.heroLight.color.setHex(JV.light);
    if (awake) this.fx.aura(hp, dt, 1, this.jobId);
    if (this.hero.silMat) this.hero.silMat.uniforms.color.value.set(JV.sil);
    // ---------- 몬스터
    const seen = new Set();
    for (const m of S.mons) {
      let a = this.actors.get(m.id);
      const culled = m.encounter && !m.aggro && (m.x - H.x) ** 2 + (m.y - H.y) ** 2 > 600 ** 2;
      if (culled) {
        if (a) { a.root.visible = false; seen.add(m.id); }
        continue;
      }
      if (!a) {
        const img = m.boss ? ASSETS.get('boss.fenri').img : HD_MONS[m.kind] ? monFrame(m, S.tGame).f.img : ASSETS.get('wolf').img;
        a = new SpriteActor(img, { silhouette: m.boss ? '#ff6a4a' : '#a05050', blob: m.boss ? 1.6 * FENRI_SCALE * .9 : .55, scale: m.boss ? FENRI_SCALE : m.scale * 1.15, tilt: m.boss ? -.2 : -.3 });
        W.scene.add(a.root); this.actors.set(m.id, a);
      }
      seen.add(m.id);
      a.root.visible = true;
      const { f: fr } = monFrame(m, S.tGame);
      a.setFrame(fr, m.face < 0);
      const p = this.wpos(m.x, m.y); a.root.position.copy(p);
      if (m.D.fly && !m.dead) a.tiltG.position.y = .7 + Math.sin(S.tGame * 5 + m.id) * .12; else if (m.D.fly) a.tiltG.position.y *= .9;
      let sx = 1, sy = 1;
      if (m.press > 0) { const k = Math.min(1, m.press / .8); sy *= 1 - .3 * k; sx *= 1 + .18 * k; }
      const squash = Math.min(1, (m.squash || 0) * 2.7);
      sx *= 1 + .45 * squash; sy *= 1 - .5 * squash;
      a.tiltG.rotation.z = m.face * squash * .19;
      if (m.flash > 0) { sx *= 1.05; sy *= .95; if (!this.fx.reduced) a.flash = .016; }
      if (m.fear > 0 && !m.dead) a.root.position.x += (((S.tGame * 40) | 0) % 2 ? 1 : -1) * PX;
      if (m.tele > 0) a.root.position.x -= m.face * 2 * PX;
      a.tiltG.scale.set(sx, sy, 1);
      const alpha = m.dead ? (m.boss ? (m.dead < 1.1 ? 1 : Math.max(0, 1 - (m.dead - 1.1) / .8)) : Math.max(0, 1 - m.dead / (m.crumbled ? .18 : .9))) : 1;
      if (m.dead && !m.boss) { a.root.position.y += Math.sin(Math.min(1, m.dead * 3) * Math.PI) * .35; a.tiltG.rotation.z = Math.min(1, m.dead * 2) * -m.face * .6; }
      a.setOpacity(alpha);
      a.tint = m.rage && !m.boss ? RAGE_TINT : m.elite && m.encounter ? FOREST_ELITE_TINT : null;
      a.baseEmissive = m.boss ? (m.rage ? .36 : .26) : .3;   // v4.4.4: 커진 펜리의 과한 번짐 억제
      a.update(dt);
      if (m.boss && m.rage && !m.dead && Math.random() < dt * 30 * this.fx.particleScale) this.fx.add.add({ x: p.x + (Math.random() - .5) * 3, y: p.y + Math.random() * 2.4, z: p.z + (Math.random() - .5), vx: 0, vy: 1.4, vz: 0, life: .7, s: .3, c0: EMBER_A, c1: EMBER_B, hdr: 2.5 });
    }
    for (const [id, a] of this.actors) if (!seen.has(id)) { a.dispose(); this.actors.delete(id); }
    this.syncShots(S, W, t);
    // ---------- NPC
    for (const [n, a] of this.npcActors) this.updateNpc(n, a, S, dt, t);
    // ---------- 잔상
    for (const g of this.ghosts) { g.t += dt; g.m.material.opacity = .55 * (1 - g.t / .25); }
    this.ghosts = this.ghosts.filter(g => { if (g.t >= .25) { this.removeGhost(g); return false; } return true; });
  }
  removeGhost(g) {
    g.m.removeFromParent(); g.m.material.map.dispose(); g.m.material.dispose();
  }
  ghost(H, at) {
    const f = heroFrame(H, this.jobId, this.hanmaCandidate); if (!f || this.ghosts.length >= 8) return;
    const tex = baseTexture(f.img).clone(); const iw = f.img.width, ih = f.img.height;
    tex.repeat.set(f.sw / iw, f.sh / ih); tex.offset.set(f.sx / iw, 1 - (f.sy + f.sh) / ih);
    const JV = jobView(this.jobId); const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(...(H.T ? JV.ghost : JV.ghostN)), transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false, alphaTest: .3, side: THREE.DoubleSide });
    const m = new THREE.Mesh(this.hero.mesh.geometry, mat);
    m.matrixAutoUpdate = false; this.hero.mesh.updateWorldMatrix(true, false); m.matrix.copy(this.hero.mesh.matrixWorld);
    if (at) {
      const offset = this.wpos(at.x, at.y).sub(this.hero.root.position);
      m.matrix.elements[12] += offset.x; m.matrix.elements[13] += offset.y; m.matrix.elements[14] += offset.z;
    }
    m.renderOrder = 15;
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
      const act = S.talking === n ? 'talk' : n.st === 'walk' ? 'walk' : n.act?.kind || 'idle';
      const grid = ASSETS.get(a.src.key).grid;
      const anim = grid.anims[act] ? act : act === 'chat' ? (grid.anims.talk ? 'talk' : 'look') : 'idle';
      const clock = S.talking === n ? t : n.act && !walking ? n.actT : n.t;
      a.setFrame(ASSETS.frame(a.src.key, anim, clock, { alt: 'idle' }), flip);
    } else {
      a.setFrame(a.src.f, flip);
      if (walking) { bob = Math.abs(Math.sin(n.t * 9)) * .07; rz = Math.sin(n.t * 9) * .05; }
      else { sy = 1 + Math.sin(n.t * 2.2) * .012; }
    }
    // 작업 모션 (임시) — 망치질·화로 살피기·점검
    if (n.kind === 'smith') this.smithMotion(n, a, S.talking === n, dt);
    if (n.act && S.talking !== n && ['stock', 'brew', 'read', 'chat'].includes(n.act.kind)) {
      const cycle = n.actT * (n.act.kind === 'stock' ? 4.5 : 2.8);
      rz += (flip ? -1 : 1) * Math.sin(cycle) * .045;
      sy *= 1 - Math.max(0, Math.sin(cycle)) * .032;
      if (n.act.kind === 'brew' && this.W.anchors.brew && !S.paused && Math.random() < dt * 3) {
        this.fx.sparks(this.W.anchors.brew, 0, 0, 2, ['#a8c8a2', '#73938a'], .9);
      }
      if (n.act.kind === 'stock' && this.W.anchors.stock) this.W.anchors.stock.position.y = this.W.anchors.stock.userData.baseY + .085 * Math.max(0, Math.sin(cycle));
    }
    if (n.act && n.act.kind === 'look') rz += Math.sin(n.actT * 3) * .03;
    if (n.act && n.act.kind === 'inspect') { sy *= 1 - .03 * Math.abs(Math.sin(n.actT * 4)); }
    if (!a.motion) { a.root.position.y += bob; a.tiltG.rotation.z = rz; a.tiltG.scale.set(sx, sy, 1); }
    a.update(dt);
  }
  smithMotion(n, a, talking, dt) {
    const hm = this.hammer; a.motion = false;
    const act = talking ? null : n.act?.kind;
    this.forgeHeat(act, dt);
    if (act !== 'hammer') a.lastStrike = -1;
    if (act === 'hammer' && a.src.kind === 'sheet') {
      hm.visible = false; a.tint = null;
      const frame = Math.floor((n.actT + 1e-6) * 10);
      const cycle = Math.floor(frame / 6);
      if (frame % 6 >= 3 && cycle !== a.lastStrike) { a.lastStrike = cycle; this.anvilStrike(n); }
    } else if (act === 'hammer') {
      a.motion = true; hm.visible = true;
      const hs = a.scale / .90;
      const cyc = (n.actT % .7) / .7;                     // 들기 0~.55 → 내려치기 .55~.68 → 반동
      const up = cyc < .55 ? cyc / .55 : cyc < .68 ? 1 - (cyc - .55) / .13 : 0;
      hm.scale.setScalar(hs);
      hm.position.set(.38 * hs * (n.face < 0 ? -1 : 1), 1.15 * hs, .15); hm.rotation.set(0, 0, (n.face < 0 ? 1 : -1) * (-.3 + up * 2.0));
      a.tiltG.rotation.z = (n.face < 0 ? 1 : -1) * (-.05 + up * .08); a.tiltG.scale.set(1 + (1 - up) * .03 * (cyc > .55 && cyc < .75 ? 1 : 0), 1 + up * .03, 1);
      const strike = Math.floor((n.actT + .7 - .68 * .7) / .7);
      if (strike !== a.lastStrike && cyc >= .68) {
        a.lastStrike = strike;
        this.anvilStrike(n);
      }
    } else if (act === 'heat' && a.src.kind !== 'sheet') {
      a.motion = true; hm.visible = false; a.tint = HEAT_TINT;
      a.tiltG.rotation.z = Math.sin(n.actT * 2.2) * .03; a.tiltG.scale.set(1, 1 + Math.sin(n.actT * 6) * .01, 1);
      if (Math.random() < dt * 6) { const fp = this.W.anchors.forge; if (fp) this.fx.sparks(fp, 1, .3, 3, ['#ffd27a', '#ff6a20'], 2); }
    } else { hm.visible = false; a.tint = null; }
  }
  /** v4.5.1 달군 쇠의 온도: 화로에서 데우는 동안 사라졌다가(1.0), 모루 위에서 두드리면 식는다. 화로 숯은 데울 때 밝아진다 */
  forgeHeat(act, dt) {
    const W = this.W; if (!W.hotIron) return;
    W.ironHeat ??= .8;
    if (act === 'heat') W.ironHeat = Math.min(1, W.ironHeat + dt * .6);
    else W.ironHeat = Math.max(.15, W.ironHeat - dt * (act === 'hammer' ? .09 : .03));
    const h = W.ironHeat; W.smithAct = act;
    W.hotIron.visible = act !== 'heat';
    W.hotIron.material.color.setRGB(.35 + 2.0 * h, .08 + .9 * h * h, .05 + .28 * h * h);
    W.coalBoost = (W.coalBoost ?? 2) + ((act === 'heat' ? 3.2 : 2.1) - (W.coalBoost ?? 2)) * Math.min(1, dt * 3);
    if (W.strikeLight) W.strikeLight.intensity *= Math.pow(.0004, dt);
  }
  anvilStrike(n) {
    const p = this.W.anchors.anvil;
    if (!p) return;
    const h = this.W.ironHeat ?? .8;
    if (this.W.strikeLight) this.W.strikeLight.intensity = 3 * h;
    this.fx.sparks(p, n.face, 0, Math.round(6 + 14 * h), ['#ffffff', '#ffd27a', '#ff7a2a'], 3 + 2.5 * h);
    this.fx.sprite(p.clone().add(new THREE.Vector3(0, .05, 0)), this.fx.burstTex, .57, '#ffd27a', .1);
    this.onStrike?.(p);
  }
  /** 카메라: 장소별 HD-2D 프로필(마을·실내·사냥터·보스전) + 구역 구도 + 시네마틱 훅 + 맵 경계 + 진동 */
  updateCamera(sim, dt, shakeOn = true) {
    const W = this.W, cam = this.engine.camera, H = sim.H, S = sim.S;
    const a = shakeOn && H.action?.key === 'R' && !H.dead ? H.action : null;
    const ease = 1 - Math.exp(-7.5 * dt);
    const land = cam.aspect > 1;
    const bossAlive = !!(S.boss && !S.boss.dead);
    const placeCam = resolvePlaceCamera(W.map, { bossActive: bossAlive, land, userPitch: this.userPitch });
    this.activeProfile = placeCam.profileId;
    this.bossBlend = this.first ? (bossAlive ? 1 : 0) : THREE.MathUtils.lerp(this.bossBlend, bossAlive ? 1 : 0, 1 - Math.exp(-3.2 * dt));
    const hp = this.wpos(H.x, H.y);
    // 가림 판정용 전투 활성도(일반 공격에 따른 카메라 구도 변화는 금지하므로 camRig 에는 넘기지 않는다)
    const occCombat = !W.map.safe && (bossAlive || (S.mons || []).some(m => !m.dead && Math.hypot(m.x - H.x, m.y - H.y) < 165));
    const dyn = this.camRig.update(hp, dt, { snap: this.first, inCombat: false, land, allowYaw: false });
    this.camDyn = dyn;
    const explore = villageExploreFrame(placeCam, dyn, this.userZoom, land);
    const fovRate = placeCam.profileId === 'town' ? 2.4 : 4.0;
    const targetFov = explore?.fov ?? ((placeCam.fov || 30) + (placeCam.manualPitch ? 0 : (dyn.fovOffset || 0)));
    const nextFov = this.first ? targetFov : THREE.MathUtils.lerp(cam.fov, targetFov, 1 - Math.exp(-fovRate * dt));
    if (Math.abs(cam.fov - nextFov) > 0.005) { cam.fov = nextFov; cam.updateProjectionMatrix(); }
    const th = Math.tan(cam.fov * Math.PI / 360);
    const zoneMinPitch = Math.max(18, Math.min(placeCam.minPitch ?? 20, dyn.minPitch ?? 20));
    const zoneMaxPitch = placeCam.maxPitch ?? 52;
    const wantPitch = explore?.pitch ?? (placeCam.manualPitch
      ? placeCam.basePitch
      : THREE.MathUtils.clamp(placeCam.basePitch + dyn.pitchOffset, zoneMinPitch, zoneMaxPitch));
    const pitchRate = placeCam.profileId === 'town' ? 2.5 : 4.5;
    this.pitch = this.first ? wantPitch : THREE.MathUtils.lerp(this.pitch, wantPitch, 1 - Math.exp(-pitchRate * dt));
    const pitch = this.pitch * Math.PI / 180;
    const base = placeCam.dist || (land ? (placeCam.wide / 2) / (th * 16 / 9) : (placeCam.width / 2) / (th * cam.aspect));
    let cap = 9;
    if (land) {
      if (placeCam.maxView) cap = Math.max(1, placeCam.maxView / placeCam.wide);
    } else {
      const baseW = 2 * base * th * cam.aspect, baseH = 2 * base * th;
      if (placeCam.maxView) cap = Math.min(cap, Math.max(1, placeCam.maxView / baseW));
      if (placeCam.portMaxH) cap = Math.min(cap, Math.max(1, placeCam.portMaxH / baseH));
    }
    const bossMul = THREE.MathUtils.lerp(1, placeCam.bossZoomMul, this.bossBlend);
    const cinematic = a ? H.hitDone ? 1 + .12 * (1 - Math.min(1, (H.t - TIMING.R[0]) / .32)) : .91 : 1;
    const want = Math.min(cap, (explore?.zoom ?? (this.userZoom * dyn.zoomMul)) * bossMul * cinematic);
    this.zoom = (this.first || !this.zoom) ? want : this.zoom + (want - this.zoom) * (1 - Math.exp(-3.4 * dt));
    const dist = base * this.zoom;
    const leadScale = explore?.leadScale ?? 1;
    const focusWeight = explore?.focusWeight ?? dyn.focusWeight;
    let fxWant = hp.x + dyn.lookX + dyn.leadVecX * leadScale;
    let fzWant = hp.z + dyn.lookZ + dyn.leadVecZ * leadScale;
    if (focusWeight > 0) {
      fxWant = THREE.MathUtils.lerp(fxWant, dyn.focusX, focusWeight);
      fzWant = THREE.MathUtils.lerp(fzWant, dyn.focusZ, focusWeight);
    }
    // 보스전: 보스 전체와 공격 패턴(물기·포효·돌진)이 화면 안에 안정적으로 들어오도록 부드러운 중간 초점 가중치
    if (bossAlive && placeCam.bossFocusWeight > 0 && !dyn.cinematic) {
      const bp = this.wpos(S.boss.x, S.boss.y);
      const bw = placeCam.bossFocusWeight * this.bossBlend;
      fxWant = THREE.MathUtils.lerp(fxWant, bp.x, bw);
      fzWant = THREE.MathUtils.lerp(fzWant, bp.z, bw);
    }
    let tx, tz;
    const hw = dist * th * cam.aspect * .92, hz = dist * th / Math.sin(pitch) * .55;
    const clampTo = (v, area, h) => { const lo = area[0] + h, hi = area[1] - h; return lo > hi ? (area[0] + area[1]) / 2 : Math.max(lo, Math.min(hi, v)); };
    tx = placeCam.area ? clampTo(fxWant, placeCam.area, hw) : Math.max(placeCam.minX, Math.min(placeCam.maxX, fxWant));
    tz = placeCam.areaZ ? clampTo(fzWant, placeCam.areaZ, hz) : Math.max(placeCam.minZ, Math.min(placeCam.maxZ, fzWant));
    if (W.scene.fog && W.fogBase) W.scene.fog.density = (W.fogBase * (dyn.fogDensityMul ?? 1)) / Math.pow(this.zoom, .8);   // 구역별 안개 + 줌 거리 보정
    const target = new THREE.Vector3(tx, hp.y * .85 + .95 + placeCam.lookY + (explore?.lookY ?? dyn.lookY), tz + placeCam.lookZ);
    if (a && !H.hitDone) {
      const landing = this.wpos(a.tx, a.ty);
      target.x = THREE.MathUtils.lerp(tx, landing.x, .34);
      target.z = THREE.MathUtils.lerp(tz, landing.z + .6, .34);
      target.y += this.heroLift * .55;
    }
    const yaw = ((placeCam.yaw || 0) + (placeCam.manualPitch ? 0 : dyn.yaw)) * Math.PI / 180;
    this.camYaw = yaw;
    if (S.input) S.input.camYaw = yaw;
    const off = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist);
    off.y += dyn.heightOffset;
    const snap = this.first;
    if (snap) { this.camLook.copy(target); this.first = false; }
    else this.camLook.lerp(target, a ? 1 - Math.exp(-13 * dt) : ease);
    cam.position.copy(this.camLook).add(off);
    if (shakeOn && S.shake > 0) { const k = S.shake * .045; cam.position.x += (Math.random() - .5) * k; cam.position.y += (Math.random() - .5) * k * .7; }
    cam.lookAt(this.camLook); cam.updateMatrixWorld();
    // 원통형 빌보딩: 시네마틱 회전 시에도 2D 스프라이트가 카메라 정면을 바라보도록 유지
    if (this.hero?.root) this.hero.root.rotation.y = yaw;
    for (const ac of this.actors.values()) ac.root.rotation.y = yaw;
    for (const nc of this.npcActors.values()) nc.root.rotation.y = yaw;
    for (const gh of this.ghosts) if (gh?.root) gh.root.rotation.y = yaw;
    // 그림자 카메라를 주인공 주변에 맞춤 (텍셀 단위 스냅으로 떨림 방지)
    if (W.moon && W.moon.isDirectionalLight) {
      const L = W.moon, half = Math.max(19, Math.ceil(dist * th * cam.aspect * 1.25)), sc = L.shadow.camera;
      if (sc.right !== half) { sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.updateProjectionMatrix(); }
      const size = L.shadow.mapSize.x || 1024, texel = half * 2 / size;
      const fx = Math.round(this.camLook.x / texel) * texel, fz = Math.round(this.camLook.z / texel) * texel;
      L.target.position.set(fx, 0, fz); L.position.set(fx + W.moonDir.x, W.moonDir.y, fz + W.moonDir.z);
    }
    // 실제 깊이 기반 피사계 심도(DoF) 초점 및 장소별 파라미터 보간
    const heroMid = hp.clone().add(new THREE.Vector3(0, .9, 0));
    const camFwd = new THREE.Vector3(); cam.getWorldDirection(camFwd);
    const wantFocusDist = Math.max(2, heroMid.clone().sub(cam.position).dot(camFwd));
    const focusEase = 1 - Math.exp(-5.0 * dt);
    this.focusDist = snap ? wantFocusDist : THREE.MathUtils.lerp(this.focusDist || wantFocusDist, wantFocusDist, focusEase);
    const sp = heroMid.project(cam);
    const fy = (sp.y + 1) / 2;
    this.focusY = snap ? fy : THREE.MathUtils.lerp(this.focusY ?? fy, fy, ease);
    if (snap || !this.activeDof) {
      this.activeDof = { ...placeCam.dof };
    } else {
      const dk = 1 - Math.exp(-4.0 * dt);
      for (const k in placeCam.dof) this.activeDof[k] = THREE.MathUtils.lerp(this.activeDof[k], placeCam.dof[k], dk);
    }
    // 가림 페이드 (일반 가림 그룹 + 사냥터 InstancedMesh 개별 나무)
    this.occlusion?.update(dt, cam, hp, this.engine.q?.label === '저사양' || this.engine.q?.shadow === 'off', occCombat, this.pitch);
    return hp;
  }
}
