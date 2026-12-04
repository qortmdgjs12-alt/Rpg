const assert = require('node:assert/strict');
const { mkdirSync } = require('node:fs');
const { join } = require('node:path');
const { chromium, devices } = require('playwright');

const ORIGIN = process.env.ORIGIN || 'http://127.0.0.1:3000';
const ENTRY = '/hd2d/?lab=1&map=ruins&boss=1&job=hanma';
const SHOTS = process.argv[2];
const BASELINE = process.env.BASELINE_ORIGIN;
const OPTIONAL = /^(?:\/favicon\.ico|\/assets\/external\/(?:hero_gauntlet_legend|mon_wolf|map_(?:town|field|cave)_(?:ground|props)|prop_(?:chest(?:_open)?|ore)|fx_(?:hit|shockwave))\.png)$/;
const small = { ...devices['iPhone 13'], viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 };
const wait = (page, predicate) => page.waitForFunction(predicate, null, { timeout: 60000 });
const nextFrame = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

async function open(browser, origin, opts, quality) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => {
    if (msg.type() !== 'error') return;
    const url = msg.location().url;
    if (url) {
      const { hostname, pathname } = new URL(url);
      if (OPTIONAL.test(pathname) || hostname === 'fonts.googleapis.com' || hostname === 'fonts.gstatic.com') return;
    }
    errors.push(msg.text());
  });
  await page.goto(origin + ENTRY + '&fps=0&q=' + quality);
  await wait(page, () => window.HD2D?.sim.S.boss && !HD2D.busy && !HD2D.engine.contextLost);
  assert.equal(await page.evaluate(() => HD2D.sim.S.lv), 12);
  assert(await page.evaluate(() => ['boss.fenri', 'boss.fenri_enrage'].every(key => ASSETS.get(key).src === 'file')));
  return { ctx, page, errors };
}

async function cue(page, phase, pattern, dx, dy, stage, progress) {
  await page.evaluate(({ phase, pattern, dx, dy, stage, progress }) => {
    const app = HD2D, { sim } = app, { H, S } = sim, m = S.boss;
    const tick = () => sim.advance(1 / 60);
    S.paused = false;
    sim.dev.god(true);
    m.spd = 0;
    const disable = () => { for (const id in m.ai.cd) m.ai.cd[id] = Infinity; };
    const advanceTo = (test, message) => {
      for (let i = 0; i < 800 && !test(); i++) tick();
      if (!test()) throw Error(message);
    };
    disable();
    advanceTo(() => !m.ai.action, 'Previous boss pattern did not end');
    if (m.ai.phase !== phase) {
      m.hp = m.max * (phase === 2 ? .65 : .30);
      tick();
      disable();
      advanceTo(() => !m.phaseLock, 'Phase transition did not end');
    }
    for (const wolf of m.ai.adds) wolf.stun = 30;
    Object.assign(m, { x: -75, y: -48, vx: 0, vy: 0 });
    Object.assign(H, { x: m.x + dx, y: m.y + dy, vx: 0, vy: 0, stun: 0 });
    m.ai.cd[pattern] = 0;
    advanceTo(() => {
      const a = m.ai.action;
      return a?.id === pattern && a.stage === stage && a.elapsed >= progress;
    }, 'Expected boss pattern did not appear');
    app.handleEvents();
    app.ui.clearWorldLabels();
    S.paused = true;
  }, { phase, pattern, dx, dy, stage, progress });
  await nextFrame(page);
  assert((await page.locator('#bossPhase').textContent()).includes('페이즈 ' + phase));
}

async function capture(page, file) {
  if (!SHOTS) return;
  // The scene keeps rendering during the sim pause. Let the phase banner clear the floor.
  await page.waitForTimeout(2300);
  await page.screenshot({ path: join(SHOTS, file), type: 'jpeg', quality: 93 });
}

