// HD-2D v4.5.1 → v4.6.0 대장간 — CC0 에셋 로딩 · Blender 소품 · 셸/화로/진열대 구성 · 렌더 예산 · 대장장이 작업(가열·망치질) · 가림 페이드 · 충돌 보존 (실제 게임)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const ORIGIN = process.env.ORIGIN || 'http://127.0.0.1:3000';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const out = {};
  for (const q of ['low', 'high']) {
    const ctx = await b.newContext({ viewport: { width: 844, height: 390 } }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.addInitScript(q => { localStorage.setItem('hd2dDemo.v4', JSON.stringify({ job: 'hanma', settings: { preset: q, sfx: false, fps: false, auto: false }, bench: [] })); localStorage.setItem('hd2dDemo.v4.sound', JSON.stringify({ mute: true, introSeen: true })); }, q);
    await p.goto(ORIGIN + '/hd2d/?lab=1&map=smithy&job=hanma&q=' + q);
    await p.waitForFunction(() => window.HD2D && !HD2D.busy && HD2D.sim.S.map?.id === 'smithy', null, { timeout: 120000 });
    await p.waitForTimeout(1200);
    const r = await p.evaluate(() => {
      const W = HD2D.world, R = HD2D.engine.renderer; R.info.reset(); HD2D.engine.render(W.scene);
      const names = new Set(), props = new Set(); W.scene.traverse(o => { if (o.name?.startsWith('environment:v451/')) names.add(o.name.slice(17)); if (o.userData?.prop) props.add(o.userData.prop); });
      let pbr = 0; W.scene.traverse(o => { if (o.isMesh && o.material?.userData?.pbr) pbr++; });
      return { v451: !!W.v451, models: [...names].sort(), props: [...props].sort(), bellows: !!W.bellows, grind: !!W.grindWheel, anvilY: +W.anchors.anvil.y.toFixed(2), pbr, calls: R.info.render.calls, tris: R.info.render.triangles, occluders: HD2D.view.occlusion.groups.length, env: !!(W.envCube && W.scene.children.some(o => o.isLightProbe)),   // v4.5.2: 확산은 SH 프로브, 반사는 금속 envMap
        fallback: HD2D.environment.fallback.filter(f => /v451|v460|rustic|cobblestone_floor|wood_beam|wood_furn|iron|steel|bark|leather|burlap|firebrick|coal|cloth|sand|endgrain/.test(f)) };
    });
    // Observe each rendered frame over 15 seconds of game time, even on a slow renderer.
    await p.evaluate(() => {
      const { sim, world } = HD2D;
      const stopAt = sim.S.tGame + 15;
      const work = window.smithWork = { acts: [], heatHidden: true, hammerShown: true, strikes: 0, done: false };
      const observe = () => {
        const npc = sim.S.npcs[0];
        const act = npc.act?.kind || npc.st;
        if (!work.acts.includes(act)) work.acts.push(act);
        if (act === 'heat' && world.hotIron.visible) work.heatHidden = false;
        if (act === 'hammer' && !world.hotIron.visible) work.hammerShown = false;
        if (world.strikeLight?.intensity > .3) work.strikes++;
        work.done = sim.S.tGame >= stopAt;
        if (!work.done) requestAnimationFrame(observe);
      };
      requestAnimationFrame(observe);
    });
    await p.waitForFunction(() => window.smithWork.done, null, { timeout: 240000 });
    const { acts, heatHidden, hammerShown, strikes } = await p.evaluate(() => window.smithWork);
    // 가림: 앞쪽 목재 난간 뒤(이동 가능 위치) → 페이드, 탁 트인 곳 → 복귀 (v4.6.1 디오라마 카메라 기준)
    await p.evaluate(() => { const H = HD2D.sim.H; H.x = -2.4 / (1 / 34); H.y = 4.0 / (1 / 34 * 1.18); });
    // 소프트웨어 렌더(고품질)는 프레임이 느려 카메라 추적이 늦다 → 고정 대기 대신 상태를 최대 8초 기다린다
    await p.waitForFunction(() => HD2D.view.occlusion.fading >= 1, null, { timeout: 8000 }).catch(() => {});
    const fade = await p.evaluate(() => HD2D.view.occlusion.fading);
    await p.evaluate(() => { const H = HD2D.sim.H; H.x = -.2 / (1 / 34); H.y = 1.5 / (1 / 34 * 1.18); });
    await p.waitForFunction(() => HD2D.view.occlusion.fading === 0, null, { timeout: 8000 }).catch(() => {});
    const clear = await p.evaluate(() => HD2D.view.occlusion.fading);
    out[q] = { ...r, acts, heatHidden, hammerShown, strikes, fade, clear, errs };
    await ctx.close();
  }
  await b.close();
  console.log(JSON.stringify(out));
  for (const q of ['low', 'high']) {
    const r = out[q];
    assert(r.v451 && r.env, q + ' v451 scene'); assert.deepEqual(r.fallback, []);
    for (const m of ['antique_estoc', 'ornate_war_hammer', 'sledgehammer_01', 'hatchet', 'lantern_chandelier_01', 'wooden_stool_01', 'wooden_bucket_01']) assert(r.models.includes(m), q + ' model ' + m);
    // v4.6.0 Blender 소품: 핵심 시설이 모두 배치되고, 풀무·숫돌 바퀴가 움직이는 노드로 연결된다
    for (const m of ['forge', 'anvil_set', 'bellows', 'quench_tub', 'workbench', 'grindstone', 'shelf_a', 'shelf_b', 'armor_a', 'armor_b', 'weapon_wall', 'counter', 'bench_wait', 'barrel_water', 'window_arch']) assert(r.props.includes(m), q + ' prop ' + m);
    assert(r.bellows && r.grind, 'animated nodes'); assert(r.anvilY > 1.3 && r.anvilY < 1.5, 'anvil_top height ' + r.anvilY);
    assert(r.pbr >= 2, 'PBR surfaces');
    assert(r.occluders >= 5);
    assert(['heat', 'hammer'].every(a => r.acts.includes(a)), 'smith work cycle');
    assert(r.heatHidden && r.hammerShown && r.strikes > 0);
    assert(r.fade >= 1 && r.clear === 0, 'occlusion fade and restore');
    assert.deepEqual(r.errs, []);
  }
  assert(out.low.tris <= 80000, 'low preset triangle budget ' + out.low.tris);
  assert(out.high.tris <= 170000, 'high preset triangle budget ' + out.high.tris);
  console.log(`HD-2D v4.6.0 smithy: Blender props + CC0 models/PBR loaded, budgets low ${out.low.calls} calls/${out.low.tris} tris · high ${out.high.calls}/${out.high.tris}, smith heat/hammer cycle, occlusion fade/restore passed`);
})().catch(e => { console.error(e); process.exit(1); });
