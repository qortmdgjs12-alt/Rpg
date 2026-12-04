// Start the local HD-2D server. Pass a directory to capture one desktop and one mobile image.
const assert = require('node:assert/strict');
const { mkdir, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const origin = process.env.ORIGIN || 'http://127.0.0.1:3000';
const shots = process.argv[2];
const preset = ['barrel', 'crate', 'flowerbed', 'alder_tree', 'hedgerow', 'streetlamp',
  'hanging_sign', 'timber_steps', 'timber_fence', 'stone_arch',
  'timber_house', 'smithy_exterior', 'general_store', 'moon_inn'].sort();

async function openTown(browser, options, quality, missing = false) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    let seed = 21931;
    Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    localStorage.setItem('hd2dDemo.v4', JSON.stringify({ settings: { fps: false, sfx: false, auto: false } }));
    localStorage.setItem('hd2dDemo.v4.sound', JSON.stringify({ mute: true, introSeen: true }));
  });
  if (missing) await page.route('**/moonlit-village/models/stone_arch.glb*', route => route.fulfill({ status: 404 }));
  await page.goto(origin + '/hd2d/?lab=1&job=hanma&map=town&q=' + quality);
  await page.waitForFunction(() => window.HD2D?.world && !HD2D.busy && HD2D.sim.S.map.id === 'town',
    null, { timeout: 120000 });
  return { context, page, errors };
}

async function checkTown(page) {
  const result = await page.evaluate(async () => {
    const { TOWN, TOWN_FACADES, TOWN_GARDENS, toL } = await import('/hd2d/js/maps.js');
    const { VILLAGE_BRIDGES, VILLAGE_ROUTES, UPPER_STEPS, bridgeSpan, streamSection } = await import('/hd2d/js/village-layout.js');
    const { segmentFree } = await import('/hd2d/js/navigation.js');
    const A = HD2D, { sim, world } = A;
    const models = new Set(), oak = new Set();
    world.scene.traverse(o => {
      if (o.name.startsWith('environment:moonlit/')) models.add(o.name.split('/')[1]);
      if (o.material?.name === 'MAT_oak' && o.material.map.name === 'oak-albedo') oak.add(o.material.map);
    });
    const blocked = (x, z) => sim.staticBlocked(...toL(x, z));
    const free = sim.heroWalkCache();
    const point = ([x, y]) => ({ x, y });
    const worldPoint = (x, z) => point(toL(x, z));
    return {
      sameMap: sim.S.map === world.map && world.map === TOWN,
      models: [...models].sort(), oak: oak.size,
      solids: [[0, 1], ...TOWN_FACADES.map(f => [f.x, f.z]), ...TOWN_GARDENS.map(f => [f.x, f.z]),
        [-2.52, 12.7], [2.52, 12.7], [2.02, -8.55]].every(p => blocked(...p)),
      lanes: [[0, 12.65], [16.62, .5], [0, 6.5], [0, -8.55], [0, -10.15]].every(p => free(...toL(...p))),
      patrols: TOWN.npcs.filter(n => n.path).every(n => n.path.every((p, i) =>
        segmentFree(point(p), point(n.path[(i + 1) % n.path.length]), free))),
      expansion: TOWN.bounds[0] < toL(-24, 0)[0] && TOWN.bounds[1] < toL(0, -23)[1]
        && VILLAGE_BRIDGES.every(b => {
          const [left, right] = bridgeSpan(b);
          return segmentFree(worldPoint(left, b.z), worldPoint(right, b.z), free)
            && TOWN.heightAt(streamSection(b.z).x, b.z) > .20;
        })
        && [-5, 5.8, 11.2].every(z => blocked(streamSection(z).x, z))
        && segmentFree(worldPoint(UPPER_STEPS.x, -14.1), worldPoint(UPPER_STEPS.x, -17.8), free)
        && TOWN.heightAt(UPPER_STEPS.x, -17.8) > TOWN.heightAt(UPPER_STEPS.x, -14.1)
        && blocked(8.1, -17.35)
        && VILLAGE_ROUTES.filter(route => route.to.includes('footbridge') || route.to === 'upper-homes'
          || route.to === 'upper-steps' || route.to.endsWith('lookout') || route.to.endsWith('overlook'))
          .every(({ points }) => points.slice(1).every((p, i) =>
            segmentFree(worldPoint(...points[i]), worldPoint(...p), free))),
      reflection: world.reflectors.filter(({ R }) => R.getRenderTarget).length,
    };
  });
  assert(result.sameMap && result.solids && result.lanes && result.patrols && result.expansion, JSON.stringify(result));
  assert.deepEqual(result.models, preset);
  assert.equal(result.oak, 1, 'shared oak texture across the refined building and prop GLBs');
  assert.equal(result.reflection, 1, 'one town reflection target');
}

