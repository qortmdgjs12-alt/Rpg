// HD-2D v4.4.5 — 남문 여행 안내 → 도보 첫 발견 → 방문 저장 → 재접속 → 귀환 → 빠른 이동 → 레벨 잠금 (실제 게임)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const ORIGIN = process.env.ORIGIN || 'http://127.0.0.1:3000';
const SHOTS = process.argv[2] || null;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.addInitScript(() => { if (sessionStorage.s) return; sessionStorage.s = 1;
    localStorage.setItem('hd2dDemo.v4', JSON.stringify({ job: 'hanma', settings: { preset: 'low', sfx: false, fps: false }, bench: [] }));
    localStorage.setItem('hd2dDemo.v4.sound', JSON.stringify({ mute: true, introSeen: true }));
    localStorage.setItem('hd2dDemo.v4.hanma', JSON.stringify({ version: 1, job: 'hanma', lv: 5, exp: 0, gold: 100, tg: 100, hp: null, map: 'town', position: null, inv: [], eq: {}, uid: 0, mats: { potion: 3 }, quests: { m1: { st: 'active', n: 0 } }, track: 'm1', boss: { fenriKills: 0 }, loot: [], stats: {}, settings: {}, ultUntil: 0 })); });
  const boot = async () => {
    await p.goto(ORIGIN + '/hd2d/?q=low');
    await p.waitForFunction(() => window.HD2D && !HD2D.busy && !document.querySelector('#picker').hidden, null, { timeout: 90000 });
    await p.tap('[data-launch=resume]');
    await p.waitForFunction(() => !HD2D.busy && document.querySelector('#picker').hidden);
  };
  await boot();
  const r = {};
  const toGate = async () => {
    await p.evaluate(() => { const H = HD2D.sim.H; H.x = 0; H.y = 10.6 / (1 / 34 * 1.18); HD2D.sim.S.input.jy = 1; });
    await p.waitForFunction(() => !document.getElementById('dlg').hidden, null, { timeout: 8000 });
    await p.evaluate(() => { HD2D.sim.S.input.jy = 0; });
  };
  await toGate();
  r.choices = await p.evaluate(() => [...document.querySelectorAll('#dlgCh button')].map(b => b.textContent));
  if (SHOTS) await p.screenshot({ path: SHOTS + '/gate.png' });
  // 잠긴 지역(광산 Lv.7) 선택 → 이동하지 않고 문 안쪽으로 물러남
  await p.evaluate(() => [...document.querySelectorAll('#dlgCh button')][2].click());
  await p.waitForTimeout(500);
  r.locked = await p.evaluate(() => [HD2D.sim.S.map.id, !HD2D.sim.S.exitReq, !HD2D.sim.S.paused]);
  // 숲으로 걸어서 처음 발견
  await toGate();
  await p.evaluate(() => [...document.querySelectorAll('#dlgCh button')][0].click());
  await p.waitForFunction(() => HD2D.sim.S.map.id === 'moonwood' && !HD2D.busy, null, { timeout: 30000 });
  r.visited = await p.evaluate(() => HD2D.progress.character.visited.slice());
  r.saved = await p.evaluate(() => JSON.parse(localStorage.getItem('hd2dDemo.v4.hanma')).map);
  // 재접속: 숲에서 이어하기
  await p.evaluate(() => sessionStorage.setItem('s', '1'));
  await boot();
  r.resumed = await p.evaluate(() => HD2D.sim.S.map.id);
  // 귀환 (주변 적 정리 후 2초 시전)
  await p.evaluate(() => { HD2D.sim.S.mons.forEach(m => { m.hp = 0; m.dead = 3; }); });
  await p.waitForTimeout(400);
  await p.evaluate(() => { HD2D.sim.S.lastActAt = -99; HD2D.sim.S.lastHurtAt = -99; HD2D.travel.recall(); });
  await p.waitForFunction(() => HD2D.sim.S.map.id === 'town' && !HD2D.busy, null, { timeout: 25000 });
  r.recalled = await p.evaluate(() => HD2D.sim.S.map.id);
  // 지도에서 방문한 숲으로 빠른 이동, 미방문 늪은 불가
  r.listed = await p.evaluate(() => { HD2D.travel.open(); const t = [...document.querySelectorAll('#mapList [data-travel]')].map(b => b.dataset.travel + (b.disabled ? ':x' : ':o')); HD2D.travel.close(); return t; });
  r.marshBlocked = await p.evaluate(() => { HD2D.travel.travel('mistmarsh'); return !HD2D.travel.cast; });
  await p.evaluate(() => HD2D.travel.travel('moonwood'));
  await p.waitForFunction(() => HD2D.sim.S.map.id === 'moonwood' && !HD2D.busy, null, { timeout: 25000 });
  r.fast = await p.evaluate(() => HD2D.sim.S.map.id);
  // 임시 도트 시트 (문서용)
  if (SHOTS) {
    const url = await p.evaluate(async () => {
      const { monSheet } = await import('./hd2d/js/mon-art.js?v=' + window.HD2D_BUILD);
      const kinds = ['slime', 'boar', 'bat', 'spider', 'mirewisp', 'goblin', 'golem', 'skeleton', 'frostguard'];
      const cv = document.createElement('canvas'); cv.width = 480 * 2; cv.height = 48 * kinds.length * 2;
      const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; g.fillStyle = '#20242a'; g.fillRect(0, 0, cv.width, cv.height);
      kinds.forEach((k, i) => g.drawImage(monSheet(k).canvas, 0, i * 96, 960, 96));
      return cv.toDataURL('image/png');
    });
    require('fs').writeFileSync(SHOTS + '/temp-sprites.png', Buffer.from(url.split(',')[1], 'base64'));
  }
  r.errors = errs;
  console.log(JSON.stringify(r));
  assert.equal(r.choices.length, 5);
  assert(r.choices[0].includes('달그림자 숲') && r.choices[2].includes('Lv.7 필요'));
  assert.deepEqual(r.locked, ['town', true, true]);
  assert(r.visited.includes('moonwood')); assert.equal(r.saved, 'moonwood'); assert.equal(r.resumed, 'moonwood');
  assert.equal(r.recalled, 'town');
  assert(r.listed.includes('moonwood:o') && r.listed.includes('mistmarsh:x'));
  assert(r.marshBlocked); assert.equal(r.fast, 'moonwood');
  assert.deepEqual(r.errors, []);
  console.log('HD-2D v4.4.5 regions (browser): south gate guide, level lock, walking discovery, per-slot visit save, resume in region, recall, map fast travel, unvisited lock passed');
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
