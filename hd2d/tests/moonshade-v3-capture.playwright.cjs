// HD-2D 달그림자 숲 v3 화면 캡처 (실제 게임, SwiftShader).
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
const POINTS = {   // 달그림자 숲 대표 지점 (미터, 기본 게임 카메라)
  creek: [-11.8, 12.6], heartwood: [-8.2, -1.6], ruins: [-10.4, -12.6], arena: [-9.0, -15.2], temple: [10.0, -21.6],
  falls: [19.6, -5.6], cliff: [12.2, 3.6], cave: [17.4, 20.2], entrance: [-12.2, 19.8],
};
const pts = arg('pts', Object.keys(POINTS).join(',')).split(',');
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
      page.on('console', m => { if (m.type() === 'error' || /WebGL|GL_INVALID|feedback/i.test(m.text())) { if (!/404/.test(m.text())) errors.push(format + '/' + q + ' console: ' + m.text().slice(0, 200)); }; });
      await page.addInitScript(([qq]) => {
        let seed = 24521;
        Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        localStorage.setItem('hd2dDemo.v4', JSON.stringify({ job: 'hanma', settings: { preset: qq, fps: false, sfx: false, auto: false } }));
        localStorage.setItem('hd2dDemo.v4.sound', JSON.stringify({ mute: true, introSeen: true }));
      }, [q]);
      await page.goto(origin + '/hd2d/?lab=1&job=hanma&map=moonwood&q=' + q);
      await page.waitForFunction(() => window.HD2D?.world && !HD2D.busy && HD2D.sim.S.map?.id === 'moonwood', null, { timeout: 180000 });
      if (!showHud) await page.addStyleTag({ content: '#hud,#edge,#labels,#banner,#demoTag{display:none!important}' });
      for (const name of pts) {
        const [x, z, zoom, pitch, mode] = POINTS[name];
        await page.evaluate(async ({ x, z, zoom, pitch, mode }) => {
          const A = HD2D;
          if (zoom) A.setZoom(zoom); else A.setZoom(1.7);
          A.setPitch(pitch || 33);
          A.view.userZoom = zoom || 1.7;
          A.sim.S.paused = !mode;
          await A.go('moonwood', [x, z], true);
          A.sim.dev.god(true);
          A.view.zoom = 0; A.view.first = true;
          A.view.updateCamera(A.sim, 1 / 60, false);
        }, { x, z, zoom, pitch, mode });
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
