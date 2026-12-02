// Run against the local HD-2D server with Playwright. Set CHROMIUM to use system Chromium.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { chromium } = require('playwright');

const model = '/assets/hd2d/v460/models/smithy_v460.glb';
const origin = process.env.ORIGIN || 'http://127.0.0.1:3000';

function renameNode(name) {
  const glb = readFileSync(__dirname + '/../..' + model);
  const json = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  assert(json.nodes.some(node => node.name === name));
  // Keep the JSON chunk size and binary geometry intact.
  const key = Buffer.from(JSON.stringify(name));
  const offset = glb.indexOf(key, 20);
  glb[offset + 1] = '_'.charCodeAt(0);
  return glb;
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    for (const failure of [null, '404', 'invalid GLB', 'workbench', 'anvil_top']) {
      const page = await browser.newPage({ viewport: { width: 700, height: 380 } });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      if (failure) await page.route(url => url.pathname === model, route => {
        if (failure === '404') return route.fulfill({ status: 404 });
        const body = failure === 'invalid GLB' ? 'invalid' : renameNode(failure);
        return route.fulfill({ contentType: 'model/gltf-binary', body });
      });
      await page.goto(origin + '/hd2d/?lab=1&map=smithy&job=hanma&q=low');
      await page.waitForFunction(() => window.HD2D?.world && !HD2D.busy && HD2D.sim.S.map?.id === 'smithy',
        null, { timeout: 60000 });
      const result = await page.evaluate(async () => {
        const { toL } = await import('/hd2d/js/maps.js');
        const { world, sim } = HD2D;
        const props = new Set();
        world.scene.traverse(o => { if (o.userData.prop) props.add(o.userData.prop); });
        const blocked = points => points.map(point => sim.staticBlocked(...toL(...point)));
        return {
          detailed: !!world.v451, props: [...props],
          workingFacilities: !!(world.anchors.forge && world.anchors.anvil && world.hotIron && world.waterSpots.length),
          sameMap: world.map === sim.S.map,
          solids: blocked([[2.6, -1.3], [1.2, 2.6], [.62, -3.9], [-.68, -3.95], [4.4, 3.95], [-4.45, 1.55], [3, 2.38]]),
          paths: blocked([[0, 3.5], [0, 4.33], [.7, -2.35], [3.2, -2.9], [-2.2, -1.9], [-1.95, -1.15]]),
        };
      });
      assert.equal(result.detailed, !failure, failure);
      assert(result.sameMap, failure);
      assert(result.workingFacilities, failure);
      assert(result.paths.every(blocked => !blocked), failure);
      if (failure) {
        assert.deepEqual(result.props, [], failure);
        assert.deepEqual(result.solids, [false, false, true, false, false, false, true], failure);
      } else {
        for (const prop of ['forge', 'anvil_set', 'workbench', 'counter', 'grindstone', 'armor_a', 'armor_b']) {
          assert(result.props.includes(prop), prop);
        }
        assert(result.solids.every(Boolean));
      }
      assert.deepEqual(errors, [], failure);
      await page.close();
      console.log('Smithy passed:', failure || 'complete GLB and prop collision');
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
