const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const origin = process.env.ORIGIN || 'http://127.0.0.1:3000';
const mode = process.argv[2] || 'verify';
const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

async function metrics(page) {
  return page.evaluate(() => {
    const A = HD2D, { renderer } = A.engine;
    const post = A.engine.composer ? 2 + (A.engine.bloom ? 11 : 0) : 0;
    return { ...A.performanceStats?.(), ...renderer.info.memory, calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles, worlds: Object.keys(A.worlds).length, post,
      map: A.sim.S.map.id };
  });
}

async function travel(page) {
  const maps = ['smithy', 'ruins', 'moonwood', 'mistmarsh', 'ironmine', 'frostpass', 'guild', 'shop', 'alch', 'chief',
    'town', 'smithy', 'ruins', 'moonwood', 'frostpass', 'guild', 'shop', 'ironmine', 'mistmarsh', 'town'];
  const samples = [];
  for (const id of maps) {
    const started = Date.now();
    await page.evaluate(id => HD2D.go(id), id);
    await page.waitForFunction(id => !HD2D.busy && HD2D.sim.S.map.id === id && HD2D.engine.renderer.info.render.calls > 0, id);
    samples.push({ ...await metrics(page), transitionMs: Date.now() - started });
  }
  console.log(JSON.stringify({ travel: [samples[0], samples.at(-1)], peak: {
    worlds: Math.max(...samples.map(s => s.worlds)), geometries: Math.max(...samples.map(s => s.geometries)),
    textures: Math.max(...samples.map(s => s.textures)),
  } }));
  return samples;
}

async function cacheReferences(page) {
  await page.evaluate(async () => {
    const { WorldCache } = await import('/hd2d/js/world-cache.js?v=' + window.HD2D_BUILD);
    const THREE = await import('three');
    const cache = new WorldCache();
    const texture = new THREE.Texture();
    const material = new THREE.MeshBasicMaterial({ map: texture });
    const geometry = new THREE.BoxGeometry();
    let disposed = 0;
    for (const r of [texture, material, geometry]) r.addEventListener('dispose', () => disposed++);
    const build = () => {
      const scene = new THREE.Scene();
      scene.add(new THREE.Mesh(geometry, material));
      return { scene, reflectors: [] };
    };
    const a = cache.get('a', build), b = cache.get('b', build), c = cache.get('c', build);
    cache.get('a', build);
    cache.prune(c, { count: 2, bytes: Infinity });
    if ('b' in cache.worlds || disposed || b.scene.children.length) throw Error('wrong LRU eviction or premature disposal');
    cache.prune(c, { count: 4, bytes: 1 });
    if ('a' in cache.worlds || disposed || a.scene.children.length) throw Error('byte budget or premature disposal');
    cache.remove('c');
    if (disposed !== 3) throw Error('last reference did not release resources');
  });
}

