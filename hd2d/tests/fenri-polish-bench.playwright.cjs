// Run against two static servers with the same Chromium binary and no other GPU workloads.
const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright');

async function measure(browser, origin) {
  const context = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/VALIDATE_STATUS|Shader Error|GL_INVALID/i.test(m.text())) errors.push(m.text()); });
  try {
    await page.addInitScript(() => {
      let seed = 815409;
      Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      localStorage.setItem('hd2dDemo.v4', JSON.stringify({ job: 'hanma', settings: { preset: 'low', sfx: false, auto: false } }));
    });
    await page.goto(origin + '/hd2d/?lab=1&job=hanma&map=ruins&boss=1&q=low&fps=0');
    await page.waitForFunction(() => window.HD2D?.sim.S.boss, null, { timeout: 90000 });
    const result = await page.evaluate(async () => {
      const A = HD2D, { sim, engine } = A, { S, H } = sim, m = S.boss;
      sim.dev.god(true);
      const advance = sim.advance.bind(sim), render = engine.render.bind(engine);
      const pending = [[1, 'charge', 152], [2, 'frost', 125], [2, 'spikes', 170], [3, 'leap', 137], [3, 'onslaught', 154]];
      const samples = [], cpu = [], calls = [], triangles = [], rendered = [];
      let command = null, running = null, last = 0, cost = 0, observed = false, combatSeed = 7413;
      const combatRandom = () => (combatSeed = combatSeed * 16807 % 2147483647) / 2147483647;
      for (const key of ['event', 'update']) {
        const method = A.fenriFX[key].bind(A.fenriFX);
        A.fenriFX[key] = (...args) => {
          const start = performance.now();
          const result = method(...args);
          cost += performance.now() - start;
          return result;
        };
      }
      // Advance the same number of simulation ticks per rendered frame, even on a slow host.
      // Coverage includes the first use of each pattern and its recovery, with the camera following normally.
      sim.advance = () => {
        m.spd = 0;
        for (const wolf of m.ai.adds) wolf.stun = 100;
        for (const id in m.ai.cd) m.ai.cd[id] = Infinity;
        if (running && !m.ai.action && observed) {
          rendered.push(running); running = null; command = null; observed = false;
        }
        if (!command && !m.ai.action) command = pending.shift();
        if (command && !running && !m.ai.action) {
          const [phase, id, dx] = command;
          Object.assign(m, { x: -75, y: -48, vx: 0, vy: 0 });
          Object.assign(H, { x: m.x + dx, y: m.y + 16, vx: 0, vy: 0 });
          if (m.ai.phase !== phase) m.hp = m.max * (phase === 2 ? .65 : .30);
          else { m.ai.cd[id] = 0; running = id; }
        }
        const renderRandom = Math.random;
        try {
          Math.random = combatRandom;
          const result = advance(1 / 20);
          if (m.ai.action?.id === running) observed = true;
          return result;
        } finally { Math.random = renderRandom; }
      };
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(Error('Performance scenario timed out')), 90000);
        engine.render = scene => {
          render(scene);
          if (command) {
            if (last) samples.push(A.last - last);
            last = A.last;
            cpu.push(cost);
            calls.push(engine.renderer.info.render.calls);
            triangles.push(engine.renderer.info.render.triangles);
          }
          cost = 0;
          if (rendered.length === 5) { clearTimeout(timeout); resolve(); }
        };
      });
      const quantile = (a, p) => +[...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(1);
      return {
        rendered, frames: samples.length,
        fps: +(1000 * samples.length / samples.reduce((a, b) => a + b, 0)).toFixed(1),
        p95Ms: quantile(samples, .95), fxCpuTotalMs: +cpu.reduce((a, b) => a + b, 0).toFixed(1),
        p95Calls: quantile(calls, .95), peakCalls: Math.max(...calls), p95Triangles: quantile(triangles, .95),
      };
    });
    assert.deepEqual(result.rendered, ['charge', 'frost', 'spikes', 'leap', 'onslaught']);
    assert.deepEqual(errors, []);
    return result;
  } finally { await context.close(); }
}

(async () => {
  const origins = process.argv.slice(2);
  assert(origins.length, 'Pass one or more server origins');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: [
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage',
  ] });
  try {
    for (const origin of origins) console.log(JSON.stringify({ origin, ...await measure(browser, origin) }));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
