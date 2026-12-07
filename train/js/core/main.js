import * as THREE from 'three';
import { WORLD_BUDGETS, WorldCache } from '../../../hd2d/js/world-cache.js';
import { bindIntent, EMPTY_INTENT } from '../input/intent.js';
import { loadStandIn } from '../loader/ironblood.js';
import { createClock, DT } from '../sim/clock.js';
import { createLoungeSim, TARGET } from '../sim/lounge.js';
import { createMetrics } from './metrics.js';
import { fixtureFor, parseOptions, QUALITY } from './options.js';
import { createFixtureCamera, createLounge } from './stage.js';

const status = document.querySelector('#status');

async function start() {
  const options = parseOptions(location.search);
  const car = fixtureFor(options.mode);
  const sim = createLoungeSim(car, options.seed);
  const cache = new WorldCache();
  const world = cache.get(car.id, () => createLounge(car, options.seed, TARGET));
  const { scene, marker } = world;
  const standIn = await loadStandIn();
  scene.add(standIn.root);
  const input = bindIntent(document.querySelector('#touch-stick'), document.querySelector('#actions'));
  const view = createFixtureCamera(options.mode, options.pitch);
  const viewport = document.querySelector('#viewport');
  const quality = document.querySelector('#quality');
  const overlay = document.querySelector('#metrics');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  viewport.append(renderer.domElement);
  const metrics = createMetrics(renderer, scene);
  const clock = createClock(dt => sim.step(dt, options.fixedTime ? EMPTY_INTENT : input.consume()));
  const events = [];
  let hitFlashUntil = 0;
  let preset = options.preset;
  let previous;
  let lastOverlay = -Infinity;

  function render() {
    for (const event of sim.S.ev.splice(0)) {
      events.push(event.type);
      if (events.length > 32) events.shift();
      if (event.type === 'hit') hitFlashUntil = clock.tick + 9;
    }
    standIn.draw(sim.S, clock.tick * DT);
    view.frame(sim.S.player);
    marker.material.color.setHex(hitFlashUntil > clock.tick ? 0xffd491 : 0xb3a278);
    marker.scale.setScalar(0.96 + 0.08 * Math.sin(clock.tick * DT * 2));
    renderer.render(scene, view.camera);
  }

  function resize() {
    const w = Math.max(1, viewport.clientWidth);
    const h = Math.max(1, viewport.clientHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * QUALITY[preset].resScale);
    renderer.setSize(w, h, false);
    view.resize(w, h);
    render();
  }

  function setQuality(name) {
    if (!Object.hasOwn(QUALITY, name)) return;
    preset = quality.value = name;
    cache.prune(world, WORLD_BUDGETS[name]);
    metrics.clear();
    resize();
    showMetrics();
  }

  function showMetrics() {
    if (!options.metrics) return;
    const m = metrics.report(preset);
    const fps = m.fpsP50 === null ? '— FPS' : m.fpsP50.toFixed(1) + ' FPS';
    overlay.textContent = preset.toUpperCase() + ' · ' + m.env.renderer + '\n' +
      (options.fixedTime ? '고정 캡처' : fps) + ' · ' + m.drawCalls + ' draws\n' + m.env.res.join(' × ');
  }

  function frame(now) {
    if (previous !== undefined) {
      clock.advance((now - previous) / 1000);
      metrics.add(now - previous);
    }
    previous = now;
    render();
    if (now - lastOverlay >= 250) {
      showMetrics();
      lastOverlay = now;
    }
    requestAnimationFrame(frame);
  }

  for (let i = 0; i < Math.round(options.time / DT); i++) clock.advance(DT);
  overlay.hidden = !options.metrics;
  quality.addEventListener('change', () => setQuality(quality.value));
  new ResizeObserver(resize).observe(viewport);
  setQuality(preset);
  status.hidden = true;
  window.NightExpress = Object.freeze({
    revision: THREE.REVISION,
    metrics: () => metrics.report(preset),
    clearMetrics: () => metrics.clear(),
    snapshot: () => ({
      ...options, preset, tick: clock.tick, tier: car.tier,
      simulation: { ...sim.S.player, targetHp: sim.S.targetHp, action: sim.S.action, ticks: sim.ticks },
      cacheWorlds: cache.stats().worlds, events: [...events],
    }),
  });
  if (!options.fixedTime) requestAnimationFrame(frame);
}

start().catch(error => {
  status.textContent = '라운지를 시작할 수 없습니다. WebGL 2 환경을 확인하세요.';
  console.error(error);
});
