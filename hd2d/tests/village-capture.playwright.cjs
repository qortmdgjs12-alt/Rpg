// 마을 광장 슬라이스 공용 캡처·지표 하네스 (실제 게임, SwiftShader 소프트웨어 렌더링).
// 같은 구도의 전후 비교를 위해 모든 AI가 이 스크립트 하나로 촬영한다. 구도를 바꾸려면 인자로만 바꾼다.
//
// 사용법 (저장소 루트에서 `python3 -m http.server 3000 --bind 127.0.0.1` 실행 후):
//   node hd2d/tests/village-capture.playwright.cjs <출력폴더> [--q=high] [--fmt=pc] [--pts=plaza,forge,upper]
//        [--pitch=33|auto|28|30] [--zoom=1.7] [--json=<지표 JSON 경로>]
//
// 기본값은 기준선(`hd2d/screenshots/baseline-v484/`)과 같다: 품질 high, 1366×768, 수동 피치 33°, 줌 1.7, 난수 시드 고정.
//   --pitch=auto  장소별 기본 프로필(마을 21°, 승인 후 28° 예정)로 촬영한다. 기준선과 구도가 다르다.
//   --fmt=fhd     1920×1080, --fmt=land 844×390, --fmt=port 390×844
// 촬영 지점 이름: plaza → village-plaza, forge → village-forge-lane, upper → village-upper-homes (기준선 파일 이름과 대응)
// 지표: 평균 밝기, 하위/상위 5% 밝기(Rec.709 휘도, 0~1), 평균 채도(HSV), 드로콜, 삼각형. 소프트웨어 렌더링이므로 성능은 미검증이다.
const { mkdir, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const origin = process.env.ORIGIN || 'http://127.0.0.1:3000';
const out = process.argv[2];
if (!out || out.startsWith('--')) throw Error('Pass an output directory');
const arg = (k, d) => (process.argv.find(a => a.startsWith('--' + k + '=')) || '').slice(k.length + 3) || d;
const qualities = arg('q', 'high').split(',');
const formats = arg('fmt', 'pc').split(',');
const pitchArg = arg('pitch', '33');
const zoomArg = +arg('zoom', '1.7');
const jsonPath = arg('json', '');
const POINTS = { plaza: [0, 1], forge: [-9.1, -1.2], market: [9.3, 0.5], upper: [3, -19], garden: [-22.6, 5.8] };
const NAMES = { plaza: 'village-plaza', forge: 'village-forge-lane', upper: 'village-upper-homes', market: 'village-market', garden: 'village-garden' };
const pts = arg('pts', 'plaza,forge,upper').split(',');
const FORMATS = {
  pc: { viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 },
  fhd: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  land: { ...devices['iPhone 13'], viewport: { width: 844, height: 390 }, deviceScaleFactor: 2 },
  port: { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 },
};

// 브라우저 안에서 PNG를 디코드해 지표를 계산한다(추가 패키지 없음).
async function metricsOf(page, b64) {
  return page.evaluate(async data => {
    const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob());
    const c = new OffscreenCanvas(img.width, img.height); const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, img.width, img.height).data; const n = img.width * img.height;
    const hist = new Uint32Array(1024); let sumL = 0, sumS = 0;
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i] / 255, gg = px[i + 1] / 255, b = px[i + 2] / 255;
      const L = .2126 * r + .7152 * gg + .0722 * b; sumL += L; hist[Math.min(1023, Math.round(L * 1023))]++;
      const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b); sumS += mx > 0 ? (mx - mn) / mx : 0;
    }
    const pct = p => { let acc = 0; for (let i = 0; i < 1024; i++) { acc += hist[i]; if (acc >= p * n) return i / 1023; } return 1; };
    return { width: img.width, height: img.height, meanL: +(sumL / n).toFixed(3), p5: +pct(.05).toFixed(3), p95: +pct(.95).toFixed(3), sat: +(sumS / n).toFixed(3) };
  }, b64);
}

(async () => {
  await mkdir(out, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errors = []; const results = [];
  try {
    for (const format of formats) for (const q of qualities) {
      const context = await browser.newContext(FORMATS[format]);
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      page.on('pageerror', e => errors.push(format + '/' + q + ' ' + e.message));
      page.on('console', m => { if ((m.type() === 'error' || /WebGL|GL_INVALID|feedback/i.test(m.text())) && !/404|GPU stall/.test(m.text())) errors.push(format + '/' + q + ' console: ' + m.text().slice(0, 200)); });
      await page.addInitScript(([qq]) => {
        let seed = 24521; Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        localStorage.setItem('hd2dDemo.v4', JSON.stringify({ job: 'hanma', settings: { preset: qq, fps: false, sfx: false, auto: false } }));
        localStorage.setItem('hd2dDemo.v4.sound', JSON.stringify({ mute: true, introSeen: true }));
      }, [q]);
      await page.goto(origin + '/hd2d/?lab=1&job=hanma&map=town&q=' + q);
      await page.waitForFunction(() => window.HD2D?.world && !HD2D.busy && HD2D.sim.S.map?.id === 'town', null, { timeout: 180000 });
      await page.addStyleTag({ content: '#hud,#edge,#labels,#banner,#demoTag{display:none!important}' });
      for (const name of pts) {
        const [x, z] = POINTS[name];
        await page.evaluate(async ({ x, z, zoom, pitch }) => {
          const A = HD2D; A.setZoom(zoom); A.setPitch(pitch === 'auto' ? 'auto' : +pitch); A.view.userZoom = zoom;
          A.sim.S.paused = true; await A.go('town', [x, z], true); A.sim.dev.god(true);
          A.view.zoom = 0; A.view.first = true; A.view.updateCamera(A.sim, 1 / 60, false);
        }, { x, z, zoom: zoomArg, pitch: pitchArg });
        await page.waitForFunction(() => !HD2D.busy && HD2D.engine.renderer.info.render.triangles > 0);
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
        const info = await page.evaluate(() => { const R = HD2D.engine.renderer; return { calls: R.info.render.calls, tris: R.info.render.triangles, pitch: +HD2D.view.pitch.toFixed(1) }; });
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
        const m = await metricsOf(page, data);
        const file = path.join(out, `${format}-${q}-${NAMES[name] || name}.png`);
        await writeFile(file, Buffer.from(data, 'base64'));
        const row = { file: path.basename(file), format, quality: q, point: name, requestedPitch: pitchArg, zoom: zoomArg, ...info, ...m };
        results.push(row); console.log(JSON.stringify(row));
      }
      await context.close();
    }
  } finally { await browser.close(); }
  if (jsonPath) await writeFile(jsonPath, JSON.stringify(results, null, 2));
  if (errors.length) { console.log('ERRORS', errors.slice(0, 8)); process.exitCode = 1; }
})().catch(e => { console.error(e); process.exit(1); });
