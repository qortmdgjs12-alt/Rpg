const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const { once } = require('node:events');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { chromium, devices } = require(process.env.TRAIN_PLAYWRIGHT || 'playwright');

const [mode, channel] = process.argv.slice(2);
assert(['functional', 'rtx', 'capture-404'].includes(mode), 'Choose functional, rtx, or capture-404');
assert(['chrome', 'msedge'].includes(channel), 'Choose chrome or msedge');
const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const preset = mode === 'rtx' ? 'mid' : 'low';
const scenes = ['/', '/hd2d/?lab=1&job=arca&q=' + preset + '&map=town'];

async function serverPort(server) {
  let output = '';
  for await (const chunk of server.stdout) {
    output += chunk;
    const port = output.match(/port (\d+)/)?.[1];
    if (port) return port;
  }
  throw new Error('Local test server exited before reporting its port');
}

async function run() {
  const python = process.env.TRAIN_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const server = spawn(python, ['-u', '-m', 'http.server', '0', '--bind', '127.0.0.1'], {
    cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
  });
  // Keep draining server logs without mixing individual HTTP requests into the report.
  server.stderr.resume();
  let browser;
  try {
    const port = await Promise.race([
      serverPort(server),
      once(server, 'error').then(([error]) => { throw error; }),
    ]);
    const origin = 'http://127.0.0.1:' + port;
    const args = mode === 'rtx' ? [] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
    browser = await chromium.launch({ channel, args });
    const options = mode === 'rtx'
      ? { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 }
      : { ...devices['iPhone 13'], viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 };
    const page = await browser.newPage(options);
    const failures = new Set();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      const url = new URL(response.url());
      if (response.status() === 404 && url.origin === origin && url.pathname.startsWith('/assets/')) {
        failures.add(url.pathname);
      }
    });
    await page.addInitScript(() => {
      let seed = 1867;
      Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    });
    for (const scene of mode === 'rtx' ? scenes.slice(1) : scenes) {
      assert((await page.goto(origin + scene, { waitUntil: 'load', timeout: 90_000 })).ok(), scene);
      if (scene === '/') {
        await page.locator('#g').waitFor({ state: 'attached' });
      } else {
        await page.waitForFunction(() => window.HD2D?.world && !HD2D.busy &&
          HD2D.engine.renderer.info.render.triangles > 0, null, { timeout: 120_000 });
      }
    }
    const gpu = await page.evaluate(() => {
      const gl = HD2D.engine.renderer.getContext();
      const debug = gl.getExtension('WEBGL_debug_renderer_info');
      return debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL);
    });
    if (mode === 'capture-404') {
      console.log(JSON.stringify([...failures].sort(), null, 2));
      return;
    }
    const baseline = JSON.parse(readFileSync(join(__dirname, 'asset-404-baseline.json'), 'utf8'));
    const unexpected = [...failures].filter(path => !baseline.paths.includes(path));
    assert.deepEqual(unexpected.sort(), [], 'New same-origin asset HTTP 404');
    assert.deepEqual(errors, [], 'Uncaught page errors');
    if (mode === 'functional') {
      assert.match(gpu || '', /SwiftShader/i, 'Functional runner must use SwiftShader');
      console.log(JSON.stringify({ channel, browser: browser.version(), renderer: gpu, known404: failures.size }));
      return;
    }
    assert.match(gpu || '', /NVIDIA.*RTX 3060 Ti/i, 'Performance runner must use the reference RTX GPU');
    assert.doesNotMatch(gpu, /SwiftShader|Basic Render Driver|llvmpipe/i);
    const report = await page.evaluate(async ({ gpu, preset }) => {
      const app = HD2D;
      app.setAutoQuality(false);
      const { renderer } = app.engine;
      const times = [];
      let last;
      await new Promise(resolve => {
        let frames = 0;
        function tick(now) {
          if (frames++ >= 60) times.push(now - last);
          last = now;
          if (times.length === 180) resolve();
          else requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      });
      const percentile = (values, p) => {
        const sorted = [...values].sort((a, b) => a - b);
        return sorted[Math.ceil(sorted.length * p) - 1];
      };
      const fps = times.map(ms => 1000 / ms);
      const { calls, triangles } = renderer.info.render;
      const { textures, geometries } = renderer.info.memory;
      return {
        env: { renderer: 'gpu', gpu, res: [renderer.domElement.width, renderer.domElement.height], preset },
        scene: app.sim.S.map.id,
        sampleFrames: times.length,
        fpsP50: percentile(fps, 0.50), fpsP95: percentile(fps, 0.95),
        frameMsP95: percentile(times, 0.95), frameMsP99: percentile(times, 0.99),
        drawCalls: calls, triangles, textures, geometries,
        gpuMiB: null, lights: null,
      };
    }, { gpu, preset });
    assert.equal(report.scene, 'town');
    assert(report.triangles > 0 && Number.isFinite(report.frameMsP99));
    console.log(JSON.stringify({ ...report, channel, browser: browser.version() }, null, 2));
  } finally {
    try { await browser?.close(); }
    finally { server.kill(); }
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
