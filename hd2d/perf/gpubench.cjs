// usage: node gpubench.cjs <origin> <label> [seconds]
// 실제 게임: 844x390 · DPR 3(iPhone 13) · 프리셋별 · 맵별 프레임 시간(SwiftShader CPU 래스터라이저) + 렌더 부하
const { chromium, devices } = require('playwright');
const [origin, label, secArg] = process.argv.slice(2); const SEC = +(secArg || 5);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const out = [];
  for (const preset of ['low', 'mid', 'high']) {
    const ctx = await b.newContext({ ...devices['iPhone 13'], viewport: { width: 844, height: 390 } });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.addInitScript(pr => { if (sessionStorage.s) return; sessionStorage.s = 1;
      localStorage.setItem('hd2dDemo.v4', JSON.stringify({ job: 'hanma', settings: { preset: pr, sfx: false, fps: false, auto: false }, bench: [] }));
      localStorage.setItem('hd2dDemo.v4.sound', JSON.stringify({ mute: true, introSeen: true }));
      localStorage.setItem('hd2dDemo.v4.hanma', JSON.stringify({ version: 1, job: 'hanma', lv: 12, exp: 0, gold: 100, tg: 100, hp: null, map: 'town', position: null, inv: [], eq: {}, uid: 0, mats: {}, quests: { m7: { st: 'active', n: 0 } }, track: 'm7', boss: { fenriKills: 0 }, loot: [], stats: {}, settings: {}, ultUntil: 0, visited: ['town', 'smithy', 'ruins', 'moonwood'] })); }, preset);
    await p.goto(origin + '/hd2d/?q=' + preset);
    await p.waitForFunction(() => window.HD2D && !HD2D.busy && !document.querySelector('#picker').hidden, null, { timeout: 180000 });
    await p.evaluate(() => document.querySelector('[data-launch=resume]').click());
    await p.waitForFunction(() => !HD2D.busy && document.querySelector('#picker').hidden);
    for (const map of ['town', 'smithy', 'ruins', 'moonwood', 'boss']) {
      await p.evaluate(async m => { const A = HD2D; await A.go(m === 'boss' ? 'ruins' : m); A.sim.dev.god(true); if (m === 'boss') { A.sim.S.mons.forEach(o => { o.hp = 0; o.dead = 3; }); A.sim.H.y -= 120; A.sim.dev.boss(); } }, map);
      await p.waitForTimeout(1500);
      const r = await p.evaluate(async sec => {
        const A = HD2D, R = A.engine.renderer, frames = [];
        let last = performance.now();
        await new Promise(res => { const t0 = last; const loop = now => { frames.push(now - last); last = now; if (now - t0 < sec * 1000) requestAnimationFrame(loop); else res(); }; requestAnimationFrame(loop); });
        frames.sort((a, b) => a - b); const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
        const i = R.info, gl = R.getContext(), px = gl.drawingBufferWidth * gl.drawingBufferHeight;
        return { avgMs: +avg.toFixed(1), p95Ms: +frames[Math.floor(frames.length * .95)].toFixed(1), fps: +(1000 / avg).toFixed(1), calls: i.render.calls, tris: i.render.triangles, programs: i.programs?.length,
          textures: i.memory.textures, geometries: i.memory.geometries, buffer: gl.drawingBufferWidth + 'x' + gl.drawingBufferHeight, mpx: +(px / 1e6).toFixed(2),
          lights: A.world.points.filter(l => l.visible).length, heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null, shadow: R.shadowMap.enabled ? (A.world.moon?.shadow?.mapSize?.x || 0) : 0, post: A.engine.q.post };
      }, SEC);
      r.hd = await p.evaluate(() => import('./hd2d/js/sprite-hd.js?v=' + window.HD2D_BUILD).then(m => ({ sheets: m.hdStats.sheets, frames: m.hdStats.frames, texMB: +(m.hdStats.pixels * 4 / 1048576).toFixed(1), ms: Math.round(m.hdStats.ms) })).catch(() => null));
      out.push({ label, preset, map, ...r });
      console.log(label, preset, map, JSON.stringify(r));
    }
    if (errs.length) console.log('errors', errs.slice(0, 3));
    await ctx.close();
  }
  require('fs').writeFileSync(require('path').join(__dirname, 'bench-' + label + '.json'), JSON.stringify(out, null, 1));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
