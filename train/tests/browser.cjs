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
    const capture = '/train/?q=mid&metrics=1&capture=F-engine&t=1.25&cam=explore&pitch=43';
    assert((await page.goto(origin + capture)).ok());
    await page.waitForFunction(() => window.NightExpress);
    const first = await page.evaluate(() => NightExpress.snapshot());
    assert.equal(first.tick, 75);
    assert.equal(first.tier, 'story');
    assert.equal(first.simulation.ticks, 75);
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
    await page.screenshot(output ? { path: output + '/night-express-' + name + '.png' } : {});
    const digest = async () => createHash('sha256').update(await page.screenshot()).digest('hex');
    const before = await digest();
    await page.reload();
    await page.waitForFunction(() => window.NightExpress);
    assert.deepEqual(await page.evaluate(() => NightExpress.snapshot()), first);
    assert.equal(await digest(), before, 'Deterministic screenshot');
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
      await page.waitForFunction(() => window.NightExpress && NightExpress.metrics().sampleFrames >= 60);
      await page.evaluate(() => NightExpress.clearMetrics());
      await page.waitForFunction(() => NightExpress.metrics().sampleFrames >= 180);
      const report = await page.evaluate(() => NightExpress.metrics());
      assert.match(report.env.gpu, /NVIDIA.*RTX 3060 Ti/i);
      assert(report.frameMsP95 > 0 && report.triangles > 0);
      const result = JSON.stringify({
        ...report, revision: '180', browser: browser.version(), channel, viewport: options.viewport,
        scenario: 'Lounge fixture, idle, PC; 60 warm-up frames', frameTimeSource: 'requestAnimationFrame',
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
