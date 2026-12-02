// HD-2D v4.5.2 — 캐릭터·NPC 2× 재구성: 실제 적용, 월드 크기·기준점 불변, 설정 끄기 복귀, 맵 전환 메모리 해제, 대장간 카메라 (실제 게임)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const ORIGIN = process.env.ORIGIN || 'http://127.0.0.1:3000';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 } }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.addInitScript(() => { if (sessionStorage.s) return; sessionStorage.s = 1; localStorage.setItem('hd2dDemo.v4', JSON.stringify({ job: 'hanma', settings: { preset: 'low', sfx: false, fps: false, auto: false }, bench: [] }));
    localStorage.setItem('hd2dDemo.v4.sound', JSON.stringify({ mute: true, introSeen: true }));
    localStorage.setItem('hd2dDemo.v4.hanma', JSON.stringify({ version: 1, job: 'hanma', lv: 12, exp: 0, gold: 100, tg: 100, hp: null, map: 'smithy', position: null, inv: [], eq: {}, uid: 0, mats: {}, quests: {}, track: null, boss: { fenriKills: 0 }, loot: [], stats: {}, settings: {}, ultUntil: 0 })); });
  await p.goto(ORIGIN + '/hd2d/?q=low');
  await p.waitForFunction(() => window.HD2D && !HD2D.busy && !document.querySelector('#picker').hidden, null, { timeout: 180000 });
  await p.evaluate(() => document.querySelector('[data-launch=resume]').click());
  await p.waitForFunction(() => !HD2D.busy && document.querySelector('#picker').hidden && HD2D.sim.S.map.id === 'smithy');
  const state = () => p.evaluate(() => {
    const V = HD2D.view, hero = V.hero, npc = [...V.npcActors.values()][0];
    const box = a => { a.mesh.updateMatrixWorld(); const s = a.mesh.scale, q = a.mesh.position; return { w: +s.x.toFixed(4), h: +s.y.toFixed(4), px: +q.x.toFixed(4), py: +q.y.toFixed(4), texW: a.texture.image.width } };
    return { hero: box(hero), npc: box(npc), cam: HD2D.world.map.cam.wide, band: HD2D.world.map.cam.dofBand, blur: HD2D.world.map.cam.dofBlur, emissive: HD2D.world.map.spriteEmissive };
  });
  await p.waitForFunction(() => HD2D.view.hero.texture.image.width >= 1152 && [...HD2D.view.npcActors.values()][0].texture.image.width >= 1152, null, { timeout: 30000 });
  const on = await state();
  await p.evaluate(() => { document.getElementById('bSet').click(); document.getElementById('sHdSprites').click(); document.getElementById('sClose').click(); });
  await p.waitForFunction(() => HD2D.view.hero.texture.image.width === 576, null, { timeout: 10000 });
  const off = await state();
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('hd2dDemo.v4')).settings.hdSprites);
  await p.evaluate(() => { document.getElementById('bSet').click(); document.getElementById('sHdSprites').click(); document.getElementById('sClose').click(); });
  await p.waitForFunction(() => HD2D.view.hero.texture.image.width >= 1152, null, { timeout: 10000 });
  // 맵 전환: 대장장이 HD 시트와 GPU 텍스처는 해제, 플레이어 시트는 유지
  const mem = await p.evaluate(async () => {
    const m = await import('./hd2d/js/sprite-hd.js?v=' + window.HD2D_BUILD);
    const s = await import('./hd2d/js/sprites.js?v=' + window.HD2D_BUILD);
    const smithHd = [...HD2D.view.npcActors.values()][0].texture.image;
    const before = m.hdMemoryMB();
    await HD2D.go('ruins');
    await new Promise(r => setTimeout(r, 800));
    const smithGpuStillCached = [...s.cachedBaseTextures()].some(t => t.image === smithHd);
    const inRuins = m.hdMemoryMB();
    await HD2D.go('smithy');
    await new Promise(r => setTimeout(r, 800));
    const backSmithy = m.hdMemoryMB();
    return { before, inRuins, backSmithy, smithGpuStillCached, smithCanvasFreed: smithHd.width === 0, released: m.hdStats.released || 0, heroHD: HD2D.view.hero.texture.image.width };
  });
  console.log(JSON.stringify({ on, off, saved, mem, errs }));
  assert(on.hero.texW >= 1152 && on.npc.texW >= 1152, 'HD sheets in use');
  assert.equal(off.hero.texW, 576, 'toggle returns to original sheet');
  assert.equal(saved, false);
  for (const k of ['w', 'h', 'px', 'py']) { assert(Math.abs(on.hero[k] - off.hero[k]) < 1e-3, 'hero ' + k); assert(Math.abs(on.npc[k] - off.npc[k]) < 1e-3, 'npc ' + k); }
  assert.equal(on.cam, 10.6); assert(on.band >= .3 && on.blur <= .45); assert.equal(on.emissive, .16);
  assert(mem.released >= 2 && !mem.smithGpuStillCached && mem.smithCanvasFreed && mem.backSmithy < mem.inRuins && mem.heroHD >= 1152, 'non-player HD released on map change');
  assert.deepEqual(errs, []);
  console.log('HD-2D v4.5.2 sprites: 2x HD on hero/NPC, identical world size & pivot, settings toggle, map-change release, smithy camera 0.78x/soft DOF passed');
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
