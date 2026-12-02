// usage: node smithy-v460-bench.cjs <origin> <label> [seconds=6] [presets=low,mid,high]
// 대장간 v4.5.3 ↔ v4.6.0 동일 조건 비교: 844×390 · DPR 1 · auto 해상도 끔 · 고정 시드 · 줌 1.7 · 피치 33°
// SwiftShader(CPU 래스터라이저)라 절대 FPS 는 실기기를 대표하지 않는다 — 드로콜·삼각형·텍스처·추정 리소스·부팅/진입 시간을 함께 본다.
const { chromium } = require('playwright');
const [origin, label, secArg, presetArg] = process.argv.slice(2); const SEC = +(secArg || 6);
const presets = (presetArg || 'low,mid,high').split(',');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const out = [];
  for (const q of presets) {
    const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 });
    const p = await ctx.newPage(); const errs = [], warns = [];
    p.on('pageerror', e => errs.push(String(e)));
    p.on('console', m => { if (/WebGL|GL_INVALID|feedback loop/i.test(m.text())) warns.push(m.text().slice(0, 160)); });
    await p.addInitScript(qq => {
      let seed = 29219; Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      localStorage.setItem('hd2dDemo.v4', JSON.stringify({ job: 'hanma', settings: { preset: qq, fps: false, sfx: false, auto: false } }));
      localStorage.setItem('hd2dDemo.v4.sound', JSON.stringify({ mute: true, introSeen: true }));
    }, q);
    const t0 = Date.now();
    await p.goto(origin + '/hd2d/?lab=1&job=hanma&map=town&q=' + q);
    await p.waitForFunction(() => window.HD2D?.world && !HD2D.busy && HD2D.sim.S.map?.id === 'town', null, { timeout: 240000 });
    const bootMs = Date.now() - t0;
    // 마을 → 대장간 첫 진입 시간(월드 빌드 + 첫 프레임)
    const enterMs = await p.evaluate(async () => { const A = HD2D; A.setZoom(1.7); A.setPitch(33); A.sim.S.paused = true; const t = performance.now(); await A.go('smithy', [0, 3.5], true); A.sim.dev.god(true); A.view.zoom = 0; A.view.first = true; A.view.updateCamera(A.sim, 1 / 60, false); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); return Math.round(performance.now() - t); });
    await p.waitForTimeout(1500);
    const r = await p.evaluate(async sec => {
      const A = HD2D, R = A.engine.renderer, frames = []; let last = performance.now();
      for (let i = 0; i < 6; i++) await new Promise(r => requestAnimationFrame(r));
      await new Promise(res => { const t0 = performance.now(); last = t0; const loop = now => { frames.push(now - last); last = now; if (now - t0 < sec * 1000) requestAnimationFrame(loop); else res(); }; requestAnimationFrame(loop); });
      frames.sort((a, b) => a - b); const avg = frames.reduce((a, b) => a + b, 0) / frames.length, pick = f => frames[Math.min(frames.length - 1, Math.floor(frames.length * f))];
      const st = A.performanceStats(), gl = R.getContext();
      return { frames: frames.length, avgMs: +avg.toFixed(1), fps: +(1000 / avg).toFixed(2), p95Ms: +pick(.95).toFixed(1), low1Fps: +(1000 / pick(.99)).toFixed(2),
        calls: st.calls, tris: st.triangles, textures: st.textures, geometries: st.geometries, estMiB: +(st.estimatedBytes / 1048576).toFixed(1), buffer: gl.drawingBufferWidth + 'x' + gl.drawingBufferHeight, quality: st.quality };
    }, SEC);
    const net = await p.evaluate(() => performance.getEntriesByType('resource').filter(e => /assets\/hd2d\/(v451|v460|models|tex)/.test(e.name)).reduce((a, e) => a + (e.transferSize || e.encodedBodySize || 0), 0));
    const row = { label, preset: q, bootMs, enterMs, assetKB: Math.round(net / 1024), ...r, errors: errs.length, glWarnings: warns.length };
    console.log(JSON.stringify(row)); out.push(row);
    await ctx.close();
  }
  await b.close();
  require('fs').writeFileSync(require('path').join(__dirname, 'smithy-bench-' + label + '.json'), JSON.stringify(out, null, 1));
})().catch(e => { console.error(e); process.exit(1); });