async function walkExpansion(page) {
  const result = await page.evaluate(async () => {
    const { toL } = await import('/hd2d/js/maps.js');
    const A = HD2D, { sim, travel } = A;
    const put = (wx, wz) => {
      const [x, y] = toL(wx, wz);
      Object.assign(sim.H, { x, y, vx: 0, vy: 0, safe: { x, y } });
    };
    const walk = (wx, wz) => {
      const [x, y] = toL(wx, wz);
      travel.guide({ label: '경로 검증', x, y, r: 7 });
      for (let i = 0; i < 2600 && travel.route.active; i++) {
        travel.stepRoute(1 / 60); sim.advance(1 / 60);
      }
      return Math.hypot(sim.H.x - x, sim.H.y - y) < 12;
    };
    put(-15.5, 2.5);
    const bridgeWest = walk(-21.1, 2.5);
    const garden = walk(-23.0, 5.65);
    const bridgeEast = walk(-15.35, 8.9);
    put(5.77, -13.65);
    const upperHomes = walk(4.7, -19.02);
    put(0, 6.5);
    return { bridgeWest, garden, bridgeEast, upperHomes };
  });
  assert(Object.values(result).every(Boolean), JSON.stringify(result));
}

async function checkDoors(page) {
  for (const [id, interior] of [['smith', 'smithy'], ['shop', 'shop'], ['alch', 'alch'], ['chief', 'chief'], ['guild', 'guild']]) {
    const arrived = await page.evaluate(async id => {
      const A = HD2D, { sim, travel } = A;
      const target = sim.S.map.interacts.find(o => o.id === id);
      travel.guide(travel.destinations().find(d => d.mark === 'door' && d.x === target.x && d.y === target.y));
      for (let i = 0; i < 1800 && travel.route.active; i++) {
        travel.stepRoute(1 / 60);
        sim.advance(1 / 60);
      }
      const near = sim.nearInteract();
      if (near?.obj?.id !== id) return { near: near?.label, reason: travel.route.reason };
      await A.interact(near);
      return sim.S.map.id;
    }, id);
    assert.equal(arrived, interior, id + ' route and door');
    if (id === 'chief') {
      const dialogue = await page.evaluate(() => {
        const A = HD2D, n = A.sim.S.npcs.find(npc => npc.kind === 'chief');
        Object.assign(A.sim.H, { x: n.x, y: n.y + 18 });
        const near = A.sim.nearInteract();
        if (near?.npc !== n) return null;
        A.interact(near);
        const buttons = A.ui.dlg?.choices?.map(choice => choice.label);
        A.ui.dlgClose();
        return buttons;
      });
      assert(dialogue?.some(label => label.includes('늑대의 울음')), 'chief dialogue and quest offer');
    }
    const exit = await page.evaluate(async () => {
      const { toL } = await import('/hd2d/js/maps.js');
      const A = HD2D, H = A.sim.H, [x, y] = toL(0, 3.66);
      Object.assign(H, { x, y, vx: 0, vy: 0, safe: { x, y } });
      A.sim.S.input.jy = 1;
      for (let i = 0; i < 65 && !A.sim.S.exitReq; i++) A.sim.advance(1 / 60);
      A.sim.S.input.jy = 0;
      const target = A.sim.S.exitReq?.to;
      A.handleEvents();
      return target;
    });
    assert.equal(exit, 'town', id + ' emits its town exit');
    await page.waitForFunction(() => !HD2D.busy && HD2D.sim.S.map.id === 'town', null, { timeout: 90000 });
    assert(await page.evaluate(() => HD2D.sim.validPosition(HD2D.sim.H.x, HD2D.sim.H.y)), id + ' safe return');
  }
}

