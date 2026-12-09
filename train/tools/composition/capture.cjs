// 구도 비교 캡처 실행기. 사용: python3 -m http.server 3000 --bind 127.0.0.1 (저장소 루트) 후
//   node train/tools/composition/capture.cjs <출력 디렉터리> [origin]
// 같은 장면·같은 주인공 화면 높이에서 피치만 바꿔 PNG와 측정 JSON을 남긴다(소프트웨어 렌더 = 구도 확인용, 성능 아님).
const { chromium } = require('playwright');
const fs = require('node:fs');
const out = process.argv[2] || 'train/screenshots/direction-reset';
const origin = process.argv[3] || 'http://127.0.0.1:3000';
const pitches = [43, 48, 52, 58];
const jobs = [
  { scene: 'mob', hero: 0.10, vp: { width: 1366, height: 768 }, tag: 'pc' },
  { scene: 'boss', vp: { width: 1366, height: 768 }, tag: 'pc' }, // 보스: 머리가 HUD 바 아래에 오도록 fit
  { scene: 'boss', vp: { width: 844, height: 390 }, tag: 'mobile-land', safe: 1 },
];
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const report = [];
  for (const job of jobs) for (const pitch of pitches) {
    const page = await browser.newPage({ viewport: job.vp });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    await page.goto(`${origin}/train/tools/composition/compare.html?scene=${job.scene}&pitch=${pitch}&hero=${job.hero ?? 0.1}${job.safe ? '&safe=1' : ''}`);
    await page.waitForFunction(() => document.title.endsWith('ready'), null, { timeout: 60000 }).catch(() => errors.push('not ready'));
    const m = await page.evaluate(() => window.__composition);
    const file = `${out}/${job.scene}-${job.tag}-p${pitch}.jpg`;
    await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
    report.push({ file, ...m, errors });
    console.log(file, JSON.stringify({ heroPct: m?.heroPct, bossPct: m?.bossPct, heroFootY: m?.heroFootY, bossTopY: m?.bossTopY, vh: m?.vh, errors }));
    await page.close();
  }
  fs.writeFileSync(`${out}/measurements.json`, JSON.stringify(report, null, 2));
  await browser.close();
})();
