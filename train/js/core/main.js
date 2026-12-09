import * as THREE from 'three';
import { WORLD_BUDGETS, WorldCache } from '../../../hd2d/js/world-cache.js';
import { bindIntent, EMPTY_INTENT } from '../input/intent.js';
import { loadStandIn } from '../loader/ironblood.js';
import { loadCarFromManifest } from '../loader/lounge.js';
import { createClock, DT } from '../sim/clock.js';
import { createLoungeSim, interpolatePlayer, TARGET } from '../sim/lounge.js';
import { captureFrame, carCoverage, screenBox } from './capture.js';
import { createMetrics, measureIntervals } from './metrics.js';
import { parseOptions, QUALITY } from './options.js';
import { createTrainCameraController } from '../camera/train-camera.js';
import { createLounge } from './stage.js';
import { applyLoungeLook } from '../render/lounge-look.js';
import { applyStoryDiorama } from '../render/story-diorama.js';
import { createCombatFxLayer } from '../fx/combat-fx.js';

const status = document.querySelector('#status');

async function start() {
  const options = parseOptions(location.search);
  const versionUrl = new URL('../../version.json', import.meta.url);
  const versionResponse = await fetch(versionUrl);
  if (!versionResponse.ok) throw new Error('Missing train version');
  const { version: build } = await versionResponse.json();

  const cache = new WorldCache();
  const [{ car, assets: lounge }, standIn] = await Promise.all([
    loadCarFromManifest({ carId: options.carId, mode: options.mode }),
    loadStandIn(),
  ]);
  const sim = createLoungeSim(car, options.seed, lounge.footprints);
  const primaryTarget = sim.S.boss ?? sim.S.enemies[0] ?? TARGET;
  const world = cache.get(car.id, () => createLounge(lounge, primaryTarget));
  const { scene, marker } = world;
  standIn.root.visible = options.hero;
  scene.add(standIn.root);

  const stage = document.querySelector('#stage');
  const input = bindIntent(document.querySelector('#touch-stick'), document.querySelector('#actions'), stage);
  const shot = captureFrame(options.capture, options.time);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const view = createTrainCameraController({ ...options, shake: { reduced: reducedMotion.matches } }, car, shot);
  reducedMotion.addEventListener('change', event => { view.profile.shake.reduced = event.matches; });

  const viewport = document.querySelector('#viewport');
  const quality = document.querySelector('#quality');
  const overlay = document.querySelector('#metrics');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  viewport.append(renderer.domElement);
  const metrics = createMetrics(renderer, scene);
  // ?look=1 옵트인: 임시 스테이지 조명을 걷어내고(합계 라이트 ≤ 3 유지) 라운지 룩(또는 ?diorama=1 스토리 디오라마) + 전투 FX를 붙인다.
  let look = null;
  let diorama = null;
  let fx = null;
  if (options.look) {
    for (const light of scene.children.filter(child => child.isLight)) scene.remove(light);
    if (options.diorama && car.tier === 'story') {
      diorama = await applyStoryDiorama(scene, renderer, lounge, {
        car, options, preset: options.preset, reducedMotion: reducedMotion.matches, shot,
      });
    } else {
      look = applyLoungeLook(scene, renderer, lounge.scene, { preset: options.preset, reducedMotion: reducedMotion.matches });
    }
    fx = createCombatFxLayer(scene, { reducedMotion: reducedMotion.matches });
  }
  const clock = createClock(dt => sim.step(dt, options.fixedTime ? EMPTY_INTENT : input.consume()));
  const events = [];
  let hitFlashUntil = 0;
  let preset = options.preset;
  let previous;
  let lastOverlay = -Infinity;
  let rafId = null;
  let contextLost = false;
  let contextRestoredCount = 0;

  function render(dt = 0) {
    if (contextLost) return;
    const batch = sim.S.ev.splice(0);
    fx?.consume(batch, dt, { reducedMotion: reducedMotion.matches });
    look?.update(dt);
    for (const event of batch) {
      events.push(event.type);
      if (events.length > 32) events.shift();
      if (event.type === 'hit') hitFlashUntil = clock.tick + 9;
    }
    const alpha = options.fixedTime ? 1 : clock.alpha;
    const renderPlayer = options.fixedTime ? sim.S.player : interpolatePlayer(sim.S, alpha);
    const renderTime = options.fixedTime ? clock.tick * DT : Math.max(0, (clock.tick - 1 + alpha) * DT);
    standIn.draw({ ...sim.S, player: renderPlayer }, renderTime);
    marker.material.color.setHex(hitFlashUntil > clock.tick ? 0xffd491 : 0xb3a278);
    marker.scale.setScalar(0.96 + 0.08 * Math.sin(renderTime * 2));
    if (diorama) {
      diorama.update(dt, renderPlayer, { reducedMotion: reducedMotion.matches, fixedTime: options.fixedTime });
      diorama.render();
    } else {
      const { hideNearwallUpper } = view.frame(renderPlayer, dt);
      for (const node of lounge.upperWall) node.visible = !hideNearwallUpper;
      renderer.render(scene, view.camera);
    }
  }

  function resize() {
    if (contextLost) return;
    const w = Math.max(1, viewport.clientWidth);
    const h = Math.max(1, viewport.clientHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * QUALITY[preset].resScale);
    renderer.setSize(w, h, false);
    view.resize(w, h);
    diorama?.resize(w, h, renderer.getPixelRatio());
    render();
  }

  function setQuality(name) {
    if (!Object.hasOwn(QUALITY, name)) return;
    preset = quality.value = name;
    look?.setQuality(name);
    diorama?.setQuality(name);
    cache.prune(world, WORLD_BUDGETS[name]);
    metrics.clear();
    resize();
    showMetrics();
  }

  function showMetrics() {
    if (!options.metrics || contextLost) return;
    const m = metrics.report(preset);
    const fps = m.fpsP50 === null ? '— FPS' : m.fpsP50.toFixed(1) + ' FPS';
    overlay.textContent = preset.toUpperCase() + ' · ' + m.env.renderer + '\n' +
      (options.fixedTime ? '고정 캡처' : fps) + ' · ' + m.drawCalls + ' draws\n' + m.env.res.join(' × ');
  }

  function scheduleFrame() {
    if (options.fixedTime || contextLost || rafId !== null) return;
    rafId = requestAnimationFrame(frame);
  }

  function frame(now) {
    rafId = null;
    if (contextLost) return;
    const dt = previous === undefined ? 0 : Math.min((now - previous) / 1000, 0.25);
    if (previous !== undefined) {
      clock.advance((now - previous) / 1000);
      metrics.add(now - previous);
    }
    previous = now;
    render(dt);
    if (now - lastOverlay >= 250) {
      showMetrics();
      lastOverlay = now;
    }
    scheduleFrame();
  }

  renderer.domElement.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    contextLost = true;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    previous = undefined;
    metrics.clear();
    status.textContent = 'WebGL 컨텍스트가 손실되었습니다. 복구하는 중입니다…';
    status.hidden = false;
  });

  renderer.domElement.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    contextRestoredCount += 1;
    previous = undefined;
    scene.traverse(obj => {
      if (!obj.isMesh || !obj.material) return;
      for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
        mat.needsUpdate = true;
      }
    });
    status.hidden = true;
    resize();
    showMetrics();
    scheduleFrame();
  });

  for (let i = 0; i < Math.round(options.time / DT); i++) clock.advance(DT);
  if (shot) {
    const { x, z, dir = 'r', moving = false } = shot;
    Object.assign(sim.S.player, { x, z, dir, moving });
    Object.assign(sim.S.prevPlayer, { x, z });
  }
  overlay.hidden = !options.metrics;
  quality.addEventListener('change', () => setQuality(quality.value));
  new ResizeObserver(resize).observe(viewport);
  setQuality(preset);
  status.hidden = true;
  Object.defineProperty(window, '__trainCapture', {
    get() {
      const w = viewport.clientWidth;
      const h = viewport.clientHeight;
      const activeCam = diorama ? diorama.camera : view.camera;
      const activeTarget = diorama ? diorama.target : view.target;
      const activeVh = diorama ? diorama.vh : view.vh;
      const activePitch = diorama ? diorama.pitchDeg : options.pitch;
      const base = {
        build,
        camera: { mode: options.mode, pitchDeg: activePitch, proj: diorama ? 'persp' : options.projection,
          fov: activeCam.isPerspectiveCamera ? activeCam.fov : null, vh: activeVh,
          pos: activeCam.position.toArray(), target: activeTarget.toArray() },
        viewport: { w, h, dpr: devicePixelRatio },
        heroScreenBox: screenBox(standIn.corners(), activeCam, w, h),
        ...carCoverage(car, activeCam, w, h),
        time: clock.tick * DT, seed: options.seed,
      };
      if (diorama) {
        base.dioramaPose = diorama.getPose();
        base.p1 = diorama.measureP1(w, h);
      }
      return base;
    },
  });
  window.NightExpress = Object.freeze({
    revision: THREE.REVISION,
    metrics: () => metrics.report(preset),
    diorama: diorama ? Object.freeze({
      getPose: diorama.getPose,
      setRoofPanelVisible: diorama.setRoofPanelVisible,
      isRoofPanelVisible: diorama.isRoofPanelVisible,
      measureP1: diorama.measureP1,
      stats: diorama.stats,
      npcAnchors: diorama.npcAnchors,
    }) : null,
    async measure() {
      if (options.fixedTime) throw new Error('Measure the live scene without capture or t');
      const startPreset = preset;
      const startSize = metrics.report(preset).env.res.join('x');
      const samples = await measureIntervals(3000, 10000);
      const report = metrics.report(preset, samples);
      if (startPreset !== preset || startSize !== report.env.res.join('x')) {
        throw new Error('The viewport or preset changed during measurement');
      }
      return { ...report, warmupMs: 3000, sampleMs: 10000 };
    },
    snapshot: () => ({
      ...options, preset, tick: clock.tick, alpha: options.fixedTime ? 1 : clock.alpha,
      carId: car.id, tier: car.tier, contextLost, contextRestoredCount,
      simulation: {
        ...sim.S.player,
        targetHp: sim.S.targetHp,
        action: sim.S.action,
        cooldowns: { ...sim.S.cooldowns },
        ticks: sim.ticks,
      },
      look: Boolean(look || diorama), velvetPatchedCount: diorama ? diorama.stats().velvetPatchedCount : (look?.velvetPatchedCount ?? 0),
      realtimeLights: diorama ? diorama.stats().realtimeLightCount : (look ? look.lighting.realtimeLightCount : null),
      fx: fx ? fx.stats() : null,
      cacheWorlds: cache.stats().worlds, events: [...events],
    }),
  });
  scheduleFrame();
}

start().catch(error => {
  status.textContent = '라운지를 시작할 수 없습니다. 객차 파일과 WebGL 2 환경을 확인하세요.';
  console.error(error);
});
