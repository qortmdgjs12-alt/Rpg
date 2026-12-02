// HD-2D v4.6.0 대장간 화면 캡처 (실제 게임, SwiftShader).
// usage: node smithy-v460-capture.playwright.cjs <출력폴더> [--q=low,mid,high] [--fmt=pc,land,port] [--pts=entrance,anvil,bench,display,overview,work,close-forge,...] [--hud=1]
// 고정 촬영 지점: 입구(0,3.5) · 모루 앞(-0.2,0.3) · 작업대 앞(3.0,1.2) · 진열대 앞(4.0,-0.5)
const { mkdir, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const origin = process.env.ORIGIN || 'http://127.0.0.1:3000';
const out = process.argv[2];
if (!out) throw Error('Pass an output directory');
const arg = (k, d) => (process.argv.find(a => a.startsWith('--' + k + '=')) || '').slice(k.length + 3) || d;
const qualities = arg('q', 'mid').split(',');
const formats = arg('fmt', 'pc').split(',');
const showHud = arg('hud', '0') === '1';
// 지점: [x, z, zoom|null, pitch|null, 'work'(대장장이 동작 대기)]
const POINTS = {
  entrance: [0, 3.5], anvil: [-0.2, 0.3], bench: [3.0, 1.2], display: [4.0, -0.5],
  overview: [0.2, 0.8, 1.0, 40],
  'close-forge': [-3.4, -1.9, .9, 38], 'close-anvil': [-0.5, 0.2, .9, 38], 'close-bench': [2.8, 1.2, .9, 38],
  'close-shelf': [2.7, -2.4, .9, 38], 'close-display': [4.3, -0.4, .9, 38], 'close-counter': [2.6, -0.2, .9, 38],
  'close-pelt': [-2.4, 2.2, .7, 40], work: [-0.6, 0.5, null, null, 'work'], hammer: [-0.6, 0.5, null, null, 'hammer'],
};
const pts = arg('pts', 'entrance,anvil,bench,display').split(',');
const FORMATS = {
  pc: { viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 },
  land: { ...devices['iPhone 13'], viewport: { width: 844, height: 390 }, deviceScaleFactor: 2 },
  port: { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 },
};

(async () => {
  await mkdir(out, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errors = [];
  try {
    for (const format of formats) for (const q of qualities) {
      const context = await browser.newContext(FORMATS[format]);
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      page.on('pageerror', e => errors.push(format + '/' + q + ' ' + e.message));
      page.on('console', m => { if (m.type() === 'error' || /WebGL|GL_INVALID|feedback/i.test(m.text())) errors.push(format + '/' + q + ' console: ' + m.text().slice(0, 200)); });
      await page.addInitScript(([qq]) => {
        let seed = 24521;
        Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        localStorage.setItem('hd2dDemo.v4', JSON.stringify({ job: 'hanma', settings: { preset: qq, fps: false, sfx: false, auto: false } }));
        localStorage.setItem('hd2dDemo.v4.sound', JSON.stringify({ mute: true, introSeen: true }));
      }, [q]);
      await page.goto(origin + '/hd2d/?lab=1&job=hanma&map=smithy&q=' + q);
      await page.waitForFunction(() => window.HD2D?.world && !HD2D.busy && HD2D.sim.S.map?.id === 'smithy', null, { timeout: 180000 });
      if (!showHud) await page.addStyleTag({ content: '#hud,#edge,#labels,#banner,#demoTag{display:none!important}' });
      for (const name of pts) {
        const [x, z, zoom, pitch, mode] = POINTS[name];
        await page.evaluate(async ({ x, z, zoom, pitch, mode }) => {
          const A = HD2D;
          if (zoom) A.setZoom(zoom); else A.setZoom(1.7);
          A.setPitch(pitch || 33);
          A.view.userZoom = zoom || 1.7;
          A.sim.S.paused = !mode;
          await A.go('smithy', [x, z], true);
          A.sim.dev.god(true);
          A.view.zoom = 0; A.view.first = true;
          A.view.updateCamera(A.sim, 1 / 60, false);
        }, { x, z, zoom, pitch, mode });
        if (mode) {   // 대장장이가 가열/망치질 중일 때까지 (게임 시간 기준)
          await page.waitForFunction(m => { const n = HD2D.sim.S.npcs[0]; return (n.act?.kind || n.st) === m; }, mode, { timeout: 120000 }).catch(() => {});
          await page.evaluate(() => { HD2D.sim.S.paused = true; });
        }
        await page.waitForFunction(() => !HD2D.busy && HD2D.engine.renderer.info.render.triangles > 0);
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
        const info = await page.evaluate(() => { const R = HD2D.engine.renderer; return { calls: R.info.render.calls, tris: R.info.render.triangles }; });
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
        const file = path.join(out, `${format}-${q}-${name}.png`);
        await writeFile(file, Buffer.from(data, 'base64'));
        console.log(path.basename(file), JSON.stringify(info));
      }
      await context.close();
    }
  } finally { await browser.close(); }
  if (errors.length) { console.log('ERRORS', errors.slice(0, 8)); process.exitCode = 1; }
})().catch(e => { console.error(e); process.exit(1); });