async function verify(page) {
  assert.equal((await metrics(page)).worlds, 1);
  assert.equal((await metrics(page)).post, 0);
  await cacheReferences(page);
  await page.evaluate(() => { window.originalTown = HD2D.world; });
  for (const s of await travel(page)) {
    assert(s.worlds <= 2 && s.post === 0 && s.geometries > 0 && s.textures > 0 && s.triangles > 0, JSON.stringify(s));
  }
  assert(await page.evaluate(() => HD2D.world !== window.originalTown && !window.originalTown.scene.children.length));
  await page.evaluate(() => HD2D.setPreset('high'));
  let display = await metrics(page);
  assert.equal(display.post, 13);
  assert(display.renderTargets > 13);
  await page.evaluate(() => HD2D.setPreset('mid'));
  assert(await page.evaluate(() => {
    const entry = HD2D.world.reflectors.find(o => o.R.getRenderTarget);
    return entry.R.getRenderTarget().width === 256 && entry.reflectionInterval === 1000 / 15;
  }));
  await page.evaluate(() => HD2D.applyQuality({ bloom: false }, 'custom'));
  display = await metrics(page);
  assert.equal(display.post, 2);
  await page.evaluate(() => HD2D.setPreset('low'));
  assert.equal((await metrics(page)).post, 0);
  assert(await page.evaluate(() => {
    const A = HD2D;
    A.setPreset('high');
    A.setAutoQuality(true);
    A.adaptive.reset(performance.now() - 10000);
    A.adaptive.badMs = 3000;
    A.autoQuality({ frames: 120, avgFps: 60, p95Ms: 30, low1Fps: 50 });
    const adapted = A.engine.renderScale < 1 && A.save.settings.preset === 'high' && A.engine.q.shadow === 'high';
    A.setAutoQuality(false);
    return adapted && A.engine.renderScale === 1 && A.save.settings.preset === 'high';
  }));

  // Fail fast if the restored renderer never draws or if it replaces the current simulation.
  await page.evaluate(() => {
    HD2D.setPreset('mid');
    window.preLossHero = HD2D.sim.H;
    window.loss = HD2D.engine.renderer.getContext().getExtension('WEBGL_lose_context');
    if (!loss) throw Error('WEBGL_lose_context unavailable');
    loss.loseContext();
  });
  await page.waitForFunction(() => HD2D.engine.contextLost);
  const time = await page.evaluate(() => HD2D.sim.S.tGame);
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => HD2D.sim.S.tGame), time);
  await page.evaluate(() => loss.restoreContext());
  await page.waitForFunction(() => !HD2D.engine.contextLost && HD2D.engine.renderer.info.render.triangles > 0 && HD2D.sim.S.tGame > 0);
  assert(await page.evaluate(() => HD2D.sim.H === preLossHero && HD2D.engine.composer && HD2D.world.scene.children.length > 0));
  assert((await metrics(page)).textures > 0);
  assert(await page.evaluate(() => {
    HD2D.engine.render(HD2D.world.scene);
    const gl = HD2D.engine.renderer.getContext();
    const pixels = new Uint8Array(64);
    gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1, 4, 4, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return gl.getError() === gl.NO_ERROR && pixels.some((value, i) => i % 4 !== 3 && value > 0);
  }), 'restored framebuffer renders visible scenery');
  console.log('v4.5.2 LRU, shared resources, quality targets and live WebGL recovery passed');
}

