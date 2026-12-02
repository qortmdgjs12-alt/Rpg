// HD-2D v4.4.4 — 미니맵·지도·길 안내·귀환·빠른 이동·가림 페이드·격투가 이름 (Playwright, 실제 게임)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const ORIGIN = process.env.ORIGIN || 'http://127.0.0.1:3000';
const SHOTS = process.argv[2] || null;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('response', r => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); });
  await p.addInitScript(() => { if (sessionStorage.s) return; sessionStorage.s = 1;
    localStorage.setItem('hd2dDemo.v4', JSON.stringify({ job: 'hanma', settings: { preset: 'low', sfx: false }, bench: [] }));
    localStorage.setItem('hd2dDemo.v4.sound', JSON.stringify({ mute: true, introSeen: true }));
    localStorage.setItem('hd2dDemo.v4.hanma', JSON.stringify({ version: 1, job: 'hanma', lv: 12, exp: 0, gold: 100, tg: 100, hp: null, map: 'town', position: null, inv: [], eq: {}, uid: 0, mats: { potion: 2 }, quests: { m1: { st: 'active', n: 2 } }, track: 'm1', boss: { fenriKills: 0 }, loot: [], stats: {}, settings: {}, ultUntil: 0 })); });
  await p.goto(ORIGIN + '/hd2d/?q=low');
  await p.waitForFunction(() => window.HD2D && !HD2D.busy && !document.querySelector('#picker').hidden, null, { timeout: 60000 });
  await p.tap('[data-launch=resume]');
  await p.waitForFunction(() => !HD2D.busy && document.querySelector('#picker').hidden);
  await p.waitForTimeout(600);
  const r = {};
  r.visited = await p.evaluate(() => HD2D.progress.character.visited);
  await p.tap('#miniMap'); await p.waitForTimeout(300);
  r.mapOpen = await p.evaluate(() => !document.getElementById('mapPanel').hidden && HD2D.sim.S.paused);
  if (SHOTS) await p.screenshot({ path: SHOTS + '/map.png' });
  r.list = await p.evaluate(() => [...document.querySelectorAll('#mapList .itemPick')].map(b => b.textContent.trim() + (b.disabled ? ' [x]' : '')));
  // guide to the smithy door
  const i = await p.evaluate(() => HD2D.travel.destinations().findIndex(d => d.label === '대장간'));
  await p.tap(`[data-dest="${i}"]`);
  r.guiding = await p.evaluate(() => HD2D.travel.route.active && !HD2D.sim.S.paused);
  const t0 = Date.now();
  await p.waitForFunction(() => !HD2D.travel.route.active, null, { timeout: 30000 }).catch(() => {});
  r.arriveMs = Date.now() - t0;
  r.atDoor = await p.evaluate(() => { const o = HD2D.sim.S.map.interacts.find(o => o.id === 'smith'); return [Math.round(Math.hypot(HD2D.sim.H.x - o.x, HD2D.sim.H.y - o.y)), HD2D.near?.label || HD2D.sim.nearInteract()?.obj?.label || JSON.stringify(Object.keys(HD2D.sim.nearInteract() || {}))]; });
  if (SHOTS) await p.screenshot({ path: SHOTS + '/arrived.png' });
  // manual cancel
  await p.evaluate(() => { const d = HD2D.travel.destinations().find(d => d.exit); HD2D.travel.guide(d); });
  await p.waitForTimeout(400);
  await p.evaluate(() => { HD2D.sim.S.input.jx = 1; });
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await p.evaluate(() => { HD2D.sim.S.input.jx = 0; });
  r.manualCancel = await p.evaluate(() => !HD2D.travel.route.active && !HD2D.sim.S.input.nav);
  // route to east exit -> ruins
  await p.evaluate(() => { const d = HD2D.travel.destinations().find(d => d.exit); HD2D.travel.guide(d); });
  await p.waitForFunction(() => HD2D.sim.S.map.id === 'ruins' && !HD2D.busy, null, { timeout: 40000 }).catch(() => {});
  r.inRuins = await p.evaluate(() => HD2D.sim.S.map.id + ' visited=' + HD2D.progress.character.visited.join(','));
  // recall blocked by recent attack / enemies? try right away (no combat yet)
  await p.waitForTimeout(500);
  r.blocker = await p.evaluate(() => HD2D.travel.blocker());
  await p.evaluate(() => HD2D.sim.S.mons.forEach(m => { m.hp = 0; m.dead = 3; }));
  await p.waitForTimeout(300);
  r.blocker2 = await p.evaluate(() => HD2D.travel.blocker());
  await p.evaluate(() => HD2D.travel.recall());
  await p.waitForTimeout(800);
  r.casting = await p.evaluate(() => !!HD2D.travel.cast);
  if (SHOTS) await p.screenshot({ path: SHOTS + '/cast.png' });
  await p.waitForFunction(() => HD2D.sim.S.map.id === 'town' && !HD2D.busy, null, { timeout: 25000 }).catch(() => {});
  r.recalled = await p.evaluate(() => HD2D.sim.S.map.id);
  // cast cancelled by movement
  await p.evaluate(() => HD2D.travel.travel('ruins')); await p.waitForTimeout(400);
  await p.evaluate(() => { HD2D.sim.S.input.jx = 1; });
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await p.evaluate(() => { HD2D.sim.S.input.jx = 0; });
  r.castCancelled = await p.evaluate(() => !HD2D.travel.cast && HD2D.sim.S.map.id === 'town');
  r.unvisited = await p.evaluate(() => { HD2D.travel.travel('guild'); return !HD2D.travel.cast; });
  r.saved = await p.evaluate(() => JSON.parse(localStorage.getItem('hd2dDemo.v4.hanma')).visited);
  if (SHOTS) await p.screenshot({ path: SHOTS + '/town.png' });
  r.pickName = await p.evaluate(() => { HD2D.ui.openPicker(); return document.querySelector('.pickIdentity h3').textContent; });
  r.errors = errs.filter(e => !/^404 .*assets\/external\//.test(e));
  console.log(JSON.stringify(r));
  assert.deepEqual(r.visited, ['town', 'ruins']);            // 퀘스트 m1 진행(들개 2)으로 폐허 방문을 확실히 이관
  assert(r.mapOpen && r.guiding && r.atDoor[0] <= 22 && r.atDoor[1].includes('대장간'));
  assert(r.manualCancel, 'manual input cancels guidance');
  assert(r.inRuins.startsWith('ruins'), 'route through east gate');
  assert.equal(r.blocker2, ''); assert(r.casting); assert.equal(r.recalled, 'town');
  assert(r.castCancelled && r.unvisited);
  assert.deepEqual(r.saved, ['town', 'ruins']);
  assert.equal(r.pickName, '격투가');
  assert.deepEqual(r.errors, []);
  console.log('HD-2D v4.4.4 navigation: minimap/map, route to door and gate, manual cancel, recall cast, move-cancel, unvisited lock, per-slot visited, class name passed');
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