async function mobileControls(ctx, page) {
  const devtools = await ctx.newCDPSession(page);
  const touch = (type, points) => devtools.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const center = async sel => {
    const { x, y, width, height } = await page.locator(sel).boundingBox();
    return { x: Math.round(x + width / 2), y: Math.round(y + height / 2) };
  };
  const snapshot = () => page.evaluate(() => {
    const { H, S } = HD2D.sim;
    return { x: H.x, y: H.y, jx: S.input.jx, jy: S.input.jy };
  });
  await page.evaluate(() => { HD2D.sim.S.paused = false; });
  const start = await snapshot(), joy = await center('#joy'), dash = await center('#bD');
  const moving = { x: joy.x + 37, y: joy.y - 8, id: 1 };
  await touch('touchStart', [{ ...joy, id: 1 }]);
  await touch('touchMove', [moving]);
  await wait(page, () => Math.hypot(HD2D.input.jx, HD2D.input.jy) > .3);
  await touch('touchStart', [{ ...dash, id: 2 }]);
  await wait(page, () => HD2D.sim.H.dashCd > 0);
  const simultaneous = await snapshot();
  assert(Math.hypot(simultaneous.jx, simultaneous.jy) > .3);
  await touch('touchEnd', []);
  await wait(page, () => !HD2D.input.jx && !HD2D.input.jy && HD2D.sim.H.st !== 'dash');
  const response = await snapshot();
  assert(Math.hypot(response.x - start.x, response.y - start.y) > 5);

  await page.setViewportSize({ width: 390, height: 844 });
  await wait(page, () => document.body.classList.contains('port') && HD2D.ui._vw === 390);
  assert(await page.locator('#bossBar').isVisible());
  const e = await center('#bE');
  await touch('touchStart', [{ ...e, id: 1 }]);
  await touch('touchEnd', []);
  await wait(page, () => HD2D.sim.H.cd.E > 0);
  await page.setViewportSize(small.viewport);
  await wait(page, () => document.body.classList.contains('land') && HD2D.ui._vw === 844);
}

async function verifyCleanup(page) {
  const result = await page.evaluate(async () => {
    const { sim, fenriFX } = HD2D;
    const root = fenriFX.root;
    let disposed = 0;
    const resources = root.children.flatMap(mesh => [mesh.geometry, mesh.material]);
    for (const resource of resources) resource.addEventListener('dispose', () => disposed++);
    await HD2D.go('town');
    const cleared = !fenriFX.root && !root.parent && !fenriFX.warnings.size;
    await HD2D.go('ruins');
    for (const m of sim.S.mons) m.dead = 2.3;
    sim.dev.boss();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return { cleared, disposed, expected: resources.length, reallocated: !!fenriFX.root && fenriFX.root !== root };
  });
  assert(result.cleared && result.disposed === result.expected && result.reallocated);
}

async function measure(page, restart) {
  await page.evaluate(async restart => {
    const A = HD2D, { sim } = A;
    sim.S.paused = false;
    if (restart) await A.go('ruins');
    if (!sim.S.boss) {
      for (const w of sim.S.mons) { w.hp = 0; w.dead = 2.3; }
      sim.dev.boss();
    }
    const m = sim.S.boss;
    sim.dev.god(true);
    Object.assign(sim.H, { x: m.x + 107, y: m.y + 74 });
    m.hp = m.max * .49;
  }, restart);
  await wait(page, () => HD2D.sim.S.boss.rage && !HD2D.sim.S.boss.phaseLock);
  return page.evaluate(async () => {
    const A = HD2D;
    A.sim.dev.god(true);
    A.engine.resetStats();
    const deadline = performance.now() + 14000;
    const counters = [];
    do {
      await new Promise(resolve => setTimeout(resolve, 250));
      counters.push(A.performanceStats());
    } while (performance.now() < deadline);
    const last = counters.at(-1);
    const n = x => Number(x.toFixed(1));
    return {
      frames: last.frames, fps: n(last.avgFps), p95Ms: n(last.p95Ms),
      calls: [Math.min(...counters.map(s => s.calls)), Math.max(...counters.map(s => s.calls))],
      maxParticles: Math.max(...counters.map(s => s.particles)), scale: last.renderScale,
    };
  });
}

(async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
  });
  try {
    const desktop = await open(browser, ORIGIN, { viewport: { width: 1366, height: 768 } }, 'mid');
    await cue(desktop.page, 1, 'charge', 156, 17, 'windup', .76);
    await capture(desktop.page, '01-charge.jpg');
    await cue(desktop.page, 2, 'frost', 129, 16, 'recovery', .10);
    await capture(desktop.page, '02-frost.jpg');
    await cue(desktop.page, 2, 'spikes', 174, 17, 'windup', .90);
    await capture(desktop.page, '04-spikes.jpg');
    assert.deepEqual(desktop.errors, []);
    await desktop.ctx.close();

    const mobile = await open(browser, ORIGIN, small, 'low');
    await cue(mobile.page, 2, 'frost', 128, 18, 'windup', .22);
    await mobileControls(mobile.ctx, mobile.page);
    await cue(mobile.page, 3, 'leap', 132, 42, 'travel', .18);
    await capture(mobile.page, '03-leap-mobile.jpg');
    const performance = await measure(mobile.page, true);
    assert(performance.frames >= 8 && performance.calls[1] > 0);
    await verifyCleanup(mobile.page);
    assert.deepEqual(mobile.errors, []);
    await mobile.ctx.close();

    let baseline;
    if (BASELINE) {
      const before = await open(browser, BASELINE, small, 'low');
      baseline = await measure(before.page, false);
      assert.deepEqual(before.errors, []);
      await before.ctx.close();
    }
    console.log(JSON.stringify({ mobile: performance, baseline }, null, 2));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