async function checkGate(page) {
  const target = await page.evaluate(async () => {
    const { toL } = await import('/hd2d/js/maps.js');
    const A = HD2D, { sim } = A;
    const [x, y] = toL(0, 11.7);
    Object.assign(sim.H, { x, y, vx: 0, vy: 0, safe: { x, y } });
    sim.S.input.jy = 1;
    for (let i = 0; i < 70 && !sim.S.exitReq; i++) sim.advance(1 / 60);
    sim.S.input.jy = 0;
    A.handleEvents();
    const target = sim.S.exitReq?.to;
    A.ui.dlgClose();
    return target;
  });
  assert.equal(target, 'regions', 'walking through the south arch opens travel');
}

async function checkTouch(mobile) {
  const { page, context } = mobile;
  const canvas = await page.locator('#gl').boundingBox();
  assert(canvas.width >= 385 && canvas.height >= 820, 'portrait canvas fills the viewport');
  const cdp = await context.newCDPSession(page);
  const joy = await page.locator('#joy').boundingBox();
  const x = joy.x + joy.width / 2, y = joy.y + joy.height / 2;
  assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, { x, y }), 'joyZone');
  const before = await page.evaluate(() => HD2D.sim.H.y);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 40 }] });
  await page.waitForFunction(before => HD2D.sim.H.y < before - 7, before);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.equal(await page.evaluate(() => HD2D.sim.S.input.jy), 0);
}

async function capture(session, name, at, pitch, quality) {
  const { context, page } = session;
  await page.evaluate(async ({ at, pitch, quality }) => {
    const A = HD2D;
    if (quality) A.setPreset(quality);
    A.setZoom(2); A.setPitch(pitch);
    await A.go('town', at, true);
    A.view.first = true;
    A.view.updateCamera(A.sim, 1 / 60, false);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, { at, pitch, quality });
  const cdp = await context.newCDPSession(page);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'webp', quality: 87, captureBeyondViewport: false });
  await writeFile(path.join(shots, name + '.webp'), Buffer.from(data, 'base64'));
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const desktop = await openTown(browser, { viewport: { width: 1366, height: 768 } }, 'low');
    await checkTown(desktop.page);
    await walkExpansion(desktop.page);
    await checkDoors(desktop.page);
    await checkGate(desktop.page);
    assert.deepEqual(desktop.errors, []);
    console.log('Desktop: bridges, garden, upper stairs, patrols, collision, five facilities, quest NPC and south exit passed');
    if (shots) {
      await mkdir(shots, { recursive: true });
      await capture(desktop, 'pc', [-10.9, 5.15], 50, 'mid');
    }
    await desktop.context.close();

    const mobile = await openTown(browser, {
      ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 1,
    }, 'low');
    await checkTouch(mobile);
    assert.deepEqual(mobile.errors, []);
    console.log('Mobile: portrait layout and touch movement passed');
    if (shots) await capture(mobile, 'mobile', [5.77, -15.48], 50);
    await mobile.context.close();

    const fallback = await openTown(browser, { viewport: { width: 740, height: 420 } }, 'low', true);
    const legacy = await fallback.page.evaluate(async () => {
      const { TOWN_LEGACY, toL } = await import('/hd2d/js/maps.js');
      const { world, sim, environment } = HD2D;
      return sim.S.map === TOWN_LEGACY && world.map === TOWN_LEGACY &&
        environment.fallback.includes('moonlit/stone_arch') && !!world.anchors.guild &&
        !sim.staticBlocked(...toL(-3.48, 4.1));
    });
    assert(legacy, 'missing GLB uses the complete legacy village and its collision');
    assert.deepEqual(fallback.errors, []);
    await fallback.context.close();
    console.log('Fallback: missing village GLB passed');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
