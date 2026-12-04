// Chromium functional smoke only. This does not measure real-device or Safari performance.
const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright');
const origin = process.env.ORIGIN || 'http://127.0.0.1:3000';

async function smoke(browser, width, height) {
  const context = await browser.newContext({ ...devices['iPhone 13'], viewport: { width, height }, deviceScaleFactor: 1 });
  try {
    const page = await context.newPage();
    const errors = [], failed = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (/Shader Error|GL_INVALID|WebGL.*(?:lost|error)|VALIDATE_STATUS/i.test(m.text())) errors.push(m.text()); });
    page.on('response', r => {
      if (r.status() >= 400 && /\/moonlit-village\/models\/|\/guild_hall\.glb/.test(r.url())) failed.push(r.url());
    });
    await page.goto(origin + '/hd2d/?lab=1&job=hanma&map=town&q=low&fps=0');
    await page.waitForFunction(() => window.HD2D?.world?.map?.id === 'town' && !HD2D.busy &&
      HD2D.engine.renderer.info.render.triangles > 0, null, { timeout: 90000 });
    assert.equal(await page.evaluate(() => HD2D.engine.contextLost), false);
    assert.equal(await page.evaluate(async () => {
      const { hasVillageKit, hasModel } = await import('/hd2d/js/environment.js');
      return hasVillageKit() && hasModel('guild_hall');
    }), true, '14-model village kit and guild hall should load');
    const cdp = await context.newCDPSession(page);
    const box = await page.locator('#joy').boundingBox();
    assert.ok(box);
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 };
    const start = await page.evaluate(() => HD2D.sim.H.y);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...point, y: point.y + 38 }] });
    await page.waitForFunction(y => HD2D.sim.H.y > y + 3, start, { timeout: 15000 });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForFunction(() => !HD2D.input.jx && !HD2D.input.jy);
    // Place the fixture on walkable ground beside a patrol. Only the tap opens dialogue.
    const target = await page.evaluate(() => {
      const { sim } = HD2D;
      const npc = sim.S.npcs.find(n => n.id === 'guardA');
      npc.act = null;
      npc.wait = Infinity; // Hold only this patrol until the disposable context closes.
      for (const [dx, dy] of [[0, 12], [0, -12], [12, 0], [-12, 0]]) {
        const x = npc.x + dx, y = npc.y + dy;
        if (!sim.validPosition(x, y)) continue;
        Object.assign(sim.H, { x, y, vx: 0, vy: 0, safe: { x, y } });
        if (sim.nearInteract()?.npc === npc) return npc.id;
      }
      return null;
    });
    assert.equal(target, 'guardA');
    await page.waitForFunction(() => HD2D.near?.npc?.id === 'guardA');
    await page.locator('#bI').tap();
    await page.waitForFunction(() => !!HD2D.ui.dlg && HD2D.sim.S.talking?.id === 'guardA');
    assert.deepEqual(failed, []);
    assert.deepEqual(errors, []);
    console.log(`${width}×${height}: village kit, touch movement, guard dialogue and WebGL passed`);
  } finally { await context.close(); }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    for (const [w, h] of [[390, 844], [844, 390]]) await smoke(browser, w, h);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
