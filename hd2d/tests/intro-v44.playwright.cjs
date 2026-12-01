// 첫 방문 타이틀 → 오프닝 → 건너뛰기 / 전체 재생 / 재방문
const { chromium } = require('playwright');
const ORIGIN = process.env.ORIGIN || 'http://127.0.0.1:3000';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const out = {}; process.on('exit', () => console.log(JSON.stringify(out)));
  await p.goto(ORIGIN + '/hd2d/?q=low'); await p.waitForFunction(() => window.HD2D, null, { timeout: 120000 });
  out.title = await p.evaluate(() => ({ title: !!document.getElementById('title44'), picker: !document.getElementById('picker').hidden, ctx: !!HD2D.audio.ctx, want: HD2D.audio.want }));
  await p.screenshot({ path: 'title.png' });
  await p.tap('#t44start'); await p.waitForTimeout(400);
  out.afterStart = await p.evaluate(() => ({ active: HD2D.intro.active, ctx: HD2D.audio.ctx?.state, want: HD2D.audio.want }));
  await p.waitForTimeout(7000);
  out.intro7s = await p.evaluate(() => ({ t: +HD2D.intro.time.toFixed(2), clock: HD2D.intro.clock, music: HD2D.audio.cur?.id, sub: document.querySelector('.i44sub').textContent }));
  await p.screenshot({ path: 'intro7.png' });
  await p.waitForTimeout(12000);
  out.intro19s = await p.evaluate(() => ({ t: +HD2D.intro.time.toFixed(2), sub: document.querySelector('.i44sub').textContent, dragon: +getComputedStyle(document.querySelector('.i44dragon')).opacity }));
  await p.screenshot({ path: 'intro19.png' });
  await p.tap('#i44skip'); await p.waitForTimeout(1500);
  out.afterSkip = await p.evaluate(() => ({ active: HD2D.intro.active, picker: !document.getElementById('picker').hidden, music: HD2D.audio.cur?.id, want: HD2D.audio.want, seen: JSON.parse(localStorage.getItem('hd2dDemo.v4.sound')).introSeen, played: HD2D.intro.played, introDom: !!document.getElementById('intro44') }));
  // 재방문: 저장 없음이지만 오프닝을 봤으므로 바로 선택창
  await p.reload(); await p.waitForFunction(() => window.HD2D, null, { timeout: 120000 });
  out.revisit = await p.evaluate(() => ({ title: !!document.getElementById('title44'), picker: !document.getElementById('picker').hidden }));
  // 선택창 「오프닝」 → 전체 재생 (끝까지) → 선택창 복귀
  await p.tap('#pickerIntro'); const t0 = Date.now();
  for (let i = 0; i < 12; i++) { await p.waitForTimeout(5000); const st = await p.evaluate(() => ({ a: HD2D.intro.active, t: HD2D.intro.time, c: HD2D.intro.clock, cur: HD2D.audio.cur?.id, mt: HD2D.audio.musicTime(), want: HD2D.audio.want, ctx: HD2D.audio.ctx?.state })); console.log(JSON.stringify(st)); if (!st.a) break; }
  out.fullPlay = await p.evaluate(() => ({ played: HD2D.intro.played, picker: !document.getElementById('picker').hidden, music: HD2D.audio.want }));
  out.fullPlay.wallSeconds = +((Date.now() - t0) / 1000).toFixed(1);
  out.errs = errs; console.log(JSON.stringify(out, null, 1)); await b.close();
})();
