const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const { once } = require('node:events');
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
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('response', response => { if (response.status() >= 400) errors.push(response.status() + ' ' + response.url()); });
  page.on('requestfailed', request => errors.push(request.failure().errorText + ' ' + request.url()));
  try {
    const capture = '/train/?q=mid&metrics=1&capture=F-engine&t=1.25&cam=explore&pitch=43';
    assert((await page.goto(origin + capture)).ok());
    await page.waitForFunction(() => window.NightExpress);
    const first = await page.evaluate(() => NightExpress.snapshot());
    assert.equal(first.tick, 75);
    assert.equal(first.tier, 'story');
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
    assert.deepEqual(errors, []);
    return { profile: name, capturesRepeat: true, widths: dimensions, renderer: initial.env.gpu, errors };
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
