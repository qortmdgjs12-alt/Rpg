/* =========================================================
   HD-2D 기술 데모 — 진입점
   본편 js/data.js · js/assets.js (DATA, ASSETS) 를 그대로 불러와 재사용한다.
   설정과 직업별 진행은 hd2dDemo.v4 키 공간에 저장한다.
   ========================================================= */
/* global ASSETS, DATA */
import * as THREE from 'three';
import { ULT_CUTIN, ULT_REVEAL, visibleAwake } from './berserker.js';
import { createSim, jobInfo } from './sim.js';
import { PROFILE_KEY, LEGACY_KEY, createProgression, freshCharacter } from './progression.js';
import { MAPS, REGIONS, toL, toW } from './maps.js';
import { BUILDERS, animateWorld } from './world.js';
import { loadEnvironment, setSurfaceQuality, environmentStatus } from './environment.js';
import { Engine, PRESETS, summarize } from './engine.js';
import { WorldCache, WORLD_BUDGETS } from './world-cache.js';
import { AdaptiveQuality } from './adaptive-quality.js';
import { FX } from './fx.js';
import { FenriFX } from './fenri-fx.js';
import { View, CAMERA_PITCHES, HANMA_CANDIDATE_SHEETS, hanmaCandidateAvailable } from './view.js';
import { UI } from './ui.js';
import { resolveFpsDefaults } from './mobile-ux.js';
import { loadUIArt } from './ui-art.js';
import { Audio } from './audio.js';
import { SoundDirector, musicFor } from './sound-map.js';
import { Intro } from './intro.js';
import { U } from './shaders.js';
import { jobView } from './job-views.js';
import { baseTexture } from './sprites.js';
import * as TX from './textures.js';
import { Travel } from './travel.js';
import { configureHD } from './sprite-hd.js';
import { forestPosition } from './moonshade-forest/map-runtime.js';
import { npcDefinition } from './moonshade-forest/content.js';

const params = new URLSearchParams(location.search);
const slotKey = id => PROFILE_KEY + '.' + id;
const store = {
  load(key) { try { return JSON.parse(localStorage.getItem(key)) || null; } catch (e) { return null; } },
  write(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch (e) { return false; } },
};

