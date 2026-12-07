const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const { once } = require('node:events');
const { writeFileSync } = require('node:fs');
const { chromium, devices } = require(process.env.TRAIN_PLAYWRIGHT || 'playwright');

const [channel = 'chrome', mode = 'software'] = process.argv.slice(2);
const output = process.env.TRAIN_OUTPUT;
const software = mode === 'software';
const python = process.env.TRAIN_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const server = spawn(python, ['-u', '-m', 'http.server', '0', '--bind', '127.0.0.1']);
server.stderr.resume();

async function serverPort() {
  for await (const chunk of server.stdout) {
    const port = String(chunk).match(/port (\d+)/)?.[1];
    if (port) return port;
  }
  throw new Error('Local server exited before listening');
}

const profiles = [
  ['pc', { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 }],
  ['mobile-landscape', { ...devices['iPhone 13'], viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 }],
  ['mobile-portrait', { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 }],
];

async function checkPage(browser, origin, name, options) {
  const page = await browser.newPage(options);
  const errors = [];
  let spriteLoaded = false;
  await page.addInitScript(() => {
    for (const method of ['getItem', 'setItem', 'removeItem', 'clear']) {
      Storage.prototype[method] = () => { throw new Error('Save storage accessed'); };
    }
  });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.status() + ' ' + response.url());
    if (response.ok() && new URL(response.url()).pathname.endsWith('/ironblood_sheet.png')) spriteLoaded = true;
  });
  page.on('requestfailed', request => errors.push(request.failure().errorText + ' ' + request.url()));
  try {
    const capture = '/train/?q=mid&metrics=1&capture=F1&cam=explore&pitch=43';
    assert((await page.goto(origin + capture)).ok());
    await page.waitForFunction(() => window.NightExpress);
    const first = await page.evaluate(() => NightExpress.snapshot());
    assert.equal(first.tick, 720);
    assert.equal(first.tier, 'story');
    assert.equal(first.simulation.ticks, 720);
    assert.equal(first.cacheWorlds, 1);
    assert(spriteLoaded);
    const initial = await page.evaluate(() => NightExpress.metrics());
    assert.equal(await page.evaluate(() => NightExpress.revision), '180');
    assert.equal(initial.env.renderer, software ? 'software' : 'gpu');
    assert.match(initial.env.gpu, software ? /SwiftShader/i : /NVIDIA.*RTX 3060 Ti/i);
    assert(initial.drawCalls > 0 && initial.triangles > 0);
    assert(await page.locator('#metrics').isVisible());

    const quality = page.locator('#quality');
    const dimensions = [];
    for (const preset of ['low', 'mid', 'high']) {
      await quality.selectOption(preset);
      const report = await page.evaluate(() => NightExpress.metrics());
      assert.equal(report.env.preset, preset);
      dimensions.push(report.env.res[0]);
    }
    assert(dimensions[0] < dimensions[1] && dimensions[1] < dimensions[2]);
    await quality.selectOption('mid');
    assert(await page.locator('#stage').evaluate(el => el.scrollWidth === el.clientWidth && el.scrollHeight === el.clientHeight));
    const metadata = await page.evaluate(() => window.__trainCapture);
    assert.equal(metadata.build, '0.1.0-alpha.3');
    assert.deepEqual([metadata.camera.proj, metadata.camera.pitchDeg, metadata.camera.vh], ['ortho', 43, 7.9]);
    assert.deepEqual([metadata.time, metadata.seed], [12, 1]);
    assert(metadata.heroScreenBox.h > 0 && metadata.carFill > 0 && metadata.carFill <= 1);
    assert.equal(metadata.voidExposed, false);
    await page.screenshot(output ? { path: output + '/night-express-' + name + '.png' } : {});
    if (output) writeFileSync(output + '/night-express-' + name + '-capture.json', JSON.stringify(metadata, null, 2) + '\n');
    const digest = async () => createHash('sha256').update(await page.screenshot()).digest('hex');
    const before = await digest();
    await page.reload();
    await page.waitForFunction(() => window.NightExpress);
    assert.deepEqual(await page.evaluate(() => NightExpress.snapshot()), first);
    assert.deepEqual(await page.evaluate(() => window.__trainCapture), metadata);
    assert.equal(await digest(), before, 'Deterministic screenshot');
    await page.goto(origin + capture + '&hero=0');
    await page.waitForFunction(() => window.NightExpress);
    const hidden = await page.evaluate(() => window.__trainCapture);
    assert.deepEqual(hidden, { ...metadata, heroScreenBox: { x: 0, y: 0, w: 0, h: 0 } });
    assert.notEqual(await digest(), before);
    if (name === 'pc') {
      for (const [proj, pitch] of [['ortho', 18], ['ortho', 22], ['ortho', 38], ['ortho', 43],
        ['ortho', 48], ['persp', 22], ['persp', 38], ['persp', 43]]) {
        await page.goto(origin + '/train/?capture=F2&proj=' + proj + '&pitch=' + pitch + '&fov=28&vh=7.9');
        await page.waitForFunction(() => window.NightExpress);
        const m = await page.evaluate(() => window.__trainCapture);
        assert.deepEqual([m.camera.proj, m.camera.pitchDeg, m.camera.fov, m.camera.vh],
          [proj, pitch, proj === 'persp' ? 28 : null, 7.9]);
        assert(m.heroScreenBox.h > 0 && m.camera.pos.every(Number.isFinite));
      }
      for (const time of [0, 1.2, 2.4, 3.6, 4.8, 5.9]) {
        await page.goto(origin + '/train/?capture=F6&t=' + time);
        await page.waitForFunction(() => window.NightExpress);
        const result = await page.evaluate(() => ({ capture: window.__trainCapture, state: NightExpress.snapshot() }));
        assert(Math.abs(result.capture.time - time) < 1e-8);
        assert(Math.abs(result.state.simulation.x - Math.min(9.4, -8.8 + 3.09 * time)) < 1e-8);
        assert.equal(result.capture.voidExposed, false);
      }
    }
    for (const [cam, tier, pitch] of [['combat', 'combat', 38], ['boss', 'boss', 48]]) {
      await page.goto(origin + '/train/?cam=' + cam + '&pitch=' + pitch + '&t=0.5');
      await page.waitForFunction(() => window.NightExpress);
      const state = await page.evaluate(() => NightExpress.snapshot());
      assert.deepEqual([state.mode, state.tier, state.pitch, state.tick], [cam, tier, pitch, 30]);
      assert(!(await page.locator('#metrics').isVisible()));
    }
    await page.goto(origin + '/train/');
    await page.waitForFunction(() => window.NightExpress);
    const touch = name.startsWith('mobile');
    if (touch) await page.locator('[data-action="attack"]').tap();
    else await page.keyboard.press('Space');
    await page.waitForFunction(() => NightExpress.snapshot().simulation.targetHp < 100);
    assert.deepEqual((await page.evaluate(() => NightExpress.snapshot().events)).slice(0, 2), ['tele', 'hit']);
    await page.waitForFunction(() => NightExpress.snapshot().simulation.action === null);
    if (touch) {
      const stick = page.locator('#touch-stick');
      const rect = await stick.boundingBox();
      assert(rect && rect.y + rect.height <= options.viewport.height);
      const cdp = await page.context().newCDPSession(page);
      const x = rect.x + rect.width * .82;
      const y = rect.y + rect.height / 2;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await page.waitForFunction(() => NightExpress.snapshot().simulation.x > 0.55);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.locator('[data-action="parry"]').tap();
    } else {
      await page.keyboard.down('KeyD');
      await page.waitForFunction(() => NightExpress.snapshot().simulation.x > 0.55);
      await page.keyboard.up('KeyD');
      await page.keyboard.press('KeyQ');
    }
    await page.waitForFunction(() => NightExpress.snapshot().events.includes('parry'));
    assert((await page.evaluate(() => NightExpress.snapshot().simulation.x)) <= 0.62, 'Target collision');
    const cacheReleases = await page.evaluate(async () => {
      const { WorldCache } = await import('../hd2d/js/world-cache.js');
      const { Scene, BoxGeometry, MeshBasicMaterial, Mesh } = await import('three');
      const geometry = new BoxGeometry();
      const material = new MeshBasicMaterial();
      let released = 0;
      geometry.addEventListener('dispose', () => released++);
      const build = () => {
        const scene = new Scene();
        scene.add(new Mesh(geometry, material));
        return { scene, reflectors: [] };
      };
      const cache = new WorldCache();
      const active = cache.get('active', build);
      cache.get('old', build);
      cache.prune(active, { count: 1, bytes: Infinity });
      const afterPrune = released;
      cache.remove('active');
      return [afterPrune, released];
    });
    assert.deepEqual(cacheReleases, [0, 1]);
    if (!software && name === 'pc') {
      await page.goto(origin + '/train/?q=mid&metrics=1');
      await page.waitForFunction(() => window.NightExpress);
      const report = await page.evaluate(() => NightExpress.measure());
      assert.match(report.env.gpu, /NVIDIA.*RTX 3060 Ti/i);
      assert(report.frameMsP95 > 0 && report.triangles > 0);
      const result = JSON.stringify({
        ...report, revision: '180', browser: browser.version(), channel, viewport: options.viewport,
        scenario: 'Lounge fixture, idle, PC', frameTimeSource: 'requestAnimationFrame',
      }, null, 2);
      if (output) writeFileSync(output + '/night-express-rtx-3060-ti.json', result + '\n');
      console.log(result);
    }
    assert.deepEqual(errors, []);
    return { profile: name, input: touch ? 'touch' : 'keyboard', capturesRepeat: true,
      widths: dimensions, renderer: initial.env.gpu, errors };
  } finally {
    await page.close();
  }
}

(async () => {
  let browser;
  try {
    const port = await Promise.race([serverPort(), once(server, 'error').then(([error]) => { throw error; })]);
    const origin = 'http://127.0.0.1:' + port;
    const args = software ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [];
    browser = await chromium.launch({ channel, args });
    for (const [name, options] of profiles) console.log(JSON.stringify(await checkPage(browser, origin, name, options)));
  } finally {
    try { await browser?.close(); }
    finally { server.kill(); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
