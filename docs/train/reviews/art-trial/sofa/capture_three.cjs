// node capture_three.cjs <origin> <outdir>   — screenshots of sofa_preview.html (software GL; look only, not performance)
const { chromium } = require('playwright');
const fs = require('fs');
const [origin, out] = [process.argv[2] || 'http://127.0.0.1:3017', process.argv[3] || '.'];
const base = origin + '/docs/train/reviews/art-trial/sofa/sofa_preview.html';
const shots = [
  ['game_1080_pitch43', 'w=1920&h=1080&pitch=43'],
  ['game_1080_pitch22', 'w=1920&h=1080&pitch=22'],
  ['game_1080_pitch18', 'w=1920&h=1080&pitch=18'],
  ['game_1080_pitch48', 'w=1920&h=1080&pitch=48'],
  ['game_768_pitch43', 'w=1366&h=768&pitch=43'],
  ['three_front', 'mode=orbit&room=0&w=1280&h=960&az=0&el=10&dist=4.2&fov=30'],
  ['three_side', 'mode=orbit&room=0&w=1280&h=960&az=90&el=10&dist=4.2&fov=30'],
  ['three_threequarter', 'mode=orbit&room=0&w=1280&h=960&az=-38&el=22&dist=4.0&fov=30'],
];
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const stats = {};
  for (const [name, qs] of shots) {
    const m = qs.match(/w=(\d+)&h=(\d+)/);
    const page = await browser.newPage({ viewport: { width: +m[1], height: +m[2] }, deviceScaleFactor: 1 });
    const errs = [];
    page.on('console', (x) => { if (['error', 'warning'].includes(x.type())) errs.push(x.text()); });
    page.on('pageerror', (e) => errs.push(String(e)));
    await page.goto(base + '?' + qs);
    await page.waitForFunction('window.__ready||window.__error', null, { timeout: 120000 });
    const err = await page.evaluate('window.__error');
    if (err) { console.log(name, 'ERROR', err); continue; }
    await page.screenshot({ path: `${out}/${name}.png` });
    stats[name] = { ...(await page.evaluate('window.__stats')), consoleIssues: errs };
    console.log(name, JSON.stringify(stats[name]));
    await page.close();
  }
  fs.writeFileSync(`${out}/three_stats.json`, JSON.stringify(stats, null, 1));
  await browser.close();
})();