const App = {
  near: null, busy: false, lab: params.get('lab') === '1',
  input: { keys: {}, jx: 0, jy: 0, hold: false },
  async boot() {
    if (await staleBuild()) return;
    const tag = document.getElementById('buildTag'); if (tag) tag.textContent = 'v' + (window.HD2D_BUILD || '?');
    const bar = document.getElementById('loadBar');
    const environment = Promise.all([loadEnvironment(), loadUIArt()]);
    await ASSETS.load(p => { bar.style.width = (p * 64).toFixed(0) + '%'; }, { version: window.HD2D_BUILD });
    await environment;
    this.environment = environmentStatus;
    if (environmentStatus.fallback.length) console.warn('HD-2D scenery fallback:', environmentStatus.fallback);
    const legacy = store.load(LEGACY_KEY), current = store.load(PROFILE_KEY);
    const preferences = current || legacy || {};
    const fpsDefaults = resolveFpsDefaults(preferences.settings, this.lab, params);
    this.save = {
      job: preferences.job || null, bench: preferences.bench || [],
      settings: { preset: guessPreset(), auto: false, sfx: true, hanmaLook: 'legacy', ...preferences.settings, ...fpsDefaults },
    };
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.save.settings.shake ??= !reduceMotion;
    this.save.settings.reduceFlash ??= reduceMotion;
    this.save.settings.cutin ??= !reduceMotion;
    this.cinema = document.getElementById('gwiwangCinema');
    this.cutin = document.getElementById('gwiwangCutin');
    this.gal = document.getElementById('gwiwangGal');
    const face = ASSETS.url('hd2d.gwiwang.cutin');
    if (face) document.getElementById('gwiwangFace').src = face;
    this.hasCutin = !!face;
    const askJob = !this.lab && !params.get('job') && !params.get('bench');
    this.pendingSelection = askJob;
    const wantJob = params.get('job') || this.save.job || 'hanma';
    this.save.job = jobInfo(wantJob)?.playableHere ? wantJob : 'hanma';
    if (params.get('q') && PRESETS[params.get('q')]) this.save.settings.preset = params.get('q');
    this.engine = new Engine(document.getElementById('gl'), document.getElementById('stage'));
    this.cache = new WorldCache();
    this.worlds = this.cache.worlds;
    this.adaptive = new AdaptiveQuality();
    this.fx = new FX(this.engine);
    this.fenriFX = new FenriFX(this.fx);
    configureHD({ maxTextureSize: this.engine.renderer.capabilities.maxTextureSize, on: this.save.settings.hdSprites !== false });
    this.view = new View(this.engine, this.fx);
    this.audio = new Audio(this);
    this.sound = new SoundDirector(this);
    this.intro = new Intro(this);
    // 첫 터치·키 입력에서 오디오 잠금 해제 (iOS Safari 자동재생 제한). 이미 해제됐으면 재개만 한다
    const unlock = () => { this.audio.unlock(); if (this.audio.ctx) this.sound.preloadJob(this.sim.job.id); };
    for (const t of ['pointerdown', 'keydown']) document.addEventListener(t, unlock, { capture: true, passive: true });
    // 첫 방문 = HD-2D v4 설정·직업 슬롯·v1 설정이 모두 없음 → 타이틀과 오프닝. 기존 사용자는 강제하지 않는다
    this.firstVisit = !current && !legacy && !['hanma', 'ironblood', 'arca', 'heukyeong'].some(id => localStorage.getItem(slotKey(id)));
    this.createCharacter(this.save.job);
    this.ui = new UI(this);
    this.ui.icons();
    this.ui.bindInput(this.sim);
    this.engine.onContextLost = () => {
      this.ui.releaseInput?.();
      this.cache.resetGraphics(this.world_, [...this.fx.cachedResources(), ...this.view.cachedResources()]);
      this.ui.toast('그래픽 연결을 복구하고 있어요.', 5000);
    };
    this.engine.onContextRestored = () => {
      this.engine.apply(this.engine.q, Object.values(this.worlds), true);
      this.adaptive.reset(performance.now());
      if (this.world_) this.warmWorld(this.world_);
      this.ui.toast('그래픽 연결을 복구했어요.');
    };
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        this.engine.resetStats();
        this.adaptive.reset(performance.now());
        this.last = performance.now();
      }
    });
    this.travel = new Travel(this);
    this.view.onStrike = () => this.audio.clang(true);
    this.view.userZoom = Math.max(1.3, Math.min(2, +(params.get('zoom') || this.save.settings.zoom || 1.7)));
    const urlPitch = this.lab ? params.get('pitch') : null;
    if (urlPitch) {
      this.view.userPitch = urlPitch === 'auto' ? 'auto' : Math.max(18, Math.min(52, +urlPitch || 40));
    } else if (this.save.settings.pitchManual && Number.isFinite(+this.save.settings.pitch)) {
      this.view.userPitch = Math.max(18, Math.min(52, +this.save.settings.pitch));
    } else {
      this.view.userPitch = 'auto';
    }
    const q = this.save.settings.preset === 'custom' ? { ...PRESETS.mid, ...(this.save.settings.custom || {}) } : PRESETS[this.save.settings.preset];
    setSurfaceQuality(q);
    this.engine.apply(q, []);
    this.fx.particleScale = this.engine.q.particles;
    if (this.save.job === 'hanma' && this.save.settings.hanmaLook === 'candidate') {
      await this.setHanmaLook('candidate', false);
    }
    this.toggleFps(this.save.settings.fps);
    this.preloadTextures();
    const requestedMap = this.lab ? params.get('map') : this.progress.character.map;
    const start = Object.hasOwn(MAPS, requestedMap) ? requestedMap : 'town';
    bar.style.width = '85%';
    await this.go(start, this.savedPosition(start), true);
    bar.style.width = '100%';
    document.getElementById('load').remove();
    this.last = performance.now(); requestAnimationFrame(t => this.frame(t));
    addEventListener('pagehide', () => this.progress?.checkpoint(true));
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.progress?.checkpoint(true); });
    if (this.lab && params.get('boss')) setTimeout(() => { this.sim.S.mons.forEach(m => { m.hp = 0; m.dead = 2.3; }); this.sim.dev.boss(); }, 300);
    const missingSheets = ['hero.arca', 'hero.arca_t', 'hero.heukyeong', 'hero.heukyeong_t'].filter(id => ASSETS.isTemp(id));
    if (missingSheets.length) {
      console.warn('HD-2D character asset fallback:', missingSheets);
      this.ui.toast('일부 전투 스프라이트를 불러오지 못했어요.', 3500);
    }
    if (askJob) {
      const forced = params.get('intro') === '1';
      if ((this.firstVisit && !this.audio.prefs.introSeen) || forced) {
        this.intro.title({ showIntroButton: false, onStart: () => this.playIntro(() => this.ui.openPicker()), onIntro: () => {} });
      } else this.ui.openPicker();
    }
    if (this.lab && params.get('bench')) setTimeout(() => this.bench(+params.get('bench') || 15), 1500);
    window.HD2D = this;
  },
  inspectSlot(id) {
    const c = store.load(slotKey(id));
    return c?.job === id && c.version === 1 && Number.isInteger(c.lv) && Array.isArray(c.inv) && c.eq && c.quests ? c : null;
  },
  createCharacter(id) {
    this.input.keys = {}; this.input.jx = this.input.jy = 0; this.input.hold = false;
    const character = !this.lab && this.inspectSlot(id) || freshCharacter(id);
    this.sim = createSim({ job: id, input: this.input, character: this.lab ? null : character,
      ultCd: Math.max(0, ((character.ultUntil || 0) - Date.now()) / 1000) });
    if (this.lab) character.lv = this.sim.S.lv;
    this.progress = createProgression(this.sim, character, (type, detail) => {
      if (type === 'dirty') this.ui?.refreshProgress();
      else this.sim.S.ev.push({ ...detail, type });
    }, c => {
      if (this.lab || this.pendingSelection || store.write(slotKey(c.job), c)) return true;
      this.ui?.toast('저장에 실패했어요. 브라우저 저장 공간을 확인해 주세요.');
      return false;
    });
    if (!this.lab) this.sim.attachProgression(this.progress);
  },
  savedPosition(map) {
    const c = this.progress.character, p = c.position;
    if (c.map !== map || !Number.isFinite(p?.x) || !Number.isFinite(p?.y)) return null;
    const position = [...toW(p.x, p.y), ['d', 'u', 'l', 'r'].includes(p.dir) ? p.dir : 'u'];
    if (map === 'moonwood') position.push(p.forest ?? 1);
    return position;
  },
  async setHanmaLook(look, notify = true) {
    const s = this.save.settings;
    s.hanmaLook = look;
    if (look === 'candidate' && !this.hanmaAssetsReady) {
      this.loadingHanma ??= this.loadHanmaSheets().finally(() => { this.loadingHanma = null; });
      const ready = await this.loadingHanma;
      if (s.hanmaLook !== look) return; // The player picked another appearance while the images loaded.
      if (!ready) {
        s.hanmaLook = 'legacy';
        if (notify) this.ui.toast('신규 격투가 외형을 불러오지 못해 기존 외형을 사용합니다.');
      }
    }
    this.view.hanmaCandidate = s.hanmaLook === 'candidate';
    this.persist();
  },
  async loadHanmaSheets() {
    const r = this.engine.renderer;
    if (r.capabilities.maxTextureSize < 2592) return false;
    try {
      await ASSETS.loadDeferred('gwiwang');
      if (!hanmaCandidateAvailable(r.capabilities.maxTextureSize)) return false;
      for (const k of HANMA_CANDIDATE_SHEETS) r.initTexture(baseTexture(ASSETS.get(k).img));
      this.hanmaAssetsReady = true;
      return true;
    } catch (e) {
      console.warn('HD-2D 귀왕 외형 로딩 실패', e);
      return false;
    }
  },
  preloadTextures() {
    const r = this.engine.renderer, job = this.sim.job.id;
    const hero = job === 'hanma' ? 'hero' : 'hero.' + job;
    for (const key of [hero, hero + '_t']) {
      const { img } = ASSETS.get(key);
      if (img) {
        const texture = baseTexture(img);
        this.cache.pin(texture);
        r.initTexture(texture);
      }
    }
    for (const texture of [TX.crack(), TX.crackGlow(), TX.softDot(), TX.petal(), TX.glow()]) {
      this.cache.pin(texture);
      r.initTexture(texture);
    }
  },
  async getWorld(id) {
    if (id === 'moonwood' && !this.cache.entries.has(id)) {
      try {
        const { loadMoonshadeWorld } = await import('./moonshade-forest/world-runtime.js');
        const W = await loadMoonshadeWorld(window.HD2D_BUILD);
        this.engine.applyWorld(W, true);
        return this.cache.get(id, () => W);
      } catch (err) {
        console.warn('Moonshade Forest assets:', err);
        this.ui.toast('달그림자 숲의 기본 지형을 불러왔어요.');
      }
    }
    return this.cache.get(id, () => {
      const W = BUILDERS[id]();
      this.engine.applyWorld(W, true);
      return W;
    });
  },
  trimWorlds() {
    this.cache.prune(this.world_, WORLD_BUDGETS[this.save.settings.preset] || WORLD_BUDGETS.mid);
  },
  warmWorld(W) {
    if (this.engine.contextLost) return;
    const { renderer, camera } = this.engine;
    try {
      if (!W.warmed) {
        this.fx.prewarm(W, renderer, camera, this.sim.H.x, this.sim.H.y);
        this.view.ghost(this.sim.H);
        W.warmed = true;
      }
      renderer.compile(W.scene, camera);
    } catch (e) { /* Some mobile drivers defer compilation until the first draw. */ }
  },
  async go(id, at, first, warm = false) {
    if (this.busy) return;
    this.busy = true;
    this.ui.cancelAim();
    const paused = this.sim.S.paused;
    this.sim.S.paused = true;
    try {
      if (!first) await fadeTo(this.ui, 1, .25);
      const previous = this.world_;
      const W = await this.getWorld(id), M = W.map;
      this.travel?.onMap();
      const matchingTerrain = at?.[3] === undefined || at[3] === (M.forest ? 2 : 1);
      const [x, y] = at && matchingTerrain ? toL(at[0], at[1]) : M.start;
      this.sim.setMap(M, x, y);
      if (!this.sim.validPosition(x, y)) [this.sim.H.x, this.sim.H.y] = M.start;
      if (at?.[2] && matchingTerrain) this.sim.H.dir = at[2];
      this.sim.clearExit();
      this.fenriFX.clear();
      this.view.setWorld(W, this.sim); this.fx.setScene(W); this.world_ = W;
      // Detach app-owned actors, particles and fade materials before evicting old regions.
      if (previous?.map.id === 'moonwood' && previous !== W) this.cache.remove('moonwood');
      this.trimWorlds();
      this.ui.clearWorldLabels(); this.ui.mapName(M); this.ui.bossBar(null);
      if (!warm) { this.travel?.visit(id); this.progress.checkpoint(true); this.persist(); }
      this.ui.refreshProgress();
      this.view.update(this.sim, 0, 0); this.view.updateCamera(this.sim, 1 / 60);
      W.updateForestVisibility?.(this.engine.camera, this.engine.q, this.engine.renderScale);
      this.warmWorld(W);
      if (!first) {
        await fadeTo(this.ui, 0, .3);
        this.ui.banner(M.name, M.sub);
      }
    } finally {
      this.ui.fade(0);
      this.sim.S.paused = paused;
      this.busy = false;
      this.engine.resetStats();
      this.adaptive.reset(performance.now());
    }
  },
  get world() { return this.world_; },
  /** 오프닝 재생 — 게임 상태를 바꾸지 않는다. 끝나면 after() */
  playIntro(after) {
    const S = this.sim.S, paused = S.paused;
    S.paused = true; this.ui.cancelAim();
    this.intro.play(() => {
      this.audio.setPref('introSeen', true);
      if (!this.ui.pickerOpen) S.paused = paused;
      after && after();
    });
  },
  replayIntro() {
    if (this.intro.active || this.busy) return;
    this.playIntro();
  },
  async setJob(id, mode) {
    if (!jobInfo(id)?.playableHere || this.busy) return;
    const slot = this.lab ? null : this.inspectSlot(id);
    if ((mode === 'new' && slot) || (mode === 'resume' && !slot)) return;
    if (id === this.sim.job.id) {
      this.pendingSelection = false; this.progress.checkpoint(true); this.persist(); this.ui.closePicker(); return;
    }
    if (!this.pendingSelection) this.progress.checkpoint(true);
    this.pendingSelection = false;
    this.createCharacter(id);
    this.save.job = id; this.persist();
    if (this.audio.ctx) this.sound.preloadJob(id);
    this.ui.closePicker(); this.ui.icons(); this.ui.awake(false);
    const map = this.progress.character.map;
    const start = Object.hasOwn(MAPS, map) ? map : 'town';
    await this.go(start, this.savedPosition(start));
    if (id === 'hanma' && this.save.settings.hanmaLook === 'candidate' && !this.hanmaAssetsReady) {
      await this.setHanmaLook('candidate');
    }
    this.ui.toast(`${this.sim.job.name} — ${this.sim.job.role}`);
  },
  press(k, point) {
    if (this.busy) return;
    if (this.ui.dlg) { if (k === 'I' || k === 'A') this.ui.dlgNext(); return; }
    if ('AQWER'.includes(k) && this.sim.S.map?.safe && !this.sim.S.paused && !this.sim.H.dead) {
      return this.ui.toast('마을과 실내는 안전 지역이라 공격할 수 없어요. 동쪽 문을 지나 옛 신전 폐허로 가세요.');
    }
    if (k === 'P') return this.sim.usePotion();
    this.sim.press(k, point);
  },
  interact(t) {
    if (!t) return;
    const S = this.sim.S;
    const open = o => {
      S.paused = true;
      this.ui.dialog({ ...o, onEnd: () => { S.paused = false; if (S.talking) S.talking.face = S.talking.faceBeforeTalk; S.talking = null; } });
    };
    if (t.kind === 'npc') {
      S.talking = t.npc;
      t.npc.faceBeforeTalk = t.npc.face;
      t.npc.face = this.sim.H.x < t.npc.x ? -1 : 1;
      if (npcDefinition(t.npc.kind)) return this.talkTo(t.npc.kind, open);
      return open({ name: t.npc.name, lines: t.npc.lines });
    }
    if (t.kind === 'enter') return this.go(t.obj.to);
    if (t.kind === 'read') return open({ name: '이정표', lines: [t.obj.text] });
    if (t.kind === 'forest') {
      const character = this.progress.character, saved = character.moonshade;
      const result = S.map.forest.interaction.interact(t.obj.id, forestPosition(S.map, this.sim.H.x, this.sim.H.y), saved);
      if (result.status === 'objective') {
        if (this.progress.quest.on('interact', t.obj.id, { region: S.map.id })) {
          this.progress.checkpoint(true);
          return this.ui.toast(t.obj.label + ' 완료');
        }
        return this.ui.toast('관련 의뢰가 없거나 이미 확인한 곳이에요.');
      }
      if (result.event) {
        character.moonshade = result.state;
        if (!this.progress.checkpoint(true)) { character.moonshade = saved; return; }
      }
      return this.ui.toast({ discovered: '숨겨진 동굴을 발견했어요.', opened: '보물상자를 열었어요.',
        'already-used': t.obj.id === 'hidden-cave' ? '이미 조사한 동굴이에요.' : '이미 열어 본 상자예요.',
        hidden: '동굴 입구를 먼저 조사해 보세요.', unreachable: '조금 더 가까이 다가가세요.' }[result.status]);
    }
    if (t.kind === 'tablet') {
      if (S.boss && !S.boss.dead) return this.ui.toast('펜리와의 전투가 진행 중이에요');
      return open({ name: '갈라진 석판', lines: ['늑대왕의 이름이 새겨진 석판이다. 붉은 빛이 맥박친다.'], choices: [
        { label: '늑대 무리를 다시 부른다', fn: () => this.go('ruins', [0, 8.2, 'u']) },
        { label: '그만둔다' }] });
    }
  },
  /** v4.4.5 마을 남문 여행 안내: 레벨로 열린 사냥터만 걸어서 처음 발견할 수 있다. 취소하면 문 안쪽으로 한 걸음 물러난다 */
  regionGate() {
    const S = this.sim.S, H = this.sim.H, lv = this.progress.character.lv;
    const back = () => { if (!S.exitReq) return; if (S.map?.id === 'town' && !this.busy) { H.y -= 26; H.vx = H.vy = 0; } this.sim.clearExit(); };
    S.paused = true;
    const choices = REGIONS.map(R => {
      const open = lv >= R.unlock, seen = this.travel.visited.includes(R.id);
      return { label: `${R.name} · Lv.${R.level[0]}–${R.level[1]}${open ? seen ? ' · 방문함' : ' · 처음 가는 길' : ' · Lv.' + R.unlock + ' 필요'}`,
        fn: () => { if (!open) { this.ui.toast(`${R.name}은(는) Lv.${R.unlock}부터 갈 수 있어요`); back(); return; } this.go(R.id); } };
    });
    choices.push({ label: '마을로 돌아간다', fn: back });
    this.ui.dialog({ name: '남문 이정표', sub: '사냥터 길', lines: ['남쪽 길은 숲과 늪, 광산과 설산으로 갈라진다. 어느 길로 갈까?'], choices,
      onEnd: () => { S.paused = false; back(); } });
  },
  talkTo(id, open) {
    const n = npcDefinition(id), { quest, definitions } = this.progress;
    quest.on('talk', id);
    const choices = quest.forNpc(id).map(({ id: q, kind }) => ({
      label: definitions[q].title + ' · ' + { turnin: '완료 보고', offer: '새 의뢰', active: '진행 중' }[kind],
      fn: () => this.ui.openProgress('quest', { id: q, kind }),
    }));
    if (n.forge) choices.push({ label: '강화 · 제작 · 분해', fn: () => this.ui.openProgress('forge') });
    if (n.shop) choices.push({ label: '물품 구매 · 장비 판매', fn: () => this.ui.openProgress('shop', { shop: n.shop }) });
    if (choices.length) choices.push({ label: '대화 마치기' });
    open({ name: n.name, sub: n.bld, portrait: ASSETS.url(n.portrait), lines: [n.hello], choices: choices.length ? choices : null });
  },
  handleEvents() {
    const S = this.sim.S, ui = this.ui, fx = this.fx;
    for (const e of S.ev) {
      if (!this.fenriFX.event(e)) fx.onEvent(e, this.view);
      this.sound.event(e);   // v4.4: 이벤트당 효과음 하나 (파일 우선, 실패 시 기존 합성음)
      switch (e.type) {
        case 'num': ui.num(e); break;
        case 'label': ui.label(e); break;
        case 'toast': ui.toast(e.text); break;
        case 'banner': ui.banner(e.title, e.sub, e.kind || (e.title === '늑대왕 펜리 처치' ? 'landmark' : '')); break;
        case 'bossbar': ui.bossBar(e.m); break;
        case 'awake': ui.awake(e.on); break;
        case 'interact': this.interact(e.target); break;
        case 'exit': if (this.busy) break; if (e.exit.to === 'regions') this.regionGate(); else this.go(e.exit.to, [...e.exit.at, e.exit.dir || 'u']); break;
        case 'death': {
          const sim = this.sim;
          setTimeout(() => {
            if (this.sim !== sim) return;
            ui.deathScreen(true, () => { sim.revive(); ui.bossBar(null); if (!this.lab) this.go('town'); });
          }, 700);
          break;
        }
        case 'ghost': this.view.ghost(this.sim.H, Number.isFinite(e.x) ? e : undefined); break;
        case 'shadowFx':
          if (e.kind === 'clone') this.view.ghost(this.sim.H, e);
          break;
        case 'job': ui.icons(); break;
        case 'heal': ui.refreshProgress(); ui.num({ x: e.x, y: e.y, h: 70, v: e.v, tier: -2 }); break;
        case 'ultCooldown':
          this.progress.character.ultUntil = Date.now() + e.seconds * 1000; this.progress.checkpoint(true); break;
        case 'berserkImpact':
          if (e.kind === 'gal') {
            this.galUntil = performance.now() + 460;
            this.gal.hidden = false;
            this.gal.classList.toggle('steady', this.save.settings.reduceFlash);
          }
          break;
        case 'loot': if (e.legend) ui.banner('전설 장비 획득', e.name, 'landmark'); else ui.toast('획득 · ' + e.name); break;
      }
    }
    S.ev.length = 0;
  },
  updateCinematic(now) {
    const { H, job } = this.sim, { shake, cutin, reduceFlash } = this.save.settings;
    const active = job.id === 'hanma' && !H.dead && H.action?.key === 'R' && H.t < ULT_REVEAL;
    const cut = active && cutin && this.hasCutin && H.t >= ULT_CUTIN[0] && H.t < ULT_CUTIN[1];
    const veil = active ? H.hitDone ? .22 * Math.max(0, (ULT_REVEAL - H.t) / .21) : cut ? .71 : .31 : 0;
    this.cinema.hidden = !active;
    this.cinema.style.setProperty('--veil', veil * (reduceFlash ? .69 : 1));
    this.cutin.hidden = !cut;
    if (!this.gal.hidden && (now >= this.galUntil || job.id !== 'hanma' || H.dead || this.busy)) this.gal.hidden = true;
    this.audio.duck(active);
    return shake;
  },
  frame(now) {
    requestAnimationFrame(t => this.frame(t));
    const ms = now - this.last, el = Math.max(0, Math.min(.1, ms / 1000));
    this.last = now;
    const covered = this.intro.active || !!this.intro.titleEl?.isConnected;
    if (this.sim.H) this.audio.music(this.intro.active ? 'intro' : covered || this.ui.pickerOpen ? 'title' : musicFor(this));
    if (!this.sim.H || this.ui.pickerOpen || covered || this.engine.contextLost) return;
    if (this.autopilot) this.autopilot(el);
    this.sim.S.settings.shake = this.save.settings.shake;
    this.fx.reduced = this.save.settings.reduceFlash;
    this.travel.tick(el);
    this.sim.advance(el); this.handleEvents();
    const shake = this.updateCinematic(now);
    if (!this.lab && !this.busy) this.progress.tick();
    this.near = this.sim.S.paused ? null : this.sim.nearInteract();
    const t = now / 1000; U.time.value = t;
    const W = this.world_;
    this.view.update(this.sim, el, t);
    this.fenriFX.update(this.sim.S, this.view);
    const hp = this.view.updateCamera(this.sim, el, shake);
    W.updateForestVisibility?.(this.engine.camera, this.engine.q, this.engine.renderScale);
    animateWorld(W, t, el, hp);
    this.fx.syncDynamic(this.sim, this.view);
    this.fx.update(el, this.sim);
    const g = this.engine.grade.uniforms;
    const awake = visibleAwake(this.sim.H), flash = this.fx.flash * (this.fx.reduced ? .22 : 1);
    const camCfg = this.sim.S.map.cam;
    const dof = this.view.activeDof;
    g.uFocus.value = this.view.focusY ?? .5;
    g.uFocusDist.value = this.view.focusDist ?? 18;
    g.uNearBand.value = dof?.nearBand ?? camCfg.dofNearBand ?? 2.2;
    g.uNearRamp.value = dof?.nearRamp ?? camCfg.dofNearRamp ?? 6.2;
    g.uFarBand.value = dof?.farBand ?? camCfg.dofFarBand ?? 8.5;
    g.uFarRamp.value = dof?.farRamp ?? camCfg.dofFarRamp ?? 19.0;
    g.uNearBlur.value = dof?.nearBlur ?? camCfg.dofNearBlur ?? 1.05;
    g.uFarBlur.value = dof?.farBlur ?? camCfg.dofFarBlur ?? .42;
    g.uBand.value = dof?.band ?? camCfg.dofBand ?? (this.ui.land ? .38 : .34);
    g.uBlur.value = dof?.blur ?? camCfg.dofBlur ?? .32;
    const look = W.look;
    const dynExp = look ? (this.view.camDyn?.exposureMul ?? 1) : 1;
    const dynSat = look ? (this.view.camDyn?.satMul ?? 1) : 1;
    const exp = (look?.exposure ?? 1.4) * dynExp;
    if (this.engine.renderer.toneMappingExposure !== exp) {
      this.engine.renderer.toneMappingExposure = exp;
      g.toneMappingExposure.value = exp;
    }
    g.uSat.value = (look?.sat ?? 1.04) * dynSat;
    g.uVibrance.value = look?.vibrance ?? 0;
    g.uVig.value = look?.vig ?? .55;
    g.uProtectCenterFg.value = look?.protectCenterFg ? 1 : 0;
    g.uTiltShift.value = look?.tiltShift ? 1 : 0;
    if (look?.lift) g.uLift.value.set(...look.lift);
    else g.uLift.value.set(.006, .006, .008);
    if (look?.shadowTint) g.uShadowTint.value.set(...look.shadowTint);
    else g.uShadowTint.value.set(.97, .99, 1.03);
    if (look?.highlightTint) g.uHighlightTint.value.set(...look.highlightTint);
    else g.uHighlightTint.value.set(1.04, 1.0, .94);
    g.uAwakeCol.value.set(...jobView(this.sim.job.id).edge);
    g.uDark.value = this.sim.S.dark;
    g.uAwake.value += ((awake ? 1 : 0) - g.uAwake.value) * Math.min(1, el * 4);
    g.uFlash.value = flash * .35;
    this.engine.bloomStrength = (look?.bloomStrength ?? .33) + flash * .9 + (awake ? .1 : 0);
    this.engine.bloomThreshold = look?.bloomThreshold ?? .9;
    this.engine.bloomRadius = look?.bloomRadius ?? .4;
    if (W.barrier) W.barrier.material.opacity += ((this.sim.S.gateClosed ? .55 : 0) - W.barrier.material.opacity) * Math.min(1, el * 4);
    if (W.rune) W.rune.mat.opacity = this.sim.S.boss && !this.sim.S.boss.dead ? .9 + Math.sin(t * 6) * .1 : .45;
    this.engine.render(W.scene);
    if (!this.busy && !this.sim.S.paused) this.engine.tick(ms);
    this.ui.tick(this.sim, el);
    if (this.benchRec) this.benchRec.push(ms);
    this.fpsT = (this.fpsT || 0) + el;
    if (this.fpsT > .5) {
      this.fpsT = 0; const st = this.engine.stats(120);
      this.trimWorlds();
      if (this.save.settings.fps) this.ui.fps(st, this.engine);
      this.autoQuality(st);
    }
  },
  setAutoQuality(on) {
    this.save.settings.auto = on;
    this.resetAutoQuality();
    this.persist();
  },
  resetAutoQuality() {
    this.adaptive.scale = 1;
    this.adaptive.reset(performance.now());
    this.engine.setRenderScale(1);
    this.updateParticleScale();
  },
  updateParticleScale() {
    for (const W of Object.values(this.worlds)) {
      for (const p of W.particles) if (p.material.uniforms.uPR) p.material.uniforms.uPR.value = this.engine.pixelRatio;
    }
  },
  autoQuality(st) {
    if (!this.save.settings.auto || this.benchRec || this.busy || this.sim.S.paused || document.hidden) return;
    const target = this.save.settings.preset === 'high' ? 60 : 30;
    const scale = this.adaptive.sample(st, performance.now(), target);
    if (scale !== this.engine.renderScale) {
      this.engine.setRenderScale(scale);
      this.updateParticleScale();
    }
  },
  setPreset(k) { this.applyQuality(PRESETS[k], k); },
  applyQuality(q, preset) {
    this.save.settings.preset = preset;
    this.resetAutoQuality();
    setSurfaceQuality(q);
    this.engine.apply(q, Object.values(this.worlds));
    this.cache.refresh();
    this.trimWorlds();
    this.engine.resetStats();
    this.fx.particleScale = this.engine.q.particles;
    if (preset === 'custom') this.save.settings.custom = { ...this.engine.q, label: '사용자' };
    this.persist();
  },
  performanceStats() {
    const { renderer, q, renderScale } = this.engine;
    const cache = this.cache.stats(), post = this.engine.postStats();
    const ambientParticles = (this.world_?.particles || []).reduce((count, p) =>
      count + (p.visible ? p.geometry.drawRange.count : 0), 0);
    return { ...this.engine.stats(120), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
      ...renderer.info.memory, worlds: cache.worlds, renderTargets: cache.targets + post.count,
      estimatedBytes: cache.estimatedBytes + post.estimatedBytes,
      quality: this.save.settings.preset === 'custom' ? '사용자' : q.label, renderScale,
      particles: this.fx.particleCount + ambientParticles, effects: this.fx.effectCount + this.fenriFX.warnings.size + (this.sim.S.shots?.length || 0) };
  },
  /** 시야 배율 (근 1.3 · 기본 1.7 · 원 2.0). 데모 설정에만 저장 */
  setZoom(z) {
    z = Math.max(1.3, Math.min(2.0, +z || 1.7)); this.view.userZoom = z;
    this.save.settings.zoom = +z.toFixed(2); clearTimeout(this._zt); this._zt = setTimeout(() => this.persist(), 300);
    const v = document.getElementById('zoomV'); if (v) v.textContent = z.toFixed(2) + '×';
  },
  setPitch(pitch) {
    if (pitch === 'auto' || pitch === null || pitch === undefined) {
      this.view.userPitch = 'auto';
      this.save.settings.pitch = 'auto';
      this.save.settings.pitchManual = false;
      this.persist();
      return;
    }
    const num = +pitch;
    if (!Number.isFinite(num) || num < 18 || num > 52) return;
    this.view.userPitch = this.save.settings.pitch = num;
    this.save.settings.pitchManual = true;
    this.persist();
  },
  toggleFps(v) {
    if (v === undefined) v = !this.save.settings.fps;
    this.save.settings.fps = v;
    document.getElementById('fpsBox').hidden = !v;
    if (v && this.ui && this.engine) {
      const st = this.engine.stats(120);
      if (st) this.ui.fps(st, this.engine);
    }
    this.persist();
  },
  persist() { if (!this.lab && !this.pendingSelection) store.write(PROFILE_KEY, this.save); },
  onResize(W = 390, H = 844, scale = 1) {
    if (!this.engine) return;
    this.engine.maxDpr = Math.min(2, scale * (window.devicePixelRatio || 1));
    this.engine.setPixelRatio(); this.engine.resize(W, H);
    this.updateParticleScale();
  },
  /** 성능 측정: 자동 조작(이동·공격·스킬)으로 N초간 프레임 시간을 기록 */
  bench(sec = 15) {
    return new Promise(res => {
      const S = this.sim.S, IN = S.input; let t = 0, nextA = 0, nextS = 1.2; const keys = ['Q', 'E', 'W', 'R'];
      this.ui.toast(`성능 측정 중… ${sec}초`, 1500);
      this.benchRec = []; S.godMode = true;
      this.autopilot = dt => {
        t += dt; const a = t * .9; IN.jx = Math.cos(a) * .9; IN.jy = Math.sin(a * 1.3) * .9;
        if (!S.map.safe) { if (t > nextA) { nextA = t + .35; this.sim.press('A'); } if (t > nextS) { nextS = t + 1.6; this.sim.press(keys[(Math.random() * keys.length) | 0]); } }
        if (t >= sec) {
          this.autopilot = null; IN.jx = IN.jy = 0; S.godMode = false;
          const rec = this.benchRec.slice(30); this.benchRec = null;
          const r = summarize(rec);
          const gl = this.engine.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
          Object.assign(r, { job: this.sim.job.id, orient: this.ui.land ? 'landscape' : 'portrait', map: S.map.name, label: this.save.settings.preset === 'custom' ? '사용자' : this.engine.q.label, preset: this.save.settings.preset, pr: +this.engine.pixelRatio.toFixed(2), w: Math.round(this.ui.W * this.engine.pixelRatio), h: Math.round(this.ui.H * this.engine.pixelRatio),
            gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown', calls: this.engine.renderer.info.render.calls, tris: this.engine.renderer.info.render.triangles, at: new Date().toISOString().slice(0, 16).replace('T', ' ') });
          this.save.bench = (this.save.bench || []).concat([r]).slice(-20); this.persist();
          window.__bench = r; console.log('[HD2D bench]', JSON.stringify(r));
          this.ui.toast(`평균 ${r.avgFps.toFixed(1)} FPS · 1% ${r.low1Fps.toFixed(1)} · p95 ${r.p95Ms.toFixed(1)}ms`, 4000);
          res(r);
        }
      };
    });
  },
};
/** GitHub Pages 는 파일을 약 10분 캐시한다. 배포 직후 옛 HTML·모듈이 섞이지 않도록
    version.json(캐시 없이)과 페이지의 빌드 번호를 비교해 다르면 한 번만 새 주소로 다시 연다. */
async function staleBuild() {
  const url = new URL('hd2d/version.json', document.baseURI);
  url.searchParams.set('t', Date.now());
  let build;
  try {
    const r = await fetch(url, { cache: 'no-store' });
    if (r.ok) ({ build } = await r.json());
  } catch { return false; } // Offline play can continue with the current release.
  const mine = window.HD2D_BUILD;
  if (!/^\d+\.\d+\.\d+$/.test(build) || build.localeCompare(mine, 'en', { numeric: true }) <= 0) return false;
  const next = new URL(location.href);
  const attempts = next.searchParams.get('_v') === build ? Number(next.searchParams.get('_refresh') || 0) : 0;
  next.searchParams.set('_v', build);
  next.searchParams.set('_refresh', attempts + 1);
  next.searchParams.set('_ts', Date.now());
  if (attempts < 2) location.replace(next);
  else {
    const message = document.getElementById('load');
    const retry = document.createElement('a');
    retry.textContent = '최신 버전 다시 불러오기';
    retry.href = next.href;
    message.replaceChildren(document.createTextNode('새 버전을 배포하는 중입니다. 잠시 뒤 다시 연결해 주세요.'), retry);
  }
  return true;
}
function guessPreset() {
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  return mobile ? 'mid' : 'high';
}
function fadeTo(ui, v, dur) {
  return new Promise(res => { const el = document.getElementById('fade'); el.style.transition = `opacity ${dur}s`; requestAnimationFrame(() => { el.style.opacity = v; setTimeout(res, dur * 1000 + 30); }); });
}
App.boot().catch(e => { console.error(e); const l = document.getElementById('load'); if (l) l.innerHTML = `<div style="color:#e06a5a;padding:20px;text-align:center">데모를 불러오지 못했습니다<br><small>${String(e.message || e)}</small></div>`; });

