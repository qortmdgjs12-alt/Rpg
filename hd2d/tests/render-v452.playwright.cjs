const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const origin = process.env.ORIGIN || 'http://127.0.0.1:3000';

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      let seed = 29219;
      Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      localStorage.setItem('hd2dDemo.v4', JSON.stringify({ settings: { fps: false, sfx: false, auto: false } }));
      localStorage.setItem('hd2dDemo.v4.sound', JSON.stringify({ mute: true, introSeen: true }));
    });
    await page.goto(origin + '/hd2d/?lab=1&job=arca&map=town&q=mid');
    await page.waitForFunction(() => window.HD2D?.world && !HD2D.busy);
    for (const [map, preset, off] of [
      ['town', 'mid'], ['town', 'mid', 'reflect'], ['town', 'mid', 'shadow'],
      ['town', 'high'], ['town', 'high', 'reflect'], ['town', 'high', 'shadow'],
      ['smithy', 'mid'], ['smithy', 'high'],
    ]) {
      const result = await page.evaluate(async ({ map, preset, off }) => {
        const A = HD2D;
        if (A.world.map.id !== map) await A.go(map);
        A.sim.S.paused = true;
        A.setPreset(preset);
        if (off) A.applyQuality({ [off]: 'off' }, 'custom');
        const { renderer, camera } = A.engine;
        const gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
        const source = A.world.reflectors.find(entry => entry.R.getRenderTarget);
        const render = A.engine.render;
        const times = [], calls = [], triangles = [], queries = [], gpu = [];
        let n = 0, captures = 0, last = performance.now();
        A.engine.render = function (scene) {
          const measuring = n >= 10 && times.length < 30;
          const previous = source?.lastReflection;
          const query = measuring && ext ? gl.createQuery() : null;
          if (query) gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
          try { return render.call(this, scene); }
          finally {
            if (query) { gl.endQuery(ext.TIME_ELAPSED_EXT); queries.push(query); }
            if (measuring && source?.lastReflection !== previous) captures++;
          }
        };
        try {
          await new Promise(resolve => {
            const frame = now => {
              if (n++ >= 10) {
                times.push(now - last);
                calls.push(renderer.info.render.calls);
                triangles.push(renderer.info.render.triangles);
              }
              last = now;
              if (times.length === 30) resolve();
              else requestAnimationFrame(frame);
            };
            requestAnimationFrame(frame);
          });
        } finally { A.engine.render = render; }
        const disjoint = ext && gl.getParameter(ext.GPU_DISJOINT_EXT);
        for (const query of queries) {
          if (!disjoint && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
            gpu.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
          }
          gl.deleteQuery(query);
        }
        const quantile = (values, q) => values.sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * q))];
        return { map, preset, off: off || '', fps: 1000 * times.length / times.reduce((a, b) => a + b),
          p95: quantile(times, .95), low1: 1000 / Math.max(...times), gpuMedian: quantile(gpu, .5) ?? null,
          gpuSamples: gpu.length, captures, callsMean: calls.reduce((a, b) => a + b) / calls.length,
          trisMean: triangles.reduce((a, b) => a + b) / triangles.length,
          dimensions: [gl.drawingBufferWidth, gl.drawingBufferHeight], pitch: A.view.pitch,
          fov: camera.fov, dofBand: A.engine.grade.uniforms.uBand.value };
      }, { map, preset, off });
      console.log(JSON.stringify(result));
      assert(result.fps > 0 && result.trisMean > 0);
      if (map === 'smithy') assert.equal(result.dofBand, .32);
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