async function benchmark(page) {
  console.log(JSON.stringify(await page.evaluate(() => {
    const r = HD2D.engine.renderer.getContext(), d = r.getExtension('WEBGL_debug_renderer_info');
    return { gpu: d && r.getParameter(d.UNMASKED_RENDERER_WEBGL),
      timerQuery: !!r.getExtension('EXT_disjoint_timer_query_webgl2'),
      viewport: [innerWidth, innerHeight], bootWorlds: Object.keys(HD2D.worlds).length };
  })));
  for (const [name, preset, options] of [
    ['low', 'low'], ['mid', 'mid'], ['mid-shadow-off', 'mid', { shadow: 'off' }],
    ['mid-bloom-off', 'mid', { bloom: false }], ['mid-dof-off', 'mid', { dof: false }], ['high', 'high'],
  ]) {
    const data = await page.evaluate(async ([preset, options]) => {
      const A = HD2D;
      A.setPreset(preset);
      if (options) A.applyQuality(options, 'custom');
      const gl = A.engine.renderer.getContext();
      const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      const queries = [], gpu = [], samples = [], calls = [], triangles = [];
      const render = A.engine.render;
      let last = performance.now(), n = 0;
      if (ext) A.engine.render = function (scene) {
        if (n < 12 || queries.length >= 36) return render.call(this, scene);
        const query = gl.createQuery();
        gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
        try { return render.call(this, scene); }
        finally { gl.endQuery(ext.TIME_ELAPSED_EXT); queries.push(query); }
      };
      try {
        await new Promise(resolve => {
          const step = now => {
            if (n++ >= 12) {
              samples.push(now - last);
              calls.push(A.engine.renderer.info.render.calls);
              triangles.push(A.engine.renderer.info.render.triangles);
            }
            last = now;
            if (samples.length < 36) requestAnimationFrame(step); else resolve();
          };
          requestAnimationFrame(step);
        });
      } finally { A.engine.render = render; }
      const deadline = performance.now() + 1500;
      while (queries.length && performance.now() < deadline) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        if (gl.getParameter(ext.GPU_DISJOINT_EXT)) { gpu.length = 0; break; }
        while (queries.length && gl.getQueryParameter(queries[0], gl.QUERY_RESULT_AVAILABLE)) {
          const query = queries.shift();
          const ns = gl.getQueryParameter(query, gl.QUERY_RESULT);
          if (ns > 0) gpu.push(ns / 1e6);
          gl.deleteQuery(query);
        }
      }
      queries.forEach(query => gl.deleteQuery(query));
      const { summarize } = await import('/hd2d/js/engine.js');
      const median = a => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
      return { ...summarize(samples), gpuMedianMs: median(gpu) ?? null, gpuSamples: gpu.length,
        calls: median(calls), triangles: median(triangles),
        resolution: [A.engine.renderer.domElement.width, A.engine.renderer.domElement.height] };
    }, [preset, options]);
    console.log(JSON.stringify({ profile: name, ...await metrics(page), ...data }));
  }
  await page.evaluate(() => HD2D.setPreset('low'));
  await travel(page);
}

async function soak(page) {
  await page.evaluate(() => {
    const A = HD2D, sim = A.sim;
    sim.dev.god(true);
    sim.S.mons.length = 0;
    sim.H.x = 0; sim.H.y = 160;
    const target = sim.spawnMon('wolf', 12, 40, 115);
    target.stun = 10000; target.hp = target.max = 1e8;
    window.soak = { at: performance.now(), start: sim.S.tGame, a: 0, q: 0, e: 0, orbsSeen: 0 };
    let next = 0;
    A.autopilot = () => {
      if (sim.S.tGame < next) return;
      next = sim.S.tGame + .39;
      sim.dev.tg();
      const key = sim.H.cd.Q === 0 ? 'Q' : sim.H.cd.E === 0 ? 'E' : 'A';
      sim.press(key, { x: target.x, y: target.y });
      window.soak[key.toLowerCase()]++;
      if (sim.S.magic.orbs.length) window.soak.orbsSeen++;
    };
  });
  const start = Date.now();
  for (let i = 0; i <= 10; i++) {
    await new Promise(resolve => setTimeout(resolve, Math.max(0, start + i * 60000 - Date.now())));
    const sample = await page.evaluate(() => ({
      seconds: (performance.now() - soak.at) / 1000, simSeconds: HD2D.sim.S.tGame - soak.start,
      attacks: soak.a, q: soak.q, e: soak.e, orbsSeen: soak.orbsSeen,
      ...HD2D.engine.stats(120),
    }));
    console.log(JSON.stringify({ ...await metrics(page), ...sample }));
    if (i === 10) assert(sample.seconds >= 599 && sample.attacks > 100 && sample.q > 0 && sample.e > 0 && sample.orbsSeen > 0);
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args });
  try {
    const page = await browser.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      let seed = 1867;
      Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    });
    const started = Date.now();
    await page.goto(origin + '/hd2d/?lab=1&job=arca&q=low&map=' + (mode === 'soak' ? 'ruins' : 'town'));
    await page.waitForFunction(() => window.HD2D?.world && !HD2D.busy, null, { timeout: 120000 });
    console.log(JSON.stringify({ readyMs: Date.now() - started, ...await metrics(page) }));
    if (mode === 'bench') await benchmark(page);
    else if (mode === 'soak') await soak(page);
    else await verify(page);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
