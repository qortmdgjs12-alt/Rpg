const assert = require('node:assert/strict');
const { mkdir, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const origin = process.env.ORIGIN || 'http://127.0.0.1:3000';
const output = process.argv[2];
if (!output) throw Error('Pass a screenshot directory');
const entrancesOnly = process.argv.includes('--entrances');
const maps = {
  town: [0, -2.5], smithy: [0, 2.5], shop: [0, 1.3], alch: [0, 1.3], guild: [0, 1.3], chief: [0, 1.3],
  moonwood: [0, 1.5], mistmarsh: [0, 3.6], ironmine: [0, 1.2], frostpass: [0, 2.5], ruins: [0, 4.2],
};
const townDetails = {
  'north-terrace': [0, -11], 'west-outskirts': [-14.5, -1.8],
  'east-gate': [15.2, 2.4], 'south-gate': [0, 10.6],
};
const entrances = { moonwood: [0, 10.8], mistmarsh: [0, 10.8], ironmine: [0, 10.8], frostpass: [0, 11.8], ruins: [0, 8.6] };
const jobs = ['hanma', 'ironblood', 'arca', 'heukyeong'];

(async () => {
  await mkdir(output, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    for (const [format, options] of [
      ['pc', { viewport: { width: 1366, height: 768 } }],
      ['mobile', { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 }],
    ]) {
      const context = await browser.newContext(options);
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(() => {
        let seed = 24521;
        Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        localStorage.setItem('hd2dDemo.v4', JSON.stringify({ settings: { fps: false, sfx: false, auto: false } }));
        localStorage.setItem('hd2dDemo.v4.sound', JSON.stringify({ mute: true, introSeen: true }));
      });
      await page.goto(origin + '/hd2d/?lab=1&job=hanma&map=town&q=mid');
      await page.waitForFunction(() => window.HD2D?.world && !HD2D.busy, null, { timeout: 120000 });
      const mapIds = await page.evaluate(async () => Object.keys((await import('./hd2d/js/maps.js')).MAPS));
      assert.deepEqual(mapIds.sort(), Object.keys(maps).sort());
      async function capture(name) {
        await page.evaluate(() => {
          document.getElementById('banner').classList.remove('go');
          return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        });
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'webp', quality: 83, captureBeyondViewport: false });
        await writeFile(path.join(output, format + '-' + name + '.webp'), Buffer.from(data, 'base64'));
        console.log(format + '-' + name);
      }
      async function enter(id, at, zoom = 1.7, pitch = 33) {
        await page.evaluate(async ({ id, at, zoom, pitch }) => {
          const A = HD2D;
          A.setZoom(zoom); A.setPitch(pitch);
          // Gallery-only framing can pull back beyond the player's zoom cap.
          if (zoom > 2) A.view.userZoom = zoom;
          A.sim.S.paused = true;
          await A.go(id, at, true);
          A.sim.dev.god(true);
          A.view.zoom = 0;
          A.view.first = true;
          A.view.updateCamera(A.sim, 1 / 60, false);
        }, { id, at, zoom, pitch });
        await page.waitForFunction(id => HD2D.world.map.id === id && !HD2D.busy &&
          HD2D.engine.renderer.info.render.triangles > 0, id);
      }
      if (entrancesOnly) {
        await enter('town', maps.town, format === 'pc' ? 3.15 : 4.2, 50);
        await capture('town-panorama');
        for (const [id, at] of Object.entries(entrances)) {
          await enter(id, at);
          await capture(id + '-entrance');
        }
        assert.deepEqual(errors, []);
        await context.close();
        continue;
      }
      for (const [id, at] of Object.entries(maps)) {
        await enter(id, at, id === 'town' ? 2 : 1.7, id === 'town' ? 50 : 33);
        await capture(id);
        if (!['smithy', 'shop', 'alch', 'guild', 'chief'].includes(id)) continue;
        await page.evaluate(() => {
          const A = HD2D, npc = A.sim.S.npcs[0];
          A.interact({ kind: 'npc', npc });
        });
        await page.waitForFunction(() => !document.getElementById('dlg').hidden);
        await capture(id + '-npc');
        await page.evaluate(() => HD2D.ui.dlgClose());
      }
      for (const [name, at] of Object.entries(townDetails)) {
        await enter('town', at);
        await capture('town-' + name);
      }
      await page.evaluate(() => {
        for (const name of ['town', 'smithy', 'shop', 'alch', 'guild', 'chief', 'ruins', 'moonwood', 'mistmarsh', 'ironmine', 'frostpass']) HD2D.travel.visit(name);
        HD2D.travel.open();
      });
      await page.waitForFunction(() => !document.getElementById('mapPanel').hidden);
      await capture('world-travel');
      await page.evaluate(() => HD2D.travel.close());

      await enter('ruins', [0, 1.8], 1.45);
      const advanceBoss = awake => page.evaluate(awake => {
        const { sim } = HD2D;
        sim.S.paused = false;
        if (!sim.S.boss) { sim.S.mons = []; sim.dev.boss(); }
        if (awake) sim.S.boss.hp = sim.S.boss.max * .49;
        for (let i = 0; i < 150; i++) sim.advance(1 / 60);
        if (!sim.S.boss || !!sim.S.boss.rage !== awake) throw Error('Fenri phase not reached');
        sim.S.paused = true;
      }, awake);
      await advanceBoss(false);
      await capture('fenri');
      await advanceBoss(true);
      await capture('fenri-rage');
      for (const job of jobs) {
        await page.evaluate(async job => {
          const A = HD2D;
          await A.setJob(job);
          if (job === 'hanma') await A.setHanmaLook('candidate', false);
        }, job);
        await enter('ruins', [0, 3.4], 1.3);
        await page.evaluate(() => {
          const { sim } = HD2D;
          sim.S.mons = [];
          sim.H.dir = 'd';
        });
        await capture(job + '-normal');
        await page.evaluate(() => {
          const { sim } = HD2D;
          sim.S.lv = 12;
          sim.S.paused = false;
          sim.dev.tg();
          sim.press('R');
          for (let i = 0; i < 158; i++) sim.advance(1 / 60);
          if (!sim.H.T) throw Error(sim.job.id + ' is not awakened');
          sim.H.dir = 'd';
          sim.S.paused = true;
        });
        await capture(job + '-awake');
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
